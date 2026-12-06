/**
 * Bridge-side push coordination (architecture/02a §5.10.2).
 *
 * The phone registers over the live E2EE session (`notifications/register`)
 * its FCM token and the public half of its X25519 push key. When a turn ends,
 * an agent starts waiting on the person (an approval or a question) or such a
 * request is settled, the bridge builds a small payload — what happened, the
 * conversation, its agent and project, a short preview — seals it to that
 * phone's push key ({@link sealPush}, §5.9.5) and hands only the sealed bytes
 * and the token to the push gateway ({@link PushGatewaySender}). The gateway,
 * FCM, APNs and Cloudflare see ciphertext and a token; the phone opens the
 * payload in its background handler and shows the notification itself, in
 * its own language.
 *
 * GATED: with no push gateway configured (`pushGatewayUrl`, defaulting to the
 * published `DEFAULT_PUSH_GATEWAY_URL`) or `pushEnabled` off, registrations
 * are still kept but nothing is sent, and `notifications/register` answers
 * `registered: false` with the {@link PushOffReason}. Foreground local
 * notifications on the phone work regardless.
 *
 * Persistence: registrations are keyed by `sessionId` and persisted to
 * `~/.uxnan/push-state.json` (atomic write), so background push survives a
 * bridge restart without waiting for the phone to reconnect. Several paired
 * phones each keep their own registration. A token the gateway reports gone
 * is dropped.
 *
 * Note: `register`/`updatePreferences`/`unregister` act on the session whose
 * request is being served (or the most recently established one for a caller
 * without per-request identity).
 */
import { randomBytes } from 'node:crypto';
import {
  PUSH_LABEL_MAX_CHARS,
  PUSH_MAX_PLAINTEXT_BYTES,
  PUSH_PREVIEW_MAX_CHARS,
  clipText,
  isPushCollapseKey,
  type NotificationPreferences,
  type PushOffReason,
  type PushPlatform,
  type RegisterNotificationsResult,
  type SealedPushPayload,
} from '@uxnan/shared';
import type { DaemonConfig } from '../daemon-config.js';
import { DAEMON_FILES, type DaemonState } from '../daemon-state.js';
import type { Logger } from '../logger.js';
import type { PushGatewaySender } from './push-gateway-client.js';
import { sealPush } from './push-seal.js';

export interface TurnEndInfo {
  threadId: string;
  turnId: string;
  status: 'completed' | 'error';
  /** The reply's text or the error's message; sealed as the preview. */
  preview?: string;
}

/** An agent asked the person something (`AgentManager.requestApproval` / `requestQuestion`). */
export interface InputRequestedInfo {
  threadId: string;
  turnId: string;
  /** The `approvalId` / `questionId`: the phone keys the notification on it. */
  requestId: string;
  kind: 'approval' | 'question';
  /** The approval's action or the question's text; sealed as the preview. */
  preview?: string;
}

/** That request was settled on some client, or withdrawn. */
export interface InputResolvedInfo {
  threadId: string;
  requestId: string;
}

/** What the phone shows a notification under; every field optional. */
export interface PushLabels {
  /** The conversation's title. */
  title?: string;
  /** The agent's display name. */
  agent?: string;
  /** The project's name. */
  project?: string;
}

interface Registration {
  sessionId: string;
  /** Trusted-device id that owns this registration (for prune-on-untrust). */
  deviceId?: string;
  /** FCM registration token. */
  pushToken: string;
  platform: PushPlatform;
  /** The phone's X25519 push public key (hex): every push is sealed to it. */
  pushKey: string;
  preferences: NotificationPreferences;
}

/** Parameters for {@link PushService.register} — identifies the requesting phone. */
export interface RegisterPushParams {
  /** Secure-session id of the phone making the request (its registration key). */
  sessionId: string;
  /** Trusted-device id of that phone, when known (enables prune-on-untrust). */
  deviceId?: string;
  pushToken: string;
  platform: PushPlatform;
  pushKey: string;
  preferences?: NotificationPreferences;
}

/** Shape persisted to `~/.uxnan/push-state.json`. */
interface PersistedPushState {
  version: 2;
  registrations: Registration[];
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  turnCompleted: true,
  turnError: true,
  needsInput: true,
};

/** How long a push may wait for an offline phone. */
const TURN_TTL_SECONDS = 24 * 60 * 60;
/** A request waits on the person however long it takes; its push may too (a week). */
const REQUEST_TTL_SECONDS = 7 * 24 * 60 * 60;
/** Requests remembered as pushed, so a settled one can be taken back. */
const MAX_TRACKED_REQUESTS = 256;

