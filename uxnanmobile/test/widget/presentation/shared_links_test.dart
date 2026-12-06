import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/managers/share_manager.dart';
import 'package:uxnan/application/processors/domain_event.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/conversation/messages/view_share_sheet.dart';
import 'package:uxnan/presentation/screens/profile/shared_links_section.dart';

import '../../support/share_fakes.dart';

/// [child] over a real [ShareManager] whose list the fake bridge answered.
Future<ShareManager> _pump(
  WidgetTester tester,
  FakeShareBridge bridge,
  Widget child, {
  PcPreferences? preferences,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final manager = ShareManager(
    sendRequest: bridge.send,
    sendUploadRequest: bridge.sendUpload,
    domainEvents: const Stream<DomainEvent>.empty(),
  );
  addTearDown(manager.dispose);
  await manager.refresh();
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        shareManagerProvider.overrideWithValue(manager),
        pcPreferencesProvider.overrideWithValue(AsyncData(preferences)),
      ],
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: ListView(
            padding: const EdgeInsets.all(16),
            children: [child],
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return manager;
}

void main() {
  testWidgets('the section lists each link with its kind, time left and author',
      (tester) async {
    final bridge = FakeShareBridge(
      list: shareListJson(
        shares: [
          shareRecordJson(expiresInMs: 3 * 86400000, publishedBy: 'agent'),
        ],
      ),
    );
    await _pump(tester, bridge, const SharedLinksSection());
    expect(find.text('Shared links'), findsOneWidget);
    expect(find.text('Quarterly plan'), findsOneWidget);
    expect(
      find.text('Agent view · Expires in 3 days · by an agent'),
      findsOneWidget,
    );
    expect(find.text('Let agents publish links'), findsOneWidget);
  });

  testWidgets('turning agent publishing on asks the bridge', (tester) async {
    final bridge = FakeShareBridge(list: shareListJson());
    await _pump(tester, bridge, const SharedLinksSection());
    expect(
      find.text('No shared links. Use Share on an agent view.'),
      findsOneWidget,
    );
    await tester.tap(find.byType(Switch));
    await tester.pumpAndSettle();
    expect(bridge.requests.last.$1, 'settings/set');
    expect(bridge.requests.last.$2, {'agentSharing': true});
  });

  testWidgets('without a relay, the sheet says where to set it up',
      (tester) async {
    final bridge =
        FakeShareBridge(list: shareListJson(availability: 'no-relay'));
    await _pump(
      tester,
      bridge,
      ViewShareSheet(
        viewId: 'b' * 32,
        title: 'Plan',
        readHtml: () async => '<p>x</p>',
      ),
    );
    expect(
      find.textContaining("Set it up in the PC's Remote access"),
      findsOneWidget,
    );
    expect(find.text('Create link'), findsNothing);
    // Exporting needs no relay.
    expect(find.text('Export as HTML file'), findsOneWidget);
  });

  testWidgets('a view with no link offers lifetimes and creates one',
      (tester) async {
    final bridge = FakeShareBridge(list: shareListJson());
    await _pump(
      tester,
      bridge,
      ViewShareSheet(
        viewId: 'b' * 32,
        title: 'Plan',
        readHtml: () async => '<p>x</p>',
      ),
    );
    await tester.tap(find.text('7 d'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Create link'));
    await tester.pump();
    expect(bridge.viaUpload, ['share/create']);
    expect(bridge.requests.last.$2, {
      'source': {'viewId': 'b' * 32},
      'title': 'Plan',
      'expiresInMs': 7 * 86400000,
    });
  });

  testWidgets("a new link starts from the PC's default lifetime",
      (tester) async {
    final bridge = FakeShareBridge(list: shareListJson());
    await _pump(
      tester,
      bridge,
      ViewShareSheet(
        viewId: 'b' * 32,
        title: 'Plan',
        readHtml: () async => '<p>x</p>',
      ),
      preferences: const PcPreferences(
        keepAwakeWhileWorking: true,
        shareLifetimeDays: null,
      ),
    );
    await tester.tap(find.text('Create link'));
    await tester.pump();
    expect(bridge.requests.last.$2, {
      'source': {'viewId': 'b' * 32},
      'title': 'Plan',
      'expiresInMs': null,
    });
  });

  testWidgets("the section shows the PC's default lifetime once it is known",
      (tester) async {
    final bridge = FakeShareBridge(list: shareListJson());
    await _pump(tester, bridge, const SharedLinksSection());
    expect(find.text('New links work for'), findsNothing);
    await _pump(
      tester,
      bridge,
      const SharedLinksSection(),
      preferences: const PcPreferences(
        keepAwakeWhileWorking: true,
        shareLifetimeDays: 7,
      ),
    );
    expect(find.text('New links work for'), findsOneWidget);
    expect(find.text('7 d'), findsOneWidget);
  });

  testWidgets('a view with a link shows it with Copy and Revoke',
      (tester) async {
    final bridge = FakeShareBridge(
      list: shareListJson(shares: [shareRecordJson()]),
    );
    await _pump(
      tester,
      bridge,
      ViewShareSheet(
        viewId: 'b' * 32,
        title: 'Plan',
        readHtml: () async => '<p>x</p>',
      ),
    );
    expect(find.textContaining('workers.dev/s/'), findsOneWidget);
    expect(find.text('No expiry'), findsOneWidget);
    await tester.tap(find.text('Revoke'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Revoke'));
    await tester.pumpAndSettle();
    expect(bridge.requests.last.$1, 'share/revoke');
    expect(bridge.requests.last.$2, {'shareId': 'a' * 32});
  });
}
