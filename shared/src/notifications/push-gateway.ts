/**
 * Push gateway protocol v1 — how a bridge hands a sealed push to the blind push
 * gateway, the one Cloudflare Worker the app's publisher runs with the app's
 * Firebase credentials (architecture/02a §5.10.2).
 *
 * The gateway is a forwarder that cannot read what it forwards: a request
 * carries the phone's push token and the sealed bytes of `push-payload.ts`,
 * and the gateway turns them into one FCM HTTP v1 message — data-only on
 * Android, an alert with fixed generic text and `mutable-content` on iOS.
 *
 * A request is signed by the bridge's Ed25519 identity key over
 * {@link pushSigningMessage}: the route, the gateway's host, the key, a
 * timestamp, a one-time nonce and the SHA-256 of the exact body. The gateway
 * refuses a timestamp outside {@link PUSH_GATEWAY_CLOCK_SKEW_MS} of its own
 * clock and answers with its clock (`now`) so the bridge can correct its
 * offset and retry — two clocks never agree, so the bridge learns the
 * difference instead of trusting its own. A nonce is accepted once.
 *
 * Runtime-agnostic (no Node built-ins, no Ajv: Workers forbid code generation),
 * so the gateway Worker, the bridge and the tests share it
 * (`@uxnan/shared/push`).
 */
import { PUSH_MAX_SEALED_CHARS, type PushPlatform } from './push-payload.js';

export * from './push-payload.js';

/** Wire version of the gateway protocol. */
export const PUSH_GATEWAY_PROTOCOL_VERSION = 1;

/** Name of the Worker the publisher deploys. */
export const PUSH_GATEWAY_WORKER_NAME = 'uxnan-push-gateway';

/** Workers compatibility date the gateway is deployed (and tested) with. */
export const PUSH_GATEWAY_COMPATIBILITY_DATE = '2026-07-01';

/** `GET` — `{ name, protocol, version, configured }`. */
export const PUSH_GATEWAY_VERSION_PATH = '/v1/version';

/** `POST` — one signed push. */
export const PUSH_GATEWAY_PUSH_PATH = '/v1/push';

/** Headers of a signed push request. */
export const PUSH_GATEWAY_HEADERS = {
  /** The bridge's Ed25519 public key, hex. */
  key: 'x-uxnan-key',
  /** The bridge's clock, corrected by the offset it learned, in Unix ms. */
  timestamp: 'x-uxnan-timestamp',
  /** 32 lowercase hex, never reused. */
  nonce: 'x-uxnan-nonce',
  /** Ed25519 signature (hex) of {@link pushSigningMessage}. */
  sig: 'x-uxnan-sig',
} as const;

/** How far a request's timestamp may be from the gateway's clock. */
export const PUSH_GATEWAY_CLOCK_SKEW_MS = 5 * 60_000;

/** Largest request body the gateway reads, in bytes. */
export const PUSH_GATEWAY_MAX_BODY_BYTES = 8 * 1024;

/** Longest push token the gateway accepts. */
export const PUSH_GATEWAY_MAX_TOKEN_CHARS = 4096;

/** Longest time a push waits for an offline phone (FCM's own ceiling: 28 days). */
export const PUSH_GATEWAY_MAX_TTL_SECONDS = 28 * 24 * 60 * 60;

/** Pushes one bridge key may send per window. */
export const PUSH_GATEWAY_KEY_LIMIT = { count: 60, windowMs: 60_000 } as const;

/** Pushes one phone token may receive per window, from every bridge together. */
export const PUSH_GATEWAY_TOKEN_LIMIT = { count: 30, windowMs: 60_000 } as const;

/** How long the gateway refuses a token FCM reported as gone. */
export const PUSH_GATEWAY_DEAD_TOKEN_MS = 30 * 24 * 60 * 60_000;

/**
 * The fixed text an iOS push shows when the phone cannot replace it with the
 * opened payload. Generic on purpose: Apple reads it in cleartext.
 */
export const PUSH_GATEWAY_IOS_ALERT = {
  title: 'Uxnan',
  body: 'New activity from your agents',
} as const;

/** The body of `POST /v1/push`. */
export interface PushGatewayRequest {
  platform: PushPlatform;
  /** The phone's FCM registration token. */
  token: string;
  /** The sealed payload, base64 (at most {@link PUSH_MAX_SEALED_CHARS}). */
  ciphertext: string;
  /** Pushes with the same key replace each other while undelivered. */
  collapseKey?: string;
  /** How long the push may wait for an offline phone, in seconds. */
  ttl?: number;
  /**
   * Nothing to show: the phone acts on it unseen (a `resolved` push). iOS gets
   * a background push instead of an alert; Android is data-only either way.
   */
  silent?: boolean;
}

