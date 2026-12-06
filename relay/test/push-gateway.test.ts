import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, verify } from 'node:crypto';
import {
  PUSH_GATEWAY_HEADERS,
  PUSH_GATEWAY_IOS_ALERT,
  PUSH_GATEWAY_KEY_LIMIT,
  PUSH_GATEWAY_MAX_BODY_BYTES,
  PUSH_GATEWAY_PUSH_PATH,
  PUSH_GATEWAY_TOKEN_LIMIT,
  PUSH_GATEWAY_VERSION_PATH,
  PUSH_MAX_SEALED_CHARS,
  pushSigningMessage,
  type PushGatewayRequest,
} from '@uxnan/shared/push';
import {
  startLocalPushGateway,
  type LocalPushGatewayHandle,
  type UpstreamRequest,
  type UpstreamResponse,
} from '../src/local/start-local-push-gateway.js';
import { newIdentity, signHex, type Identity } from './helpers.js';

// The gateway on the real Workers runtime, with the bundle the publisher
// deploys. Google is a stand-in: every outbound request lands in `upstream`.
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const serviceAccount = JSON.stringify({
  type: 'service_account',
  project_id: 'uxnan-test',
  client_email: 'push@uxnan-test.iam.gserviceaccount.com',
  private_key: rsa.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
});

let calls: UpstreamRequest[] = [];
/** Per-token FCM answers; anything else is accepted. */
const fcmAnswers = new Map<string, UpstreamResponse>();

function upstream(request: UpstreamRequest): UpstreamResponse {
  calls.push(request);
  if (request.url === 'https://oauth2.googleapis.com/token') {
    return { status: 200, body: { access_token: 'access-1', expires_in: 3599 } };
  }
  const token = (JSON.parse(request.body) as { message: { token: string } }).message.token;
  return fcmAnswers.get(token) ?? { status: 200, body: { name: 'projects/x/messages/1' } };
}

let gateway: LocalPushGatewayHandle;
let unconfigured: LocalPushGatewayHandle;

before(async () => {
  gateway = await startLocalPushGateway({ serviceAccount, upstream });
  unconfigured = await startLocalPushGateway({ upstream });
});

after(async () => {
  await gateway.close();
  await unconfigured.close();
});

beforeEach(() => {
  calls = [];
});

const fcmCalls = (): UpstreamRequest[] => calls.filter((c) => c.url.includes('fcm.googleapis.com'));

function sealed(bytes = 300): string {
  return randomBytes(bytes).toString('base64');
}

interface PostOptions {
  identity?: Identity;
  signWith?: Identity;
  timestamp?: number;
  nonce?: string;
  host?: string;
  /** Sign this body but send `body`. */
  signedBody?: string;
  base?: string;
}

