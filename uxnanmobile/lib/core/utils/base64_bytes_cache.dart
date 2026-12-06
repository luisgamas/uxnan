import 'dart:collection';
import 'dart:convert';
import 'dart:typed_data';

/// The decoded bytes of base64 payloads (images in messages, an avatar, a
/// workspace picture), kept so the same payload is decoded once.
///
/// It is the identity of the bytes, not only the work of decoding them, that
/// matters: Flutter's image cache keys a `MemoryImage` on the very byte
/// buffer it was given, so a payload decoded into a new buffer on every
/// rebuild is a new image to it — a full image decode per rebuild, on every
/// streamed delta of a reply that carries one. Handing out the same buffer
/// for the same payload makes every later build an image-cache hit.
///
/// Bounded by entries and by total bytes, least recently used first out. A
/// payload larger than half the byte budget is decoded but not kept: one
/// huge file must not push out everything else.
class Base64BytesCache {
  /// Creates a cache of at most [maxEntries] payloads totalling [maxBytes].
  Base64BytesCache({this.maxEntries = 64, this.maxBytes = 48 * 1024 * 1024});

  /// The cache every image surface of the app shares.
  static final Base64BytesCache shared = Base64BytesCache();

  /// How many payloads may be kept at once.
  final int maxEntries;

  /// How many decoded bytes may be kept at once.
  final int maxBytes;

  final LinkedHashMap<String, Uint8List> _entries =
      LinkedHashMap<String, Uint8List>();
  int _bytes = 0;
  int _decodes = 0;

  /// How many payloads were actually decoded (cache misses) since this cache
  /// was created — what a test or a measurement counts.
  int get decodes => _decodes;

  /// The decoded bytes currently kept.
  int get bytes => _bytes;

  /// The bytes of [data], decoded at most once while it stays cached; `null`
  /// when [data] is not valid base64.
  Uint8List? decode(String data) {
    final hit = _entries.remove(data);
    if (hit != null) {
      _entries[data] = hit; // most recently used last
      return hit;
    }
    final Uint8List decoded;
    try {
      decoded = base64Decode(data);
    } on FormatException {
      return null;
    }
    _decodes++;
    if (decoded.length > maxBytes ~/ 2) return decoded;
    _entries[data] = decoded;
    _bytes += decoded.length;
    while (_entries.length > maxEntries || _bytes > maxBytes) {
      final oldest = _entries.keys.first;
      _bytes -= _entries.remove(oldest)!.length;
    }
    return decoded;
  }

  /// Forgets everything kept.
  void clear() {
    _entries.clear();
    _bytes = 0;
  }
}
