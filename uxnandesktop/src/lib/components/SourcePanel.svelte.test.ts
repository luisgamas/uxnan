/**
 * The dock's source surface, tested for the one thing a *background* refresh
 * must never do: take something away from the user.
 *
 * The bug this locks down was reported from real use — open "Create PR", write a
 * description, pause to re-read it, and the panel blinks back to a spinner with
 * everything typed gone. It had nothing to do with PRs: the panel gated its whole
 * body on `source.contextLoading`, a flag the 45-second poll raises on every tick,
 * so each tick unmounted the body and re-created it empty. A refresh may add
 * information; it may not destroy what is on screen.
 *
 * These mount the real component against the fake backend and drive the store the
 * way the poll does, so they fail against the old markup rather than against a
 * paraphrase of it.
 */

import { beforeEach, describe, expect, it } from "vitest";

import { mountWithProviders, until } from "../../test/render";
import { sourceControl } from "$lib/state/source.svelte";
import { projects } from "$lib/state/projects.svelte";
import type {
  ProviderCapabilities,
  SourceContext,
  SourceProviderId,
  SourceProviderStatus,
} from "$lib/types";
import SourcePanel from "./SourcePanel.svelte";

const WORKTREE = "C:/repos/uxnan";

const GITHUB_CAPS: ProviderCapabilities = {
  changeRequests: true,
  changeWrite: true,
  reviewVerdicts: ["approve", "request-changes", "comment"],
  reviewThreads: true,
  reviewers: true,
  draft: true,
  merge: true,
  updateBranch: ["merge", "rebase"],
  autoMerge: true,
  adminBypass: true,
  workItems: true,
  workItemWrite: true,
  linkedBranches: true,
  labels: true,
  assignees: true,
  pipelines: true,
  pipelineRerun: true,
  pipelineRerunFailed: true,
  pipelineCancel: true,
  notifications: true,
  rateLimit: true,
  clone: true,
};

const CONTEXT: SourceContext = {
  provider: "github",
  repository: {
    host: "github.com",
    namespace: "luisgamas",
    name: "uxnan",
    fullPath: "luisgamas/uxnan",
    webUrl: "https://github.com/luisgamas/uxnan",
  },
  branch: "feat/thing",
  changeRequest: null,
  capabilities: GITHUB_CAPS,
};

/** A self-hosted GitLab project in a subgroup. */
const GITLAB_CONTEXT: SourceContext = {
  provider: "gitlab",
  repository: {
    host: "gitlab.acme.dev",
    namespace: "platform/tools",
    name: "deployer",
    fullPath: "platform/tools/deployer",
    webUrl: "https://gitlab.acme.dev/platform/tools/deployer",
  },
  branch: "feat/thing",
  changeRequest: {
    number: 12,
    title: "Ship the deployer",
    state: "OPEN",
    isDraft: false,
    url: "https://gitlab.acme.dev/platform/tools/deployer/-/merge_requests/12",
    reviewDecision: null,
    mergeable: "MERGEABLE",
    checks: { total: 0, passed: 0, failed: 0, pending: 0, state: "none" },
  },
  capabilities: { ...GITHUB_CAPS, adminBypass: false, reviewers: false, linkedBranches: false },
};

function status(provider: SourceProviderId, signedIn: boolean, installed = true): SourceProviderStatus {
  return {
    provider,
    cliInstalled: installed,
    authenticated: signedIn,
    login: signedIn ? "luisgamas" : null,
    host: signedIn ? (provider === "github" ? "github.com" : "gitlab.acme.dev") : null,
    hosts: [],
    scopes: [],
    message: null,
  };
}

/** The commands the digest reaches for once it has a context. */
const commands = {
  source_pipeline_list: () => [],
  source_change_list: () => [],
  source_work_item_list: () => [],
  source_branches: () => ({
    local: ["main", "feat/thing"],
    remote: ["main"],
    defaultBase: "main",
    current: "feat/thing",
  }),
};

/** Stand the app in `path`, the way selecting a worktree does. Deliberately does
 *  NOT touch the parked drafts — walking between worktrees keeping each one's
 *  half-written PR is the behaviour under test. */
function signedInOn(path: string, context: SourceContext | null = CONTEXT) {
  sourceControl.statuses = { github: status("github", true), gitlab: status("gitlab", true) };
  sourceControl.statusChecked = true;
  sourceControl.context = context;
  sourceControl.contextPath = path;
  sourceControl.contextLoading = false;
  projects.activeWorktreePath = path;
}

beforeEach(() => {
  sourceControl.contextByPath = {};
  sourceControl.changeDrafts = {};
  signedInOn(WORKTREE);
});

