import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uxnan/application/managers/share_manager.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/share_link.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/theme/typography.dart';
import 'package:uxnan/presentation/widgets/connected_button_group.dart';
import 'package:uxnan/presentation/widgets/expressive_card.dart';
import 'package:uxnan/presentation/widgets/settings_tiles.dart';

/// How long a link has left, in the words every list on the phone uses:
/// "Expires in 3 days", "Expires in 5 h", "Expires in under an hour" or
/// "No expiry". One rule, the same as the desktop's.
String shareExpiryText(AppLocalizations l10n, Duration? expiresIn) {
  if (expiresIn == null) return l10n.shareNoExpiry;
  final hours = expiresIn.inHours;
  if (hours < 1) return l10n.shareExpiresSoon;
  if (hours < 48) return l10n.shareExpiresHours(hours);
  return l10n.shareExpiresDays(expiresIn.inDays);
}

/// The kind of a shared page, as a label.
String shareKindText(AppLocalizations l10n, ShareKind kind) => switch (kind) {
      ShareKind.view => l10n.shareKindView,
      ShareKind.html => l10n.shareKindHtml,
      ShareKind.markdown => l10n.shareKindMarkdown,
    };

/// The one line under a link: its kind, its time left, and who published it.
String shareSubtitle(AppLocalizations l10n, ShareLink link) => [
      shareKindText(l10n, link.kind),
      shareExpiryText(l10n, link.expiresIn),
      if (link.byAgent) l10n.shareByAgent,
    ].join(' · ');

/// Opens the system share sheet with [link]'s URL.
///
/// [origin] is the on-screen rectangle of what asked for it: a tablet shows the
/// share sheet as a popover pointing there, and refuses to show one without it.
Future<void> sendShareLink(ShareLink link, {required Rect origin}) async {
  final url = link.url;
  if (url == null) return;
  await Share.share(url, subject: link.title, sharePositionOrigin: origin);
}

/// Copies [link]'s URL and says so.
Future<void> copyShareLink(BuildContext context, ShareLink link) async {
  final url = link.url;
  if (url == null) return;
  final messenger = ScaffoldMessenger.of(context);
  final copied = AppLocalizations.of(context).shareCopied;
  await Clipboard.setData(ClipboardData(text: url));
  messenger
    ..clearSnackBars()
    ..showSnackBar(SnackBar(content: Text(copied)));
}

/// Asks before revoking, then revokes [link] through [manager]. Resolves
/// whether it was revoked; the bridge's refusal is shown as it wrote it.
Future<bool> revokeShareLink(
  BuildContext context,
  ShareManager manager,
  ShareLink link,
) async {
  final l10n = AppLocalizations.of(context);
  final messenger = ScaffoldMessenger.of(context);
  final confirmed = await showDialog<bool>(
    context: context,
    anchorPoint: context.displayAnchor,
    builder: (context) => AlertDialog(
      title: Text(l10n.shareRevokeConfirmTitle),
      content: Text(l10n.shareRevokeConfirmBody),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: Text(l10n.actionCancel),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, true),
          child: Text(l10n.shareRevoke),
        ),
      ],
    ),
  );
  if (confirmed != true) return false;
  String message;
  var revoked = false;
  try {
    await manager.revoke(link.shareId);
    message = l10n.shareRevoked;
    revoked = true;
  } on RpcError catch (error) {
    message = error.message;
  } on Object catch (error, stackTrace) {
    AppLogger.warn('share/revoke got no answer', error, stackTrace);
    message = l10n.shareNoAnswer;
  }
  messenger
    ..clearSnackBars()
    ..showSnackBar(SnackBar(content: Text(message)));
  return revoked;
}

/// Picks how long a link lives: one of [shareLifetimeChoices] (`null`: until
/// revoked). The same control for one new link and for the PC's default.
class ShareLifetimePicker extends StatelessWidget {
  /// Creates a [ShareLifetimePicker].
  const ShareLifetimePicker({
    required this.selected,
    required this.onChanged,
    super.key,
  });

  /// The lifetime chosen now, in days (`null`: until revoked).
  final int? selected;

  /// Called with the lifetime picked.
  final ValueChanged<int?> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return ConnectedButtonGroup<int?>(
      values: shareLifetimeChoices,
      selected: selected,
      onChanged: onChanged,
      labelBuilder: (days, _) => Text(
        days == null ? l10n.shareExpiryNever : l10n.shareExpiryDays(days),
      ),
    );
  }
}

/// "Shared links" on the connected PC's details: whether agents may publish,
/// how long a new link lives unless its publisher says (the PC's shared
/// `shareLifetimeDays`), and every link its bridge published — each opens
/// Share / Copy / Revoke.
///
/// A client of the bridge (architecture/02a §5.10.4): it mirrors
/// `shareListProvider` and asks through `ShareManager`. Hidden while the PC is
/// not connected or its bridge predates shared links.
class SharedLinksSection extends ConsumerStatefulWidget {
  /// Creates a [SharedLinksSection].
  const SharedLinksSection({super.key});

  @override
  ConsumerState<SharedLinksSection> createState() => _SharedLinksSectionState();
}

class _SharedLinksSectionState extends ConsumerState<SharedLinksSection> {
  bool _switching = false;

