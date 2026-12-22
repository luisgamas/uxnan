import 'dart:async';

import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/application/coordinators/session_coordinator.dart';
import 'package:uxnan/application/managers/action_outbox.dart';
import 'package:uxnan/application/managers/bridge_replica.dart';
import 'package:uxnan/application/managers/file_browser_manager.dart'
    show FileBrowserManager;
import 'package:uxnan/application/managers/file_edits_loader.dart';
import 'package:uxnan/application/managers/git_action_manager.dart';
import 'package:uxnan/application/managers/phone_name_manager.dart';
import 'package:uxnan/application/managers/push_registrar.dart';
import 'package:uxnan/application/managers/relay_manager.dart';
import 'package:uxnan/application/managers/share_manager.dart';
import 'package:uxnan/application/managers/thread_manager.dart';
import 'package:uxnan/application/managers/turn_outcome_manager.dart';
import 'package:uxnan/application/managers/workspace_browser.dart';
import 'package:uxnan/application/processors/incoming_message_processor.dart';
import 'package:uxnan/application/services/connection_checks.dart';
import 'package:uxnan/application/services/connection_log.dart';
import 'package:uxnan/application/services/git_status_bus.dart';
import 'package:uxnan/application/services/session_connection_check_probes.dart';
import 'package:uxnan/application/services/session_title_follow_up.dart';
import 'package:uxnan/application/services/workspace_grouping.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/entities/agent_command.dart';
import 'package:uxnan/domain/entities/agent_descriptor.dart';
import 'package:uxnan/domain/entities/agent_model.dart';
import 'package:uxnan/domain/entities/auth_status.dart';
import 'package:uxnan/domain/entities/bridge_status.dart';
import 'package:uxnan/domain/entities/connection_recovery_state.dart';
import 'package:uxnan/domain/entities/git/git_action_log_entry.dart';
import 'package:uxnan/domain/entities/git/git_repo_state.dart';
import 'package:uxnan/domain/entities/paired_phone.dart';
import 'package:uxnan/domain/entities/project.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/activity_metric.dart';
import 'package:uxnan/domain/enums/agent_id.dart';
import 'package:uxnan/domain/enums/client_kind.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/enums/context_indicator_mode.dart';
import 'package:uxnan/domain/enums/metrics_refresh_interval.dart';
import 'package:uxnan/domain/enums/relay_reason.dart';
import 'package:uxnan/domain/enums/thread_activity.dart';
import 'package:uxnan/domain/enums/thread_status.dart';
import 'package:uxnan/domain/enums/usage_refresh_interval.dart';
import 'package:uxnan/domain/repositories/i_agent_view_repository.dart';
import 'package:uxnan/domain/repositories/i_turn_detail_repository.dart';
import 'package:uxnan/domain/services/pairing_validator.dart';
import 'package:uxnan/domain/value_objects/agent_session.dart';
import 'package:uxnan/domain/value_objects/bridge_update.dart';
import 'package:uxnan/domain/value_objects/client_presence.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/domain/value_objects/custom_theme.dart';
import 'package:uxnan/domain/value_objects/git/git_action_progress.dart';
import 'package:uxnan/domain/value_objects/git/git_status_change.dart'
    show GitStatusChange;
import 'package:uxnan/domain/value_objects/metrics_snapshot.dart';
import 'package:uxnan/domain/value_objects/notification_preferences.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';
import 'package:uxnan/domain/value_objects/phone_details.dart';
import 'package:uxnan/domain/value_objects/profile_avatar.dart';
import 'package:uxnan/domain/value_objects/profile_metrics.dart';
import 'package:uxnan/domain/value_objects/prompt_template.dart';
import 'package:uxnan/domain/value_objects/provider_usage.dart';
import 'package:uxnan/domain/value_objects/relay_status.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/share_link.dart';
import 'package:uxnan/domain/value_objects/thread_queue_state.dart';
import 'package:uxnan/domain/value_objects/turn_outcome.dart';
import 'package:uxnan/domain/value_objects/turn_timeline_snapshot.dart';
import 'package:uxnan/domain/value_objects/usage_summary.dart';
import 'package:uxnan/infrastructure/discovery/bridge_discovery_service.dart';
import 'package:uxnan/infrastructure/repositories/bridge_agent_view_repository.dart';
import 'package:uxnan/infrastructure/repositories/bridge_turn_detail_repository.dart';
import 'package:uxnan/infrastructure/transport/relay_client.dart';
import 'package:uxnan/infrastructure/transport/secure_transport_layer.dart';
import 'package:uxnan/infrastructure/transport/transport_selector.dart';
import 'package:uxnan/infrastructure/transport/websocket_transport.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/infrastructure_providers.dart';
import 'package:uxnan/presentation/providers/rail_anchors.dart';
import 'package:uxnan/presentation/screens/conversation/composer/composer_commands.dart'
    show defaultPromptTemplates;
import 'package:uxnan/presentation/screens/threads/thread_list_controls.dart'
    show ListSort, SortLevel;
import 'package:uxnan/presentation/theme/uxnan_theme.dart' show ThemeSource;
import 'package:uxnan/presentation/widgets/agent_visuals.dart';

/// Application-layer providers (coordinators and their derived UI state).
///
/// The coordinator owns connection state and exposes it as streams; the UI
/// consumes those through the `StreamProvider`s below (spec 03 §1.3).

/// The E2EE handshake + channel layer.
final secureTransportLayerProvider =
    Provider<SecureTransportLayer>((ref) => SecureTransportLayer());

/// Chooses and opens the transport for a device: direct LAN/Tailscale hosts
/// — with the PC looked for by mDNS meanwhile while the phone is on a Wi-Fi —
/// first, then the bridge's own relay (spec 02a §5.9.3, §5.10).
final transportSelectorProvider = Provider<TransportSelector>(
  (ref) => DirectTransportSelector(
    WebSocketChannelTransport.new,
    relayClient: ref.watch(relayClientProvider),
    lanFinder: MdnsLanBridgeFinder(),
    onLocalNetwork: () =>
        ref.read(networkChangeMonitorProvider).isOnLocalNetwork(),
    log: ref.watch(connectionLogProvider).record,
  ),
);

/// Opens the phone's connection through the user's own relay, and asks a
/// relay what it runs for the connection checks.
final relayClientProvider = Provider<RelayClient>(
  (ref) => RelayClient(
    createTransport: WebSocketChannelTransport.new,
    identity: () => ref.read(phoneIdentityStoreProvider).loadOrCreate(),
  ),
);

/// The phone's redacted connection log: what reaching each PC took, kept
/// across app runs (`ConnectionLog`). The transport writes its steps here,
/// [connectionLogRecorderProvider] the session's, and the connection log
/// screen reads it.
final connectionLogProvider = Provider<ConnectionLog>((ref) {
  final log = ConnectionLog(
    repository: ref.watch(connectionLogRepositoryProvider),
  );
  unawaited(log.load());
  ref.onDispose(() => unawaited(log.dispose()));
  return log;
});

/// Every entry of the connection log, oldest first, for the UI.
final connectionLogEntriesProvider = StreamProvider<List<ConnectionLogEntry>>(
  (ref) => ref.watch(connectionLogProvider).stream,
);

/// Writes what the session does (gained, lost, retrying, gave up) to the
/// connection log. Read once at startup so it follows the session for the
/// app's whole life.
final connectionLogRecorderProvider = Provider<ConnectionLogRecorder>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final recorder = ConnectionLogRecorder(ref.watch(connectionLogProvider))
    ..start(
      phases: coordinator.connectionPhaseStream,
      recovery: coordinator.recoveryStateStream,
      activeDevice: coordinator.activeMacStream,
      connectedDevice: coordinator.connectedDeviceStream,
      connectedRoute: coordinator.connectedRouteStream,
    );
  ref.onDispose(() => unawaited(recorder.dispose()));
  return recorder;
});

/// The connection checks' probes over the real session, transport, network,
/// bridge status and push registration (`SessionConnectionCheckProbes`).
final connectionCheckProbesProvider = Provider<ConnectionCheckProbes>(
  (ref) => SessionConnectionCheckProbes(
    coordinator: ref.watch(sessionCoordinatorProvider),
    selector: ref.watch(transportSelectorProvider),
    relayClient: ref.watch(relayClientProvider),
    networkMonitor: ref.watch(networkChangeMonitorProvider),
    log: ref.watch(connectionLogProvider),
    // Read again for the check, which also refreshes every surface that
    // shows the bridge's status; the freshest word on its update wins.
    bridge: () async {
      final status = await ref.refresh(bridgeStatusProvider.future);
      if (status == null) return null;
      return ConnectionBridgeFacts(
        status: status,
        update: ref.read(bridgeUpdateStreamProvider).value ?? status.update,
      );
    },
    push: () async {
      final service = ref.read(pushNotificationServiceProvider);
      final token = service.isAvailable ? await service.getToken() : null;
      return ConnectionPushFacts(
        available: service.isAvailable,
        hasToken: token != null,
        registered: ref.read(pushRegistrarProvider).isRegistered,
        offReason: ref.read(backgroundPushOffProvider),
      );
    },
  ),
);

/// Runs the connection checks ([ConnectionCheckRunner]).
final connectionCheckRunnerProvider = Provider<ConnectionCheckRunner>(
  (ref) => ConnectionCheckRunner(ref.watch(connectionCheckProbesProvider)),
);

/// The connection checks of one PC: every check where it stands, updated in
/// place while a run goes. [ConnectionChecks.run] starts a run (the
/// connection details screen does when it opens and on *Check again*);
/// leaving the screen drops the state and stops a run between steps.
class ConnectionChecks extends Notifier<ConnectionCheckRun> {
  /// Creates the checks of the PC [deviceId].
  ConnectionChecks(this.deviceId);

  /// The `macDeviceId` of the PC.
  final String deviceId;

  StreamSubscription<ConnectionCheckRun>? _run;

  @override
  ConnectionCheckRun build() {
    ref.onDispose(() => _run?.cancel());
    return ConnectionCheckRun.idle();
  }

  /// Runs every check again, replacing any run under way. A no-op for a PC
  /// this phone does not know.
  void run() {
    final device = (ref.read(trustedDevicesProvider).value ?? const [])
        .firstWhereOrNull((d) => d.macDeviceId == deviceId);
    if (device == null) return;
    unawaited(_run?.cancel());
    _run = ref
        .read(connectionCheckRunnerProvider)
        .run(device)
        .listen((next) => state = next);
  }
}

/// See [ConnectionChecks].
final connectionChecksProvider = NotifierProvider.autoDispose
    .family<ConnectionChecks, ConnectionCheckRun, String>(
  ConnectionChecks.new,
);

/// Validates pairing QR payloads.
final pairingValidatorProvider =
    Provider<PairingValidator>((ref) => const PairingValidator());

/// The session coordinator (connection lifecycle, reconnection, RPC, pairing).
final sessionCoordinatorProvider = Provider<SessionCoordinator>((ref) {
  final coordinator = SessionCoordinator(
    secureTransport: ref.watch(secureTransportLayerProvider),
    transportSelector: ref.watch(transportSelectorProvider),
    identityResolver: () => ref.read(phoneIdentityStoreProvider).loadOrCreate(),
    trustedDeviceRepository: ref.watch(trustedDeviceRepositoryProvider),
    connectionSessionRepository: ref.watch(connectionSessionRepositoryProvider),
    pairingValidator: ref.watch(pairingValidatorProvider),
  );
  ref.onDispose(coordinator.dispose);
  return coordinator;
});

/// Reads bridge-owned prepared agent views and keeps up to eight pages in RAM.
final agentViewRepositoryProvider = Provider<IAgentViewRepository>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  return BridgeAgentViewRepository(coordinator.sendRequest);
});

/// Reads what a page of history leaves out — a run's steps, a step whole,
/// the whole reasoning — and keeps the last few answers in RAM.
final turnDetailRepositoryProvider = Provider<ITurnDetailRepository>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  return BridgeTurnDetailRepository(coordinator.sendRequest);
});

/// Gathers a changed file's edits, with their bodies, for its diff.
final fileEditsLoaderProvider = Provider<FileEditsLoader>(
  (ref) => FileEditsLoader(ref.watch(turnDetailRepositoryProvider)),
);

/// Current connection phase, as a stream for the UI.
final connectionPhaseProvider = StreamProvider<ConnectionPhase>(
  (ref) => ref.watch(sessionCoordinatorProvider).connectionPhaseStream,
);

/// Reconnection recovery state, as a stream for the UI.
final connectionRecoveryProvider = StreamProvider<ConnectionRecoveryState>(
  (ref) => ref.watch(sessionCoordinatorProvider).recoveryStateStream,
);

/// The active bridge device, as a stream for the UI.
final activeMacProvider = StreamProvider<TrustedDevice?>(
  (ref) => ref.watch(sessionCoordinatorProvider).activeMacStream,
);

/// The device that currently has a LIVE channel (or null). Drives the truthful
/// per-device "connected" indicator — distinct from the browsed/selected device.
final connectedDeviceProvider = StreamProvider<TrustedDevice?>(
  (ref) => ref.watch(sessionCoordinatorProvider).connectedDeviceStream,
);

/// The device a connection attempt is in flight for (or null) — drives the
/// per-device "connecting" indicator without flipping the others.
final connectingDeviceProvider = StreamProvider<TrustedDevice?>(
  (ref) => ref.watch(sessionCoordinatorProvider).connectingDeviceStream,
);

/// The URL the live channel is actually served through (the winning direct
/// LAN/Tailscale host, or the relay), or null when not connected. Lets the PC
/// card show the REAL address in use instead of the first advertised host
/// (which is just a lexicographic guess and often the Tailscale `100.x` IP even
/// on LAN).
final connectedEndpointProvider = StreamProvider<String?>(
  (ref) => ref.watch(sessionCoordinatorProvider).connectedEndpointStream,
);

