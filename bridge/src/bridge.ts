/**
 * Bridge daemon orchestration: wires daemon state, identity, config, the
 * JSON-RPC router and handlers, the agent runtimes (OpenCode/Claude/Codex/pi/
 * Antigravity/Zero/Grok + echo),
 * the per-device outbound catch-up log, and
 * the live E2EE transport (relay + direct LAN).
 *
 * Source: architecture/02a-system-architecture.md §5.8.2 (bridge entrypoint).
 */
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  BRIDGE_MCP_SERVER_NAME,
  LOCAL_CONTROL_FILE,
  directRoute,
  StreamNotification,
  CONTINUE_AFTER_LIMIT_TEXT,
  isDesktopClientId,
  localReceiverId,
  makeNotification,
  type AgentsUpdatedParams,
  type BridgeUpdatedParams,
  type RelayUpdatedNotification,
  type ShareChangedParams,
  type LocatedAgent,
  type BridgeStatus,
  type PairingPayload,
  type DevicesUpdatedParams,
  type PresenceUpdatedParams,
  type ProjectRemovedParams,
  type ProjectUpdatedParams,
  type SettingsUpdatedParams,
  type AgentSessionHeldParams,
  type AgentSessionHandoffRequestedParams,
  type HistoryChangedParams,
  type ThreadDeletedParams,
  type ThreadUpdatedParams,
  type TurnUpdatedParams,
} from '@uxnan/shared';
import type { BridgeContext } from './bridge-context.js';
import { HandlerRouter } from './handler-router.js';
import { registerAllHandlers } from './handlers/index.js';
import { VIEW_BOOTSTRAP } from './views/view-bootstrap.js';
import { VIEW_SERVER_INSTRUCTIONS, startViewMcpServer } from './views/mcp-server.js';
import { desktopRenderer } from './views/view-check.js';
import { ViewStore } from './views/view-store.js';
import { DaemonState, DAEMON_FILES } from './daemon-state.js';
import { LockFile } from './lock-file.js';
import { SecureDeviceState } from './secure-device-state.js';
import { InMemorySecretStore, type SecretStore } from './secret-store.js';
import { createDefaultSecretStore } from './keyring-secret-store.js';
import { SealedFileSecretStore } from './sealed-file-secret-store.js';
import { SessionState } from './session-state.js';
import { buildBridgeStatus } from './bridge-status.js';
import { generatePairingPayload } from './qr.js';
import { PAIRING_WINDOW_MS, PairingCodeService } from './pairing/pairing-code-service.js';
import { createFileLogger, type LogLevel } from './logger.js';
import { BRIDGE_VERSION } from './version.js';
import { cachedUpdateStatus, fetchLatestPublishedVersion } from './update-check.js';
import {
  BridgeUpdater,
  resolveUpdateLayout,
  spawnUpdateHelper,
  DAEMON_UPDATE_CHECK_MS,
} from './self-update.js';
import { FileTrustStore, type TrustStore } from './transport/trust-store.js';
import { handleSecureConnection } from './transport/session-handler.js';
import { RelayService } from './relay/relay-service.js';
import { ShareService } from './shares/share-service.js';
import type { FetchLike } from './relay/cloudflare.js';
import { bundledRelayVersion, readRelayBundle } from './relay/relay-bundle.js';
import { startLanServer, type LanServerHandle } from './transport/lan-server.js';
import {
  startLocalControlServer,
  type LocalControlServerHandle,
} from './transport/local-control-server.js';
import {
  buildDiscovery,
  mintLocalControlToken,
  removeDiscoveryFile,
  writeDiscoveryFile,
} from './local-control-discovery.js';
import { localHostPorts } from './transport/local-hosts.js';
import { NetworkWatcher } from './transport/network-watcher.js';
import { MdnsAdvertiser } from './transport/mdns-advertiser.js';
import { SessionRegistry } from './transport/session-registry.js';
import { ThreadStore, UNDECIDED_OPEN_IDLE_MS } from './conversation/thread-store.js';
import { ThreadSearch } from './conversation/thread-search.js';
import { UsageScanner } from './usage/usage-scan.js';
import { MetricsService } from './metrics/metrics-service.js';
import { MetricsStore } from './metrics/metrics-store.js';
import { AgentManager } from './agents/agent-manager.js';
import { KeepAwake, type KeepAwakeSpawner } from './power/keep-awake.js';
import { TurnCheckpoints } from './agents/turn-checkpoints.js';
import { LimitContinuations } from './agents/limit-continuations.js';
import { turnRuntimeOptions } from './handlers/turn-runtime.js';
import { CheckpointService } from './workspace/checkpoint-service.js';
import { SessionHolds } from './agents/session-holds.js';
import { SessionTitles } from './agents/session-titles.js';
import { EchoAgentAdapter } from './adapters/echo-agent-adapter.js';
import { OpenCodeAdapter } from './adapters/opencode-adapter.js';
import { ClaudeCodeAdapter } from './adapters/claude-adapter.js';
import { CodexAdapter } from './adapters/codex-adapter.js';
import { PiAdapter } from './adapters/pi-adapter.js';
import { AntigravityAdapter } from './adapters/antigravity-adapter.js';
import { ZeroAdapter } from './adapters/zero-adapter.js';
import { GrokAdapter } from './adapters/grok-adapter.js';
import { ProjectRegistry } from './projects/project-registry.js';
import { AgentInstalls } from './agents/agent-installs.js';
import {
  AGENT_INSTALL_CHECK_MS,
  AGENT_UPDATE_CHECK_MS,
  AgentUpdates,
} from './agents/agent-updates.js';
import { ensureGlobalEntry, type GlobalEntryAgent } from './agents/global-mcp-entry.js';
import { SyncLedger } from './sync/sync-ledger.js';
import { BridgeSettingsStore } from './settings/bridge-settings.js';
import { PresenceRegistry } from './presence/presence-registry.js';
import { bridgeHost } from './presence/host-info.js';
import { installKind } from './install-kind.js';

import { BrowseService } from './workspace/browse-service.js';
import { PushService, type PushLabels } from './push/push-service.js';
import { PushGatewayClient, resolvePushGatewayUrl } from './push/push-gateway-client.js';
import { SessionHistoryReader } from './conversation/session-history.js';
import { NativeHistoryWatcher } from './conversation/native-history-watcher.js';
import { ChildLedger } from './adapters/child-ledger.js';
import { reapOrphanedChildren, type ReapDeps } from './adapters/orphan-reaper.js';
import { recordChildrenIn } from './adapters/spawn.js';

