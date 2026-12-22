import 'dart:async';

import 'package:collection/collection.dart';
import 'package:rxdart/rxdart.dart';
import 'package:uxnan/application/managers/action_outbox.dart';
import 'package:uxnan/application/managers/phone_name_manager.dart';
import 'package:uxnan/application/managers/thread_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/application/processors/incoming_message_processor.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/entities/paired_phone.dart';
import 'package:uxnan/domain/entities/project.dart';
import 'package:uxnan/domain/enums/approval_mode.dart';
import 'package:uxnan/domain/enums/client_kind.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/repositories/i_bridge_replica_repository.dart';
import 'package:uxnan/domain/repositories/i_trusted_device_repository.dart';
import 'package:uxnan/domain/value_objects/agent_session.dart';
import 'package:uxnan/domain/value_objects/bridge_update.dart';
import 'package:uxnan/domain/value_objects/client_presence.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';
import 'package:uxnan/domain/value_objects/pending_action.dart';
import 'package:uxnan/domain/value_objects/relay_endpoint.dart';
import 'package:uxnan/domain/value_objects/replica_cursor.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';

/// This phone's copy of what the connected PC's bridge shares — its
/// conversations, its project registry (the same list Uxnan Desktop shows on
/// that PC), its start folder, its name, its relay and who is connected —
/// kept converged (architecture/02a §5.8.17).
///
/// It is the one writer of what the PC's shared settings say about the PC
/// record the phone keeps: its name, its relay (`BridgeSettings.relay`), so a
/// PC paired on the LAN is reachable from anywhere once it has a relay, and
/// where it listens for a direct connection (`BridgeSettings.hosts`), so a PC
/// that joined another network since pairing is still reached directly.
///
/// The bridge numbers every change with one global revision. This replica
/// remembers the last one applied per PC and asks `sync/changes { since }`:
///
/// - whenever the connection comes up (a new process, minutes away, a bridge
///   restart — whatever the live replay did or did not carry);
/// - whenever a notification's revision is not the one after the last applied
///   (something was missed in between).
///
/// Before reading, it sends what the user did here while that PC was out of
/// reach ([ActionOutbox]), each action dated so the latest one wins.
///
/// So a conversation or a project started on Uxnan Desktop while the phone was
/// asleep, or before it was ever paired, is here when it connects — the
/// replay window alone could not promise that. A revisioned change is only
/// applied if it is newer than what the replica holds, so a late notification
/// can never undo a newer state.
class BridgeReplica {
  /// Creates a [BridgeReplica].
  BridgeReplica({
    required IBridgeReplicaRepository repository,
    required ThreadManager threadManager,
    required RpcSend sendRequest,
    required Stream<DomainEvent> domainEvents,
    required String? Function() currentDeviceId,
    Stream<ConnectionPhase>? connectionPhases,
    ActionOutbox? outbox,
    PhoneNameManager? phoneName,
    ITrustedDeviceRepository? pcs,
    void Function(String deviceId)? onHostsChanged,
  })  : _repository = repository,
        _onHostsChanged = onHostsChanged,
        _phoneName = phoneName,
        _pcs = pcs,
        _threads = threadManager,
        _sendRequest = sendRequest,
        _currentDeviceId = currentDeviceId,
        _outbox = outbox {
    _eventsSub = domainEvents.listen(_onEvent);
    _phaseSub = connectionPhases?.listen(_onPhase);
  }

  final IBridgeReplicaRepository _repository;
  final ThreadManager _threads;
  final RpcSend _sendRequest;
  final String? Function() _currentDeviceId;
  final ActionOutbox? _outbox;
  final PhoneNameManager? _phoneName;
  final ITrustedDeviceRepository? _pcs;
  final void Function(String deviceId)? _onHostsChanged;
  late final StreamSubscription<DomainEvent> _eventsSub;
  StreamSubscription<ConnectionPhase>? _phaseSub;

