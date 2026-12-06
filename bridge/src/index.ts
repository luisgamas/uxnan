/**
 * uxnan-bridge — public API.
 *
 * `startBridge()` boots the daemon core (state, identity, JSON-RPC router).
 * The live transport and agent runtimes are added in later increments.
 */
export { startBridge, type Bridge, type StartBridgeOptions } from './bridge.js';
export { BRIDGE_VERSION, BRIDGE_PACKAGE_NAME } from './version.js';
export {
  fetchLatestPublishedVersion,
  computeUpdateStatus,
  readUpdateCache,
  cachedUpdateStatus,
  ensureUpdateStatus,
  updateNoticeMessage,
  UPDATE_CHECK_TTL_MS,
  type UpdateCheckCache,
  type UpdateStatus,
  type UpdateCheckOptions,
} from './update-check.js';
export {
  BridgeUpdater,
  BUNDLED_UPDATE_REASON,
  DAEMON_UPDATE_CHECK_MS,
  installFailure,
  isPermissionFailure,
  manualUpdateCommand,
  resolveUpdateLayout,
  updateHelperCommand,
  runSelfUpdateHelper,
  type BridgeUpdaterOptions,
  type SelfUpdateHelperInput,
  type UpdateLayout,
  type UpdateResult,
} from './self-update.js';

export {
  RUNTIME_MANIFEST,
  bundledRuntimeRoot,
  installKind,
  readRuntimeManifest,
  type InstallKindProbe,
  type RuntimeManifest,
} from './install-kind.js';
export { HandlerRouter, type RpcHandler } from './handler-router.js';
export type { BridgeContext } from './bridge-context.js';
export { DaemonState, renameWithRetry, DAEMON_FILES } from './daemon-state.js';
export {
  DEFAULT_DAEMON_CONFIG,
  resolveDaemonConfig,
  type DaemonConfig,
  type AgentSettings,
  type AgentModelSpec,
} from './daemon-config.js';
export {
  ProjectRegistry,
  projectIdFor,
  canonicalFolder,
  repositoryRoot,
} from './projects/project-registry.js';
export { AgentInstalls, type InstalledAgentSpec } from './agents/agent-installs.js';
export { SyncLedger } from './sync/sync-ledger.js';
export { BridgeSettingsStore, configuredShareLifetime } from './settings/bridge-settings.js';
export { PresenceRegistry } from './presence/presence-registry.js';
export {
  KEEP_AWAKE_MAX_HOLD_MS,
  KeepAwake,
  keepAwakeCommand,
  type KeepAwakeChild,
  type KeepAwakeOptions,
  type KeepAwakeSpawner,
} from './power/keep-awake.js';
export {
  fitPayload,
  PushService,
  type InputRequestedInfo as PushInputRequestedInfo,
  type InputResolvedInfo as PushInputResolvedInfo,
  type PushLabels,
  type PushServiceOptions,
  type RegisterPushParams,
  type TurnEndInfo as PushTurnEndInfo,
} from './push/push-service.js';
export {
  DEFAULT_PUSH_GATEWAY_URL,
  PushGatewayClient,
  resolvePushGatewayUrl,
  type PushDelivery,
  type PushGatewayClientOptions,
  type PushGatewaySender,
  type PushGatewaySigner,
} from './push/push-gateway-client.js';
export {
  openPush,
  openPushBytes,
  pushPublicKeyHex,
  sealPush,
  sealPushBytes,
  type SealPushOptions,
} from './push/push-seal.js';
export {
  SessionHistoryReader,
  type HistorySource,
  type SessionHistoryOptions,
} from './conversation/session-history.js';
export {
  NativeHistoryWatcher,
  HISTORY_INTEREST_MS,
  HISTORY_UNSIGNED_INTERVAL_MS,
  HISTORY_WATCH_INTERVAL_MS,
  type NativeHistoryWatcherOptions,
  type WatcherTimers,
} from './conversation/native-history-watcher.js';
export {
  PairingCodeService,
  type PairingCodeServiceOptions,
  PAIRING_WINDOW_MS,
} from './pairing/pairing-code-service.js';
export {
  MdnsAdvertiser,
  parseQuestions,
  buildMessage,
  dnsLabel,
  encodeName,
  type MdnsAdvertiserOptions,
  type UdpSocketLike,
} from './transport/mdns-advertiser.js';
export { SecureDeviceState, type PublicIdentity } from './secure-device-state.js';
export { InMemorySecretStore, type SecretStore } from './secret-store.js';
export {
  BRIDGE_SECRET_KEYS,
  SealedFileSecretStore,
  SealedSecretsError,
  parseSecretKey,
} from './sealed-file-secret-store.js';
export {
  KeyringSecretStore,
  createDefaultSecretStore,
  loadNativeKeyringBackend,
  type KeyringBackend,
} from './keyring-secret-store.js';
export { SessionState } from './session-state.js';
export { LockFile, isProcessAlive, type LockInfo } from './lock-file.js';
export {
  buildServicePlan,
  buildWindowsStartupPlan,
  installService,
  uninstallService,
  currentServiceEnv,
  isServicePlatformSupported,
  programFromPlist,
  programFromUnit,
  programFromWindows,
  serviceProgram,
  type ServiceEnv,
  type ServicePlan,
  type ServiceProgram,
  type ServiceCommand,
  type ServicePlatform,
} from './service-installer.js';
export { buildBridgeStatus, type BridgeStatusInput } from './bridge-status.js';
export { getAuthStatus, type AccountStatusDeps } from './account-status.js';
export { generatePairingPayload, renderPairingQr, type GeneratePairingOptions } from './qr.js';
export {
  createLogger,
  createFileLogger,
  redactSecrets,
  logFileFor,
  type Logger,
  type LogLevel,
  type FileLoggerOptions,
} from './logger.js';

