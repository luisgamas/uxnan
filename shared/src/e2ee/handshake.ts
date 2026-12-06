/**
 * E2EE handshake message types.
 *
 * Source: architecture/02a-system-architecture.md §5.9.1.
 *
 * Canonical transcript encoding (the bytes that get signed) — the bridge MUST
 * reproduce this byte-for-byte to interoperate with the mobile app:
 *
 *   transcript = clientNonce || phoneEphemeralPublicKey || macEphemeralPublicKey
 *              || serverNonce || sessionId || keyEpoch || expiresAtForTranscript
 *
 * Each field is encoded in its *wire* form and UTF-8 concatenated, in order:
 *   - byte fields (nonces, ephemeral keys): lowercase hex
 *   - sessionId: the string as-is
 *   - integers (keyEpoch, expiresAtForTranscript): decimal string
 */
import type { HandshakeMode } from '../models/session.js';

export interface ClientHello {
  kind: 'clientHello';
  protocolVersion: number;
  sessionId: string;
  handshakeMode: HandshakeMode;
  phoneDeviceId: string;
  /** Ed25519 identity public key (hex, 32 bytes). */
  phoneIdentityPublicKey: string;
  /** X25519 ephemeral public key (hex, 32 bytes). */
  phoneEphemeralPublicKey: string;
  /** Random nonce (hex, 32 bytes). */
  clientNonce: string;
  resumeState?: ResumeState;
}

/**
 * Where the phone's bridge→phone stream stood when it last applied a message
 * (architecture/02a §5.9.2). A `seq` only means something within one run of
 * the bridge — the outbound log lives in memory and starts again at 1 when the
 * bridge restarts — so the cursor names the run it belongs to.
 */
export interface ResumeState {
  /** Highest bridge→phone `seq` applied. */
  lastAppliedBridgeOutboundSeq: number;
  /**
   * The {@link HandshakeReady.bridgeInstanceId} that `seq` came from. A bridge
   * that is another run (or a cursor without one) replays nothing and answers
   * `gap: true`.
   */
  bridgeInstanceId?: string;
}

/**
 * Read `clientHello.resumeState` defensively (it arrives before any
 * authentication): a non-negative integer `seq` and a non-empty instance id are
 * kept, anything else reads as "no cursor" (`seq` 0) or "no instance".
 */
export function parseResumeState(value: unknown): ResumeState {
  if (!value || typeof value !== 'object') return { lastAppliedBridgeOutboundSeq: 0 };
  const raw = value as Record<string, unknown>;
  const seq = raw['lastAppliedBridgeOutboundSeq'];
  const instance = raw['bridgeInstanceId'];
  return {
    lastAppliedBridgeOutboundSeq:
      typeof seq === 'number' && Number.isFinite(seq) && seq >= 0 ? Math.floor(seq) : 0,
    ...(typeof instance === 'string' && instance.length > 0 && instance.length <= 128
      ? { bridgeInstanceId: instance }
      : {}),
  };
}

export interface ServerHello {
  kind: 'serverHello';
  protocolVersion: number;
  sessionId: string;
  handshakeMode: HandshakeMode;
  macDeviceId: string;
  /** Ed25519 identity public key (hex, 32 bytes). */
  macIdentityPublicKey: string;
  /** X25519 ephemeral public key (hex, 32 bytes). */
  macEphemeralPublicKey: string;
  /** Random nonce (hex, 32 bytes). */
  serverNonce: string;
  keyEpoch: number;
  expiresAtForTranscript: number;
  /** Ed25519 signature over the transcript (hex, 64 bytes). */
  macSignature: string;
  /** Echo of the client nonce (hex). */
  clientNonce: string;
  displayName: string;
}

export interface ClientAuth {
  kind: 'clientAuth';
  sessionId: string;
  phoneDeviceId: string;
  keyEpoch: number;
  /** Ed25519 signature over the same transcript (hex, 64 bytes). */
  phoneSignature: string;
}

export interface HandshakeReady {
  kind: 'ready';
  sessionId: string;
  keyEpoch: number;
  macDeviceId: string;
  /**
   * Identifies this run of the bridge; new every time it starts. The phone
   * keeps it with its cursor and sends it back in {@link ResumeState}: a
   * cursor from another run is reset to 0 instead of waiting, forever, for a
   * `seq` the new run will not reach.
   */
  bridgeInstanceId: string;
  /**
   * True when the bridge could NOT replay everything the phone missed — it is
   * another run, or the retained window already evicted part of it. The phone
   * then converges by revision (`sync/changes`, `turn/list`) instead of
   * trusting its local state; nothing is replayed after another run's cursor.
   */
  gap: boolean;
  /**
   * The last `seq` this run had assigned on the phone's stream when the
   * connection opened (0 when none). A phone that is not resuming from its own
   * cursor — `gap`, another run, or its first connection to this run —
   * restarts its cursor here (with {@link bridgeInstanceId}), never at 0: then
   * a reconnect before it applied a single new message still replays
   * everything after this point.
   */
  outboundSeq: number;
}

export type HandshakeMessage = ClientHello | ServerHello | ClientAuth | HandshakeReady;

/**
 * Build the canonical transcript string that both peers sign. See the module
 * docstring for the exact encoding contract.
 */
export function buildHandshakeTranscript(fields: {
  clientNonce: string;
  phoneEphemeralPublicKey: string;
  macEphemeralPublicKey: string;
  serverNonce: string;
  sessionId: string;
  keyEpoch: number;
  expiresAtForTranscript: number;
}): string {
  return (
    fields.clientNonce +
    fields.phoneEphemeralPublicKey +
    fields.macEphemeralPublicKey +
    fields.serverNonce +
    fields.sessionId +
    String(fields.keyEpoch) +
    String(fields.expiresAtForTranscript)
  );
}
