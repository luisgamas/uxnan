import 'package:flutter/widgets.dart';
import 'package:uxnan/domain/entities/message.dart';
import 'package:uxnan/domain/enums/message_role.dart';
import 'package:uxnan/domain/value_objects/turn_timeline_snapshot.dart';
import 'package:uxnan/presentation/screens/conversation/messages/message_bubble.dart';
import 'package:uxnan/presentation/screens/conversation/messages/timeline_scroll_controller.dart';
import 'package:uxnan/presentation/widgets/ne_enter_transition.dart';

/// The messages of a conversation's timeline as one lazy sliver: only the
/// bubbles on screen are built.
///
/// **Newest first.** The timeline is a scroll view laid out from its newest
/// message (`reverse: true`), so index 0 is the newest message and the list
/// grows up the screen. Each message keeps its element when one arrives
/// below it — its key is found again at its new index — and is marked as a
/// [TimelineAnchor] so the scroll position can keep a reader who scrolled
/// away where they were.
///
/// **Only what changed is built again.** A streamed reply emits a new
/// timeline many times a second, and every emission rebuilt every bubble on
/// screen — Markdown, highlighted code and images of answers that had long
/// settled (measured: 8 settled bubbles, 40 deltas → 320 bubble rebuilds,
/// 37 760 element rebuilds). Each bubble's widget is kept with what it was
/// built from (its [Message], whether its turn is running, whether it was
/// steered) and handed back unchanged while those stay equal; Flutter skips
/// an identical widget without building it, so a delta builds the reply being
/// written and nothing else. Inherited changes (theme, text scale, locale)
/// still reach a kept bubble through its own dependencies.
class ConversationMessageList extends StatefulWidget {
  /// Creates a [ConversationMessageList] for [snapshot].
  const ConversationMessageList({
    required this.snapshot,
    required this.keyFor,
    required this.arrived,
    required this.anchors,
    this.onTapLink,
    this.afterAnswer,
    this.padding = EdgeInsets.zero,
    super.key,
  });

  /// The timeline to show.
  final TurnTimelineSnapshot snapshot;

  /// The key of [message]'s bubble — a stable `GlobalKey` for the user
  /// messages the scroll rail jumps to, a `ValueKey` of its id otherwise.
  final Key Function(Message message) keyFor;

  /// Whether [message] arrived while the conversation was open, so it fades
  /// and lifts into place instead of just being there.
  final bool Function(Message message) arrived;

  /// The timeline's scroll controller, told where each message is laid out.
  final TimelineScrollController anchors;

  /// Handles links in assistant prose.
  final ValueChanged<String>? onTapLink;

  /// What goes under a settled answer — what its turn changed and the limit
  /// it stopped on. Called with the answer and whether its turn is the
  /// newest in the timeline; built again only when either changes.
  final Widget Function(Message answer, {required bool latest})? afterAnswer;

  /// Padding around the list.
  final EdgeInsetsGeometry padding;

  @override
  State<ConversationMessageList> createState() =>
      _ConversationMessageListState();
}

// FOR-DEV: the savings are counted in widget tests, not yet timed on a phone
// (no device attached; an emulator's software renderer gives no comparable
// frame times). Re-run docs/testing.md's profile recipe — see FOR-DEV.md.
class _ConversationMessageListState extends State<ConversationMessageList> {
  /// The widget last built for each message id, with what it was built from.
  final Map<String, _KeptBubble> _kept = {};

  /// What was built under each settled answer, by message id, with whether
  /// its turn was the newest then.
  final Map<String, ({bool latest, Widget widget})> _keptAfter = {};

  @override
  void didUpdateWidget(ConversationMessageList oldWidget) {
    super.didUpdateWidget(oldWidget);
    // Whether prose links are live is part of every bubble.
    if ((oldWidget.onTapLink == null) != (widget.onTapLink == null)) {
      _kept.clear();
    }
    if (oldWidget.afterAnswer != widget.afterAnswer) _keptAfter.clear();
  }

