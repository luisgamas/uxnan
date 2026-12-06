/**
 * Shared links, owned in one place (architecture/02a §5.10.4). This service is
 * the only thing that seals, uploads, republishes or revokes a share; the
 * desktop, the phone and the CLI ask it through `share/*`, and an agent
 * through the bridge's `share_publish` tool when the person allows it.
 *
 * Where things live:
 * - the shared links themselves — ciphertext only — in the user's own relay
 *   Worker (one `ShareVault` Durable Object per link);
 * - the record of each link (id, title, source, times, revision, size) in
 *   `~/.uxnan/shares.json`, without keys;
 * - one 256-bit master secret in the system keyring (`shares.master-secret`).
 *   Each link's key is derived from it and the share id (HKDF-SHA256) when it
 *   is needed, so no key is ever written to a file, a log or the Worker.
 *
 * Every change is announced (`stream/share/changed`, the whole list) after it
 * is on disk.
 */
import { createHash, randomBytes, webcrypto } from 'node:crypto';
import {
  JsonRpcErrorCode,
  RpcError,
  SHARE_MAX_RECORDS,
  SHARE_MAX_TITLE_LENGTH,
  deriveShareKey,
  isShareExpiry,
  isShareId,
  sealSharePayload,
  shareLifetimeMs,
  shareLink,
  type RelayStatus,
  type ShareAvailability,
  type ShareContentKind,
  type ShareCreateParams,
  type ShareListResult,
  type SharePublisher,
  type ShareRecord,
  type ShareRevokeResult,
  type ShareSource,
  type ShareUpdateParams,
} from '@uxnan/shared';
import { DAEMON_FILES, type DaemonState } from '../daemon-state.js';
import type { Logger } from '../logger.js';
import type { SecretStore } from '../secret-store.js';
import type { BridgeSettingsStore } from '../settings/bridge-settings.js';
import { relayVersion, type FetchLike } from '../relay/cloudflare.js';
import { readShareContent, type ShareViewSource } from './share-content.js';
import {
  ShareWorkerError,
  deleteShare,
  putShare,
  type ShareSigner,
  type ShareWriteTarget,
} from './share-worker.js';

/** The keyring entry the share master secret is kept under. */
export const SHARE_MASTER_KEY = 'shares.master-secret';

/** One link, as `shares.json` keeps it (bridge clock, no key). */
interface StoredShare {
  shareId: string;
  title: string;
  source: ShareSource;
  kind: ShareContentKind;
  /** `https://…` origin of the Worker that holds it. */
  origin: string;
  createdAt: number;
  updatedAt: number;
  expiresAt?: number;
  revision: number;
  bytes: number;
  publishedBy: SharePublisher;
  /** Which master secret its key derives from (a fingerprint, not the secret). */
  masterId: string;
}

interface SharesFile {
  version: 1;
  shares: StoredShare[];
}

export interface ShareServiceOptions {
  state: DaemonState;
  secrets: SecretStore;
  settings: BridgeSettingsStore;
  views: ShareViewSource;
  /** The view bootstrap, for Markdown pages (`views/view-bootstrap.ts`). */
  bootstrap: string;
  signer: ShareSigner;
  logger: Logger;
  now(): number;
  onChange(list: ShareListResult): void;
  /** Override the Worker's HTTP (tests). */
  fetch?: FetchLike;
}

/** The longest a timer may wait (setTimeout's limit). */
const MAX_TIMER_MS = 2 ** 31 - 1;

export class ShareService {
  readonly #o: ShareServiceOptions;
  #shares: StoredShare[] = [];
  #master: { secret: Uint8Array; id: string } | undefined;
  #availability: ShareAvailability = 'no-relay';
  #probedFor: string | undefined;
  #expiryTimer: NodeJS.Timeout | undefined;
  #lock: Promise<unknown> = Promise.resolve();
  #unsubscribe: (() => void) | undefined;

  constructor(options: ShareServiceOptions) {
    this.#o = options;
  }

