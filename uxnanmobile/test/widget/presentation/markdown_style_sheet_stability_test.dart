import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/presentation/theme/markdown.dart';

/// A Markdown body parses its text again whenever its style sheet is not
/// equal to the one it had (`flutter_markdown_plus`), and every bubble asks
/// for its sheet on each build. Two sheets built from the same theme must be
/// equal, or every rebuild of a message would parse its Markdown again.
void main() {
  testWidgets('the same theme gives an equal Markdown style sheet',
      (tester) async {
    late BuildContext captured;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            captured = context;
            return const SizedBox();
          },
        ),
      ),
    );
    expect(
      uxnanMarkdownStyleSheet(captured),
      equals(uxnanMarkdownStyleSheet(captured)),
    );
  });
}
