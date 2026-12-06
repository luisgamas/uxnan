import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { GitCommandError } from '../../src/index.js';
import { CheckpointService, DaemonState, retentionDrops, runGit } from '../../src/index.js';
import { rmrf } from '../helpers/fs.js';

async function newRepoWithCommit(): Promise<string> {
  const dir = join(tmpdir(), `uxnan-ckpt-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  await runGit(dir, ['init', '-b', 'main']);
  await runGit(dir, ['config', 'user.email', 'test@uxnan.dev']);
  await runGit(dir, ['config', 'user.name', 'Uxnan Test']);
  await runGit(dir, ['config', 'core.autocrlf', 'false']);
  await writeFile(join(dir, 'tracked.txt'), 'v1\n');
  await runGit(dir, ['add', '-A']);
  await runGit(dir, ['commit', '-m', 'init']);
  return dir;
}

function newState(): DaemonState {
  return new DaemonState(join(tmpdir(), `uxnan-ckpt-state-${randomUUID()}`));
}

test('capture snapshots tracked changes and untracked files; diff lists them', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());

  await writeFile(join(repo, 'tracked.txt'), 'v1\nv2\n'); // modify tracked
  await writeFile(join(repo, 'new.txt'), 'brand new\n'); // untracked

  const checkpoint = await service.capture(repo, { now: 1000, label: 'wip' });
  assert.match(checkpoint.id, /[0-9a-f-]{36}/);
  assert.equal(checkpoint.label, 'wip');

  const diff = await service.diff(checkpoint.id);
  const paths = diff.files.map((f) => f.path).sort();
  assert.deepEqual(paths, ['new.txt', 'tracked.txt']);
  assert.equal(diff.files.find((f) => f.path === 'new.txt')?.status, 'added');
  assert.ok(diff.diff.includes('brand new'));

  await rmrf(repo);
});

test('apply restores file contents captured by the checkpoint', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());

  await writeFile(join(repo, 'tracked.txt'), 'checkpoint-state\n');
  const checkpoint = await service.capture(repo, { now: 1000 });

  // Diverge the working tree, then restore.
  await writeFile(join(repo, 'tracked.txt'), 'changed-after\n');
  await service.apply(checkpoint.id);

  assert.equal(await readFile(join(repo, 'tracked.txt'), 'utf-8'), 'checkpoint-state\n');
  await rmrf(repo);
});

test('apply deletes files created after the checkpoint and restores the rest', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());

  await writeFile(join(repo, 'tracked.txt'), 'snap\n');
  const checkpoint = await service.capture(repo, { now: 1000 });

  // Diverge: modify a tracked file and add a brand-new untracked one.
  await writeFile(join(repo, 'tracked.txt'), 'after\n');
  await writeFile(join(repo, 'extra.txt'), 'created after the checkpoint\n');
  await service.apply(checkpoint.id);

  assert.equal(await readFile(join(repo, 'tracked.txt'), 'utf-8'), 'snap\n');
  // The post-checkpoint file is gone (true revert parity).
  await assert.rejects(readFile(join(repo, 'extra.txt'), 'utf-8'));
  await rmrf(repo);
});

test('apply recreates a file deleted after the checkpoint', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());

  await writeFile(join(repo, 'keep.txt'), 'keep\n');
  await runGit(repo, ['add', '-A']);
  await runGit(repo, ['commit', '-m', 'add keep']);
  const checkpoint = await service.capture(repo, { now: 1000 });

  await rm(join(repo, 'keep.txt'), { force: true }); // delete after the checkpoint
  await service.apply(checkpoint.id);

  assert.equal(await readFile(join(repo, 'keep.txt'), 'utf-8'), 'keep\n');
  await rmrf(repo);
});

test('a capture never prunes; prune() keeps the newest turns per folder (ref + metadata)', async () => {
  const repo = await newRepoWithCommit();
  let now = 1000;
  const service = new CheckpointService(
    newState(),
    { maxTurnsPerFolder: 2, ttlDays: 0 },
    { now: () => now },
  );
  // Three turns, each a before and an after snapshot under its turnId.
  const turns: { before: string; after: string }[] = [];
  for (const [i, turnId] of ['t1', 't2', 't3'].entries()) {
    await writeFile(join(repo, 'tracked.txt'), `before ${i}\n`);
    const before = await service.snapshot(repo, { now: now++, turnId, label: 'turn-before' });
    await writeFile(join(repo, 'tracked.txt'), `after ${i}\n`);
    const after = await service.snapshot(repo, { now: now++, turnId, label: 'turn-after' });
    turns.push({ before: before.id, after: after.id });
  }
  // Nothing went while capturing: six snapshots, all anchored.
  for (const turn of turns) {
    assert.equal(await service.has(turn.before), true);
    assert.equal(await service.has(turn.after), true);
  }

  assert.equal(await service.prune(), 2);
  // The oldest turn went whole — both snapshots, refs and records.
  for (const id of [turns[0]!.before, turns[0]!.after]) {
    assert.equal(await service.has(id), false);
    await assert.rejects(runGit(repo, ['rev-parse', '--verify', `refs/uxnan/checkpoints/${id}`]));
  }
  // The two newest turns stay, refs included.
  for (const turn of turns.slice(1)) {
    for (const id of [turn.before, turn.after]) {
      assert.equal(await service.has(id), true);
      assert.ok(
        (await runGit(repo, ['rev-parse', '--verify', `refs/uxnan/checkpoints/${id}`])).stdout,
      );
    }
  }
  assert.equal(await service.prune(), 0);
  await rmrf(repo);
});

test('prune drops checkpoints older than the age limit', async () => {
  const repo = await newRepoWithCommit();
  let now = 0;
  const service = new CheckpointService(
    newState(),
    { maxTurnsPerFolder: 0, ttlDays: 1 },
    { now: () => now },
  );

  await writeFile(join(repo, 'tracked.txt'), 'old\n');
  const old = await service.capture(repo, { now: 0 });
  now = 2 * 24 * 60 * 60 * 1000;
  await writeFile(join(repo, 'tracked.txt'), 'new\n');
  const fresh = await service.capture(repo, { now });

  assert.equal(await service.prune(), 1);
  await assert.rejects(service.diff(old.id));
  assert.equal((await service.diff(fresh.id)).files.length >= 0, true);
  service.stop();
  await rmrf(repo);
});

test('a pruned snapshot leaves nothing reachable: git can collect its objects', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState(), { maxTurnsPerFolder: 1, ttlDays: 0 });
  await writeFile(join(repo, 'only-in-snapshot.txt'), 'a blob nothing else has\n');
  const first = await service.capture(repo, { now: 1 });
  const commit = (
    await runGit(repo, ['rev-parse', `refs/uxnan/checkpoints/${first.id}`])
  ).stdout.trim();
  await rm(join(repo, 'only-in-snapshot.txt'));
  await service.capture(repo, { now: 2 });
  service.stop();

  assert.equal(await service.prune(), 1);
  // No ref and no reflog keeps the pruned snapshot: it is unreachable.
  const { stdout } = await runGit(repo, ['fsck', '--unreachable', '--no-reflogs']);
  assert.match(stdout, new RegExp(`unreachable commit ${commit}`));
  await rmrf(repo);
});

test('retentionDrops counts a turn once and keeps a turn as new as its newest snapshot', () => {
  const day = 86_400_000;
  const records = [
    // An old turn that just ended: its before is old, its after new.
    { id: 'a1', cwd: '/r', turnId: 'long', createdAt: 1 * day },
    { id: 'a2', cwd: '/r', turnId: 'long', createdAt: 10 * day },
    { id: 'b1', cwd: '/r', turnId: 'short', createdAt: 5 * day },
    { id: 'b2', cwd: '/r', turnId: 'short', createdAt: 6 * day },
    // A checkpoint taken on request is a unit of its own.
    { id: 'm', cwd: '/r', createdAt: 7 * day },
    // Another folder has its own budget.
    { id: 'o1', cwd: '/other', turnId: 'x', createdAt: 2 * day },
  ];
  assert.deepEqual(
    [...retentionDrops(records, { maxTurnsPerFolder: 2, ttlDays: 0 }, 11 * day)].sort(),
    ['b1', 'b2'],
  );
  // The age limit goes by a turn's newest snapshot: a long turn that just
  // ended keeps its old before-snapshot, and a pair always goes together.
  assert.deepEqual(
    [...retentionDrops(records, { maxTurnsPerFolder: 0, ttlDays: 5 }, 11 * day)].sort(),
    ['o1'],
  );
  assert.deepEqual(
    [...retentionDrops(records, { maxTurnsPerFolder: 0, ttlDays: 4 }, 11 * day)].sort(),
    ['b1', 'b2', 'o1'],
  );
  assert.equal(retentionDrops(records, { maxTurnsPerFolder: 0, ttlDays: 0 }, 11 * day).size, 0);
});

test('schedulePrune folds calls into one background prune', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(
    newState(),
    { maxTurnsPerFolder: 1, ttlDays: 0 },
    { pruneDelayMs: 10 },
  );
  await writeFile(join(repo, 'tracked.txt'), 'x\n');
  const old = await service.snapshot(repo, { now: 1 });
  await writeFile(join(repo, 'tracked.txt'), 'y\n');
  await service.snapshot(repo, { now: 2 });
  service.schedulePrune();
  service.schedulePrune();
  assert.equal(await service.has(old.id), true);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(await service.has(old.id), false);
  await rmrf(repo);
});

test('diff on an unknown checkpoint id is rejected', async () => {
  const service = new CheckpointService(newState());
  await assert.rejects(service.diff('does-not-exist'));
});

test('capture before the first commit fails (no HEAD)', async () => {
  const dir = join(tmpdir(), `uxnan-ckpt-empty-${randomUUID()}`);
  await mkdir(dir, { recursive: true });
  await runGit(dir, ['init', '-b', 'main']);
  const service = new CheckpointService(newState());
  await assert.rejects(service.capture(dir, { now: 1 }), GitCommandError);
  await rmrf(dir);
});

test('snapshot answers its tree; an unchanged folder snapshots to the same tree', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());
  const a = await service.snapshot(repo, { now: 1 });
  const b = await service.snapshot(repo, { now: 2 });
  assert.equal(a.treeSha, b.treeSha);
  assert.equal(a.root, b.root);
  await writeFile(join(repo, 'tracked.txt'), 'changed\n');
  const c = await service.snapshot(repo, { now: 3 });
  assert.notEqual(c.treeSha, a.treeSha);
  await rmrf(repo);
});

test('snapshot never moves the user index, and leaves staged changes staged', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());
  await writeFile(join(repo, 'tracked.txt'), 'staged\n');
  await runGit(repo, ['add', 'tracked.txt']);
  await writeFile(join(repo, 'new.txt'), 'untracked\n');
  const before = (await runGit(repo, ['status', '--porcelain'])).stdout;
  await service.snapshot(repo, { now: 1 });
  assert.equal((await runGit(repo, ['status', '--porcelain'])).stdout, before);
  await rmrf(repo);
});

test('snapshot leaves the bridge attachment folders out', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());
  const a = await service.snapshot(repo, { now: 1 });
  await mkdir(join(repo, '.uxnan-attachments', 't1', '1'), { recursive: true });
  await writeFile(join(repo, '.uxnan-attachments', 't1', '1', 'a.png'), 'png');
  const b = await service.snapshot(repo, { now: 2 });
  assert.equal(b.treeSha, a.treeSha);
  await rmrf(repo);
});

test('snapshot of a folder inside a repository covers the whole repository', async () => {
  const repo = await newRepoWithCommit();
  await mkdir(join(repo, 'sub'), { recursive: true });
  const service = new CheckpointService(newState());
  const a = await service.snapshot(join(repo, 'sub'), { now: 1 });
  await writeFile(join(repo, 'outside.txt'), 'x\n');
  const b = await service.snapshot(join(repo, 'sub'), { now: 2 });
  const compared = await service.compare(a.id, b.id);
  assert.deepEqual(
    compared.files.map((f) => f.path),
    ['outside.txt'],
  );
  await rmrf(repo);
});

test('compare lists each changed file with its status and line counts', async () => {
  const repo = await newRepoWithCommit();
  await writeFile(join(repo, 'gone.txt'), 'a\nb\n');
  await runGit(repo, ['add', '-A']);
  await runGit(repo, ['commit', '-m', 'gone']);
  const service = new CheckpointService(newState());
  const before = await service.snapshot(repo, { now: 1 });
  await writeFile(join(repo, 'tracked.txt'), 'v1\nv2\nv3\n');
  await writeFile(join(repo, 'added.txt'), 'one\n');
  await writeFile(join(repo, 'bin.dat'), Buffer.from([0, 1, 2, 0, 3]));
  await rm(join(repo, 'gone.txt'));
  const after = await service.snapshot(repo, { now: 2 });
  const compared = await service.compare(before.id, after.id);
  const byPath = new Map(compared.files.map((f) => [f.path, f]));
  assert.deepEqual(byPath.get('tracked.txt'), {
    path: 'tracked.txt',
    status: 'modified',
    additions: 2,
    deletions: 0,
  });
  assert.equal(byPath.get('added.txt')?.status, 'added');
  assert.equal(byPath.get('gone.txt')?.status, 'deleted');
  assert.equal(byPath.get('gone.txt')?.deletions, 2);
  assert.equal(byPath.get('bin.dat')?.binary, true);
  assert.equal(compared.additions, 3);
  assert.equal(compared.deletions, 2);
  const diff = await service.compareDiff(before.id, after.id);
  assert.ok(diff.includes('+v2'));
  assert.ok(diff.includes('diff --git a/added.txt b/added.txt'));
  await rmrf(repo);
});

test('revert puts back exactly what changed between two snapshots', async () => {
  const repo = await newRepoWithCommit();
  await writeFile(join(repo, 'gone.txt'), 'keep me\n');
  await runGit(repo, ['add', '-A']);
  await runGit(repo, ['commit', '-m', 'gone']);
  await writeFile(join(repo, 'user-untracked.txt'), 'mine\n');
  const service = new CheckpointService(newState());
  const before = await service.snapshot(repo, { now: 1 });
  // The "turn": edits, a new file in a new folder, a deletion.
  await writeFile(join(repo, 'tracked.txt'), 'turn edit\n');
  await mkdir(join(repo, 'made', 'deep'), { recursive: true });
  await writeFile(join(repo, 'made', 'deep', 'new.txt'), 'new\n');
  await rm(join(repo, 'gone.txt'));
  const after = await service.snapshot(repo, { now: 2 });
  // Later, unrelated to the turn: must survive the undo.
  await writeFile(join(repo, 'later.txt'), 'later\n');

  const result = await service.revert(before.id, after.id);
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.reverted.sort(), ['gone.txt', 'made/deep/new.txt', 'tracked.txt']);
  assert.equal(await readFile(join(repo, 'tracked.txt'), 'utf-8'), 'v1\n');
  assert.equal(await readFile(join(repo, 'gone.txt'), 'utf-8'), 'keep me\n');
  await assert.rejects(readFile(join(repo, 'made', 'deep', 'new.txt')));
  await assert.rejects(readFile(join(repo, 'made', 'deep', 'x')), /ENOENT/);
  await assert.rejects(stat(join(repo, 'made')), /ENOENT/);
  assert.equal(await readFile(join(repo, 'later.txt'), 'utf-8'), 'later\n');
  assert.equal(await readFile(join(repo, 'user-untracked.txt'), 'utf-8'), 'mine\n');
  // The index was never touched: only the turn's worktree files moved.
  assert.equal((await runGit(repo, ['diff', '--cached', '--name-only'])).stdout, '');
  await rmrf(repo);
});

test('revert refuses, touching nothing, when a changed file was edited since', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());
  const before = await service.snapshot(repo, { now: 1 });
  await writeFile(join(repo, 'tracked.txt'), 'turn\n');
  await writeFile(join(repo, 'other.txt'), 'turn too\n');
  const after = await service.snapshot(repo, { now: 2 });
  await writeFile(join(repo, 'tracked.txt'), 'edited after the turn\n');

  const result = await service.revert(before.id, after.id);
  assert.deepEqual(result, { conflicts: ['tracked.txt'], reverted: [] });
  assert.equal(await readFile(join(repo, 'tracked.txt'), 'utf-8'), 'edited after the turn\n');
  assert.equal(await readFile(join(repo, 'other.txt'), 'utf-8'), 'turn too\n');
  await rmrf(repo);
});

test('revert of an unknown (pruned) snapshot is ResourceNotFound', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());
  const before = await service.snapshot(repo, { now: 1 });
  await assert.rejects(service.revert(before.id, 'gone'), /checkpoint not found/);
  await rmrf(repo);
});

test('discard drops the refs and records of the given checkpoints only', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());
  const a = await service.snapshot(repo, { now: 1 });
  const b = await service.snapshot(repo, { now: 2 });
  await service.discard([a.id, 'unknown']);
  assert.equal(await service.has(a.id), false);
  assert.equal(await service.has(b.id), true);
  await assert.rejects(runGit(repo, ['rev-parse', '--verify', `refs/uxnan/checkpoints/${a.id}`]));
  await rmrf(repo);
});

test('concurrent snapshots all land in checkpoints.json', async () => {
  const repo = await newRepoWithCommit();
  const service = new CheckpointService(newState());
  const taken = await Promise.all(
    Array.from({ length: 6 }, (_, i) => service.snapshot(repo, { now: i + 1 })),
  );
  for (const checkpoint of taken) assert.equal(await service.has(checkpoint.id), true);
  await rmrf(repo);
});
