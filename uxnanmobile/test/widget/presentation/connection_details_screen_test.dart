import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/services/connection_checks.dart';
import 'package:uxnan/domain/entities/bridge_status.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/enums/phone_network.dart';
import 'package:uxnan/domain/value_objects/bridge_update.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/domain/value_objects/relay_endpoint.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/l10n/app_localizations_en.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/devices/connection_details_screen.dart';
import 'package:uxnan/presentation/screens/devices/connection_log_screen.dart';

final _pc = TrustedDevice(
  macDeviceId: 'pc-1',
  displayName: 'Studio',
  macIdentityPublicKey: Uint8List(32),
  sessionId: 's',
  hosts: const ['192.168.1.5:47900'],
  pairedAt: DateTime(2026),
);

final _pcWithRelay = _pc.withRelay(
  const RelayEndpoint(
    url: 'wss://relay.test',
    routingId: '0123456789abcdef0123456789abcdef',
    enabled: true,
  ),
);

/// Probes in the shapes the real ones answer with: the PC's LAN silent from
/// here, no relay, nothing to connect over — or, [connected], the session
/// held over the relay.
class _Probes implements ConnectionCheckProbes {
  _Probes({this.connected = false});

  final bool connected;
  int runs = 0;
  Completer<void>? hold;

  @override
  ConnectionCheckSession session(String deviceId) => ConnectionCheckSession(
        connected: connected,
        route: connected ? ConnectionRoute.relay : null,
      );

  @override
  Future<PhoneNetwork> network() async {
    runs++;
    return PhoneNetwork.wifi;
  }

  @override
  Future<List<ConnectionLogEntry>> reach(
    TrustedDevice device,
    ConnectionRoute route,
  ) async =>
      route == ConnectionRoute.lan
          ? [
              ConnectionLogEntry(
                at: DateTime.now(),
                kind: ConnectionLogKind.dial,
                deviceId: device.macDeviceId,
                route: route,
                ok: false,
                reason: ConnectionLogReason.timeout,
                elapsed: const Duration(seconds: 2),
              ),
            ]
          : const [];

  @override
  Future<Duration> reachRelay(RelayEndpoint relay) async =>
      const Duration(milliseconds: 90);

  @override
  Future<ConnectionSecureOutcome> secure(TrustedDevice device) async {
    await hold?.future;
    return const ConnectionSecureOutcome.failed(noRoute: true);
  }

  @override
  Future<Duration?> roundTrip() async => const Duration(milliseconds: 40);

  @override
  Future<ConnectionBridgeFacts?> bridge() async => ConnectionBridgeFacts(
        status: const BridgeStatus(relayConnected: true, version: '0.0.57'),
        update: BridgeUpdate.fromJson({
          'version': '0.0.57',
          'latestVersion': '0.0.58',
          'available': true,
          'canApply': true,
        }),
      );

  @override
  Future<ConnectionPushFacts> push() async => const ConnectionPushFacts(
        available: true,
        hasToken: true,
        registered: true,
      );
}

Widget _app({
  required _Probes probes,
  List<ConnectionLogEntry> entries = const [],
  TrustedDevice? device,
  Locale locale = const Locale('en'),
}) {
  final pc = device ?? _pc;
  return ProviderScope(
    overrides: [
      trustedDevicesProvider.overrideWith((ref) => Stream.value([pc])),
      connectedDeviceProvider.overrideWith(
        (ref) => Stream.value(probes.connected ? pc : null),
      ),
      connectingDeviceProvider.overrideWith((ref) => Stream.value(null)),
      connectedRouteProvider.overrideWith(
        (ref) => Stream.value(probes.connected ? ConnectionRoute.relay : null),
      ),
      connectionLogEntriesProvider.overrideWith((ref) => Stream.value(entries)),
      connectionCheckProbesProvider.overrideWithValue(probes),
    ],
    child: MaterialApp(
      locale: locale,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: const ConnectionDetailsScreen(deviceId: 'pc-1'),
    ),
  );
}