/// How the LIVE channel reaches the PC — LAN, Tailscale or the relay — or
/// null while no device holds it. Classified once, by the session, from the
/// endpoint the channel actually settled on
/// (`SessionCoordinator.connectedRoute`); every badge, label and hint reads
/// this, so no surface classifies twice.
///
/// Deliberately NOT derived from [bridgeStatusProvider].relayConnected: that
/// says whether the PC's bridge is connected to its relay, not how THIS phone
/// reaches the PC.
final connectedRouteProvider = StreamProvider<ConnectionRoute?>(
  (ref) => ref.watch(sessionCoordinatorProvider).connectedRouteStream,
);

/// Why the live route is the relay when that is worth saying
/// (`SessionCoordinator.relayReason`): the PC was seen on the phone's own
/// Wi-Fi but did not answer there. Null otherwise.
final relayReasonProvider = StreamProvider<RelayReason?>(
  (ref) => ref.watch(sessionCoordinatorProvider).relayReasonStream,
);

/// The connected bridge's status (`bridge/status`), re-read on every
/// (re)connect. Null while not connected or against an older bridge —
/// short-circuits before touching the session when offline. Drives the
/// relay-vs-direct transport indicator, the bridge-update hint, and which
/// optional features the app may offer.
///
/// It watches the connection PHASE, not just the connected device: the same PC
/// can be serving a different bridge build after a restart, leaving the device
/// value unchanged. Keyed only on the device, this would keep answering with
/// whatever the first handshake reported — including which features the bridge
/// supports, which is what decides whether the app offers to queue a message.
final bridgeStatusProvider = FutureProvider<BridgeStatus?>((ref) async {
  final connected = ref.watch(connectedDeviceProvider).value;
  // Short-circuit BEFORE watching the phase: with no connected device there is
  // nothing to ask, and reaching for the phase would spin up the session
  // coordinator (and the whole infrastructure chain behind it) for nothing.
  if (connected == null) return null;
  final phase = ref.watch(connectionPhaseProvider).value;
  if (phase != ConnectionPhase.connected) return null;
  final response =
      await ref.watch(sessionCoordinatorProvider).sendRequest('bridge/status');
  final result = response.result;
  return result is Map
      ? BridgeStatus.fromJson(result.cast<String, dynamic>())
      : null;
});

/// Whether the connected bridge can queue a message sent while a turn is in
/// flight (`bridge/status` → `features.messageQueue`).
///
/// **False whenever we don't know** — not connected, status not read yet, or an
/// older bridge that doesn't advertise the feature. That default is the point:
/// on a bridge without the queue, a second `turn/send` starts a CONCURRENT turn
/// rather than waiting, which kills the running one (OpenCode retires it; the
/// one-shot CLIs get two processes on one `--resume` session). So the
/// "queue message" action stays hidden and sending stays blocked during a turn,
/// exactly as it behaved before the queue existed.
final bridgeSupportsQueueProvider = Provider<bool>((ref) {
  return ref.watch(bridgeStatusProvider).value?.supportsMessageQueue ?? false;
});

/// Whether the connected bridge places a new worktree itself
/// (`bridge/status` → `features.managedWorktrees`), so the phone can create one
/// without naming a path and let both apps group a repository's checkouts in
/// the same folder.
///
/// **False whenever we don't know**, which keeps the phone on the derived-path
/// fallback — an older bridge rejects `git/createWorktree` without a `path`.
final bridgeSupportsManagedWorktreesProvider = Provider<bool>((ref) {
  return ref.watch(bridgeStatusProvider).value?.supportsManagedWorktrees ??
      false;
});

/// Whether the connected bridge knows agent sessions
/// (`features.agentSessions`).
final bridgeSupportsAgentSessionsProvider = Provider<bool>((ref) {
  return ref.watch(bridgeStatusProvider).value?.supportsAgentSessions ?? false;
});

/// Whether the connected bridge continues conversations with another agent and
/// searches what was said in them (`features.conversations`, architecture/02a
/// §5.8.21). False whenever we don't know: then only titles are filtered.
final bridgeSupportsConversationsProvider = Provider<bool>((ref) {
  return ref.watch(bridgeStatusProvider).value?.supportsConversations ?? false;
});

/// Tracks the bridge-update notices the user dismissed (by
/// [BridgeUpdateNotice.key]) so each stays hidden until a newer bridge, or a
/// new failure, appears. In-memory (per app session).
class BridgeUpdateDismissal extends Notifier<Set<String>> {
  @override
  Set<String> build() => const {};

  /// Hides the notice with [key].
  void dismiss(String? key) {
    if (key == null || key.isEmpty) return;
    state = {...state, key};
  }
}

/// Drives dismissal of the bridge-update notice.
final bridgeUpdateDismissalProvider =
    NotifierProvider<BridgeUpdateDismissal, Set<String>>(
  BridgeUpdateDismissal.new,
);

/// The bridge's own update as the bridge last told this connection
/// (`stream/bridge/updated`, or the answer to `bridge/update`), from the one
/// replica that keeps it. Null until the bridge says something new.
final bridgeUpdateStreamProvider = StreamProvider<BridgeUpdate?>(
  (ref) => ref.watch(bridgeReplicaProvider).bridgeUpdateStream,
);

/// What the notice atop the conversations says about the PC's bridge.
typedef BridgeUpdateNotice = ({
  /// The bridge's update, or null for a bridge that predates updating itself.
  BridgeUpdate? update,

  /// The version running now.
  String? currentVersion,

  /// What dismissing it remembers.
  String key,
});

/// The bridge-update notice, or null when there is nothing to say (up to
/// date, unknown, or dismissed). The **bridge** owns its update — it checks
/// npm, installs and restarts itself (`bridge/update`) — and the phone only
/// shows it and asks: the latest word from the bridge this connection, else
/// its `bridge/status`.
final bridgeUpdateProvider = Provider<BridgeUpdateNotice?>((ref) {
  final status = ref.watch(bridgeStatusProvider).value;
  if (status == null) return null;
  final update = ref.watch(bridgeUpdateStreamProvider).value ?? status.update;
  final key = switch (update) {
    null => 'from:${status.version}',
    BridgeUpdate(phase: BridgeUpdatePhase.updating) => 'updating',
    BridgeUpdate(phase: BridgeUpdatePhase.failed) =>
      'failed:${update.targetVersion ?? update.latestVersion}',
    BridgeUpdate(available: false) => null,
    _ => update.latestVersion ?? '',
  };
  if (key == null) return null;
  // An update under way is never hidden: the PC is about to drop and return.
  final dismissed = ref.watch(bridgeUpdateDismissalProvider);
  if (key != 'updating' && dismissed.contains(key)) return null;
  return (update: update, currentVersion: status.version, key: key);
});

/// The version this phone asked the bridge to update to, until the bridge is
/// back on it (then the notice says so once).
class BridgeUpdatePending extends Notifier<String?> {
  @override
  String? build() => null;

  /// Remembers the version asked for; null clears it.
  // ignore: use_setters_to_change_properties
  void set(String? version) => state = version;
}

/// Drives [BridgeUpdatePending].
final bridgeUpdatePendingProvider =
    NotifierProvider<BridgeUpdatePending, String?>(BridgeUpdatePending.new);

/// Reactive list of paired trusted devices (PCs), for the UI.
final trustedDevicesProvider = StreamProvider<List<TrustedDevice>>(
  (ref) => ref.watch(trustedDeviceRepositoryProvider).watchDevices(),
);

/// Thrown when `metrics/export` fails, carrying the bridge's own reason so the
/// UI can show it verbatim instead of guessing. (Guessing is exactly what went
/// wrong before: a bridge-side rejection was reported to the user as "make sure
/// you're connected to a PC", which sent them looking at the connection.)
class MetricsExportException implements Exception {
  /// Creates a [MetricsExportException] with the bridge's [message].
  const MetricsExportException(this.message);

  /// The human-readable reason the export failed.
  final String message;

  @override
  String toString() => message;
}

/// Thrown when `metrics/import` is rejected by the bridge, carrying the bridge's
/// reason (e.g. a foreign/edited file, or a missing/wrong passphrase) so the UI
/// can show it verbatim.
class MetricsImportException implements Exception {
  /// Creates a [MetricsImportException] with the bridge's [message].
  const MetricsImportException(this.message);

  /// The human-readable reason the import was rejected.
  final String message;

  @override
  String toString() => message;
}

/// Owns the bridge-reported profile metrics: one [MetricsSnapshot] per PC,
/// keyed by `deviceId`. The **bridge is the source of truth** (these survive an
/// app uninstall, unlike the old phone-local aggregation) — so on every
/// connection the controller re-fetches `metrics/get` and caches it, and the
/// profile derives from the cache. The on-device cache is a display cache only.
///
/// This provider's `build` *is* the async load workflow, so fetching on
/// (re)connect is intentional, not a hidden side effect. Between two
/// connections the snapshot would otherwise never move, so
/// [metricsRefreshIntervalProvider] decides what keeps it current — a poll, the
/// profile re-opening, or nothing but the manual [refresh].
class MetricsController extends AsyncNotifier<Map<String, MetricsSnapshot>> {
  @override
  Future<Map<String, MetricsSnapshot>> build() async {
    final store = ref.read(metricsCacheStoreProvider);
    final cache = await store.readAll();
    // Re-fetch the connected PC's snapshot on each (re)connection; cache it.
    final connected = ref.watch(connectedDeviceProvider).value;
    final interval = ref.watch(metricsRefreshIntervalProvider).duration;
    if (connected != null) {
      if (interval != null) {
        // Fires once per period, then re-schedules via the rebuild refresh()
        // triggers — a self-renewing poll that resets on any manual refresh.
        final timer = Timer.periodic(interval, (_) => refresh());
        ref.onDispose(timer.cancel);
      }
      final snapshot = await _fetch();
      if (snapshot != null && snapshot.deviceId.isNotEmpty) {
        cache[snapshot.deviceId] = snapshot;
        await store.writeOne(snapshot);
      }
    }
    return cache;
  }

  /// Re-fetches the connected PC's snapshot now. Rebuilds via
  /// `ref.invalidateSelf`, so Riverpod keeps the previous data in
  /// `state.value` while `state.isLoading` is true — the stats stay put and
  /// the profile header shows a spinner during the refresh.
  void refresh() => ref.invalidateSelf();

  /// Fetches `metrics/get` for the connected PC, or null when offline / against a
  /// bridge without the handler (degrades to the cached/drift data).
  Future<MetricsSnapshot?> _fetch() async {
    try {
      final response =
          await ref.read(sessionCoordinatorProvider).sendRequest('metrics/get');
      if (response.error != null) return null;
      final result = response.result;
      return result is Map
          ? MetricsSnapshot.fromJson(result.cast<String, dynamic>())
          : null;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('metrics/get failed', error, stackTrace);
      return null;
    }
  }

  /// Requests a sealed, tamper-proof backup of the connected PC's metrics
  /// (`metrics/export`). Returns the blob + a suggested filename. An optional
  /// [passphrase] adds a second lock. Throws [MetricsExportException] carrying
  /// the bridge's reason when it rejects the request, or the transport's when
  /// the PC can't be reached.
  Future<({String blob, String filename, bool passphraseProtected})>
      exportBackup({
    String? passphrase,
  }) async {
    final RpcMessage response;
    try {
      response = await ref.read(sessionCoordinatorProvider).sendRequest(
            'metrics/export',
            passphrase != null && passphrase.isNotEmpty
                ? {'passphrase': passphrase}
                : null,
          );
    } on Object catch (error, stackTrace) {
      AppLogger.warn('metrics/export failed', error, stackTrace);
      throw MetricsExportException(error.toString());
    }
    final error = response.error;
    if (error != null) {
      AppLogger.warn('metrics/export rejected: ${error.message}');
      throw MetricsExportException(error.message);
    }
    final result = response.result;
    final blob = result is Map ? result['blob'] : null;
    final filename = result is Map ? result['filename'] : null;
    if (result is! Map || blob is! String || filename is! String) {
      throw const MetricsExportException('malformed metrics/export response');
    }
    return (
      blob: blob,
      filename: filename,
      passphraseProtected: result['passphraseProtected'] == true,
    );
  }

  /// Sends a previously exported [blob] back to the bridge (`metrics/import`).
  /// On success the merged snapshot refreshes the cache (so the profile updates
  /// immediately) and the number of newly-merged events is returned. Throws
  /// [MetricsImportException] when the bridge rejects it (foreign/edited file, or
  /// a missing/wrong [passphrase]).
  Future<int> importBackup(String blob, {String? passphrase}) async {
    final response = await ref
        .read(sessionCoordinatorProvider)
        .sendRequest('metrics/import', {
      'blob': blob,
      if (passphrase != null && passphrase.isNotEmpty) 'passphrase': passphrase,
    });
    if (response.error != null) {
      throw MetricsImportException(response.error!.message);
    }
    final result = response.result;
    if (result is! Map) return 0;
    final imported = (result['imported'] as num?)?.toInt() ?? 0;
    final snapshotJson = result['snapshot'];
    if (snapshotJson is Map) {
      final snapshot =
          MetricsSnapshot.fromJson(snapshotJson.cast<String, dynamic>());
      if (snapshot.deviceId.isNotEmpty) {
        await ref.read(metricsCacheStoreProvider).writeOne(snapshot);
        final current = state.value ?? const <String, MetricsSnapshot>{};
        state = AsyncData({...current, snapshot.deviceId: snapshot});
      }
    }
    return imported;
  }
}

