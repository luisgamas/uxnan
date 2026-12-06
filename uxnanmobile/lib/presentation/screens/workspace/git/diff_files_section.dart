import 'package:flutter/material.dart';
import 'package:uxnan/domain/enums/git_file_status.dart';
import 'package:uxnan/domain/value_objects/git/git_commit_details.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/theme/colors.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/theme/typography.dart';
import 'package:uxnan/presentation/widgets/path_text.dart';
import 'package:uxnan/presentation/widgets/ux_icon.dart';

// The changed files of a diff, one collapsible card each with its own colored
// diff — shared by a commit's details (`GitCommitDetailScreen`) and what a
// turn changed (`TurnChangesSheet`), so both read the same way.

/// The "N files changed" section: one expandable card per file (collapsed by
/// default), each revealing that file's own diff — mirroring the clean,
/// per-file cards of the version-control (`GitScreen`) screen.
class DiffFilesSection extends StatelessWidget {
  /// Creates a [DiffFilesSection].
  const DiffFilesSection({
    required this.files,
    required this.diffByPath,
    required this.diffTruncated,
    super.key,
  });

  /// The changed files, in the order shown.
  final List<GitCommitFile> files;

  /// The unified diff split per file, keyed by path (new and old).
  final Map<String, String> diffByPath;

