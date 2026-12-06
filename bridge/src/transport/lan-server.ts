/**
 * Direct-LAN server. The phone may connect here without the relay
 * (architecture/02a §5.9.3); the E2EE semantics are identical.
 *
 * Anyone on the network can reach this port, so a socket is held to tight
 * limits until its peer completes the E2EE handshake: a 64 KiB frame cap, at
 * most {@link LAN_MAX_UNAUTHENTICATED_SOCKETS} such sockets at once, and the
 * handshake deadline of the session handler. Every socket's unsent backlog is
 * bounded (`MAX_SOCKET_BUFFERED_BYTES`).
 *
 * It is an `http.Server` with a WebSocket server attached: WS upgrades carry the
 * E2EE session (the primary path), and a single plain-HTTP route —
 * `GET /pair/resolve?code=<code>` — backs manual-code pairing (the phone trades a
 * code shown on the PC for the pairing payload; see `pairing/pairing-code-service.ts`).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { MessageIO } from './message-io.js';
import { wsToMessageIO } from './ws-adapter.js';

/**
 * Largest frame a socket may send before it completes the E2EE handshake. A
 * handshake frame is well under 1 KiB; anything near this is not a phone.
 */
export const LAN_PRE_AUTH_MAX_FRAME_BYTES = 64 * 1024;

/**
 * Largest frame a paired phone may send. A `turn/send` carries its attachments
 * inline (base64 inside the JSON inside the base64 envelope, about 1.8× their
 * size), so this stays at the size `ws` allowed before it was set explicitly.
 */
export const LAN_MAX_FRAME_BYTES = 100 * 1024 * 1024;

/**
 * Sockets that may be open at once without having completed the handshake.
 * Beyond it a new socket is closed at once, so whoever can reach the port
 * cannot hold an unbounded number of them open.
 */
export const LAN_MAX_UNAUTHENTICATED_SOCKETS = 16;

/** Result of a `/pair/resolve` lookup: an HTTP status + JSON body to return. */
export interface PairResolveResult {
  status: number;
  json: unknown;
}

export interface LanServerOptions {
  port: number;
  host?: string;
  /** A phone connected from [remoteAddress] (its IP, as the socket reports it). */
  onConnection: (io: MessageIO, remoteAddress: string) => void;
  /**
   * Optional handler for `GET /pair/resolve?code=…` (manual-code pairing). Given
   * the submitted code and the client IP, returns the HTTP status + JSON body.
   * Omitted → the route 404s.
   */
  onPairResolve?: (code: string, ip: string) => PairResolveResult;
}

export interface LanServerHandle {
  port: number;
  close(): Promise<void>;
}

export function startLanServer(options: LanServerOptions): Promise<LanServerHandle> {
  return new Promise((resolve, reject) => {
    const httpServer = createServer((req, res) => handleHttp(req, res, options));
    // Strangers get the small frame cap; a socket's cap is raised once its
    // peer authenticates (`wsToMessageIO` → `markAuthenticated`).
    const wss = new WebSocketServer({
      server: httpServer,
      maxPayload: LAN_PRE_AUTH_MAX_FRAME_BYTES,
    });
    const unauthenticated = new Set<WebSocket>();
    wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      // A protocol error (a frame over the cap, a bad opcode) is reported as
      // 'error' and then 'close'; unheard, it would throw and stop the bridge.
      ws.on('error', () => undefined);
      if (unauthenticated.size >= LAN_MAX_UNAUTHENTICATED_SOCKETS) {
        ws.close(1013, 'too many pending handshakes');
        return;
      }
      unauthenticated.add(ws);
      ws.on('close', () => unauthenticated.delete(ws));
      const io = wsToMessageIO(ws, {
        authenticatedMaxPayload: LAN_MAX_FRAME_BYTES,
        onAuthenticated: () => unauthenticated.delete(ws),
      });
      options.onConnection(io, req.socket.remoteAddress ?? '');
    });

    const onError = (err: Error): void => reject(err);
    httpServer.once('error', onError);
    httpServer.listen(options.port, options.host, () => {
      httpServer.removeListener('error', onError);
      const address = httpServer.address();
      const port = typeof address === 'object' && address !== null ? address.port : options.port;
      resolve({
        port,
        close: () =>
          new Promise<void>((res) => {
            wss.close(() => httpServer.close(() => res()));
          }),
      });
    });
  });
}

function handleHttp(req: IncomingMessage, res: ServerResponse, options: LanServerOptions): void {
  const send = (status: number, json: unknown): void => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(json));
  };
  let url: URL;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    send(400, { error: 'bad_request' });
    return;
  }
  if (req.method !== 'GET' || url.pathname !== '/pair/resolve') {
    send(404, { error: 'not_found' });
    return;
  }
  if (!options.onPairResolve) {
    send(404, { error: 'pairing_disabled' });
    return;
  }
  const code = url.searchParams.get('code');
  if (!code) {
    send(400, { error: 'missing_code' });
    return;
  }
  const ip = req.socket.remoteAddress ?? 'unknown';
  const result = options.onPairResolve(code, ip);
  send(result.status, result.json);
}
