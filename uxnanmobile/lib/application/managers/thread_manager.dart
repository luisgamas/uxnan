import 'dart:async';
import 'dart:collection';
import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:rxdart/rxdart.dart';
import 'package:uuid/uuid.dart';
import 'package:uxnan/application/managers/action_outbox.dart';
import 'package:uxnan/application/managers/turn_outcome_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/core/utils/json_fingerprint.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/entities/agent_command.dart';
import 'package:uxnan/domain/entities/agent_descriptor.dart';
import 'package:uxnan/domain/entities/agent_model.dart';
import 'package:uxnan/domain/entities/auth_status.dart';
import 'package:uxnan/domain/entities/message.dart';
import 'package:uxnan/domain/entities/message_head.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/enums/approval_decision.dart';
import 'package:uxnan/domain/enums/approval_mode.dart';
import 'package:uxnan/domain/enums/assistant_response_phase.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/enums/message_delivery_state.dart';
import 'package:uxnan/domain/enums/message_role.dart';
import 'package:uxnan/domain/enums/system_content_kind.dart';
import 'package:uxnan/domain/enums/thread_activity.dart';
import 'package:uxnan/domain/enums/thread_status.dart';
import 'package:uxnan/domain/enums/thread_sync_state.dart';
import 'package:uxnan/domain/repositories/i_message_repository.dart';
import 'package:uxnan/domain/repositories/i_thread_repository.dart';
import 'package:uxnan/domain/services/work_runs.dart';
import 'package:uxnan/domain/value_objects/conversation_transfer.dart';
import 'package:uxnan/domain/value_objects/elicitation_resolution.dart';
import 'package:uxnan/domain/value_objects/git/git_worktree_entry.dart';
import 'package:uxnan/domain/value_objects/inline_attachments.dart';
import 'package:uxnan/domain/value_objects/message_content.dart';
import 'package:uxnan/domain/value_objects/pending_action.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/thread_origin.dart';
import 'package:uxnan/domain/value_objects/thread_queue_state.dart';
import 'package:uxnan/domain/value_objects/thread_search.dart';
import 'package:uxnan/domain/value_objects/turn_timeline_snapshot.dart';

/// Sends a JSON-RPC request and resolves with the bridge response.
typedef RpcSend = Future<RpcMessage> Function(
  String method, [
  Map<String, dynamic>? params,
]);

/// Coordinates threads and the active conversation timeline (spec 02a §5.2.2).
///
/// Builds the active thread's [TurnTimelineSnapshot] from the local message
/// repository and applies streaming [DomainEvent]s (turn started / delta /
/// completed) to it via the snapshot reducer. Thread/turn loading goes through
/// the injected [RpcSend].
class ThreadManager {
  /// Creates a [ThreadManager].
  ThreadManager({
    required IThreadRepository threadRepository,
    required IMessageRepository messageRepository,
    required Stream<DomainEvent> domainEvents,
    required RpcSend sendRequest,
    Stream<ConnectionPhase>? connectionPhases,
    String? Function()? foregroundThreadId,
    String? Function()? currentDeviceId,
    ActionOutbox? outbox,
    TurnOutcomeManager? turnOutcomes,
    Uuid? uuid,
    Duration resyncTimeout = const Duration(seconds: 8),
  })  : _threadRepository = threadRepository,
        _turnOutcomes = turnOutcomes,
        _messageRepository = messageRepository,
        _sendRequest = sendRequest,
        _foregroundThreadId = foregroundThreadId,
        _currentDeviceId = currentDeviceId,
        _outbox = outbox,
        _uuid = uuid ?? const Uuid(),
        _resyncTimeout = resyncTimeout {
    _eventsSub = domainEvents.listen(_applyEvent);
    _phaseSub = connectionPhases?.listen(_onConnectionPhase);
  }

  /// Room for one turn's messages in the order index: a message's position is
  /// its turn's `seq` times this, plus its slot in the turn (see [_seqOrder]).
  static const int _orderStride = 1000;

  final IThreadRepository _threadRepository;
  final IMessageRepository _messageRepository;
  final RpcSend _sendRequest;

  /// Upper bound on the **resync** `turn/list` round-trip (the newest-page pull
  /// run on resume/reconnect). Tighter than the correlator's 30 s default so a
  /// resync issued over a socket that went half-open while backgrounded fails
  /// fast and "keeps local" — the live re-attach (`activeTurnId` + the
  /// `_ensureLive` self-heal) then restores the in-flight turn from the
  /// stream — instead of hanging the thread view for 30 s (Bug A). Injectable
  /// so tests don't wait it out; older-page paging keeps the default timeout.
  final Duration _resyncTimeout;

  /// Returns the threadId of the conversation the user is currently viewing in
  /// the foreground (null when none). A reply that lands in a thread the user
  /// is NOT viewing is marked unread.
  final String? Function()? _foregroundThreadId;

  /// The PC this app is connected to, so a thread another client starts on it
  /// is filed under that PC the moment `stream/thread/updated` announces it.
  final String? Function()? _currentDeviceId;

  /// Where a conversation action waits while its PC is out of reach; `null`
  /// sends every action right away, best-effort.
  final ActionOutbox? _outbox;

  final Uuid _uuid;

  /// Where each turn's measured state (changes, usage limit) is kept: every
  /// page of turns read here is handed to it.
  final TurnOutcomeManager? _turnOutcomes;

  /// Approvals and questions the bridge announced as settled — answered here,
  /// on another client, or timed out. The card providers listen and retire
  /// their card for that id.
  final PublishSubject<ElicitationResolution> _resolutions =
      PublishSubject<ElicitationResolution>();

  final BehaviorSubject<TurnTimelineSnapshot> _timeline =
      BehaviorSubject.seeded(const TurnTimelineSnapshot());

  /// In-flight turn per thread, kept in memory so a streaming response survives
  /// leaving and re-entering the conversation screen (the manager is a
  /// singleton). The agent on the PC keeps running regardless; this just keeps
  /// the phone's view of it alive. Keyed by threadId.
  final Map<String, _LiveTurn> _live = {};

  /// Per-thread live activity (running/error), surfaced on the thread list so
  /// each card shows whether its conversation is currently working — even when
  /// its screen is closed. Idle threads are absent from the map.
  /// Threads whose agent has asked the user something and is holding: the
  /// pending approval / question ids, keyed by thread.
  ///
  /// Kept HERE rather than derived from the open conversation because the
  /// blocks arrive for every thread, not just the one on screen — which is the
  /// only reason the list can tell "working" from "waiting for you" at all.
  /// Lost on restart, and rebuilt on the next resync, since `turn/list` replays
  /// the same blocks.
  final BehaviorSubject<Map<String, Set<String>>> _awaitingInput =
      BehaviorSubject<Map<String, Set<String>>>.seeded({});

  final BehaviorSubject<Map<String, ThreadActivity>> _activity =
      BehaviorSubject.seeded(const {});

  /// Thread ids with an unread agent reply (a turn completed while the user was
  /// not viewing that conversation). Cleared when the conversation is opened.
  /// In memory only (resets on restart).
  final BehaviorSubject<Set<String>> _unread = BehaviorSubject.seeded(const {});

  /// Threads whose in-flight state we have actually confirmed with the bridge
  /// since the current connection was established.
  ///
  /// Until a thread is in here we do not know whether a turn is running: the
  /// live state lives in the bridge process and reaches us only via
  /// `turn/list`. Reopening the app with a turn still running leaves a window
  /// where the thread looks idle, and a client that trusts that window tells
  /// the user "Send" for a message the bridge is about to queue. Callers treat
  /// absence as "possibly busy" — see [isTurnStateKnown].
  final BehaviorSubject<Set<String>> _turnStateKnown =
      BehaviorSubject.seeded(const {});

  /// Per-thread message queue as the BRIDGE reports it — the follow-ups sent
  /// while a turn was in flight. Mirrored, never owned: the bridge drains the
  /// queue whether or not this app is running, so this map is refreshed from
  /// `stream/queue/updated` and re-read on every `turn/list` resync. Threads
  /// with nothing queued are absent.
  final BehaviorSubject<Map<String, ThreadQueueState>> _queues =
      BehaviorSubject.seeded(const {});

  /// Latest persisted messages for the active thread (from the local repo),
  /// composed with any [_LiveTurn] overlay to build the active timeline.
  List<Message> _activePersisted = const [];

  /// Whether the active conversation's newest page has been asked of the
  /// bridge and answered (or the asking failed) since it was opened. Until
  /// then a conversation with nothing stored is being read, not empty.
  bool _activeNewestRead = false;

  /// Bumped whenever the active window is re-subscribed, so a reading of an
  /// earlier subscription that lands late is not applied over a newer one.
  int _watchGeneration = 0;

  /// The newest stored messages of the last few conversations shown or
  /// warmed ([warmRecentWindows]), most recently used last: what opening one
  /// of them draws in its very first frame, before the store has answered.
  /// The store's own reading replaces it a moment later, so a window that went
  /// stale while it waited here is shown for no longer than that.
  final LinkedHashMap<String, List<Message>> _openingWindows =
      LinkedHashMap<String, List<Message>>();

  /// The `lastActivity` each warmed window was read at, so a conversation
  /// that has not moved since is not read again.
  final Map<String, DateTime?> _openingWindowStamps = {};

  /// How many conversations keep an opening window.
  static const int _openingWindowCount = 8;

  /// How many of a PC's most recently active open conversations are warmed
  /// when its list is synced.
  static const int _warmedConversations = 6;

  /// A warm-up is running; another request waits for it and runs once after.
  Future<void>? _warming;
  String? _warmAgainFor;

  /// One page of timeline history (messages rendered per local window step).
  static const int _historyPageSize = 40;

  /// How many of the newest messages a conversation renders when it opens —
  /// about six turns, more than a screenful. The timeline is anchored at the
  /// top, so opening at its end lays out every rendered message, one after the
  /// other, in the first frame: forty took ~110 ms on a mid-range phone. Older
  /// ones come in a page at a time as the reader asks ([loadMoreHistory]).
  static const int _openingWindow = 12;

  /// One page of remote history (turns fetched per `turn/list` call). Matches
  /// the bridge's default turn limit so a page maps to one bridge slice.
  static const int _turnPageSize = 20;

  /// How many of the most-recent persisted messages the active timeline
  /// renders. The local store holds the pages fetched so far; this bounds the
  /// rendered window so a long history doesn't build thousands of widgets at
  /// once, and grows by a page when the user scrolls to the top
  /// ([loadMoreHistory]).
  int _renderLimit = _openingWindow;

  /// Turn-index offset of the oldest turn fetched so far for the active thread.
  /// `0` once the whole thread has been pulled (or on an older bridge that
  /// doesn't report `total`, disabling remote back-paging); `> 0` means older
  /// turns remain on the bridge and can be paged in by [loadMoreHistory].
  int _remoteOldestOffset = 0;

  /// `true` while an older-page `turn/list` fetch is in flight, so a double tap
  /// on "show earlier" doesn't fire two overlapping fetches.
  bool _loadingOlder = false;

  /// Token usage of each thread's most recent turn (context occupied, and the
  /// model's window when known), reported via `turn/completed`. In memory only.
  final BehaviorSubject<Map<String, ({int tokens, int? contextWindow})>>
      _contextUsage = BehaviorSubject.seeded(const {});

  /// Concrete model each thread's agent resolved its alias to most recently
  /// (e.g. `opus` → `claude-opus-4-8`), reported via `stream/model/resolved`.
  /// Kept in memory only: re-derived on the next turn, never persisted.
  final BehaviorSubject<Map<String, String>> _resolvedModels =
      BehaviorSubject.seeded(const {});
  String? _activeThreadId;
  StreamSubscription<List<Message>>? _messagesSub;
  late final StreamSubscription<DomainEvent> _eventsSub;
  StreamSubscription<ConnectionPhase>? _phaseSub;
  bool _disposed = false;

  /// Newest-page reads already in flight, keyed by thread.
  final Map<String, Future<void>> _resyncOperations = {};

  /// At most one coalesced follow-up read per thread. An explicit refresh that
  /// arrives during the navigation read must observe state newer than that
  /// first snapshot; repeated reconnect/resume requests share this Future.
  final Map<String, Future<void>> _queuedResyncOperations = {};

  /// Last observed connection phase, to detect transitions INTO connected.
  ConnectionPhase? _lastPhase;

  /// Re-syncs the active thread every time the channel (re)connects. The
  /// bridge's catch-up replay is a bounded in-memory window (it evicts old
  /// frames), so a long disconnection mid-turn can NOT be recovered from the
  /// stream alone — only a `turn/list` re-pull restores the output produced
  /// while the phone was away. This also covers the reconnect paths that don't
  /// go through an app-lifecycle resume (a network blip with the screen on)
  /// and retries a cold-start resync that timed out while the channel was
  /// still coming up.
  void _onConnectionPhase(ConnectionPhase phase) {
    if (_disposed) return;
    final was = _lastPhase;
    _lastPhase = phase;
    if (phase == ConnectionPhase.connected &&
        was != ConnectionPhase.connected) {
      // A new connection can be a different bridge process, or the same one
      // after minutes away: whatever we knew about which turns were running is
      // no longer confirmed until this connection tells us again.
      if (_turnStateKnown.value.isNotEmpty) _turnStateKnown.add(const {});
      unawaited(resyncActive());
    }
  }

  /// Reactive list of threads.
  Stream<List<Thread>> get threadsStream => _threadRepository.watchThreads();

  /// Approvals/questions the bridge announced as settled (see [_resolutions]).
  Stream<ElicitationResolution> get resolutionsStream => _resolutions.stream;

  /// The active thread's timeline (current value replayed on listen).
  Stream<TurnTimelineSnapshot> get timelineStream => _timeline.stream;

  /// Map of threadId → concrete resolved model id (current value replayed).
  Stream<Map<String, String>> get resolvedModelsStream =>
      _resolvedModels.stream;

  /// Map of threadId → the ids it is waiting on the user to answer. A thread
  /// absent from the map is not waiting for anyone.
  Stream<Map<String, Set<String>>> get awaitingInputStream =>
      _awaitingInput.stream;

  /// Map of threadId → live [ThreadActivity] (running/error), for the list.
  /// Idle threads are omitted from the map.
  Stream<Map<String, ThreadActivity>> get activityStream => _activity.stream;

  /// Set of thread ids with an unread agent reply, for the list's unread style.
  Stream<Set<String>> get unreadStream => _unread.stream;

  /// Map of threadId → its live [ThreadQueueState]. Threads with an empty,
  /// un-paused queue are omitted from the map.
  Stream<Map<String, ThreadQueueState>> get queuesStream => _queues.stream;

  /// Thread ids whose in-flight state has been confirmed on this connection.
  Stream<Set<String>> get turnStateKnownStream => _turnStateKnown.stream;

  /// Whether we have confirmed with the bridge whether [threadId] has a turn
  /// running. False right after opening the app (or reconnecting) until the
  /// first `turn/list` lands — treat it as "possibly busy", never as idle.
  bool isTurnStateKnown(String threadId) =>
      _turnStateKnown.value.contains(threadId);

  /// The current queue state for [threadId] (empty when nothing is waiting).
  ThreadQueueState queueOf(String threadId) =>
      _queues.value[threadId] ?? ThreadQueueState.empty;

  /// Clears the unread flag for [threadId] (the user opened/returned to it).
  void markRead(String threadId) {
    if (!_unread.value.contains(threadId)) return;
    _unread.add({..._unread.value}..remove(threadId));
  }

  void _markUnread(String threadId) {
    if (_unread.value.contains(threadId)) return;
    _unread.add({..._unread.value, threadId});
  }

  /// Map of threadId → most recent turn token usage (`tokens` occupied and the
  /// model `contextWindow` when known), for the context indicator.
  Stream<Map<String, ({int tokens, int? contextWindow})>>
      get contextUsageStream => _contextUsage.stream;

  /// The active thread's current timeline snapshot.
  TurnTimelineSnapshot get timeline => _timeline.value;

  /// The active thread id, if any.
  String? get activeThreadId => _activeThreadId;

