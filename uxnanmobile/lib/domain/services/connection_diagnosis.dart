import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

/// The most likely reason the phone cannot reach a PC, read from its
/// connection log ([diagnoseConnection]).
enum ConnectionCause {
  /// The phone is connected to the PC; nothing to fix.
  connected,

  /// Nothing has been tried since the log began (or it was cleared).
  noAttempts,

  /// The bridge and the app speak different secure-protocol versions.
  incompatibleVersion,

  /// The PC no longer trusts this phone: it was removed from the PC's paired
  /// devices, or the PC was paired again from scratch.
  phoneRemoved,

  /// The handshake had expired on arrival: the phone's clock and the PC's
  /// disagree.
  clockSkew,

  /// A device answered at the PC's address, but not the PC this phone
  /// paired with (the address now belongs to another machine).
  otherDeviceAnswered,

  /// The user's relay is full: too many phones connected through it.
  relayFull,

  /// The relay is up but the PC's bridge is not connected to it — the PC is
  /// off, asleep or its bridge is stopped.
  pcOffline,

  /// The PC announced itself on this Wi-Fi, yet none of its addresses
  /// answered — a network that keeps its devices apart, or a firewall.
  sameNetworkBlocked,

  /// The PC's address answered that nothing listens there: the PC is on,
  /// the bridge is not running (or listens elsewhere).
  bridgeNotListening,

  /// No direct address answered and the PC has no remote access (relay):
  /// the phone and the PC are on different networks.
  differentNetworks,

  /// Neither the PC nor the relay could be reached: this phone seems to have
  /// no working connection.
  phoneOffline,

  /// The PC did not answer in time on any route — it may be asleep, off, or
  /// on a network the phone cannot reach.
  pcUnreachable,

  /// The log does not point at one cause.
  unknown,
}

/// Reads the [entries] of one PC's connection log (oldest first) and says the
/// most likely reason the phone cannot reach it. Pure and rule-based: the
/// same log always gives the same answer.
///
/// Only what happened since the phone was last connected counts — an old
/// failure that a later success settled says nothing about today. [connected]
/// is whether the phone holds the PC's session now; [hasRelay] whether the PC
/// has remote access (its relay) switched on, as the phone last heard.
///
/// The rules go from the most specific evidence to the most general: a
/// refusal the bridge or the relay stated outright beats anything inferred
/// from silence.
ConnectionCause diagnoseConnection(
  List<ConnectionLogEntry> entries, {
  required bool connected,
  required bool hasRelay,
}) {
  if (connected) return ConnectionCause.connected;
  var start = 0;
  for (var i = entries.length - 1; i >= 0; i--) {
    if (entries[i].kind == ConnectionLogKind.connected) {
      start = i + 1;
      break;
    }
  }
  final recent = entries.sublist(start);
  final failures = recent.where((e) => e.failed).toList();
  final sawNoRoute = recent.any((e) => e.kind == ConnectionLogKind.noRoute);
  if (failures.isEmpty && !sawNoRoute) return ConnectionCause.noAttempts;

  bool any(ConnectionLogReason reason) =>
      failures.any((e) => e.reason == reason);
  bool anyOf(Set<ConnectionLogReason> reasons) =>
      failures.any((e) => reasons.contains(e.reason));

  if (any(ConnectionLogReason.incompatibleVersion)) {
    return ConnectionCause.incompatibleVersion;
  }
  final handshakeSucceeded = recent.any(
    (e) => e.kind == ConnectionLogKind.handshake && (e.ok ?? false),
  );
  if (anyOf(const {
        ConnectionLogReason.relayRevoked,
        ConnectionLogReason.relayNotAllowed,
        ConnectionLogReason.relayAuthFailed,
      }) ||
      (any(ConnectionLogReason.closedDuringHandshake) && !handshakeSucceeded)) {
    return ConnectionCause.phoneRemoved;
  }
  if (any(ConnectionLogReason.clockSkew)) return ConnectionCause.clockSkew;
  if (any(ConnectionLogReason.identityMismatch)) {
    return ConnectionCause.otherDeviceAnswered;
  }
  if (any(ConnectionLogReason.relayFull)) return ConnectionCause.relayFull;
  if (anyOf(const {
    ConnectionLogReason.relayBridgeOffline,
    ConnectionLogReason.relayBridgeTimeout,
    ConnectionLogReason.relayPeerClosed,
  })) {
    return ConnectionCause.pcOffline;
  }

  final dials = recent.where((e) => e.kind == ConnectionLogKind.dial).toList();
  final dialAnswered = dials.any((e) => e.ok ?? false);
  final seenNearby = recent.any((e) => e.kind == ConnectionLogKind.nearby);
  if (seenNearby && !dialAnswered) return ConnectionCause.sameNetworkBlocked;
  if (dials.isNotEmpty &&
      dials.every((e) => e.reason == ConnectionLogReason.refused)) {
    return ConnectionCause.bridgeNotListening;
  }
  if (sawNoRoute && !hasRelay) return ConnectionCause.differentNetworks;

  const silence = {
    ConnectionLogReason.timeout,
    ConnectionLogReason.unreachable,
    ConnectionLogReason.lookupFailed,
  };
  final relayUnreachable = failures.any(
    (e) =>
        e.kind == ConnectionLogKind.relay &&
        e.reason == ConnectionLogReason.relayUnreachable,
  );
  final directSilent = dials.isEmpty ||
      dials.every((e) => e.failed && silence.contains(e.reason));
  if (relayUnreachable && directSilent) return ConnectionCause.phoneOffline;
  if (dials.isNotEmpty && directSilent) return ConnectionCause.pcUnreachable;
  return ConnectionCause.unknown;
}