  Future<void> _setAgentSharing(bool enabled) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _switching = true);
    try {
      await ref.read(shareManagerProvider).setAgentSharing(enabled: enabled);
    } on RpcError catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(error.message)));
    } on Object catch (error, stackTrace) {
      AppLogger.warn(
        'settings/set agentSharing got no answer',
        error,
        stackTrace,
      );
      messenger.showSnackBar(SnackBar(content: Text(l10n.shareNoAnswer)));
    } finally {
      if (mounted) setState(() => _switching = false);
    }
  }

  Future<void> _setLifetime(int? days) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(bridgeReplicaProvider).setShareLifetime(days);
    } on RpcError catch (error) {
      messenger.showSnackBar(SnackBar(content: Text(error.message)));
    } on Object catch (error, stackTrace) {
      AppLogger.warn(
        'settings/set shareLifetimeDays got no answer',
        error,
        stackTrace,
      );
      messenger.showSnackBar(SnackBar(content: Text(l10n.shareNoAnswer)));
    }
  }

  Future<void> _openLink(ShareLink link) => showModalBottomSheet<void>(
        context: context,
        anchorPoint: context.displayAnchor,
        useRootNavigator: true,
        showDragHandle: true,
        builder: (sheetContext) => _LinkActionsSheet(link: link),
      );

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final list = ref.watch(shareListProvider).value;
    final preferences = ref.watch(pcPreferencesProvider).value;
    if (list == null) return const SizedBox.shrink();
    final hint = switch (list.availability) {
      ShareAvailability.ready => null,
      ShareAvailability.noRelay => l10n.shareNeedsRelay,
      ShareAvailability.updateNeeded => l10n.shareNeedsUpdate,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(l10n.sharedLinksTitle, style: textTheme.titleLarge),
        const SizedBox(height: UxnanSpacing.sm),
        ExpressiveCardGroup(
          count: 1 + list.links.length,
          itemBuilder: (context, index, position) {
            if (index == 0) {
              return NeSwitchTile(
                position: position,
                icon: UxIcons.smartToy,
                title: l10n.sharedLinksAgentTitle,
                subtitle: l10n.sharedLinksAgentSubtitle,
                value: list.agentSharing,
                onChanged: _switching ? (_) {} : _setAgentSharing,
              );
            }
            final link = list.links[index - 1];
            return NeNavTile(
              key: ValueKey(link.shareId),
              position: position,
              icon: link.kind == ShareKind.view
                  ? UxIcons.public
                  : UxIcons.description,
              title: link.title,
              subtitle: shareSubtitle(l10n, link),
              onTap: () => unawaited(_openLink(link)),
            );
          },
        ),
        if (hint != null) NeSectionHint(text: hint),
        if (list.links.isEmpty && hint == null)
          NeSectionHint(text: l10n.sharedLinksEmpty),
        if (preferences != null) ...[
          const SizedBox(height: UxnanSpacing.lg),
          Text(l10n.sharedLinksLifetimeTitle, style: textTheme.titleSmall),
          const SizedBox(height: UxnanSpacing.xs),
          Text(
            l10n.sharedLinksLifetimeSubtitle,
            style:
                textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),
          ),
          const SizedBox(height: UxnanSpacing.sm),
          ShareLifetimePicker(
            selected: preferences.shareLifetimeDays,
            onChanged: (days) => unawaited(_setLifetime(days)),
          ),
        ],
      ],
    );
  }
}

/// What can be done with one link: send it, copy it, revoke it.
class _LinkActionsSheet extends ConsumerWidget {
  const _LinkActionsSheet({required this.link});

  final ShareLink link;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final hasUrl = link.url != null;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          UxnanSpacing.lg,
          0,
          UxnanSpacing.lg,
          UxnanSpacing.lg,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(link.title, style: textTheme.titleMedium),
            const SizedBox(height: UxnanSpacing.xs),
            Text(
              shareSubtitle(l10n, link),
              style:
                  textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),
            ),
            const SizedBox(height: UxnanSpacing.md),
            ShareLinkText(link: link),
            const SizedBox(height: UxnanSpacing.md),
            ExpressiveCardGroup(
              count: 3,
              itemBuilder: (context, index, position) => switch (index) {
                0 => NeNavTile(
                    position: position,
                    icon: UxIcons.iosShare,
                    title: l10n.shareSendLink,
                    trailing: const SizedBox.shrink(),
                    onTap: hasUrl
                        ? () => unawaited(
                              sendShareLink(link, origin: context.shareOrigin),
                            )
                        : () {},
                  ),
                1 => NeNavTile(
                    position: position,
                    icon: UxIcons.copy,
                    title: l10n.shareCopy,
                    trailing: const SizedBox.shrink(),
                    onTap: hasUrl
                        ? () => unawaited(copyShareLink(context, link))
                        : () {},
                  ),
                _ => NeNavTile(
                    position: position,
                    icon: UxIcons.delete,
                    title: l10n.shareRevoke,
                    trailing: const SizedBox.shrink(),
                    onTap: () async {
                      final navigator = Navigator.of(context);
                      final revoked = await revokeShareLink(
                        context,
                        ref.read(shareManagerProvider),
                        link,
                      );
                      if (revoked) navigator.pop();
                    },
                  ),
              },
            ),
          ],
        ),
      ),
    );
  }
}

/// The link itself, selectable, in a quiet surface — or why it cannot be
/// shown.
class ShareLinkText extends StatelessWidget {
  /// Creates a [ShareLinkText].
  const ShareLinkText({required this.link, super.key});

  /// The link to show.
  final ShareLink link;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final l10n = AppLocalizations.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: colors.surfaceContainerHigh,
        borderRadius: BorderRadius.circular(UxnanSpacing.md),
      ),
      child: Padding(
        padding: const EdgeInsets.all(UxnanSpacing.md),
        child: SelectableText(
          link.url ?? l10n.shareLinkLost,
          maxLines: 3,
          style: textTheme.bodySmall
              ?.copyWith(fontFamily: UxnanTypography.monoFontFamily),
        ),
      ),
    );
  }
}
