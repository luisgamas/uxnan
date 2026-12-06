import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { AgentCapabilities, AgentId, SendTurnOptions } from '@uxnan/shared';
import { JsonRpcErrorCode, RpcError, TURN_CHANGES_MAX_FILES } from '@uxnan/shared';
import {
  AgentManager,
  BaseAgentAdapter,
  CheckpointService,
  DaemonState,
  ThreadStore,
  TurnCheckpoints,
  boundDiff,
  createLogger,
  runGit,
  summarizeTurnChanges,
  turnMayWrite,
} from '../../src/index.js';
import type { ThreadChange } from '../../src/conversation/thread-store.js';
import { rmrf } from '../helpers/fs.js';

const CAPS: AgentCapabilities = {
  streaming: true,
  approvals: false,
  forking: false,
  images: false,
  reportsContextUsage: false,
};

/** An adapter whose turns run [work] in their folder, then end when told. */
class WritingAdapter extends BaseAgentAdapter {
  readonly agentId: AgentId = 'echo';
  readonly capabilities = CAPS;
  work: (cwd: string) => Promise<void> = async () => undefined;
  start(): Promise<void> {
    return Promise.resolve();
  }
  stop(): Promise<void> {
    return Promise.resolve();
  }
  async sendTurn(options: SendTurnOptions): Promise<void> {
    this.emit({ type: 'turn_started', threadId: options.threadId, turnId: options.turnId });
    await this.work(options.cwd ?? '');
  }
  cancelTurn(): Promise<void> {
    return Promise.resolve();
  }
  complete(threadId: string, turnId: string): void {
    this.emit({ type: 'turn_completed', threadId, turnId, data: { text: 'done' } });
  }
  abort(threadId: string, turnId: string): void {
    this.emit({ type: 'turn_aborted', threadId, turnId });
  }
}

