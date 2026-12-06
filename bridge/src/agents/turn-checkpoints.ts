/**
 * Turn checkpoints: a snapshot of the conversation's repository before every
 * turn the bridge drives and one when it ends, so each turn can say what it
 * changed (`Turn.changes`, `turn/changes`) and put it back
 * (`turn/undoChanges`) — for every agent, since it is the bridge, not the
 * agent, that looks at the files.
 *
 * - A snapshot is a `CheckpointService` checkpoint (`git add -A` into a
 *   temporary index seeded from the real one; nothing the user sees moves).
 * - Taking one is bounded ({@link TURN_CHECKPOINT_BUDGET_MS}): a folder that is
 *   not a git repository, or one too slow to snapshot, simply has no turn
 *   changes — a turn never waits on, nor fails because of, its snapshot.
 * - A turn that changed nothing keeps nothing: both snapshots are dropped, so
 *   retention (`checkpointMaxTurnsPerFolder`) only counts turns that did
 *   change files. Pruning runs after a turn ends, in the background
 *   (`CheckpointService.schedulePrune`), never before one starts.
 * - A turn in `plan` access mode is not snapshotted: the agent reads and plans
 *   and writes nothing, so there is nothing to show or put back — and no git
 *   work between the person's message and the agent.
 * - The before-snapshot is taken before the turn is dispatched, never beside
 *   it: an agent's first write landing ahead of the snapshot would hide it
 *   from the turn's changes and from Undo. Measured cost: 60–150 ms on
 *   repositories from 50 to 40 000 files (architecture/02a §5.8.7).
 * - Two conversations whose turns run in the same repository at once cannot
 *   tell their edits apart; both turns are marked `overlapped`.
 *
 * Source: architecture/02a-system-architecture.md §5.8.7 (turn checkpoints).
 *
 * FOR-DEV: only turns the bridge drives are snapshotted; an agent in a Uxnan
 * Desktop terminal has turn hooks but no snapshot (bridge/FOR-DEV.md → *Turn
 * checkpoints and usage limits — follow-ups*).
 */
import {
  JsonRpcErrorCode,
  RpcError,
  TURN_CHANGES_MAX_FILES,
  type AccessMode,
  type TurnChanges,
  type TurnChangesResult,
  type TurnUndoResult,
} from '@uxnan/shared';
import type {
  CapturedCheckpoint,
  CheckpointComparison,
  CheckpointService,
} from '../workspace/checkpoint-service.js';
import type { TurnMeta } from '../conversation/thread-store.js';
import type { Logger } from '../logger.js';

/** Longest a turn's snapshot may take before the turn goes on without it. */
export const TURN_CHECKPOINT_BUDGET_MS = 10_000;

/** Largest unified diff `turn/changes` answers with; past it the diff is cut at a file. */
export const TURN_DIFF_MAX_BYTES = 2_000_000;

/**
 * Whether a turn in [mode] may change files, and so needs snapshots: every
 * mode but `plan` (and an agent without modes) can write.
 */
export function turnMayWrite(mode: AccessMode | undefined): boolean {
  return mode !== 'plan';
}

/** The slice of the thread store turn checkpoints read and write. */
export interface TurnMetaStore {
  turnMeta(threadId: string, turnId: string): Promise<TurnMeta>;
  updateTurnMeta(
    threadId: string,
    turnId: string,
    change: (meta: TurnMeta) => TurnMeta,
  ): Promise<TurnMeta>;
}

export interface TurnCheckpointsOptions {
  checkpoints: CheckpointService;
  store: TurnMetaStore;
  now: () => number;
  logger: Pick<Logger, 'warn'>;
  /** Overrides {@link TURN_CHECKPOINT_BUDGET_MS} (tests). */
  budgetMs?: number;
}

/** A turn between its snapshots. */
interface LiveTurn {
  threadId: string;
  cwd: string;
  /** The snapshot before it, once taken (undefined: none could be taken). */
  before: Promise<CapturedCheckpoint | undefined>;
  /** Another conversation's turn ran in the same repository meanwhile. */
  overlapped: boolean;
}

export class TurnCheckpoints {
  readonly #o: TurnCheckpointsOptions;
  /** turnId → a turn whose before-snapshot is taken (or being taken). */
  readonly #live = new Map<string, LiveTurn>();
  /** turnId → its after-snapshot work, so a hand-off's next turn starts after it. */
  readonly #ending = new Map<string, Promise<CapturedCheckpoint | undefined>>();

  constructor(options: TurnCheckpointsOptions) {
    this.#o = options;
  }