export interface PushServiceOptions {
  config: DaemonConfig;
  logger: Logger;
  /** Daemon state for persisting registrations; omitted in unit tests (no-op). */
  state?: DaemonState;
  /**
   * The push gateway client; `undefined` when no gateway is configured — no
   * background push. Injected by tests with a fake.
   */
  gateway?: PushGatewaySender;
  /** The labels a conversation's notifications show. */
  describe?: (threadId: string) => Promise<PushLabels | undefined> | PushLabels | undefined;
}

export class PushService {
  readonly #config: DaemonConfig;
  readonly #logger: Logger;
  readonly #state: DaemonState | undefined;
  readonly #gateway: PushGatewaySender | undefined;
  readonly #describe: PushServiceOptions['describe'];
  #activeSessionId: string | undefined;
  /** Registrations keyed by secure-session `sessionId` (one per paired phone). */
  readonly #registrations = new Map<string, Registration>();
  /** requestId → the sessions its "needs you" push went to. Insertion-ordered. */
  readonly #pushedRequests = new Map<string, Set<string>>();

  constructor(options: PushServiceOptions) {
    this.#config = options.config;
    this.#logger = options.logger;
    this.#state = options.state;
    this.#gateway = options.gateway;
    this.#describe = options.describe;
  }

  /**
   * Why background push is off right now, or `undefined` when the bridge can
   * deliver through a gateway.
   */
  get offReason(): PushOffReason | undefined {
    if (!this.#config.pushEnabled) return 'disabled';
    if (!this.#gateway) return 'noGateway';
    return undefined;
  }

  /**
   * Load persisted registrations from `push-state.json`. Call once at startup so
   * background push keeps working across a bridge restart. Best-effort: a missing
   * or malformed file leaves the service empty, and an entry without a push key
   * (written before pushes were sealed) is dropped — its phone registers again
   * on its next connection.
   */
  async load(): Promise<void> {
    if (!this.#state) return;
    try {
      const persisted = await this.#state.readJson<PersistedPushState>(DAEMON_FILES.pushState);
      const registrations = persisted?.registrations;
      if (!Array.isArray(registrations)) return;
      for (const reg of registrations) {
        if (isRegistration(reg)) this.#registrations.set(reg.sessionId, reg);
      }
      if (this.#registrations.size > 0) {
        this.#logger.info(`loaded ${this.#registrations.size} push registration(s)`);
      }
    } catch (err) {
      this.#logger.warn(`push-state load failed: ${errorMessage(err)}`);
    }
  }

  /** Called when a phone session is established. */
  setActiveSession(sessionId: string): void {
    this.#activeSessionId = sessionId;
  }

  /** Called when a session closes; the registration persists for background push. */
  clearActiveSession(sessionId: string): void {
    if (this.#activeSessionId === sessionId) this.#activeSessionId = undefined;
  }

  get activeSessionId(): string | undefined {
    return this.#activeSessionId;
  }

  /**
   * Handle `notifications/register` for a SPECIFIC phone session. Keeps the
   * token and push key locally — the token leaves this machine only inside a
   * request to the push gateway, the key never. `registered` is true when the
   * bridge can actually deliver; otherwise {@link offReason} says why.
   */
  async register(params: RegisterPushParams): Promise<RegisterNotificationsResult> {
    const { sessionId, deviceId, pushToken, platform, pushKey, preferences } = params;
    this.#registrations.set(sessionId, {
      sessionId,
      ...(deviceId !== undefined ? { deviceId } : {}),
      pushToken,
      platform,
      pushKey,
      preferences: preferences ?? DEFAULT_PREFERENCES,
    });
    await this.#persist();
    const reason = this.offReason;
    if (reason === undefined) {
      this.#logger.info('push registration kept (sealed push through the gateway)');
      return { registered: true };
    }
    this.#logger.warn(
      reason === 'noGateway'
        ? 'push registration kept, but no push gateway is configured — background push is off'
        : 'push registration kept, but pushEnabled is off',
    );
    return { registered: false, reason };
  }

  /** Update a specific session's notification preferences. */
  updatePreferences(sessionId: string, preferences: NotificationPreferences): void {
    const reg = this.#registrations.get(sessionId);
    if (!reg) return;
    reg.preferences = preferences;
    void this.#persist();
  }

  /** Drop a specific session's registration (its phone asked to stop pushes). */
  unregister(sessionId: string): void {
    if (this.#registrations.delete(sessionId)) void this.#persist();
  }

  /**
   * Drop every registration owned by a trusted device — called when the device is
   * removed via `bridge/removeTrustedDevice`, so a revoked phone stops receiving
   * background push instead of lingering until it re-registers or is overwritten.
   * Returns the number of registrations removed.
   */
  unregisterDevice(deviceId: string): number {
    let removed = 0;
    for (const [sessionId, reg] of this.#registrations) {
      if (reg.deviceId === deviceId) {
        this.#registrations.delete(sessionId);
        removed += 1;
      }
    }
    if (removed > 0) {
      void this.#persist();
      this.#logger.info(`pruned ${removed} push registration(s) for removed device`);
    }
    return removed;
  }

  /** Fire-and-forget: a turn ended — push it to every phone that wants it. */
  onTurnEnd(info: TurnEndInfo): void {
    void this.#onTurnEnd(info).catch((err) =>
      this.#logger.warn(`push notify failed: ${errorMessage(err)}`),
    );
  }

  /**
   * Fire-and-forget: one push per approval or question an agent asks, to every
   * registered phone that has not turned "needs you" off. A request is never
   * resolved on a clock, so this is the person's cue that an agent is blocked.
   */
  onInputRequested(info: InputRequestedInfo): void {
    void this.#onInputRequested(info).catch((err) =>
      this.#logger.warn(`push notify failed: ${errorMessage(err)}`),
    );
  }

