/**
 * "Continue when it resets": the bridge holds a timer per conversation whose
 * turn ended on a usage limit, and when the limit resets it sends
 * {@link CONTINUE_AFTER_LIMIT_TEXT} on that conversation — with every app
 * closed, since the bridge is the one running.
 *
 * The timer is durable: its moment is kept on the turn
 * (`StoredUsageLimit.continueAt`, the thread store), re-armed when the bridge
 * starts, and fired then if it came due while the bridge was down — unless it
 * is more than {@link STALE_CONTINUATION_MS} overdue, when "continue" no longer
 * means what the person asked for and it is dropped instead.
 *
 * A continuation is moot once the conversation moved on: a later turn (the
 * person wrote again) cancels it when it fires. A conversation has at most one.
 *
 * Source: architecture/02a-system-architecture.md §5.8.14 (usage limits).
 */
import { RpcError, type TurnContinueResult } from '@uxnan/shared';
import {
  servedUsageLimit,
  type StoredUsageLimit,
  type TurnMeta,
} from '../conversation/thread-store.js';
import type { Logger } from '../logger.js';

/** Waited past a reset before continuing, so the provider's window has turned over. */
export const CONTINUE_GRACE_MS = 60_000;

/** Farthest ahead a continuation may be scheduled (a weekly window plus a day). */
export const MAX_CONTINUE_DELAY_MS = 8 * 86_400_000;

/** A continuation overdue by more than this when the bridge starts is dropped. */
export const STALE_CONTINUATION_MS = 24 * 3_600_000;

/** The slice of the thread store continuations use. */
export interface ContinuationStore {
  turnMeta(threadId: string, turnId: string): Promise<TurnMeta>;
  updateTurnMeta(
    threadId: string,
    turnId: string,
    change: (meta: TurnMeta) => TurnMeta,
  ): Promise<TurnMeta>;
  scheduledContinuations(): Promise<
    { threadId: string; turnId: string; limit: StoredUsageLimit }[]
  >;
  /** The id of the conversation's newest turn, or undefined when it has none. */
  lastTurnId(threadId: string): Promise<string | undefined>;
}

export interface LimitContinuationsOptions {
  store: ContinuationStore;
  /** Sends the continuation message on [threadId] (the conversation's own agent and folder). */
  send: (threadId: string) => Promise<void>;
  now: () => number;
  logger: Pick<Logger, 'info' | 'warn'>;
  /** Overrides the timer (tests). */
  setTimer?: (fn: () => void, ms: number) => { cancel(): void };
}

export class LimitContinuations {
  readonly #o: LimitContinuationsOptions;
  /** `threadId/turnId` → its armed timer. */
  readonly #timers = new Map<string, { cancel(): void }>();

  constructor(options: LimitContinuationsOptions) {
    this.#o = options;
  }

  /** Re-arm every continuation kept on disk; fire the ones that came due meanwhile. */
  async init(): Promise<void> {
    const now = this.#o.now();
    for (const { threadId, turnId, limit } of await this.#o.store.scheduledContinuations()) {
      const at = limit.continueAt!;
      if (now - at > STALE_CONTINUATION_MS) {
        this.#o.logger.info(
          `dropping a continuation overdue by ${Math.round((now - at) / 60_000)} min`,
        );
        await this.#clear(threadId, turnId);
        continue;
      }
      this.#arm(threadId, turnId, at);
    }
  }

  /**
   * Schedule "continue" on [threadId] once [turnId]'s limit resets (plus
   * {@link CONTINUE_GRACE_MS}). Refused when the turn did not end on a limit or
   * its reset is unknown. Replaces any other continuation the conversation had.
   */
  async schedule(threadId: string, turnId: string): Promise<TurnContinueResult> {
    const meta = await this.#o.store.turnMeta(threadId, turnId);
    const limit = meta.usageLimit;
    if (!limit) throw RpcError.invalidParams('this turn did not end on a usage limit');
    if (limit.resetsAt === undefined) {
      throw RpcError.invalidParams('the agent did not say when its limit resets');
    }
    const now = this.#o.now();
    const at = Math.max(now, limit.resetsAt) + CONTINUE_GRACE_MS;
    if (at - now > MAX_CONTINUE_DELAY_MS) {
      throw RpcError.invalidParams('the limit resets too far ahead to wait for it');
    }
    for (const other of await this.#o.store.scheduledContinuations()) {
      if (other.threadId === threadId && other.turnId !== turnId) {
        await this.cancel(other.threadId, other.turnId);
      }
    }
    const next = await this.#o.store.updateTurnMeta(threadId, turnId, (current) => ({
      ...current,
      ...(current.usageLimit ? { usageLimit: { ...current.usageLimit, continueAt: at } } : {}),
    }));
    this.#arm(threadId, turnId, at);
    return { usageLimit: servedUsageLimit(next.usageLimit ?? limit, this.#o.now()) };
  }

  /** Cancel [turnId]'s continuation (a no-op when none is scheduled). */
  async cancel(threadId: string, turnId: string): Promise<TurnContinueResult> {
    const meta = await this.#o.store.turnMeta(threadId, turnId);
    if (!meta.usageLimit) throw RpcError.invalidParams('this turn did not end on a usage limit');
    const next = await this.#clear(threadId, turnId);
    return { usageLimit: servedUsageLimit(next.usageLimit ?? meta.usageLimit, this.#o.now()) };
  }

  /** Stop every timer (the bridge is shutting down; the moments stay on disk). */
  stop(): void {
    for (const timer of this.#timers.values()) timer.cancel();
    this.#timers.clear();
  }

  #arm(threadId: string, turnId: string, at: number): void {
    const key = `${threadId}/${turnId}`;
    this.#timers.get(key)?.cancel();
    const delay = Math.max(0, at - this.#o.now());
    const setTimer =
      this.#o.setTimer ??
      ((fn: () => void, ms: number) => {
        const handle = setTimeout(fn, ms);
        handle.unref?.();
        return { cancel: () => clearTimeout(handle) };
      });
    this.#timers.set(
      key,
      setTimer(() => void this.#fire(threadId, turnId), delay),
    );
  }

  async #fire(threadId: string, turnId: string): Promise<void> {
    this.#timers.delete(`${threadId}/${turnId}`);
    try {
      const last = await this.#o.store.lastTurnId(threadId);
      await this.#clear(threadId, turnId);
      if (last !== turnId) {
        this.#o.logger.info('a continuation was dropped: the conversation moved on');
        return;
      }
      await this.#o.send(threadId);
    } catch (err) {
      this.#o.logger.warn(`could not continue a conversation after its limit: ${String(err)}`);
    }
  }

  async #clear(threadId: string, turnId: string): Promise<TurnMeta> {
    this.#timers.get(`${threadId}/${turnId}`)?.cancel();
    this.#timers.delete(`${threadId}/${turnId}`);
    return this.#o.store.updateTurnMeta(threadId, turnId, (current) => {
      if (!current.usageLimit) return current;
      const { continueAt: _dropped, ...limit } = current.usageLimit;
      return { ...current, usageLimit: limit };
    });
  }
}
