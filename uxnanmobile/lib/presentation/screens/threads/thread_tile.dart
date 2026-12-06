import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/core/utils/clock_format.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/enums/agent_id.dart';
import 'package:uxnan/domain/enums/agent_run_state.dart';
import 'package:uxnan/domain/enums/client_kind.dart';
import 'package:uxnan/domain/enums/thread_status.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/agent_run_state_provider.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/providers/open_thread_provider.dart';
import 'package:uxnan/presentation/providers/thread_preview_provider.dart';
import 'package:uxnan/presentation/router/app_router.dart';
import 'package:uxnan/presentation/router/pane_navigation.dart';
import 'package:uxnan/presentation/screens/threads/conversation_continuity.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/agent_logo.dart';
import 'package:uxnan/presentation/widgets/agent_status_indicator.dart';
import 'package:uxnan/presentation/widgets/agent_visuals.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/ne_card.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// A per-thread action chosen from the long-press menu.
enum _ThreadAction {
  rename,
  copyId,
  transfer,
  fork,
  close,
  reopen,
  archive,
  unarchive,
  delete,
}

/// A conversation row used by both the active threads list and the archived
/// list. Tapping opens the conversation; long-pressing opens the actions menu
/// (rename / copy id / close · reopen / archive · unarchive / delete), adapted
/// to the thread's status. Swiping an open or closed row toward the start
/// closes or reopens it (architecture/02a §5.8.16), with an undo.
class ThreadTile extends ConsumerStatefulWidget {
  /// Creates a [ThreadTile].
  const ThreadTile({required this.thread, this.compact = false, super.key});

  /// The thread to render.
  final Thread thread;

  /// Whether to use the denser, single-line layout (smaller avatar, no
  /// subtitle row). Defaults to the full two-line tile.
  final bool compact;

  @override
  ConsumerState<ThreadTile> createState() => _ThreadTileState();
}

