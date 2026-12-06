import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/enums/connection_route.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

void main() {
  test('round-trips through its stored form', () {
    final entry = ConnectionLogEntry(
      at: DateTime.fromMillisecondsSinceEpoch(1764900000000),
      kind: ConnectionLogKind.retry,
      deviceId: 'pc',
      route: ConnectionRoute.tailscale,
      ok: false,
      reason: ConnectionLogReason.timeout,
      elapsed: const Duration(milliseconds: 1500),
      announced: true,
      attempt: 2,
      maxAttempts: 10,
    );
    expect(ConnectionLogEntry.fromJson(entry.toJson()), entry);
    expect(entry.failed, isTrue);
  });

  test('a minimal entry stores only what it has', () {
    final entry = ConnectionLogEntry(
      at: DateTime.fromMillisecondsSinceEpoch(1),
      kind: ConnectionLogKind.nearby,
    );
    expect(entry.toJson(), {'at': 1, 'kind': 'nearby'});
    expect(ConnectionLogEntry.fromJson(entry.toJson()), entry);
    expect(entry.failed, isFalse);
  });

  test('something that is not an entry is null, an unknown reason dropped', () {
    expect(ConnectionLogEntry.fromJson('x'), isNull);
    expect(ConnectionLogEntry.fromJson({'at': 1}), isNull);
    expect(ConnectionLogEntry.fromJson({'at': 1, 'kind': 'future'}), isNull);
    final entry = ConnectionLogEntry.fromJson(
      {'at': 1, 'kind': 'dial', 'reason': 'future', 'route': 'mars'},
    );
    expect(entry?.reason, isNull);
    expect(entry?.route, isNull);
  });
}