  /// Applies one `sync/changes` answer's conversations to this phone's copy
  /// of [deviceId]'s bridge (architecture/02a §5.8.17): upserts [threads],
  /// forgets [removedIds], and on a full snapshot ([reset]) also forgets every
  /// conversation of that PC the bridge no longer has.
  ///
  /// [live] is the bridge's whole live set (`SyncChanges.live`): every thread
  /// of that PC running or waiting on the user right now, whether or not it
  /// changed since the last revision — what makes the list right the moment
  /// the phone reconnects, without opening a chat. A bridge too old to send it
  /// (`null`) leaves the running flag to each thread's own `activeTurnId`.
  Future<void> applyReplicaThreads({
    required String deviceId,
    required List<Object?> threads,
    required List<String> removedIds,
    required bool reset,
    List<Object?>? live,
  }) async {
    final kept = <String>{};
    for (final raw in threads) {
      if (raw is! Map || raw['id'] is! String) continue;
      final json = raw.cast<String, dynamic>();
      await _adoptBridgeThread(json, deviceId: deviceId);
      kept.add(json['id'] as String);
      if (live == null &&
          json['activeTurnId'] is String &&
          !_live.containsKey(json['id'])) {
        _setActivity(json['id'] as String, ThreadActivity.running);
      }
    }
    for (final id in removedIds) {
      await _forgetThread(id);
    }
    if (reset) {
      for (final thread in await _threadRepository.getThreads()) {
        if (thread.deviceId == deviceId && !kept.contains(thread.id)) {
          await _forgetThread(thread.id);
        }
      }
    }
    if (live != null) await _adoptLiveState(deviceId, live);
    // The list of that PC has just been brought up to date: read ahead what
    // opening its likeliest conversations will show.
    unawaited(warmRecentWindows(deviceId));
  }

  /// Makes this phone's live state for [deviceId]'s threads what the bridge
  /// says it is now: running where a turn is in flight, waiting where its
  /// agent holds a request open, and neither everywhere else — which also
  /// clears a "working" left from before a disconnect. A thread this phone is
  /// following on the stream keeps what the stream told it: that is newer
  /// than any snapshot.
  Future<void> _adoptLiveState(String deviceId, List<Object?> live) async {
    final running = <String>{};
    final awaiting = <String, Set<String>>{};
    for (final raw in live) {
      if (raw is! Map || raw['threadId'] is! String) continue;
      final id = raw['threadId'] as String;
      if (raw['activeTurnId'] is String) running.add(id);
      final open = raw['awaitingInput'];
      if (open is List) {
        final ids = open.whereType<String>().toSet();
        if (ids.isNotEmpty) awaiting[id] = ids;
      }
    }
    final mine = {
      for (final thread in await _threadRepository.getThreads())
        if (thread.deviceId == deviceId) thread.id,
    };
    final activity = Map<String, ThreadActivity>.from(_activity.value);
    final waiting = {
      for (final entry in _awaitingInput.value.entries)
        entry.key: {...entry.value},
    };
    for (final id in mine) {
      if (_live.containsKey(id)) continue;
      if (running.contains(id)) {
        activity[id] = ThreadActivity.running;
      } else if (activity[id] == ThreadActivity.running) {
        activity.remove(id);
      }
      final open = awaiting[id];
      if (open != null) {
        waiting[id] = open;
      } else {
        waiting.remove(id);
      }
    }
    _activity.add(activity);
    _awaitingInput.add(waiting);
    // The live set is every thread of that PC with a turn in flight, as of
    // this connection: for each of its threads, whether one is running is
    // now known — a conversation opened after this needs no `turn/list` before
    // its composer can promise an immediate send.
    final known = {..._turnStateKnown.value, ...mine};
    if (known.length != _turnStateKnown.value.length) {
      _turnStateKnown.add(known);
    }
  }

  /// Asks the bridge which folders are worktrees of the repository at [cwd].
  ///
  /// Returns an empty list when the bridge does not know the method — a bridge
  /// older than this feature answers "method not found", and the caller's job
  /// is then to leave the folder list flat rather than guess a hierarchy from
  /// path prefixes. Guessing is precisely what this method exists to stop: a
  /// worktree can live anywhere, and the ones grouped under the folder uxnan
  /// manages share a prefix with worktrees of OTHER repositories.
  Future<List<GitWorktreeEntry>> loadWorktrees(String cwd) async {
    try {
      final response = await _sendRequest('git/worktrees', {'cwd': cwd});
      final result = response.result;
      final entries = result is Map ? result['worktrees'] : null;
      if (entries is! List) return const [];
      return [
        for (final raw in entries)
          if (raw is Map)
            GitWorktreeEntry.fromJson(raw.cast<String, dynamic>()),
      ];
    } on Object {
      return const [];
    }
  }

  /// Loads the bridge's agent list (`agent/list`).
  Future<List<AgentDescriptor>> loadAgents() async {
    final response = await _sendRequest('agent/list');
    final result = response.result;
    final agents = result is Map ? result['agents'] : null;
    if (agents is! List) return const [];
    return [
      for (final raw in agents)
        if (raw is Map) AgentDescriptor.fromJson(raw.cast<String, dynamic>()),
    ].where((agent) => !agent.deprecated).toList();
  }

  /// Changes the model a thread's agent uses (`thread/setModel`) and mirrors it
  /// locally so the conversation reflects it immediately.
  Future<void> setThreadModel(String threadId, String model) async {
    await _sendRequest('thread/setModel', {
      'threadId': threadId,
      'model': model,
    });
    final thread = await _threadRepository.getThread(threadId);
    if (thread != null) {
      await _threadRepository.saveThread(thread.copyWith(model: model));
    }
  }

  /// Renames a thread (`thread/rename`), mirroring the new title locally first
  /// so the UI updates immediately; the bridge hears it now, or when its PC is
  /// reachable again (see [_deliver]).
  Future<void> renameThread(String threadId, String title) async {
    final trimmed = title.trim();
    if (trimmed.isEmpty) return;
    final thread = await _threadRepository.getThread(threadId);
    if (thread != null) {
      await _threadRepository.saveThread(thread.copyWith(title: trimmed));
    }
    await _deliver(
      threadId,
      PendingActionKind.renameThread,
      deviceId: thread?.deviceId,
      title: trimmed,
    );
  }

  /// Deletes a thread (`thread/delete`), removing it locally first. Clears the
  /// active timeline if the deleted thread was active. The bridge hears it now,
  /// or when its PC is reachable again (see [_deliver]).
  Future<void> deleteThread(String threadId) async {
    final deviceId = (await _threadRepository.getThread(threadId))?.deviceId;
    await _forgetThread(threadId);
    await _deliver(
      threadId,
      PendingActionKind.deleteThread,
      deviceId: deviceId,
    );
  }

  /// Tells the conversation's PC what the user did to it.
  ///
  /// Sent right away while that PC is the one connected. Otherwise — another
  /// PC is connected, none is, or the request is lost on the way — it waits in
  /// the [ActionOutbox] and is sent, dated, when the PC is reachable again; the
  /// bridge applies it only if nothing decided the same thing later elsewhere
  /// (architecture/02a §5.8.17). An action the bridge refuses is not kept.
  Future<void> _deliver(
    String threadId,
    PendingActionKind kind, {
    String? deviceId,
    String? title,
  }) async {
    final pc = deviceId ?? _currentDeviceId?.call() ?? '';
    final outbox = _outbox;
    final action = PendingAction(
      deviceId: pc,
      kind: kind,
      targetId: threadId,
      value: title,
      decidedAt: outbox?.now() ?? DateTime.now(),
    );
    if (outbox == null || pc.isEmpty) {
      // Nowhere to keep it: best-effort, now.
      try {
        await _sendRequest(kind.method, action.params());
      } on Object catch (error, stackTrace) {
        AppLogger.warn('${kind.method} failed', error, stackTrace);
      }
      return;
    }
    await outbox.deliver(action, _sendRequest, reachable: _reaches(pc));
  }

  /// Whether the PC [deviceId] is the one this app is connected to now.
  bool _reaches(String deviceId) {
    if (_lastPhase != null && _lastPhase != ConnectionPhase.connected) {
      return false;
    }
    return _currentDeviceId?.call() == deviceId;
  }

  /// Drops everything this app holds for [threadId] — the stored thread, its
  /// live turn, and the open timeline when it is the active one. Shared by a
  /// delete made here and one announced by the bridge (`stream/thread/deleted`).
  Future<void> _forgetThread(String threadId) async {
    await _threadRepository.deleteThread(threadId);
    _live.remove(threadId);
    _openingWindows.remove(threadId);
    _openingWindowStamps.remove(threadId);
    _setActivity(threadId, ThreadActivity.idle);
    if (_activeThreadId == threadId) {
      await _messagesSub?.cancel();
      _messagesSub = null;
      _activeThreadId = null;
      _activePersisted = const [];
      _timeline.add(const TurnTimelineSnapshot());
    }
  }

  /// Adopts a thread the bridge announced (`stream/thread/updated`) or
  /// synced (`sync/changes`): a new one another client started is stored under
  /// its PC; a known one is updated in place, keeping what only this app knows
  /// (its PC, its worktree path). The title is the bridge's — it names every
  /// conversation, provisional and generated, for every client alike.
  Future<void> _adoptBridgeThread(
    Map<String, dynamic> json, {
    String? deviceId,
  }) async {
    final incoming = _parseThread(json);
    final existing = await _threadRepository.getThread(incoming.id);
    await _threadRepository.saveThread(
      incoming.copyWith(
        deviceId: existing?.deviceId ?? deviceId ?? _currentDeviceId?.call(),
        worktreePath: existing?.worktreePath,
      ),
    );
  }

  /// Makes sure [threadId] is stored locally, reading it from the bridge when a
  /// turn arrives for a thread whose announcement this app missed.
  Future<void> _ensureThreadKnown(String threadId) async {
    if (await _threadRepository.getThread(threadId) != null) return;
    try {
      final res = await _sendRequest('thread/read', {'threadId': threadId});
      final result = res.result;
      if (result is Map) {
        await _adoptBridgeThread(result.cast<String, dynamic>());
      }
    } on Object catch (error, stackTrace) {
      AppLogger.warn(
        'thread/read for an announced turn failed',
        error,
        stackTrace,
      );
    }
  }

  /// Places a user turn the bridge announced (`stream/turn/created`).
  ///
  /// - **Our own send** ([clientTurnId] is the id of the bubble we already
  ///   show): stamp that bubble with its turn, so the timeline never holds the
  ///   message twice — this can land before `turn/send` returns.
  /// - **Already known** (a resync got there first): nothing to do.
  /// - **Another client's prompt**: stored now, at the end, so it sits above
  ///   the answer that is about to stream instead of being discovered after it.
  Future<void> _adoptCreatedTurn(
    String threadId,
    Map<String, dynamic> turn,
    String? clientTurnId,
  ) {
    final turnId = turn['id'] as String;
    _noteSeq(turnId, turn['seq']);
    final userOrder = _seqOrder(turn['seq'], MessageRole.user);
    final queued = turn['status'] == 'queued';
    final state =
        queued ? MessageDeliveryState.queued : MessageDeliveryState.sent;
    unawaited(_ensureThreadKnown(threadId));
    return _serializeWrite(() async {
      // The echo still waiting on its send has no turn yet; a copy already
      // stamped carries this turn's id.
      final messages = await _messageRepository.getMessagesForTurns(
        threadId,
        {turnId},
        includeUnstamped: true,
      );
      if (clientTurnId != null) {
        for (final message in messages) {
          if (message.id != clientTurnId) continue;
          // Only a bubble still waiting on its send is ours to settle; a later
          // state (failed, cancelled) came from something newer than this.
          if (message.deliveryState != MessageDeliveryState.sending) return;
          await _messageRepository.saveMessage(
            message.copyWith(
              turnId: turnId,
              deliveryState: state,
              orderIndex: userOrder,
            ),
          );
          return;
        }
      }
      final known = messages.any(
        (m) => m.role == MessageRole.user && m.turnId == turnId,
      );
      if (known) return;
      final user = _userMessageOf(turn);
      if (user == null) return;
      await _messageRepository.saveMessage(
        Message(
          id: _streamUserId(turnId),
          threadId: threadId,
          turnId: turnId,
          role: MessageRole.user,
          contents: _userContents(user.text, user.images),
          deliveryState: state,
          orderIndex: userOrder ?? _maxOrder(messages) + 1,
          createdAt: _millisToDate(user.createdAt ?? turn['createdAt']),
        ),
      );
    });
  }

  /// The user's message in a wire turn — its text and the images the bridge
  /// keeps with it — when it has either.
  static ({String text, List<MessageContent> images, Object? createdAt})?
      _userMessageOf(Map<String, dynamic> turn) {
    final messages = turn['messages'];
    if (messages is! List) return null;
    for (final raw in messages) {
      if (raw is! Map || raw['role'] != 'user') continue;
      final content = raw['content'];
      final text = content is String ? content : '';
      final images = _attachmentsOf(raw);
      if (text.isNotEmpty || images.isNotEmpty) {
        return (text: text, images: images, createdAt: raw['createdAt']);
      }
    }
    return null;
  }

  /// The images and files a wire user message carries
  /// (`Message.attachments`), in the order of the attachment markers in its
  /// text, as references to fetch with `turn/attachment` when they are shown.
  /// An image MIME type is an image; anything else is a file.
  static List<MessageContent> _attachmentsOf(Map<dynamic, dynamic> message) {
    final raw = message['attachments'];
    if (raw is! List) return const [];
    return [
      for (final entry in raw)
        if (entry is Map &&
            entry['id'] is String &&
            (entry['id'] as String).isNotEmpty)
          _attachmentOf(entry),
    ];
  }

  static MessageContent _attachmentOf(Map<dynamic, dynamic> entry) {
    final mimeType = entry['mimeType'] is String
        ? entry['mimeType'] as String
        : 'application/octet-stream';
    final name = entry['name'] is String ? entry['name'] as String : null;
    if (!mimeType.startsWith('image/')) {
      return AttachedFileContent(
        name: name ?? entry['id'] as String,
        mimeType: mimeType,
        bytes: (entry['bytes'] as num?)?.toInt() ?? 0,
        attachmentId: entry['id'] as String,
      );
    }
    return ImageContent(
      mimeType: mimeType,
      name: name,
      attachmentId: entry['id'] as String,
      width: entry['width'] is int ? entry['width'] as int : null,
      height: entry['height'] is int ? entry['height'] as int : null,
    );
  }

  /// A user message's contents: its text when it has any (one attachment
  /// marker per image or file), then its images and files in marker order.
  static List<MessageContent> _userContents(
    String text,
    List<MessageContent> attachments,
  ) =>
      [if (text.isNotEmpty) TextContent(text), ...attachments];

  /// Images of user messages already fetched, newest last (bounded).
  final LinkedHashMap<String, Future<Uint8List?>> _attachmentCache =
      LinkedHashMap();

  /// How many fetched images stay in memory.
  static const int _attachmentCacheSize = 40;

  /// The bytes of an image a user message carries, asked of the bridge once
  /// (`turn/attachment`) and then kept; null when it cannot be had now.
  Future<Uint8List?> loadAttachment(String threadId, String attachmentId) {
    final key = '$threadId/$attachmentId';
    final cached = _attachmentCache.remove(key);
    if (cached != null) {
      _attachmentCache[key] = cached;
      return cached;
    }
    final future = _fetchAttachment(threadId, attachmentId);
    _attachmentCache[key] = future;
    while (_attachmentCache.length > _attachmentCacheSize) {
      _attachmentCache.remove(_attachmentCache.keys.first);
    }
    // A failure is not kept: the next view of the message asks again.
    unawaited(
      future.then((bytes) {
        if (bytes == null) _attachmentCache.remove(key);
      }),
    );
    return future;
  }

  Future<Uint8List?> _fetchAttachment(
    String threadId,
    String attachmentId,
  ) async {
    try {
      final res = await _sendRequest('turn/attachment', {
        'threadId': threadId,
        'attachmentId': attachmentId,
      });
      final result = res.result;
      if (res.error != null || result is! Map) return null;
      final data = result['base64Data'];
      return data is String ? base64Decode(data) : null;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('turn/attachment failed', error, stackTrace);
      return null;
    }
  }

