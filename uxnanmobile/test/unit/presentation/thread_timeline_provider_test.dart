import 'dart:async';

import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/managers/thread_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/turn_timeline_snapshot.dart';
import 'package:uxnan/infrastructure/repositories/drift_message_repository.dart';
import 'package:uxnan/infrastructure/repositories/drift_thread_repository.dart';
import 'package:uxnan/infrastructure/storage/local_database.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';

/// A conversation reads its OWN timeline, never "whatever is in front".
///
/// The thread manager shows one conversation. A conversation left underneath
/// another — a notification's, a fork — used to render the other's messages
/// under its own title once you went back to it.
void main() {
  ThreadManager manager() {
    final db = UxnanDatabase.forTesting(NativeDatabase.memory());
    final m = ThreadManager(
      threadRepository: DriftThreadRepository(db),
      messageRepository: DriftMessageRepository(db),
      domainEvents: const Stream<DomainEvent>.empty(),
      sendRequest: (method, [params]) async => RpcMessage.response(
        id: '1',
        result: const <String, dynamic>{'turns': <Object?>[]},
      ),
    );
    addTearDown(() async {
      await m.dispose();
      await db.close();
    });
    return m;
  }

  ProviderContainer containerShowing(String threadId, {ThreadManager? using}) {
    final c = ProviderContainer(
      overrides: [
        threadManagerProvider.overrideWithValue(using ?? manager()),
        activeTimelineProvider.overrideWith(
          (ref) => Stream.value(TurnTimelineSnapshot(threadId: threadId)),
        ),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  test('the conversation in front gets its timeline', () async {
    final c = containerShowing('b')
      ..listen(threadTimelineProvider('b'), (_, __) {});
    await Future<void>.delayed(Duration.zero);
    expect(c.read(threadTimelineProvider('b')).value?.threadId, 'b');
  });

  test('any other conversation waits instead of showing it', () async {
    final c = containerShowing('b')
      ..listen(threadTimelineProvider('a'), (_, __) {});
    await Future<void>.delayed(Duration.zero);
    final timeline = c.read(threadTimelineProvider('a'));
    expect(timeline.isLoading, isTrue);
    expect(timeline.value, isNull);
    expect(c.read(railAnchorsProvider('a')).tickForId, isEmpty);
  });

  test(
      'a conversation just opened gets its timeline at once, before the '
      'stream delivers it', () async {
    final m = manager();
    // The stream still carries the conversation shown before ('b'); the
    // manager has already opened 'a' — the first frame of 'a' is built now.
    final c = containerShowing('b', using: m);
    await Future<void>.delayed(Duration.zero);
    unawaited(m.selectThread('a'));
    final timeline = c.read(threadTimelineProvider('a'));
    expect(timeline.hasValue, isTrue);
    expect(timeline.value?.threadId, 'a');
  });
}