async function newRepo(): Promise<string> {
  const dir = join(tmpdir(), `uxnan-turnckpt-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  await runGit(dir, ['init', '-b', 'main']);
  await runGit(dir, ['config', 'user.email', 'test@uxnan.dev']);
  await runGit(dir, ['config', 'user.name', 'Uxnan Test']);
  await runGit(dir, ['config', 'core.autocrlf', 'false']);
  await writeFile(join(dir, 'a.txt'), 'one\n');
  await runGit(dir, ['add', '-A']);
  await runGit(dir, ['commit', '-m', 'init']);
  return dir;
}

async function waitFor(predicate: () => Promise<boolean> | boolean, ms = 20_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('waitFor timed out');
}

async function setup(options: { budgetMs?: number } = {}) {
  const base = join(tmpdir(), `uxnan-turnckpt-state-${randomUUID()}`);
  const state = new DaemonState(base);
  const store = new ThreadStore(state);
  const checkpoints = new CheckpointService(state);
  const turnCheckpoints = new TurnCheckpoints({
    checkpoints,
    store,
    now: () => Date.now(),
    logger: createLogger('test', 'error'),
    ...(options.budgetMs !== undefined ? { budgetMs: options.budgetMs } : {}),
  });
  const manager = new AgentManager({
    store,
    notify: () => undefined,
    now: () => Date.now(),
    logger: createLogger('test', 'error'),
    defaultAgent: 'echo',
    turnCheckpoints,
  });
  const adapter = new WritingAdapter();
  manager.register(adapter);
  const changes: ThreadChange[] = [];
  store.onChange((change) => changes.push(change));
  return { base, store, checkpoints, turnCheckpoints, manager, adapter, changes };
}

/** Run one turn on [threadId] in [cwd] doing [work], to its end. */
async function runTurn(
  env: Awaited<ReturnType<typeof setup>>,
  threadId: string,
  cwd: string,
  work: (cwd: string) => Promise<void>,
): Promise<string> {
  env.adapter.work = work;
  const { turnId } = await env.manager.sendTurn(threadId, 'go', { cwd });
  env.adapter.complete(threadId, turnId);
  await waitFor(async () => (await env.store.getTurn(turnId)).status === 'completed');
  // The after-snapshot is taken right after the turn is stored as ended.
  await waitFor(() => env.manager.activeTurnId(threadId) === undefined);
  await env.turnCheckpoints.changes(threadId, turnId).catch(() => undefined);
  return turnId;
}

test('a turn that writes files carries its changes, diff and an undo', async () => {
  const repo = await newRepo();
  const env = await setup();
  const thread = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  const turnId = await runTurn(env, thread.id, repo, async (cwd) => {
    await writeFile(join(cwd, 'a.txt'), 'one\ntwo\n');
    await writeFile(join(cwd, 'b.txt'), 'new\n');
  });

  const turn = await env.store.getTurn(turnId);
  assert.equal(turn.changes?.fileCount, 2);
  assert.equal(turn.changes?.additions, 2);
  assert.deepEqual(turn.changes?.files.map((f) => `${f.status}:${f.path}`).sort(), [
    'added:b.txt',
    'modified:a.txt',
  ]);
  // Announced by the store, once on disk.
  const announced = env.changes.find((c) => c.type === 'turn' && c.turnId === turnId);
  assert.equal(announced?.type === 'turn' ? announced.changes?.fileCount : undefined, 2);

  const changes = await env.turnCheckpoints.changes(thread.id, turnId);
  assert.ok(changes.diff.includes('+two'));
  assert.equal(changes.files.length, 2);
  assert.equal(changes.truncated, undefined);

  const undone = await env.turnCheckpoints.undo(thread.id, turnId);
  assert.deepEqual(undone.conflicts, []);
  assert.equal(undone.undone, true);
  assert.equal(undone.changes?.undone, true);
  assert.equal(await readFile(join(repo, 'a.txt'), 'utf-8'), 'one\n');
  await assert.rejects(readFile(join(repo, 'b.txt')));
  assert.equal((await env.store.getTurn(turnId)).changes?.undone, true);
  // Undoing again is a no-op that says so.
  assert.equal((await env.turnCheckpoints.undo(thread.id, turnId)).undone, true);
  await rmrf(repo);
  await rmrf(env.base);
});

test('a turn that changes nothing keeps no snapshots and no changes', async () => {
  const repo = await newRepo();
  const env = await setup();
  const thread = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  const turnId = await runTurn(env, thread.id, repo, async () => undefined);
  assert.equal((await env.store.getTurn(turnId)).changes, undefined);
  assert.deepEqual(await env.store.turnMeta(thread.id, turnId), {});
  const refs = (await runGit(repo, ['for-each-ref', 'refs/uxnan/checkpoints'])).stdout;
  assert.equal(refs.trim(), '');
  await assert.rejects(
    env.turnCheckpoints.changes(thread.id, turnId),
    (err: unknown) => err instanceof RpcError && err.code === JsonRpcErrorCode.ResourceNotFound,
  );
  await rmrf(repo);
  await rmrf(env.base);
});

test('a turn in plan mode takes no snapshot: the agent cannot write', async () => {
  const repo = await newRepo();
  const env = await setup();
  (env.adapter as { capabilities: AgentCapabilities }).capabilities = {
    ...CAPS,
    accessModes: ['approveForMe', 'plan'],
    defaultAccessMode: 'approveForMe',
  };
  const thread = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  env.adapter.work = async () => undefined;
  const { turnId } = await env.manager.sendTurn(thread.id, 'plan it', {
    cwd: repo,
    accessMode: 'plan',
  });
  env.adapter.complete(thread.id, turnId);
  await waitFor(() => env.manager.activeTurnId(thread.id) === undefined);
  const refs = (await runGit(repo, ['for-each-ref', 'refs/uxnan/checkpoints'])).stdout;
  assert.equal(refs.trim(), '', 'no snapshot was taken');
  assert.deepEqual(await env.store.turnMeta(thread.id, turnId), {});
  // The same conversation in a mode that writes is snapshotted again.
  const next = await runTurn(env, thread.id, repo, async (cwd) => {
    await writeFile(join(cwd, 'a.txt'), 'changed\n');
  });
  assert.equal((await env.store.getTurn(next)).changes?.fileCount, 1);
  await rmrf(repo);
  await rmrf(env.base);
});

test('turnMayWrite: every mode but plan can change files', () => {
  assert.equal(turnMayWrite('plan'), false);
  for (const mode of ['requestApproval', 'approveForMe', 'fullAccess', undefined] as const) {
    assert.equal(turnMayWrite(mode), true, String(mode));
  }
});

test('a turn outside a git repository still runs, with no changes', async () => {
  const dir = join(tmpdir(), `uxnan-turnckpt-plain-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  const env = await setup();
  const thread = await env.store.startThread({ projectId: 'p', cwd: dir }, 1);
  const turnId = await runTurn(env, thread.id, dir, async (cwd) => {
    await writeFile(join(cwd, 'x.txt'), 'x');
  });
  const turn = await env.store.getTurn(turnId);
  assert.equal(turn.status, 'completed');
  assert.equal(turn.changes, undefined);
  await rmrf(dir);
  await rmrf(env.base);
});

