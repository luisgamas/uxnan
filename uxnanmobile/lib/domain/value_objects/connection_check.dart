import 'package:equatable/equatable.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

/// One of the fixed checks of the phone's connection to a PC, in the order the
/// connection details screen shows them. Every run has every one of them —
/// the list never grows; a check that does not apply is
/// [ConnectionCheckState.skipped] and says why.
enum ConnectionCheckKind {
  /// Which network the phone is on, if any.
  network,

  /// Whether the PC's address on the local network answers.
  lan,

  /// Whether the PC's address on the user's Tailscale tailnet answers.
  tailscale,

  /// Whether the user's relay answers, speaks this app's protocol and has
  /// the PC's bridge on it.
  relay,

  /// Whether the phone holds an end-to-end encrypted session with the PC —
  /// trying to open one when none is held and nothing else would be
  /// disturbed.
  session,

  /// How long a request takes to reach the bridge and come back.
  roundTrip,

  /// The bridge's version: up to date, an update waiting, or one this app
  /// cannot talk to.
  bridge,

  /// Whether the PC can send this phone notifications in the background.
  notifications,
}

/// Where a [ConnectionCheck] stands.
enum ConnectionCheckState {
  /// Waiting for an earlier check it depends on.
  pending,

  /// Running now.
  running,

  /// Fine.
  passed,

  /// Works, but something is worth knowing (slow, an update waiting, push
  /// off on the PC).
  warning,

  /// Does not work.
  failed,

  /// Does not apply here (no such address, nothing to test it over).
  skipped;

  /// Whether the check has an outcome.
  bool get settled => index >= passed.index;
}

/// What a check found, in a closed vocabulary: the screen words it in the
/// person's language, the copied report names it as it is. No address, name,
/// key or code ever travels in a note.
enum ConnectionCheckNote {
  /// [ConnectionCheckKind.network]: on a Wi-Fi.
  wifi,

  /// [ConnectionCheckKind.network]: on a wired network.
  ethernet,

  /// [ConnectionCheckKind.network]: on mobile data only.
  cellular,

  /// [ConnectionCheckKind.network]: on another kind of link.
  otherNetwork,

  /// [ConnectionCheckKind.network]: on no network at all.
  noNetwork,

  /// A direct route: an address answered ([ConnectionCheck.elapsed]).
  answered,

  /// A direct route: the PC has no address on it.
  noAddress,

  /// A direct route: the address answered that nothing listens there.
  refused,

  /// A direct route: nothing answered in time, or the address cannot be
  /// reached from this network.
  noAnswer,

  /// A direct route: the address's name could not be resolved.
  lookupFailed,

  /// The relay: the PC has none set up.
  relayNotSetUp,

  /// The relay: the PC has one but does not serve phones through it now.
  relayOff,

  /// The relay: it answered ([ConnectionCheck.elapsed]).
  relayAnswered,

  /// The relay: it answered, but the PC's bridge is not connected to it, so
  /// it could not put the phone through from another network.
  relayPcAway,

  /// The relay: it did not answer.
  relayUnreachable,

  /// The relay: it answered with a protocol this app does not speak — it
  /// needs updating from its bridge.
  relayOutdated,

  /// The session: held, end-to-end encrypted, over [ConnectionCheck.route].
  secured,

  /// The session: the phone holds another PC's session; opening this one
  /// would end that, so it is not tried.
  otherPcLive,

  /// The session: no direct address answered and the PC has no relay on.
  noRoute,

  /// The session: the attempt failed ([ConnectionCheck.reason] says how).
  sessionFailed,

  /// The round trip: it came back ([ConnectionCheck.elapsed]).
  roundTrip,

  /// The round trip: it came back, slowly ([ConnectionCheck.elapsed]).
  slowRoundTrip,

  /// The round trip: the bridge did not answer; the session reconnects.
  noReply,

  /// The bridge: up to date ([ConnectionCheck.version]).
  upToDate,

  /// The bridge: [ConnectionCheck.latestVersion] is available.
  updateAvailable,

  /// The bridge: it is updating itself to [ConnectionCheck.latestVersion].
  updating,

  /// The bridge: its last update did not install.
  updateFailed,

  /// The bridge: it predates updating itself, so it is updated on the PC.
  updateOnPc,

  /// The bridge: it and this app speak different secure-protocol versions.
  incompatible,

  /// The bridge: it did not say which version it runs.
  versionUnknown,

  /// Notifications: this build of the app has no push service.
  pushUnavailable,

