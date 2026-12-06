import 'dart:convert';
import 'dart:typed_data';

import 'package:uxnan/core/constants/protocol_constants.dart';
import 'package:uxnan/domain/value_objects/sealed_push_payload.dart';
import 'package:uxnan/infrastructure/crypto/push_seal_crypto.dart';
import 'package:uxnan/infrastructure/notifications/push_notification_strings.dart';

/// Shows a notification (the push service's local-notification call).
typedef ShowPushNotification = Future<void> Function({
  required String title,
  required String body,
  String? subtitle,
  String? payload,
  String? key,
});

/// Takes a notification back by its key.
typedef CancelPushNotification = Future<void> Function(String key);

/// Opens a sealed background push and acts on it (architecture/02a §5.10.2):
/// shows the notification the bridge described — or, for a settled request,
/// takes the one it showed back. The same steps run in the app and in the
/// background isolate FCM wakes for a data-only message.
///
/// Anything it cannot open — not sealed to this phone's key, altered,
/// malformed, or already shown — is dropped silently: a push nobody sealed
/// for this phone never reaches the screen.
class SealedPushHandler {
  /// Creates a [SealedPushHandler].
  SealedPushHandler({
    required Future<Uint8List?> Function() privateKey,
    required Future<bool> Function(String id) markSeen,
    PushSealCrypto? crypto,
  })  : _privateKey = privateKey,
        _markSeen = markSeen,
        _crypto = crypto ?? PushSealCrypto();

  final Future<Uint8List?> Function() _privateKey;
  final Future<bool> Function(String id) _markSeen;
  final PushSealCrypto _crypto;

  /// Opens the sealed push in an FCM [data] map; `null` when there is none or
  /// it does not open. Never throws.
  Future<SealedPushPayload?> open(Map<String, dynamic> data) async {
    if (data[ProtocolConstants.pushDataVersionKey] !=
        '${ProtocolConstants.pushSealVersion}') {
      return null;
    }
    final sealed = data[ProtocolConstants.pushDataSealedKey];
    if (sealed is! String || sealed.isEmpty) return null;
    try {
      final key = await _privateKey();
      if (key == null) return null;
      final clear = await _crypto.open(privateKey: key, sealedBase64: sealed);
      if (clear == null) return null;
      return SealedPushPayload.tryParse(jsonDecode(utf8.decode(clear)));
    } on Object {
      return null;
    }
  }

  /// Opens [data] and shows (or takes back) its notification, at most once per
  /// push — unless [suppress] says the person already sees it (the
  /// conversation is on screen, or the live session raises it). Returns the
  /// payload it acted on, or `null` when it dropped it. Never throws.
  Future<SealedPushPayload?> handle(
    Map<String, dynamic> data, {
    required PushNotificationStrings strings,
    required ShowPushNotification show,
    required CancelPushNotification cancel,
    bool Function(SealedPushPayload push)? suppress,
  }) async {
    final push = await open(data);
    if (push == null) return null;
    try {
      // A settled request is taken back wherever it shows: never suppressed.
      if (push.kind == PushEventKind.resolved) {
        if (!await _markSeen(push.id)) return null;
        await cancel(push.requestId!);
        return push;
      }
      if (suppress?.call(push) ?? false) return null;
      if (!await _markSeen(push.id)) return null;
      final copy = strings.forPush(push);
      if (copy == null) return null;
      await show(
        title: copy.title,
        body: copy.body,
        subtitle: push.project,
        payload: push.threadId,
        // A "needs you" notification is keyed by its request, so the
        // `resolved` push (or the live resolution) takes it back.
        key: push.requestId,
      );
      return push;
    } on Object {
      return null;
    }
  }
}
