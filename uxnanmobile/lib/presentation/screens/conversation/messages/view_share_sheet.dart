import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:uxnan/core/utils/logger.dart';
import 'package:uxnan/domain/value_objects/pc_preferences.dart';
import 'package:uxnan/domain/value_objects/rpc_message.dart';
import 'package:uxnan/domain/value_objects/share_link.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/profile/shared_links_section.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/ne_button.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// Opens the Share sheet of the agent view [viewId]: its link (create, send,
/// copy, revoke) through the PC's bridge, and "Export as HTML file", which
/// needs no relay — the page [readHtml] returns is already self-contained.
Future<void> showViewShareSheet(
  BuildContext context, {
  required String viewId,
  required String title,
  required Future<String> Function() readHtml,
}) =>
    showModalBottomSheet<void>(
      context: context,
      anchorPoint: context.displayAnchor,
      useRootNavigator: true,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => ViewShareSheet(
        viewId: viewId,
        title: title,
        readHtml: readHtml,
      ),
    );

/// Writes [html] to a temporary `.html` file named after [title] and opens
/// the system share sheet with it. Resolves whether the sheet was shown.
Future<bool> exportHtmlFile({
  required String title,
  required String html,
  required Rect origin,
}) async {
  try {
    final dir = await getTemporaryDirectory();
    final safe = title
        .replaceAll(RegExp(r'[^\w.-]+'), '-')
        .replaceAll(RegExp(r'^-+|-+$'), '');
    final file = File('${dir.path}/${safe.isEmpty ? 'page' : safe}.html');
    await file.writeAsString(html);
    await Share.shareXFiles(
      [XFile(file.path, mimeType: 'text/html')],
      subject: title,
      sharePositionOrigin: origin,
    );
    return true;
  } on Object catch (error, stackTrace) {
    AppLogger.warn('view export to file failed', error, stackTrace);
    return false;
  }
}

/// The body of [showViewShareSheet].
class ViewShareSheet extends ConsumerStatefulWidget {
  /// Creates a [ViewShareSheet].
  const ViewShareSheet({
    required this.viewId,
    required this.title,
    required this.readHtml,
    super.key,
  });

  /// The view to share.
  final String viewId;

  /// Its title, used for the link and the exported file.
  final String title;

  /// The prepared page, for the export.
  final Future<String> Function() readHtml;

  @override
  ConsumerState<ViewShareSheet> createState() => _ViewShareSheetState();
}

class _ViewShareSheetState extends ConsumerState<ViewShareSheet> {
  /// Starts from the PC's default lifetime (a shared setting); picking
  /// another here applies to this link only. `null`: until revoked.
  late int? _days = switch (ref.read(pcPreferencesProvider).value) {
    final PcPreferences preferences => preferences.shareLifetimeDays,
    null => defaultShareLifetimeDays,
  };
  bool _creating = false;
  bool _exporting = false;

  void _say(String message) {
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _create() async {
    final l10n = AppLocalizations.of(context);
    // Read now: the sheet is laid out here, and may not be once this returns.
    final origin = context.shareOrigin;
    setState(() => _creating = true);
    try {
      final link = await ref.read(shareManagerProvider).shareView(
            widget.viewId,
            title: widget.title,
            expiresIn: switch (_days) {
              final int days => Duration(days: days),
              null => null,
            },
          );
      if (!mounted) return;
      // Straight to the system sheet: what the person came to do.
      await sendShareLink(link, origin: origin);
    } on RpcError catch (error) {
      if (mounted) _say(error.message);
    } on Object catch (error, stackTrace) {
      AppLogger.warn('share/create got no answer', error, stackTrace);
      if (mounted) _say(l10n.shareNoAnswer);
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  Future<void> _export() async {
    final l10n = AppLocalizations.of(context);
    final origin = context.shareOrigin;
    setState(() => _exporting = true);
    var shown = false;
    try {
      shown = await exportHtmlFile(
        title: widget.title,
        html: await widget.readHtml(),
        origin: origin,
      );
    } on Object catch (error, stackTrace) {
      AppLogger.warn('view export: page not read', error, stackTrace);
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
    if (!shown && mounted) _say(l10n.shareExportFailed);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final list = ref.watch(shareListProvider).value;
    final existing = list?.forView(widget.viewId);
    final muted = textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant);

    final Widget linkPart;
    if (existing != null) {
      linkPart = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ShareLinkText(link: existing),
          const SizedBox(height: UxnanSpacing.xs),
          Text(shareExpiryText(l10n, existing.expiresIn), style: muted),
          const SizedBox(height: UxnanSpacing.md),
          NeButton.icon(
            label: l10n.shareSendLink,
            icon: UxIcons.iosShare,
            onPressed: existing.url == null
                ? null
                : () => unawaited(
                      sendShareLink(existing, origin: context.shareOrigin),
                    ),
          ),
          const SizedBox(height: UxnanSpacing.sm),
          Row(
            children: [
              Expanded(
                child: TextButton.icon(
                  onPressed: existing.url == null
                      ? null
                      : () => unawaited(copyShareLink(context, existing)),
                  icon: const UxIcon(UxIcons.copy, size: 18),
                  label: Text(l10n.shareCopy),
                ),
              ),
              Expanded(
                child: TextButton.icon(
                  style: TextButton.styleFrom(foregroundColor: colors.error),
                  onPressed: () => unawaited(
                    revokeShareLink(
                      context,
                      ref.read(shareManagerProvider),
                      existing,
                    ),
                  ),
                  icon: const UxIcon(UxIcons.delete, size: 18),
                  label: Text(l10n.shareRevoke),
                ),
              ),
            ],
          ),
        ],
      );
    } else if (list?.availability == ShareAvailability.ready) {
      linkPart = Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(l10n.shareExpiryLabel, style: muted),
          const SizedBox(height: UxnanSpacing.sm),
          ShareLifetimePicker(
            selected: _days,
            onChanged: (days) => setState(() => _days = days),
          ),
          const SizedBox(height: UxnanSpacing.lg),
          NeButton.icon(
            label: _creating ? l10n.shareCreating : l10n.shareCreate,
            icon: UxIcons.link,
            onPressed: _creating ? null : () => unawaited(_create()),
          ),
        ],
      );
    } else {
      linkPart = Text(
        switch (list?.availability) {
          ShareAvailability.noRelay => l10n.shareNeedsRelay,
          ShareAvailability.updateNeeded => l10n.shareNeedsUpdate,
          _ => l10n.shareUnavailable,
        },
        style: textTheme.bodyMedium,
      );
    }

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
            Text(l10n.shareTitle, style: textTheme.titleLarge),
            const SizedBox(height: UxnanSpacing.xs),
            Text(l10n.sharePrivacy, style: muted),
            const SizedBox(height: UxnanSpacing.lg),
            linkPart,
            const SizedBox(height: UxnanSpacing.lg),
            const Divider(height: 1),
            const SizedBox(height: UxnanSpacing.sm),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: _exporting
                  ? const SizedBox.square(
                      dimension: UxnanSize.iconContent,
                      child: PolygonLoader(),
                    )
                  : const UxIcon(UxIcons.download),
              title: Text(l10n.shareExport),
              subtitle: Text(l10n.shareExportHint),
              onTap: _exporting ? null : () => unawaited(_export()),
            ),
          ],
        ),
      ),
    );
  }
}
