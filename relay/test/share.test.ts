import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import {
  SHARE_FRAME_PATH,
  SHARE_HEADERS,
  SHARE_MAX_OPEN_CHALLENGES,
  SHARE_MAX_SEALED_BYTES,
  SHARE_VIEWER_SCRIPT_PATH,
  SHARE_VIEWER_STYLE_PATH,
  shareChallengePath,
  shareContentPath,
  shareSigningMessage,
  shareViewerPath,
} from '@uxnan/shared/relay';
import { startLocalRelay, type LocalRelayHandle } from '../src/local/start-local-relay.js';
import { newIdentity, newRelayId, signHex, type Identity } from './helpers.js';

// Shared links on the real Workers runtime, with the bundle the bridge deploys.
const bridge = newIdentity();
const otherBridge = newIdentity();
let relay: LocalRelayHandle;
let base: string;
let host: string;

before(async () => {
  relay = await startLocalRelay({ hostKeys: [bridge.publicKeyHex, otherBridge.publicKeyHex] });
  base = relay.url.replace(/^ws/, 'http');
  host = new URL(base).host;
});

after(async () => {
  await relay.close();
});

/** A body shaped like a sealed share (version byte 1, then opaque bytes). */
function sealedBody(size = 4096): Uint8Array {
  const body = new Uint8Array(randomBytes(size));
  body[0] = 1;
  return body;
}

async function challenge(shareId: string): Promise<string> {
  const res = await fetch(`${base}${shareChallengePath(shareId)}`, { method: 'POST' });
  assert.equal(res.status, 200);
  return ((await res.json()) as { nonce: string }).nonce;
}

function sha(body: Uint8Array): string {
  return createHash('sha256').update(body).digest('hex');
}

interface WriteOptions {
  identity?: Identity;
  signWith?: Identity;
  nonce?: string;
  expiresInMs?: number;
  signedBody?: Uint8Array;
}

async function put(
  shareId: string,
  body: Uint8Array,
  options: WriteOptions = {},
): Promise<{ res: Response; nonce: string; sig: string }> {
  const identity = options.identity ?? bridge;
  const nonce = options.nonce ?? (await challenge(shareId));
  const sig = signHex(
    options.signWith ?? identity,
    shareSigningMessage({
      op: 'put',
      host,
      shareId,
      nonce,
      bodySha256: sha(options.signedBody ?? body),
      ...(options.expiresInMs !== undefined ? { expiresInMs: options.expiresInMs } : {}),
    }),
  );
  const res = await fetch(`${base}${shareContentPath(shareId)}`, {
    method: 'PUT',
    body,
    headers: {
      [SHARE_HEADERS.key]: identity.publicKeyHex,
      [SHARE_HEADERS.nonce]: nonce,
      [SHARE_HEADERS.sig]: sig,
      ...(options.expiresInMs !== undefined
        ? { [SHARE_HEADERS.expiresIn]: String(options.expiresInMs) }
        : {}),
    },
  });
  return { res, nonce, sig };
}

async function del(shareId: string, identity: Identity = bridge): Promise<Response> {
  const nonce = await challenge(shareId);
  const sig = signHex(
    identity,
    shareSigningMessage({ op: 'delete', host, shareId, nonce, bodySha256: '' }),
  );
  return fetch(`${base}${shareContentPath(shareId)}`, {
    method: 'DELETE',
    headers: {
      [SHARE_HEADERS.key]: identity.publicKeyHex,
      [SHARE_HEADERS.nonce]: nonce,
      [SHARE_HEADERS.sig]: sig,
    },
  });
}

async function read(shareId: string): Promise<Response> {
  return fetch(`${base}${shareContentPath(shareId)}`);
}

test('a published share is served back byte for byte, and republishing replaces it', async () => {
  const shareId = newRelayId();
  // Over one chunk, so the body is split and put back together.
  const first = sealedBody(2.5 * 1024 * 1024);
  const { res } = await put(shareId, first);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { revision: 1 });
  const got = await read(shareId);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('cache-control'), 'no-store');
  assert.equal(got.headers.get('x-uxnan-revision'), '1');
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), first);

  const second = sealedBody(1000);
  const again = await put(shareId, second);
  assert.deepEqual(await again.res.json(), { revision: 2 });
  assert.deepEqual(new Uint8Array(await (await read(shareId)).arrayBuffer()), second);
});

