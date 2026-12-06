/**
 * A faithful, independent implementation of the PHONE side of the E2EE protocol,
 * built only from the documented byte contract + node:crypto. Used to test that
 * the bridge server handshake/transport interoperate end-to-end.
 */
import { generateKeyPairSync, randomUUID, sign as edSign, type KeyObject } from 'node:crypto';
import {
  SECURE_PROTOCOL_VERSION,
  buildHandshakeTranscript,
  makeRequest,
  type JsonRpcResponse,
} from '@uxnan/shared';
import {
  BridgeSecureChannel,
  deriveSessionKey,
  generateEphemeralKeyPair,
  queueFor,
  randomHex,
  verifyEd25519,
  type MessageIO,
} from '../../src/index.js';

/** Reusable phone identity so a reconnect presents the SAME device. */
export interface PhoneIdentity {
  privateKey: KeyObject;
  publicKeyHex: string;
  deviceId: string;
}

/** Generate a fresh phone identity (Ed25519 keypair + random deviceId). */
export function newPhoneIdentity(): PhoneIdentity {
  const keys = generateKeyPairSync('ed25519');
  const publicKeyHex = Buffer.from(
    (keys.publicKey.export({ format: 'jwk' }) as { x: string }).x,
    'base64url',
  ).toString('hex');
  return { privateKey: keys.privateKey, publicKeyHex, deviceId: randomUUID() };
}

/** Notifications about the connection itself, not a conversation. */
const HOUSEKEEPING = new Set(['stream/presence/updated', 'stream/agents/updated']);

export class FakePhone {
  private constructor(
    private readonly io: MessageIO,
    private readonly queue: ReturnType<typeof queueFor>,
    private readonly channel: BridgeSecureChannel,
    readonly sessionId: string,
    readonly identity: PhoneIdentity,
    readonly sessionKey: Buffer,
    /** `ready.bridgeInstanceId`: the bridge run this connection talks to. */
    readonly bridgeInstanceId: string,
    /** `ready.gap`: the bridge could not replay everything this phone missed. */
    readonly gap: boolean,
    /** `ready.outboundSeq`: where a phone not resuming its own cursor restarts it. */
    readonly outboundSeq: number,
  ) {}

  get deviceId(): string {
    return this.identity.deviceId;
  }

  /** Highest bridge→phone seq applied on this connection (persist for resume). */
  get lastAppliedSeq(): number {
    return this.channel.lastInboundSeq;
  }

  static async connect(
    io: MessageIO,
    options: {
      sessionId: string;
      mode?: 'qr_bootstrap' | 'trusted_reconnect';
      /** Reuse an identity (e.g. for a trusted reconnect). Fresh when omitted. */
      identity?: PhoneIdentity;
      /** Sent in clientHello so the bridge replays missed outbound (seq > N). */
      resumeState?: { lastAppliedBridgeOutboundSeq: number; bridgeInstanceId?: string };
      /** Override the advertised protocol version (to test the version guard). */
      protocolVersion?: number;
    },
  ): Promise<FakePhone> {
    const queue = queueFor(io);
    const send = (msg: unknown): void => io.send(Buffer.from(JSON.stringify(msg), 'utf-8'));

    const identity = options.identity ?? newPhoneIdentity();
    const ephemeral = generateEphemeralKeyPair();
    const clientNonce = randomHex(32);

    send({
      kind: 'clientHello',
      protocolVersion: options.protocolVersion ?? SECURE_PROTOCOL_VERSION,
      sessionId: options.sessionId,
      handshakeMode: options.mode ?? 'qr_bootstrap',
      phoneDeviceId: identity.deviceId,
      phoneIdentityPublicKey: identity.publicKeyHex,
      phoneEphemeralPublicKey: ephemeral.publicKeyHex,
      clientNonce,
      ...(options.resumeState !== undefined ? { resumeState: options.resumeState } : {}),
    });

    const serverHello = await nextJson(queue);
    if (serverHello['kind'] !== 'serverHello') {
      throw new Error(`expected serverHello, got ${String(serverHello['kind'])}`);
    }
    const transcript = buildHandshakeTranscript({
      clientNonce,
      phoneEphemeralPublicKey: ephemeral.publicKeyHex,
      macEphemeralPublicKey: serverHello['macEphemeralPublicKey'] as string,
      serverNonce: serverHello['serverNonce'] as string,
      sessionId: options.sessionId,
      keyEpoch: serverHello['keyEpoch'] as number,
      expiresAtForTranscript: serverHello['expiresAtForTranscript'] as number,
    });
    const transcriptBytes = Buffer.from(transcript, 'utf-8');
    const signatureOk = verifyEd25519(
      transcriptBytes,
      serverHello['macSignature'] as string,
      serverHello['macIdentityPublicKey'] as string,
    );
    if (!signatureOk) throw new Error('bridge signature verification failed');

    const sessionKey = deriveSessionKey({
      privateKey: ephemeral.privateKey,
      peerPublicHex: serverHello['macEphemeralPublicKey'] as string,
      clientNonceHex: clientNonce,
      serverNonceHex: serverHello['serverNonce'] as string,
    });

    const phoneSignature = edSign(null, transcriptBytes, identity.privateKey).toString('hex');
    send({
      kind: 'clientAuth',
      sessionId: options.sessionId,
      phoneDeviceId: identity.deviceId,
      keyEpoch: serverHello['keyEpoch'] as number,
      phoneSignature,
    });

    const ready = await nextJson(queue);
    if (ready['kind'] !== 'ready') throw new Error(`expected ready, got ${String(ready['kind'])}`);

    // 'phone' role: this channel's own AAD direction is phone→bridge on
    // encrypt and it expects bridge→phone on decrypt — the mirror image of
    // the real bridge's own BridgeSecureChannel (architecture/02a §5.9.1).
    const channel = new BridgeSecureChannel(sessionKey, options.sessionId, undefined, 'phone');
    return new FakePhone(
      io,
      queue,
      channel,
      options.sessionId,
      identity,
      sessionKey,
      ready['bridgeInstanceId'] as string,
      ready['gap'] as boolean,
      ready['outboundSeq'] as number,
    );
  }

