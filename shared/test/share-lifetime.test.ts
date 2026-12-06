import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHARE_LIFETIME_DAYS,
  SHARE_LIFETIME_DAYS,
  isShareLifetimeDays,
  shareLifetimeMs,
} from '../src/index.js';

test('a new link lives 30 days unless someone chose otherwise', () => {
  assert.equal(DEFAULT_SHARE_LIFETIME_DAYS, 30);
  assert.deepEqual([...SHARE_LIFETIME_DAYS], [1, 7, 30, null]);
});

test('isShareLifetimeDays accepts only the offered lifetimes', () => {
  for (const days of SHARE_LIFETIME_DAYS) assert.equal(isShareLifetimeDays(days), true);
  for (const other of [0, 2, 365, -1, '30', undefined, 30.5]) {
    assert.equal(isShareLifetimeDays(other), false, String(other));
  }
});

test('shareLifetimeMs turns days into the expiry a publish carries', () => {
  assert.equal(shareLifetimeMs(1), 86_400_000);
  assert.equal(shareLifetimeMs(30), 30 * 86_400_000);
  assert.equal(shareLifetimeMs(null), null);
});
