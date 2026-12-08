import 'dart:async';

import 'package:rxdart/rxdart.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/entities/connection_recovery_state.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/repositories/i_connection_log_repository.dart';
import 'package:uxnan/domain/services/connection_diagnosis.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

/// The phone's connection log: the last [capacity] steps of reaching its PCs
/// — routes tried, handshakes, the relay's answers, sessions gained and lost,
/// retries — kept across app runs so "why can't I connect?" has an answer
/// after the fact.
///
/// The one place the log lives. The transport writes what it tries
/// ([record], through `DirectTransportSelector`), [ConnectionLogRecorder]
/// writes what the session does, and the connection details screens read it
/// (the connection checks never write to it: they test, they do not connect).
/// Every entry is redacted by construction ([ConnectionLogEntry]): there is
/// nothing to scrub before it is shown or copied.
class ConnectionLog {
  /// Creates a log kept by [repository], holding at most [capacity] entries
  /// and writing them back [persistDelay] after the last change (a burst of
  /// steps is one write).
  ConnectionLog({
    IConnectionLogRepository? repository,
    this.capacity = 200,
    Duration persistDelay = const Duration(seconds: 2),
  })  : _repository = repository,
        _persistDelay = persistDelay;

  /// How many entries are kept; the oldest go first.
  final int capacity;

  final IConnectionLogRepository? _repository;
  final Duration _persistDelay;
  final BehaviorSubject<List<ConnectionLogEntry>> _entries =
      BehaviorSubject<List<ConnectionLogEntry>>.seeded(const []);
  Timer? _persist;
  bool _loaded = false;

  /// Every entry, oldest first, replayed on listen.
  Stream<List<ConnectionLogEntry>> get stream => _entries.stream;

  /// Every entry, oldest first.
  List<ConnectionLogEntry> get entries => _entries.value;

  /// The entries about the PC [deviceId], oldest first.
  List<ConnectionLogEntry> of(String deviceId) => [
        for (final e in entries)
          if (e.deviceId == deviceId) e,
      ];

  /// Reads what earlier runs stored, before anything this run recorded.
  Future<void> load() async {
    if (_loaded) return;
    _loaded = true;
    final repository = _repository;
    if (repository == null) return;
    try {
      final stored = await repository.read();
      if (_entries.isClosed) return;
      _publish([...stored, ...entries]);
    } on Object catch (error, stackTrace) {
      AppLogger.warn('Reading the connection log failed', error, stackTrace);
    }
  }

  /// Adds [entry] at the end.
  void record(ConnectionLogEntry entry) {
    if (_entries.isClosed) return;
    _publish([...entries, entry]);
    _schedulePersist();
  }

  /// Forgets every entry, here and in storage.
  Future<void> clear() async {
    if (_entries.isClosed) return;
    _publish(const []);
    _persist?.cancel();
    await _write();
  }

  /// Writes anything pending and stops.
  Future<void> dispose() async {
    if (_persist?.isActive ?? false) {
      _persist!.cancel();
      await _write();
    }
    await _entries.close();
  }

  void _publish(List<ConnectionLogEntry> next) {
    _entries.add(
      next.length > capacity
          ? List.unmodifiable(next.sublist(next.length - capacity))
          : List.unmodifiable(next),
    );
  }

  void _schedulePersist() {
    if (_repository == null) return;
    _persist?.cancel();
    _persist = Timer(_persistDelay, () => unawaited(_write()));
  }

  Future<void> _write() async {
    final repository = _repository;
    if (repository == null) return;
    try {
      await repository.write(entries);
    } on Object catch (error, stackTrace) {
      AppLogger.warn('Writing the connection log failed', error, stackTrace);
    }
  }
}

/// Writes what the session does to the [ConnectionLog]: a session gained
/// (and over which route), a session lost, the next retry and its wait, and
/// the attempts running out. It reads only the session's public state, so
/// the session itself knows nothing about the log.
class ConnectionLogRecorder {
  /// Creates a recorder writing to [log].
  ConnectionLogRecorder(this._log);

  final ConnectionLog _log;
  final List<StreamSubscription<Object?>> _subscriptions = [];
  ConnectionPhase? _phase;
  TrustedDevice? _active;
  TrustedDevice? _connected;
  ConnectionRoute? _route;
  int _lastRetry = 0;

  /// Starts following the session through its streams.
  void start({
    required Stream<ConnectionPhase> phases,
    required Stream<ConnectionRecoveryState> recovery,
    required Stream<TrustedDevice?> activeDevice,
    required Stream<TrustedDevice?> connectedDevice,
    required Stream<ConnectionRoute?> connectedRoute,
  }) {
    _subscriptions.addAll([
      activeDevice.listen((device) => _active = device),
      connectedDevice.listen((device) => _connected = device ?? _connected),
      connectedRoute.listen((route) => _route = route),
      phases.listen(_onPhase),
      recovery.listen(_onRecovery),
    ]);
  }

