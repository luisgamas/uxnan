import 'package:uxnan/domain/entities/thread.dart';
import 'package:uxnan/domain/enums/thread_status.dart';

/// A folder's conversations split the way the list shows them
/// (architecture/02a §5.8.16): the [listed] ones in the order given, and the
/// [closed] ones folded under a single row.
typedef OpenConversations = ({List<Thread> listed, List<Thread> closed});

/// Splits [threads] into the working set and the closed rest.
///
/// Listed: every open conversation — the same working set the desktop's
/// sidebar shows — plus a closed one while it needs the person (working,
/// waiting, blocked, finished with an unread reply), so closing a
/// conversation never hides an agent that is asking for something. Closed:
/// the rest, which the list folds under "N closed". Archived conversations
/// are not expected here (the list leaves them out before grouping) and fold
/// with the closed ones if they are. Both keep the order they were given in.
OpenConversations splitOpenConversations(
  List<Thread> threads, {
  required bool Function(Thread thread) needsAttention,
}) {
  final listed = <Thread>[];
  final closed = <Thread>[];
  for (final thread in threads) {
    if (thread.status == ThreadStatus.active || needsAttention(thread)) {
      listed.add(thread);
    } else {
      closed.add(thread);
    }
  }
  return (listed: listed, closed: closed);
}