  /// Archives a thread (`thread/archive`): sets its local status to
  /// [ThreadStatus.archived] first (so it leaves the active list immediately);
  /// the bridge hears it now, or when its PC is reachable again (see
  /// [_deliver]). Nothing is deleted — [unarchiveThread] restores it.
  Future<void> archiveThread(String threadId) =>
      _setArchived(threadId, archived: true);

  /// Restores an archived thread (`thread/unarchive`): sets its local status
  /// back to [ThreadStatus.active]; the bridge hears it as for [archiveThread].
  Future<void> unarchiveThread(String threadId) =>
      _setArchived(threadId, archived: false);

  Future<void> _setArchived(
    String threadId, {
    required bool archived,
  }) async {
    final thread = await _threadRepository.getThread(threadId);
    if (thread != null) {
      await _threadRepository.saveThread(
        thread.copyWith(
          status: archived ? ThreadStatus.archived : ThreadStatus.active,
        ),
      );
    }
    await _deliver(
      threadId,
      archived
          ? PendingActionKind.archiveThread
          : PendingActionKind.unarchiveThread,
      deviceId: thread?.deviceId,
    );
  }

  /// Closes a conversation (`thread/close`): the person is done with it for
  /// now, on every device (architecture/02a §5.8.16). Nothing is deleted or
  /// stopped. Its local status flips first, so it folds away at once; the
  /// bridge hears it now, or when its PC is reachable again (see [_deliver]).
  /// An archived conversation is left as it is.
  Future<void> closeThread(String threadId) => _setOpen(threadId, open: false);

  /// Reopens a closed conversation (`thread/reopen`): back in every
  /// device's list. Delivered as for [closeThread].
  Future<void> reopenThread(String threadId) => _setOpen(threadId, open: true);

  Future<void> _setOpen(String threadId, {required bool open}) async {
    final thread = await _threadRepository.getThread(threadId);
    if (thread?.status == ThreadStatus.archived) return;
    if (thread != null) {
      await _threadRepository.saveThread(
        thread.copyWith(
          status: open ? ThreadStatus.active : ThreadStatus.closed,
        ),
      );
    }
    await _deliver(
      threadId,
      open ? PendingActionKind.reopenThread : PendingActionKind.closeThread,
      deviceId: thread?.deviceId,
    );
  }

  /// Resumes [threadId] on the bridge (`thread/resume`) so its agent session can
  /// continue a conversation that had gone idle; flips the local status back to
  /// active. Best-effort — degrades gracefully against an older bridge.
  Future<void> resumeThread(String threadId) async {
    final thread = await _threadRepository.getThread(threadId);
    // Don't reactivate a thread the user archived on purpose (merely opening it
    // to read should not un-archive it), nor reopen a closed one: reading is
    // not deciding (a message or "Reopen" is).
    if (thread?.status == ThreadStatus.archived) return;
    if (thread != null &&
        thread.status != ThreadStatus.active &&
        thread.status != ThreadStatus.closed) {
      await _threadRepository.saveThread(
        thread.copyWith(status: ThreadStatus.active),
      );
    }
    try {
      await _sendRequest('thread/resume', {'threadId': threadId});
    } on Object catch (error, stackTrace) {
      AppLogger.warn('thread/resume failed (kept local)', error, stackTrace);
    }
  }

  /// Whether [cwd] still exists on the bridge (`workspace/exists`). A thread's
  /// folder or worktree can be removed outside the app, leaving its `cwd` dead.
  /// Fail-open: returns true on a transient error or an older bridge, so the
  /// composer is only disabled on a confirmed-vanished cwd.
  Future<bool> workspaceExists(String cwd) async {
    try {
      final res = await _sendRequest('workspace/exists', {'cwd': cwd});
      if (res.error != null) return true;
      final result = res.result;
      if (result is Map && result['exists'] is bool) {
        return result['exists'] as bool;
      }
      return true;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('workspace/exists failed', error, stackTrace);
      return true;
    }
  }

  /// Reads the bridge record for [threadId] (`thread/read`) and returns the
  /// agent's native session id (Claude `session_id`, OpenCode `sessionID`, …),
  /// or `null` when unknown / unsupported / offline. Lets the conversation show
  /// "resume from the CLI" beyond the bridge thread id. Failures degrade to
  /// `null` rather than surfacing an error.
  Future<String?> readAgentSessionId(String threadId) async {
    try {
      final res = await _sendRequest('thread/read', {'threadId': threadId});
      if (res.error != null) return null;
      final result = res.result;
      if (result is Map) {
        final id = result['agentSessionId'];
        if (id is String && id.isNotEmpty) return id;
      }
      return null;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('thread/read failed', error, stackTrace);
      return null;
    }
  }

  /// Reads the persisted per-thread access (approval) mode from the bridge
  /// (`thread/read`), or `null` when unknown / unsupported / offline — so the
  /// conversation can seed its mode from the server (the source of truth) on
  /// open. Failures degrade to `null` (keep the local default).
  Future<ApprovalMode?> readAccessMode(String threadId) async {
    try {
      final res = await _sendRequest('thread/read', {'threadId': threadId});
      if (res.error != null) return null;
      final result = res.result;
      if (result is Map) {
        return ApprovalMode.fromName(result['accessMode']);
      }
      return null;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('thread/read accessMode failed', error, stackTrace);
      return null;
    }
  }

  /// Persists the per-thread access (approval) [mode] on the bridge
  /// (`thread/setAccessMode`) so the choice survives a restart and is shared
  /// across devices. Best-effort: failures (offline / older bridge) are
  /// swallowed so the local UI choice still applies this session.
  Future<void> setAccessMode(String threadId, ApprovalMode mode) async {
    try {
      await _sendRequest('thread/setAccessMode', {
        'threadId': threadId,
        'mode': mode.name,
      });
    } on Object catch (error, stackTrace) {
      AppLogger.warn('thread/setAccessMode failed', error, stackTrace);
    }
  }

  /// Forks [threadId] on the bridge (`thread/fork`): a copy with the same
  /// agent — its history copied, and its first message carrying a selection
  /// of it, since a fork's agent session starts empty (architecture/02a
  /// §5.8.21). The new conversation is stored under the source's PC and
  /// returned so the caller can open it; null when the bridge refuses.
  Future<Thread?> forkThread(String threadId) async {
    final RpcMessage response;
    try {
      response = await _sendRequest('thread/fork', {'threadId': threadId});
    } on Object catch (error, stackTrace) {
      AppLogger.warn('thread/fork failed', error, stackTrace);
      return null;
    }
    if (response.error != null) {
      AppLogger.warn('thread/fork rejected: ${response.error!.message}');
      return null;
    }
    final result = response.result;
    if (result is! Map) return null;
    return _storeContinuation(threadId, result.cast<String, dynamic>());
  }

  /// Continues [sourceThreadId] with [agentId] as a NEW conversation
  /// (`thread/transfer`, architecture/02a §5.8.21). The source stays as it is;
  /// the bridge prepares its context with [strategy] and the first message
  /// carries it — [message] at once when given, otherwise the first one the
  /// person sends. [clientTransferId] makes a retry safe: the bridge answers
  /// the continuation already made under it. Throws [StateError] with the
  /// bridge's reason when it refuses.
  Future<Thread> transferThread({
    required String sourceThreadId,
    required String agentId,
    String? model,
    TransferStrategy strategy = TransferStrategy.selection,
    String? message,
    String? clientTransferId,
  }) async {
    final response = await _sendRequest('thread/transfer', {
      'sourceThreadId': sourceThreadId,
      'agentId': agentId,
      if (model != null && model.isNotEmpty) 'model': model,
      'strategy': strategy.wire,
      if (message != null && message.trim().isNotEmpty) 'message': message,
      if (clientTransferId != null) 'clientTransferId': clientTransferId,
    });
    if (response.error != null) {
      throw StateError('thread/transfer failed: ${response.error!.message}');
    }
    final result = response.result;
    final thread = result is Map ? result['thread'] : null;
    if (thread is! Map) throw StateError('thread/transfer returned no thread');
    return _storeContinuation(sourceThreadId, thread.cast<String, dynamic>());
  }

  /// What a continuation carries over, exactly as its agent reads it
  /// (`thread/transferContext`); null when the bridge has none.
  Future<String?> transferContext(String threadId) async {
    try {
      final response = await _sendRequest(
        'thread/transferContext',
        {'threadId': threadId},
      );
      final result = response.result;
      final text = result is Map ? result['text'] : null;
      return text is String ? text : null;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('thread/transferContext failed', error, stackTrace);
      return null;
    }
  }

  /// One page of conversations whose title or words match [query]
  /// (`thread/search`, answered by the bridge from its digests —
  /// architecture/02a §5.8.21). Pass the previous page's `nextCursor` as
  /// [cursor] for more. Throws [StateError] when the bridge refuses.
  Future<ThreadSearchPage> searchThreads(
    String query, {
    String? projectId,
    bool includeArchived = false,
    String? cursor,
  }) async {
    final response = await _sendRequest('thread/search', {
      'query': query,
      if (projectId != null) 'projectId': projectId,
      if (includeArchived) 'includeArchived': true,
      if (cursor != null) 'cursor': cursor,
    });
    if (response.error != null) {
      throw StateError('thread/search failed: ${response.error!.message}');
    }
    return ThreadSearchPage.fromJson(response.result);
  }

  /// Stores a continuation the bridge made from [sourceThreadId] under the
  /// source's PC, and returns it.
  Future<Thread> _storeContinuation(
    String sourceThreadId,
    Map<String, dynamic> json,
  ) async {
    final source = await _threadRepository.getThread(sourceThreadId);
    final made = _parseThread(json);
    final tagged = made.copyWith(
      deviceId: source?.deviceId ?? _currentDeviceId?.call(),
    );
    await _threadRepository.saveThread(tagged);
    return tagged;
  }

  /// Loads the models the bridge reports for [agentId] (`agent/models`).
  ///
  /// Tolerates both the structured contract (objects with displayName/version/
  /// description/isDefault) and legacy bridges that report bare id strings.
  Future<List<AgentModel>> loadModels(String agentId) async {
    final response = await _sendRequest('agent/models', {'agentId': agentId});
    final result = response.result;
    final models = result is Map ? result['models'] : null;
    if (models is! List) return const [];
    return [
      for (final raw in models)
        if (AgentModel.fromAny(raw) case final model?) model,
    ];
  }

  /// Loads the special ("slash") commands the bridge reports for [agentId]
  /// (`agent/commands`). [cwd] scopes discovery so a project's own custom
  /// commands are included. Tolerant: an older bridge that lacks the method
  /// simply yields an empty list (the palette then shows only client rows).
  Future<List<AgentCommand>> loadCommands(String agentId, {String? cwd}) async {
    final response = await _sendRequest('agent/commands', {
      'agentId': agentId,
      if (cwd != null && cwd.isNotEmpty) 'cwd': cwd,
    });
    final result = response.result;
    final commands = result is Map ? result['commands'] : null;
    if (commands is! List) return const [];
    return [
      for (final raw in commands)
        if (AgentCommand.fromAny(raw) case final command?) command,
    ];
  }

  /// Loads the sanitized auth status the bridge reports for [agentId]
  /// (`auth/status`), or null when the bridge does not answer with a status
  /// (e.g. an older bridge that left the method unimplemented). The result
  /// never carries tokens — it only says whether the agent needs a login on
  /// the PC. Used to surface a "requires login" banner.
  Future<AuthStatus?> loadAuthStatus(String agentId) async {
    final response = await _sendRequest('auth/status', {'agentId': agentId});
    final result = response.result;
    return result is Map
        ? AuthStatus.fromJson(result.cast<String, dynamic>())
        : null;
  }

  /// Starts a new thread (`thread/start`) for [projectId], optionally overriding
  /// the agent/model/title/cwd, persists it locally and returns it.
  Future<Thread> startThread({
    String? projectId,
    String? title,
    String? agentId,
    String? model,
    String? cwd,
    String? deviceId,
    String? worktreePath,
    String? agentSessionId,
    String? continueFromThreadId,
    TransferStrategy continueStrategy = TransferStrategy.selection,
  }) async {
    // The folder decides the project (the bridge registers it); a project id
    // only stands in for a folder when none is given. With [agentSessionId]
    // the conversation continues that session of the agent — one started in a
    // terminal, say (architecture/02a §5.8.19); the bridge answers with the
    // conversation that already continues it, when one does.
    final response = await _sendRequest('thread/start', {
      if (projectId != null && (cwd == null || cwd.isEmpty))
        'projectId': projectId,
      if (title != null && title.isNotEmpty) 'title': title,
      if (agentId != null) 'agentId': agentId,
      if (model != null && model.isNotEmpty) 'model': model,
      if (cwd != null && cwd.isNotEmpty) 'cwd': cwd,
      if (agentSessionId != null) 'agentSessionId': agentSessionId,
      // Continuing another conversation (§5.8.21): the bridge prepares its
      // context and this conversation's first message carries it.
      if (continueFromThreadId != null)
        'continueFrom': {
          'threadId': continueFromThreadId,
          'strategy': continueStrategy.wire,
        },
    });
    // The bridge MUST return the created thread (with its own id). Do NOT
    // fabricate a local id on failure: a phantom thread the bridge never
    // created makes every later turn/send fail with `thread not found`. Surface
    // the error instead so the new-conversation flow reports it.
    if (response.error != null) {
      throw StateError('thread/start failed: ${response.error!.message}');
    }
    final result = response.result;
    if (result is! Map) {
      throw StateError('thread/start returned no thread');
    }
    final base = _parseThread(result.cast<String, dynamic>());
    // The bridge names it from its first message (and asks the agent for a
    // better name after the first answer).
    var thread = deviceId != null ? base.copyWith(deviceId: deviceId) : base;
    // The bridge doesn't track the worktree, so persist the path the app
    // created it at — this surfaces the "Remove worktree" action.
    if (worktreePath != null && worktreePath.isNotEmpty) {
      thread = thread.copyWith(worktreePath: worktreePath);
    }
    await _threadRepository.saveThread(thread);
    // The bridge starts the conversation in its agent's default access mode
    // (`thread/start`); the phone does not choose one for it.
    return thread;
  }

  /// Selects [threadId] as active and (re)builds its timeline from local
  /// storage, overlaying any in-flight streaming turn (so a response that began
  /// while the screen was closed keeps rendering and updating live), then
  /// re-syncs the thread from the bridge to recover anything missed.
  Future<void> selectThread(String threadId) async {
    _activeThreadId = threadId;
    // Opened from a notification, a conversation may not be in this phone's
    // copy yet: fetch it, so it stays in the list after leaving the screen.
    unawaited(_ensureThreadKnown(threadId));
    markRead(threadId); // opening the conversation clears its unread flag
    _renderLimit = _openingWindow; // reset the window for the new thread
    _remoteOldestOffset = 0; // reset remote paging state for the new thread
    _loadingOlder = false;
    _activeNewestRead = false;
    // Drawn at once from what was last read of it, when there is anything:
    // the timeline the screen builds its first frame with is already this
    // conversation's, not an empty one waiting for the store.
    _activePersisted = _touchOpeningWindow(threadId) ?? const [];
    _rebuildActiveTimeline();
    unawaited(_watchActive(threadId));
    // The bridge is the source of truth: pull its record so an answer that
    // completed while the app was away (and was never persisted locally) shows
    // up. Reconciled by the deterministic assistant id, so it never duplicates.
    unawaited(_resyncThread(threadId));
  }

  /// (Re)subscribes the open conversation to the newest window of its stored
  /// messages: [_renderLimit], plus one that says whether more is stored. The
  /// store re-runs a watched query on every write to the messages table — any
  /// thread's — and each row decodes its contents, so watching a whole long
  /// thread re-decoded all of it on every message saved anywhere. Completes
  /// once the window has been read.
  ///
  /// The new reading starts before the previous one is let go: waiting for a
  /// cancellation first put the store's round trip for it in front of the
  /// first reading of a conversation being opened.
  Future<void> _watchActive(String threadId) {
    final previous = _messagesSub;
    final generation = ++_watchGeneration;
    final read = Completer<void>();
    _messagesSub = _messageRepository
        .watchMessages(threadId, limit: _renderLimit + 1)
        .listen((messages) {
      if (threadId != _activeThreadId || generation != _watchGeneration) {
        return;
      }
      _activePersisted = messages;
      _keepOpeningWindow(threadId, messages);
      _rebuildActiveTimeline();
      if (!read.isCompleted) read.complete();
    });
    unawaited(previous?.cancel());
    return read.future;
  }