class _ThreadTileState extends ConsumerState<ThreadTile>
    with SingleTickerProviderStateMixin {
  /// Drives the delete exit: the card fades over the first half, then its
  /// height collapses over the second half, so the neighbouring rows slide up
  /// smoothly before the row is finally removed from the list.
  late final AnimationController _removal = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 320),
  );
  late final Animation<double> _fade = CurvedAnimation(
    parent: _removal,
    curve: const Interval(0, 0.5, curve: Curves.easeOut),
  );
  late final Animation<double> _collapse = CurvedAnimation(
    parent: _removal,
    curve: const Interval(0.3, 1, curve: Curves.easeInOut),
  );

  /// True from the moment a delete is confirmed: the card dims, floats the
  /// app's loader and stops taking taps while it animates out.
  bool _deleting = false;

  @override
  void dispose() {
    _removal.dispose();
    super.dispose();
  }

  /// Confirms, plays the exit animation, then commits the delete. The DB row is
  /// removed only after the card has animated away, so the list mutates while
  /// this slot is already invisible (no abrupt disappearance). The repository
  /// delete cascades to the thread's messages/turns/draft/git-log.
  Future<void> _delete() async {
    final confirmed = await confirmDeleteThread(context, widget.thread);
    if (!confirmed || !mounted) return;
    // Honour the platform "reduce motion" setting: drop the row without the
    // fade-collapse (the manager clears in-memory state and the list rebuilds).
    final reduceMotion = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (reduceMotion) {
      await ref.read(threadManagerProvider).deleteThread(widget.thread.id);
      return;
    }
    setState(() => _deleting = true);
    await _removal.forward();
    if (!mounted) return;
    await ref.read(threadManagerProvider).deleteThread(widget.thread.id);
  }

  @override
  Widget build(BuildContext context) {
    final thread = widget.thread;
    final compact = widget.compact;
    final colors = Theme.of(context).colorScheme;
    final agent = AgentIdParsing.fromWireId(thread.agentId);
    // One derived state instead of three raw signals: running/waiting/blocked/
    // done/idle, tracked even while this screen is closed.
    final status = ref.watch(agentRunStatusProvider(thread.id));
    // Unread agent reply: tint the tile and emphasize it so it stands out.
    final unread = ref.watch(unreadForProvider(thread.id));
    // The row you are reading, in the layout where the list stays beside it.
    // `secondaryContainer` is M3's own selected-item role — never a coloured
    // border, which reads as an error state at this size.
    final selected = ref.watch(openThreadProvider) == thread.id;
    final card = NeCard(
      // Selection outranks unread: a conversation you have open cannot
      // meaningfully still be asking for attention, and two tints at once
      // would just muddy each other.
      color: selected
          ? colors.secondaryContainer
          : unread
              ? Color.alphaBlend(
                  colors.primary.withValues(alpha: 0.10),
                  colors.surfaceContainer,
                )
              : null,
      padding: compact
          ? const EdgeInsets.symmetric(
              horizontal: UxnanSpacing.md,
              vertical: UxnanSpacing.sm,
            )
          : const EdgeInsets.all(UxnanSpacing.md),
      onTap: () => context.openInPane(AppRoutes.conversation(thread.id)),
      onLongPress: () =>
          showThreadActions(context, ref, thread, onDelete: _delete),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // State first, then WHO — the order `uxnandesktop` reads in, and the
          // order the eye needs: whether a row wants you decides whether you
          // read the rest of it. Both marks sit on the first line's baseline so
          // a two-line row does not centre them against its own height.
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: AgentStatusIndicator(status: status),
          ),
          const SizedBox(width: UxnanSpacing.sm),
          Padding(
            padding: const EdgeInsets.only(top: 1),
            // A step above the indicator: the mark identifies, the indicator
            // only signals, so it should not out-shout it.
            child: AgentLogo(agent: agent),
          ),
          const SizedBox(width: UxnanSpacing.sm),
          Expanded(
            child: compact
                ? _CompactContent(
                    thread: thread,
                    status: status,
                    unread: unread,
                  )
                : _FullContent(
                    thread: thread,
                    status: status,
                    unread: unread,
                  ),
          ),
        ],
      ),
    );

    // While deleting, dim the card and float the app's shape-morphing loader
    // over it; the whole stack then fades and collapses via [_removal].
    final content = _deleting
        ? Stack(
            alignment: Alignment.center,
            children: [
              Opacity(opacity: 0.4, child: IgnorePointer(child: card)),
              const PolygonLoader(size: 22),
            ],
          )
        : thread.status == ThreadStatus.archived
            ? card
            : _SwipeToClose(thread: thread, child: card);

    // Wraps every row: at rest the reversed animations sit at 1 (full size and
    // opacity), so this is a no-op until [_delete] drives [_removal] forward.
    return SizeTransition(
      alignment: Alignment.topCenter,
      sizeFactor: ReverseAnimation(_collapse),
      child: FadeTransition(
        opacity: ReverseAnimation(_fade),
        child: content,
      ),
    );
  }
}

/// Swiping a conversation toward the start closes it — the person is done
/// with it for now, on every device — or reopens a closed one. Nothing is
/// deleted, so it acts at once and offers an undo instead of asking first.
///
/// The row is never dismissed by the gesture itself: it springs back, and the
/// list moves it where it now belongs (folded under its project's closed
/// conversations, or back among the open ones). A closed conversation that
/// still needs the person stays in place, which a dismissed row could not.
class _SwipeToClose extends ConsumerWidget {
  const _SwipeToClose({required this.thread, required this.child});

