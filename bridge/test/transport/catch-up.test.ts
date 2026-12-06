import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { rmrf } from '../helpers/fs.js';
import {
  InMemorySecretStore,
  createInMemoryIoPair,
  handleSecureConnection,
  startBridge,
  type Bridge,
} from '../../src/index.js';
import { FakePhone, newPhoneIdentity } from '../helpers/fake-phone.js';

const tick = (ms = 15): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Waits until the bridge has actually torn the phone's session down.
 *
 * Closing the socket only *starts* that cleanup, so a fixed pause was a race:
 * the notifications below are meant to land in the outbound log rather than on
 * a live channel, and one tick was not always enough (measured: this test
 * failed about twice in ten runs before this, and more often on a busier event
 * loop). Waiting for the state the assertions depend on removes the guesswork.
 */
async function waitForDisconnect(
  bridge: Bridge,
  deviceId: string,
  timeoutMs = 5000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (bridge.context.sessionRegistry.isActive(deviceId)) {
    if (Date.now() > deadline) throw new Error('the phone session never closed');
    await tick(5);
  }
}

test('a reconnecting phone is caught up on outbound it missed (seq > resumeState)', async () => {
  const baseDir = join(tmpdir(), `uxnan-catchup-${randomUUID()}`);
  const bridge: Bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  const sessionId = randomUUID();
  const identity = newPhoneIdentity();

  const serve = (bridgeIo: Parameters<typeof handleSecureConnection>[0]['io']): void => {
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
  };

  try {
    // --- First connection: pair (qr_bootstrap), receive two live notifications.
    const [phoneIo1, bridgeIo1] = createInMemoryIoPair();
    serve(bridgeIo1);
    const phone1 = await FakePhone.connect(phoneIo1, { sessionId, mode: 'qr_bootstrap', identity });

    assert.equal(bridge.notify(phone1.deviceId, 'stream/turn/started', { n: 1 }), true);
    assert.equal(bridge.notify(phone1.deviceId, 'stream/turn/completed', { n: 2 }), true);
    const m1 = await phone1.receive();
    const m2 = await phone1.receive();
    assert.deepEqual(m1['params'], { n: 1 });
    assert.deepEqual(m2['params'], { n: 2 });
    // Applied through n:2 — its own presence announcement came first.
    const appliedBeforeDrop = phone1.lastAppliedSeq;
    assert.ok(appliedBeforeDrop >= 2);

    // --- Drop the connection; let the bridge run its disconnect cleanup.
    phone1.close();
    await waitForDisconnect(bridge, phone1.deviceId);

    // --- While offline, the bridge produces two more notifications (seq 3, 4),
    // recorded in the device's outbound log.
    assert.equal(bridge.notify(phone1.deviceId, 'stream/content/block', { n: 3 }), false);
    assert.equal(bridge.notify(phone1.deviceId, 'stream/turn/completed', { n: 4 }), false);

    // --- Reconnect (trusted_reconnect) advertising the last seq applied (2). The
    // bridge must replay ONLY seq 3 and 4, re-encrypted under the new key.
    const [phoneIo2, bridgeIo2] = createInMemoryIoPair();
    serve(bridgeIo2);
    const phone2 = await FakePhone.connect(phoneIo2, {
      sessionId,
      mode: 'trusted_reconnect',
      identity,
      resumeState: {
        lastAppliedBridgeOutboundSeq: phone1.lastAppliedSeq,
        bridgeInstanceId: phone1.bridgeInstanceId,
      },
    });
    assert.equal(phone2.gap, false, 'everything it missed is still retained');
    assert.equal(phone2.bridgeInstanceId, phone1.bridgeInstanceId);

    const c1 = await phone2.receive();
    const c2 = await phone2.receive();
    assert.deepEqual(c1['params'], { n: 3 });
    assert.deepEqual(c2['params'], { n: 4 });
    assert.equal(c1['method'], 'stream/content/block');
    // Only what came after the resume point was replayed, and seq continued.
    assert.ok(phone2.lastAppliedSeq >= appliedBeforeDrop + 2);

    phone2.close();
  } finally {
    await bridge.stop();
    await rmrf(baseDir);
  }
});

