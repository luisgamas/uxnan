/**
 * Shared context passed to every JSON-RPC handler.
 */
import type { RelayService } from './relay/relay-service.js';
import type { ShareService } from './shares/share-service.js';
import type { DaemonConfig } from './daemon-config.js';
import type { DaemonState } from './daemon-state.js';
import type { SecureDeviceState } from './secure-device-state.js';
import type { SessionState } from './session-state.js';
import type { SessionRegistry } from './transport/session-registry.js';
import type { TrustStore } from './transport/trust-store.js';
import type { ThreadStore } from './conversation/thread-store.js';
import type { SessionHistoryReader } from './conversation/session-history.js';
import type { NativeHistoryWatcher } from './conversation/native-history-watcher.js';
import type { MetricsService } from './metrics/metrics-service.js';
import type { UsageScanner } from './usage/usage-scan.js';
import type { AgentManager } from './agents/agent-manager.js';
import type { SessionHolds } from './agents/session-holds.js';
import type { SessionTitles } from './agents/session-titles.js';
import type { ProjectRegistry } from './projects/project-registry.js';
import type { BrowseService } from './workspace/browse-service.js';
import type { PushService } from './push/push-service.js';
import type { BridgeUpdater } from './self-update.js';
import type { Logger } from './logger.js';
import type { SyncLedger } from './sync/sync-ledger.js';
import type { BridgeSettingsStore } from './settings/bridge-settings.js';
import type { PresenceRegistry } from './presence/presence-registry.js';
import type { BridgeHost, PairingCode, PairingPayload } from '@uxnan/shared';
import type { AgentInstalls } from './agents/agent-installs.js';
import type { AgentUpdates } from './agents/agent-updates.js';
import type { ViewStore } from './views/view-store.js';
import type { ThreadSearch } from './conversation/thread-search.js';
import type { CheckpointService } from './workspace/checkpoint-service.js';
import type { TurnCheckpoints } from './agents/turn-checkpoints.js';
import type { LimitContinuations } from './agents/limit-continuations.js';

export interface BridgeContext {
  readonly version: string;
  readonly startedAt: number;
  /**
   * Identifies this run of the bridge (new on every start). Outbound `seq`
   * numbers only mean something within one run, so every client's catch-up
   * names it: the phone's `ready.bridgeInstanceId`, the local channel's
   * `hello.instanceId`.
   */
  readonly instanceId: string;
  readonly config: DaemonConfig;
  readonly state: DaemonState;
  readonly deviceState: SecureDeviceState;
  readonly sessions: SessionState;
  /** Live encrypted sinks for connected phones (bridge → phone notifications). */
  readonly sessionRegistry: SessionRegistry;
  /** Persisted trusted phones (Ed25519 identity + metadata, no secrets). */
  readonly trustStore: TrustStore;
  /** Persistent conversation store. */
  readonly threadStore: ThreadStore;
  /** What was said in every conversation, searched from their digests (`thread/search`). */
  readonly threadSearch: ThreadSearch;
  /** Bridge-owned profile metrics (survivable stats + tamper-proof backup). */
  readonly metrics: MetricsService;
  /** What the agent CLIs on this PC spent, from their own transcripts (`usage/summary`). */
  readonly usage: UsageScanner;
  /** Reads agent on-disk session logs as a `turn/list` fallback (§5.8.8). */
  readonly sessionHistory: SessionHistoryReader;
  /**
   * Merges agent transcripts into the store and announces it
   * (`stream/history/changed`): before `turn/list` pages a thread, and on its
   * own for the threads clients are reading (§5.8.8).
   */
  readonly historyWatcher: NativeHistoryWatcher;
  /** Agent turn orchestration. */
  readonly agentManager: AgentManager;
  /** Prepared pages shown by agents (`view/read`). */
  readonly viewStore: ViewStore;
  /** Which agent sessions a desktop terminal holds right now (§5.8.19). */
  readonly sessionHolds: SessionHolds;
  /** The names given to the agents' own sessions that had none (§5.8.19). */
  readonly sessionTitles: SessionTitles;
  /** Which agent CLIs are installed, kept true while the bridge runs. */
  readonly agentInstalls: AgentInstalls;
  /** The agents' versions and updates (`agent/update`). */
  readonly agentUpdates: AgentUpdates;
  /** The registry of projects every client mirrors (§5.8.17). */
  readonly projects: ProjectRegistry;
  /** The global sync revision counter behind `sync/changes`. */
  readonly ledger: SyncLedger;
  /** Settings shared with every client (the start folder). */
  readonly settings: BridgeSettingsStore;
  /** Who is connected right now. */
  readonly presence: PresenceRegistry;
  /** What started this bridge and on which machine. */
  readonly host: BridgeHost;
  /** Root-confined directory browsing for plug-and-play project selection. */
  readonly browse: BrowseService;
  /** Working-tree snapshots (`workspace/checkpoint`…), one instance for the whole bridge. */
  readonly checkpoints: CheckpointService;
  /** What each turn changed, and putting it back (`turn/changes`, `turn/undoChanges`). */
  readonly turnCheckpoints: TurnCheckpoints;
  /** "Continue when it resets" after a turn's usage limit (`turn/scheduleContinue`). */
  readonly limitContinuations: LimitContinuations;
  /** Push-notification coordination (token registration + turn-end delivery). */
  readonly pushService: PushService;
  readonly logger: Logger;
  /** Whether at least one relay connection is currently serving a phone. */
  relayConnected(): boolean;
  /** The user's own relay — the one owner of setting it up and reaching it (`relay/*`). */
  relay(): RelayService;
  /** Shared links — the one owner of publishing and revoking them (`share/*`). */
  readonly shares: ShareService;
  /** Whether the loopback local control channel (§5.8.15) is listening. */
  localControlActive(): boolean;
  /**
   * The bridge's own update (`self-update.ts`): what `bridge/status` reports as
   * `update`, and what `bridge/update` runs.
   */
  readonly updater: BridgeUpdater;
  /**
   * The pairing payload THIS process serves — its LAN hosts, relay and
   * persisted session — with the pairing window armed, exactly what the QR
   * `start` prints. What a client that asks for a QR must get (Uxnan Desktop's
   * "Pair a phone"): a payload built elsewhere would lack the hosts and the
   * session, and an unarmed window refuses the handshake.
   */
  pairingPayload(): PairingPayload;
  /**
   * THIS process's manual-pairing code (the one its `/pair/resolve` accepts),
   * with the pairing window armed — what `uxnan-bridge code` prints.
   */
  pairingCode(): PairingCode;
  /** Injected clock (epoch ms) for testability. */
  now(): number;
}
