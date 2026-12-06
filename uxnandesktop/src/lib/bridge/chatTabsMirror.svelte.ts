// Chat tabs and the bridge's open conversations, kept as one (architecture/02a
// §5.8.16). Whether a conversation is open is the bridge's, the same on every
// device: closing a chat tab here closes it everywhere (`terminals.closeTab`),
// and a chat tab is this window saying "open, as of when I was opened". So
// whenever a tab shows a conversation the bridge has closed, the tab asks the
// bridge to reopen it, dated when the tab was opened:
//
// - the close was older — made before the tab was opened, or the one-time
//   close of conversations idle since before closing existed (dated weakest):
//   the reopen wins and the conversation is open again everywhere;
// - the close was newer — the phone, another window or an agent closed it
//   after: it wins, and the tab closes here too. A tab holding unsent text
//   stays (nothing the person typed is thrown away); it is open here only.
//
// The same rule runs after a restart, after a gap and on every notification —
// never trusting that each one arrived, and never undoing a newer decision.

import { untrack } from 'svelte';
import type { Thread } from '$shared/models/thread';
import type { TargetId } from '$lib/target';
import { LOCAL_TARGET } from '$lib/target';
import { terminals, type ChatTab } from '$lib/state/terminals.svelte';
import { chatFor, chatIfAny } from './chat.svelte';

/** A chat tab bound to a conversation, as the mirror reads it. */
export interface ShownChat {
  tabId: string;
  threadId: string;
  target: TargetId;
  openedAt: number;
  /** It holds unsent text: never closed from elsewhere. */
  keep: boolean;
}

/** One key per conversation per machine. */
function keyOf(target: TargetId, threadId: string): string {
  return `${target}\n${threadId}`;
}

/** The bound chat tabs, from the tab model (reactive when read in an effect). */
export function shownChats(tabs: Iterable<ChatTab>): ShownChat[] {
  const out: ShownChat[] = [];
  for (const tab of tabs) {
    if (!tab.threadId) continue;
    out.push({
      tabId: tab.id,
      threadId: tab.threadId,
      target: tab.target ?? LOCAL_TARGET,
      openedAt: tab.openedAt,
      keep: (tab.draft?.trim().length ?? 0) > 0 || (tab.rescued?.length ?? 0) > 0,
    });
  }
  return out;
}

/**
 * The tabs whose conversation the bridge has closed and that have not asked
 * yet: each asks for a reopen. [declined] holds, per conversation, the
 * `openedAt` of a tab kept open over a newer close (it holds unsent text) —
 * it is not asked again until it is opened again.
 */
export function tabsToReopen(
  shown: readonly ShownChat[],
  threadOf: (target: TargetId, threadId: string) => Thread | undefined,
  declined: ReadonlyMap<string, number>,
): ShownChat[] {
  return shown.filter((s) => {
    if (threadOf(s.target, s.threadId)?.status !== 'closed') return false;
    return declined.get(keyOf(s.target, s.threadId)) !== s.openedAt;
  });
}

export class ChatTabsMirror {
  readonly #inFlight = new Set<string>();
  readonly #declined = new Map<string, number>();
  #stop: (() => void) | undefined;

  /** Keep every chat tab and its conversation's open state as one (once). */
  start(): void {
    if (this.#stop) return;
    this.#stop = $effect.root(() => {
      $effect(() => {
        const shown = shownChats(
          [...terminals.tabsWithWorkspace()]
            .map(({ tab }) => tab)
            .filter((t): t is ChatTab => t.kind === 'chat'),
        );
        const due = tabsToReopen(
          shown,
          (target, id) => chatIfAny(target)?.threads.get(id),
          this.#declined,
        );
        untrack(() => {
          for (const chat of due) void this.#reconcile(chat);
        });
      });
    });
  }

  stop(): void {
    this.#stop?.();
    this.#stop = undefined;
  }

  async #reconcile(shown: ShownChat): Promise<void> {
    const key = keyOf(shown.target, shown.threadId);
    if (this.#inFlight.has(key)) return;
    this.#inFlight.add(key);
    try {
      const thread = await chatFor(shown.target).reopen(shown.threadId, shown.openedAt);
      if (thread.status !== 'closed') return;
      // A newer close won: the tab follows it — unless it holds unsent text.
      const tab = terminals.findTab(shown.tabId);
      if (tab?.kind !== 'chat' || tab.threadId !== shown.threadId) return;
      const [current] = shownChats([tab]);
      if (current?.keep) {
        this.#declined.set(key, tab.openedAt);
        return;
      }
      terminals.closeChatTabsOf(shown.threadId, shown.target);
    } catch {
      /* not reached: the next sync asks again */
    } finally {
      this.#inFlight.delete(key);
    }
  }
}

export const chatTabsMirror = new ChatTabsMirror();
