/**
 * A chat tab keeps its conversation open on every device as of when it was
 * opened, and follows a close made after that on another one.
 */

import { describe, expect, it } from 'vitest';
import type { Thread } from '$shared/models/thread';
import type { ChatTab } from '$lib/state/terminals.svelte';
import { shownChats, tabsToReopen } from './chatTabsMirror.svelte';

function tab(id: string, extra: Partial<ChatTab> = {}): ChatTab {
  return { kind: 'chat', id, title: id, cwd: '/repo', openedAt: 100, ...extra };
}

function thread(id: string, status: Thread['status']): Thread {
  return { id, projectId: 'p', title: id, status, turnCount: 1, createdAt: 1, updatedAt: 2 };
}

describe('chat tabs and open conversations', () => {
  it('reads the bound tabs, with the ones holding unsent text marked to keep', () => {
    const shown = shownChats([
      tab('new'),
      tab('a', { threadId: 'th-a' }),
      tab('b', { threadId: 'th-b', target: 'ssh:h1', draft: '  half a thought ' }),
      tab('c', { threadId: 'th-c', rescued: ['earlier'] }),
    ]);
    expect(shown).toEqual([
      { tabId: 'a', threadId: 'th-a', target: 'local', openedAt: 100, keep: false },
      { tabId: 'b', threadId: 'th-b', target: 'ssh:h1', openedAt: 100, keep: true },
      { tabId: 'c', threadId: 'th-c', target: 'local', openedAt: 100, keep: true },
    ]);
  });

  it('asks a reopen only for a tab whose conversation the bridge has closed', () => {
    const threads: Record<string, Thread> = {
      'th-open': thread('th-open', 'active'),
      'th-closed': thread('th-closed', 'closed'),
      'th-archived': thread('th-archived', 'archived'),
    };
    const shown = shownChats([
      tab('1', { threadId: 'th-open' }),
      tab('2', { threadId: 'th-closed' }),
      tab('3', { threadId: 'th-archived' }),
      tab('4', { threadId: 'th-unknown' }),
    ]);
    const due = tabsToReopen(shown, (_target, id) => threads[id], new Map());
    expect(due.map((s) => s.tabId)).toEqual(['2']);
  });

  it('does not ask again for a tab kept over a newer close, until it is opened again', () => {
    const closed = (_target: string, id: string) => thread(id, 'closed');
    const declined = new Map([['local\nth-1', 100]]);
    expect(tabsToReopen(shownChats([tab('1', { threadId: 'th-1' })]), closed, declined)).toEqual([]);
    const reopened = shownChats([tab('1', { threadId: 'th-1', openedAt: 200 })]);
    expect(tabsToReopen(reopened, closed, declined).map((s) => s.tabId)).toEqual(['1']);
  });
});