  /// The opening window kept for [threadId], marked most recently used.
  List<Message>? _touchOpeningWindow(String threadId) {
    final window = _openingWindows.remove(threadId);
    if (window != null) _openingWindows[threadId] = window;
    return window;
  }

  /// Keeps the newest [_openingWindow] (+1, which says whether there is more)
  /// of [messages] as [threadId]'s opening window, dropping the least
  /// recently used beyond [_openingWindowCount].
  void _keepOpeningWindow(String threadId, List<Message> messages) {
    const keep = _openingWindow + 1;
    _openingWindows
      ..remove(threadId)
      ..[threadId] = messages.length > keep
          ? List<Message>.unmodifiable(
              messages.sublist(messages.length - keep),
            )
          : messages;
    while (_openingWindows.length > _openingWindowCount) {
      final oldest = _openingWindows.keys.first;
      _openingWindows.remove(oldest);
      _openingWindowStamps.remove(oldest);
    }
  }

  /// Reads ahead the opening window of [deviceId]'s most recently active open
  /// conversations — the ones its list shows first — so opening one draws it
  /// from memory in the first frame, on a cold start too. A conversation
  /// whose `lastActivity` has not moved since its window was read is not read
  /// again, and the one on screen is left to its own reading. Runs one warm-up
  /// at a time; a request that arrives meanwhile runs once after it.
  Future<void> warmRecentWindows(String deviceId) {
    if (_warming != null) {
      _warmAgainFor = deviceId;
      return _warming!;
    }
    final run = _warmRecent(deviceId).whenComplete(() {
      _warming = null;
      final again = _warmAgainFor;
      _warmAgainFor = null;
      if (again != null && !_disposed) unawaited(warmRecentWindows(again));
    });
    return _warming = run;
  }

  Future<void> _warmRecent(String deviceId) async {
    final threads = [
      for (final thread in await _threadRepository.getThreads())
        if (thread.deviceId == deviceId && thread.status == ThreadStatus.active)
          thread,
    ]..sort(
        (a, b) => (b.lastActivity ?? DateTime(0))
            .compareTo(a.lastActivity ?? DateTime(0)),
      );
    for (final thread in threads.take(_warmedConversations)) {
      if (_disposed) return;
      final id = thread.id;
      if (id == _activeThreadId) continue;
      if (_openingWindows.containsKey(id) &&
          _openingWindowStamps[id] == thread.lastActivity) {
        continue;
      }
      final window = await _messageRepository.getMessages(
        id,
        limit: _openingWindow + 1,
      );
      // Opened while it was being read: its own reading is the newer one.
      // Nothing stored adds nothing to an opening, and is read again later.
      if (id == _activeThreadId || _disposed || window.isEmpty) continue;
      _keepOpeningWindow(id, window);
      _openingWindowStamps[id] = thread.lastActivity;
    }
  }

  /// Re-pulls the active thread's newest turns from the bridge — call when the
  /// app resumes / reconnects so a turn that completed while the app was
  /// backgrounded (or the connection had dropped) is recovered without leaving
  /// and re-entering the conversation. No-op when no thread is active; the
  /// request buffers and flushes if the connection is still coming back.
  Future<void> resyncActive() async {
    final threadId = _activeThreadId;
    if (threadId == null) return;
    await _resyncThread(threadId);
  }

  /// Loads one page of older history. First grows the rendered window over
  /// already-fetched messages; once the local store is exhausted it pulls the
  /// previous page of turns from the bridge (`turn/list` with an explicit
  /// offset cursor derived from the reported `total`), persists them and grows
  /// the window so they show. No-op when nothing older remains, locally or
  /// remotely. On an older bridge that doesn't report `total`, remote paging is
  /// disabled and this only grows the local window (prior behaviour).
  Future<void> loadMoreHistory() async {
    final threadId = _activeThreadId;
    if (threadId == null) return;
    // 1) Reveal already-fetched older messages by widening the window first.
    if (_renderLimit < _activePersisted.length) {
      _renderLimit += _historyPageSize;
      await _watchActive(threadId);
      return;
    }
    // 2) Local store exhausted — pull the previous page of turns, if any.
    if (_loadingOlder || _remoteOldestOffset <= 0) return;
    _loadingOlder = true;
    try {
      final size = _remoteOldestOffset < _turnPageSize
          ? _remoteOldestOffset
          : _turnPageSize;
      final start = _remoteOldestOffset - size;
      final page = await _fetchTurns(threadId, cursor: '$start', limit: size);
      if (threadId != _activeThreadId || page == null) return;
      await _persistTurns(
        threadId,
        page.turns,
        trackLatestUsage: false,
        olderPage: true,
      );
      // The bridge serves the newest turns of the window that fit its byte
      // budget, so the page may start after `start`: the turns before its
      // `offset` are still unread, and the next page ends there.
      _remoteOldestOffset = page.offset ?? start;
      // Widen the window so the just-fetched older messages are visible.
      _renderLimit += _historyPageSize;
      await _watchActive(threadId);
    } finally {
      _loadingOlder = false;
    }
  }

  /// Pulls the bridge's **newest** page of turns for [threadId] (`turn/list`
  /// with `fromEnd`) and persists user + assistant messages not already stored,
  /// keyed by deterministic turn-derived ids. Opening a long thread no
  /// longer re-pulls the whole history — older pages load on demand via
  /// [loadMoreHistory]. A locally-authored user message is matched by turn id;
  /// a native-only user message (written from another app) is inserted beside
  /// its answer.
  Future<void> _resyncThread(String threadId) {
    if (_disposed) return Future<void>.value();
    final queued = _queuedResyncOperations[threadId];
    if (queued != null) return queued;
    final existing = _resyncOperations[threadId];
    if (existing != null) {
      late final Future<void> followUp;
      followUp =
          existing.then((_) => _startResyncThread(threadId)).whenComplete(
        () {
          if (identical(_queuedResyncOperations[threadId], followUp)) {
            _queuedResyncOperations.remove(threadId);
          }
        },
      );
      _queuedResyncOperations[threadId] = followUp;
      return followUp;
    }
    return _startResyncThread(threadId);
  }

  Future<void> _startResyncThread(String threadId) {
    if (_disposed) return Future<void>.value();
    late final Future<void> operation;
    operation = _performResyncThread(threadId).whenComplete(() {
      if (identical(_resyncOperations[threadId], operation)) {
        _resyncOperations.remove(threadId);
      }
    });
    _resyncOperations[threadId] = operation;
    return operation;
  }

  Future<void> _performResyncThread(String threadId) async {
    try {
      await _readNewestPage(threadId);
    } finally {
      await _settleNewestRead(threadId);
    }
  }

  /// The active conversation's newest page has been answered (or could not
  /// be): whatever it stored is now in the timeline, and a conversation that
  /// still shows nothing is empty rather than being read.
  Future<void> _settleNewestRead(String threadId) async {
    if (_disposed || threadId != _activeThreadId || _activeNewestRead) return;
    // The store's watch reports what the page saved a moment later; read it
    // now so the timeline never shows "no messages" in between.
    if (_activePersisted.isEmpty) {
      final stored = await _messageRepository.getMessages(
        threadId,
        limit: _renderLimit + 1,
      );
      if (_disposed || threadId != _activeThreadId) return;
      if (_activePersisted.isEmpty) _activePersisted = stored;
    }
    _activeNewestRead = true;
    _rebuildActiveTimeline();
  }

  Future<void> _readNewestPage(String threadId) async {
    // The turns this phone held before asking: only those can be leftovers. A
    // turn created while the request is in flight is not among them, whatever
    // either clock says.
    final heldBefore = {
      for (final turnId in await _messageRepository.turnIdsOf(threadId))
        if (turnId.isNotEmpty) turnId,
    };
    final page = await _fetchTurns(
      threadId,
      limit: _turnPageSize,
      fromEnd: true,
      timeout: _resyncTimeout,
    );
    if (page == null) return;
    // Re-attach to a turn still in flight on the bridge BEFORE persisting, so a
    // turn we stopped tracking (reconnected/reopened mid-turn) keeps its live
    // view — the indicator + Stop reappear and `_persistTurns` treats it as
    // live (it skips the tracked turn) instead of writing it as a finished
    // message. `activeTurnId` is the bridge's authoritative in-flight state
    // (absent after a bridge restart), so it never resurrects an ended turn.
    final activeTurnId = page.activeTurnId;
    if (activeTurnId != null) {
      // Rebuild the live buffer from the bridge's accumulated record for this
      // in-flight turn (it persists every delta/block BEFORE notifying — see
      // AgentManager.#onEvent — so the snapshot is a superset of everything
      // already streamed to this phone). Replacing UNCONDITIONALLY — even when
      // we already track this turnId — is the fix for the reopen race: after a
      // kill+reopen the first post-reconnect deltas re-create the buffer with
      // only the new tail, and the old `turnId != activeTurnId` guard then
      // skipped the seed, silently dropping everything the agent produced
      // while the app was closed (the bridge's catch-up replay is a bounded
      // window and cannot cover a long absence). Deltas that arrive after this
      // snapshot append cleanly to its trailing run; `_finishTurn` +
      // `_reconcileTurn` converge the final message to the bridge's exact
      // record either way. The only case that keeps the current buffer is a
      // snapshot page that doesn't contain the active turn at all (nothing to
      // seed from).
      final seeded = _seedLiveTurn(activeTurnId, page.turns);
      final current = _live[threadId];
      final tracking = current != null && current.turnId == activeTurnId;
      if (!tracking || !seeded.isEmpty) {
        _live[threadId] = seeded;
      }
      _setActivity(threadId, ThreadActivity.running);
    }
    // Re-attach to the message queue the same way. It is live bridge state, so
    // this is what restores the waiting bubbles (and the paused banner) after
    // the app was closed — and what settles a message whose fate we missed
    // while away: it either still waits, or it ran, or it was cancelled.
    _setQueue(threadId, page.queue);
    // The bridge has now told us whether this thread has a turn running, so
    // the UI can stop hedging.
    if (!_turnStateKnown.value.contains(threadId)) {
      _turnStateKnown.add({..._turnStateKnown.value, threadId});
    }
    await _reconcileQueuedMessages(threadId, page.queue.turnIds, page.turns);
    await _persistTurns(
      threadId,
      page.turns,
      trackLatestUsage: true,
      heldBefore: heldBefore,
    );
    if (threadId != _activeThreadId) return;
    // Where the page starts in the thread: the turns before it are older
    // ones still on the bridge. The bridge says so (`offset`) — a page fits a
    // byte budget, so it can hold fewer turns than asked for.
    final offset = page.offset;
    final total = page.total;
    if (offset != null) {
      _remoteOldestOffset = offset;
    } else if (total == null) {
      // Neither reported: no remote back-paging, local windowing over
      // whatever this page returned.
      _remoteOldestOffset = 0;
    } else {
      final start = total - page.turns.length;
      _remoteOldestOffset = start < 0 ? 0 : start;
    }
    _rebuildActiveTimeline();
  }

  /// Builds a [_LiveTurn] for [turnId] pre-filled with the partial assistant
  /// content the bridge already streamed for it, recovered from the `turn/list`
  /// [turns] page: its ordered `segments` — text runs whole, each run of steps
  /// (thoughts included) summarized into one [WorkRunContent], which the live
  /// steps that follow continue as one log.
  /// The trailing text run lets the next streamed delta extend in place via
  /// [_LiveTurn.appendText] (a delta after a block opens a fresh run,
  /// preserving order). Returns an empty buffer when the active turn isn't
  /// found in the page (the turn carries no assistant output yet).
  _LiveTurn _seedLiveTurn(String turnId, List<Object?> turns) {
    final live = _LiveTurn(turnId: turnId);
    for (final rawTurn in turns) {
      if (rawTurn is! Map || rawTurn['id'] != turnId) continue;
      final messages = rawTurn['messages'];
      if (messages is! List) continue;
      for (final rawMsg in messages) {
        if (rawMsg is! Map || rawMsg['role'] != 'assistant') continue;
        live.segments.addAll(_wireSegments(rawMsg));
      }
    }
    return live;
  }

  /// Sends `turn/list` for one page and returns its turns, where the page
  /// starts (`offset`) and the reported `total` (null on failure). [fromEnd]
  /// asks for the newest page; otherwise [cursor] is an explicit offset.
  ///
  /// A page the bridge refuses (-32011, too large for one frame) is a failure
  /// like any other: the conversation keeps what it has.
  Future<
      ({
        List<Object?> turns,
        int? offset,
        int? total,
        String? activeTurnId,
        ThreadQueueState queue,
      })?> _fetchTurns(
    String threadId, {
    String? cursor,
    int? limit,
    bool fromEnd = false,
    Duration? timeout,
  }) async {
    final params = <String, dynamic>{'threadId': threadId};
    if (cursor != null) params['cursor'] = cursor;
    if (limit != null) params['limit'] = limit;
    if (fromEnd) params['fromEnd'] = true;
    final RpcMessage response;
    try {
      final pending = _sendRequest('turn/list', params);
      response = await (timeout == null ? pending : pending.timeout(timeout));
    } on Object catch (error, stackTrace) {
      AppLogger.warn('turn/list resync failed (kept local)', error, stackTrace);
      return null;
    }
    final error = response.error;
    if (error != null) {
      AppLogger.warn(
        'turn/list refused (kept local): ${error.code} ${error.message}',
      );
      return null;
    }
    final result = response.result;
    if (result is! Map) return null;
    final turns = result['turns'];
    if (turns is! List) return null;
    final offset = result['offset'];
    final total = result['total'];
    final activeTurnId = result['activeTurnId'];
    final paused = result['queuePaused'] == true;
    final queuedTurnIds = _stringList(result['queuedTurnIds']);
    return (
      turns: turns,
      offset: offset is int && offset >= 0 ? offset : null,
      total: total is int ? total : null,
      activeTurnId: activeTurnId is String ? activeTurnId : null,
      // Absent on an older bridge → an empty, un-paused queue, which is exactly
      // how a bridge without the feature behaves.
      queue: ThreadQueueState(
        turnIds: queuedTurnIds,
        paused: paused,
        pausedReason: paused
            ? QueuePausedReason.fromWire(result['queuePausedReason'])
            : null,
        deliveringTurnId:
            _deliveringTurnId(result['queueDeliveringTurnId'], queuedTurnIds),
      ),
    );
  }

  /// Settles every locally-`queued` message of [threadId] against the bridge's
  /// authoritative view after a resync.
  ///
  /// A message we left waiting can have three fates while the app was away: it
  /// is still queued, it ran, or it was cancelled. Without this the bubble
  /// would stay a waiting one forever — the queue notification that resolved
  /// it arrived while nothing was listening.
  Future<void> _reconcileQueuedMessages(
    String threadId,
    List<String> queuedTurnIds,
    List<Object?> turns,
  ) async {
    final messages = await _messageRepository.getMessages(
      threadId,
      states: const {MessageDeliveryState.queued},
    );
    final stillQueued = queuedTurnIds.toSet();
    final statusByTurn = <String, String>{
      for (final turn in turns)
        if (turn is Map && turn['id'] is String && turn['status'] is String)
          turn['id'] as String: turn['status'] as String,
    };
    for (final message in messages) {
      if (message.deliveryState != MessageDeliveryState.queued) continue;
      if (message.turnId.isEmpty || stillQueued.contains(message.turnId)) {
        continue;
      }
      // Off the queue. `cancelled` is the only status that means "never ran";
      // anything else (streaming/completed/error/aborted) means it did, so the
      // bubble becomes an ordinary sent message. A turn missing from this page
      // is also treated as sent — it is old enough to have scrolled out of it.
      final ran = statusByTurn[message.turnId] != 'cancelled';
      await _messageRepository.saveMessage(
        message.copyWith(
          deliveryState:
              ran ? MessageDeliveryState.sent : MessageDeliveryState.cancelled,
        ),
      );
    }
  }

