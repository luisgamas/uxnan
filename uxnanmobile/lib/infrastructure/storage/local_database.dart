import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';
import 'package:uxnan/infrastructure/storage/message_preview_limits.dart';
import 'package:uxnan/infrastructure/storage/tables/composer_drafts_table.dart';
import 'package:uxnan/infrastructure/storage/tables/connection_sessions_table.dart';
import 'package:uxnan/infrastructure/storage/tables/git_action_log_table.dart';
import 'package:uxnan/infrastructure/storage/tables/messages_table.dart';
import 'package:uxnan/infrastructure/storage/tables/pending_actions_table.dart';
import 'package:uxnan/infrastructure/storage/tables/projects_table.dart';
import 'package:uxnan/infrastructure/storage/tables/replica_cursors_table.dart';
import 'package:uxnan/infrastructure/storage/tables/threads_table.dart';
import 'package:uxnan/infrastructure/storage/tables/trusted_devices_table.dart';
import 'package:uxnan/infrastructure/storage/tables/turns_table.dart';

part 'local_database.g.dart';

/// Fills `preview_text` for the messages stored before v13: each message's
/// non-blank text runs joined by a space, cut to the column's length (the one
/// variable). SQLite's JSON functions read the contents in place.
const String _backfillMessagePreviews = r"""
UPDATE messages_table SET preview_text = substr((
  SELECT group_concat(json_extract(part.value, '$.text'), ' ')
  FROM json_each(messages_table.contents_json) AS part
  WHERE json_extract(part.value, '$.type') = 'text'
    AND trim(json_extract(part.value, '$.text')) != ''
), 1, ?)
WHERE json_valid(contents_json)
""";

/// The app's local SQLite database (drift).
///
/// Schema and pragmas follow `architecture/02c-implementation-guide.md`
/// (section 10.2). The default constructor opens the on-device file; use
/// [UxnanDatabase.forTesting] with an in-memory executor in tests.
@DriftDatabase(
  tables: [
    ThreadsTable,
    MessagesTable,
    TurnsTable,
    ProjectsTable,
    TrustedDevicesTable,
    ComposerDraftsTable,
    GitActionLogTable,
    ConnectionSessionsTable,
    ReplicaCursorsTable,
    PendingActionsTable,
  ],
)
class UxnanDatabase extends _$UxnanDatabase {
  /// Opens the on-device database file.
  UxnanDatabase() : super(_openConnection());

  /// Creates a database over the given [executor]. Intended for tests.
  UxnanDatabase.forTesting(super.executor);

  @override
  int get schemaVersion => 15;

