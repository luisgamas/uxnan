import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/enums/approval_mode.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/profile/pc_details_screen.dart';

Future<void> _pump(WidgetTester tester, PcPreferences? preferences) =>
    tester.pumpWidget(
      ProviderScope(
        overrides: [
          pcPreferencesProvider.overrideWithValue(AsyncData(preferences)),
        ],
        child: const MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(body: AccessModeTile()),
        ),
      ),
    );

void main() {
  testWidgets("shows the PC's shared access mode as it stands", (tester) async {
    await _pump(
      tester,
      const PcPreferences(
        keepAwakeWhileWorking: true,
        shareLifetimeDays: 30,
        accessMode: ApprovalMode.fullAccess,
      ),
    );
    expect(find.text('Access for new agents'), findsOneWidget);
    expect(find.textContaining('Full access —'), findsOneWidget);
  });

  testWidgets('offers every mode, the current one checked', (tester) async {
    await _pump(
      tester,
      const PcPreferences(keepAwakeWhileWorking: true, shareLifetimeDays: 30),
    );
    expect(find.textContaining('Approve for me —'), findsOneWidget);
    await tester.tap(find.text('Access for new agents'));
    await tester.pumpAndSettle();
    expect(
      find.text('How much may the agent do before it asks?'),
      findsOneWidget,
    );
    for (final title in [
      'Request approval',
      'Approve for me',
      'Full access',
      'Plan only',
    ]) {
      expect(find.text(title), findsOneWidget);
    }
  });

  testWidgets('a bridge that predates it offers no tile', (tester) async {
    await _pump(tester, null);
    expect(find.text('Access for new agents'), findsNothing);
  });
}