  /// Whether the overall diff was capped by the bridge.
  final bool diffTruncated;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return Center(
      child: ConstrainedBox(
        constraints:
            const BoxConstraints(maxWidth: UxnanSpacing.maxContentWidth),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            UxnanSpacing.lg,
            UxnanSpacing.sm,
            UxnanSpacing.lg,
            UxnanSpacing.sm,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                files.isEmpty
                    ? l10n.gitHistoryNoFileChanges
                    : l10n.gitHistoryDetailsFiles(files.length),
                style: textTheme.labelLarge?.copyWith(
                  color: colors.onSurfaceVariant,
                  fontWeight: FontWeight.w600,
                ),
              ),
              const SizedBox(height: UxnanSpacing.xs),
              for (final file in files)
                _DiffFileCard(
                  file: file,
                  diff: diffByPath[file.path] ??
                      (file.oldPath != null ? diffByPath[file.oldPath!] : null),
                ),
              if (diffTruncated) ...[
                const SizedBox(height: UxnanSpacing.xs),
                Text(
                  l10n.gitHistoryDiffTruncated,
                  style: textTheme.bodySmall?.copyWith(
                    color: colors.onSurfaceVariant,
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// A collapsible flat row for one file touched by the commit: a tappable header
/// (status icon, name, rename/dir, per-file +/-, chevron) that reveals that
/// file's own colored diff. Collapsed by default — mirrors the version-control
/// screen's file cards.
class _DiffFileCard extends StatefulWidget {
  const _DiffFileCard({required this.file, this.diff});
  final GitCommitFile file;
  final String? diff;

  @override
  State<_DiffFileCard> createState() => _DiffFileCardState();
}

class _DiffFileCardState extends State<_DiffFileCard> {
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final file = widget.file;
    final (icon, color) = _statusVisual(file.status);
    final segments = file.path.split('/');
    final name = segments.isEmpty ? file.path : segments.last;
    final dir = segments.length > 1
        ? segments.sublist(0, segments.length - 1).join('/')
        : null;

    return Column(
      children: [
        InkWell(
          onTap: () => setState(() => _expanded = !_expanded),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: UxnanSpacing.md,
              vertical: UxnanSpacing.sm,
            ),
            child: Row(
              children: [
                UxIcon(icon, size: 18, color: color),
                const SizedBox(width: UxnanSpacing.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        name,
                        style: textTheme.titleSmall?.copyWith(
                          color: color,
                          fontWeight: FontWeight.w500,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                      if (file.oldPath != null)
                        Text(
                          l10n.gitHistoryRenamedFrom(file.oldPath!),
                          style: UxnanTypography.codeSmall.copyWith(
                            color: colors.onSurfaceVariant,
                          ),
                          overflow: TextOverflow.ellipsis,
                        )
                      else if (dir != null)
                        PathText(
                          dir,
                          style: UxnanTypography.codeSmall.copyWith(
                            color: colors.onSurfaceVariant,
                          ),
                        ),
                    ],
                  ),
                ),
                const SizedBox(width: UxnanSpacing.sm),
                if (file.binary)
                  Text(
                    'bin',
                    style: UxnanTypography.codeSmall.copyWith(
                      color: colors.onSurfaceVariant,
                    ),
                  )
                else ...[
                  if (file.additions > 0)
                    Text(
                      '+${file.additions}',
                      style: UxnanTypography.codeSmall.copyWith(
                        color: UxnanColors.gitAdded,
                      ),
                    ),
                  if (file.deletions > 0) ...[
                    const SizedBox(width: UxnanSpacing.xs),
                    Text(
                      '−${file.deletions}',
                      style: UxnanTypography.codeSmall.copyWith(
                        color: UxnanColors.gitDeleted,
                      ),
                    ),
                  ],
                ],
                const SizedBox(width: UxnanSpacing.xs),
                UxIcon(
                  _expanded ? UxIcons.expandLess : UxIcons.expandMore,
                  size: 20,
                  color: colors.onSurfaceVariant,
                ),
              ],
            ),
          ),
        ),
        if (_expanded) _DiffLines(diff: widget.diff, binary: file.binary),
        Divider(height: 1, color: colors.outlineVariant),
      ],
    );
  }
}

/// The colored, horizontally-scrollable diff body for one file. Drops the noisy
/// per-file header lines (the filename is already the card title) and keeps the
/// hunks + +/- content.
class _DiffLines extends StatelessWidget {
  const _DiffLines({required this.diff, required this.binary});
  final String? diff;
  final bool binary;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final colors = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final lines = _renderableLines(diff ?? '');
    final empty = lines.isEmpty;
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: colors.surfaceContainerHighest,
        border: Border(top: BorderSide(color: colors.outlineVariant)),
      ),
      child: empty
          ? Padding(
              padding: const EdgeInsets.all(UxnanSpacing.md),
              child: Text(
                binary ? l10n.gitHistoryBinaryDiff : l10n.gitHistoryNoTextDiff,
                style: textTheme.bodySmall?.copyWith(
                  color: colors.onSurfaceVariant,
                ),
              ),
            )
          : SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: IntrinsicWidth(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (final line in lines)
                      ColoredBox(
                        color: _lineColor(line),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: UxnanSpacing.md,
                            vertical: 1,
                          ),
                          child: Text(
                            line.isEmpty ? ' ' : line,
                            style: UxnanTypography.codeBody.copyWith(
                              color: line.startsWith('@@')
                                  ? colors.onSurfaceVariant
                                  : null,
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
    );
  }

  /// Keeps hunk headers + content; drops `diff --git`, `index`, `---`/`+++`,
  /// mode and rename metadata (redundant with the card title).
  List<String> _renderableLines(String diff) {
    final result = <String>[];
    for (final line in diff.split('\n')) {
      if (line.startsWith('diff --git ') ||
          line.startsWith('index ') ||
          line.startsWith('--- ') ||
          line.startsWith('+++ ') ||
          line.startsWith('new file mode ') ||
          line.startsWith('deleted file mode ') ||
          line.startsWith('old mode ') ||
          line.startsWith('new mode ') ||
          line.startsWith('rename from ') ||
          line.startsWith('rename to ') ||
          line.startsWith('similarity index ') ||
          line.startsWith('Binary files ')) {
        continue;
      }
      result.add(line);
    }
    while (result.isNotEmpty && result.last.trim().isEmpty) {
      result.removeLast();
    }
    return result;
  }

  Color _lineColor(String line) {
    if (line.startsWith('@@')) {
      return UxnanColors.gitUntracked.withValues(alpha: 0.10);
    }
    if (line.startsWith('+') && !line.startsWith('+++')) {
      return UxnanColors.gitAdded.withValues(alpha: 0.12);
    }
    if (line.startsWith('-') && !line.startsWith('---')) {
      return UxnanColors.gitDeleted.withValues(alpha: 0.12);
    }
    return Colors.transparent;
  }
}

/// Splits a combined unified diff (a commit's, a turn's) into per-file
/// chunks, keyed by both the new and old path (so renames/deletes resolve).
/// Each chunk starts at a `diff --git a/<old> b/<new>` line.
Map<String, String> splitDiffByPath(String diff) {
  final map = <String, String>{};
  final lines = diff.split('\n');
  final header = RegExp(r'^diff --git a/(.*) b/(.*)$');
  var start = -1;
  String? aPath;
  String? bPath;
  void flush(int end) {
    if (start < 0) return;
    final chunk = lines.sublist(start, end).join('\n');
    final a = aPath;
    final b = bPath;
    if (b != null && b.isNotEmpty) map[b] = chunk;
    if (a != null && a.isNotEmpty) map[a] = chunk;
  }

  for (var i = 0; i < lines.length; i++) {
    final line = lines[i];
    if (line.startsWith('diff --git ')) {
      flush(i);
      start = i;
      final m = header.firstMatch(line);
      aPath = m?.group(1);
      bPath = m?.group(2);
    }
  }
  flush(lines.length);
  return map;
}

(UxIconData, Color) _statusVisual(GitFileStatus status) {
  // The mobile enum has no `conflicted` (the bridge maps such files to
  // `modified` on the wire), so these five cases are exhaustive.
  return switch (status) {
    GitFileStatus.added => (UxIcons.addCircle, UxnanColors.gitAdded),
    GitFileStatus.modified => (UxIcons.edit, UxnanColors.gitModified),
    GitFileStatus.deleted => (
        UxIcons.removeCircle,
        UxnanColors.gitDeleted,
      ),
    GitFileStatus.renamed => (
        UxIcons.driveFileMove,
        UxnanColors.gitModified,
      ),
    GitFileStatus.untracked => (
        UxIcons.fiberNew,
        UxnanColors.gitUntracked,
      ),
  };
}
