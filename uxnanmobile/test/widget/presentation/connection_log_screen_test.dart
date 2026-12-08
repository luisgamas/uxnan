import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/l10n/app_localizations_en.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/devices/connection_log_screen.dart';

final _pc = TrustedDevice(
  macDeviceId: 'pc-1',
  displayName: 'Studio',
  macIdentityPublicKey: Uint8List(32),
  sessionId: 's',
  hosts: const ['192.168.1.5:47900'],
  pairedAt: DateTime(2026),
);

Widget _app(
  List<ConnectionLogEntry> entries, {
  Locale locale = const Locale('en'),
}) =>
    ProviderScope(
      overrides: [
        trustedDevicesProvider.overrideWith((ref) => Stream.value([_pc])),
        connectedDeviceProvider.overrideWith((ref) => Stream.value(null)),
        connectionLogEntriesProvider
            .overrideWith((ref) => Stream.value(entries)),
      ],
      child: MaterialApp(
        locale: locale,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const ConnectionLogScreen(deviceId: 'pc-1'),
      ),
    );

void main() {
  final l10n = AppLocalizationsEn();
  final now = DateTime.now();
  final entries = [
    ConnectionLogEntry(
      at: now.subtract(const Duration(seconds: 40)),
      kind: ConnectionLogKind.dial,
      deviceId: 'pc-1',
      route: ConnectionRoute.lan,
      ok: false,
      reason: ConnectionLogReason.timeout,
      elapsed: const Duration(milliseconds: 2000),
    ),
    ConnectionLogEntry(
      at: now.subtract(const Duration(seconds: 30)),
      kind: ConnectionLogKind.relay,
      deviceId: 'pc-1',
      route: ConnectionRoute.relay,
      ok: true,
      elapsed: const Duration(milliseconds: 120),
    ),
    ConnectionLogEntry(
      at: now.subtract(const Duration(seconds: 20)),
      kind: ConnectionLogKind.connected,
      deviceId: 'pc-1',
      route: ConnectionRoute.relay,
      ok: true,
    ),
    // Another PC's entry never shows here.
    ConnectionLogEntry(
      at: now,
      kind: ConnectionLogKind.relay,
      deviceId: 'pc-2',
      ok: false,
      reason: ConnectionLogReason.relayRevoked,
    ),
  ];

  List<String> labels(WidgetTester tester) => [
        for (final row in tester.widgetList<ConnectionEventRow>(
          find.byType(ConnectionEventRow),
        ))
          connectionEventLabel(l10n, row.entry),
      ];

  testWidgets("lists this PC's log newest first", (tester) async {
    await tester.pumpWidget(_app(entries));
    await tester.pumpAndSettle();
    expect(labels(tester), [
      l10n.connectionEventConnected('Relay'),
      l10n.connectionEventRelay,
      l10n.connectionEventDial('LAN'),
    ]);
  });

  testWidgets('filters to the problems, and by route', (tester) async {
    await tester.pumpWidget(_app(entries));
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10n.connectionLogProblems));
    await tester.pumpAndSettle();
    expect(labels(tester), [l10n.connectionEventDial('LAN')]);

    await tester.tap(find.text(l10n.connectionLogProblems));
    await tester.tap(find.widgetWithText(FilterChip, 'Relay'));
    await tester.pumpAndSettle();
    expect(labels(tester), [
      l10n.connectionEventConnected('Relay'),
      l10n.connectionEventRelay,
    ]);

    await tester.tap(find.text(l10n.connectionLogProblems));
    await tester.pumpAndSettle();
    expect(find.text(l10n.connectionLogNoMatch), findsOne);
  });

  testWidgets('copies the whole redacted log, whatever the filters show',
      (tester) async {
    String? copied;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copied = (call.arguments as Map<Object?, Object?>)['text'] as String?;
      }
      return null;
    });
    addTearDown(
      () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null),
    );
    await tester.pumpWidget(_app(entries));
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10n.connectionLogProblems));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip(l10n.connectionDetailsCopy));
    await tester.pump();

    expect(copied, contains('dial · lan · failed · timeout'));
    expect(copied, contains('relay · relay · ok'));
    expect(copied, isNot(contains('192.168')));
    expect(copied, isNot(contains('pc-1')));
    expect(copied, isNot(contains('Studio')));
    expect(copied, isNot(contains('relayRevoked')), reason: 'another PC');
    expect(copied, isNot(contains('checks')), reason: 'no run yet');
  });

  testWidgets('an empty log says so', (tester) async {
    await tester.pumpWidget(_app(const []));
    await tester.pumpAndSettle();
    expect(find.text(l10n.connectionDetailsNoEvents), findsOne);
    expect(find.byType(ConnectionEventRow), findsNothing);
  });

  testWidgets('reads in Spanish', (tester) async {
    await tester.pumpWidget(_app(entries, locale: const Locale('es')));
    await tester.pumpAndSettle();
    expect(find.text('Registro de conexión'), findsOne);
    expect(find.text('Problemas'), findsOne);
  });
}
