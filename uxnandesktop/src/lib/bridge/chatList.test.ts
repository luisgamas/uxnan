/**
 * The sidebar lists a folder's open conversations — the working set the phone
 * lists too — plus what a tab here shows and what needs attention.
 */

import { describe, expect, it } from 'vitest';
import type { Thread } from '$shared/models/thread';
import type { ChatActivity } from './activity.svelte';
import { sidebarChats } from './chatList';

function thread(id: string, status: Thread['status'], updatedAt: number): Thread {
  return { id, projectId: 'p', title: id, status, turnCount: 1, createdAt: 1, updatedAt };
}

describe('sidebarChats', () => {
  it('lists open ones, tabs and attention, newest first; never a closed idle one or an archived one', () => {
    const threads = [
      thread('open', 'active', 10),
      thread('closed-idle', 'closed', 50),
      thread('closed-working', 'closed', 40),
      thread('closed-in-tab', 'closed', 30),
      thread('archived-working', 'archived', 60),
    ];
    const activity: Record<string, ChatActivity> = {
      'closed-working': 'working',
      'archived-working': 'working',
    };
    const listed = sidebarChats(threads, {
      open: new Set(['closed-in-tab']),
      activityOf: (id) => activity[id] ?? 'idle',
    });
    expect(listed.map((t) => t.id)).toEqual(['closed-working', 'closed-in-tab', 'open']);
  });
});