  final BehaviorSubject<List<ClientPresence>> _presence =
      BehaviorSubject.seeded(const []);
  final BehaviorSubject<String?> _home = BehaviorSubject.seeded(null);
  final BehaviorSubject<PcPreferences?> _preferences =
      BehaviorSubject.seeded(null);
  final PublishSubject<void> _agentsChanged = PublishSubject<void>();
  final BehaviorSubject<List<PairedPhone>> _devices =
      BehaviorSubject.seeded(const []);
  final BehaviorSubject<BridgeUpdate?> _bridgeUpdate =
      BehaviorSubject.seeded(null);
  final BehaviorSubject<Map<String, AgentSessionHold>> _holds =
      BehaviorSubject.seeded(const {});

  /// The cursor of the connected PC, as last applied (in memory).
  ReplicaCursor? _cursor;
  String? _cursorDevice;
  Future<void>? _syncing;
  bool _syncAgain = false;
  ConnectionPhase? _phase;
  bool _disposed = false;

  /// Who is connected to the PC's bridge right now (phones, Uxnan Desktop).
  Stream<List<ClientPresence>> get presenceStream => _presence.stream;

  /// The PC's shared start folder, when known.
  Stream<String?> get homeStream => _home.stream;

  /// The connected PC's keep-awake, default link lifetime and the access mode
  /// new agent work starts in, as its bridge last said; `null` until it has,
  /// or when it predates them.
  Stream<PcPreferences?> get preferencesStream => _preferences.stream;

  /// The phones paired to the connected PC — this one among them.
  Stream<List<PairedPhone>> get devicesStream => _devices.stream;

  /// The bridge's own update as the bridge last told it this connection
  /// (`stream/bridge/updated`, or the answer to [applyBridgeUpdate]). Null
  /// until it says something new — then `bridge/status` → `update` stands.
  Stream<BridgeUpdate?> get bridgeUpdateStream => _bridgeUpdate.stream;

  /// Asks the bridge to update itself (`bridge/update`): it answers with the
  /// state it entered (`updating`), then stops, installs the published version
  /// and its service brings it back. Throws the bridge's [RpcError] when it
  /// refuses: a turn running on some client, or a bridge that cannot replace
  /// itself.
  Future<BridgeUpdate?> applyBridgeUpdate() async {
    final response = await _sendRequest('bridge/update', null);
    final error = response.error;
    if (error != null) throw error;
    final entered = BridgeUpdate.fromJson(response.result);
    if (entered != null) _bridgeUpdate.add(entered);
    return entered;
  }

  /// Asks the bridge to look for a newer version right now
  /// (`bridge/checkForUpdate`, past its hourly check) — the person pressed
  /// "check". Returns what it knows; throws the bridge's [RpcError].
  Future<BridgeUpdate?> checkBridgeUpdate() async {
    final response = await _sendRequest('bridge/checkForUpdate', null);
    final error = response.error;
    if (error != null) throw error;
    final update = BridgeUpdate.fromJson(response.result);
    if (update != null) _bridgeUpdate.add(update);
    return update;
  }

  /// Asks the bridge to update an agent's CLI on the PC (`agent/update`). How
  /// it goes arrives with the agent list ([agentsChanged]). Throws the
  /// bridge's [RpcError] when it refuses: that agent is working, or only its
  /// package manager can update it.
  Future<void> updateAgent(String agentId) async {
    final response = await _sendRequest('agent/update', {'agentId': agentId});
    final error = response.error;
    if (error != null) throw error;
    _agentsChanged.add(null);
  }

  /// Asks the bridge to look for newer agent CLIs right now
  /// (`agent/checkForUpdates`). Throws the bridge's [RpcError].
  Future<void> checkAgentUpdates() async {
    final response = await _sendRequest('agent/checkForUpdates', null);
    final error = response.error;
    if (error != null) throw error;
    _agentsChanged.add(null);
  }

  /// The agent sessions the PC's desktop terminals hold right now, by
  /// `agentId:sessionId` (architecture/02a §5.8.19). Live, not revisioned:
  /// reloaded on every connection, then followed.
  Stream<Map<String, AgentSessionHold>> get holdsStream => _holds.stream;

  /// Every agent's own sessions in [cwd], as the bridge lists them
  /// (`agent/sessions`). Throws the bridge's [RpcError].
  Future<AgentSessionList> listAgentSessions(String cwd) async {
    final response = await _sendRequest('agent/sessions', {'cwd': cwd});
    final error = response.error;
    if (error != null) throw error;
    return AgentSessionList.fromJson(response.result);
  }