test('an unknown share is 404 and the viewer page is the same static page for every id', async () => {
  const shareId = newRelayId();
  assert.equal((await read(shareId)).status, 404);
  const page = await fetch(`${base}${shareViewerPath(shareId)}`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') ?? '', /text\/html/);
  const csp = page.headers.get('content-security-policy') ?? '';
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  const html = await page.text();
  assert.ok(!html.includes(shareId));
  assert.equal(html, await (await fetch(`${base}${shareViewerPath(newRelayId())}`)).text());
});

test('the viewer script, style and sandboxed frame are served with their policies', async () => {
  const script = await fetch(`${base}${SHARE_VIEWER_SCRIPT_PATH}`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type') ?? '', /javascript/);
  const js = await script.text();
  assert.ok(js.includes('AES-GCM') && js.includes('DecompressionStream'));
  assert.equal((await fetch(`${base}${SHARE_VIEWER_STYLE_PATH}`)).status, 200);
  const frame = await fetch(`${base}${SHARE_FRAME_PATH}`);
  const csp = frame.headers.get('content-security-policy') ?? '';
  for (const rule of ["connect-src 'none'", "frame-src 'none'", 'sandbox allow-scripts']) {
    assert.ok(csp.includes(rule), rule);
  }
  assert.equal((await fetch(`${base}${SHARE_FRAME_PATH}`, { method: 'POST' })).status, 405);
});

test('a challenge is spent once: the same signed write cannot be replayed', async () => {
  const shareId = newRelayId();
  const body = sealedBody();
  const first = await put(shareId, body);
  assert.equal(first.res.status, 200);
  const replay = await fetch(`${base}${shareContentPath(shareId)}`, {
    method: 'PUT',
    body,
    headers: {
      [SHARE_HEADERS.key]: bridge.publicKeyHex,
      [SHARE_HEADERS.nonce]: first.nonce,
      [SHARE_HEADERS.sig]: first.sig,
    },
  });
  assert.equal(replay.status, 401);
  // A nonce this share never issued is refused too.
  const made = await put(shareId, body, { nonce: 'a'.repeat(64) });
  assert.equal(made.res.status, 401);
});

test('a signature is bound to the body and to the share', async () => {
  const shareId = newRelayId();
  const swapped = await put(shareId, sealedBody(), { signedBody: sealedBody() });
  assert.equal(swapped.res.status, 401);
  // A challenge from one share does not open another.
  const elsewhere = await challenge(newRelayId());
  const moved = await put(shareId, sealedBody(), { nonce: elsewhere });
  assert.equal(moved.res.status, 401);
  assert.equal((await read(shareId)).status, 404);
});

test('a wrong signature, a stranger and another bridge are all refused', async () => {
  const shareId = newRelayId();
  const forged = await put(shareId, sealedBody(), { signWith: newIdentity() });
  assert.equal(forged.res.status, 401);
  const stranger = await put(shareId, sealedBody(), { identity: newIdentity() });
  assert.equal(stranger.res.status, 403);

  assert.equal((await put(shareId, sealedBody())).res.status, 200);
  const taken = await put(shareId, sealedBody(), { identity: otherBridge });
  assert.equal(taken.res.status, 403);
  assert.equal((await del(shareId, otherBridge)).status, 403);
  assert.equal((await read(shareId)).status, 200);
});

test('the owner deletes a share; deleting again reports it gone', async () => {
  const shareId = newRelayId();
  assert.equal((await put(shareId, sealedBody())).res.status, 200);
  const first = await del(shareId);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { deleted: true });
  assert.equal((await read(shareId)).status, 404);
  const second = await del(shareId);
  assert.equal(second.status, 404);
  assert.deepEqual(await second.json(), { deleted: false });
});

test('the size cap and the sealed shape are enforced', async () => {
  const shareId = newRelayId();
  // Refused from its Content-Length, before the body is read: the runtime may
  // answer 413 or drop the upload mid-way. Either way nothing is stored.
  const tooBig = await put(shareId, sealedBody(SHARE_MAX_SEALED_BYTES + 1)).then(
    (r) => r.res.status,
    () => 'reset',
  );
  assert.ok(tooBig === 413 || tooBig === 'reset', String(tooBig));
  assert.equal((await read(shareId)).status, 404);
  const notSealed = sealedBody();
  notSealed[0] = 7;
  assert.equal((await put(shareId, notSealed)).res.status, 400);
  const badExpiry = await put(shareId, sealedBody(), { expiresInMs: 10 });
  assert.equal(badExpiry.res.status, 400);
  // The largest body the Worker accepts goes through.
  assert.equal((await put(shareId, sealedBody(SHARE_MAX_SEALED_BYTES))).res.status, 200);
});

test('an expired share is refused at once and deleted by its alarm', async () => {
  const shareId = newRelayId();
  const { res } = await put(shareId, sealedBody(), { expiresInMs: 1_000 });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { revision: 1, expiresInMs: 1_000 });
  assert.equal((await read(shareId)).status, 200);
  await new Promise((r) => setTimeout(r, 2_500));
  // DELETE reads the stored row without the expiry check: a 404 here means
  // the alarm already wiped it.
  const gone = await del(shareId);
  assert.equal(gone.status, 404);
  assert.equal((await read(shareId)).status, 404);
});

test('a share hands out a bounded number of open challenges', async () => {
  const shareId = newRelayId();
  for (let i = 0; i < SHARE_MAX_OPEN_CHALLENGES; i++) await challenge(shareId);
  const res = await fetch(`${base}${shareChallengePath(shareId)}`, { method: 'POST' });
  assert.equal(res.status, 429);
});

test('/v1/version says the Worker serves shares', async () => {
  const body = (await (await fetch(`${base}/v1/version`)).json()) as Record<string, unknown>;
  assert.equal(body['shares'], 1);
});
