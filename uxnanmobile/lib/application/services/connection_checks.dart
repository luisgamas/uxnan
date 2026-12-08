import 'dart:async';

import 'package:uxnan/core/errors/relay_exception.dart';
import 'package:uxnan/domain/entities/bridge_status.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/enums/phone_network.dart';
import 'package:uxnan/domain/value_objects/bridge_update.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/domain/value_objects/relay_endpoint.dart';

/// What the phone's session looks like to the checks, at one moment.
class ConnectionCheckSession {
  /// Creates a [ConnectionCheckSession].
  const ConnectionCheckSession({
    required this.connected,
    this.route,
    this.otherPcLive = false,
  });

  /// Whether the phone holds this PC's session now.
  final bool connected;

  /// The route that session runs over, while [connected].
  final ConnectionRoute? route;

  /// Whether the phone holds **another** PC's session — which opening this
  /// one would end.
  final bool otherPcLive;
}

/// How asking for this PC's session went ([ConnectionCheckProbes.secure]).
class ConnectionSecureOutcome {
  /// The session is held, over [route].
  const ConnectionSecureOutcome.secured(this.route)
      : ok = true,
        noRoute = false,
        reason = null;

  /// It is not: [noRoute] when nothing was left to try (no direct address
  /// answered and the PC has no relay on), else [reason] when known.
  const ConnectionSecureOutcome.failed({this.reason, this.noRoute = false})
      : ok = false,
        route = null;

  /// Whether the session is held.
  final bool ok;

  /// The route it runs over.
  final ConnectionRoute? route;

  /// Why not, in the connection log's vocabulary.
  final ConnectionLogReason? reason;

  /// Whether there was no route at all.
  final bool noRoute;
}

/// What the connected bridge says about itself
/// ([ConnectionCheckProbes.bridge]).
class ConnectionBridgeFacts {
  /// Creates a [ConnectionBridgeFacts].
  const ConnectionBridgeFacts({required this.status, this.update});

  /// Its `bridge/status`, read again for the check.
  final BridgeStatus status;

  /// The freshest word on its own update — newer than [status]'s when the
  /// bridge has said something since — or `null` for a bridge that predates
  /// updating itself.
  final BridgeUpdate? update;
}

/// Where this phone's notifications stand ([ConnectionCheckProbes.push]).
class ConnectionPushFacts {
  /// Creates a [ConnectionPushFacts].
  const ConnectionPushFacts({
    required this.available,
    required this.hasToken,
    required this.registered,
    this.offReason,
  });

  /// Whether this build has a push service at all.
  final bool available;

  /// Whether the phone has a push token.
  final bool hasToken;

  /// Whether the token was registered with a bridge.
  final bool registered;

  /// Why the bridge said it will not push (`noGateway`, `disabled`, …), or
  /// `null` when it will.
  final String? offReason;
}

/// What the checks ask of the phone. Every probe is read-only towards a live
/// session: route probes open a socket and close it without a handshake, the
/// relay is asked over plain HTTPS, and [secure] opens a session only when
/// that ends none.
abstract interface class ConnectionCheckProbes {
  /// The session as it stands now, for the PC [deviceId].
  ConnectionCheckSession session(String deviceId);

  /// The kind of network the phone is on.
  Future<PhoneNetwork> network();

  /// One dial entry per stored address of [device] on [route] — empty when
  /// it has none there.
  Future<List<ConnectionLogEntry>> reach(
    TrustedDevice device,
    ConnectionRoute route,
  );

  /// How long [relay] took to say what it runs. Throws a [RelayException]:
  /// [RelayFailure.protocol] for a relay this app cannot speak to, anything
  /// else when it did not answer.
  Future<Duration> reachRelay(RelayEndpoint relay);

  /// Makes sure the phone holds [device]'s session: waits for an attempt
  /// already under way (hurrying a retry that is only waiting), or opens one
  /// when no attempt runs. Never called while another PC's session is live.
  Future<ConnectionSecureOutcome> secure(TrustedDevice device);