/// The bridge-reported metrics snapshots, keyed by PC `deviceId` (source of
/// truth for the profile; re-fetched on each connection and cached on-device).
final metricsSnapshotsProvider =
    AsyncNotifierProvider<MetricsController, Map<String, MetricsSnapshot>>(
  MetricsController.new,
);

/// Aggregated profile metrics across all paired PCs, from the bridge snapshot
/// cache (source of truth). Falls back to the local drift aggregation only when
/// the cache is still empty (offline / pre-metrics bridge), so nothing regresses.
/// `autoDispose` so re-opening the profile recomputes.
final profileMetricsProvider =
    FutureProvider.autoDispose<ProfileMetrics>((ref) async {
  final cache = await ref.watch(metricsSnapshotsProvider.future);
  if (cache.isEmpty) return ref.watch(metricsRepositoryProvider).loadMetrics();
  return aggregateSnapshots(cache.values);
});

/// When the user first started using Uxnan, per the bridge-owned ledger —
/// the earliest date any paired PC reports.
///
/// Read straight from the snapshot **cache**, deliberately NOT through
/// [profileMetricsProvider]: that one falls back to aggregating the whole local
/// database when the cache is empty, which is the right price for the profile
/// screen and far too much for one date fragment on the app's first screen.
/// Null until some PC has reported one — callers drop the fragment rather than
/// print a placeholder.
final memberSinceProvider = Provider<DateTime?>((ref) {
  final cache = ref.watch(metricsSnapshotsProvider).value;
  if (cache == null || cache.isEmpty) return null;
  DateTime? earliest;
  for (final snapshot in cache.values) {
    final since = snapshot.toProfileMetrics().memberSince;
    if (since == null) continue;
    if (earliest == null || since.isBefore(earliest)) earliest = since;
  }
  return earliest;
});

/// Metrics scoped to a single PC (its `macDeviceId`), from the bridge snapshot
/// cache; falls back to the local drift aggregation when that PC has no cached
/// snapshot yet.
final pcMetricsProvider =
    FutureProvider.autoDispose.family<ProfileMetrics, String>(
  (ref, deviceId) async {
    final cache = await ref.watch(metricsSnapshotsProvider.future);
    final snapshot = cache[deviceId];
    return snapshot?.toProfileMetrics() ??
        ref.watch(metricsRepositoryProvider).loadMetrics(deviceId: deviceId);
  },
);

/// Query for the activity heatmap: which metric, which calendar year, and an
/// optional PC scope (null = all PCs).
typedef HeatmapQuery = ({ActivityMetric metric, int year, String? deviceId});

/// Activity counts bucketed by local day for the heatmap, for a given
/// [HeatmapQuery]. Derived from the bridge snapshot cache; falls back to the
/// local drift aggregation when the cache is empty. Empty days are absent.
final activityHeatmapProvider = FutureProvider.autoDispose
    .family<Map<DateTime, int>, HeatmapQuery>((ref, query) async {
  final from = DateTime(query.year);
  final to = DateTime(query.year + 1).subtract(const Duration(milliseconds: 1));
  final cache = await ref.watch(metricsSnapshotsProvider.future);
  final scoped = query.deviceId == null
      ? cache.values.toList()
      : [if (cache[query.deviceId] != null) cache[query.deviceId]!];
  if (scoped.isEmpty) {
    return ref.watch(metricsRepositoryProvider).activityByDay(
          from: from,
          to: to,
          metric: query.metric,
          deviceId: query.deviceId,
        );
  }
  return aggregateActivity(scoped, year: query.year, metric: query.metric);
});

/// The user's chosen profile avatar (default person / preset icon / picked
/// image). Persisted; defaults to the fallback glyph, then hydrates.
class ProfileAvatarSetting extends Notifier<ProfileAvatar> {
  @override
  ProfileAvatar build() {
    unawaited(_hydrate());
    return const ProfileAvatar.fallback();
  }

  Future<void> _hydrate() async {
    final stored = await ref.read(profilePreferencesStoreProvider).readAvatar();
    if (stored != null && stored != state) state = stored;
  }

  /// Persists and applies the avatar.
  Future<void> set(ProfileAvatar avatar) async {
    if (avatar == state) return;
    state = avatar;
    await ref.read(profilePreferencesStoreProvider).writeAvatar(avatar);
  }
}

/// The user's chosen profile avatar (persisted).
final profileAvatarProvider =
    NotifierProvider<ProfileAvatarSetting, ProfileAvatar>(
  ProfileAvatarSetting.new,
);

/// The providers the profile requests usage for. The bridge returns
/// `notInstalled` for any not set up on the PC (a fast, network-free path), so
/// listing all is cheap; the UI hides the not-installed ones.
const List<String> _usageProviderIds = [
  'codex',
  'claude',
  'copilot',
  'grok',
  'antigravity',
  'opencode',
];

/// The usage auto-refresh interval (persisted; default every 5 min). Only
/// controls background polling — the data itself is kept in memory.
class UsageRefreshIntervalSetting extends Notifier<UsageRefreshInterval> {
  @override
  UsageRefreshInterval build() {
    unawaited(_hydrate());
    return UsageRefreshInterval.manual;
  }

  Future<void> _hydrate() async {
    final stored = await ref
        .read(profilePreferencesStoreProvider)
        .readUsageRefreshInterval();
    final value = UsageRefreshIntervalX.fromName(stored);
    if (value != state) state = value;
  }

  /// Persists and applies the auto-refresh interval.
  Future<void> set(UsageRefreshInterval interval) async {
    if (interval == state) return;
    state = interval;
    await ref
        .read(profilePreferencesStoreProvider)
        .writeUsageRefreshInterval(interval.name);
  }
}

/// The persisted usage auto-refresh interval.
final usageRefreshIntervalProvider =
    NotifierProvider<UsageRefreshIntervalSetting, UsageRefreshInterval>(
  UsageRefreshIntervalSetting.new,
);

/// The metrics refresh mode (persisted; default
/// [MetricsRefreshInterval.automatic]).
/// Picks what happens between a (re)connection and a manual refresh — both of
/// which always fetch, whatever the mode.
class MetricsRefreshIntervalSetting extends Notifier<MetricsRefreshInterval> {
  @override
  MetricsRefreshInterval build() {
    unawaited(_hydrate());
    return MetricsRefreshInterval.automatic;
  }

  Future<void> _hydrate() async {
    final stored = await ref
        .read(profilePreferencesStoreProvider)
        .readMetricsRefreshInterval();
    final value = MetricsRefreshIntervalX.fromName(stored);
    if (value != state) state = value;
  }

  /// Persists and applies the metrics refresh mode.
  Future<void> set(MetricsRefreshInterval interval) async {
    if (interval == state) return;
    state = interval;
    await ref
        .read(profilePreferencesStoreProvider)
        .writeMetricsRefreshInterval(interval.name);
  }
}

/// The persisted metrics refresh mode.
final metricsRefreshIntervalProvider =
    NotifierProvider<MetricsRefreshIntervalSetting, MetricsRefreshInterval>(
  MetricsRefreshIntervalSetting.new,
);

/// Per-provider usage/quota (`agent/usageStats`) for the connected PC. Kept
/// alive (NOT autoDispose) so scrolling the profile never reloads it;
/// auto-polls on the configured interval while connected, and exposes a manual
/// [refresh]. Degrades to an empty list when offline or against a bridge
/// without the handler.
class UsageStatsController extends AsyncNotifier<List<ProviderUsage>> {
  @override
  Future<List<ProviderUsage>> build() async {
    final connected = ref.watch(connectedDeviceProvider).value;
    final interval = ref.watch(usageRefreshIntervalProvider).duration;
    if (connected == null) return const [];
    if (interval != null) {
      // Fires once per period, then re-schedules via the rebuild refresh()
      // triggers — a self-renewing poll that resets on any manual refresh.
      final timer = Timer.periodic(interval, (_) => refresh());
      ref.onDispose(timer.cancel);
    }
    return _fetch();
  }

  Future<List<ProviderUsage>> _fetch() async {
    final connected = ref.read(connectedDeviceProvider).value;
    if (connected == null) return const [];
    try {
      final response = await ref.read(sessionCoordinatorProvider).sendRequest(
        'agent/usageStats',
        {'providers': _usageProviderIds},
      );
      final result = response.result;
      if (result is! Map) return const [];
      final list = result['usage'];
      if (list is! List) return const [];
      return list
          .whereType<Map<dynamic, dynamic>>()
          .map((m) => ProviderUsage.fromJson(m.cast<String, dynamic>()))
          .whereType<ProviderUsage>()
          .toList();
    } on Object {
      // Old bridge (no handler → error) or a transient failure: show nothing.
      return const [];
    }
  }

  /// Re-fetches now. Rebuilds via `ref.invalidateSelf`, so Riverpod keeps the
  /// previous data in `state.value` while `state.isLoading` is true — the cards
  /// stay put and the header shows a spinner during the refresh.
  void refresh() => ref.invalidateSelf();

  /// Redeems one of [provider]'s rate-limit resets on the connected PC
  /// (`usage/redeemReset`; the resets the bridge can spend — Codex's) —
  /// [creditId], or the soonest-expiring one — and takes the fresh usage it
  /// answers with.
  /// [attempt] names this try, so a retry after a lost answer never spends a
  /// second reset. Throws [UsageRedeemException] with the bridge's reason.
  Future<void> redeemReset(
    UsageProvider provider, {
    required String attempt,
    String? creditId,
  }) async {
    final RpcMessage response;
    try {
      response = await ref.read(sessionCoordinatorProvider).sendRequest(
        'usage/redeemReset',
        {
          'provider': provider.name,
          'idempotencyKey': attempt,
          if (creditId != null) 'creditId': creditId,
        },
      );
    } on Object catch (error) {
      throw UsageRedeemException(error.toString());
    }
    final error = response.error;
    if (error != null) throw UsageRedeemException(error.message);
    final result = response.result;
    final fresh = result is Map
        ? ProviderUsage.fromJson(result.cast<String, dynamic>())
        : null;
    if (fresh == null) return;
    final current = state.value ?? const <ProviderUsage>[];
    state = AsyncData([
      for (final u in current)
        if (u.provider == fresh.provider) fresh else u,
    ]);
  }
}

/// Thrown when the bridge could not redeem a rate-limit reset, carrying its
/// reason for the UI to show.
class UsageRedeemException implements Exception {
  /// Creates a [UsageRedeemException] with the bridge's [message].
  const UsageRedeemException(this.message);

  /// Why the redeem failed.
  final String message;

  @override
  String toString() => message;
}

/// What the agents on each PC spent (`usage/summary`), keyed by the PC's
/// `macDeviceId`. The connected PC is asked for its last
/// [kUsageSummaryDays] days on every (re)connection and on [refresh]; the
/// others come from the on-device cache, so the all-PCs spend still adds a PC
/// that is off right now. Degrades to the cache against a bridge without the
/// method.
class UsageSummariesController
    extends AsyncNotifier<Map<String, UsageSummary>> {
  @override
  Future<Map<String, UsageSummary>> build() async {
    final store = ref.read(usageSummaryCacheStoreProvider);
    final cache = await store.readAll();
    final connected = ref.watch(connectedDeviceProvider).value;
    if (connected == null) return cache;
    final fresh = await _fetch();
    if (fresh != null) {
      cache[connected.macDeviceId] = fresh;
      await store.writeOne(connected.macDeviceId, fresh);
    }
    return cache;
  }

  Future<UsageSummary?> _fetch() async {
    try {
      final response = await ref
          .read(sessionCoordinatorProvider)
          .sendRequest('usage/summary', {'days': kUsageSummaryDays});
      final result = response.result;
      if (response.error != null || result is! Map) return null;
      return UsageSummary.fromJson(result.cast<String, dynamic>());
    } on Object catch (error, stackTrace) {
      AppLogger.warn('usage/summary failed', error, stackTrace);
      return null;
    }
  }

  /// Asks the connected PC again. Riverpod keeps the previous value while
  /// loading, so the chart stays put.
  void refresh() => ref.invalidateSelf();
}

/// How many days of spend each PC is asked for: the longest period shown.
const int kUsageSummaryDays = 90;

/// What the agents on each PC spent, keyed by PC (kept alive).
final usageSummariesProvider =
    AsyncNotifierProvider<UsageSummariesController, Map<String, UsageSummary>>(
  UsageSummariesController.new,
);

/// Per-provider usage/quota for the connected PC (kept alive; auto-polls).
final usageStatsProvider =
    AsyncNotifierProvider<UsageStatsController, List<ProviderUsage>>(
  UsageStatsController.new,
);

/// Classifies inbound bridge notifications into domain events.
final incomingMessageProcessorProvider =
    Provider<IncomingMessageProcessor>((ref) {
  return const IncomingMessageProcessor();
});

/// Process-wide broadcast bus for `git/status` updates. Producers
/// ([GitActionManager] after every commit/push/pull/etc, [FileBrowserManager]
/// on its own refresh) `emit` a [GitStatusChange] here; consumers
/// (the file browser, today) repaint from the payload without re-fetching.
///
/// One instance per app, disposed with the providers.
final gitStatusBusProvider = Provider<GitStatusBus>((ref) {
  final bus = GitStatusBus();
  ref.onDispose(bus.dispose);
  return bus;
});

/// Actions taken while their PC was out of reach, waiting to be sent to it
/// (architecture/02a §5.8.17).
final actionOutboxProvider = Provider<ActionOutbox>(
  (ref) => ActionOutbox(
    repository: ref.watch(bridgeReplicaRepositoryProvider),
  ),
);

