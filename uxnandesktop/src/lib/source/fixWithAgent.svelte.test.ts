/**
 * "Fix with agent" against the fake backend: what it reads from the neutral
 * source API, and where the prompt lands when no chat runs in the worktree yet
 * — a chat started with the default agent and the prompt sent (the default),
 * or the prompt left in a new chat's composer when the person chose to only
 * prepare it, or when there is no agent to start.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installFakeBackend } from "../../test/tauri";
import { GITHUB_CAPS, GITLAB_CAPS } from "../../test/source";
import { terminals } from "$lib/state/terminals.svelte";
import { projects } from "$lib/state/projects.svelte";
import { app } from "$lib/state/app.svelte";
import { chat } from "$lib/bridge/chat.svelte";
import type { Thread } from "$shared/models/thread";
import { fixWithAgent, gatherFixInput, worktreeOnBranch } from "./fixWithAgent";
import type { ChangeRequestDetail } from "$lib/types";

const WORKTREE = "C:/repos/app-fix";

function detail(over: Partial<ChangeRequestDetail> = {}): ChangeRequestDetail {
  return {
    number: 12,
    title: "Ship the deployer",
    body: "",
    state: "OPEN",
    isDraft: false,
    url: "https://gitlab.com/group/sub/app/-/merge_requests/12",
    author: "dev",
    baseBranch: "main",
    headBranch: "feat/deployer",
    additions: 1,
    deletions: 0,
    changedFiles: 1,
    mergeable: "MERGEABLE",
    mergeStateStatus: "BLOCKED",
    reviewDecision: null,
    createdAt: null,
    updatedAt: null,
    labels: [],
    files: [],
    checks: [
      { name: "job-1", bucket: "fail", link: "https://gitlab.com/x/-/jobs/1", workflow: "test" },
      { name: "job-2", bucket: "pass", link: null, workflow: "test" },
    ],
    checksSummary: { total: 2, passed: 1, failed: 1, pending: 0, state: "failure" },
    reviewers: [],
    reviews: [],
    comments: [],
    commits: [],
    ...over,
  };
}

const commands = {
  source_change_view: () => detail(),
  source_pipeline_list: () => [
    {
      id: 3158,
      name: "Pipeline",
      title: "feat/deployer",
      status: "completed",
      conclusion: "failure",
      branch: "feat/deployer",
      workflow: null,
      event: "push",
      createdAt: null,
      url: "https://gitlab.com/x/-/pipelines/3158",
    },
  ],
  source_pipeline_log: () => "== job-1 ==\nerror: assertion failed",
  source_review_threads: () => [
    {
      id: "d1",
      path: "src/deploy.ts",
      line: 40,
      outdated: false,
      url: null,
      comments: [{ author: "rev", body: "Handle the timeout", createdAt: null }],
    },
  ],
};

/** The chat tabs open anywhere. */
function chatTabs() {
  return [...terminals.tabsWithWorkspace()].map((t) => t.tab).filter((t) => t.kind === "chat");
}

beforeEach(async () => {
  for (const tab of chatTabs()) await terminals.closeTabAnywhere(tab.id);
});

afterEach(() => {
  vi.restoreAllMocks();
  chat.agents = [];
  delete app.settings.sourceControl;
});

const REQUEST = {
  readPath: WORKTREE,
  worktreePath: WORKTREE,
  provider: "gitlab" as const,
  capabilities: GITLAB_CAPS,
  number: 12,
  scope: "all" as const,
};

/** The bridge offers these agents; starting a chat answers [threadId]. */
function bridgeWith(agents: string[], threadId = "th-fix") {
  chat.agents = agents.map((agentId) => ({ agentId, available: true }) as (typeof chat.agents)[number]);
  const started = vi.spyOn(chat, "startThread").mockResolvedValue({
    id: threadId,
    projectId: "p",
    title: "t",
    status: "active",
    turnCount: 0,
    createdAt: 1,
    updatedAt: 1,
    cwd: WORKTREE,
  } as Thread);
  const sent = vi.spyOn(chat, "send").mockResolvedValue();
  return { started, sent };
}