async function post(
  body: PushGatewayRequest | string,
  options: PostOptions = {},
): Promise<{ res: Response; json: Record<string, unknown>; headers: Record<string, string> }> {
  const base = options.base ?? gateway.url;
  const identity = options.identity ?? newIdentity();
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const timestamp = options.timestamp ?? Date.now();
  const nonce = options.nonce ?? randomBytes(16).toString('hex');
  const bodySha256 = createHash('sha256')
    .update(options.signedBody ?? text)
    .digest('hex');
  const sig = signHex(
    options.signWith ?? identity,
    pushSigningMessage({
      host: options.host ?? new URL(base).host,
      key: identity.publicKeyHex,
      timestamp,
      nonce,
      bodySha256,
    }),
  );
  const res = await fetch(`${base}${PUSH_GATEWAY_PUSH_PATH}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [PUSH_GATEWAY_HEADERS.key]: identity.publicKeyHex,
      [PUSH_GATEWAY_HEADERS.timestamp]: String(timestamp),
      [PUSH_GATEWAY_HEADERS.nonce]: nonce,
      [PUSH_GATEWAY_HEADERS.sig]: sig,
    },
    body: text,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { res, json, headers: Object.fromEntries(res.headers) };
}

function token(): string {
  return `tok-${randomBytes(8).toString('hex')}`;
}

test('/v1/version names the gateway and says whether it can send', async () => {
  const ok = await fetch(`${gateway.url}${PUSH_GATEWAY_VERSION_PATH}`);
  const body = (await ok.json()) as Record<string, unknown>;
  assert.equal(body['name'], 'uxnan-push-gateway');
  assert.equal(body['protocol'], 1);
  assert.equal(body['configured'], true);
  assert.equal(typeof body['version'], 'string');
  const off = (await (
    await fetch(`${unconfigured.url}${PUSH_GATEWAY_VERSION_PATH}`)
  ).json()) as Record<string, unknown>;
  assert.equal(off['configured'], false);
  assert.equal((await fetch(`${gateway.url}/v1/other`)).status, 404);
  assert.equal((await fetch(`${gateway.url}${PUSH_GATEWAY_PUSH_PATH}`)).status, 405);
});

test('without credentials a push is refused as not configured, and nothing leaves', async () => {
  const { res, json } = await post(
    { platform: 'android', token: token(), ciphertext: sealed() },
    { base: unconfigured.url },
  );
  assert.equal(res.status, 503);
  assert.equal(json['error'], 'notConfigured');
  assert.equal(calls.length, 0);
});

test('an Android push becomes one data-only FCM message, authorized by the service account', async () => {
  const to = token();
  const ciphertext = sealed();
  const { res, json } = await post({
    platform: 'android',
    token: to,
    ciphertext,
    collapseKey: 'appr-t-1',
    ttl: 600,
  });
  assert.equal(res.status, 200, JSON.stringify(json));
  assert.deepEqual(json, { delivered: true });
  // The OAuth exchange: a JWT signed with the service account's RSA key.
  const exchange = calls.find((c) => c.url === 'https://oauth2.googleapis.com/token');
  assert.ok(exchange, 'the first push trades a JWT for an access token');
  {
    const assertion = new URLSearchParams(exchange.body).get('assertion') ?? '';
    const [header, claims, signature] = assertion.split('.');
    assert.ok(
      verify(
        'sha256',
        Buffer.from(`${header}.${claims}`),
        rsa.publicKey,
        Buffer.from(signature ?? '', 'base64url'),
      ),
      'the JWT is signed with the service account key',
    );
    const decoded = JSON.parse(Buffer.from(claims ?? '', 'base64url').toString()) as Record<
      string,
      unknown
    >;
    assert.equal(decoded['iss'], 'push@uxnan-test.iam.gserviceaccount.com');
    assert.equal(decoded['scope'], 'https://www.googleapis.com/auth/firebase.messaging');
    assert.equal(decoded['aud'], 'https://oauth2.googleapis.com/token');
  }
  const [send] = fcmCalls();
  assert.ok(send);
  assert.equal(send.url, 'https://fcm.googleapis.com/v1/projects/uxnan-test/messages:send');
  assert.equal(send.headers['authorization'], 'Bearer access-1');
  assert.deepEqual(JSON.parse(send.body), {
    message: {
      token: to,
      data: { v: '1', c: ciphertext },
      android: { priority: 'HIGH', ttl: '600s', collapse_key: 'appr-t-1' },
    },
  });
});

test('an iOS push is a generic alert the app may replace, carrying the sealed data', async () => {
  const to = token();
  const ciphertext = sealed();
  const before = Math.floor(Date.now() / 1000);
  const { res } = await post({
    platform: 'ios',
    token: to,
    ciphertext,
    collapseKey: 'q-1',
    ttl: 120,
  });
  assert.equal(res.status, 200);
  const [send] = fcmCalls();
  const message = (JSON.parse(send!.body) as { message: Record<string, unknown> }).message;
  assert.deepEqual(message['data'], { v: '1', c: ciphertext });
  const apns = message['apns'] as {
    headers: Record<string, string>;
    payload: { aps: Record<string, unknown> };
  };
  assert.equal(apns.headers['apns-push-type'], 'alert');
  assert.equal(apns.headers['apns-priority'], '10');
  assert.equal(apns.headers['apns-collapse-id'], 'q-1');
  const expiry = Number(apns.headers['apns-expiration']);
  assert.ok(expiry >= before + 120 && expiry <= before + 125);
  assert.deepEqual(apns.payload.aps, {
    alert: { title: PUSH_GATEWAY_IOS_ALERT.title, body: PUSH_GATEWAY_IOS_ALERT.body },
    'mutable-content': 1,
    sound: 'default',
  });
});

test('the access token is reused across pushes', async () => {
  await post({ platform: 'android', token: token(), ciphertext: sealed() });
  await post({ platform: 'android', token: token(), ciphertext: sealed() });
  assert.equal(calls.filter((c) => c.url.includes('oauth2')).length, 0);
  assert.equal(fcmCalls().length, 2);
});

test('a missing, forged, moved or altered signature is refused before anything is sent', async () => {
  const body = { platform: 'android', token: token(), ciphertext: sealed() } as const;
  const bare = await fetch(`${gateway.url}${PUSH_GATEWAY_PUSH_PATH}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  assert.equal(bare.status, 401);
  for (const options of [
    { signWith: newIdentity() },
    { host: 'gateway.example.workers.dev' },
    { signedBody: JSON.stringify({ ...body, token: 'someone-else' }) },
  ]) {
    const { res, json } = await post(body, options);
    assert.equal(res.status, 401, JSON.stringify(options));
    assert.equal(json['error'], 'badSignature');
  }
  assert.equal(calls.length, 0);
});