  /// Asks the terminal holding a session to let it go
  /// (`agent/requestHandoff`). Throws the bridge's [RpcError].
  Future<AgentSessionHandoffOutcome> requestHandoff({
    required String agentId,
    required String sessionId,
  }) async {
    final response = await _sendRequest(
      'agent/requestHandoff',
      {'agentId': agentId, 'sessionId': sessionId},
    );
    final error = response.error;
    if (error != null) throw error;
    final result = response.result;
    return AgentSessionHandoffOutcome.fromWire(
      result is Map ? result['outcome'] : null,
    );
  }

  Future<void> _loadHolds() async {
    try {
      final response = await _sendRequest('agent/holds', null);
      final result = response.result;
      if (response.error != null || result is! Map) return;
      final holds = result['holds'];
      _holds.add({
        if (holds is List)
          for (final raw in holds)
            if (AgentSessionHold.fromJson(raw) case final AgentSessionHold h)
              h.key: h,
      });
    } on Object catch (error, stackTrace) {
      // An older bridge has no holds to tell; nothing is held then.
      AppLogger.warn('agent/holds failed', error, stackTrace);
    }
  }

  /// Fires when the PC's installed agents changed (re-read `agent/list`).
  Stream<void> get agentsChanged => _agentsChanged.stream;

  /// Whether Uxnan Desktop is connected to this PC's bridge right now.
  bool get desktopLinked =>
      _presence.value.any((c) => c.kind == ClientKind.desktop);

  /// The projects of [deviceId], by name — the list Uxnan Desktop shows too.
  Stream<List<Project>> projectsOf(String deviceId) =>
      _repository.watchProjects(deviceId);

  void _onPhase(ConnectionPhase phase) {
    final was = _phase;
    _phase = phase;
    if (phase == ConnectionPhase.connected &&
        was != ConnectionPhase.connected) {
      unawaited(sync());
      unawaited(_loadHolds());
    } else if (phase != ConnectionPhase.connected) {
      _presence.add(const []);
      _holds.add(const {});
      // A new connection may be a new bridge: its `bridge/status` stands
      // until it says otherwise.
      _bridgeUpdate.add(null);
    }
  }

  /// Converge with the connected PC's bridge. Calls that arrive while one runs
  /// are folded into one more pass afterwards. Never throws.
  Future<void> sync() {
    final running = _syncing;
    if (running != null) {
      _syncAgain = true;
      return running;
    }
    final run = _syncLoop();
    _syncing = run;
    return run.whenComplete(() => _syncing = null);
  }

  Future<void> _syncLoop() async {
    do {
      _syncAgain = false;
      final deviceId = _currentDeviceId();
      if (deviceId == null || _disposed) return;
      try {
        // What the user did here while this PC was out of reach goes first:
        // the bridge's state is read only once it has heard all of it, so a
        // snapshot can never undo an action it has not received yet.
        final outbox = _outbox;
        if (outbox != null && !await outbox.flush(deviceId, _sendRequest)) {
          return;
        }
        final cursor = await _cursorFor(deviceId);
        final response = await _sendRequest('sync/changes', {
          if (cursor != null) 'since': cursor.rev,
          if (cursor != null) 'storeId': cursor.storeId,
        });
        final result = response.result;
        if (result is! Map) continue;
        await _apply(deviceId, result.cast<String, dynamic>());
        // Then say what this phone is called — and adopt a name given to it
        // on another client since.
        await _phoneName?.describe(_sendRequest);
      } on Object catch (error, stackTrace) {
        AppLogger.warn('sync/changes failed', error, stackTrace);
      }
    } while (_syncAgain && !_disposed);
  }