describe("gatherFixInput", () => {
  it("reads the failed run's log and the threads through the neutral API", async () => {
    const backend = installFakeBackend(commands);
    const input = await gatherFixInput({
      readPath: WORKTREE,
      worktreePath: WORKTREE,
      provider: "gitlab",
      capabilities: GITLAB_CAPS,
      number: 12,
      scope: "all",
    });

    expect(input.ref).toBe("!12");
    expect(input.changeNoun).toBe("merge request");
    expect(input.failingChecks.map((c) => c.name)).toEqual(["job-1"]);
    expect(input.log).toContain("assertion failed");
    expect(input.logSource).toBe("pipeline 3158");
    expect(input.threads).toHaveLength(1);
    expect(backend.lastCallTo("source_pipeline_list")?.args).toMatchObject({ branch: "feat/deployer" });
    expect(backend.lastCallTo("source_pipeline_log")?.args).toMatchObject({ runId: "3158", failed: true });
  });

  it("asks only for what the scope and the provider allow", async () => {
    const backend = installFakeBackend(commands);
    const input = await gatherFixInput({
      readPath: WORKTREE,
      worktreePath: WORKTREE,
      provider: "github",
      capabilities: { ...GITHUB_CAPS, reviewThreads: false },
      number: 7,
      scope: "threads",
    });
    expect(input.failingChecks).toEqual([]);
    expect(input.threads).toEqual([]);
    expect(backend.lastCallTo("source_review_threads")).toBeUndefined();
    expect(backend.lastCallTo("source_pipeline_log")).toBeUndefined();
  });
});

describe("fixWithAgent", () => {
  it("with no agent to start, opens a new chat with the prompt unsent", async () => {
    installFakeBackend({
      ...commands,
      bridge_status: () => ({ state: "connected" }),
    });
    const outcome = await fixWithAgent({
      readPath: WORKTREE,
      worktreePath: WORKTREE,
      provider: "gitlab",
      capabilities: GITLAB_CAPS,
      number: 12,
      scope: "all",
    });
    expect(outcome).toBe("drafted");
    const tab = chatTabs().find((t) => t.kind === "chat" && t.cwd === WORKTREE);
    expect(tab && tab.kind === "chat" ? tab.draft : "").toContain("merge request !12");
    // Opened for the person to send — never sent for them.
    expect(tab && tab.kind === "chat" ? tab.threadId : "x").toBeUndefined();
  });

  it("by default starts a chat with the default agent and sends the prompt", async () => {
    installFakeBackend({ ...commands, bridge_status: () => ({ state: "connected" }) });
    const { started, sent } = bridgeWith(["codex", "claude-code"]);
    const outcome = await fixWithAgent(REQUEST);
    expect(outcome).toBe("started");
    // No desktop default agent set: the first installed one, as the new-chat setup picks.
    expect(started).toHaveBeenCalledWith({ cwd: WORKTREE, agentId: "codex" });
    expect(sent.mock.calls[0]?.[0]).toBe("th-fix");
    expect(sent.mock.calls[0]?.[1]).toContain("merge request !12");
  });

  it("only prepares the prompt when the person chose that", async () => {
    installFakeBackend({ ...commands, bridge_status: () => ({ state: "connected" }) });
    const { started, sent } = bridgeWith(["codex"]);
    app.settings.sourceControl = { fixWithAgent: "prepare" };
    expect(await fixWithAgent(REQUEST)).toBe("drafted");
    expect(started).not.toHaveBeenCalled();
    expect(sent).not.toHaveBeenCalled();
    const tab = chatTabs().find((t) => t.kind === "chat" && t.cwd === WORKTREE);
    expect(tab && tab.kind === "chat" ? tab.draft : "").toContain("merge request !12");
  });

  it("says there is nothing to fix when checks pass and no thread is open", async () => {
    installFakeBackend({
      ...commands,
      source_change_view: () =>
        detail({ checks: [], checksSummary: { total: 0, passed: 0, failed: 0, pending: 0, state: "none" } }),
      source_review_threads: () => [],
    });
    const outcome = await fixWithAgent({
      readPath: WORKTREE,
      worktreePath: WORKTREE,
      provider: "github",
      capabilities: GITHUB_CAPS,
      number: 7,
      scope: "all",
    });
    expect(outcome).toBe("nothing");
  });

  it("finds the worktree checked out on the change's branch", () => {
    projects.worktreesByRepo = {
      r1: [
        { path: "C:/repos/app", branch: "main", head: null, isMain: true },
        { path: WORKTREE, branch: "feat/deployer", head: null, isMain: false },
      ],
    };
    expect(worktreeOnBranch("r1", "feat/deployer")).toBe(WORKTREE);
    expect(worktreeOnBranch("r1", "other")).toBeNull();
    expect(worktreeOnBranch(null, "feat/deployer")).toBeNull();
  });
});
