import 'dart:ui';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/presentation/theme/display_features.dart';
import 'package:uxnan/presentation/theme/spacing.dart';

/// [WindowFold] — which seams divide a window, and what the layout does about
/// them. The geometry is a 7.6" book-style foldable opened in landscape
/// (841 × 701 dp, fold down the middle) and its tabletop rotation, plus a
/// dual-screen hinge with a real width.
void main() {
  const window = Size(841, 701);

  MediaQueryData media(
    List<DisplayFeature> features, {
    Size size = window,
    EdgeInsets viewInsets = EdgeInsets.zero,
  }) =>
      MediaQueryData(
        size: size,
        displayFeatures: features,
        viewInsets: viewInsets,
      );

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
  const hinge = DisplayFeature(
    bounds: Rect.fromLTRB(540, 0, 574, 720),
    type: DisplayFeatureType.hinge,
    state: DisplayFeatureState.unknown,
  );
  const tabletopFold = DisplayFeature(
    bounds: Rect.fromLTRB(0, 420, 701, 420),
    type: DisplayFeatureType.fold,
    state: DisplayFeatureState.postureHalfOpened,
  );
  const cutout = DisplayFeature(
    bounds: Rect.fromLTRB(380, 0, 460, 30),
    type: DisplayFeatureType.cutout,
    state: DisplayFeatureState.unknown,
  );

  group('allIn', () {
    test('a half-open fold and a physical hinge are seams', () {
      expect(WindowFold.allIn(media([bookFold])), hasLength(1));
      expect(
        WindowFold.allIn(media([hinge], size: const Size(1114, 720))),
        hasLength(1),
      );
    });

    test('a fold opened flat is not a seam: the screen is continuous', () {
      expect(WindowFold.allIn(media([flatFold])), isEmpty);
    });

    test('a camera cutout is never a seam', () {
      expect(WindowFold.allIn(media([cutout])), isEmpty);
    });

    test('a window without display features has none', () {
      expect(WindowFold.allIn(media(const [])), isEmpty);
    });
  });

  group('orientation', () {
    test('book posture is a vertical seam', () {
      final fold = WindowFold.verticalIn(media([bookFold]));
      expect(fold, isNotNull);
      expect(fold!.isVertical, isTrue);
      expect(fold.isHorizontal, isFalse);
      expect(WindowFold.horizontalIn(media([bookFold])), isNull);
    });

    test('tabletop posture is a horizontal seam', () {
      final data = media([tabletopFold], size: const Size(701, 841));
      final fold = WindowFold.horizontalIn(data);
      expect(fold, isNotNull);
      expect(fold!.isHorizontal, isTrue);
      expect(WindowFold.verticalIn(data), isNull);
    });
  });

  group('paneSplitFor', () {
    test('a box spanning a book-posture window splits at the fold', () {
      expect(
        WindowFold.paneSplitFor(media([bookFold]), width: 841),
        const PaneSplit(paneWidth: 420, seamWidth: 0),
      );
    });

    test('a hinge keeps its own width as the seam', () {
      expect(
        WindowFold.paneSplitFor(
          media([hinge], size: const Size(1114, 720)),
          width: 1114,
        ),
        const PaneSplit(paneWidth: 540, seamWidth: 34),
      );
    });

    test('a box that does not span the window keeps its own split', () {
      // A split nested in the detail pane has its own origin; the window's
      // coordinates say nothing about where the seam falls inside it.
      expect(WindowFold.paneSplitFor(media([bookFold]), width: 520), isNull);
    });

    test('no seam, or a flat fold, keeps the regular split', () {
      expect(WindowFold.paneSplitFor(media(const []), width: 841), isNull);
      expect(WindowFold.paneSplitFor(media([flatFold]), width: 841), isNull);
    });

    test('a seam that would leave a side narrower than a pane is ignored', () {
      const nearEdge = DisplayFeature(
        bounds: Rect.fromLTRB(300, 0, 300, 701),
        type: DisplayFeatureType.fold,
        state: DisplayFeatureState.postureHalfOpened,
      );
      expect(WindowFold.paneSplitFor(media([nearEdge]), width: 841), isNull);
      // And exactly at the minimum it is followed.
      const atMinimum = DisplayFeature(
        bounds: Rect.fromLTRB(
          WindowFold.minPaneWidth,
          0,
          WindowFold.minPaneWidth,
          701,
        ),
        type: DisplayFeatureType.fold,
        state: DisplayFeatureState.postureHalfOpened,
      );
      expect(
        WindowFold.paneSplitFor(media([atMinimum]), width: 841)?.paneWidth,
        UxnanSize.sidePane,
      );
    });

    test('a tabletop seam never moves a side-by-side split', () {
      expect(
        WindowFold.paneSplitFor(
          media([tabletopFold], size: const Size(701, 841)),
          width: 701,
        ),
        isNull,
      );
    });
  });

  group('tabletopReserve', () {
    const tall = Size(701, 841);

    test('is everything at and below the fold', () {
      expect(
        WindowFold.tabletopReserve(
          media([tabletopFold], size: tall),
          height: 841,
        ),
        841 - 420,
      );
    });

    test('is 0 while the keyboard is up: it covers the lower half', () {
      expect(
        WindowFold.tabletopReserve(
          media(
            [tabletopFold],
            size: tall,
            viewInsets: const EdgeInsets.only(bottom: 380),
          ),
          height: 841,
        ),
        0,
      );
    });

    test('is 0 in book posture, flat, or with nothing folded', () {
      expect(
        WindowFold.tabletopReserve(media([bookFold]), height: 701),
        0,
      );
      expect(WindowFold.tabletopReserve(media(const []), height: 701), 0);
      const flatTabletop = DisplayFeature(
        bounds: Rect.fromLTRB(0, 420, 701, 420),
        type: DisplayFeatureType.fold,
        state: DisplayFeatureState.postureFlat,
      );
      expect(
        WindowFold.tabletopReserve(
          media([flatTabletop], size: tall),
          height: 841,
        ),
        0,
      );
    });

    test('is 0 when the fold lies outside the screen', () {
      expect(
        WindowFold.tabletopReserve(
          media([tabletopFold], size: tall),
          height: 400,
        ),
        0,
      );
    });
  });

  test('PaneSplit compares by value', () {
    const a = PaneSplit(paneWidth: 420, seamWidth: 0);
    const b = PaneSplit(paneWidth: 420, seamWidth: 0);
    expect(a, b);
    expect(a.hashCode, b.hashCode);
    expect(a, isNot(const PaneSplit(paneWidth: 420, seamWidth: 34)));
    expect(a.toString(), contains('420'));
  });
}