  /**
   * Load the records (no network). Call once, before serving any client;
   * {@link relayChanged} then learns whether the relay serves shares.
   */
  async load(): Promise<void> {
    const file = await this.#o.state.readJson<SharesFile>(DAEMON_FILES.shares);
    this.#shares = Array.isArray(file?.shares) ? file.shares.filter(isStoredShare) : [];
    const masterRaw = await this.#o.secrets.get(SHARE_MASTER_KEY).catch(() => null);
    if (masterRaw) this.#master = masterFrom(masterRaw);
    let agentSharing = this.#o.settings.get().agentSharing;
    this.#unsubscribe = this.#o.settings.onChange(({ settings }) => {
      if (settings.agentSharing !== agentSharing) {
        agentSharing = settings.agentSharing;
        void this.#emit();
      }
    });
    await this.#prune();
  }

  stop(): void {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    clearTimeout(this.#expiryTimer);
  }

  /**
   * The relay changed (set up, updated, removed): ask it again whether it
   * serves shares — only when its address or deployed version moved.
   */
  async relayChanged(status?: RelayStatus): Promise<void> {
    const endpoint = this.#o.settings.get().relay;
    const key = endpoint ? `${endpoint.url}|${status?.deployedVersion ?? ''}` : undefined;
    if (key === this.#probedFor && status !== undefined) return;
    this.#probedFor = key;
    const before = this.#availability;
    if (!endpoint) this.#availability = 'no-relay';
    else {
      const version = await relayVersion(endpoint.url, this.#o.fetch);
      // A relay that does not answer right now keeps the last verdict, or is
      // taken as able: publishing will say what is wrong.
      if (version) this.#availability = version.shares === 1 ? 'ready' : 'update-needed';
      else if (before === 'no-relay') this.#availability = 'ready';
    }
    if (this.#availability !== before) await this.#emit();
  }

  list(): Promise<ShareListResult> {
    return this.#serial(async () => {
      await this.#prune();
      return this.#snapshot();
    });
  }

  /** Publish [params] as a new link. */
  create(params: ShareCreateParams, publishedBy: SharePublisher): Promise<ShareRecord> {
    return this.#serial(async () => {
      await this.#prune();
      if (this.#shares.length >= SHARE_MAX_RECORDS) {
        throw RpcError.invalidParams(
          `This PC already keeps ${SHARE_MAX_RECORDS} shared links. Revoke some first.`,
        );
      }
      const expiresInMs = optionalExpiry(
        params.expiresInMs === undefined
          ? shareLifetimeMs(this.#o.settings.get().shareLifetimeDays)
          : params.expiresInMs,
      );
      const origin = this.#origin();
      const content = await readShareContent(params.source, this.#o.views, this.#o.bootstrap);
      const title = cleanTitle(params.title) ?? cleanTitle(content.defaultTitle) ?? 'Shared page';
      const shareId = randomBytes(16).toString('hex');
      const master = await this.#masterSecret();
      const key = await deriveShareKey(master.secret, shareId, webcrypto.subtle);
      const sealed = await sealSharePayload(
        key,
        shareId,
        { v: 1, title, html: content.html },
        webcrypto.subtle,
      );
      await this.#worker(() => putShare(this.#target(origin, shareId), sealed, expiresInMs));
      const now = this.#o.now();
      const record: StoredShare = {
        shareId,
        title,
        source: content.source,
        kind: content.kind,
        origin,
        createdAt: now,
        updatedAt: now,
        ...(expiresInMs !== undefined ? { expiresAt: now + expiresInMs } : {}),
        revision: 1,
        bytes: content.bytes,
        publishedBy,
        masterId: master.id,
      };
      this.#shares = [record, ...this.#shares];
      await this.#save();
      return this.#toRecord(record, key);
    });
  }

  /**
   * Publish [params] for an agent: refused unless the person allows agents to
   * publish (`BridgeSettings.agentSharing`), checked on every call.
   */
  publishForAgent(params: ShareCreateParams): Promise<ShareRecord> {
    if (!this.#o.settings.get().agentSharing) {
      return Promise.reject(
        new RpcError(
          JsonRpcErrorCode.AuthenticationRequired,
          'The person has not allowed agents to publish shared links on this PC. Do not try again: tell them they can share it themselves, or allow agents to publish in Uxnan settings.',
        ),
      );
    }
    return this.create(params, 'agent');
  }

  /** Republish the source's current content under the same link. */
  update(params: ShareUpdateParams): Promise<ShareRecord> {
    return this.#serial(async () => {
      await this.#prune();
      const record = this.#find(params.shareId);
      const expiresInMs =
        params.expiresInMs === null
          ? undefined
          : params.expiresInMs === undefined
            ? record.expiresAt === undefined
              ? undefined
              : Math.max(1_000, record.expiresAt - this.#o.now())
            : optionalExpiry(params.expiresInMs);
      const master = await this.#masterSecret();
      if (master.id !== record.masterId) throw lostKey();
      const content = await readShareContent(record.source, this.#o.views, this.#o.bootstrap);
      const title = cleanTitle(params.title) ?? record.title;
      const key = await deriveShareKey(master.secret, record.shareId, webcrypto.subtle);
      const sealed = await sealSharePayload(
        key,
        record.shareId,
        { v: 1, title, html: content.html },
        webcrypto.subtle,
      );
      const { revision } = await this.#worker(() =>
        putShare(this.#target(record.origin, record.shareId), sealed, expiresInMs),
      );
      const now = this.#o.now();
      const { expiresAt: _expiresAt, ...rest } = record;
      const next: StoredShare = {
        ...rest,
        title,
        kind: content.kind,
        updatedAt: now,
        ...(expiresInMs !== undefined ? { expiresAt: now + expiresInMs } : {}),
        revision: Math.max(record.revision + 1, revision),
        bytes: content.bytes,
      };
      this.#shares = this.#shares.map((s) => (s.shareId === next.shareId ? next : s));
      await this.#save();
      return this.#toRecord(next, key);
    });
  }

  /** Take a link down. Always allowed, whoever published it and whatever the settings. */
  revoke(shareId: string): Promise<ShareRevokeResult> {
    return this.#serial(async () => {
      const record = this.#find(shareId);
      const deleted = await this.#worker(() =>
        deleteShare(this.#target(record.origin, record.shareId)),
      );
      this.#shares = this.#shares.filter((s) => s.shareId !== shareId);
      await this.#save();
      return { shareId, deleted };
    });
  }

  /** The Worker at [origin] was deleted from the account: its links are gone. */
  forgetOrigin(origin: string): Promise<void> {
    return this.#serial(async () => {
      const kept = this.#shares.filter((s) => s.origin !== httpsOrigin(origin));
      if (kept.length === this.#shares.length) return;
      this.#shares = kept;
      await this.#save();
    });
  }

  // --- internals ------------------------------------------------------------

  #origin(): string {
    const endpoint = this.#o.settings.get().relay;
    if (!endpoint) {
      throw new RpcError(
        JsonRpcErrorCode.BridgeError,
        'Set up your relay first: shared links live on the same Cloudflare Worker.',
        { availability: 'no-relay' satisfies ShareAvailability },
      );
    }
    if (this.#availability === 'update-needed') {
      throw new RpcError(
        JsonRpcErrorCode.BridgeError,
        'Your relay Worker predates shared links. Update the relay, then share again.',
        { availability: 'update-needed' satisfies ShareAvailability },
      );
    }
    return httpsOrigin(endpoint.url);
  }

  #target(origin: string, shareId: string): ShareWriteTarget {
    return {
      origin,
      shareId,
      signer: this.#o.signer,
      ...(this.#o.fetch ? { fetch: this.#o.fetch } : {}),
    };
  }

  #find(shareId: string): StoredShare {
    if (!isShareId(shareId)) throw RpcError.invalidParams('shareId must be 32 hex characters');
    const record = this.#shares.find((s) => s.shareId === shareId);
    if (!record) throw new RpcError(JsonRpcErrorCode.ResourceNotFound, 'No such shared link.');
    return record;
  }

  async #masterSecret(): Promise<{ secret: Uint8Array; id: string }> {
    if (this.#master) return this.#master;
    const raw = randomBytes(32).toString('base64url');
    await this.#o.secrets.set(SHARE_MASTER_KEY, raw);
    this.#master = masterFrom(raw);
    return this.#master;
  }

  /** A Worker failure becomes an error the caller can show as it is. */
  async #worker<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if (err instanceof ShareWorkerError) {
        throw new RpcError(JsonRpcErrorCode.BridgeError, err.message);
      }
      throw err;
    }
  }

  async #toRecordWithKey(record: StoredShare): Promise<ShareRecord> {
    if (!this.#master || this.#master.id !== record.masterId) return this.#toRecord(record);
    return this.#toRecord(
      record,
      await deriveShareKey(this.#master.secret, record.shareId, webcrypto.subtle),
    );
  }

  #toRecord(record: StoredShare, key?: Uint8Array): ShareRecord {
    const now = this.#o.now();
    return {
      shareId: record.shareId,
      title: record.title,
      source: record.source,
      kind: record.kind,
      ...(key ? { url: shareLink(record.origin, record.shareId, key) } : {}),
      createdAgoMs: Math.max(0, now - record.createdAt),
      updatedAgoMs: Math.max(0, now - record.updatedAt),
      ...(record.expiresAt !== undefined
        ? { expiresInMs: Math.max(0, record.expiresAt - now) }
        : {}),
      revision: record.revision,
      bytes: record.bytes,
      publishedBy: record.publishedBy,
    };
  }

  async #snapshot(): Promise<ShareListResult> {
    const shares: ShareRecord[] = [];
    for (const record of this.#shares) shares.push(await this.#toRecordWithKey(record));
    return {
      shares,
      availability: this.#availability,
      agentSharing: this.#o.settings.get().agentSharing,
    };
  }

  /** Drop links whose expiry passed (the Worker deleted them) and arm the next one. */
  async #prune(): Promise<void> {
    const now = this.#o.now();
    const kept = this.#shares.filter((s) => s.expiresAt === undefined || s.expiresAt > now);
    if (kept.length !== this.#shares.length) {
      this.#shares = kept;
      await this.#save();
      return;
    }
    this.#armExpiry();
  }

  #armExpiry(): void {
    clearTimeout(this.#expiryTimer);
    this.#expiryTimer = undefined;
    const next = Math.min(...this.#shares.map((s) => s.expiresAt ?? Number.POSITIVE_INFINITY));
    if (!Number.isFinite(next)) return;
    const wait = Math.min(MAX_TIMER_MS, Math.max(0, next - this.#o.now()) + 1_000);
    this.#expiryTimer = setTimeout(() => void this.list().catch(() => undefined), wait);
    this.#expiryTimer.unref?.();
  }

  async #save(): Promise<void> {
    await this.#o.state.writeJson(DAEMON_FILES.shares, {
      version: 1,
      shares: this.#shares,
    } satisfies SharesFile);
    this.#armExpiry();
    await this.#emit();
  }

  async #emit(): Promise<void> {
    try {
      this.#o.onChange(await this.#snapshot());
    } catch (err) {
      this.#o.logger.warn(`shared links: could not announce a change (${String(err)})`);
    }
  }

  #serial<T>(run: () => Promise<T>): Promise<T> {
    const next = this.#lock.then(run);
    this.#lock = next.catch(() => undefined);
    return next;
  }
}