  /// How long an encrypted request took to reach the bridge and come back,
  /// or `null` when it did not (the session then reconnects on its own).
  Future<Duration?> roundTrip();

  /// The connected bridge's facts, or `null` when it could not be read.
  Future<ConnectionBridgeFacts?> bridge();

  /// Where notifications stand.
  Future<ConnectionPushFacts> push();
}

/// Runs every [ConnectionCheckKind] against one PC and reports each step as
/// a new [ConnectionCheckRun] — the same fixed rows updating in place, never
/// a growing list.
///
/// The network and the three routes run at once, then the session (which may
/// open one), then what needs that session: the round trip, then the
/// bridge's version and notifications together. A check that does not apply
/// is skipped and says why. A direct route that does not answer is a
/// failure only while no session is held: with one, it is a warning.
class ConnectionCheckRunner {
  /// Creates a runner over [probes]. A round trip slower than [slowRoundTrip]
  /// is a warning.
  ConnectionCheckRunner(
    this._probes, {
    this.slowRoundTrip = const Duration(seconds: 1),
  });

  final ConnectionCheckProbes _probes;

  /// Past this, a round trip works but is reported as slow.
  final Duration slowRoundTrip;

  /// Runs the checks against [device]. The first event has every check
  /// pending; the last has none running and [ConnectionCheckRun.running]
  /// false. Cancelling the subscription stops the run between steps.
  Stream<ConnectionCheckRun> run(TrustedDevice device) {
    late final _Run run;
    final out = StreamController<ConnectionCheckRun>(
      onListen: () => unawaited(_drive(device, run)),
      onCancel: () => run.cancelled = true,
    );
    run = _Run(out);
    return out.stream;
  }

  Future<void> _drive(TrustedDevice device, _Run run) async {
    try {
      run.emit(run.current);
      final initial = _probes.session(device.macDeviceId);
      await Future.wait([
        _network(run),
        _route(device, ConnectionRoute.lan, initial, run),
        _route(device, ConnectionRoute.tailscale, initial, run),
        _relay(device, initial, run),
      ]);
      if (run.cancelled) return;
      final secured = await _session(device, run);
      if (run.cancelled) return;
      if (secured != null && secured.ok) {
        // With the session held, a direct route that does not answer from
        // here is worth knowing (the phone is away from that network), not
        // a problem.
        for (final kind in const [
          ConnectionCheckKind.lan,
          ConnectionCheckKind.tailscale,
        ]) {
          final route = run.current[kind];
          if (route.state == ConnectionCheckState.failed) {
            run.set(route.withState(ConnectionCheckState.warning));
          }
        }
        await _overSession(run);
      } else {
        run
          ..set(_skipped(ConnectionCheckKind.roundTrip))
          ..set(
            secured?.reason == ConnectionLogReason.incompatibleVersion
                ? const ConnectionCheck(
                    kind: ConnectionCheckKind.bridge,
                    state: ConnectionCheckState.failed,
                    note: ConnectionCheckNote.incompatible,
                  )
                : _skipped(ConnectionCheckKind.bridge),
          );
        final push = await _probes.push();
        if (run.cancelled) return;
        run.set(
          push.available
              ? _skipped(ConnectionCheckKind.notifications)
              : const ConnectionCheck(
                  kind: ConnectionCheckKind.notifications,
                  state: ConnectionCheckState.skipped,
                  note: ConnectionCheckNote.pushUnavailable,
                ),
        );
      }
    } finally {
      await run.finish();
    }
  }

