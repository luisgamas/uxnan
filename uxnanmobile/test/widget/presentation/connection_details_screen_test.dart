import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/services/connection_diagnosis.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/l10n/app_localizations_en.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/devices/connection_details_screen.dart';

final _pc = TrustedDevice(
  macDeviceId: 'pc-1',
  displayName: 'Studio',
  macIdentityPublicKey: Uint8List(32),
  sessionId: 's',
  hosts: const ['192.168.1.5:47900'],
  pairedAt: DateTime(2026),
);

Widget _app({
  required List<ConnectionLogEntry> entries,
  TrustedDevice? connected,
  ConnectionRoute? route,
  Locale locale = const Locale('en'),
}) =>
    ProviderScope(
      overrides: [
        trustedDevicesProvider.overrideWith((ref) => Stream.value([_pc])),
        connectedDeviceProvider.overrideWith((ref) => Stream.value(connected)),
        connectingDeviceProvider.overrideWith((ref) => Stream.value(null)),
        connectedRouteProvider.overrideWith((ref) => Stream.value(route)),
        connectionLogEntriesProvider
            .overrideWith((ref) => Stream.value(entries)),
      ],
      child: MaterialApp(
        locale: locale,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const ConnectionDetailsScreen(deviceId: 'pc-1'),
      ),
    );

void main() {
  final now = DateTime.now();
  final unreachable = [
    ConnectionLogEntry(
      at: now.subtract(const Duration(seconds: 30)),
      kind: ConnectionLogKind.dial,
      deviceId: 'pc-1',
      route: ConnectionRoute.lan,
      ok: false,
      reason: ConnectionLogReason.timeout,
      elapsed: const Duration(milliseconds: 2000),
    ),
    ConnectionLogEntry(
      at: now.subtract(const Duration(seconds: 29)),
      kind: ConnectionLogKind.noRoute,
      deviceId: 'pc-1',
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

  testWidgets('names the likely cause and lists what happened', (tester) async {
    await tester.pumpWidget(_app(entries: unreachable));
    await tester.pumpAndSettle();
    final l10n = AppLocalizationsEn();
    expect(find.text(l10n.connectionCauseDifferentNetworksTitle), findsOne);
    expect(find.text(l10n.connectionCauseDifferentNetworksBody), findsOne);
    expect(find.text(l10n.connectionEventNoRoute), findsOne);
    expect(find.text(l10n.connectionEventDial('LAN')), findsOne);
    expect(find.textContaining(l10n.connectionReasonTimeout), findsOne);
    expect(find.text(l10n.connectionEventRelay), findsNothing);
  });

  testWidgets('says all is well when connected', (tester) async {
    await tester.pumpWidget(
      _app(entries: unreachable, connected: _pc, route: ConnectionRoute.lan),
    );
    await tester.pumpAndSettle();
    expect(
      find.text(AppLocalizationsEn().connectionCauseConnectedTitle),
      findsOne,
    );
  });

  testWidgets('copies a redacted log', (tester) async {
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
    await tester.pumpWidget(_app(entries: unreachable));
    await tester.pumpAndSettle();
    await tester
        .tap(find.byTooltip(AppLocalizationsEn().connectionDetailsCopy));
    await tester.pump();

    const cause = ConnectionCause.differentNetworks;
    expect(copied, contains('likely cause: ${cause.name}'));
    expect(copied, contains('dial · lan · failed · timeout'));
    expect(copied, isNot(contains('192.168')));
    expect(copied, isNot(contains('pc-1')));
    expect(copied, isNot(contains('Studio')));
    expect(copied, isNot(contains('relayRevoked')), reason: 'another PC');
  });

  testWidgets('reads in Spanish', (tester) async {
    await tester.pumpWidget(
      _app(entries: unreachable, locale: const Locale('es')),
    );
    await tester.pumpAndSettle();
    expect(find.text('Redes distintas'), findsOne);
    expect(find.text('Causa probable'), findsOne);
  });
}
