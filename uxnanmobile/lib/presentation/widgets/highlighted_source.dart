import 'dart:collection';

import 'package:flutter/material.dart';
import 'package:flutter_highlight/themes/atom-one-dark.dart';
import 'package:flutter_highlight/themes/atom-one-light.dart';
import 'package:highlight/highlight.dart' as syntax;
import 'package:uxnan/presentation/theme/spacing.dart';
import 'package:uxnan/presentation/theme/typography.dart';

/// Syntax-highlighted source shared by the file viewer's full-file body, the
/// fenced code blocks inside a Markdown preview and the code blocks of a
/// conversation.
///
/// `flutter_highlight`'s own widget paints into a plain `RichText`, which
/// cannot expose the platform selection/copy menu; this keeps its parser and
/// themes while making every range selectable where selection makes sense. A
/// Markdown block opts out ([selectable] `false`) because the surrounding
/// `MarkdownBody` already owns the selection gesture.
///
/// **Parsed once.** Highlighting is a full parse of the source, and a widget
/// built again — a streamed delta reaching the reply a code block sits in, a
/// block scrolled back into view — used to parse it again every time. The
/// parse is kept by the element while its source and language stay the same,
/// and the last few parses are shared app-wide ([HighlightParseCache]), so a
/// rebuild only re-styles what is already parsed.
class HighlightedSource extends StatefulWidget {
  /// Creates a highlighted view of [source] parsed as [language].
  const HighlightedSource({
    required this.source,
    required this.language,
    this.selectable = true,
    this.padding = const EdgeInsets.symmetric(
      horizontal: UxnanSpacing.sm,
      vertical: UxnanSpacing.xs,
    ),
    this.filled = true,
    super.key,
  });

  /// Raw source text.
  final String source;

  /// A `highlight`-package language id. Unknown ids fall back to plain text.
  final String language;

  /// Whether the text exposes the platform selection menu.
  final bool selectable;

  /// Padding inside the highlighted surface.
  final EdgeInsetsGeometry padding;

  /// Whether the theme's own code background is painted (a Markdown code block
  /// already sits on the stylesheet's `codeblockDecoration`).
  final bool filled;

  @override
  State<HighlightedSource> createState() => _HighlightedSourceState();
}

class _HighlightedSourceState extends State<HighlightedSource> {
  late List<syntax.Node> _nodes;

  @override
  void initState() {
    super.initState();
    _nodes = HighlightParseCache.shared.parse(widget.source, widget.language);
  }

  @override
  void didUpdateWidget(HighlightedSource oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.source != widget.source ||
        oldWidget.language != widget.language) {
      _nodes = HighlightParseCache.shared.parse(widget.source, widget.language);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final theme = isDark ? atomOneDarkTheme : atomOneLightTheme;
    final rootStyle =
        TextStyle(color: theme['root']?.color).merge(UxnanTypography.codeBody);
    final span = TextSpan(style: rootStyle, children: _spans(_nodes, theme));

    return Container(
      color: widget.filled ? theme['root']?.backgroundColor : null,
      padding: widget.padding,
      child: widget.selectable ? SelectableText.rich(span) : Text.rich(span),
    );
  }

  List<TextSpan> _spans(
    List<syntax.Node> nodes,
    Map<String, TextStyle> theme,
  ) =>
      [
        for (final node in nodes)
          if (node.value != null)
            TextSpan(
              text: node.value,
              style: node.className == null ? null : theme[node.className],
            )
          else
            TextSpan(
              style: node.className == null ? null : theme[node.className],
              children: _spans(node.children ?? const <syntax.Node>[], theme),
            ),
      ];
}

/// The last few syntax parses, shared by every [HighlightedSource]: a code
/// block that leaves the screen and comes back, or one shown in two places,
/// is parsed once. Bounded by the characters of source it keeps, least
/// recently used first out; a source larger than half the budget (a whole
/// file in the viewer) is parsed but not kept.
class HighlightParseCache {
  /// Creates a cache keeping at most [maxChars] characters of parsed source.
  HighlightParseCache({this.maxChars = 512 * 1024});

  /// The cache the app shares.
  static final HighlightParseCache shared = HighlightParseCache();

  /// How many characters of source may be kept parsed at once.
  final int maxChars;

  final LinkedHashMap<(String, String), List<syntax.Node>> _entries =
      LinkedHashMap<(String, String), List<syntax.Node>>();
  int _chars = 0;
  int _parses = 0;

  /// How many sources were actually parsed (cache misses) since this cache was
  /// created — what a test or a measurement counts.
  int get parses => _parses;

  /// The highlighted nodes of [source] as [language], parsed at most once
  /// while they stay cached. Tabs are laid out as eight spaces.
  List<syntax.Node> parse(String source, String language) {
    final key = (language, source);
    final hit = _entries.remove(key);
    if (hit != null) {
      _entries[key] = hit; // most recently used last
      return hit;
    }
    _parses++;
    final nodes = syntax.highlight
            .parse(source.replaceAll('\t', '        '), language: language)
            .nodes ??
        const <syntax.Node>[];
    if (source.length > maxChars ~/ 2) return nodes;
    _entries[key] = nodes;
    _chars += source.length;
    while (_chars > maxChars) {
      final oldest = _entries.keys.first;
      _entries.remove(oldest);
      _chars -= oldest.$2.length;
    }
    return nodes;
  }

  /// Forgets every parse kept.
  void clear() {
    _entries.clear();
    _chars = 0;
  }
}

/// Maps a Markdown fence info string (` ```ts `, ` ```Dockerfile `) to a
/// `highlight` language id.
///
/// Unknown ids are safe — the parser falls back to plain text — but the common
/// aliases are normalized so the most-used fences in a README actually colour.
String languageIdForFence(String info) {
  final token = info.trim().toLowerCase().split(RegExp(r'[\s,:{]')).first;
  if (token.isEmpty) return 'plaintext';
  return _fenceAliases[token] ?? token;
}

const Map<String, String> _fenceAliases = {
  'js': 'javascript',
  'jsx': 'javascript',
  'mjs': 'javascript',
  'cjs': 'javascript',
  'node': 'javascript',
  'ts': 'typescript',
  'tsx': 'typescript',
  'sh': 'bash',
  'shell': 'bash',
  'zsh': 'bash',
  'console': 'bash',
  'terminal': 'bash',
  'ps': 'powershell',
  'pwsh': 'powershell',
  'bat': 'dos',
  'cmd': 'dos',
  'yml': 'yaml',
  'toml': 'ini',
  'conf': 'ini',
  'py': 'python',
  'rb': 'ruby',
  'rs': 'rust',
  'kt': 'kotlin',
  'kts': 'kotlin',
  'c': 'cpp',
  'h': 'cpp',
  'hpp': 'cpp',
  'objc': 'objectivec',
  'csharp': 'cs',
  'c#': 'cs',
  'html': 'xml',
  'vue': 'xml',
  'svelte': 'xml',
  'svg': 'xml',
  'jsonc': 'json',
  'json5': 'json',
  'md': 'markdown',
  'patch': 'diff',
  'text': 'plaintext',
  'txt': 'plaintext',
  'plain': 'plaintext',
};
