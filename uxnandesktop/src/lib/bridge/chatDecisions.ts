// Closing a conversation while its bridge cannot hear it (architecture/02a
// §5.8.16–17, "every surface works on its own"): closing a chat tab here is
// the person deciding they are done with that conversation for now, on every
// device. When the bridge is out of reach the decision is kept here, durably,
// with when it was made, and sent on the next sync — dated by its age, so the
// bridge lets a later decision made elsewhere win. Never silently dropped,
// never silently reverted.
//
// Per machine (`TargetId`) and best-effort like the outbox: the bridge owns
// the conversation; this holds only what has not reached it yet.

import type { TargetId } from '$lib/target';

const KEY = 'uxnan.chat.decisions';

/** The longest age the bridge accepts (`ActionAgeMs`: at most a year). */
export const MAX_DECISION_AGE_MS = 365 * 24 * 60 * 60 * 1000;

/** A close the bridge has not heard yet. */
export interface ChatDecision {
  threadId: string;
  kind: 'close';
  /** When it was decided, on this machine's clock (epoch ms). */
  at: number;
}

type Stored = Record<string, ChatDecision[]>;

function readAll(): Stored {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Stored) : {};
  } catch {
    return {};
  }
}

function writeAll(all: Stored): void {
  try {
    if (Object.keys(all).length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: the decision is still sent while this run lasts */
  }
}

function isDecision(value: unknown): value is ChatDecision {
  const d = value as Partial<ChatDecision> | null;
  return (
    !!d && typeof d.threadId === 'string' && d.kind === 'close' && typeof d.at === 'number'
  );
}

/** The decisions [target]'s bridge has not heard yet, oldest first. */
export function pendingDecisions(target: TargetId): ChatDecision[] {
  const list = readAll()[target];
  return Array.isArray(list) ? list.filter(isDecision).sort((a, b) => a.at - b.at) : [];
}

/** Keep [decision] until its bridge has it. It replaces any earlier one on the
 *  same conversation: the newer decision is the person's. */
export function recordDecision(target: TargetId, decision: ChatDecision): void {
  const all = readAll();
  all[target] = [...pendingDecisions(target).filter((d) => d.threadId !== decision.threadId), decision];
  writeAll(all);
}

/** The bridge has [threadId]'s decision (or refused it, or a newer one on that
 *  conversation replaced it): it is no longer pending. */
export function forgetDecision(target: TargetId, threadId: string): void {
  const all = readAll();
  const left = pendingDecisions(target).filter((d) => d.threadId !== threadId);
  if (left.length > 0) all[target] = left;
  else delete all[target];
  writeAll(all);
}

/** How long ago [at] was, as the bridge accepts an age (`ActionAgeMs`). */
export function decisionAge(at: number, now: number): number {
  return Math.min(MAX_DECISION_AGE_MS, Math.max(0, Math.round(now - at)));
}
