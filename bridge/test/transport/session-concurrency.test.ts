import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { rmrf } from '../helpers/fs.js';
import {
  InMemorySecretStore,
  createInMemoryIoPair,
  handleSecureConnection,
  startBridge,
} from '../../src/index.js';
import { FakePhone } from '../helpers/fake-phone.js';

/** How long the stand-in for a slow request (a big diff, a CLI spawn) takes. */
const SLOW_MS = 1_500;

test('a slow phone request does not hold up the heartbeat or an unrelated read', async () => {
  const baseDir = join(tmpdir(), `uxnan-lanes-${randomUUID()}`);
  const bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  const order: string[] = [];
  // Real method names (the router answers only known ones), with stand-in
  // handlers: `agent/models` is a request that really can take seconds.
  bridge.router.register('agent/models', async () => {
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    order.push('slow');
    return { ok: true };
  });
  bridge.router.register('thread/rename', async (params) => {
    const { threadId, step, delayMs } = params as {
      threadId: string;
      step: string;
      delayMs: number;
    };
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    order.push(`${threadId}:${step}`);
    return { step };
  });

  const sessionId = randomUUID();
  const [phoneIo, bridgeIo] = createInMemoryIoPair();
  void handleSecureConnection({
    io: bridgeIo,
    ctx: bridge.context,
    router: bridge.router,
    deviceState: bridge.context.deviceState,
    trustStore: bridge.trustStore,
    displayName: 'Test PC',
    route: 'lan',
    expectedSessionId: sessionId,
  });
  const phone = await FakePhone.connect(phoneIo, { sessionId });

  const slow = phone.request('agent/models');
  const started = performance.now();
  const status = await phone.request('bridge/status');
  const statusMs = performance.now() - started;
  assert.ok('result' in status);
  assert.ok(statusMs < SLOW_MS / 2, `heartbeat answered in ${statusMs.toFixed(0)} ms`);

  // One thread's requests still run in the order they were sent, even when
  // the first is the slower one.
  const first = phone.request('thread/rename', { threadId: 't1', step: 'a', delayMs: 200 });
  const second = phone.request('thread/rename', { threadId: 't1', step: 'b', delayMs: 0 });
  await Promise.all([first, second, slow]);
  assert.deepEqual(
    order.filter((o) => o.startsWith('t1:')),
    ['t1:a', 't1:b'],
  );
  assert.equal(order.at(-1), 'slow', 'the slow request answered last, not first');

  phone.close();
  await bridge.stop();
  await rmrf(baseDir);
});