/** Why the gateway refused or failed a push. */
export type PushGatewayErrorCode =
  | 'badRequest'
  | 'badSignature'
  | 'clockSkew'
  | 'replayed'
  | 'tooLarge'
  | 'rateLimited'
  | 'unregistered'
  | 'notConfigured'
  | 'upstream';

/** The body of every refusal. */
export interface PushGatewayError {
  error: PushGatewayErrorCode;
  message: string;
  /** `clockSkew`: the gateway's clock, Unix ms. */
  now?: number;
  /** `rateLimited`: how long to wait before the next push. */
  retryAfterMs?: number;
}

/** `GET /v1/version`. */
export interface PushGatewayVersion {
  name: typeof PUSH_GATEWAY_WORKER_NAME;
  protocol: number;
  version: string;
  /** Whether the Worker holds the Firebase credentials it needs to send. */
  configured: boolean;
}

/**
 * The exact UTF-8 string a bridge signs: the protocol, the route, the
 * gateway's host (`hostname[:port]`), the bridge key, the timestamp, the nonce
 * and the SHA-256 (hex) of the body.
 */
export function pushSigningMessage(options: {
  host: string;
  key: string;
  timestamp: number;
  nonce: string;
  bodySha256: string;
}): string {
  return [
    `uxnan-push-v${PUSH_GATEWAY_PROTOCOL_VERSION}`,
    'POST',
    PUSH_GATEWAY_PUSH_PATH,
    options.host,
    options.key,
    String(options.timestamp),
    options.nonce,
    options.bodySha256,
  ].join('|');
}

const TOKEN_RE = /^[A-Za-z0-9_:\-.]+$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const COLLAPSE_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

/** Whether `value` looks like a push token (FCM's alphabet, bounded). */
export function isPushToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= PUSH_GATEWAY_MAX_TOKEN_CHARS &&
    TOKEN_RE.test(value)
  );
}

/** Whether `value` is a collapse key the gateway passes on. */
export function isPushCollapseKey(value: unknown): value is string {
  return typeof value === 'string' && COLLAPSE_RE.test(value);
}

/**
 * Read a push request body, or say why it is not one: `tooLarge` when only the
 * ciphertext is over its cap, `badRequest` for anything else.
 */
export function parsePushGatewayRequest(
  value: unknown,
): { ok: true; request: PushGatewayRequest } | { ok: false; error: 'badRequest' | 'tooLarge' } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, error: 'badRequest' };
  }
  const v = value as Record<string, unknown>;
  const platform = v['platform'];
  if (platform !== 'android' && platform !== 'ios') return { ok: false, error: 'badRequest' };
  if (!isPushToken(v['token'])) return { ok: false, error: 'badRequest' };
  const ciphertext = v['ciphertext'];
  if (typeof ciphertext !== 'string' || ciphertext.length === 0) {
    return { ok: false, error: 'badRequest' };
  }
  if (ciphertext.length > PUSH_MAX_SEALED_CHARS) return { ok: false, error: 'tooLarge' };
  if (ciphertext.length % 4 !== 0 || !BASE64_RE.test(ciphertext)) {
    return { ok: false, error: 'badRequest' };
  }
  const request: PushGatewayRequest = { platform, token: v['token'], ciphertext };
  if (v['collapseKey'] !== undefined) {
    if (!isPushCollapseKey(v['collapseKey'])) return { ok: false, error: 'badRequest' };
    request.collapseKey = v['collapseKey'];
  }
  if (v['ttl'] !== undefined) {
    const ttl = v['ttl'];
    if (
      typeof ttl !== 'number' ||
      !Number.isInteger(ttl) ||
      ttl < 0 ||
      ttl > PUSH_GATEWAY_MAX_TTL_SECONDS
    ) {
      return { ok: false, error: 'badRequest' };
    }
    request.ttl = ttl;
  }
  if (v['silent'] !== undefined) {
    if (typeof v['silent'] !== 'boolean') return { ok: false, error: 'badRequest' };
    if (v['silent']) request.silent = true;
  }
  return { ok: true, request };
}

/** The `https://` origin of a gateway URL (no path, no trailing slash), or `null`. */
export function pushGatewayOrigin(url: string): string | null {
  try {
    const parsed = new URL(url);
    const local = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && local)) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}