test('a first-time phone (no resumeState) is not sent any backlog', async () => {
  const baseDir = join(tmpdir(), `uxnan-catchup-fresh-${randomUUID()}`);
  const bridge: Bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  const sessionId = randomUUID();
  try {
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

    // No phantom replay: nothing precedes this but, at most, the phone's own
    // presence announcement (which races it), so it is seq 1 or 2.
    bridge.notify(phone.deviceId, 'stream/turn/started', { hello: true });
    const note = await phone.receive();
    assert.deepEqual(note['params'], { hello: true });
    assert.ok(phone.lastAppliedSeq <= 2, `seq ${phone.lastAppliedSeq}`);

    phone.close();
  } finally {
    await bridge.stop();
    await rmrf(baseDir);
  }
});

test('a cursor from another bridge run replays nothing and reports a gap', async () => {
  const baseDir = join(tmpdir(), `uxnan-catchup-restart-${randomUUID()}`);
  const secretStore = new InMemorySecretStore();
  const sessionId = randomUUID();
  const identity = newPhoneIdentity();
  const boot = (): Promise<Bridge> => startBridge({ baseDir, secretStore, logLevel: 'error' });
  const serve = (bridge: Bridge): FakePhoneIo => {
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
    return phoneIo;
  };

  // First run: pair and apply a few messages.
  const first = await boot();
  const phone1 = await FakePhone.connect(serve(first), { sessionId, identity });
  for (let n = 1; n <= 3; n++) first.notify(phone1.deviceId, 'stream/turn/started', { n });
  for (let n = 1; n <= 3; n++) await phone1.receive();
  const cursor = {
    lastAppliedBridgeOutboundSeq: phone1.lastAppliedSeq,
    bridgeInstanceId: phone1.bridgeInstanceId,
  };
  phone1.close();
  await first.stop();

  // The bridge restarts: same identity and trust, a new run with an empty log.
  const second = await boot();
  try {
    const phone2 = await FakePhone.connect(serve(second), {
      sessionId,
      identity,
      mode: 'trusted_reconnect',
      resumeState: cursor,
    });
    assert.notEqual(phone2.bridgeInstanceId, cursor.bridgeInstanceId);
    assert.equal(phone2.gap, true, 'the phone is told to converge by revision');
    // The phone restarts its cursor for this run at `ready.outboundSeq` — 0
    // here: the new run had sent it nothing yet. It drops before it applied a
    // single new message, and something arrives meanwhile: the next connection
    // replays it all the same (a cursor of 0 WITH this run's id is a cursor,
    // not a first connection).
    const restarted = {
      lastAppliedBridgeOutboundSeq: phone2.outboundSeq,
      bridgeInstanceId: phone2.bridgeInstanceId,
    };
    assert.equal(restarted.lastAppliedBridgeOutboundSeq, 0);
    phone2.close();
    await waitForDisconnect(second, phone2.deviceId);
    second.notify(phone2.deviceId, 'stream/turn/completed', { while: 'away' });
    const phone2b = await FakePhone.connect(serve(second), {
      sessionId,
      identity,
      mode: 'trusted_reconnect',
      resumeState: restarted,
    });
    assert.equal(phone2b.gap, false);
    // The replay is everything sent since the cursor — which may include the
    // bridge's own status broadcasts from its start (`stream/bridge/updated`);
    // the message sent while away must be in it, after those.
    let note = await phone2b.receive();
    while (note['method'] === 'stream/bridge/updated') note = await phone2b.receive();
    assert.equal(note['method'], 'stream/turn/completed');
    assert.deepEqual(note['params'], { while: 'away' });
    phone2b.close();
    await waitForDisconnect(second, phone2b.deviceId);

    // A cursor of this run, but without its instance id (an older phone), is
    // also a gap: a seq alone cannot say which run it came from.
    const phone3 = await FakePhone.connect(serve(second), {
      sessionId,
      identity,
      mode: 'trusted_reconnect',
      resumeState: { lastAppliedBridgeOutboundSeq: phone2b.lastAppliedSeq },
    });
    assert.equal(phone3.gap, true);
    phone3.close();
  } finally {
    await second.stop();
    await rmrf(baseDir);
  }
});

type FakePhoneIo = ReturnType<typeof createInMemoryIoPair>[0];
