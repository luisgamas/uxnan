import 'dart:async';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:uxnan/domain/value_objects/prompt_template.dart';
import 'package:uxnan/l10n/app_localizations.dart';
import 'package:uxnan/presentation/providers/application_providers.dart';
import 'package:uxnan/presentation/router/app_router.dart';
import 'package:uxnan/presentation/screens/conversation/composer/composer_bar.dart';
import 'package:uxnan/presentation/screens/shell/app_shell.dart';
import 'package:uxnan/presentation/screens/shell/app_shell_screen.dart';
import 'package:uxnan/presentation/screens/shell/nav_drawer.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/spacing.dart';

/// Tablets and foldables: the split that follows a fold, dialogs that open on
/// the side of what opened them, and a window that changes size — a foldable
/// folded or unfolded, a tablet rotated, a window resized — without losing
/// what was on screen.
///
/// A 7.6" book-style foldable opened in landscape is 841 × 701 dp with its
/// fold at 420 dp: an EXPANDED window, so it carries the permanent drawer, and
/// a 320 dp drawer would put the fold 100 dp into the conversation.
void main() {
  const bookWindow = Size(841, 701);
  const bookFold = DisplayFeature(
    bounds: Rect.fromLTRB(420, 0, 420, 701),
    type: DisplayFeatureType.fold,
    state: DisplayFeatureState.postureHalfOpened,
  );
  const flatFold = DisplayFeature(
    bounds: Rect.fromLTRB(420, 0, 420, 701),
    type: DisplayFeatureType.fold,
    state: DisplayFeatureState.postureFlat,
  );
  const paneKey = Key('pane');
  const detailKey = Key('detail');

  void window(
    WidgetTester tester,
    Size size, {
    List<DisplayFeature> features = const [],
  }) {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    tester.view.displayFeatures = features;
    addTearDown(tester.view.reset);
  }

  group('TwoPaneScaffold on a folded window', () {
    Widget scaffold() => const MaterialApp(
          home: TwoPaneScaffold(
            pane: _Probe(key: paneKey),
            detail: _Probe(key: detailKey),
          ),
        );

    testWidgets('book posture: the drawer ends at the fold', (tester) async {
      window(tester, bookWindow, features: [bookFold]);
      await tester.pumpWidget(scaffold());

      expect(tester.getSize(find.byKey(paneKey)).width, 420);
      // A fold has no width: the usual 1 dp hairline marks it.
      expect(tester.getTopLeft(find.byKey(detailKey)).dx, 421);
      expect(find.byType(VerticalDivider), findsOneWidget);
    });

    testWidgets('each pane is told it is a screen of its own', (tester) async {
      window(tester, bookWindow, features: [bookFold]);
      await tester.pumpWidget(scaffold());

      // Nothing inside either pane sees a seam running through it, so
      // nothing inside tries to dodge one that is not there.
      for (final key in [paneKey, detailKey]) {
        final data = MediaQuery.of(tester.element(find.byKey(key)));
        expect(WindowFold.allIn(data), isEmpty, reason: '$key saw the fold');
      }
    });

    testWidgets('a hinge is a seam of its own: nothing is drawn on it',
        (tester) async {
      const hinge = DisplayFeature(
        bounds: Rect.fromLTRB(540, 0, 574, 720),
        type: DisplayFeatureType.hinge,
        state: DisplayFeatureState.unknown,
      );
      window(tester, const Size(1114, 720), features: [hinge]);
      await tester.pumpWidget(scaffold());

      expect(tester.getSize(find.byKey(paneKey)).width, 540);
      expect(tester.getTopLeft(find.byKey(detailKey)).dx, 574);
      expect(find.byType(VerticalDivider), findsNothing);
    });

    testWidgets('opened flat it is just a wide window', (tester) async {
      window(tester, bookWindow, features: [flatFold]);
      await tester.pumpWidget(scaffold());

      expect(tester.getSize(find.byKey(paneKey)).width, UxnanSize.sidePane);
    });

    testWidgets('folding and unfolding re-lays out, never remounts',
        (tester) async {
      window(tester, bookWindow, features: [flatFold]);
      await tester.pumpWidget(scaffold());
      final paneState = tester.state(find.byKey(paneKey));
      final detailState = tester.state(find.byKey(detailKey));

      for (final features in [
        [bookFold],
        [flatFold],
        <DisplayFeature>[],
        [bookFold],
      ]) {
        tester.view.displayFeatures = features;
        await tester.pump();
        expect(tester.state(find.byKey(paneKey)), same(paneState));
        expect(tester.state(find.byKey(detailKey)), same(detailState));
      }
    });
  });

  group('dialogs and sheets on a folded window', () {
    late BuildContext detailContext;

    Future<void> pumpSplit(WidgetTester tester) async {
      window(tester, bookWindow, features: [bookFold]);
      await tester.pumpWidget(
        MaterialApp(
          home: TwoPaneScaffold(
            pane: const SizedBox.expand(),
            detail: Builder(
              builder: (context) {
                detailContext = context;
                return const Center(child: Text('detail'));
              },
            ),
          ),
        ),
      );
    }

    testWidgets('a dialog opens on the side of what opened it', (tester) async {
      await pumpSplit(tester);

      final anchor = detailContext.displayAnchor;
      expect(anchor, isNotNull);
      expect(anchor!.dx, greaterThan(420));

      unawaited(
        showDialog<void>(
          context: detailContext,
          anchorPoint: anchor,
          builder: (_) => const AlertDialog(content: Text('dialog')),
        ),
      );
      await tester.pumpAndSettle();

      final dialog = tester.getRect(find.byType(AlertDialog));
      expect(dialog.left, greaterThanOrEqualTo(420));
      expect(dialog.right, lessThanOrEqualTo(bookWindow.width));
    });

    testWidgets('a sheet opens on that side too, never across the fold',
        (tester) async {
      await pumpSplit(tester);

      unawaited(
        showModalBottomSheet<void>(
          context: detailContext,
          anchorPoint: detailContext.displayAnchor,
          builder: (_) => const SizedBox(height: 200, child: Text('sheet')),
        ),
      );
      await tester.pumpAndSettle();

      final sheet = tester.getRect(find.byType(BottomSheet));
      expect(sheet.left, greaterThanOrEqualTo(420));
    });

    testWidgets('without an anchor the framework picks the leading side',
        (tester) async {
      // Why every call site passes one: left alone, a conversation's sheet
      // opened over the drawer half.
      await pumpSplit(tester);

      unawaited(
        showModalBottomSheet<void>(
          context: detailContext,
          builder: (_) => const SizedBox(height: 200, child: Text('sheet')),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        tester.getRect(find.byType(BottomSheet)).right,
        lessThanOrEqualTo(420),
      );
    });

    testWidgets('the share origin is the widget, never an empty rect',
        (tester) async {
      await pumpSplit(tester);

      final origin = tester.element(find.text('detail')).shareOrigin;
      expect(origin.isEmpty, isFalse);
      expect(origin, tester.getRect(find.text('detail')));
    });
  });

  group('the shell across window sizes', () {
    // The real shell (`AppShell` in a `ShellRoute` keyed by the app's own
    // `shellNavigatorKey`) around a stand-in for a conversation: a scrolled
    // list and the real composer, holding typed text.
    late GoRouter router;

    Future<void> pumpShell(WidgetTester tester) async {
      window(tester, const Size(390, 844));
      router = GoRouter(
        initialLocation: '/conversation/abc',
        routes: [
          ShellRoute(
            navigatorKey: shellNavigatorKey,
            builder: (context, state, child) => AppShell(child: child),
            routes: [
              GoRoute(
                path: '/conversation/:threadId',
                builder: (context, state) => const _ConversationStandIn(),
              ),
            ],
          ),
        ],
      );
      addTearDown(router.dispose);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            trustedDevicesProvider
                .overrideWith((ref) => Stream.value(const [])),
            connectedDeviceProvider.overrideWith((ref) => Stream.value(null)),
            threadsProvider.overrideWith((ref) => Stream.value(const [])),
            promptTemplatesLibraryProvider.overrideWith(_NoTemplates.new),
          ],
          child: MaterialApp.router(
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            routerConfig: router,
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets(
        'phone → medium → book fold → tablet → phone keeps the scroll, the '
        'conversation and the typed text', (tester) async {
      await pumpShell(tester);

      await tester.enterText(find.byType(TextField), 'half-written thought');
      final list = find.byKey(_ConversationStandIn.listKey);
      tester
          .widget<ListView>(list)
          .controller!
          .jumpTo(_ConversationStandIn.scrolledTo);
      await tester.pump();
      final screen = tester.state(find.byType(_ConversationStandIn));
      final composer = tester.state(find.byType(ComposerBar));

      final steps = <(String, Size, List<DisplayFeature>, bool)>[
        (
          'medium (closed foldable / portrait tablet)',
          const Size(700, 900),
          const [],
          false
        ),
        ('book-posture foldable', bookWindow, const [bookFold], true),
        ('the same foldable opened flat', bookWindow, const [flatFold], true),
        ('landscape tablet', const Size(1280, 800), const [], true),
        ('back to a phone', const Size(390, 844), const [], false),
      ];
      for (final (label, size, features, drawer) in steps) {
        tester.view.physicalSize = size;
        tester.view.displayFeatures = features;
        await tester.pumpAndSettle();

        expect(
          find.byType(NavDrawer),
          drawer ? findsOneWidget : findsNothing,
          reason: label,
        );
        expect(
          tester.state(find.byType(_ConversationStandIn)),
          same(screen),
          reason: '$label remounted the conversation',
        );
        expect(
          tester.state(find.byType(ComposerBar)),
          same(composer),
          reason: '$label remounted the composer',
        );
        expect(
          tester.widget<TextField>(find.byType(TextField)).controller!.text,
          'half-written thought',
          reason: '$label lost the draft',
        );
        expect(
          tester.widget<ListView>(list).controller!.offset,
          _ConversationStandIn.scrolledTo,
          reason: '$label lost the scroll position',
        );
        expect(
          router.state.uri.toString(),
          '/conversation/abc',
          reason: '$label changed the route',
        );
      }
    });

    testWidgets('on a book fold the conversation starts after the fold',
        (tester) async {
      await pumpShell(tester);
      tester.view.physicalSize = bookWindow;
      tester.view.displayFeatures = const [bookFold];
      await tester.pumpAndSettle();

      expect(
        tester.getTopLeft(find.byType(_ConversationStandIn)).dx,
        greaterThan(420),
      );
      expect(tester.getSize(find.byType(NavDrawer)).width, 420);
    });
  });
}

/// A stateful box, so a test can tell a re-layout from a remount.
class _Probe extends StatefulWidget {
  const _Probe({super.key});

  @override
  State<_Probe> createState() => _ProbeState();
}

class _ProbeState extends State<_Probe> {
  @override
  Widget build(BuildContext context) => const SizedBox.expand();
}

/// Stands in for the conversation screen, which needs a live session: what a
/// resize must not lose is the same — a scroll position and a draft.
class _ConversationStandIn extends StatefulWidget {
  const _ConversationStandIn();

  static const listKey = Key('timeline');
  static const scrolledTo = 1200.0;

  @override
  State<_ConversationStandIn> createState() => _ConversationStandInState();
}

class _ConversationStandInState extends State<_ConversationStandIn> {
  final _scroll = ScrollController();

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Column(
        children: [
          Expanded(
            child: ListView.builder(
              key: _ConversationStandIn.listKey,
              controller: _scroll,
              itemCount: 200,
              itemExtent: 48,
              itemBuilder: (_, i) => Text('message $i'),
            ),
          ),
          ComposerBar(onSend: (_, __) {}),
        ],
      ),
    );
  }
}

class _NoTemplates extends PromptTemplatesLibrary {
  @override
  List<PromptTemplate> build() => const [];
}
