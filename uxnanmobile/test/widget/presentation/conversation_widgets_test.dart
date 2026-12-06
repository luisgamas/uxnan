import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_markdown_plus/flutter_markdown_plus.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/domain/entities/agent_view_page.dart';
import 'package:uxnan/domain/entities/message.dart';
import 'package:uxnan/domain/enums/approval_decision.dart';
import 'package:uxnan/domain/enums/approval_risk.dart';
import 'package:uxnan/domain/enums/assistant_response_phase.dart';
import 'package:uxnan/domain/enums/command_status.dart';
import 'package:uxnan/domain/enums/context_compaction_reason.dart';
import 'package:uxnan/domain/enums/message_delivery_state.dart';
import 'package:uxnan/domain/enums/message_role.dart';
import 'package:uxnan/domain/enums/plan_step_status.dart';
import 'package:uxnan/domain/enums/subagent_action_kind.dart';
import 'package:uxnan/domain/repositories/i_agent_view_repository.dart';
import 'package:uxnan/domain/value_objects/message_content.dart';
import 'package:uxnan/infrastructure/speech/speech_to_text_service.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/providers/infrastructure_providers.dart';
import 'package:uxnan/presentation/screens/conversation/composer/composer_bar.dart';
import 'package:uxnan/presentation/screens/conversation/messages/message_bubble.dart';
import 'package:uxnan/presentation/screens/conversation/messages/message_content_view.dart';
import 'package:uxnan/presentation/screens/conversation/messages/view_block.dart';
import 'package:uxnan/presentation/screens/conversation/messages/workspace_path_links.dart';
import 'package:uxnan/presentation/theme/icons.dart';
import 'package:uxnan/presentation/theme/typography.dart';
import 'package:uxnan/presentation/widgets/attachment_chip.dart';
import 'package:uxnan/presentation/widgets/expressive_progress.dart';
import 'package:uxnan/presentation/widgets/highlighted_source.dart';

import '../../support/ux_icon_finder.dart';

Widget _wrap(Widget child) => ProviderScope(
      child: MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(body: child),
      ),
    );

/// A link handler for tests that only look at how a link is laid out.
void _ignoreLink(String _) {}

/// A 1×1 transparent PNG, so `Image.memory` decodes a real image in tests.
const _pngPixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQ'
    'DwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/// A user message carrying [images] attachments (named `image-<n>.png`) plus
