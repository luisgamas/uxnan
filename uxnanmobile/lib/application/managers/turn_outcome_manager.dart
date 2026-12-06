import 'dart:async';

import 'package:rxdart/rxdart.dart';
import 'package:uxnan/application/managers/thread_manager.dart' show RpcSend;
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/value_objects/turn_outcome.dart';

/// A request about a turn's changes or limit the bridge refused.
class TurnOutcomeException implements Exception {
  /// Creates a [TurnOutcomeException].
  const TurnOutcomeException(this.message);

  /// The bridge's words.
  final String message;

  @override
  String toString() => message;
}

/// What the bridge measured about each ended turn — the files it changed
/// (`Turn.changes`) and the usage limit it ended on (`Turn.usageLimit`) —
/// and the actions on them: the turn's diff (`turn/changes`), undoing it
/// (`turn/undoChanges`), and continuing after the limit resets
/// (`turn/scheduleContinue`, `turn/cancelContinue`). Architecture/02a §5.8.7
/// and §5.8.14.
///
/// The bridge owns all of it; this is a replica kept in memory, fed by every
/// page of turns the phone reads ([adoptTurn], from `ThreadManager`) and by
/// `stream/turn/updated` / `stream/turn/error`, which carry the whole state.
/// Nothing is stored on the phone: a conversation opened again reads its turns
/// again, and with them this state — whatever happened meanwhile.
class TurnOutcomeManager {
  /// Creates a [TurnOutcomeManager] and starts following [domainEvents].
  TurnOutcomeManager({
    required RpcSend sendRequest,
    required Stream<DomainEvent> domainEvents,
    DateTime Function()? now,
  })  : _sendRequest = sendRequest,
        _now = now ?? DateTime.now {
    _eventsSub = domainEvents.listen(_onEvent);
  }

  final RpcSend _sendRequest;
  final DateTime Function() _now;
  late final StreamSubscription<DomainEvent> _eventsSub;

  final BehaviorSubject<Map<String, TurnOutcome>> _outcomes =
      BehaviorSubject.seeded(const {});

  /// Every known turn's outcome, by turn id (turns with none are absent).
  Stream<Map<String, TurnOutcome>> get outcomesStream => _outcomes.stream;

  /// The outcome of [turnId], when it has one.
  TurnOutcome? outcomeOf(String turnId) => _outcomes.value[turnId];

  /// Adopts a turn as a page serves it (`turn/list`, `turn/read`).
  void adoptTurn(Map<dynamic, dynamic> turn) {
    final id = turn['id'];
    if (id is! String || id.isEmpty) return;
    _set(id, TurnOutcome.fromJson(turn, _now()));
  }

  void _onEvent(DomainEvent event) {
    switch (event) {
      case TurnUpdatedEvent(:final turnId, :final state):
        _set(turnId, TurnOutcome.fromJson(state, _now()));
      case TurnErrorEvent(:final turnId, :final usageLimit?):
        final limit = TurnUsageLimit.fromJson(usageLimit, _now());
        if (limit == null) return;
        _set(
          turnId,
          TurnOutcome(changes: outcomeOf(turnId)?.changes, usageLimit: limit),
        );
      default:
        break;
    }
  }

  void _set(String turnId, TurnOutcome outcome) {
    final current = _outcomes.value;
    if (current[turnId] == outcome) return;
    if (outcome.isEmpty && !current.containsKey(turnId)) return;
    final next = Map<String, TurnOutcome>.of(current);
    if (outcome.isEmpty) {
      next.remove(turnId);
    } else {
      next[turnId] = outcome;
    }
    _outcomes.add(next);
  }

  /// The whole diff of what [turnId] changed (`turn/changes`).
  Future<TurnChangesDiff> changes(String threadId, String turnId) async {
    final result = await _ask('turn/changes', threadId, turnId);
    return TurnChangesDiff.fromJson(result);
  }

  /// Puts back what [turnId] changed (`turn/undoChanges`). Resolves with the
  /// files that changed since the turn ended — empty when it was undone; with
  /// any, nothing was touched.
  Future<List<String>> undo(String threadId, String turnId) async {
    final result = await _ask('turn/undoChanges', threadId, turnId);
    final conflicts = result['conflicts'];
    final changes = TurnChanges.fromJson(result['changes']);
    if (changes != null) {
      _set(
        turnId,
        TurnOutcome(
          changes: changes,
          usageLimit: outcomeOf(turnId)?.usageLimit,
        ),
      );
    }
    return [
      if (conflicts is List)
        for (final path in conflicts)
          if (path is String) path,
    ];
  }

  /// Has the bridge continue the conversation once [turnId]'s limit resets.
  Future<void> scheduleContinue(String threadId, String turnId) =>
      _limit('turn/scheduleContinue', threadId, turnId);

  /// Takes back a continuation [scheduleContinue] set.
  Future<void> cancelContinue(String threadId, String turnId) =>
      _limit('turn/cancelContinue', threadId, turnId);

  Future<void> _limit(String method, String threadId, String turnId) async {
    final result = await _ask(method, threadId, turnId);
    final limit = TurnUsageLimit.fromJson(result['usageLimit'], _now());
    if (limit == null) return;
    _set(
      turnId,
      TurnOutcome(changes: outcomeOf(turnId)?.changes, usageLimit: limit),
    );
  }

  Future<Map<dynamic, dynamic>> _ask(
    String method,
    String threadId,
    String turnId,
  ) async {
    final response =
        await _sendRequest(method, {'threadId': threadId, 'turnId': turnId});
    final error = response.error;
    if (error != null) throw TurnOutcomeException(error.message);
    final result = response.result;
    return result is Map ? result : const {};
  }

  /// Stops following events.
  Future<void> dispose() async {
    await _eventsSub.cancel();
    await _outcomes.close();
  }
}
