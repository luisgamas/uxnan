import 'dart:async';
import 'dart:ui' show Color;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/value_objects/sealed_push_payload.dart';
import 'package:uxnan/infrastructure/notifications/background_push_strings.dart';
import 'package:uxnan/infrastructure/notifications/push_key_store.dart';
import 'package:uxnan/infrastructure/notifications/push_notification_strings.dart';
import 'package:uxnan/infrastructure/notifications/sealed_push_handler.dart';
import 'package:uxnan/infrastructure/storage/secure_store.dart';
import 'package:uxnan/infrastructure/storage/seen_push_ids_store.dart';

/// Monochrome status-bar (small) notification icon: a white silhouette of the
/// brand mark on transparency
/// (`android/app/src/main/res/drawable-*/ic_stat_uxnan.png`). Passed as a
/// **bare** drawable name — the plugin resolves it via
/// `getIdentifier(name, "drawable", pkg)`, so a `@drawable/` or `@mipmap/`
/// prefix would not resolve. A full-colour launcher icon here is the classic
/// cause of a blank white square in the status bar (Android keeps only a
/// small icon's alpha channel). The FCM background path uses the same
/// drawable via the `default_notification_icon` manifest meta-data.
const String _kNotificationIcon = 'ic_stat_uxnan';

/// Accent that tints the (white) small icon and the app label in the
/// notification shade. Mirrors the brand primary (`UxnanColors.brandPrimary`,
/// `lib/presentation/theme/colors.dart`) and the `@color/notification_color`
/// resource the FCM background path reads; kept as a literal so this
/// infrastructure-layer file doesn't depend on the presentation layer.
const Color _kNotificationColor = Color(0xFF1B6EF3);

/// Top-level FCM background message handler.
///
/// Must be a top-level (or static) function annotated with
/// `@pragma('vm:entry-point')` so the engine can invoke it from a fresh
/// isolate when a data message arrives while the app is terminated or
/// backgrounded. A background push is sealed for this phone alone
/// (architecture/02a §5.9.5): this isolate opens it with the push key from
/// secure storage and shows the notification itself, in the app's language —
/// or drops it silently when it does not open. Everything here is guarded: if
/// Firebase is not configured, the handler simply returns instead of crashing
/// the isolate.
///
/// This is the Android path. iOS gets an alert with the gateway's generic text
/// that the system shows itself.
// FOR-DEV: replace that text with the opened payload on iOS through a
// Notification Service Extension sharing the push key over a keychain group
// (uxnanmobile/FOR-DEV.md → *Show the sealed content on iOS*; needs the iOS
// push wiring in FOR-HUMAN.md first).
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    // The background isolate has no access to the main isolate's Firebase
    // instance, so initialize defensively. `initializeApp` is idempotent.
    await Firebase.initializeApp();
    final service = PushNotificationService();
    await service.initForBackground();
    await service.handleSealedPush(
      message.data,
      strings: await backgroundPushStrings(),
    );
  } on Object catch (error, stackTrace) {
    // Firebase not configured (or any native failure) — swallow so the
    // background isolate exits cleanly. Push is simply unavailable.
    AppLogger.warn('Push background handler skipped', error, stackTrace);
  }
}

/// Wraps Firebase Cloud Messaging + `flutter_local_notifications` behind a
/// single, fully guarded surface (infrastructure layer, spec 02a §7).
///
/// CRITICAL: the app must build and run with **no** Firebase native config.
/// Every Firebase / FCM call is wrapped in try/catch; when initialization
/// fails the service flips [isAvailable] to `false`, logs via [AppLogger] and
/// degrades to a no-op. Nothing here ever throws to its callers.
class PushNotificationService {
  /// Creates a [PushNotificationService].
  PushNotificationService({
    FirebaseMessaging? messaging,
    FlutterLocalNotificationsPlugin? localNotifications,
    PushKeyStore? pushKeys,
    SealedPushHandler? sealedPushes,
  })  : _messagingOverride = messaging,
        _localNotifications =
            localNotifications ?? FlutterLocalNotificationsPlugin(),
        pushKeys = pushKeys ?? PushKeyStore(store: FlutterSecureStore()) {
    _sealed = sealedPushes ??
        SealedPushHandler(
          privateKey: this.pushKeys.privateKey,
          markSeen: SeenPushIdsStore().markSeen,
        );
  }

  final FirebaseMessaging? _messagingOverride;
  final FlutterLocalNotificationsPlugin _localNotifications;
  late final SealedPushHandler _sealed;

  /// The phone's push key: its public half goes to each bridge on
  /// `notifications/register`, its private half opens sealed pushes.
  final PushKeyStore pushKeys;

  /// The localized copy for notifications opened from a sealed push. The UI
  /// assigns it once a localized context exists; defaults to English.
  PushNotificationStrings strings = const PushNotificationStrings.fallback();

  FirebaseMessaging? _messaging;
  bool _available = false;
  bool _initialized = false;