  /**
   * Fire-and-forget: a request was settled. Every phone its "needs you" push
   * went to gets a `resolved` push (same collapse key), which takes the shown
   * notification back — or replaces the undelivered one.
   */
  onInputResolved(info: InputResolvedInfo): void {
    void this.#onInputResolved(info).catch((err) =>
      this.#logger.warn(`push notify failed: ${errorMessage(err)}`),
    );
  }

  async #onTurnEnd(info: TurnEndInfo): Promise<void> {
    if (this.offReason !== undefined || this.#registrations.size === 0) return;
    const completed = info.status === 'completed';
    if (completed ? !this.#config.pushOnAgentDone : !this.#config.pushOnAgentError) return;
    const targets = [...this.#registrations.values()].filter((reg) =>
      completed ? reg.preferences.turnCompleted : reg.preferences.turnError,
    );
    if (targets.length === 0) return;
    const labels = await this.#labels(info.threadId);
    await Promise.all(
      targets.map((reg) =>
        this.#deliver(
          reg,
          {
            kind: completed ? 'turnCompleted' : 'turnError',
            threadId: info.threadId,
            turnId: info.turnId,
            ...labels,
            ...previewOf(info.preview),
          },
          { ttl: TURN_TTL_SECONDS },
        ),
      ),
    );
  }

  async #onInputRequested(info: InputRequestedInfo): Promise<void> {
    if (this.offReason !== undefined || !this.#config.pushOnAgentNeedsInput) return;
    // An older registration without the field reads as on (shared contract).
    const targets = [...this.#registrations.values()].filter(
      (reg) => reg.preferences.needsInput !== false,
    );
    if (targets.length === 0) return;
    this.#track(
      info.requestId,
      targets.map((reg) => reg.sessionId),
    );
    const labels = await this.#labels(info.threadId);
    await Promise.all(
      targets.map((reg) =>
        this.#deliver(
          reg,
          {
            kind: info.kind,
            threadId: info.threadId,
            turnId: info.turnId,
            requestId: info.requestId,
            ...labels,
            ...previewOf(info.preview),
          },
          { ttl: REQUEST_TTL_SECONDS, collapseKey: info.requestId },
        ),
      ),
    );
  }

  async #onInputResolved(info: InputResolvedInfo): Promise<void> {
    const sessions = this.#pushedRequests.get(info.requestId);
    if (!sessions) return;
    this.#pushedRequests.delete(info.requestId);
    if (this.offReason !== undefined) return;
    await Promise.all(
      [...sessions]
        .map((sessionId) => this.#registrations.get(sessionId))
        .filter((reg): reg is Registration => reg !== undefined)
        .map((reg) =>
          this.#deliver(
            reg,
            { kind: 'resolved', threadId: info.threadId, requestId: info.requestId },
            { ttl: REQUEST_TTL_SECONDS, collapseKey: info.requestId, silent: true },
          ),
        ),
    );
  }

  #track(requestId: string, sessionIds: string[]): void {
    this.#pushedRequests.set(requestId, new Set(sessionIds));
    while (this.#pushedRequests.size > MAX_TRACKED_REQUESTS) {
      const oldest = this.#pushedRequests.keys().next().value;
      if (oldest === undefined) break;
      this.#pushedRequests.delete(oldest);
    }
  }

  async #labels(threadId: string): Promise<PushLabels> {
    try {
      const labels = (await this.#describe?.(threadId)) ?? {};
      const out: PushLabels = {};
      for (const field of ['title', 'agent', 'project'] as const) {
        const value = labels[field]?.trim();
        if (value) out[field] = clipText(value, PUSH_LABEL_MAX_CHARS);
      }
      return out;
    } catch {
      return {};
    }
  }

  /** Seal [event] for one phone and hand it to the gateway. */
  async #deliver(
    reg: Registration,
    event: Omit<SealedPushPayload, 'v' | 'id'>,
    options: { ttl: number; collapseKey?: string; silent?: boolean },
  ): Promise<void> {
    const gateway = this.#gateway;
    if (!gateway) return;
    let ciphertext: string;
    try {
      ciphertext = sealPush(reg.pushKey, fitPayload({ v: 1, id: newPushId(), ...event }));
    } catch (err) {
      this.#logger.warn(`push seal failed: ${errorMessage(err)}`);
      return;
    }
    const outcome = await gateway.send({
      platform: reg.platform,
      token: reg.pushToken,
      ciphertext,
      ttl: options.ttl,
      ...(options.collapseKey && isPushCollapseKey(options.collapseKey)
        ? { collapseKey: options.collapseKey }
        : {}),
      ...(options.silent ? { silent: true } : {}),
    });
    if (outcome === 'unregistered') {
      // The phone uninstalled the app or its token rotated; it registers again
      // with the new one on its next connection.
      if (this.#registrations.get(reg.sessionId)?.pushToken === reg.pushToken) {
        this.#registrations.delete(reg.sessionId);
        await this.#persist();
        this.#logger.info('dropped a push registration the push service no longer knows');
      }
    } else if (outcome !== 'delivered') {
      this.#logger.warn(`push not delivered (${outcome})`);
    }
  }

  /** Atomically persist the current registrations (best-effort). */
  async #persist(): Promise<void> {
    if (!this.#state) return;
    try {
      const state: PersistedPushState = {
        version: 2,
        registrations: [...this.#registrations.values()],
      };
      await this.#state.writeJson(DAEMON_FILES.pushState, state);
    } catch (err) {
      this.#logger.warn(`push-state persist failed: ${errorMessage(err)}`);
    }
  }
}

