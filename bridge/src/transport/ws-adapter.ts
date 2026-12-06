/**
 * Adapts a `ws` WebSocket to the {@link MessageIO} interface.
 */
import type { RawData, WebSocket } from 'ws';
import type { MessageIO } from './message-io.js';

/**
 * A socket that has more than this many bytes queued unsent is not keeping up;
 * it is closed (1013, "try again later") rather than left to grow the bridge's
 * memory without bound. Nothing is lost: the peer reconnects and catches up
 * from its outbound log. Shared by every socket the bridge writes to.
 */
export const MAX_SOCKET_BUFFERED_BYTES = 64 * 1024 * 1024;

export function rawDataToBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data as ArrayBuffer);
}

export interface WsMessageIOOptions {
  /** Raise the socket's frame cap to this once the peer is authenticated. */
  authenticatedMaxPayload?: number;
  /** Called once when the peer is authenticated. */
  onAuthenticated?: () => void;
}

export function wsToMessageIO(ws: WebSocket, options: WsMessageIOOptions = {}): MessageIO {
  let authenticated = false;
  // Surfaced as 'close'; an unheard 'error' would throw out of the socket.
  ws.on('error', () => undefined);
  return {
    send: (bytes) => {
      if (ws.readyState !== ws.OPEN) return;
      if (ws.bufferedAmount > MAX_SOCKET_BUFFERED_BYTES) {
        ws.close(1013, 'peer too slow');
        return;
      }
      ws.send(bytes, { binary: true });
    },
    onMessage: (listener) => ws.on('message', (data: RawData) => listener(rawDataToBuffer(data))),
    onClose: (listener) => ws.on('close', () => listener()),
    close: () => ws.close(),
    markAuthenticated: () => {
      if (authenticated) return;
      authenticated = true;
      if (options.authenticatedMaxPayload !== undefined) {
        setMaxPayload(ws, options.authenticatedMaxPayload);
      }
      options.onAuthenticated?.();
    },
  };
}

/**
 * Change the largest frame an open socket accepts. `ws` fixes the cap when the
 * socket is created and has no public setter, so this writes the receiver's
 * own limit — the one field `ws` checks on every frame. `lan-server.test.ts`
 * proves a frame over the pre-authentication cap is refused and one under the
 * raised cap is accepted, so a `ws` release that moves the field fails there,
 * not silently. Returns whether the cap was changed.
 */
export function setMaxPayload(ws: WebSocket, bytes: number): boolean {
  const receiver = (ws as unknown as { _receiver?: { _maxPayload?: unknown } })._receiver;
  if (!receiver || typeof receiver._maxPayload !== 'number') return false;
  receiver._maxPayload = bytes;
  return true;
}
