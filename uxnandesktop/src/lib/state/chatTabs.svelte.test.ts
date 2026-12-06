/**
 * Chat tabs in the tab model: a chat is a pointer to a bridge thread, so what
 * the layout keeps across a restart is that pointer — and one thread is shown
 * in one tab, not a pile of twins.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { installFakeBackend } from '../../test/tauri';
import { terminals, tabDisplayTitle, GLOBAL_WORKSPACE, type ChatTab } from '$lib/state/terminals.svelte';
import { chat } from '$lib/bridge/chat.svelte';

function chatTabs(): ChatTab[] {
  return [...terminals.tabsWithWorkspace()]
    .map(({ tab }) => tab)
    .filter((tab): tab is ChatTab => tab.kind === 'chat');
}

beforeEach(() => {
  installFakeBackend();
  terminals.root = null;
  terminals.setWorkspace(GLOBAL_WORKSPACE);
});

describe('chat tabs', () => {
  it('opens a new chat in a folder, with the launcher’s agent preselected', () => {
    const id = terminals.openChat({ cwd: '/repo', agentId: 'codex' });
    const tab = chatTabs().find((t) => t.id === id);
    expect(tab).toMatchObject({ kind: 'chat', cwd: '/repo', agentId: 'codex' });
    expect(tab?.threadId).toBeUndefined();
  });

  it('focuses the tab already showing a thread instead of opening a twin', () => {
    const first = terminals.openChat({ cwd: '/repo', threadId: 'th-1' });
    terminals.openFile('/repo/README.md', '/repo');
    const again = terminals.openChat({ cwd: '/repo', threadId: 'th-1' });
    expect(again).toBe(first);
    expect(chatTabs().filter((t) => t.threadId === 'th-1')).toHaveLength(1);
  });

  it('binds the thread its first message started, and keeps it across a restart', () => {
    const id = terminals.openChat({ cwd: '/repo' });
    terminals.bindChatThread(id, 'th-2');
    const saved = terminals.serialize();
    expect(JSON.stringify(saved)).toContain('"kind":"chat"');
    terminals.root = null;
    terminals.restore(saved, {});
    const restored = chatTabs();
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ kind: 'chat', cwd: '/repo', threadId: 'th-2' });
  });

  it('is titled by its bridge thread, which every client renames alike', () => {
    const id = terminals.openChat({ cwd: '/repo', threadId: 'th-3' });
    const tab = chatTabs().find((t) => t.id === id)!;
    chat.apply({
      method: 'stream/thread/updated',
      params: {
        thread: {
          id: 'th-3',
          projectId: 'p',
          title: 'Renamed on the phone',
          status: 'active',
          turnCount: 1,
          createdAt: 1,
          updatedAt: 2,
        },
      },
    });
    expect(tabDisplayTitle(tab)).toBe('Renamed on the phone');
  });
});

describe('closing a chat tab', () => {
  it('closes its conversation for every device; a tab with no conversation yet sends nothing', async () => {
    const backend = installFakeBackend({ bridge_call: () => ({}) });
    const id = terminals.openChat({ cwd: '/repo', threadId: 'th-close' });
    const fresh = terminals.openChat({ cwd: '/repo' });
    const group = terminals.root?.kind === 'group' ? terminals.root.id : '';
    await terminals.closeTab(group, id);
    await terminals.closeTab(group, fresh);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const sent = backend.calls
      .filter((c) => c.command === 'bridge_call')
      .map((c) => c.args as { method: string; params: { threadId: string } });
    expect(sent.map((c) => c.method)).toEqual(['thread/close']);
    expect(sent[0]!.params.threadId).toBe('th-close');
    expect(chatTabs()).toHaveLength(0);
  });

  it('dates the tab when it opens, and again when it is opened once more', async () => {
    const id = terminals.openChat({ cwd: '/repo', threadId: 'th-date' });
    const first = chatTabs().find((t) => t.id === id)!.openedAt;
    expect(first).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 5));
    terminals.openChat({ cwd: '/repo', threadId: 'th-date' });
    expect(chatTabs().find((t) => t.id === id)!.openedAt).toBeGreaterThan(first);
    const saved = terminals.serialize();
    expect(JSON.stringify(saved)).toContain('"openedAt"');
  });

  it('removes the tabs of a conversation closed elsewhere without sending anything', () => {
    const backend = installFakeBackend({ bridge_call: () => ({}) });
    terminals.openChat({ cwd: '/repo', threadId: 'th-gone' });
    terminals.openChat({ cwd: '/repo', threadId: 'th-stays' });
    terminals.closeChatTabsOf('th-gone', undefined);
    expect(chatTabs().map((t) => t.threadId)).toEqual(['th-stays']);
    expect(backend.calls.filter((c) => c.command === 'bridge_call')).toHaveLength(0);
  });
});

describe('a terminal selection sent to chat', () => {
  function terminalWith(selection: string): string {
    const id = terminals.create({ cwd: '/repo' });
    terminals.registerController(id, {
      copy: () => {},
      paste: async () => {},
      hasSelection: () => selection.length > 0,
      focus: () => {},
      clear: () => {},
      restart: async () => {},
      find: () => {},
      selection: () => selection,
    });
    return id;
  }

  it('quotes it into the chat used most recently, through its composer', () => {
    const older = terminals.openChat({ cwd: '/repo', threadId: 'th-a' });
    const newer = terminals.openChat({ cwd: '/repo', threadId: 'th-b' });
    const quoted: string[] = [];
    terminals.registerChatController(newer, { quote: (text) => quoted.push(text) });
    const term = terminalWith('$ npm test\nok  ');
    expect(terminals.sendSelectionToChat(term)).toBe(true);
    expect(quoted).toEqual(['```text\n$ npm test\nok\n```']);
    expect(terminals.activeTabId()).toBe(newer);
    expect(chatTabs().find((t) => t.id === older)?.draft).toBeUndefined();
  });

  it('opens a chat in the terminal folder when the workspace has none, with the quote as its draft', () => {
    const term = terminalWith('error: boom');
    expect(terminals.sendSelectionToChat(term)).toBe(true);
    const [tab] = chatTabs();
    expect(tab).toMatchObject({ cwd: '/repo', draft: '```text\nerror: boom\n```' });
    expect(terminals.activeTabId()).toBe(tab!.id);
  });

  it('does nothing without a selection', () => {
    const term = terminalWith('');
    expect(terminals.sendSelectionToChat(term)).toBe(false);
    expect(chatTabs()).toHaveLength(0);
  });
});

describe('the find shortcut', () => {
  it('opens the find bar of the chat the active region shows', async () => {
    const { runAppAction } = await import('$lib/keyboard/run');
    const id = terminals.openChat({ cwd: '/repo', threadId: 'th-find' });
    let opened = 0;
    terminals.registerChatController(id, { find: () => (opened += 1), quote: () => {} });
    expect(runAppAction('findInPane')).toBe(true);
    expect(opened).toBe(1);
  });

  it('lets the key go on where there is nothing to search', async () => {
    const { runAppAction } = await import('$lib/keyboard/run');
    const id = terminals.openChat({ cwd: '/repo' });
    terminals.registerChatController(id, { quote: () => {} });
    expect(runAppAction('findInPane')).toBe(false);
  });
});
