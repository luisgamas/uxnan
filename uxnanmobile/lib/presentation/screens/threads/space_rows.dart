import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/application/services/workspace_grouping.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/enums/agent_id.dart';
import 'package:uxnan/domain/enums/agent_run_state.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/agent_run_state_provider.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/threads/workspace_git_indicators.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/widgets/agent_logo.dart';
import 'package:uxnan/presentation/widgets/agent_status_indicator.dart';
import 'package:uxnan/presentation/widgets/ne_menu_button.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// How far a conversation sits in from the folder it belongs to.
///
/// Carried by space alone. An earlier version drew a hairline down the left of
/// every open folder, and it read as a table rule — boxing in the rows it was
/// only meant to relate.
const double kSpaceIndent = UxnanSpacing.lg;

/// Where a folder's second line starts: under its **name**, not under the
/// chevron. Derived from the glyphs that precede the name rather than typed as
/// a number, so resizing either one keeps the two lines aligned.
const double _kSecondLineIndent = UxnanSize.iconContentSmall +
    UxnanSpacing.xs +
    UxnanSize.iconContentLarge +
    UxnanSpacing.sm;

/// The strongest state among a set of conversations — what the folder as a
/// whole is doing.
///
/// Priority mirrors the per-thread one: a folder with anything waiting is
/// waiting, and so on down. A folder is never quieter than its loudest
/// conversation, which is the only thing that makes a closed one trustworthy.
AgentRunStatus aggregateStatus(WidgetRef ref, Iterable<Thread> threads) {
  var errored = false;
  AgentRunState? best;
  const rank = {
    AgentRunState.waiting: 0,
    AgentRunState.blocked: 1,
    AgentRunState.working: 2,
    AgentRunState.done: 3,
    AgentRunState.idle: 4,
  };
  for (final thread in threads) {
    final status = ref.watch(agentRunStatusProvider(thread.id));
    errored = errored || status.errored;
    if (best == null || rank[status.state]! < rank[best]!) best = status.state;
  }
  return (state: best ?? AgentRunState.idle, errored: errored, stale: false);
}

/// A working folder: the top of the list, and the only grouping the phone can
/// honestly draw today.
///
/// Two lines, and the second one changes with the fold — the same trade
/// `uxnandesktop` makes in its agent view.
///
/// **Open**, the conversations below speak for themselves: each carries its own
/// agent mark and its own state, so repeating them on the header would say the
/// same thing twice. The line keeps only the count.
///
/// **Closed**, that evidence is gone, so the header has to stand in for it: the
/// count plus the marks of the agents inside, and — on the first line — the
/// strongest state among them.
class WorkspaceGroupRow extends ConsumerWidget {
  /// Creates a [WorkspaceGroupRow].
  const WorkspaceGroupRow({
    required this.group,
    required this.expanded,
    required this.onToggle,
    required this.onDetails,
    required this.onNewConversation,
    this.onOpenFiles,
    this.onOpenGit,
    this.foldTools = false,
    super.key,
  });

  /// The folder being headed.
  final WorkspaceGroup group;

  /// Whether its conversations are showing.
  final bool expanded;

  /// Opens or closes it.
  final VoidCallback onToggle;

  /// Opens the detail sheet (long press); null when the group has none (the
  /// "Other conversations" group, which is no folder).
  final VoidCallback? onDetails;

  /// Starts a conversation in this folder. Null — the button shown disabled —
  /// when there is no live channel to this PC.
  final VoidCallback? onNewConversation;

  /// Opens the folder's file browser. Null — the button shown disabled — when
  /// there is no live channel to this PC to read it through.
  final VoidCallback? onOpenFiles;

  /// Opens the folder's source control, under the same condition as
  /// [onOpenFiles].
  final VoidCallback? onOpenGit;

  /// Whether the folder's files and source control share one ⋮ menu instead
  /// of taking a button each.
  ///
  /// Set in the permanent drawer's fixed 320 dp column, where three buttons
  /// left the folder's NAME — the thing the row exists to show — a handful of
  /// letters. A phone has the width for all three, and keeps them one tap
  /// away. "+" never folds: it is the row's reason to have actions at all.
  final bool foldTools;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final threads = group.threads;
    final label = group.isOther
        ? l10n.spacesOtherConversations
        : group.label.isEmpty
            ? l10n.spacesNoFolder
            : group.label;
    final unread = threads.any((t) => ref.watch(unreadForProvider(t.id)));
    final agents = _distinctAgents(threads);

