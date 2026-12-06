import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/managers/turn_outcome_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';

void main() {
  late StreamController<DomainEvent> events;
  late List<(String, Map<String, dynamic>?)> requests;
  late Map<String, RpcMessage> answers;
  late TurnOutcomeManager manager;
  final now = DateTime(2026, 12, 5, 12);

  setUp(() {
    events = StreamController<DomainEvent>.broadcast();
    requests = [];
    answers = {};
    manager = TurnOutcomeManager(
      sendRequest: (method, [params]) async {
        requests.add((method, params));
        return answers[method] ??
            RpcMessage.response(id: '1', result: const {});
      },
      domainEvents: events.stream,
      now: () => now,
    );
  });

  tearDown(() async {
    await manager.dispose();
    await events.close();
  });

  const changes = {
    'fileCount': 1,
    'additions': 2,
    'deletions': 0,
    'files': [
      {'path': 'a.ts', 'status': 'modified', 'additions': 2, 'deletions': 0},
    ],
  };

  test('adopts the changes and limit a page of turns carries', () {
    manager.adoptTurn({
      'id': 't1',
      'changes': changes,
      'usageLimit': {'agentId': 'codex', 'resetsInMs': 1000},
    });
    final outcome = manager.outcomeOf('t1');
    expect(outcome?.changes?.fileCount, 1);
    expect(outcome?.usageLimit?.resetsAt, now.add(const Duration(seconds: 1)));
    // A turn without either is not kept.
    manager.adoptTurn({'id': 't2'});
    expect(manager.outcomeOf('t2'), isNull);
  });

  test('takes a turn update whole: an absent field clears it', () async {
    manager.adoptTurn({'id': 't1', 'changes': changes});
    events.add(
      const TurnUpdatedEvent(
        turnId: 't1',
        state: {
          'turnId': 't1',
          'changes': {...changes, 'undone': true},
        },
      ),
    );
    await pumpEventQueue();
    expect(manager.outcomeOf('t1')?.changes?.undone, isTrue);
    events.add(const TurnUpdatedEvent(turnId: 't1', state: {'turnId': 't1'}));
    await pumpEventQueue();
    expect(manager.outcomeOf('t1'), isNull);
  });

  test('a turn error with a limit puts it on the turn', () async {
    events.add(
      const TurnErrorEvent(
        turnId: 't1',
        message: 'limit',
        usageLimit: {'agentId': 'claude-code'},
      ),
    );
    await pumpEventQueue();
    expect(manager.outcomeOf('t1')?.usageLimit?.agentId, 'claude-code');
  });

  test('undo answers the conflicts, and adopts the undone changes', () async {
    manager.adoptTurn({'id': 't1', 'changes': changes});
    answers['turn/undoChanges'] = RpcMessage.response(
      id: '1',
      result: const {
        'undone': true,
        'conflicts': <String>[],
        'changes': {...changes, 'undone': true},
      },
    );
    expect(await manager.undo('th', 't1'), isEmpty);
    expect(requests.last.$1, 'turn/undoChanges');
    expect(requests.last.$2, {'threadId': 'th', 'turnId': 't1'});
    expect(manager.outcomeOf('t1')?.changes?.undone, isTrue);

    answers['turn/undoChanges'] = RpcMessage.response(
      id: '1',
      result: const {
        'undone': false,
        'conflicts': ['a.ts'],
      },
    );
    expect(await manager.undo('th', 't1'), ['a.ts']);
  });

  test('scheduling and cancelling a continuation follow the bridge', () async {
    manager.adoptTurn({
      'id': 't1',
      'usageLimit': {'agentId': 'codex', 'resetsInMs': 1000},
    });
    answers['turn/scheduleContinue'] = RpcMessage.response(
      id: '1',
      result: const {
        'usageLimit': {
          'agentId': 'codex',
          'resetsInMs': 1000,
          'continueInMs': 61000,
        },
      },
    );
    await manager.scheduleContinue('th', 't1');
    expect(
      manager.outcomeOf('t1')?.usageLimit?.continueAt,
      now.add(const Duration(seconds: 61)),
    );
  });

  test("a refused request throws the bridge's words", () async {
    answers['turn/changes'] = RpcMessage.response(
      id: '1',
      error:
          const RpcError(code: -32008, message: 'this turn changed no files'),
    );
    expect(
      () => manager.changes('th', 't1'),
      throwsA(
        isA<TurnOutcomeException>().having(
          (e) => e.message,
          'message',
          'this turn changed no files',
        ),
      ),
    );
  });
}