export interface StartBridgeOptions {
  /** Override the daemon state directory (defaults to `~/.uxnan`). */
  baseDir?: string;
  /**
   * Inject a secret store. Without one — and without [useKeychain] — the
   * bridge's identity lives in memory, so a bridge started from code (a test,
   * a scratch run against an emulator) never reads or writes the OS keychain.
   */
  secretStore?: SecretStore;
  /**
   * Keep the bridge's identity (and the metrics seal key) in the OS keychain,
   * where it survives restarts. Only the long-running daemon and the CLI's
   * own commands (`uxnan-bridge start`, `qr`) set it: a bridge started any
   * other way that read the keychain came up as the user's real bridge — same
   * device id, same private key — and every phone paired with it trusted the
   * real identity.
   */
  useKeychain?: boolean;
  /**
   * Keep the secrets in `~/.uxnan/secrets.sealed`, sealed with this 32-byte
   * key, instead of the OS keychain — for a host whose only keyring is the
   * kernel's, which a reboot clears. The key is handed in at every start and
   * never stored by the bridge; with [useKeychain] the first open copies what
   * the keychain held, so the identity is kept.
   */
  secretKey?: Buffer;
  logLevel?: LogLevel;
  /** Inject a clock (epoch ms) for testability. */
  now?: () => number;
  /**
   * Keep the `uxnan-browser` entry in Zero's and Antigravity's global MCP
   * config (agents/global-mcp-entry.ts). Only the long-running daemon
   * (`uxnan-bridge start`) sets it — never a short-lived command or a test,
   * which must not touch the user's agent configs.
   */
  manageGlobalEntries?: boolean;
  /**
   * Record every agent process this bridge starts in `agent-processes.json`,
   * and first end the ones a previous bridge killed hard left running
   * (adapters/child-ledger.ts, adapters/orphan-reaper.ts). Only the
   * long-running daemon sets it, after it holds the single-instance lock —
   * never a short-lived command (it would overwrite the daemon's record) or a
   * test.
   */
  recordChildProcesses?: boolean;
  /**
   * Keep the machine from idle-sleeping while a turn runs (power/keep-awake.ts),
   * unless the shared setting `keepAwakeWhileWorking` is off. Only the long-running
   * daemon sets it: a test or a short command never holds the machine awake.
   */
  keepAwake?: boolean;
  /**
   * Keep the agent CLIs' versions current: notice one that changed on disk and
   * look for newer releases (agents/agent-updates.ts). Only the long-running
   * daemon sets it: a test or a short command never runs the user's CLIs or
   * asks a registry.
   */
  checkAgentUpdates?: boolean;
  /** Starts the keep-awake helper (tests: a recorder, never a real inhibitor). */
  keepAwakeSpawn?: KeepAwakeSpawner;
  /** Process inspection / signalling for the reap (tests). */
  reapDeps?: ReapDeps;
  /** The relay's Cloudflare and `/v1/version` HTTP (tests: a fake of the API). */
  relayFetch?: FetchLike;
  /** `false` never opens the relay's control socket (tests that fake Cloudflare). */
  relayConnect?: boolean;
  /** Close a phone connection after this long without a frame (tests). */
  sessionIdleTimeoutMs?: number;
  /** Isolated view storage for tests. Defaults to `<baseDir>/views`. */
  viewDirectory?: string;
}

export interface Bridge {
  readonly context: BridgeContext;
  readonly router: HandlerRouter;
  readonly trustStore: TrustStore;
  status(): BridgeStatus;
  generatePairingQr(): PairingPayload;
  /**
   * The same payload WITHOUT opening the pairing window — its addresses and
   * relay session, for a bridge that starts as a service and pairs only when
   * asked (`uxnan-bridge qr`, Uxnan Desktop).
   */
  pairingInfo(): PairingPayload;
  /** The current manual-pairing code to show on the PC (rotates on expiry). */
  currentPairingCode(): string;
  /**
   * Connect to the user's relay when one is set up and enabled, and follow it
   * from then on (set up, rotated, switched off — `relay/*`). Idempotent.
   */
  startRelay(): Promise<void>;
  /**
   * Start the bridge's HTTP endpoint — the phones' direct WebSocket and
   * manual-code pairing — and resolve with the bound port. With `lanEnabled` it
   * listens on every interface and is published (mDNS, the QR's hosts);
   * without, it listens on `127.0.0.1` only, on a port of the OS's choosing, so
   * pairing from this machine still works and nothing is exposed.
   * Idempotent.
   */
  startLan(): Promise<{ port: number }>;
  /**
   * Start the loopback-only local control channel (architecture/02a §5.8.15)
   * and publish its address + a fresh token in `~/.uxnan/local-control.json`.
   * Resolves with the bound port. Idempotent.
   */
  startLocalControl(): Promise<{ port: number }>;
  /**
   * Push a JSON-RPC notification to a connected phone. Returns `true` if it was
   * sent live, `false` if the device is offline and it was buffered.
   */
  notify(deviceId: string, method: string, params?: unknown): boolean;
  stop(): Promise<void>;
}

/** `opencode ×2, pi` — names and counts only, never a command line. */
function summarizeLabels(labels: string[]): string {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts].map(([label, n]) => (n > 1 ? `${label} ×${n}` : label)).join(', ');
}

