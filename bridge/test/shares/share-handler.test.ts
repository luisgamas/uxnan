import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JsonRpcErrorCode } from '@uxnan/shared';
import { createLogger } from '../../src/index.js';
import { HandlerRouter } from '../../src/handler-router.js';
import { registerShareHandlers } from '../../src/handlers/share-handler.js';
import type { BridgeContext } from '../../src/bridge-context.js';

/** A context whose share service records what the handlers asked it. */
function setup(): { router: HandlerRouter; calls: unknown[][] } {
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    async (...args: unknown[]): Promise<unknown> => {
      calls.push([name, ...args]);
      return { ok: name };
    };
  const ctx = {
    logger: createLogger('test', 'error'),
    now: () => 1,
    shares: {
      list: record('list'),
      create: record('create'),
      update: record('update'),
      revoke: record('revoke'),
    },
  } as unknown as BridgeContext;
  const router = new HandlerRouter(ctx);
  registerShareHandlers(router);
  return { router, calls };
}

async function call(router: HandlerRouter, method: string, params?: unknown) {
  return router.dispatch({
    jsonrpc: '2.0',
    id: 1,
    method,
    ...(params !== undefined ? { params } : {}),
  } as never);
}

test('share/create is a person publishing: the source is checked first', async () => {
  const { router, calls } = setup();
  const ok = await call(router, 'share/create', {
    source: { viewId: 'a'.repeat(32) },
    title: 'T',
    expiresInMs: 86_400_000,
  });
  assert.deepEqual((ok as { result?: unknown }).result, { ok: 'create' });
  assert.deepEqual(calls[0], [
    'create',
    { source: { kind: 'view', viewId: 'a'.repeat(32) }, title: 'T', expiresInMs: 86_400_000 },
    'person',
  ]);
  for (const source of [undefined, {}, { viewId: 'nope' }, { path: 'a.md', cwd: 'relative' }]) {
    const bad = await call(router, 'share/create', { source });
    assert.equal((bad as { error?: { code: number } }).error?.code, JsonRpcErrorCode.InvalidParams);
  }
  assert.equal(calls.length, 1);
});

test('share/update passes null to make a link permanent and leaves an absent expiry alone', async () => {
  const { router, calls } = setup();
  await call(router, 'share/update', { shareId: 'a'.repeat(32), expiresInMs: null });
  await call(router, 'share/update', { shareId: 'a'.repeat(32), title: 'New' });
  assert.deepEqual(calls, [
    ['update', { shareId: 'a'.repeat(32), expiresInMs: null }],
    ['update', { shareId: 'a'.repeat(32), title: 'New' }],
  ]);
  const bad = await call(router, 'share/update', { shareId: 'a'.repeat(32), expiresInMs: 'soon' });
  assert.equal((bad as { error?: { code: number } }).error?.code, JsonRpcErrorCode.InvalidParams);
});

test('share/list and share/revoke reach the service', async () => {
  const { router, calls } = setup();
  await call(router, 'share/list');
  await call(router, 'share/revoke', { shareId: 'b'.repeat(32) });
  assert.deepEqual(calls, [['list'], ['revoke', 'b'.repeat(32)]]);
});
