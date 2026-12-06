/**
 * Tracks the live encrypted sink for each connected phone so the bridge can push
 * JSON-RPC notifications (e.g. streamed agent events) to it, and owns each
 * phone's persistent {@link OutboundLog} (seq counter + catch-up window).
 *
 * The log outlives any single connection: it is created on first use and kept
 * across reconnects (so a returning phone can be caught up via seq-based
 * replay), and is dropped only when the device is untrusted ({@link forget}).
 * Messages sent to a device with no active sink are recorded in its log (and
 * thus replayed on reconnect) instead of being lost.
 */
import { OutboundLog } from './outbound-log.js';

/** Encrypts a JSON-RPC message and writes it to the active connection. */
export interface SessionSink {
  send(message: unknown): void;
  /**
   * Close the connection behind this sink. Called when a newer connection of
   * the same phone replaces it (the old one can no longer carry anything, and
   * left open it would linger as a ghost: a relay channel whose phone side
   * died keeps its bridge side healthy), and when the device is disconnected
   * or untrusted — a revoked phone must lose its live connection at once, not
   * keep full access over LAN or Tailscale until it happens to drop.
   */
  close?(): void;
}

export class SessionRegistry {
  readonly #sinks = new Map<string, SessionSink>();
  readonly #logs = new Map<string, OutboundLog>();

  /**
   * The per-device outbound log, created on first use. The session handler
   * builds the secure channel over this so its `seq` continues across
   * reconnects and every outbound message is retained for catch-up.
   */
  logFor(deviceId: string): OutboundLog {
    let log = this.#logs.get(deviceId);
    if (!log) {
      log = new OutboundLog();
      this.#logs.set(deviceId, log);
    }
    return log;
  }

  /** Register the active sink for a device, closing the one it replaces. */
  register(deviceId: string, sink: SessionSink): void {
    const previous = this.#sinks.get(deviceId);
    this.#sinks.set(deviceId, sink);
    if (previous !== undefined && previous !== sink) previous.close?.();
    // Ensure a log exists so subsequent broadcasts/notifies are retained even if
    // the handshake path didn't pre-create one.
    this.logFor(deviceId);
  }

  /**
   * Drop the live sink (e.g. on disconnect) but KEEP the outbound log so the
   * phone can be caught up when it reconnects.
   *
   * Only removes [sink] if it is still the device's CURRENT sink. A returning
   * phone (LAN/direct) can open a new connection — whose handshake calls
   * {@link register} and overwrites the sink — while the old connection's socket
   * is still half-open; when that stale connection finally tears down, it must
   * not delete the newer connection's live sink. Returns `true` when this sink
   * was the current one (i.e. the caller still owned the session), `false` when
   * a newer connection had already superseded it.
   */
  unregister(deviceId: string, sink: SessionSink): boolean {
    if (this.#sinks.get(deviceId) !== sink) return false;
    this.#sinks.delete(deviceId);
    return true;
  }

  /**
   * Close a device's live connection now, keeping its outbound log so it can
   * catch up if it comes back (`bridge/disconnectPhone`). Returns whether a
   * connection was open.
   */
  disconnect(deviceId: string): boolean {
    const sink = this.#sinks.get(deviceId);
    if (sink === undefined) return false;
    this.#sinks.delete(deviceId);
    sink.close?.();
    return true;
  }

  /**
   * Forget a device entirely — close its live connection and drop its sink AND
   * its outbound log. Used when the device is untrusted/unpaired: it may not
   * keep a connection it no longer has the right to open, and there is nothing
   * to catch up anymore.
   */
  forget(deviceId: string): void {
    this.disconnect(deviceId);
    this.#logs.delete(deviceId);
  }

  /**
   * Send a message to every known device: delivered live where a sink is
   * connected, recorded in the outbound log otherwise (so it replays on
   * reconnect). Each device keeps its own seq.
   */
  broadcast(message: unknown): void {
    for (const deviceId of this.#logs.keys()) {
      this.notify(deviceId, message);
    }
  }

  isActive(deviceId: string): boolean {
    return this.#sinks.has(deviceId);
  }

  /**
   * Deliver a message to a device. Returns `true` if sent live (the sink
   * encrypts it, which records it in the log), `false` if the device is offline
   * and the message was recorded in the log for later replay.
   */
  notify(deviceId: string, message: unknown): boolean {
    const sink = this.#sinks.get(deviceId);
    if (sink) {
      sink.send(message);
      return true;
    }
    // Offline: record the plaintext so a reconnecting phone replays it (seq > N).
    this.logFor(deviceId).record(Buffer.from(JSON.stringify(message), 'utf-8'));
    return false;
  }
}