export { BaseAgentAdapter } from './adapters/base-adapter.js';
export {
  CodexAdapter,
  codexUsageTokens,
  parseCodexConfigModels,
  parseCodexModelList,
  parseCodexSkills,
  parseCodexModelWindows,
  parseCodexReasoning,
  type CodexAdapterOptions,
  type CodexEvent,
  type SpawnedAppServer,
} from './adapters/codex-adapter.js';
export {
  PiAdapter,
  parsePiLine,
  parsePiModels,
  piSupportedThinkingLevels,
  readPiThinkingDefaults,
  parsePiUsageTokens,
  DEFAULT_PI_IDLE_TIMEOUT_MS,
  type PiAdapterOptions,
  type PiEvent,
  type PiPermissionMode,
} from './adapters/pi-adapter.js';
export {
  AntigravityAdapter,
  antigravityPermissionMode,
  normalizeAntigravityModel,
  parseAntigravityModelList,
  parseAntigravityLine,
  buildAntigravityToolBlock,
  contextTokens as antigravityContextTokens,
  DEFAULT_ANTIGRAVITY_IDLE_TIMEOUT_MS,
  permissionArgs as antigravityPermissionArgs,
  type AntigravityAdapterOptions,
  type AntigravityPermissionMode,
  type AntigravityStreamEvent,
  type AntigravityStepUpdate,
  type AntigravityToolInfo,
  type AntigravityResult,
  type AntigravityUsage,
} from './adapters/antigravity-adapter.js';
export {
  OpenCodeAdapter,
  decisionToPermissionReply,
  type OpenCodeAdapterOptions,
} from './adapters/opencode-adapter.js';
export {
  openCodeUsageTokens,
  permissionPolicyFor,
  splitOpenCodeModel,
  type IOpenCodeServer,
  type OpenCodeCommand,
  type OpenCodeCommandRun,
  type OpenCodeEvent,
  type OpenCodeHistoryMessage,
  type OpenCodeListedSession,
  type OpenCodeModel,
  type OpenCodeModelRef,
  type OpenCodePermissionPolicy,
  type OpenCodeMessage,
  type OpenCodePrompt,
  type OpenCodeProtocolVersion,
  type PermissionReply,
} from './adapters/opencode-protocol.js';
export { freeLoopbackPort, parseServeUrl, parseSseData } from './adapters/opencode-transport.js';
export {
  OpenCodeV1Server,
  OpenCodeV1Translator,
  openCodeV1History,
  parseModelList,
  parseOpenCodeModelWindows,
} from './adapters/opencode-v1.js';
export {
  OpenCodeV2Server,
  OpenCodeV2Translator,
  formAnswer,
  openCodeV2History,
  openCodeV2Models,
} from './adapters/opencode-v2.js';
export {
  createOpenCodeServer,
  detectOpenCodeMajor,
  openCodeRunArgs,
  parseOpenCodeMajor,
  protocolFor,
} from './adapters/opencode-version.js';
export {
  ZeroAdapter,
  parseZeroModels,
  mergeZeroProviderModels,
  type ZeroAdapterOptions,
  type SpawnedAcp,
  type ZeroProvider,
} from './adapters/zero-adapter.js';
export { GrokAdapter, mapGrokModels, type GrokAdapterOptions } from './adapters/grok-adapter.js';
export { acpToolBlock, acpPlanSteps, type AcpToolCall } from './adapters/acp-tools.js';
export {
  agentEnv,
  defaultSpawn,
  DESKTOP_TERMINAL_ENV_KEYS,
  recordChildrenIn,
  spawnPiped,
  type SpawnFn,
  type SpawnedProcess,
} from './adapters/spawn.js';
export {
  ChildLedger,
  CHILD_LEDGER_VERSION,
  readChildLedger,
  type ChildLedgerFile,
  type ChildLedgerOptions,
  type ChildRecord,
  type ChildStart,
} from './adapters/child-ledger.js';
export {
  childLabel,
  commandLineMatches,
  inspectProcess,
  parseElapsed,
  parsePsLine,
  parseWindowsProcess,
  reapOrphanedChildren,
  windowsInspectScript,
  REAP_GRACE_MS,
  START_TOLERANCE_MS,
  type CommandRunner,
  type ProcessSnapshot,
  type ReapDeps,
  type ReapResult,
} from './adapters/orphan-reaper.js';
export {
  ClaudeCodeAdapter,
  claudeContextWindow,
  claudeModels,
  claudeUsageTokens,
  parseClaudeLine,
  parseInitializeModels,
  type ClaudeCodeAdapterOptions,
  type ClaudeEvent,
  type ClaudeModelSpec,
  type ClaudeReportedModel,
} from './adapters/claude-adapter.js';
export { EchoAgentAdapter } from './adapters/echo-agent-adapter.js';
export {
  ProcessAgentAdapter,
  type ProcessAdapterOptions,
} from './adapters/process-agent-adapter.js';