  Future<void> _apply(String deviceId, Map<String, dynamic> changes) async {
    final reset = changes['reset'] == true;
    final threads = changes['threads'];
    final removedThreads = _strings(changes['removedThreadIds']);
    final live = changes['live'];
    await _threads.applyReplicaThreads(
      deviceId: deviceId,
      threads: threads is List ? threads : const [],
      removedIds: removedThreads,
      reset: reset,
      live: live is List ? live : null,
    );
    final projects = [
      for (final raw in changes['projects'] as List? ?? const [])
        if (raw is Map) Project.fromJson(raw.cast<String, dynamic>()),
    ];
    if (reset) {
      await _repository.replaceProjects(deviceId, projects);
    } else {
      await _repository.upsertProjects(deviceId, projects);
      await _repository.deleteProjects(
        deviceId,
        _strings(changes['removedProjectIds']),
      );
    }
    final settings = changes['settings'];
    final home = switch (settings) {
      {'home': final String home} => home,
      _ => null,
    };
    _home.add(home);
    _preferences.add(PcPreferences.fromSettings(settings));
    if (settings case {'name': final String name}) {
      await _adoptPcName(deviceId, name);
    }
    final (carriesRelay, relay) =
        IncomingMessageProcessor.relayOfSettings(settings);
    if (carriesRelay) await _adoptRelay(deviceId, relay);
    final hosts = IncomingMessageProcessor.hostsOfSettings(settings);
    if (hosts != null) await _adoptHosts(deviceId, hosts);
    _applyDevices(changes['devices']);
    _presence.add(ClientPresence.listFromJson(changes['clients']));
    final storeId = changes['storeId'];
    final rev = changes['rev'];
    if (storeId is String && rev is int) {
      await _saveCursor(
        deviceId,
        ReplicaCursor(storeId: storeId, rev: rev, home: home),
      );
    }
  }

  Future<ReplicaCursor?> _cursorFor(String deviceId) async {
    if (_cursorDevice != deviceId) {
      _cursorDevice = deviceId;
      _cursor = await _repository.cursor(deviceId);
      _home.add(_cursor?.home);
    }
    return _cursor;
  }

  Future<void> _saveCursor(String deviceId, ReplicaCursor cursor) async {
    _cursorDevice = deviceId;
    _cursor = cursor;
    await _repository.saveCursor(deviceId, cursor);
  }

  /// Whether a change carrying [rev] should be applied now. The next revision
  /// is taken (and remembered); one further ahead means something was missed,
  /// so the replica catches up — the change itself is still applied, the sync
  /// brings the rest; an older one is stale and dropped.
  Future<bool> _admit(String deviceId, int? rev) async {
    final cursor = await _cursorFor(deviceId);
    if (rev == null) return true;
    if (cursor == null) {
      unawaited(sync());
      return true;
    }
    if (rev <= cursor.rev) return false;
    if (rev == cursor.rev + 1) {
      await _saveCursor(deviceId, cursor.copyWith(rev: rev));
      return true;
    }
    unawaited(sync());
    return true;
  }

  void _onEvent(DomainEvent event) {
    final deviceId = _currentDeviceId();
    if (deviceId == null || _disposed) return;
    switch (event) {
      case ThreadUpdatedEvent(:final thread):
        unawaited(
          _whenAdmitted(deviceId, thread['rev'], () {
            return _threads.applyReplicaThreads(
              deviceId: deviceId,
              threads: [thread],
              removedIds: const [],
              reset: false,
            );
          }),
        );
      case ThreadDeletedEvent(:final threadId, :final rev):
        if (threadId == null) return;
        unawaited(
          _whenAdmitted(deviceId, rev, () {
            return _threads.applyReplicaThreads(
              deviceId: deviceId,
              threads: const [],
              removedIds: [threadId],
              reset: false,
            );
          }),
        );
      case ProjectUpdatedEvent(:final project):
        unawaited(
          _whenAdmitted(deviceId, project['rev'], () {
            return _repository.upsertProjects(deviceId, [
              Project.fromJson(project),
            ]);
          }),
        );
      case ProjectRemovedEvent(:final projectId, :final rev):
        unawaited(
          _whenAdmitted(deviceId, rev, () {
            return _repository.deleteProjects(deviceId, [projectId]);
          }),
        );
      case SettingsUpdatedEvent(
          :final home,
          :final name,
          :final rev,
          :final carriesRelay,
          :final relay,
          :final hosts,
          :final preferences,
        ):
        unawaited(
          _whenAdmitted(deviceId, rev, () async {
            if (preferences != null) _preferences.add(preferences);
            if (name != null) await _adoptPcName(deviceId, name);
            if (carriesRelay) await _adoptRelay(deviceId, relay);
            if (hosts != null) await _adoptHosts(deviceId, hosts);
            _home.add(home);
            final cursor = _cursor;
            if (cursor != null) {
              await _saveCursor(deviceId, cursor.copyWith(home: home));
            }
          }),
        );
      case PresenceUpdatedEvent(:final clients):
        _presence.add(ClientPresence.listFromJson(clients));
      case DevicesUpdatedEvent(:final devices):
        _applyDevices(devices);
      case AgentsUpdatedEvent():
        _agentsChanged.add(null);
      case AgentSessionHeldEvent(:final agentId, :final sessionId, :final hold):
        final next = Map<String, AgentSessionHold>.of(_holds.value);
        final key = agentSessionKey(agentId, sessionId);
        if (AgentSessionHold.fromJson(hold) case final AgentSessionHold h) {
          next[key] = h;
        } else {
          next.remove(key);
        }
        _holds.add(next);
      case BridgeUpdatedEvent(:final update):
        if (BridgeUpdate.fromJson(update) case final BridgeUpdate next) {
          _bridgeUpdate.add(next);
        }
      default:
        break;
    }
  }