export async function startBridge(options: StartBridgeOptions = {}): Promise<Bridge> {
  const now = options.now ?? (() => Date.now());
  const state = new DaemonState(options.baseDir);
  const logger = createFileLogger({
    scope: 'bridge',
    minLevel: options.logLevel ?? 'info',
    logDir: state.logsDir,
  });
  const config = await state.initConfig();

  // Before anything can start an agent: end what a killed bridge left behind,
  // then record what this one starts.
  let childLedger: ChildLedger | undefined;
  if (options.recordChildProcesses === true) {
    const reap = await reapOrphanedChildren(state, options.reapDeps);
    if (reap.reaped.length > 0) {
      logger.info(
        `ended ${reap.reaped.length} agent process(es) a previous bridge left running: ${summarizeLabels(reap.reaped)}`,
      );
    }
    if (reap.skipped > 0) {
      logger.info(
        `left ${reap.skipped} recorded process(es) running: not orphaned, or no longer the recorded command`,
      );
    }
    childLedger = new ChildLedger(state, {
      now,
      onError: (err) => logger.warn(`could not record agent processes: ${String(err)}`),
    });
    await childLedger.reset();
    recordChildrenIn(childLedger);
  }

  // Persist the pairing sessionId so it is STABLE across bridge restarts. The
  // relay pairs phone↔bridge by sessionId; if we regenerated it every start,
  // the phone's trusted-reconnect (which reuses the stored sessionId) would no
  // longer find the bridge on the relay and would require re-scanning the QR.
  const persistedPairing = await state.readJson<{ sessionId: string }>(DAEMON_FILES.pairing);
  let pairingSessionId = persistedPairing?.sessionId;
  if (!pairingSessionId) {
    pairingSessionId = randomUUID();
    await state.writeJson(DAEMON_FILES.pairing, { sessionId: pairingSessionId });
  }

  const secretStore =
    options.secretStore ??
    (options.secretKey
      ? await SealedFileSecretStore.open(
          state.pathFor(DAEMON_FILES.sealedSecrets),
          options.secretKey,
          options.useKeychain === true ? await createDefaultSecretStore(logger) : undefined,
        )
      : options.useKeychain === true
        ? await createDefaultSecretStore(logger)
        : new InMemorySecretStore());
  const deviceState = new SecureDeviceState(secretStore);
  await deviceState.loadOrCreate();

  // One revision counter for every change clients mirror (§5.8.17).
  const ledger = await SyncLedger.load(state);
  const presence = new PresenceRegistry();
  // How this bridge was installed decides who updates it (§5.8.18): read once
  // from where its own CLI sits.
  const cliPath = fileURLToPath(new URL('./cli.js', import.meta.url));
  const install = installKind(cliPath, { platform: process.platform });
  const host = bridgeHost(install);
  const sessions = new SessionState(presence);
  const sessionRegistry = new SessionRegistry();
  const trustStore = new FileTrustStore(state);
  const metricsStore = new MetricsStore(state);
  const threadStore = new ThreadStore(state, metricsStore, ledger, { now });
  // Bridge-owned profile metrics: every conversation, turn, token report,
  // session and Git action is retained in a durable ledger and sealed into the
  // tamper-proof backup file. The phone reads these over `metrics/*`.
  const metrics = new MetricsService({
    state,
    secretStore,
    threadStore,
    store: metricsStore,
    deviceId: deviceState.identity.macDeviceId,
    now,
  });
  const usage = new UsageScanner({ state, now, logger });
  // Close crash-leftover sessions and migrate existing thread history before
  // accepting connections. Failure is non-fatal because each read/export also
  // retries the idempotent backfill.
  await metrics
    .initialize()
    .catch((err: unknown) => logger.warn(`failed to initialize metrics ledger: ${String(err)}`));
  // The message queue is live AgentManager state and does not survive a restart
  // (neither does the turn it was waiting behind). Close out any turn left
  // `queued` on disk so it reads as cancelled — visibly never sent — instead of
  // sitting in the thread forever waiting for a queue that no longer exists.
  await threadStore
    .cancelOrphanedQueuedTurns(now())
    .then((count) => {
      if (count > 0) logger.info(`cancelled ${count} queued turn(s) left by a previous run`);
    })
    .catch((err: unknown) => logger.warn(`failed to close orphaned queued turns: ${String(err)}`));
  // Conversations stored before they could be closed were all "open": the
  // ones that have not moved for a day leave the lists once (a desktop tab
  // that shows one, or any later decision, keeps or brings it back).
  await threadStore
    .closeIdleUndecidedThreads(now(), UNDECIDED_OPEN_IDLE_MS)
    .then((count) => {
      if (count > 0)
        logger.info(`closed ${count} conversation(s) idle since before closing existed`);
    })
    .catch((err: unknown) => logger.warn(`failed to close idle conversations: ${String(err)}`));
  // A conversation's carried-over context that went with a turn this process
  // never saw end cannot be proven read: the next message carries it again.
  await threadStore
    .recoverInterruptedTransfers()
    .catch((err: unknown) => logger.warn(`failed to recover transfers: ${String(err)}`));
  // Assigned once the context and router exist (below); read lazily by the
  // pairing payload and the context.
  let relayService: RelayService | undefined;
  // Single source of the pairing payload — shared by the QR and the manual-code
  // resolve endpoint, so both hand out identical pairing data.
  const buildPairingPayload = (): PairingPayload =>
    generatePairingPayload({
      ...(relayService?.pairingRelay() ? { relay: relayService.pairingRelay() } : {}),
      ...(settings.get().hosts.length > 0 ? { hosts: settings.get().hosts } : {}),
      macDeviceId: deviceState.identity.macDeviceId,
      macIdentityPublicKey: deviceState.identity.macIdentityPublicKey,
      // The phone files the PC under the name every client uses for it.
      displayName: settings.get().name,
      now: now(),
      sessionId: pairingSessionId,
    });
  const pairingCodeService = new PairingCodeService({
    buildPayload: buildPairingPayload,
    now,
    // Persist the code so the running daemon (which serves `/pair/resolve`) and a
    // separate `qr` command — or an autostarted, console-less daemon — agree on it.
    statePath: state.pathFor(DAEMON_FILES.pairingCode),
  });
  // Opening the pairing window also lets the relay admit one new phone with a
  // fresh ticket, so pairing works when the phone is not on this network.
  const armPairing = (): void => {
    pairingCodeService.arm();
    relayService?.openPairing();
  };
  const settings = new BridgeSettingsStore({
    state,
    ledger,
    config,
    hosts: config.lanEnabled ? localHostPorts(config.lanPort) : [],
  });
  await settings.load();
  const projects = new ProjectRegistry({
    state,
    ledger,
    configRoots: config.workspaceRoots,
    projectAgents: config.projectAgents,
    now,
  });
  const firstRegistry = await projects.load();
  await seedProjects(projects, threadStore, firstRegistry).catch((err: unknown) =>
    logger.warn(`failed to link conversations to projects: ${String(err)}`),
  );
  // Browsing starts at the shared start folder (`home`) — never at whatever
  // directory `start` happened to run in — plus any configured roots.
  const browseRootsFor = (home: string): string[] => [
    home,
    ...config.browseRoots,
    ...config.workspaceRoots,
  ];
  const browse = new BrowseService(browseRootsFor(settings.get().home));
  settings.onChange(({ settings: next }) => browse.setRoots(browseRootsFor(next.home)));
  // Background push: sealed for each phone's push key and handed to the push
  // gateway (architecture/02a §5.10.2), on whatever transport the phone paired.
  // No gateway configured → registrations are kept and nothing is sent.
  const pushGatewayUrl = resolvePushGatewayUrl(config.pushGatewayUrl);
  if (!pushGatewayUrl) logger.info('push: no push gateway configured — background push is off');
  const pushService = new PushService({
    config,
    logger,
    state,
    ...(pushGatewayUrl
      ? {
          gateway: new PushGatewayClient({
            url: pushGatewayUrl,
            signer: {
              publicKeyHex: deviceState.identity.macIdentityPublicKey,
              sign: (message) => deviceState.sign(message),
            },
          }),
        }
      : {}),
    describe: (threadId) => describeThreadForPush(threadId),
  });
  // Restore persisted push registrations so background push survives a restart.
  await pushService.load();
  const viewStore = new ViewStore({
    directory: options.viewDirectory ?? join(state.baseDir, 'views'),
    bootstrap: VIEW_BOOTSTRAP,
    now,
  });
  // Shared links (architecture/02a §5.10.4): sealed here, stored on the
  // user's own relay Worker. Loaded now (no network); whether the relay
  // serves them is learned once the relay starts.
  const shares = new ShareService({
    state,
    secrets: secretStore,
    settings,
    views: viewStore,
    bootstrap: VIEW_BOOTSTRAP,
    signer: {
      publicKeyHex: deviceState.identity.macIdentityPublicKey,
      sign: (message) => deviceState.sign(message),
    },
    logger,
    now,
    onChange: (list) =>
      sessionRegistry.broadcast(
        makeNotification(StreamNotification.ShareChanged, list satisfies ShareChangedParams),
      ),
    ...(options.relayFetch ? { fetch: options.relayFetch } : {}),
  });
  await shares.load();
  // `view_check` draws a page on an attached desktop (its `view_render`); the
  // manager is created just below and read only when a check runs.
  const viewMcp = await startViewMcpServer({
    store: viewStore,
    renderer: desktopRenderer(() => agentManager.desktopMcpServer()),
    shares: {
      allowed: () => settings.get().agentSharing,
      publish: (params) => shares.publishForAgent(params),
    },
  });
  // While any turn runs, the machine may not idle-sleep under it.
  const keepAwake = new KeepAwake({
    logger,
    enabled: options.keepAwake === true && settings.get().keepAwakeWhileWorking,
    ...(options.keepAwakeSpawn !== undefined ? { spawn: options.keepAwakeSpawn } : {}),
  });
  // The shared setting, followed live: any client (or the CLI) turns it off or on.
  settings.onChange(({ settings: next }) =>
    keepAwake.setEnabled(options.keepAwake === true && next.keepAwakeWhileWorking),
  );
  // Working-tree snapshots: one service (it serializes `checkpoints.json`),
  // and the turn checkpoints the manager takes around every turn it drives.
  const checkpoints = new CheckpointService(
    state,
    { maxTurnsPerFolder: config.checkpointMaxTurnsPerFolder, ttlDays: config.checkpointTtlDays },
    { now },
  );
  // What aged out while the bridge was stopped goes soon after it starts.
  checkpoints.schedulePrune();
  const turnCheckpoints = new TurnCheckpoints({ checkpoints, store: threadStore, now, logger });
  const agentManager = new AgentManager({
    turnCheckpoints,
    store: threadStore,
    notify: (message) => sessionRegistry.broadcast(message),
    now,
    logger,
    defaultAgent: config.defaultAgent,
    // One owner for the mode new agent work starts in: the shared setting.
    accessMode: () => settings.get().accessMode,
    mcpServers: [
      {
        name: BRIDGE_MCP_SERVER_NAME,
        url: viewMcp.url,
        token: viewMcp.token,
        instructions: VIEW_SERVER_INSTRUCTIONS,
      },
    ],
    viewStore,
    onTurnEnd: (info) => pushService.onTurnEnd(info),
    // An agent waiting on the person is worth a push: it stays blocked until
    // someone answers, however long that takes.
    onInputRequested: (info) => pushService.onInputRequested(info),
    // Settled anywhere: a "needs you" push the phone already shows is taken back.
    onInputResolved: (info) => pushService.onInputResolved(info),
    onActiveTurnsChange: (activeTurns) => keepAwake.update(activeTurns),
  });
  // Every change clients mirror is announced from the store that made it, with
  // its sync revision — the one place these notifications come from (§5.8.17).
  const broadcast = (method: string, params: unknown): void =>
    sessionRegistry.broadcast(makeNotification(method, params));
  // Which agent sessions a desktop terminal holds (§5.8.19). Live only: every
  // client follows the change, and a hand-off request goes to the holder alone.
  const sessionHolds = new SessionHolds({
    now,
    holderName: () => settings.get().name,
    onChange: (key, hold) =>
      broadcast(StreamNotification.AgentSessionHeld, {
        ...key,
        ...(hold !== undefined ? { hold } : {}),
      } satisfies AgentSessionHeldParams),
    askHolder: (clientId, request) =>
      sessionRegistry.notify(
        localReceiverId(clientId),
        makeNotification(StreamNotification.AgentSessionHandoffRequested, {
          ...request,
        } satisfies AgentSessionHandoffRequestedParams),
      ),
  });
  threadStore.onChange((change) => {
    if (change.type === 'deleted') {
      broadcast(StreamNotification.ThreadDeleted, {
        threadId: change.threadId,
        rev: change.rev,
      } satisfies ThreadDeletedParams);
      return;
    }
    if (change.type === 'turn') {
      const { type: _type, ...params } = change;
      broadcast(StreamNotification.TurnUpdated, params satisfies TurnUpdatedParams);
      return;
    }
    const activeTurnId = agentManager.activeTurnId(change.thread.id);
    broadcast(StreamNotification.ThreadUpdated, {
      thread: activeTurnId !== undefined ? { ...change.thread, activeTurnId } : change.thread,
    } satisfies ThreadUpdatedParams);
  });
  projects.onChange((change) => {
    if (change.type === 'removed') {
      broadcast(StreamNotification.ProjectRemoved, {
        projectId: change.projectId,
        rev: change.rev,
      } satisfies ProjectRemovedParams);
    } else {
      broadcast(StreamNotification.ProjectUpdated, {
        project: change.project,
      } satisfies ProjectUpdatedParams);
    }
  });
  settings.onChange((change) =>
    broadcast(StreamNotification.SettingsUpdated, change satisfies SettingsUpdatedParams),
  );
  // A phone named anywhere is named everywhere: every client hears the list,
  // and a connected phone shows under its new name at once.
  trustStore.onChange((devices) => {
    broadcast(StreamNotification.DevicesUpdated, { devices } satisfies DevicesUpdatedParams);
    for (const device of devices) sessions.rename(device.deviceId, device.displayName);
  });
  // The desktop goes by the PC's shared name.
  settings.onChange(({ settings: next }) => presence.rename('desktop', next.name));
  presence.onChange((clients) =>
    broadcast(StreamNotification.PresenceUpdated, { clients } satisfies PresenceUpdatedParams),
  );
  // A client that just connected is about to ask what it can run: re-check
  // what is installed first (bounded by the refresh TTL).
  presence.onChange(() => agentInstalls.refresh());
  // Echo: built-in reference agent (no external CLI), useful for development.
  agentManager.register(new EchoAgentAdapter(), { displayName: 'Echo (dev)' });
  // OpenCode: real agent driven over a local `opencode serve` (HTTP + SSE),
  // OpenCode 1 or 2 — the adapter reads the installed version and speaks its
  // protocol (`opencode-v1.ts` / `opencode-v2.ts`); approvals and questions go
  // through the bridge's shared round-trips below.
  // Every CLI agent is found with the rule shared with Uxnan Desktop and
  // re-checked while the bridge runs (`AgentInstalls`), so one installed later
  // appears without a restart.
  // The labels a sealed push carries: the conversation, its agent, its project.
  const describeThreadForPush = async (threadId: string): Promise<PushLabels> => {
    const thread = await threadStore.getThread(threadId);
    const agent = thread.agentId
      ? (agentManager.listAgents().find((a) => a.agentId === thread.agentId)?.displayName ??
        thread.agentId)
      : undefined;
    const project = projects.get(thread.projectId)?.name;
    return {
      title: thread.title,
      ...(agent ? { agent } : {}),
      ...(project ? { project } : {}),
    };
  };
  const agentInstalls = new AgentInstalls(agentManager, { now });
  const announceAgents = (): void =>
    broadcast(StreamNotification.AgentsUpdated, {
      agents: agentManager.listAgents(),
    } satisfies AgentsUpdatedParams);
  const agentUpdates = new AgentUpdates({
    installs: agentInstalls,
    manager: agentManager,
    onChange: announceAgents,
  });
  agentInstalls.onChange(() => {
    announceAgents();
    if (options.checkAgentUpdates) void agentUpdates.rescan();
  });
  const openCodeSettings = config.agents.opencode ?? {};
  // Swapped when OpenCode is installed while the bridge runs; the history
  // reader below always asks the current one.
  let openCodeAdapter: OpenCodeAdapter | undefined;
  agentInstalls.register({
    agentId: 'opencode',
    displayName: 'OpenCode',
    ...(openCodeSettings.binaryPath ? { configuredPath: openCodeSettings.binaryPath } : {}),
    ...(openCodeSettings.model !== undefined ? { defaultModel: openCodeSettings.model } : {}),
    create: (located) =>
      (openCodeAdapter = new OpenCodeAdapter({
        binaryPath: located.binaryPath,
        // Route OpenCode's permission requests to the bridge's shared approval
        // round-trip (the same one every agent's approvals use).
        onApprovalRequest: (threadId, info, signal) =>
          agentManager.requestApproval(threadId, info, signal),
        // Route OpenCode's questions (the agent's multiple-choice tool; a form on
        // OpenCode 2) to the phone's question card and back.
        onQuestionRequest: (threadId, questions, signal) =>
          agentManager.requestQuestion(threadId, questions, signal),
        ...(openCodeSettings.model !== undefined ? { defaultModel: openCodeSettings.model } : {}),
      })),
  });
  // Claude Code: real agent driven via `claude -p --output-format stream-json` (see FOR-DEV.md).
  const claudeSettings = config.agents['claude-code'] ?? {};
  // Bridges before Claude's asks moved onto its stream-json channel wrote a
  // `PreToolUse` approval hook script here; nothing runs it any more.
  void rm(state.pathFor(join('hooks', 'claude-approval-hook.cjs')), { force: true }).catch(
    () => undefined,
  );
  // Normalize the configured extra models (bare id strings or {id,...} specs)
  // into the adapter's spec shape; they appear in the picker alongside the
  // auto-updating fable/opus/sonnet/haiku aliases. See docs/agents.md.
  const claudePinnedModels = (claudeSettings.models ?? []).map((m) =>
    typeof m === 'string' ? { id: m } : m,
  );
  agentInstalls.register({
    agentId: 'claude-code',
    displayName: 'Claude Code',
    ...(claudeSettings.binaryPath ? { configuredPath: claudeSettings.binaryPath } : {}),
    ...(claudeSettings.model !== undefined ? { defaultModel: claudeSettings.model } : {}),
    create: (located) =>
      new ClaudeCodeAdapter({
        binaryPath: located.binaryPath,
        prependArgs: located.prependArgs,
        // Claude's own asks (a tool it wants to run, `AskUserQuestion`, a plan to
        // leave plan mode) go to the phone through the same round-trips as OpenCode.
        onApprovalRequest: (threadId, info, signal) =>
          agentManager.requestApproval(threadId, info, signal),
        onQuestionRequest: (threadId, questions, signal) =>
          agentManager.requestQuestion(threadId, questions, signal),
        ...(claudeSettings.model !== undefined ? { defaultModel: claudeSettings.model } : {}),
        ...(claudePinnedModels.length > 0 ? { pinnedModels: claudePinnedModels } : {}),
      }),
  });
  // Codex: real agent driven via the `codex app-server` turn protocol
  // (the bridge speaks JSON-RPC over the child's stdio; approvals go through
  // the bridge's `requestApproval` flow — see `codex-approval.ts`).
  const codexSettings = config.agents['codex'] ?? {};
  agentInstalls.register({
    agentId: 'codex',
    displayName: 'Codex',
    ...(codexSettings.binaryPath ? { configuredPath: codexSettings.binaryPath } : {}),
    ...(codexSettings.model !== undefined ? { defaultModel: codexSettings.model } : {}),
    create: (located) =>
      new CodexAdapter({
        binaryPath: located.binaryPath,
        prependArgs: located.prependArgs,
        // Route app-server approval elicitations to the bridge's shared
        // approval round-trip (the same one every agent's approvals use).
        onApprovalRequest: (threadId, info, signal) =>
          agentManager.requestApproval(threadId, info, signal),
        // `requestUserInput` questions go to the question card.
        onQuestionRequest: (threadId, questions, signal) =>
          agentManager.requestQuestion(threadId, questions, signal),
        ...(codexSettings.model !== undefined ? { defaultModel: codexSettings.model } : {}),
      }),
  });
  // pi: real agent driven via persistent `pi --mode rpc` sessions (see FOR-DEV.md).
  const piSettings = config.agents['pi-agent'] ?? {};
  agentInstalls.register({
    agentId: 'pi-agent',
    displayName: 'pi',
    ...(piSettings.binaryPath ? { configuredPath: piSettings.binaryPath } : {}),
    ...(piSettings.model !== undefined ? { defaultModel: piSettings.model } : {}),
    create: (located) =>
      new PiAdapter({
        binaryPath: located.binaryPath,
        prependArgs: located.prependArgs,
        ...(piSettings.model !== undefined ? { defaultModel: piSettings.model } : {}),
      }),
  });
  // Antigravity: real Google agent driven via `agy … -p`; models are discovered
  // from the CLI and may belong to the Gemini family. See FOR-DEV.md.
  const antigravitySettings = config.agents['antigravity-cli'] ?? {};
  // Antigravity only reads MCP servers from its global config: keep the
  // secret-free `uxnan-browser` entry there (agents/global-mcp-entry.ts).
  const keepGlobalEntry = (agent: GlobalEntryAgent) => (located: LocatedAgent) => {
    if (options.manageGlobalEntries !== true) return;
    void ensureGlobalEntry(agent, located).then((outcome) => {
      if (outcome === 'added') logger.info(`registered uxnan-browser for ${agent}`);
      if (outcome === 'failed') logger.warn(`could not register uxnan-browser for ${agent}`);
    });
  };
  agentInstalls.register({
    agentId: 'antigravity-cli',
    displayName: 'Antigravity',
    whenAvailable: keepGlobalEntry('antigravity-cli'),
    ...(antigravitySettings.binaryPath ? { configuredPath: antigravitySettings.binaryPath } : {}),
    ...(antigravitySettings.model !== undefined ? { defaultModel: antigravitySettings.model } : {}),
    create: (located) =>
      new AntigravityAdapter({
        binaryPath: located.binaryPath,
        prependArgs: located.prependArgs,
        ...(antigravitySettings.model !== undefined
          ? { defaultModel: antigravitySettings.model }
          : {}),
      }),
  });
  // Zero: open-source Go agent driven over the Agent Client Protocol (`zero acp`
  // — two-way JSON-RPC over stdio; approvals go through the bridge's
  // `requestApproval` flow, mapped onto ACP `session/request_permission`).
  const zeroSettings = config.agents.zero ?? {};
  agentInstalls.register({
    agentId: 'zero',
    displayName: 'Zero',
    ...(zeroSettings.binaryPath ? { configuredPath: zeroSettings.binaryPath } : {}),
    ...(zeroSettings.model !== undefined ? { defaultModel: zeroSettings.model } : {}),
    create: (located) =>
      new ZeroAdapter({
        binaryPath: located.binaryPath,
        prependArgs: located.prependArgs,
        onApprovalRequest: (threadId, info, signal) =>
          agentManager.requestApproval(threadId, info, signal),
        ...(zeroSettings.model !== undefined ? { defaultModel: zeroSettings.model } : {}),
      }),
  });
  // Grok: xAI's coding CLI driven over the Agent Client Protocol (`grok agent
  // stdio` — two-way JSON-RPC over stdio; approvals go through the bridge's
  // `requestApproval` flow, mapped onto ACP `session/request_permission`).
  const grokSettings = config.agents.grok ?? {};
  agentInstalls.register({
    agentId: 'grok',
    displayName: 'Grok',
    ...(grokSettings.binaryPath ? { configuredPath: grokSettings.binaryPath } : {}),
    ...(grokSettings.model !== undefined ? { defaultModel: grokSettings.model } : {}),
    create: (located) =>
      new GrokAdapter({
        binaryPath: located.binaryPath,
        prependArgs: located.prependArgs,
        onApprovalRequest: (threadId, info, signal) =>
          agentManager.requestApproval(threadId, info, signal),
        // Its `ask_user_question` tool (an `_x.ai/` request) asks the person.
        onQuestionRequest: (threadId, questions, signal) =>
          agentManager.requestQuestion(threadId, questions, signal),
        ...(grokSettings.model !== undefined ? { defaultModel: grokSettings.model } : {}),
      }),
  });
  // Agent-owned history is merged so work written from another client attached
  // to the same native session converges back into Uxnan. OpenCode is read
  // through its own server's history API, normalized for the installed version
  // (current releases use SQLite); the other supported agents use their
  // documented local logs.
  const sessionHistory = new SessionHistoryReader({
    openCodeMessages: (sessionId, cwd) =>
      openCodeAdapter?.readSessionMessages(sessionId, cwd) ?? Promise.resolve([]),
  });
  // The names of the agents' own sessions that have none (§5.8.19): the same
  // naming errand as a conversation's, read from the session's own history.
  const sessionTitles = new SessionTitles({
    state,
    readTurns: (source, threadId) => sessionHistory.readTurns(source, threadId),
    generate: (agentId, options) => agentManager.generateSessionTitle(agentId, options),
    now,
    logger,
  });
  await sessionTitles.init();
  // The one owner of that merge (§5.8.8): before `turn/list` pages a thread,
  // and every few seconds for the threads a connected client is reading — a
  // change is announced, so no client polls for it.
  const historyWatcher = new NativeHistoryWatcher({
    threadStore,
    sessionHistory,
    activeTurnId: (threadId) => agentManager.activeTurnId(threadId),
    isConnected: (readerId) => sessionRegistry.isActive(readerId),
    announce: (params) =>
      broadcast(StreamNotification.HistoryChanged, params satisfies HistoryChangedParams),
    now,
  });
  const startedAt = now();
  // Identifies this run, so a client reconnecting after a restart — a phone or
  // a local one — knows the replay window it remembers is gone (planReplay).
  const instanceId = randomUUID();
  let localControl: LocalControlServerHandle | undefined;
  let localControlToken: string | undefined;

  // The bridge's own update (`self-update.ts`): seeded from the on-disk cache,
  // checked against the registry hourly, applied by `bridge/update`, and told
  // to every client with `stream/bridge/updated`.
  const updater = new BridgeUpdater(
    {
      state,
      version: BRIDGE_VERSION,
      launchedBy: host.launchedBy,
      installKind: install,
      layout: resolveUpdateLayout(cliPath, process.platform),
      activeTurns: () => agentManager.activeTurnCount() + agentUpdates.running,
      now,
      onChange: (update) =>
        broadcast(StreamNotification.BridgeUpdated, { update } satisfies BridgeUpdatedParams),
      fetchLatest: () => fetchLatestPublishedVersion(),
      handOver: (version) => {
        logger.info(`updating the bridge to ${version}: handing over to the helper`);
        const helper = spawnUpdateHelper({
          execPath: process.execPath,
          cliPath,
          pid: process.pid,
          version,
        });
        void (async () => {
          // The lock passes to the helper before this bridge stops, so no
          // other bridge can start on the package npm is about to replace —
          // an app that keeps the bridge running starts it the moment it goes.
          if (helper !== undefined) {
            await new LockFile(state.pathFor(DAEMON_FILES.lock))
              .transfer(helper)
              .catch(() => false);
          }
          // The daemon's own shutdown (`cmdStart`): a clean exit the service
          // manager leaves alone — the helper starts the service after npm.
          process.kill(process.pid, 'SIGTERM');
        })();
      },
    },
    (await cachedUpdateStatus(state, BRIDGE_VERSION)).latestVersion,
  );
  await updater.init();

  // "Continue when it resets" after a usage limit: the bridge holds the timer.
  // It sends the way `turn/send` does — the conversation's own agent, model,
  // folder and access mode (refused while a terminal holds the session).
  const limitContinuations = new LimitContinuations({
    store: threadStore,
    send: async (threadId) => {
      const options = await turnRuntimeOptions(context, threadId, undefined);
      await agentManager.sendTurn(threadId, CONTINUE_AFTER_LIMIT_TEXT, options);
    },
    now,
    logger,
  });
  const context: BridgeContext = {
    version: BRIDGE_VERSION,
    startedAt,
    instanceId,
    config,
    state,
    deviceState,
    sessions,
    sessionRegistry,
    trustStore,
    threadStore,
    threadSearch: new ThreadSearch(threadStore),
    metrics,
    usage,
    sessionHistory,
    historyWatcher,
    agentManager,
    viewStore,
    sessionHolds,
    sessionTitles,
    agentInstalls,
    agentUpdates,
    projects,
    ledger,
    settings,
    presence,
    host,
    browse,
    checkpoints,
    turnCheckpoints,
    limitContinuations,
    pushService,
    logger,
    relayConnected: () => relayService?.status().state === 'connected',
    relay: () => {
      if (!relayService) throw new Error('relay service not started');
      return relayService;
    },
    shares,
    localControlActive: () => localControl !== undefined,
    updater,
    pairingPayload: () => {
      armPairing();
      return buildPairingPayload();
    },
    pairingCode: () => {
      armPairing();
      return pairingCodeService.issue();
    },
    now,
  };

  const router = new HandlerRouter(context);
  registerAllHandlers(router);
  // Continuations scheduled before a restart are re-armed (or sent, when due).
  await limitContinuations
    .init()
    .catch((err: unknown) => logger.warn(`failed to re-arm continuations: ${String(err)}`));
  // Idle until a client reads a conversation; stopped with the bridge.
  historyWatcher.start();

  // Check on boot and hourly; unref'd so a short-lived CLI command (qr/code/
  // status) isn't kept alive, cleared on stop().
  void updater.refresh();
  const updateTimer = setInterval(() => void updater.refresh(), DAEMON_UPDATE_CHECK_MS);
  updateTimer.unref?.();
  // The agents' CLIs: what changed on disk every minute (no process runs for
  // it), newer releases on boot and every few hours.
  const agentTimers: NodeJS.Timeout[] = [];
  if (options.checkAgentUpdates) {
    void agentUpdates.check();
    agentTimers.push(
      setInterval(() => agentInstalls.refresh(), AGENT_INSTALL_CHECK_MS),
      setInterval(() => void agentUpdates.check(), AGENT_UPDATE_CHECK_MS),
    );
    for (const timer of agentTimers) timer.unref();
  }

  // The user's own relay (architecture/02a §5.10): one owner deploys, connects
  // and reports it. Its phone channels run the same secure session as the LAN,
  // behind the same pairing window.
  relayService = new RelayService({
    settings,
    state,
    secrets: secretStore,
    trustStore,
    identity: {
      publicKeyHex: deviceState.identity.macIdentityPublicKey,
      sign: (message) => deviceState.sign(message),
    },
    serve: (io) =>
      handleSecureConnection({
        io,
        ctx: context,
        router,
        deviceState,
        trustStore,
        displayName: settings.get().name,
        route: 'relay',
        isPairingArmed: () => pairingCodeService.isArmed(),
        ...(options.sessionIdleTimeoutMs !== undefined
          ? { idleTimeoutMs: options.sessionIdleTimeoutMs }
          : {}),
      }),
    bundle: { read: readRelayBundle, version: bundledRelayVersion() },
    logger,
    now,
    onChange: (status) => {
      broadcast(StreamNotification.RelayUpdated, { status } satisfies RelayUpdatedNotification);
      void shares.relayChanged(status).catch(() => undefined);
    },
    onWorkerDeleted: (url) => void shares.forgetOrigin(url).catch(() => undefined),
    pairingWindowMs: PAIRING_WINDOW_MS,
    ...(options.relayFetch ? { fetch: options.relayFetch } : {}),
    ...(options.relayConnect === false ? { connect: false } : {}),
  });
  const relay = relayService;
  let relayStarted = false;

  let lanHandle: LanServerHandle | undefined;
  let mdns: MdnsAdvertiser | undefined;
  let networkWatcher: NetworkWatcher | undefined;

  logger.info(`bridge ready (v${BRIDGE_VERSION})`);

  return {
    context,
    router,
    trustStore,
    status: () =>
      buildBridgeStatus({
        version: BRIDGE_VERSION,
        relayConnected: relay.status().state === 'connected',
        lanEnabled: config.lanEnabled,
        activeSessions: sessions.count,
        startedAt,
        now: now(),
        localControl: localControl !== undefined,
        activeTurns: agentManager.activeTurnCount(),
        host,
        clients: presence.list(),
        update: updater.snapshot(),
      }),
    // Showing the QR (or the manual code, below) IS the operator's "pair a
    // phone now" signal: arm the bootstrap window so the handshake accepts a
    // qr_bootstrap for the next PAIRING_WINDOW_MS — on the LAN and, with a
    // one-time ticket, through the relay (see armPairing and
    // server-handshake.ts).
    generatePairingQr: () => {
      armPairing();
      return buildPairingPayload();
    },
    pairingInfo: buildPairingPayload,
    currentPairingCode: () => {
      armPairing();
      return pairingCodeService.currentCode();
    },
    startRelay: async () => {
      if (relayStarted) return;
      relayStarted = true;
      await relay.start();
    },
    startLan: async () => {
      if (lanHandle) return { port: lanHandle.port };
      const published = config.lanEnabled;
      lanHandle = await startLanServer({
        // Off the LAN: this machine's loopback only, on whatever port is free
        // — a fixed one would just be one more thing to collide.
        ...(published ? { port: config.lanPort } : { port: 0, host: '127.0.0.1' }),
        onConnection: (io, remoteAddress) => {
          void handleSecureConnection({
            io,
            route: directRoute(remoteAddress),
            ctx: context,
            router,
            deviceState,
            trustStore,
            displayName: settings.get().name,
            // Consent gate for first-time enrollment (architecture/02a §5.9.1):
            // a qr_bootstrap is only accepted while the operator recently showed
            // the QR/code (see generatePairingQr/currentPairingCode above).
            // trusted_reconnect never consults this.
            isPairingArmed: () => pairingCodeService.isArmed(),
            ...(options.sessionIdleTimeoutMs !== undefined
              ? { idleTimeoutMs: options.sessionIdleTimeoutMs }
              : {}),
          });
        },
        // Manual-code pairing: trade a code shown on the PC for the pairing payload.
        onPairResolve: (code, ip) => {
          // Log the OUTCOME (never the code — it is a shared secret). Without
          // this a failed manual pairing is indistinguishable from a request
          // that never arrived, which is exactly how a Tailscale-only failure
          // was misread as a rejected code.
          if (pairingCodeService.rateLimited(ip)) {
            logger.warn(`pair/resolve from ${ip}: rate limited (429)`);
            return { status: 429, json: { error: 'rate_limited' } };
          }
          const payload = pairingCodeService.resolve(code);
          if (!payload) {
            logger.warn(`pair/resolve from ${ip}: code did not match or expired (403)`);
            return { status: 403, json: { error: 'invalid_or_expired_code' } };
          }
          logger.info(`pair/resolve from ${ip}: accepted (200); pairing window armed`);
          return { status: 200, json: payload };
        },
      });
      if (!published) {
        logger.info(`local endpoint on 127.0.0.1:${lanHandle.port} (the LAN is off)`);
        return { port: lanHandle.port };
      }
      logger.info(`LAN server listening on port ${lanHandle.port}`);
      // Advertise on the LAN via mDNS so the phone can discover the bridge for
      // manual-code pairing (best-effort; degrades silently if it can't bind).
      const lanPort = lanHandle.port;
      const advertise = (addresses: string[]): void => {
        if (!config.mdnsEnabled) return;
        mdns?.stop();
        const name = hostname();
        mdns = new MdnsAdvertiser({
          instanceName: name,
          hostName: name.replace(/[^A-Za-z0-9-]/g, '-'),
          port: lanPort,
          addresses,
          txt: { id: deviceState.identity.macDeviceId },
          logger,
        });
        mdns.start();
      };
      // Follow the PC across networks: publish where it listens now (every paired
      // phone converges on it, over the relay too) and re-announce on mDNS.
      networkWatcher ??= new NetworkWatcher({
        onChange: (addresses) => {
          logger.info(`network changed: listening on ${addresses.join(', ') || 'no address'}`);
          void settings.setHosts(addresses.map((address) => `${address}:${lanPort}`));
          advertise(addresses);
        },
      });
      void settings.setHosts(networkWatcher.addresses.map((address) => `${address}:${lanPort}`));
      if (!mdns) advertise(networkWatcher.addresses);
      networkWatcher.start();
      return { port: lanPort };
    },
    startLocalControl: async () => {
      if (localControl) return { port: localControl.port };
      const token = mintLocalControlToken();
      const handle = await startLocalControlServer({
        port: 0,
        token,
        bridgeVersion: BRIDGE_VERSION,
        instanceId,
        registry: sessionRegistry,
        // Marked local, so methods only the desktop may call (`desktop/attach`)
        // can tell it from a phone.
        dispatch: (raw, clientId) =>
          router.dispatchRaw(raw, {
            sessionId: localReceiverId(clientId),
            deviceId: localReceiverId(clientId),
            local: clientId,
          }),
        onClientConnected: (clientId) => {
          // Only Uxnan Desktop is a presence; a CLI command's short call is not.
          // Each desktop profile is its own client, so the installed app and a
          // development build show (and come and go) separately.
          if (isDesktopClientId(clientId)) {
            presence.connected({
              id: localReceiverId(clientId),
              kind: 'desktop',
              name: settings.get().name,
              since: now(),
            });
          }
          logger.info(`local client connected: ${clientId}`);
        },
        onClientDisconnected: (clientId) => {
          presence.disconnected(localReceiverId(clientId));
          // Its tools' token dies with it (the desktop mints a new one).
          agentManager.clearDesktopMcpServer(clientId);
          // So do its terminals' holds: the terminals close with the app, and a
          // desktop that reconnects says again what it holds.
          sessionHolds.releaseAll(clientId);
          logger.info(`local client disconnected: ${clientId}`);
        },
      });
      try {
        await writeDiscoveryFile(
          state.pathFor(LOCAL_CONTROL_FILE),
          buildDiscovery({
            port: handle.port,
            token,
            pid: process.pid,
            bridgeVersion: BRIDGE_VERSION,
            instanceId,
          }),
        );
      } catch (err) {
        // Without the file no client can find the listener: close it rather
        // than keep a socket nobody can use.
        await handle.close();
        throw err;
      }
      localControl = handle;
      localControlToken = token;
      logger.info(`local control channel listening on 127.0.0.1:${handle.port}`);
      return { port: handle.port };
    },
    notify: (deviceId, method, params) =>
      sessionRegistry.notify(deviceId, makeNotification(method, params)),
    stop: async () => {
      logger.info('bridge stopping');
      relay.stop();
      shares.stop();
      // Before the agents and the store wind down: no merge starts after this.
      await historyWatcher.stop();
      await viewMcp.close();
      clearInterval(updateTimer);
      for (const timer of agentTimers) clearInterval(timer);
      limitContinuations.stop();
      await agentManager.stopAll();
      keepAwake.stop();
      checkpoints.stop();
      if (childLedger) {
        recordChildrenIn(undefined);
        await childLedger.flush();
      }
      networkWatcher?.stop();
      if (mdns) {
        mdns.stop();
        mdns = undefined;
      }
      if (lanHandle) {
        await lanHandle.close();
        lanHandle = undefined;
      }
      if (localControl) {
        await localControl.close();
        localControl = undefined;
      }
      if (localControlToken !== undefined) {
        await removeDiscoveryFile(state.pathFor(LOCAL_CONTROL_FILE), localControlToken);
        localControlToken = undefined;
      }
    },
  };
}

/**
 * Link every conversation to the project its folder belongs to, and — the first
 * time the registry is created — register those folders, so everything a user
 * already did (on the phone alone, before this registry existed) shows up as
 * projects on every client from the start. Later runs never re-add a project
 * the user removed; they only relink conversations. Git is asked once per
 * distinct folder.
 */
async function seedProjects(
  projects: ProjectRegistry,
  threadStore: ThreadStore,
  firstRegistry: boolean,
): Promise<void> {
  if (firstRegistry) {
    for (const folder of await threadStore.threadFolders()) {
      // A folder that no longer exists is history, not a project to offer.
      if (!existsSync(folder)) continue;
      await projects.add(folder, { source: 'thread' }).catch(() => undefined);
    }
  }
  const idByFolder = new Map<string, Promise<string>>();
  await threadStore.relinkProjects((cwd) => {
    let id = idByFolder.get(cwd);
    if (!id) {
      id = projects.resolve(cwd).then((project) => project.id);
      idByFolder.set(cwd, id);
    }
    return id;
  });
}
