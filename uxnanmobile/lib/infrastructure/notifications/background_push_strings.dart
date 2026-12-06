import 'dart:ui';

import 'package:uxnan/infrastructure/notifications/push_notification_strings.dart';
import 'package:uxnan/infrastructure/storage/appearance_preferences_store.dart';
import 'package:uxnan/l10n/app_localizations.dart';

/// The notification copy for the background push isolate, which has no widget
/// tree to read `AppLocalizations` from: the language the person picked in the
/// app, else the device's first supported language, else English. Never
/// throws.
Future<PushNotificationStrings> backgroundPushStrings({
  AppearancePreferencesStore? appearance,
  List<Locale>? deviceLocales,
}) async {
  try {
    final tag =
        await (appearance ?? AppearancePreferencesStore()).readLocaleTag();
    final candidates = [
      if (tag != null) Locale(tag),
      ...(deviceLocales ?? PlatformDispatcher.instance.locales),
    ];
    for (final locale in candidates) {
      if (_supported(locale)) {
        return pushStringsFor(lookupAppLocalizations(locale));
      }
    }
  } on Object {
    // Fall through to English.
  }
  return const PushNotificationStrings.fallback();
}

/// The notification copy of [l10n].
PushNotificationStrings pushStringsFor(AppLocalizations l10n) =>
    PushNotificationStrings(
      turnCompletedBody: l10n.pushTurnCompletedBody,
      turnErrorBody: l10n.pushTurnErrorBody,
      approvalNeededBody: l10n.pushApprovalNeededBody,
      questionBody: l10n.pushQuestionBody,
      fallbackTitle: l10n.pushFallbackTitle,
    );

bool _supported(Locale locale) => AppLocalizations.supportedLocales
    .any((supported) => supported.languageCode == locale.languageCode);
