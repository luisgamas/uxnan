/**
 * Workspace checkpoints: snapshots of a project's working tree, backed by git,
 * and what can be done with them — diff one against HEAD, restore one whole,
 * compare two, and put back what changed between two.
 *
 * A checkpoint is a full snapshot of the working tree (tracked changes AND
 * untracked, non-ignored files) taken WITHOUT touching the user's index: a
 * temporary `GIT_INDEX_FILE` is seeded with a copy of the real index (so git's
 * stat cache stays valid and only files that changed are read again — on a
 * 42k-file repository this is ~0.7 s instead of ~6 s), `git add -A` stages the
 * current tree into it, and `commit-tree` records a snapshot commit parented
 * on HEAD. The commit is anchored under `refs/uxnan/checkpoints/<id>` so git
 * won't GC it, and metadata is persisted in `~/.uxnan/checkpoints.json`.
 *
 * The bridge takes one before and one after every turn it drives
 * (`TurnCheckpoints`), which is what `turn/changes` and `turn/undoChanges`
 * read; `workspace/checkpoint` takes one on request.
 *
 * - {@link apply} is a TRUE worktree restore of one snapshot: it restores the
 *   snapshot's file contents AND deletes files created after it, so the working
 *   tree matches the snapshot exactly. Worktree-only (index and HEAD untouched),
 *   and never removes gitignored files (they were excluded from the snapshot).
 * - {@link revert} puts back only what changed BETWEEN two snapshots, and only
 *   when none of those files changed again since the second: every other file —
 *   edits made later, untracked files the turn never touched, `.git` — is left
 *   alone.
 *
 * Source: architecture/02a-system-architecture.md §5.8.7.
 *
 * Retention ({@link CheckpointRetention}): per folder, the snapshots of the
 * newest turns that changed files (a turn's before and after count as one) and
 * nothing older than the age limit. Pruning runs off the hot path —
 * {@link schedulePrune} after a turn ends or a checkpoint is taken, and once
 * at startup — never inside a capture, so a turn never waits for it. It drops
 * the `checkpoints.json` entries first, then deletes their
 * `refs/uxnan/checkpoints/*` anchors in one `git update-ref --stdin` per
 * repository. Those anchors are the only thing keeping a snapshot's objects
 * reachable (no reflog is written under `refs/uxnan/`), so once deleted the
 * objects are ordinary unreachable objects that git's own housekeeping
 * (`gc --auto` after the user's next commit or fetch) collects after its
 * expiry; the bridge never runs `gc` or `prune` in a user's repository.
 *
 * Limitation: checkpoint commits use a fixed internal identity (never pushed).
 */
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, normalize, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { copyFile, readdir, rm, rmdir } from 'node:fs/promises';
import { JsonRpcErrorCode, RpcError } from '@uxnan/shared';
import type {
  Checkpoint,
  CheckpointDiff,
  CheckpointFileStatus,
  TurnChangedFile,
} from '@uxnan/shared';
import { DAEMON_FILES, type DaemonState } from '../daemon-state.js';
import { runGit } from '../git/git-runner.js';
import { ATTACHMENTS_DIRNAME } from '../agents/attachments.js';

/**
 * What `git add` stages into a snapshot: the whole working tree except the
 * bridge's own scratch folders — the attachments it writes for a turn and
 * removes when the turn ends are never part of what a turn changed.
 */
const SNAPSHOT_PATHSPEC = ['--', '.', `:(exclude,glob)**/${ATTACHMENTS_DIRNAME}/**`];

interface CheckpointRecord {
  id: string;
  /** The folder it was asked for. */
  cwd: string;
  /** The repository's top-level folder, which every path is relative to. */
  root?: string;
  baseSha: string;
  commitSha: string;
  label?: string;
  threadId?: string;
  turnId?: string;
  createdAt: number;
}

/** A checkpoint as the bridge itself uses it: the wire shape plus its tree. */
export interface CapturedCheckpoint extends Checkpoint {
  /** The snapshot's tree: two captures of an unchanged folder have the same one. */
  treeSha: string;
  /** The repository's top-level folder. */
  root: string;
}