  /**
   * Snapshot [cwd] before [turnId] runs in [accessMode]. Never throws and never
   * takes longer than the budget; when it cannot snapshot — or the mode cannot
   * write ({@link turnMayWrite}) — the turn has no changes.
   */
  async before(
    threadId: string,
    turnId: string,
    cwd: string | undefined,
    accessMode?: AccessMode,
  ): Promise<void> {
    if (cwd === undefined || !turnMayWrite(accessMode)) return;
    const live: LiveTurn = {
      threadId,
      cwd,
      before: this.#take(cwd, threadId, turnId, 'turn-before'),
      overlapped: false,
    };
    this.#live.set(turnId, live);
    await this.#markOverlaps(turnId, live);
  }

  /**
   * A message reached the agent mid-turn and its run goes on in [toTurnId]:
   * [fromTurnId] ends here — snapshotted now — and that snapshot is where
   * [toTurnId] starts.
   */
  async handOff(threadId: string, fromTurnId: string, toTurnId: string): Promise<void> {
    const cwd = this.#live.get(fromTurnId)?.cwd;
    if (cwd === undefined) return;
    const ended = this.after(threadId, fromTurnId);
    const live: LiveTurn = {
      threadId,
      cwd,
      before: (async () => {
        await ended;
        return this.#take(cwd, threadId, toTurnId, 'turn-before');
      })(),
      overlapped: false,
    };
    this.#live.set(toTurnId, live);
    await this.#markOverlaps(toTurnId, live);
  }

