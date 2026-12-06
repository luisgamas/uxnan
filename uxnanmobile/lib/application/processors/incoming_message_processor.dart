import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/enums/git_action_phase_status.dart';
import 'package:uxnan/domain/value_objects/message_content.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';
import 'package:uxnan/domain/value_objects/relay_endpoint.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/thread_queue_state.dart';

/// Classifies inbound bridge notifications into [DomainEvent]s (spec 02a
/// §5.2.5).
///
/// The `SessionCoordinator` already decrypts envelopes and routes responses to
/// their callers; this processor turns the remaining inbound notifications
/// (`stream/*`) into typed domain events the managers can apply.
class IncomingMessageProcessor {
  /// Creates an [IncomingMessageProcessor].
  const IncomingMessageProcessor();

  /// Maps a single [message] to a [DomainEvent].
  DomainEvent classify(RpcMessage message) {
    final method = message.method ?? '';
    final params = message.params ?? const <String, dynamic>{};
    final turnId = params['turnId'] as String? ?? '';
    final threadId = params['threadId'] as String?;

    return switch (method) {
      'stream/turn/started' =>
        TurnStartedEvent(turnId: turnId, threadId: threadId),
      'stream/message/delta' => MessageDeltaEvent(
          turnId: turnId,
          threadId: threadId,
          delta: params['delta'] is String ? params['delta'] as String : '',
        ),
      'stream/thinking/delta' => ThinkingDeltaEvent(
          turnId: turnId,
          threadId: threadId,
          delta: params['delta'] is String ? params['delta'] as String : '',
        ),
      'stream/content/block' => _contentBlock(
          turnId,
          threadId,
          params['content'],
          beforeText: params['beforeText'] == true,
          index: params['index'],
        ),
      'stream/turn/completed' => TurnCompletedEvent(
          turnId: turnId,
          threadId: threadId,
          text: params['text'] is String ? params['text'] as String : null,
          tokens: _usageInt(params['usage'], 'tokens'),
          contextWindow: _usageInt(params['usage'], 'contextWindow'),
          continuedIn: _nonEmptyString(params['continuedIn']),
        ),
      'stream/turn/error' => TurnErrorEvent(
          turnId: turnId,
          threadId: threadId,
          // The contract nests the reason under `error` (`TurnErrorParams`:
          // `error: { code, message }`); tolerate a flat `message` too.
          message: params['error'] is Map
              ? (params['error'] as Map)['message'] as String?
              : params['message'] as String?,
          usageLimit: params['usageLimit'] is Map
              ? params['usageLimit'] as Map<dynamic, dynamic>
              : null,
        ),
      'stream/turn/updated' => TurnUpdatedEvent(
          turnId: turnId,
          threadId: threadId,
          state: params,
        ),
      'stream/turn/aborted' =>
        TurnAbortedEvent(turnId: turnId, threadId: threadId),
      'stream/turn/cancelled' =>
        TurnCancelledEvent(turnId: turnId, threadId: threadId),
      'stream/queue/updated' => QueueUpdatedEvent(
          threadId: threadId,
          queuedTurnIds: _stringList(params['queuedTurnIds']),
          paused: params['paused'] == true,
          pausedReason: params['paused'] == true
              ? QueuePausedReason.fromWire(params['pausedReason'])
              : null,
          deliveringTurnId: params['deliveringTurnId'] is String
              ? params['deliveringTurnId'] as String
              : null,
        ),
      'stream/thread/updated' => _threadUpdated(params['thread']),
      'stream/thread/deleted' => ThreadDeletedEvent(
          threadId: threadId,
          rev: params['rev'] is int ? params['rev'] as int : null,
        ),
      'stream/project/updated' => params['project'] is Map
          ? ProjectUpdatedEvent(
              project: (params['project'] as Map).cast<String, dynamic>(),
            )
          : const UnknownDomainEvent(method: 'stream/project/updated'),
      'stream/project/removed' => params['projectId'] is String
          ? ProjectRemovedEvent(
              projectId: params['projectId'] as String,
              rev: params['rev'] is int ? params['rev'] as int : null,
            )
          : const UnknownDomainEvent(method: 'stream/project/removed'),
      'stream/settings/updated' => _settingsUpdated(
          params['settings'],
          params['rev'] is int ? params['rev'] as int : null,
        ),
      'stream/presence/updated' => PresenceUpdatedEvent(
          clients: params['clients'] is List
              ? params['clients'] as List<Object?>
              : const [],
        ),
      'stream/agents/updated' => const AgentsUpdatedEvent(),
      'stream/bridge/updated' => BridgeUpdatedEvent(update: params['update']),
      'stream/relay/updated' => RelayUpdatedEvent(status: params['status']),
      'stream/share/changed' => ShareChangedEvent(list: params),
      'stream/agent/held' =>
        params['agentId'] is String && params['sessionId'] is String
            ? AgentSessionHeldEvent(
                agentId: params['agentId'] as String,
                sessionId: params['sessionId'] as String,
                hold: params['hold'],
              )
            : const UnknownDomainEvent(method: 'stream/agent/held'),
      'stream/devices/updated' => DevicesUpdatedEvent(
          devices: params['devices'] is List
              ? params['devices'] as List<Object?>
              : const [],
        ),
      'stream/history/changed' => threadId is String && threadId.isNotEmpty
          ? HistoryChangedEvent(
              threadId: threadId,
              rev: params['rev'] is int ? params['rev'] as int : null,
            )
          : const UnknownDomainEvent(method: 'stream/history/changed'),
      'stream/turn/created' => _turnCreated(
          params['turn'],
          threadId,
          params['clientTurnId'],
        ),
      'stream/approval/resolved' => ApprovalResolvedEvent(
          approvalId: params['approvalId'] is String
              ? params['approvalId'] as String
              : '',
          decision: params['decision'] is String
              ? params['decision'] as String
              : 'reject',
          withdrawn: params['withdrawn'] == true,
          threadId: threadId,
        ),
      'stream/question/resolved' => QuestionResolvedEvent(
          questionId: params['questionId'] is String
              ? params['questionId'] as String
              : '',
          answers: _answers(params['answers']),
          skipped: params['skipped'] == true,
          withdrawn: params['withdrawn'] == true,
          threadId: threadId,
        ),
      'stream/model/resolved' => ModelResolvedEvent(
          model: params['model'] is String ? params['model'] as String : '',
          turnId: turnId,
          threadId: threadId,
        ),
      'stream/git/progress' => GitProgressEvent(
          phase: params['phase'] as String? ?? '',
          status: _phaseStatus(params['status'] as String?),
          threadId: threadId,
        ),
      _ => UnknownDomainEvent(
          method: method,
          params: message.params,
        ),
    };
  }