  /** Notifications that arrived while a request waited for its response. */
  readonly #pending: Record<string, unknown>[] = [];

  /**
   * Read the next server notification, skipping the live connection
   * housekeeping every client gets (who is connected, which agents are
   * installed) — tests read the conversation's own notifications.
   */
  async receive(): Promise<Record<string, unknown>> {
    for (;;) {
      const message = this.#pending.shift() ?? (await this.#decryptNext());
      if (!HOUSEKEEPING.has(message['method'] as string)) return message;
    }
  }

  async #decryptNext(): Promise<Record<string, unknown>> {
    const envelope = await nextJson(this.queue);
    const plaintext = this.channel.decrypt(envelope as never);
    return JSON.parse(plaintext.toString('utf-8')) as Record<string, unknown>;
  }

  /** Responses awaited by id; several requests may be in flight at once. */
  readonly #waiters = new Map<string, (response: JsonRpcResponse) => void>();
  #pumping = false;

  /**
   * Send a JSON-RPC request encrypted, and await the decrypted response. Calls
   * may overlap: each response is matched to its request by id, whatever
   * order the bridge answers in.
   */
  request(method: string, params?: unknown): Promise<JsonRpcResponse> {
    const request = makeRequest(randomUUID(), method, params);
    const response = new Promise<JsonRpcResponse>((resolve) =>
      this.#waiters.set(String(request.id), resolve),
    );
    this.io.send(
      Buffer.from(
        JSON.stringify(this.channel.encrypt(Buffer.from(JSON.stringify(request)))),
        'utf-8',
      ),
    );
    void this.#pump();
    return response;
  }

  /**
   * Read frames while any request waits. Notifications that arrive meanwhile
   * (another client's change, presence) are kept for `receive()` in order.
   */
  async #pump(): Promise<void> {
    if (this.#pumping) return;
    this.#pumping = true;
    try {
      while (this.#waiters.size > 0) {
        const message = await this.#decryptNext();
        const id = message['id'];
        const waiter = id === undefined ? undefined : this.#waiters.get(String(id));
        if (waiter && ('result' in message || 'error' in message)) {
          this.#waiters.delete(String(id));
          waiter(message as unknown as JsonRpcResponse);
        } else {
          this.#pending.push(message);
        }
      }
    } finally {
      this.#pumping = false;
    }
  }

  close(): void {
    this.io.close();
  }
}

async function nextJson(queue: ReturnType<typeof queueFor>): Promise<Record<string, unknown>> {
  const raw = await queue.next();
  return JSON.parse(raw.toString('utf-8')) as Record<string, unknown>;
}