// Conversation engine
export {
  ThreadStore,
  type StartTurnResult,
  type StartThreadInput,
  type ThreadRuntime,
  type NativeHistoryReconcileResult,
  type TransferThreadInput,
  type TransferThreadResult,
  type TurnMeta,
  type TurnCheckpointIds,
  type StoredUsageLimit,
  servedUsageLimit,
} from './conversation/thread-store.js';
export { ThreadSearch, type ThreadSearchOptions } from './conversation/thread-search.js';
export { buildTransferContext, type TransferContext } from './conversation/transfer-context.js';
export {
  AgentManager,
  type AgentManagerOptions,
  type AgentMeta,
  type SendTurnOptions as AgentManagerSendTurnOptions,
  type TurnCheckpointHooks,
} from './agents/agent-manager.js';
export {
  TurnCheckpoints,
  TURN_CHECKPOINT_BUDGET_MS,
  TURN_DIFF_MAX_BYTES,
  boundDiff,
  summarize as summarizeTurnChanges,
  turnMayWrite,
  type TurnCheckpointsOptions,
  type TurnMetaStore,
} from './agents/turn-checkpoints.js';
export {
  LimitContinuations,
  CONTINUE_GRACE_MS,
  MAX_CONTINUE_DELAY_MS,
  STALE_CONTINUATION_MS,
  type ContinuationStore,
  type LimitContinuationsOptions,
} from './agents/limit-continuations.js';
export {
  classifyUsageLimit,
  looksLikeUsageLimit,
  nextWallClock,
  parseResetFromText,
  readUsageLimitHint,
  type UsageLimitHint,
  type UsageLimitReading,
} from './agents/usage-limit.js';

