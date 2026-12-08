import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/core/utils/base64_bytes_cache.dart';
import 'package:uxnan/domain/entities/message.dart';
import 'package:uxnan/domain/enums/message_delivery_state.dart';
import 'package:uxnan/domain/enums/message_role.dart';
import 'package:uxnan/domain/value_objects/message_content.dart';
import 'package:uxnan/domain/value_objects/turn_timeline_snapshot.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/message_attachment_provider.dart';
import 'package:uxnan/presentation/screens/conversation/messages/conversation_message_list.dart';
import 'package:uxnan/presentation/screens/conversation/messages/message_bubble.dart';
import 'package:uxnan/presentation/screens/conversation/messages/timeline_scroll_controller.dart';
import 'package:uxnan/presentation/widgets/highlighted_source.dart';

/// A reply streams into the conversation as many small deltas; each one emits
/// a new timeline whose settled messages are the very same objects as before
/// (the thread manager keeps the stored window and only rebuilds the live
/// message). This harness counts what a delta makes Flutter build again
/// inside the bubbles that did not change, and how many images it decodes.
void main() {
  const threadId = 'th1';

  // The conversation's timeline is laid out from its newest message, with
  // its scroll controller told where each message is.
  late TimelineScrollController anchors;
  setUp(() => anchors = TimelineScrollController(followsNewest: () => true));
  tearDown(() => anchors.dispose());
  const deltas = 40;

  Message message(
    String id,
    MessageRole role,
    List<MessageContent> contents,
    int order,
  ) =>
      Message(
        id: id,
        threadId: threadId,
        turnId: 'turn-${order ~/ 2}',
        role: role,
        contents: contents,
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: order,
        createdAt: DateTime(2026, 12, 5),
      );

  Future<String> pngBase64(WidgetTester tester) async {
    final bytes = await tester.runAsync(() async {
      final recorder = ui.PictureRecorder();
      final canvas = Canvas(recorder);
      for (var i = 0; i < 16; i++) {
        canvas.drawRect(
          Rect.fromLTWH(i * 40.0, 0, 40, 640),
          Paint()..color = Color(0xFF000000 + i * 0x0F0A05),
        );
      }
      final image = await recorder.endRecording().toImage(640, 640);
      final data = await image.toByteData(format: ui.ImageByteFormat.png);
      return data!.buffer.asUint8List();
    });
    return base64Encode(bytes!);
  }

  List<Message> settledHistory() => [
        for (var i = 0; i < 4; i++) ...[
          message('u$i', MessageRole.user, [TextContent('Question $i')], i * 2),
          message(
            'a$i',
            MessageRole.assistant,
            [
              TextContent(
                'Answer $i with **bold** text, `code` and a list:\n\n'
                '- one\n- two\n- three\n\n'
                '```dart\nvoid main() {\n  print(1);\n}\n```\n\n'
                'And a closing paragraph.',
              ),
            ],
            i * 2 + 1,
          ),
        ],
      ];

  /// The turn being written: a code block and an image the agent produced,
  /// then its growing answer.
  Message streamingReply(String text, String image) => message(
        'live',
        MessageRole.assistant,
        [
          const CodeContent(
            'void main() {\n  for (var i = 0; i < 10; i++) {\n'
            "    print('line \$i');\n  }\n}\n",
            language: 'dart',
          ),
          ImageContent(mimeType: 'image/png', base64Data: image),
          TextContent(text, isStreaming: true),
        ],
        100,
      );

  Future<_Stats> stream(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 9000);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    final image = await pngBase64(tester);
    final settled = settledHistory();
    final timeline = ValueNotifier<TurnTimelineSnapshot>(
      TurnTimelineSnapshot(
        threadId: threadId,
        messages: [...settled, streamingReply('', image)],
        streamingTurnId: 'turn-50',
      ),
    );
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: ValueListenableBuilder<TurnTimelineSnapshot>(
              valueListenable: timeline,
              builder: (context, snapshot, _) => CustomScrollView(
                controller: anchors,
                reverse: true,
                slivers: [
                  ConversationMessageList(
                    snapshot: snapshot,
                    anchors: anchors,
                    keyFor: (m) => ValueKey(m.id),
                    arrived: (_) => false,
                    onTapLink: (_) {},
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pump();

    final settledIds = {for (final m in settled) m.id};
    Map<Element, Widget> settledElements() {
      final seen = <Element, Widget>{};
      for (final bubble in tester.elementList(find.byType(MessageBubble))) {
        final id = (bubble.widget as MessageBubble).message.id;
        if (!settledIds.contains(id)) continue;
        void visit(Element element) {
          seen[element] = element.widget;
          element.visitChildren(visit);
        }

        visit(bubble);
      }
      return seen;
    }

    Set<int> imageBytes() => {
          for (final widget in tester.widgetList<Image>(find.byType(Image)))
            if (_bytesOf(widget.image) case final bytes?)
              identityHashCode(bytes),
        };

    expect(
      tester.widgetList(find.byType(MessageBubble)).length,
      settled.length + 1,
      reason: 'every bubble must be on screen for the count to mean anything',
    );

    final decodes = <int>{...imageBytes()};
    var bubbleRebuilds = 0;
    var elementRebuilds = 0;
    final watch = Stopwatch();
    final text = StringBuffer();
    final parsesBefore = HighlightParseCache.shared.parses;
    final base64Before = Base64BytesCache.shared.decodes;
    var liveRebuilds = 0;
    for (var i = 0; i < deltas; i++) {
      final before = settledElements();
      final live = tester.element(
        find.byWidgetPredicate(
          (w) => w is MessageBubble && w.message.id == 'live',
        ),
      );
      final liveWidget = live.widget;
      text.write('Word $i of the reply. ');
      timeline.value = TurnTimelineSnapshot(
        threadId: threadId,
        messages: [...settled, streamingReply('$text', image)],
        streamingTurnId: 'turn-50',
      );
      watch.start();
      await tester.pump();
      watch.stop();
      for (final entry in before.entries) {
        if (!entry.key.mounted) continue;
        if (identical(entry.key.widget, entry.value)) continue;
        elementRebuilds++;
        if (entry.value is MessageBubble) bubbleRebuilds++;
      }
      decodes.addAll(imageBytes());
      if (!identical(live.widget, liveWidget)) liveRebuilds++;
    }
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 2));
    timeline.dispose();
    return _Stats(
      bubbleRebuilds: bubbleRebuilds,
      elementRebuilds: elementRebuilds,
      imageDecodes: decodes.length,
      base64Decodes: Base64BytesCache.shared.decodes - base64Before,
      highlightParses: HighlightParseCache.shared.parses - parsesBefore,
      liveRebuilds: liveRebuilds,
      pumpMs: watch.elapsedMicroseconds / 1000,
    );
  }

  testWidgets('a streamed delta builds only the reply being written',
      (tester) async {
    final stats = await stream(tester);
    // The numbers behind docs/testing.md → "Counting what a delta rebuilds".
    // ignore: avoid_print
    print('rebuild harness: $stats');
    expect(stats.liveRebuilds, deltas, reason: 'the live reply must update');
    expect(stats.bubbleRebuilds, 0, reason: 'a settled bubble was rebuilt');
    expect(stats.elementRebuilds, 0, reason: 'settled content was rebuilt');
  });

  testWidgets('an image in the live reply is decoded once, at thumbnail size',
      (tester) async {
    final stats = await stream(tester);
    expect(stats.imageDecodes, 1, reason: 'one byte buffer for every delta');
    expect(stats.base64Decodes, 0, reason: 'the payload was decoded again');
  });

  testWidgets('a code block in the live reply is highlighted once',
      (tester) async {
    final stats = await stream(tester);
    expect(stats.highlightParses, 0);
  });

  testWidgets('an image the bridge keeps shows in the reply, at thumb size',
      (tester) async {
    final png = base64Decode(await pngBase64(tester));
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          messageAttachmentProvider.overrideWith((ref, key) async => png),
        ],
        child: MaterialApp(
          home: Scaffold(
            body: CustomScrollView(
              controller: anchors,
              reverse: true,
              slivers: [
                ConversationMessageList(
                  anchors: anchors,
                  snapshot: TurnTimelineSnapshot(
                    threadId: threadId,
                    streamingTurnId: 'turn-50',
                    messages: [
                      message(
                        'live',
                        MessageRole.assistant,
                        const [
                          ImageContent(
                            mimeType: 'image/png',
                            attachmentId: 'att-1',
                          ),
                          TextContent('Here it is', isStreaming: true),
                        ],
                        100,
                      ),
                    ],
                  ),
                  keyFor: (m) => ValueKey(m.id),
                  arrived: (_) => false,
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
    final image = tester.widget<Image>(find.byType(Image)).image;
    expect(image, isA<ResizeImage>());
    final resized = image as ResizeImage;
    // 280 logical pixels at the test view's pixel ratio.
    final ratio = tester.view.devicePixelRatio;
    expect(resized.width, (280 * ratio).round());
    final bytes = (resized.imageProvider as MemoryImage).bytes;
    expect(identical(bytes, png), isTrue);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets('a settled bubble is rebuilt when its message changes',
      (tester) async {
    Message user(String text) =>
        message('u0', MessageRole.user, [TextContent(text)], 0);
    final timeline = ValueNotifier(
      TurnTimelineSnapshot(threadId: threadId, messages: [user('First')]),
    );
    addTearDown(timeline.dispose);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: ValueListenableBuilder<TurnTimelineSnapshot>(
              valueListenable: timeline,
              builder: (context, snapshot, _) => CustomScrollView(
                controller: anchors,
                reverse: true,
                slivers: [
                  ConversationMessageList(
                    snapshot: snapshot,
                    anchors: anchors,
                    keyFor: (m) => ValueKey(m.id),
                    arrived: (_) => false,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    final first = tester.widget(find.byType(MessageBubble));

    // An equal message read again from the store: still the same bubble.
    timeline.value =
        TurnTimelineSnapshot(threadId: threadId, messages: [user('First')]);
    await tester.pump();
    expect(identical(tester.widget(find.byType(MessageBubble)), first), isTrue);

    // Its text changed: built again, and it shows.
    timeline.value =
        TurnTimelineSnapshot(threadId: threadId, messages: [user('Edited')]);
    await tester.pump();
    expect(
      identical(tester.widget(find.byType(MessageBubble)), first),
      isFalse,
    );
    expect(find.textContaining('Edited'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 2));
  });

  testWidgets(
      'a message arriving below keeps every bubble above it: none is built '
      'again', (tester) async {
    // Laid out from the newest message, every index shifts by one when a
    // message arrives; the bubbles must keep their elements regardless.
    Message user(int i) =>
        message('u$i', MessageRole.user, [TextContent('Message $i')], i);
    final timeline = ValueNotifier(
      TurnTimelineSnapshot(
        threadId: threadId,
        messages: [for (var i = 0; i < 4; i++) user(i)],
      ),
    );
    addTearDown(timeline.dispose);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: ValueListenableBuilder<TurnTimelineSnapshot>(
              valueListenable: timeline,
              builder: (context, snapshot, _) => CustomScrollView(
                controller: anchors,
                reverse: true,
                slivers: [
                  ConversationMessageList(
                    snapshot: snapshot,
                    anchors: anchors,
                    keyFor: (m) => ValueKey(m.id),
                    arrived: (_) => false,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    Map<String, Element> bubbles() => {
          for (final element in find.byType(MessageBubble).evaluate())
            (element.widget as MessageBubble).message.id: element,
        };
    final before = bubbles();
    final widgets = {
      for (final entry in before.entries) entry.key: entry.value.widget,
    };
    expect(before.keys, containsAll(['u0', 'u1', 'u2', 'u3']));

    timeline.value = TurnTimelineSnapshot(
      threadId: threadId,
      messages: [for (var i = 0; i < 5; i++) user(i)],
    );
    await tester.pump();
    final after = bubbles();
    for (final id in ['u0', 'u1', 'u2', 'u3']) {
      expect(identical(after[id], before[id]), isTrue, reason: id);
      expect(identical(after[id]!.widget, widgets[id]), isTrue, reason: id);
    }
    // The newest is at the bottom, below the others.
    expect(
      tester.getTopLeft(find.text('Message 4')).dy,
      greaterThan(tester.getTopLeft(find.text('Message 3')).dy),
    );
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 2));
  });
}

Uint8List? _bytesOf(ImageProvider provider) => switch (provider) {
      MemoryImage(:final bytes) => bytes,
      ResizeImage(:final imageProvider) => _bytesOf(imageProvider),
      _ => null,
    };

class _Stats {
  const _Stats({
    required this.bubbleRebuilds,
    required this.elementRebuilds,
    required this.imageDecodes,
    required this.base64Decodes,
    required this.highlightParses,
    required this.liveRebuilds,
    required this.pumpMs,
  });

  final int bubbleRebuilds;
  final int elementRebuilds;
  final int imageDecodes;
  final int base64Decodes;
  final int highlightParses;
  final int liveRebuilds;
  final double pumpMs;

  @override
  String toString() => 'settled bubble rebuilds=$bubbleRebuilds '
      'settled element rebuilds=$elementRebuilds '
      'image byte buffers=$imageDecodes base64 decodes=$base64Decodes '
      'highlight parses=$highlightParses live rebuilds=$liveRebuilds '
      'pump total=${pumpMs.toStringAsFixed(1)}ms';
}