/// What the bridge measured about each ended turn — its file changes and the
/// usage limit it ended on — and the actions on them (architecture/02a
/// §5.8.7, §5.8.14).
final turnOutcomeManagerProvider = Provider<TurnOutcomeManager>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final processor = ref.watch(incomingMessageProcessorProvider);
  final manager = TurnOutcomeManager(
    sendRequest: coordinator.sendRequest,
    domainEvents: processor.bind(coordinator.incomingMessages),
  );
  ref.onDispose(manager.dispose);
  return manager;
});

/// Every known turn's outcome, by turn id.
final turnOutcomesProvider = StreamProvider<Map<String, TurnOutcome>>(
  (ref) => ref.watch(turnOutcomeManagerProvider).outcomesStream,
);

/// Coordinates threads and the active conversation timeline.
final threadManagerProvider = Provider<ThreadManager>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final processor = ref.watch(incomingMessageProcessorProvider);
  final manager = ThreadManager(
    threadRepository: ref.watch(threadRepositoryProvider),
    messageRepository: ref.watch(messageRepositoryProvider),
    domainEvents: processor.bind(coordinator.incomingMessages),
    sendRequest: coordinator.sendRequest,
    // Every (re)established channel re-syncs the active thread: the bridge's
    // catch-up replay is a bounded window, so a long disconnection mid-turn is
    // only recoverable through a `turn/list` re-pull.
    connectionPhases: coordinator.connectionPhaseStream,
    // A reply in a thread the user isn't viewing is marked unread.
    foregroundThreadId: () => ref.read(foregroundThreadProvider),
    // A thread another client starts is filed under the PC we are on.
    currentDeviceId: () => ref.read(connectedDeviceProvider).value?.macDeviceId,
    // Renames, archives and deletes made while the PC is out of reach wait
    // here, and the replica sends them first when it is back.
    outbox: ref.watch(actionOutboxProvider),
    // Every page of turns read also carries their changes and usage limits.
    turnOutcomes: ref.watch(turnOutcomeManagerProvider),
  );
  ref.onDispose(manager.dispose);
  return manager;
});

/// This phone's name, the same on every PC it is paired to.
final phoneNameManagerProvider = Provider<PhoneNameManager>((ref) {
  final manager = PhoneNameManager(
    repository: ref.watch(phoneProfileRepositoryProvider),
  );
  ref.onDispose(manager.dispose);
  return manager;
});

/// What this phone is (its default name, model, platform and versions).
final phoneDetailsProvider = FutureProvider<PhoneDetails>(
  (ref) => ref.watch(phoneNameManagerProvider).details(),
);

/// The name this phone goes by (`null` until it is known).
final phoneNameProvider = StreamProvider<String?>(
  (ref) => ref.watch(phoneNameManagerProvider).nameStream,
);

/// The one name this person goes by in the app: this phone's name, the same
/// on every paired PC (desktop and bridge show it), or the device's own name
/// until one is set. Null only before either has loaded.
final shownPhoneNameProvider = Provider<String?>(
  (ref) =>
      ref.watch(phoneNameProvider).value ??
      ref.watch(phoneDetailsProvider).value?.defaultName,
);

/// This phone's copy of the connected PC's bridge — its conversations,
/// projects, start folder and who is connected — kept converged by revision
/// (architecture/02a §5.8.17).
final bridgeReplicaProvider = Provider<BridgeReplica>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final processor = ref.watch(incomingMessageProcessorProvider);
  final replica = BridgeReplica(
    repository: ref.watch(bridgeReplicaRepositoryProvider),
    threadManager: ref.watch(threadManagerProvider),
    sendRequest: coordinator.sendRequest,
    domainEvents: processor.bind(coordinator.incomingMessages),
    connectionPhases: coordinator.connectionPhaseStream,
    currentDeviceId: () => ref.read(connectedDeviceProvider).value?.macDeviceId,
    outbox: ref.watch(actionOutboxProvider),
    phoneName: ref.watch(phoneNameManagerProvider),
    pcs: ref.watch(trustedDeviceRepositoryProvider),
    // The PC published new addresses: a relay session tries them.
    onHostsChanged: coordinator.handlePcAddressesChanged,
  );
  ref.onDispose(replica.dispose);
  return replica;
});

/// The connected PC's relay as its bridge reports it, and the `relay/*`
/// actions the phone can ask for (architecture/02a §5.10).
final relayManagerProvider = Provider<RelayManager>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final processor = ref.watch(incomingMessageProcessorProvider);
  final manager = RelayManager(
    sendRequest: coordinator.sendRequest,
    sendCloudflareRequest: (method, [params]) => coordinator.sendRequest(
      method,
      params,
      RelayManager.cloudflareTimeout,
    ),
    domainEvents: processor.bind(coordinator.incomingMessages),
    connectionPhases: coordinator.connectionPhaseStream,
    currentDeviceId: () => ref.read(connectedDeviceProvider).value?.macDeviceId,
    outbox: ref.watch(actionOutboxProvider),
  );
  ref.onDispose(manager.dispose);
  return manager;
});

/// The connected PC's shared links and the `share/*` actions the phone can
/// ask for (architecture/02a §5.10.4).
final shareManagerProvider = Provider<ShareManager>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final processor = ref.watch(incomingMessageProcessorProvider);
  final manager = ShareManager(
    sendRequest: coordinator.sendRequest,
    sendUploadRequest: (method, [params]) => coordinator.sendRequest(
      method,
      params,
      ShareManager.uploadTimeout,
    ),
    domainEvents: processor.bind(coordinator.incomingMessages),
    connectionPhases: coordinator.connectionPhaseStream,
  );
  ref.onDispose(manager.dispose);
  return manager;
});

/// The connected PC's shared links (`null` while unknown).
final shareListProvider = StreamProvider<ShareList?>(
  (ref) => ref.watch(shareManagerProvider).listStream,
);

/// The connected PC's relay status (`null` while unknown).
final relayStatusProvider = StreamProvider<RelayStatus?>(
  (ref) => ref.watch(relayManagerProvider).statusStream,
);

/// The relay switch this phone keeps for the PC with this `macDeviceId` until
/// it is reachable (`true` on, `false` off), or `null` when none is waiting.
///
/// Re-read whenever the connected PC changes — reconnecting is when a kept
/// switch is sent — and invalidated by the screen that keeps a new one.
final pendingRelaySwitchProvider =
    FutureProvider.family<bool?, String>((ref, deviceId) {
  ref.watch(connectedDeviceProvider);
  return ref.watch(relayManagerProvider).pendingEnabled(deviceId);
});

/// What the "remote access" hint on a PC suggests.
enum RemoteAccessHint {
  /// The PC has no relay: set one up.
  setUp,

  /// The PC has a relay that is switched off: turn it on.
  turnOn,
}

/// The PCs (by `macDeviceId`) whose remote-access hint the person dismissed,
/// persisted so the hint never returns for them. `null` until read from
/// storage, so a dismissed hint does not flash in on a cold start.
class RemoteAccessHintDismissal extends Notifier<Set<String>?> {
  @override
  Set<String>? build() {
    unawaited(_hydrate());
    return null;
  }

  Future<void> _hydrate() async {
    Set<String> stored;
    try {
      stored = await ref.read(remoteAccessHintStoreProvider).readDismissed();
    } on Object catch (error, stackTrace) {
      AppLogger.warn('Reading the dismissed hints failed', error, stackTrace);
      stored = const {};
    }
    if (!ref.mounted) return;
    state = {...?state, ...stored};
  }

  /// Hides the hint for the PC [deviceId] for good.
  Future<void> dismiss(String deviceId) async {
    final next = {...?state, deviceId};
    state = next;
    await ref.read(remoteAccessHintStoreProvider).writeDismissed(next);
  }
}

/// Drives the dismissal of the remote-access hint.
final remoteAccessHintDismissalProvider =
    NotifierProvider<RemoteAccessHintDismissal, Set<String>?>(
  RemoteAccessHintDismissal.new,
);

/// Whether to suggest remote access for the PC [deviceId], and which step.
///
/// Only while this phone reaches that PC **directly** (LAN or Tailscale) —
/// the moment the person can act on it from the phone — and only when the PC
/// has no relay (`BridgeSettings.relay`, mirrored on the PC's record) or has
/// it switched off. Never once dismissed for that PC. `null` = no hint.
final remoteAccessHintProvider =
    Provider.family<RemoteAccessHint?, String>((ref, deviceId) {
  final connected = ref.watch(connectedDeviceProvider).value;
  if (connected?.macDeviceId != deviceId) return null;
  final route = ref.watch(connectedRouteProvider).value;
  if (route != ConnectionRoute.lan && route != ConnectionRoute.tailscale) {
    return null;
  }
  final dismissed = ref.watch(remoteAccessHintDismissalProvider);
  if (dismissed == null || dismissed.contains(deviceId)) return null;
  final devices = ref.watch(trustedDevicesProvider).value;
  final device = devices?.firstWhereOrNull((d) => d.macDeviceId == deviceId);
  if (device == null) return null;
  final relay = device.relay;
  if (relay == null) return RemoteAccessHint.setUp;
  return relay.enabled ? null : RemoteAccessHint.turnOn;
});

/// The phones paired to the connected PC (this one among them).
final pairedPhonesProvider = StreamProvider<List<PairedPhone>>(
  (ref) => ref.watch(bridgeReplicaProvider).devicesStream,
);

/// Who is connected to the connected PC's bridge right now.
final bridgePresenceProvider = StreamProvider<List<ClientPresence>>(
  (ref) => ref.watch(bridgeReplicaProvider).presenceStream,
);

/// The agent sessions the connected PC's desktop terminals hold, by
/// `agentId:sessionId` (architecture/02a §5.8.19).
final agentSessionHoldsProvider = StreamProvider<Map<String, AgentSessionHold>>(
  (ref) => ref.watch(bridgeReplicaProvider).holdsStream,
);

/// The terminal holding a conversation's session, if one does: while it
/// holds it, no turn runs here and the conversation offers to take it back.
final threadHoldProvider =
    Provider.family<AgentSessionHold?, String>((ref, threadId) {
  final holds = ref.watch(agentSessionHoldsProvider).value ?? const {};
  for (final hold in holds.values) {
    if (hold.threadId == threadId) return hold;
  }
  return null;
});

/// Every agent's own sessions in a folder of the connected PC, that no
/// conversation continues yet — the ones a new conversation can pick up.
///
/// The one owner of that list: the new-conversation screen counts it, the
/// catalog's *Agent sessions* view shows it. While the bridge names untitled
/// sessions it asks again ([followSessionTitles]); the follow-up stops with
/// the last listener, and invalidating the provider starts the count over.
final agentSessionsProvider =
    StreamProvider.autoDispose.family<AgentSessionList, String>(
  (ref, cwd) {
    if (!ref.watch(bridgeSupportsAgentSessionsProvider)) {
      return Stream.value(const AgentSessionList(sessions: [], unlisted: []));
    }
    final replica = ref.watch(bridgeReplicaProvider);
    var active = true;
    ref.onDispose(() => active = false);
    return followSessionTitles(
      () async {
        final list = await replica.listAgentSessions(cwd);
        return AgentSessionList(
          sessions: [
            for (final s in list.sessions)
              if (s.threadId == null) s,
          ],
          unlisted: list.unlisted,
        );
      },
      isActive: () => active,
    );
  },
);

/// Whether Uxnan Desktop is connected to the connected PC's bridge.
final desktopLinkedProvider = Provider<ClientPresence?>((ref) {
  final clients = ref.watch(bridgePresenceProvider).value ?? const [];
  for (final client in clients) {
    if (client.kind == ClientKind.desktop) return client;
  }
  return null;
});

/// The connected PC's shared start folder (where exploring for a new project
/// begins), when known.
final bridgeHomeProvider = StreamProvider<String?>(
  (ref) => ref.watch(bridgeReplicaProvider).homeStream,
);

/// The connected PC's keep-awake and default link lifetime (shared settings
/// its bridge owns), when known.
final pcPreferencesProvider = StreamProvider<PcPreferences?>(
  (ref) => ref.watch(bridgeReplicaProvider).preferencesStream,
);

/// Set of thread ids with an unread agent reply, for the list's unread style.
final unreadThreadsProvider = StreamProvider<Set<String>>(
  (ref) => ref.watch(threadManagerProvider).unreadStream,
);

/// Whether the thread with the given id has an unread agent reply.
final unreadForProvider = Provider.family<bool, String>(
  (ref, threadId) =>
      ref.watch(unreadThreadsProvider).value?.contains(threadId) ?? false,
);

/// Reactive list of threads, for the UI.
final threadsProvider = StreamProvider<List<Thread>>(
  (ref) => ref.watch(threadManagerProvider).threadsStream,
);

/// Map of threadId → live [ThreadActivity] (running/error); idle threads are
/// absent. Drives the per-thread activity indicator on the list.
final threadActivityProvider = StreamProvider<Map<String, ThreadActivity>>(
  (ref) => ref.watch(threadManagerProvider).activityStream,
);

/// The live activity for one thread (idle when not present in the map).
final threadActivityForProvider =
    Provider.family<ThreadActivity, String>((ref, threadId) {
  final map = ref.watch(threadActivityProvider).value;
  return map?[threadId] ?? ThreadActivity.idle;
});

/// Threads whose agent has asked the user something and is holding the turn,
/// keyed by thread id.
final awaitingInputProvider = StreamProvider<Map<String, Set<String>>>(
  (ref) => ref.watch(threadManagerProvider).awaitingInputStream,
);

/// Whether this thread's agent is holding a turn on the user's answer.
final threadAwaitingInputProvider = Provider.family<bool, String>(
  (ref, threadId) =>
      ref.watch(awaitingInputProvider).value?[threadId]?.isNotEmpty ?? false,
);