  Future<void> _whenAdmitted(
    String deviceId,
    Object? rev,
    Future<void> Function() apply,
  ) async {
    try {
      if (await _admit(deviceId, rev is int ? rev : null)) await apply();
    } on Object catch (error, stackTrace) {
      AppLogger.warn('applying a bridge change failed', error, stackTrace);
    }
  }

  /// Registers the folder at [cwd] as a project of the PC (`project/add`) —
  /// the same list Uxnan Desktop shows. The phone may register folders inside
  /// the PC's start folder. Returns the project, or `null` when refused.
  Future<Project?> addProject(String cwd, {String? name}) async {
    final response = await _sendRequest('project/add', {
      'cwd': cwd,
      if (name != null) 'name': name,
    });
    final result = response.result;
    if (result is! Map) return null;
    final project = Project.fromJson(result.cast<String, dynamic>());
    final deviceId = _currentDeviceId();
    if (deviceId != null) {
      await _repository.upsertProjects(deviceId, [project]);
    }
    return project;
  }

  /// Removes a project from the PC's registry (`project/remove`) — here and in
  /// Uxnan Desktop. Its conversations are never deleted.
  Future<void> removeProject(String projectId) async {
    await _sendRequest('project/remove', {'projectId': projectId});
    final deviceId = _currentDeviceId();
    if (deviceId != null) {
      await _repository.deleteProjects(deviceId, [projectId]);
    }
  }

  /// Renames a project; an empty name restores the folder's.
  Future<void> renameProject(String projectId, String name) async {
    final response = await _sendRequest('project/rename', {
      'projectId': projectId,
      'name': name,
    });
    final result = response.result;
    final deviceId = _currentDeviceId();
    if (result is Map && deviceId != null) {
      await _repository.upsertProjects(deviceId, [
        Project.fromJson(result.cast<String, dynamic>()),
      ]);
    }
  }

  /// Changes the PC's shared start folder (`settings/set`) — for every client.
  Future<void> setHome(String home) async {
    final response = await _sendRequest('settings/set', {'home': home});
    final result = response.result;
    if (result is Map && result['home'] is String) {
      _home.add(result['home'] as String);
    }
  }

  /// Keeps the connected PC awake while agents work, or lets it sleep
  /// (`settings/set`) — for every client. Throws the bridge's [RpcError].
  Future<void> setKeepAwake({required bool enabled}) =>
      _setPreference({'keepAwakeWhileWorking': enabled});

  /// How long a new shared link lives unless its publisher says
  /// (`settings/set`; [days] one of [shareLifetimeChoices], `null`: until
  /// revoked) — for every client. Throws the bridge's [RpcError].
  Future<void> setShareLifetime(int? days) =>
      _setPreference({'shareLifetimeDays': days});

  /// The access mode new agent work starts in on the connected PC
  /// (`settings/set`) — every client's new conversations, its desktop's
  /// terminal launches and its workers. Throws the bridge's [RpcError].
  Future<void> setAccessMode(ApprovalMode mode) =>
      _setPreference({'accessMode': mode.name});

