/**
 * Uxnan relay — a Cloudflare Worker the bridge deploys into the user's OWN
 * account. It does two things, and can read neither:
 *
 * - It pairs a phone with that user's bridge when they are on different
 *   networks and then forwards their frames blindly: everything after the
 *   relay's own auth step is the E2EE handshake and AES-256-GCM envelopes.
 *   One Durable Object ({@link RelayRoom}) per bridge `routingId` holds that
 *   bridge's sockets (architecture/02a §5.10.1).
 * - It serves shared links: one Durable Object ({@link ShareVault}) per share
 *   keeps the ciphertext a bridge sealed, and a static viewer page opens it in
 *   the reader's browser with the key from the link's fragment, which never
 *   reaches the Worker (§5.10.4).
 *
 * Routes and frames: `@uxnan/shared/relay`.
 */
import {
  RELAY_PROTOCOL_VERSION,
  RELAY_WORKER_NAME,
  SHARE_PROTOCOL_VERSION,
  parseRelayPath,
  parseSharePath,
} from '@uxnan/shared/relay';
import type { RelayEnv } from './room.js';
import type { ShareEnv } from './share-vault.js';
import { framePage, viewerPage, viewerResource, viewerScript, viewerStyle } from './viewer/page.js';

export { RelayRoom } from './room.js';
export { ShareVault } from './share-vault.js';

/** Injected by the build (`scripts/build.mjs`) from `relay/package.json`. */
declare const RELAY_BUILD_VERSION: string;
/** The viewer page's script, bundled by the build from `src/viewer/client.ts`. */
declare const SHARE_VIEWER_JS: string;

type Env = RelayEnv & ShareEnv;

export default {
  fetch(request: Request, env: Env): Promise<Response> | Response {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/v1/version') {
      return Response.json({
        name: RELAY_WORKER_NAME,
        protocol: RELAY_PROTOCOL_VERSION,
        version: RELAY_BUILD_VERSION,
        shares: SHARE_PROTOCOL_VERSION,
      });
    }
    const resource = viewerResource(url.pathname);
    if (resource) {
      if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405 });
      if (resource === 'script') return viewerScript(SHARE_VIEWER_JS);
      if (resource === 'style') return viewerStyle();
      return framePage();
    }
    const share = parseSharePath(url.pathname);
    if (share) {
      if (share.route === 'viewer') {
        return request.method === 'GET'
          ? viewerPage()
          : new Response('Method Not Allowed', { status: 405 });
      }
      return env.SHARES.get(env.SHARES.idFromName(share.shareId)).fetch(request);
    }
    const route = parseRelayPath(url.pathname);
    if (!route) return new Response('Not Found', { status: 404 });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Upgrade Required', { status: 426 });
    }
    const room = env.RELAY.get(env.RELAY.idFromName(route.routingId));
    return room.fetch(request);
  },
} satisfies ExportedHandler<Env>;
