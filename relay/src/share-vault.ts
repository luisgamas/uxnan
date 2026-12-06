/**
 * One Durable Object per shared link (`idFromName(shareId)`): it keeps the
 * sealed body the bridge uploaded and hands it to anyone who asks — the key
 * that opens it is in the link's fragment, which never reaches this Worker.
 *
 * What it stores, in its own SQLite: the owner's host key, the revision, the
 * size, when it expires, and the ciphertext split in rows of at most
 * `SHARE_CHUNK_BYTES`. Nothing it could read. An expired share is deleted by
 * the object's alarm (and refused before the alarm runs).
 *
 * Writes are signed by a bridge whose host key the Worker serves
 * (`UXNAN_HOST_KEYS`); the first publish binds the share to that key, and only
 * it may replace or delete the share after. Each signature answers a one-time
 * challenge this object issued, kept in memory only: an unauthenticated caller
 * can make it hand out challenges, never write to its storage.
 */
import { DurableObject } from 'cloudflare:workers';
import {
  SHARE_CHALLENGE_TTL_MS,
  SHARE_CHUNK_BYTES,
  SHARE_HEADERS,
  SHARE_MAX_OPEN_CHALLENGES,
  SHARE_MAX_SEALED_BYTES,
  SHARE_PROTOCOL_VERSION,
  isEd25519PublicKeyHex,
  isShareExpiry,
  parseSharePath,
  shareSigningMessage,
  type ShareWriteOp,
} from '@uxnan/shared/relay';
import { parseHostKeys, randomHex, sha256Hex, verifyEd25519 } from './crypto.js';

export interface ShareEnv {
  SHARES: DurableObjectNamespace<ShareVault>;
  /** Comma-separated Ed25519 public keys (hex) of the bridges allowed to publish. */
  UXNAN_HOST_KEYS?: string;
}

interface ShareMeta {
  owner: string;
  revision: number;
  bytes: number;
  expires_at: number | null;
}

const NONCE_RE = /^[0-9a-f]{64}$/;
const SIG_RE = /^[0-9a-f]{128}$/;