const SNAPSHOT_ENV: NodeJS.ProcessEnv = {
  GIT_AUTHOR_NAME: 'uxnan-bridge',
  GIT_AUTHOR_EMAIL: 'bridge@uxnan.local',
  GIT_COMMITTER_NAME: 'uxnan-bridge',
  GIT_COMMITTER_EMAIL: 'bridge@uxnan.local',
};

export interface CaptureOptions {
  threadId?: string;
  turnId?: string;
  label?: string;
  now: number;
}

/** Bounds on how many checkpoints are retained (per folder / by age). */
export interface CheckpointRetention {
  /**
   * Keep the snapshots of the N newest turns per folder (`cwd`); a turn's
   * snapshots count as one, and so does each checkpoint taken without a turn
   * (0 = unlimited).
   */
  maxTurnsPerFolder: number;
  /** Prune checkpoints older than N days (0 = no age limit). */
  ttlDays: number;
}

/** How long {@link CheckpointService.schedulePrune} waits, so pruning never meets a turn's start. */
export const CHECKPOINT_PRUNE_DELAY_MS = 5_000;

/** What changed between two checkpoints, file by file. */
export interface CheckpointComparison {
  files: TurnChangedFile[];
  additions: number;
  deletions: number;
  root: string;
}

/** The result of {@link CheckpointService.revert}. */
export interface RevertResult {
  /** Files changed again since the second checkpoint; when any, nothing was touched. */
  conflicts: string[];
  /** Files put back (restored or removed). */
  reverted: string[];
}

const DEFAULT_RETENTION: CheckpointRetention = { maxTurnsPerFolder: 50, ttlDays: 30 };
const MS_PER_DAY = 86_400_000;

export class CheckpointService {
  readonly #state: DaemonState;
  readonly #retention: CheckpointRetention;
  readonly #now: () => number;
  readonly #pruneDelayMs: number;
  /** Serializes every read-modify-write of `checkpoints.json`. */
  #lock: Promise<void> = Promise.resolve();
  /**
   * One snapshot at a time per repository. Two snapshots of the same tree in
   * the same second write the very same commit object, and on Windows two git
   * processes renaming the same loose object into place race (`commit-tree`
   * fails). Snapshots of different repositories still run side by side.
   */
  readonly #repoLocks = new Map<string, Promise<unknown>>();
  #pruneTimer: NodeJS.Timeout | undefined;
  #pruning: Promise<number> | undefined;

  constructor(
    state: DaemonState,
    retention: Partial<CheckpointRetention> = {},
    options: { now?: () => number; pruneDelayMs?: number } = {},
  ) {
    this.#state = state;
    this.#retention = { ...DEFAULT_RETENTION, ...retention };
    this.#now = options.now ?? Date.now;
    this.#pruneDelayMs = options.pruneDelayMs ?? CHECKPOINT_PRUNE_DELAY_MS;
  }

  /**
   * Prune once, a little later ({@link CHECKPOINT_PRUNE_DELAY_MS}), in the
   * background: calls while one is pending or running fold into it. Never
   * throws; the timer does not keep the process alive.
   */
  schedulePrune(): void {
    if (this.#pruneTimer !== undefined) return;
    this.#pruneTimer = setTimeout(() => {
      this.#pruneTimer = undefined;
      void this.prune().catch(() => undefined);
    }, this.#pruneDelayMs);
    this.#pruneTimer.unref?.();
  }

