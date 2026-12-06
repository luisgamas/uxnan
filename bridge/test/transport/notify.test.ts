import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { rmrf } from '../helpers/fs.js';
import {
  InMemorySecretStore,
  SessionRegistry,
  createInMemoryIoPair,
  handleSecureConnection,
  startBridge,
  type Bridge,
} from '../../src/index.js';
import { FakePhone } from '../helpers/fake-phone.js';

test('bridge.notify delivers a notification to a connected phone', async () => {
  const baseDir = join(tmpdir(), `uxnan-notify-${randomUUID()}`);
  const bridge: Bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  const sessionId = randomUUID();
  const [phoneIo, bridgeIo] = createInMemoryIoPair();
  void handleSecureConnection({
    io: bridgeIo,
    ctx: bridge.context,
    router: bridge.router,
    deviceState: bridge.context.deviceState,
    trustStore: bridge.trustStore,
    displayName: 'Test PC',
    route: 'lan',
    expectedSessionId: sessionId,
  });
  const phone = await FakePhone.connect(phoneIo, { sessionId });

  const delivered = bridge.notify(phone.deviceId, 'stream/turn/started', {
    threadId: 't1',
    turnId: 'u1',
  });
  assert.equal(delivered, true);

  const note = await phone.receive();
  assert.equal(note['method'], 'stream/turn/started');
  assert.deepEqual(note['params'], { threadId: 't1', turnId: 'u1' });
  assert.equal('id' in note, false); // notifications carry no id

  phone.close();
  await bridge.stop();
  await rmrf(baseDir);
});

test('messages sent to an offline device are recorded in its log for catch-up', () => {
  const registry = new SessionRegistry();
  const deviceId = 'device-1';

  assert.equal(registry.notify(deviceId, { method: 'a' }), false); // recorded (offline)
  assert.equal(registry.notify(deviceId, { method: 'b' }), false);
  assert.equal(registry.isActive(deviceId), false);

  // The log retains them with monotonic seq for replay on reconnect.
  const log = registry.logFor(deviceId);
  assert.deepEqual(
    log.entriesAfter(0).map((e) => [e.seq, JSON.parse(e.plaintext.toString())]),
    [
      [1, { method: 'a' }],
      [2, { method: 'b' }],
    ],
  );

  // register no longer auto-flushes — the session handler replays via the log
  // (seq > resumeState.lastAppliedBridgeOutboundSeq), re-encrypted under the new
  // session key. So a bare register sends nothing by itself.
  const received: unknown[] = [];
  registry.register(deviceId, { send: (m) => received.push(m) });
  assert.deepEqual(received, []);
  assert.equal(registry.isActive(deviceId), true);

  // Once active, notifications are delivered live (recording is the channel's
  // job in the real sink; this fake sink only captures delivery).
  assert.equal(registry.notify(deviceId, { method: 'c' }), true);
  assert.deepEqual(received, [{ method: 'c' }]);
});

test('a stale unregister does not drop a sink a reconnect already replaced', () => {
  // Regression: a returning phone (LAN/direct) opens a new connection — whose
  // handshake re-registers the sink — while the old connection's socket is still
  // half-open. When that stale connection finally tears down, its unregister
  // must NOT delete the newer connection's live sink (or push/streaming would
  // silently die after every background reconnect).
  const registry = new SessionRegistry();
  const deviceId = 'device-1';

  const receivedA: unknown[] = [];
  const sinkA = { send: (m: unknown) => receivedA.push(m) };
  registry.register(deviceId, sinkA);

  // The phone reconnects: connection B replaces A's sink.
  const receivedB: unknown[] = [];
  const sinkB = { send: (m: unknown) => receivedB.push(m) };
  registry.register(deviceId, sinkB);

  // A's late teardown is a no-op on B's live sink and reports it was superseded.
  assert.equal(registry.unregister(deviceId, sinkA), false);
  assert.equal(registry.isActive(deviceId), true);
  assert.equal(registry.notify(deviceId, { method: 'x' }), true);
  assert.deepEqual(receivedB, [{ method: 'x' }]);
  assert.deepEqual(receivedA, []);

  // B's own teardown removes it and reports it was the current sink.
  assert.equal(registry.unregister(deviceId, sinkB), true);
  assert.equal(registry.isActive(deviceId), false);
});

test('registering a newer sink closes the one it replaces, and only that one', () => {
  const registry = new SessionRegistry();
  const closed: string[] = [];
  const sinkA = { send: () => undefined, close: () => void closed.push('a') };
  const sinkB = { send: () => undefined, close: () => void closed.push('b') };
  registry.register('device-1', sinkA);
  registry.register('device-1', sinkA); // the same sink again is not a replacement
  assert.equal(closed.length, 0);
  registry.register('device-1', sinkB);
  assert.deepEqual(closed, ['a']);
  // Another phone's sink is never touched.
  registry.register('device-2', { send: () => undefined, close: () => void closed.push('c') });
  assert.deepEqual(closed, ['a']);
});

test('forget drops the device log so nothing is replayed after untrust', () => {
  const registry = new SessionRegistry();
  const deviceId = 'device-1';
  registry.notify(deviceId, { method: 'a' });
  assert.equal(registry.logFor(deviceId).length, 1);
  registry.forget(deviceId);
  // A fresh log: the prior entries are gone.
  assert.equal(registry.logFor(deviceId).length, 0);
});

test('disconnect closes the live sink and keeps the log; forget closes it too', () => {
  const registry = new SessionRegistry();
  const closed: string[] = [];
  registry.register('device-1', { send: () => undefined, close: () => void closed.push('1') });
  registry.notify('device-2', { method: 'offline' });
  registry.register('device-2', { send: () => undefined, close: () => void closed.push('2') });

  assert.equal(registry.disconnect('device-1'), true);
  assert.deepEqual(closed, ['1']);
  assert.equal(registry.isActive('device-1'), false);
  assert.equal(registry.disconnect('device-1'), false, 'nothing left to close');
  // The log stays: a still-trusted phone catches up when it comes back.
  registry.notify('device-1', { method: 'later' });
  assert.equal(registry.logFor('device-1').length, 1);

  registry.forget('device-2');
  assert.deepEqual(closed, ['1', '2']);
  assert.equal(registry.isActive('device-2'), false);
  assert.equal(registry.logFor('device-2').length, 0);
});