/** A preview with its whitespace collapsed and cut to its limit, or nothing. */
function previewOf(text: string | undefined): { preview?: string } {
  const flat = text?.replace(/\s+/g, ' ').trim();
  return flat ? { preview: clipText(flat, PUSH_PREVIEW_MAX_CHARS) } : {};
}

/**
 * Make [payload] fit the sealed-size cap: shorten the preview first, then drop
 * the labels. Ids are never cut.
 */
export function fitPayload(payload: SealedPushPayload): SealedPushPayload {
  const size = (p: SealedPushPayload) => Buffer.byteLength(JSON.stringify(p), 'utf8');
  const out = { ...payload };
  while (size(out) > PUSH_MAX_PLAINTEXT_BYTES && out.preview) {
    const points = Array.from(out.preview);
    if (points.length <= 8) delete out.preview;
    else out.preview = clipText(out.preview, Math.floor(points.length / 2));
  }
  for (const field of ['project', 'agent', 'title'] as const) {
    if (size(out) <= PUSH_MAX_PLAINTEXT_BYTES) break;
    delete out[field];
  }
  return out;
}

function newPushId(): string {
  return randomBytes(16).toString('hex');
}

function isRegistration(value: unknown): value is Registration {
  if (!value || typeof value !== 'object') return false;
  const reg = value as Record<string, unknown>;
  return (
    typeof reg['sessionId'] === 'string' &&
    typeof reg['pushToken'] === 'string' &&
    (reg['platform'] === 'ios' || reg['platform'] === 'android') &&
    typeof reg['pushKey'] === 'string' &&
    /^[0-9a-f]{64}$/.test(reg['pushKey']) &&
    typeof reg['preferences'] === 'object' &&
    reg['preferences'] !== null
  );
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
