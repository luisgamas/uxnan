import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import {
  LAN_MAX_UNAUTHENTICATED_SOCKETS,
  LAN_PRE_AUTH_MAX_FRAME_BYTES,
  startLanServer,
  type LanServerHandle,
} from '../../src/transport/lan-server.js';
import { MAX_SOCKET_BUFFERED_BYTES, wsToMessageIO } from '../../src/transport/ws-adapter.js';

async function withServer(
  onPairResolve: ((code: string, ip: string) => { status: number; json: unknown }) | undefined,
  run: (port: number) => Promise<void>,
): Promise<void> {
  const handle: LanServerHandle = await startLanServer({
    port: 0,
    host: '127.0.0.1',
    onConnection: () => {},
    ...(onPairResolve ? { onPairResolve } : {}),
  });
  try {
    await run(handle.port);
  } finally {
    await handle.close();
  }
}

const get = (port: number, path: string) =>
  fetch(`http://127.0.0.1:${port}${path}`).then(async (r) => ({
    status: r.status,
    body: (await r.json()) as Record<string, unknown>,
  }));

test('GET /pair/resolve returns the payload for a valid code', async () => {
  await withServer(
    (code) =>
      code === 'GOOD'
        ? { status: 200, json: { paired: true } }
        : { status: 403, json: { error: 'bad' } },
    async (port) => {
      const ok = await get(port, '/pair/resolve?code=GOOD');
      assert.equal(ok.status, 200);
      assert.deepEqual(ok.body, { paired: true });

      const bad = await get(port, '/pair/resolve?code=NOPE');
      assert.equal(bad.status, 403);

      const missing = await get(port, '/pair/resolve');
      assert.equal(missing.status, 400);

      const wrongPath = await get(port, '/whatever');
      assert.equal(wrongPath.status, 404);
    },
  );
});

test('the pairing route 404s when no resolver is configured', async () => {
  await withServer(undefined, async (port) => {
    const res = await get(port, '/pair/resolve?code=X');
    assert.equal(res.status, 404);
    assert.equal(res.body['error'], 'pairing_disabled');
  });
});

/** Open a raw socket and resolve with its close code. */
function closeCodeOf(ws: WebSocket): Promise<number> {
  return new Promise((resolve) => ws.on('close', (code) => resolve(code)));
}

test('a stranger may not send a frame over the pre-authentication cap', async () => {
  await withServer(undefined, async (port) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    await once(ws, 'open');
    const closed = closeCodeOf(ws);
    ws.send(Buffer.alloc(LAN_PRE_AUTH_MAX_FRAME_BYTES + 1));
    assert.equal(await closed, 1009, 'message too big');
  });
});

test('unauthenticated sockets are capped', async () => {
  await withServer(undefined, async (port) => {
    const open: WebSocket[] = [];
    for (let i = 0; i < LAN_MAX_UNAUTHENTICATED_SOCKETS; i++) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      await once(ws, 'open');
      open.push(ws);
    }
    const extra = new WebSocket(`ws://127.0.0.1:${port}`);
    const closed = closeCodeOf(extra);
    assert.equal(await closed, 1013);
    // One of the pending ones leaves: there is room again.
    open.pop()!.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const again = new WebSocket(`ws://127.0.0.1:${port}`);
    await once(again, 'open');
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(again.readyState, WebSocket.OPEN);
    for (const ws of [...open, again]) ws.close();
  });
});

test('a socket that buffers too much unsent is closed with 1013', () => {
  const calls: string[] = [];
  const fake = {
    OPEN: 1,
    readyState: 1,
    bufferedAmount: MAX_SOCKET_BUFFERED_BYTES + 1,
    send: () => void calls.push('send'),
    close: (code: number) => void calls.push(`close:${code}`),
    on: () => undefined,
  };
  const io = wsToMessageIO(fake as never);
  io.send(Buffer.from('x'));
  assert.deepEqual(calls, ['close:1013']);
  fake.bufferedAmount = 0;
  calls.length = 0;
  io.send(Buffer.from('x'));
  assert.deepEqual(calls, ['send']);
  // A closed socket is never written to.
  fake.readyState = 3;
  calls.length = 0;
  io.send(Buffer.from('x'));
  assert.deepEqual(calls, []);
});
