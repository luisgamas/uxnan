import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/domain/value_objects/sealed_push_payload.dart';

const _id = '0123456789abcdef0123456789abcdef';

void main() {
  test('reads a payload, dropping unknown fields and cutting long labels', () {
    final payload = SealedPushPayload.tryParse({
      'v': 1,
      'id': _id,
      'kind': 'approval',
      'threadId': 't',
      'turnId': 'u',
      'requestId': 'appr-u-1',
      'title': 'x' * 200,
      'preview': 'p' * 500,
      'project': '',
      'extra': true,
    });
    expect(payload, isNotNull);
    expect(payload!.kind, PushEventKind.approval);
    expect(payload.title!.runes.length, 80);
    expect(payload.title, endsWith('…'));
    expect(payload.preview!.runes.length, 240);
    expect(payload.project, isNull, reason: 'an empty label reads as absent');
  });

  test('cuts by code point, never through a surrogate pair', () {
    final payload = SealedPushPayload.tryParse({
      'v': 1,
      'id': _id,
      'kind': 'turnCompleted',
      'threadId': 't',
      'turnId': 'u',
      'preview': '😀' * 300,
    });
    expect(payload!.preview!.runes.length, 240);
    expect(payload.preview!.runes.first, '😀'.runes.first);
  });

  test('a resolved push needs its request and no turn', () {
    expect(
      SealedPushPayload.tryParse({
        'v': 1,
        'id': _id,
        'kind': 'resolved',
        'threadId': 't',
        'requestId': 'r',
      })?.kind,
      PushEventKind.resolved,
    );
    expect(
      SealedPushPayload.tryParse({
        'v': 1,
        'id': _id,
        'kind': 'resolved',
        'threadId': 't',
      }),
      isNull,
    );
  });

  test('refuses anything malformed', () {
    for (final bad in <Object?>[
      null,
      'text',
      const <Object?>[],
      {'v': 2, 'id': _id, 'kind': 'turnError', 'threadId': 't', 'turnId': 'u'},
      {'v': 1, 'id': 'zz', 'kind': 'turnError', 'threadId': 't', 'turnId': 'u'},
      {'v': 1, 'id': _id, 'kind': 'other', 'threadId': 't', 'turnId': 'u'},
      {'v': 1, 'id': _id, 'kind': 'turnError', 'threadId': '', 'turnId': 'u'},
      {'v': 1, 'id': _id, 'kind': 'turnError', 'threadId': 't'},
      {'v': 1, 'id': _id, 'kind': 'question', 'threadId': 't', 'turnId': 'u'},
      {
        'v': 1,
        'id': _id,
        'kind': 'turnError',
        'threadId': 't',
        'turnId': 'u',
        'title': 4,
      },
    ]) {
      expect(SealedPushPayload.tryParse(bad), isNull, reason: '$bad');
    }
  });

  test('kinds read from their wire names', () {
    expect(PushEventKind.fromWire('turnError'), PushEventKind.turnError);
    expect(PushEventKind.fromWire('nope'), isNull);
  });
}
