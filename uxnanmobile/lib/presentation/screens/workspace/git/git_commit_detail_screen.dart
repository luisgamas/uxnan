import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uxnan/domain/value_objects/git/git_commit_details.dart';
import 'package:uxnan/domain/value_objects/git/git_log.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/screens/workspace/git/diff_files_section.dart';
import 'package:uxnan/presentation/screens/workspace/git/widgets/commit_ref_chip.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/theme/typography.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/ne_entrance_scope.dart';
import 'package:uxnan/presentation/widgets/ne_top_bar.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

/// Full-screen detail for a single commit, backed by `git/commitShow`.
///
/// Shows everything git can tell us about the commit: the full message, the
/// refs that point at it (branch/tag chips), author + committer + dates, the
/// full SHA (copyable), the parents, the aggregate stats, the list of files it
/// touched (status + per-file +/-), and the complete unified diff.
class GitCommitDetailScreen extends ConsumerStatefulWidget {
  /// Creates a [GitCommitDetailScreen].
  const GitCommitDetailScreen({
    required this.cwd,
    required this.sha,
    this.seed,
    super.key,
  });

  /// Workspace directory the commit lives in.
  final String cwd;

  /// The commit to inspect (full SHA).
  final String sha;

  /// Optional already-known commit metadata (from the history list), painted
  /// as the header while the full detail loads.
  final GitCommit? seed;

  /// Pushes the screen onto the navigator.
  static Future<void> push(
    BuildContext context, {
    required String cwd,
    required String sha,
    GitCommit? seed,
  }) {
    return Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => GitCommitDetailScreen(cwd: cwd, sha: sha, seed: seed),
      ),
    );
  }

  @override
  ConsumerState<GitCommitDetailScreen> createState() =>
      _GitCommitDetailScreenState();
}

class _GitCommitDetailScreenState extends ConsumerState<GitCommitDetailScreen> {
  GitCommitDetails? _details;
  bool _loading = true;
  Object? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final details = await ref
          .read(gitActionManagerProvider)
          .commitShow(widget.cwd, widget.sha);
      if (!mounted) return;
      setState(() {
        _details = details;
        _loading = false;
      });
    } on Object catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e;
        _loading = false;
      });
    }
  }

  void _copy(String text, String toast) {
    Clipboard.setData(ClipboardData(text: text));
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(toast)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final details = _details;
    final commit = details?.commit ?? widget.seed;

    // Each section is its own sliver (NeScaffold renders these in a
    // CustomScrollView — they must be slivers, not box widgets).
    final slivers = <Widget>[];
    if (commit != null) {
      slivers.add(
        SliverToBoxAdapter(
          child: NeEntranceRow(
            index: 0,
            child: _Header(
              commit: commit,
              onCopySha: () => _copy(commit.sha, l10n.gitHistoryCopiedSha),
              onCopyMessage: () => _copy(
                '${commit.messageTitle}\n\n${commit.messageBody}'.trim(),
                l10n.gitHistoryCopiedMessage,
              ),
            ),
          ),
        ),
      );
    }

    if (_loading && details == null) {
      slivers.add(
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: UxnanSpacing.xxl),
            child: Center(
              child: PolygonLoader(size: 40, color: colors.primary),
            ),
          ),
        ),
      );
    } else if (_error != null && details == null) {
      slivers.add(
        SliverToBoxAdapter(
          child: _InlineError(
            title: l10n.gitHistoryDetailLoadFailed,
            retryLabel: l10n.gitHistoryRetry,
            onRetry: _load,
          ),
        ),
      );
    } else if (details != null) {
      slivers.add(
        SliverToBoxAdapter(
          child: NeEntranceRow(
            index: 1,
            child: DiffFilesSection(
              files: details.files,
              diffByPath: splitDiffByPath(details.diff),
              diffTruncated: details.diffTruncated,
            ),
          ),
        ),
      );
    }

    slivers.add(
      const SliverToBoxAdapter(child: SizedBox(height: UxnanSpacing.xxl)),
    );

    return NeScaffold(title: l10n.gitHistoryDetailsTitle, slivers: slivers);
  }
}

/// The metadata header: title, refs, body, author/committer, SHA, parents,
/// stats, and the copy actions.
class _Header extends StatelessWidget {
  const _Header({
    required this.commit,
    required this.onCopySha,
    required this.onCopyMessage,
  });