  /// Notifications: the phone has no push token (yet).
  noPushToken,

  /// Notifications: registered with the PC, which will push.
  pushRegistered,

  /// Notifications: not registered with the PC yet.
  pushNotRegistered,

  /// Notifications: the PC has no push gateway configured.
  pushNoGateway,

  /// Notifications: background push is switched off on the PC.
  pushOffOnPc,

  /// Notifications: the PC will not push, for a reason this app does not
  /// know.
  pushOff,

  /// Needs the session this check runs over, and there is none.
  needsSession,
}

/// The state and outcome of one check.
class ConnectionCheck extends Equatable {
  /// Creates a [ConnectionCheck].
  const ConnectionCheck({
    required this.kind,
    this.state = ConnectionCheckState.pending,
    this.note,
    this.elapsed,
    this.route,
    this.reason,
    this.version,
    this.latestVersion,
    this.inUse = false,
  });

  /// Which check.
  final ConnectionCheckKind kind;

  /// Where it stands.
  final ConnectionCheckState state;

  /// What it found, once it has an outcome.
  final ConnectionCheckNote? note;

  /// How long it took (an answer, a round trip).
  final Duration? elapsed;

  /// The route it is about (the session's), when that matters.
  final ConnectionRoute? route;

  /// Why it failed, in the connection log's vocabulary.
  final ConnectionLogReason? reason;

  /// The bridge version it read.
  final String? version;

  /// The newest bridge version, when one is waiting.
  final String? latestVersion;

  /// Whether this is the route the live session runs over.
  final bool inUse;

  /// A copy of this check running.
  ConnectionCheck get running =>
      ConnectionCheck(kind: kind, state: ConnectionCheckState.running);

  /// A copy with the same outcome in another [state].
  ConnectionCheck withState(ConnectionCheckState state) => ConnectionCheck(
        kind: kind,
        state: state,
        note: note,
        elapsed: elapsed,
        route: route,
        reason: reason,
        version: version,
        latestVersion: latestVersion,
        inUse: inUse,
      );

  @override
  List<Object?> get props => [
        kind,
        state,
        note,
        elapsed,
        route,
        reason,
        version,
        latestVersion,
        inUse,
      ];
}

/// One run of every [ConnectionCheckKind] against a PC: each check where it
/// stands, plus what the route probes found as connection-log entries
/// ([evidence]) — kept in memory only, never added to the log, and read
/// together with the log by the diagnosis.
class ConnectionCheckRun extends Equatable {
  /// Creates a [ConnectionCheckRun].
  const ConnectionCheckRun({
    required this.checks,
    this.evidence = const [],
    this.running = false,
    this.finishedAt,
  });

  /// A run that has not started: every check pending.
  factory ConnectionCheckRun.idle() => ConnectionCheckRun(
        checks: [
          for (final kind in ConnectionCheckKind.values)
            ConnectionCheck(kind: kind),
        ],
      );

  /// Every check, in [ConnectionCheckKind] order.
  final List<ConnectionCheck> checks;

  /// What the route probes found, as entries of the connection log's kind
  /// ([ConnectionLogKind.dial], [ConnectionLogKind.relay]).
  final List<ConnectionLogEntry> evidence;

  /// Whether the run is still going.
  final bool running;

  /// When the last run ended, on this phone's clock; `null` before any.
  final DateTime? finishedAt;

  /// The check of [kind].
  ConnectionCheck operator [](ConnectionCheckKind kind) => checks[kind.index];

  /// How many checks failed.
  int get failures =>
      checks.where((c) => c.state == ConnectionCheckState.failed).length;

  /// How many checks passed with something worth knowing.
  int get warnings =>
      checks.where((c) => c.state == ConnectionCheckState.warning).length;

  /// How many checks passed.
  int get passes =>
      checks.where((c) => c.state == ConnectionCheckState.passed).length;

  /// A copy with the check of its kind replaced by [check].
  ConnectionCheckRun withCheck(ConnectionCheck check) => ConnectionCheckRun(
        checks: [
          for (final c in checks)
            if (c.kind == check.kind) check else c,
        ],
        evidence: evidence,
        running: running,
        finishedAt: finishedAt,
      );

  /// A copy with [entries] added to the [evidence].
  ConnectionCheckRun withEvidence(List<ConnectionLogEntry> entries) =>
      ConnectionCheckRun(
        checks: checks,
        evidence: [...evidence, ...entries],
        running: running,
        finishedAt: finishedAt,
      );

  @override
  List<Object?> get props => [checks, evidence, running, finishedAt];
}
