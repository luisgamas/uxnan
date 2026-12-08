import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/application/services/connection_log.dart';
import 'package:uxnan/domain/entities/connection_recovery_state.dart';
import 'package:uxnan/domain/entities/trusted_device.dart';
import 'package:uxnan/domain/enums/connection_phase.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/repositories/i_connection_log_repository.dart';
import 'package:uxnan/domain/services/connection_diagnosis.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';
import 'package:uxnan/infrastructure/repositories/preferences_connection_log_repository.dart';

class _MemoryRepository implements IConnectionLogRepository {
  _MemoryRepository([this.stored = const []]);
  List<ConnectionLogEntry> stored;
  int writes = 0;

  @override
  Future<List<ConnectionLogEntry>> read() async => stored;

  @override
  Future<void> write(List<ConnectionLogEntry> entries) async {
    writes++;
    stored = entries;
  }
}

ConnectionLogEntry _entry(
  ConnectionLogKind kind, {
  String deviceId = 'pc',
  DateTime? at,
}) =>
    ConnectionLogEntry(
      at: at ?? DateTime(2026, 12, 5),
      kind: kind,
      deviceId: deviceId,
    );

TrustedDevice _device(String id) => TrustedDevice(
      macDeviceId: id,
      displayName: 'Studio',
      macIdentityPublicKey: Uint8List(32),
      sessionId: 's',
      pairedAt: DateTime(2026),
    );