test('a stopped turn still records what it changed before it stopped', async () => {
  const repo = await newRepo();
  const env = await setup();
  const thread = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  env.adapter.work = async (cwd) => writeFile(join(cwd, 'half.txt'), 'half\n');
  const { turnId } = await env.manager.sendTurn(thread.id, 'go', { cwd: repo });
  env.adapter.abort(thread.id, turnId);
  await waitFor(async () => (await env.store.getTurn(turnId)).changes !== undefined);
  assert.equal((await env.store.getTurn(turnId)).status, 'aborted');
  assert.equal((await env.store.getTurn(turnId)).changes?.files[0]?.path, 'half.txt');
  await rmrf(repo);
  await rmrf(env.base);
});

test('undo refuses, touching nothing, when a changed file was edited since', async () => {
  const repo = await newRepo();
  const env = await setup();
  const thread = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  const turnId = await runTurn(env, thread.id, repo, async (cwd) => {
    await writeFile(join(cwd, 'a.txt'), 'turn\n');
  });
  await writeFile(join(repo, 'a.txt'), 'person\n');
  const result = await env.turnCheckpoints.undo(thread.id, turnId);
  assert.equal(result.undone, false);
  assert.deepEqual(result.conflicts, ['a.txt']);
  assert.equal(await readFile(join(repo, 'a.txt'), 'utf-8'), 'person\n');
  assert.equal((await env.store.getTurn(turnId)).changes?.undone, undefined);
  await rmrf(repo);
  await rmrf(env.base);
});

test('undo is refused while an agent works in the same repository', async () => {
  const repo = await newRepo();
  const env = await setup();
  const first = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  const turnId = await runTurn(env, first.id, repo, async (cwd) => {
    await writeFile(join(cwd, 'a.txt'), 'turn\n');
  });
  const second = await env.store.startThread({ projectId: 'p', cwd: repo }, 2);
  env.adapter.work = async () => undefined;
  const running = await env.manager.sendTurn(second.id, 'busy', { cwd: repo });
  await assert.rejects(
    env.turnCheckpoints.undo(first.id, turnId),
    (err: unknown) => err instanceof RpcError && err.code === JsonRpcErrorCode.AgentBusy,
  );
  env.adapter.complete(second.id, running.turnId);
  await waitFor(() => env.manager.activeTurnId(second.id) === undefined);
  await rmrf(repo);
  await rmrf(env.base);
});

