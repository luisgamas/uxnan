import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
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
          home: Scaffold(body: KeepAwakeTile()),
        ),
      ),
    );

void main() {
  testWidgets("shows the PC's shared keep-awake as it stands", (tester) async {
    await _pump(
      tester,
      const PcPreferences(keepAwakeWhileWorking: false, shareLifetimeDays: 30),
    );
    expect(find.text('Keep awake while agents work'), findsOneWidget);
    expect(
      tester.widget<SwitchListTile>(find.byType(SwitchListTile)).value,
      isFalse,
    );
  });

  testWidgets('a bridge that predates it offers no switch', (tester) async {
    await _pump(tester, null);
    expect(find.byType(SwitchListTile), findsNothing);
  });
}
