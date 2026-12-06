import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { RpcError } from '@uxnan/shared';
import {
  CONTINUE_GRACE_MS,
  DaemonState,
  LimitContinuations,
  STALE_CONTINUATION_MS,
  ThreadStore,
  createLogger,
} from '../../src/index.js';
import { rmrf } from '../helpers/fs.js';

const T0 = 1_800_000_000_000;

/** A clock and a timer the test moves by hand. */
function fakeTime() {
  let now = T0;
  const timers: { at: number; fn: () => void; cancelled: boolean }[] = [];
  return {
    now: () => now,
    setTimer: (fn: () => void, ms: number) => {
      const timer = { at: now + ms, fn, cancelled: false };
      timers.push(timer);
      return { cancel: () => (timer.cancelled = true) };
    },
    async advance(ms: number) {
      now += ms;
      for (const timer of timers) {
        if (!timer.cancelled && timer.at <= now) {
          timer.cancelled = true;
          timer.fn();
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 30));
    },
    armed: () => timers.filter((t) => !t.cancelled).length,
  };
}

/** Wait (real time, bounded) until [done] holds: firing a continuation reads
 *  and writes the store, which a loaded machine may take longer than one tick
 *  to finish. */
async function eventually(done: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!done() && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

async function setup(time = fakeTime(), base = join(tmpdir(), `uxnan-cont-${randomUUID()}`)) {
  const store = new ThreadStore(new DaemonState(base), undefined, undefined, { now: time.now });
  const sent: string[] = [];
  const continuations = new LimitContinuations({
    store,
    send: async (threadId) => {
      sent.push(threadId);
    },
    now: time.now,
    logger: createLogger('test', 'error'),
    setTimer: time.setTimer,
  });
  return { base, store, sent, continuations, time };
}

async function limitedTurn(
  store: ThreadStore,
  resetsAt: number | undefined,
): Promise<{ threadId: string; turnId: string }> {
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'go', 1);
  await store.failTurn(thread.id, turnId, 2);
  await store.updateTurnMeta(thread.id, turnId, (meta) => ({
    ...meta,
    usageLimit: { agentId: 'codex', ...(resetsAt !== undefined ? { resetsAt } : {}) },
  }));
  return { threadId: thread.id, turnId };
}

test('a scheduled continuation is sent once the limit resets, then cleared', async () => {
  const env = await setup();
  const { threadId, turnId } = await limitedTurn(env.store, T0 + 3_600_000);
  const result = await env.continuations.schedule(threadId, turnId);
  assert.equal(result.usageLimit.continueInMs, 3_600_000 + CONTINUE_GRACE_MS);
  assert.equal(result.usageLimit.resetsInMs, 3_600_000);
  assert.equal(
    (await env.store.getTurn(turnId)).usageLimit?.continueInMs,
    3_600_000 + CONTINUE_GRACE_MS,
  );

  await env.time.advance(3_600_000);
  assert.deepEqual(env.sent, []);
  await env.time.advance(CONTINUE_GRACE_MS);
  await eventually(() => env.sent.length > 0);
  assert.deepEqual(env.sent, [threadId]);
  assert.equal((await env.store.getTurn(turnId)).usageLimit?.continueInMs, undefined);
  await rmrf(env.base);
});

test('a cancelled continuation never fires', async () => {
  const env = await setup();
  const { threadId, turnId } = await limitedTurn(env.store, T0 + 1000);
  await env.continuations.schedule(threadId, turnId);
  const cancelled = await env.continuations.cancel(threadId, turnId);
  assert.equal(cancelled.usageLimit.continueInMs, undefined);
  await env.time.advance(10 * 60_000);
  assert.deepEqual(env.sent, []);
  await rmrf(env.base);
});

test('scheduling is refused without a limit, or with an unknown reset', async () => {
  const env = await setup();
  const unknown = await limitedTurn(env.store, undefined);
  await assert.rejects(env.continuations.schedule(unknown.threadId, unknown.turnId), RpcError);
  const thread = await env.store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await env.store.startTurn(thread.id, 'ok', 1);
  await assert.rejects(env.continuations.schedule(thread.id, turnId), RpcError);
  await assert.rejects(env.continuations.cancel(thread.id, turnId), RpcError);
  await rmrf(env.base);
});

test('a conversation that moved on drops its continuation', async () => {
  const env = await setup();
  const { threadId, turnId } = await limitedTurn(env.store, T0 + 1000);
  await env.continuations.schedule(threadId, turnId);
  await env.store.startTurn(threadId, 'the person wrote again', 3);
  await env.time.advance(CONTINUE_GRACE_MS + 1000);
  assert.deepEqual(env.sent, []);
  assert.equal((await env.store.getTurn(turnId)).usageLimit?.continueInMs, undefined);
  await rmrf(env.base);
});

test('a continuation survives a bridge restart and fires when due', async () => {
  const time = fakeTime();
  const first = await setup(time);
  const { threadId, turnId } = await limitedTurn(first.store, T0 + 1000);
  await first.continuations.schedule(threadId, turnId);
  first.continuations.stop();
  await first.store.settled();

  // A new process on the same state, started after the moment passed.
  await time.advance(CONTINUE_GRACE_MS + 5000);
  const second = await setup(time, first.base);
  await second.continuations.init();
  await time.advance(0);
  await eventually(() => second.sent.length > 0);
  assert.deepEqual(second.sent, [threadId]);
  await rmrf(first.base);
});

test('a continuation overdue by more than a day is dropped at startup', async () => {
  const time = fakeTime();
  const first = await setup(time);
  const { threadId, turnId } = await limitedTurn(first.store, T0 + 1000);
  await first.continuations.schedule(threadId, turnId);
  first.continuations.stop();
  await first.store.settled();
  await time.advance(STALE_CONTINUATION_MS + CONTINUE_GRACE_MS + 10_000);
  const second = await setup(time, first.base);
  await second.continuations.init();
  await time.advance(0);
  assert.deepEqual(second.sent, []);
  assert.equal((await second.store.getTurn(turnId)).usageLimit?.continueInMs, undefined);
  assert.equal(second.time.armed(), 0);
  await rmrf(first.base);
});

test('scheduling a second turn of the same conversation replaces the first', async () => {
  const env = await setup();
  const a = await limitedTurn(env.store, T0 + 1000);
  await env.continuations.schedule(a.threadId, a.turnId);
  const { turnId: b } = await env.store.startTurn(a.threadId, 'again', 3);
  await env.store.failTurn(a.threadId, b, 4);
  await env.store.updateTurnMeta(a.threadId, b, (meta) => ({
    ...meta,
    usageLimit: { agentId: 'codex', resetsAt: T0 + 2000 },
  }));
  await env.continuations.schedule(a.threadId, b);
  assert.equal((await env.store.getTurn(a.turnId)).usageLimit?.continueInMs, undefined);
  await env.time.advance(CONTINUE_GRACE_MS + 3000);
  await eventually(() => env.sent.length > 0);
  assert.deepEqual(env.sent, [a.threadId]);
  await rmrf(env.base);
});