  /// What needs the session: the round trip, then the bridge's version and
  /// notifications together — and the relay check learns from the bridge
  /// whether the PC is on its relay.
  Future<void> _overSession(_Run run) async {
    run.set(run.current[ConnectionCheckKind.roundTrip].running);
    final roundTrip = await _roundTrip();
    if (run.cancelled) return;
    run
      ..set(roundTrip)
      ..set(run.current[ConnectionCheckKind.bridge].running)
      ..set(run.current[ConnectionCheckKind.notifications].running);
    final (bridge, push) = await (_probes.bridge(), _probes.push()).wait;
    if (run.cancelled) return;
    run
      ..set(bridgeCheck(bridge))
      ..set(pushCheck(push));
    final relay = run.current[ConnectionCheckKind.relay];
    if (bridge != null &&
        !bridge.status.relayConnected &&
        relay.state == ConnectionCheckState.passed) {
      run.set(
        ConnectionCheck(
          kind: ConnectionCheckKind.relay,
          state: ConnectionCheckState.warning,
          note: ConnectionCheckNote.relayPcAway,
          elapsed: relay.elapsed,
          inUse: relay.inUse,
        ),
      );
    }
  }

  static ConnectionCheck _skipped(ConnectionCheckKind kind) => ConnectionCheck(
        kind: kind,
        state: ConnectionCheckState.skipped,
        note: ConnectionCheckNote.needsSession,
      );

  Future<void> _network(_Run run) async {
    run.set(const ConnectionCheck(kind: ConnectionCheckKind.network).running);
    final network = await _probes.network();
    run.set(
      ConnectionCheck(
        kind: ConnectionCheckKind.network,
        state: network == PhoneNetwork.none
            ? ConnectionCheckState.failed
            : ConnectionCheckState.passed,
        note: switch (network) {
          PhoneNetwork.wifi => ConnectionCheckNote.wifi,
          PhoneNetwork.ethernet => ConnectionCheckNote.ethernet,
          PhoneNetwork.cellular => ConnectionCheckNote.cellular,
          PhoneNetwork.other => ConnectionCheckNote.otherNetwork,
          PhoneNetwork.none => ConnectionCheckNote.noNetwork,
        },
      ),
    );
  }

  Future<void> _route(
    TrustedDevice device,
    ConnectionRoute route,
    ConnectionCheckSession session,
    _Run run,
  ) async {
    final kind = route == ConnectionRoute.lan
        ? ConnectionCheckKind.lan
        : ConnectionCheckKind.tailscale;
    run.set(ConnectionCheck(kind: kind).running);
    final dials = await _probes.reach(device, route);
    run
      ..evidence(dials)
      ..set(
        routeCheck(
          kind,
          dials,
          inUse: session.connected && session.route == route,
        ),
      );
  }

  /// The outcome of a direct route from its [dials]: passed with the fastest
  /// answer when any address answered; skipped when there was none to dial;
  /// else failed — refused or not found only when every address said so,
  /// "no answer" otherwise.
  static ConnectionCheck routeCheck(
    ConnectionCheckKind kind,
    List<ConnectionLogEntry> dials, {
    bool inUse = false,
  }) {
    if (dials.isEmpty) {
      return ConnectionCheck(
        kind: kind,
        state: ConnectionCheckState.skipped,
        note: ConnectionCheckNote.noAddress,
      );
    }
    final answered = [
      for (final dial in dials)
        if (dial.ok ?? false) dial.elapsed ?? Duration.zero,
    ]..sort();
    if (answered.isNotEmpty) {
      return ConnectionCheck(
        kind: kind,
        state: ConnectionCheckState.passed,
        note: ConnectionCheckNote.answered,
        elapsed: answered.first,
        inUse: inUse,
      );
    }
    bool all(ConnectionLogReason reason) =>
        dials.every((d) => d.reason == reason);
    return ConnectionCheck(
      kind: kind,
      state: ConnectionCheckState.failed,
      note: all(ConnectionLogReason.refused)
          ? ConnectionCheckNote.refused
          : all(ConnectionLogReason.lookupFailed)
              ? ConnectionCheckNote.lookupFailed
              : ConnectionCheckNote.noAnswer,
      reason: dials.last.reason,
    );
  }

