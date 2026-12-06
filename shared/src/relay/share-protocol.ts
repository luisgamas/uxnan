/**
 * Shared links — what the bridge stores on the user's own relay Worker and how
 * a browser opens it (architecture/02a §5.10.4).
 *
 * A share is an artifact (an agent view, an HTML or a Markdown file) sealed by
 * the bridge with AES-256-GCM under a key only the link carries:
 *
 *   https://<worker>.<subdomain>.workers.dev/s/<shareId>#<key>
 *
 * The fragment (`#<key>`) never leaves the browser, so the Worker stores and
 * serves ciphertext it cannot open. Its viewer page fetches that ciphertext,
 * opens it with {@link openSharePayload} and draws the page in a sandboxed,
 * network-less frame.
 *
 * Writes (publish, replace, delete) are signed with the bridge's Ed25519 host
 * key over {@link shareSigningMessage}, bound to a one-time challenge the
 * share's Durable Object issued, the Worker's host and the exact body — so a
 * signature cannot be replayed, moved to another share or reused with other
 * content.
 *
 * Like the relay protocol this file is runtime-agnostic (WebCrypto and the
 * Compression Streams API only, no Node built-ins), so the Worker, its viewer
 * page, the bridge and the tests run the same code.
 */

/** Version of the sealed envelope and of the signed write protocol. */
export const SHARE_PROTOCOL_VERSION = 1;

/** Largest artifact a share holds, in UTF-8 bytes of its HTML (before sealing). */
export const SHARE_MAX_ARTIFACT_BYTES = 10 * 1024 * 1024;

/**
 * Largest sealed body the Worker accepts. The payload is compressed before it
 * is sealed, so an artifact at {@link SHARE_MAX_ARTIFACT_BYTES} always fits;
 * the margin covers the envelope and a payload that does not compress.
 */
export const SHARE_MAX_SEALED_BYTES = SHARE_MAX_ARTIFACT_BYTES + 64 * 1024;

/**
 * The Worker stores a sealed body in rows of at most this many bytes: a
 * Durable Object's SQLite value has a size cap, and 1 MiB stays well under it.
 */
export const SHARE_CHUNK_BYTES = 1024 * 1024;

/** Longest a share may live before the Worker deletes it (an age, not a date). */
export const SHARE_MAX_EXPIRY_MS = 365 * 24 * 60 * 60_000;

/** How long a write challenge stays usable. */
export const SHARE_CHALLENGE_TTL_MS = 60_000;

/** Most unused challenges one share holds at a time. */
export const SHARE_MAX_OPEN_CHALLENGES = 16;

/** The headers a signed write carries. */
export const SHARE_HEADERS = {
  /** The bridge's Ed25519 host key (hex). */
  key: 'x-uxnan-key',
  /** The challenge this write answers. */
  nonce: 'x-uxnan-nonce',
  /** Ed25519 signature (hex) of {@link shareSigningMessage}. */
  sig: 'x-uxnan-sig',
  /** Publish only: delete the share this many ms after it is stored. */
  expiresIn: 'x-uxnan-expires-in',
} as const;

/** The writes a bridge signs. */
export type ShareWriteOp = 'put' | 'delete';

/** Routes the Worker serves for shares. */
export type ShareRoute =
  | { route: 'viewer'; shareId: string }
  | { route: 'content'; shareId: string }
  | { route: 'challenge'; shareId: string };

/** Static resources of the viewer page. */
export const SHARE_VIEWER_SCRIPT_PATH = '/v1/share-viewer.js';
export const SHARE_VIEWER_STYLE_PATH = '/v1/share-viewer.css';
/** The sandboxed document a share is drawn in. */
export const SHARE_FRAME_PATH = '/v1/share-frame';

/** A share id: 32 lowercase hex characters (128 random bits). */
export function isShareId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{32}$/.test(value);
}

/** The page a person opens: `/s/<shareId>`. */
export function shareViewerPath(shareId: string): string {
  return `/s/${shareId}`;
}

/** Where the sealed body lives: `GET` reads it, signed `PUT`/`DELETE` write it. */
export function shareContentPath(shareId: string): string {
  return `/v1/shares/${shareId}`;
}

/** `POST` here to get a one-time challenge for a write. */
export function shareChallengePath(shareId: string): string {
  return `/v1/shares/${shareId}/challenge`;
}

/** Parse a request path into a share route, or `null`. */
export function parseSharePath(pathname: string): ShareRoute | null {
  const parts = pathname.split('/');
  if (parts[0] !== '') return null;
  if (parts.length === 3 && parts[1] === 's' && isShareId(parts[2])) {
    return { route: 'viewer', shareId: parts[2] };
  }
  if (parts[1] !== 'v1' || parts[2] !== 'shares' || !isShareId(parts[3])) return null;
  if (parts.length === 4) return { route: 'content', shareId: parts[3] };
  if (parts.length === 5 && parts[4] === 'challenge') {
    return { route: 'challenge', shareId: parts[3] };
  }
  return null;
}

/**
 * The exact UTF-8 string a bridge signs for a write. It binds the operation,
 * the Worker's host (`hostname[:port]`), the share, the one-time challenge,
 * the SHA-256 (hex) of the body (empty for a delete) and the requested expiry
 * (empty for none).
 */
export function shareSigningMessage(options: {
  op: ShareWriteOp;
  host: string;
  shareId: string;
  nonce: string;
  bodySha256: string;
  expiresInMs?: number;
}): string {
  return [
    `uxnan-share-v${SHARE_PROTOCOL_VERSION}`,
    options.op,
    options.host,
    options.shareId,
    options.nonce,
    options.bodySha256,
    options.expiresInMs === undefined ? '' : String(options.expiresInMs),
  ].join('|');
}

