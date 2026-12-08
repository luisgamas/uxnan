import 'package:flutter/rendering.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/widgets.dart';

/// The conversation timeline's scroll controller, for a timeline laid out
/// **from its newest message** (`CustomScrollView(reverse: true)`, newest
/// first).
///
/// Offset 0 is the newest message resting above the composer, so a
/// conversation opens there by construction: the first frame lays out only
/// what fits at the bottom — no estimate of how long the conversation is, no
/// jump to its end — and a reply streaming in grows upward from that
/// position, which keeps the newest text in view without any correction.
///
/// What a timeline laid out from the bottom has to add is the opposite case:
/// a reader who scrolled away must not see what they are reading move because
/// something below it changed — the reply growing, a turn's cards appearing,
/// the composer growing, a new message arriving. While [followsNewest] says
/// the reader is not following, the controller keeps the message at the top
/// of the viewport ([TimelineAnchor]) where it was on screen, correcting the
/// offset inside layout, so the frame that is drawn is already right.
///
/// While the reader follows, the timeline rests at the newest message (offset
/// 0). A saved reading position is restored with [holdAt].
class TimelineScrollController extends ScrollController {
  /// Creates a controller that rests at the newest message while
  /// [followsNewest] is true.
  TimelineScrollController({required this.followsNewest});

  /// Whether the timeline should rest at its newest message right now.
  final bool Function() followsNewest;

  /// The messages laid out right now, by id.
  final Map<String, RenderTimelineAnchor> _anchors = {};

  /// The anchor being kept in place: which message, where its top was in the
  /// viewport, and at which offset that was measured.
  ({String id, double top, double pixels})? _kept;

  /// An offset to rest at, for the next frames (a saved reading position
  /// being restored); see [holdAt].
  double? _held;

  /// How many corrections were made in the frame being laid out. Heights that
  /// keep changing are corrected again on the next frame rather than forcing
  /// the viewport through more layout passes in this one.
  int _correctionsThisFrame = 0;
  bool _resetScheduled = false;

  /// At most this many corrections per frame — well below the viewport's own
  /// limit of layout passes.
  static const int _maxCorrectionsPerFrame = 4;

  /// Rests the timeline at [offset] — its distance from the newest message,
  /// clamped to the content — while it lays out over the next two frames,
  /// long enough for the messages around it to measure themselves.
  void holdAt(double offset) {
    _held = offset;
    _kept = null;
    SchedulerBinding.instance.addPostFrameCallback((_) {
      SchedulerBinding.instance.addPostFrameCallback((_) => _held = null);
    });
  }

  /// Stops restoring a held offset (the reader took over).
  void releaseHold() => _held = null;

  /// Moves to the newest message now (jump to latest, a message sent).
  void jumpToNewest() {
    _held = null;
    _kept = null;
    if (!hasClients) return;
    final position = this.position;
    if (!position.hasContentDimensions) return;
    position.jumpTo(position.minScrollExtent);
  }

  void _register(String id, RenderTimelineAnchor box) => _anchors[id] = box;

  void _unregister(String id, RenderTimelineAnchor box) {
    if (identical(_anchors[id], box)) _anchors.remove(id);
  }

  /// Where the top of [box] is on screen, measured down from the top of a
  /// viewport [extent] tall scrolled to [pixels] — or null when it is not
  /// laid out.
  ///
  /// Read from layout data alone (where the list placed it, where the list
  /// starts, the height it was laid out at): this runs while the viewport is
  /// still laying out, when no size or transform may be read yet.
  static double? _topOf(
    RenderTimelineAnchor box,
    double extent,
    double pixels,
  ) {
    final height = box.laidOutHeight;
    if (!box.attached || height == null) return null;
    // Up to the list's own child: the anchor sits at its top-left (only
    // single-child wrappers in between).
    RenderObject? child = box;
    while (
        child != null && child.parentData is! SliverMultiBoxAdaptorParentData) {
      child = child.parent;
    }
    if (child == null) return null;
    final layoutOffset =
        (child.parentData! as SliverMultiBoxAdaptorParentData).layoutOffset;
    final list = child.parent;
    if (layoutOffset == null || list is! RenderSliver) return null;
    // Its bottom edge, in scroll offsets from the newest message.
    final bottom = list.constraints.precedingScrollExtent + layoutOffset;
    // Laid out from the bottom: offset `pixels` is the viewport's bottom edge.
    return extent - (bottom + height - pixels);
  }

  /// The laid-out message nearest the top of a viewport [extent] tall (the
  /// one a reader is reading down from), with where its top is.
  ({String id, double top})? _pickAnchor(double extent, double pixels) {
    ({String id, double top})? best;
    for (final entry in _anchors.entries) {
      final box = entry.value;
      final top = _topOf(box, extent, pixels);
      if (top == null) continue;
      // On screen: some part of it is inside the viewport.
      if (top >= extent || top + box.laidOutHeight! <= 0) continue;
      if (best == null || top < best.top) best = (id: entry.key, top: top);
    }
    return best;
  }

