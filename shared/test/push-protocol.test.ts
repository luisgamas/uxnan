import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PUSH_GATEWAY_MAX_TTL_SECONDS,
  PUSH_GATEWAY_PUSH_PATH,
  PUSH_LABEL_MAX_CHARS,
  PUSH_MAX_PLAINTEXT_BYTES,
  PUSH_MAX_SEALED_CHARS,
  PUSH_PREVIEW_MAX_CHARS,
  PUSH_SEAL_INFO,
  PUSH_SEAL_OVERHEAD_BYTES,
  clipText,
  isPushCollapseKey,
  isPushEventKind,
  isPushPublicKeyHex,
  isPushToken,
  parsePushGatewayRequest,
  parseSealedPushPayload,
  pushGatewayOrigin,
  pushSigningMessage,
} from '../src/notifications/push-gateway.js';
import { validateRegisterNotificationsParams } from '../src/index.js';

interface Vector {
  phonePrivateKey: string;
  phonePublicKey: string;
  ephemeralPublicKey: string;
  nonce: string;
  plaintext: string;
  sealed: string;
  tampered: string;
  lowOrder: string;
}

// dist/test/push-protocol.test.js → shared/test/vectors/
const vector = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../test/vectors/push-seal-v1.json', import.meta.url)),
    'utf8',
  ),
) as Vector;

const ID = '0123456789abcdef0123456789abcdef';

test('a sealed push payload is read with its limits, and refused when malformed', () => {
  const ok = parseSealedPushPayload({
    v: 1,
    id: ID,
    kind: 'approval',
    threadId: 't',
    turnId: 'u',
    requestId: 'appr-u-1',
    title: 'x'.repeat(200),
    preview: 'p'.repeat(500),
    extra: 'dropped',
  });
  assert.ok(ok);
  assert.equal(ok.title?.length, PUSH_LABEL_MAX_CHARS);
  assert.equal(ok.preview?.length, PUSH_PREVIEW_MAX_CHARS);
  assert.equal((ok as unknown as Record<string, unknown>)['extra'], undefined);
  // `resolved` needs a request and no turn; the others need a turn.
  assert.ok(
    parseSealedPushPayload({ v: 1, id: ID, kind: 'resolved', threadId: 't', requestId: 'r' }),
  );
  assert.equal(parseSealedPushPayload({ v: 1, id: ID, kind: 'resolved', threadId: 't' }), null);
  assert.equal(
    parseSealedPushPayload({ v: 1, id: ID, kind: 'turnCompleted', threadId: 't' }),
    null,
  );
  assert.equal(
    parseSealedPushPayload({ v: 1, id: ID, kind: 'question', threadId: 't', turnId: 'u' }),
    null,
  );
  for (const bad of [
    null,
    [],
    { v: 2, id: ID, kind: 'turnError', threadId: 't', turnId: 'u' },
    { v: 1, id: 'nothex', kind: 'turnError', threadId: 't', turnId: 'u' },
    { v: 1, id: ID, kind: 'nope', threadId: 't', turnId: 'u' },
    { v: 1, id: ID, kind: 'turnError', threadId: '', turnId: 'u' },
    { v: 1, id: ID, kind: 'turnError', threadId: 't', turnId: 'u', title: 3 },
  ]) {
    assert.equal(parseSealedPushPayload(bad), null, JSON.stringify(bad));
  }
});

test('clipText cuts by code point and marks the cut', () => {
  assert.equal(clipText('short', 10), 'short');
  assert.equal(clipText('abcdef', 4), 'abc…');
  assert.equal(clipText('😀😀😀', 2), '😀…');
});

test('keys, kinds, tokens and collapse keys are recognized', () => {
  assert.ok(isPushPublicKeyHex('a'.repeat(64)));
  assert.ok(!isPushPublicKeyHex('A'.repeat(64)));
  assert.ok(!isPushPublicKeyHex('a'.repeat(63)));
  assert.ok(isPushEventKind('resolved'));
  assert.ok(!isPushEventKind('completed'));
  assert.ok(isPushToken('fcm:APA91b-x_y.z'));
  assert.ok(!isPushToken(''));
  assert.ok(!isPushToken('has space'));
  assert.ok(isPushCollapseKey('appr-1234-1'));
  assert.ok(!isPushCollapseKey('x'.repeat(65)));
});

test('the seal limits leave the sealed text within its cap', () => {
  assert.equal(PUSH_SEAL_OVERHEAD_BYTES, 61);
  const sealedBytes = PUSH_MAX_PLAINTEXT_BYTES + PUSH_SEAL_OVERHEAD_BYTES;
  assert.ok(Math.ceil(sealedBytes / 3) * 4 <= PUSH_MAX_SEALED_CHARS);
});

test('the signing message binds route, host, key, time, nonce and body', () => {
  const message = pushSigningMessage({
    host: 'gw.example.workers.dev',
    key: 'k',
    timestamp: 1700000000000,
    nonce: 'n',
    bodySha256: 'b',
  });
  assert.equal(
    message,
    `uxnan-push-v1|POST|${PUSH_GATEWAY_PUSH_PATH}|gw.example.workers.dev|k|1700000000000|n|b`,
  );
});

