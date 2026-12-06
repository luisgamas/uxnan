import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { rmrf } from '../helpers/fs.js';
import { WebSocket } from 'ws';
import { makeRequest } from '@uxnan/shared';
import {
  DaemonState,
  DAEMON_FILES,
  InMemorySecretStore,
  LAN_PRE_AUTH_MAX_FRAME_BYTES,
  createInMemoryIoPair,
  handleSecureConnection,
  startBridge,
  wsToMessageIO,
} from '../../src/index.js';
import { FakePhone } from '../helpers/fake-phone.js';

test('a phone connects over the real LAN WebSocket and runs encrypted RPC', async () => {
  const baseDir = join(tmpdir(), `uxnan-lan-${randomUUID()}`);
  // Bind an ephemeral LAN port so the test never collides with a running daemon
  // (which holds the default port).
  await new DaemonState(baseDir).writeJson(DAEMON_FILES.config, { lanPort: 0 });
  const bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  const { port } = await bridge.startLan();
  // The LAN qr_bootstrap handshake now requires an armed pairing window
  // (see bridge/src/pairing/pairing-code-service.ts); generating the QR is
  // the operator action that opens it.
  bridge.generatePairingQr();

  const sessionId = randomUUID();
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, {
    headers: { 'x-role': 'iphone', 'x-session-id': sessionId },
  });
  await once(ws, 'open');

  const phone = await FakePhone.connect(wsToMessageIO(ws), { sessionId });
  const status = await phone.request('bridge/status');
  assert.ok('result' in status);
  // Reached from 127.0.0.1: the local network, and every client sees it so.
  assert.equal(bridge.context.sessions.list()[0]?.route, 'lan');
  assert.equal(bridge.context.presence.list().find((c) => c.kind === 'phone')?.route, 'lan');

  phone.close();
  await bridge.stop();
  await rmrf(baseDir);
});

test('removing a trusted phone closes its live LAN connection at once', async () => {
  const baseDir = join(tmpdir(), `uxnan-lan-${randomUUID()}`);
  await new DaemonState(baseDir).writeJson(DAEMON_FILES.config, { lanPort: 0 });
  const bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  const { port } = await bridge.startLan();
  bridge.generatePairingQr();

  const connect = async (): Promise<{ ws: WebSocket; phone: FakePhone }> => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    await once(ws, 'open');
    const phone = await FakePhone.connect(wsToMessageIO(ws), { sessionId: randomUUID() });
    assert.ok('result' in (await phone.request('bridge/status')));
    return { ws, phone };
  };

  // Disconnect: the socket closes, the phone stays trusted.
  const first = await connect();
  const firstClosed = once(first.ws, 'close');
  await bridge.router.dispatch(
    makeRequest('d', 'bridge/disconnectPhone', { deviceId: first.phone.deviceId }),
  );
  await firstClosed;
  assert.ok(await bridge.context.trustStore.get(first.phone.deviceId));

  // Revoke: the socket closes and the session is gone everywhere.
  const second = await connect();
  const secondClosed = once(second.ws, 'close');
  await bridge.router.dispatch(
    makeRequest('r', 'bridge/removeTrustedDevice', { deviceId: second.phone.deviceId }),
  );
  await secondClosed;
  assert.equal(await bridge.context.trustStore.get(second.phone.deviceId), null);
  assert.equal(
    bridge.context.sessions.list().some((s) => s.deviceId === second.phone.deviceId),
    false,
  );

  await bridge.stop();
  await rmrf(baseDir);
});

test('a paired phone may send frames far over the pre-authentication cap', async () => {
  const baseDir = join(tmpdir(), `uxnan-lan-${randomUUID()}`);
  await new DaemonState(baseDir).writeJson(DAEMON_FILES.config, { lanPort: 0 });
  const bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  try {
    const { port } = await bridge.startLan();
    bridge.generatePairingQr();
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    await once(ws, 'open');
    const phone = await FakePhone.connect(wsToMessageIO(ws), { sessionId: randomUUID() });
    // ~1 MiB of padding: sixteen times the stranger's cap, the size of an
    // inline attachment.
    const status = await phone.request('bridge/status', { pad: 'x'.repeat(1024 * 1024) });
    assert.ok('result' in status);
    assert.ok(LAN_PRE_AUTH_MAX_FRAME_BYTES < 1024 * 1024);
    phone.close();
  } finally {
    await bridge.stop();
    await rmrf(baseDir);
  }
});

test('a connection that never completes the handshake is closed', async () => {
  const baseDir = join(tmpdir(), `uxnan-lan-${randomUUID()}`);
  const bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  try {
    const [, bridgeIo] = createInMemoryIoPair();
    const started = Date.now();
    await handleSecureConnection({
      io: bridgeIo,
      ctx: bridge.context,
      router: bridge.router,
      deviceState: bridge.context.deviceState,
      trustStore: bridge.trustStore,
      displayName: 'PC',
      route: 'lan',
      handshakeTimeoutMs: 50,
    });
    assert.ok(Date.now() - started < 5_000, 'closed by the handshake deadline');
  } finally {
    await bridge.stop();
    await rmrf(baseDir);
  }
});