describe("SourcePanel — a background refresh preserves what is on screen", () => {
  it("keeps the repo digest rendered while a poll re-reads the context", async () => {
    const { screen } = mountWithProviders(SourcePanel, { commands });
    expect(await screen.findByText("luisgamas/uxnan")).toBeInTheDocument();

    // Exactly what `loadContext` does on every poll tick: raise the in-flight
    // flag while the previous answer stays put.
    sourceControl.contextLoading = true;
    await until(() => true);

    expect(screen.getByText("luisgamas/uxnan")).toBeInTheDocument();
  });

  it("does NOT lose a half-written change request to a poll tick", async () => {
    const { screen, user } = mountWithProviders(SourcePanel, { commands });

    await user.click(await screen.findByRole("button", { name: "Create PR" }));
    const body = await screen.findByPlaceholderText("Description");
    await user.type(body, "Fixes the thing");

    // …the poll fires while the user is re-reading what they wrote.
    sourceControl.contextLoading = true;
    await until(() => true);
    sourceControl.contextLoading = false;
    await until(() => true);

    expect(screen.getByPlaceholderText("Description")).toHaveValue("Fixes the thing");
  });

  it("survives the form being unmounted outright and mounted again", async () => {
    const first = mountWithProviders(SourcePanel, { commands });
    await first.user.click(await first.screen.findByRole("button", { name: "Create PR" }));
    await first.user.type(
      await first.screen.findByPlaceholderText("Description"),
      "Draft that must survive",
    );
    await until(() => sourceControl.changeDraft(`worktree:${WORKTREE}`)?.body === "Draft that must survive");
    first.screen.unmount();

    // A right-panel tab switch, closing the panel, or stepping to another
    // worktree and back all land here: a brand-new component instance.
    const second = mountWithProviders(SourcePanel, { commands });
    expect(await second.screen.findByPlaceholderText("Description")).toHaveValue(
      "Draft that must survive",
    );
  });

  it("forgets the draft when the user cancels — the one way out that discards", async () => {
    const { screen, user } = mountWithProviders(SourcePanel, { commands });
    await user.click(await screen.findByRole("button", { name: "Create PR" }));
    await user.type(await screen.findByPlaceholderText("Description"), "never mind");

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(sourceControl.changeDraft(`worktree:${WORKTREE}`)).toBeNull();
    expect(await screen.findByRole("button", { name: "Create PR" })).toBeInTheDocument();
  });

  it("keeps each worktree's draft to itself", async () => {
    const { screen, user } = mountWithProviders(SourcePanel, { commands });
    await user.click(await screen.findByRole("button", { name: "Create PR" }));
    await user.type(await screen.findByPlaceholderText("Description"), "for uxnan");
    await until(() => sourceControl.changeDraft(`worktree:${WORKTREE}`)?.body === "for uxnan");

    signedInOn("C:/repos/other");
    expect(sourceControl.changeDraft("worktree:C:/repos/other")).toBeNull();
    expect(sourceControl.changeDraft(`worktree:${WORKTREE}`)?.body).toBe("for uxnan");
  });

  it("still says there is no provider when a worktree really has no context", async () => {
    signedInOn(WORKTREE, null);
    const { screen } = mountWithProviders(SourcePanel, { commands });
    expect(
      await screen.findByText("This worktree has no `origin` remote on a provider."),
    ).toBeInTheDocument();
  });
});

describe("SourcePanel — which provider, in its own words", () => {
  it("names GitHub and speaks of pull requests", async () => {
    const { screen } = mountWithProviders(SourcePanel, { commands });
    expect(await screen.findByTestId("source-provider")).toHaveTextContent("GitHub");
    expect(screen.getByRole("button", { name: "Create PR" })).toBeInTheDocument();
    expect(screen.getByText("Pull requests")).toBeInTheDocument();
  });

  it("names a self-hosted GitLab with its host, and its merge request as !12", async () => {
    signedInOn(WORKTREE, GITLAB_CONTEXT);
    const { screen } = mountWithProviders(SourcePanel, { commands });
    const header = await screen.findByTestId("source-provider");
    expect(header).toHaveTextContent("GitLab");
    expect(header).toHaveTextContent("Self-hosted at gitlab.acme.dev");
    expect(screen.getByText("platform/tools/deployer")).toBeInTheDocument();
    expect(screen.getByText(/MR !12/)).toBeInTheDocument();
    expect(screen.getByText("Merge requests")).toBeInTheDocument();
  });

  it("tells a missing glab apart from a signed-out one, with the way out", async () => {
    signedInOn(WORKTREE, GITLAB_CONTEXT);
    sourceControl.statuses = { github: status("github", true), gitlab: status("gitlab", false, false) };
    const { screen } = mountWithProviders(SourcePanel, { commands });
    expect(await screen.findByText("GitLab CLI not found")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install GitLab CLI" })).toBeInTheDocument();

    sourceControl.statuses = { github: status("github", true), gitlab: status("gitlab", false) };
    expect(await screen.findByText("Not signed in to GitLab")).toBeInTheDocument();
    expect(screen.getByText("Run `glab auth login` in a terminal, then refresh.")).toBeInTheDocument();
  });

  it("calls a host no CLI claims an unknown provider and names it", async () => {
    signedInOn(WORKTREE, {
      ...GITLAB_CONTEXT,
      provider: null,
      capabilities: null,
      changeRequest: null,
      repository: { ...GITLAB_CONTEXT.repository, host: "code.acme.dev" },
    });
    const { screen } = mountWithProviders(SourcePanel, { commands });
    expect(await screen.findByTestId("source-unknown")).toHaveTextContent("Unknown provider");
    expect(screen.getByTestId("source-provider")).toHaveTextContent("code.acme.dev");
  });
});