  final Thread thread;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final closing = thread.status != ThreadStatus.closed;
    return Dismissible(
      key: ValueKey('swipe-${thread.id}'),
      direction: DismissDirection.endToStart,
      // A deliberate pull, not a scroll that drifted sideways.
      dismissThresholds: const {DismissDirection.endToStart: 0.35},
      background: Container(
        alignment: AlignmentDirectional.centerEnd,
        padding: const EdgeInsets.symmetric(horizontal: UxnanSpacing.lg),
        decoration: BoxDecoration(
          color: colors.secondaryContainer,
          borderRadius: const BorderRadius.all(UxnanRadius.lg),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              closing ? l10n.threadActionClose : l10n.threadActionReopen,
              style: textTheme.labelLarge
                  ?.copyWith(color: colors.onSecondaryContainer),
            ),
            const SizedBox(width: UxnanSpacing.sm),
            UxIcon(
              closing ? UxIcons.closeConversation : UxIcons.reopenConversation,
              color: colors.onSecondaryContainer,
            ),
          ],
        ),
      ),
      confirmDismiss: (_) async {
        final manager = ref.read(threadManagerProvider);
        final messenger = ScaffoldMessenger.of(context);
        if (closing) {
          await manager.closeThread(thread.id);
        } else {
          await manager.reopenThread(thread.id);
        }
        messenger
          ..clearSnackBars()
          ..showSnackBar(
            SnackBar(
              content: Text(
                closing ? l10n.threadClosedSnack : l10n.threadReopenedSnack,
              ),
              action: SnackBarAction(
                label: l10n.actionUndo,
                onPressed: () => unawaited(
                  closing
                      ? manager.reopenThread(thread.id)
                      : manager.closeThread(thread.id),
                ),
              ),
            ),
          );
        return false;
      },
      child: child,
    );
  }
}

/// A small filled primary dot marking an unread thread.
class _UnreadDot extends StatelessWidget {
  const _UnreadDot();

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 8,
      height: 8,
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.primary,
        shape: BoxShape.circle,
      ),
    );
  }
}

/// The full, two-line tile body: the conversation title + last-activity time,
/// then the activity indicator with what the agent is doing — "Responding…"
/// while a turn runs, its latest reply once one ends, and the agent·folder when
/// there is nothing to show yet. Mirrors the desktop agent card's second line,
/// so a conversation reads the same in both apps.
class _FullContent extends ConsumerWidget {
  const _FullContent({
    required this.thread,
    required this.status,
    required this.unread,
  });
  final Thread thread;
  final AgentRunStatus status;
  final bool unread;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final l10n = AppLocalizations.of(context);
    final responding = status.state == AgentRunState.working;
    // The agent's own words take the line the moment it stops talking; while it
    // works, what it is doing matters more than what it last said.
    // Each turn bumps the thread's activity, and that is what gives the preview
    // a fresh key. Without it the row would keep showing whatever the agent
    // said on the very first turn, forever.
    final previewKey = (
      threadId: thread.id,
      revision: thread.lastActivity?.millisecondsSinceEpoch ?? 0,
    );
    final showsPreview = status.state == AgentRunState.done ||
        status.state == AgentRunState.idle;
    final preview = showsPreview
        ? ref.watch(threadPreviewProvider(previewKey)).value
        : null;

    // What the row says follows what the agent is DOING. "Waiting for you" is
    // the one worth interrupting someone for, so it wins over the agent's last
    // words; only once nothing is pending does the reply take the line back.
    final secondary = switch (status.state) {
      AgentRunState.waiting => l10n.agentStateWaiting,
      AgentRunState.blocked => l10n.agentStateBlocked,
      AgentRunState.working => l10n.threadResponding,
      AgentRunState.done ||
      AgentRunState.idle =>
        (preview != null && preview.isNotEmpty)
            ? preview
            : _subtitleFor(thread),
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                thread.title,
                style: textTheme.titleSmall?.copyWith(
                  fontWeight: unread ? FontWeight.w700 : null,
                ),
                overflow: TextOverflow.ellipsis,
              ),
            ),
            if (unread) ...[
              const SizedBox(width: UxnanSpacing.sm),
              const _UnreadDot(),
            ],
            if (thread.origin?.kind == ClientKind.desktop) ...[
              const SizedBox(width: UxnanSpacing.sm),
              const _DesktopOriginMark(),
            ],
            if (thread.lastActivity != null) ...[
              const SizedBox(width: UxnanSpacing.sm),
              Text(
                formatWhen(thread.lastActivity!),
                style: textTheme.bodySmall?.copyWith(
                  color: colors.onSurfaceVariant,
                ),
              ),
            ],
          ],
        ),
        const SizedBox(height: 2),
        Text(
          secondary,
          style: textTheme.bodySmall?.copyWith(
            color: responding ? colors.primary : colors.onSurfaceVariant,
          ),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
      ],
    );
  }
}