  /// Persists the user prompts and assistant answers from a fetched page of
  /// [turns]. Mobile-authored users reconcile by turn id; native-only users and
  /// assistant answers use deterministic ids. When [trackLatestUsage] is true,
  /// the last turn's token usage restores the context meter (only meaningful
  /// for the newest page).
  ///
  /// What a re-sync costs is bounded by the page, and mostly by what CHANGED
  /// in it: the stored messages are read as heads (no contents decoded), and
  /// an assistant answer whose wire message has the fingerprint its stored
  /// copy was built from ([Message.fingerprint]) is neither decoded nor
  /// rewritten. Only a message that changed — or merely moved — is read whole.
  Future<void> _persistTurns(
    String threadId,
    List<Object?> turns, {
    required bool trackLatestUsage,
    bool olderPage = false,
    Set<String>? heldBefore,
  }) async {
    // What this page reconciles against: its own turns' messages and the local
    // echoes not yet stamped with a turn — never the whole thread, which a
    // long conversation made a multi-megabyte decode on every open.
    final pageTurnIds = <String>{
      for (final rawTurn in turns)
        if (rawTurn is Map && rawTurn['id'] is String) rawTurn['id'] as String,
    };
    final heads = await _messageRepository.getMessageHeadsForTurns(
      threadId,
      pageTurnIds,
      includeUnstamped: true,
    );
    final bounds = await _messageRepository.orderBounds(threadId);
    final headById = {for (final head in heads) head.id: head};
    final userByTurn = <String, MessageHead>{
      for (final head in heads)
        if (head.role == MessageRole.user && head.turnId.isNotEmpty)
          head.turnId: head,
    };
    // Turns whose user message this page already placed.
    final placedUsers = <String>{};
    // The user's own message is echoed locally the moment they hit send —
    // BEFORE `turn/send` comes back with the turn it belongs to, so it sits
    // there with an empty `turnId` for a few milliseconds. The lookup above
    // cannot see it, and a re-sync landing inside that window (opening a
    // conversation starts one) would insert the bridge's copy of the very same
    // message: the duplicated FIRST message of a conversation, reported from a
    // phone with no thread switching involved. Keyed by text, which is what
    // the bridge echoes back, and consumed on first match so two identical
    // sends still reconcile one each. Read whole: there are only ever a few.
    final orphanUsers = <String, List<Message>>{};
    final unstamped = [
      ...await _messageRepository.getMessagesByIds({
        for (final head in heads)
          if (head.role == MessageRole.user && head.turnId.isEmpty) head.id,
      }),
    ]..sort((a, b) => a.orderIndex.compareTo(b.orderIndex));
    for (final message in unstamped) {
      final text =
          message.contents.whereType<TextContent>().map((c) => c.text).join();
      orphanUsers.putIfAbsent(text, () => []).add(message);
    }
    final toSave = <Message>[];
    // Stored messages that only MOVE (position, hand-off, duration): read
    // whole after the walk, the few there are.
    final relocated = <String,
        ({int? orderIndex, String? continuedIn, Duration? turnDuration})>{};
    // New (not-yet-stored) messages collected in document order
    // (oldest→newest);
    // their `orderIndex` is assigned after the loop so an older page lands
    // *below* the current minimum (it's older) and the newest page *above* the
    // maximum, keeping the ascending-by-orderIndex timeline chronological.
    final pending = <Message>[];
    // The latest turn's usage (turns are in order) restores the context meter
    // on re-open — it lives in memory only, so leaving and returning resets it.
    ({int tokens, int? contextWindow})? latestUsage;
    for (final rawTurn in turns) {
      if (rawTurn is! Map) continue;
      final turnId = rawTurn['id'] as String?;
      final messages = rawTurn['messages'];
      if (turnId == null || messages is! List) continue;
      _noteSeq(turnId, rawTurn['seq']);
      _turnOutcomes?.adoptTurn(rawTurn);
      final userOrder = _seqOrder(rawTurn['seq'], MessageRole.user);
      final assistantOrder = _seqOrder(rawTurn['seq'], MessageRole.assistant);
      // The turn the agent's run went on in, when a message reached it
      // mid-answer (`Turn.continuedIn`). Stamped on every message of this
      // turn: the phone keeps messages, not turns.
      final rawContinuedIn = rawTurn['continuedIn'];
      final continuedIn = rawContinuedIn is String && rawContinuedIn.isNotEmpty
          ? rawContinuedIn
          : null;
      // How long the turn worked, once it ended: both ends come from the
      // bridge's clock, so the difference holds whatever this phone's says.
      final turnDuration =
          _turnDuration(rawTurn['createdAt'], rawTurn['completedAt']);
      for (final rawMsg in messages) {
        if (rawMsg is! Map) continue;
        final role = rawMsg['role'];
        final rawContent = rawMsg['content'];
        final content = rawContent is String ? rawContent : '';
        if (role == 'user') {
          final images = _attachmentsOf(rawMsg);
          if (content.isEmpty && images.isEmpty) continue;
          // Mobile-authored messages already carry the bridge turn id after
          // `turn/send`, so matching by (turn, role) preserves their UUID,
          // attachments, and delivery state. A missing user is genuinely from
          // another client and gets a deterministic local id.
          final known = userByTurn[turnId];
          if (known != null) {
            // Put it where the bridge says it belongs (repairs a message
            // placed by arrival before positions existed), and learn a
            // hand-off it did not know about yet.
            final moved = userOrder != null && known.orderIndex != userOrder;
            final handedOff =
                continuedIn != null && known.continuedIn != continuedIn;
            if (moved || handedOff) {
              relocated[known.id] = (
                orderIndex: moved ? userOrder : null,
                continuedIn: continuedIn,
                turnDuration: null,
              );
            }
            continue;
          }
          if (placedUsers.contains(turnId)) continue;
          // Adopt the local echo instead of inserting beside it: same row, now
          // stamped with the turn it turned out to belong to.
          final orphans = content.isEmpty ? null : orphanUsers[content];
          if (orphans != null && orphans.isNotEmpty) {
            toSave.add(
              orphans.removeAt(0).copyWith(
                    turnId: turnId,
                    orderIndex: userOrder,
                    continuedIn: continuedIn,
                  ),
            );
            placedUsers.add(turnId);
            continue;
          }
          final message = Message(
            id: _streamUserId(turnId),
            threadId: threadId,
            turnId: turnId,
            role: MessageRole.user,
            contents: _userContents(content, images),
            deliveryState: rawTurn['status'] == 'cancelled'
                ? MessageDeliveryState.cancelled
                : MessageDeliveryState.sent,
            orderIndex: userOrder ?? 0,
            createdAt: _millisToDate(rawMsg['createdAt']),
            continuedIn: continuedIn,
          );
          // Placed by the bridge's position when it sent one; otherwise
          // relative to the window below.
          if (userOrder != null) {
            toSave.add(message);
          } else {
            pending.add(message);
          }
          placedUsers.add(turnId);
          continue;
        }
        if (role != 'assistant') continue;
        final usage = _parseUsage(rawMsg['usage']);
        if (usage != null) latestUsage = usage;
        // Don't clobber a turn that is still streaming live on this device.
        if (_live[threadId]?.turnId == turnId) continue;
        final rawSegments = rawMsg['segments'];
        if (content.isEmpty && (rawSegments is! List || rawSegments.isEmpty)) {
          continue;
        }
        final id = _streamId(turnId);
        final present = headById[id];
        // What the answer is built from, fingerprinted: the same wire message
        // as last time is the same stored message.
        final fingerprint = jsonFingerprint({
          'content': rawContent,
          'segments': rawSegments,
        });
        if (present != null && present.fingerprint == fingerprint) {
          final moved =
              assistantOrder != null && present.orderIndex != assistantOrder;
          final handedOff =
              continuedIn != null && present.continuedIn != continuedIn;
          final timed =
              turnDuration != null && present.turnDuration != turnDuration;
          if (moved || handedOff || timed) {
            relocated[id] = (
              orderIndex: assistantOrder,
              continuedIn: continuedIn,
              turnDuration: turnDuration,
            );
          }
          continue;
        }
        final answer = Message(
          id: id,
          threadId: threadId,
          turnId: turnId,
          role: MessageRole.assistant,
          contents: _wireSegments(rawMsg),
          deliveryState: MessageDeliveryState.delivered,
          // The bridge's position, the stored one, or assigned below relative
          // to the window.
          orderIndex: assistantOrder ?? present?.orderIndex ?? 0,
          createdAt: present?.createdAt ?? _millisToDate(rawMsg['createdAt']),
          fingerprint: fingerprint,
          continuedIn: continuedIn ?? present?.continuedIn,
          turnDuration: turnDuration ?? present?.turnDuration,
        );
        if (assistantOrder != null || present != null) {
          toSave.add(answer);
        } else {
          pending.add(answer);
        }
      }
    }
    // Assign order indices: an older page sits below the current minimum, the
    // newest page above the current maximum. Both keep the page's own
    // oldest→newest order.
    if (pending.isNotEmpty) {
      final base = olderPage
          ? (bounds?.min ?? 0) - pending.length
          : (bounds?.max ?? -1) + 1;
      for (var i = 0; i < pending.length; i += 1) {
        toSave.add(pending[i].copyWith(orderIndex: base + i));
      }
    }
    if (relocated.isNotEmpty) {
      final moving =
          await _messageRepository.getMessagesByIds(relocated.keys.toSet());
      for (final message in moving) {
        final move = relocated[message.id]!;
        toSave.add(
          message.copyWith(
            orderIndex: move.orderIndex,
            continuedIn: move.continuedIn,
            turnDuration: move.turnDuration,
          ),
        );
      }
    }
    if (toSave.isNotEmpty) await _messageRepository.saveMessages(toSave);
    if (heldBefore != null) {
      await _pruneStaleTurns(threadId, heads, pageTurnIds, heldBefore);
    }
    // Restore the context meter from the latest turn's stored usage, unless a
    // live turn already set a fresher value for this thread. Only the newest
    // page carries the *current* usage — older pages must never overwrite it.
    if (trackLatestUsage &&
        latestUsage != null &&
        !_contextUsage.value.containsKey(threadId)) {
      final next = Map<String, ({int tokens, int? contextWindow})>.from(
        _contextUsage.value,
      )..[threadId] = latestUsage;
      _contextUsage.add(next);
    }
  }

  /// Deletes the messages left behind by a turn the bridge no longer reports.
  ///
  /// The bridge owns which turns a thread has, and it drops a turn its own
  /// native-history import had stored twice. Since a re-sync otherwise only
  /// inserts and updates, without this the phone would keep rendering that
  /// duplicated exchange from its own store forever — reopening the
  /// conversation included, which is exactly how it was reported. [turns] is
  /// the NEWEST page, so a dropped turn at the end of the conversation — past
  /// every turn the page lists — is gone too; that is where they were left.
  ///
  /// Deliberately narrow, so a re-sync can never eat real history:
  ///  - only turns the phone already held when it asked ([heldBefore]): a turn
  ///    created while the page was in flight is never judged by it;
  ///  - never older than the page's window, leaving an older page loaded by
  ///    scrolling up untouched;
  ///  - never the turn streaming right now, one still waiting in the queue, or
  ///    the local echo that has no turn id yet.
  ///
  /// Reads only heads — the page's window holds the page's own turns and the
  /// few written since, never a contents decode.
  Future<void> _pruneStaleTurns(
    String threadId,
    List<MessageHead> existing,
    Set<String> pageTurnIds,
    Set<String> heldBefore,
  ) async {
    if (pageTurnIds.isEmpty) return;
    // The page's own oldest message marks where its authority begins.
    int? windowStart;
    for (final message in existing) {
      if (!pageTurnIds.contains(message.turnId)) continue;
      if (windowStart == null || message.orderIndex < windowStart) {
        windowStart = message.orderIndex;
      }
    }
    if (windowStart == null) return;
    final liveTurnId = _live[threadId]?.turnId;
    final queued = queueOf(threadId).turnIds.toSet();
    // Only what sits inside the page's window can be judged by it.
    final candidates = await _messageRepository.getMessageHeadsFrom(
      threadId,
      fromOrderIndex: windowStart,
    );
    for (final message in candidates) {
      if (message.turnId.isEmpty ||
          !heldBefore.contains(message.turnId) ||
          pageTurnIds.contains(message.turnId) ||
          message.turnId == liveTurnId ||
          queued.contains(message.turnId) ||
          message.orderIndex < windowStart) {
        continue;
      }
      await _messageRepository.deleteMessage(message.id);
    }
  }

  /// Parses a wire `usage` map (`{ tokens, contextWindow? }`) from `turn/list`.
  static ({int tokens, int? contextWindow})? _parseUsage(Object? raw) {
    if (raw is! Map) return null;
    final tokens = raw['tokens'];
    if (tokens is! int) return null;
    final window = raw['contextWindow'];
    return (tokens: tokens, contextWindow: window is int ? window : null);
  }

  /// Saves a user message ([written]) locally and sends it to the active
  /// turn.
  ///
  /// [attachments] are the images and files written into it as chips, inline
  /// (base64), in the order of the attachment markers in [written] (in a
  /// command's args, for a command): the n-th marker is the n-th attachment
  /// (`inline_attachments.dart`). They are echoed in the local message and
  /// ride on `turn/send` in that order; markers left without an attachment are
  /// dropped first, since the bridge refuses a message whose markers do not
  /// match its attachments one for one.
  Future<void> sendUserMessage(
    String threadId,
    String written, {
    Map<String, Object>? options,
    List<AttachmentContent> attachments = const [],
    ({String name, String? args})? command,
  }) async {
    final sendable = attachments.where((a) => a.base64Data != null).toList();
    final text = fitAttachmentMarkers(written, sendable.length);
    // A command carries its markers in its args: the bridge counts them there.
    final commandArgs = command == null
        ? null
        : fitAttachmentMarkers(command.args ?? '', sendable.length);
    final contents = <MessageContent>[
      if (text.isNotEmpty) TextContent(text),
      ...sendable,
    ];
    if (contents.isEmpty) return;
    // The bridge names the conversation from this message itself (and asks
    // the agent for a better name after the turn) — no client renames.
    final message = Message(
      id: _uuid.v4(),
      threadId: threadId,
      turnId: '',
      role: MessageRole.user,
      contents: contents,
      deliveryState: MessageDeliveryState.sending,
      orderIndex: _nextOrderIndex(),
      createdAt: DateTime.now(),
    );
    await _messageRepository.saveMessage(message);
    // Writing to a closed conversation reopens it — the bridge does the same
    // when it stores the turn, so the list shows it open at once.
    final thread = await _threadRepository.getThread(threadId);
    if (thread?.status == ThreadStatus.closed) {
      await _threadRepository.saveThread(
        thread!.copyWith(status: ThreadStatus.active),
      );
    }
    // Bridge contract (TurnSendParams): { threadId, text?, attachments?,
    // options?, command? }. Text lives at the top level; nesting it under
    // `content` makes the bridge reject the turn. `options` carries the chosen
    // per-model run-option knobs.
    // Surface failures: if the bridge rejects the turn (e.g. `thread not
    // found`), mark the user's message FAILED instead of swallowing it.
    //
    try {
      final res = await _sendRequest('turn/send', {
        'threadId': threadId,
        // Echoed on `stream/turn/created`, which can land before this reply:
        // it is how that notification recognizes this bubble as ours instead
        // of drawing the message a second time.
        'clientTurnId': message.id,
        // A command invocation carries no free-form text: the bridge resolves
        // `{ name, args }` to the prompt the agent runs (expanded custom
        // template or the CLI's native `/name args` form).
        if (command == null) 'text': text,
        if (command != null)
          'command': {
            'name': command.name,
            if (commandArgs != null && commandArgs.isNotEmpty)
              'args': commandArgs,
          },
        if (options != null && options.isNotEmpty) 'options': options,
        if (sendable.isNotEmpty)
          'attachments': [
            for (final attachment in sendable) attachment.toTurnAttachment(),
          ],
      });
      if (res.error != null) {
        await _messageRepository.saveMessage(
          message.copyWith(deliveryState: MessageDeliveryState.failed),
        );
        AppLogger.warn('turn/send rejected: ${res.error!.message}');
        return;
      }
      // The bridge queues a message sent while a turn is in flight and answers
      // `{ turnId, queued: true }`. Record BOTH: the turn id is what lets the
      // user take this message back (`turn/cancel`), and the queued state is
      // what renders it as a waiting bubble (dashed outline, pinned below the
      // conversation) instead of a sent one.
      final result = res.result;
      final resultTurnId = result is Map ? result['turnId'] : null;
      final queued = result is Map && result['queued'] == true;
      await _settleSentMessage(
        threadId,
        message.id,
        turnId: resultTurnId is String ? resultTurnId : null,
        state: queued ? MessageDeliveryState.queued : MessageDeliveryState.sent,
      );
    } on Object catch (error, stackTrace) {
      await _messageRepository.saveMessage(
        message.copyWith(deliveryState: MessageDeliveryState.failed),
      );
      AppLogger.warn('turn/send failed', error, stackTrace);
    }
  }

