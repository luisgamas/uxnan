import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHandshakeTranscript, parseResumeState } from '../src/index.js';

test('buildHandshakeTranscript concatenates fields in the canonical order', () => {
  const transcript = buildHandshakeTranscript({
    clientNonce: 'aa',
    phoneEphemeralPublicKey: 'bb',
    macEphemeralPublicKey: 'cc',
    serverNonce: 'dd',
    sessionId: 'sess',
    keyEpoch: 3,
    expiresAtForTranscript: 42,
  });
  assert.equal(transcript, 'aabbccddsess342');
});

test('buildHandshakeTranscript is deterministic', () => {
  const fields = {
    clientNonce: '01',
    phoneEphemeralPublicKey: '02',
    macEphemeralPublicKey: '03',
    serverNonce: '04',
    sessionId: 's',
    keyEpoch: 1,
    expiresAtForTranscript: 1000,
  };
  assert.equal(buildHandshakeTranscript(fields), buildHandshakeTranscript(fields));
});

test('parseResumeState keeps a valid cursor and its bridge run', () => {
  assert.deepEqual(
    parseResumeState({ lastAppliedBridgeOutboundSeq: 42, bridgeInstanceId: 'run-1' }),
    {
      lastAppliedBridgeOutboundSeq: 42,
      bridgeInstanceId: 'run-1',
    },
  );
  assert.deepEqual(parseResumeState({ lastAppliedBridgeOutboundSeq: 7.9 }), {
    lastAppliedBridgeOutboundSeq: 7,
  });
});

test('parseResumeState reads anything malformed as no cursor', () => {
  for (const value of [
    undefined,
    null,
    'x',
    {},
    { lastAppliedBridgeOutboundSeq: -1 },
    { lastAppliedBridgeOutboundSeq: Number.NaN },
    { lastAppliedBridgeOutboundSeq: '5' },
  ]) {
    assert.deepEqual(parseResumeState(value), { lastAppliedBridgeOutboundSeq: 0 });
  }
  assert.deepEqual(parseResumeState({ lastAppliedBridgeOutboundSeq: 3, bridgeInstanceId: '' }), {
    lastAppliedBridgeOutboundSeq: 3,
  });
  assert.deepEqual(
    parseResumeState({ lastAppliedBridgeOutboundSeq: 3, bridgeInstanceId: 'x'.repeat(129) }),
    { lastAppliedBridgeOutboundSeq: 3 },
  );
});
