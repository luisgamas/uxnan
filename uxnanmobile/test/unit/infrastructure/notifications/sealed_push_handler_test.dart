import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/domain/value_objects/sealed_push_payload.dart';
import 'package:uxnan/infrastructure/crypto/push_seal_crypto.dart';
import 'package:uxnan/infrastructure/notifications/push_notification_strings.dart';
import 'package:uxnan/infrastructure/notifications/sealed_push_handler.dart';
import 'package:uxnan/infrastructure/storage/seen_push_ids_store.dart';

import '../../../support/push_seal_fixture.dart';

typedef _Shown = ({
  String title,
  String body,
  String? subtitle,
  String? payload,
  String? key,
});

int _ids = 0;

/// A fresh push id (32 hex) per payload.
String _id() => (++_ids).toRadixString(16).padLeft(32, '0');

void main() {
  late PushKeyPair phone;
  late SealedPushHandler handler;
  late List<_Shown> shown;
  late List<String> cancelled;
  Uint8List? storedKey;

  Future<Map<String, dynamic>> fcmData(Map<String, Object?> payload) async => {
        'v': '1',
        'c': await sealPushForTest(phone.publicKey, payload),
      };

  Future<SealedPushPayload?> handle(
    Map<String, dynamic> data, {
    bool Function(SealedPushPayload push)? suppress,
  }) =>
      handler.handle(
        data,
        strings: const PushNotificationStrings.fallback(),
        show: ({
          required String title,
          required String body,
          String? subtitle,
          String? payload,
          String? key,
        }) async =>
            shown.add(
          (
            title: title,
            body: body,
            subtitle: subtitle,
            payload: payload,
            key: key,
          ),
        ),
        cancel: (key) async => cancelled.add(key),
        suppress: suppress,
      );

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    phone = await PushSealCrypto().generateKeyPair();
    storedKey = phone.privateKey;
    shown = [];
    cancelled = [];
    handler = SealedPushHandler(
      privateKey: () async => storedKey,
      markSeen: SeenPushIdsStore().markSeen,
    );
  });

  test('a finished turn shows the reply under the conversation and project',
      () async {
    final acted = await handle(
      await fcmData({
        'v': 1,
        'id': _id(),
        'kind': 'turnCompleted',
        'threadId': 'th-1',
        'turnId': 'tu-1',
        'title': 'Fix login',
        'agent': 'Claude Code',
        'project': 'uxnan',
        'preview': 'The token now refreshes early.',
      }),
    );
    expect(acted?.kind, PushEventKind.turnCompleted);
    expect(shown, [
      (
        title: 'Fix login',
        body: 'The token now refreshes early.',
        subtitle: 'uxnan',
        payload: 'th-1',
        key: null,
      ),
    ]);
  });

  test('an approval says who waits and on what, keyed by its request',
      () async {
    await handle(
      await fcmData({
        'v': 1,
        'id': _id(),
        'kind': 'approval',
        'threadId': 'th-1',
        'turnId': 'tu-1',
        'requestId': 'appr-tu-1-1',
        'agent': 'Codex',
        'preview': 'Allow Bash: npm test',
      }),
    );
    expect(shown.single.title, 'Uxnan', reason: 'no title → the app name');
    expect(
      shown.single.body,
      'Codex needs your approval: Allow Bash: npm test',
    );
    expect(shown.single.key, 'appr-tu-1-1');
  });

  test('a settled request takes its notification back and shows nothing',
      () async {
    await handle(
      await fcmData({
        'v': 1,
        'id': _id(),
        'kind': 'resolved',
        'threadId': 'th-1',
        'requestId': 'appr-tu-1-1',
      }),
      suppress: (_) => true,
    );
    expect(cancelled, ['appr-tu-1-1']);
    expect(shown, isEmpty);
  });

  test('the same push is shown once, however often it arrives', () async {
    final data = await fcmData({
      'v': 1,
      'id': _id(),
      'kind': 'turnError',
      'threadId': 'th',
      'turnId': 'tu',
      'agent': 'pi',
      'preview': 'Rate limit reached',
    });
    await handle(data);
    expect(await handle(data), isNull);
    expect(shown, hasLength(1));
    expect(shown.single.body, 'pi reported an error: Rate limit reached');
  });

  test('a suppressed push is not shown (the person already sees it)', () async {
    final acted = await handle(
      await fcmData({
        'v': 1,
        'id': _id(),
        'kind': 'question',
        'threadId': 'th',
        'turnId': 'tu',
        'requestId': 'qst-1',
      }),
      suppress: (push) => push.threadId == 'th',
    );
    expect(acted, isNull);
    expect(shown, isEmpty);
  });

  test('anything that does not open is dropped silently', () async {
    final other = await PushSealCrypto().generateKeyPair();
    final valid = {
      'v': 1,
      'id': _id(),
      'kind': 'turnCompleted',
      'threadId': 'th',
      'turnId': 'tu',
    };
    for (final data in <Map<String, dynamic>>[
      // Sealed to another phone.
      {'v': '1', 'c': await sealPushForTest(other.publicKey, valid)},
      // A plaintext push from before sealing, or from anyone else.
      {'threadId': 'th', 'title': 'Turn completed'},
      {'v': '2', 'c': await sealPushForTest(phone.publicKey, valid)},
      {'v': '1', 'c': 'AAAA'},
      {'v': '1', 'c': 42},
      // Opens, but is not a payload.
      {
        'v': '1',
        'c': await sealPushForTest(phone.publicKey, {'v': 1, 'kind': 'x'}),
      },
    ]) {
      expect(await handle(data), isNull, reason: '$data');
    }
    // No key on this phone (never registered, or storage cleared).
    storedKey = null;
    expect(await handle(await fcmData(valid)), isNull);
    expect(shown, isEmpty);
    expect(cancelled, isEmpty);
  });

  test('open reads the payload without showing anything', () async {
    final push = await handler.open(
      await fcmData({
        'v': 1,
        'id': _id(),
        'kind': 'turnCompleted',
        'threadId': 'th-open',
        'turnId': 'tu',
      }),
    );
    expect(push?.threadId, 'th-open');
    expect(shown, isEmpty);
  });
}