test('a stale clock is refused with the gateway time, and a corrected retry passes', async () => {
  const identity = newIdentity();
  const body = { platform: 'android', token: token(), ciphertext: sealed() } as const;
  const skewed = await post(body, { identity, timestamp: Date.now() - 10 * 60_000 });
  assert.equal(skewed.res.status, 401);
  assert.equal(skewed.json['error'], 'clockSkew');
  assert.equal(typeof skewed.json['now'], 'number');
  assert.ok(Math.abs((skewed.json['now'] as number) - Date.now()) < 5_000);
  const retried = await post(body, { identity, timestamp: skewed.json['now'] as number });
  assert.equal(retried.res.status, 200);
});

test('a request is accepted once: replaying it is refused', async () => {
  const identity = newIdentity();
  const nonce = randomBytes(16).toString('hex');
  const timestamp = Date.now();
  const body = { platform: 'android', token: token(), ciphertext: sealed() } as const;
  assert.equal((await post(body, { identity, nonce, timestamp })).res.status, 200);
  const replay = await post(body, { identity, nonce, timestamp });
  assert.equal(replay.res.status, 409);
  assert.equal(replay.json['error'], 'replayed');
  assert.equal(fcmCalls().length, 1);
});

test('one bridge key is held to its rate limit', async () => {
  const identity = newIdentity();
  for (let i = 0; i < PUSH_GATEWAY_KEY_LIMIT.count; i++) {
    const { res } = await post(
      { platform: 'android', token: token(), ciphertext: sealed(64) },
      { identity },
    );
    assert.equal(res.status, 200, `push ${i}`);
  }
  const over = await post(
    { platform: 'android', token: token(), ciphertext: sealed(64) },
    { identity },
  );
  assert.equal(over.res.status, 429);
  assert.equal(over.json['error'], 'rateLimited');
  assert.ok((over.json['retryAfterMs'] as number) > 0);
  assert.ok(Number(over.headers['retry-after']) >= 1);
  assert.equal(fcmCalls().length, PUSH_GATEWAY_KEY_LIMIT.count);
});

test('one phone token is held to its rate limit, whichever bridges send', async () => {
  const to = token();
  for (let i = 0; i < PUSH_GATEWAY_TOKEN_LIMIT.count; i++) {
    const { res } = await post({ platform: 'android', token: to, ciphertext: sealed(64) });
    assert.equal(res.status, 200, `push ${i}`);
  }
  const over = await post({ platform: 'android', token: to, ciphertext: sealed(64) });
  assert.equal(over.res.status, 429);
  assert.equal(fcmCalls().length, PUSH_GATEWAY_TOKEN_LIMIT.count);
});

test('the payload and body caps are enforced', async () => {
  const big = await post({
    platform: 'android',
    token: token(),
    ciphertext: 'A'.repeat(PUSH_MAX_SEALED_CHARS + 4),
  });
  assert.equal(big.res.status, 413);
  assert.equal(big.json['error'], 'tooLarge');
  const huge = await post(
    JSON.stringify({
      platform: 'android',
      token: token(),
      ciphertext: sealed(),
      pad: 'x'.repeat(PUSH_GATEWAY_MAX_BODY_BYTES),
    }),
  );
  assert.equal(huge.res.status, 413);
  const junk = await post('not json');
  assert.equal(junk.res.status, 400);
  assert.equal(junk.json['error'], 'badRequest');
  assert.equal(fcmCalls().length, 0);
});

test('a token FCM calls gone is refused from then on without asking FCM again', async () => {
  const dead = token();
  fcmAnswers.set(dead, {
    status: 404,
    body: {
      error: {
        code: 404,
        status: 'NOT_FOUND',
        message: 'Requested entity was not found.',
        details: [
          {
            '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError',
            errorCode: 'UNREGISTERED',
          },
        ],
      },
    },
  });
  const first = await post({ platform: 'android', token: dead, ciphertext: sealed() });
  assert.equal(first.res.status, 410);
  assert.equal(first.json['error'], 'unregistered');
  const again = await post({ platform: 'android', token: dead, ciphertext: sealed() });
  assert.equal(again.res.status, 410);
  assert.equal(fcmCalls().length, 1);
});

test('an FCM failure that is not the token reports upstream', async () => {
  const to = token();
  fcmAnswers.set(to, { status: 503, body: { error: { code: 503, status: 'UNAVAILABLE' } } });
  const { res, json } = await post({ platform: 'android', token: to, ciphertext: sealed() });
  assert.equal(res.status, 502);
  assert.equal(json['error'], 'upstream');
  fcmAnswers.delete(to);
  assert.equal(
    (await post({ platform: 'android', token: to, ciphertext: sealed() })).res.status,
    200,
  );
});