  /// Broadcasts the `threadId` carried by a tapped notification (while the app
  /// is alive or resumed from the background). Cold-start launches are surfaced
  /// separately via [initialThreadId].
  final StreamController<String> _tapController =
      StreamController<String>.broadcast();

  static const AndroidNotificationChannel _channel = AndroidNotificationChannel(
    'uxnan_turns',
    'Agent activity',
    description:
        'Replies, errors and requests for you from your coding agents.',
    importance: Importance.high,
  );

  /// Resolves the `threadId` of the conversation currently on screen (null when
  /// none), so a **foreground** FCM push for that conversation is suppressed —
  /// the user already sees the reply live. Wired by `pushRegistrarProvider`.
  String? Function()? foregroundThreadId;

  /// Reports whether a live bridge connection is active. While connected, the
  /// live WS + domain-event path already raises foreground notifications (with
  /// per-thread suppression), so a foreground FCM push would duplicate it and
  /// is suppressed; FCM only surfaces in the foreground when disconnected
  /// (e.g. the devices list). Wired by `pushRegistrarProvider`.
  bool Function()? isConnected;

  /// Whether push is available (Firebase initialized and messaging reachable).
  ///
  /// `false` when Firebase native config is missing or initialization failed;
  /// callers should treat the whole feature as disabled in that case.
  bool get isAvailable => _available;

  /// Stream of foreground FCM messages. Empty (never emits) when unavailable.
  Stream<RemoteMessage> get onMessage =>
      _available ? FirebaseMessaging.onMessage : const Stream.empty();

  /// Stream of refreshed FCM registration tokens. Empty when unavailable.
  Stream<String> get onTokenRefresh => _available && _messaging != null
      ? _messaging!.onTokenRefresh
      : const Stream.empty();

  /// Stream of `threadId`s extracted from tapped notifications, for deep-links
  /// into the matching conversation. Emits for foreground/background-resume
  /// taps; for taps that cold-started the app use [initialThreadId].
  Stream<String> get onNotificationTap => _tapController.stream;

  /// Initializes Firebase, local notifications and the foreground message
  /// listener. Safe to call multiple times; never throws.
  Future<void> init() async {
    if (_initialized) return;
    _initialized = true;
    try {
      await Firebase.initializeApp();
      _messaging = _messagingOverride ?? FirebaseMessaging.instance;
      await _initLocalNotifications();
      await requestPermission();
      _available = true;
      FirebaseMessaging.onMessage.listen(_handleForegroundMessage);
      // A push notification tapped while the app was backgrounded.
      FirebaseMessaging.onMessageOpenedApp.listen(_handleOpenedAppMessage);
      AppLogger.info('Push notifications initialized');
    } on Object catch (error, stackTrace) {
      _available = false;
      AppLogger.warn(
        'Firebase not configured — push disabled (app continues normally)',
        error,
        stackTrace,
      );
    }
  }

  /// Prepares only what the background push isolate needs to show a
  /// notification (the plugin and its channel) — no permission prompt, no FCM
  /// listeners. Never throws.
  Future<void> initForBackground() async {
    try {
      await _initLocalNotifications();
    } on Object catch (error, stackTrace) {
      AppLogger.warn('Local notifications unavailable', error, stackTrace);
    }
  }

  /// Opens a sealed push from an FCM [data] map and shows (or takes back) its
  /// notification; drops it silently when it does not open. Never throws.
  Future<SealedPushPayload?> handleSealedPush(
    Map<String, dynamic> data, {
    PushNotificationStrings? strings,
    bool Function(SealedPushPayload push)? suppress,
  }) =>
      _sealed.handle(
        data,
        strings: strings ?? this.strings,
        show: showLocalNotification,
        cancel: cancelLocalNotification,
        suppress: suppress,
      );

  /// Requests the OS notification permission via FCM. No-op when unavailable.
  Future<void> requestPermission() async {
    final messaging = _messaging;
    if (messaging == null) return;
    try {
      await messaging.requestPermission();
    } on Object catch (error, stackTrace) {
      AppLogger.warn('Push permission request failed', error, stackTrace);
    }
  }

  /// Returns the current FCM registration token, or `null` when push is
  /// unavailable or the token cannot be fetched. Never throws.
  Future<String?> getToken() async {
    final messaging = _messaging;
    if (!_available || messaging == null) return null;
    try {
      return await messaging.getToken();
    } on Object catch (error, stackTrace) {
      AppLogger.warn('Failed to fetch FCM token', error, stackTrace);
      return null;
    }
  }