  /// Applies the `turn/send` reply to the local echo [messageId].
  ///
  /// The reply is the LAST word on a send, not the first: the bridge announces
  /// the turn (`stream/turn/created`, which places the echo where the bridge
  /// put it) and — when the agent takes the message mid-answer — ends the
  /// running turn and starts this one, all before it answers. So the stored
  /// message is re-read and only an echo still `sending` takes the reply's
  /// state; writing back the copy made before the request would restore the
  /// echo's provisional position over the bridge's, filing the message above
  /// the answer it interrupted. Serialized with the other delivery writes.
  Future<void> _settleSentMessage(
    String threadId,
    String messageId, {
    required String? turnId,
    required MessageDeliveryState state,
  }) {
    return _serializeWrite(() async {
      final messages = await _messageRepository.getMessagesForTurns(
        threadId,
        {if (turnId != null) turnId},
        includeUnstamped: true,
      );
      final stored = messages.where((m) => m.id == messageId).firstOrNull;
      if (stored == null) return;
      if (stored.deliveryState == MessageDeliveryState.sending) {
        await _messageRepository.saveMessage(
          stored.copyWith(turnId: turnId, deliveryState: state),
        );
      } else if (stored.turnId.isEmpty && turnId != null) {
        // Settled by something newer, which is kept — it only lacked the id.
        await _messageRepository.saveMessage(stored.copyWith(turnId: turnId));
      }
    });
  }

  /// Takes a queued message off the queue and **removes it from the timeline**,
  /// leaving no trace — the message is going back to the composer to be
  /// rewritten, so a "cancelled" husk beside the text being re-edited would be
  /// noise, not a record.
  ///
  /// The bridge still marks the turn `cancelled` (its history stays honest);
  /// this only drops the phone's local echo of the user's message. Returns
  /// whether the bridge accepted the cancel — the text goes back only if the
  /// message really left the queue, or it would run AND sit in the composer.
  Future<bool> withdrawQueuedTurn(String threadId, String turnId) async {
    if (!await cancelQueuedTurn(threadId, turnId)) return false;
    await _serializeWrite(() async {
      final messages =
          await _messageRepository.getMessagesForTurns(threadId, {turnId});
      for (final message in messages) {
        if (message.turnId == turnId && message.role == MessageRole.user) {
          await _messageRepository.deleteMessage(message.id);
          return;
        }
      }
    });
    return true;
  }

  /// Takes a queued message back before the agent ever sees it
  /// (`turn/cancel` on a `queued` turn). The bridge marks the turn `cancelled`
  /// and echoes `stream/turn/cancelled`, which is what flips the local bubble —
  /// so the message stays in the timeline, marked, rather than vanishing.
  ///
  /// Returns whether the bridge accepted it.
  Future<bool> cancelQueuedTurn(String threadId, String turnId) async {
    try {
      final res = await _sendRequest('turn/cancel', {
        'threadId': threadId,
        'turnId': turnId,
      });
      if (res.error != null) {
        AppLogger.warn('turn/cancel (queued) rejected: ${res.error!.message}');
        return false;
      }
      return true;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('turn/cancel (queued) failed', error, stackTrace);
      return false;
    }
  }

  /// Resumes a queue the bridge held after the user stopped a turn (or one
  /// failed). The bridge starts the next queued turn immediately.
  Future<void> resumeQueue(String threadId) async {
    await _queueControl(threadId, 'queue/resume');
  }

  /// Drops every queued message for [threadId]; each is marked cancelled and
  /// stays in the timeline.
  Future<void> clearQueue(String threadId) async {
    await _queueControl(threadId, 'queue/clear');
  }

  /// Sends the queued [turnId] now (`queue/sendNow`) as the next turn. With
  /// nothing running it starts at once; while a turn runs the bridge stops it
  /// and runs this message as soon as the stop lands, for every agent (the
  /// rest of the queue keeps its order). No client-side idle check: the bridge
  /// decides. Returns the bridge's reason when it refused (the message stays
  /// queued), or null.
  Future<String?> sendQueuedNow(String threadId, String turnId) =>
      _queueControl(threadId, 'queue/sendNow', {'turnId': turnId});

  /// Sends a `queue/*` control call and applies the state it returns, so the UI
  /// settles even if the broadcast notification is slow or lost. Returns why
  /// the bridge refused, or null.
  Future<String?> _queueControl(
    String threadId,
    String method, [
    Map<String, dynamic> extra = const {},
  ]) async {
    try {
      final res = await _sendRequest(method, {'threadId': threadId, ...extra});
      if (res.error != null) {
        AppLogger.warn('$method rejected: ${res.error!.message}');
        return res.error!.message;
      }
      final result = res.result;
      if (result is! Map) return null;
      final queuedTurnIds = _stringList(result['queuedTurnIds']);
      _setQueue(
        threadId,
        ThreadQueueState(
          turnIds: queuedTurnIds,
          paused: result['paused'] == true,
          pausedReason: result['paused'] == true
              ? QueuePausedReason.fromWire(result['pausedReason'])
              : null,
          deliveringTurnId:
              _deliveringTurnId(result['deliveringTurnId'], queuedTurnIds),
        ),
      );
      return null;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('$method failed', error, stackTrace);
      return error.toString();
    }
  }

  /// Stores [state] for [threadId], dropping the entry entirely when the thread
  /// is back to "nothing queued, nothing held" so listeners can treat a missing
  /// key as idle.
  void _setQueue(String threadId, ThreadQueueState state) {
    final current = _queues.value[threadId] ?? ThreadQueueState.empty;
    if (current == state) return;
    final next = Map<String, ThreadQueueState>.from(_queues.value);
    if (state.turnIds.isEmpty && !state.paused) {
      next.remove(threadId);
    } else {
      next[threadId] = state;
    }
    _queues.add(next);
  }

  /// Drops [turnId] from the thread's mirrored queue.
  ///
  /// A turn that started is not waiting, whatever the last snapshot said. A
  /// queued message the agent took at a pause starts its turn as it leaves the
  /// queue; a client that missed the `stream/queue/updated` saying so — or
  /// restored a snapshot taken before the hand-off — would otherwise keep
  /// drawing a dashed bubble for a message the agent already has.
  void _removeFromQueue(String threadId, String turnId) {
    final current = _queues.value[threadId];
    if (current == null || !current.turnIds.contains(turnId)) return;
    _setQueue(
      threadId,
      ThreadQueueState(
        turnIds: [
          for (final id in current.turnIds)
            if (id != turnId) id,
        ],
        paused: current.paused,
        pausedReason: current.pausedReason,
        deliveringTurnId: current.deliveringTurnId == turnId
            ? null
            : current.deliveringTurnId,
      ),
    );
  }

  /// The queued turn the bridge says it is handing to the running agent, kept
  /// only when it is a string the queue still lists — the contract promises
  /// it is, and a stale id must not freeze an unrelated bubble's actions.
  static String? _deliveringTurnId(Object? value, List<String> queued) =>
      value is String && queued.contains(value) ? value : null;

  static List<String> _stringList(Object? value) {
    if (value is! List) return const [];
    return [
      for (final entry in value)
        if (entry is String) entry,
    ];
  }

  /// Serializes the delivery-state writes that queue events trigger.
  ///
  /// `stream/turn/cancelled` and `stream/queue/updated` arrive back to back for
  /// the same message and both rewrite its state — read-modify-write, so
  /// running them concurrently lets the loser overwrite the winner and a
  /// cancelled message comes back as merely "sent". Events are applied in
  /// order, so chaining their writes makes the outcome deterministic: last
  /// event wins, always.
  Future<void> _messageWrites = Future<void>.value();

  Future<void> _serializeWrite(Future<void> Function() write) {
    final next = _messageWrites.then((_) => write()).catchError((
      Object error,
      StackTrace stackTrace,
    ) {
      AppLogger.warn('queued-message write failed', error, stackTrace);
    });
    _messageWrites = next;
    return next;
  }

  /// Clears the local `queued` echo of any message the bridge no longer lists
  /// as waiting — it either started or was cancelled, and either way it is no
  /// longer waiting. A cancelled one is already settled by
  /// `stream/turn/cancelled` (which lands first and is skipped here, since only
  /// a still-`queued` message is touched); anything else that left the queue
  /// ran.
  Future<void> _settleLocalQueueEchoes(
    String threadId,
    List<String> stillQueued,
  ) {
    final waiting = stillQueued.toSet();
    return _serializeWrite(() async {
      final messages = await _messageRepository.getMessages(
        threadId,
        states: const {MessageDeliveryState.queued},
      );
      var end = (await _messageRepository.orderBounds(threadId))?.max ?? -1;
      for (final message in messages) {
        if (message.deliveryState != MessageDeliveryState.queued) continue;
        if (message.turnId.isEmpty || waiting.contains(message.turnId)) {
          continue;
        }
        // Anything cancelled is already `cancelled` by the time this runs
        // (`stream/turn/cancelled` lands first and writes are serialized), so a
        // message still `queued` that left the queue is one that STARTED — and
        // it belongs at the end, where it was delivered, not back above the
        // previous turn's reply where it was typed.
        await _messageRepository.saveMessage(
          message.copyWith(
            deliveryState: MessageDeliveryState.sent,
            orderIndex: ++end,
          ),
        );
      }
    });
  }

  /// Flips the local user message belonging to [turnId] to [state] (used when a
  /// queued message is cancelled, or starts running). No-op when the thread has
  /// no such message — e.g. it was queued from another device.
  Future<void> _markUserMessage(
    String threadId,
    String turnId,
    MessageDeliveryState state, {
    bool reorderToEnd = false,
  }) {
    if (turnId.isEmpty) return Future<void>.value();
    return _serializeWrite(() async {
      final messages =
          await _messageRepository.getMessagesForTurns(threadId, {turnId});
      for (final message in messages) {
        if (message.turnId != turnId || message.role != MessageRole.user) {
          continue;
        }
        if (message.deliveryState == state && !reorderToEnd) return;
        // A message that waited in the queue belongs where it was DELIVERED,
        // not where it was typed: it was stored while the previous turn was
        // still running, so its original index would file it above that turn's
        // reply — as if the user had said it before getting an answer.
        // With the bridge's position known, that position already is where it
        // was delivered.
        final movedToEnd = reorderToEnd &&
            message.deliveryState == MessageDeliveryState.queued &&
            !_seqByTurn.containsKey(turnId);
        await _messageRepository.saveMessage(
          message.copyWith(
            deliveryState: state,
            orderIndex: movedToEnd
                ? ((await _messageRepository.orderBounds(threadId))?.max ??
                        -1) +
                    1
                : null,
          ),
        );
        return;
      }
    });
  }

  /// Stamps every stored message of [turnId] with the later turn its agent run
  /// went on in ([continuedIn]). Serialized with the other delivery writes, so
  /// it re-reads each message instead of overwriting a newer state.
  Future<void> _markContinued(
    String threadId,
    String turnId,
    String continuedIn,
  ) {
    return _serializeWrite(() async {
      final messages =
          await _messageRepository.getMessagesForTurns(threadId, {turnId});
      final stale = [
        for (final message in messages)
          if (message.turnId == turnId && message.continuedIn != continuedIn)
            message.copyWith(continuedIn: continuedIn),
      ];
      if (stale.isNotEmpty) await _messageRepository.saveMessages(stale);
    });
  }

  /// Responds to a pending approval ([approvalId]) on [threadId] with
  /// [decision], via `turn/send { approvalResponse }`. Returns true when the
  /// bridge accepts it. No local message is created — the response is control
  /// data, not chat. The bridge routes the decision back to approval-capable
  /// agents such as Claude, Codex and OpenCode.
  Future<bool> respondApproval({
    required String threadId,
    required String approvalId,
    required ApprovalDecision decision,
  }) async {
    try {
      final res = await _sendRequest('turn/send', {
        'threadId': threadId,
        'approvalResponse': {
          'approvalId': approvalId,
          'decision': decision.wireName,
        },
      });
      if (res.error != null) {
        AppLogger.warn('approval response rejected: ${res.error!.message}');
        return false;
      }
      _clearAwaitingInput(threadId, approvalId);
      return true;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('approval response failed', error, stackTrace);
      return false;
    }
  }

  /// Answers a pending question set ([questionId]) on [threadId] with
  /// [answers], via `turn/send { questionResponse }`. [answers] is one entry
  /// per question, each a list of chosen option labels (a single value for
  /// single-select, several for a `multiple` question, an empty list to skip
  /// that question). Returns true when the bridge accepts it. No local message
  /// is created — the response is control data, not chat.
  Future<bool> respondQuestion({
    required String threadId,
    required String questionId,
    required List<List<String>> answers,
  }) async {
    try {
      final res = await _sendRequest('turn/send', {
        'threadId': threadId,
        'questionResponse': {
          'questionId': questionId,
          'answers': answers,
        },
      });
      if (res.error != null) {
        AppLogger.warn('question response rejected: ${res.error!.message}');
        return false;
      }
      _clearAwaitingInput(threadId, questionId);
      return true;
    } on Object catch (error, stackTrace) {
      AppLogger.warn('question response failed', error, stackTrace);
      return false;
    }
  }

  /// Cancels the in-flight turn for [threadId] (`turn/cancel`) without closing
  /// the thread — e.g. the user hit Send by mistake and wants to stop the agent
  /// and rewrite. The bridge aborts the run and emits `stream/turn/aborted`,
  /// which finalizes the partial turn locally. No-op if nothing is streaming.
  Future<void> cancelTurn(String threadId) async {
    final turnId = _live[threadId]?.turnId;
    if (turnId == null) return;
    try {
      await _sendRequest('turn/cancel', {
        'threadId': threadId,
        'turnId': turnId,
      });
    } on Object catch (error, stackTrace) {
      AppLogger.warn('turn/cancel failed', error, stackTrace);
    }
  }

