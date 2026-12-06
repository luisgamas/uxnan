/**
 * Uxnan push gateway — the one Cloudflare Worker the app's publisher deploys,
 * so that phones installed from the stores get background push from any
 * user's bridge without that bridge holding the app's Firebase credentials
 * (architecture/02a §5.10.2).
 *
 * It is a blind forwarder: a bridge sends a phone's push token and a payload
 * sealed to that phone's push key, and the gateway turns them into one FCM
 * HTTP v1 message. It cannot read the payload and keeps no token: what it
 * stores is a bridge key's recent nonces and, for a token FCM called gone,
 * the token's SHA-256 and when to stop refusing it.
 *
 * Every push is signed by the bridge's Ed25519 identity key over the route,
 * the gateway's host, a timestamp, a one-time nonce and the body's SHA-256
 * (`pushSigningMessage`). Signatures give each bridge a stable identity to
 * rate-limit, not a permission: anyone may run a bridge, so the limits that
 * protect a phone are per token, and a push nobody sealed to the phone's key
 * is dropped by the phone unseen.
 *
 * Routes and limits: `@uxnan/shared/push`.
 */
import {
  PUSH_GATEWAY_CLOCK_SKEW_MS,
  PUSH_GATEWAY_HEADERS,
  PUSH_GATEWAY_MAX_BODY_BYTES,
  PUSH_GATEWAY_PROTOCOL_VERSION,
  PUSH_GATEWAY_PUSH_PATH,
  PUSH_GATEWAY_VERSION_PATH,
  PUSH_GATEWAY_WORKER_NAME,
  isPushPublicKeyHex,
  parsePushGatewayRequest,
  pushSigningMessage,
  type PushGatewayError,
  type PushGatewayErrorCode,
  type PushGatewayVersion,
} from '@uxnan/shared/push';
import { sha256Hex, verifyEd25519 } from '../crypto.js';
import { FcmClient, parseServiceAccount, type FetchLike } from './fcm.js';
import { keyLimiterName, tokenLimiterName, type Admission, type LimiterEnv } from './limiter.js';

export { PushLimiter } from './limiter.js';

/** Injected by the build (`scripts/build.mjs`) from `relay/package.json`. */
declare const PUSH_GATEWAY_BUILD_VERSION: string;

export interface PushGatewayEnv extends LimiterEnv {
  /** The Firebase service account JSON (a Worker secret). */
  FCM_SERVICE_ACCOUNT?: string;
}

const NONCE_RE = /^[0-9a-f]{32}$/;
const SIG_RE = /^[0-9a-f]{128}$/;
const TIMESTAMP_RE = /^[0-9]{1,16}$/;

/** One client per service account per isolate, so its access token is reused. */
let client: { raw: string; fcm: FcmClient } | undefined;

function fcmFor(raw: string): FcmClient | null {
  if (client?.raw === raw) return client.fcm;
  const account = parseServiceAccount(raw);
  if (!account) return null;
  const fetchUpstream: FetchLike = (input, init) => fetch(input, init);
  client = { raw, fcm: new FcmClient(account, { fetch: fetchUpstream }) };
  return client.fcm;
}

export default {
  async fetch(request: Request, env: PushGatewayEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === PUSH_GATEWAY_VERSION_PATH) {
      if (request.method !== 'GET') return refuse(405, 'badRequest', 'use GET');
      return Response.json(
        {
          name: PUSH_GATEWAY_WORKER_NAME,
          protocol: PUSH_GATEWAY_PROTOCOL_VERSION,
          version: PUSH_GATEWAY_BUILD_VERSION,
          configured: parseServiceAccount(env.FCM_SERVICE_ACCOUNT) !== null,
        } satisfies PushGatewayVersion,
        { headers: { 'cache-control': 'no-store' } },
      );
    }
    if (url.pathname !== PUSH_GATEWAY_PUSH_PATH) return refuse(404, 'badRequest', 'not found');
    if (request.method !== 'POST') return refuse(405, 'badRequest', 'use POST');
    return push(request, url, env);
  },
} satisfies ExportedHandler<PushGatewayEnv>;