/// The PC's own non-archived threads, from the local cache — so the overview
/// can describe a PC that is not connected right now.
///
/// Only threads **explicitly tagged** with [deviceId] count. Untagged legacy
/// threads (written before the device tag existed, and re-tagged on the next
/// connected refresh) are deliberately left out: the threads list shows them
/// under every PC, which is right for browsing and wrong for a count — each one
/// would be counted once per paired machine.
final deviceThreadsProvider =
    Provider.family<List<Thread>, String>((ref, deviceId) {
  final threads = ref.watch(threadsProvider).value ?? const <Thread>[];
  return threads
      .where(
        (t) => t.deviceId == deviceId && t.status != ThreadStatus.archived,
      )
      .toList();
});

/// How many conversations the phone knows for this PC. See
/// [deviceThreadsProvider] for what is counted.
final deviceThreadCountProvider = Provider.family<int, String>(
  (ref, deviceId) => ref.watch(deviceThreadsProvider(deviceId)).length,
);

/// How many of this PC's agents are producing a turn **right now**.
///
/// Live state, not history: it is the number that makes a device card worth
/// looking at twice, and it drops back to 0 (and hides its own line) the moment
/// the turns end.
final deviceWorkingCountProvider = Provider.family<int, String>(
  (ref, deviceId) {
    final activity = ref.watch(threadActivityProvider).value ??
        const <String, ThreadActivity>{};
    return ref
        .watch(deviceThreadsProvider(deviceId))
        .where((t) => activity[t.id] == ThreadActivity.running)
        .length;
  },
);

/// Map of threadId → its live message queue (the follow-ups sent while a turn
/// was in flight); threads with nothing waiting are absent.
final threadQueuesProvider = StreamProvider<Map<String, ThreadQueueState>>(
  (ref) => ref.watch(threadManagerProvider).queuesStream,
);

/// The message queue for one thread (empty when nothing is waiting).
final threadQueueForProvider =
    Provider.family<ThreadQueueState, String>((ref, threadId) {
  final map = ref.watch(threadQueuesProvider).value;
  return map?[threadId] ?? ThreadQueueState.empty;
});

/// Thread ids whose in-flight state has been confirmed on this connection.
final turnStateKnownProvider = StreamProvider<Set<String>>(
  (ref) => ref.watch(threadManagerProvider).turnStateKnownStream,
);

/// Whether a thread **might** have a turn running — true while a turn is
/// confirmed in flight, AND during the window after opening the app or
/// reconnecting where the bridge has not told us yet.
///
/// Hedging toward "busy" is deliberate, because the two mistakes are not
/// symmetric. Assuming busy when the thread is idle costs nothing: the action
/// reads "Queue message", the user taps it, the bridge finds no turn and runs
/// it immediately. Assuming idle when a turn IS running is the one that
/// stings — the user is told the message goes now, and the bridge queues it.
final threadMaybeBusyProvider = Provider.family<bool, String>((ref, threadId) {
  final activity = ref.watch(threadActivityForProvider(threadId));
  if (activity == ThreadActivity.running) return true;
  final known = ref.watch(turnStateKnownProvider).value ?? const <String>{};
  return !known.contains(threadId);
});

/// Map of threadId → most recent turn token usage, for the context indicator.
final contextUsageProvider =
    StreamProvider<Map<String, ({int tokens, int? contextWindow})>>(
  (ref) => ref.watch(threadManagerProvider).contextUsageStream,
);

/// Token usage for one thread (null until its first turn completes).
final contextUsageForProvider =
    Provider.family<({int tokens, int? contextWindow})?, String>((
  ref,
  threadId,
) {
  return ref.watch(contextUsageProvider).value?[threadId];
});

/// The timeline of the conversation in front — the one the thread manager is
/// showing. The source of [threadTimelineProvider]; a screen reads that.
final activeTimelineProvider = StreamProvider<TurnTimelineSnapshot>(
  (ref) => ref.watch(threadManagerProvider).timelineStream,
);

/// The timeline of the conversation [threadId]: the one in front when it is
/// that conversation, loading otherwise.
///
/// A conversation screen reads its OWN timeline, never "whatever is in
/// front". Two can be mounted at once — a notification's conversation pushed
/// over the one you were reading — and the one underneath used to render the
/// other's messages under its own title once you went back.
///
/// The stream delivers a new timeline a moment after the manager made it, so
/// a screen that has just opened its conversation would build its first frame
/// from the PREVIOUS one and show a loader over messages already in memory.
/// The manager's current timeline is read directly when it is this
/// conversation's and the stream has not caught up yet.
final threadTimelineProvider =
    Provider.family<AsyncValue<TurnTimelineSnapshot>, String>((ref, threadId) {
  final active = ref.watch(activeTimelineProvider);
  if (active.hasError) return active;
  if (active.value?.threadId == threadId) return active;
  final current = ref.read(threadManagerProvider).timeline;
  return current.threadId == threadId
      ? AsyncData<TurnTimelineSnapshot>(current)
      : const AsyncLoading<TurnTimelineSnapshot>();
});

/// The scroll-rail anchors of the conversation [threadId] (one per user
/// message), derived and memoized off [threadTimelineProvider] so the mapping
/// runs once per timeline change rather than on every conversation rebuild,
/// and stays unit-testable.
final railAnchorsProvider =
    Provider.family<RailAnchors, String>((ref, threadId) {
  final messages = ref.watch(threadTimelineProvider(threadId)).value?.messages;
  return messages == null ? RailAnchors.empty : deriveRailAnchors(messages);
});

/// The thread with the given id (from the reactive thread list), for the UI.
final threadByIdProvider = Provider.family<Thread?, String>((ref, threadId) {
  final threads = ref.watch(threadsProvider).value ?? const <Thread>[];
  for (final thread in threads) {
    if (thread.id == threadId) return thread;
  }
  return null;
});

/// The projects of the PC with this device id — its bridge registry, the same
/// list Uxnan Desktop shows (architecture/02a §5.8.17) — from this phone's
/// replica, which keeps one per PC, so they show offline too and every change
/// on either side arrives live.
///
/// By PC, never "the connected one": browsing one PC while connected to
/// another listed the connected PC's empty projects among the browsed PC's
/// folders.
final projectsProvider =
    StreamProvider.family<List<Project>, String>((ref, deviceId) {
  return ref.watch(bridgeReplicaProvider).projectsOf(deviceId);
});

/// Which folders are worktrees of which repository (`git/worktrees`).
///
/// Asked about the folders that are actually **on the list** — the distinct
/// `cwd`s of this PC's conversations — not about the bridge's configured roots.
/// That distinction is the whole provider: `workspaceRoots` is optional and
/// frequently empty (a conversation can be started anywhere via the folder
/// picker), so keying this on `project/list` meant the hierarchy silently never
/// appeared for anyone who had not configured a root. It did exactly that on
/// the first machine it met.
///
/// One reply names **every** sibling of its repository, so the loop skips any
/// folder a previous reply already covered: ten worktrees of one repo cost one
/// call, not ten.
///
/// **An older bridge does not have the method** and answers "method not
/// found"; [ThreadManager.loadWorktrees] turns that into an empty list, this
/// table stays empty, and the folder list falls back to exactly the flat
/// behaviour it had before — no error, no guess. That is why the hierarchy is
/// never inferred from path prefixes: a worktree can live anywhere, and the
/// ones grouped under the folder uxnan manages share a prefix with worktrees of
/// OTHER repositories — so a prefix would be a guess wearing the clothes of a
/// fact.
final workspaceRepoTableProvider = FutureProvider<Map<String, WorkspaceRepo>>((
  ref,
) async {
  ref.watch(connectedDeviceProvider);
  // Re-asks only when the SET of folders changes, not on every thread update —
  // a list that re-queried git each time a turn streamed would be a storm.
  final folders = ref.watch(workspaceCwdsProvider);
  if (folders.isEmpty) return const {};

  final manager = ref.watch(threadManagerProvider);
  final table = <String, WorkspaceRepo>{};
  for (final cwd in folders.split('\n')) {
    if (cwd.isEmpty) continue;
    if (table.containsKey(normalizeWorkspacePath(cwd))) continue;
    final entries = await manager.loadWorktrees(cwd);
    table.addAll(buildWorkspaceRepoTable({cwd: entries}));
  }
  return table;
});

/// The distinct folders the CONNECTED PC's conversations run in, sorted and
/// joined — the only folders its bridge can answer `git/worktrees` about. The
/// phone keeps every paired PC's conversations, and asking one PC about
/// another's paths grouped folders that merely share a path.
///
/// A `String` on purpose: Riverpod compares with `==`, and a fresh `List` is
/// never equal to the previous one, so a list-valued provider would re-run
/// every dependent on every rebuild.
final workspaceCwdsProvider = Provider<String>((ref) {
  final connected = ref.watch(connectedDeviceProvider).value?.macDeviceId;
  if (connected == null) return '';
  final threads = ref.watch(threadsProvider).value ?? const <Thread>[];
  final cwds = <String>{};
  for (final thread in threads) {
    if (thread.deviceId != null && thread.deviceId != connected) continue;
    final cwd = thread.cwd;
    if (cwd != null && cwd.isNotEmpty) cwds.add(cwd);
  }
  final sorted = cwds.toList()..sort();
  return sorted.join('\n');
});

/// Navigates the bridge's browse roots (`workspace/browseDirs`) for the
/// folder picker in the new-conversation flow.
final workspaceBrowserProvider = Provider<WorkspaceBrowser>(
  (ref) => WorkspaceBrowser(ref.watch(sessionCoordinatorProvider).sendRequest),
);

/// The bridge's agents (`agent/list`) for the new-conversation flow.
/// Re-fetched on connected-device change so a newly
/// wired agent on an updated bridge shows up without a cold app restart.
final agentsProvider = FutureProvider<List<AgentDescriptor>>((ref) {
  // An agent installed (or removed) on the PC while connected re-reads it.
  ref
    ..watch(connectedDeviceProvider)
    ..watch(agentsChangedProvider);
  return ref.watch(threadManagerProvider).loadAgents();
});

/// Counts `stream/agents/updated` from the connected PC (an agent CLI was
/// installed or removed there), so the agent list re-reads itself.
final agentsChangedProvider = StreamProvider<int>((ref) {
  var changes = 0;
  return ref.watch(bridgeReplicaProvider).agentsChanged.map((_) => ++changes);
});

/// The version of an agent's CLI on the connected PC, or null while unknown.
final agentVersionProvider = Provider.family<String?, String>((ref, agentId) {
  final agents = ref.watch(agentsProvider).value ?? const <AgentDescriptor>[];
  for (final agent in agents) {
    if (agent.agentId == agentId) return agent.update?.installedVersion;
  }
  return null;
});

/// The models a given agent reports (`agent/models`), for the model picker.
/// The list comes from the agent's own CLI, so it is asked again when the
/// connected device changes and when that CLI changes version on the PC.
final agentModelsProvider = FutureProvider.family<List<AgentModel>, String>(
  (ref, agentId) {
    ref
      ..watch(connectedDeviceProvider)
      ..watch(agentVersionProvider(agentId));
    return ref.watch(threadManagerProvider).loadModels(agentId);
  },
);

/// The special ("slash") commands a given agent reports (`agent/commands`), for
/// the composer's `/` palette. Keyed by agent + the thread/project `cwd` so a
/// project's own custom commands are discovered alongside user-level ones.
/// Re-fetched when the connected device or the CLI's version changes —
/// mirroring [agentModelsProvider].
final agentCommandsProvider =
    FutureProvider.family<List<AgentCommand>, ({String agentId, String? cwd})>(
  (ref, arg) {
    ref
      ..watch(connectedDeviceProvider)
      ..watch(agentVersionProvider(arg.agentId));
    return ref
        .watch(threadManagerProvider)
        .loadCommands(arg.agentId, cwd: arg.cwd);
  },
);

/// The sanitized auth status the bridge reports for an agent (`auth/status`),
/// or null when unavailable (offline, or an older bridge). Drives the
/// "requires login" banner on the conversation screen. Resolves to an
/// AsyncError while offline; consumers read `.value` so a missing status simply
/// shows no banner.
/// A tick [authStatusProvider] watches so it can be re-fetched on demand. The
/// PC's per-agent sign-in state can change WITHOUT any phone-side connection
/// change (the user logs the CLI in/out on the PC), so bumping this on app
/// resume re-queries `auth/status` and clears a stale "not signed in" state.
class AuthStatusRefresh extends Notifier<int> {
  @override
  int build() => 0;

  /// Forces every [authStatusProvider] to re-fetch.
  void bump() => state = state + 1;
}

/// Drives on-demand refresh of [authStatusProvider].
final authStatusRefreshProvider =
    NotifierProvider<AuthStatusRefresh, int>(AuthStatusRefresh.new);

/// The sanitized per-agent auth status (`auth/status`), or null when unknown.
/// Re-fetched whenever [authStatusRefreshProvider] bumps (e.g. on app resume),
/// so a sign-in/out done on the PC is picked up without a phone reconnect.
final authStatusProvider = FutureProvider.family<AuthStatus?, String>(
  (ref, agentId) {
    // Re-fetch whenever the refresh tick bumps (e.g. on app resume).
    ref.watch(authStatusRefreshProvider);
    return ref.watch(threadManagerProvider).loadAuthStatus(agentId);
  },
);

/// Per-thread chosen run-option values (`threadId → { optionKey → value }`),
/// the data-driven "knobs" (reasoning effort, …) advertised per model. In
/// memory only (resets on restart); sent on each `turn/send`.
class RunOptionSelections extends Notifier<Map<String, Map<String, Object>>> {
  @override
  Map<String, Map<String, Object>> build() => const {};

