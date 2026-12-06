/**
 * Runs the push gateway Worker locally on the real Workers runtime (workerd,
 * through Miniflare) — the same bundle the publisher deploys. Every request
 * the Worker makes to the outside (Google's OAuth and FCM endpoints) goes to
 * [upstream] instead, so tests prove the gateway's behaviour and the exact
 * messages it would send without ever calling Google or Apple.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Miniflare,
  Response as MiniflareResponse,
  type Request as MiniflareRequest,
} from 'miniflare';
import { PUSH_GATEWAY_COMPATIBILITY_DATE } from '@uxnan/shared/push';

/** One request the Worker made to the outside, as the upstream stand-in sees it. */
export interface UpstreamRequest {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

/** What the upstream stand-in answers. */
export interface UpstreamResponse {
  status: number;
  body: unknown;
}

export interface LocalPushGatewayOptions {
  /** The Firebase service account JSON the Worker holds; absent = not configured. */
  serviceAccount?: string;
  /** Answers every outbound request the Worker makes. */
  upstream: (request: UpstreamRequest) => UpstreamResponse | Promise<UpstreamResponse>;
  /** TCP port; 0 (default) picks a free one. */
  port?: number;
}

export interface LocalPushGatewayHandle {
  /** `http://127.0.0.1:<port>` — what a bridge posts to. */
  url: string;
  close(): Promise<void>;
}

/** Absolute path of the built gateway bundle (`npm run build` in `relay/`). */
export function pushGatewayBundlePath(): string {
  return join(
    dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
    'push-gateway',
    'uxnan-push-gateway.js',
  );
}

export async function startLocalPushGateway(
  options: LocalPushGatewayOptions,
): Promise<LocalPushGatewayHandle> {
  const mf = new Miniflare({
    host: '127.0.0.1',
    port: options.port ?? 0,
    modules: [
      {
        type: 'ESModule',
        path: 'uxnan-push-gateway.js',
        contents: readFileSync(pushGatewayBundlePath(), 'utf8'),
      },
    ],
    compatibilityDate: PUSH_GATEWAY_COMPATIBILITY_DATE,
    durableObjects: { LIMITS: { className: 'PushLimiter', useSQLite: true } },
    bindings: options.serviceAccount ? { FCM_SERVICE_ACCOUNT: options.serviceAccount } : {},
    outboundService: async (request: MiniflareRequest) => {
      const answer = await options.upstream({
        url: request.url,
        method: request.method,
        headers: Object.fromEntries(request.headers),
        body: await request.text(),
      });
      return new MiniflareResponse(JSON.stringify(answer.body), {
        status: answer.status,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  const ready = await mf.ready;
  return { url: `http://${ready.host}`, close: () => mf.dispose() };
}
