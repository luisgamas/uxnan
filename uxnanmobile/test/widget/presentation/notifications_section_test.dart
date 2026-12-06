import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/settings/sections/notifications_section_screen.dart';

const _noGateway = 'The connected PC has no push gateway set up, so these '
    'notifications arrive only while Uxnan is open.';
const _disabled = 'Background notifications are turned off on the connected '
    'PC, so these arrive only while Uxnan is open.';

Future<ProviderContainer> _pump(
  WidgetTester tester, {
  String? offReason,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({});
  final container = ProviderContainer();
  addTearDown(container.dispose);
  container.read(backgroundPushOffProvider.notifier).report(offReason);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: const MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: NotificationsSectionScreen(),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return container;
}

void main() {
  testWidgets('says nothing extra while the PC can push in the background',
      (tester) async {
    await _pump(tester);
    expect(find.text(_noGateway), findsNothing);
    expect(find.text(_disabled), findsNothing);
  });

  testWidgets('explains a PC with no push gateway', (tester) async {
    await _pump(tester, offReason: 'noGateway');
    expect(find.text(_noGateway), findsOneWidget);
  });

  testWidgets('explains a PC with background push turned off, and updates',
      (tester) async {
    final container = await _pump(tester, offReason: 'disabled');
    expect(find.text(_disabled), findsOneWidget);
    container.read(backgroundPushOffProvider.notifier).report(null);
    await tester.pumpAndSettle();
    expect(find.text(_disabled), findsNothing);
  });

  testWidgets('a reason a newer bridge names reads as no gateway',
      (tester) async {
    await _pump(tester, offReason: 'somethingNew');
    expect(find.text(_noGateway), findsOneWidget);
  });
}