  /// Displays a local notification for a turn-completed (or similar) event,
  /// e.g. driven by a bridge `stream/turn/completed` notification while the app
  /// is foregrounded. A [key] names the thing it is about (an approval's or
  /// question's id) so [cancelLocalNotification] can take it back once that is
  /// settled; without one every notification is its own. Never throws.
  Future<void> showLocalNotification({
    required String title,
    required String body,
    String? subtitle,
    String? payload,
    String? key,
  }) async {
    try {
      await _localNotifications.show(
        key != null
            ? notificationIdFor(key)
            : DateTime.now().millisecondsSinceEpoch.remainder(1 << 31),
        title,
        body,
        NotificationDetails(
          android: AndroidNotificationDetails(
            'uxnan_turns',
            'Agent activity',
            channelDescription:
                'Replies, errors and requests for you from your coding agents.',
            importance: Importance.high,
            priority: Priority.high,
            icon: _kNotificationIcon,
            color: _kNotificationColor,
            // The project, beside the app name in the header.
            subText: subtitle,
            // A preview may run past one line: let the shade expand it.
            styleInformation: BigTextStyleInformation(body),
          ),
          iOS: DarwinNotificationDetails(subtitle: subtitle),
        ),
        payload: payload,
      );
    } on Object catch (error, stackTrace) {
      AppLogger.warn('Failed to show local notification', error, stackTrace);
    }
  }

  /// Removes the local notification shown for [key], if it is still up (the
  /// request it announced was answered here or on another client). Never
  /// throws.
  Future<void> cancelLocalNotification(String key) async {
    try {
      await _localNotifications.cancel(notificationIdFor(key));
    } on Object catch (error, stackTrace) {
      AppLogger.warn(
        'Failed to cancel a local notification',
        error,
        stackTrace,
      );
    }
  }

  /// The `threadId` of the notification that cold-started the app (tapped while
  /// the app was terminated), or `null` when the app launched normally. Checks
  /// both a local-notification launch and an FCM initial message. Never throws.
  Future<String?> initialThreadId() async {
    try {
      final launch =
          await _localNotifications.getNotificationAppLaunchDetails();
      if (launch?.didNotificationLaunchApp ?? false) {
        final payload = launch?.notificationResponse?.payload;
        if (payload != null && payload.isNotEmpty) return payload;
      }
    } on Object catch (error, stackTrace) {
      AppLogger.warn(
        'Failed to read notification launch details',
        error,
        stackTrace,
      );
    }
    final messaging = _messaging;
    if (messaging != null) {
      try {
        // An iOS push the system showed with its generic text: the thread is
        // inside the sealed data.
        final initial = await messaging.getInitialMessage();
        final threadId = initial == null
            ? null
            : (await _sealed.open(initial.data))?.threadId;
        if (threadId != null && threadId.isNotEmpty) return threadId;
      } on Object catch (error, stackTrace) {
        AppLogger.warn(
          'Failed to read the initial push message',
          error,
          stackTrace,
        );
      }
    }
    return null;
  }

  /// Closes the tap stream. The service lives for the whole app, so this is
  /// called from the owning provider's `onDispose`.
  Future<void> dispose() async {
    await _tapController.close();
  }

  Future<void> _initLocalNotifications() async {
    const initSettings = InitializationSettings(
      android: AndroidInitializationSettings(_kNotificationIcon),
      iOS: DarwinInitializationSettings(),
    );
    await _localNotifications.initialize(
      initSettings,
      onDidReceiveNotificationResponse: _handleNotificationResponse,
    );
    final androidImpl =
        _localNotifications.resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>();
    await androidImpl?.createNotificationChannel(_channel);
  }

  void _handleNotificationResponse(NotificationResponse response) {
    _emitTap(response.payload);
  }

  void _handleOpenedAppMessage(RemoteMessage message) {
    unawaited(
      _sealed.open(message.data).then((push) => _emitTap(push?.threadId)),
    );
  }

  void _emitTap(String? threadId) {
    if (threadId == null || threadId.isEmpty) return;
    if (_tapController.isClosed) return;
    _tapController.add(threadId);
  }

  void _handleForegroundMessage(RemoteMessage message) {
    unawaited(
      handleSealedPush(
        message.data,
        suppress: (push) => shouldSuppressForegroundPush(
          threadId: push.threadId,
          foregroundThreadId: foregroundThreadId?.call(),
          connected: isConnected?.call() ?? false,
        ),
      ),
    );
  }
}

/// Whether a **foreground** FCM push for [threadId] should be suppressed:
///  - the conversation is the one on screen ([foregroundThreadId]) — the user
///    already sees the reply live; or
///  - a live bridge connection is active ([connected]) — the WS + domain-event
///    path already raises the notification (with per-thread suppression), so a
///    foreground push would duplicate it.
/// A disconnected foreground (e.g. the devices list) still surfaces the push.
bool shouldSuppressForegroundPush({
  required String? threadId,
  required String? foregroundThreadId,
  required bool connected,
}) {
  if (threadId != null && foregroundThreadId == threadId) return true;
  if (connected) return true;
  return false;
}

/// A notification id for [key] that is the same on every run (FNV-1a, 31
/// bits): `String.hashCode` is not promised to be stable, and a notification
/// shown before a restart must still be the one cancelled after it.
int notificationIdFor(String key) {
  var hash = 0x811c9dc5;
  for (final unit in key.codeUnits) {
    hash ^= unit;
    hash = (hash * 0x01000193) & 0xffffffff;
  }
  return hash & 0x7fffffff;
}
