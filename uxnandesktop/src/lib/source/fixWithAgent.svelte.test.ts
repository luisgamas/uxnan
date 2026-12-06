/**
 * "Fix with agent" against the fake backend: what it reads from the neutral
 * source API, and where the prompt lands when no chat runs in the worktree yet
 * (a new chat, the prompt in its composer, nothing sent on the person's
 * behalf).
 */

import { beforeEach, describe, expect, it } from "vitest";

import { installFakeBackend } from "../../test/tauri";
import { GITHUB_CAPS, GITLAB_CAPS } from "../../test/source";
import { terminals } from "$lib/state/terminals.svelte";
import { projects } from "$lib/state/projects.svelte";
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
  it("opens a new chat in the worktree with the prompt unsent when none runs there", async () => {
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
