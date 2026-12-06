import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, webcrypto } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import {
  SHARE_MAX_ARTIFACT_BYTES,
  StreamNotification,
  decodeShareKey,
  openSharePayload,
  shareContentPath,
  type ShareChangedParams,
  type ShareRecord,
} from '@uxnan/shared';
import { startLocalRelay, type LocalRelayHandle } from 'uxnan-relay/local';
import { rmrf } from '../helpers/fs.js';
import {
  DEFAULT_DAEMON_CONFIG,
  DaemonState,
  InMemorySecretStore,
  startBridge,
  type Bridge,
  type FetchLike,
} from '../../src/index.js';
import { SHARE_MASTER_KEY } from '../../src/shares/share-service.js';

// A real bridge and the real relay Worker on the real Workers runtime
// (Miniflare). Every byte the bridge sends the Worker is recorded, so the
// tests can prove what the server ever receives.

interface Upload {
  method: string;
  path: string;
  body: Uint8Array;
}

interface Harness {
  bridge: Bridge;
  relay: LocalRelayHandle;
  baseDir: string;
  workDir: string;
  secrets: InMemorySecretStore;
  uploads: Upload[];
  notifications: ShareChangedParams[];
  restart(): Promise<void>;
  cleanup(): Promise<void>;
}

async function setup(options: { relay?: boolean } = {}): Promise<Harness> {
  const baseDir = join(tmpdir(), `uxnan-share-${randomUUID()}`);
  const workDir = join(baseDir, 'project');
  await mkdir(workDir, { recursive: true });
  const state = new DaemonState(baseDir);
  await state.writeConfig({ ...DEFAULT_DAEMON_CONFIG, lanEnabled: false });
  const secrets = new InMemorySecretStore();
  const uploads: Upload[] = [];
  const notifications: ShareChangedParams[] = [];
  const recording: FetchLike = async (url, init = {}) => {
    const body = init.body;
    if (body instanceof Uint8Array) {
      uploads.push({
        method: init.method ?? 'GET',
        path: new URL(url).pathname,
        body: body.slice(),
      });
    } else if (init.method && init.method !== 'GET') {
      uploads.push({ method: init.method, path: new URL(url).pathname, body: new Uint8Array() });
    }
    return fetch(url, init);
  };
  const boot = async (): Promise<Bridge> => {
    const bridge = await startBridge({
      baseDir,
      secretStore: secrets,
      logLevel: 'error',
      relayFetch: recording,
      relayConnect: false,
    });
    bridge.context.sessionRegistry.register('watcher', {
      send: (message) => {
        const m = message as { method?: string; params?: ShareChangedParams };
        if (m.method === StreamNotification.ShareChanged && m.params) notifications.push(m.params);
      },
    });
    await bridge.startRelay();
    return bridge;
  };
  let bridge = await boot();
  const relay = await startLocalRelay({
    hostKeys: [bridge.context.deviceState.identity.macIdentityPublicKey],
  });
  if (options.relay !== false) {
    await bridge.context.relay().use(relay.url);
    await waitFor(() => bridge.context.shares.list().then((l) => l.availability === 'ready'));
  }
  const harness: Harness = {
    bridge,
    relay,
    baseDir,
    workDir,
    secrets,
    uploads,
    notifications,
    restart: async () => {
      await bridge.stop();
      bridge = await boot();
      harness.bridge = bridge;
    },
    cleanup: async () => {
      await harness.bridge.stop();
      await relay.close();
      await rmrf(baseDir);
    },
  };
  return harness;
}

