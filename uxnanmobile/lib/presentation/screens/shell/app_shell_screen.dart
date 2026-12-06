import 'package:flutter/material.dart';
import 'package:uxnan/presentation/theme/breakpoints.dart';
import 'package:uxnan/presentation/theme/display_features.dart';

/// Lays a side [pane] beside a [detail] surface once the window is wide enough
/// to hold both, and collapses to [detail] alone when it is not.
///
/// This is the app's one adaptive container, used at two different levels:
///
/// 1. **The shell** — [pane] is the permanent navigation drawer (device,
///    spaces, profile) and [detail] is the content surface.
/// 2. **Nested splits inside the content** — file tree + viewer, commit list +
///    detail, settings sections + section.
///
/// Because of (2) the breakpoint is resolved from this widget's **own
/// constraints**, never from `MediaQuery`: with a 320 dp drawer already taken
/// out of a 1280 dp window, the content has ~955 dp, and that — not 1280 — is
/// what decides whether a second column fits.
///
/// The pane is *permanent*: it appears without an opening animation and cannot
/// be dismissed, per the Neural Expressive drawer rules for expanded windows
/// (`docs/neural-expressive-design.md` §4.4). Below expanded there is no pane
/// and no gesture to reveal one — those windows navigate with a screen stack.
///
/// **On a folded window the split follows the seam.** A foldable half open in
/// book posture is an expanded window with a crease down it; a 320 dp pane
/// would leave the crease running through the detail — through the middle of a
/// conversation. When this widget spans the window and a vertical seam leaves
/// both sides at least [WindowFold.minPaneWidth] wide, the pane ends at the
/// seam and the detail starts after it ([WindowFold.paneSplitFor]); nothing is
/// drawn on the seam, and each pane is told it is its own screen
/// ([MediaQueryData.removeDisplayFeatures]). Otherwise the regular split
/// stands. The window CLASS never changes for a seam: whether there is a pane
/// at all is still the width's call alone, so navigation (which asks the same
/// question through [UxnanBreakpoint]) can never disagree with the layout.
class TwoPaneScaffold extends StatelessWidget {
  /// Creates a [TwoPaneScaffold].
  const TwoPaneScaffold({
    required this.detail,
    this.pane,
    this.paneWidth,
    super.key,
  });

  /// The primary surface. Rendered alone when there is no room for [pane].
  final Widget detail;

  /// The side surface, shown only on windows that fit a permanent pane. A null
  /// pane means this widget is a pass-through for [detail].
  final Widget? pane;

  /// Overrides the breakpoint's own [UxnanBreakpoint.sidePaneWidth] — for a
  /// nested split whose left column wants a different measure than the shell's
  /// drawer. A seam the split follows wins over it: no measure is worth a
  /// pane folded in half.
  final double? paneWidth;

  @override
  Widget build(BuildContext context) {
    final pane = this.pane;
    if (pane == null) return detail;

    return LayoutBuilder(
      builder: (context, constraints) {
        final breakpoint = UxnanBreakpoint.fromWidth(constraints.maxWidth);
        if (!breakpoint.usesPermanentPane) return detail;

        final media = MediaQuery.of(context);
        final split =
            WindowFold.paneSplitFor(media, width: constraints.maxWidth);
        final paneSize =
            split?.paneWidth ?? paneWidth ?? breakpoint.sidePaneWidth;
        // A hinge is a seam of its own and gets nothing drawn over it; a fold
        // has no width, so the usual hairline marks it.
        final hinge = split?.seamWidth ?? 0;
        final seam = hinge > 0 ? hinge : 1.0;

        // ONE tree shape with or without a seam — the MediaQuery is always
        // there, merely passed through when nothing divides the window — so
        // folding or unfolding re-lays the panes out instead of remounting
        // them: the drawer keeps its scroll, the detail its whole stack.
        MediaQueryData side(double left, double right) => split == null
            ? media
            : media.removeDisplayFeatures(
                Rect.fromLTRB(left, 0, right, media.size.height),
              );

        return Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Each pane is its own semantics container. A navigator's routes
            // sit behind a modal barrier that blocks the semantics of all
            // painted before it IN THE SAME CONTAINER — shared, the detail's
            // navigator hid the whole drawer from TalkBack.
            SizedBox(
              width: paneSize,
              child: MediaQuery(
                data: side(0, paneSize),
                child: Semantics(container: true, child: pane),
              ),
            ),
            // M3's own divider tone (`outlineVariant`) — a hairline seam, not
            // a rule: the two surfaces already differ in content, and a heavy
            // border would read as two apps side by side.
            if (hinge > 0)
              SizedBox(width: hinge)
            else
              const VerticalDivider(width: 1, thickness: 1),
            Expanded(
              child: MediaQuery(
                data: side(paneSize + seam, constraints.maxWidth),
                child: Semantics(container: true, child: detail),
              ),
            ),
          ],
        );
      },
    );
  }
}
