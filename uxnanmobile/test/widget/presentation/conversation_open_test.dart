import 'dart:async';
import 'dart:typed_data';

import 'package:drift/native.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/application/managers/thread_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/entities/message.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/message_delivery_state.dart';
import 'package:uxnan/domain/enums/message_role.dart';
import 'package:uxnan/domain/enums/thread_status.dart';
import 'package:uxnan/domain/enums/thread_sync_state.dart';
import 'package:uxnan/domain/value_objects/message_content.dart';
import 'package:uxnan/domain/value_objects/provider_usage.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/infrastructure/repositories/drift_message_repository.dart';
import 'package:uxnan/infrastructure/repositories/drift_thread_repository.dart';
import 'package:uxnan/infrastructure/storage/local_database.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/providers/infrastructure_providers.dart';
import 'package:uxnan/presentation/screens/conversation/conversation_screen.dart';
import 'package:uxnan/presentation/screens/conversation/messages/message_bubble.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/message_scroll_rail.dart';

/// Opening a conversation: the frame drawn first already shows it — at its
/// newest message, never at the top, never as an empty conversation.
void main() {
  const threadId = 'th1';

  Message message(int order) => Message(
        id: 'm$order',
        threadId: threadId,
        turnId: 't${order ~/ 2}',
        role: order.isEven ? MessageRole.user : MessageRole.assistant,
        contents: [
          TextContent(
            order.isEven
                ? 'Question $order'
                : List.filled(30, 'An answer line for $order.').join('\n\n'),
          ),
        ],
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: order,
        createdAt: DateTime(2026, 12, 7),
      );

  /// Runs [future] to completion under the test's fake clock.
  Future<T> settle<T>(WidgetTester tester, Future<T> future) async {
    var done = false;
    late T value;
    unawaited(
      future.then((v) {
        value = v;
        done = true;
      }),
    );
    for (var i = 0; i < 200 && !done; i++) {
      await tester.pump(const Duration(milliseconds: 10));
    }
    expect(done, isTrue, reason: 'did not settle');
    return value;
  }

  Future<
      ({
        ThreadManager manager,
        UxnanDatabase db,
        Completer<void> bridge,
      })> setUpConversation(
    WidgetTester tester, {
    required int stored,
  }) async {
    SharedPreferences.setMockInitialValues({});
    final db = UxnanDatabase.forTesting(NativeDatabase.memory());
    final messages = DriftMessageRepository(db);
    final threads = DriftThreadRepository(db);
    final bridge = Completer<void>();
    final manager = ThreadManager(
      threadRepository: threads,
      messageRepository: messages,
      domainEvents: const Stream<DomainEvent>.empty(),
      sendRequest: (method, [params]) async {
        if (method == 'turn/list') await bridge.future;
        return RpcMessage.response(
          id: '1',
          result: method == 'turn/list'
              ? <String, dynamic>{'turns': <Object?>[], 'total': 0}
              : <String, dynamic>{},
        );
      },
    );
    await settle(
      tester,
      threads.saveThread(
        const Thread(
          id: threadId,
          title: 'Conversation',
          agentId: 'codex',
          syncState: ThreadSyncState.synced,
          status: ThreadStatus.active,
          deviceId: 'pc-1',
        ),
      ),
    );
    if (stored > 0) {
      await settle(
        tester,
        messages.saveMessages([for (var i = 0; i < stored; i++) message(i)]),
      );
    }
    return (manager: manager, db: db, bridge: bridge);
  }

  Widget app(ThreadManager manager, UxnanDatabase db) {
    final device = TrustedDevice(
      macDeviceId: 'pc-1',
      displayName: 'PC',
      macIdentityPublicKey: Uint8List(32),
      sessionId: 's',
      pairedAt: DateTime(2026),
    );
    return ProviderScope(
      overrides: [
        databaseProvider.overrideWithValue(db),
        threadManagerProvider.overrideWithValue(manager),
        connectedDeviceProvider.overrideWith((ref) => Stream.value(device)),
        authStatusProvider.overrideWith((ref, id) async => null),
        // The plan meter asks the PC; there is none behind this test.
        usageStatsProvider.overrideWith(_NoUsage.new),
      ],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        // The app keeps which conversation is in front alive for its whole
        // life; here the home screen does.
        home: Consumer(
          builder: (context, ref, _) {
            ref.watch(foregroundThreadProvider);
            return Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        const ConversationScreen(threadId: threadId),
                  ),
                ),
                child: const Text('open'),
              ),
            );
          },
        ),
      ),
    );
  }

  ScrollPosition timelinePosition(WidgetTester tester) => tester
      .state<ScrollableState>(
        find
            .descendant(
              of: find.byType(ConversationScreen),
              matching: find.byType(Scrollable),
            )
            .first,
      )
      .position;

  Future<void> tearDownConversation(
    WidgetTester tester,
    ThreadManager manager,
    UxnanDatabase db,
  ) async {
    // Leave the conversation first: it lets go of the foreground on the next
    // tick, which needs the providers still there.
    tester.state<NavigatorState>(find.byType(Navigator)).pop();
    await tester.pump(const Duration(seconds: 1));
    await tester.pump(const Duration(seconds: 1));
    // The screen let go of the foreground on the tick after it closed.
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
    unawaited(manager.dispose());
    unawaited(db.close());
    await tester.pump(const Duration(seconds: 1));
  }

  testWidgets(
      'a conversation shown before opens with its messages, at the newest, '
      'in the first frame', (tester) async {
    final setup = await setUpConversation(tester, stored: 20);
    final manager = setup.manager;
    // Shown before (or warmed by the list): its window is in memory.
    await settle(tester, manager.selectThread(threadId));
    await tester.pump(const Duration(milliseconds: 100));
    await settle(tester, manager.selectThread('another'));
    setup.bridge.complete();

    await tester.pumpWidget(app(manager, setup.db));
    await tester.tap(find.text('open'));
    // The route's first frame is built offstage (the navigator measures it
    // for hero flights); the next one is the first the user sees.
    await tester.pump();
    await tester.pump();

    expect(find.byType(ConversationScreen), findsOneWidget);
    expect(find.byType(PolygonLoader), findsNothing);
    // At the newest message, by construction: the timeline is laid out from
    // it, so nothing had to jump there.
    final position = timelinePosition(tester);
    expect(position.pixels, position.minScrollExtent);
    expect(find.textContaining('An answer line for 19.'), findsWidgets);
    // And only what fits was built: not the twelve messages of the window.
    expect(find.byType(MessageBubble).evaluate().length, lessThan(6));
    expect(find.text('Question 8'), findsNothing);

    // It stays there, frame after frame, while the screen around it settles.
    for (var frame = 0; frame < 40; frame++) {
      await tester.pump(const Duration(milliseconds: 16));
      final now = timelinePosition(tester);
      expect(now.pixels, now.minScrollExtent);
    }

    await tearDownConversation(tester, manager, setup.db);
  });

  testWidgets(
      'a conversation never read shows the loader until the bridge answers, '
      'never "no messages yet"', (tester) async {
    final setup = await setUpConversation(tester, stored: 0);
    await tester.pumpWidget(app(setup.manager, setup.db));
    await tester.tap(find.text('open'));
    for (var frame = 0; frame < 20; frame++) {
      await tester.pump(const Duration(milliseconds: 16));
      expect(find.text('No messages yet'), findsNothing);
    }
    expect(find.byType(PolygonLoader), findsOneWidget);

    setup.bridge.complete();
    await tester.pump(const Duration(milliseconds: 200));
    // The bridge says it has nothing: now it is empty.
    expect(find.text('No messages yet'), findsOneWidget);

    await tearDownConversation(tester, setup.manager, setup.db);
  });

  /// Opens the conversation (shown before, so drawn from memory) and lets the
  /// screen settle.
  Future<({ThreadManager manager, UxnanDatabase db})> openShown(
    WidgetTester tester,
  ) async {
    final setup = await setUpConversation(tester, stored: 20);
    await settle(tester, setup.manager.selectThread(threadId));
    await tester.pump(const Duration(milliseconds: 100));
    await settle(tester, setup.manager.selectThread('another'));
    setup.bridge.complete();
    await tester.pumpWidget(app(setup.manager, setup.db));
    await tester.tap(find.text('open'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 600));
    return (manager: setup.manager, db: setup.db);
  }

  double topOf(WidgetTester tester, Finder finder) =>
      tester.getTopLeft(finder.first).dy;

  testWidgets('the rail jumps to a user message far up the conversation', (
    tester,
  ) async {
    final setup = await openShown(tester);
    final rail = tester.widget<MessageScrollRail>(
      find.byType(MessageScrollRail),
    );
    // The first tick is the oldest user message of the window — not built
    // while the conversation rests at its newest message.
    expect(find.text('Question 8'), findsNothing);
    rail.onSelected(0);
    await tester.pump();
    for (var i = 0; i < 60; i++) {
      await tester.pump(const Duration(milliseconds: 16));
    }
    expect(find.text('Question 8'), findsOneWidget);
    final topBar = tester
        .getTopLeft(find.byType(ConversationScreen))
        .dy; // the screen's top
    final top = topOf(tester, find.text('Question 8'));
    // It rests just below the top bar, on screen.
    expect(top, greaterThan(topBar));
    expect(top, lessThan(topBar + 200));

    await tearDownConversation(tester, setup.manager, setup.db);
  });

  testWidgets(
      'loading earlier messages puts them above without moving what is read', (
    tester,
  ) async {
    final setup = await openShown(tester);
    final position = timelinePosition(tester);
    // Scroll to the top of the window, where "Load earlier" waits (the top
    // is measured as it is reached, so go there until it stops moving).
    for (var i = 0; i < 6; i++) {
      position.jumpTo(position.maxScrollExtent);
      await tester.pump(const Duration(milliseconds: 50));
    }
    final reading = find.text('Question 8');
    expect(reading, findsOneWidget);
    final before = topOf(tester, reading);

    await tester.tap(find.text('Show earlier messages'));
    for (var i = 0; i < 20; i++) {
      await tester.pump(const Duration(milliseconds: 16));
    }
    // The older messages are there, above; what was read did not move (it
    // gains only the few pixels of space a message keeps from the one above
    // it, now that it is no longer the first).
    expect(topOf(tester, reading), closeTo(before, 4));
    final now = timelinePosition(tester);
    for (var i = 0; i < 6; i++) {
      now.jumpTo(now.maxScrollExtent);
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(find.text('Question 0'), findsOneWidget);

    await tearDownConversation(tester, setup.manager, setup.db);
  });

  testWidgets('jump to latest returns to the newest message', (tester) async {
    final setup = await openShown(tester);
    final scrollable = find
        .descendant(
          of: find.byType(ConversationScreen),
          matching: find.byType(Scrollable),
        )
        .first;
    // A reader drags up, away from the newest message.
    await tester.drag(scrollable, const Offset(0, 900));
    await tester.pump(const Duration(seconds: 1));
    expect(timelinePosition(tester).pixels, greaterThan(300));
    // The jump-to-latest button appears and takes them back.
    final jump = find.byKey(const ValueKey('shortcut-jump'));
    expect(jump, findsOneWidget);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(jump);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    final position = timelinePosition(tester);
    expect(position.pixels, position.minScrollExtent);

    await tearDownConversation(tester, setup.manager, setup.db);
  });
}

class _NoUsage extends UsageStatsController {
  @override
  Future<List<ProviderUsage>> build() async => const [];
}
