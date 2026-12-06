/**
 * Server (bridge) side of the E2EE handshake
 * (architecture/02a §5.9.1, Phase 2): clientHello → serverHello → clientAuth →
 * ready. Interoperates byte-for-byte with the mobile `SecureTransportLayer`.
 */
import {
  MAX_PAIRING_AGE_MS,
  SECURE_PROTOCOL_VERSION,
  buildHandshakeTranscript,
  parseResumeState,
  type HandshakeMode,
  type HandshakeReady,
} from '@uxnan/shared';
import type { SecureDeviceState } from '../secure-device-state.js';
import type { MessageQueue } from './message-io.js';
import type { TrustStore } from './trust-store.js';
import { BridgeSecureChannel } from './secure-channel.js';
import { OutboundLog, planReplay, type OutboundLogEntry } from './outbound-log.js';
import { deriveSessionKey, generateEphemeralKeyPair, randomHex, verifyEd25519 } from './crypto.js';

export class HandshakeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HandshakeError';
  }
}

export interface ServerHandshakeOptions {
  queue: MessageQueue;
  send: (message: unknown) => void;
  deviceState: SecureDeviceState;
  trustStore: TrustStore;
  displayName: string;
  now: () => number;
  /** If set, the clientHello sessionId must match (active pairing session). */
  expectedSessionId?: string;
  /**
   * Gate a `qr_bootstrap` handshake on an operator-armed pairing window
   * (`PairingCodeService.arm`/`isArmed`). The LAN and relay paths both pass it;
   * when omitted (tests), bootstrap is not gated here. Never affects
   * `trusted_reconnect`.
   */
  isPairingArmed?: () => boolean;
  /** Key epoch to advertise (default 1). */
  keyEpoch?: number;
  /**
   * Resolve the per-device outbound log (seq counter + catch-up window) for the
   * phone identified in the clientHello. The channel is built over it so its
   * `seq` continues across reconnects and every outbound message is retained.
   * Omitted in tests that don't exercise catch-up (channel uses its fallback
   * counter, nothing retained).
   */
  outboundLogFor?: (phoneDeviceId: string) => OutboundLog;
  /**
   * This run of the bridge (`ready.bridgeInstanceId`). A phone's cursor from
   * another run is not replayed; `ready.gap` tells it so.
   */
  instanceId: string;
}

export interface ServerHandshakeResult {
  sessionId: string;
  phoneDeviceId: string;
  phoneIdentityPublicKey: string;
  mode: HandshakeMode;
  keyEpoch: number;
  channel: BridgeSecureChannel;
  /**
   * What to replay to the phone before anything new (architecture/02a
   * §5.9.2): the retained outbound it missed — none when its cursor belongs
   * to another bridge run — whether some of it is gone (`ready.gap`), and the
   * last `seq` assigned before this connection (`ready.outboundSeq`).
   */
  replay: { entries: OutboundLogEntry[]; gap: boolean; outboundSeq: number };
}

function requireString(obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== 'string' || value.length === 0) {
    throw new HandshakeError(`clientHello missing field: ${key}`);
  }
  return value;
}

