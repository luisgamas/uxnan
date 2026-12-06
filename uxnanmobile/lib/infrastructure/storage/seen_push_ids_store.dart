import 'package:shared_preferences/shared_preferences.dart';

/// Remembers the ids of the last sealed pushes this phone showed, so a push
/// delivered twice — or replayed by anyone on its way — is shown once.
/// Non-sensitive (random ids), on-device, shared by the app and its
/// background push isolate.
class SeenPushIdsStore {
  /// Creates a store, optionally injecting a [SharedPreferences] future
  /// (for tests). Nothing is read until the first push.
  SeenPushIdsStore({Future<SharedPreferences>? preferences})
      : _injected = preferences;

  final Future<SharedPreferences>? _injected;

  Future<SharedPreferences> get _prefs =>
      _injected ?? SharedPreferences.getInstance();

  static const String _key = 'uxnan.push.seenIds';

  /// How many ids are kept.
  static const int capacity = 64;

  /// Records [id]; `false` when it was already seen (show nothing).
  Future<bool> markSeen(String id) async {
    final prefs = await _prefs;
    // Another isolate (the background handler) may have written since.
    await prefs.reload();
    final seen = prefs.getStringList(_key) ?? const <String>[];
    if (seen.contains(id)) return false;
    final next = [...seen, id];
    await prefs.setStringList(
      _key,
      next.length > capacity ? next.sublist(next.length - capacity) : next,
    );
    return true;
  }
}
