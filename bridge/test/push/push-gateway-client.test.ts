import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import {
  startLocalPushGateway,
  type LocalPushGatewayHandle,
  type UpstreamRequest,
  type UpstreamResponse,
} from 'uxnan-relay/local-push-gateway';
import {
  DEFAULT_PUSH_GATEWAY_URL,
  PushGatewayClient,
  openPush,
  pushPublicKeyHex,
  resolvePushGatewayUrl,
  sealPush,
  type PushGatewaySigner,
} from '../../src/index.js';

// The bridge's client against the real gateway Worker (workerd), with Google
// replaced by a stand-in: proves signing, clock correction and the outcomes
// end to end, without ever calling Google or Apple.
function identity(): PushGatewaySigner {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const x = (publicKey.export({ format: 'jwk' }) as { x: string }).x;
  return {
    publicKeyHex: Buffer.from(x, 'base64url').toString('hex'),
    sign: (message) => sign(null, Buffer.from(message, 'utf8'), privateKey).toString('hex'),
  };
}

const serviceAccount = JSON.stringify({
  project_id: 'uxnan-test',
  client_email: 'push@uxnan-test.iam.gserviceaccount.com',
  private_key: generateKeyPairSync('rsa', { modulusLength: 2048 })
    .privateKey.export({ format: 'pem', type: 'pkcs8' })
    .toString(),
});

const fcmBodies: { token: string; data: Record<string, string> }[] = [];
const answers = new Map<string, UpstreamResponse>();

function upstream(request: UpstreamRequest): UpstreamResponse {
  if (request.url.includes('oauth2')) {
    return { status: 200, body: { access_token: 'a', expires_in: 3600 } };
  }
  const message = (
    JSON.parse(request.body) as {
      message: { token: string; data: Record<string, string> };
    }
  ).message;
  fcmBodies.push(message);
  return answers.get(message.token) ?? { status: 200, body: { name: 'm' } };
}

let gateway: LocalPushGatewayHandle;

before(async () => {
  gateway = await startLocalPushGateway({ serviceAccount, upstream });
});

after(async () => {
  await gateway.close();
});

test('a sealed push reaches FCM through the gateway, still sealed for the phone', async () => {
  const phoneKey = new Uint8Array(randomBytes(32));
  const client = new PushGatewayClient({ url: gateway.url, signer: identity() });
  const payload = {
    v: 1 as const,
    id: 'cd'.repeat(16),
    kind: 'turnCompleted' as const,
    threadId: 'thread-1',
    turnId: 'turn-1',
    preview: 'All tests pass.',
  };
  const ciphertext = sealPush(pushPublicKeyHex(phoneKey), payload);
  assert.equal(
    await client.send({ platform: 'android', token: 'tok-e2e', ciphertext, ttl: 60 }),
    'delivered',
  );
  const sent = fcmBodies.find((m) => m.token === 'tok-e2e');
  assert.ok(sent);
  assert.deepEqual(openPush(phoneKey, sent.data['c']!), payload);
});

test('a bridge clock ten minutes off is corrected from the gateway and the push goes through', async () => {
  const client = new PushGatewayClient({
    url: gateway.url,
    signer: identity(),
    now: () => Date.now() - 10 * 60_000,
  });
  const request = { platform: 'ios' as const, token: 'tok-skew', ciphertext: 'AAAA' };
  assert.equal(await client.send(request), 'delivered');
  assert.equal(await client.send(request), 'delivered', 'the offset is kept');
});

test('gone, throttled and failing answers map to what the push service acts on', async () => {
  answers.set('tok-gone', {
    status: 404,
    body: { error: { details: [{ errorCode: 'UNREGISTERED' }] } },
  });
  answers.set('tok-broken', { status: 500, body: {} });
  const client = new PushGatewayClient({ url: gateway.url, signer: identity() });
  assert.equal(
    await client.send({ platform: 'android', token: 'tok-gone', ciphertext: 'AAAA' }),
    'unregistered',
  );
  assert.equal(
    await client.send({ platform: 'android', token: 'tok-broken', ciphertext: 'AAAA' }),
    'failed',
  );
  let last = '';
  for (let i = 0; i < 31; i++) {
    last = await client.send({ platform: 'android', token: 'tok-busy', ciphertext: 'AAAA' });
  }
  assert.equal(last, 'rateLimited');
  const unreachable = new PushGatewayClient({ url: 'http://127.0.0.1:9', signer: identity() });
  assert.equal(
    await unreachable.send({ platform: 'android', token: 't', ciphertext: 'AAAA' }),
    'failed',
  );
});

test('a gateway URL must be https, or http on this machine', () => {
  // Unset, the published gateway — none until the maintainer deploys one.
  assert.equal(
    resolvePushGatewayUrl(undefined),
    DEFAULT_PUSH_GATEWAY_URL ? new URL(DEFAULT_PUSH_GATEWAY_URL).origin : null,
  );
  assert.equal(resolvePushGatewayUrl('  '), null);
  assert.equal(
    resolvePushGatewayUrl('https://uxnan-push-gateway.acme.workers.dev/'),
    'https://uxnan-push-gateway.acme.workers.dev',
  );
  assert.equal(resolvePushGatewayUrl('http://example.com'), null);
  assert.throws(() => new PushGatewayClient({ url: 'http://example.com', signer: identity() }));
  assert.equal(
    new PushGatewayClient({ url: 'http://127.0.0.1:8787/x', signer: identity() }).origin,
    'http://127.0.0.1:8787',
  );
});
