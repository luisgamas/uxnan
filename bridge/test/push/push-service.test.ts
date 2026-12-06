import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  PUSH_MAX_PLAINTEXT_BYTES,
  PUSH_PREVIEW_MAX_CHARS,
  type PushGatewayRequest,
  type SealedPushPayload,
} from '@uxnan/shared';
import {
  PushService,
  DaemonState,
  createLogger,
  DEFAULT_DAEMON_CONFIG,
  fitPayload,
  openPush,
  pushPublicKeyHex,
  type DaemonConfig,
  type PushDelivery,
  type PushGatewaySender,
  type PushLabels,
} from '../../src/index.js';
import { rmrf } from '../helpers/fs.js';

/** A phone: its push key pair, the way the app keeps it. */
interface Phone {
  privateKey: Uint8Array;
  pushKey: string;
}

function phone(): Phone {
  const privateKey = new Uint8Array(randomBytes(32));
  return { privateKey, pushKey: pushPublicKeyHex(privateKey) };
}

/** A gateway stand-in that records every request and answers [answer]. */
function fakeGateway(
  sent: PushGatewayRequest[],
  answer: (request: PushGatewayRequest) => PushDelivery = () => 'delivered',
): PushGatewaySender {
  return {
    send(request) {
      sent.push(request);
      return Promise.resolve(answer(request));
    },
  };
}

interface ServiceOpts {
  state?: DaemonState;
  gateway?: PushGatewaySender;
  config?: Partial<DaemonConfig>;
  describe?: (threadId: string) => PushLabels | undefined;
}

function service(opts: ServiceOpts = {}) {
  return new PushService({
    config: { ...DEFAULT_DAEMON_CONFIG, ...opts.config },
    logger: createLogger('test', 'error'),
    ...(opts.state ? { state: opts.state } : {}),
    ...(opts.gateway ? { gateway: opts.gateway } : {}),
    ...(opts.describe ? { describe: opts.describe } : {}),
  });
}

function reg(
  svc: PushService,
  sessionId: string,
  pushToken: string,
  owner: Phone,
  options: { platform?: 'android' | 'ios'; deviceId?: string; needsInput?: boolean } = {},
) {
  return svc.register({
    sessionId,
    pushToken,
    platform: options.platform ?? 'android',
    pushKey: owner.pushKey,
    ...(options.deviceId !== undefined ? { deviceId: options.deviceId } : {}),
    ...(options.needsInput !== undefined
      ? { preferences: { turnCompleted: true, turnError: true, needsInput: options.needsInput } }
      : {}),
  });
}

function open(owner: Phone, request: PushGatewayRequest | undefined): SealedPushPayload {
  assert.ok(request, 'a push was sent');
  const payload = openPush(owner.privateKey, request.ciphertext);
  assert.ok(payload, 'the phone opens it');
  return payload;
}

/** The hooks are fire-and-forget; let their microtasks flush. */
const flush = () => new Promise((r) => setTimeout(r, 20));

test('register reports delivery with a gateway, and why not without one', async () => {
  const p = phone();
  assert.deepEqual(await reg(service({ gateway: fakeGateway([]) }), 's', 't', p), {
    registered: true,
  });
  assert.deepEqual(await reg(service(), 's', 't', p), { registered: false, reason: 'noGateway' });
  assert.deepEqual(
    await reg(service({ gateway: fakeGateway([]), config: { pushEnabled: false } }), 's', 't', p),
    { registered: false, reason: 'disabled' },
  );
});