void main() {
  final l10n = AppLocalizationsEn();
  final now = DateTime.now();
  final history = [
    for (var i = 0; i < 40; i++)
      ConnectionLogEntry(
        at: now.subtract(Duration(minutes: 40 - i)),
        kind: ConnectionLogKind.noRoute,
        deviceId: 'pc-1',
      ),
  ];

  /// A window tall enough for every row of the screen.
  Future<void> pumpTall(
    WidgetTester tester,
    Widget app, {
    double width = 412,
  }) {
    tester.view.physicalSize = Size(width, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    return tester.pumpWidget(app);
  }

  testWidgets('runs the checks when it opens, one row each', (tester) async {
    final probes = _Probes();
    await pumpTall(tester, _app(probes: probes, entries: history));
    await tester.pumpAndSettle();
    expect(probes.runs, 1);
    expect(find.byType(ConnectionCheckRow), findsNWidgets(8));
    expect(find.text(l10n.connectionCheckLan), findsOne);
    expect(find.text(l10n.connectionNoteNoAnswer), findsOne);
    expect(find.text(l10n.connectionNoteRelayNotSetUp), findsOne);
    expect(find.text(l10n.connectionNoteNoRoute), findsOne);
    expect(find.text(l10n.connectionNoteNeedsSession), findsNWidgets(3));
    expect(find.text(l10n.connectionChecksProblems(2)), findsOne);
    // The cause reads the log together with what the checks found.
    expect(find.text(l10n.connectionCauseDifferentNetworksTitle), findsOne);
  });

  testWidgets('the history is a link, never rows on this screen',
      (tester) async {
    await pumpTall(tester, _app(probes: _Probes(), entries: history));
    await tester.pumpAndSettle();
    expect(find.byType(ConnectionEventRow), findsNothing);
    expect(find.text(l10n.connectionLogCount(40)), findsOne);
    await tester.tap(find.text(l10n.connectionLogTitle));
    await tester.pumpAndSettle();
    expect(find.byType(ConnectionLogScreen), findsOne);
  });

  testWidgets('Check again runs them again in place', (tester) async {
    final probes = _Probes();
    await pumpTall(tester, _app(probes: probes));
    await tester.pumpAndSettle();
    await tester.tap(find.text(l10n.connectionChecksRun));
    await tester.pumpAndSettle();
    expect(probes.runs, 2);
    expect(find.byType(ConnectionCheckRow), findsNWidgets(8));
  });

  testWidgets('a running check says so, and the button waits', (tester) async {
    final probes = _Probes()..hold = Completer<void>();
    await pumpTall(tester, _app(probes: probes));
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text(l10n.connectionChecksRunning), findsWidgets);
    expect(find.text(l10n.connectionChecksPending), findsWidgets);
    final button = tester.widget<ButtonStyleButton>(
      find.ancestor(
        of: find.text(l10n.connectionChecksRun),
        matching: find.byWidgetPredicate((w) => w is ButtonStyleButton),
      ),
    );
    expect(button.onPressed, isNull);
    probes.hold!.complete();
    await tester.pumpAndSettle();
  });

  testWidgets('connected over the relay: in use, the version, push',
      (tester) async {
    await pumpTall(
      tester,
      _app(probes: _Probes(connected: true), device: _pcWithRelay),
    );
    await tester.pumpAndSettle();
    expect(find.text(l10n.connectionCauseConnectedTitle), findsOne);
    expect(
      find.text(l10n.connectionCheckInUse(l10n.connectionNoteAnswered(90))),
      findsOne,
    );
    expect(find.text(l10n.connectionNoteSecured('Relay')), findsOne);
    expect(find.text(l10n.connectionNoteRoundTrip(40)), findsOne);
    expect(
      find.text(l10n.connectionNoteUpdateAvailable('0.0.57', '0.0.58')),
      findsOne,
    );
    expect(find.text(l10n.connectionNotePushRegistered), findsOne);
    // The LAN not answering while the relay carries the session is a
    // warning, not a problem.
    expect(find.text(l10n.connectionChecksWarnings(2)), findsOne);
  });

  testWidgets('a wide pane puts the cause beside the checks', (tester) async {
    await pumpTall(tester, _app(probes: _Probes()), width: 1000);
    await tester.pumpAndSettle();
    final cause = tester.getTopLeft(find.text(l10n.connectionDetailsCause));
    final checks = tester.getTopLeft(find.text(l10n.connectionDetailsChecks));
    expect(checks.dy, cause.dy);
    expect(checks.dx, greaterThan(cause.dx));
  });

  testWidgets('holds at a narrow phone width', (tester) async {
    await pumpTall(
      tester,
      _app(
        probes: _Probes(connected: true),
        device: _pcWithRelay,
        locale: const Locale('es'),
      ),
      width: 320,
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('reads in Spanish', (tester) async {
    await pumpTall(
      tester,
      _app(probes: _Probes(), entries: history, locale: const Locale('es')),
    );
    await tester.pumpAndSettle();
    expect(find.text('Comprobaciones'), findsOne);
    expect(find.text('Comprobar de nuevo'), findsOne);
    expect(find.text('Red local'), findsOne);
    expect(find.text('Causa probable'), findsOne);
  });

  testWidgets('the run is kept per PC, with every check settled',
      (tester) async {
    final probes = _Probes();
    await pumpTall(tester, _app(probes: probes));
    await tester.pumpAndSettle();
    final container = ProviderScope.containerOf(
      tester.element(find.byType(ConnectionDetailsScreen)),
    );
    expect(
      container.read(connectionChecksProvider('pc-1')).finishedAt,
      isNotNull,
    );
    final run = container.read(connectionChecksProvider('pc-1'));
    expect(run.checks, hasLength(ConnectionCheckKind.values.length));
    expect(run.checks.every((c) => c.state.settled), isTrue);
  });
}