  /** Cancel a pending {@link schedulePrune} (the bridge is stopping). */
  stop(): void {
    clearTimeout(this.#pruneTimer);
    this.#pruneTimer = undefined;
  }

  /**
   * Drop what the retention no longer keeps: the records first (so nothing
   * offers them any more), then their refs, one `update-ref --stdin` per
   * repository, outside the lock a capture waits on. Answers how many went.
   */
  prune(): Promise<number> {
    if (this.#pruning) return this.#pruning;
    const run = (async () => {
      let dropped: CheckpointRecord[] = [];
      await this.#update(async (records) => {
        const removeIds = retentionDrops(records, this.#retention, this.#now());
        dropped = records.filter((record) => removeIds.has(record.id));
        return removeIds.size === 0 ? records : records.filter((r) => !removeIds.has(r.id));
      });
      await deleteRefs(dropped);
      return dropped.length;
    })();
    this.#pruning = run;
    return run.finally(() => {
      this.#pruning = undefined;
    });
  }

  /** Snapshot [cwd]'s repository and record it. Throws outside a git repository. */
  async capture(cwd: string, options: CaptureOptions): Promise<Checkpoint> {
    const { treeSha: _tree, root: _root, ...checkpoint } = await this.snapshot(cwd, options);
    this.schedulePrune();
    return checkpoint;
  }

  /** {@link capture}, answering with the snapshot's tree and repository root too. */
  async snapshot(cwd: string, options: CaptureOptions): Promise<CapturedCheckpoint> {
    const { root, indexPath, head } = await repoOf(cwd);
    const id = randomUUID();
    const label = options.label ?? 'checkpoint';
    const { treeSha, commitSha } = await this.#inRepo(root, async () => {
      const tree = await writeWorktreeTree(root, indexPath, head);
      const commit = (
        await runGit(root, ['commit-tree', tree, '-p', head, '-m', `uxnan-checkpoint ${label}`], {
          env: { ...process.env, ...SNAPSHOT_ENV },
        })
      ).stdout.trim();
      await runGit(root, ['update-ref', `refs/uxnan/checkpoints/${id}`, commit]);
      return { treeSha: tree, commitSha: commit };
    });