test('nothing leaves the bridge except through the gateway', async () => {
  const original = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = ((input: unknown) => {
    urls.push(String(input));
    return Promise.reject(new Error('unexpected network call'));
  }) as typeof fetch;
  try {
    const sent: PushGatewayRequest[] = [];
    const bare = service();
    await reg(bare, 's1', 't1', phone());
    bare.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed', preview: 'hi' });
    const withGateway = service({ gateway: fakeGateway(sent) });
    await reg(withGateway, 's2', 't2', phone());
    withGateway.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed', preview: 'hi' });
    await flush();
    assert.deepEqual(urls, []);
    assert.equal(sent.length, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('a finished turn is sealed to the phone with its labels and preview, and nothing readable', async () => {
  const sent: PushGatewayRequest[] = [];
  const p = phone();
  const svc = service({
    gateway: fakeGateway(sent),
    describe: () => ({ title: 'Fix login', agent: 'Claude Code', project: 'uxnan' }),
  });
  await reg(svc, 's1', 'fcm-tok', p, { platform: 'ios' });
  svc.onTurnEnd({
    threadId: 'th',
    turnId: 'tn',
    status: 'completed',
    preview: 'The token now\n\n  refreshes early.',
  });
  await flush();
  assert.equal(sent.length, 1);
  const request = sent[0]!;
  assert.equal(request.token, 'fcm-tok');
  assert.equal(request.platform, 'ios');
  assert.equal(request.ttl, 24 * 60 * 60);
  assert.equal(request.collapseKey, undefined);
  const payload = open(p, request);
  assert.equal(payload.kind, 'turnCompleted');
  assert.equal(payload.threadId, 'th');
  assert.equal(payload.turnId, 'tn');
  assert.equal(payload.title, 'Fix login');
  assert.equal(payload.agent, 'Claude Code');
  assert.equal(payload.project, 'uxnan');
  assert.equal(payload.preview, 'The token now refreshes early.');
  assert.match(payload.id, /^[0-9a-f]{32}$/);
  // What the gateway sees: base64 ciphertext, no word of the conversation.
  const seen = JSON.stringify(request);
  for (const word of ['Fix login', 'Claude', 'uxnan', 'refreshes', 'th', 'tn']) {
    assert.ok(!Buffer.from(request.ciphertext, 'base64').toString('latin1').includes(word));
    assert.ok(!seen.includes(`"${word}"`));
  }
});

test('a failed turn carries the error as its preview', async () => {
  const sent: PushGatewayRequest[] = [];
  const p = phone();
  const svc = service({ gateway: fakeGateway(sent) });
  await reg(svc, 's1', 'tok', p);
  svc.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'error', preview: 'Rate limit reached' });
  await flush();
  const payload = open(p, sent[0]);
  assert.equal(payload.kind, 'turnError');
  assert.equal(payload.preview, 'Rate limit reached');
});

test('nothing is sent without a registration, a gateway, or the switches on', async () => {
  const sent: PushGatewayRequest[] = [];
  service({ gateway: fakeGateway(sent) }).onTurnEnd({
    threadId: 'th',
    turnId: 'tn',
    status: 'completed',
  });
  const off = service({ gateway: fakeGateway(sent), config: { pushOnAgentDone: false } });
  await reg(off, 's', 't', phone());
  off.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed' });
  const disabled = service({ gateway: fakeGateway(sent), config: { pushEnabled: false } });
  await reg(disabled, 's', 't', phone());
  disabled.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'error' });
  const noNeeds = service({ gateway: fakeGateway(sent), config: { pushOnAgentNeedsInput: false } });
  await reg(noNeeds, 's', 't', phone());
  noNeeds.onInputRequested({ threadId: 't', turnId: 'u', requestId: 'r', kind: 'question' });
  await flush();
  assert.equal(sent.length, 0);
});

test('every phone gets its own seal, which no other phone can open', async () => {
  const sent: PushGatewayRequest[] = [];
  const a = phone();
  const b = phone();
  const svc = service({ gateway: fakeGateway(sent) });
  await reg(svc, 's1', 'tok-a', a);
  await reg(svc, 's2', 'tok-b', b);
  svc.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed' });
  await flush();
  const forA = sent.find((r) => r.token === 'tok-a')!;
  const forB = sent.find((r) => r.token === 'tok-b')!;
  assert.equal(open(a, forA).kind, 'turnCompleted');
  assert.equal(open(b, forB).kind, 'turnCompleted');
  assert.equal(openPush(b.privateKey, forA.ciphertext), null);
  assert.notEqual(open(a, forA).id, open(b, forB).id);
});

