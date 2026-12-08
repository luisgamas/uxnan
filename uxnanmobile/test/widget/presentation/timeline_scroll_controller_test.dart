import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/presentation/screens/conversation/messages/timeline_scroll_controller.dart';

/// The timeline is laid out from its newest message: it opens there by
/// construction, follows it while the reader does, and keeps what a reader
/// who scrolled away is reading still while things below it change.
void main() {
  /// Messages oldest first, as the timeline holds them: id → height.
  List<(String, double)> messages(int count) => [
        for (var i = 0; i < count; i++) ('m$i', 80.0 + (i * 137) % 420),
      ];

  Widget timeline(
    TimelineScrollController controller,
    List<(String, double)> items, {
    double bottomInset = 0,
  }) {
    final count = items.length;
    final indexOf = {
      for (var i = 0; i < count; i++) items[i].$1: count - 1 - i,
    };
    return MaterialApp(
      home: Scaffold(
        body: Padding(
          padding: EdgeInsets.only(bottom: bottomInset),
          child: CustomScrollView(
            controller: controller,
            reverse: true,
            physics: const BouncingScrollPhysics(
              parent: AlwaysScrollableScrollPhysics(),
            ),
            slivers: [
              SliverList.builder(
                itemCount: count,
                findChildIndexCallback: (key) =>
                    key is ValueKey<String> ? indexOf[key.value] : null,
                itemBuilder: (context, index) {
                  final (id, height) = items[count - 1 - index];
                  return TimelineAnchor(
                    key: ValueKey<String>(id),
                    id: id,
                    controller: controller,
                    child: SizedBox(height: height, child: Text(id)),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  double topOf(WidgetTester tester, String id) =>
      tester.getTopLeft(find.text(id)).dy;

  testWidgets('opens at the newest message, laying out only what fits', (
    tester,
  ) async {
    final controller = TimelineScrollController(followsNewest: () => true);
    addTearDown(controller.dispose);
    await tester.pumpWidget(timeline(controller, messages(40)));
    expect(controller.position.pixels, 0);
    expect(find.text('m39'), findsOneWidget);
    // The oldest messages were never built.
    expect(find.text('m0'), findsNothing);
    expect(find.text('m20'), findsNothing);
  });

  testWidgets('while following, a growing newest message stays in view', (
    tester,
  ) async {
    final controller = TimelineScrollController(followsNewest: () => true);
    addTearDown(controller.dispose);
    final items = messages(20);
    await tester.pumpWidget(timeline(controller, items));
    final bottom = tester.getBottomLeft(find.text('m19')).dy;
    items[19] = ('m19', 900);
    await tester.pumpWidget(timeline(controller, items));
    expect(controller.position.pixels, 0);
    expect(tester.getBottomLeft(find.text('m19')).dy, closeTo(bottom, 0.5));
  });

  testWidgets(
      'a reader who scrolled away keeps what they read in place while the '
      'newest message grows below it', (tester) async {
    var follow = true;
    final controller = TimelineScrollController(followsNewest: () => follow);
    addTearDown(controller.dispose);
    final items = messages(20);
    await tester.pumpWidget(timeline(controller, items));
    follow = false;
    controller.jumpTo(300);
    await tester.pump();
    final reading = find.byType(Text).evaluate().map((e) {
      return (e.widget as Text).data!;
    }).firstWhere((id) => id != 'm19');
    final before = topOf(tester, reading);

    items[19] = ('m19', items[19].$2 + 250);
    await tester.pumpWidget(timeline(controller, items));
    expect(topOf(tester, reading), closeTo(before, 0.5));
  });

  testWidgets('a reader who scrolled away is not moved by a new message', (
    tester,
  ) async {
    var follow = true;
    final controller = TimelineScrollController(followsNewest: () => follow);
    addTearDown(controller.dispose);
    final items = messages(20);
    await tester.pumpWidget(timeline(controller, items));
    follow = false;
    controller.jumpTo(200);
    await tester.pump();
    const reading = 'm18';
    final before = topOf(tester, reading);
    await tester.pumpWidget(timeline(controller, [...items, ('m20', 300)]));
    expect(topOf(tester, reading), closeTo(before, 0.5));
  });

  testWidgets('a reader who scrolled away is not moved by the keyboard', (
    tester,
  ) async {
    var follow = true;
    final controller = TimelineScrollController(followsNewest: () => follow);
    addTearDown(controller.dispose);
    final items = messages(20);
    await tester.pumpWidget(timeline(controller, items));
    follow = false;
    controller.jumpTo(600);
    await tester.pump();
    final reading = find.byType(Text).evaluate().map((e) {
      return (e.widget as Text).data!;
    }).reduce((a, b) => topOf(tester, a) < topOf(tester, b) ? a : b);
    final before = topOf(tester, reading);
    await tester.pumpWidget(timeline(controller, items, bottomInset: 300));
    expect(topOf(tester, reading), closeTo(before, 0.5));
  });

  testWidgets('a reader following stays at the newest when the keyboard rises',
      (tester) async {
    final controller = TimelineScrollController(followsNewest: () => true);
    addTearDown(controller.dispose);
    final items = messages(20);
    await tester.pumpWidget(timeline(controller, items));
    await tester.pumpWidget(timeline(controller, items, bottomInset: 300));
    expect(controller.position.pixels, 0);
    expect(find.text('m19'), findsOneWidget);
  });

  testWidgets('following again brings the timeline back to the newest', (
    tester,
  ) async {
    var follow = false;
    final controller = TimelineScrollController(followsNewest: () => follow);
    addTearDown(controller.dispose);
    final items = messages(20);
    await tester.pumpWidget(timeline(controller, items));
    controller.jumpTo(400);
    await tester.pump();
    follow = true;
    // The next change of size settles it at the newest, in layout.
    await tester.pumpWidget(timeline(controller, [...items, ('m20', 120)]));
    expect(controller.position.pixels, 0);
    expect(find.text('m20'), findsOneWidget);
  });

  testWidgets('a held offset is where the timeline opens', (tester) async {
    // A saved reading position away from the newest message.
    final controller = TimelineScrollController(followsNewest: () => false)
      ..holdAt(900);
    addTearDown(controller.dispose);
    await tester.pumpWidget(timeline(controller, messages(40)));
    expect(controller.position.pixels, 900);
  });

  testWidgets('a hold the reader takes over from is released', (tester) async {
    final controller = TimelineScrollController(followsNewest: () => false)
      ..holdAt(900);
    addTearDown(controller.dispose);
    await tester.pumpWidget(timeline(controller, messages(40)));
    controller
      ..releaseHold()
      ..jumpTo(300);
    await tester.pump();
    expect(controller.position.pixels, 300);
  });

  testWidgets('jumpToNewest goes to the newest message', (tester) async {
    final controller = TimelineScrollController(followsNewest: () => false);
    addTearDown(controller.dispose);
    await tester.pumpWidget(timeline(controller, messages(40)));
    controller.jumpTo(1200);
    await tester.pump();
    controller.jumpToNewest();
    await tester.pump();
    expect(controller.position.pixels, 0);
    expect(find.text('m39'), findsOneWidget);
  });

  testWidgets('jumpToNewest without a timeline attached does nothing', (
    tester,
  ) async {
    final controller = TimelineScrollController(followsNewest: () => true);
    addTearDown(controller.dispose);
    controller.jumpToNewest();
    expect(controller.hasClients, isFalse);
  });

  testWidgets('an anchor moved to another message follows it', (tester) async {
    final controller = TimelineScrollController(followsNewest: () => true);
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: Align(
          child: TimelineAnchor(
            id: 'a',
            controller: controller,
            child: const SizedBox(height: 10),
          ),
        ),
      ),
    );
    final render = tester.renderObject<RenderTimelineAnchor>(
      find.byType(TimelineAnchor),
    );
    expect(render.laidOutHeight, 10);
    await tester.pumpWidget(
      MaterialApp(
        home: Align(
          child: TimelineAnchor(
            id: 'b',
            controller: controller,
            child: const SizedBox(height: 10),
          ),
        ),
      ),
    );
    expect(
      tester.renderObject<RenderTimelineAnchor>(find.byType(TimelineAnchor)),
      same(render),
    );
  });
}