  /// Forwards to the newest [ConversationMessageList.onTapLink]: a kept
  /// bubble holds this stable tear-off, never a callback of an older build.
  void _tapLink(String href) => widget.onTapLink?.call(href);

  /// [message]'s bubble: the one built before while nothing it depends on
  /// changed, else a new one.
  Widget _bubbleFor(
    Message message, {
    required bool running,
    required bool steered,
  }) {
    final kept = _kept[message.id];
    if (kept != null &&
        kept.running == running &&
        kept.steered == steered &&
        (identical(kept.message, message) || kept.message == message)) {
      return kept.widget;
    }
    final bubble = MessageBubble(
      key: widget.keyFor(message),
      message: message,
      running: running,
      steered: steered,
      onTapLink: widget.onTapLink == null ? null : _tapLink,
    );
    final built =
        widget.arrived(message) ? NeEnterTransition(child: bubble) : bubble;
    _kept[message.id] = _KeptBubble(
      message: message,
      running: running,
      steered: steered,
      widget: built,
    );
    return built;
  }

  @override
  Widget build(BuildContext context) {
    final snapshot = widget.snapshot;
    // User messages the agent took while it was still answering, so their
    // bubble can say so.
    final steeredTurnIds = snapshot.steeredTurnIds;
    // Keep only the bubbles of messages still in the timeline.
    final shown = {for (final m in snapshot.messages) m.id};
    _kept.removeWhere((id, _) => !shown.contains(id));
    _keptAfter.removeWhere((id, _) => !shown.contains(id));
    final messages = snapshot.messages;
    final count = messages.length;
    final newestTurnId = messages.isEmpty ? null : messages.last.turnId;
    // Where each message sits, newest first, so a message keeps its element
    // when one arrives below it and every index shifts by one.
    final indexOf = <String, int>{
      for (var i = 0; i < count; i++) messages[i].id: count - 1 - i,
    };
    return SliverPadding(
      padding: widget.padding,
      sliver: SliverList.builder(
        itemCount: count,
        findChildIndexCallback: (key) =>
            key is ValueKey<String> ? indexOf[key.value] : null,
        itemBuilder: (context, index) {
          final message = messages[count - 1 - index];
          return TimelineAnchor(
            key: ValueKey<String>(message.id),
            id: message.id,
            controller: widget.anchors,
            child: _itemFor(message, snapshot, newestTurnId, steeredTurnIds),
          );
        },
      ),
    );
  }

  /// [message]'s row: its bubble and, under a settled answer, what its turn
  /// did.
  Widget _itemFor(
    Message message,
    TurnTimelineSnapshot snapshot,
    String? newestTurnId,
    Set<String> steeredTurnIds,
  ) {
    final afterAnswer = widget.afterAnswer;
    final bubble = _bubbleFor(
      message,
      running: message.turnId == snapshot.streamingTurnId,
      steered: message.role == MessageRole.user &&
          steeredTurnIds.contains(message.turnId),
    );
    if (afterAnswer == null || message.role != MessageRole.assistant) {
      return bubble;
    }
    // An answer keeps one shape while it streams and after it settles (the
    // bubble's element survives); what its turn did is added under it once
    // the turn is over.
    final settled =
        message.turnId.isNotEmpty && message.turnId != snapshot.streamingTurnId;
    Widget? after;
    if (settled) {
      final latest = message.turnId == newestTurnId;
      final kept = _keptAfter[message.id];
      if (kept != null && kept.latest == latest) {
        after = kept.widget;
      } else {
        after = afterAnswer(message, latest: latest);
        _keptAfter[message.id] = (latest: latest, widget: after);
      }
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [bubble, if (after != null) after],
    );
  }
}

/// A bubble's widget and the inputs it was built from.
class _KeptBubble {
  const _KeptBubble({
    required this.message,
    required this.running,
    required this.steered,
    required this.widget,
  });

  final Message message;
  final bool running;
  final bool steered;
  final Widget widget;
}