test('unregister and unregisterDevice remove only what they name', async () => {
  const sent: PushGatewayRequest[] = [];
  const svc = service({ gateway: fakeGateway(sent) });
  await reg(svc, 's1', 'tok-1', phone(), { deviceId: 'device-a' });
  await reg(svc, 's2', 'tok-2', phone(), { deviceId: 'device-a' });
  await reg(svc, 's3', 'tok-3', phone(), { deviceId: 'device-b' });
  await reg(svc, 's4', 'tok-4', phone());
  assert.equal(svc.unregisterDevice('device-a'), 2);
  svc.unregister('s4');
  svc.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed' });
  await flush();
  assert.deepEqual(
    sent.map((r) => r.token),
    ['tok-3'],
  );
});

test('a registration survives a restart; one without a push key is dropped', async () => {
  const baseDir = join(tmpdir(), `uxnan-push-${randomUUID()}`);
  const state = new DaemonState(baseDir);
  try {
    const p = phone();
    await reg(service({ state, gateway: fakeGateway([]) }), 's1', 'fcm-tok', p, {
      platform: 'ios',
    });
    const sent: PushGatewayRequest[] = [];
    const restarted = service({ state, gateway: fakeGateway(sent) });
    await restarted.load();
    restarted.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed' });
    await flush();
    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.platform, 'ios');
    assert.equal(open(p, sent[0]).threadId, 'th');

    // The shape a bridge wrote before pushes were sealed: no push key.
    await state.writeJson('push-state.json', {
      version: 1,
      registrations: [
        {
          sessionId: 'old',
          pushToken: 'tok',
          platform: 'android',
          preferences: { turnCompleted: true, turnError: true },
        },
      ],
    });
    const older: PushGatewayRequest[] = [];
    const fromOld = service({ state, gateway: fakeGateway(older) });
    await fromOld.load();
    fromOld.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed' });
    await flush();
    assert.equal(older.length, 0);
  } finally {
    await rmrf(baseDir);
  }
});

test('an agent waiting on the person pushes once per request, keyed to collapse, unless opted out', async () => {
  const sent: PushGatewayRequest[] = [];
  const p = phone();
  const svc = service({ gateway: fakeGateway(sent) });
  await reg(svc, 's1', 'tok-1', p);
  await reg(svc, 's2', 'tok-2', phone(), { needsInput: false });
  svc.onInputRequested({
    threadId: 't1',
    turnId: 'u1',
    requestId: 'appr-u1-1',
    kind: 'approval',
    preview: 'Allow Bash: npm test',
  });
  svc.onInputRequested({
    threadId: 't1',
    turnId: 'u1',
    requestId: 'qst-u1-2',
    kind: 'question',
    preview: 'Which database?',
  });
  await flush();
  assert.deepEqual(
    sent.map((r) => [r.token, r.collapseKey, r.ttl]),
    [
      ['tok-1', 'appr-u1-1', 7 * 24 * 60 * 60],
      ['tok-1', 'qst-u1-2', 7 * 24 * 60 * 60],
    ],
  );
  const approval = open(p, sent[0]);
  assert.deepEqual(
    [approval.kind, approval.requestId, approval.preview],
    ['approval', 'appr-u1-1', 'Allow Bash: npm test'],
  );
  assert.equal(open(p, sent[1]).kind, 'question');
});