export async function performServerHandshake(
  options: ServerHandshakeOptions,
): Promise<ServerHandshakeResult> {
  const { queue, send, deviceState, trustStore, now } = options;

  const helloRaw = await queue.next();
  const hello = parseJson(helloRaw);
  if (hello['kind'] !== 'clientHello') {
    throw new HandshakeError(`expected clientHello, got ${String(hello['kind'])}`);
  }

  // Reject a protocol gap HERE, while both sides can still read each other's
  // JSON. Past this point every frame is AEAD-sealed with a version-specific
  // AAD, so a mismatch would surface as "connected, but every message silently
  // fails its tag" — indistinguishable from a hang.
  const helloVersion = hello['protocolVersion'];
  if (typeof helloVersion === 'number' && helloVersion !== SECURE_PROTOCOL_VERSION) {
    throw new HandshakeError(
      `incompatible secure protocol: phone speaks v${helloVersion}, bridge speaks ` +
        `v${SECURE_PROTOCOL_VERSION} — update the app and the bridge to matching versions`,
    );
  }

  const sessionId = requireString(hello, 'sessionId');
  if (options.expectedSessionId && sessionId !== options.expectedSessionId) {
    throw new HandshakeError('sessionId does not match the active pairing session');
  }
  const phoneDeviceId = requireString(hello, 'phoneDeviceId');
  const phoneIdentityPublicKey = requireString(hello, 'phoneIdentityPublicKey');
  const phoneEphemeralPublicKey = requireString(hello, 'phoneEphemeralPublicKey');
  const clientNonce = requireString(hello, 'clientNonce');
  const resume = parseResumeState(hello['resumeState']);
  const mode: HandshakeMode =
    hello['handshakeMode'] === 'trusted_reconnect' ? 'trusted_reconnect' : 'qr_bootstrap';

  if (mode === 'trusted_reconnect') {
    const trusted = await trustStore.get(phoneDeviceId);
    if (!trusted || trusted.publicKey !== phoneIdentityPublicKey) {
      throw new HandshakeError('trusted reconnect: phone identity is not trusted');
    }
  }

  const ephemeral = generateEphemeralKeyPair();
  const serverNonce = randomHex(32);
  const keyEpoch = options.keyEpoch ?? 1;
  const expiresAtForTranscript = now() + MAX_PAIRING_AGE_MS;
  const identity = deviceState.identity;

  const transcript = buildHandshakeTranscript({
    clientNonce,
    phoneEphemeralPublicKey,
    macEphemeralPublicKey: ephemeral.publicKeyHex,
    serverNonce,
    sessionId,
    keyEpoch,
    expiresAtForTranscript,
  });
  const transcriptBytes = Buffer.from(transcript, 'utf-8');
  const macSignature = deviceState.sign(transcriptBytes);

  send({
    kind: 'serverHello',
    protocolVersion: SECURE_PROTOCOL_VERSION,
    sessionId,
    macDeviceId: identity.macDeviceId,
    macIdentityPublicKey: identity.macIdentityPublicKey,
    macEphemeralPublicKey: ephemeral.publicKeyHex,
    serverNonce,
    keyEpoch,
    expiresAtForTranscript,
    macSignature,
    clientNonce,
    displayName: options.displayName,
  });

  const authRaw = await queue.next();
  const auth = parseJson(authRaw);
  if (auth['kind'] !== 'clientAuth') {
    throw new HandshakeError(`expected clientAuth, got ${String(auth['kind'])}`);
  }
  if (auth['sessionId'] !== sessionId) {
    throw new HandshakeError('clientAuth sessionId mismatch');
  }
  const phoneSignature = requireString(auth, 'phoneSignature');
  if (!verifyEd25519(transcriptBytes, phoneSignature, phoneIdentityPublicKey)) {
    throw new HandshakeError('phone signature verification failed');
  }

  const key = deriveSessionKey({
    privateKey: ephemeral.privateKey,
    peerPublicHex: phoneEphemeralPublicKey,
    clientNonceHex: clientNonce,
    serverNonceHex: serverNonce,
  });

  if (mode === 'qr_bootstrap') {
    // Reject a first-time enrollment unless the operator explicitly opened the
    // pairing window (showed the QR or the manual code) recently. Checked here,
    // BEFORE any trust mutation and before `ready` is sent, so a reachable
    // device that never saw the QR/code cannot self-enroll just by reaching the
    // LAN socket or the relay. Both paths wire `options.isPairingArmed`;
    // `trusted_reconnect` never reaches this branch.
    //
    // FOR-DEV: this only proves the operator opened pairing recently, not that
    // THIS phone is the one they meant to pair (any device that reaches the LAN
    // socket during the window still qualifies). Binding enrollment to a
    // phone-computed proof of the pairing code (`pairingProof` on `clientAuth`,
    // verified constant-time here) would close that gap, but requires the
    // mobile app to actually retain the pairing code past the initial
    // `/pair/resolve` call and to embed an equivalent secret in the QR-scan
    // path too (today neither carries it this far) — see bridge/FOR-DEV.md.
    if (options.isPairingArmed && !options.isPairingArmed()) {
      throw new HandshakeError('pairing is not open; ask the PC to show a pairing QR/code');
    }
    await trustStore.upsert({
      deviceId: phoneDeviceId,
      displayName: phoneDeviceId,
      publicKey: phoneIdentityPublicKey,
      pairedAt: now(),
      lastSeen: now(),
    });
  }

  // Build the channel over this phone's persistent outbound log so its seq
  // continues across reconnects and every outbound message is retained for
  // catch-up.
  const outboundLog = options.outboundLogFor?.(phoneDeviceId);
  const replay = planReplay(
    outboundLog ?? new OutboundLog(),
    { resume: resume.lastAppliedBridgeOutboundSeq, instance: resume.bridgeInstanceId },
    options.instanceId,
  );
  const ready: HandshakeReady = {
    kind: 'ready',
    sessionId,
    keyEpoch,
    macDeviceId: identity.macDeviceId,
    bridgeInstanceId: options.instanceId,
    gap: replay.gap,
    outboundSeq: replay.outboundSeq,
  };
  send(ready);

  return {
    sessionId,
    phoneDeviceId,
    phoneIdentityPublicKey,
    mode,
    keyEpoch,
    channel: new BridgeSecureChannel(key, sessionId, outboundLog),
    replay,
  };
}

function parseJson(bytes: Buffer): Record<string, unknown> {
  const decoded = JSON.parse(bytes.toString('utf-8')) as unknown;
  if (typeof decoded !== 'object' || decoded === null) {
    throw new HandshakeError('handshake frame is not a JSON object');
  }
  return decoded as Record<string, unknown>;
}