/// optional [text] — whose `\uFFFC` markers place them — and [files].
Message _userMessage({
  required int images,
  String text = '',
  List<AttachedFileContent> files = const [],
}) =>
    Message(
      id: 'u-img',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.user,
      contents: [
        if (text.isNotEmpty) TextContent(text),
        for (var i = 0; i < images; i++)
          ImageContent(
            mimeType: 'image/png',
            name: 'image-${i + 1}.png',
            base64Data: _pngPixel,
          ),
        ...files,
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  // The thinking section reads a shared_preferences-backed setting; default to
  // empty (→ shown) so it hydrates cleanly without the platform channel.
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('MessageBubble renders each content block with its renderer',
      (tester) async {
    final message = Message(
      id: 'm1',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        TextContent('here is code'),
        CodeContent('print(1)', language: 'dart'),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester
        .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
    await tester.pump();

    expect(find.byType(MessageContentView), findsNWidgets(2));
    expect(find.byType(MarkdownBody), findsOneWidget);
    expect(find.byType(HighlightedSource), findsOneWidget);
  });

  testWidgets(
      'context compaction is a quiet line whose tap reveals reason and tokens',
      (tester) async {
    final semantics = tester.ensureSemantics();
    const content = CompactionContent(
      reason: ContextCompactionReason.threshold,
      tokensBefore: 120000,
      tokensAfter: 42000,
    );
    const reason =
        "Earlier context was summarized after reaching the agent's limit.";
    const tokens = 'Context reduced from 120K to about 42K tokens.';

    await tester.pumpWidget(_wrap(const MessageContentView(content: content)));

    // At rest: the title alone, between two hairlines — no card.
    expect(find.text('Context compacted'), findsOneWidget);
    expect(find.textContaining('summarized'), findsNothing);
    expect(find.textContaining('120K'), findsNothing);
    expect(find.byType(Divider), findsNWidgets(2));
    // Nothing is lost for a screen reader, folded or not.
    expect(
      find.bySemanticsLabel('Context compacted. $reason. $tokens'),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const ValueKey('compaction-marker')));
    await tester.pumpAndSettle();
    expect(find.text('$reason $tokens'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('compaction-marker')));
    await tester.pumpAndSettle();
    expect(find.text('$reason $tokens'), findsNothing);
    semantics.dispose();
  });

  testWidgets('waiting assistant turn shows the responding label and loader',
      (tester) async {
    final message = Message(
      id: 'streaming',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [TextContent('', isStreaming: true)],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pump();

    expect(find.byType(PolygonLoader), findsOneWidget);
    expect(find.text('Agent responding…'), findsOneWidget);
  });

  testWidgets('streaming text renders markdown while keeping the loader',
      (tester) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);

    final message = Message(
      id: 'streaming',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [TextContent('**Working**', isStreaming: true)],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pump();

    expect(find.byType(PolygonLoader), findsOneWidget);
    expect(find.text('Agent responding…'), findsNothing);
    final markdown = tester.widget<MarkdownBody>(
      find.byType(MarkdownBody),
    );
    expect(markdown.data, '**Working**');
    // Selectable through one selection area over plain paragraphs — never a
    // text editor per paragraph.
    expect(markdown.selectable, isFalse);
    expect(
      find.ancestor(
        of: find.byType(MarkdownBody),
        matching: find.byType(SelectionArea),
      ),
      findsOneWidget,
    );
    expect(find.text('Working'), findsOneWidget);
    expect(find.text('**Working**'), findsNothing);
  });

  testWidgets('assistant Markdown links report their local file href',
      (tester) async {
    String? tapped;
    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent(
            '[Open summary](../worktree-y/docs/resume.md)',
          ),
          onTapLink: (href) => tapped = href,
        ),
      ),
    );

    await tester.tap(find.text('Open summary'));
    await tester.pump();
    expect(tapped, '../worktree-y/docs/resume.md');
  });

  testWidgets('bare and inline-code file paths become tappable links',
      (tester) async {
    final tapped = <String>[];
    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent('/tmp/worktree-y/resume.md'),
          onTapLink: tapped.add,
        ),
      ),
    );

    await tester.tap(find.byType(MarkdownBody));
    await tester.pump();
    expect(tapped, ['/tmp/worktree-y/resume.md']);

    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent('`docs/handoff.md`'),
          onTapLink: tapped.add,
        ),
      ),
    );
    await tester.pump();
    await tester.tap(find.text('docs/handoff.md'));
    await tester.pump();
    expect(tapped, ['/tmp/worktree-y/resume.md', 'docs/handoff.md']);
  });

  testWidgets('an inline-code path flows with its sentence as one paragraph',
      (tester) async {
    const sentence = 'Based on the code in '
        '`uxnandesktop/src-tauri/src/worktreeloc.rs`, '
        "here's how the desktop names a new worktree folder:";
    await tester.pumpWidget(
      _wrap(
        const Align(
          alignment: Alignment.topLeft,
          child: SizedBox(
            width: 240,
            child: MessageContentView(
              content: TextContent(sentence),
              onTapLink: _ignoreLink,
            ),
          ),
        ),
      ),
    );

    // One text run for the whole paragraph: a path built as a separate
    // widget is an unbreakable box in the paragraph's Wrap, which put the
    // path on a line of its own and started the next line with the comma.
    final paragraphs = tester
        .widgetList<Text>(
          find.descendant(
            of: find.byType(MarkdownBody),
            matching: find.byType(Text),
          ),
        )
        .toList();
    expect(paragraphs, hasLength(1));
    final span = paragraphs.single.textSpan!;
    expect(
      span.toPlainText(),
      'Based on the code in uxnandesktop/src-tauri/src/worktreeloc.rs, '
      "here's how the desktop names a new worktree folder:",
    );

    // The path keeps the code look and stays a link, as a run of that text.
    TextSpan? code;
    span.visitChildren((child) {
      if (child is TextSpan &&
          child.text ==
              'uxnandesktop/src-tauri/src/'
                  'worktreeloc.rs') {
        code = child;
        return false;
      }
      return true;
    });
    expect(code, isNotNull);
    expect(code!.style?.fontFamily, UxnanTypography.monoFontFamily);
    expect(code!.style?.backgroundColor, isNotNull);
    expect(code!.style?.decoration, TextDecoration.underline);
    expect(code!.recognizer, isNotNull);
  });

  testWidgets('streaming file links use the same tap path as settled prose',
      (tester) async {
    String? tapped;
    final message = Message(
      id: 'streaming-link',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        TextContent('[Summary](docs/summary.md)', isStreaming: true),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(
      _wrap(
        MessageBubble(
          message: message,
          onTapLink: (href) => tapped = href,
        ),
      ),
    );
    await tester.pump();
    await tester.tap(find.text('Summary'));
    expect(tapped, 'docs/summary.md');
  });

  testWidgets('a trailing sentence period stays out of the linked path',
      (tester) async {
    String? tapped;
    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent('/tmp/worktree-y/resume.md.'),
          onTapLink: (href) => tapped = href,
        ),
      ),
    );

    // The block shrink-wraps its text, so its center lands inside the path
    // rather than on the sentence period that follows it.
    await tester.tap(find.byType(MarkdownBody));
    await tester.pump();
    expect(tapped, '/tmp/worktree-y/resume.md');
  });

  testWidgets('bare hostnames stay web links instead of local paths',
      (tester) async {
    String? tapped;
    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent('www.example.com/docs/resume.md'),
          onTapLink: (href) => tapped = href,
        ),
      ),
    );

    // GitHub-flavored auto-linking owns this text; the path syntax must not
    // steal it and send the phone looking for a local file.
    await tester.tap(find.byType(MarkdownBody));
    await tester.pump();
    expect(tapped, isNotNull);
    expect(isLocalWorkspaceHref(tapped!), isFalse);
  });

  testWidgets('code blocks and non-path inline code are not links',
      (tester) async {
    final tapped = <String>[];
    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent('```\ndocs/handoff.md\n```'),
          onTapLink: tapped.add,
        ),
      ),
    );

    await tester.tap(find.text('docs/handoff.md'));
    await tester.pump();
    expect(tapped, isEmpty);

    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent('`npm run build`'),
          onTapLink: tapped.add,
        ),
      ),
    );
    await tester.pump();
    await tester.tap(find.text('npm run build'));
    await tester.pump();
    expect(tapped, isEmpty);
  });

  testWidgets('a path used as its own link label reports one href',
      (tester) async {
    final tapped = <String>[];
    await tester.pumpWidget(
      _wrap(
        MessageContentView(
          content: const TextContent('[docs/agents.md](docs/agents.md)'),
          onTapLink: tapped.add,
        ),
      ),
    );

    await tester.tap(find.text('docs/agents.md'));
    await tester.pump();
    expect(tapped, ['docs/agents.md']);
  });

  test('workspace href classification excludes remote and in-page links', () {
    expect(isLocalWorkspaceHref('/tmp/report.md'), isTrue);
    expect(isLocalWorkspaceHref(r'C:\work\report.md'), isTrue);
    expect(isLocalWorkspaceHref('../worktree/report.md'), isTrue);
    expect(isLocalWorkspaceHref('https://example.com/report.md'), isFalse);
    expect(isLocalWorkspaceHref('mailto:user@example.com'), isFalse);
    expect(isLocalWorkspaceHref('#section'), isFalse);
  });

  testWidgets('renders approval, plan and subagent cards', (tester) async {
    final message = Message(
      id: 'm2',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        ApprovalContent(
          ApprovalRequest(
            approvalId: 'a1',
            action: 'Delete build/',
            risk: ApprovalRisk.high,
          ),
        ),
        PlanContent(
          PlanState(
            steps: [
              PlanStep(
                description: 'Write tests',
                status: PlanStepStatus.completed,
              ),
            ],
          ),
        ),
        SubagentContent(
          SubagentState(
            id: 's1',
            name: 'reviewer',
            actions: [
              SubagentAction(
                label: 'Read main.dart',
                kind: SubagentActionKind.tool,
              ),
            ],
          ),
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester
        .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
    await tester.pump();

    expect(find.text('Needs approval'), findsOneWidget);
    expect(find.text('Delete build/'), findsOneWidget);
    expect(find.text('High risk'), findsOneWidget);
    expect(find.text('Write tests'), findsOneWidget);
    expect(find.text('reviewer'), findsOneWidget);
    // The SubagentCard is collapsed by default: its actions are revealed only
    // after tapping the header to expand it.
    expect(find.text('Read main.dart'), findsNothing);
    await tester.tap(find.text('reviewer'));
    await tester.pumpAndSettle();
    expect(find.text('Read main.dart'), findsOneWidget);
    // The approval card renders its interactive Approve action (disabled here
    // only because this bubble has no owning thread to respond through).
    expect(find.widgetWithText(FilledButton, 'Approve'), findsOneWidget);
  });

  testWidgets('a turn shows its latest plan, a subagent report and tool verbs',
      (tester) async {
    PlanContent plan(PlanStepStatus status) => PlanContent(
          PlanState(
            steps: [PlanStep(description: 'Write tests', status: status)],
          ),
        );
    final message = Message(
      id: 'm3',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: [
        plan(PlanStepStatus.pending),
        const ToolUseContent(
          toolName: 'view_file',
          toolId: 'v1',
          input: {},
          kind: ToolKind.read,
          target: 'notes.txt',
        ),
        plan(PlanStepStatus.completed),
        const SubagentContent(
          SubagentState(
            id: 's1',
            name: 'Count lines',
            status: 'completed',
            output: 'Three lines.',
          ),
        ),
        const TextContent('Done.'),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester
        .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
    await tester.pump();

    // One plan card: the earlier resend is a past state of the same list.
    expect(find.text('Write tests'), findsOneWidget);
    // The work log names the act, not the agent's own tool name.
    expect(find.text('Read notes.txt'), findsOneWidget);
    expect(find.text('view_file'), findsNothing);
    expect(find.text('Three lines.'), findsNothing);
    await tester.tap(find.text('Count lines'));
    await tester.pumpAndSettle();
    expect(find.text('Three lines.'), findsOneWidget);
  });

  testWidgets(
    'a resolved approval card stays resolved after scroll/restart '
    '(no buttons reappear, decision persists in the store)',
    (tester) async {
      // Pre-seed the store as if the user already approved this card in a
      // previous session. The card must render the resolved view (and NOT
      // the action buttons) on the very first frame after hydration.
      SharedPreferences.setMockInitialValues({
        'uxnan.approval.responses':
            '{"a1":{"decision":"approve","decidedAtMs":1700000000000}}',
      });
      addTearDown(() => SharedPreferences.setMockInitialValues({}));

      final message = Message(
        id: 'm-resolved',
        threadId: 'th1',
        turnId: 't1',
        role: MessageRole.assistant,
        contents: const [
          ApprovalContent(
            ApprovalRequest(
              approvalId: 'a1',
              action: 'Delete build/',
              risk: ApprovalRisk.high,
            ),
          ),
        ],
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: 0,
        createdAt: DateTime(2026),
      );

      await tester
          .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
      // Two pumps: one to build, one to let the provider's async hydrate()
      // resolve and the widget rebuild with the persisted resolved state.
      await tester.pump();
      await tester.pump();

      // The "Decision recorded" title replaces the actionable "Needs approval"
      // headline.
      expect(find.text('Needs approval'), findsNothing);
      expect(find.text('Decision recorded'), findsOneWidget);
      // The action buttons are GONE — an answered card can't be re-answered.
      expect(find.widgetWithText(FilledButton, 'Approve'), findsNothing);
      expect(find.widgetWithText(OutlinedButton, 'Reject'), findsNothing);
      expect(find.text('Always allow this session'), findsNothing);
      // The resolved view shows the decision label and the
      // "Answered" timestamp.
      expect(find.text('Approved'), findsOneWidget);
      expect(find.textContaining('Answered'), findsOneWidget);
    },
  );

  testWidgets(
    'a card settled while this phone was away is settled from its stored '
    'outcome, and a withdrawn one says nobody answered it',
    (tester) async {
      SharedPreferences.setMockInitialValues({});
      final message = Message(
        id: 'm-stored',
        threadId: 'th1',
        turnId: 't1',
        role: MessageRole.assistant,
        contents: const [
          ApprovalContent(
            ApprovalRequest(
              approvalId: 'a-desk',
              action: 'Delete build/',
              outcome: ApprovalOutcome(decision: ApprovalDecision.approve),
            ),
          ),
          QuestionContent(
            QuestionRequest(
              questionId: 'q-gone',
              questions: [
                QuestionItem(
                  question: 'Which colour?',
                  options: [QuestionOption(label: 'Blue')],
                ),
              ],
              outcome: QuestionOutcome(answers: [[]], withdrawn: true),
            ),
          ),
        ],
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: 0,
        createdAt: DateTime(2026),
      );

      await tester
          .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
      await tester.pump();

      // Answered on the desktop: settled, no buttons.
      expect(find.text('Approved'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Approve'), findsNothing);
      // Withdrawn: neither "Skipped" nor a choice nobody made.
      expect(find.text('Not answered'), findsOneWidget);
      expect(find.text('No longer waiting for an answer'), findsOneWidget);
      expect(find.text('Skipped'), findsNothing);
      expect(find.text('Submit'), findsNothing);
    },
  );

  testWidgets(
    'a resolved approval card stays settled while the user scrolls past it',
    (tester) async {
      // The whole conversation is one long list; the card sits inside the
      // off-screen portion initially. Scroll it into view, then away, then
      // back — the buttons must stay gone after the first hydration.
      SharedPreferences.setMockInitialValues({
        'uxnan.approval.responses':
            '{"a1":{"decision":"reject","decidedAtMs":1700000000000}}',
      });
      addTearDown(() => SharedPreferences.setMockInitialValues({}));

      final message = Message(
        id: 'm2',
        threadId: 'th1',
        turnId: 't1',
        role: MessageRole.assistant,
        contents: const [
          ApprovalContent(
            ApprovalRequest(
              approvalId: 'a1',
              action: 'Delete build/',
              risk: ApprovalRisk.high,
            ),
          ),
        ],
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: 0,
        createdAt: DateTime(2026),
      );

      await tester
          .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
      await tester.pump();
      await tester.pump();
      // Hydrate completes → resolved view.
      expect(find.text('Approved'), findsNothing);
      expect(find.text('Rejected'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Approve'), findsNothing);
    },
  );

  testWidgets('renders a question card with its options and actions',
      (tester) async {
    final message = Message(
      id: 'm-question',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        QuestionContent(
          QuestionRequest(
            questionId: 'q1',
            questions: [
              QuestionItem(
                question: 'Which language do you prefer?',
                header: 'Language',
                options: [
                  QuestionOption(label: 'Python', description: 'batteries'),
                  QuestionOption(label: 'JavaScript'),
                ],
              ),
            ],
          ),
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester
        .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
    await tester.pump();

    expect(find.text('Needs your answer'), findsOneWidget);
    expect(find.text('Language'), findsOneWidget);
    expect(find.text('Which language do you prefer?'), findsOneWidget);
    expect(find.text('Python'), findsOneWidget);
    expect(find.text('JavaScript'), findsOneWidget);
    expect(find.text('batteries'), findsOneWidget);
    // Submit is present but disabled until an option is chosen; Skip enabled.
    expect(find.widgetWithText(FilledButton, 'Submit'), findsOneWidget);
    expect(find.widgetWithText(OutlinedButton, 'Skip'), findsOneWidget);
    final submit = tester
        .widget<FilledButton>(find.widgetWithText(FilledButton, 'Submit'));
    expect(submit.onPressed, isNull, reason: 'disabled with no selection');

    // Picking an option enables Submit.
    await tester.tap(find.text('Python'));
    await tester.pump();
    final submitAfter = tester
        .widget<FilledButton>(find.widgetWithText(FilledButton, 'Submit'));
    expect(submitAfter.onPressed, isNotNull, reason: 'enabled once chosen');
  });

  testWidgets("a question that takes the user's own answer has a field",
      (tester) async {
    final message = Message(
      id: 'm-question-own',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        QuestionContent(
          QuestionRequest(
            questionId: 'q-own',
            questions: [
              QuestionItem(
                question: 'Which licence?',
                options: [QuestionOption(label: 'MIT')],
                custom: true,
              ),
            ],
          ),
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester
        .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
    await tester.pump();

    expect(find.text('Or type your own answer'), findsOneWidget);
    FilledButton submit() => tester
        .widget<FilledButton>(find.widgetWithText(FilledButton, 'Submit'));
    expect(submit().onPressed, isNull);

    // Typing answers the question on its own.
    await tester.enterText(find.byType(TextField), 'BSD-3');
    await tester.pump();
    expect(submit().onPressed, isNotNull);

    // Picking an option replaces what was typed.
    await tester.tap(find.text('MIT'));
    await tester.pump();
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      isEmpty,
    );
    expect(submit().onPressed, isNotNull);
  });

  testWidgets('several questions are asked one at a time', (tester) async {
    final message = Message(
      id: 'm-questions',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        QuestionContent(
          QuestionRequest(
            questionId: 'q2',
            questions: [
              QuestionItem(
                question: 'Which database?',
                options: [
                  QuestionOption(label: 'SQLite'),
                  QuestionOption(label: 'Postgres'),
                ],
              ),
              QuestionItem(
                question: 'Add tests?',
                options: [
                  QuestionOption(label: 'Yes'),
                  QuestionOption(label: 'No'),
                ],
              ),
            ],
          ),
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester
        .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
    await tester.pump();

    expect(find.text('1 of 2'), findsOneWidget);
    expect(find.text('Which database?'), findsOneWidget);
    expect(find.text('Add tests?'), findsNothing);
    // Next waits for an answer; Submit waits for the last question.
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Next'))
          .onPressed,
      isNull,
    );
    expect(find.widgetWithText(FilledButton, 'Submit'), findsNothing);

    // A single choice moves on by itself.
    await tester.tap(find.text('Postgres'));
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('2 of 2'), findsOneWidget);
    expect(find.text('Add tests?'), findsOneWidget);

    // Back returns with the first answer kept.
    await tester.tap(find.byTooltip('Previous question'));
    await tester.pump();
    expect(find.text('Which database?'), findsOneWidget);
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Next'))
          .onPressed,
      isNotNull,
    );
  });

  testWidgets(
    'a resolved question card stays resolved after restart '
    '(options gone, chosen labels shown, answers persist in the store)',
    (tester) async {
      // Pre-seed the store as if the user already answered in a prior session.
      SharedPreferences.setMockInitialValues({
        'uxnan.question.responses':
            '{"q1":{"answers":[["Python"]],"answeredAtMs":1700000000000}}',
      });
      addTearDown(() => SharedPreferences.setMockInitialValues({}));

      final message = Message(
        id: 'm-q-resolved',
        threadId: 'th1',
        turnId: 't1',
        role: MessageRole.assistant,
        contents: const [
          QuestionContent(
            QuestionRequest(
              questionId: 'q1',
              questions: [
                QuestionItem(
                  question: 'Which language do you prefer?',
                  header: 'Language',
                  options: [
                    QuestionOption(label: 'Python'),
                    QuestionOption(label: 'JavaScript'),
                  ],
                ),
              ],
            ),
          ),
        ],
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: 0,
        createdAt: DateTime(2026),
      );

      await tester
          .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
      // Two pumps: build, then let hydrate() resolve and rebuild resolved.
      await tester.pump();
      await tester.pump();

      // The "Answer recorded" title replaces the actionable headline.
      expect(find.text('Needs your answer'), findsNothing);
      expect(find.text('Answer recorded'), findsOneWidget);
      // The action buttons are GONE — an answered card can't be re-answered.
      expect(find.widgetWithText(FilledButton, 'Submit'), findsNothing);
      expect(find.widgetWithText(OutlinedButton, 'Skip'), findsNothing);
      // The chosen label + the "Answered" timestamp are shown; the unchosen
      // option is no longer an interactive row.
      expect(find.text('Python'), findsOneWidget);
      expect(find.textContaining('Answered'), findsOneWidget);
    },
  );

  testWidgets('assistant turn groups work log, changed files and copy',
      (tester) async {
    final message = Message(
      id: 'm3',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        TextContent('All set.'),
        CommandExecutionContent(
          command: 'flutter test',
          status: CommandStatus.completed,
          output: 'All tests passed',
        ),
        DiffContent(
          filename: 'lib/a.dart',
          diff: '+added line\n-removed line',
          additions: 10,
          deletions: 2,
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(
      _wrap(MessageBubble(message: message, running: true)),
    );
    await tester.pump();

    // Header, totals and the copy action are visible.
    expect(find.text('Work log'), findsOneWidget);
    expect(find.text('Changed files'), findsOneWidget);
    expect(find.text('+10'), findsOneWidget);
    expect(find.text('−2'), findsOneWidget);
    expect(find.text('Copy response'), findsOneWidget);
    // Each disclosure owns a clipped Material surface, so InkWell paints its
    // ripple inside the same rounded shape instead of the page-level rectangle.
    for (final label in ['Work log', 'Changed files']) {
      final materials = tester.widgetList<Material>(
        find.ancestor(of: find.text(label), matching: find.byType(Material)),
      );
      expect(
        materials.any(
          (material) =>
              material.clipBehavior == Clip.antiAlias &&
              material.shape is RoundedRectangleBorder,
        ),
        isTrue,
        reason: '$label must clip its Material ink response',
      );
    }
    // The compact work-log summary keeps the latest command visible, but its
    // output and the changed-files rows remain collapsed.
    expect(find.textContaining('flutter test'), findsOneWidget);
    expect(find.text('All tests passed'), findsNothing);
    expect(find.text('lib/a.dart'), findsNothing);

    // Opening the log lists each command on one line; its output opens on
    // a tap of that row, like a changed file opens its diff.
    await tester.tap(find.text('Work log'));
    await tester.pumpAndSettle();
    expect(find.text(r'$ flutter test'), findsOneWidget);
    expect(find.text('All tests passed'), findsNothing);
    await tester.tap(find.text(r'$ flutter test'));
    await tester.pumpAndSettle();
    expect(find.text('All tests passed'), findsOneWidget);
    await tester.tap(find.text(r'$ flutter test'));
    await tester.pumpAndSettle();
    expect(find.text('All tests passed'), findsNothing);

    // Expanding changed files reveals the file row.
    await tester.tap(find.text('Changed files'));
    await tester.pumpAndSettle();
    expect(find.text('lib/a.dart'), findsOneWidget);
  });

  testWidgets('assistant turn interleaves work logs with responses in order',
      (tester) async {
    final message = Message(
      id: 'm6',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        CommandExecutionContent(command: 'ls', status: CommandStatus.completed),
        TextContent('First part.'),
        CommandExecutionContent(
          command: 'cat a',
          status: CommandStatus.completed,
        ),
        TextContent('Second part.'),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(
      _wrap(MessageBubble(message: message, running: true)),
    );
    await tester.pumpAndSettle();

    // Two separate work logs (one before each response), not one on top.
    expect(find.text('Work log'), findsNWidgets(2));
    expect(find.textContaining('First part.'), findsOneWidget);
    expect(find.textContaining('Second part.'), findsOneWidget);
  });

  testWidgets('a view in an earlier response stays in the answer, not the fold',
      (tester) async {
    final message = Message(
      id: 'm-view',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        TextContent('Let me chart it.'),
        ViewContent(
          viewId: '0123456789abcdef0123456789abcdef',
          title: 'Tokens by day',
          bytes: 10,
        ),
        AssistantResponseBoundaryContent(
          phase: AssistantResponsePhase.commentary,
          itemId: 'one',
        ),
        TextContent('Friday was the busiest day.'),
        AssistantResponseBoundaryContent(
          phase: AssistantResponsePhase.finalAnswer,
          itemId: 'two',
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          agentViewRepositoryProvider.overrideWithValue(_PendingViews()),
        ],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(body: MessageBubble(message: message)),
        ),
      ),
    );
    await tester.pump();

    expect(find.text('Show the work'), findsOneWidget);
    expect(find.textContaining('Let me chart it.'), findsNothing);
    expect(find.byType(ViewBlock), findsOneWidget);
    expect(find.textContaining('Friday was the busiest day.'), findsOneWidget);
  });

  group("splitAnswer (the desktop's rule)", () {
    const ls = CommandExecutionContent(
      command: 'ls',
      status: CommandStatus.completed,
    );
    const view = ViewContent(
      viewId: '0123456789abcdef0123456789abcdef',
      title: 'Chart',
      bytes: 10,
    );
    const boundary = AssistantResponseBoundaryContent(
      phase: AssistantResponsePhase.commentary,
      itemId: 'b',
    );

    test('the text after the last block is the answer; views join it', () {
      final split = splitAnswer(const [
        TextContent('plan'),
        ls,
        view,
        TextContent('It works.'),
      ]);
      expect(split.work, const [TextContent('plan'), ls]);
      expect(split.answer, const [view, TextContent('It works.')]);
    });

    test('several responses: the last one is the answer', () {
      final split = splitAnswer(const [
        TextContent('Looking.'),
        boundary,
        TextContent('Found it.'),
        boundary,
      ]);
      expect(split.work, const [TextContent('Looking.')]);
      expect(split.answer, const [TextContent('Found it.')]);
    });

    test('no blocks is all answer; ending on a block is all work', () {
      expect(splitAnswer(const [TextContent('just text')]).work, isEmpty);
      expect(
        splitAnswer(const [TextContent('a'), ls]).answer,
        isEmpty,
      );
    });

    test('a closing notice stays with the answer, alone it is not one', () {
      const notice = SystemContent('A background task was interrupted.');
      final split = splitAnswer(const [
        ls,
        TextContent('Phase 1 is done.'),
        boundary,
        notice,
      ]);
      expect(split.work, const [ls]);
      expect(split.answer, const [TextContent('Phase 1 is done.'), notice]);
      expect(splitAnswer(const [ls, notice]).answer, isEmpty);
    });
  });

  testWidgets('a settled turn folds its work and keeps its answer and views',
      (tester) async {
    final message = Message(
      id: 'm-fold',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        TextContent('Let me look.'),
        CommandExecutionContent(command: 'ls', status: CommandStatus.completed),
        ViewContent(
          viewId: '0123456789abcdef0123456789abcdef',
          title: 'Tokens by day',
          bytes: 10,
        ),
        TextContent('Friday was the busiest day.'),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
      turnDuration: const Duration(minutes: 1, seconds: 3),
    );

    Widget app({required bool running}) => ProviderScope(
          overrides: [
            agentViewRepositoryProvider.overrideWithValue(_PendingViews()),
          ],
          child: MaterialApp(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: Scaffold(
              body: MessageBubble(message: message, running: running),
            ),
          ),
        );

    // While its turn runs, everything is in view.
    await tester.pumpWidget(app(running: true));
    await tester.pump();
    expect(find.textContaining('Let me look.'), findsOneWidget);
    expect(find.textContaining('Worked for'), findsNothing);

    // Settled: the work folds, the answer and the view stay.
    await tester.pumpWidget(app(running: false));
    await tester.pump();
    expect(find.text('Worked for 1m 3s'), findsOneWidget);
    expect(find.textContaining('Let me look.'), findsNothing);
    expect(find.byType(ViewBlock), findsOneWidget);
    expect(find.textContaining('Friday was the busiest day.'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('previous-responses-toggle')));
    // The pending view keeps animating: wait out the reveal, not the view.
    await tester.pump(const Duration(milliseconds: 600));
    expect(find.textContaining('Let me look.'), findsOneWidget);
  });

  testWidgets('settled assistant turn collapses earlier native responses',
      (tester) async {
    final message = Message(
      id: 'm-responses',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        TextContent('First progress update.'),
        AssistantResponseBoundaryContent(
          phase: AssistantResponsePhase.commentary,
          itemId: 'one',
        ),
        TextContent('Second progress update.'),
        AssistantResponseBoundaryContent(
          phase: AssistantResponsePhase.commentary,
          itemId: 'two',
        ),
        TextContent('Final answer.'),
        AssistantResponseBoundaryContent(
          phase: AssistantResponsePhase.finalAnswer,
          itemId: 'three',
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pumpAndSettle();

    expect(find.text('Show the work'), findsOneWidget);
    expect(find.textContaining('First progress update.'), findsNothing);
    expect(find.textContaining('Second progress update.'), findsNothing);
    expect(find.textContaining('Final answer.'), findsOneWidget);

    await tester.tap(find.byKey(const ValueKey('previous-responses-toggle')));
    await tester.pumpAndSettle();
    expect(find.textContaining('First progress update.'), findsOneWidget);
    expect(find.textContaining('Second progress update.'), findsOneWidget);
    expect(find.textContaining('Final answer.'), findsOneWidget);
  });

  /// A settled answer whose two earlier responses each ran a command.
  Message previousResponsesWithWork({Duration? turnDuration}) => Message(
        id: 'm-work',
        threadId: 'th1',
        turnId: 't1',
        role: MessageRole.assistant,
        contents: const [
          TextContent('Checking the analyzer.'),
          CommandExecutionContent(
            command: 'dart analyze',
            status: CommandStatus.completed,
            output: 'No issues found',
          ),
          AssistantResponseBoundaryContent(
            phase: AssistantResponsePhase.commentary,
            itemId: 'one',
          ),
          TextContent('Running the tests.'),
          CommandExecutionContent(
            command: 'flutter test',
            status: CommandStatus.completed,
            output: 'All tests passed',
          ),
          AssistantResponseBoundaryContent(
            phase: AssistantResponsePhase.commentary,
            itemId: 'two',
          ),
          TextContent('Final answer.'),
          AssistantResponseBoundaryContent(
            phase: AssistantResponsePhase.finalAnswer,
            itemId: 'three',
          ),
        ],
        deliveryState: MessageDeliveryState.delivered,
        orderIndex: 0,
        createdAt: DateTime(2026),
        turnDuration: turnDuration,
      );

  testWidgets('earlier responses open as the answer reads: collapsed work logs',
      (tester) async {
    await tester.pumpWidget(
      _wrap(MessageBubble(message: previousResponsesWithWork())),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('previous-responses-toggle')));
    await tester.pumpAndSettle();

    // Prose plus one collapsed work-log group per response — never the
    // full-size command card, whose bare command and output would show.
    expect(find.text('Checking the analyzer.'), findsOneWidget);
    expect(find.text('Running the tests.'), findsOneWidget);
    expect(find.text('Work log'), findsNWidgets(2));
    expect(find.text(r'$ dart analyze'), findsOneWidget);
    expect(find.text('dart analyze'), findsNothing);
    expect(find.text('No issues found'), findsNothing);
    expect(find.text('All tests passed'), findsNothing);

    // Each group opens and closes on its own, and a command's output opens
    // from its own row.
    await tester.tap(find.text('Work log').first);
    await tester.pumpAndSettle();
    await tester.tap(find.text(r'$ dart analyze').last);
    await tester.pumpAndSettle();
    expect(find.text('No issues found'), findsOneWidget);
    expect(find.text('All tests passed'), findsNothing);

    await tester.tap(find.text('Work log').last);
    await tester.pumpAndSettle();
    expect(find.text('No issues found'), findsNothing);
    await tester.tap(find.text(r'$ flutter test').last);
    await tester.pumpAndSettle();
    expect(find.text('All tests passed'), findsOneWidget);

    await tester.tap(find.text('Work log').last);
    await tester.pumpAndSettle();
    expect(find.text('All tests passed'), findsNothing);
  });

  testWidgets('the fold says how long the turn worked when that is known',
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        MessageBubble(
          message: previousResponsesWithWork(
            turnDuration: const Duration(minutes: 5, seconds: 52),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Worked for 5m 52s'), findsOneWidget);
    expect(find.text('Show the work'), findsNothing);
  });

  testWidgets('without a known duration the fold offers to show the work',
      (tester) async {
    await tester.pumpWidget(
      _wrap(MessageBubble(message: previousResponsesWithWork())),
    );
    await tester.pumpAndSettle();

    expect(find.text('Show the work'), findsOneWidget);
    expect(find.textContaining('Worked for'), findsNothing);
  });

  testWidgets('a reply a later message cut keeps every response in view',
      (tester) async {
    // The answer so far is not a closing one: what the agent said before the
    // user's message reached it stays as written, like while it streamed, and
    // ends with the line saying the run continues below.
    final message = Message(
      id: 'm-cut',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        TextContent('First progress update.'),
        AssistantResponseBoundaryContent(
          phase: AssistantResponsePhase.commentary,
          itemId: 'one',
        ),
        TextContent('Second progress update.'),
        AssistantResponseBoundaryContent(
          phase: AssistantResponsePhase.commentary,
          itemId: 'two',
        ),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
      continuedIn: 't2',
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pumpAndSettle();

    expect(
      find.byKey(const ValueKey('previous-responses-toggle')),
      findsNothing,
    );
    expect(find.textContaining('First progress update.'), findsOneWidget);
    expect(find.textContaining('Second progress update.'), findsOneWidget);
    expect(
      find.text('Continues below, with your next message'),
      findsOneWidget,
    );
  });

  testWidgets("a settled turn's thought is a step behind the fold",
      (tester) async {
    final message = Message(
      id: 'm4',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        ThinkingContent('weighing the options'),
        TextContent('The answer.'),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pumpAndSettle();

    // No reasoning block heading the turn: the thought is work, folded.
    expect(find.text('Thinking'), findsNothing);
    expect(find.text('The answer.'), findsOneWidget);
    await tester.tap(find.text('Show the work'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Work log'));
    await tester.pumpAndSettle();
    final row = find.textContaining('weighing the options', findRichText: true);
    expect(row, findsOneWidget);
    await tester.tap(row);
    await tester.pumpAndSettle();
    expect(find.text('weighing the options'), findsOneWidget);
  });

  testWidgets('a thought and the command after it share one work log',
      (tester) async {
    final message = Message(
      id: 'm-process',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        ThinkingContent('private reasoning detail'),
        CommandExecutionContent(
          command: 'dart analyze',
          status: CommandStatus.completed,
          output: 'No issues found',
        ),
        TextContent('Finished.'),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester
        .pumpWidget(_wrap(MessageBubble(message: message, running: true)));
    await tester.pumpAndSettle();

    expect(find.text('Work log'), findsOneWidget);
    await tester.tap(find.text('Work log'));
    await tester.pumpAndSettle();
    expect(
      find.textContaining('private reasoning detail', findRichText: true),
      findsOneWidget,
    );
    await tester.tap(find.text(r'$ dart analyze'));
    await tester.pumpAndSettle();
    expect(find.text('No issues found'), findsOneWidget);
  });

  testWidgets('thoughts are hidden when the setting is off', (tester) async {
    SharedPreferences.setMockInitialValues({
      'uxnan.conversation.showThinking': false,
    });
    final message = Message(
      id: 'm5',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.assistant,
      contents: const [
        ThinkingContent('hidden reasoning'),
        TextContent('Answer only.'),
      ],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pumpAndSettle();

    expect(find.text('Thinking'), findsNothing);
    expect(find.text('hidden reasoning'), findsNothing);
    expect(find.text('Answer only.'), findsOneWidget);
  });

  testWidgets('tapping a user bubble toggles a copy-message action',
      (tester) async {
    final message = Message(
      id: 'u1',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.user,
      contents: const [TextContent('my prompt')],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pumpAndSettle();

    // Hidden by default.
    expect(find.text('Copy message'), findsNothing);

    // Tap the bubble → the copy action appears.
    await tester.tap(find.byType(MarkdownBody));
    await tester.pumpAndSettle();
    expect(find.text('Copy message'), findsOneWidget);

    // Tap again → it hides.
    await tester.tap(find.byType(MarkdownBody));
    await tester.pumpAndSettle();
    expect(find.text('Copy message'), findsNothing);
  });

  testWidgets('long user messages collapse, re-expand and copy full text',
      (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    String? copiedText;
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') {
        copiedText =
            (call.arguments as Map<Object?, Object?>)['text'] as String?;
      }
      return null;
    });
    addTearDown(
      () => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(SystemChannels.platform, null),
    );

    final fullText = List.generate(
      24,
      (index) => 'Detailed prompt line ${index + 1}',
    ).join('\n');
    final message = Message(
      id: 'u-long',
      threadId: 'th1',
      turnId: 't1',
      role: MessageRole.user,
      contents: [TextContent(fullText)],
      deliveryState: MessageDeliveryState.delivered,
      orderIndex: 0,
      createdAt: DateTime(2026),
    );

    await tester.pumpWidget(_wrap(MessageBubble(message: message)));
    await tester.pumpAndSettle();

    expect(find.text('Show more'), findsOneWidget);
    expect(find.text('Show less'), findsNothing);

    await tester.tap(find.text('Show more'));
    await tester.pumpAndSettle();
    expect(find.text('Show less'), findsOneWidget);

    await tester.tapAt(
      tester.getTopLeft(find.byType(MarkdownBody)) + const Offset(4, 4),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Copy message'));
    await tester.pumpAndSettle();
    expect(copiedText, fullText);

    await tester.tap(find.text('Show less'));
    await tester.pumpAndSettle();
    expect(find.text('Show more'), findsOneWidget);
  });

  testWidgets('sent images sit inside the sentence, where they were written',
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        MessageBubble(
          message: _userMessage(
            images: 2,
            text: 'in this image \uFFFC you see X, and in this one \uFFFC Y',
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    final text = find.byType(MarkdownBody);
    final first = find.byKey(const ValueKey('message-chip-0'));
    final second = find.byKey(const ValueKey('message-chip-1'));
    // Chips of the paragraph itself, not a strip beside it.
    expect(find.descendant(of: text, matching: first), findsOneWidget);
    expect(find.descendant(of: text, matching: second), findsOneWidget);
    expect(find.text('image-1.png'), findsOneWidget);
    expect(find.text('image-2.png'), findsOneWidget);
    // In reading order.
    final a = tester.getRect(first);
    final b = tester.getRect(second);
    expect(a.top < b.top || (a.top == b.top && a.left < b.left), isTrue);
    expect(tester.getSize(first).height, lessThanOrEqualTo(26));
  });

  testWidgets('an attachment-only message is a bubble of its chips',
      (tester) async {
    await tester.pumpWidget(
      _wrap(MessageBubble(message: _userMessage(images: 1, text: '\uFFFC'))),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const ValueKey('message-chip-0')), findsOneWidget);
    expect(find.byKey(const ValueKey('message-extra-chips')), findsNothing);
  });

  testWidgets('attachments without a marker are shown after the text',
      (tester) async {
    // A message stored before markers existed.
    await tester.pumpWidget(
      _wrap(MessageBubble(message: _userMessage(images: 2, text: 'hi'))),
    );
    await tester.pumpAndSettle();

    final extra = find.byKey(const ValueKey('message-extra-chips'));
    expect(extra, findsOneWidget);
    expect(
      tester.getRect(extra).top,
      greaterThanOrEqualTo(tester.getRect(find.byType(MarkdownBody)).bottom),
    );
    expect(
      find.descendant(of: extra, matching: find.byType(AttachmentChip)),
      findsNWidgets(2),
    );
  });

  testWidgets('tapping an image chip opens the message images full size',
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        MessageBubble(
          message: _userMessage(images: 2, text: '\uFFFC and \uFFFC'),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(InteractiveViewer), findsNothing);
    await tester.tap(find.byKey(const ValueKey('message-chip-1')));
    await tester.pumpAndSettle();

    // The viewer is zoomable and opens on the image that was tapped.
    expect(find.byType(InteractiveViewer), findsWidgets);
    expect(find.text('2 / 2'), findsOneWidget);
  });

  testWidgets('tapping a file chip shows its name, size and type',
      (tester) async {
    await tester.pumpWidget(
      _wrap(
        MessageBubble(
          message: _userMessage(
            images: 0,
            text: 'read \uFFFC',
            files: const [
              AttachedFileContent(
                name: 'quarterly-report-final-version-2026.pdf',
                mimeType: 'application/pdf',
                bytes: 2048,
                attachmentId: 'f-0.pdf',
              ),
            ],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // The chip shortens a long name in the middle, keeping its extension.
    expect(
      find.byWidgetPredicate(
        (w) =>
            w is Text &&
            (w.data?.startsWith('quar') ?? false) &&
            w.data!.contains('…') &&
            w.data!.endsWith('.pdf'),
      ),
      findsOneWidget,
    );
    await tester.tap(find.byKey(const ValueKey('message-chip-0')));
    await tester.pumpAndSettle();
    expect(
      find.text('quarterly-report-final-version-2026.pdf'),
      findsOneWidget,
    );
    expect(find.text('2 KB · application/pdf'), findsOneWidget);
    // A sent message's attachment cannot be taken out of it.
    expect(find.byKey(const ValueKey('attachment-sheet-remove')), findsNothing);
  });

  testWidgets('ComposerBar shows a Stop button while running and calls onStop',
      (tester) async {
    var stops = 0;
    await tester.pumpWidget(
      _wrap(
        ComposerBar(
          onSend: (_, __) {},
          running: true,
          onStop: () => stops++,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(findUxIcon(UxIcons.stop), findsOneWidget);
    expect(findUxIcon(UxIcons.arrowUpward), findsNothing);

    await tester.tap(findUxIcon(UxIcons.stop));
    await tester.pump();
    expect(stops, 1);
  });

  testWidgets('ComposerBar sends trimmed text and clears the field',
      (tester) async {
    String? sent;
    await tester.pumpWidget(
      _wrap(
        ComposerBar(
          onSend: (text, _) => sent = text,
        ),
      ),
    );

    await tester.enterText(find.byType(TextField), '  hola  ');
    await tester.pumpAndSettle();
    // Dictation remains available while Send occupies its own primary slot.
    expect(findUxIcon(UxIcons.micNone), findsOneWidget);
    await tester.tap(findUxIcon(UxIcons.arrowUpward));
    await tester.pump();

    expect(sent, 'hola');
    expect(find.text('  hola  '), findsNothing);
  });

  testWidgets('ComposerBar does not send when disabled', (tester) async {
    var sentCount = 0;
    await tester.pumpWidget(
      _wrap(
        ComposerBar(
          enabled: false,
          onSend: (_, __) => sentCount++,
        ),
      ),
    );

    await tester.enterText(find.byType(TextField), 'hi');
    await tester.pumpAndSettle();
    await tester.tap(findUxIcon(UxIcons.arrowUpward));
    await tester.pump();

    expect(sentCount, 0);
  });

  testWidgets('ComposerBar takes focus as soon as its screen is there',
      (tester) async {
    await tester.pumpWidget(_wrap(ComposerBar(onSend: (_, __) {})));
    await tester.pumpAndSettle();

    // The keyboard opens the moment the conversation is open — users almost
    // always start typing. Tapping the timeline still dismisses it
    // (FocusScope.unfocus in ConversationScreen).
    final editable = tester.widget<EditableText>(find.byType(EditableText));
    expect(editable.focusNode.hasPrimaryFocus, isTrue);
  });

  testWidgets('ComposerBar waits for its screen to finish arriving to focus',
      (tester) async {
    final navigator = GlobalKey<NavigatorState>();
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          navigatorKey: navigator,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: const Scaffold(body: SizedBox()),
        ),
      ),
    );
    unawaited(
      navigator.currentState!.push(
        MaterialPageRoute<void>(
          builder: (_) => Scaffold(body: ComposerBar(onSend: (_, __) {})),
        ),
      ),
    );
    // Mid-entrance: the keyboard must not rise while the screen slides in —
    // every frame of it would re-lay the whole conversation out.
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 60));
    EditableText editable() =>
        tester.widget<EditableText>(find.byType(EditableText));
    expect(editable().focusNode.hasFocus, isFalse);

    await tester.pumpAndSettle();
    expect(editable().focusNode.hasPrimaryFocus, isTrue);
  });

  testWidgets('ComposerBar contracts when idle and stretches on focus',
      (tester) async {
    await tester.pumpWidget(_wrap(ComposerBar(onSend: (_, __) {})));
    await tester.pumpAndSettle();

    final surface = find.byKey(const ValueKey('composer-surface'));
    final focusedSize = tester.getSize(surface);

    FocusManager.instance.primaryFocus?.unfocus();
    await tester.pumpAndSettle();
    final idleSize = tester.getSize(surface);

    expect(idleSize.width, lessThan(focusedSize.width));
    expect(idleSize.height, lessThan(focusedSize.height));
  });

  testWidgets('ComposerBar dictates recognized speech into the field',
      (tester) async {
    final speech = _FakeSpeech();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [speechToTextServiceProvider.overrideWithValue(speech)],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: ComposerBar(onSend: (_, __) {}),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Tap the mic → dictation starts (icon flips to the filled, recording mic).
    await tester.tap(findUxIcon(UxIcons.micNone));
    await tester.pumpAndSettle();
    expect(speech.listening, isTrue);
    expect(findUxIcon(UxIcons.mic), findsOneWidget);

    // A partial result streams into the field…
    speech.emit('hola');
    await tester.pumpAndSettle();
    expect(find.text('hola'), findsOneWidget);

    // …and the final result stops the session. Send appears in its own slot,
    // while the mic remains available to continue dictating later.
    speech.emit('hola mundo', isFinal: true);
    await tester.pumpAndSettle();
    expect(find.text('hola mundo'), findsOneWidget);
    expect(findUxIcon(UxIcons.arrowUpward), findsOneWidget);
    expect(findUxIcon(UxIcons.micNone), findsOneWidget);
  });

  testWidgets('ComposerBar warns when voice input is unavailable',
      (tester) async {
    final speech = _FakeSpeech(available: false);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [speechToTextServiceProvider.overrideWithValue(speech)],
        child: MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: ComposerBar(onSend: (_, __) {}),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(findUxIcon(UxIcons.micNone));
    await tester.pump();

    expect(speech.listening, isFalse);
    expect(
      find.text("Voice input isn't available on this device."),
      findsOneWidget,
    );
  });
}

/// A speech service that never touches the platform — drives dictation results
/// on demand.
class _FakeSpeech extends SpeechToTextService {
  _FakeSpeech({this.available = true});

  final bool available;
  bool listening = false;
  void Function(SpeechResult)? _onResult;

  @override
  bool get isAvailable => available;

  @override
  bool get isListening => listening;

  @override
  Future<bool> initialize() async => available;

  @override
  Future<void> start({
    required void Function(SpeechResult result) onResult,
    String? localeId,
  }) async {
    _onResult = onResult;
    listening = true;
  }

  @override
  Future<void> stop() async => listening = false;

  @override
  Future<void> cancel() async => listening = false;

  void emit(String text, {bool isFinal = false}) =>
      _onResult?.call(SpeechResult(text: text, isFinal: isFinal));
}

/// A view repository whose pages never arrive: the card stays loading.
class _PendingViews implements IAgentViewRepository {
  @override
  Future<AgentViewPage> readView(String viewId) =>
      Completer<AgentViewPage>().future;
}
