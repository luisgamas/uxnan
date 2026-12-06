import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteShare, putShare, ShareWorkerError } from '../../src/shares/share-worker.js';
import type { FetchLike } from '../../src/relay/cloudflare.js';

const signer = { publicKeyHex: 'a'.repeat(64), sign: () => 'b'.repeat(128) };
const target = (fetch: FetchLike) => ({
  origin: 'https://uxnan-relay.demo.workers.dev',
  shareId: 'c'.repeat(32),
  signer,
  fetch,
});
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status });

test('a Worker without share routes is reported as one to update; revoking there is a no-op', async () => {
  const old: FetchLike = async () => new Response('Not Found', { status: 404 });
  await assert.rejects(
    putShare(target(old), new Uint8Array([1, 2, 3])),
    (err: unknown) => err instanceof ShareWorkerError && /predates shared links/.test(err.message),
  );
  assert.equal(await deleteShare(target(old)), false);
});

test('a lost challenge is retried once with a fresh one', async () => {
  const calls: string[] = [];
  let puts = 0;
  const flaky: FetchLike = async (url, init = {}) => {
    calls.push(`${init.method ?? 'GET'} ${new URL(url).pathname}`);
    if (url.endsWith('/challenge')) return json(200, { nonce: 'd'.repeat(64) });
    puts += 1;
    return puts === 1
      ? json(401, { error: 'unknown or expired challenge' })
      : json(200, { revision: 3 });
  };
  assert.deepEqual(await putShare(target(flaky), new Uint8Array([1])), { revision: 3 });
  assert.equal(calls.filter((c) => c.endsWith('/challenge')).length, 2);
});

test('a share published by another PC is refused in words a person can act on', async () => {
  const other: FetchLike = async (url) =>
    url.endsWith('/challenge')
      ? json(200, { nonce: 'd'.repeat(64) })
      : json(403, { error: 'this share belongs to another bridge' });
  await assert.rejects(putShare(target(other), new Uint8Array([1])), /published by another PC/);
});