  /// Sets [key] to [value] for [threadId].
  void set(String threadId, String key, Object value) {
    final next = {
      for (final entry in state.entries) entry.key: {...entry.value},
    };
    (next[threadId] ??= <String, Object>{})[key] = value;
    state = next;
  }

  /// Clears [key] for [threadId] (revert to the agent's default).
  void clear(String threadId, String key) {
    if (state[threadId]?.containsKey(key) != true) return;
    final next = {
      for (final entry in state.entries) entry.key: {...entry.value},
    };
    next[threadId]?.remove(key);
    state = next;
  }
}

/// Holds the per-thread run-option selections.
final runOptionSelectionsProvider =
    NotifierProvider<RunOptionSelections, Map<String, Map<String, Object>>>(
  RunOptionSelections.new,
);

/// The chosen run-option values for a thread (empty when none picked).
final threadRunOptionsProvider =
    Provider.family<Map<String, Object>, String>((ref, threadId) {
  return ref.watch(runOptionSelectionsProvider)[threadId] ??
      const <String, Object>{};
});

/// The run-option knobs advertised for a thread's current model (empty when the
/// model has none, or the list isn't available yet). Resolves the thread's
/// model id against the agent's `agent/models`, falling back to the default.
final activeModelOptionsProvider =
    Provider.family<List<AgentModelOption>, String>((ref, threadId) {
  final thread = ref.watch(threadByIdProvider(threadId));
  if (thread == null) return const [];
  final models = ref.watch(agentModelsProvider(thread.agentId)).value;
  if (models == null || models.isEmpty) return const [];
  final current = thread.model;
  final match =
      current != null && current.isNotEmpty ? modelFor(models, current) : null;
  final fallback = models.where((m) => m.isDefault).firstOrNull;
  return (match ?? fallback ?? models.first).options;
});

/// The human-readable name of a thread's model — the `displayName` the bridge
/// reports for it in `agent/models` (e.g. `gemini-3.7-flash-high` → "Gemini 3.7
/// Flash (High)"), for the app bar's model pill.
///
/// The thread stores the **routing id**, which is what the agent CLI needs but
/// not what a person reads. Falls back to that id whenever the readable name
/// isn't available — offline, while the list loads, or for the agents whose ids
/// are already the name (`provider/model` on pi and OpenCode) — so the pill
/// never goes blank. Null only when the thread runs on the agent's own default.
final threadModelLabelProvider = Provider.family<String?, String>((
  ref,
  threadId,
) {
  final thread = ref.watch(threadByIdProvider(threadId));
  final modelId = thread?.model;
  if (thread == null || modelId == null || modelId.isEmpty) return null;
  final models = ref.watch(agentModelsProvider(thread.agentId)).value;
  if (models == null) return modelId;
  return modelFor(models, modelId)?.displayName ?? modelId;
});

/// Map of threadId → the concrete model id the agent resolved most recently
/// (`stream/model/resolved`), e.g. `opus` → `claude-opus-4-8`.
final resolvedModelsProvider = StreamProvider<Map<String, String>>(
  (ref) => ref.watch(threadManagerProvider).resolvedModelsStream,
);

/// The concrete resolved model for a given thread, or null when not yet known.
final resolvedModelProvider = Provider.family<String?, String>((ref, threadId) {
  final models = ref.watch(resolvedModelsProvider).value;
  return models?[threadId];
});

/// The capabilities the bridge reports for an agent (from `agent/list`), or a
/// permissive default when the agent list is unavailable or the agent is
/// unknown — so capability-gated UI never hides a control spuriously (e.g.
/// while offline or before `agent/list` resolves).
final agentCapabilitiesProvider =
    Provider.family<AgentCapabilities, String>((ref, agentId) {
  final agents = ref.watch(agentsProvider).value;
  if (agents == null) return const AgentCapabilities.permissive();
  for (final agent in agents) {
    if (agent.agentId == agentId) return agent.capabilities;
  }
  return const AgentCapabilities.permissive();
});

/// An agent's name as the bridge reports it (`agent/list`), or null while the
/// list is unknown or the agent is not in it.
final agentDisplayNameProvider =
    Provider.family<String?, String>((ref, agentId) {
  final agents = ref.watch(agentsProvider).value;
  if (agents == null) return null;
  for (final agent in agents) {
    if (agent.agentId == agentId) return agent.displayName;
  }
  return null;
});

/// Holds the threadId of the conversation the user is currently viewing in the
/// foreground (null when none). The conversation screen sets it while visible
/// and clears it on leave/background; [pushRegistrarProvider] reads it to
/// suppress a redundant local notification for the conversation already on
/// screen.
class ForegroundThread extends Notifier<String?> {
  @override
  String? build() => null;

  /// Marks [threadId]'s conversation as the foreground one.
  // ignore: use_setters_to_change_properties — paired with leave() for symmetry.
  void enter(String threadId) => state = threadId;

  /// Clears the foreground thread when leaving [threadId] (ignored if a
  /// different thread is now in front).
  void leave(String threadId) {
    if (state == threadId) state = null;
  }
}

/// The conversation currently on screen in the foreground, or null.
final foregroundThreadProvider =
    NotifierProvider<ForegroundThread, String?>(ForegroundThread.new);

/// The user's notification preferences (`{ turnCompleted, turnError }`), loaded
/// from on-device storage and the source of truth for both the local
/// notifications the [PushRegistrar] raises and the `preferences` it sends on
/// `notifications/register`.
///
/// `build()` returns the opted-in default synchronously, then hydrates from the
/// store; toggling persists locally and, while connected, best-effort pushes
/// the change to the bridge via `notifications/update` so background push
/// updates without waiting for a reconnect.
class NotificationPreferencesController
    extends Notifier<NotificationPreferences> {
  @override
  NotificationPreferences build() {
    unawaited(_hydrate());
    return const NotificationPreferences();
  }

  Future<void> _hydrate() async {
    final stored = await ref.read(notificationPreferencesStoreProvider).read();
    if (stored == null || stored == state) return;
    state = stored;
    // Safety net for the cold-start race: if a PC connected before this (async)
    // load finished, the registrar already registered with the default prefs —
    // reconcile the bridge now. When not yet connected (the common case) this
    // is a no-op and the next `notifications/register` carries the loaded prefs.
    await _pushToBridge(stored);
  }

  /// Persists [next] and, while connected, pushes it to the bridge. A no-op
  /// when it matches the current state.
  Future<void> save(NotificationPreferences next) async {
    if (next == state) return;
    state = next;
    await ref.read(notificationPreferencesStoreProvider).write(next);
    await _pushToBridge(next);
  }

  /// Best-effort `notifications/update` — only while a PC is connected; a
  /// missing channel or older bridge degrades to a silent no-op (the prefs
  /// still persist and ride along on the next `notifications/register`).
  Future<void> _pushToBridge(NotificationPreferences preferences) async {
    final connected = ref.read(connectedDeviceProvider).value;
    if (connected == null) return;
    try {
      await ref.read(sessionCoordinatorProvider).sendRequest(
        'notifications/update',
        {'preferences': preferences.toJson()},
      );
    } on Object catch (error, stackTrace) {
      AppLogger.warn('notifications/update failed', error, stackTrace);
    }
  }
}

/// The user's notification preferences (persisted; drives push + local notifs).
final notificationPreferencesProvider = NotifierProvider<
    NotificationPreferencesController,
    NotificationPreferences>(NotificationPreferencesController.new);

/// Why the connected PC will not send background push — `noGateway` (no push
/// gateway configured on it), `disabled` (its `pushEnabled` switch is off) or
/// another reason a newer bridge names — or `null` when it will (or nothing
/// registered yet). Set by the [PushRegistrar] from each
/// `notifications/register` answer; Settings → Notifications explains it.
class BackgroundPushOff extends Notifier<String?> {
  @override
  String? build() => null;

  /// Records the latest answer.
  // ignore: use_setters_to_change_properties
  void report(String? reason) => state = reason;
}

/// See [BackgroundPushOff].
final backgroundPushOffProvider =
    NotifierProvider<BackgroundPushOff, String?>(BackgroundPushOff.new);

/// Whether the agent's "thinking" section is shown in conversations. Persisted
/// on-device; defaults to shown (the section itself starts collapsed). Hydrates
/// from the store after returning the default synchronously.
class ShowAgentThinking extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return true;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(conversationPreferencesStoreProvider).readShowThinking();
    if (stored != null && stored != state) state = stored;
  }

  /// Persists and applies the show-thinking preference.
  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(conversationPreferencesStoreProvider)
        .writeShowThinking(value: value);
  }
}

/// Whether agent reasoning is shown in conversations (persisted toggle).
final showAgentThinkingProvider =
    NotifierProvider<ShowAgentThinking, bool>(ShowAgentThinking.new);

/// Whether sending a message jumps the scroll to the latest even when the user
/// has scrolled up. Persisted; defaults to on (the natural behaviour). When
/// off, a manual scroll position is preserved on send (auto-scroll still
/// follows the stream while the user is near the bottom).
class ScrollToBottomOnSend extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return true;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(conversationPreferencesStoreProvider).readScrollOnSend();
    if (stored != null && stored != state) state = stored;
  }

  /// Persists and applies the scroll-on-send preference.
  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(conversationPreferencesStoreProvider)
        .writeScrollOnSend(value: value);
  }
}

/// Whether sending a message scrolls to the latest (persisted toggle).
final scrollToBottomOnSendProvider =
    NotifierProvider<ScrollToBottomOnSend, bool>(ScrollToBottomOnSend.new);

/// Whether the autonomous ("YOLO") mode banner (shown for agents like pi that
/// act without per-action approval) appears each time a conversation opens.
/// Persisted; defaults to on — a close button then dismisses it for the current
/// visit and it reappears next time. Off hides it permanently.
class ShowAutonomousBanner extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return true;
  }

  Future<void> _hydrate() async {
    final stored = await ref
        .read(conversationPreferencesStoreProvider)
        .readShowAutonomousBanner();
    if (stored != null && stored != state) state = stored;
  }

  /// Persists and applies the show-autonomous-banner preference.
  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(conversationPreferencesStoreProvider)
        .writeShowAutonomousBanner(value: value);
  }
}

/// Whether the autonomous-mode banner is shown per conversation (persisted).
final showAutonomousBannerProvider =
    NotifierProvider<ShowAutonomousBanner, bool>(ShowAutonomousBanner.new);

/// What the conversation's context indicator shows: the context-window
/// percentage, the raw token count, or both. Persisted; defaults to
/// [ContextIndicatorMode.percentage] (the prior behaviour).
class ContextIndicatorModeSetting extends Notifier<ContextIndicatorMode> {
  @override
  ContextIndicatorMode build() {
    unawaited(_hydrate());
    return ContextIndicatorMode.percentage;
  }

  Future<void> _hydrate() async {
    final stored = await ref
        .read(conversationPreferencesStoreProvider)
        .readContextIndicatorMode();
    if (stored == null) return;
    final match = ContextIndicatorMode.values.where((m) => m.name == stored);
    if (match.isNotEmpty && match.first != state) state = match.first;
  }

  /// Persists and applies the context-indicator display mode.
  Future<void> set(ContextIndicatorMode value) async {
    if (value == state) return;
    state = value;
    await ref
        .read(conversationPreferencesStoreProvider)
        .writeContextIndicatorMode(value.name);
  }
}

/// The context-indicator display mode (persisted choice).
final contextIndicatorModeProvider =
    NotifierProvider<ContextIndicatorModeSetting, ContextIndicatorMode>(
  ContextIndicatorModeSetting.new,
);

/// Whether a confirmation is shown before pushing. Persisted; defaults to on
/// (a push can't be undone, so it's guarded by default).
class ConfirmBeforePush extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return true;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(conversationPreferencesStoreProvider).readConfirmPush();
    if (stored != null && stored != state) state = stored;
  }

  /// Persists and applies the confirm-before-push preference.
  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(conversationPreferencesStoreProvider)
        .writeConfirmPush(value: value);
  }
}

/// Whether a confirmation is shown before pushing (persisted toggle).
final confirmBeforePushProvider =
    NotifierProvider<ConfirmBeforePush, bool>(ConfirmBeforePush.new);

/// Whether a confirmation is shown before opening a pull request. Persisted;
/// defaults to on.
class ConfirmBeforePr extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return true;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(conversationPreferencesStoreProvider).readConfirmPr();
    if (stored != null && stored != state) state = stored;
  }

  /// Persists and applies the confirm-before-PR preference.
  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(conversationPreferencesStoreProvider)
        .writeConfirmPr(value: value);
  }
}

/// Whether a confirmation is shown before opening a PR (persisted toggle).
final confirmBeforePrProvider =
    NotifierProvider<ConfirmBeforePr, bool>(ConfirmBeforePr.new);

/// How one level of the threads list is ordered ([SortLevel]): the projects,
/// the folders inside a project, the conversations inside a folder, and the
/// archive. Every level persists its choice the same way.
///
/// One class for all of them: the projects and folders used to be in-memory
/// (back to "needs attention" on every start) while the conversations were
/// saved, and the archive borrowed the conversations' choice even though it
/// offers fewer orderings.
class ListSortSetting extends Notifier<ListSort> {
  /// Creates the setting for [level].
  ListSortSetting(this.level);

  /// Which level of the list this orders.
  final SortLevel level;

  @override
  ListSort build() {
    unawaited(_hydrate());
    return level.defaultSort;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(threadListPreferencesStoreProvider).readSort(level.name);
    if (stored == null) return;
    final match = level.options.where((s) => s.name == stored);
    if (match.isNotEmpty && match.first != state) state = match.first;
  }