  /// Decodes a `stream/content/block` payload into a [ContentBlockEvent], or an
  /// [UnknownDomainEvent] when the content isn't a decodable block.
  /// [beforeText] marks a block from a parallel/background activity that must
  /// be ordered before the open text run (see [ContentBlockEvent.beforeText]).
  /// [index] is where the bridge stored it; a step's preview carries the same
  /// index, which is what is kept.
  DomainEvent _contentBlock(
    String turnId,
    String? threadId,
    Object? content, {
    bool beforeText = false,
    Object? index,
  }) {
    if (content is Map) {
      // An approval or a question is one request whatever copy of it arrives,
      // so one stored before requests carried a `blockId` is keyed by its own
      // id: a second copy replaces the first instead of showing a second card.
      final blockId = content['blockId'] ??
          switch (content['type']) {
            'approval' => content['approvalId'],
            'question' => content['questionId'],
            _ => null,
          };
      return ContentBlockEvent(
        turnId: turnId,
        threadId: threadId,
        content: MessageContent.fromJson({
          ...content.cast<String, dynamic>(),
          // A step's preview carries its index already; the notification's
          // own is the same address, kept on a step that lacks it.
          if (index is int &&
              index >= 0 &&
              content['index'] == null &&
              const {'command_execution', 'diff', 'tool'}
                  .contains(content['type']))
            'index': index,
        }),
        beforeText: beforeText,
        blockId: blockId is String && blockId.isNotEmpty ? blockId : null,
        index: index is int && index >= 0 ? index : null,
      );
    }
    return const UnknownDomainEvent(method: 'stream/content/block');
  }

  /// Decodes `stream/settings/updated` (the whole `BridgeSettings`).
  DomainEvent _settingsUpdated(Object? settings, int? rev) {
    final (carriesRelay, relay) = relayOfSettings(settings);
    return SettingsUpdatedEvent(
      home: switch (settings) {
        {'home': final String home} => home,
        _ => null,
      },
      name: switch (settings) {
        {'name': final String name} => name,
        _ => null,
      },
      rev: rev,
      carriesRelay: carriesRelay,
      relay: relay,
      hosts: hostsOfSettings(settings),
      preferences: PcPreferences.fromSettings(settings),
    );
  }

