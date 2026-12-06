import 'dart:ui' show DisplayFeatureType;

import 'package:flutter/widgets.dart';
import 'package:uxnan/presentation/theme/spacing.dart';

/// A fold or hinge that divides the window into two areas content must not
/// straddle.
///
/// The window classes ([UxnanBreakpoint]) answer "how wide is the window"; this
/// answers the question a foldable adds: "is there a seam across it, and
/// where". Both read the window, never the device — a foldable opened flat is
/// simply a wide window, and only a seam that actually divides the screen
/// changes the layout.
///
/// **What counts as a seam** is the framework's own rule — the one its dialogs
/// and sheets already obey ([DisplayFeatureSubScreen.avoidBounds]): a physical
/// hinge with a width, or a fold that is half open (book or tabletop posture).
/// A fold opened flat is ignored: the screen is continuous there, and splitting
/// content at a crease nobody can see would only waste space. Camera cutouts
/// are never seams.
///
/// Coordinates are the window's ([MediaQueryData.displayFeatures]): every
/// consumer here sits at the window's origin — the shell spans the window, and
/// a routed screen spans its height — and says so where it relies on it.
@immutable
class WindowFold {
  /// Creates a [WindowFold] occupying [bounds] (window coordinates).
  const WindowFold(this.bounds);

  /// Where the seam is, in window coordinates. Zero-width for a fold, the
  /// hinge's own width for a physical hinge.
  final Rect bounds;

  /// The smallest a pane on either side of a vertical seam may be for the
  /// split to follow the seam: the permanent drawer's own designed width.
  /// Narrower, and one side would be cramped below what it was laid out for.
  static const double minPaneWidth = UxnanSize.sidePane;

  /// Whether the seam runs top to bottom — book posture, splitting the window
  /// into a left and a right half.
  bool get isVertical => bounds.height > bounds.width;

  /// Whether the seam runs side to side — tabletop posture, splitting the
  /// window into an upper and a lower half.
  bool get isHorizontal => !isVertical;

  /// Every seam of the window [data] describes.
  static List<WindowFold> allIn(MediaQueryData data) {
    // The framework's own list of what a dialog must not straddle, minus
    // cutouts (a camera hole never spans the window, so it divides nothing).
    final avoided = DisplayFeatureSubScreen.avoidBounds(data).toSet();
    return [
      for (final feature in data.displayFeatures)
        if (feature.type != DisplayFeatureType.cutout &&
            avoided.contains(feature.bounds))
          WindowFold(feature.bounds),
    ];
  }

  /// The seam splitting the window into left and right, if there is one.
  static WindowFold? verticalIn(MediaQueryData data) {
    for (final fold in allIn(data)) {
      if (fold.isVertical) return fold;
    }
    return null;
  }

  /// The seam splitting the window into top and bottom, if there is one.
  static WindowFold? horizontalIn(MediaQueryData data) {
    for (final fold in allIn(data)) {
      if (fold.isHorizontal) return fold;
    }
    return null;
  }

  /// Where a two-pane split of a box [width] wide must fall so neither pane
  /// lies under a vertical seam, or null to keep the regular split.
  ///
  /// Only a box that spans the window can follow the seam — its coordinates
  /// are then the window's; a split nested inside a pane has its own origin
  /// and keeps its regular measure. The seam is followed only when both sides
  /// keep at least [minPaneWidth]: a seam near an edge would leave a sliver,
  /// which is worse than a pane crossing it.
  static PaneSplit? paneSplitFor(MediaQueryData data, {required double width}) {
    if ((width - data.size.width).abs() > 0.5) return null;
    final fold = verticalIn(data);
    if (fold == null) return null;
    final leading = fold.bounds.left;
    final trailing = width - fold.bounds.right;
    if (leading < minPaneWidth || trailing < minPaneWidth) return null;
    return PaneSplit(paneWidth: leading, seamWidth: fold.bounds.width);
  }

  /// How much of a screen [height] tall lies at and below a tabletop seam —
  /// the part the conversation keeps for its composer — or 0 when the screen
  /// is not folded that way.
  ///
  /// 0 while the keyboard is up: in tabletop posture it covers the lower half,
  /// and the composer then rides above it like on any phone. The screen is
  /// assumed to start at the window's top, which every routed screen does.
  static double tabletopReserve(MediaQueryData data, {required double height}) {
    if (data.viewInsets.bottom > 0) return 0;
    final fold = horizontalIn(data);
    if (fold == null) return 0;
    final top = fold.bounds.top;
    if (top <= 0 || top >= height) return 0;
    return height - top;
  }
}

/// A two-pane split that follows a vertical seam (see
/// [WindowFold.paneSplitFor]).
@immutable
class PaneSplit {
  /// Creates a [PaneSplit].
  const PaneSplit({required this.paneWidth, required this.seamWidth});

  /// Width of the leading pane: up to the seam's leading edge.
  final double paneWidth;

  /// Width of the seam itself — 0 for a fold, the hinge's width for a hinge.
  /// Nothing is drawn there.
  final double seamWidth;

  @override
  bool operator ==(Object other) =>
      other is PaneSplit &&
      other.paneWidth == paneWidth &&
      other.seamWidth == seamWidth;

  @override
  int get hashCode => Object.hash(paneWidth, seamWidth);

  @override
  String toString() => 'PaneSplit(pane: $paneWidth, seam: $seamWidth)';
}

// FOR-DEV: the dialogs and sheets under `presentation/screens/threads/` do not
// pass `displayAnchor` yet — they were being rewritten in parallel — and none
// of this has run on a foldable device (FOR-DEV.md → *run the foldable layout
// on a foldable*, *anchor the threads screens' dialogs and sheets*).

/// Where on screen a widget is, for the surfaces it opens.
///
/// A dialog or sheet on a folded window opens on ONE side of the seam — the
/// framework already guarantees that much — but left to itself it picks the
/// window's top-left side, whatever was tapped. Beside a drawer aligned to the
/// seam that is the drawer's side: a conversation's sheet opened over the
/// conversation list instead of over the conversation. Passing [displayAnchor]
/// as `anchorPoint` opens it on the side of what opened it.
///
/// Without a seam an anchor changes nothing — the whole window is one area —
/// so every call site can pass it unconditionally.
extension WidgetPlacement on BuildContext {
  /// This widget's box in window coordinates, or null while it has none (not
  /// laid out yet, or not a box).
  Rect? get globalRect {
    final object = findRenderObject();
    if (object is! RenderBox || !object.attached || !object.hasSize) {
      return null;
    }
    return object.localToGlobal(Offset.zero) & object.size;
  }

  /// The point a dialog or sheet opened from this widget should stay beside:
  /// its centre. Null when it has no box, which leaves the framework's default.
  Offset? get displayAnchor => globalRect?.center;

  /// The rectangle a system share sheet should point at — required on a
  /// tablet, where the sheet is a popover anchored to what opened it, and the
  /// platform refuses to show one without it. Never empty: a box that has no
  /// size yet falls back to a 1 dp point at the window's centre.
  Rect get shareOrigin {
    final rect = globalRect;
    if (rect != null && !rect.isEmpty) return rect;
    final size = MediaQuery.sizeOf(this);
    return Rect.fromCenter(
      center: size.center(Offset.zero),
      width: 1,
      height: 1,
    );
  }
}
