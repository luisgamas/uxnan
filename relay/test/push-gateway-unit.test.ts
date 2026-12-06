import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import {
  FcmClient,
  classifyFailure,
  fcmMessage,
  parseServiceAccount,
  DEFAULT_TTL_SECONDS,
} from '../src/push-gateway/fcm.js';
import {
  GatewayDeployError,
  deployPushGateway,
  type FetchLike,
} from '../src/tools/deploy-push-gateway.js';

const pem = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ format: 'pem', type: 'pkcs8' })
  .toString();
const account = JSON.stringify({
  project_id: 'uxnan-test',
  client_email: 'push@uxnan-test.iam.gserviceaccount.com',
  private_key: pem,
});

test('a service account is read only when it has what FCM needs', () => {
  assert.deepEqual(parseServiceAccount(account), {
    projectId: 'uxnan-test',
    clientEmail: 'push@uxnan-test.iam.gserviceaccount.com',
    privateKeyPem: pem,
  });
  assert.equal(parseServiceAccount(undefined), null);
  assert.equal(parseServiceAccount('not json'), null);
  assert.equal(parseServiceAccount(JSON.stringify({ project_id: 'x' })), null);
  assert.equal(
    parseServiceAccount(
      JSON.stringify({ project_id: '../evil', client_email: 'a@b', private_key: pem }),
    ),
    null,
  );
});

test('fcmMessage defaults the time to live and omits an absent collapse key', () => {
  const android = fcmMessage({ platform: 'android', token: 't', ciphertext: 'AAAA' }, 0) as {
    message: { android: Record<string, unknown> };
  };
  assert.deepEqual(android.message.android, { priority: 'HIGH', ttl: `${DEFAULT_TTL_SECONDS}s` });
  const ios = fcmMessage({ platform: 'ios', token: 't', ciphertext: 'AAAA', ttl: 0 }, 5_000) as {
    message: { apns: { headers: Record<string, string> } };
  };
  assert.equal(ios.message.apns.headers['apns-expiration'], '0');
  assert.equal(ios.message.apns.headers['apns-collapse-id'], undefined);
  // Nothing to show: a background push on iOS, no alert at all.
  const silent = fcmMessage(
    { platform: 'ios', token: 't', ciphertext: 'AAAA', collapseKey: 'r-1', silent: true },
    0,
  ) as { message: { data: unknown; apns: Record<string, unknown> } };
  assert.deepEqual(silent.message.apns, {
    headers: {
      'apns-push-type': 'background',
      'apns-priority': '5',
      'apns-expiration': String(DEFAULT_TTL_SECONDS),
      'apns-collapse-id': 'r-1',
    },
    payload: { aps: { 'content-available': 1 } },
  });
  assert.deepEqual(silent.message.data, { v: '1', c: 'AAAA' });
  const quietAndroid = fcmMessage(
    { platform: 'android', token: 't', ciphertext: 'AAAA', silent: true },
    0,
  ) as { message: Record<string, unknown> };
  assert.equal(quietAndroid.message['notification'], undefined, 'Android is data-only anyway');
});

test('a refusal is the token’s fault only when FCM says so', () => {
  const fcmError = (code: string, message = '') => ({
    error: { status: 'X', message, details: [{ errorCode: code }] },
  });
  assert.deepEqual(classifyFailure(404, fcmError('UNREGISTERED')), { kind: 'unregistered' });
  assert.deepEqual(classifyFailure(403, fcmError('SENDER_ID_MISMATCH')), {
    kind: 'unregistered',
  });
  assert.deepEqual(
    classifyFailure(
      400,
      fcmError('INVALID_ARGUMENT', 'The registration token is not a valid FCM registration token'),
    ),
    { kind: 'unregistered' },
  );
  assert.deepEqual(classifyFailure(400, fcmError('INVALID_ARGUMENT', 'bad ttl')), {
    kind: 'failed',
    status: 400,
  });
  assert.deepEqual(classifyFailure(404, {}), { kind: 'failed', status: 404 });
  assert.deepEqual(classifyFailure(500, null), { kind: 'failed', status: 500 });
});

test('FcmClient mints a token once, and replaces it when FCM calls it stale', async () => {
  const urls: string[] = [];
  let tokens = 0;
  let sends = 0;
  const fetchFn: FetchLike = async (url) => {
    urls.push(url);
    if (url.includes('oauth2')) {
      tokens += 1;
      return Response.json({ access_token: `a${tokens}`, expires_in: 3600 });
    }
    sends += 1;
    return sends === 2 ? new Response('{}', { status: 401 }) : Response.json({ name: 'm' });
  };
  const fcm = new FcmClient(parseServiceAccount(account)!, { fetch: fetchFn, now: () => 1_000 });
  const request = { platform: 'android', token: 't', ciphertext: 'AAAA' } as const;
  assert.deepEqual(await fcm.send(request), { kind: 'sent' });
  assert.deepEqual(await fcm.send(request), { kind: 'sent' });
  assert.equal(tokens, 2, 'the 401 dropped the cached token');
  assert.equal(sends, 3);
  const failing = new FcmClient(parseServiceAccount(account)!, {
    fetch: async (url) =>
      url.includes('oauth2') ? new Response('{}', { status: 400 }) : Response.json({}),
  });
  await assert.rejects(failing.send(request), /refused the service account/);
});

