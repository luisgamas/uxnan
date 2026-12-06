/**
 * Drives a single mobile connection: runs the E2EE handshake, then decrypts
 * inbound envelopes, dispatches each JSON-RPC request through the router —
 * concurrently, on the lanes of {@link RequestLanes} — and returns the
 * encrypted response.
 *
 * Transport-agnostic: works over any {@link MessageIO} (relay client or LAN
 * server connection).
 */
import { validateE2EEnvelope, type ConnectionRoute, type SecureEnvelope } from '@uxnan/shared';
import type { BridgeContext } from '../bridge-context.js';
import type { HandlerRouter } from '../handler-router.js';
import type { SecureDeviceState } from '../secure-device-state.js';
import { queueFor, type MessageIO } from './message-io.js';
import { RequestLanes, laneFor } from './request-lanes.js';
import { performServerHandshake } from './server-handshake.js';
import type { SessionSink } from './session-registry.js';
import type { TrustStore } from './trust-store.js';

export interface SecureConnectionOptions {
  io: MessageIO;
  ctx: BridgeContext;
  router: HandlerRouter;
  deviceState: SecureDeviceState;
  trustStore: TrustStore;
  displayName: string;
  /**
   * How the phone reaches the bridge on this connection: shown to every client
   * (presence, connected phones) and folded into relay-vs-direct for metrics.
   */
  route: ConnectionRoute;
  expectedSessionId?: string;
  /**
   * Gate a `qr_bootstrap` handshake on an operator-armed pairing window (see
   * `PairingCodeService.arm`/`isArmed`). Wired on both the LAN and the relay
   * path; the relay additionally admits a new phone only with the window's
   * one-time ticket.
   */
  isPairingArmed?: () => boolean;
  /** Close the connection after this long without an inbound frame (tests). */
  idleTimeoutMs?: number;
  /** Close the connection if the handshake has not completed by then (tests). */
  handshakeTimeoutMs?: number;
}

/**
 * A connection must complete the E2EE handshake within this long of opening,
 * or it is closed: the phone does it in well under a second, and a socket that
 * only connects and waits must not hold a slot.
 */
export const HANDSHAKE_TIMEOUT_MS = 15_000;

/**
 * A phone connection that has received nothing for this long is closed. The
 * phone sends a heartbeat every 25 s while connected, so this is three missed
 * beats: the connection is dead even if its socket looks open — a phone that
 * switched networks leaves the bridge's side of a relay channel healthy, and a
 * handshake whose phone vanished would otherwise wait forever.
 */
export const SESSION_IDLE_TIMEOUT_MS = 90_000;

/**
 * Handle a connection end-to-end. Resolves when the connection closes. Never
 * throws — handshake/transport failures are logged and the channel is closed.
 */