  /**
   * Snapshot the repository now that [turnId] ended and record what it
   * changed on the turn (announced to clients by the store). Never throws.
   */
  after(threadId: string, turnId: string): Promise<void> {
    const live = this.#live.get(turnId);
    if (!live) return Promise.resolve();
    const run = (async (): Promise<CapturedCheckpoint | undefined> => {
      const before = await live.before;
      this.#live.delete(turnId);
      if (!before) return undefined;
      const after = await this.#take(live.cwd, threadId, turnId, 'turn-after');
      if (!after) {
        await this.#discard([before.id]);
        return undefined;
      }
      if (after.treeSha === before.treeSha) {
        await this.#discard([before.id, after.id]);
        return after;
      }
      try {
        const compared = await this.#o.checkpoints.compare(before.id, after.id);
        const changes = summarize(compared, live.overlapped);
        await this.#o.store.updateTurnMeta(threadId, turnId, (meta) => ({
          ...meta,
          checkpoints: { before: before.id, after: after.id },
          changes,
        }));
        // One more turn kept: older ones may go now, in the background.
        this.#o.checkpoints.schedulePrune();
      } catch (err) {
        this.#o.logger.warn(`could not record turn ${turnId}'s changes: ${String(err)}`);
        await this.#discard([before.id, after.id]);
      }
      return after;
    })();
    this.#ending.set(turnId, run);
    return run.then(
      () => {
        this.#ending.delete(turnId);
      },
      () => {
        this.#ending.delete(turnId);
      },
    );
  }

  /** The whole diff of what [turnId] changed (`turn/changes`). */
  async changes(threadId: string, turnId: string): Promise<TurnChangesResult> {
    const { checkpoints } = await this.#recorded(threadId, turnId);
    const compared = await this.#o.checkpoints.compare(checkpoints.before, checkpoints.after);
    const full = await this.#o.checkpoints.compareDiff(checkpoints.before, checkpoints.after);
    const { diff, truncated } = boundDiff(full, TURN_DIFF_MAX_BYTES);
    return {
      diff,
      files: compared.files,
      root: compared.root,
      ...(truncated ? { truncated: true } : {}),
    };
  }

  /**
   * Put back what [turnId] changed (`turn/undoChanges`): refused while an
   * agent is running in the same folder, and — touching nothing — when one of
   * its files changed since the turn ended.
   */
  async undo(threadId: string, turnId: string): Promise<TurnUndoResult> {
    const { checkpoints, changes } = await this.#recorded(threadId, turnId);
    if (changes?.undone === true) return { undone: true, conflicts: [], changes };
    const root = (await this.#o.checkpoints.compare(checkpoints.before, checkpoints.after)).root;
    if (await this.#busyIn(root)) {
      throw new RpcError(
        JsonRpcErrorCode.AgentBusy,
        'An agent is working in this folder now. Wait for it to finish, or stop it, then undo.',
      );
    }
    const result = await this.#o.checkpoints.revert(checkpoints.before, checkpoints.after);
    if (result.conflicts.length > 0) {
      return { undone: false, conflicts: result.conflicts, ...(changes ? { changes } : {}) };
    }
    const meta = await this.#o.store.updateTurnMeta(threadId, turnId, (current) => ({
      ...current,
      ...(current.changes ? { changes: { ...current.changes, undone: true } } : {}),
    }));
    return { undone: true, conflicts: [], ...(meta.changes ? { changes: meta.changes } : {}) };
  }

  /** The turn's recorded snapshots, or ResourceNotFound when it has none (any more). */
  async #recorded(
    threadId: string,
    turnId: string,
  ): Promise<{ checkpoints: NonNullable<TurnMeta['checkpoints']>; changes?: TurnChanges }> {
    // A turn that just ended may still be recording its changes.
    await this.#ending.get(turnId);
    const meta = await this.#o.store.turnMeta(threadId, turnId);
    if (!meta.checkpoints) {
      throw new RpcError(JsonRpcErrorCode.ResourceNotFound, 'this turn changed no files');
    }
    const kept =
      (await this.#o.checkpoints.has(meta.checkpoints.before)) &&
      (await this.#o.checkpoints.has(meta.checkpoints.after));
    if (!kept) {
      throw new RpcError(
        JsonRpcErrorCode.ResourceNotFound,
        "this turn's snapshots are no longer kept (checkpointMaxTurnsPerFolder, checkpointTtlDays)",
      );
    }
    return { checkpoints: meta.checkpoints, ...(meta.changes ? { changes: meta.changes } : {}) };
  }

  /** Whether a turn is running now in the repository at [root]. */
  async #busyIn(root: string): Promise<boolean> {
    for (const live of this.#live.values()) {
      const before = await live.before;
      if (before?.root === root) return true;
    }
    return false;
  }

  /**
   * Once [turnId]'s before-snapshot is taken, mark it and every other
   * conversation's turn running in the same repository: a turn that starts
   * later marks both the same way, so every overlap is seen from one side.
   */
  async #markOverlaps(turnId: string, live: LiveTurn): Promise<void> {
    const mine = await live.before;
    if (!mine) return;
    for (const [otherId, other] of [...this.#live]) {
      if (otherId === turnId || other.threadId === live.threadId) continue;
      const theirs = await other.before;
      if (theirs?.root !== mine.root) continue;
      live.overlapped = true;
      other.overlapped = true;
    }
  }

  /** A snapshot within the budget, or undefined (not a repository, too slow, failed). */
  async #take(
    cwd: string,
    threadId: string,
    turnId: string,
    label: string,
  ): Promise<CapturedCheckpoint | undefined> {
    const budget = this.#o.budgetMs ?? TURN_CHECKPOINT_BUDGET_MS;
    const capture = this.#o.checkpoints
      .snapshot(cwd, { threadId, turnId, label, now: this.#o.now() })
      .catch(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<'late'>((resolve) => {
      timer = setTimeout(() => resolve('late'), budget);
    });
    const first = await Promise.race([capture, late]);
    clearTimeout(timer);
    if (first !== 'late') return first;
    this.#o.logger.warn(`turn ${turnId}: snapshot took over ${budget} ms; skipped`);
    // It may still land: drop it then, it no longer describes the turn's start or end.
    void capture.then((late) => (late ? this.#discard([late.id]) : undefined));
    return undefined;
  }

  async #discard(ids: string[]): Promise<void> {
    try {
      await this.#o.checkpoints.discard(ids);
    } catch (err) {
      this.#o.logger.warn(`could not drop turn snapshots: ${String(err)}`);
    }
  }
}

/** A comparison as a turn carries it: totals, and the first files whole. */
export function summarize(compared: CheckpointComparison, overlapped: boolean): TurnChanges {
  return {
    fileCount: compared.files.length,
    additions: compared.additions,
    deletions: compared.deletions,
    files: compared.files.slice(0, TURN_CHANGES_MAX_FILES),
    ...(overlapped ? { overlapped: true } : {}),
  };
}

/** [diff] cut at the last file that fits [maxBytes] (UTF-8), or whole. */
export function boundDiff(diff: string, maxBytes: number): { diff: string; truncated: boolean } {
  if (Buffer.byteLength(diff, 'utf8') <= maxBytes) return { diff, truncated: false };
  const files = diff.split(/(?=^diff --git )/m);
  let kept = '';
  let bytes = 0;
  for (const file of files) {
    const size = Buffer.byteLength(file, 'utf8');
    if (bytes + size > maxBytes) break;
    kept += file;
    bytes += size;
  }
  return { diff: kept, truncated: true };
}
