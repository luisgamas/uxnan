import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:rxdart/rxdart.dart';
import 'package:uxnan/application/coordinators/session_coordinator.dart';
import 'package:uxnan/application/services/connection_checks.dart';
import 'package:uxnan/application/services/connection_log.dart';
import 'package:uxnan/application/services/session_connection_check_probes.dart';
import 'package:uxnan/core/errors/transport_exception.dart';
import 'package:uxnan/domain/entities/bridge_status.dart';
import 'package:uxnan/domain/entities/connection_recovery_state.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/enums/phone_network.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/domain/value_objects/relay_endpoint.dart';
import 'package:uxnan/infrastructure/transport/network_change_monitor.dart';
import 'package:uxnan/infrastructure/transport/relay_client.dart';
import 'package:uxnan/infrastructure/transport/transport_selector.dart';

class _Coordinator extends Mock implements SessionCoordinator {}

class _Selector extends Mock implements TransportSelector {}

class _Relay extends Mock implements RelayClient {}

class _Network extends Mock implements NetworkChangeMonitor {}

const _relay = RelayEndpoint(
  url: 'wss://relay.test',
  routingId: '0123456789abcdef0123456789abcdef',
  enabled: true,
);

TrustedDevice _pc(String id) => TrustedDevice(
      macDeviceId: id,
      displayName: id,
      macIdentityPublicKey: Uint8List(32),
      sessionId: 's',
      pairedAt: DateTime(2026),
    );