  Future<void> _relay(
    TrustedDevice device,
    ConnectionCheckSession session,
    _Run run,
  ) async {
    const kind = ConnectionCheckKind.relay;
    final relay = device.relay;
    if (relay == null || !relay.enabled) {
      run.set(
        ConnectionCheck(
          kind: kind,
          state: ConnectionCheckState.skipped,
          note: relay == null
              ? ConnectionCheckNote.relayNotSetUp
              : ConnectionCheckNote.relayOff,
        ),
      );
      return;
    }
    run.set(const ConnectionCheck(kind: kind).running);
    final clock = Stopwatch()..start();
    try {
      final elapsed = await _probes.reachRelay(relay);
      run.set(
        ConnectionCheck(
          kind: kind,
          state: ConnectionCheckState.passed,
          note: ConnectionCheckNote.relayAnswered,
          elapsed: elapsed,
          inUse: session.connected && session.route == ConnectionRoute.relay,
        ),
      );
    } on Object catch (error) {
      final outdated =
          error is RelayException && error.failure == RelayFailure.protocol;
      final reason = outdated
          ? ConnectionLogReason.relayProtocol
          : ConnectionLogReason.relayUnreachable;
      run
        ..evidence([
          ConnectionLogEntry(
            at: DateTime.now(),
            kind: ConnectionLogKind.relay,
            deviceId: device.macDeviceId,
            route: ConnectionRoute.relay,
            ok: false,
            reason: reason,
            elapsed: clock.elapsed,
          ),
        ])
        ..set(
          ConnectionCheck(
            kind: kind,
            state: ConnectionCheckState.failed,
            note: outdated
                ? ConnectionCheckNote.relayOutdated
                : ConnectionCheckNote.relayUnreachable,
            reason: reason,
          ),
        );
    }
  }

  /// The session check; returns how securing went, or `null` when it was not
  /// tried (another PC's session is live).
  Future<ConnectionSecureOutcome?> _session(
    TrustedDevice device,
    _Run run,
  ) async {
    const kind = ConnectionCheckKind.session;
    final now = _probes.session(device.macDeviceId);
    if (now.connected) {
      run.set(
        ConnectionCheck(
          kind: kind,
          state: ConnectionCheckState.passed,
          note: ConnectionCheckNote.secured,
          route: now.route,
        ),
      );
      return ConnectionSecureOutcome.secured(now.route);
    }
    if (now.otherPcLive) {
      run.set(
        const ConnectionCheck(
          kind: kind,
          state: ConnectionCheckState.skipped,
          note: ConnectionCheckNote.otherPcLive,
        ),
      );
      return null;
    }
    run.set(const ConnectionCheck(kind: kind).running);
    final outcome = await _probes.secure(device);
    run.set(
      ConnectionCheck(
        kind: kind,
        state: outcome.ok
            ? ConnectionCheckState.passed
            : ConnectionCheckState.failed,
        note: outcome.ok
            ? ConnectionCheckNote.secured
            : outcome.noRoute
                ? ConnectionCheckNote.noRoute
                : ConnectionCheckNote.sessionFailed,
        route: outcome.route,
        reason: outcome.reason,
      ),
    );
    return outcome;
  }

  Future<ConnectionCheck> _roundTrip() async {
    final elapsed = await _probes.roundTrip();
    return ConnectionCheck(
      kind: ConnectionCheckKind.roundTrip,
      state: elapsed == null
          ? ConnectionCheckState.failed
          : elapsed > slowRoundTrip
              ? ConnectionCheckState.warning
              : ConnectionCheckState.passed,
      note: elapsed == null
          ? ConnectionCheckNote.noReply
          : elapsed > slowRoundTrip
              ? ConnectionCheckNote.slowRoundTrip
              : ConnectionCheckNote.roundTrip,
      elapsed: elapsed,
    );
  }

