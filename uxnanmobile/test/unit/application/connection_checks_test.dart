import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/services/connection_checks.dart';
import 'package:uxnan/core/errors/relay_exception.dart';
import 'package:uxnan/domain/entities/bridge_status.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/enums/phone_network.dart';
import 'package:uxnan/domain/value_objects/bridge_update.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/domain/value_objects/relay_endpoint.dart';

const _relay = RelayEndpoint(
  url: 'wss://relay.test',
  routingId: '0123456789abcdef0123456789abcdef',
  enabled: true,
);

TrustedDevice _pc({RelayEndpoint? relay = _relay}) => TrustedDevice(
      macDeviceId: 'pc-1',
      displayName: 'Studio',
      macIdentityPublicKey: Uint8List(32),
      sessionId: 's',
      hosts: const ['192.168.1.5:47900', '100.64.0.2:47900'],
      relay: relay,
      pairedAt: DateTime(2026),
    );

ConnectionLogEntry _dial(
  ConnectionRoute route, {
  bool ok = false,
  ConnectionLogReason? reason,
  int ms = 10,
}) =>
    ConnectionLogEntry(
      at: DateTime(2026),
      kind: ConnectionLogKind.dial,
      deviceId: 'pc-1',
      route: route,
      ok: ok,
      reason: reason,
      elapsed: Duration(milliseconds: ms),
    );

/// Probes answering from fixed fields, in the shapes the real ones return.
class _Probes implements ConnectionCheckProbes {
  ConnectionCheckSession now = const ConnectionCheckSession(connected: false);
  PhoneNetwork phoneNetwork = PhoneNetwork.wifi;
  Map<ConnectionRoute, List<ConnectionLogEntry>> dials = {};
  Exception? relayError;
  ConnectionSecureOutcome outcome =
      const ConnectionSecureOutcome.secured(ConnectionRoute.lan);
  Duration? trip = const Duration(milliseconds: 40);
  ConnectionBridgeFacts? facts;
  ConnectionPushFacts pushFacts = const ConnectionPushFacts(
    available: true,
    hasToken: true,
    registered: true,
  );
  Completer<void>? holdSecure;
  int secured = 0;
  int roundTrips = 0;

  @override
  ConnectionCheckSession session(String deviceId) => now;

  @override
  Future<PhoneNetwork> network() async => phoneNetwork;

  @override
  Future<List<ConnectionLogEntry>> reach(
    TrustedDevice device,
    ConnectionRoute route,
  ) async =>
      dials[route] ?? const [];

  @override
  Future<Duration> reachRelay(RelayEndpoint relay) async {
    final error = relayError;
    if (error != null) throw error;
    return const Duration(milliseconds: 90);
  }

  @override
  Future<ConnectionSecureOutcome> secure(TrustedDevice device) async {
    secured++;
    await holdSecure?.future;
    return outcome;
  }

  @override
  Future<Duration?> roundTrip() async {
    roundTrips++;
    return trip;
  }

  @override
  Future<ConnectionBridgeFacts?> bridge() async => facts;

  @override
  Future<ConnectionPushFacts> push() async => pushFacts;
}

ConnectionBridgeFacts _bridge({
  bool relayConnected = true,
  BridgeUpdate? update,
  String? version = '0.0.57',
}) =>
    ConnectionBridgeFacts(
      status: BridgeStatus(relayConnected: relayConnected, version: version),
      update: update,
    );

BridgeUpdate _update({
  bool available = false,
  String phase = 'idle',
  String? latest,
}) =>
    BridgeUpdate.fromJson({
      'version': '0.0.57',
      if (latest != null) 'latestVersion': latest,
      'available': available,
      'canApply': true,
      'phase': phase,
      if (phase == 'updating') 'targetVersion': latest,
    })!;

