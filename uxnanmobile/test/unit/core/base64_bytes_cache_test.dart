import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/core/utils/base64_bytes_cache.dart';

void main() {
  String payload(int length, [int fill = 7]) =>
      base64Encode(List<int>.filled(length, fill));

  test('the same payload decodes once and is the same buffer', () {
    final cache = Base64BytesCache();
    final data = payload(16);
    final first = cache.decode(data);
    final second = cache.decode(String.fromCharCodes(data.codeUnits));
    expect(first, isNotNull);
    expect(identical(first, second), isTrue);
    expect(cache.decodes, 1);
    expect(cache.bytes, 16);
  });

  test('a payload that is not base64 is null and not kept', () {
    final cache = Base64BytesCache();
    expect(cache.decode('not base64!'), isNull);
    expect(cache.decodes, 0);
    expect(cache.bytes, 0);
  });

  test('the least recently used payload leaves first, by count', () {
    final cache = Base64BytesCache(maxEntries: 2);
    final a = payload(4, 1);
    final b = payload(4, 2);
    final c = payload(4, 3);
    cache
      ..decode(a)
      ..decode(b)
      ..decode(a) // a is now the most recently used
      ..decode(c); // b leaves
    expect(cache.decodes, 3);
    cache.decode(a);
    expect(cache.decodes, 3, reason: 'a stayed');
    cache.decode(b);
    expect(cache.decodes, 4, reason: 'b had left');
  });

  test('bounded by bytes, and a huge payload is decoded but not kept', () {
    final cache = Base64BytesCache(maxBytes: 100)
      ..decode(payload(40, 1))
      ..decode(payload(40, 2))
      ..decode(payload(40, 3));
    expect(cache.bytes, lessThanOrEqualTo(100));
    final huge = payload(60);
    final first = cache.decode(huge);
    final second = cache.decode(huge);
    expect(first, hasLength(60));
    expect(identical(first, second), isFalse);
    expect(cache.bytes, lessThanOrEqualTo(100));
  });

  test('clear forgets everything', () {
    final cache = Base64BytesCache();
    final data = payload(8);
    cache
      ..decode(data)
      ..clear();
    expect(cache.bytes, 0);
    cache.decode(data);
    expect(cache.decodes, 2);
  });
}