  /// The bridge-version check from what the bridge said ([facts]): passed
  /// when it is up to date, a warning when an update waits, runs or failed,
  /// when it predates updating itself, or when it did not say.
  static ConnectionCheck bridgeCheck(ConnectionBridgeFacts? facts) {
    const kind = ConnectionCheckKind.bridge;
    final version = facts?.status.version;
    final update = facts?.update;
    if (facts == null || version == null) {
      return const ConnectionCheck(
        kind: kind,
        state: ConnectionCheckState.warning,
        note: ConnectionCheckNote.versionUnknown,
      );
    }
    ConnectionCheck warn(ConnectionCheckNote note, [String? latest]) =>
        ConnectionCheck(
          kind: kind,
          state: ConnectionCheckState.warning,
          note: note,
          version: version,
          latestVersion: latest,
        );
    return switch (update) {
      null => warn(ConnectionCheckNote.updateOnPc),
      BridgeUpdate(phase: BridgeUpdatePhase.updating) => warn(
          ConnectionCheckNote.updating,
          update.targetVersion ?? update.latestVersion,
        ),
      BridgeUpdate(phase: BridgeUpdatePhase.failed) =>
        warn(ConnectionCheckNote.updateFailed),
      BridgeUpdate(available: true) =>
        warn(ConnectionCheckNote.updateAvailable, update.latestVersion),
      _ => ConnectionCheck(
          kind: kind,
          state: ConnectionCheckState.passed,
          note: ConnectionCheckNote.upToDate,
          version: version,
        ),
    };
  }

  /// The notifications check from where push stands ([facts]), with the
  /// session held: passed once the PC took the token and will push, skipped
  /// in a build without push, a warning otherwise.
  static ConnectionCheck pushCheck(ConnectionPushFacts facts) {
    const kind = ConnectionCheckKind.notifications;
    ConnectionCheck of(ConnectionCheckState state, ConnectionCheckNote note) =>
        ConnectionCheck(kind: kind, state: state, note: note);
    const warning = ConnectionCheckState.warning;
    if (!facts.available) {
      return of(
        ConnectionCheckState.skipped,
        ConnectionCheckNote.pushUnavailable,
      );
    }
    if (!facts.hasToken) return of(warning, ConnectionCheckNote.noPushToken);
    if (!facts.registered) {
      return of(warning, ConnectionCheckNote.pushNotRegistered);
    }
    return switch (facts.offReason) {
      null => of(
          ConnectionCheckState.passed,
          ConnectionCheckNote.pushRegistered,
        ),
      'noGateway' => of(warning, ConnectionCheckNote.pushNoGateway),
      'disabled' => of(warning, ConnectionCheckNote.pushOffOnPc),
      _ => of(warning, ConnectionCheckNote.pushOff),
    };
  }
}

/// One run's moving state: the latest snapshot, whether the listener left,
/// and the stream it all goes to.
class _Run {
  _Run(this._out);

  final StreamController<ConnectionCheckRun> _out;
  bool cancelled = false;
  ConnectionCheckRun current = ConnectionCheckRun(
    checks: ConnectionCheckRun.idle().checks,
    running: true,
  );

  void emit(ConnectionCheckRun next) {
    current = next;
    if (!cancelled) _out.add(next);
  }

  /// Replaces the check of [check]'s kind.
  void set(ConnectionCheck check) => emit(current.withCheck(check));

  /// Adds what a probe found to the evidence.
  void evidence(List<ConnectionLogEntry> entries) =>
      emit(current.withEvidence(entries));

  /// Says the run is over and closes the stream.
  Future<void> finish() async {
    if (cancelled) return;
    emit(
      ConnectionCheckRun(
        checks: current.checks,
        evidence: current.evidence,
        finishedAt: DateTime.now(),
      ),
    );
    await _out.close();
  }
}
