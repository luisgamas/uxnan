import 'dart:async';

import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/managers/thread_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/entities/message.dart';
import 'package:uxnan/domain/enums/message_delivery_state.dart';
import 'package:uxnan/domain/enums/message_role.dart';
import 'package:uxnan/domain/value_objects/message_content.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/infrastructure/repositories/drift_message_repository.dart';
import 'package:uxnan/infrastructure/repositories/drift_thread_repository.dart';
import 'package:uxnan/infrastructure/storage/local_database.dart';

/// Opening a conversation: what the timeline holds the instant it is opened,
/// before the store or the bridge has answered — and what the phone reads
/// ahead so that instant already shows the conversation.
Message _msg(String id, int order, {String threadId = 'th1'}) => Message(
      id: id,
      threadId: threadId,
      turnId: 't$order',
      role: order.isEven ? MessageRole.user : MessageRole.assistant,
      contents: [TextContent('message $id')],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: order,
      createdAt: DateTime.fromMillisecondsSinceEpoch(1000 + order),
    );

Future<void> _settle() =>
    Future<void>.delayed(const Duration(milliseconds: 60));

void main() {
  late UxnanDatabase db;
  late DriftMessageRepository messages;
  late StreamController<DomainEvent> events;
  late ThreadManager manager;

  /// `turn/list` answers once this completes (null: at once, empty page).
  Completer<void>? turnListGate;

  /// Every `getMessages` the store was asked, by thread.
  late List<String> reads;

  setUp(() {
    db = UxnanDatabase.forTesting(NativeDatabase.memory());
    messages = DriftMessageRepository(db);
    events = StreamController<DomainEvent>.broadcast();
    turnListGate = null;
    reads = [];
    manager = ThreadManager(
      threadRepository: DriftThreadRepository(db),
      messageRepository: _CountingRepository(db, reads),
      domainEvents: events.stream,
      sendRequest: (method, [params]) async {
        if (method == 'turn/list') await turnListGate?.future;
        return RpcMessage.response(
          id: '1',
          result: method == 'turn/list'
              ? <String, dynamic>{'turns': <Object?>[], 'total': 0}
              : <String, dynamic>{},
        );
      },
    );
  });

  tearDown(() async {
    turnListGate?.complete();
    await manager.dispose();
    await events.close();
    await db.close();
  });

  Future<void> seed(String id, {required DateTime activity}) =>
      manager.applyReplicaThreads(
        deviceId: 'pc-1',
        threads: [
          {
            'id': id,
            'title': id,
            'agentId': 'codex',
            'status': 'active',
            'updatedAt': activity.millisecondsSinceEpoch,
          },
        ],
        removedIds: const [],
        reset: false,
      );

  group('the instant a conversation opens', () {
    test('one shown before is drawn from memory, synchronously', () async {
      await messages.saveMessages([_msg('a', 0), _msg('b', 1)]);
      await manager.selectThread('th1');
      await _settle();
      await manager.selectThread('other');
      await _settle();

      // No await between opening it and reading the timeline: the first
      // frame of the screen is built in between.
      unawaited(manager.selectThread('th1'));
      expect(manager.timeline.threadId, 'th1');
      expect(manager.timeline.messages.map((m) => m.id), ['a', 'b']);
      expect(manager.timeline.reading, isFalse);
    });

    test('one never read is "being read", not empty, until the bridge answers',
        () async {
      turnListGate = Completer<void>();
      unawaited(manager.selectThread('th1'));
      expect(manager.timeline.threadId, 'th1');
      expect(manager.timeline.messages, isEmpty);
      expect(manager.timeline.reading, isTrue);

      // The store answered (nothing stored) — still being read.
      await _settle();
      expect(manager.timeline.reading, isTrue);

      // The bridge answered: an empty conversation is empty now.
      turnListGate!.complete();
      turnListGate = null;
      await _settle();
      expect(manager.timeline.reading, isFalse);
      expect(manager.timeline.messages, isEmpty);
    });

    test('a page the bridge stored is in the timeline when reading ends',
        () async {
      // What the page saved reaches the timeline before "reading" ends, so
      // there is never a frame that says the conversation is empty.
      turnListGate = Completer<void>();
      unawaited(manager.selectThread('th1'));
      await _settle();
      await messages.saveMessages([_msg('a', 0), _msg('b', 1)]);
      final states = <(bool, int)>[];
      final sub = manager.timelineStream.listen(
        (s) => states.add((s.reading, s.messages.length)),
      );
      turnListGate!.complete();
      turnListGate = null;
      await _settle();
      await sub.cancel();
      expect(states, isNot(contains((false, 0))));
      expect(manager.timeline.messages, hasLength(2));
    });

    test('a failed read ends "reading" too', () async {
      final failing = ThreadManager(
        threadRepository: DriftThreadRepository(db),
        messageRepository: messages,
        domainEvents: events.stream,
        sendRequest: (method, [params]) async => throw StateError('offline'),
      );
      addTearDown(failing.dispose);
      await failing.selectThread('th1');
      await _settle();
      expect(failing.timeline.reading, isFalse);
    });
  });

  group('warmRecentWindows', () {
    test(
        "reads ahead the newest window of the PC's most recently active "
        'conversations, and opening one draws it at once', () async {
      final now = DateTime(2026, 12, 7);
      for (var i = 0; i < 8; i++) {
        await seed('c$i', activity: now.subtract(Duration(hours: i)));
        await messages.saveMessages([
          for (var k = 0; k < 20; k++) _msg('c$i-$k', k, threadId: 'c$i'),
        ]);
      }
      await manager.warmRecentWindows('pc-1');
      await _settle();
      // The six most recent are in memory; the two oldest are left alone.
      for (var i = 7; i >= 0; i--) {
        unawaited(manager.selectThread('c$i'));
        expect(manager.timeline.messages.isNotEmpty, i < 6, reason: 'c$i');
      }

      unawaited(manager.selectThread('c3'));
      final shown = manager.timeline.messages.map((m) => m.id).toList();
      // The opening window: its newest twelve messages, one more held back
      // to say there is more above.
      expect(shown, [for (var k = 8; k < 20; k++) 'c3-$k']);
      expect(manager.timeline.hasMore, isTrue);
    });

    test('a conversation that has not moved since is not read again', () async {
      final now = DateTime(2026, 12, 7);
      await seed('c0', activity: now);
      await messages.saveMessages([_msg('x', 0, threadId: 'c0')]);
      await _settle();
      await manager.warmRecentWindows('pc-1');
      reads.clear();
      await manager.warmRecentWindows('pc-1');
      expect(reads, isEmpty);

      // It moved: the sync that says so reads it again.
      await seed('c0', activity: now.add(const Duration(minutes: 1)));
      await _settle();
      expect(reads, ['c0']);
    });

    test('a sync of the PC warms its list by itself', () async {
      await messages.saveMessages([_msg('x', 0, threadId: 'c0')]);
      await seed('c0', activity: DateTime(2026, 12, 7));
      await _settle();
      expect(reads, contains('c0'));
      unawaited(manager.selectThread('c0'));
      expect(manager.timeline.messages.single.id, 'x');
    });

    test('a conversation with nothing stored is not kept', () async {
      await seed('c0', activity: DateTime(2026, 12, 7));
      await _settle();
      await messages.saveMessages([_msg('x', 0, threadId: 'c0')]);
      reads.clear();
      // Read again although it has not moved: there was nothing to keep.
      await manager.warmRecentWindows('pc-1');
      expect(reads, ['c0']);
    });

    test('keeps at most eight conversations in memory', () async {
      for (var i = 0; i < 10; i++) {
        await messages.saveMessages([_msg('m$i', 0, threadId: 'k$i')]);
        await manager.selectThread('k$i');
        await _settle();
      }
      await manager.selectThread('none');
      await _settle();
      // The two opened first were let go; the last eight are kept.
      unawaited(manager.selectThread('k0'));
      expect(manager.timeline.messages, isEmpty);
      unawaited(manager.selectThread('k9'));
      expect(manager.timeline.messages.single.id, 'm9');
    });
  });

  test('the live set of a sync settles whether each of its threads is busy',
      () async {
    await seed('th1', activity: DateTime(2026, 12, 7));
    await seed('th2', activity: DateTime(2026, 12, 7));
    expect(manager.isTurnStateKnown('th1'), isFalse);
    await manager.applyReplicaThreads(
      deviceId: 'pc-1',
      threads: const [],
      removedIds: const [],
      reset: false,
      live: const [
        {'threadId': 'th2', 'activeTurnId': 'tu1'},
      ],
    );
    // Neither needs a `turn/list` any more to know: th1 is idle, th2 busy.
    expect(manager.isTurnStateKnown('th1'), isTrue);
    expect(manager.isTurnStateKnown('th2'), isTrue);
  });
}

/// The real store, recording which threads a window was read for.
class _CountingRepository extends DriftMessageRepository {
  _CountingRepository(super.db, this._reads);

  final List<String> _reads;

  @override
  Future<List<Message>> getMessages(
    String threadId, {
    int? limit,
    String? beforeId,
    Set<MessageDeliveryState>? states,
  }) {
    if (states == null) _reads.add(threadId);
    return super.getMessages(
      threadId,
      limit: limit,
      beforeId: beforeId,
      states: states,
    );
  }
}