    const record: CheckpointRecord = {
      id,
      cwd,
      root,
      baseSha: head,
      commitSha,
      createdAt: options.now,
      ...(options.label !== undefined ? { label: options.label } : {}),
      ...(options.threadId !== undefined ? { threadId: options.threadId } : {}),
      ...(options.turnId !== undefined ? { turnId: options.turnId } : {}),
    };
    // Only the record is written here: pruning is never on a capture's path.
    await this.#update(async (records) => [...records, record]);
    return { ...toCheckpoint(record), treeSha, root };
  }

  /** Whether a checkpoint is still kept (retention may have pruned it). */
  async has(id: string): Promise<boolean> {
    return (await this.#list()).some((r) => r.id === id);
  }

  async diff(id: string): Promise<CheckpointDiff> {
    const record = await this.#require(id);
    const range = [record.baseSha, record.commitSha];
    const root = rootOf(record);
    const { stdout: diff } = await runGit(root, ['diff', ...range]);
    const files = (await nameStatus(root, record.baseSha, record.commitSha)).map((f) => ({
      path: f.path,
      status: f.status,
    }));
    return { diff, files };
  }

  /** What changed from checkpoint [fromId] to [toId], file by file, with line counts. */
  async compare(fromId: string, toId: string): Promise<CheckpointComparison> {
    const [from, to] = await this.#pair(fromId, toId);
    const root = rootOf(to);
    const statuses = await nameStatus(root, from.commitSha, to.commitSha);
    const counts = await numstat(root, from.commitSha, to.commitSha);
    let additions = 0;
    let deletions = 0;
    const files = statuses.map(({ path, status }): TurnChangedFile => {
      const count = counts.get(path);
      const file: TurnChangedFile = {
        path,
        status,
        additions: count?.additions ?? 0,
        deletions: count?.deletions ?? 0,
      };
      if (count?.binary) file.binary = true;
      additions += file.additions;
      deletions += file.deletions;
      return file;
    });
    return { files, additions, deletions, root };
  }

  /** The unified diff from checkpoint [fromId] to [toId]. */
  async compareDiff(fromId: string, toId: string): Promise<string> {
    const [from, to] = await this.#pair(fromId, toId);
    const { stdout } = await runGit(rootOf(to), [
      'diff',
      '--no-renames',
      '--no-color',
      from.commitSha,
      to.commitSha,
    ]);
    return stdout;
  }

  /**
   * Put back what changed from checkpoint [fromId] to [toId]: each such file
   * gets its content at [fromId] again, and a file [toId] added is removed.
   * Nothing else is touched. Refused — with nothing touched — when any of
   * those files differs now from how [toId] has it (someone, or something,
   * changed it since): `conflicts` names them.
   */
  async revert(fromId: string, toId: string): Promise<RevertResult> {
    const [from, to] = await this.#pair(fromId, toId);
    const root = rootOf(to);
    const changed = await nameStatus(root, from.commitSha, to.commitSha);
    if (changed.length === 0) return { conflicts: [], reverted: [] };
    for (const { path } of changed) assertRepoPath(path);

    // The folder as it is now, snapshotted exactly as a checkpoint is (the
    // same rules for ignored files, line endings and links), then compared
    // with [toId] on the turn's files only.
    const { indexPath, head } = await repoOf(root);
    const nowTree = await writeWorktreeTree(root, indexPath, head);
    const since = new Set((await nameStatus(root, to.commitSha, nowTree)).map((f) => f.path));
    const conflicts = changed.filter((f) => since.has(f.path)).map((f) => f.path);
    if (conflicts.length > 0) return { conflicts, reverted: [] };

    const restore = changed.filter((f) => f.status !== 'added').map((f) => f.path);
    const remove = changed.filter((f) => f.status === 'added').map((f) => f.path);
    if (restore.length > 0) {
      await runGit(
        root,
        [
          'restore',
          `--source=${from.commitSha}`,
          '--worktree',
          '--pathspec-from-file=-',
          '--pathspec-file-nul',
        ],
        { input: `${restore.join('\0')}\0`, env: { ...process.env, GIT_LITERAL_PATHSPECS: '1' } },
      );
    }
    for (const path of remove) {
      const absolute = join(root, path);
      await rm(absolute, { force: true });
      await removeEmptyParents(root, dirname(absolute));
    }
    return { conflicts: [], reverted: changed.map((f) => f.path) };
  }

  /** Forget checkpoints (their refs and records). Unknown ids are ignored. */
  async discard(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    const drop = new Set(ids);
    let dropped: CheckpointRecord[] = [];
    await this.#update(async (records) => {
      dropped = records.filter((record) => drop.has(record.id));
      return records.filter((record) => !drop.has(record.id));
    });
    await deleteRefs(dropped);
  }

  async apply(id: string): Promise<void> {
    const record = await this.#require(id);
    const root = rootOf(record);
    // Files that exist now but NOT in the snapshot — created after the checkpoint.
    // Compute these BEFORE restoring (which only touches snapshot paths).
    const { indexPath, head } = await repoOf(root);
    const nowTree = await writeWorktreeTree(root, indexPath, head);
    const extras = (await nameStatus(root, record.commitSha, nowTree))
      .filter((f) => f.status === 'added')
      .map((f) => f.path);
    // Restore snapshot contents: recreates deleted files, overwrites modified ones.
    await runGit(root, ['restore', `--source=${record.commitSha}`, '--', '.']);
    // Delete the extras so the worktree matches the snapshot exactly.
    for (const rel of extras) {
      assertRepoPath(rel);
      await rm(join(root, rel), { force: true });
    }
  }

  /** Run [work] after every earlier snapshot of [root] has finished. */
  #inRepo<T>(root: string, work: () => Promise<T>): Promise<T> {
    const previous = this.#repoLocks.get(root) ?? Promise.resolve();
    const run = previous.then(work, work);
    const settled = run.catch(() => undefined);
    this.#repoLocks.set(root, settled);
    void settled.then(() => {
      if (this.#repoLocks.get(root) === settled) this.#repoLocks.delete(root);
    });
    return run;
  }

  /** Read-modify-write `checkpoints.json`, one at a time. */
  #update(change: (records: CheckpointRecord[]) => Promise<CheckpointRecord[]>): Promise<void> {
    const run = this.#lock.then(async () => {
      const next = await change(await this.#list());
      await this.#state.writeJson(DAEMON_FILES.checkpoints, next);
    });
    this.#lock = run.catch(() => undefined);
    return run;
  }

  async #list(): Promise<CheckpointRecord[]> {
    return (await this.#state.readJson<CheckpointRecord[]>(DAEMON_FILES.checkpoints)) ?? [];
  }

  async #require(id: string): Promise<CheckpointRecord> {
    const record = (await this.#list()).find((r) => r.id === id);
    if (!record) {
      throw new RpcError(JsonRpcErrorCode.ResourceNotFound, `checkpoint not found: ${id}`);
    }
    return record;
  }

  async #pair(fromId: string, toId: string): Promise<[CheckpointRecord, CheckpointRecord]> {
    const records = await this.#list();
    const pick = (id: string): CheckpointRecord => {
      const record = records.find((r) => r.id === id);
      if (!record) {
        throw new RpcError(JsonRpcErrorCode.ResourceNotFound, `checkpoint not found: ${id}`);
      }
      return record;
    };
    const from = pick(fromId);
    const to = pick(toId);
    if (rootOf(from) !== rootOf(to)) {
      throw RpcError.invalidParams('checkpoints belong to different repositories');
    }
    return [from, to];
  }
}