  bool _mayCorrect() {
    if (!_resetScheduled) {
      _resetScheduled = true;
      SchedulerBinding.instance.addPostFrameCallback((_) {
        _resetScheduled = false;
        _correctionsThisFrame = 0;
      });
      SchedulerBinding.instance.ensureVisualUpdate();
    }
    if (_correctionsThisFrame >= _maxCorrectionsPerFrame) return false;
    _correctionsThisFrame++;
    return true;
  }

  /// Where the position should be after a layout at [pixels], or null to
  /// leave it. Called once a layout pass has placed every sliver.
  double? _settle(_TimelineScrollPosition position) {
    final min = position.minScrollExtent;
    final max = position.maxScrollExtent;
    final pixels = position.pixels;
    final held = _held;
    if (held != null) {
      final target = held.clamp(min, max);
      return (pixels - target).abs() > 0.5 ? target : null;
    }
    if (followsNewest()) {
      _kept = null;
      // A scroll that is running (a drag) owns the position.
      if (position.isScrollingNotifier.value) return null;
      return (pixels - min).abs() > 0.5 ? min : null;
    }
    final extent = position.viewportDimension;
    final kept = _kept;
    if (kept != null) {
      final box = _anchors[kept.id];
      final top = box == null ? null : _topOf(box, extent, pixels);
      if (top != null) {
        // Laid out from the bottom, a larger offset moves content down: had
        // only the offset changed, the anchor would be this far down.
        final expected = kept.top + (pixels - kept.pixels);
        final drift = top - expected;
        if (drift.abs() > 0.5) {
          // Something below it changed size: move with it, and expect it back
          // where it was at the corrected offset.
          final target = (pixels - drift).clamp(min, max);
          _kept = (id: kept.id, top: kept.top, pixels: target);
          return target;
        }
      }
    }
    final anchor = _pickAnchor(extent, pixels);
    _kept = anchor == null
        ? null
        : (id: anchor.id, top: anchor.top, pixels: pixels);
    return null;
  }

  @override
  ScrollPosition createScrollPosition(
    ScrollPhysics physics,
    ScrollContext context,
    ScrollPosition? oldPosition,
  ) {
    return _TimelineScrollPosition(
      owner: this,
      physics: physics,
      context: context,
      initialPixels: initialScrollOffset,
      keepScrollOffset: keepScrollOffset,
      oldPosition: oldPosition,
      debugLabel: debugLabel,
    );
  }
}

class _TimelineScrollPosition extends ScrollPositionWithSingleContext {
  _TimelineScrollPosition({
    required this.owner,
    required super.physics,
    required super.context,
    super.initialPixels,
    super.keepScrollOffset,
    super.oldPosition,
    super.debugLabel,
  });

  final TimelineScrollController owner;

  @override
  bool applyContentDimensions(double minScrollExtent, double maxScrollExtent) {
    final applied = super.applyContentDimensions(
      minScrollExtent,
      maxScrollExtent,
    );
    if (!applied) return false;
    final target = owner._settle(this);
    if (target == null || !owner._mayCorrect()) return true;
    correctPixels(target);
    // The slivers were placed for the old offset: lay them out again.
    return false;
  }
}

/// Marks one message of the timeline as something the
/// [TimelineScrollController] can keep in place while the reader is not
/// following: while it is laid out, the controller knows where it is.
class TimelineAnchor extends SingleChildRenderObjectWidget {
  /// Marks [child], the message [id], for [controller].
  const TimelineAnchor({
    required this.id,
    required this.controller,
    required super.child,
    super.key,
  });

  /// The message this is.
  final String id;

  /// The timeline's controller.
  final TimelineScrollController controller;

  @override
  RenderObject createRenderObject(BuildContext context) =>
      RenderTimelineAnchor(id, controller);

  @override
  void updateRenderObject(
    BuildContext context,
    RenderTimelineAnchor renderObject,
  ) {
    renderObject.update(id, controller);
  }
}

/// The render object of a [TimelineAnchor]: registered with its controller
/// for as long as it is attached (laid out in the timeline).
class RenderTimelineAnchor extends RenderProxyBox {
  /// Creates the anchor for the message [_id] of [_controller]'s timeline.
  RenderTimelineAnchor(this._id, this._controller);

  String _id;
  TimelineScrollController _controller;

  /// Its height as of its last layout, kept so the controller can read it
  /// while the viewport is still laying out (a size is only readable by the
  /// render object's own parent then).
  double? get laidOutHeight => _laidOutHeight;
  double? _laidOutHeight;

  @override
  void performLayout() {
    super.performLayout();
    _laidOutHeight = size.height;
  }

  /// Points this anchor at the message [id] of [controller]'s timeline.
  void update(String id, TimelineScrollController controller) {
    if (id == _id && identical(controller, _controller)) return;
    if (attached) _controller._unregister(_id, this);
    _id = id;
    _controller = controller;
    if (attached) _controller._register(_id, this);
  }

  @override
  void attach(PipelineOwner owner) {
    super.attach(owner);
    _controller._register(_id, this);
  }

  @override
  void detach() {
    _controller._unregister(_id, this);
    super.detach();
  }
}
