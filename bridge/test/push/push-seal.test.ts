import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import {
  openPush,
  openPushBytes,
  pushPublicKeyHex,
  sealPush,
  sealPushBytes,
} from '../../src/index.js';

interface Vector {
  phonePrivateKey: string;
  phonePublicKey: string;
  ephemeralPrivateKey: string;
  ephemeralPublicKey: string;
  nonce: string;
  plaintext: string;
  sealed: string;
  tampered: string;
  lowOrder: string;
}

// The vector the phone's Dart opener is tested against too
// (dist/test/push → bridge → shared/test/vectors).
const vector = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../shared/test/vectors/push-seal-v1.json', import.meta.url)),
    'utf8',
  ),
) as Vector;

const hex = (value: string) => new Uint8Array(Buffer.from(value, 'hex'));

test('sealing reproduces the shared vector byte for byte', () => {
  assert.equal(pushPublicKeyHex(hex(vector.phonePrivateKey)), vector.phonePublicKey);
  assert.equal(pushPublicKeyHex(hex(vector.ephemeralPrivateKey)), vector.ephemeralPublicKey);
  const sealed = sealPushBytes(vector.phonePublicKey, Buffer.from(vector.plaintext, 'utf8'), {
    ephemeralPrivateKey: hex(vector.ephemeralPrivateKey),
    nonce: hex(vector.nonce),
  });
  assert.equal(sealed, vector.sealed);
});

test('the vector opens, and its tampered and low-order variants are refused', () => {
  const key = hex(vector.phonePrivateKey);
  assert.equal(openPushBytes(key, vector.sealed).toString('utf8'), vector.plaintext);
  assert.throws(() => openPushBytes(key, vector.tampered));
  assert.throws(() => openPushBytes(key, vector.lowOrder));
  assert.throws(() => openPushBytes(key, 'AQID'));
  assert.equal(openPush(key, vector.tampered), null);
  assert.equal(openPush(key, vector.sealed)?.kind, 'turnCompleted');
});

test('every seal is fresh, and only the addressed key opens it', () => {
  const mine = new Uint8Array(randomBytes(32));
  const other = new Uint8Array(randomBytes(32));
  const payload = {
    v: 1 as const,
    id: 'ab'.repeat(16),
    kind: 'resolved' as const,
    threadId: 't',
    requestId: 'r',
  };
  const a = sealPush(pushPublicKeyHex(mine), payload);
  const b = sealPush(pushPublicKeyHex(mine), payload);
  assert.notEqual(a, b, 'a new ephemeral key and nonce each time');
  assert.deepEqual(openPush(mine, a), payload);
  assert.equal(openPush(other, a), null);
  // An opened plaintext that is not a payload is not shown.
  assert.equal(openPush(mine, sealPushBytes(pushPublicKeyHex(mine), Buffer.from('{"v":9}'))), null);
});

test('sealing refuses a key that is not an X25519 public key', () => {
  assert.throws(() => sealPushBytes('zz', new Uint8Array(1)), /not an X25519 push key/);
  assert.throws(
    () => sealPushBytes(vector.phonePublicKey, new Uint8Array(1), { nonce: new Uint8Array(4) }),
    /12 bytes/,
  );
  assert.throws(() => pushPublicKeyHex(new Uint8Array(31)), /32 bytes/);
  // The all-zero point is low order: sealing to it would give a known key.
  assert.throws(() => sealPushBytes('0'.repeat(64), new Uint8Array(1)));
});