interface Recorded {
  url: string;
  method: string;
  body: unknown;
  authorization: string | undefined;
}

function fakeCloudflare(options: { deployedTag?: string; versionAfter?: number } = {}) {
  const calls: Recorded[] = [];
  let probes = 0;
  const fetchFn: FetchLike = async (url, init = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({
      url,
      method: init.method ?? 'GET',
      body: init.body,
      authorization: headers['authorization'],
    });
    if (url.endsWith('/workers/subdomain')) {
      return Response.json({ success: true, result: { subdomain: 'acme' } });
    }
    if (url.endsWith('/workers/scripts') && (init.method ?? 'GET') === 'GET') {
      const result = options.deployedTag
        ? [{ id: 'uxnan-push-gateway', migration_tag: options.deployedTag }]
        : [];
      return Response.json({ success: true, result });
    }
    if (url.endsWith('/v1/version')) {
      probes += 1;
      if (probes <= (options.versionAfter ?? 0))
        return new Response('error code: 1042', { status: 404 });
      return Response.json({
        name: 'uxnan-push-gateway',
        protocol: 1,
        version: 'x',
        configured: true,
      });
    }
    return Response.json({ success: true, result: {} });
  };
  return { calls, fetchFn };
}

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const TOKEN = 'cf-token-secret';

test('the first deploy uploads with its migration, stores the secret and waits for the route', async () => {
  const cf = fakeCloudflare({ versionAfter: 1 });
  const result = await deployPushGateway(
    { accountId: ACCOUNT, apiToken: TOKEN, fetch: cf.fetchFn },
    { bundle: 'export default {}', serviceAccountJson: account, pollMs: 1 },
  );
  assert.deepEqual(result, {
    url: 'https://uxnan-push-gateway.acme.workers.dev',
    configured: true,
  });
  const upload = cf.calls.find(
    (c) => c.method === 'PUT' && c.url.endsWith('/scripts/uxnan-push-gateway'),
  );
  assert.ok(upload);
  const metadata = JSON.parse(
    await ((upload.body as FormData).get('metadata') as Blob).text(),
  ) as Record<string, unknown>;
  assert.deepEqual(metadata['migrations'], { new_tag: 'v1', new_sqlite_classes: ['PushLimiter'] });
  assert.deepEqual(metadata['keep_bindings'], ['secret_text']);
  const secret = cf.calls.find((c) => c.url.endsWith('/secrets'));
  assert.deepEqual(JSON.parse(secret!.body as string), {
    name: 'FCM_SERVICE_ACCOUNT',
    text: account,
    type: 'secret_text',
  });
  // The service account goes to the secrets endpoint and nowhere else.
  const elsewhere = cf.calls.filter(
    (c) => c !== secret && typeof c.body === 'string' && c.body.includes('PRIVATE KEY'),
  );
  assert.equal(elsewhere.length, 0);
  for (const call of cf.calls.filter((c) => c.url.startsWith('https://api.cloudflare.com'))) {
    assert.equal(call.authorization, `Bearer ${TOKEN}`);
  }
});

test('a redeploy runs no migration and keeps the secret when none is given', async () => {
  const cf = fakeCloudflare({ deployedTag: 'v1' });
  await deployPushGateway(
    { accountId: ACCOUNT, apiToken: TOKEN, fetch: cf.fetchFn },
    { bundle: 'export default {}', pollMs: 1 },
  );
  const upload = cf.calls.find(
    (c) => c.method === 'PUT' && c.url.endsWith('/scripts/uxnan-push-gateway'),
  );
  const metadata = JSON.parse(
    await ((upload!.body as FormData).get('metadata') as Blob).text(),
  ) as Record<string, unknown>;
  assert.equal(metadata['migrations'], undefined);
  assert.equal(cf.calls.filter((c) => c.url.endsWith('/secrets')).length, 0);
});

test('bad input and Cloudflare refusals are explained without the token', async () => {
  await assert.rejects(
    deployPushGateway({ accountId: 'nope', apiToken: TOKEN }, { bundle: '' }),
    GatewayDeployError,
  );
  await assert.rejects(
    deployPushGateway(
      { accountId: ACCOUNT, apiToken: TOKEN, fetch: fakeCloudflare().fetchFn },
      { bundle: '', serviceAccountJson: '{}' },
    ),
    /not a Firebase service account/,
  );
  const echoing: FetchLike = async () =>
    Response.json(
      { success: false, errors: [{ message: `token ${TOKEN} is not allowed here` }] },
      { status: 400 },
    );
  await assert.rejects(
    deployPushGateway({ accountId: ACCOUNT, apiToken: TOKEN, fetch: echoing }, { bundle: '' }),
    (err: Error) => !err.message.includes(TOKEN) && err.message.includes('[token]'),
  );
  const refused: FetchLike = async () => Response.json({ success: false }, { status: 403 });
  await assert.rejects(
    deployPushGateway({ accountId: ACCOUNT, apiToken: TOKEN, fetch: refused }, { bundle: '' }),
    /refused the API token/,
  );
  const slow = fakeCloudflare({ versionAfter: 1_000 });
  await assert.rejects(
    deployPushGateway(
      { accountId: ACCOUNT, apiToken: TOKEN, fetch: slow.fetchFn },
      { bundle: '', waitMs: 5, pollMs: 1 },
    ),
    /did not answer yet/,
  );
});