  final GitCommit commit;
  final VoidCallback onCopySha;
  final VoidCallback onCopyMessage;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final stats = commit.stats;
    return Center(
      child: ConstrainedBox(
        constraints:
            const BoxConstraints(maxWidth: UxnanSpacing.maxContentWidth),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            UxnanSpacing.lg,
            UxnanSpacing.xs,
            UxnanSpacing.lg,
            UxnanSpacing.sm,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SelectableText(
                commit.messageTitle,
                // The subject is what this screen is about — everything else
                // on it describes this one line.
                style: textTheme.headlineLarge
                    ?.copyWith(fontWeight: FontWeight.w700),
              ),
              if (commit.refs.isNotEmpty) ...[
                const SizedBox(height: UxnanSpacing.sm),
                Wrap(
                  spacing: UxnanSpacing.xs,
                  runSpacing: UxnanSpacing.xs,
                  children: [
                    for (final ref in commit.refs) CommitRefChip(refData: ref),
                  ],
                ),
              ],
              if (commit.messageBody.trim().isNotEmpty) ...[
                const SizedBox(height: UxnanSpacing.md),
                SelectableText(
                  commit.messageBody.trim(),
                  style: textTheme.bodyMedium?.copyWith(
                    color: colors.onSurfaceVariant,
                    height: 1.5,
                  ),
                ),
              ],
              const SizedBox(height: UxnanSpacing.md),
              _MetaRow(
                label: l10n.gitHistoryDetailsAuthor,
                value: '${commit.authorName} <${commit.authorEmail}>',
              ),
              _MetaRow(
                label: l10n.gitHistoryDetailsDate,
                value: _fullDate(commit.authorDate),
              ),
              if (commit.committerName != commit.authorName ||
                  commit.committerEmail != commit.authorEmail)
                _MetaRow(
                  label: l10n.gitHistoryDetailsCommitter,
                  value: '${commit.committerName} <${commit.committerEmail}>',
                ),
              const SizedBox(height: UxnanSpacing.sm),
              // SHA pill with copy.
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: UxnanSpacing.md,
                  vertical: UxnanSpacing.xs,
                ),
                decoration: BoxDecoration(
                  color: colors.surfaceContainerHighest,
                  borderRadius: const BorderRadius.all(UxnanRadius.md),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        commit.sha,
                        style: UxnanTypography.codeSmall.copyWith(
                          color: colors.onSurfaceVariant,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    IconButton(
                      tooltip: l10n.gitHistoryCopySha,
                      visualDensity: VisualDensity.compact,
                      icon: const UxIcon(UxIcons.contentCopy, size: 18),
                      onPressed: onCopySha,
                    ),
                  ],
                ),
              ),
              if (commit.parents.isNotEmpty) ...[
                const SizedBox(height: UxnanSpacing.md),
                Text(
                  l10n.gitHistoryDetailsParents(commit.parents.length),
                  style: textTheme.labelMedium?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: UxnanSpacing.xs),
                Wrap(
                  spacing: UxnanSpacing.xs,
                  runSpacing: UxnanSpacing.xs,
                  children: [
                    for (final parent in commit.parents)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: UxnanSpacing.sm,
                          vertical: UxnanSpacing.xs,
                        ),
                        decoration: BoxDecoration(
                          color: colors.surfaceContainerHighest,
                          borderRadius: const BorderRadius.all(UxnanRadius.md),
                        ),
                        child: Text(
                          parent.length < 7 ? parent : parent.substring(0, 7),
                          style: UxnanTypography.codeSmall,
                        ),
                      ),
                  ],
                ),
              ],
              if (stats != null) ...[
                const SizedBox(height: UxnanSpacing.md),
                Text(
                  l10n.gitHistoryFilesTouched(
                    stats.additions,
                    stats.deletions,
                    stats.changedFileCount,
                  ),
                  style: textTheme.bodyMedium,
                ),
              ],
              const SizedBox(height: UxnanSpacing.sm),
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  onPressed: onCopyMessage,
                  icon: const UxIcon(UxIcons.copyAll, size: 18),
                  label: Text(l10n.gitHistoryCopyMessage),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A label/value metadata row.
class _MetaRow extends StatelessWidget {
  const _MetaRow({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: UxnanSpacing.xs),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 92,
            child: Text(
              label,
              style: textTheme.labelMedium?.copyWith(
                color: colors.onSurfaceVariant,
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          Expanded(child: SelectableText(value, style: textTheme.bodyMedium)),
        ],
      ),
    );
  }
}

class _InlineError extends StatelessWidget {
  const _InlineError({
    required this.title,
    required this.retryLabel,
    required this.onRetry,
  });
  final String title;
  final String retryLabel;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: UxnanSpacing.xl,
        vertical: UxnanSpacing.xxl,
      ),
      child: Column(
        children: [
          UxIcon(UxIcons.error, size: 48, color: colors.error),
          const SizedBox(height: UxnanSpacing.md),
          Text(
            title,
            style: textTheme.titleMedium,
            textAlign: TextAlign.center,
          ),
          const SizedBox(height: UxnanSpacing.md),
          FilledButton.tonal(onPressed: onRetry, child: Text(retryLabel)),
        ],
      ),
    );
  }
}

/// Full date for the detail header: "2024-03-04 12:34".
String _fullDate(DateTime when) {
  String two(int v) => v.toString().padLeft(2, '0');
  return '${when.year}-${two(when.month)}-${two(when.day)} '
      '${two(when.hour)}:${two(when.minute)}';
}