/** The repository [cwd] is in: its top-level folder, its index file and HEAD. */
async function repoOf(cwd: string): Promise<{ root: string; indexPath: string; head: string }> {
  const { stdout } = await runGit(cwd, [
    'rev-parse',
    '--show-toplevel',
    '--git-path',
    'index',
    'HEAD',
  ]);
  const [top = '', index = '', head = ''] = stdout.split('\n').map((line) => line.trim());
  // `--git-path` answers relative to the folder git ran in.
  const indexPath = isAbsolute(index) ? index : join(cwd, index);
  return { root: normalize(top), indexPath, head };
}

/**
 * The tree of [root]'s working tree as it is now — tracked and untracked,
 * ignored files left out — written into a temporary index so the user's own
 * is never touched. The temporary index starts as a copy of the real one, so
 * `add -A` re-reads only files whose stat changed; when the copy cannot be
 * used (no index yet, a split index git cannot follow from the copy) it starts
 * from HEAD instead, which reads every file.
 */
async function writeWorktreeTree(root: string, indexPath: string, head: string): Promise<string> {
  const indexFile = join(tmpdir(), `uxnan-ckpt-${randomUUID()}.index`);
  const env: NodeJS.ProcessEnv = { ...process.env, ...SNAPSHOT_ENV, GIT_INDEX_FILE: indexFile };
  try {
    let seeded = false;
    try {
      await copyFile(indexPath, indexFile);
      await runGit(root, ['add', '-A', ...SNAPSHOT_PATHSPEC], { env });
      seeded = true;
    } catch {
      await rm(indexFile, { force: true });
    }
    if (!seeded) {
      await runGit(root, ['read-tree', head], { env });
      await runGit(root, ['add', '-A', ...SNAPSHOT_PATHSPEC], { env });
    }
    return (await runGit(root, ['write-tree'], { env })).stdout.trim();
  } finally {
    await rm(indexFile, { force: true });
  }
}

/** Files that differ between two commits or trees, renames as delete + add. */
async function nameStatus(
  root: string,
  from: string,
  to: string,
): Promise<{ path: string; status: CheckpointFileStatus }[]> {
  const { stdout } = await runGit(root, ['diff', '--name-status', '--no-renames', '-z', from, to]);
  const fields = stdout.split('\0');
  const files: { path: string; status: CheckpointFileStatus }[] = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const code = fields[i] ?? '';
    const path = fields[i + 1] ?? '';
    if (code.length === 0 || path.length === 0) continue;
    files.push({ path, status: mapFileStatus(code) });
  }
  return files;
}

/** Lines added and removed per file between two commits (`binary` when git cannot count). */
async function numstat(
  root: string,
  from: string,
  to: string,
): Promise<Map<string, { additions: number; deletions: number; binary: boolean }>> {
  const { stdout } = await runGit(root, ['diff', '--numstat', '--no-renames', '-z', from, to]);
  const counts = new Map<string, { additions: number; deletions: number; binary: boolean }>();
  for (const entry of stdout.split('\0')) {
    const match = /^(\d+|-)\t(\d+|-)\t(.+)$/s.exec(entry);
    if (!match) continue;
    const binary = match[1] === '-';
    counts.set(match[3]!, {
      additions: binary ? 0 : Number(match[1]),
      deletions: binary ? 0 : Number(match[2]),
      binary,
    });
  }
  return counts;
}

/**
 * Refuse a path git reported that could reach outside the repository or into
 * its `.git`: git never reports one, so meeting one means something is wrong
 * and nothing should be written.
 */
