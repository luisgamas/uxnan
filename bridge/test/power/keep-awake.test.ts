import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  AgentManager,
  DaemonState,
  EchoAgentAdapter,
  KeepAwake,
  ThreadStore,
  createLogger,
  keepAwakeCommand,
  type KeepAwakeChild,
} from '../../src/index.js';
import { rmrf } from '../helpers/fs.js';

const logger = createLogger('test', 'error');

/** A recorder standing in for the helper process: nothing real is started. */
class FakeChild extends EventEmitter implements KeepAwakeChild {
  killed = false;
  kill(): void {
    this.killed = true;
    this.emit('exit');
  }
}

function recorder(): {
  spawned: { command: string; args: string[]; child: FakeChild }[];
  spawn: (command: string, args: string[]) => FakeChild;
} {
  const spawned: { command: string; args: string[]; child: FakeChild }[] = [];
  return {
    spawned,
    spawn: (command, args) => {
      const child = new FakeChild();
      spawned.push({ command, args, child });
      return child;
    },
  };
}

test('keepAwakeCommand ties the helper to the bridge process on each platform', () => {
  assert.deepEqual(keepAwakeCommand('darwin', 42), {
    command: 'caffeinate',
    args: ['-i', '-w', '42'],
  });
  const linux = keepAwakeCommand('linux', 42)!;
  assert.equal(linux.command, 'systemd-inhibit');
  assert.ok(linux.args.includes('--what=idle:sleep'));
  assert.ok(linux.args.includes('--pid=42'));
  const windows = keepAwakeCommand('win32', 42)!;
  assert.equal(windows.command, 'powershell.exe');
  assert.match(windows.args.at(-1)!, /SetThreadExecutionState/);
  assert.match(windows.args.at(-1)!, /Wait-Process -Id 42$/);
  assert.equal(keepAwakeCommand('aix', 42), undefined);
});

test('holds one inhibitor while turns run and releases it when none does', () => {
  const { spawned, spawn } = recorder();
  const awake = new KeepAwake({ logger, enabled: true, platform: 'darwin', pid: 7, spawn });
  awake.update(1);
  awake.update(2);
  assert.equal(spawned.length, 1, 'one hold for any number of turns');
  assert.equal(awake.holding, true);
  awake.update(1);
  assert.equal(spawned[0]!.child.killed, false);
  awake.update(0);
  assert.equal(spawned[0]!.child.killed, true);
  assert.equal(awake.holding, false);
  awake.update(1);
  assert.equal(spawned.length, 2, 'the next turn takes a fresh hold');
  awake.stop();
  assert.equal(spawned[1]!.child.killed, true);
});

test('disabled, or on a machine without the helper, nothing is held', () => {
  const off = recorder();
  const disabled = new KeepAwake({ logger, enabled: false, platform: 'darwin', spawn: off.spawn });
  disabled.update(3);
  assert.equal(off.spawned.length, 0);

  const missing = recorder();
  const awake = new KeepAwake({ logger, enabled: true, platform: 'linux', spawn: missing.spawn });
  awake.update(1);
  missing.spawned[0]!.child.emit('error', new Error('spawn systemd-inhibit ENOENT'));
  assert.equal(awake.holding, false);
  awake.update(0);
  awake.update(1);
  assert.equal(missing.spawned.length, 1, 'never retried once the helper is missing');
});

test('the shared setting is followed live: off lets go at once, on holds a running turn', () => {
  const { spawned, spawn } = recorder();
  const awake = new KeepAwake({ logger, enabled: true, platform: 'darwin', spawn });
  awake.update(1);
  assert.equal(awake.holding, true);
  awake.setEnabled(false);
  assert.equal(awake.enabled, false);
  assert.equal(spawned[0]!.child.killed, true, 'turned off mid-turn: released');
  awake.update(2);
  assert.equal(spawned.length, 1, 'off: turns hold nothing');
  awake.setEnabled(true);
  assert.equal(spawned.length, 2, 'turned on while a turn runs: held at once');
  awake.update(0);
  awake.setEnabled(false);
  awake.setEnabled(true);
  assert.equal(spawned.length, 2, 'turned on with no turn running: nothing held');
  awake.stop();
});

test('a hold is released after the safety cap, and the next run of turns holds again', async () => {
  const { spawned, spawn } = recorder();
  const awake = new KeepAwake({
    logger,
    enabled: true,
    platform: 'darwin',
    spawn,
    maxHoldMs: 20,
  });
  awake.update(1);
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(spawned[0]!.child.killed, true);
  awake.update(2);
  assert.equal(spawned.length, 1, 'not re-taken while the same turns still look active');
  awake.update(0);
  awake.update(1);
  assert.equal(spawned.length, 2);
  awake.stop();
});

test('AgentManager reports how many turns run, so the hold follows real turns', async () => {
  const baseDir = join(tmpdir(), `uxnan-awake-${randomUUID()}`);
  const store = new ThreadStore(new DaemonState(baseDir));
  const counts: number[] = [];
  const manager = new AgentManager({
    store,
    notify: () => undefined,
    now: () => 1000,
    logger,
    defaultAgent: 'echo',
    onActiveTurnsChange: (n) => counts.push(n),
  });
  manager.register(new EchoAgentAdapter());
  const thread = await store.startThread({ projectId: 'p' }, 1);
  await manager.sendTurn(thread.id, 'hello');
  const deadline = Date.now() + 10_000;
  while (counts.at(-1) !== 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.deepEqual(counts, [1, 0]);
  await manager.stopAll();
  await rmrf(baseDir);
});
