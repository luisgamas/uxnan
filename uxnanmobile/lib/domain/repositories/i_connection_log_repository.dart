import 'package:uxnan/domain/value_objects/connection_log_entry.dart';

/// Keeps the phone's connection log ([ConnectionLogEntry]) across app runs,
/// so what happened before the app was closed can still be read.
abstract class IConnectionLogRepository {
  /// The stored entries, oldest first; empty when there are none.
  Future<List<ConnectionLogEntry>> read();

  /// Replaces the stored entries with [entries] (oldest first).
  Future<void> write(List<ConnectionLogEntry> entries);
}
