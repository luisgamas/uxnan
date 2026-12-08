import 'dart:async';

import 'package:collection/collection.dart';
import 'package:rxdart/rxdart.dart';
import 'package:uxnan/application/coordinators/session_coordinator.dart';
import 'package:uxnan/application/services/connection_checks.dart';
import 'package:uxnan/application/services/connection_log.dart';
import 'package:uxnan/core/errors/transport_exception.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/enums/phone_network.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/domain/value_objects/relay_endpoint.dart';
import 'package:uxnan/infrastructure/transport/connection_error_reason.dart';
import 'package:uxnan/infrastructure/transport/network_change_monitor.dart';
import 'package:uxnan/infrastructure/transport/relay_client.dart';
import 'package:uxnan/infrastructure/transport/transport_selector.dart';

/// The connection checks' probes over the app's real session
/// ([SessionCoordinator]), transport ([TransportSelector], [RelayClient]) and
/// network ([NetworkChangeMonitor]).
///
/// Every probe asks the component that owns the thing: the selector knocks on
/// the PC's addresses the way it dials them, the relay client asks the relay
/// what it runs, the coordinator opens (or hurries) the session and times
/// the round trip it already uses to test a connection. The bridge's status
/// and the push state come from their owners through [bridge] and [push].
class SessionConnectionCheckProbes implements ConnectionCheckProbes {
  /// Creates the probes. [settleTimeout] bounds the wait for a connection
  /// attempt already under way.
  SessionConnectionCheckProbes({
    required SessionCoordinator coordinator,
    required TransportSelector selector,
    required RelayClient relayClient,
    required NetworkChangeMonitor networkMonitor,
    required ConnectionLog log,
    required Future<ConnectionBridgeFacts?> Function() bridge,
    required Future<ConnectionPushFacts> Function() push,
    Duration settleTimeout = const Duration(seconds: 45),
  })  : _coordinator = coordinator,
        _selector = selector,
        _relayClient = relayClient,
        _networkMonitor = networkMonitor,
        _log = log,
        _bridge = bridge,
        _push = push,
        _settleTimeout = settleTimeout;

  final SessionCoordinator _coordinator;
  final TransportSelector _selector;
  final RelayClient _relayClient;
  final NetworkChangeMonitor _networkMonitor;
  final ConnectionLog _log;
  final Future<ConnectionBridgeFacts?> Function() _bridge;
  final Future<ConnectionPushFacts> Function() _push;
  final Duration _settleTimeout;

  bool _holds(String deviceId) =>
      _coordinator.connectedDevice?.macDeviceId == deviceId &&
      _coordinator.connectionPhase == ConnectionPhase.connected;

  @override
  ConnectionCheckSession session(String deviceId) {
    final live = _coordinator.connectedDevice;
    final connected = _coordinator.connectionPhase == ConnectionPhase.connected;
    return ConnectionCheckSession(
      connected: _holds(deviceId),
      route: _holds(deviceId) ? _coordinator.connectedRoute : null,
      otherPcLive: connected && live != null && live.macDeviceId != deviceId,
    );
  }

  @override
  Future<PhoneNetwork> network() => _networkMonitor.currentNetwork();

  @override
  Future<List<ConnectionLogEntry>> reach(
    TrustedDevice device,
    ConnectionRoute route,
  ) =>
      _selector.reach(device, route);

  @override
  Future<Duration> reachRelay(RelayEndpoint relay) => _relayClient.reach(relay);

  /// Opens [device]'s session the way *Connect* does
  /// (`SessionCoordinator.switchMac`) when nothing is under way. When an
  /// attempt at it is already running — or the reconnection loop is only
  /// waiting for its next try, which [SessionCoordinator.resume] runs now —
  /// it waits for that one instead of starting a second, which would race
  /// its handshake.
  @override
  Future<ConnectionSecureOutcome> secure(TrustedDevice device) async {
    final id = device.macDeviceId;
    if (_holds(id)) {
      return ConnectionSecureOutcome.secured(_coordinator.connectedRoute);
    }
    final since = DateTime.now();
    final connecting = await _coordinator.connectingDeviceStream.first;
    final recovery = await _coordinator.recoveryStateStream.first;
    final inFlight = connecting?.macDeviceId == id;
    final retrying =
        _coordinator.activeMac?.macDeviceId == id && recovery.isRecovering;
    if (inFlight || retrying) {
      if (!inFlight) unawaited(_coordinator.resume());
      return _settle(id, since, seenInFlight: inFlight);
    }
    try {
      await _coordinator.switchMac(device);
      return ConnectionSecureOutcome.secured(_coordinator.connectedRoute);
    } on Object catch (error) {
      if (error is TransportException &&
          error.kind == TransportErrorKind.noRoute) {
        return const ConnectionSecureOutcome.failed(noRoute: true);
      }
      return ConnectionSecureOutcome.failed(
        reason: connectionErrorReason(error),
      );
    }
  }

  /// Waits until the PC [deviceId]'s session is held (secured) or the
  /// attempt at it ended without one (failed, with the newest failure the
  /// log recorded about it since [since]).
  Future<ConnectionSecureOutcome> _settle(
    String deviceId,
    DateTime since, {
    required bool seenInFlight,
  }) async {
    var started = seenInFlight;
    final settled = Rx.combineLatest2(
      _coordinator.connectingDeviceStream,
      _coordinator.connectionPhaseStream,
      (TrustedDevice? connecting, ConnectionPhase phase) {
        if (_holds(deviceId)) return true;
        if (connecting?.macDeviceId == deviceId) {
          started = true;
          return null;
        }
        if (phase == ConnectionPhase.error) return false;
        return started ? false : null;
      },
    ).whereNotNull();
    try {
      if (await settled.first.timeout(_settleTimeout)) {
        return ConnectionSecureOutcome.secured(_coordinator.connectedRoute);
      }
    } on TimeoutException {
      return const ConnectionSecureOutcome.failed(
        reason: ConnectionLogReason.timeout,
      );
    }
    final attempt = [
      for (final entry in _log.of(deviceId))
        if (!entry.at.isBefore(since)) entry,
    ];
    return ConnectionSecureOutcome.failed(
      reason: attempt.lastWhereOrNull((e) => e.failed)?.reason,
      noRoute: attempt.any((e) => e.kind == ConnectionLogKind.noRoute),
    );
  }

  @override
  Future<Duration?> roundTrip() async {
    final clock = Stopwatch()..start();
    final answered = await _coordinator.verifyConnection();
    return answered ? clock.elapsed : null;
  }

  @override
  Future<ConnectionBridgeFacts?> bridge() async {
    try {
      return await _bridge();
    } on Object {
      return null;
    }
  }

  @override
  Future<ConnectionPushFacts> push() async {
    try {
      return await _push();
    } on Object {
      return const ConnectionPushFacts(
        available: false,
        hasToken: false,
        registered: false,
      );
    }
  }
}