test('a settled request is taken back on exactly the phones that were told', async () => {
  const sent: PushGatewayRequest[] = [];
  const told = phone();
  const svc = service({ gateway: fakeGateway(sent) });
  await reg(svc, 's1', 'tok-told', told);
  await reg(svc, 's2', 'tok-quiet', phone(), { needsInput: false });
  svc.onInputRequested({ threadId: 't', turnId: 'u', requestId: 'appr-u-1', kind: 'approval' });
  await flush();
  sent.length = 0;
  svc.onInputResolved({ threadId: 't', requestId: 'appr-u-1' });
  svc.onInputResolved({ threadId: 't', requestId: 'appr-u-1' });
  svc.onInputResolved({ threadId: 't', requestId: 'never-pushed' });
  await flush();
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.token, 'tok-told');
  assert.equal(sent[0]?.collapseKey, 'appr-u-1');
  assert.equal(sent[0]?.silent, true, 'nothing to show: iOS gets a background push');
  const payload = open(told, sent[0]);
  assert.equal(payload.kind, 'resolved');
  assert.equal(payload.requestId, 'appr-u-1');
  assert.equal(payload.turnId, undefined);
});

test('a token the gateway calls gone is dropped and stays dropped', async () => {
  const baseDir = join(tmpdir(), `uxnan-push-${randomUUID()}`);
  const state = new DaemonState(baseDir);
  try {
    const sent: PushGatewayRequest[] = [];
    const svc = service({
      state,
      gateway: fakeGateway(sent, (r) => (r.token === 'dead' ? 'unregistered' : 'delivered')),
    });
    await reg(svc, 's1', 'dead', phone());
    await reg(svc, 's2', 'alive', phone());
    svc.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed' });
    await flush();
    sent.length = 0;
    svc.onTurnEnd({ threadId: 'th', turnId: 'tn2', status: 'completed' });
    await flush();
    assert.deepEqual(
      sent.map((r) => r.token),
      ['alive'],
    );
    const reloaded = service({ state, gateway: fakeGateway(sent) });
    await reloaded.load();
    sent.length = 0;
    reloaded.onTurnEnd({ threadId: 'th', turnId: 'tn3', status: 'completed' });
    await flush();
    assert.deepEqual(
      sent.map((r) => r.token),
      ['alive'],
    );
  } finally {
    await rmrf(baseDir);
  }
});

test('a long preview is cut to its limit, and a payload over the cap loses the preview first', () => {
  const sent: PushGatewayRequest[] = [];
  const p = phone();
  const svc = service({ gateway: fakeGateway(sent) });
  void reg(svc, 's1', 'tok', p).then(() =>
    svc.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed', preview: 'x'.repeat(5000) }),
  );
  const big = fitPayload({
    v: 1,
    id: '0'.repeat(32),
    kind: 'turnCompleted',
    threadId: 't'.repeat(1500),
    turnId: 'u',
    title: 'title',
    preview: '😀'.repeat(240),
  });
  assert.ok(Buffer.byteLength(JSON.stringify(big)) <= PUSH_MAX_PLAINTEXT_BYTES);
  assert.equal(big.threadId.length, 1500, 'ids are never cut');
  assert.ok((big.preview?.length ?? 0) < 480);
  const huge = fitPayload({
    v: 1,
    id: '0'.repeat(32),
    kind: 'turnCompleted',
    threadId: 't'.repeat(2200),
    turnId: 'u',
    title: 'title',
    agent: 'agent',
    preview: 'p',
  });
  assert.equal(huge.preview, undefined);
  assert.equal(huge.title, undefined);
  return flush().then(() => {
    assert.equal(open(p, sent[0]).preview?.length, PUSH_PREVIEW_MAX_CHARS);
  });
});

test('a conversation that cannot be described is still pushed, without labels', async () => {
  const sent: PushGatewayRequest[] = [];
  const p = phone();
  const svc = new PushService({
    config: DEFAULT_DAEMON_CONFIG,
    logger: createLogger('test', 'error'),
    gateway: fakeGateway(sent),
    describe: () => Promise.reject(new Error('thread not found')),
  });
  await reg(svc, 's1', 'tok', p);
  svc.onTurnEnd({ threadId: 'th', turnId: 'tn', status: 'completed' });
  await flush();
  const payload = open(p, sent[0]);
  assert.equal(payload.title, undefined);
  assert.equal(payload.threadId, 'th');
});