  Future<void> _setPreference(Map<String, dynamic> change) async {
    final response = await _sendRequest('settings/set', change);
    final error = response.error;
    if (error != null) throw error;
    final preferences = PcPreferences.fromSettings(response.result);
    if (preferences != null) _preferences.add(preferences);
  }

  /// Renames the PC [deviceId] for every client (`settings/set { name }`):
  /// shown here at once, and sent now — or, while that PC is out of reach,
  /// kept and sent dated when it is back (the latest rename wins).
  Future<void> renamePc(String deviceId, String name) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return;
    await _adoptPcName(deviceId, trimmed);
    final action = PendingAction(
      deviceId: deviceId,
      kind: PendingActionKind.renamePc,
      targetId: deviceId,
      value: trimmed,
      decidedAt: _outbox?.now() ?? DateTime.now(),
    );
    final reachable =
        _phase == ConnectionPhase.connected && _currentDeviceId() == deviceId;
    final outbox = _outbox;
    if (outbox == null) {
      if (reachable) await _sendRequest(action.kind.method, action.params());
      return;
    }
    await outbox.deliver(action, _sendRequest, reachable: reachable);
  }

  /// Renames this phone on every PC it is paired to: the connected one hears
  /// it now, the others the next time the phone connects to them.
  Future<void> renameThisPhone(String name) async {
    final phoneName = _phoneName;
    if (phoneName == null) return;
    await phoneName.rename(name);
    if (_phase == ConnectionPhase.connected && _currentDeviceId() != null) {
      await phoneName.describe(_sendRequest);
    }
  }

  /// Stores [name] as what this phone shows for the PC [deviceId].
  Future<void> _adoptPcName(String deviceId, String name) async {
    final pcs = _pcs;
    if (pcs == null || name.isEmpty) return;
    final pc = await pcs.getDevice(deviceId);
    if (pc == null || pc.displayName == name) return;
    await pcs.rename(deviceId, name);
  }

  /// Stores [relay] as how this phone reaches the PC [deviceId] from another
  /// network (`null`: the PC has none). The connection reads it from the
  /// store on its next dial.
  Future<void> _adoptRelay(String deviceId, RelayEndpoint? relay) async {
    final pcs = _pcs;
    if (pcs == null) return;
    final pc = await pcs.getDevice(deviceId);
    if (pc == null || pc.relay == relay) return;
    await pcs.recordRelay(deviceId, relay);
  }

  /// Stores [hosts] as where the PC [deviceId] listens for a direct
  /// connection — replacing, never adding to, what was kept (the addresses of
  /// a network the PC has left only cost the next dial a timeout). When they
  /// changed, the session hears it ([_onHostsChanged]) so a phone that fell
  /// back to the relay can try the PC's new address at once.
  Future<void> _adoptHosts(String deviceId, List<String> hosts) async {
    final pcs = _pcs;
    if (pcs == null) return;
    final pc = await pcs.getDevice(deviceId);
    if (pc == null || const ListEquality<String>().equals(pc.hosts, hosts)) {
      return;
    }
    await pcs.recordHosts(deviceId, hosts);
    _onHostsChanged?.call(deviceId);
  }

  void _applyDevices(Object? json) {
    final phones = PairedPhone.listFromJson(json);
    _devices.add(phones);
    // Renamed on another client: describe again, which settles on the latest
    // name and adopts it here.
    final phoneName = _phoneName;
    if (phoneName != null && phoneName.isRenamedIn(phones)) {
      unawaited(phoneName.describe(_sendRequest));
    }
  }

  /// Forgets everything kept for [deviceId] (the PC was removed).
  Future<void> forgetDevice(String deviceId) async {
    await _repository.forgetDevice(deviceId);
    if (_cursorDevice == deviceId) {
      _cursorDevice = null;
      _cursor = null;
    }
  }

  static List<String> _strings(Object? value) => [
        if (value is List)
          for (final item in value)
            if (item is String) item,
      ];

  /// Releases resources.
  Future<void> dispose() async {
    _disposed = true;
    await _eventsSub.cancel();
    await _phaseSub?.cancel();
    await _devices.close();
    await _presence.close();
    await _bridgeUpdate.close();
    await _holds.close();
    await _home.close();
    await _preferences.close();
    await _agentsChanged.close();
  }
}
