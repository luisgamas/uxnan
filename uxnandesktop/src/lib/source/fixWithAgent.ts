// "Fix with agent" — gather what a change request needs fixed (failing checks
// with the failed jobs' log tail, unresolved review threads) through the
// neutral source API, build ONE bounded prompt (`fixPrompt.ts`) and hand it to
// the worktree's agent chat.
//
// Where the prompt goes follows Settings → Source control → "When fixing with
// an agent" (`sourceControl.fixWithAgent`):
// - a chat already running in that worktree receives the prompt as a message
//   either way (it queues behind a busy turn, like anything typed there);
// - otherwise, `start` (the default) starts a chat there with the workspace's
//   default agent (the new-chat setup's own rule, `startingAgent`) and sends
//   the prompt; `prepare` — or no agent to start — opens a new chat with the
//   prompt in its composer for the person to review and send.
// Nothing here resolves a review thread, pushes or merges; the prompt tells
// the agent not to either.
//
// FOR-DEV: an agent running in a terminal tab, and the phone, are not offered
// this yet — delivery is to the bridge's agent chat only (`FOR-DEV.md` →
// *Fix with agent*: a `pty_paste_submit` route and a bridge method).

import {
  sourceChangeView,
  sourcePipelineList,
  sourcePipelineLog,
  sourceReviewThreads,
} from "$lib/api";
import { chat } from "$lib/bridge/chat.svelte";
import { bridgeAgentForCommand, startingAgent } from "$lib/bridge/agents";
import { app } from "$lib/state/app.svelte";
import { projects } from "$lib/state/projects.svelte";
import { terminals } from "$lib/state/terminals.svelte";
import type { ProviderCapabilities, ReviewThread, SourceProviderId } from "$lib/types";
import { buildFixPrompt, hasSomethingToFix, type FixPromptInput } from "./fixPrompt";
import { changeRef, sourceTerms } from "./presentation";

/** What to hand over: the failing checks, the unresolved threads, or both. */
export type FixScope = "checks" | "threads" | "all";

export interface FixRequest {
  /** Where the provider is asked (the project or the worktree path). */
  readPath: string;
  /** The worktree the agent works in (on the change's head branch). */
  worktreePath: string;
  provider: SourceProviderId | null;
  capabilities: ProviderCapabilities | null;
  number: number;
  scope: FixScope;
}

/** How the prompt reached the agent: `sent` to a chat already running there,
 *  `started` a new chat with it, `drafted` into a new chat's composer. */
export type FixOutcome = "sent" | "started" | "drafted" | "nothing";

/** Read everything the prompt needs. Each read degrades on its own: a
 *  provider that cannot list threads still gets its failing checks fixed. */
export async function gatherFixInput(req: FixRequest): Promise<FixPromptInput> {
  const n = String(req.number);
  const detail = await sourceChangeView(req.readPath, n);
  const wantChecks = req.scope !== "threads";
  const wantThreads = req.scope !== "checks" && !!req.capabilities?.reviewThreads;
  const failingChecks = wantChecks ? detail.checks.filter((c) => c.bucket === "fail") : [];

  let log: string | null = null;
  let logSource: string | null = null;
  if (wantChecks && failingChecks.length > 0 && req.capabilities?.pipelines && detail.headBranch) {
    try {
      const runs = await sourcePipelineList(req.readPath, detail.headBranch, 10);
      const failed = runs.find((r) => r.conclusion === "failure");
      if (failed) {
        log = await sourcePipelineLog(req.readPath, String(failed.id), true);
        const terms = sourceTerms(req.provider);
        logSource = `${terms.pipeline} ${failed.id}${failed.workflow ? `, ${failed.workflow}` : ""}`;
      }
    } catch {
      // The check names alone still say what to fix.
    }
  }

  let threads: ReviewThread[] = [];
  if (wantThreads) {
    try {
      threads = await sourceReviewThreads(req.readPath, n);
    } catch {
      threads = [];
    }
  }

  return {
    changeNoun: sourceTerms(req.provider).change,
    ref: changeRef(req.provider, detail.number),
    title: detail.title,
    url: detail.url,
    branch: detail.headBranch,
    failingChecks,
    log,
    logSource,
    threads,
  };
}

/** Hand `prompt` to the agent chat of `worktreePath`, as the person's
 *  setting says (`start` unless they chose to only prepare it). */
export async function deliverToAgentChat(worktreePath: string, prompt: string): Promise<FixOutcome> {
  const running = terminals.chatTabIn(worktreePath);
  if (running) {
    projects.openChatAt(worktreePath, { threadId: running.threadId });
    app.closeSource();
    await chat.send(running.threadId, prompt);
    return "sent";
  }
  const preferred = bridgeAgentForCommand(app.defaultAgent()?.command);
  const start = (app.settings.sourceControl?.fixWithAgent ?? "start") === "start";
  const agentId = start ? startingAgent(chat.agents, [preferred]) : undefined;
  if (agentId) {
    const thread = await chat.startThread({ cwd: worktreePath, agentId });
    projects.openChatAt(worktreePath, { threadId: thread.id });
    app.closeSource();
    // The conversation is empty on the bridge: its first page is known.
    chat.conversation(thread.id).loaded = true;
    await chat.send(thread.id, prompt);
    return "started";
  }
  projects.openChatAt(worktreePath, { draft: prompt, ...(preferred ? { agentId: preferred } : {}) });
  app.closeSource();
  return "drafted";
}

/** Gather, build and deliver. `nothing` when there is nothing to fix. */
export async function fixWithAgent(req: FixRequest): Promise<FixOutcome> {
  const input = await gatherFixInput(req);
  if (!hasSomethingToFix(input)) return "nothing";
  return deliverToAgentChat(req.worktreePath, buildFixPrompt(input));
}

/** The worktree checked out on `branch` in a project, if any — where an agent
 *  fixing that change request must work. */
export function worktreeOnBranch(repoId: string | null, branch: string | null): string | null {
  if (!repoId || !branch) return null;
  return projects.worktreesOf(repoId).find((w) => w.branch === branch)?.path ?? null;
}