void main() {
  group('ConnectionLog', () {
    test('keeps the newest entries up to its capacity', () {
      final log = ConnectionLog(capacity: 3);
      for (var i = 0; i < 5; i++) {
        log.record(
          _entry(ConnectionLogKind.dial, at: DateTime(2026, 1, 1, 0, i)),
        );
      }
      expect(log.entries, hasLength(3));
      expect(log.entries.first.at.minute, 2);
      expect(log.entries.last.at.minute, 4);
    });

    test('reads earlier runs before what this run recorded', () async {
      final repository = _MemoryRepository([_entry(ConnectionLogKind.lost)]);
      final log = ConnectionLog(repository: repository)
        ..record(_entry(ConnectionLogKind.connected));
      await log.load();
      expect(log.entries.map((e) => e.kind), [
        ConnectionLogKind.lost,
        ConnectionLogKind.connected,
      ]);
      await log.dispose();
    });

    test('a burst of entries is one write, after the delay', () async {
      final repository = _MemoryRepository();
      final log = ConnectionLog(
        repository: repository,
        persistDelay: const Duration(milliseconds: 40),
      )
        ..record(_entry(ConnectionLogKind.dial))
        ..record(_entry(ConnectionLogKind.dial))
        ..record(_entry(ConnectionLogKind.handshake));
      await Future<void>.delayed(const Duration(milliseconds: 5));
      expect(repository.writes, 0);
      await Future<void>.delayed(const Duration(milliseconds: 80));
      expect(repository.writes, 1);
      expect(repository.stored, hasLength(3));
      await log.dispose();
    });

    test('of(), clear() and dispose() writing what is pending', () async {
      final repository = _MemoryRepository();
      final log = ConnectionLog(repository: repository)
        ..record(_entry(ConnectionLogKind.dial))
        ..record(_entry(ConnectionLogKind.dial, deviceId: 'other'));
      expect(log.of('other'), hasLength(1));
      await log.dispose();
      expect(repository.stored, hasLength(2));

      final second = ConnectionLog(repository: repository);
      await second.load();
      await second.clear();
      expect(second.entries, isEmpty);
      expect(repository.stored, isEmpty);
      await second.dispose();
    });
  });

  group('ConnectionLogRecorder', () {
    late StreamController<ConnectionPhase> phases;
    late StreamController<ConnectionRecoveryState> recovery;
    late StreamController<TrustedDevice?> active;
    late StreamController<TrustedDevice?> connected;
    late StreamController<ConnectionRoute?> route;
    late ConnectionLog log;
    late ConnectionLogRecorder recorder;

    setUp(() {
      phases = StreamController.broadcast(sync: true);
      recovery = StreamController.broadcast(sync: true);
      active = StreamController.broadcast(sync: true);
      connected = StreamController.broadcast(sync: true);
      route = StreamController.broadcast(sync: true);
      log = ConnectionLog();
      recorder = ConnectionLogRecorder(log)
        ..start(
          phases: phases.stream,
          recovery: recovery.stream,
          activeDevice: active.stream,
          connectedDevice: connected.stream,
          connectedRoute: route.stream,
        );
    });

    tearDown(() => recorder.dispose());

    test('records a session gained, lost, retried and given up', () {
      active.add(_device('pc'));
      connected.add(_device('pc'));
      route.add(ConnectionRoute.tailscale);
      phases
        ..add(ConnectionPhase.connecting)
        ..add(ConnectionPhase.connected)
        ..add(ConnectionPhase.reconnecting);
      const waiting = ConnectionRecoveryState(
        isRecovering: true,
        attempt: 1,
        nextRetryIn: Duration(seconds: 2),
      );
      recovery
        ..add(waiting)
        ..add(waiting) // the same attempt, after it failed
        ..add(waiting.copyWith(attempt: 2));
      phases.add(ConnectionPhase.error);

      expect(log.entries.map((e) => e.kind), [
        ConnectionLogKind.connected,
        ConnectionLogKind.lost,
        ConnectionLogKind.retry,
        ConnectionLogKind.retry,
        ConnectionLogKind.gaveUp,
      ]);
      expect(log.entries.first.route, ConnectionRoute.tailscale);
      expect(log.entries.every((e) => e.deviceId == 'pc'), isTrue);
      expect(log.entries[2].elapsed, const Duration(seconds: 2));
      expect(log.entries[3].attempt, 2);
    });

    test('an app resume while connected is not worth a line', () {
      active.add(_device('pc'));
      phases.add(ConnectionPhase.connected);
      recorder.trigger(ConnectionLogReason.appResumed);
      expect(
        log.entries.where((e) => e.kind == ConnectionLogKind.trigger),
        isEmpty,
      );
      phases.add(ConnectionPhase.reconnecting);
      recorder
        ..trigger(ConnectionLogReason.appResumed)
        ..trigger(ConnectionLogReason.networkChanged);
      expect(
        log.entries
            .where((e) => e.kind == ConnectionLogKind.trigger)
            .map((e) => e.reason),
        [ConnectionLogReason.appResumed, ConnectionLogReason.networkChanged],
      );
    });
  });

  test('the report gives ages and codes, and nothing private', () {
    final now = DateTime(2026, 12, 5, 12);
    final report = connectionLogReport(
      [
        ConnectionLogEntry(
          at: now.subtract(const Duration(minutes: 3, seconds: 12)),
          kind: ConnectionLogKind.dial,
          deviceId: 'mac-secret-id',
          route: ConnectionRoute.lan,
          ok: false,
          reason: ConnectionLogReason.timeout,
          elapsed: const Duration(milliseconds: 2000),
        ),
        ConnectionLogEntry(
          at: now.subtract(const Duration(seconds: 5)),
          kind: ConnectionLogKind.retry,
          deviceId: 'mac-secret-id',
          elapsed: const Duration(seconds: 4),
          attempt: 2,
          maxAttempts: 10,
        ),
      ],
      now: now,
      connected: false,
      hasRelay: false,
      cause: ConnectionCause.differentNetworks,
    );
    expect(report, contains('likely cause: differentNetworks'));
    expect(
      report,
      contains('3m 12s ago · dial · lan · failed · timeout · 2000 ms'),
    );
    expect(report, contains('5s ago · retry · attempt 2/10 · in 4s'));
    expect(report, isNot(contains('mac-secret-id')));
  });

  test('the report carries the latest checks, in codes and nothing private',
      () {
    final now = DateTime(2026, 12, 5, 12);
    final checks = ConnectionCheckRun.idle()
        .withCheck(
          const ConnectionCheck(
            kind: ConnectionCheckKind.relay,
            state: ConnectionCheckState.passed,
            note: ConnectionCheckNote.relayAnswered,
            elapsed: Duration(milliseconds: 182),
            inUse: true,
          ),
        )
        .withCheck(
          const ConnectionCheck(
            kind: ConnectionCheckKind.bridge,
            state: ConnectionCheckState.warning,
            note: ConnectionCheckNote.updateAvailable,
            version: '0.0.57',
            latestVersion: '0.0.58',
          ),
        );
    final finished = ConnectionCheckRun(
      checks: checks.checks,
      finishedAt: now.subtract(const Duration(seconds: 20)),
    );
    final report = connectionLogReport(
      const [],
      now: now,
      connected: true,
      hasRelay: true,
      cause: ConnectionCause.connected,
      checks: finished,
    );
    expect(report, contains('checks (20s ago):'));
    expect(
      report,
      contains('check · relay · passed · relayAnswered · in use · 182 ms'),
    );
    expect(
      report,
      contains(
        'check · bridge · warning · updateAvailable · bridge 0.0.57 · '
        'latest 0.0.58',
      ),
    );
    expect(report, contains('check · network · pending'));
    // Without a finished run there is no checks section at all.
    expect(
      connectionLogReport(
        const [],
        now: now,
        connected: true,
        hasRelay: true,
        cause: ConnectionCause.connected,
      ),
      isNot(contains('checks')),
    );
  });

  test('the preferences repository round-trips the log', () async {
    SharedPreferences.setMockInitialValues({});
    final repository = PreferencesConnectionLogRepository();
    expect(await repository.read(), isEmpty);
    final entries = [
      ConnectionLogEntry(
        at: DateTime.fromMillisecondsSinceEpoch(1000),
        kind: ConnectionLogKind.connected,
        route: ConnectionRoute.relay,
        ok: true,
      ),
    ];
    await repository.write(entries);
    expect(await repository.read(), entries);

    SharedPreferences.setMockInitialValues({'uxnan.connection.log': '{bad'});
    expect(await PreferencesConnectionLogRepository().read(), isEmpty);
  });
}