// Profile metrics (bridge-owned, survivable stats + tamper-proof backup)
export { MetricsService, type MetricsServiceOptions } from './metrics/metrics-service.js';
export {
  MetricsStore,
  type MetricsEvents,
  type ConversationMetricEvent,
  type MetricMessageDay,
  type TurnMetricEvent,
  type SessionEvent,
  type GitActionEvent,
} from './metrics/metrics-store.js';
export {
  sealMetrics,
  openMetrics,
  MetricsSealError,
  type MetricsSealErrorCode,
  type SealOptions,
  type OpenOptions,
} from './metrics/metrics-seal.js';
export { utcDayKey } from './metrics/day.js';

// Transport (live E2EE)
export {
  type MessageIO,
  MessageQueue,
  queueFor,
  createInMemoryIoPair,
} from './transport/message-io.js';
export {
  generateEphemeralKeyPair,
  deriveSessionKey,
  randomHex,
  verifyEd25519,
  aesGcmEncrypt,
  aesGcmDecrypt,
  type EphemeralKeyPair,
  type AesGcmParts,
} from './transport/crypto.js';
export {
  BridgeSecureChannel,
  ReplayError,
  buildEnvelopeAad,
  DIRECTION_PHONE_TO_BRIDGE,
  DIRECTION_BRIDGE_TO_PHONE,
  type ChannelRole,
} from './transport/secure-channel.js';
export {
  performServerHandshake,
  HandshakeError,
  type ServerHandshakeResult,
  type ServerHandshakeOptions,
} from './transport/server-handshake.js';
export {
  handleSecureConnection,
  HANDSHAKE_TIMEOUT_MS,
  SESSION_IDLE_TIMEOUT_MS,
  type SecureConnectionOptions,
} from './transport/session-handler.js';
export { FileTrustStore, type TrustStore } from './transport/trust-store.js';
export {
  NETWORK_POLL_MS,
  NetworkWatcher,
  type NetworkWatcherOptions,
} from './transport/network-watcher.js';
export {
  RelayService,
  normalizeRelayUrl,
  type RelayServiceOptions,
} from './relay/relay-service.js';
export {
  RelayHost,
  closeReason as relayCloseReason,
  type RelayHostOptions,
  type RelayHostState,
  type RelayHostTarget,
  type RelayHostTiming,
} from './relay/relay-host.js';
export {
  CloudflareError,
  deployRelay,
  isAccountId,
  migrationsFrom,
  RELAY_MIGRATIONS,
  relayVersion,
  removeHost,
  type CloudflareTarget,
  type DeployResult,
  type FetchLike,
} from './relay/cloudflare.js';
export { bundledRelayVersion, readRelayBundle } from './relay/relay-bundle.js';
export {
  LAN_MAX_FRAME_BYTES,
  LAN_MAX_UNAUTHENTICATED_SOCKETS,
  LAN_PRE_AUTH_MAX_FRAME_BYTES,
  startLanServer,
  type LanServerOptions,
  type LanServerHandle,
} from './transport/lan-server.js';
export {
  MAX_SOCKET_BUFFERED_BYTES,
  rawDataToBuffer,
  setMaxPayload,
  wsToMessageIO,
  type WsMessageIOOptions,
} from './transport/ws-adapter.js';
export {
  MAX_CONCURRENT_REQUESTS,
  RequestLanes,
  laneFor,
  type Lane,
} from './transport/request-lanes.js';
export { localHostPorts, type InterfaceMap } from './transport/local-hosts.js';
export { OutboundLog, type OutboundLogEntry } from './transport/outbound-log.js';
export { SessionRegistry, type SessionSink } from './transport/session-registry.js';

// Git + workspace services
export { GitService, parseWorktreePorcelain } from './git/git-service.js';
export { runGit, GitCommandError, sanitizePaths, type RunGitResult } from './git/git-runner.js';
export { WorkspaceService } from './workspace/workspace-service.js';
export { BrowseService, browseRootIdFor } from './workspace/browse-service.js';
export {
  CHECKPOINT_PRUNE_DELAY_MS,
  CheckpointService,
  retentionDrops,
  type CaptureOptions,
  type CapturedCheckpoint,
  type CheckpointComparison,
  type CheckpointRetention,
  type RevertResult,
} from './workspace/checkpoint-service.js';
export { resolveWithinRoot, isSensitiveName } from './workspace/path-guard.js';
