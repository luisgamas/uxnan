// Shared links, as this window sees them (architecture/02a §5.10.4).
//
// The bridge owns them: it seals an artifact with a key only the link carries,
// uploads the ciphertext to the user's own relay Worker and keeps the record.
// This window is a client of it like the phone and the CLI — it never seals,
// uploads or calls the Worker. This store is the one replica of the bridge's
// `ShareListResult` per bridge: fed by `share/list` on every (re)connect and by
// `stream/share/changed`; the answer of every `share/*` call is folded in by
// the same `#adopt`, and nothing else writes it.
//
// A link carries its key: it is shown and copied, never logged.

import {
  DEFAULT_SHARE_LIFETIME_DAYS,
  shareLifetimeMs,
  type ShareAvailability,
  type ShareChangedParams,
  type ShareLifetimeDays,
  type ShareListResult,
  type ShareRecord,
  type ShareSourceParams,
} from '$shared/models/share';
import { chatIfAny } from './chat.svelte';
import {
  bridge,
  bridges,
  isUnknownMethodError,
  type BridgeClientStore,
  type BridgeNotification,
} from './client.svelte';
import { isLocalTarget, type TargetId } from '$lib/target';

/** DOM id of Settings → Bridge & mobile → Shared links. */
export const SHARED_LINKS_ANCHOR = 'settings-shared-links';

/** The notification that carries the whole list. */
export const SHARE_CHANGED = 'stream/share/changed';

const DAY_MS = 86_400_000;

/** Whether `value` is shaped like a `ShareRecord` (payloads cross a process boundary). */
export function isShareRecord(value: unknown): value is ShareRecord {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<ShareRecord>;
  return (
    typeof v.shareId === 'string' &&
    /^[0-9a-f]{32}$/.test(v.shareId) &&
    typeof v.title === 'string' &&
    (v.url === undefined || typeof v.url === 'string') &&
    typeof v.revision === 'number' &&
    typeof v.bytes === 'number' &&
    typeof v.createdAgoMs === 'number' &&
    !!v.source &&
    typeof v.source === 'object'
  );
}

export function isShareListResult(value: unknown): value is ShareListResult {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<ShareListResult>;
  return (
    Array.isArray(v.shares) &&
    v.shares.every(isShareRecord) &&
    (v.availability === 'ready' ||
      v.availability === 'no-relay' ||
      v.availability === 'update-needed') &&
    typeof v.agentSharing === 'boolean'
  );
}

/** Whether [record] was made from [source] (the same view, or the same file). */
export function sameSource(record: ShareRecord, source: ShareSourceParams): boolean {
  if ('viewId' in source) return record.source.kind === 'view' && record.source.viewId === source.viewId;
  return (
    record.source.kind === 'file' &&
    record.source.path === source.path &&
    record.source.cwd === source.cwd
  );
}

/**
 * How long a link has left, in the words both clients use: "Expires in 3
 * days", "Expires in 5 hours", "Expires in under an hour", or "No expiry".
 * One rule for every place a link is listed.
 */
export function shareExpiryLabel(
  expiresInMs: number | undefined,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (expiresInMs === undefined) return t('share.noExpiry');
  const hours = Math.floor(expiresInMs / 3_600_000);
  if (hours < 1) return t('share.expiresSoon');
  if (hours < 48) return t('share.expiresHours', { n: hours });
  return t('share.expiresDays', { n: Math.floor(expiresInMs / DAY_MS) });
}

export class ShareStore {
  readonly #client: BridgeClientStore;
  shares = $state<ShareRecord[]>([]);
  availability = $state<ShareAvailability>('no-relay');
  agentSharing = $state(false);
  /** `false` when the connected bridge predates `share/*` (an update helps). */
  supported = $state(true);
  loaded = $state(false);
  #started = false;
  #notified = 0;

  constructor(client: BridgeClientStore) {
    this.#client = client;
  }