async function push(request: Request, url: URL, env: PushGatewayEnv): Promise<Response> {
  const fcm = env.FCM_SERVICE_ACCOUNT ? fcmFor(env.FCM_SERVICE_ACCOUNT) : null;
  if (!fcm) return refuse(503, 'notConfigured', 'this gateway has no push credentials');

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > PUSH_GATEWAY_MAX_BODY_BYTES) return refuse(413, 'tooLarge', 'body too large');
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength > PUSH_GATEWAY_MAX_BODY_BYTES) {
    return refuse(413, 'tooLarge', 'body too large');
  }

  // Who is asking, and is this request theirs, now, once?
  const key = request.headers.get(PUSH_GATEWAY_HEADERS.key) ?? '';
  const rawTimestamp = request.headers.get(PUSH_GATEWAY_HEADERS.timestamp) ?? '';
  const nonce = request.headers.get(PUSH_GATEWAY_HEADERS.nonce) ?? '';
  const sig = request.headers.get(PUSH_GATEWAY_HEADERS.sig) ?? '';
  if (
    !isPushPublicKeyHex(key) ||
    !TIMESTAMP_RE.test(rawTimestamp) ||
    !NONCE_RE.test(nonce) ||
    !SIG_RE.test(sig)
  ) {
    return refuse(401, 'badSignature', 'a push needs key, timestamp, nonce and signature headers');
  }
  const timestamp = Number(rawTimestamp);
  const now = Date.now();
  if (Math.abs(now - timestamp) > PUSH_GATEWAY_CLOCK_SKEW_MS) {
    return refuse(401, 'clockSkew', "the timestamp is too far from the gateway's clock", { now });
  }
  const message = pushSigningMessage({
    host: url.host,
    key,
    timestamp,
    nonce,
    bodySha256: await sha256Hex(body),
  });
  if (!(await verifyEd25519(key, sig, message))) {
    return refuse(401, 'badSignature', 'bad signature');
  }

  let parsed: ReturnType<typeof parsePushGatewayRequest>;
  try {
    parsed = parsePushGatewayRequest(JSON.parse(new TextDecoder().decode(body)));
  } catch {
    parsed = { ok: false, error: 'badRequest' };
  }
  if (!parsed.ok) {
    return parsed.error === 'tooLarge'
      ? refuse(413, 'tooLarge', 'the sealed payload is too large')
      : refuse(400, 'badRequest', 'not a push request');
  }
  const push = parsed.request;

  const keyGate = env.LIMITS.get(env.LIMITS.idFromName(keyLimiterName(key)));
  const byKey = await keyGate.admitKey(nonce, timestamp);
  if (!byKey.ok) return refuseAdmission(byKey);
  const tokenGate = env.LIMITS.get(
    env.LIMITS.idFromName(tokenLimiterName(await sha256Hex(push.token))),
  );
  const byToken = await tokenGate.admitToken();
  if (!byToken.ok) return refuseAdmission(byToken);

  let outcome: Awaited<ReturnType<FcmClient['send']>>;
  try {
    outcome = await fcm.send(push);
  } catch {
    return refuse(502, 'upstream', 'the push service refused the gateway credentials');
  }
  if (outcome.kind === 'unregistered') {
    await tokenGate.markDead();
    return refuse(410, 'unregistered', 'the push service no longer knows this token');
  }
  if (outcome.kind === 'failed') {
    return refuse(502, 'upstream', `the push service answered ${outcome.status}`);
  }
  return Response.json({ delivered: true }, { headers: { 'cache-control': 'no-store' } });
}

function refuseAdmission(admission: Exclude<Admission, { ok: true }>): Response {
  switch (admission.reason) {
    case 'replayed':
      return refuse(409, 'replayed', 'this nonce was already used');
    case 'unregistered':
      return refuse(410, 'unregistered', 'the push service no longer knows this token');
    case 'rateLimited':
      return refuse(429, 'rateLimited', 'too many pushes; slow down', {
        retryAfterMs: admission.retryAfterMs,
      });
  }
}

function refuse(
  status: number,
  error: PushGatewayErrorCode,
  message: string,
  extra: Pick<PushGatewayError, 'now' | 'retryAfterMs'> = {},
): Response {
  const headers: Record<string, string> = { 'cache-control': 'no-store' };
  if (extra.retryAfterMs !== undefined) {
    headers['retry-after'] = String(Math.ceil(extra.retryAfterMs / 1000));
  }
  return Response.json({ error, message, ...extra } satisfies PushGatewayError, {
    status,
    headers,
  });
}