export class ShareVault extends DurableObject<ShareEnv> {
  readonly #sql: SqlStorage;
  /** Open challenges: nonce → when it stops being accepted. Memory only. */
  readonly #challenges = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: ShareEnv) {
    super(ctx, env);
    this.#sql = ctx.storage.sql;
  }

  /**
   * The tables are made by the first signed write, never by a read: anyone
   * may ask for any share id, and asking must not leave anything stored.
   */
  #createTables(): void {
    this.#sql.exec(
      `CREATE TABLE IF NOT EXISTS share (id INTEGER PRIMARY KEY CHECK (id = 1), owner TEXT NOT NULL, revision INTEGER NOT NULL, bytes INTEGER NOT NULL, expires_at INTEGER)`,
    );
    this.#sql.exec(
      `CREATE TABLE IF NOT EXISTS chunks (idx INTEGER PRIMARY KEY, data BLOB NOT NULL)`,
    );
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const route = parseSharePath(url.pathname);
    if (!route || route.route === 'viewer') return error(404, 'not found');
    if (route.route === 'challenge') {
      return request.method === 'POST' ? this.#challenge() : error(405, 'use POST');
    }
    switch (request.method) {
      case 'GET':
        return this.#read();
      case 'PUT':
        return this.#write(request, url, route.shareId);
      case 'DELETE':
        return this.#delete(request, url, route.shareId);
      default:
        return error(405, 'use GET, PUT or DELETE');
    }
  }

  /** Deletes the share once it has expired. */
  override async alarm(): Promise<void> {
    const meta = this.#meta();
    if (meta?.expires_at != null && meta.expires_at > Date.now()) {
      await this.ctx.storage.setAlarm(meta.expires_at);
      return;
    }
    if (meta) await this.#wipe();
  }

  #challenge(): Response {
    const now = Date.now();
    for (const [nonce, until] of this.#challenges) if (until <= now) this.#challenges.delete(nonce);
    if (this.#challenges.size >= SHARE_MAX_OPEN_CHALLENGES) {
      return error(429, 'too many open challenges; try again in a minute');
    }
    const nonce = randomHex(32);
    this.#challenges.set(nonce, now + SHARE_CHALLENGE_TTL_MS);
    return Response.json({ nonce }, { headers: { 'cache-control': 'no-store' } });
  }

  async #read(): Promise<Response> {
    const meta = await this.#current();
    if (!meta) return error(404, 'this share does not exist, expired or was revoked');
    const rows = this.#sql
      .exec<{ data: ArrayBuffer }>(`SELECT data FROM chunks ORDER BY idx`)
      .toArray();
    const body = new Uint8Array(rows.reduce((n, r) => n + r.data.byteLength, 0));
    let at = 0;
    for (const row of rows) {
      body.set(new Uint8Array(row.data), at);
      at += row.data.byteLength;
    }
    return new Response(body, {
      headers: {
        'content-type': 'application/octet-stream',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'x-uxnan-revision': String(meta.revision),
      },
    });
  }

  async #write(request: Request, url: URL, shareId: string): Promise<Response> {
    const declared = Number(request.headers.get('content-length') ?? '0');
    if (declared > SHARE_MAX_SEALED_BYTES) return error(413, 'the share is too large');
    const rawExpiry = request.headers.get(SHARE_HEADERS.expiresIn);
    const expiresInMs = rawExpiry === null ? undefined : Number(rawExpiry);
    if (expiresInMs !== undefined && !isShareExpiry(expiresInMs)) {
      return error(400, 'the expiry must be between one minute and 365 days');
    }
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.byteLength > SHARE_MAX_SEALED_BYTES) return error(413, 'the share is too large');
    if (body.byteLength < 29 || body[0] !== SHARE_PROTOCOL_VERSION) {
      return error(400, 'the body is not a sealed share');
    }
    const auth = await this.#authorize(request, url, shareId, 'put', body, expiresInMs);
    if (auth instanceof Response) return auth;
    if (!parseHostKeys(this.env.UXNAN_HOST_KEYS).includes(auth.key)) {
      return error(403, 'this bridge does not host on this relay');
    }
    const meta = await this.#current();
    if (meta && meta.owner !== auth.key) return error(403, 'this share belongs to another bridge');
    const revision = (meta?.revision ?? 0) + 1;
    const expiresAt = expiresInMs === undefined ? null : Date.now() + expiresInMs;
    this.ctx.storage.transactionSync(() => {
      this.#createTables();
      this.#sql.exec(`DELETE FROM chunks`);
      for (let i = 0, idx = 0; i < body.byteLength; i += SHARE_CHUNK_BYTES, idx++) {
        // A copy: a view of the request's buffer is not what SQLite should keep.
        const chunk = body.slice(i, i + SHARE_CHUNK_BYTES);
        this.#sql.exec(`INSERT INTO chunks (idx, data) VALUES (?, ?)`, idx, chunk.buffer);
      }
      this.#sql.exec(
        `INSERT OR REPLACE INTO share (id, owner, revision, bytes, expires_at) VALUES (1, ?, ?, ?, ?)`,
        auth.key,
        revision,
        body.byteLength,
        expiresAt,
      );
    });
    if (expiresAt === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(expiresAt);
    return Response.json(
      { revision, ...(expiresInMs !== undefined ? { expiresInMs } : {}) },
      { headers: { 'cache-control': 'no-store' } },
    );
  }

  async #delete(request: Request, url: URL, shareId: string): Promise<Response> {
    const auth = await this.#authorize(request, url, shareId, 'delete', undefined, undefined);
    if (auth instanceof Response) return auth;
    const meta = this.#meta();
    if (!meta) return Response.json({ deleted: false }, { status: 404 });
    // Only the owner, whether or not it still hosts here: a link can always
    // be taken down by the bridge that published it.
    if (meta.owner !== auth.key) return error(403, 'this share belongs to another bridge');
    await this.#wipe();
    return Response.json({ deleted: true }, { headers: { 'cache-control': 'no-store' } });
  }

  /** Checks the write's challenge and signature; the challenge is spent either way. */
  async #authorize(
    request: Request,
    url: URL,
    shareId: string,
    op: ShareWriteOp,
    body: Uint8Array | undefined,
    expiresInMs: number | undefined,
  ): Promise<{ key: string } | Response> {
    const key = request.headers.get(SHARE_HEADERS.key) ?? '';
    const nonce = request.headers.get(SHARE_HEADERS.nonce) ?? '';
    const sig = request.headers.get(SHARE_HEADERS.sig) ?? '';
    if (!isEd25519PublicKeyHex(key) || !NONCE_RE.test(nonce) || !SIG_RE.test(sig)) {
      return error(401, 'a signed write needs key, nonce and signature headers');
    }
    const until = this.#challenges.get(nonce);
    this.#challenges.delete(nonce);
    if (until === undefined || until <= Date.now()) {
      return error(401, 'unknown or expired challenge; ask for a new one');
    }
    const message = shareSigningMessage({
      op,
      host: url.host,
      shareId,
      nonce,
      bodySha256: body ? await sha256Hex(body) : '',
      ...(expiresInMs !== undefined ? { expiresInMs } : {}),
    });
    if (!(await verifyEd25519(key, sig, message))) return error(401, 'bad signature');
    return { key };
  }

  /** The share, or `undefined` when there is none or it has expired (then it is deleted). */
  async #current(): Promise<ShareMeta | undefined> {
    const meta = this.#meta();
    if (meta?.expires_at != null && meta.expires_at <= Date.now()) {
      await this.#wipe();
      return undefined;
    }
    return meta;
  }

  #meta(): ShareMeta | undefined {
    const tables = this.#sql
      .exec(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'share'`)
      .toArray();
    if (tables.length === 0) return undefined;
    return this.#sql
      .exec<{
        owner: string;
        revision: number;
        bytes: number;
        expires_at: number | null;
      }>(`SELECT owner, revision, bytes, expires_at FROM share WHERE id = 1`)
      .toArray()[0];
  }

  async #wipe(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}

function error(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { 'cache-control': 'no-store' } });
}