  /// Records a [ConnectionLogKind.trigger] for [reason] — the app came back,
  /// the network changed, the person asked — about the active PC. The app
  /// coming back is recorded only while it is not connected: a phone that is
  /// opened all day would otherwise fill the log with resumes that changed
  /// nothing.
  void trigger(ConnectionLogReason reason) {
    if (reason == ConnectionLogReason.appResumed &&
        _phase == ConnectionPhase.connected) {
      return;
    }
    _log.record(
      ConnectionLogEntry(
        at: DateTime.now(),
        kind: ConnectionLogKind.trigger,
        deviceId: _active?.macDeviceId,
        reason: reason,
      ),
    );
  }

  void _onPhase(ConnectionPhase phase) {
    final previous = _phase;
    _phase = phase;
    if (phase == previous) return;
    switch (phase) {
      case ConnectionPhase.connected:
        _lastRetry = 0;
        _log.record(
          ConnectionLogEntry(
            at: DateTime.now(),
            kind: ConnectionLogKind.connected,
            deviceId: (_connected ?? _active)?.macDeviceId,
            route: _route,
            ok: true,
          ),
        );
      case ConnectionPhase.reconnecting
          when previous == ConnectionPhase.connected:
        _log.record(
          ConnectionLogEntry(
            at: DateTime.now(),
            kind: ConnectionLogKind.lost,
            deviceId: (_connected ?? _active)?.macDeviceId,
            route: _route,
            ok: false,
          ),
        );
      case ConnectionPhase.error:
        _log.record(
          ConnectionLogEntry(
            at: DateTime.now(),
            kind: ConnectionLogKind.gaveUp,
            deviceId: _active?.macDeviceId,
            ok: false,
          ),
        );
      case ConnectionPhase.disconnected ||
            ConnectionPhase.connecting ||
            ConnectionPhase.handshaking ||
            ConnectionPhase.syncing ||
            ConnectionPhase.reconnecting:
        break;
    }
  }

  void _onRecovery(ConnectionRecoveryState state) {
    if (!state.isRecovering || state.attempt == _lastRetry) return;
    _lastRetry = state.attempt;
    _log.record(
      ConnectionLogEntry(
        at: DateTime.now(),
        kind: ConnectionLogKind.retry,
        deviceId: _active?.macDeviceId,
        elapsed: state.nextRetryIn,
        attempt: state.attempt,
        maxAttempts: state.maxAttempts,
      ),
    );
  }

  /// Stops following the session.
  Future<void> dispose() async {
    for (final subscription in _subscriptions) {
      await subscription.cancel();
    }
    _subscriptions.clear();
  }
}

/// The connection log of one PC as text to copy for support: newest last,
/// each line an age ("3m 12s ago" — two devices' clocks never agree, an age
/// survives the trip) and the step in fixed English codes. When the
/// connection checks ran, their outcome follows the log, one line per check
/// in the same codes. It holds what the entries and the checks hold and
/// nothing else — no address, key, code, PC name or message — and says so in
/// its first line.
String connectionLogReport(
  List<ConnectionLogEntry> entries, {
  required DateTime now,
  required bool connected,
  required bool hasRelay,
  required ConnectionCause cause,
  ConnectionCheckRun? checks,
}) {
  final state = 'connected: ${connected ? 'yes' : 'no'} · '
      'remote access (relay): ${hasRelay ? 'on' : 'off'} · '
      'likely cause: ${cause.name}';
  final finishedAt = checks?.finishedAt;
  final lines = <String>[
    'Uxnan connection log (redacted: no addresses, keys, codes or messages)',
    state,
    for (final entry in entries) _reportLine(entry, now),
    if (checks != null && finishedAt != null) ...[
      'checks (${_age(now.difference(finishedAt))} ago):',
      for (final check in checks.checks) _checkLine(check),
    ],
  ];
  return lines.join('\n');
}

String _checkLine(ConnectionCheck check) => [
      'check',
      check.kind.name,
      check.state.name,
      if (check.note != null) check.note!.name,
      if (check.inUse) 'in use',
      if (check.route != null) check.route!.name,
      if (check.reason != null) check.reason!.name,
      if (check.version != null) 'bridge ${check.version}',
      if (check.latestVersion != null) 'latest ${check.latestVersion}',
      if (check.elapsed != null) '${check.elapsed!.inMilliseconds} ms',
    ].join(' · ');

String _reportLine(ConnectionLogEntry entry, DateTime now) {
  final parts = <String>[
    '${_age(now.difference(entry.at))} ago',
    entry.kind.name,
    if (entry.route != null) entry.route!.name,
    if (entry.announced) 'announced',
    if (entry.ok case final ok?)
      if (ok) 'ok' else 'failed',
    if (entry.reason != null) entry.reason!.name,
    if (entry.attempt != null)
      'attempt ${entry.attempt}/${entry.maxAttempts ?? '?'}',
    if (entry.elapsed case final elapsed?)
      if (entry.kind == ConnectionLogKind.retry)
        'in ${_age(elapsed)}'
      else
        '${elapsed.inMilliseconds} ms',
  ];
  return parts.join(' · ');
}

String _age(Duration age) {
  final d = age.isNegative ? Duration.zero : age;
  if (d.inHours > 0) return '${d.inHours}h ${d.inMinutes.remainder(60)}m';
  if (d.inMinutes > 0) return '${d.inMinutes}m ${d.inSeconds.remainder(60)}s';
  return '${d.inSeconds}s';
}
