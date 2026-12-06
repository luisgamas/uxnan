import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRequest } from '@uxnan/shared';
import { RequestLanes, laneFor } from '../../src/transport/request-lanes.js';

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

test('laneFor: a thread, a directory write or a shared store orders; reads run free', () => {
  assert.deepEqual(laneFor(makeRequest(1, 'turn/send', { threadId: 't1', text: 'x' })), {
    key: 'thread:t1',
  });
  assert.deepEqual(laneFor(makeRequest(2, 'turn/cancel', { threadId: 't1' })), {
    key: 'thread:t1',
  });
  assert.deepEqual(laneFor(makeRequest(3, 'git/stage', { cwd: '/r', paths: ['a'] })), {
    key: 'cwd:/r',
  });
  assert.deepEqual(laneFor(makeRequest(4, 'git/commit', { cwd: '/r', message: 'm' })), {
    key: 'cwd:/r',
  });
  assert.deepEqual(laneFor(makeRequest(5, 'git/diff', { cwd: '/r' })), {});
  assert.deepEqual(laneFor(makeRequest(6, 'notifications/register', {})), {
    key: 'notifications',
  });
  assert.deepEqual(laneFor(makeRequest(7, 'settings/set', {})), { key: 'settings' });
  assert.deepEqual(laneFor(makeRequest(8, 'agent/models', { agentId: 'codex' })), {});
  assert.deepEqual(laneFor(makeRequest(9, 'bridge/status')), { urgent: true });
  assert.deepEqual(laneFor(null), {});
  assert.deepEqual(laneFor({ params: { threadId: '' } }), {});
});

test('RequestLanes: one lane runs in order even when the first task is slower', async () => {
  const lanes = new RequestLanes();
  const order: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  lanes.run({ key: 'thread:a' }, async () => {
    await gate;
    order.push('first');
  });
  lanes.run({ key: 'thread:a' }, async () => {
    order.push('second');
  });
  lanes.run({}, async () => {
    order.push('free');
  });
  await tick();
  assert.deepEqual(order, ['free']);
  release();
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(order, ['free', 'first', 'second']);
});

test('RequestLanes: a failing task does not block its lane', async () => {
  const lanes = new RequestLanes();
  const order: string[] = [];
  lanes.run({ key: 'thread:a' }, async () => {
    throw new Error('boom');
  });
  lanes.run({ key: 'thread:a' }, async () => {
    order.push('after');
  });
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(order, ['after']);
});

test('RequestLanes: at most [limit] run at once; urgent requests never wait', async () => {
  const lanes = new RequestLanes(2);
  const releases: (() => void)[] = [];
  const started: string[] = [];
  const slow = (name: string) => async (): Promise<void> => {
    started.push(name);
    await new Promise<void>((resolve) => releases.push(resolve));
  };
  lanes.run({}, slow('a'));
  lanes.run({}, slow('b'));
  lanes.run({}, slow('c'));
  lanes.run({ urgent: true }, slow('status'));
  await tick();
  assert.deepEqual(started, ['a', 'b', 'status'], 'c waits for a slot; status does not');
  assert.equal(lanes.running, 3);
  releases.shift()!(); // a ends → c takes its slot
  await tick();
  await tick();
  assert.deepEqual(started, ['a', 'b', 'status', 'c']);
  for (const release of releases.splice(0)) release();
  await tick();
  await tick();
  assert.equal(lanes.running, 0);
});

test('RequestLanes: urgent requests holding no slot never strand a waiter', async () => {
  const lanes = new RequestLanes(1);
  const order: string[] = [];
  let releaseFirst!: () => void;
  lanes.run({}, () => new Promise<void>((resolve) => (releaseFirst = resolve)));
  lanes.run({ urgent: true }, async () => void order.push('urgent'));
  lanes.run({}, async () => void order.push('second'));
  await tick();
  assert.deepEqual(order, ['urgent']);
  releaseFirst();
  await tick();
  await tick();
  assert.deepEqual(order, ['urgent', 'second']);
});