function masterFrom(raw: string): { secret: Uint8Array; id: string } {
  const secret = new Uint8Array(Buffer.from(raw, 'base64url'));
  // A fingerprint to tell which master a record's key comes from — never the secret.
  const id = createHash('sha256')
    .update('uxnan-share-master-id')
    .update(secret)
    .digest('hex')
    .slice(0, 16);
  return { secret, id };
}

function lostKey(): RpcError {
  return new RpcError(
    JsonRpcErrorCode.BridgeError,
    'This PC no longer has the key of that link (the system keyring lost it), so it cannot republish it. Revoke it and share again.',
  );
}

/** The `https://` origin of a relay URL (`wss://…`; `ws://` only on this machine). */
export function httpsOrigin(url: string): string {
  return url.replace(/^wss:/, 'https:').replace(/^ws:/, 'http:').replace(/\/+$/, '');
}

function cleanTitle(value: string | undefined): string | undefined {
  const title = value?.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return title ? Array.from(title).slice(0, SHARE_MAX_TITLE_LENGTH).join('') : undefined;
}

/** A publish's expiry checked: `null` (or absent) keeps the link until revoked. */
function optionalExpiry(value: number | null | undefined): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isShareExpiry(value)) {
    throw RpcError.invalidParams('expiresInMs must be whole milliseconds, from 1 s to 365 days');
  }
  return value;
}

function isStoredShare(value: unknown): value is StoredShare {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<StoredShare>;
  return (
    isShareId(s.shareId) &&
    typeof s.title === 'string' &&
    typeof s.origin === 'string' &&
    typeof s.createdAt === 'number' &&
    typeof s.updatedAt === 'number' &&
    typeof s.revision === 'number' &&
    typeof s.bytes === 'number' &&
    typeof s.masterId === 'string' &&
    !!s.source &&
    (s.kind === 'view' || s.kind === 'html' || s.kind === 'markdown') &&
    (s.publishedBy === 'person' || s.publishedBy === 'agent')
  );
}
