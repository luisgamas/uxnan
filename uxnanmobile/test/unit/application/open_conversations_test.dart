import 'package:flutter_test/flutter_test.dart';
import 'package:uxnan/application/services/open_conversations.dart';
import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/enums/thread_status.dart';
import 'package:uxnan/domain/enums/thread_sync_state.dart';

Thread _thread(String id, ThreadStatus status) => Thread(
      id: id,
      title: id,
      agentId: 'codex',
      syncState: ThreadSyncState.synced,
      status: status,
    );

void main() {
  test('lists the open ones and a closed one that needs the person, in order',
      () {
    final split = splitOpenConversations(
      [
        _thread('open-1', ThreadStatus.active),
        _thread('closed-idle', ThreadStatus.closed),
        _thread('closed-asking', ThreadStatus.closed),
        _thread('open-2', ThreadStatus.active),
      ],
      needsAttention: (t) => t.id == 'closed-asking',
    );
    expect(
      split.listed.map((t) => t.id),
      ['open-1', 'closed-asking', 'open-2'],
    );
    expect(split.closed.map((t) => t.id), ['closed-idle']);
  });

  test('nothing open: everything folds', () {
    final split = splitOpenConversations(
      [_thread('a', ThreadStatus.closed), _thread('b', ThreadStatus.closed)],
      needsAttention: (_) => false,
    );
    expect(split.listed, isEmpty);
    expect(split.closed, hasLength(2));
  });
}
