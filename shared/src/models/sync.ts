/**
 * Replica sync: how a client converges on the bridge's shared state without
 * trusting that it saw every notification (architecture/02a §5.8.17).
 *
 * The bridge numbers every change to shared state — a thread, a project, the
 * shared settings — with one global, persisted, strictly increasing **revision**
 * (`rev`), and keeps a bounded list of deletions. A client remembers the last
 * `rev` it applied and asks `sync/changes { since }`:
 *
 * - on every (re)connect and app resume;
 * - whenever a notification carries a `rev` that is not `last + 1` (it missed
 *   something in between).
 *
 * The answer is either the changes after `since` or, when the client cannot be
 * served incrementally (`storeId` differs — a new state directory — or `since`
 * predates the deletions the bridge still remembers), a full snapshot with
 * `reset: true` that the client applies by replacing its replica.
 */
import type { RelayEndpoint } from './relay.js';
import type { ShareLifetimeDays } from './share.js';
import type { Project } from './project.js';
import type { AccessMode, Thread } from './thread.js';
import type { ConnectionRoute, TrustedDevice } from './session.js';

/**
 * Settings the bridge shares with every client, editable from any of them
 * (`settings/set`) and from its own CLI (`uxnan-bridge config set`).
 */
export interface BridgeSettings {
  /**
   * The folder the bridge starts from, whatever directory `start` ran in: where
   * exploring for a new project begins, and the boundary a phone may register
   * projects under. Defaults to the user's home directory.
   */
  home: string;
  /**
   * What every client calls this PC. Defaults to the machine's own name; any
   * client, or `uxnan-bridge config set name`, can change it.
   */
  name: string;
  /**
   * The bridge's relay, so a phone paired on the LAN can reach it from any
   * network without pairing again. `null` while none is set up. Read-only for
   * clients: it changes through the `relay/*` methods, never `settings/set`.
   */
  relay: RelayEndpoint | null;
  /**
   * Where the bridge listens for a direct connection right now: `host:port` for
   * each LAN and Tailscale address (no virtual or link-local adapter). Kept
   * current as the PC changes networks, so a paired phone reaches it directly
   * on whatever network it joined since pairing instead of falling back to the
   * relay. Empty when the LAN server is off. Read-only for clients.
   */
  hosts: string[];
  /**
   * Whether agents may publish shared links (`share_publish`, §5.10.4). Off
   * until a person turns it on, on any client or with `uxnan-bridge config set
   * agentSharing on`. The bridge checks it on every publish an agent asks
   * for; people publish, list and revoke whatever it says.
   */
  agentSharing: boolean;
  /**
   * Keep the machine from idle-sleeping while an agent works on it — a turn
   * the bridge drives, and an agent in a Uxnan Desktop terminal. On until a
   * person turns it off, on any client or with `uxnan-bridge config set
   * keepAwakeWhileWorking off`. The bridge holds the inhibitor for its own
   * turns; the desktop holds one for its terminals while this says so.
   */
  keepAwakeWhileWorking: boolean;
  /**
   * How long a new shared link lives when whoever publishes it does not say
   * (`share/create` without `expiresInMs`): a desktop, a phone, `uxnan-bridge
   * share create` and the agents' `share_publish` all start from it. One of
   * {@link SHARE_LIFETIME_DAYS}; `null` = until revoked. Defaults to 30 days.
   */
  shareLifetimeDays: ShareLifetimeDays;
  /**
   * The access mode new agent work starts in, on every surface: a new
   * conversation from any client (resolved per agent with
   * `resolveAccessMode`), an agent a Uxnan Desktop terminal launches (its
   * CLI's own flag for the mode) and a worker a coordinator starts. A
   * conversation then keeps its own mode, which any client can change. One
   * of {@link AccessMode}; `DEFAULT_ACCESS_MODE` (`approveForMe`)
   * until a person picks another — full access is always their choice.
   */
  accessMode: AccessMode;
}

export interface SettingsSetParams {
  /** New start folder: an absolute path to an existing directory. */
  home?: string;
  /** New name for this PC; empty goes back to the machine's own name. */
  name?: string;
  /** Let agents publish shared links, or stop them. */
  agentSharing?: boolean;
  /** Keep the machine awake while agents work, or let it sleep. */
  keepAwakeWhileWorking?: boolean;
  /** The lifetime a new shared link starts from (`null`: until revoked). */
  shareLifetimeDays?: ShareLifetimeDays;
  /** The access mode new agent work starts in. */
  accessMode?: AccessMode;
  /**
   * See `ActionAgeMs`: a change made offline and sent now, applied to each
   * setting only if nobody changed that setting later.
   */
  ageMs?: number;
}

export interface SyncChangesParams {
  /** The last revision this client applied; absent on a first sync. */
  since?: number;
  /** The `storeId` that revision belongs to; a different one forces a reset. */
  storeId?: string;
}

/** What kind of client is connected. */
export type ClientKind = 'phone' | 'desktop';

/** One client connected to the bridge right now. */
export interface ClientPresence {
  /** Stable id: the phone's device id, or `local:<client>` for the desktop. */
  id: string;
  kind: ClientKind;
  /** Human name (the phone's device name, the desktop's machine name). */
  name: string;
  /** When this connection opened (epoch ms). */
  since: number;
  /** A phone's route to the bridge. Absent for the desktop and on an older bridge. */
  route?: ConnectionRoute;
}

/**
 * A conversation whose agent is doing something right now — live state the
 * bridge holds in memory, never persisted and never revisioned.
 */
export interface ThreadLiveState {
  threadId: string;
  /** The turn in flight, when one runs. */
  activeTurnId?: string;
  /** The approvals and questions its agent is waiting on, by request id. */
  awaitingInput?: string[];
}

export interface SyncChanges {
  /** Identity of the bridge's state directory; changes only if it is recreated. */
  storeId: string;
  /** The revision this answer brings the client up to. */
  rev: number;
  /** True → a full snapshot: replace the replica instead of merging. */
  reset: boolean;
  settings: BridgeSettings;
  /** Projects changed after `since` (all of them on a reset). */
  projects: Project[];
  /** Projects removed after `since` (empty on a reset). */
  removedProjectIds: string[];
  /** Threads changed after `since` (all of them on a reset). */
  threads: Thread[];
  /** Threads deleted after `since` (empty on a reset). */
  removedThreadIds: string[];
  /** Who is connected right now (live, not revisioned). */
  clients: ClientPresence[];
  /**
   * Every conversation that is running or waiting on the user right now —
   * whole on every answer, revisioned or not, so a client that reconnects
   * (or restarts with a saved cursor) knows at once which threads are live,
   * including ones that did not change since its last revision. A thread
   * absent here is idle. Absent on an older bridge.
   */
  live?: ThreadLiveState[];
  /** Every paired phone, as it stands (small; always whole). */
  devices: TrustedDevice[];
}
