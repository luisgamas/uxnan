import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/enums/phone_network.dart';
import 'package:uxnan/domain/value_objects/connection_check.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

void main() {
  test('an idle run has every check, pending, in order', () {
    final run = ConnectionCheckRun.idle();
    expect(run.checks.map((c) => c.kind), ConnectionCheckKind.values);
    expect(
      run.checks.map((c) => c.state),
      everyElement(ConnectionCheckState.pending),
    );
    expect(run.running, isFalse);
    expect(run.finishedAt, isNull);
    expect(run[ConnectionCheckKind.relay].kind, ConnectionCheckKind.relay);
  });

  test('replacing a check keeps the list the same length and order', () {
    final run = ConnectionCheckRun.idle()
        .withCheck(
          const ConnectionCheck(
            kind: ConnectionCheckKind.lan,
            state: ConnectionCheckState.failed,
          ),
        )
        .withCheck(
          const ConnectionCheck(
            kind: ConnectionCheckKind.bridge,
            state: ConnectionCheckState.warning,
          ),
        )
        .withCheck(
          const ConnectionCheck(
            kind: ConnectionCheckKind.network,
            state: ConnectionCheckState.passed,
          ),
        );
    expect(run.checks, hasLength(ConnectionCheckKind.values.length));
    expect(run.checks.map((c) => c.kind), ConnectionCheckKind.values);
    expect(run.failures, 1);
    expect(run.warnings, 1);
    expect(run.passes, 1);
  });

  test('evidence accumulates', () {
    final entry = ConnectionLogEntry(
      at: DateTime(2026),
      kind: ConnectionLogKind.dial,
      ok: true,
    );
    final run = ConnectionCheckRun.idle().withEvidence([entry]).withEvidence([
      entry,
    ]);
    expect(run.evidence, hasLength(2));
  });

  test('a check runs, settles and changes state keeping its outcome', () {
    const check = ConnectionCheck(
      kind: ConnectionCheckKind.lan,
      state: ConnectionCheckState.failed,
      note: ConnectionCheckNote.noAnswer,
      reason: ConnectionLogReason.timeout,
    );
    expect(check.running.state, ConnectionCheckState.running);
    expect(check.running.note, isNull);
    final warned = check.withState(ConnectionCheckState.warning);
    expect(warned.note, ConnectionCheckNote.noAnswer);
    expect(warned.reason, ConnectionLogReason.timeout);
    expect(ConnectionCheckState.running.settled, isFalse);
    expect(ConnectionCheckState.pending.settled, isFalse);
    expect(ConnectionCheckState.skipped.settled, isTrue);
  });

  test('only Wi-Fi and Ethernet are networks a PC could share', () {
    expect(
      [
        for (final n in PhoneNetwork.values)
          if (n.isLocal) n,
      ],
      [PhoneNetwork.wifi, PhoneNetwork.ethernet],
    );
  });
}
