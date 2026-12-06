/**
 * The desktop's one replica of the bridge's shared links: loaded on every
 * connect, replaced by `stream/share/changed`, folded with each `share/*`
 * answer, and silent about a bridge too old to share.
 */

import { describe, expect, it, vi } from 'vitest';
import type { ShareListResult, ShareRecord } from '$shared/models/share';
import { BridgeClientStore } from './client.svelte';
import { chat } from './chat.svelte';
import {
  ShareStore,
  isShareListResult,
  sameSource,
  shareExpiryLabel,
} from './shares.svelte';

function record(extra: Partial<ShareRecord> = {}): ShareRecord {
  return {
    shareId: 'a'.repeat(32),
    title: 'Plan',
    source: { kind: 'view', viewId: 'b'.repeat(32) },
    kind: 'view',
    url: `https://uxnan-relay.me.workers.dev/s/${'a'.repeat(32)}#${'k'.repeat(43)}`,
    createdAgoMs: 0,
    updatedAgoMs: 0,
    revision: 1,
    bytes: 100,
    publishedBy: 'person',
    ...extra,
  };
}

function list(extra: Partial<ShareListResult> = {}): ShareListResult {
  return { shares: [], availability: 'ready', agentSharing: false, ...extra };
}

function harness(answer: (method: string, params: unknown) => unknown) {
  const client = new BridgeClientStore();
  const calls: { method: string; params: unknown }[] = [];
  client.call = vi.fn(async (method: string, params?: unknown) => {
    calls.push({ method, params });
    return answer(method, params) as never;
  }) as BridgeClientStore['call'];
  return { client, store: new ShareStore(client), calls };
}

describe('ShareStore', () => {
  it('loads the list on connect and follows the notification', async () => {
    const { client, store, calls } = harness(() => list());
    store.start();
    client.applyStatus({ state: 'connected', bridgeVersion: '1', instanceId: 'i', managed: false });
    await vi.waitFor(() => expect(store.loaded).toBe(true));
    expect(calls.map((c) => c.method)).toEqual(['share/list']);
    client.dispatch({
      method: 'stream/share/changed',
      params: list({ shares: [record()], agentSharing: true, availability: 'update-needed' }),
    });
    expect(store.shares).toHaveLength(1);
    expect(store.agentSharing).toBe(true);
    expect(store.availability).toBe('update-needed');
  });

  it('drops a malformed notification', () => {
    const { store } = harness(() => list());
    store.apply({ method: 'stream/share/changed', params: list({ shares: [record()] }) });
    store.apply({ method: 'stream/share/changed', params: { shares: [{ shareId: 'x' }] } });
    expect(store.shares).toHaveLength(1);
  });

  it('marks a bridge without share methods as unsupported', async () => {
    const { store } = harness(() => {
      throw new Error('Method not found: share/list (-32601)');
    });
    await store.load();
    expect(store.supported).toBe(false);
  });

  it('creates with the chosen lifetime and finds the link by its source', async () => {
    const created = record();
    const { store, calls } = harness(() => created);
    await store.create({ viewId: 'b'.repeat(32) }, 7, 'Plan');
    expect(calls[0]).toEqual({
      method: 'share/create',
      params: { source: { viewId: 'b'.repeat(32) }, title: 'Plan', expiresInMs: 7 * 86_400_000 },
    });
    expect(store.find({ viewId: 'b'.repeat(32) })?.shareId).toBe(created.shareId);
    await store.create({ viewId: 'c'.repeat(32) }, null);
    expect(calls[1]?.params).toEqual({ source: { viewId: 'c'.repeat(32) }, expiresInMs: null });
  });

  it("starts a new link from the bridge's default lifetime, 30 days until it is known", () => {
    const { store } = harness(() => list());
    chat.settings = null;
    expect(store.defaultLifetime).toBe(30);
    chat.settings = {
      home: '/h',
      name: 'pc',
      relay: null,
      hosts: [],
      agentSharing: false,
      keepAwakeWhileWorking: true,
      shareLifetimeDays: null,
      accessMode: "approveForMe",
    };
    expect(store.defaultLifetime).toBeNull();
    chat.settings = { ...chat.settings, shareLifetimeDays: 7 };
    expect(store.defaultLifetime).toBe(7);
    chat.settings = null;
  });

  it('revokes and asks the bridge to change the agent switch', async () => {
    const { store, calls } = harness(() => ({}));
    store.apply({ method: 'stream/share/changed', params: list({ shares: [record()] }) });
    await store.revoke('a'.repeat(32));
    expect(store.shares).toEqual([]);
    await store.setAgentSharing(true);
    expect(calls.map((c) => c.method)).toEqual(['share/revoke', 'settings/set']);
    expect(calls[1]?.params).toEqual({ agentSharing: true });
  });
});

describe('share helpers', () => {
  it('isShareListResult checks the shape', () => {
    expect(isShareListResult(list({ shares: [record()] }))).toBe(true);
    expect(isShareListResult({ shares: [], availability: 'maybe', agentSharing: false })).toBe(false);
  });

  it('sameSource matches a view by id and a file by folder and name', () => {
    const file = record({ source: { kind: 'file', path: 'a.md', cwd: '/p' }, kind: 'markdown' });
    expect(sameSource(record(), { viewId: 'b'.repeat(32) })).toBe(true);
    expect(sameSource(file, { path: 'a.md', cwd: '/p' })).toBe(true);
    expect(sameSource(file, { path: 'a.md', cwd: '/q' })).toBe(false);
  });

  it('expiry: one label rule for every list', () => {
    const t = (key: string, params?: Record<string, string | number>) =>
      `${key}${params ? `:${Object.values(params).join(',')}` : ''}`;
    expect(shareExpiryLabel(undefined, t)).toBe('share.noExpiry');
    expect(shareExpiryLabel(30 * 60_000, t)).toBe('share.expiresSoon');
    expect(shareExpiryLabel(5 * 3_600_000, t)).toBe('share.expiresHours:5');
    expect(shareExpiryLabel(3 * 86_400_000, t)).toBe('share.expiresDays:3');
  });
});