  /// Releases resources.
  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    _streamRebuildTimer?.cancel();
    _streamRebuildTimer = null;
    await _eventsSub.cancel();
    await _messagesSub?.cancel();
    await _phaseSub?.cancel();
    await Future.wait([
      ..._resyncOperations.values,
      ..._queuedResyncOperations.values,
    ]);
    await _timeline.close();
    await _resolvedModels.close();
    await _resolutions.close();
    await _activity.close();
    await _awaitingInput.close();
    await _unread.close();
    await _queues.close();
    await _turnStateKnown.close();
    await _contextUsage.close();
  }

  /// Applies a streaming [event] for ANY thread (not just the active one): the
  /// in-flight turn is buffered per-thread and its activity recorded so the
  /// list reflects work happening off-screen, and the active timeline is
  /// rebuilt when the event belongs to it.
  void _applyEvent(DomainEvent event) {
    // Resolved-model updates are keyed by their own thread and recorded
    // regardless of which thread is active in the UI.
    if (event case ModelResolvedEvent(:final threadId, :final model)
        when threadId != null && model.isNotEmpty) {
      final next = Map<String, String>.from(_resolvedModels.value)
        ..[threadId] = model;
      _resolvedModels.add(next);
      return;
    }

    // Events that don't carry their own threadId belong to the active thread
    // (the bridge tags turn notifications with threadId; deltas may not).
    final threadId = _threadOf(event) ?? _activeThreadId;
    if (threadId == null) return;

    switch (event) {
      case TurnStartedEvent(:final turnId):
        // Never wipe a buffer we already hold for this same turn: the bridge
        // emits `turn/started` once per turn, so a second one can only be the
        // reconnect catch-up replay re-delivering it — after the re-sync may
        // have just seeded the buffer with the turn's accumulated output.
        if (_live[threadId]?.turnId != turnId) {
          _live[threadId] = _LiveTurn(turnId: turnId);
        }
        _setActivity(threadId, ThreadActivity.running);
        _removeFromQueue(threadId, turnId);
        // A turn the queue just drained to — or one the agent took mid-answer
        // (a hand-off: the previous turn's `turn/completed` named it in
        // `continuedIn`): its bubble stops waiting, becomes an ordinary sent
        // message, and takes its place at the end of the conversation — where
        // it was actually delivered.
        unawaited(
          _markUserMessage(
            threadId,
            turnId,
            MessageDeliveryState.sent,
            reorderToEnd: true,
          ),
        );
        if (threadId == _activeThreadId) _rebuildActiveTimeline();
      case MessageDeltaEvent(:final turnId, :final delta):
        final live = _ensureLive(threadId, turnId)..appendText(delta);
        if (threadId == _activeThreadId) {
          _rebuildActiveTimelineCoalesced(live.streamedLength);
        }
      case ThinkingDeltaEvent(:final turnId, :final delta):
        final live = _ensureLive(threadId, turnId)..appendThinking(delta);
        if (threadId == _activeThreadId) {
          _rebuildActiveTimelineCoalesced(live.streamedLength);
        }
      case ContentBlockEvent(
          :final turnId,
          :final content,
          :final beforeText,
          :final blockId,
        ):
        _ensureLive(threadId, turnId)
            .addBlock(content, beforeText: beforeText, blockId: blockId);
        _noteAwaitingInput(threadId, content);
        if (threadId == _activeThreadId) _rebuildActiveTimeline();
      case TurnCompletedEvent(
          :final turnId,
          :final text,
          :final tokens,
          :final contextWindow,
          :final continuedIn,
        ):
        if (tokens != null) {
          final next = Map<String, ({int tokens, int? contextWindow})>.from(
            _contextUsage.value,
          );
          next[threadId] = (tokens: tokens, contextWindow: contextWindow);
          _contextUsage.add(next);
        }
        // A reply landing in a thread the user isn't viewing is unread.
        if (threadId != _foregroundThreadId?.call()) _markUnread(threadId);
        unawaited(
          // After finalizing from the live buffer, reconcile the persisted
          // message against the bridge's authoritative ordered record — the
          // live view can be imperfect (a delta in transit during a re-sync, a
          // re-attach that missed early blocks); the bridge's is not.
          _finishTurn(
            threadId,
            turnId,
            failed: false,
            finalText: text,
            continuedIn: continuedIn,
          ).then((_) => _reconcileTurn(threadId, turnId)),
        );
        // A hand-off: the agent took a later message mid-answer, so this turn
        // ends with its answer so far and the run goes on in [continuedIn]
        // (its `turn/started` follows). Every message of this turn says so —
        // the user's one too, so the later message is known as taken
        // mid-answer even when this turn has no reply text to carry it.
        if (continuedIn != null) {
          unawaited(_markContinued(threadId, turnId, continuedIn));
        }
      case TurnErrorEvent(:final turnId, :final message):
        unawaited(
          _finishTurn(threadId, turnId, failed: true, errorText: message),
        );
      case TurnAbortedEvent(:final turnId):
        unawaited(_finishTurn(threadId, turnId, failed: false));
      case TurnCancelledEvent(:final turnId):
        // A queued message taken off the queue — here or from another device.
        // It never ran, so there is no live buffer to finalize: only the user's
        // own bubble changes, keeping the record of what was not sent.
        unawaited(
          _markUserMessage(threadId, turnId, MessageDeliveryState.cancelled),
        );
      case QueueUpdatedEvent(
          :final queuedTurnIds,
          :final paused,
          :final pausedReason,
          :final deliveringTurnId,
        ):
        // Whole-state notification: adopt it as-is. Missing one (backgrounded,
        // mid-reconnect) is harmless — the next one converges.
        _setQueue(
          threadId,
          ThreadQueueState(
            turnIds: queuedTurnIds,
            paused: paused,
            pausedReason: paused ? pausedReason : null,
            deliveringTurnId:
                _deliveringTurnId(deliveringTurnId, queuedTurnIds),
          ),
        );
        // Clear the local "waiting" echo for anything the bridge no longer
        // holds. Without this the flag would depend entirely on catching the
        // turn's `turn_started`, and a missed one would leave the bubble
        // waiting forever — the bridge's list is the authority, so settle
        // against it every time it changes.
        unawaited(_settleLocalQueueEchoes(threadId, queuedTurnIds));
        if (threadId == _activeThreadId) _rebuildActiveTimeline();
      case ThreadUpdatedEvent() || ThreadDeletedEvent():
        // Applied by BridgeReplica, which checks each change's sync revision
        // first (a late notification must not undo a newer state) and calls
        // [applyReplicaThreads] — the one way a thread is written.
        break;
      case TurnCreatedEvent(:final turn, :final clientTurnId):
        unawaited(_adoptCreatedTurn(threadId, turn, clientTurnId));
      case HistoryChangedEvent():
        // The bridge merged turns another client wrote (the agent's own
        // terminal, another app on the same session) into a conversation.
        // Only the open one is re-read — the newest page, bounded like any
        // other; a closed one is read when it opens. One arriving while a read
        // is in flight queues exactly one more ([_resyncThread]), so it is
        // never lost.
        if (threadId == _activeThreadId) unawaited(_resyncThread(threadId));
      case ApprovalResolvedEvent(
          :final approvalId,
          :final decision,
          :final withdrawn,
        ):
        // Answered on some client (maybe this one) or timed out: the thread is
        // no longer waiting on it, and every copy of the card retires.
        _clearAwaitingInput(threadId, approvalId);
        _resolutions.add(
          ApprovalResolution(
            approvalId: approvalId,
            decision: ApprovalDecision.fromWire(decision),
            withdrawn: withdrawn,
          ),
        );
      case QuestionResolvedEvent(
          :final questionId,
          :final answers,
          :final withdrawn,
        ):
        _clearAwaitingInput(threadId, questionId);
        _resolutions.add(
          QuestionResolution(
            questionId: questionId,
            answers: answers,
            withdrawn: withdrawn,
          ),
        );
      // A turn's measured state (changes, usage limit) is kept by
      // `TurnOutcomeManager`.
      case GitProgressEvent() ||
            TurnUpdatedEvent() ||
            ModelResolvedEvent() ||
            ProjectUpdatedEvent() ||
            ProjectRemovedEvent() ||
            SettingsUpdatedEvent() ||
            PresenceUpdatedEvent() ||
            DevicesUpdatedEvent() ||
            DevicesUpdatedEvent() ||
            AgentsUpdatedEvent() ||
            BridgeUpdatedEvent() ||
            RelayUpdatedEvent() ||
            ShareChangedEvent() ||
            AgentSessionHeldEvent() ||
            UnknownDomainEvent():
        break;
    }
  }

  /// Returns the live buffer for [threadId], creating (or replacing) it when a
  /// stream event arrives for a turn we are not currently tracking.
  ///
  /// This makes the phone **self-heal**: if it lost the `turn_started` (e.g. it
  /// reconnected mid-turn, or was killed and reopened while the agent kept
  /// running on the PC), any further streamed output re-attaches the live view
  /// and re-lights the "responding…" indicator + Stop button — instead of the
  /// event being silently dropped and the turn looking dead forever. The bridge
  /// serializes one in-flight turn per thread and never streams after a turn
  /// ends, so a delta for a different `turnId` means the tracked one is stale
  /// and is correctly replaced.
  _LiveTurn _ensureLive(String threadId, String turnId) {
    final existing = _live[threadId];
    if (existing != null && existing.turnId == turnId) return existing;
    final live = _LiveTurn(turnId: turnId);
    _live[threadId] = live;
    _setActivity(threadId, ThreadActivity.running);
    return live;
  }

  /// Finalizes a turn for [threadId]: persists the buffered assistant text
  /// (keyed by the deterministic id so it reconciles with a later re-sync),
  /// clears the live buffer and updates the thread's activity.
  Future<void> _finishTurn(
    String threadId,
    String turnId, {
    required bool failed,
    String? finalText,
    String? errorText,
    String? continuedIn,
  }) async {
    final live = _live.remove(threadId);
    _setActivity(threadId, failed ? ThreadActivity.error : ThreadActivity.idle);
    // A finished turn is holding nothing, whatever it asked along the way.
    _clearAwaitingInput(threadId);
    if (live == null) return;
    // Reconcile the terminal adapter text with the live buffer without ever
    // deleting prose the user already saw. Most adapters return the complete
    // accumulated answer, but some protocols return only their last native
    // assistant item. In that divergent case keep both, separated by durable
    // response metadata; the immediate `turn/read` below then converges to the
    // bridge's exact record.
    //  - buffer text == finalText → the live interleave is complete; keep it.
    //  - buffer text is a strict PREFIX of finalText → only the tail was
    //    missed; extend the trailing run so the interleave survives intact.
    //  - terminal text is already contained in the buffer → keep the buffer.
    //  - buffer empty → append the terminal text after any received blocks.
    //  - anything else → retain it as another response, never replace.
    final liveText =
        live.segments.whereType<TextContent>().map((t) => t.text).join();
    if (finalText == null ||
        finalText.isEmpty ||
        liveText == finalText ||
        liveText.contains(finalText)) {
      // The live interleave is complete.
    } else if (liveText.isNotEmpty && finalText.startsWith(liveText)) {
      live.appendText(finalText.substring(liveText.length));
    } else if (liveText.isNotEmpty && finalText.contains(liveText)) {
      final at = finalText.indexOf(liveText);
      live.expandText(
        prefix: finalText.substring(0, at),
        suffix: finalText.substring(at + liveText.length),
      );
    } else if (liveText.isEmpty) {
      live.appendText(finalText);
    } else {
      live
        ..addBlock(
          const AssistantResponseBoundaryContent(
            phase: AssistantResponsePhase.finalAnswer,
          ),
        )
        ..appendText(finalText);
    }
    // Stored the way a page would serve it: the steps (thoughts included) the
    // live view held one by one folded into runs.
    final baseContents = live.settledContents();
    // On a failed turn, surface the bridge's error text as an inline error
    // banner so the user sees *why* the turn ended (e.g. a quota / "usage
    // balance exhausted" error) instead of the "responding…" cue just
    // vanishing. Empty text falls back to a localized label at render time
    // (see `_SystemBanner`).
    final contents = failed
        ? [
            ...baseContents,
            SystemContent(
              (errorText ?? '').trim(),
              kind: SystemContentKind.error,
            ),
          ]
        : baseContents;
    final finalized = Message(
      id: _streamId(turnId),
      threadId: threadId,
      turnId: turnId,
      role: MessageRole.assistant,
      contents: contents,
      deliveryState:
          failed ? MessageDeliveryState.failed : MessageDeliveryState.delivered,
      orderIndex: _seqOrder(_seqByTurn[turnId], MessageRole.assistant) ??
          await _orderIndexFor(threadId),
      createdAt: live.startedAt,
      continuedIn: continuedIn,
    );
    if (threadId == _activeThreadId) {
      // Reflect immediately so the bubble doesn't flicker out before the repo
      // round-trip emits it back.
      _activePersisted = _upsert(_activePersisted, finalized);
      _rebuildActiveTimeline();
    }
    await _messageRepository.saveMessage(finalized);
  }

  /// Re-pulls one just-completed turn (`turn/read`) and reconciles the locally
  /// persisted assistant message against the bridge's authoritative record —
  /// the bridge persists every delta/block in production order BEFORE
  /// notifying, so its `segments` are exact even when the phone's live view
  /// was not (output streamed while the app was closed, a delta in transit
  /// during a re-sync). Runs through [_persistTurns], which rewrites the
  /// stored message only when content or order actually differs. Best-effort:
  /// a failure (older bridge, transient drop) keeps the local copy — the next
  /// thread re-sync repairs it the same way.
  Future<void> _reconcileTurn(String threadId, String turnId) async {
    try {
      final response = await _sendRequest('turn/read', {'turnId': turnId})
          .timeout(_resyncTimeout);
      final turn = response.result;
      if (turn is! Map) return;
      await _persistTurns(threadId, [turn], trackLatestUsage: false);
      if (threadId == _activeThreadId) _rebuildActiveTimeline();
    } on Object catch (error, stackTrace) {
      AppLogger.warn(
        'turn/read reconcile failed (kept local)',
        error,
        stackTrace,
      );
    }
  }

  /// How long a streamed delta may wait before it is on screen, given how much
  /// of the reply is already there.
  ///
  /// The reply is rendered as Markdown while it streams, and every rebuild
  /// re-parses ALL of it — so a turn costs time quadratic in its own length,
  /// which is what made streaming feel slower than the unformatted text the app
  /// used to show. Rebuilding less often is the whole fix, but a fixed window
  /// is the wrong shape for it: deltas land in bursts (the bridge coalesces the
  /// agent's own output over 25 ms before sending, and even so 60% of an
  /// agent's deltas arrive within 5 ms of the previous one), so a one-frame
  /// window collapses almost nothing, while a window wide enough to help a long
  /// reply would make a short one look chunky for no gain. This window is not
  /// redundant with the bridge's: that one saves frames and encryptions on the
  /// wire, this one saves *rebuilds*, and the rebuild is what costs 43–49 ms.
  ///
  /// So the window grows with the reply, exactly where the cost is. Measured on
  /// a realistic 6000-character reply (prose, list, inline code, fenced block)
  /// arriving as 1500 deltas: 18.9 s of rebuild work uncoalesced, 16.0 s at one
  /// frame, 6.7 s at 50 ms, 3.4 s at 100 ms.
  ///
  /// Nothing is dropped and nothing waits for the turn to end: whatever lands
  /// inside the window is rendered together on the next frame, still fully
  /// formatted.
  static Duration _streamCoalesceWindow(int length) =>
      Duration(milliseconds: (length ~/ 60).clamp(16, 100));

  Timer? _streamRebuildTimer;

  /// Rebuild for a streamed delta, at most once per frame.
  ///
  /// Only deltas go through here. Every other event (a turn completing, a block
  /// landing, a re-sync) still rebuilds immediately: those are one-off and the
  /// user must see them at once.
  ///
  /// FOR-DEV (optional, nothing is broken): text lands at ~6 repaints/s on a
  /// long reply because that is how fast it ARRIVES — a display buffer consumed
  /// at a steady rate, draining hard on `turn/completed`, is the one lever left
  /// for smoothness. Perception, not throughput. Do NOT instead shrink
  /// [_streamCoalesceWindow]: measured, the repaint rate already sits well
  /// under what it allows. See `FOR-DEV.md` and `docs/testing.md` to measure.
  void _rebuildActiveTimelineCoalesced(int streamedLength) {
    if (_streamRebuildTimer?.isActive ?? false) return;
    _streamRebuildTimer = Timer(_streamCoalesceWindow(streamedLength), () {
      if (_disposed) return;
      _rebuildActiveTimeline();
    });
  }

  /// Render anything a coalesced delta left pending, now.
  ///
  /// A turn that ends inside the window would otherwise show its last few
  /// characters a frame late, or — if the timeline stopped changing — not until
  /// something else moved.
  void _flushStreamRebuild() {
    if (!(_streamRebuildTimer?.isActive ?? false)) return;
    _streamRebuildTimer?.cancel();
    _streamRebuildTimer = null;
  }

  /// Rebuilds the active timeline from persisted messages plus any in-flight
  /// streaming overlay from the live buffer.
  void _rebuildActiveTimeline() {
    // An immediate rebuild renders everything, so a delta still waiting out its
    // window would only rebuild the same state again a frame later.
    _flushStreamRebuild();
    final threadId = _activeThreadId;
    if (threadId == null) return;
    // Render only the most-recent window; older history loads on scroll-to-top.
    final all = _activePersisted;
    final localHasMore = all.length > _renderLimit;
    // More history is available when the local window hides older messages OR
    // the bridge still holds older turns we haven't paged in yet.
    final hasMore = localHasMore || _remoteOldestOffset > 0;
    final windowed =
        localHasMore ? all.sublist(all.length - _renderLimit) : all;

    // A message still WAITING in the queue is not part of the conversation yet:
    // it is pinned below everything, including the reply being streamed right
    // now, for as long as it waits. Separating it here is also what keeps the
    // timeline stable — the streaming message is anchored to
    // `max(orderIndex) + 1`, so leaving a queued message in the same pool made
    // every send push the live reply below it and re-sort the whole view.
    final queuedTurnIds = queueOf(threadId).turnIds.toSet();
    final settled = <Message>[];
    final waiting = <Message>[];
    for (final message in windowed) {
      if (message.turnId.isNotEmpty && queuedTurnIds.contains(message.turnId)) {
        waiting.add(message);
      } else {
        settled.add(message);
      }
    }

    var snapshot =
        TurnTimelineSnapshot(threadId: threadId).reconcile(settled).copyWith(
              hasMore: hasMore,
              // Nothing stored and nothing streaming: until the bridge has
              // answered, the conversation is being read, not empty.
              reading: windowed.isEmpty &&
                  _live[threadId] == null &&
                  !_activeNewestRead,
            );
    var nextOrder = _maxOrder(settled) + 1;
    final live = _live[threadId];
    if (live != null) {
      final streaming = Message(
        id: _streamId(live.turnId),
        threadId: threadId,
        turnId: live.turnId,
        role: MessageRole.assistant,
        contents: live.streamingContents(),
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: nextOrder,
        createdAt: live.startedAt,
      );
      nextOrder += 1;
      snapshot = snapshot
          .reconcile([streaming]).copyWith(streamingTurnId: live.turnId);
    }
    if (waiting.isNotEmpty) {
      // Keep the queue's own order (the bridge's run order), then lay them out
      // after everything else. Only the render index is rewritten — the stored
      // `orderIndex` is untouched, so a message drops back into its
      // chronological place the moment it leaves the queue.
      waiting.sort((a, b) {
        final byQueue = queueOf(threadId)
            .turnIds
            .indexOf(a.turnId)
            .compareTo(queueOf(threadId).turnIds.indexOf(b.turnId));
        return byQueue != 0 ? byQueue : a.orderIndex.compareTo(b.orderIndex);
      });
      snapshot = snapshot.reconcile([
        for (final message in waiting)
          message.copyWith(orderIndex: nextOrder++),
      ]);
    }
    _timeline.add(snapshot);
  }

  /// Records [content] as pending, if it is something the agent is holding
  /// the turn on.
  void _noteAwaitingInput(String threadId, MessageContent content) {
    final id = switch (content) {
      ApprovalContent(:final request) => request.approvalId,
      QuestionContent(:final request) => request.questionId,
      _ => null,
    };
    if (id == null) return;
    final next = {
      for (final entry in _awaitingInput.value.entries)
        entry.key: {...entry.value},
    };
    (next[threadId] ??= <String>{}).add(id);
    _awaitingInput.add(next);
  }

  /// Drops one pending id — answered, or its turn ended. A null [id] drops
  /// every id the thread was holding.
  void _clearAwaitingInput(String threadId, [String? id]) {
    final current = _awaitingInput.value[threadId];
    if (current == null || (id != null && !current.contains(id))) return;
    final next = {
      for (final entry in _awaitingInput.value.entries)
        entry.key: {...entry.value},
    };
    if (id == null) {
      next.remove(threadId);
    } else {
      next[threadId]!.remove(id);
      if (next[threadId]!.isEmpty) next.remove(threadId);
    }
    _awaitingInput.add(next);
  }

  void _setActivity(String threadId, ThreadActivity activity) {
    final next = Map<String, ThreadActivity>.from(_activity.value);
    if (activity == ThreadActivity.idle) {
      next.remove(threadId);
    } else {
      next[threadId] = activity;
    }
    _activity.add(next);
  }

  /// Where a message of the turn at position [seq] (`Turn.seq`) sits in its
  /// conversation: the bridge's order, never the order this phone happened to
  /// hear about turns — so a turn it missed and read later still lands in its
  /// place. The user's message first, the answer after it. `null` when the
  /// bridge sent no position.
  static int? _seqOrder(Object? seq, MessageRole role) => seq is int && seq > 0
      ? seq * _orderStride + (role == MessageRole.user ? 0 : 1)
      : null;

  /// Positions (`Turn.seq`) of the turns this phone has seen, by turn id.
  final Map<String, int> _seqByTurn = {};

  void _noteSeq(String turnId, Object? seq) {
    if (seq is int && seq > 0) _seqByTurn[turnId] = seq;
  }

  Future<int> _orderIndexFor(String threadId) async {
    if (threadId == _activeThreadId) return _maxOrder(_activePersisted) + 1;
    return ((await _messageRepository.orderBounds(threadId))?.max ?? -1) + 1;
  }

  static int _maxOrder(List<Message> messages) =>
      messages.isEmpty ? -1 : messages.map((m) => m.orderIndex).reduce(max);

  static List<Message> _upsert(List<Message> messages, Message message) {
    final next = [
      for (final m in messages)
        if (m.id != message.id) m,
      message,
    ]..sort((a, b) => a.orderIndex.compareTo(b.orderIndex));
    return next;
  }

  static DateTime _millisToDate(Object? raw) =>
      raw is int ? DateTime.fromMillisecondsSinceEpoch(raw) : DateTime.now();

  /// A turn's `completedAt - createdAt` (epoch ms, both from the bridge), or
  /// null while it runs, from an older bridge, or on a nonsensical pair.
  static Duration? _turnDuration(Object? createdAt, Object? completedAt) {
    if (createdAt is! int || completedAt is! int) return null;
    final ms = completedAt - createdAt;
    return ms < 0 ? null : Duration(milliseconds: ms);
  }

  String _streamId(String turnId) => 'stream-$turnId';

  String _streamUserId(String turnId) => 'stream-user-$turnId';

  /// The ordered `segments` of a wire assistant message as contents: text runs
  /// as [TextContent], each run of steps (thoughts included) as the
  /// [WorkRunContent] a page serves, every other block as itself. With no
  /// `segments` (a message that said nothing but its text) the text alone.
  /// Tolerant of malformed entries.
  static List<MessageContent> _wireSegments(Map<dynamic, dynamic> rawMsg) {
    final raw = rawMsg['segments'];
    final segments = <MessageContent>[
      if (raw is List)
        for (final segment in raw)
          if (segment is Map)
            MessageContent.fromJson(segment.cast<String, dynamic>()),
    ];
    if (segments.isNotEmpty) return segments;
    final content = rawMsg['content'];
    return [
      if (content is String && content.isNotEmpty) TextContent(content),
    ];
  }

  /// The `orderIndex` to store a new local message with.
  ///
  /// Derived from the PERSISTED messages, not from the rendered timeline: the
  /// timeline also carries the live streaming message and any queued bubbles
  /// pinned below it, both of which use synthetic render indices. Reading the
  /// last rendered index would fold those synthetic values back into storage
  /// and make the stored order drift upward with every send.
  int _nextOrderIndex() => _maxOrder(_activePersisted) + 1;

  static String? _threadOf(DomainEvent event) => switch (event) {
        TurnStartedEvent(:final threadId) => threadId,
        MessageDeltaEvent(:final threadId) => threadId,
        ThinkingDeltaEvent(:final threadId) => threadId,
        ContentBlockEvent(:final threadId) => threadId,
        TurnCompletedEvent(:final threadId) => threadId,
        TurnErrorEvent(:final threadId) => threadId,
        TurnAbortedEvent(:final threadId) => threadId,
        TurnCancelledEvent(:final threadId) => threadId,
        TurnUpdatedEvent(:final threadId) => threadId,
        QueueUpdatedEvent(:final threadId) => threadId,
        GitProgressEvent(:final threadId) => threadId,
        ModelResolvedEvent(:final threadId) => threadId,
        ThreadUpdatedEvent(:final threadId) => threadId,
        ThreadDeletedEvent(:final threadId) => threadId,
        TurnCreatedEvent(:final threadId) => threadId,
        HistoryChangedEvent(:final threadId) => threadId,
        ApprovalResolvedEvent(:final threadId) => threadId,
        QuestionResolvedEvent(:final threadId) => threadId,
        // The PC's registry, settings, presence and agents belong to no thread
        // (BridgeReplica applies them).
        ProjectUpdatedEvent() ||
        ProjectRemovedEvent() ||
        SettingsUpdatedEvent() ||
        PresenceUpdatedEvent() ||
        DevicesUpdatedEvent() ||
        AgentsUpdatedEvent() ||
        BridgeUpdatedEvent() ||
        RelayUpdatedEvent() ||
        ShareChangedEvent() ||
        AgentSessionHeldEvent() ||
        UnknownDomainEvent() =>
          null,
      };

  Thread _parseThread(Map<String, dynamic> json) {
    // The bridge sends `createdAt` and `updatedAt` (epoch ms). The old parser
    // read `lastActivity`, which the wire never carries — so last-activity was
    // always null. Map `updatedAt` to lastActivity and keep `createdAt` for the
    // default newest-first ordering.
    final createdAt = json['createdAt'];
    final updatedAt = json['updatedAt'] ?? json['lastActivity'];
    return Thread(
      id: json['id'] as String,
      title: json['title'] as String? ?? json['id'] as String,
      agentId: json['agentId'] as String? ?? 'custom',
      projectId: json['projectId'] as String?,
      cwd: json['cwd'] as String?,
      worktreePath: json['worktreePath'] as String?,
      model: json['model'] as String?,
      syncState: ThreadSyncState.synced,
      status: _parseStatus(json['status'] as String?),
      lastActivity: updatedAt is int
          ? DateTime.fromMillisecondsSinceEpoch(updatedAt)
          : null,
      createdAt: createdAt is int
          ? DateTime.fromMillisecondsSinceEpoch(createdAt)
          : null,
      origin: ThreadOrigin.fromJson(json['origin']),
      transfer: ConversationTransfer.fromJson(json['transfer']),
      continuations: ThreadContinuation.listFromJson(json['continuations']),
    );
  }

  static ThreadStatus _parseStatus(String? name) {
    for (final value in ThreadStatus.values) {
      if (value.name == name) return value;
    }
    return ThreadStatus.active;
  }
}