/// The compact, single-line tile body: the activity indicator, the title, and
/// the last-activity time — no subtitle row.
class _CompactContent extends StatelessWidget {
  const _CompactContent({
    required this.thread,
    required this.status,
    required this.unread,
  });
  final Thread thread;
  final AgentRunStatus status;
  final bool unread;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return Row(
      children: [
        Expanded(
          child: Text(
            thread.title,
            style: textTheme.titleSmall?.copyWith(
              fontWeight: unread ? FontWeight.w700 : null,
            ),
            overflow: TextOverflow.ellipsis,
          ),
        ),
        if (unread) ...[
          const SizedBox(width: UxnanSpacing.sm),
          const _UnreadDot(),
        ],
        if (thread.lastActivity != null) ...[
          const SizedBox(width: UxnanSpacing.sm),
          Text(
            formatWhen(thread.lastActivity!),
            style: textTheme.bodySmall?.copyWith(
              color: colors.onSurfaceVariant,
            ),
          ),
        ],
      ],
    );
  }
}

/// Marks a conversation started in Uxnan Desktop, so the list tells apart
/// what began on the PC from what began on a phone (`Thread.origin`).
class _DesktopOriginMark extends StatelessWidget {
  const _DesktopOriginMark();

  @override
  Widget build(BuildContext context) {
    final label = AppLocalizations.of(context).threadOriginDesktop;
    return Tooltip(
      message: label,
      child: Semantics(
        label: label,
        child: UxIcon(
          UxIcons.laptopMac,
          size: 14,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}

String _subtitleFor(Thread thread) {
  final agent =
      AgentVisuals.labelFor(AgentIdParsing.fromWireId(thread.agentId));
  final dir = thread.cwd?.split(RegExp(r'[\\/]')).last;
  return dir == null ? agent : '$agent · $dir';
}

/// Shows the per-thread actions sheet on long-press. The archive / unarchive
/// entry adapts to the thread's current status. The delete entry defers to
/// [onDelete], which the tile uses to confirm, animate the row out, then commit
/// the (cascading) delete.
Future<void> showThreadActions(
  BuildContext context,
  WidgetRef ref,
  Thread thread, {
  required Future<void> Function() onDelete,
}) async {
  final l10n = AppLocalizations.of(context);
  final colors = Theme.of(context).colorScheme;
  final isArchived = thread.status == ThreadStatus.archived;
  // Only against a bridge that continues conversations (which forks with
  // context too); an older one keeps the actions it always had.
  final canContinue = ref.read(bridgeSupportsConversationsProvider);
  final action = await showModalBottomSheet<_ThreadAction>(
    context: context,
    anchorPoint: context.displayAnchor,
    useRootNavigator: true,
    showDragHandle: true,
    builder: (context) => SafeArea(
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              title: Text(thread.title, overflow: TextOverflow.ellipsis),
              subtitle: Text(
                thread.id,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            const Divider(height: 1),
            ListTile(
              leading: const UxIcon(UxIcons.edit),
              title: Text(l10n.threadActionRename),
              onTap: () => Navigator.pop(context, _ThreadAction.rename),
            ),
            ListTile(
              leading: const UxIcon(UxIcons.contentCopy),
              title: Text(l10n.threadActionCopyId),
              onTap: () => Navigator.pop(context, _ThreadAction.copyId),
            ),
            // Continuing it — with another agent, or the same one as a fork —
            // makes a NEW conversation; this one stays (§5.8.21).
            if (canContinue) ...[
              ListTile(
                leading: const UxIcon(UxIcons.altRoute),
                title: Text(l10n.transferAction),
                onTap: () => Navigator.pop(context, _ThreadAction.transfer),
              ),
              ListTile(
                leading: const UxIcon(UxIcons.callSplit),
                title: Text(l10n.threadActionFork),
                onTap: () => Navigator.pop(context, _ThreadAction.fork),
              ),
            ],
            // Open ↔ closed: whether it is in the list on every device. An
            // archived conversation is restored instead.
            if (!isArchived && thread.status == ThreadStatus.closed)
              ListTile(
                leading: const UxIcon(UxIcons.reopenConversation),
                title: Text(l10n.threadActionReopen),
                subtitle: Text(l10n.threadActionReopenHint),
                onTap: () => Navigator.pop(context, _ThreadAction.reopen),
              )
            else if (!isArchived)
              ListTile(
                leading: const UxIcon(UxIcons.closeConversation),
                title: Text(l10n.threadActionClose),
                subtitle: Text(l10n.threadActionCloseHint),
                onTap: () => Navigator.pop(context, _ThreadAction.close),
              ),
            if (isArchived)
              ListTile(
                leading: const UxIcon(UxIcons.unarchive),
                title: Text(l10n.threadActionUnarchive),
                onTap: () => Navigator.pop(context, _ThreadAction.unarchive),
              )
            else
              ListTile(
                leading: const UxIcon(UxIcons.archive),
                title: Text(l10n.threadActionArchive),
                onTap: () => Navigator.pop(context, _ThreadAction.archive),
              ),
            ListTile(
              leading: UxIcon(UxIcons.delete, color: colors.error),
              title: Text(
                l10n.threadActionDelete,
                style: TextStyle(color: colors.error),
              ),
              onTap: () => Navigator.pop(context, _ThreadAction.delete),
            ),
          ],
        ),
      ),
    ),
  );
  if (action == null || !context.mounted) return;
  switch (action) {
    case _ThreadAction.rename:
      await _promptRenameThread(context, ref, thread);
    case _ThreadAction.copyId:
      await Clipboard.setData(ClipboardData(text: thread.id));
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(l10n.threadIdCopied)),
        );
      }
    case _ThreadAction.transfer:
      await continueWithAnotherAgent(context, ref, thread);
    case _ThreadAction.fork:
      await forkConversation(context, ref, thread);
    case _ThreadAction.close:
      await ref.read(threadManagerProvider).closeThread(thread.id);
    case _ThreadAction.reopen:
      await ref.read(threadManagerProvider).reopenThread(thread.id);
    case _ThreadAction.archive:
      await ref.read(threadManagerProvider).archiveThread(thread.id);
    case _ThreadAction.unarchive:
      await ref.read(threadManagerProvider).unarchiveThread(thread.id);
    case _ThreadAction.delete:
      await onDelete();
  }
}