async function waitFor(check: () => Promise<boolean>, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** What a browser does with the link: fetch the sealed body, open it with the fragment's key. */
async function openLink(url: string): Promise<{ title: string; html: string }> {
  const parsed = new URL(url);
  const shareId = parsed.pathname.split('/')[2] ?? '';
  const key = decodeShareKey(parsed.hash.slice(1));
  assert.ok(key, 'the link carries a key');
  const res = await fetch(`${parsed.origin}${shareContentPath(shareId)}`);
  assert.equal(res.status, 200);
  return openSharePayload(key, shareId, new Uint8Array(await res.arrayBuffer()), webcrypto.subtle);
}

const SECRET_MARKERS = ['Quarterly revenue', 'figure-8812', 'Board plan'];

test('a view becomes a link whose page opens with the key, and the Worker only ever gets ciphertext', async () => {
  const h = await setup();
  try {
    const { viewId } = await h.bridge.context.viewStore.create({
      title: 'Board plan',
      html: `<h1>Quarterly revenue</h1><p>figure-8812</p>`,
    });
    const share = await h.bridge.context.shares.create({ source: { viewId } }, 'person');
    assert.equal(share.title, 'Board plan');
    assert.equal(share.kind, 'view');
    assert.equal(share.revision, 1);
    assert.equal(share.publishedBy, 'person');
    // No lifetime asked for: the shared default, 30 days.
    assert.ok(share.expiresInMs !== undefined && share.expiresInMs > 29 * 86_400_000);
    assert.ok(share.expiresInMs <= 30 * 86_400_000);
    assert.match(share.url ?? '', /^http:\/\/127\.0\.0\.1:\d+\/s\/[0-9a-f]{32}#[A-Za-z0-9_-]{43}$/);

    // Opened the way the viewer page opens it: the same function, the key from the fragment.
    const page = await openLink(share.url!);
    assert.equal(page.title, 'Board plan');
    const view = await h.bridge.context.viewStore.read(viewId);
    assert.equal(page.html, view?.html);

    // Zero plaintext bytes reached the server: no title, no content, no key.
    const key = new URL(share.url!).hash.slice(1);
    const sent = h.uploads.filter((u) => u.body.length > 0);
    assert.equal(sent.length, 1);
    const wire = Buffer.from(sent[0]!.body).toString('latin1');
    for (const needle of [...SECRET_MARKERS, key, '<h1>', 'uxnan-base']) {
      assert.ok(!wire.includes(needle), `the upload contains "${needle}"`);
    }
    assert.ok(h.uploads.every((u) => !u.path.includes(key)));
  } finally {
    await h.cleanup();
  }
});

test('records keep no key; the keyring master rebuilds the same link after a restart', async () => {
  const h = await setup();
  try {
    const { viewId } = await h.bridge.context.viewStore.create({ title: 'T', html: '<p>x</p>' });
    const share = await h.bridge.context.shares.create({ source: { viewId } }, 'person');
    const key = new URL(share.url!).hash.slice(1);
    const master = await h.secrets.get(SHARE_MASTER_KEY);
    assert.ok(master);
    const file = await readFile(join(h.baseDir, 'shares.json'), 'utf8');
    assert.ok(file.includes(share.shareId));
    assert.ok(!file.includes(key) && !file.includes(master!));

    await h.restart();
    const listed = await h.bridge.context.shares.list();
    assert.equal(listed.shares[0]?.url, share.url);
  } finally {
    await h.cleanup();
  }
});

test('a Markdown file is rendered to a themed page; an HTML file is shared as written', async () => {
  const h = await setup();
  try {
    await writeFile(
      join(h.workDir, 'notes.md'),
      '# Release notes\n\n| a | b |\n|---|---|\n| 1 | 2 |\n',
    );
    await writeFile(
      join(h.workDir, 'page.html'),
      '<!doctype html><title>My page</title><p>hello</p>',
    );
    const md = await h.bridge.context.shares.create(
      { source: { path: 'notes.md', cwd: h.workDir } },
      'person',
    );
    assert.equal(md.kind, 'markdown');
    assert.equal(md.title, 'Release notes');
    const mdPage = await openLink(md.url!);
    assert.match(mdPage.html, /<h1>Release notes<\/h1>/);
    assert.match(mdPage.html, /<table>/);
    assert.match(mdPage.html, /Content-Security-Policy/);

    const html = await h.bridge.context.shares.create(
      { source: { path: 'page.html', cwd: h.workDir } },
      'person',
    );
    assert.equal(html.kind, 'html');
    assert.equal(html.title, 'My page');
    assert.equal(
      (await openLink(html.url!)).html,
      '<!doctype html><title>My page</title><p>hello</p>',
    );
  } finally {
    await h.cleanup();
  }
});

test('only HTML and Markdown inside the folder, and at most the size cap, can be shared', async () => {
  const h = await setup();
  try {
    const shares = h.bridge.context.shares;
    await writeFile(join(h.workDir, 'data.json'), '{}');
    await assert.rejects(
      shares.create({ source: { path: 'data.json', cwd: h.workDir } }, 'person'),
      /Only HTML/,
    );
    await assert.rejects(
      shares.create({ source: { path: '../outside.md', cwd: h.workDir } }, 'person'),
    );
    await writeFile(join(h.workDir, 'big.html'), 'a'.repeat(SHARE_MAX_ARTIFACT_BYTES + 1));
    await assert.rejects(
      shares.create({ source: { path: 'big.html', cwd: h.workDir } }, 'person'),
      /at most 10\.0 MiB/,
    );
    await assert.rejects(
      shares.create({ source: { viewId: 'f'.repeat(32) } }, 'person'),
      /no longer stored/,
    );
    assert.equal(h.uploads.filter((u) => u.method === 'PUT').length, 0);
  } finally {
    await h.cleanup();
  }
});

test('update republishes the current file under the same link', async () => {
  const h = await setup();
  try {
    const file = join(h.workDir, 'report.html');
    await writeFile(file, '<p>first</p>');
    const share = await h.bridge.context.shares.create(
      { source: { path: 'report.html', cwd: h.workDir }, title: 'Report' },
      'person',
    );
    await writeFile(file, '<p>second</p>');
    const updated = await h.bridge.context.shares.update({
      shareId: share.shareId,
      title: 'Report v2',
    });
    assert.equal(updated.url, share.url);
    assert.equal(updated.revision, 2);
    const page = await openLink(updated.url!);
    assert.equal(page.html, '<p>second</p>');
    assert.equal(page.title, 'Report v2');
  } finally {
    await h.cleanup();
  }
});

test('revoke takes the link down at the Worker and forgets it, and is announced', async () => {
  const h = await setup();
  try {
    const { viewId } = await h.bridge.context.viewStore.create({ title: 'T', html: '<p>x</p>' });
    const share = await h.bridge.context.shares.create({ source: { viewId } }, 'person');
    const before = h.notifications.length;
    const result = await h.bridge.context.shares.revoke(share.shareId);
    assert.deepEqual(result, { shareId: share.shareId, deleted: true });
    const parsed = new URL(share.url!);
    const res = await fetch(`${parsed.origin}${shareContentPath(share.shareId)}`);
    assert.equal(res.status, 404);
    assert.deepEqual((await h.bridge.context.shares.list()).shares, []);
    assert.ok(h.notifications.length > before);
    assert.deepEqual(h.notifications.at(-1)?.shares, []);
    await assert.rejects(h.bridge.context.shares.revoke(share.shareId), /No such shared link/);
  } finally {
    await h.cleanup();
  }
});

test('agents publish only while the person allows it; people list and revoke regardless', async () => {
  const h = await setup();
  try {
    const { viewId } = await h.bridge.context.viewStore.create({ title: 'T', html: '<p>x</p>' });
    const shares = h.bridge.context.shares;
    assert.equal((await shares.list()).agentSharing, false);
    await assert.rejects(shares.publishForAgent({ source: { viewId } }), /not allowed agents/);

    await h.bridge.context.settings.set({ agentSharing: true }, Date.now());
    await waitFor(async () => h.notifications.at(-1)?.agentSharing === true);
    const byAgent = await shares.publishForAgent({ source: { viewId } });
    assert.equal(byAgent.publishedBy, 'agent');

    await h.bridge.context.settings.set({ agentSharing: false }, Date.now());
    await assert.rejects(shares.publishForAgent({ source: { viewId } }), /not allowed agents/);
    assert.equal((await shares.list()).shares.length, 1);
    assert.equal((await shares.revoke(byAgent.shareId)).deleted, true);
  } finally {
    await h.cleanup();
  }
});

test('without a relay, publishing says to set one up; listing still works', async () => {
  const h = await setup({ relay: false });
  try {
    const { viewId } = await h.bridge.context.viewStore.create({ title: 'T', html: '<p>x</p>' });
    const list = await h.bridge.context.shares.list();
    assert.equal(list.availability, 'no-relay');
    await assert.rejects(
      h.bridge.context.shares.create({ source: { viewId } }, 'person'),
      (err: unknown) =>
        /Set up your relay first/.test(String(err)) &&
        (err as { data?: { availability?: string } }).data?.availability === 'no-relay',
    );
  } finally {
    await h.cleanup();
  }
});

test('a link takes the shared default lifetime unless its publisher says; null keeps it', async () => {
  const h = await setup();
  try {
    const { viewId } = await h.bridge.context.viewStore.create({ title: 'T', html: '<p>x</p>' });
    await h.bridge.context.settings.set({ shareLifetimeDays: 7 }, Date.now());
    const byDefault = await h.bridge.context.shares.create({ source: { viewId } }, 'person');
    assert.ok(byDefault.expiresInMs! > 6 * 86_400_000 && byDefault.expiresInMs! <= 7 * 86_400_000);
    // An agent that leaves the lifetime out gets the same default.
    await h.bridge.context.settings.set({ agentSharing: true }, Date.now());
    const byAgent = await h.bridge.context.shares.publishForAgent({ source: { viewId } });
    assert.ok(byAgent.expiresInMs! <= 7 * 86_400_000);
    const forever = await h.bridge.context.shares.create(
      { source: { viewId }, expiresInMs: null },
      'person',
    );
    assert.equal(forever.expiresInMs, undefined);
    await h.bridge.context.settings.set({ shareLifetimeDays: null }, Date.now());
    const neverByDefault = await h.bridge.context.shares.create({ source: { viewId } }, 'person');
    assert.equal(neverByDefault.expiresInMs, undefined);
  } finally {
    await h.cleanup();
  }
});

test('an expiring link reports its time left as an age and is dropped when it passes', async () => {
  const h = await setup();
  try {
    const { viewId } = await h.bridge.context.viewStore.create({ title: 'T', html: '<p>x</p>' });
    const share: ShareRecord = await h.bridge.context.shares.create(
      { source: { viewId }, expiresInMs: 1_500 },
      'person',
    );
    assert.ok(share.expiresInMs !== undefined && share.expiresInMs <= 1_500);
    await new Promise((r) => setTimeout(r, 2_000));
    assert.deepEqual((await h.bridge.context.shares.list()).shares, []);
    const res = await fetch(`${new URL(share.url!).origin}${shareContentPath(share.shareId)}`);
    assert.equal(res.status, 404);
    await assert.rejects(
      h.bridge.context.shares.create({ source: { viewId }, expiresInMs: 5 }, 'person'),
      /expiresInMs/,
    );
  } finally {
    await h.cleanup();
  }
});
