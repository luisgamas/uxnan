/**
 * The push gateway's only state: one Durable Object per bridge key
 * (`key:<hex>`) and one per phone token (`token:<sha256>`), both of this class.
 *
 * - A bridge key's object remembers the nonces it accepted until their
 *   timestamps leave the clock window (SQLite, so a restart cannot reopen a
 *   replay), and counts that bridge's pushes.
 * - A token's object counts the pushes the phone received from every bridge
 *   together, and remembers for a while that FCM called the token gone.
 *
 * Counters live in memory: an object stays resident while requests keep
 * arriving, which is exactly when a limit matters; an idle one that is
 * evicted had nothing to limit. Nothing is stored for a token unless FCM
 * reports it dead, and a bridge key's rows are deleted by an alarm once they
 * can no longer be replayed.
 */
import { DurableObject } from 'cloudflare:workers';
import {
  PUSH_GATEWAY_CLOCK_SKEW_MS,
  PUSH_GATEWAY_DEAD_TOKEN_MS,
  PUSH_GATEWAY_KEY_LIMIT,
  PUSH_GATEWAY_TOKEN_LIMIT,
} from '@uxnan/shared/push';

export type Admission =
  | { ok: true }
  | { ok: false; reason: 'replayed' }
  | { ok: false; reason: 'rateLimited'; retryAfterMs: number }
  | { ok: false; reason: 'unregistered' };

export interface LimiterEnv {
  LIMITS: DurableObjectNamespace<PushLimiter>;
}

/** Name of the object that guards a bridge key. */
export function keyLimiterName(keyHex: string): string {
  return `key:${keyHex}`;
}

/** Name of the object that guards a token (by its SHA-256, never the token itself). */
export function tokenLimiterName(tokenSha256: string): string {
  return `token:${tokenSha256}`;
}

/**
 * A sliding window of the last `count` admissions: admits when fewer than
 * `count` happened in the last `windowMs`, else says how long to wait.
 */
export class SlidingWindow {
  readonly #count: number;
  readonly #windowMs: number;
  #times: number[] = [];

  constructor(limit: { count: number; windowMs: number }) {
    this.#count = limit.count;
    this.#windowMs = limit.windowMs;
  }

  /** Admit one event at [now], or the ms until one would be admitted. */
  admit(now: number): { ok: true } | { ok: false; retryAfterMs: number } {
    const since = now - this.#windowMs;
    this.#times = this.#times.filter((t) => t > since);
    if (this.#times.length >= this.#count) {
      return { ok: false, retryAfterMs: Math.max(1, this.#times[0]! + this.#windowMs - now) };
    }
    this.#times.push(now);
    return { ok: true };
  }
}

export class PushLimiter extends DurableObject<LimiterEnv> {
  readonly #sql: SqlStorage;
  readonly #keyWindow = new SlidingWindow(PUSH_GATEWAY_KEY_LIMIT);
  readonly #tokenWindow = new SlidingWindow(PUSH_GATEWAY_TOKEN_LIMIT);
  #tables = false;

  constructor(ctx: DurableObjectState, env: LimiterEnv) {
    super(ctx, env);
    this.#sql = ctx.storage.sql;
  }

  /**
   * A bridge key's push: refuses a nonce it already accepted, then counts it
   * against the key's limit. The nonce is spent even when the count refuses
   * (the bridge signs each attempt afresh).
   */
  async admitKey(nonce: string, timestamp: number): Promise<Admission> {
    const now = Date.now();
    if (!this.#tables) {
      this.#sql.exec(
        `CREATE TABLE IF NOT EXISTS nonces (nonce TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)`,
      );
      this.#tables = true;
    }
    const seen = this.#sql
      .exec<{ n: number }>(`SELECT COUNT(*) AS n FROM nonces WHERE nonce = ?`, nonce)
      .one().n;
    if (seen > 0) return { ok: false, reason: 'replayed' };
    // Kept until the timestamp it was signed with can no longer pass the window.
    const expiresAt = Math.max(now, timestamp) + PUSH_GATEWAY_CLOCK_SKEW_MS;
    this.#sql.exec(`INSERT INTO nonces (nonce, expires_at) VALUES (?, ?)`, nonce, expiresAt);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(expiresAt);
    const counted = this.#keyWindow.admit(now);
    return counted.ok
      ? counted
      : { ok: false, reason: 'rateLimited', retryAfterMs: counted.retryAfterMs };
  }

  /** A token's push: refused while the token is known dead, else counted. */
  async admitToken(): Promise<Admission> {
    const now = Date.now();
    const deadUntil = await this.ctx.storage.get<number>('deadUntil');
    if (deadUntil !== undefined) {
      if (deadUntil > now) return { ok: false, reason: 'unregistered' };
      await this.ctx.storage.deleteAll();
    }
    const counted = this.#tokenWindow.admit(now);
    return counted.ok
      ? counted
      : { ok: false, reason: 'rateLimited', retryAfterMs: counted.retryAfterMs };
  }

  /** FCM called this token gone: refuse it for {@link PUSH_GATEWAY_DEAD_TOKEN_MS}. */
  async markDead(): Promise<void> {
    await this.ctx.storage.put('deadUntil', Date.now() + PUSH_GATEWAY_DEAD_TOKEN_MS);
  }

  /** Deletes the nonces that can no longer be replayed; re-arms while some remain. */
  override async alarm(): Promise<void> {
    const now = Date.now();
    const tables = this.#sql
      .exec(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'nonces'`)
      .toArray();
    if (tables.length === 0) return;
    this.#sql.exec(`DELETE FROM nonces WHERE expires_at <= ?`, now);
    const next = this.#sql
      .exec<{ at: number | null }>(`SELECT MIN(expires_at) AS at FROM nonces`)
      .one().at;
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }
}
