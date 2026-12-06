import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/application/managers/turn_outcome_manager.dart';
import 'package:uxnan/core/utils/clock_format.dart';
import 'package:uxnan/domain/enums/git_file_status.dart';
import 'package:uxnan/domain/value_objects/git/git_commit_details.dart';
import 'package:uxnan/domain/value_objects/turn_outcome.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/profile/usage_format.dart';
import 'package:uxnan/presentation/screens/threads/conversation_continuity.dart';
import 'package:uxnan/presentation/screens/workspace/git/diff_files_section.dart';
import 'package:uxnan/presentation/theme/colors.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/theme/typography.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/ne_card.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// What the bridge measured about one ended turn, under its answer: the files
/// it changed (Review, Undo) and the usage limit it ended on (continue with
/// another agent, or when the limit resets). The same cards Uxnan Desktop
/// shows (`ChatTurnChanges`, `ChatUsageLimit`); nothing when the turn has
/// neither.
class TurnOutcomeCards extends ConsumerWidget {
  /// Creates a [TurnOutcomeCards].
  const TurnOutcomeCards({
    required this.threadId,
    required this.turnId,
    required this.latest,
    super.key,
  });

  /// The conversation.
  final String threadId;

  /// The turn.
  final String turnId;

  /// The turn is the conversation's newest: only then is there anything to
  /// continue after its limit.
  final bool latest;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final outcome = ref.watch(
      turnOutcomesProvider.select((value) => value.value?[turnId]),
    );
    if (outcome == null || outcome.isEmpty) return const SizedBox.shrink();
    final changes = outcome.changes;
    final limit = outcome.usageLimit;
    return Padding(
      padding: const EdgeInsets.only(top: UxnanSpacing.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (changes != null)
            TurnChangesCard(
              threadId: threadId,
              turnId: turnId,
              changes: changes,
            ),
          if (changes != null && limit != null)
            const SizedBox(height: UxnanSpacing.sm),
          if (limit != null)
            TurnLimitCard(
              threadId: threadId,
              turnId: turnId,
              limit: limit,
              latest: latest,
            ),
        ],
      ),
    );
  }
}

/// "3 files changed +12 −4" with Review (the turn's diff in a sheet) and Undo
/// (after a confirmation).
class TurnChangesCard extends ConsumerWidget {
  /// Creates a [TurnChangesCard].
  const TurnChangesCard({
    required this.threadId,
    required this.turnId,
    required this.changes,
    super.key,
  });

  /// The conversation.
  final String threadId;

  /// The turn.
  final String turnId;

