/**
 * How the bridge runs the requests one connection sends — the phone's E2EE
 * session and the desktop's local control channel alike (one implementation
 * for both).
 *
 * Requests run concurrently: a slow one (`git/diff` on a large repository,
 * `agent/models` spawning a CLI, `thread/search`) must never hold up the
 * heartbeat behind it, or the client decides the link is dead and reconnects.
 * Two things stay ordered, because the protocol relies on it:
 *
 *  - everything that names a thread runs in arrival order on that thread's
 *    lane — two messages typed quickly reach the thread's queue in the order
 *    they were sent, and a cancel never overtakes the send it cancels;
 *  - the changes a client makes to one place run in arrival order on that
 *    place's lane: git and workspace writes per working directory (a stage
 *    then a commit), notification registration, shared settings.
 *
 * A connection can have at most {@link MAX_CONCURRENT_REQUESTS} requests
 * running; more wait their turn instead of piling work onto the machine. The
 * heartbeat (`bridge/status`) is never made to wait.
 */

/** Requests one connection may have running at once; more wait. */
export const MAX_CONCURRENT_REQUESTS = 16;

/** Where a request runs: its ordering lane, and whether it may skip the cap. */
export interface Lane {
  /** Requests with the same key run one after another, in arrival order. */
  key?: string;
  /** Cheap requests the client's liveness depends on: never queued. */
  urgent?: boolean;
}

/** Methods a client's heartbeat uses; they answer from memory, at once. */
const URGENT_METHODS = new Set(['bridge/status']);

/** git and workspace methods that change a working directory. */
const DIRECTORY_WRITES = new Set([
  'git/checkout',
  'git/commit',
  'git/createBranch',
  'git/createPr',
  'git/createWorktree',
  'git/deleteBranch',
  'git/discard',
  'git/pull',
  'git/push',
  'git/removeWorktree',
  'git/revert',
  'git/stage',
  'git/switchBranch',
  'git/undoCommit',
  'git/unstage',
  'workspace/applyCheckpoint',
  'workspace/applyPatch',
  'workspace/checkpoint',
]);

/** The lane of one untrusted, possibly malformed JSON-RPC request. */
export function laneFor(request: unknown): Lane {
  if (!request || typeof request !== 'object') return {};
  const { method, params } = request as { method?: unknown; params?: unknown };
  if (typeof method === 'string' && URGENT_METHODS.has(method)) return { urgent: true };
  const fields = params && typeof params === 'object' ? (params as Record<string, unknown>) : {};
  const threadId = fields['threadId'];
  if (typeof threadId === 'string' && threadId.length > 0) return { key: `thread:${threadId}` };
  if (typeof method !== 'string') return {};
  const cwd = fields['cwd'];
  if (DIRECTORY_WRITES.has(method) && typeof cwd === 'string' && cwd.length > 0) {
    return { key: `cwd:${cwd}` };
  }
  if (method.startsWith('notifications/')) return { key: 'notifications' };
  if (method === 'settings/set') return { key: 'settings' };
  return {};
}

/** Runs one connection's requests: concurrent, ordered per lane, capped. */
export class RequestLanes {
  readonly #tails = new Map<string, Promise<void>>();
  readonly #limit: number;
  /** Capped requests holding a slot. */
  #active = 0;
  /** Urgent requests in flight; they hold no slot. */
  #urgent = 0;
  readonly #waiting: (() => void)[] = [];

  constructor(limit: number = MAX_CONCURRENT_REQUESTS) {
    this.#limit = limit;
  }

  /** Requests running right now (urgent ones included). */
  get running(): number {
    return this.#active + this.#urgent;
  }

  /** Run [task] on [lane]; it never throws out of here. */
  run(lane: Lane, task: () => Promise<void>): void {
    const guarded = (): Promise<void> =>
      (lane.urgent ? this.#unbounded(task) : this.#bounded(task)).catch(() => undefined);
    const { key } = lane;
    if (key === undefined) {
      void guarded();
      return;
    }
    const previous = this.#tails.get(key) ?? Promise.resolve();
    const next = previous.then(guarded);
    this.#tails.set(key, next);
    void next.then(() => {
      if (this.#tails.get(key) === next) this.#tails.delete(key);
    });
  }

  async #unbounded(task: () => Promise<void>): Promise<void> {
    this.#urgent += 1;
    try {
      await task();
    } finally {
      this.#urgent -= 1;
    }
  }

  async #bounded(task: () => Promise<void>): Promise<void> {
    if (this.#active >= this.#limit) {
      // Woken holding the slot the finishing request handed over.
      await new Promise<void>((resolve) => this.#waiting.push(resolve));
    } else {
      this.#active += 1;
    }
    try {
      await task();
    } finally {
      // Hand the slot straight to the next waiter, or give it back.
      const next = this.#waiting.shift();
      if (next) next();
      else this.#active -= 1;
    }
  }
}