  /// Persists and applies an ordering for this level.
  Future<void> set(ListSort value) async {
    if (value == state || !level.options.contains(value)) return;
    state = value;
    await ref
        .read(threadListPreferencesStoreProvider)
        .writeSort(level.name, value.name);
  }
}

/// The ordering of one level of the threads list (persisted).
final listSortProvider =
    NotifierProvider.family<ListSortSetting, ListSort, SortLevel>(
  ListSortSetting.new,
);

/// Whether the thread list uses the compact (single-line) density. Persisted;
/// defaults to the full tile.
class ThreadDensityCompact extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return false;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(threadListPreferencesStoreProvider).readCompact();
    if (stored != null && stored != state) state = stored;
  }

  /// Persists and applies the compact-density preference.
  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(threadListPreferencesStoreProvider)
        .writeCompact(value: value);
  }
}

/// Which folder groups the user has collapsed in the spaces list.
///
/// Stores what is CLOSED, not what is open: a project the user has never
/// touched should come back the way they left the screen — visible.
class CollapsedProjects extends Notifier<Set<String>> {
  @override
  Set<String> build() {
    unawaited(_hydrate());
    return const {};
  }

  Future<void> _hydrate() async {
    final stored = await ref
        .read(threadListPreferencesStoreProvider)
        .readCollapsedProjects();
    if (stored.isNotEmpty) state = stored;
  }

  /// Opens a closed project, or closes an open one.
  Future<void> toggle(String projectId) async {
    final next = {...state};
    if (!next.remove(projectId)) next.add(projectId);
    state = next;
    await ref
        .read(threadListPreferencesStoreProvider)
        .writeCollapsedProjects(next);
  }
}

/// The collapsed project ids (persisted).
final collapsedProjectsProvider =
    NotifierProvider<CollapsedProjects, Set<String>>(CollapsedProjects.new);

/// The folders whose closed conversations are unfolded in the list
/// (architecture/02a §5.8.16). In memory only: every launch starts with them
/// folded, so the list opens on the working set.
class ExpandedClosedFolders extends Notifier<Set<String>> {
  @override
  Set<String> build() => const {};

  /// Unfolds a folder's closed conversations, or folds them again.
  void toggle(String folderKey) {
    final next = {...state};
    if (!next.remove(folderKey)) next.add(folderKey);
    state = next;
  }
}

/// The folder keys whose closed conversations are shown.
final expandedClosedFoldersProvider =
    NotifierProvider<ExpandedClosedFolders, Set<String>>(
  ExpandedClosedFolders.new,
);

/// Whether the thread list uses the compact density (persisted toggle).
final threadDensityCompactProvider =
    NotifierProvider<ThreadDensityCompact, bool>(ThreadDensityCompact.new);

/// The app's theme mode (system/light/dark). Persisted; defaults to system.
class ThemeModeSetting extends Notifier<ThemeMode> {
  @override
  ThemeMode build() {
    unawaited(_hydrate());
    return ThemeMode.system;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(appearancePreferencesStoreProvider).readThemeMode();
    final mode = _parse(stored);
    if (mode != state) state = mode;
  }

  /// Persists and applies the theme mode.
  Future<void> set(ThemeMode mode) async {
    if (mode == state) return;
    state = mode;
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeThemeMode(mode.name);
  }

  static ThemeMode _parse(String? name) => switch (name) {
        'light' => ThemeMode.light,
        'dark' => ThemeMode.dark,
        _ => ThemeMode.system,
      };
}

/// The app's theme mode (persisted).
final themeModeSettingProvider =
    NotifierProvider<ThemeModeSetting, ThemeMode>(ThemeModeSetting.new);

/// The manual locale override, or null to follow the device language.
/// Persisted; defaults to null (system).
class LocaleSetting extends Notifier<Locale?> {
  @override
  Locale? build() {
    unawaited(_hydrate());
    return null;
  }

  Future<void> _hydrate() async {
    final tag =
        await ref.read(appearancePreferencesStoreProvider).readLocaleTag();
    final locale = tag == null ? null : Locale(tag);
    if (locale?.languageCode != state?.languageCode) state = locale;
  }

  /// Persists and applies the locale override (null = system default).
  Future<void> set(Locale? locale) async {
    if (locale?.languageCode == state?.languageCode) return;
    state = locale;
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeLocaleTag(locale?.languageCode);
  }
}

/// The manual locale override, or null for the device language (persisted).
final localeSettingProvider =
    NotifierProvider<LocaleSetting, Locale?>(LocaleSetting.new);

/// The two built-in example themes shipped on first run. Both are
/// seed-derived (see [CustomTheme.derivedFromSeed]) so the library always has
/// a working theme without any user input — the user can edit, delete (for
/// non-built-ins), or import on top.
///
/// * `Midnight` leans dark: deep blue-violet seed, paired with a darker dark
///   scheme than the brand baseline.
/// * `Sandstone` leans light: warm amber seed, paired with a softer surface
///   ramp on both modes.
final List<CustomTheme> kBuiltInCustomThemes = <CustomTheme>[
  CustomTheme(
    id: 'uxnan.builtin.midnight',
    name: 'Midnight',
    description: 'Deep blue-violet — leans dark on both modes.',
    colorScheme: const ColorScheme(
      brightness: Brightness.light,
      primary: Color(0xFF4A3FB8),
      onPrimary: Color(0xFFFFFFFF),
      primaryContainer: Color(0xFFE2DEFF),
      onPrimaryContainer: Color(0xFF0E0664),
      secondary: Color(0xFF5C5B72),
      onSecondary: Color(0xFFFFFFFF),
      secondaryContainer: Color(0xFFE2E0F9),
      onSecondaryContainer: Color(0xFF191A2C),
      tertiary: Color(0xFF7A536D),
      onTertiary: Color(0xFFFFFFFF),
      tertiaryContainer: Color(0xFFFFD8F0),
      onTertiaryContainer: Color(0xFF2F1128),
      error: Color(0xFFB3261E),
      onError: Color(0xFFFFFFFF),
      errorContainer: Color(0xFFF9DEDC),
      onErrorContainer: Color(0xFF410E0B),
      surface: Color(0xFFFEFBFF),
      onSurface: Color(0xFF1B1B22),
      surfaceContainerLowest: Color(0xFFFFFFFF),
      surfaceContainerLow: Color(0xFFF6F3FA),
      surfaceContainer: Color(0xFFF1EDF7),
      surfaceContainerHigh: Color(0xFFEBE7F1),
      surfaceContainerHighest: Color(0xFFE5E1EC),
      onSurfaceVariant: Color(0xFF48464F),
      outline: Color(0xFF797681),
      outlineVariant: Color(0xFFC9C5D0),
      inverseSurface: Color(0xFF2F2F37),
      onInverseSurface: Color(0xFFF1EFF7),
      inversePrimary: Color(0xFFC4C0FF),
      shadow: Color(0xFF000000),
      scrim: Color(0xFF000000),
      surfaceTint: Color(0xFF4A3FB8),
    ),
  ),
  CustomTheme(
    id: 'uxnan.builtin.sandstone',
    name: 'Sandstone',
    description: 'Warm amber — leans light on both modes.',
    colorScheme: const ColorScheme(
      brightness: Brightness.light,
      primary: Color(0xFF9C5A1E),
      onPrimary: Color(0xFFFFFFFF),
      primaryContainer: Color(0xFFFFDCC2),
      onPrimaryContainer: Color(0xFF341000),
      secondary: Color(0xFF765846),
      onSecondary: Color(0xFFFFFFFF),
      secondaryContainer: Color(0xFFFFDCC2),
      onSecondaryContainer: Color(0xFF2B160A),
      tertiary: Color(0xFF636032),
      onTertiary: Color(0xFFFFFFFF),
      tertiaryContainer: Color(0xFFE9E1AA),
      onTertiaryContainer: Color(0xFF1E1C00),
      error: Color(0xFFB3261E),
      onError: Color(0xFFFFFFFF),
      errorContainer: Color(0xFFF9DEDC),
      onErrorContainer: Color(0xFF410E0B),
      surface: Color(0xFFFFFBFF),
      onSurface: Color(0xFF201A17),
      surfaceContainerLowest: Color(0xFFFFFFFF),
      surfaceContainerLow: Color(0xFFFEF1E7),
      surfaceContainer: Color(0xFFF8EBE0),
      surfaceContainerHigh: Color(0xFFF2E5DA),
      surfaceContainerHighest: Color(0xFFECE0D4),
      onSurfaceVariant: Color(0xFF51443A),
      outline: Color(0xFF827469),
      outlineVariant: Color(0xFFD4C3B4),
      inverseSurface: Color(0xFF362F2B),
      onInverseSurface: Color(0xFFFEEEDC),
      inversePrimary: Color(0xFFFFB689),
      shadow: Color(0xFF000000),
      scrim: Color(0xFF000000),
      surfaceTint: Color(0xFF9C5A1E),
    ),
  ),
];

/// Marker prefix for built-in theme ids. Any id that starts with this
/// string is treated as read-only (cannot be deleted) by the library
/// notifier.
const String kBuiltInThemeIdPrefix = 'uxnan.builtin.';

/// Whether [id] identifies one of the built-in shipped themes (and therefore
/// cannot be deleted from the user's library).
bool isBuiltInCustomThemeId(String id) => id.startsWith(kBuiltInThemeIdPrefix);

/// The user's custom-themes library. Persisted as a JSON array under
/// `uxnan.appearance.customThemes`. On first hydrate (and on a one-shot
/// legacy migration), the library is seeded with the [kBuiltInCustomThemes]
/// shipped examples so a first-run user always has two selectable themes
/// even before authoring one.
class CustomThemesLibrary extends Notifier<List<CustomTheme>> {
  /// Set the moment the user mutates the library (import / upsert / remove /
  /// reset). The async [_hydrate] reads disk at startup; if the user changes
  /// the library before that read resolves, hydrate must NOT overwrite their
  /// change with the stale value it read — otherwise a fast first-run import
  /// gets clobbered by the built-in re-seed and is lost on the next restart.
  bool _userMutated = false;

  @override
  List<CustomTheme> build() {
    unawaited(_hydrate());
    return List<CustomTheme>.unmodifiable(kBuiltInCustomThemes);
  }

  Future<void> _hydrate() async {
    final store = ref.read(appearancePreferencesStoreProvider);
    final stored = await store.readCustomThemesLibrary();
    // A mutation raced in while we were reading disk — the user's change (and
    // its own write) win; bail rather than clobber it.
    if (_userMutated) return;
    if (stored.isNotEmpty) {
      // Built-in themes are app-shipped templates, not user data: always
      // reconcile them against the current code definition so a stale entry
      // persisted by an older build (e.g. one with the pre-fix broken derived
      // dark side) is healed on load. User-authored themes are untouched.
      final reconciled = _reconcileBuiltIns(stored);
      if (!_listEquals(state, reconciled)) {
        state = List<CustomTheme>.unmodifiable(reconciled);
      }
      if (!_listEquals(stored, reconciled)) {
        await store.writeCustomThemesLibrary(reconciled);
      }
      return;
    }
    // Legacy migration: if the old single-theme key is set, fold its
    // content into the library so existing installs do not lose their
    // authored theme on first hydrate.
    final legacy = await store.readCustomTheme();
    if (_userMutated) return;
    if (legacy != null) {
      final seeded = <CustomTheme>[
        ...kBuiltInCustomThemes,
        if (!kBuiltInCustomThemes.any((t) => t.id == legacy.id)) legacy,
      ];
      state = List<CustomTheme>.unmodifiable(seeded);
      await store.writeCustomThemesLibrary(seeded);
      // Activate the migrated theme + flip the master switch so the user
      // keeps seeing their previously authored palette.
      await ref.read(activeCustomThemeIdProvider.notifier).set(legacy.id);
      await ref.read(useCustomThemeProvider.notifier).set(value: true);
      // Drop the legacy key so we never re-migrate.
      await store.writeCustomTheme(null);
      return;
    }
    // First run / cleared storage: persist the built-in seed so a follow-
    // up read sees what the user is currently seeing on screen — unless the
    // user already imported/created something in the meantime (their write
    // is authoritative; re-seeding here would drop it).
    if (_userMutated) return;
    await store.writeCustomThemesLibrary(kBuiltInCustomThemes);
  }

  /// Replaces a theme by id (or appends a new one). The id is preserved —
  /// the editor does not change ids on save.
  Future<void> upsert(CustomTheme theme) async {
    _userMutated = true;
    final next = <CustomTheme>[...state];
    final index = next.indexWhere((t) => t.id == theme.id);
    if (index >= 0) {
      next[index] = theme;
    } else {
      next.add(theme);
    }
    state = List<CustomTheme>.unmodifiable(next);
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeCustomThemesLibrary(state);
  }

  /// Removes a theme by id. Built-in themes are protected — the call is a
  /// no-op for them so the user cannot strand themselves with an empty
  /// library. Returns true if a theme was removed.
  Future<bool> remove(String id) async {
    if (isBuiltInCustomThemeId(id)) return false;
    _userMutated = true;
    final next = state.where((t) => t.id != id).toList(growable: false);
    if (next.length == state.length) return false;
    state = List<CustomTheme>.unmodifiable(next);
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeCustomThemesLibrary(state);
    return true;
  }

  /// Restores the library to the built-in seed (drops every authored
  /// theme). Used by Personalization's *Reset* action.
  Future<void> resetToBuiltIns() async {
    _userMutated = true;
    state = List<CustomTheme>.unmodifiable(kBuiltInCustomThemes);
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeCustomThemesLibrary(state);
    await ref.read(activeCustomThemeIdProvider.notifier).set(null);
    await ref.read(useCustomThemeProvider.notifier).set(value: false);
  }