  /// Reads `BridgeSettings.relay` from a wire [settings] object: whether it
  /// says anything about the relay, and the relay (`null`: none). An absent
  /// or malformed field says nothing, so it never clears a relay the phone
  /// already knows.
  static (bool, RelayEndpoint?) relayOfSettings(Object? settings) {
    if (settings is! Map || !settings.containsKey('relay')) {
      return (false, null);
    }
    final raw = settings['relay'];
    if (raw == null) return (true, null);
    final relay = RelayEndpoint.fromJson(raw);
    return relay == null ? (false, null) : (true, relay);
  }

  /// Reads `BridgeSettings.hosts` from a wire [settings] object: where the PC
  /// listens for a direct connection right now, or `null` when the settings
  /// say nothing about it.
  ///
  /// Absent says nothing — a bridge older than the field — and so does a
  /// malformed value (not a list, or a non-empty list without one usable
  /// `host:port`), so the addresses the phone already knows stand. A present,
  /// EMPTY list is an answer: the PC listens for no direct connection (its
  /// LAN server is off). Entries are trimmed, unusable ones dropped and
  /// duplicates folded, in the bridge's order.
  static List<String>? hostsOfSettings(Object? settings) {
    if (settings is! Map || !settings.containsKey('hosts')) return null;
    final raw = settings['hosts'];
    if (raw is! List) return null;
    if (raw.isEmpty) return const [];
    final hosts = <String>{
      for (final entry in raw.take(_maxHosts))
        if (entry is String && isHostPort(entry.trim())) entry.trim(),
    };
    return hosts.isEmpty ? null : List.unmodifiable(hosts);
  }

  /// More direct addresses than any PC has; a longer list is cut here.
  static const int _maxHosts = 32;

  /// Whether [value] is a bare `host:port` — an IPv4 or DNS name, or a
  /// bracketed IPv6, then a port in 1–65535 — the shape the bridge publishes
  /// (`bridge/src/transport/local-hosts.ts`) and the selector dials.
  static bool isHostPort(String value) {
    if (value.isEmpty || value.length > 255) return false;
    final match = _hostPort.firstMatch(value);
    if (match == null) return false;
    final port = int.parse(match.group(2)!);
    return port >= 1 && port <= 65535;
  }

  static final RegExp _hostPort = RegExp(
    r'^(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?):(\d{1,5})$',
  );

  /// Decodes `stream/thread/updated`; a payload without a usable thread (no
  /// string `id`) is dropped rather than upserted half-formed.
  DomainEvent _threadUpdated(Object? thread) {
    if (thread is Map && thread['id'] is String) {
      final json = thread.cast<String, dynamic>();
      return ThreadUpdatedEvent(thread: json, threadId: json['id'] as String);
    }
    return const UnknownDomainEvent(method: 'stream/thread/updated');
  }

  /// Decodes `stream/turn/created`; a turn without a string `id` is dropped.
  DomainEvent _turnCreated(
    Object? turn,
    String? threadId,
    Object? clientTurnId,
  ) {
    if (turn is Map && turn['id'] is String) {
      return TurnCreatedEvent(
        turn: turn.cast<String, dynamic>(),
        clientTurnId: clientTurnId is String ? clientTurnId : null,
        threadId: threadId,
      );
    }
    return const UnknownDomainEvent(method: 'stream/turn/created');
  }

  /// Reads the per-question chosen labels, dropping anything malformed.
  static List<List<String>> _answers(Object? value) {
    if (value is! List) return const [];
    return [
      for (final entry in value) _stringList(entry),
    ];
  }

  /// Maps a stream of inbound [source] messages to a stream of domain events.
  Stream<DomainEvent> bind(Stream<RpcMessage> source) => source.map(classify);

  /// Reads a list-of-strings field, tolerating a malformed payload (a garbled
  /// queue notification degrades to "the queue is empty", never to a crash).
  static List<String> _stringList(Object? value) {
    if (value is! List) return const [];
    return [
      for (final entry in value)
        if (entry is String) entry,
    ];
  }

  /// Reads an int field from the `usage` map of a turn-completed notification.
  static int? _usageInt(Object? usage, String key) {
    if (usage is! Map) return null;
    final value = usage[key];
    return value is int ? value : (value is num ? value.toInt() : null);
  }

  /// A wire id field, or null when it is absent, empty or not a string.
  static String? _nonEmptyString(Object? value) =>
      value is String && value.isNotEmpty ? value : null;

  static GitActionPhaseStatus _phaseStatus(String? name) {
    for (final value in GitActionPhaseStatus.values) {
      if (value.name == name) return value;
    }
    return GitActionPhaseStatus.running;
  }
}