void main() {
  setUpAll(() {
    registerFallbackValue(_pc('fallback'));
    registerFallbackValue(ConnectionRoute.lan);
    registerFallbackValue(_relay);
  });

  late _Coordinator coordinator;
  late ConnectionLog log;
  late BehaviorSubject<ConnectionPhase> phase;
  late BehaviorSubject<TrustedDevice?> connecting;
  late BehaviorSubject<ConnectionRecoveryState> recovery;
  TrustedDevice? live;
  TrustedDevice? active;

  SessionConnectionCheckProbes probes({
    Future<ConnectionBridgeFacts?> Function()? bridge,
    Future<ConnectionPushFacts> Function()? push,
  }) =>
      SessionConnectionCheckProbes(
        coordinator: coordinator,
        selector: _Selector(),
        relayClient: _Relay(),
        networkMonitor: _Network(),
        log: log,
        bridge: bridge ?? () async => null,
        push: push ??
            () async => const ConnectionPushFacts(
                  available: true,
                  hasToken: true,
                  registered: true,
                ),
        settleTimeout: const Duration(seconds: 2),
      );

  setUp(() {
    coordinator = _Coordinator();
    log = ConnectionLog();
    phase = BehaviorSubject.seeded(ConnectionPhase.disconnected);
    connecting = BehaviorSubject.seeded(null);
    recovery = BehaviorSubject.seeded(const ConnectionRecoveryState());
    live = null;
    active = null;
    when(() => coordinator.connectionPhase).thenAnswer((_) => phase.value);
    when(() => coordinator.connectionPhaseStream)
        .thenAnswer((_) => phase.stream);
    when(() => coordinator.connectingDeviceStream)
        .thenAnswer((_) => connecting.stream);
    when(() => coordinator.recoveryStateStream)
        .thenAnswer((_) => recovery.stream);
    when(() => coordinator.connectedDevice).thenAnswer((_) => live);
    when(() => coordinator.activeMac).thenAnswer((_) => active);
    when(() => coordinator.connectedRoute)
        .thenAnswer((_) => live == null ? null : ConnectionRoute.relay);
    when(() => coordinator.resume()).thenAnswer((_) async {});
  });

  tearDown(() async {
    await phase.close();
    await connecting.close();
    await recovery.close();
    await log.dispose();
  });

  void connect(TrustedDevice device) {
    live = device;
    connecting.add(null);
    phase.add(ConnectionPhase.connected);
  }

  group('session', () {
    test("this PC's session, and whether another PC holds the phone", () {
      final p = probes();
      expect(p.session('pc-1').connected, isFalse);
      connect(_pc('pc-2'));
      expect(p.session('pc-1').otherPcLive, isTrue);
      expect(p.session('pc-2').connected, isTrue);
      expect(p.session('pc-2').route, ConnectionRoute.relay);
      expect(p.session('pc-2').otherPcLive, isFalse);
    });
  });

  group('secure', () {
    test('a held session is not opened again', () async {
      connect(_pc('pc-1'));
      final outcome = await probes().secure(_pc('pc-1'));
      expect(outcome.ok, isTrue);
      verifyNever(() => coordinator.switchMac(any()));
    });

    test('with nothing under way it connects the way Connect does', () async {
      when(() => coordinator.switchMac(any())).thenAnswer((call) async {
        connect(call.positionalArguments.single as TrustedDevice);
      });
      final outcome = await probes().secure(_pc('pc-1'));
      expect(outcome.ok, isTrue);
      expect(outcome.route, ConnectionRoute.relay);
      verify(() => coordinator.switchMac(any())).called(1);
    });

    test('says when there was no route at all, or why it failed', () async {
      when(() => coordinator.switchMac(any())).thenThrow(
        const TransportException(TransportErrorKind.noRoute, 'none'),
      );
      var outcome = await probes().secure(_pc('pc-1'));
      expect(outcome.ok, isFalse);
      expect(outcome.noRoute, isTrue);

      when(() => coordinator.switchMac(any())).thenThrow(
        const TransportException(TransportErrorKind.incompatibleVersion, 'v'),
      );
      outcome = await probes().secure(_pc('pc-1'));
      expect(outcome.reason, ConnectionLogReason.incompatibleVersion);
    });

    test('an attempt under way is waited for, never doubled', () async {
      final pc = _pc('pc-1');
      connecting.add(pc);
      final outcome = probes().secure(pc);
      await pumpEventQueue();
      connect(pc);
      expect((await outcome).ok, isTrue);
      verifyNever(() => coordinator.switchMac(any()));
      verifyNever(() => coordinator.resume());
    });

    test('a retry that is only waiting runs now, and its failure is named',
        () async {
      final pc = _pc('pc-1');
      active = pc;
      recovery.add(const ConnectionRecoveryState(isRecovering: true));
      final outcome = probes().secure(pc);
      await pumpEventQueue();
      verify(() => coordinator.resume()).called(1);
      // The woken attempt runs and fails.
      connecting.add(pc);
      log.record(
        ConnectionLogEntry(
          at: DateTime.now(),
          kind: ConnectionLogKind.relay,
          deviceId: 'pc-1',
          ok: false,
          reason: ConnectionLogReason.relayBridgeOffline,
        ),
      );
      connecting.add(null);
      final result = await outcome;
      expect(result.ok, isFalse);
      expect(result.reason, ConnectionLogReason.relayBridgeOffline);
      verifyNever(() => coordinator.switchMac(any()));
    });

    test('a wait that never ends times out', () async {
      final pc = _pc('pc-1');
      connecting.add(pc);
      final result = await probes().secure(pc);
      expect(result.ok, isFalse);
      expect(result.reason, ConnectionLogReason.timeout);
    });
  });

  test('the round trip is the verify the app already uses', () async {
    when(() => coordinator.verifyConnection()).thenAnswer((_) async => true);
    expect(await probes().roundTrip(), isNotNull);
    when(() => coordinator.verifyConnection()).thenAnswer((_) async => false);
    expect(await probes().roundTrip(), isNull);
  });

  test('the network, the routes and the relay ask their owners', () async {
    final selector = _Selector();
    final relay = _Relay();
    final network = _Network();
    final p = SessionConnectionCheckProbes(
      coordinator: coordinator,
      selector: selector,
      relayClient: relay,
      networkMonitor: network,
      log: log,
      bridge: () async => null,
      push: () async => const ConnectionPushFacts(
        available: false,
        hasToken: false,
        registered: false,
      ),
    );
    when(network.currentNetwork).thenAnswer((_) async => PhoneNetwork.wifi);
    when(() => selector.reach(any(), ConnectionRoute.lan))
        .thenAnswer((_) async => const []);
    when(() => relay.reach(any()))
        .thenAnswer((_) async => const Duration(milliseconds: 5));
    expect(await p.network(), PhoneNetwork.wifi);
    expect(await p.reach(_pc('pc-1'), ConnectionRoute.lan), isEmpty);
    expect(await p.reachRelay(_relay), const Duration(milliseconds: 5));
  });

  test('bridge and push failures read as unknown, never throw', () async {
    final p = probes(
      bridge: () async => throw StateError('no bridge'),
      push: () async => throw StateError('no plugin'),
    );
    expect(await p.bridge(), isNull);
    expect((await p.push()).available, isFalse);
    final ok = probes(
      bridge: () async => const ConnectionBridgeFacts(
        status: BridgeStatus(relayConnected: true, version: '1'),
      ),
    );
    expect((await ok.bridge())!.status.version, '1');
  });
}
