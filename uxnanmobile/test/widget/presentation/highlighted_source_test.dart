import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/presentation/widgets/highlighted_source.dart';

void main() {
  group('HighlightParseCache', () {
    test('parses a source once per language', () {
      final cache = HighlightParseCache();
      final first = cache.parse('final a = 1;', 'dart');
      final second = cache.parse('final a = 1;', 'dart');
      expect(identical(first, second), isTrue);
      expect(cache.parses, 1);
      cache.parse('final a = 1;', 'javascript');
      expect(cache.parses, 2, reason: 'another language is another parse');
    });

    test('lets the least recently used source go past its budget', () {
      final cache = HighlightParseCache(maxChars: 20)
        ..parse('aaaaaaaa', 'plaintext')
        ..parse('bbbbbbbb', 'plaintext')
        ..parse('aaaaaaaa', 'plaintext') // a is now the most recent
        ..parse('cccccccc', 'plaintext'); // b leaves
      expect(cache.parses, 3);
      cache.parse('aaaaaaaa', 'plaintext');
      expect(cache.parses, 3);
      cache.parse('bbbbbbbb', 'plaintext');
      expect(cache.parses, 4);
    });

    test('does not keep a source larger than half its budget', () {
      final cache = HighlightParseCache(maxChars: 10)
        ..parse('0123456789ab', 'plaintext')
        ..parse('0123456789ab', 'plaintext');
      expect(cache.parses, 2);
    });

    test('lays tabs out as eight spaces', () {
      final nodes = HighlightParseCache().parse('\tx', 'plaintext');
      expect(nodes.map((n) => n.value).join(), '        x');
    });
  });

  testWidgets('a rebuild re-styles the parse instead of parsing again',
      (tester) async {
    HighlightParseCache.shared.clear();
    final source = 'void main() => print(${DateTime.now().microsecond});';
    Widget app(Brightness brightness) => MaterialApp(
          theme: ThemeData(brightness: brightness),
          home: Scaffold(
            body: HighlightedSource(source: source, language: 'dart'),
          ),
        );
    final before = HighlightParseCache.shared.parses;
    await tester.pumpWidget(app(Brightness.light));
    await tester.pumpWidget(app(Brightness.dark));
    expect(HighlightParseCache.shared.parses - before, 1);
    expect(find.textContaining('void main', findRichText: true), findsOne);

    // Gone and back (a block scrolled out of view): still one parse.
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(app(Brightness.light));
    expect(HighlightParseCache.shared.parses - before, 1);
  });
}