/** Whether `value` is an expiry a publish may ask for: whole ms, 1 s to {@link SHARE_MAX_EXPIRY_MS}. */
export function isShareExpiry(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1_000 &&
    value <= SHARE_MAX_EXPIRY_MS
  );
}

// --- The sealed payload -------------------------------------------------------

/** What a share holds, before sealing. */
export interface SharePayload {
  v: 1;
  /** Shown as the page title. */
  title: string;
  /** One self-contained HTML document. */
  html: string;
}

/** A share key: 32 bytes. */
export const SHARE_KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** The WebCrypto `SubtleCrypto` the functions below need (Node's, a browser's, a Worker's). */
export type ShareSubtle = typeof globalThis.crypto.subtle;

function subtleOrDefault(subtle?: ShareSubtle): ShareSubtle {
  const found = subtle ?? globalThis.crypto?.subtle;
  if (!found) throw new Error('WebCrypto is not available');
  return found;
}

function aad(shareId: string): Uint8Array {
  return new TextEncoder().encode(`uxnan-share-v${SHARE_PROTOCOL_VERSION}|${shareId}`);
}

/**
 * The key of one share: HKDF-SHA256 over the bridge's share master secret,
 * with the share id as `info`. The bridge keeps only the master secret (in the
 * system keyring) and derives each link's key again when it needs it.
 */
export async function deriveShareKey(
  masterSecret: Uint8Array,
  shareId: string,
  subtle?: ShareSubtle,
): Promise<Uint8Array> {
  const s = subtleOrDefault(subtle);
  const ikm = await s.importKey('raw', masterSecret, 'HKDF', false, ['deriveBits']);
  const bits = await s.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(`uxnan-share-v${SHARE_PROTOCOL_VERSION}`),
      info: new TextEncoder().encode(shareId),
    },
    ikm,
    SHARE_KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Seal a payload for [shareId]: gzip its JSON, then AES-256-GCM with a random
 * 96-bit IV and the share id as additional data. Wire form:
 * `version (1 byte) | IV (12) | ciphertext and tag`.
 */
export async function sealSharePayload(
  key: Uint8Array,
  shareId: string,
  payload: SharePayload,
  subtle?: ShareSubtle,
): Promise<Uint8Array> {
  if (key.length !== SHARE_KEY_BYTES) throw new Error('a share key is 32 bytes');
  const s = subtleOrDefault(subtle);
  const plain = await gzip(new TextEncoder().encode(JSON.stringify(payload)));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const aesKey = await s.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(
    await s.encrypt({ name: 'AES-GCM', iv, additionalData: aad(shareId) }, aesKey, plain),
  );
  const out = new Uint8Array(1 + IV_BYTES + sealed.length);
  out[0] = SHARE_PROTOCOL_VERSION;
  out.set(iv, 1);
  out.set(sealed, 1 + IV_BYTES);
  return out;
}

/**
 * Open what {@link sealSharePayload} sealed. Throws when the key is wrong, the
 * body was changed or moved to another share, or the payload is malformed.
 * This is the one decrypt path: the viewer page runs this same function.
 */
export async function openSharePayload(
  key: Uint8Array,
  shareId: string,
  sealed: Uint8Array,
  subtle?: ShareSubtle,
): Promise<SharePayload> {
  if (key.length !== SHARE_KEY_BYTES) throw new Error('a share key is 32 bytes');
  if (sealed.length < 1 + IV_BYTES + TAG_BYTES || sealed[0] !== SHARE_PROTOCOL_VERSION) {
    throw new Error('not a sealed share');
  }
  const s = subtleOrDefault(subtle);
  const aesKey = await s.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
  const plain = await s.decrypt(
    { name: 'AES-GCM', iv: sealed.subarray(1, 1 + IV_BYTES), additionalData: aad(shareId) },
    aesKey,
    sealed.subarray(1 + IV_BYTES),
  );
  const json = new TextDecoder().decode(await gunzip(new Uint8Array(plain)));
  const value = JSON.parse(json) as Partial<SharePayload>;
  if (value.v !== 1 || typeof value.title !== 'string' || typeof value.html !== 'string') {
    throw new Error('the share payload is malformed');
  }
  return { v: 1, title: value.title, html: value.html };
}

async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new CompressionStream('gzip'));
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new DecompressionStream('gzip'));
}

async function pipe(
  bytes: Uint8Array,
  transform: { writable: WritableStream<Uint8Array>; readable: ReadableStream<Uint8Array> },
): Promise<Uint8Array> {
  const writer = transform.writable.getWriter();
  void writer.write(bytes).catch(() => undefined);
  void writer.close().catch(() => undefined);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = transform.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

// --- Links ----------------------------------------------------------------------

/** A key as the link's fragment carries it: base64url, no padding (43 chars). */
export function encodeShareKey(key: Uint8Array): string {
  let binary = '';
  for (const byte of key) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The key a fragment carries, or `null` when it is not one. */
export function decodeShareKey(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(text)) return null;
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '=');
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out.length === SHARE_KEY_BYTES ? out : null;
}

/**
 * The link to a share on the Worker at [origin] (`https://…`, or the relay's
 * `wss://…` URL, which is turned into its `https://` origin).
 */
export function shareLink(origin: string, shareId: string, key: Uint8Array): string {
  const base = origin.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/\/+$/, '');
  return `${base}${shareViewerPath(shareId)}#${encodeShareKey(key)}`;
}