/// A turn streaming in memory for one thread. Survives leaving the conversation
/// screen because the [ThreadManager] is a singleton; the agent on the PC keeps
/// running either way.
class _LiveTurn {
  _LiveTurn({required this.turnId}) : startedAt = DateTime.now();

  final String turnId;
  final DateTime startedAt;

  /// Text runs and blocks in the exact order they streamed in, so the
  /// rendered turn **interleaves** the work log with the response instead of
  /// grouping all activity above the text. A step is its bounded preview (with
  /// its stored index); a run a re-sync seeded is one [WorkRunContent].
  final List<MessageContent> segments = [];

  /// The block each step id currently stands as (see [addBlock]).
  final Map<String, MessageContent> _byBlockId = {};

  /// Whether nothing of the turn's output is held yet.
  bool get isEmpty => segments.isEmpty;

  /// How much prose is on screen for this turn — what a rebuild has to
  /// re-parse, and so what decides how often it is worth rebuilding.
  int get streamedLength {
    var total = 0;
    for (final segment in segments) {
      if (segment is TextContent) total += segment.text.length;
      if (segment is ThinkingContent) total += segment.text.length;
    }
    return total;
  }

  /// Appends a reasoning delta by the one rule (`appendThinkingSegment`): it
  /// grows the last segment when that is a thought, else opens a new one at
  /// the end — with the stored index it will have, when that is known, so
  /// the stored turn can fold it into its run.
  void appendThinking(String delta) {
    appendThinkingSegment(
      segments,
      delta,
      indexOfNew: _storedIndexAt(segments.length),
    );
  }

  /// The stored index of the segment at [position] of [segments]: the live
  /// list mirrors the bridge's stored `segments` one for one, except that a
  /// run a re-sync seeded stands for its whole stored range — so the index is
  /// counted from the nearest step before it that knows its own (a run's
  /// `to`), or from the start. Null when an unaddressed step (one read before
  /// the bridge addressed steps) makes it unknowable.
  int? _storedIndexAt(int position) {
    for (var i = position - 1; i >= 0; i--) {
      final segment = segments[i];
      final known =
          segment is WorkRunContent ? segment.to : stepIndexOf(segment);
      if (known != null) return known + (position - i);
      if (isWorkStep(segment)) return null;
    }
    return position;
  }

  /// Appends a text delta, extending the current trailing text run or starting
  /// a new one (a run is broken whenever a block lands between text).
  void appendText(String delta) {
    if (delta.isEmpty) return;
    final last = segments.isNotEmpty ? segments.last : null;
    if (last is TextContent) {
      segments[segments.length - 1] = TextContent(last.text + delta);
    } else {
      segments.add(TextContent(delta));
    }
  }

  /// Adds terminal text that surrounded a partial live buffer (typically after
  /// reconnect) while preserving every structured block's relative position.
  void expandText({required String prefix, required String suffix}) {
    final firstText = segments.indexWhere((content) => content is TextContent);
    final lastText =
        segments.lastIndexWhere((content) => content is TextContent);
    if (firstText < 0 || lastText < 0) {
      appendText(prefix + suffix);
      return;
    }
    final first = segments[firstText] as TextContent;
    segments[firstText] = TextContent(prefix + first.text);
    final last = segments[lastText] as TextContent;
    segments[lastText] = TextContent(last.text + suffix);
  }

  /// Adds a block. When [beforeText] is set (the block came from a
  /// parallel/background activity while the main text was still streaming —
  /// see `ContentBlockEvent.beforeText`) it is inserted BEFORE the trailing
  /// open text run, so the run is never severed and the next delta keeps
  /// extending it in place; otherwise it appends in arrival order.
  ///
  /// A step already here settles where it stands: one whose stored index a
  /// seeded [WorkRunContent] covers updates that run, one shown with the same
  /// index — or a block carrying a [blockId] already seen this turn
  /// (`LiveBlock`) — replaces it.
  void addBlock(
    MessageContent content, {
    bool beforeText = false,
    String? blockId,
  }) {
    final index = stepIndexOf(content);
    if (index != null) {
      for (var i = 0; i < segments.length; i++) {
        final segment = segments[i];
        final MessageContent? replacement;
        if (segment is WorkRunContent &&
            index >= segment.from &&
            index <= segment.to) {
          replacement = absorbStep(segment, content);
        } else if (stepIndexOf(segment) == index) {
          replacement = content;
        } else {
          replacement = null;
        }
        if (replacement == null) continue;
        segments[i] = replacement;
        if (blockId != null) _byBlockId[blockId] = replacement;
        return;
      }
    }
    if (blockId != null) {
      final previous = _byBlockId[blockId];
      _byBlockId[blockId] = content;
      if (previous != null) {
        final at = segments.indexWhere((s) => identical(s, previous));
        if (at >= 0) {
          segments[at] = content;
          return;
        }
      }
    }
    final last = segments.isNotEmpty ? segments.last : null;
    if (beforeText && last is TextContent) {
      segments.insert(segments.length - 1, content);
    } else {
      segments.add(content);
    }
  }

  /// The turn as it reads while it streams: [segments] as they arrived. The
  /// last text run carries the streaming flag (so `Message.isStreaming` stays
  /// true); with no text yet an empty streaming run keeps the activity cue
  /// alive. A thought that is the last segment is the one the agent is still
  /// writing ([ThinkingContent.isStreaming]) — a thought carries no status of
  /// its own, so the turn's state is what says so.
  List<MessageContent> streamingContents() {
    final lastText = segments.lastIndexWhere((s) => s is TextContent);
    final lastIndex = segments.length - 1;
    return [
      for (var i = 0; i < segments.length; i++)
        switch (segments[i]) {
          final TextContent text when i == lastText =>
            TextContent(text.text, isStreaming: true),
          final ThinkingContent thought when i == lastIndex => ThinkingContent(
              thought.text,
              isStreaming: true,
              index: thought.index,
              textChars: thought.textChars,
            ),
          final segment => segment,
        },
      if (lastText == -1) const TextContent('', isStreaming: true),
    ];
  }

  /// The turn as it is stored once it ends — the shape a page serves it in:
  /// the steps (thoughts included) the live view held one by one folded into
  /// runs ([foldWorkRuns]). The text runs concatenate to the same answer the
  /// history reports, so a later re-sync reconciles without reordering it.
  List<MessageContent> settledContents() => foldWorkRuns(segments);
}