  @override
  MigrationStrategy get migration => MigrationStrategy(
        onCreate: (m) => m.createAll(),
        onUpgrade: (m, from, to) async {
          // v2: threads carry the agent's model (nullable).
          if (from < 2) {
            await m.addColumn(threadsTable, threadsTable.model);
          }
          // v3: threads are scoped to a paired device; purge the old UI-demo
          // sample data (a fake PC + sample claude/codex threads).
          if (from < 3) {
            await m.addColumn(threadsTable, threadsTable.deviceId);
            const demoThreadIds = ['demo-thread', 'demo-thread-2'];
            await (delete(threadsTable)..where((t) => t.id.isIn(demoThreadIds)))
                .go();
            await (delete(trustedDevicesTable)
                  ..where((d) => d.macDeviceId.equals('demo-mac')))
                .go();
          }
          // v4: trusted devices carry direct LAN/Tailscale hosts (nullable) so
          // the phone can connect directly before falling back to the relay.
          if (from < 4) {
            await m.addColumn(trustedDevicesTable, trustedDevicesTable.hosts);
          }
          // v5: trusted devices remember the last bridge→phone seq applied
          // (nullable) so a reconnect can request seq-based catch-up.
          if (from < 5) {
            await m.addColumn(
              trustedDevicesTable,
              trustedDevicesTable.lastAppliedBridgeOutboundSeq,
            );
          }
          // v6: phone-only connection-session log powering the connection
          // metrics (time connected, longest session, sessions count,
          // relay-vs-direct split) on the profile / per-PC screens.
          if (from < 6) {
            await m.createTable(connectionSessionsTable);
          }
          // v7: the phone is a replica of each PC's bridge (architecture/02a
          // §5.8.17): conversations remember where they were started, each
          // PC's project registry is kept per PC (the old table was never
          // filled), and how far each copy has caught up is recorded.
          if (from < 7) {
            await m.addColumn(threadsTable, threadsTable.originKind);
            await m.addColumn(threadsTable, threadsTable.originName);
            await m.deleteTable('projects_table');
            await m.createTable(projectsTable);
            await m.createTable(replicaCursorsTable);
          }
          // v8 kept conversation actions taken offline in
          // `pending_thread_actions_table`; v9 generalizes it to every action
          // the phone may take while its PC is out of reach (a conversation,
          // the PC's name), architecture/02a §5.8.17. What was waiting moves.
          if (from < 9) {
            await m.createTable(pendingActionsTable);
            if (from == 8) {
              await customStatement('''
                INSERT INTO pending_actions_table
                  (device_id, kind, target_id, value, decided_at)
                SELECT device_id,
                  CASE kind
                    WHEN 'rename' THEN 'renameThread'
                    WHEN 'archive' THEN 'archiveThread'
                    WHEN 'unarchive' THEN 'unarchiveThread'
                    ELSE 'deleteThread'
                  END,
                  thread_id, title, decided_at
                FROM pending_thread_actions_table
                ORDER BY id
              ''');
              await m.deleteTable('pending_thread_actions_table');
            }
          }
          // v10: a message remembers the later turn its turn's agent run went
          // on in (`Turn.continuedIn`, nullable) — set when a message reached
          // the agent mid-answer, so the timeline can say so.
          if (from < 10) {
            await m.addColumn(messagesTable, messagesTable.continuedIn);
          }
          // v11: a message remembers how long its turn worked
          // (`Turn.completedAt - Turn.createdAt`, nullable), which the folded
          // earlier responses of an answer are labelled with.
          if (from < 11) {
            await m.addColumn(messagesTable, messagesTable.turnDurationMs);
          }
          // v12: a PC is reached through its bridge's own relay — a URL plus
          // the bridge's routing id on it, and whether it is on — instead of
          // one bare URL of a shared relay that no longer exists. The old URL
          // cannot be dialled any more, so it is dropped (the bridge sends the
          // new endpoint in its settings on the next connection).
          if (from < 12) {
            await customStatement(
              'ALTER TABLE trusted_devices_table DROP COLUMN relay_url',
            );
            await m.addColumn(
              trustedDevicesTable,
              trustedDevicesTable.relayUrl,
            );
            await m.addColumn(
              trustedDevicesTable,
              trustedDevicesTable.relayRoutingId,
            );
            await m.addColumn(
              trustedDevicesTable,
              trustedDevicesTable.relayEnabled,
            );
          }
          // v13: a message keeps the start of its text beside it, so a thread
          // row shows its last reply without decoding message contents. The
          // rows already stored get theirs from their text runs, computed by
          // SQLite itself — a one-time pass that never decodes a row in Dart.
          if (from < 13) {
            await m.addColumn(messagesTable, messagesTable.previewText);
            await customStatement(
              _backfillMessagePreviews,
              [MessagePreviewLimits.columnLength],
            );
          }
          // v14: a thread keeps where it came from and what continues it
          // (architecture/02a §5.8.21). Nothing to backfill: the next sync
          // brings every thread's continuity with it.
          if (from < 14) {
            await m.addColumn(threadsTable, threadsTable.continuityJson);
          }
          // v15: the bridge cursor remembers which run of the bridge it counts
          // in (architecture/02a §5.9.2). Null until the next connection names
          // one; the stored cursor is then reset rather than trusted.
          if (from < 15) {
            await m.addColumn(
              trustedDevicesTable,
              trustedDevicesTable.bridgeInstanceId,
            );
          }
        },
        beforeOpen: (details) async {
          await customStatement('PRAGMA journal_mode=WAL');
          await customStatement('PRAGMA foreign_keys=ON');
          await customStatement('PRAGMA synchronous=NORMAL');
        },
      );

  static QueryExecutor _openConnection() {
    return driftDatabase(
      name: 'uxnan_local',
      native: const DriftNativeOptions(shareAcrossIsolates: true),
    );
  }
}
