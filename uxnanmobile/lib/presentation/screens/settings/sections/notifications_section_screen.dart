import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/expressive_card.dart';
import 'package:uxnan/presentation/widgets/ne_entrance_scope.dart';
import 'package:uxnan/presentation/widgets/ne_top_bar.dart';
import 'package:uxnan/presentation/widgets/settings_tiles.dart';

/// The Notifications settings section: choose which agent events notify you.
/// Reached from the settings landing; renders the two notification toggles as a
/// dynamic-corner card group (same tone as the rest of settings). Toggles
/// persist locally and push to the bridge (`notifications/update`).
class NotificationsSectionScreen extends ConsumerWidget {
  /// Creates the notifications section screen.
  const NotificationsSectionScreen({this.embedded = false, super.key});

  /// Whether this is the **content of a pane** rather than a pushed screen.
  ///
  /// Embedded it keeps its title — the pane needs to say which section it is —
  /// but drops the back arrow: in the two-pane layout there is nothing behind
  /// it, and `canPop` would answer for the Settings route still open on the
  /// left, so tapping it would leave Settings entirely.
  final bool embedded;

  /// Pushes the screen onto the navigator.
  static Future<void> push(BuildContext context) {
    return Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const NotificationsSectionScreen(),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final prefs = ref.watch(notificationPreferencesProvider);
    final notifications = ref.read(notificationPreferencesProvider.notifier);
    final backgroundOff = switch (ref.watch(backgroundPushOffProvider)) {
      null => null,
      'disabled' => l10n.settingsNotificationsBackgroundOffDisabled,
      _ => l10n.settingsNotificationsBackgroundOffNoGateway,
    };

    return NeScaffold(
      automaticBackButton: !embedded,
      title: l10n.settingsNotificationsSection,
      slivers: [
        SliverPadding(
          padding: const EdgeInsets.fromLTRB(
            UxnanSpacing.lg,
            UxnanSpacing.sm,
            UxnanSpacing.lg,
            UxnanSpacing.xxl,
          ),
          sliver: SliverList.list(
            children: NeEntranceScope.stagger([
              NeSectionHeader(
                label: l10n.settingsNotificationsEventsGroup,
                first: true,
              ),
              ExpressiveCardGroup(
                count: 3,
                itemBuilder: (context, i, pos) => switch (i) {
                  0 => NeSwitchTile(
                      position: pos,
                      icon: UxIcons.checkCircle,
                      title: l10n.settingsTurnCompletedTitle,
                      subtitle: l10n.settingsTurnCompletedSubtitle,
                      value: prefs.turnCompleted,
                      onChanged: (v) =>
                          notifications.save(prefs.copyWith(turnCompleted: v)),
                    ),
                  1 => NeSwitchTile(
                      position: pos,
                      icon: UxIcons.notifications,
                      title: l10n.settingsNeedsInputTitle,
                      subtitle: l10n.settingsNeedsInputSubtitle,
                      value: prefs.needsInput,
                      onChanged: (v) =>
                          notifications.save(prefs.copyWith(needsInput: v)),
                    ),
                  _ => NeSwitchTile(
                      position: pos,
                      icon: UxIcons.error,
                      title: l10n.settingsTurnErrorTitle,
                      subtitle: l10n.settingsTurnErrorSubtitle,
                      value: prefs.turnError,
                      onChanged: (v) =>
                          notifications.save(prefs.copyWith(turnError: v)),
                    ),
                },
              ),
              NeSectionHint(text: l10n.settingsNotificationsHint),
              if (backgroundOff != null) NeSectionHint(text: backgroundOff),
            ]),
          ),
        ),
      ],
    );
  }
}