  /// What it changed.
  final TurnChanges changes;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return NeCard(
      padding: const EdgeInsets.fromLTRB(
        UxnanSpacing.md,
        UxnanSpacing.sm,
        UxnanSpacing.xs,
        UxnanSpacing.sm,
      ),
      onTap: changes.undone ? null : () => _review(context, ref),
      child: Row(
        children: [
          UxIcon(
            UxIcons.difference,
            size: UxnanSize.iconContentSmall,
            color: colors.onSurfaceVariant,
          ),
          const SizedBox(width: UxnanSpacing.sm),
          Expanded(
            child: Wrap(
              spacing: UxnanSpacing.sm,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  l10n.turnChangesSummary(changes.fileCount),
                  style: textTheme.labelLarge,
                ),
                Text(
                  '+${changes.additions}',
                  style: UxnanTypography.codeSmall
                      .copyWith(color: UxnanColors.gitAdded),
                ),
                Text(
                  '−${changes.deletions}',
                  style: UxnanTypography.codeSmall
                      .copyWith(color: UxnanColors.gitDeleted),
                ),
              ],
            ),
          ),
          if (changes.undone)
            Padding(
              padding: const EdgeInsets.only(right: UxnanSpacing.sm),
              child: Text(
                l10n.turnChangesUndone,
                style: textTheme.labelMedium
                    ?.copyWith(color: colors.onSurfaceVariant),
              ),
            )
          else ...[
            TextButton(
              onPressed: () => _review(context, ref),
              child: Text(l10n.turnChangesReview),
            ),
            TextButton.icon(
              onPressed: () => unawaited(_undo(context, ref)),
              icon: const UxIcon(UxIcons.undo, size: 18),
              label: Text(l10n.turnChangesUndo),
            ),
          ],
        ],
      ),
    );
  }

  void _review(BuildContext context, WidgetRef ref) {
    unawaited(
      showModalBottomSheet<void>(
        context: context,
        anchorPoint: context.displayAnchor,
        useRootNavigator: true,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (_) => TurnChangesSheet(
          diff: ref.read(turnOutcomeManagerProvider).changes(threadId, turnId),
          overlapped: changes.overlapped,
        ),
      ),
    );
  }

  Future<void> _undo(BuildContext context, WidgetRef ref) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final body = l10n.turnUndoBody(changes.fileCount) +
        (changes.overlapped ? '\n\n${l10n.turnUndoOverlapped}' : '');
    final ok = await showDialog<bool>(
      context: context,
      anchorPoint: context.displayAnchor,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.turnUndoTitle),
        content: Text(body),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(l10n.actionCancel),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(l10n.turnUndoConfirm),
          ),
        ],
      ),
    );
    if (ok != true) return;
    String? problem;
    try {
      final conflicts =
          await ref.read(turnOutcomeManagerProvider).undo(threadId, turnId);
      if (conflicts.isNotEmpty) {
        problem = l10n.turnUndoConflicts(conflicts.join(', '));
      }
    } on TurnOutcomeException catch (error) {
      problem = l10n.turnUndoFailed(error.message);
    } on Object catch (error) {
      problem = l10n.turnUndoFailed('$error');
    }
    if (problem == null) return;
    messenger
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(problem)));
  }
}

/// A turn's whole diff (`turn/changes`), one collapsible card per file — the
/// same file cards as a commit's details.
class TurnChangesSheet extends StatelessWidget {
  /// Creates a [TurnChangesSheet].
  const TurnChangesSheet({
    required this.diff,
    this.overlapped = false,
    super.key,
  });

  /// The diff being read.
  final Future<TurnChangesDiff> diff;