export async function handleSecureConnection(options: SecureConnectionOptions): Promise<void> {
  const { io, ctx, router, deviceState, trustStore, displayName, route } = options;
  const transport = route === 'relay' ? 'relay' : 'direct';
  const queue = queueFor(io);
  const send = (message: unknown): void => io.send(Buffer.from(JSON.stringify(message), 'utf-8'));
  const idleMs = options.idleTimeoutMs ?? SESSION_IDLE_TIMEOUT_MS;
  let idleTimer: NodeJS.Timeout | undefined;
  const armIdle = (): void => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      ctx.logger.warn(
        `phone connection silent for ${Math.round(idleMs / 1000)}s over ${transport}; closing it`,
      );
      io.close();
    }, idleMs);
    idleTimer.unref?.();
  };
  armIdle();
  io.onMessage(() => armIdle());
  const handshakeTimer = setTimeout(() => {
    ctx.logger.warn(`handshake not completed in time over ${transport}; closing the connection`);
    io.close();
  }, options.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS);
  handshakeTimer.unref?.();

  let phoneDeviceId: string | undefined;
  let sessionId: string | undefined;
  let sink: SessionSink | undefined;
  // Log-row id for this connection's metric session (relay/direct connected time),
  // or undefined until the channel is established.
  let metricsSessionId: string | undefined;
  try {
    const handshakeOptions = {
      queue,
      send,
      deviceState,
      trustStore,
      displayName,
      now: ctx.now,
      // Build the channel over this phone's persistent outbound log so its seq
      // continues across reconnects and outbound messages are retained for
      // seq-based catch-up.
      outboundLogFor: (id: string) => ctx.sessionRegistry.logFor(id),
      instanceId: ctx.instanceId,
      ...(options.expectedSessionId !== undefined
        ? { expectedSessionId: options.expectedSessionId }
        : {}),
      ...(options.isPairingArmed !== undefined ? { isPairingArmed: options.isPairingArmed } : {}),
    };
    const result = await performServerHandshake(handshakeOptions);
    clearTimeout(handshakeTimer);
    io.markAuthenticated?.();
    phoneDeviceId = result.phoneDeviceId;
    sessionId = result.sessionId;
    // Mark this as the active session so a `notifications/register` from the phone
    // (and later turn-end pushes) target the right relay session.
    ctx.pushService.setActiveSession(result.sessionId);

    // Catch-up (architecture/02a §5.9.2): replay every retained outbound message
    // the phone hasn't applied yet (seq > resumeState.lastAppliedBridgeOutboundSeq,
    // within the same bridge run — `planReplay`),
    // re-encrypted under the new session key, BEFORE registering the live sink so
    // the replayed backlog precedes any new traffic and ordering is preserved.
    // A cursor from another bridge run gets nothing replayed (`ready.gap`).
    // Anything recorded for this phone after `ready` was sealed — while this
    // connection was being set up, before its sink exists — is replayed too:
    // the phone's cursor may now be `ready.outboundSeq`, and nothing past it
    // may fall between the replay and the live stream.
    const replay = [
      ...result.replay.entries,
      ...ctx.sessionRegistry.logFor(result.phoneDeviceId).entriesAfter(result.replay.outboundSeq),
    ];
    for (const entry of replay) {
      io.send(
        Buffer.from(
          JSON.stringify(result.channel.encryptReplay(entry.seq, entry.plaintext)),
          'utf-8',
        ),
      );
    }

    // Register the encrypted sink synchronously (before any further await) so the
    // bridge can push notifications immediately. Each live send is encrypted by
    // the channel, which records it in the outbound log for future catch-up.
    // Kept in a variable so the teardown below only fires when this connection
    // is still the current one (a reconnecting phone may have superseded it).
    sink = {
      send: (message) =>
        io.send(Buffer.from(JSON.stringify(result.channel.encrypt(toBytes(message))), 'utf-8')),
      // A newer connection of this phone replaced this one: end it.
      close: () => io.close(),
    };
    ctx.sessionRegistry.register(result.phoneDeviceId, sink);

    const trusted = await trustStore.get(result.phoneDeviceId);
    ctx.sessions.add({
      deviceId: result.phoneDeviceId,
      displayName: trusted?.displayName ?? result.phoneDeviceId,
      connectedAt: ctx.now(),
      lastSeen: ctx.now(),
      route,
    });
    ctx.logger.info(`phone session established (${result.mode}): ${result.phoneDeviceId}`);
    // Open a metric session row so the profile can report connected time, longest
    // session, session count and the relay-vs-direct split. Best-effort: a failure
    // never affects the live channel.
    try {
      metricsSessionId = await ctx.metrics.startSession(result.phoneDeviceId, transport);
    } catch (err) {
      ctx.logger.warn(`failed to open metric session: ${errorMessage(err)}`);
    }

    const lanes = new RequestLanes();
    for (;;) {
      const raw = await queue.next();
      const parsed = tryParse(raw);
      const validation = validateE2EEnvelope(parsed);
      if (!validation.valid) continue;

      let plaintext: Buffer;
      try {
        plaintext = result.channel.decrypt(validation.data as SecureEnvelope);
      } catch {
        // A replayed/out-of-order envelope fails the strictly-increasing seq
        // check; drop it silently and wait for the next valid frame.
        continue;
      }

      const request = tryParse(plaintext);
      // Decrypted in arrival order above (the inbound seq check needs it); run
      // concurrently from here on, ordered only where the protocol needs it
      // (`request-lanes.ts`), so a slow request never holds up the heartbeat.
      // Each response is sealed when it is ready, so outbound seq stays
      // monotonic whatever order they finish in.
      lanes.run(laneFor(request), async () => {
        // Tag the request with this connection's session identity so per-phone
        // handlers (notifications/*) target the right session when several
        // phones are connected concurrently.
        const response = await router.dispatchRaw(request, {
          sessionId: result.sessionId,
          deviceId: result.phoneDeviceId,
        });
        send(result.channel.encrypt(Buffer.from(JSON.stringify(response), 'utf-8')));
      });
    }
  } catch (err) {
    // queue closed (normal disconnect) or handshake failure.
    if (phoneDeviceId === undefined) {
      ctx.logger.warn(`handshake failed: ${errorMessage(err)}`);
    }
  } finally {
    if (phoneDeviceId !== undefined) {
      // Only tear down the shared session state if THIS connection still owns
      // it. A reconnecting phone (LAN/direct) may have opened a newer connection
      // that already replaced our sink + active session while our old socket was
      // still half-open; when our stale connection finally closes, clobbering
      // the newer one's sink/session/active-id would silently kill its push
      // delivery. `unregister` returns false when we were superseded.
      // A sink that is gone altogether was taken by a disconnect or a revoke
      // (`SessionRegistry.disconnect`/`forget`): nothing newer owns the session.
      const stillCurrent =
        sink === undefined ||
        ctx.sessionRegistry.unregister(phoneDeviceId, sink) ||
        !ctx.sessionRegistry.isActive(phoneDeviceId);
      if (stillCurrent) {
        ctx.sessions.remove(phoneDeviceId);
        if (sessionId !== undefined) ctx.pushService.clearActiveSession(sessionId);
      }
      ctx.logger.info(`phone session closed: ${phoneDeviceId}`);
      // Close this connection's metric session at its teardown time. Each
      // connection owns the row it opened (a reconnecting phone opened its own),
      // so this is unconditional — not gated on `stillCurrent`.
      if (metricsSessionId !== undefined) {
        void ctx.metrics.endSession(metricsSessionId).catch(() => {
          /* best-effort — a dangling row is closed at startup instead */
        });
      }
    }
    clearTimeout(idleTimer);
    clearTimeout(handshakeTimer);
    io.close();
  }
}

function toBytes(message: unknown): Buffer {
  return Buffer.from(JSON.stringify(message), 'utf-8');
}

function tryParse(bytes: Buffer): unknown {
  try {
    return JSON.parse(bytes.toString('utf-8'));
  } catch {
    return null;
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