test('a push request is read, or refused as bad or too large', () => {
  const good = parsePushGatewayRequest({
    platform: 'android',
    token: 'tok',
    ciphertext: 'AAAA',
    collapseKey: 'c-1',
    ttl: 60,
  });
  assert.deepEqual(good, {
    ok: true,
    request: { platform: 'android', token: 'tok', ciphertext: 'AAAA', collapseKey: 'c-1', ttl: 60 },
  });
  assert.deepEqual(
    parsePushGatewayRequest({ platform: 'ios', token: 't', ciphertext: 'AAAA', silent: true }),
    { ok: true, request: { platform: 'ios', token: 't', ciphertext: 'AAAA', silent: true } },
  );
  assert.deepEqual(
    parsePushGatewayRequest({ platform: 'ios', token: 't', ciphertext: 'AAAA', silent: false }),
    { ok: true, request: { platform: 'ios', token: 't', ciphertext: 'AAAA' } },
  );
  assert.deepEqual(
    parsePushGatewayRequest({ platform: 'ios', token: 't', ciphertext: 'A'.repeat(4000) }),
    { ok: false, error: 'tooLarge' },
  );
  for (const bad of [
    null,
    { platform: 'web', token: 't', ciphertext: 'AAAA' },
    { platform: 'ios', token: '', ciphertext: 'AAAA' },
    { platform: 'ios', token: 't', ciphertext: '' },
    { platform: 'ios', token: 't', ciphertext: 'AAA' },
    { platform: 'ios', token: 't', ciphertext: 'AA*A' },
    { platform: 'ios', token: 't', ciphertext: 'AAAA', collapseKey: 'bad key' },
    { platform: 'ios', token: 't', ciphertext: 'AAAA', ttl: -1 },
    { platform: 'ios', token: 't', ciphertext: 'AAAA', ttl: PUSH_GATEWAY_MAX_TTL_SECONDS + 1 },
    { platform: 'ios', token: 't', ciphertext: 'AAAA', ttl: 1.5 },
    { platform: 'ios', token: 't', ciphertext: 'AAAA', silent: 'yes' },
  ]) {
    assert.deepEqual(parsePushGatewayRequest(bad), { ok: false, error: 'badRequest' });
  }
});

test('a gateway URL is https, or http only on this machine', () => {
  assert.equal(
    pushGatewayOrigin('https://gw.example.workers.dev/'),
    'https://gw.example.workers.dev',
  );
  assert.equal(pushGatewayOrigin('http://127.0.0.1:8787/x'), 'http://127.0.0.1:8787');
  assert.equal(pushGatewayOrigin('http://gw.example.com'), null);
  assert.equal(pushGatewayOrigin('wss://gw.example.com'), null);
  assert.equal(pushGatewayOrigin('not a url'), null);
});

test('notifications/register params need a token, a platform and a push key', () => {
  const pushKey = vector.phonePublicKey;
  assert.ok(
    validateRegisterNotificationsParams({ pushToken: 't', platform: 'ios', pushKey }).valid,
  );
  assert.ok(
    validateRegisterNotificationsParams({
      pushToken: 't',
      platform: 'android',
      pushKey,
      preferences: { turnCompleted: false },
    }).valid,
  );
  for (const bad of [
    { pushToken: 't', platform: 'ios' },
    { pushToken: 't', platform: 'ios', pushKey: 'xyz' },
    { pushToken: '', platform: 'ios', pushKey },
    { pushToken: 't', platform: 'web', pushKey },
  ]) {
    assert.equal(validateRegisterNotificationsParams(bad).valid, false, JSON.stringify(bad));
  }
});

/**
 * Opens the shared vector with WebCrypto — an implementation independent of
 * the bridge's (node:crypto) and the phone's (Dart) — so the vector itself is
 * proven to follow the construction in 02a §5.9.5.
 */
async function openWithWebCrypto(privateHex: string, sealedB64: string): Promise<string> {
  const s = globalThis.crypto.subtle;
  const sealed = Buffer.from(sealedB64, 'base64');
  const header = sealed.subarray(0, 33);
  const ephemeral = header.subarray(1);
  const nonce = sealed.subarray(33, 45);
  const body = sealed.subarray(45);
  const pkcs8 = Buffer.concat([
    Buffer.from('302e020100300506032b656e04220420', 'hex'),
    Buffer.from(privateHex, 'hex'),
  ]);
  const own = await s.importKey('pkcs8', pkcs8, { name: 'X25519' }, false, ['deriveBits']);
  const peer = await s.importKey('raw', ephemeral, { name: 'X25519' }, false, []);
  const shared = await s.deriveBits({ name: 'X25519', public: peer }, own, 256);
  const ikm = await s.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const salt = Buffer.concat([ephemeral, Buffer.from(vector.phonePublicKey, 'hex')]);
  const keyBits = await s.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode(PUSH_SEAL_INFO) },
    ikm,
    256,
  );
  const key = await s.importKey('raw', keyBits, 'AES-GCM', false, ['decrypt']);
  const plain = await s.decrypt({ name: 'AES-GCM', iv: nonce, additionalData: header }, key, body);
  return new TextDecoder().decode(plain);
}

test('the shared seal vector opens with an independent implementation', async () => {
  assert.equal(await openWithWebCrypto(vector.phonePrivateKey, vector.sealed), vector.plaintext);
  await assert.rejects(openWithWebCrypto(vector.phonePrivateKey, vector.tampered));
  await assert.rejects(openWithWebCrypto(vector.phonePrivateKey, vector.lowOrder));
  const payload = parseSealedPushPayload(JSON.parse(vector.plaintext));
  assert.equal(payload?.kind, 'turnCompleted');
  assert.equal(Buffer.from(vector.sealed, 'base64')[0], 1);
  assert.equal(
    Buffer.from(vector.sealed, 'base64').subarray(1, 33).toString('hex'),
    vector.ephemeralPublicKey,
  );
});
