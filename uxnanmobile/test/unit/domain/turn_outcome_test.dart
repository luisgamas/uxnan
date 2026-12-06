import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/value_objects/turn_outcome.dart';

void main() {
  final received = DateTime(2026, 12, 5, 12);

  test("reads a turn's changes, tolerating a malformed file entry", () {
    final changes = TurnChanges.fromJson({
      'fileCount': 3,
      'additions': 7,
      'deletions': 2,
      'files': [
        {'path': 'a.ts', 'status': 'modified', 'additions': 5, 'deletions': 2},
        {'path': 'b.png', 'status': 'added', 'binary': true},
        {'status': 'added'},
        'garbage',
      ],
      'overlapped': true,
    });
    expect(changes?.fileCount, 3);
    expect(changes?.files.map((f) => f.path), ['a.ts', 'b.png']);
    expect(changes?.files.last.binary, isTrue);
    expect(changes?.overlapped, isTrue);
    expect(changes?.undone, isFalse);
    expect(TurnChanges.fromJson(null), isNull);
  });

  test("a usage limit's ages become moments on this clock", () {
    final limit = TurnUsageLimit.fromJson(
      {'agentId': 'codex', 'resetsInMs': 60000, 'continueInMs': 120000},
      received,
    );
    expect(limit?.agentId, 'codex');
    expect(limit?.resetsAt, received.add(const Duration(minutes: 1)));
    expect(limit?.continueAt, received.add(const Duration(minutes: 2)));
    final bare = TurnUsageLimit.fromJson({'agentId': 'pi-agent'}, received);
    expect(bare?.resetsAt, isNull);
    expect(TurnUsageLimit.fromJson({'resetsInMs': 1}, received), isNull);
  });

  test('a turn outcome is empty without changes and limit', () {
    expect(TurnOutcome.fromJson(const {'id': 't'}, received).isEmpty, isTrue);
    final outcome = TurnOutcome.fromJson(
      const {
        'changes': {'fileCount': 1, 'additions': 1, 'deletions': 0},
        'usageLimit': {'agentId': 'zero'},
      },
      received,
    );
    expect(outcome.isEmpty, isFalse);
    expect(outcome.usageLimit?.agentId, 'zero');
  });

  test('reads a turn/changes result', () {
    final diff = TurnChangesDiff.fromJson(const {
      'diff': 'diff --git a/a b/a',
      'files': [
        {'path': 'a', 'status': 'deleted'},
      ],
      'truncated': true,
    });
    expect(diff.files.single.status, 'deleted');
    expect(diff.truncated, isTrue);
  });
}