void main() {
  late _Probes probes;

  setUp(() {
    probes = _Probes()
      ..dials = {
        ConnectionRoute.lan: [_dial(ConnectionRoute.lan, ok: true, ms: 12)],
        ConnectionRoute.tailscale: [
          _dial(
            ConnectionRoute.tailscale,
            reason: ConnectionLogReason.timeout,
          ),
        ],
      }
      ..facts = _bridge(update: _update());
  });

  Future<List<ConnectionCheckRun>> runAll(TrustedDevice device) =>
      ConnectionCheckRunner(probes).run(device).toList();

  test('every snapshot holds the same eight checks, in order — never more',
      () async {
    final runs = await runAll(_pc());
    expect(
      runs.first.checks.map((c) => c.state),
      everyElement(ConnectionCheckState.pending),
    );
    expect(runs.first.running, isTrue);
    for (final run in runs) {
      expect(run.checks.map((c) => c.kind), ConnectionCheckKind.values);
    }
    expect(runs.last.running, isFalse);
    expect(runs.last.finishedAt, isNotNull);
    expect(runs.last.checks.every((c) => c.state.settled), isTrue);
  });

  test('a PC answering on its LAN: what works passes, what is away warns',
      () async {
    probes.now = const ConnectionCheckSession(
      connected: true,
      route: ConnectionRoute.lan,
    );
    final last = (await runAll(_pc())).last;
    expect(last[ConnectionCheckKind.network].note, ConnectionCheckNote.wifi);
    final lan = last[ConnectionCheckKind.lan];
    expect(lan.state, ConnectionCheckState.passed);
    expect(lan.elapsed, const Duration(milliseconds: 12));
    expect(lan.inUse, isTrue);
    // Tailscale did not answer, but the session is held: worth a look only.
    expect(
      last[ConnectionCheckKind.tailscale].state,
      ConnectionCheckState.warning,
    );
    expect(
      last[ConnectionCheckKind.relay].note,
      ConnectionCheckNote.relayAnswered,
    );
    expect(last[ConnectionCheckKind.session].route, ConnectionRoute.lan);
    expect(probes.secured, 0, reason: 'a held session is not opened again');
    expect(
      last[ConnectionCheckKind.roundTrip].note,
      ConnectionCheckNote.roundTrip,
    );
    expect(last[ConnectionCheckKind.bridge].note, ConnectionCheckNote.upToDate);
    expect(last[ConnectionCheckKind.bridge].version, '0.0.57');
    expect(
      last[ConnectionCheckKind.notifications].note,
      ConnectionCheckNote.pushRegistered,
    );
    expect(last.failures, 0);
    expect(last.warnings, 1);
  });

  test('the relay is up but the PC is not on it: a warning', () async {
    probes
      ..now = const ConnectionCheckSession(
        connected: true,
        route: ConnectionRoute.lan,
      )
      ..facts = _bridge(relayConnected: false, update: _update());
    final relay = (await runAll(_pc())).last[ConnectionCheckKind.relay];
    expect(relay.state, ConnectionCheckState.warning);
    expect(relay.note, ConnectionCheckNote.relayPcAway);
  });

  test('nothing answers and no relay: the session fails, the rest is skipped',
      () async {
    probes
      ..dials = {
        ConnectionRoute.lan: [
          _dial(ConnectionRoute.lan, reason: ConnectionLogReason.timeout),
        ],
      }
      ..outcome = const ConnectionSecureOutcome.failed(noRoute: true);
    final last = (await runAll(_pc(relay: null))).last;
    expect(last[ConnectionCheckKind.lan].state, ConnectionCheckState.failed);
    expect(last[ConnectionCheckKind.lan].note, ConnectionCheckNote.noAnswer);
    expect(
      last[ConnectionCheckKind.tailscale].note,
      ConnectionCheckNote.noAddress,
    );
    expect(
      last[ConnectionCheckKind.relay].note,
      ConnectionCheckNote.relayNotSetUp,
    );
    expect(last[ConnectionCheckKind.session].note, ConnectionCheckNote.noRoute);
    for (final kind in [
      ConnectionCheckKind.roundTrip,
      ConnectionCheckKind.bridge,
      ConnectionCheckKind.notifications,
    ]) {
      expect(last[kind].state, ConnectionCheckState.skipped);
      expect(last[kind].note, ConnectionCheckNote.needsSession);
    }
    expect(probes.roundTrips, 0);
    // What the probes found is evidence for the diagnosis.
    expect(last.evidence.single.kind, ConnectionLogKind.dial);
  });

  test('a relay that does not answer is evidence too', () async {
    probes
      ..relayError = const RelayException(RelayFailure.unreachable, 'x')
      ..outcome = const ConnectionSecureOutcome.failed(
        reason: ConnectionLogReason.relayUnreachable,
      );
    final last = (await runAll(_pc())).last;
    expect(
      last[ConnectionCheckKind.relay].note,
      ConnectionCheckNote.relayUnreachable,
    );
    final relay =
        last.evidence.singleWhere((e) => e.kind == ConnectionLogKind.relay);
    expect(relay.ok, isFalse);
    expect(relay.reason, ConnectionLogReason.relayUnreachable);
    expect(
      last[ConnectionCheckKind.session].note,
      ConnectionCheckNote.sessionFailed,
    );
  });

  test('a relay on another protocol needs updating', () async {
    probes.relayError = const RelayException(RelayFailure.protocol, 'v2');
    final relay = (await runAll(_pc())).last[ConnectionCheckKind.relay];
    expect(relay.state, ConnectionCheckState.failed);
    expect(relay.note, ConnectionCheckNote.relayOutdated);
  });

  test('a switched-off relay is skipped, never asked', () async {
    probes.relayError = Exception('must not be asked');
    final last = (await runAll(
      _pc(
        relay: const RelayEndpoint(
          url: 'wss://relay.test',
          routingId: '0123456789abcdef0123456789abcdef',
          enabled: false,
        ),
      ),
    ))
        .last;
    expect(last[ConnectionCheckKind.relay].note, ConnectionCheckNote.relayOff);
  });

  test("another PC's live session is never ended to test this one", () async {
    probes.now = const ConnectionCheckSession(
      connected: false,
      otherPcLive: true,
    );
    final last = (await runAll(_pc())).last;
    expect(probes.secured, 0);
    expect(
      last[ConnectionCheckKind.session].state,
      ConnectionCheckState.skipped,
    );
    expect(
      last[ConnectionCheckKind.session].note,
      ConnectionCheckNote.otherPcLive,
    );
  });

  test('a version the app cannot speak fails the bridge check', () async {
    probes.outcome = const ConnectionSecureOutcome.failed(
      reason: ConnectionLogReason.incompatibleVersion,
    );
    final bridge = (await runAll(_pc())).last[ConnectionCheckKind.bridge];
    expect(bridge.state, ConnectionCheckState.failed);
    expect(bridge.note, ConnectionCheckNote.incompatible);
  });

  test('a slow or missing round trip', () async {
    probes.trip = const Duration(milliseconds: 1500);
    var trip = (await runAll(_pc())).last[ConnectionCheckKind.roundTrip];
    expect(trip.state, ConnectionCheckState.warning);
    expect(trip.note, ConnectionCheckNote.slowRoundTrip);
    probes.trip = null;
    trip = (await runAll(_pc())).last[ConnectionCheckKind.roundTrip];
    expect(trip.state, ConnectionCheckState.failed);
    expect(trip.note, ConnectionCheckNote.noReply);
  });

  test('a build without push skips notifications even with no session',
      () async {
    probes
      ..outcome = const ConnectionSecureOutcome.failed()
      ..pushFacts = const ConnectionPushFacts(
        available: false,
        hasToken: false,
        registered: false,
      );
    final push = (await runAll(_pc())).last[ConnectionCheckKind.notifications];
    expect(push.note, ConnectionCheckNote.pushUnavailable);
  });

  test('the session check shows as running while it waits', () async {
    probes.holdSecure = Completer<void>();
    final seen = <ConnectionCheckRun>[];
    final done = Completer<void>();
    ConnectionCheckRunner(probes).run(_pc()).listen(
          seen.add,
          onDone: done.complete,
        );
    await pumpEventQueue();
    expect(
      seen.last[ConnectionCheckKind.session].state,
      ConnectionCheckState.running,
    );
    expect(
      seen.last[ConnectionCheckKind.roundTrip].state,
      ConnectionCheckState.pending,
    );
    probes.holdSecure!.complete();
    await done.future;
    expect(seen.last.running, isFalse);
  });

  test('cancelling stops the run between steps', () async {
    probes.holdSecure = Completer<void>();
    final seen = <ConnectionCheckRun>[];
    final subscription =
        ConnectionCheckRunner(probes).run(_pc()).listen(seen.add);
    await pumpEventQueue();
    await subscription.cancel();
    final count = seen.length;
    probes.holdSecure!.complete();
    await pumpEventQueue();
    expect(seen, hasLength(count));
    expect(probes.roundTrips, 0);
  });

  group('routeCheck', () {
    test('the fastest answer wins', () {
      final check = ConnectionCheckRunner.routeCheck(
        ConnectionCheckKind.lan,
        [
          _dial(ConnectionRoute.lan, ok: true, ms: 30),
          _dial(ConnectionRoute.lan, ok: true, ms: 8),
        ],
      );
      expect(check.state, ConnectionCheckState.passed);
      expect(check.elapsed, const Duration(milliseconds: 8));
    });

    test('refused or not found only when every address says so', () {
      ConnectionCheckNote? note(List<ConnectionLogReason> reasons) =>
          ConnectionCheckRunner.routeCheck(ConnectionCheckKind.lan, [
            for (final r in reasons) _dial(ConnectionRoute.lan, reason: r),
          ]).note;
      expect(
        note([ConnectionLogReason.refused, ConnectionLogReason.refused]),
        ConnectionCheckNote.refused,
      );
      expect(
        note([ConnectionLogReason.lookupFailed]),
        ConnectionCheckNote.lookupFailed,
      );
      expect(
        note([ConnectionLogReason.refused, ConnectionLogReason.timeout]),
        ConnectionCheckNote.noAnswer,
      );
    });

    test('no address: skipped', () {
      expect(
        ConnectionCheckRunner.routeCheck(ConnectionCheckKind.tailscale, [])
            .state,
        ConnectionCheckState.skipped,
      );
    });
  });

  group('bridgeCheck', () {
    ConnectionCheckNote? note(ConnectionBridgeFacts? facts) =>
        ConnectionCheckRunner.bridgeCheck(facts).note;

    test('reads every update state', () {
      expect(note(_bridge(update: _update())), ConnectionCheckNote.upToDate);
      expect(
        note(_bridge(update: _update(available: true, latest: '0.0.58'))),
        ConnectionCheckNote.updateAvailable,
      );
      expect(
        note(_bridge(update: _update(phase: 'updating', latest: '0.0.58'))),
        ConnectionCheckNote.updating,
      );
      expect(
        note(_bridge(update: _update(phase: 'failed'))),
        ConnectionCheckNote.updateFailed,
      );
      expect(note(_bridge()), ConnectionCheckNote.updateOnPc);
      expect(note(null), ConnectionCheckNote.versionUnknown);
      expect(note(_bridge(version: null)), ConnectionCheckNote.versionUnknown);
    });

    test('names the version waiting', () {
      final check = ConnectionCheckRunner.bridgeCheck(
        _bridge(update: _update(available: true, latest: '0.0.58')),
      );
      expect(check.state, ConnectionCheckState.warning);
      expect(check.latestVersion, '0.0.58');
    });
  });

  group('pushCheck', () {
    ConnectionCheck check({
      bool available = true,
      bool hasToken = true,
      bool registered = true,
      String? offReason,
    }) =>
        ConnectionCheckRunner.pushCheck(
          ConnectionPushFacts(
            available: available,
            hasToken: hasToken,
            registered: registered,
            offReason: offReason,
          ),
        );

    test('passes once the PC took the token and will push', () {
      expect(check().state, ConnectionCheckState.passed);
    });

    test('says why not', () {
      expect(check(available: false).note, ConnectionCheckNote.pushUnavailable);
      expect(check(hasToken: false).note, ConnectionCheckNote.noPushToken);
      expect(
        check(registered: false).note,
        ConnectionCheckNote.pushNotRegistered,
      );
      expect(
        check(offReason: 'noGateway').note,
        ConnectionCheckNote.pushNoGateway,
      );
      expect(
        check(offReason: 'disabled').note,
        ConnectionCheckNote.pushOffOnPc,
      );
      expect(check(offReason: 'later').note, ConnectionCheckNote.pushOff);
    });
  });
}