test('two conversations working in one repository at once are both marked overlapped', async () => {
  const repo = await newRepo();
  const env = await setup();
  const one = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  const two = await env.store.startThread({ projectId: 'p', cwd: repo }, 2);
  env.adapter.work = async () => undefined;
  const a = await env.manager.sendTurn(one.id, 'a', { cwd: repo });
  const b = await env.manager.sendTurn(two.id, 'b', { cwd: repo });
  await writeFile(join(repo, 'shared.txt'), 'both\n');
  env.adapter.complete(one.id, a.turnId);
  env.adapter.complete(two.id, b.turnId);
  await waitFor(async () => (await env.store.getTurn(a.turnId)).changes !== undefined);
  await waitFor(async () => (await env.store.getTurn(b.turnId)).changes !== undefined);
  assert.equal((await env.store.getTurn(a.turnId)).changes?.overlapped, true);
  assert.equal((await env.store.getTurn(b.turnId)).changes?.overlapped, true);
  await rmrf(repo);
  await rmrf(env.base);
});

test('a snapshot over the budget is skipped and the turn goes on', async () => {
  const repo = await newRepo();
  const env = await setup({ budgetMs: 0 });
  const thread = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  const turnId = await runTurn(env, thread.id, repo, async (cwd) => {
    await writeFile(join(cwd, 'a.txt'), 'turn\n');
  });
  assert.equal((await env.store.getTurn(turnId)).status, 'completed');
  assert.equal((await env.store.getTurn(turnId)).changes, undefined);
  await rmrf(repo);
  await rmrf(env.base);
});

test('a hand-off ends the earlier turn at a snapshot the later one starts from', async () => {
  const repo = await newRepo();
  const env = await setup();
  const thread = await env.store.startThread({ projectId: 'p', cwd: repo }, 1);
  const first = await env.store.startTurn(thread.id, 'one', 1);
  const second = await env.store.startTurn(thread.id, 'two', 2);
  await env.turnCheckpoints.before(thread.id, first.turnId, repo);
  await writeFile(join(repo, 'first.txt'), '1\n');
  await env.turnCheckpoints.handOff(thread.id, first.turnId, second.turnId);
  await writeFile(join(repo, 'second.txt'), '2\n');
  await env.turnCheckpoints.after(thread.id, second.turnId);
  const firstMeta = await env.store.turnMeta(thread.id, first.turnId);
  const secondMeta = await env.store.turnMeta(thread.id, second.turnId);
  assert.deepEqual(
    firstMeta.changes?.files.map((f) => f.path),
    ['first.txt'],
  );
  assert.deepEqual(
    secondMeta.changes?.files.map((f) => f.path),
    ['second.txt'],
  );
  await rmrf(repo);
  await rmrf(env.base);
});

test('summarize lists at most the bounded number of files, with every total', () => {
  const files = Array.from({ length: TURN_CHANGES_MAX_FILES + 3 }, (_, i) => ({
    path: `f${i}`,
    status: 'added' as const,
    additions: 1,
    deletions: 0,
  }));
  const changes = summarizeTurnChanges(
    { files, additions: files.length, deletions: 0, root: '/r' },
    false,
  );
  assert.equal(changes.fileCount, TURN_CHANGES_MAX_FILES + 3);
  assert.equal(changes.files.length, TURN_CHANGES_MAX_FILES);
  assert.equal(changes.additions, TURN_CHANGES_MAX_FILES + 3);
  assert.equal(changes.overlapped, undefined);
  assert.equal(
    summarizeTurnChanges({ files: [], additions: 0, deletions: 0, root: '/' }, true).overlapped,
    true,
  );
});

test('boundDiff keeps whole files under the byte budget', () => {
  const a = 'diff --git a/a b/a\n+aaaa\n';
  const b = 'diff --git a/b b/b\n+bbbb\n';
  assert.deepEqual(boundDiff(a + b, 1000), { diff: a + b, truncated: false });
  assert.deepEqual(boundDiff(a + b, a.length + 3), { diff: a, truncated: true });
});