    return Semantics(
      button: true,
      expanded: expanded,
      label: label,
      child: InkWell(
        onTap: onToggle,
        onLongPress: onDetails,
        borderRadius: const BorderRadius.all(UxnanRadius.lg),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: UxnanSpacing.sm,
            vertical: UxnanSpacing.xs,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  // Rotates rather than swapping glyphs, so the control reads
                  // as one thing moving instead of two states blinking.
                  AnimatedRotation(
                    turns: expanded ? 0.25 : 0,
                    duration: MediaQuery.disableAnimationsOf(context)
                        ? Duration.zero
                        : const Duration(milliseconds: 180),
                    curve: Curves.easeOutCubic,
                    child: UxIcon(
                      UxIcons.chevronRight,
                      size: UxnanSize.iconContentSmall,
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(width: UxnanSpacing.xs),
                  UxIcon(
                    group.isOther ? UxIcons.folderOff : UxIcons.folder,
                    size: UxnanSize.iconContentLarge,
                    color: colors.onSurfaceVariant,
                  ),
                  const SizedBox(width: UxnanSpacing.sm),
                  Expanded(
                    child: Text(
                      label,
                      // One rung above the conversations it heads (they take
                      // titleSmall), so the fold reads as structure rather
                      // than as a list of equals.
                      style: textTheme.titleMedium,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  if (unread) ...[
                    const SizedBox(width: UxnanSpacing.sm),
                    _UnreadDot(color: colors.primary),
                  ],
                  const SizedBox(width: UxnanSpacing.xs),
                  // Closed, the row still has to report what is happening
                  // inside it — otherwise closing a folder hides the very
                  // thing the screen exists to surface.
                  if (!expanded)
                    AgentStatusIndicator(
                      status: aggregateStatus(ref, threads),
                      size: UxnanSize.iconContentSmall,
                    ),
                  // The folder's own tools, the same pair a conversation's bar
                  // carries — they belong to the folder, so they are reachable
                  // before any conversation exists in it. "+" stays last, at
                  // the edge where it has always been.
                  // "Other conversations" is no folder: nothing to open or
                  // start in it.
                  if (group.isOther)
                    const SizedBox.shrink()
                  else if (foldTools)
                    _FolderToolsMenu(
                      onOpenFiles: onOpenFiles,
                      onOpenGit: onOpenGit,
                    )
                  else ...[
                    _RowAction(
                      icon: UxIcons.folderOpen,
                      label: l10n.fileBrowserOpenTooltip,
                      onPressed: onOpenFiles,
                    ),
                    _RowAction(
                      icon: UxIcons.commit,
                      label: l10n.gitActionsTitle,
                      onPressed: onOpenGit,
                    ),
                  ],
                  if (!group.isOther)
                    _RowAction(
                      icon: UxIcons.add,
                      label: l10n.spacesNewConversationHere,
                      onPressed: onNewConversation,
                    ),
                ],
              ),
              Padding(
                padding: const EdgeInsets.only(left: _kSecondLineIndent),
                child: Row(
                  children: [
                    // Yields first: a long count string ellipsizes instead of
                    // pushing the marks off the row. The marks are bounded (at
                    // most three plus an overflow count), so what is left of
                    // the line always fits them.
                    Flexible(
                      child: Text(
                        l10n.spacesConversationCount(threads.length),
                        // A step below the name and a step above a
                        // conversation's own second line, so the two levels
                        // stay parallel instead of collapsing into one size.
                        style: textTheme.bodyMedium?.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    // Git after the count, which anchors the line, and
                    // before the agent marks: it is the only thing here that
                    // changes on its own, so it earns the eye before identity
                    // does — but it must not push the row's own size around,
                    // hence the fixed slot the count yields into.
                    if (group.path != null)
                      WorkspaceGitIndicators(cwd: group.path!),
                    if (!expanded && agents.isNotEmpty) ...[
                      const SizedBox(width: UxnanSpacing.sm),
                      _AgentMarks(agents: agents),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  static List<AgentId> _distinctAgents(List<Thread> threads) {
    final seen = <AgentId>{};
    for (final thread in threads) {
      seen.add(AgentIdParsing.fromWireId(thread.agentId));
    }
    return seen.toList();
  }
}

/// Which agents are working in a closed folder, as a bounded strip.
///
/// Capped at three plus a count: past that the marks stop being recognisable
/// and start being texture, and the row has a name to protect.
class _AgentMarks extends StatelessWidget {
  const _AgentMarks({required this.agents});

  final List<AgentId> agents;

  static const int _max = 3;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final agent in agents.take(_max))
          Padding(
            padding: const EdgeInsets.only(right: UxnanSpacing.xs),
            child: AgentLogo(agent: agent),
          ),
        if (agents.length > _max)
          Text('+${agents.length - _max}', style: textTheme.bodySmall),
      ],
    );
  }
}

/// One of the row's own actions: the **S** step of the guide's button
/// hierarchy (§4.5) — 40 dp of reach around a content-sized glyph, inside the
/// usual 48 dp touch target.
///
/// **No filled surface.** A folder row already carries a chevron, a glyph, a
/// name, a state mark and a count; a filled circle on top of that is the
/// heaviest thing in a row where it is the least important, and a list of ten
/// folders became thirty of them. The size and the target are unchanged — only
/// the fill is gone, so it still reads as pressable without shouting. The ink
/// on press is what says "button" here, which is enough at this density.
class _RowAction extends StatelessWidget {
  const _RowAction({
    required this.icon,
    required this.label,
    required this.onPressed,
  });

  final UxIconData icon;

  /// Tooltip and semantic label alike.
  final String label;

  /// Null draws the action disabled.
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final enabled = onPressed != null;
    return Tooltip(
      message: label,
      child: SizedBox(
        width: UxnanSize.minTouchTarget,
        height: UxnanSize.minTouchTarget,
        child: Center(
          child: Material(
            color: Colors.transparent,
            shape: const CircleBorder(),
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: onPressed,
              child: SizedBox(
                width: UxnanSize.buttonSmall,
                height: UxnanSize.buttonSmall,
                child: UxIcon(
                  icon,
                  size: UxnanSize.iconContent,
                  // Material's disabled-content opacity.
                  color: enabled
                      ? colors.onSurfaceVariant
                      : colors.onSurface.withValues(alpha: 0.38),
                  semanticLabel: label,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The folder's files and source control behind one ⋮, for a column too
/// narrow to give each its own button (see [WorkspaceGroupRow.foldTools]).
/// Same glyphs and words as the buttons it replaces, so the two layouts name
/// the same things the same way.
class _FolderToolsMenu extends StatelessWidget {
  const _FolderToolsMenu({required this.onOpenFiles, required this.onOpenGit});

  final VoidCallback? onOpenFiles;
  final VoidCallback? onOpenGit;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    PopupMenuItem<VoidCallback> entry(
      UxIconData icon,
      String label,
      VoidCallback? action,
    ) =>
        PopupMenuItem(
          value: action,
          enabled: action != null,
          child: Row(
            children: [
              UxIcon(icon, size: UxnanSize.iconContent),
              const SizedBox(width: UxnanSpacing.md),
              Text(label),
            ],
          ),
        );
    return NeMenuButton<VoidCallback>(
      tooltip: l10n.spacesFolderTools,
      // Disabled together: both need the same live channel to this PC.
      enabled: onOpenFiles != null || onOpenGit != null,
      onSelected: (action) => action(),
      itemBuilder: (_) => [
        entry(UxIcons.folderOpen, l10n.fileBrowserOpenTooltip, onOpenFiles),
        entry(UxIcons.commit, l10n.gitActionsTitle, onOpenGit),
      ],
    );
  }
}

class _UnreadDot extends StatelessWidget {
  const _UnreadDot({required this.color});

  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: 8,
      height: 8,
      decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    );
  }
}

/// A repository heading the worktrees of it that hold conversations.
///
/// **Only drawn when the relationship is real.** The first attempt at this
/// level put a heading over a single folder and swept everything else into a
/// bucket named "other", and it earned its removal: the phone was inferring a
/// hierarchy from path prefixes, which say nothing: a worktree can live
/// anywhere, and grouped ones share a prefix across repositories. This row exists again because `git/worktrees` now *tells* us,
/// and `buildWorkspaceTree` only builds one when two or more folders genuinely
/// belong together.
///
/// It carries no "+" of its own. A new conversation happens in a **folder**,
/// and a repository with three worktrees cannot answer which — the button
/// belongs one level down, where the question has an answer.
class RepoGroupRow extends ConsumerWidget {
  /// Creates a [RepoGroupRow].
  const RepoGroupRow({
    required this.repo,
    required this.expanded,
    required this.onToggle,
    super.key,
  });

  /// The repository being headed.
  final RepoGroup repo;

  /// Whether its folders are showing.
  final bool expanded;

  /// Opens or closes it.
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final threads = [for (final w in repo.workspaces) ...w.threads];

    return Semantics(
      button: true,
      expanded: expanded,
      label: repo.label,
      child: InkWell(
        onTap: onToggle,
        borderRadius: const BorderRadius.all(UxnanRadius.lg),
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: UxnanSpacing.sm,
            vertical: UxnanSpacing.xs,
          ),
          child: Row(
            children: [
              AnimatedRotation(
                turns: expanded ? 0.25 : 0,
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 180),
                curve: Curves.easeOutCubic,
                child: UxIcon(
                  UxIcons.chevronRight,
                  size: UxnanSize.iconContentSmall,
                  color: colors.onSurfaceVariant,
                ),
              ),
              const SizedBox(width: UxnanSpacing.xs),
              UxIcon(
                UxIcons.repository,
                size: UxnanSize.iconContentLarge,
                color: colors.onSurfaceVariant,
              ),
              const SizedBox(width: UxnanSpacing.sm),
              // The count moves with the fold, the same trade the folder row
              // makes: open, the folders are right there to be counted, so it
              // sits quietly on the right; closed, they are gone and it earns
              // a line of its own. A fixed-width pane cannot afford to keep
              // everything on one row and hope.
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      repo.label,
                      // A rung above the folders under it, which take
                      // titleMedium.
                      style: textTheme.titleLarge,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    if (!expanded)
                      Text(
                        l10n.spacesWorkspaceCount(repo.workspaces.length),
                        style: textTheme.bodyMedium?.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                      ),
                  ],
                ),
              ),
              if (expanded) ...[
                const SizedBox(width: UxnanSpacing.sm),
                Text(
                  l10n.spacesWorkspaceCount(repo.workspaces.length),
                  style: textTheme.bodySmall,
                ),
              ],
              const SizedBox(width: UxnanSpacing.xs),
              // Closed, it still reports what is happening inside — the same
              // rule the folder row follows, for the same reason.
              if (!expanded)
                AgentStatusIndicator(
                  status: aggregateStatus(ref, threads),
                  size: UxnanSize.iconContentSmall,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// The fold at the end of a folder's conversations that holds its closed ones
/// (architecture/02a §5.8.16): "N closed conversations" while folded, "Hide
/// closed conversations" while open. Folded by default, so a folder shows its
/// working set — what the desktop's sidebar shows — and nothing is out of
/// reach. Quieter than a conversation: a label and a chevron, no card.
class ClosedConversationsRow extends StatelessWidget {
  /// Creates a [ClosedConversationsRow].
  const ClosedConversationsRow({
    required this.count,
    required this.expanded,
    required this.onToggle,
    super.key,
  });

  /// How many closed conversations the folder holds.
  final int count;

  /// Whether they are shown under it.
  final bool expanded;

  /// Folds or unfolds them.
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final label =
        expanded ? l10n.spacesHideClosed : l10n.spacesClosedCount(count);
    return Semantics(
      button: true,
      expanded: expanded,
      child: InkWell(
        onTap: onToggle,
        borderRadius: const BorderRadius.all(UxnanRadius.lg),
        child: ConstrainedBox(
          // A full touch target, though it draws as one quiet line.
          constraints: const BoxConstraints(minHeight: 48),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: UxnanSpacing.md),
            child: Row(
              children: [
                AnimatedRotation(
                  turns: expanded ? 0.25 : 0,
                  duration: MediaQuery.disableAnimationsOf(context)
                      ? Duration.zero
                      : const Duration(milliseconds: 180),
                  curve: Curves.easeOutCubic,
                  child: UxIcon(
                    UxIcons.chevronRight,
                    size: UxnanSize.iconContentSmall,
                    color: colors.onSurfaceVariant,
                  ),
                ),
                const SizedBox(width: UxnanSpacing.sm),
                UxIcon(
                  UxIcons.closeConversation,
                  size: UxnanSize.iconContentSmall,
                  color: colors.onSurfaceVariant,
                ),
                const SizedBox(width: UxnanSpacing.sm),
                Expanded(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: textTheme.labelLarge?.copyWith(
                      color: colors.onSurfaceVariant,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