function assertRepoPath(path: string): void {
  const normalized = normalize(path);
  const segments = normalized.split(/[\\/]/);
  if (
    isAbsolute(normalized) ||
    segments.includes('..') ||
    segments.some((segment) => segment.toLowerCase() === '.git')
  ) {
    throw new RpcError(
      JsonRpcErrorCode.BridgeError,
      `refusing to write outside the repository: ${path}`,
    );
  }
}

/** Remove [dir] and its parents while they are empty, never [root] itself. */
async function removeEmptyParents(root: string, dir: string): Promise<void> {
  let current = dir;
  const top = root.endsWith(sep) ? root : `${root}${sep}`;
  while (current.startsWith(top) && current !== root) {
    try {
      if ((await readdir(current)).length > 0) return;
      await rmdir(current);
    } catch {
      return;
    }
    current = dirname(current);
  }
}

/**
 * The ids of the checkpoints [retention] no longer keeps at [now]: per folder,
 * those of every turn older than the age limit or past the newest
 * `maxTurnsPerFolder`. A turn's snapshots share its `turnId` and always go
 * together (half a pair can show and undo nothing); a checkpoint without one
 * is a turn of its own. A turn is as new as its newest snapshot.
 */
export function retentionDrops(
  records: readonly Pick<CheckpointRecord, 'id' | 'cwd' | 'turnId' | 'createdAt'>[],
  retention: CheckpointRetention,
  now: number,
): Set<string> {
  const { maxTurnsPerFolder, ttlDays } = retention;
  const cutoff = ttlDays > 0 ? now - ttlDays * MS_PER_DAY : undefined;
  const drop = new Set<string>();
  /** cwd → unit (turnId or the lone record's id) → its records and newest time. */
  const folders = new Map<string, Map<string, { ids: string[]; newest: number }>>();
  for (const record of records) {
    const units = folders.get(record.cwd) ?? new Map<string, { ids: string[]; newest: number }>();
    folders.set(record.cwd, units);
    const key = record.turnId !== undefined ? `turn:${record.turnId}` : `id:${record.id}`;
    const unit = units.get(key) ?? { ids: [], newest: record.createdAt };
    unit.ids.push(record.id);
    unit.newest = Math.max(unit.newest, record.createdAt);
    units.set(key, unit);
  }
  for (const units of folders.values()) {
    const newestFirst = [...units.values()].sort((a, b) => b.newest - a.newest);
    newestFirst.forEach((unit, rank) => {
      const tooOld = cutoff !== undefined && unit.newest < cutoff;
      const pastCap = maxTurnsPerFolder > 0 && rank >= maxTurnsPerFolder;
      if (tooOld || pastCap) for (const id of unit.ids) drop.add(id);
    });
  }
  return drop;
}

/**
 * Delete the refs anchoring [records], one `git update-ref --stdin` per
 * repository. Best effort: a repository that is gone has nothing to clean.
 */
async function deleteRefs(records: readonly CheckpointRecord[]): Promise<void> {
  const byRoot = new Map<string, string[]>();
  for (const record of records) {
    const list = byRoot.get(rootOf(record)) ?? [];
    list.push(`delete refs/uxnan/checkpoints/${record.id}\n`);
    byRoot.set(rootOf(record), list);
  }
  for (const [root, lines] of byRoot) {
    try {
      // A ref already gone is no error for `delete` without an old value.
      await runGit(root, ['update-ref', '--stdin'], { input: lines.join('') });
    } catch {
      // The repository itself is gone — nothing to clean up.
    }
  }
}

function rootOf(record: CheckpointRecord): string {
  return record.root ?? record.cwd;
}

function toCheckpoint(record: CheckpointRecord): Checkpoint {
  const checkpoint: Checkpoint = { id: record.id, createdAt: record.createdAt };
  if (record.label !== undefined) checkpoint.label = record.label;
  if (record.threadId !== undefined) checkpoint.threadId = record.threadId;
  return checkpoint;
}

function mapFileStatus(code: string): CheckpointFileStatus {
  const c = code[0];
  if (c === 'A') return 'added';
  if (c === 'D') return 'deleted';
  return 'modified';
}