/// Prompts for a new title and renames the thread via the thread manager.
Future<void> _promptRenameThread(
  BuildContext context,
  WidgetRef ref,
  Thread thread,
) async {
  final l10n = AppLocalizations.of(context);
  final newTitle = await showDialog<String>(
    context: context,
    anchorPoint: context.displayAnchor,
    builder: (dialogContext) {
      final controller = TextEditingController(text: thread.title);
      return AlertDialog(
        title: Text(l10n.threadRenameTitle),
        content: TextField(
          controller: controller,
          autofocus: true,
          textInputAction: TextInputAction.done,
          decoration: InputDecoration(labelText: l10n.threadRenameHint),
          onSubmitted: (value) => Navigator.pop(dialogContext, value),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext),
            child: Text(l10n.actionCancel),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, controller.text),
            child: Text(l10n.actionSave),
          ),
        ],
      );
    },
  );
  final trimmed = newTitle?.trim() ?? '';
  if (trimmed.isEmpty || trimmed == thread.title) return;
  await ref.read(threadManagerProvider).renameThread(thread.id, trimmed);
}

/// Shows the delete confirmation dialog and returns whether the user confirmed.
/// The actual delete — and its exit animation — is driven by the caller so the
/// row can animate out before the thread (and its cascading child rows) is
/// removed.
Future<bool> confirmDeleteThread(
  BuildContext context,
  Thread thread,
) async {
  final l10n = AppLocalizations.of(context);
  final colors = Theme.of(context).colorScheme;
  final confirmed = await showDialog<bool>(
    context: context,
    anchorPoint: context.displayAnchor,
    builder: (context) => AlertDialog(
      title: Text(l10n.threadDeleteTitle),
      content: Text(l10n.threadDeleteBody),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context, false),
          child: Text(l10n.actionCancel),
        ),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: colors.error),
          onPressed: () => Navigator.pop(context, true),
          child: Text(l10n.threadDeleteConfirm),
        ),
      ],
    ),
  );
  return confirmed ?? false;
}
