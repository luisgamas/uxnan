import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCESS_MODES,
  DEFAULT_ACCESS_MODE,
  isAccessMode,
  resolveAccessMode,
  type AccessMode,
} from '../src/index.js';

const EVERY: AccessMode[] = ['requestApproval', 'approveForMe', 'fullAccess', 'plan'];

test('ACCESS_MODES lists every mode once, in the order the apps show them', () => {
  assert.deepEqual(ACCESS_MODES, EVERY);
});

test('the shared default is approve for me: full access is a person’s choice', () => {
  assert.equal(DEFAULT_ACCESS_MODE, 'approveForMe');
});

test('isAccessMode accepts the four modes and nothing else', () => {
  for (const mode of EVERY) assert.equal(isAccessMode(mode), true);
  for (const other of ['default', 'bypassPermissions', '', 3, null, undefined]) {
    assert.equal(isAccessMode(other), false);
  }
});

test('a mode the agent offers is the one it runs in', () => {
  for (const mode of EVERY) assert.equal(resolveAccessMode(EVERY, mode), mode);
});

test('a mode the agent lacks falls to the most permissive one that asks more', () => {
  // Zero has no full access: it works on in approve for me.
  const zero: AccessMode[] = ['requestApproval', 'approveForMe', 'plan'];
  assert.equal(resolveAccessMode(zero, 'fullAccess'), 'approveForMe');
  // An agent with request approval and full access only: never more than chosen.
  assert.equal(
    resolveAccessMode(['requestApproval', 'fullAccess'], 'approveForMe'),
    'requestApproval',
  );
});

test('an agent with nothing that cautious runs in its most cautious acting mode', () => {
  // pi and Antigravity cannot ask: they act with full access or plan.
  const pi: AccessMode[] = ['fullAccess', 'plan'];
  assert.equal(resolveAccessMode(pi, 'requestApproval'), 'fullAccess');
  assert.equal(resolveAccessMode(pi, 'approveForMe'), 'fullAccess');
  assert.equal(
    resolveAccessMode(['approveForMe', 'fullAccess'], 'requestApproval'),
    'approveForMe',
  );
});

test('plan is never reached by falling back, and a missing plan asks the most', () => {
  assert.equal(resolveAccessMode(['fullAccess', 'plan'], 'requestApproval'), 'fullAccess');
  assert.equal(resolveAccessMode(['requestApproval', 'fullAccess'], 'plan'), 'requestApproval');
  assert.equal(resolveAccessMode(['plan'], 'fullAccess'), 'plan');
});

test('an agent with no modes runs as configured', () => {
  assert.equal(resolveAccessMode(undefined, 'fullAccess'), undefined);
  assert.equal(resolveAccessMode([], 'plan'), undefined);
});
