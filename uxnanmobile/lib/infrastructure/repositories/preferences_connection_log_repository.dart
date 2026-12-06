import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:uxnan/domain/repositories/i_connection_log_repository.dart';
import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

/// Stores the connection log in the app's preferences: a few hundred small,
/// already-redacted entries (no address, key or code is ever in one), so the
/// encrypted store is not needed.
class PreferencesConnectionLogRepository implements IConnectionLogRepository {
  /// Creates the repository, optionally injecting a [SharedPreferences]
  /// future (for tests).
  PreferencesConnectionLogRepository({Future<SharedPreferences>? preferences})
      : _prefs = preferences ?? SharedPreferences.getInstance();

  final Future<SharedPreferences> _prefs;

  static const String _key = 'uxnan.connection.log';

  @override
  Future<List<ConnectionLogEntry>> read() async {
    final prefs = await _prefs;
    final raw = prefs.getString(_key);
    if (raw == null) return const [];
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! List) return const [];
      return [
        for (final item in decoded)
          if (ConnectionLogEntry.fromJson(item) case final entry?) entry,
      ];
    } on FormatException {
      return const [];
    }
  }

  @override
  Future<void> write(List<ConnectionLogEntry> entries) async {
    final prefs = await _prefs;
    await prefs.setString(
      _key,
      jsonEncode([for (final entry in entries) entry.toJson()]),
    );
  }
}