  static bool _listEquals(List<CustomTheme> a, List<CustomTheme> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  /// Returns [stored] with every built-in entry replaced by its current code
  /// definition (and any newly-shipped built-in appended), preserving the order
  /// and contents of user-authored themes. Built-ins are app-owned, so a stale
  /// persisted copy (e.g. with an old broken dark side) is healed against the
  /// shipped definition; user themes pass through untouched.
  static List<CustomTheme> _reconcileBuiltIns(List<CustomTheme> stored) {
    final code = {for (final t in kBuiltInCustomThemes) t.id: t};
    final seen = <String>{};
    final result = <CustomTheme>[];
    for (final theme in stored) {
      final fresh = code[theme.id];
      if (fresh != null) {
        result.add(fresh);
        seen.add(theme.id);
      } else if (isBuiltInCustomThemeId(theme.id)) {
        // A built-in id that's no longer shipped — drop it (app-owned).
        continue;
      } else {
        result.add(theme);
      }
    }
    for (final builtIn in kBuiltInCustomThemes) {
      if (!seen.contains(builtIn.id)) result.add(builtIn);
    }
    return result;
  }
}

/// The user's custom-themes library (built-ins + any imported/authored
/// themes). Hydrates from disk and seeds the built-in examples on a fresh
/// install.
final customThemesLibraryProvider =
    NotifierProvider<CustomThemesLibrary, List<CustomTheme>>(
  CustomThemesLibrary.new,
);

/// The user's `/` command-palette prompt templates. Persisted as a JSON array
/// in SharedPreferences. On a fresh install the shipped defaults are seeded
/// **in the app's language** (the device locale resolved against the supported
/// locales); they're then fully user-owned — editable and deletable. Unlike the
/// custom-themes library there are no protected built-ins: the user may clear
/// the list entirely (the palette then offers only the `@`-file hand-off).
class PromptTemplatesLibrary extends Notifier<List<PromptTemplate>> {
  /// Set the moment the user mutates the list, so a late [_hydrate] (or seed)
  /// never clobbers a change that raced in while disk was being read.
  bool _userMutated = false;

  @override
  List<PromptTemplate> build() {
    unawaited(_hydrate());
    return const [];
  }

  Future<void> _hydrate() async {
    final store = ref.read(promptTemplatesStoreProvider);
    final stored = await store.readTemplates();
    if (_userMutated) return;
    if (stored != null) {
      if (!_listEquals(state, stored)) {
        state = List<PromptTemplate>.unmodifiable(stored);
      }
      return;
    }
    // Fresh install: seed the shipped defaults in the app's language, then
    // persist so a follow-up read sees them (and the user can edit/delete).
    final defaults = await _localizedDefaults();
    if (_userMutated) return;
    state = List<PromptTemplate>.unmodifiable(defaults);
    await store.writeTemplates(defaults);
  }

  Future<List<PromptTemplate>> _localizedDefaults() async {
    final device = WidgetsBinding.instance.platformDispatcher.locale;
    final locale = AppLocalizations.supportedLocales.firstWhere(
      (l) => l.languageCode == device.languageCode,
      orElse: () => AppLocalizations.supportedLocales.first,
    );
    final l10n = await AppLocalizations.delegate.load(locale);
    return defaultPromptTemplates(l10n);
  }

  /// Appends [template]. Ids are caller-generated and assumed unique.
  Future<void> add(PromptTemplate template) async {
    _userMutated = true;
    state = List<PromptTemplate>.unmodifiable([...state, template]);
    await _persist();
  }

  /// Replaces the template with the same id (no-op if absent).
  Future<void> update(PromptTemplate template) async {
    _userMutated = true;
    final next = [
      for (final t in state)
        if (t.id == template.id) template else t,
    ];
    state = List<PromptTemplate>.unmodifiable(next);
    await _persist();
  }

  /// Removes the template with [id]. Returns whether one was removed.
  Future<bool> remove(String id) async {
    _userMutated = true;
    final next = state.where((t) => t.id != id).toList(growable: false);
    if (next.length == state.length) return false;
    state = List<PromptTemplate>.unmodifiable(next);
    await _persist();
    return true;
  }

  /// Restores the shipped defaults (in the app's language), dropping every
  /// user edit.
  Future<void> resetToDefaults() async {
    _userMutated = true;
    final defaults = await _localizedDefaults();
    state = List<PromptTemplate>.unmodifiable(defaults);
    await _persist();
  }

  Future<void> _persist() =>
      ref.read(promptTemplatesStoreProvider).writeTemplates(state);

  static bool _listEquals(List<PromptTemplate> a, List<PromptTemplate> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }
}

/// The user's `/` command-palette prompt templates (seeded from the shipped
/// defaults on first run, then fully user-managed).
final promptTemplatesLibraryProvider =
    NotifierProvider<PromptTemplatesLibrary, List<PromptTemplate>>(
  PromptTemplatesLibrary.new,
);

/// The id of the user's active custom theme within the library, or null when
/// no theme is selected. Persisted independently of the master switch so
/// flipping the switch off and back on restores the same selection.
class ActiveCustomThemeId extends Notifier<String?> {
  @override
  String? build() {
    unawaited(_hydrate());
    return null;
  }

  Future<void> _hydrate() async {
    final stored = await ref
        .read(appearancePreferencesStoreProvider)
        .readActiveCustomThemeId();
    if (stored != state) state = stored;
  }

  Future<void> set(String? id) async {
    if (id == state) return;
    state = id;
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeActiveCustomThemeId(id);
  }
}

/// The id of the active custom theme (null when none).
final activeCustomThemeIdProvider =
    NotifierProvider<ActiveCustomThemeId, String?>(ActiveCustomThemeId.new);

/// The master switch on the Personalization screen — when true, the app
/// uses the selected custom theme; when false, the user's System/Light/Dark
/// preference drives `MaterialApp.themeMode` against the brand baseline.
class UseCustomTheme extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return false;
  }

  Future<void> _hydrate() async {
    final stored =
        await ref.read(appearancePreferencesStoreProvider).readUseCustomTheme();
    if (stored != state) state = stored;
  }

  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeUseCustomTheme(value: value);
  }
}

/// Whether the active theme should be the user's custom theme instead of
/// the brand baseline.
final useCustomThemeProvider =
    NotifierProvider<UseCustomTheme, bool>(UseCustomTheme.new);

/// The user's active [CustomTheme] (the one currently applied to the app),
/// or null when the master switch is off or no theme is selected. Derived
/// from [useCustomThemeProvider] + [activeCustomThemeIdProvider] +
/// [customThemesLibraryProvider] so a single source of truth feeds
/// `app.dart` and `ThemeSourceSetting` without a parallel write path.
final customThemeSettingProvider = Provider<CustomTheme?>((ref) {
  final useCustom = ref.watch(useCustomThemeProvider);
  if (!useCustom) return null;
  final id = ref.watch(activeCustomThemeIdProvider);
  if (id == null) return null;
  final library = ref.watch(customThemesLibraryProvider);
  for (final theme in library) {
    if (theme.id == id) return theme;
  }
  return null;
});

/// The [ThemeMode] the host `MaterialApp` should actually apply.
///
/// For the brand baseline or a **dual** custom theme this is the user's
/// System/Light/Dark choice, unchanged — so the user can still flip which side
/// of a dual theme they see. For a **single**-brightness custom theme it is
/// FORCED to that theme's brightness, so the one authored side always renders
/// regardless of the picker or the OS setting. The user's stored preference is
/// never overwritten (a later switch back to brand/dual restores it).
final effectiveThemeModeProvider = Provider<ThemeMode>((ref) {
  final custom = ref.watch(customThemeSettingProvider);
  if (custom != null && custom.isSingle) {
    return custom.brightness == Brightness.dark
        ? ThemeMode.dark
        : ThemeMode.light;
  }
  return ref.watch(themeModeSettingProvider);
});

/// Whether the System/Light/Dark picker on Personalization should be enabled.
/// Disabled only when a **single**-brightness custom theme is active (its
/// brightness is forced); enabled for the brand baseline and for dual themes.
final themePickerEnabledProvider = Provider<bool>((ref) {
  final custom = ref.watch(customThemeSettingProvider);
  return !(custom != null && custom.isSingle);
});

/// Whether the active theme is the hand-tuned brand baseline
/// ([ThemeSource.brand]) or the user's authored [CustomTheme]
/// ([ThemeSource.custom]). The Personalization screen flips this when the
/// user toggles the *Use a custom theme* switch on; the brand baseline is
/// the implicit default for a first-run user with the switch off.
class ThemeSourceSetting extends Notifier<ThemeSource> {
  @override
  ThemeSource build() {
    final hasCustom = ref.watch(customThemeSettingProvider) != null;
    return hasCustom ? ThemeSource.custom : ThemeSource.brand;
  }
}

/// The active theme source (brand baseline vs. user-authored custom theme).
final themeSourceSettingProvider =
    NotifierProvider<ThemeSourceSetting, ThemeSource>(ThemeSourceSetting.new);

/// Whether the *Custom themes* library collapsible on the Personalization
/// screen is expanded or collapsed. Persisted so the user's choice survives
/// restarts (the screen remembers whether the library was open or folded).
class CustomThemesExpanded extends Notifier<bool> {
  @override
  bool build() {
    unawaited(_hydrate());
    return false;
  }

  Future<void> _hydrate() async {
    final stored = await ref
        .read(appearancePreferencesStoreProvider)
        .readCustomThemesExpanded();
    if (stored != state) state = stored;
  }

  Future<void> set({required bool value}) async {
    if (value == state) return;
    state = value;
    await ref
        .read(appearancePreferencesStoreProvider)
        .writeCustomThemesExpanded(value: value);
  }
}

/// Whether the *Custom themes* library collapsible is expanded.
final customThemesExpandedProvider =
    NotifierProvider<CustomThemesExpanded, bool>(CustomThemesExpanded.new);

/// Registers the FCM push token with the bridge once the session connects and
/// raises local notifications for turn-completed / turn-error events.
///
/// Best-effort and non-blocking: it lazily initializes the (guarded) push
/// service, and silently no-ops when Firebase native config is absent. Watch
/// this provider from a widget (e.g. the root app) to keep it alive; the UI
/// feeds it localized copy via the registrar's `strings` setter.
final pushRegistrarProvider = Provider<PushRegistrar>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final processor = ref.watch(incomingMessageProcessorProvider);
  final pushService = ref.watch(pushNotificationServiceProvider);
  // Fire-and-forget init: must never block app startup.
  unawaited(pushService.init());
  // Foreground FCM suppression: skip a push for the conversation on screen, and
  // (while connected) defer to the live domain-event path so a foreground push
  // never duplicates the notification the WS already raises.
  pushService.foregroundThreadId = () => ref.read(foregroundThreadProvider);
  final registrar = PushRegistrar(
    pushService: pushService,
    sendRequest: coordinator.sendRequest,
    connectionPhases: coordinator.connectionPhaseStream,
    domainEvents: processor.bind(coordinator.incomingMessages),
    // Suppress a turn-end notification for the conversation already on screen.
    foregroundThreadId: () => ref.read(foregroundThreadProvider),
    // The user's per-channel toggles gate both the local notification and the
    // `preferences` sent on register.
    preferences: () => ref.read(notificationPreferencesProvider),
    // Whether the connected PC can push in the background, and why not.
    onBackgroundPushOff: (reason) =>
        ref.read(backgroundPushOffProvider.notifier).report(reason),
    // Resolve the agent label + thread title for the notification copy
    // ("{agent} replied" titled with the thread name).
    threadInfo: (id) {
      final threads = ref.read(threadsProvider).value ?? const <Thread>[];
      for (final t in threads) {
        if (t.id == id) {
          return (
            title: t.title,
            agent: AgentVisuals.labelFor(AgentIdParsing.fromWireId(t.agentId)),
          );
        }
      }
      return null;
    },
  );
  // The registrar tracks the live connection state; let the push service read
  // it so a foreground FCM push defers to the live domain-event path while
  // connected.
  pushService.isConnected = () => registrar.isConnected;
  ref.onDispose(registrar.dispose);
  return registrar;
});

/// Coordinates git actions (status, commit, push) for the active workspace.
final gitActionManagerProvider = Provider<GitActionManager>((ref) {
  final coordinator = ref.watch(sessionCoordinatorProvider);
  final processor = ref.watch(incomingMessageProcessorProvider);
  final manager = GitActionManager(
    sendRequest: coordinator.sendRequest,
    domainEvents: processor.bind(coordinator.incomingMessages),
    actionLog: ref.watch(gitActionLogRepositoryProvider),
    statusBus: ref.watch(gitStatusBusProvider),
  );
  ref.onDispose(manager.dispose);
  return manager;
});

/// The git repository state of the working folder at a `cwd`, for the UI.
///
/// Per folder: a git screen, a file browser and the folder rows beside them
/// each read their own folder, and none of them may see another's files.
final gitRepoStateProvider =
    StreamProvider.autoDispose.family<GitRepoState?, String>(
  (ref, cwd) => ref.watch(gitActionManagerProvider).repoStateFor(cwd),
);

/// The in-flight git action's progress, for the UI.
final gitActiveActionProvider = StreamProvider<GitActionProgress?>(
  (ref) => ref.watch(gitActionManagerProvider).activeActionStream,
);

/// Recent git actions recorded for the given thread id, most recent first.
final gitActionHistoryProvider =
    StreamProvider.family<List<GitActionLogEntry>, String>(
  (ref, threadId) =>
      ref.watch(gitActionLogRepositoryProvider).watchForThread(threadId),
);
