import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/managers/turn_outcome_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/entities/agent_descriptor.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/turn_outcome.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/conversation/messages/turn_outcome_cards.dart';

const _changes = TurnChanges(
  fileCount: 2,
  additions: 5,
  deletions: 1,
  files: [
    TurnChangedFile(
      path: 'src/a.ts',
      status: 'modified',
      additions: 4,
      deletions: 1,
    ),
    TurnChangedFile(path: 'src/b.ts', status: 'added', additions: 1),
  ],
);

class _Bridge {
  final requests = <String>[];
  final answers = <String, Object?>{};

  Future<RpcMessage> send(String method, [Map<String, dynamic>? params]) async {
    requests.add(method);
    return RpcMessage.response(id: '1', result: answers[method] ?? const {});
  }
}

Future<(TurnOutcomeManager, _Bridge)> _pump(
  WidgetTester tester,
  TurnOutcome outcome, {
  bool latest = true,
}) async {
  final bridge = _Bridge();
  final manager = TurnOutcomeManager(
    sendRequest: bridge.send,
    domainEvents: const Stream<DomainEvent>.empty(),
  );
  addTearDown(manager.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        turnOutcomeManagerProvider.overrideWithValue(manager),
        turnOutcomesProvider.overrideWith(
          (ref) => Stream.value({'u1': outcome}),
        ),
        threadsProvider.overrideWith((ref) => Stream.value(const <Thread>[])),
        agentsProvider.overrideWith(
          (ref) async => const [
            AgentDescriptor(
              agentId: 'codex',
              displayName: 'Codex',
              available: true,
            ),
          ],
        ),
      ],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: TurnOutcomeCards(threadId: 't1', turnId: 'u1', latest: latest),
        ),
      ),
    ),
  );
  await tester.pump();
  await tester.pump();
  return (manager, bridge);
}

void main() {
  testWidgets('shows what a turn changed, and undoes it after a confirmation',
      (tester) async {
    final (_, bridge) =
        await _pump(tester, const TurnOutcome(changes: _changes));
    expect(find.text('2 files changed'), findsOneWidget);
    expect(find.text('+5'), findsOneWidget);
    expect(find.text('Review'), findsOneWidget);
    bridge.answers['turn/undoChanges'] = {
      'undone': true,
      'conflicts': <String>[],
    };
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(find.text("Undo this turn's changes?"), findsOneWidget);
    await tester.tap(find.text('Undo changes'));
    await tester.pumpAndSettle();
    expect(bridge.requests, ['turn/undoChanges']);
  });

  testWidgets('says why nothing was undone', (tester) async {
    final (_, bridge) =
        await _pump(tester, const TurnOutcome(changes: _changes));
    bridge.answers['turn/undoChanges'] = {
      'undone': false,
      'conflicts': ['src/a.ts'],
    };
    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Undo changes'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Nothing was undone: src/a.ts'), findsOneWidget);
  });

  testWidgets('undone changes have no actions', (tester) async {
    await _pump(
      tester,
      const TurnOutcome(
        changes:
            TurnChanges(fileCount: 1, additions: 1, deletions: 0, undone: true),
      ),
    );
    expect(find.text('Changes undone'), findsOneWidget);
    expect(find.text('Undo'), findsNothing);
  });

  testWidgets(
      'a usage limit offers both ways on, and schedules the continuation',
      (tester) async {
    final (_, bridge) = await _pump(
      tester,
      TurnOutcome(
        usageLimit: TurnUsageLimit(
          agentId: 'codex',
          resetsAt: DateTime.now().add(const Duration(hours: 2, minutes: 1)),
        ),
      ),
    );
    expect(find.text('Codex reached its usage limit'), findsOneWidget);
    expect(find.textContaining('The limit resets in 2h'), findsOneWidget);
    expect(find.text('Continue with another agent'), findsOneWidget);
    await tester.tap(find.text('Continue when it resets'));
    await tester.pump();
    expect(bridge.requests, ['turn/scheduleContinue']);
  });

  testWidgets(
      'an unknown reset offers no continuation; an older turn no buttons',
      (tester) async {
    await _pump(
      tester,
      const TurnOutcome(usageLimit: TurnUsageLimit(agentId: 'codex')),
    );
    expect(find.text('It did not say when the limit resets.'), findsOneWidget);
    expect(find.text('Continue when it resets'), findsNothing);
    await _pump(
      tester,
      const TurnOutcome(usageLimit: TurnUsageLimit(agentId: 'codex')),
      latest: false,
    );
    expect(find.text('Continue with another agent'), findsNothing);
  });
}