  /** Subscribe to the bridge (once). Safe to call before it is connected. */
  start(): void {
    if (this.#started) return;
    this.#started = true;
    this.#client.onNotification((n) => this.apply(n));
    this.#client.onConnected(() => void this.load());
    if (this.#client.connected) void this.load();
  }

  /** Ask the bridge for the list — every (re)connect, since a notification may have been missed. */
  async load(): Promise<void> {
    const seen = this.#notified;
    try {
      const list = await this.#client.call<ShareListResult>('share/list');
      if (seen === this.#notified) this.#adopt(list);
      this.supported = true;
    } catch (err) {
      if (isUnknownMethodError(err)) {
        this.supported = false;
        this.shares = [];
      }
    }
  }

  /** Route one bridge notification. */
  apply(notification: BridgeNotification): void {
    if (notification.method !== SHARE_CHANGED) return;
    if (!this.#adopt(notification.params as ShareChangedParams | undefined)) return;
    this.#notified += 1;
  }

  /** The link already made from [source], if any (newest first). */
  find(source: ShareSourceParams): ShareRecord | undefined {
    return this.shares.find((s) => sameSource(s, source));
  }

  /**
   * How long a new link lives unless the person picks otherwise: the bridge's
   * shared setting (`BridgeSettings.shareLifetimeDays`), read from the one
   * replica of that bridge's settings; 30 days until it is known.
   */
  get defaultLifetime(): ShareLifetimeDays {
    const days = chatIfAny(this.#client.target)?.settings?.shareLifetimeDays;
    return days === undefined ? DEFAULT_SHARE_LIFETIME_DAYS : days;
  }

  /** Publish [source] as a new link living [days] (`null`: until revoked). */
  async create(source: ShareSourceParams, days: ShareLifetimeDays, title?: string): Promise<ShareRecord> {
    const record = await this.#client.call<ShareRecord>('share/create', {
      source,
      ...(title ? { title } : {}),
      expiresInMs: shareLifetimeMs(days),
    });
    this.#fold(record);
    return record;
  }

  /** Republish the source's current content under the same link. */
  async update(shareId: string): Promise<ShareRecord> {
    const record = await this.#client.call<ShareRecord>('share/update', { shareId });
    this.#fold(record);
    return record;
  }

  /** Take a link down. */
  async revoke(shareId: string): Promise<void> {
    await this.#client.call('share/revoke', { shareId });
    this.shares = this.shares.filter((s) => s.shareId !== shareId);
  }

  /**
   * Let agents publish links, or stop them — a shared setting the bridge owns.
   * The new value arrives with `stream/share/changed`, like every other change.
   */
  async setAgentSharing(on: boolean): Promise<void> {
    await this.#client.call('settings/set', { agentSharing: on });
  }

  /** A record a call answered: in front, replacing the same link. */
  #fold(record: unknown): void {
    if (!isShareRecord(record)) return;
    this.shares = [record, ...this.shares.filter((s) => s.shareId !== record.shareId)];
  }

  /** The one writer of the list: a whole answer replaces the last one. */
  #adopt(value: unknown): boolean {
    if (!isShareListResult(value)) return false;
    this.shares = value.shares;
    this.availability = value.availability;
    this.agentSharing = value.agentSharing;
    this.loaded = true;
    return true;
  }
}

export const shares = new ShareStore(bridge);

/** The links of each host's own bridge, started with that bridge's store. */
const hostShares = new Map<string, ShareStore>();
bridges.onHostStore((client) => {
  if (hostShares.has(client.target)) return;
  const store = new ShareStore(client);
  hostShares.set(client.target, store);
  store.start();
});

/** The shared links of the machine `target` names. */
export function sharesFor(target: TargetId | null | undefined): ShareStore {
  if (!target || isLocalTarget(target)) return shares;
  bridges.for(target);
  return hostShares.get(target) ?? shares;
}

/** The store of the bridge [client] talks to. */
export function sharesForClient(client: BridgeClientStore): ShareStore {
  return sharesFor(client.target);
}
