import 'package:equatable/equatable.dart';
import 'package:uxnan/domain/enums/connection_route.dart';

/// Where the transport writes what it tried ([ConnectionLogEntry]); the
/// application's connection log in the app, a list in a test.
typedef ConnectionLogSink = void Function(ConnectionLogEntry entry);

/// What one entry of the connection log records.
enum ConnectionLogKind {
  /// Something started a connection attempt ([ConnectionLogReason] says
  /// what: the app came back, the network changed, a manual retry…).
  trigger,

  /// A direct address of the PC was dialed; [ConnectionLogEntry.ok] says
  /// whether its socket opened.
  dial,

  /// The PC announced itself on the network the phone is on (mDNS).
  nearby,

  /// The end-to-end handshake over a route ended, well or not.
  handshake,

  /// The user's relay was asked to put the phone through to the PC.
  relay,

  /// No direct address passed and the PC has no relay switched on: there
  /// was nothing else to try.
  noRoute,

  /// The session is live over [ConnectionLogEntry.route].
  connected,

  /// A live session was lost.
  lost,

  /// The next reconnection attempt is scheduled.
  retry,

  /// The reconnection attempts ran out; only the person can start another.
  gaveUp,

  /// A round trip to the bridge over the live session (a manual test).
  probe,
}

/// Why, in a closed vocabulary — never an exception's own text, which can
/// carry an address or a relay's routing path.
enum ConnectionLogReason {
  /// The app came back to the foreground.
  appResumed,

  /// The phone's network changed.
  networkChanged,

  /// The person asked for it.
  userAction,

  /// The step did not finish in time.
  timeout,

  /// The address answered that nothing listens there.
  refused,

  /// The address cannot be reached from the network the phone is on.
  unreachable,

  /// The address's name could not be resolved.
  lookupFailed,

  /// The other end closed the socket.
  closed,

  /// The PC closed the connection during the handshake, before answering it
  /// — what a bridge does to a phone it no longer trusts.
  closedDuringHandshake,

  /// The device that answered is not the PC this phone paired with.
  identityMismatch,

  /// The handshake had expired by the time it arrived — the phone's clock
  /// and the PC's disagree.
  clockSkew,

  /// The bridge and the app speak different secure-protocol versions.
  incompatibleVersion,

  /// The relay or the handshake failed in a way not named above.
  other,

  /// The relay could not authenticate the phone (close code 4001).
  relayAuthFailed,

  /// The relay got no authentication in time (4002).
  relayAuthTimeout,

  /// The relay does not know this phone as paired (4003).
  relayNotAllowed,

  /// The PC's bridge is not connected to its relay (4004).
  relayBridgeOffline,

  /// The bridge did not answer the relay in time (4005).
  relayBridgeTimeout,

  /// The bridge's end of the channel went away (4006).
  relayPeerClosed,

  /// A newer connection replaced this one (4009).
  relayReplaced,

  /// The bridge removed this phone from the phones it trusts (4010).
  relayRevoked,

  /// Too many phones are connected through the relay (4011).
  relayFull,

  /// The relay could not be reached at all.
  relayUnreachable,

  /// The relay answered something this app does not understand.
  relayProtocol,
}

/// One redacted event of the phone's connection to a PC: which route was
/// tried, how it ended and how long it took.
///
/// It carries **no** address, key, token, pairing code, relay path or
/// message content — only the kind of route, a [ConnectionLogReason] from a
/// closed vocabulary and timings — so the whole log can be copied for
/// support as it is. [deviceId] names the PC it is about so each PC has its
/// own history; it stays on the phone and is left out of the copied text.
class ConnectionLogEntry extends Equatable {
  /// Creates a [ConnectionLogEntry].
  const ConnectionLogEntry({
    required this.at,
    required this.kind,
    this.deviceId,
    this.route,
    this.ok,
    this.reason,
    this.elapsed,
    this.announced = false,
    this.attempt,
    this.maxAttempts,
  });

  /// Decodes an entry stored by [toJson]; `null` when it is not one (an
  /// entry of a newer app, or damaged).
  static ConnectionLogEntry? fromJson(Object? json) {
    if (json is! Map<String, dynamic>) return null;
    final at = json['at'];
    final kind = _byName(ConnectionLogKind.values, json['kind']);
    if (at is! int || kind == null) return null;
    final elapsed = json['elapsedMs'];
    return ConnectionLogEntry(
      at: DateTime.fromMillisecondsSinceEpoch(at),
      kind: kind,
      deviceId: json['deviceId'] as String?,
      route: ConnectionRoute.fromWire(json['route']),
      ok: json['ok'] as bool?,
      reason: _byName(ConnectionLogReason.values, json['reason']),
      elapsed: elapsed is int ? Duration(milliseconds: elapsed) : null,
      announced: json['announced'] == true,
      attempt: json['attempt'] as int?,
      maxAttempts: json['maxAttempts'] as int?,
    );
  }

  /// When it happened, on this phone's clock.
  final DateTime at;

  /// What happened.
  final ConnectionLogKind kind;

  /// The PC it is about (`TrustedDevice.macDeviceId`), when known.
  final String? deviceId;

  /// The route it went over, when it is about one.
  final ConnectionRoute? route;

  /// Whether the step succeeded, for a step that can fail.
  final bool? ok;

  /// Why — what started it, or why it failed.
  final ConnectionLogReason? reason;

  /// How long the step took (a dial, a handshake, a probe), or how long the
  /// next attempt waits ([ConnectionLogKind.retry]).
  final Duration? elapsed;

  /// For a dial: the address came from the PC's announcement on this network
  /// rather than from what the phone stored.
  final bool announced;

  /// For a retry: which attempt is next, and of how many.
  final int? attempt;

  /// See [attempt].
  final int? maxAttempts;

  /// Whether this entry records a failure.
  bool get failed => ok == false;

  /// Encodes this entry for the phone's own storage.
  Map<String, dynamic> toJson() => {
        'at': at.millisecondsSinceEpoch,
        'kind': kind.name,
        if (deviceId != null) 'deviceId': deviceId,
        if (route != null) 'route': route!.name,
        if (ok != null) 'ok': ok,
        if (reason != null) 'reason': reason!.name,
        if (elapsed != null) 'elapsedMs': elapsed!.inMilliseconds,
        if (announced) 'announced': true,
        if (attempt != null) 'attempt': attempt,
        if (maxAttempts != null) 'maxAttempts': maxAttempts,
      };

  @override
  List<Object?> get props => [
        at,
        kind,
        deviceId,
        route,
        ok,
        reason,
        elapsed,
        announced,
        attempt,
        maxAttempts,
      ];
}

T? _byName<T extends Enum>(List<T> values, Object? name) {
  for (final value in values) {
    if (value.name == name) return value;
  }
  return null;
}
