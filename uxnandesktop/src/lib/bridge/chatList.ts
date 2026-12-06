// Which of a folder's bridge conversations the sidebar lists under it — pure,
// so the rule is tested without a DOM.
//
// A folder can hold a long history (the phone's included), and the sidebar is
// for what matters now: the conversations that are **open** — the working set
// the bridge keeps for every device (architecture/02a §5.8.16), so the phone
// lists the same ones — plus any shown in a tab here, and any that needs
// attention (working, waiting on you, failed, finished and not yet seen).
// Closing a chat's tab closes the conversation everywhere and takes it off the
// list until it needs attention again; the rest of the history lives in the
// Conversations tab. Archived ones are never listed.
//
// "Not yet seen" survives a restart: what this desktop looked at is remembered
// by the bridge's clock (`ThreadActivity`), so a chat that finished while the
// app was closed — or just before an update — stays listed until it is opened.

import type { Thread } from '$shared/models/thread';
import type { ChatActivity } from './activity.svelte';

export function sidebarChats(
  threads: readonly Thread[],
  opts: {
    /** Threads open in a tab. */
    open: ReadonlySet<string>;
    activityOf: (threadId: string) => ChatActivity;
  },
): Thread[] {
  return threads
    .filter((t) => t.status !== 'archived')
    .filter(
      (t) => t.status === 'active' || opts.open.has(t.id) || opts.activityOf(t.id) !== 'idle',
    )
    .sort((a, b) => b.updatedAt - a.updatedAt);
}