  /// Another conversation worked in the folder at the same time.
  final bool overlapped;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final textTheme = Theme.of(context).textTheme;
    final colors = Theme.of(context).colorScheme;
    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.85,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(
                UxnanSpacing.lg,
                0,
                UxnanSpacing.lg,
                UxnanSpacing.sm,
              ),
              child: Text(l10n.turnChangesTitle, style: textTheme.titleLarge),
            ),
            if (overlapped)
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  UxnanSpacing.lg,
                  0,
                  UxnanSpacing.lg,
                  UxnanSpacing.sm,
                ),
                child: Text(
                  l10n.turnChangesOverlapped,
                  style: textTheme.bodySmall
                      ?.copyWith(color: colors.onSurfaceVariant),
                ),
              ),
            Flexible(
              child: FutureBuilder<TurnChangesDiff>(
                future: diff,
                builder: (context, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const Padding(
                      padding: EdgeInsets.all(UxnanSpacing.lg),
                      child: Center(child: PolygonLoader()),
                    );
                  }
                  final data = snapshot.data;
                  if (data == null) {
                    return Padding(
                      padding: const EdgeInsets.all(UxnanSpacing.lg),
                      child: Text(
                        l10n.turnChangesLoadFailed('${snapshot.error}'),
                        style:
                            textTheme.bodyMedium?.copyWith(color: colors.error),
                      ),
                    );
                  }
                  return SingleChildScrollView(
                    child: DiffFilesSection(
                      files: [for (final f in data.files) _commitFile(f)],
                      diffByPath: splitDiffByPath(data.diff),
                      diffTruncated: data.truncated,
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  static GitCommitFile _commitFile(TurnChangedFile file) => GitCommitFile(
        path: file.path,
        status: switch (file.status) {
          'added' => GitFileStatus.added,
          'deleted' => GitFileStatus.deleted,
          _ => GitFileStatus.modified,
        },
        additions: file.additions,
        deletions: file.deletions,
        binary: file.binary,
      );
}

/// A turn that ended on its agent's usage limit: when the limit resets, and
/// the two ways on — another agent now, or the PC continuing this
/// conversation when the limit resets (the bridge holds the timer).
class TurnLimitCard extends ConsumerStatefulWidget {
  /// Creates a [TurnLimitCard].
  const TurnLimitCard({
    required this.threadId,
    required this.turnId,
    required this.limit,
    required this.latest,
    super.key,
  });

  /// The conversation.
  final String threadId;

  /// The turn.
  final String turnId;

  /// The limit, on this phone's clock.
  final TurnUsageLimit limit;

  /// The turn is the conversation's newest.
  final bool latest;

  @override
  ConsumerState<TurnLimitCard> createState() => _TurnLimitCardState();
}

class _TurnLimitCardState extends ConsumerState<TurnLimitCard> {
  Timer? _tick;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    // The countdown re-reads the clock every half minute.
    _tick = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  Future<void> _act(Future<void> Function(TurnOutcomeManager) run) async {
    final l10n = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      await run(ref.read(turnOutcomeManagerProvider));
    } on Object catch (error) {
      messenger
        ..clearSnackBars()
        ..showSnackBar(
          SnackBar(content: Text(l10n.turnLimitActionFailed('$error'))),
        );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final now = DateTime.now();
    final limit = widget.limit;
    final resetsAt = limit.resetsAt;
    final continueAt = limit.continueAt;
    final resetAhead = resetsAt != null && resetsAt.isAfter(now);
    final line = continueAt != null
        ? l10n.turnLimitScheduled(shortDuration(continueAt.difference(now)))
        : resetAhead
            ? l10n.turnLimitResets(
                shortDuration(resetsAt.difference(now)),
                formatClock(resetsAt),
              )
            : resetsAt != null
                ? l10n.turnLimitResetPassed
                : l10n.turnLimitResetUnknown;
    final thread = ref.watch(threadByIdProvider(widget.threadId));
    return NeCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              UxIcon(
                UxIcons.schedule,
                size: UxnanSize.iconContentSmall,
                color: colors.tertiary,
              ),
              const SizedBox(width: UxnanSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      l10n.turnLimitTitle(agentNameOf(ref, limit.agentId)),
                      style: textTheme.titleSmall,
                    ),
                    const SizedBox(height: UxnanSpacing.xs),
                    Text(
                      line,
                      style: textTheme.bodySmall
                          ?.copyWith(color: colors.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (widget.latest) ...[
            const SizedBox(height: UxnanSpacing.sm),
            Wrap(
              spacing: UxnanSpacing.sm,
              runSpacing: UxnanSpacing.xs,
              children: [
                FilledButton.tonal(
                  onPressed: _busy || thread == null
                      ? null
                      : () => unawaited(
                            continueWithAnotherAgent(context, ref, thread),
                          ),
                  child: Text(l10n.turnLimitContinueOther),
                ),
                if (continueAt != null)
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () => unawaited(
                              _act(
                                (m) => m.cancelContinue(
                                  widget.threadId,
                                  widget.turnId,
                                ),
                              ),
                            ),
                    child: Text(l10n.turnLimitCancel),
                  )
                else if (resetAhead)
                  TextButton(
                    onPressed: _busy
                        ? null
                        : () => unawaited(
                              _act(
                                (m) => m.scheduleContinue(
                                  widget.threadId,
                                  widget.turnId,
                                ),
                              ),
                            ),
                    child: Text(l10n.turnLimitContinueAtReset),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
