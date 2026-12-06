import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/domain/value_objects/sealed_push_payload.dart';
import 'package:uxnan/infrastructure/notifications/background_push_strings.dart';
import 'package:uxnan/infrastructure/notifications/push_key_store.dart';
import 'package:uxnan/infrastructure/notifications/push_notification_strings.dart';
import 'package:uxnan/infrastructure/storage/appearance_preferences_store.dart';
import 'package:uxnan/infrastructure/storage/secure_store.dart';
import 'package:uxnan/infrastructure/storage/seen_push_ids_store.dart';

class _InMemorySecureStore implements SecureStore {
  final Map<String, String> data = {};
  int writes = 0;

  @override
  Future<void> write(String key, String value) async {
    writes++;
    data[key] = value;
  }

  @override
  Future<String?> read(String key) async => data[key];

  @override
  Future<void> delete(String key) async => data.remove(key);

  @override
  Future<void> clearAll() async => data.clear();
}

SealedPushPayload _push(PushEventKind kind, {String? preview}) =>
    SealedPushPayload(
      id: '0' * 32,
      kind: kind,
      threadId: 't',
      turnId: 'u',
      requestId: 'r',
      agent: 'Zero',
      preview: preview,
    );

void main() {
  group('PushKeyStore', () {
    test('creates one key, keeps it, and gives its public half as hex',
        () async {
      final store = _InMemorySecureStore();
      final keys = PushKeyStore(store: store);
      expect(await keys.privateKey(), isNull, reason: 'never made on read');
      final results = await Future.wait([
        keys.publicKeyHex(),
        keys.publicKeyHex(),
      ]);
      expect(results[0], results[1]);
      expect(results[0], matches(RegExp(r'^[0-9a-f]{64}$')));
      expect(store.writes, 1, reason: 'racing callers share one key');
      expect(store.data[SecureStore.pushPrivateKey], hasLength(64));
      // A new store over the same storage reads the same key.
      expect(await PushKeyStore(store: store).publicKeyHex(), results[0]);
      expect(await keys.privateKey(), hasLength(32));
    });

    test('a damaged stored key reads as none', () async {
      final store = _InMemorySecureStore()
        ..data[SecureStore.pushPrivateKey] = 'abc';
      expect(await PushKeyStore(store: store).privateKey(), isNull);
    });
  });

  group('SeenPushIdsStore', () {
    test('says each id is new once, and keeps only the latest', () async {
      SharedPreferences.setMockInitialValues({});
      final seen = SeenPushIdsStore();
      expect(await seen.markSeen('a'), isTrue);
      expect(await seen.markSeen('a'), isFalse);
      for (var i = 0; i < SeenPushIdsStore.capacity; i++) {
        await seen.markSeen('id-$i');
      }
      expect(await seen.markSeen('a'), isTrue, reason: 'the oldest fell off');
    });
  });

  group('PushNotificationStrings.forPush', () {
    const strings = PushNotificationStrings.fallback();

    test('a reply shows its preview, or the sentence without one', () {
      expect(
        strings.forPush(_push(PushEventKind.turnCompleted, preview: 'Done.')),
        (title: 'Uxnan', body: 'Done.'),
      );
      expect(
        strings.forPush(_push(PushEventKind.turnCompleted))?.body,
        'Zero replied',
      );
    });

    test('the other events lead with the sentence, then the preview', () {
      expect(
        strings.forPush(_push(PushEventKind.turnError, preview: 'boom'))?.body,
        'Zero reported an error: boom',
      );
      expect(
        strings.forPush(_push(PushEventKind.question, preview: 'Which?'))?.body,
        'Zero has a question for you: Which?',
      );
      expect(
        strings.forPush(_push(PushEventKind.approval))?.body,
        'Zero needs your approval',
      );
      expect(strings.forPush(_push(PushEventKind.resolved)), isNull);
    });
  });

  group('backgroundPushStrings', () {
    Future<String> bodyFor({
      required List<Locale> device,
      String? pickedTag,
    }) async {
      SharedPreferences.setMockInitialValues({
        if (pickedTag != null) 'uxnan.appearance.localeTag': pickedTag,
      });
      final strings = await backgroundPushStrings(
        appearance: AppearancePreferencesStore(),
        deviceLocales: device,
      );
      return strings.turnCompletedBody('Pi');
    }

    test('follows the language picked in the app, then the device', () async {
      expect(
        await bodyFor(pickedTag: 'es', device: const [Locale('en')]),
        isNot('Pi replied'),
      );
      expect(await bodyFor(device: const [Locale('en')]), 'Pi replied');
      expect(
        await bodyFor(device: const [Locale('fr'), Locale('es')]),
        await bodyFor(pickedTag: 'es', device: const []),
      );
    });

    test('falls back to English for a language the app does not have',
        () async {
      expect(await bodyFor(device: const [Locale('ja')]), 'Pi replied');
    });
  });
}
