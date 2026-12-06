import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  SHARE_KEY_BYTES,
  SHARE_MAX_EXPIRY_MS,
  decodeShareKey,
  deriveShareKey,
  encodeShareKey,
  isShareExpiry,
  isShareId,
  openSharePayload,
  parseSharePath,
  sealSharePayload,
  shareChallengePath,
  shareContentPath,
  shareLink,
  shareSigningMessage,
  shareViewerPath,
} from '../src/relay/protocol.js';
import { METHOD_NAMES, SHARE_TOOL_NAME, StreamNotification } from '../src/index.js';

const ID = '0123456789abcdef0123456789abcdef';
const OTHER = 'f'.repeat(32);

test('isShareId accepts 32 lowercase hex characters only', () => {
  assert.ok(isShareId(ID));
  assert.ok(!isShareId(ID.toUpperCase()));
  assert.ok(!isShareId(ID.slice(1)));
  assert.ok(!isShareId(42));
});

test('share paths round-trip through parseSharePath and nothing else parses', () => {
  assert.deepEqual(parseSharePath(shareViewerPath(ID)), { route: 'viewer', shareId: ID });
  assert.deepEqual(parseSharePath(shareContentPath(ID)), { route: 'content', shareId: ID });
  assert.deepEqual(parseSharePath(shareChallengePath(ID)), { route: 'challenge', shareId: ID });
  for (const bad of [
    '/s/',
    `/s/${ID}/x`,
    `/v1/shares/${ID}/other`,
    `/v1/shares/${ID.toUpperCase()}`,
    `/v1/host/${ID}`,
    `s/${ID}`,
  ]) {
    assert.equal(parseSharePath(bad), null, bad);
  }
});

test('the signing message binds op, host, share, nonce, body and expiry', () => {
  const base = {
    op: 'put',
    host: 'r.example.dev',
    shareId: ID,
    nonce: 'n',
    bodySha256: 'h',
  } as const;
  const message = shareSigningMessage(base);
  assert.equal(message, `uxnan-share-v1|put|r.example.dev|${ID}|n|h|`);
  assert.equal(
    shareSigningMessage({ ...base, expiresInMs: 60_000 }),
    `uxnan-share-v1|put|r.example.dev|${ID}|n|h|60000`,
  );
  assert.notEqual(shareSigningMessage({ ...base, op: 'delete' }), message);
  assert.notEqual(shareSigningMessage({ ...base, host: 'other.dev' }), message);
  assert.notEqual(shareSigningMessage({ ...base, shareId: OTHER }), message);
});

test('isShareExpiry accepts whole ms from one second to the maximum', () => {
  assert.ok(isShareExpiry(1_000));
  assert.ok(isShareExpiry(SHARE_MAX_EXPIRY_MS));
  assert.ok(!isShareExpiry(999));
  assert.ok(!isShareExpiry(SHARE_MAX_EXPIRY_MS + 1));
  assert.ok(!isShareExpiry(1.5e5 + 0.5));
  assert.ok(!isShareExpiry('60000'));
});

test('keys are 43 base64url characters in the link fragment', () => {
  const key = new Uint8Array(randomBytes(SHARE_KEY_BYTES));
  const text = encodeShareKey(key);
  assert.match(text, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(decodeShareKey(text), key);
  assert.equal(decodeShareKey(`${text}A`), null);
  assert.equal(decodeShareKey('!'.repeat(43)), null);
  assert.equal(
    shareLink('wss://uxnan-relay.demo.workers.dev', ID, key),
    `https://uxnan-relay.demo.workers.dev/s/${ID}#${text}`,
  );
  assert.equal(shareLink('ws://127.0.0.1:8787/', ID, key), `http://127.0.0.1:8787/s/${ID}#${text}`);
});

test('a key is derived per share and the same master gives the same key', async () => {
  const master = new Uint8Array(randomBytes(32));
  const a = await deriveShareKey(master, ID);
  assert.equal(a.length, SHARE_KEY_BYTES);
  assert.deepEqual(await deriveShareKey(master, ID), a);
  assert.notDeepEqual(await deriveShareKey(master, OTHER), a);
  assert.notDeepEqual(await deriveShareKey(new Uint8Array(randomBytes(32)), ID), a);
});

test('a sealed payload opens with its key and share id, and carries no plaintext', async () => {
  const key = await deriveShareKey(new Uint8Array(randomBytes(32)), ID);
  const html = `<!doctype html><h1>Quarterly plan</h1>${'<p>secret figures 4711</p>'.repeat(50)}`;
  const sealed = await sealSharePayload(key, ID, { v: 1, title: 'Plan', html });
  assert.equal(sealed[0], 1);
  const text = Buffer.from(sealed).toString('latin1');
  for (const needle of ['Quarterly', 'secret', '4711', 'Plan', 'doctype']) {
    assert.ok(!text.includes(needle), needle);
  }
  // Compressed before sealing: repetitive HTML shrinks.
  assert.ok(sealed.length < Buffer.byteLength(html));
  assert.deepEqual(await openSharePayload(key, ID, sealed), { v: 1, title: 'Plan', html });
  // Two seals of the same payload differ (fresh IV).
  const again = await sealSharePayload(key, ID, { v: 1, title: 'Plan', html });
  assert.notDeepEqual(again, sealed);
});

test('opening fails with the wrong key, another share id, or a changed byte', async () => {
  const master = new Uint8Array(randomBytes(32));
  const key = await deriveShareKey(master, ID);
  const sealed = await sealSharePayload(key, ID, { v: 1, title: 't', html: '<p>x</p>' });
  await assert.rejects(openSharePayload(await deriveShareKey(master, OTHER), ID, sealed));
  await assert.rejects(openSharePayload(key, OTHER, sealed));
  const tampered = sealed.slice();
  tampered[tampered.length - 1] = (tampered[tampered.length - 1] ?? 0) ^ 1;
  await assert.rejects(openSharePayload(key, ID, tampered));
  await assert.rejects(openSharePayload(key, ID, sealed.subarray(0, 10)), /not a sealed share/);
  await assert.rejects(openSharePayload(new Uint8Array(16), ID, sealed), /32 bytes/);
});

test('share methods, notification and tool name are registered', () => {
  for (const method of ['share/create', 'share/list', 'share/update', 'share/revoke']) {
    assert.ok((METHOD_NAMES as readonly string[]).includes(method), method);
  }
  assert.equal(StreamNotification.ShareChanged, 'stream/share/changed');
  assert.equal(SHARE_TOOL_NAME, 'share_publish');
});
