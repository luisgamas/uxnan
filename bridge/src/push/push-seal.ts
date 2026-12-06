/**
 * Seals a background push for one phone (architecture/02a §5.9.5): only the
 * phone holding the private half of the push key it registered can open it.
 *
 * The construction uses the E2EE session's primitives and nothing else — a
 * fresh X25519 key pair per push, HKDF-SHA256, AES-256-GCM — with its own HKDF
 * `info` (`uxnan-push-v1`), so a push key can never stand in for a session key:
 *
 *   shared = X25519(ephemeralPrivate, phonePushPublic)        (all-zero → refuse)
 *   key    = HKDF-SHA256(shared, salt = ephemeralPublic || phonePushPublic,
 *                        info = "uxnan-push-v1", 32 bytes)
 *   sealed = 0x01 | ephemeralPublic | nonce(12) | AES-256-GCM(json, aad = 0x01 | ephemeralPublic) | tag
 *
 * The phone mirrors {@link openPush} in Dart (`sealed_push.dart`); both are
 * pinned to the same vector (`shared/test/vectors/push-seal-v1.json`).
 */
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  type KeyObject,
} from 'node:crypto';
import {
  PUSH_KEY_BYTES,
  PUSH_SEAL_INFO,
  PUSH_SEAL_NONCE_BYTES,
  PUSH_SEAL_OVERHEAD_BYTES,
  PUSH_SEAL_TAG_BYTES,
  PUSH_SEAL_VERSION,
  isPushPublicKeyHex,
  parseSealedPushPayload,
  type SealedPushPayload,
} from '@uxnan/shared';

/** PKCS#8 DER prefix of a raw 32-byte X25519 private key. */
const X25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b656e04220420', 'hex');

/** Test-only inputs that make a seal deterministic (vectors). */
export interface SealPushOptions {
  /** Raw 32-byte X25519 private key to use instead of a fresh one. */
  ephemeralPrivateKey?: Uint8Array;
  /** 12-byte nonce to use instead of a random one. */
  nonce?: Uint8Array;
}

/**
 * Seal `plaintext` (the UTF-8 JSON of a payload) to the phone's push public
 * key; returns the base64 the gateway forwards.
 */
export function sealPushBytes(
  phonePushKeyHex: string,
  plaintext: Uint8Array,
  options: SealPushOptions = {},
): string {
  if (!isPushPublicKeyHex(phonePushKeyHex)) throw new Error('not an X25519 push key');
  const phonePublic = Buffer.from(phonePushKeyHex, 'hex');
  const ephemeral = options.ephemeralPrivateKey
    ? x25519PrivateKey(options.ephemeralPrivateKey)
    : generateKeyPairSync('x25519').privateKey;
  const ephemeralPublic = x25519PublicBytes(ephemeral);
  const key = derivePushKey(ephemeral, phonePublic, ephemeralPublic, phonePublic);
  const nonce = options.nonce ? Buffer.from(options.nonce) : randomBytes(PUSH_SEAL_NONCE_BYTES);
  if (nonce.length !== PUSH_SEAL_NONCE_BYTES) throw new Error('a push nonce is 12 bytes');
  const header = Buffer.concat([Buffer.from([PUSH_SEAL_VERSION]), ephemeralPublic]);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(header);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  return Buffer.concat([header, nonce, body]).toString('base64');
}

/** Seal a payload object (its JSON) to the phone's push public key. */
export function sealPush(
  phonePushKeyHex: string,
  payload: SealedPushPayload,
  options: SealPushOptions = {},
): string {
  return sealPushBytes(phonePushKeyHex, Buffer.from(JSON.stringify(payload), 'utf8'), options);
}

/**
 * Open a sealed push with the phone's raw 32-byte X25519 private key. The
 * bridge never holds one; this is the reference the phone's Dart opener is
 * tested against. Throws when the push was not sealed to this key, was
 * altered, or is malformed.
 */
export function openPushBytes(phonePrivateKey: Uint8Array, sealedB64: string): Buffer {
  const sealed = Buffer.from(sealedB64, 'base64');
  if (sealed.length < PUSH_SEAL_OVERHEAD_BYTES || sealed[0] !== PUSH_SEAL_VERSION) {
    throw new Error('not a sealed push');
  }
  const header = sealed.subarray(0, 1 + PUSH_KEY_BYTES);
  const ephemeralPublic = header.subarray(1);
  const nonce = sealed.subarray(header.length, header.length + PUSH_SEAL_NONCE_BYTES);
  const body = sealed.subarray(header.length + PUSH_SEAL_NONCE_BYTES);
  const own = x25519PrivateKey(phonePrivateKey);
  const key = derivePushKey(own, ephemeralPublic, ephemeralPublic, x25519PublicBytes(own));
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(header);
  decipher.setAuthTag(body.subarray(body.length - PUSH_SEAL_TAG_BYTES));
  return Buffer.concat([
    decipher.update(body.subarray(0, body.length - PUSH_SEAL_TAG_BYTES)),
    decipher.final(),
  ]);
}

/** Open and parse a sealed push; `null` when it does not open or is not a payload. */
export function openPush(phonePrivateKey: Uint8Array, sealedB64: string): SealedPushPayload | null {
  try {
    return parseSealedPushPayload(
      JSON.parse(openPushBytes(phonePrivateKey, sealedB64).toString('utf8')),
    );
  } catch {
    return null;
  }
}

/** The X25519 public key (hex) of a raw private key — for tests and vectors. */
export function pushPublicKeyHex(privateKey: Uint8Array): string {
  return x25519PublicBytes(x25519PrivateKey(privateKey)).toString('hex');
}

function derivePushKey(
  ownPrivate: KeyObject,
  peerPublic: Buffer,
  ephemeralPublic: Buffer,
  phonePublic: Buffer,
): Buffer {
  const shared = diffieHellman({
    privateKey: ownPrivate,
    publicKey: createPublicKey({
      key: { kty: 'OKP', crv: 'X25519', x: peerPublic.toString('base64url') },
      format: 'jwk',
    }),
  });
  // A low-order peer key gives an all-zero secret anyone can compute.
  if (shared.every((b) => b === 0)) throw new Error('refusing a low-order X25519 key');
  return Buffer.from(
    hkdfSync(
      'sha256',
      shared,
      Buffer.concat([ephemeralPublic, phonePublic]),
      Buffer.from(PUSH_SEAL_INFO, 'utf8'),
      32,
    ),
  );
}

function x25519PrivateKey(raw: Uint8Array): KeyObject {
  if (raw.length !== PUSH_KEY_BYTES) throw new Error('an X25519 private key is 32 bytes');
  return createPrivateKey({
    key: Buffer.concat([X25519_PKCS8_PREFIX, Buffer.from(raw)]),
    format: 'der',
    type: 'pkcs8',
  });
}

function x25519PublicBytes(privateKey: KeyObject): Buffer {
  const jwk = createPublicKey(privateKey).export({ format: 'jwk' }) as { x?: string };
  if (typeof jwk.x !== 'string') throw new Error('failed to export an X25519 public key');
  return Buffer.from(jwk.x, 'base64url');
}
