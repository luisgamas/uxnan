import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/services/connection_diagnosis.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

ConnectionLogEntry _e(
  ConnectionLogKind kind, {
  ConnectionRoute? route,
  bool? ok,
  ConnectionLogReason? reason,
}) =>
    ConnectionLogEntry(
      at: DateTime(2026, 12, 5),
      kind: kind,
      deviceId: 'pc',
      route: route,
      ok: ok,
      reason: reason,
    );

ConnectionLogEntry _dial(ConnectionLogReason? reason, {bool ok = false}) => _e(
      ConnectionLogKind.dial,
      route: ConnectionRoute.lan,
      ok: ok,
      reason: reason,
    );

ConnectionLogEntry _relay(ConnectionLogReason reason) => _e(
      ConnectionLogKind.relay,
      route: ConnectionRoute.relay,
      ok: false,
      reason: reason,
    );

ConnectionLogEntry _handshake(ConnectionLogReason? reason, {bool ok = false}) =>
    _e(
      ConnectionLogKind.handshake,
      route: ConnectionRoute.lan,
      ok: ok,
      reason: reason,
    );

ConnectionCause _diagnose(
  List<ConnectionLogEntry> entries, {
  bool connected = false,
  bool hasRelay = true,
}) =>
    diagnoseConnection(entries, connected: connected, hasRelay: hasRelay);

void main() {
  test('connected wins over any past failure', () {
    expect(
      _diagnose([_dial(ConnectionLogReason.timeout)], connected: true),
      ConnectionCause.connected,
    );
  });

  test('an empty log, or one with no failure, has nothing to say', () {
    expect(_diagnose(const []), ConnectionCause.noAttempts);
    expect(
      _diagnose([_e(ConnectionLogKind.trigger)]),
      ConnectionCause.noAttempts,
    );
  });

  test('only what happened since the last connection counts', () {
    expect(
      _diagnose([
        _relay(ConnectionLogReason.relayRevoked),
        _e(ConnectionLogKind.connected, ok: true),
        _dial(ConnectionLogReason.timeout),
      ]),
      ConnectionCause.pcUnreachable,
    );
  });

  test('LAN unreachable and no relay: different networks', () {
    expect(
      _diagnose(
        [_dial(ConnectionLogReason.timeout), _e(ConnectionLogKind.noRoute)],
        hasRelay: false,
      ),
      ConnectionCause.differentNetworks,
    );
  });

  test('a phone the PC no longer trusts', () {
    expect(
      _diagnose([_relay(ConnectionLogReason.relayRevoked)]),
      ConnectionCause.phoneRemoved,
    );
    expect(
      _diagnose([_relay(ConnectionLogReason.relayNotAllowed)]),
      ConnectionCause.phoneRemoved,
    );
    // On the LAN the bridge closes the socket before answering the hello.
    expect(
      _diagnose([
        _dial(null, ok: true),
        _handshake(ConnectionLogReason.closedDuringHandshake),
      ]),
      ConnectionCause.phoneRemoved,
    );
    // ...but not when a handshake elsewhere succeeded.
    expect(
      _diagnose([
        _handshake(ConnectionLogReason.closedDuringHandshake),
        _handshake(null, ok: true),
        _relay(ConnectionLogReason.relayBridgeOffline),
      ]),
      ConnectionCause.pcOffline,
    );
  });

  test('stated refusals map to their cause', () {
    expect(
      _diagnose([_handshake(ConnectionLogReason.incompatibleVersion)]),
      ConnectionCause.incompatibleVersion,
    );
    expect(
      _diagnose([_handshake(ConnectionLogReason.clockSkew)]),
      ConnectionCause.clockSkew,
    );
    expect(
      _diagnose([_handshake(ConnectionLogReason.identityMismatch)]),
      ConnectionCause.otherDeviceAnswered,
    );
    expect(
      _diagnose([_relay(ConnectionLogReason.relayFull)]),
      ConnectionCause.relayFull,
    );
    expect(
      _diagnose([_relay(ConnectionLogReason.relayBridgeTimeout)]),
      ConnectionCause.pcOffline,
    );
  });

  test('seen on this Wi-Fi but never answered: the network isolates it', () {
    expect(
      _diagnose([
        _e(ConnectionLogKind.nearby),
        _dial(ConnectionLogReason.timeout),
        _e(ConnectionLogKind.noRoute),
      ]),
      ConnectionCause.sameNetworkBlocked,
    );
  });

  test('every address refused: the bridge is not listening', () {
    expect(
      _diagnose([
        _dial(ConnectionLogReason.refused),
        _dial(ConnectionLogReason.refused),
        _relay(ConnectionLogReason.relayUnreachable),
      ]),
      ConnectionCause.bridgeNotListening,
    );
  });

  test('silence everywhere including the relay: the phone is offline', () {
    expect(
      _diagnose([
        _dial(ConnectionLogReason.unreachable),
        _relay(ConnectionLogReason.relayUnreachable),
      ]),
      ConnectionCause.phoneOffline,
    );
    expect(
      _diagnose([_relay(ConnectionLogReason.relayUnreachable)]),
      ConnectionCause.phoneOffline,
    );
  });

  test('direct addresses time out: the PC did not answer', () {
    expect(
      _diagnose([_dial(ConnectionLogReason.timeout)]),
      ConnectionCause.pcUnreachable,
    );
  });

  test('anything else is unknown', () {
    expect(
      _diagnose([_relay(ConnectionLogReason.relayProtocol)]),
      ConnectionCause.unknown,
    );
  });
}
