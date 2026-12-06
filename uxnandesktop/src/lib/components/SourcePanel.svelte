<script lang="ts">
  // The dock's source surface — a narrow, worktree-scoped digest of the repo the
  // active worktree belongs to, on whichever provider hosts it. It first says
  // WHICH provider that is (its mark, its name, a self-hosted host), or that the
  // host is unknown, or that the provider's CLI is missing / signed out — with
  // the install link and sign-in command. Then: the change request for the
  // branch (checks roll-up + quick actions), the repo's latest change requests,
  // CI runs and issues, in the provider's own words (pull vs merge requests,
  // `#12` vs `!12`). Every row is a way *into* the inline source view
  // (`sourceControl.openSection` with a pending detail), so nothing here
  // re-implements a review, a log or an issue thread.
  import { sourceControl } from "$lib/state/source.svelte";
  import { projects } from "$lib/state/projects.svelte";
  import { app } from "$lib/state/app.svelte";
  import { resourceMode } from "$lib/state/resourceMode.svelte";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { iconButton, row, text, surface } from "$lib/design";
  import { sourcePipelineList, sourceChangeList, sourceWorkItemList, openExternal } from "$lib/api";
  import { relTimeLong } from "$lib/relTime";
  import {
    changeStateIcon,
    changeStateIconClass,
    workItemStateIcon,
    workItemStateIconClass,
    pipelineDotClass,
  } from "$lib/source/display";
  import {
    PRESENTATION,
    changeRef,
    isPublicHost,
    providerIcon,
    providerLabel,
    sourceText,
    workItemRef,
  } from "$lib/source/presentation";
  import type { PipelineRun, ChangeRequestListItem, WorkItemListItem } from "$lib/types";
  import { Button } from "$lib/components/ui/button";
  import { TooltipSimple } from "$lib/components/ui/tooltip";
  import CreateChangeForm from "./CreateChangeForm.svelte";
  import FreshnessHint from "./FreshnessHint.svelte";
  import SourceWorktreeDialog from "./SourceWorktreeDialog.svelte";
  import { Icon } from "$lib/components/ui/icon";
  import ExternalLinkIcon from "@hugeicons/core-free-icons/ExternalLinkIcon";
  import RefreshCwIcon from "@hugeicons/core-free-icons/RefreshIcon";
  import ArrowUpRightIcon from "@hugeicons/core-free-icons/ArrowUpRight01Icon";
  import GitBranchPlusIcon from "@hugeicons/core-free-icons/GitBranchPlusIcon";
  import WrenchIcon from "@hugeicons/core-free-icons/Wrench01Icon";
  import { Spinner } from "$lib/components/ui/spinner";
  import { toast, toastError } from "$lib/toast";
  import { fixWithAgent } from "$lib/source/fixWithAgent";

  /** How many items each list shows. A right panel is a digest, not a browser —
   *  the section's own lists are the place to page through everything. */
  const LIMIT = 5;

  let runs = $state<PipelineRun[]>([]);
  let prs = $state<ChangeRequestListItem[]>([]);
  let issues = $state<WorkItemListItem[]>([]);
  let runsLoading = $state(false);
  let prsLoading = $state(false);
  let issuesLoading = $state(false);
  let listsPath = $state<string | null>(null);
  let listSeq = 0;

  // Worktree-from-issue, using the same automatic naming + agent dialog as the
  // section — it owns the issue-develop call.
  let worktreeDialogOpen = $state(false);
  let worktreeIssueNumber = $state<number | null>(null);
  let worktreeIssueTitle = $state("");

  const activePath = $derived(projects.activeWorktreePath);
  // Never render the previous worktree's repo while the next context request is
  // in flight. The store clears on a path change too; this is the view-level
  // invariant that keeps the digest scoped to exactly the active worktree.
  const ctx = $derived(sourceControl.contextPath === activePath ? sourceControl.context : null);
  /** The repo the section should open on — a worktree's own path works for `gh`,
   *  but the section is per *project*, so it gets the project root. */
  const repoPath = $derived(projects.activeRepo?.path ?? null);
  const repoId = $derived(projects.activeRepo?.id ?? null);
  /** The provider (or `null` for an unknown host) and its words. */
  const provider = $derived(ctx?.provider ?? null);
  const st = $derived(sourceText(provider));
  const caps = $derived(ctx?.capabilities ?? null);
  /** The provider's CLI is installed and signed in. */
  const usable = $derived(sourceControl.usable(provider));
  const cliStatus = $derived(sourceControl.statusFor(provider));

  /** The create-PR form's identity. Its contents live in the store under this
   *  key, which is also what keeps the form *open*: a local flag would be reset
   *  by the very remount we're protecting the typing from. */
  const draftKey = $derived(activePath ? `worktree:${activePath}` : null);
  const prDraft = $derived(sourceControl.changeDraft(draftKey));

  /** The three lists are repo-wide (not branch-scoped): this panel answers "what
   *  is happening in this repo", and a branch filter is what made the CI list
   *  show the same handful of runs forever. */
  async function loadLists() {
    const seq = ++listSeq;
    const p = activePath;
    if (p !== listsPath) {
      listsPath = p;
      runs = [];
      prs = [];
      issues = [];
    }
    if (!p || !ctx || !usable) {
      runs = [];
      prs = [];
      issues = [];
      runsLoading = false;
      prsLoading = false;
      issuesLoading = false;
      return;
    }
    runsLoading = true;
    prsLoading = true;
    issuesLoading = true;
    // Independent results, applied atomically only if this is still the newest
    // request for the same worktree. This closes the A → B → A stale-response
    // race without making one failed list blank the other two.
    const none = Promise.resolve([] as never[]);
    const [nextRuns, nextPrs, nextIssues] = await Promise.allSettled([
      caps?.pipelines ? sourcePipelineList(p, null, LIMIT) : none,
      caps?.changeRequests ? sourceChangeList(p, "all", null, LIMIT) : none,
      caps?.workItems ? sourceWorkItemList(p, "all", null, LIMIT) : none,
    ]);
    if (seq !== listSeq || activePath !== p) return;
    runs = nextRuns.status === "fulfilled" ? nextRuns.value : [];
    prs = nextPrs.status === "fulfilled" ? nextPrs.value : [];
    issues = nextIssues.status === "fulfilled" ? nextIssues.value : [];
    runsLoading = false;
    prsLoading = false;
    issuesLoading = false;
  }

  // Reload after every successful context poll, not only when the branch name
  // changes: PRs, CI and issues can change while the checked-out branch stays
  // exactly the same. Wait for the matching context load to settle first.
  $effect(() => {
    void activePath;
    void usable;
    void sourceControl.contextRevision;
    if (activePath && (sourceControl.contextPath !== activePath || sourceControl.contextLoading)) return;
    void loadLists();
  });

  async function refreshAll() {
    // The completed context refresh advances `contextRevision`, which drives the
    // list reload above. Keeping one path avoids six duplicate `gh` calls.
    await sourceControl.refreshContext();
  }

  function checkColor(state: string): string {
    if (state === "success") return "text-emerald-500";
    if (state === "failure") return "text-red-500";
    if (state === "pending") return "text-amber-500";
    return "text-muted-foreground";
  }

  /** A short "2 hours ago" for a list row, or "" when the API gave no date. */
  function when(iso: string | null): string {
    if (!iso) return "";
    const ms = Date.parse(iso);
    return Number.isNaN(ms) ? "" : relTimeLong(ms, Date.now(), i18n.locale);
  }

  /** Open the section on `section`, optionally straight into one item's detail. */
  function openSection(
    section: "changes" | "workItems" | "pipelines",
    detail: Parameters<typeof sourceControl.openSection>[2] = null,
  ) {
    if (!repoPath) return;
    sourceControl.openSection(repoPath, section, detail);
  }

  let fixing = $state(false);

  /** Hand this branch's change request — its failing checks and unresolved
   *  threads — to this worktree's agent chat. */
  async function fix(number: number) {
    const p = activePath;
    if (!p || fixing) return;
    fixing = true;
    try {
      const outcome = await fixWithAgent({
        readPath: p,
        worktreePath: p,
        provider,
        capabilities: caps,
        number,
        scope: "all",
      });
      if (outcome === "nothing") toast.info(st.t("source.fix.nothing"));
      else toast.success(st.t(outcome === "sent" ? "source.fix.sent" : "source.fix.started"));
    } catch (e) {
      toastError(e);
    } finally {
      fixing = false;
    }
  }

  function startWorktree(issue: WorkItemListItem) {
    worktreeIssueNumber = issue.number;
    worktreeIssueTitle = issue.title;
    worktreeDialogOpen = true;
  }
</script>

<!-- `*:shrink-0`: in a scrolling flex column a child that clips its own
     overflow (every `truncate` row) may otherwise shrink below its content —
     the branch line collapsed to a few pixels under the repo header. -->
<div class="scrollbar-sleek flex h-full min-h-0 flex-col overflow-y-auto p-2 *:shrink-0">
  {#if !projects.activeWorktreePath}
    <!-- No active worktree — like the other dock surfaces, this is empty until
         a project/worktree is selected. -->
    <div class="flex flex-col items-center gap-2 px-3 py-10 text-center">
      <Icon icon={providerIcon(null)} class="size-6 text-muted-foreground/50" />
      <p class={cn("text-muted-foreground", text.meta)}>{st.t("source.panel.noWorktree")}</p>
    </div>
  {:else if !ctx}
    <!-- Nothing to show yet for THIS worktree: either the first read is still in
         flight or it answered "no origin on a provider". Note what this branch is
         NOT: it is not entered because a *background* refresh is running. Gating
         the whole panel on `contextLoading` swapped it for this placeholder on
         every poll tick, which tore down an open create form along with it — a
         refresh may add information, never destroy what the user is looking at. -->
    <div class="px-3 py-8 text-center">
      <p class={cn("text-muted-foreground", text.meta)}>
        {sourceControl.contextLoading || sourceControl.contextPath !== activePath
          ? st.t("source.loading")
          : st.t("source.provider.noRemote")}
      </p>
    </div>
  {:else}
    <!-- Which provider this repository lives on: its mark, its name and — for a
         self-hosted instance — the host, before anything else. -->
    <div class="flex items-center gap-1.5 px-1 pb-1" data-testid="source-provider">
      <Icon icon={providerIcon(provider)} class="size-4 shrink-0 text-muted-foreground" />
      <span class={cn("min-w-0 truncate", text.bodyStrong)}>
        {providerLabel(provider, ctx.repository.host)}
      </span>
      {#if provider && !isPublicHost(provider, ctx.repository.host)}
        <span class={cn("min-w-0 truncate text-muted-foreground", text.meta)}>
          · {st.t("source.provider.selfHosted", { host: ctx.repository.host })}
        </span>
      {/if}
    </div>
    <!-- Repo + branch header -->
    <div class="flex items-center gap-1 px-1 pb-2">
      <span class={cn("min-w-0 flex-1 truncate", text.section)}>{ctx.repository.fullPath}</span>
      {#if usable}
        <TooltipSimple title={st.t("source.panel.openViewTip")}>
          {#snippet children(props)}
            <Button
              {...props}
              variant="ghost"
              size="icon-sm"
              class={iconButton.xs}
              aria-label={st.t("source.panel.openViewTip")}
              onclick={() => openSection("changes")}
            >
              <Icon icon={ArrowUpRightIcon} class="size-3" />
            </Button>
          {/snippet}
        </TooltipSimple>
        {#if resourceMode.freshness.source}
          <FreshnessHint label={i18n.t("resourceMode.freshness.source")} onrefresh={refreshAll} />
        {/if}
      {/if}
      <TooltipSimple title={st.t("source.panel.refreshTip")}>
        {#snippet children(props)}
          <Button
            {...props}
            variant="ghost"
            size="icon-sm"
            class={iconButton.xs}
            aria-label={st.t("source.panel.refreshTip")}
            onclick={async () => {
              await sourceControl.refreshStatus();
              await refreshAll();
            }}
          >
            <Icon icon={RefreshCwIcon} class="size-3" />
          </Button>
        {/snippet}
      </TooltipSimple>
    </div>
    {#if ctx.branch}
      <div class={cn("mb-2 truncate px-1 text-muted-foreground", text.meta)}>
        {st.t("source.panel.branch")}: <span class="font-mono">{ctx.branch}</span>
      </div>
    {/if}

    {#if !provider}
      <!-- A host no signed-in CLI claims: say so, and how to make it count. -->
      <div class={cn("rounded-lg p-3", surface.panel)} data-testid="source-unknown">
        <p class={cn("mb-1", text.bodyStrong)}>{st.t("source.provider.unknownTitle")}</p>
        <p class={cn("text-muted-foreground", text.meta)}>
          {st.t("source.provider.unknownDesc", { host: ctx.repository.host })}
        </p>
      </div>
    {:else if !usable}
      <!-- The provider is known but its CLI is missing or signed out. -->
      <div class={cn("flex flex-col gap-2 rounded-lg p-3", surface.panel)} data-testid="source-cli">
        <p class={text.bodyStrong}>
          {cliStatus && !cliStatus.cliInstalled ? st.t("source.notInstalled") : st.t("source.notSignedIn")}
        </p>
        <p class={cn("text-muted-foreground", text.meta)}>
          {cliStatus && !cliStatus.cliInstalled ? st.t("source.notInstalledDesc") : st.t("source.notSignedInDesc")}
        </p>
        <div class="flex flex-wrap gap-1.5">
          {#if cliStatus && !cliStatus.cliInstalled}
            <Button size="sm" variant="outline" onclick={() => void openExternal(PRESENTATION[provider].installUrl)}>
              {st.t("source.provider.install")}
            </Button>
          {/if}
          <Button variant="outline" size="sm" onclick={() => app.openSettings("source")}>
            {st.t("source.account.title")}
          </Button>
        </div>
      </div>
    {:else}
    <!-- PR card (this branch) -->
    {#if ctx.changeRequest}
      {@const pr = ctx.changeRequest}
      <div class={cn("mb-3 rounded-lg p-2.5", surface.panel)}>
        <button
          class="flex w-full items-start gap-2 text-left"
          onclick={() => openSection("changes", { kind: "change", number: pr.number })}
        >
          <Icon icon={PRESENTATION[provider].changeIcon} class={cn("mt-0.5 size-4 shrink-0", pr.isDraft ? "text-muted-foreground" : "text-emerald-500")} />
          <div class="min-w-0 flex-1">
            <div class={cn("truncate", text.body)}>{pr.title}</div>
            <div class={cn("truncate text-muted-foreground", text.meta)}>
              {st.t("source.panel.openPr", { n: pr.number })} · {pr.state}
            </div>
          </div>
        </button>
        {#if pr.checks.total > 0}
          <div class={cn("mt-2 flex items-center gap-1.5", text.indicator, checkColor(pr.checks.state))}>
            <span class={cn("size-2 rounded-full", pr.checks.state === "success" ? "bg-emerald-500" : pr.checks.state === "failure" ? "bg-red-500" : pr.checks.state === "pending" ? "bg-amber-500" : "bg-muted-foreground")}></span>
            {st.t("source.panel.checksPass", { passed: pr.checks.passed, total: pr.checks.total })}
          </div>
        {/if}
        <div class="mt-2 flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            class="flex-1"
            onclick={() => openSection("changes", { kind: "change", number: pr.number })}
          >
            {st.t("source.pr.review")}
          </Button>
          {#if pr.state.toUpperCase() === "OPEN" && (pr.checks.failed > 0 || caps?.reviewThreads)}
            <!-- This worktree IS the change's branch: its failing checks and
                 unresolved threads go to its agent chat as one prompt. -->
            <TooltipSimple title={st.t("source.fix.allTip")}>
              {#snippet children(props)}
                <Button
                  {...props}
                  variant="outline"
                  size="sm"
                  class="flex-1 gap-1"
                  disabled={fixing}
                  onclick={() => fix(pr.number)}
                >
                  {#if fixing}
                    <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
                  {:else}
                    <Icon icon={WrenchIcon} data-icon="inline-start" />
                  {/if}
                  {st.t("source.fix.button")}
                </Button>
              {/snippet}
            </TooltipSimple>
          {/if}
          <TooltipSimple title={st.t("source.openOnProvider")}>
            {#snippet children(props)}
              <Button
                {...props}
                variant="ghost"
                size="icon-sm"
                class={iconButton.action}
                aria-label={st.t("source.openOnProvider")}
                onclick={() => openExternal(pr.url)}
              >
                <Icon icon={ExternalLinkIcon} class="size-3.5" />
              </Button>
            {/snippet}
          </TooltipSimple>
        </div>
      </div>
    {:else if prDraft}
      <div class="mb-3">
        <CreateChangeForm
          worktreePath={projects.activeWorktreePath}
          defaultTitle={ctx.branch ?? ""}
          compact
          lockHead
          {draftKey}
          {provider}
          onCreated={refreshAll}
        />
      </div>
    {:else if caps?.changeWrite}
      <div class={cn("mb-3 rounded-lg p-2.5 text-center", surface.panel)}>
        <p class={cn("mb-2 text-muted-foreground", text.meta)}>{st.t("source.panel.noPr")}</p>
        <Button
          size="sm"
          class="w-full"
          onclick={() => draftKey && sourceControl.startChangeDraft(draftKey, { title: ctx.branch ?? "" })}
        >
          {st.t("source.panel.createPr")}
        </Button>
      </div>
    {/if}

    <!-- Latest pull requests (any state) -->
    {@render sectionHeader(st.t("source.pr.title"), st.t("source.panel.openPulls"), () => openSection("changes"))}
    {#if prsLoading && prs.length === 0}
      <p class={cn("px-1 py-2", text.meta)}>{st.t("source.loading")}</p>
    {:else if prs.length === 0}
      <p class={cn("px-1 py-2 text-muted-foreground", text.meta)}>{st.t("source.pr.empty")}</p>
    {:else}
      <div class="mb-3 flex flex-col gap-px">
        {#each prs as pr (pr.number)}
          {@const glyph = changeStateIcon(provider, pr.state, pr.isDraft)}
          <button
            class={cn(row.list, row.listInactive)}
            onclick={() => openSection("changes", { kind: "change", number: pr.number })}
          >
            <Icon icon={glyph} class={cn("size-3.5 shrink-0", changeStateIconClass(pr.state, pr.isDraft))} />
            <div class="min-w-0 flex-1">
              <div class={cn("truncate", text.body)}>{pr.title}</div>
              <div class={cn("truncate text-muted-foreground", text.indicator)}>
                {changeRef(provider, pr.number)}{when(pr.updatedAt) ? ` · ${when(pr.updatedAt)}` : ""}
              </div>
            </div>
          </button>
        {/each}
      </div>
    {/if}

    <!-- Latest CI runs across the repo -->
    {@render sectionHeader(st.t("source.panel.runs"), st.t("source.panel.openActions"), () => openSection("pipelines"))}
    {#if runsLoading && runs.length === 0}
      <p class={cn("px-1 py-2", text.meta)}>{st.t("source.loading")}</p>
    {:else if runs.length === 0}
      <p class={cn("px-1 py-2 text-muted-foreground", text.meta)}>{st.t("source.actions.empty")}</p>
    {:else}
      <div class="mb-3 flex flex-col gap-px">
        {#each runs as run (run.id)}
          <button
            class={cn(row.list, row.listInactive)}
            onclick={() =>
              openSection("pipelines", {
                kind: "pipeline",
                id: run.id,
                title: run.title || run.name,
              })}
          >
            <span class={cn("size-2 shrink-0 rounded-full", pipelineDotClass(run))}></span>
            <div class="min-w-0 flex-1">
              <div class={cn("truncate", text.body)}>{run.title || run.name}</div>
              <div class={cn("truncate text-muted-foreground", text.indicator)}>
                {run.workflow ?? run.name}{when(run.createdAt) ? ` · ${when(run.createdAt)}` : ""}
              </div>
            </div>
          </button>
        {/each}
      </div>
    {/if}

    <!-- Latest issues (any state), each able to start a worktree -->
    {@render sectionHeader(st.t("source.issue.title"), st.t("source.panel.openIssues"), () => openSection("workItems"))}
    {#if issuesLoading && issues.length === 0}
      <p class={cn("px-1 py-2", text.meta)}>{st.t("source.loading")}</p>
    {:else if issues.length === 0}
      <p class={cn("px-1 py-2 text-muted-foreground", text.meta)}>{st.t("source.issue.empty")}</p>
    {:else}
      <div class="flex flex-col gap-px">
        {#each issues as issue (issue.number)}
          {@const glyph = workItemStateIcon(issue.state)}
          <div class={cn("group", row.list, "pr-1")}>
            <button
              class="flex min-w-0 flex-1 items-center gap-2 text-left"
              onclick={() => openSection("workItems", { kind: "workItem", number: issue.number })}
            >
              <Icon icon={glyph} class={cn("size-3.5 shrink-0", workItemStateIconClass(issue.state))} />
              <div class="min-w-0 flex-1">
                <div class={cn("truncate", text.body)}>{issue.title}</div>
                <div class={cn("truncate text-muted-foreground", text.indicator)}>
                  {workItemRef(issue.number)}{when(issue.updatedAt) ? ` · ${when(issue.updatedAt)}` : ""}
                </div>
              </div>
            </button>
            <!-- Secondary action, so it reveals on hover (and on keyboard focus). -->
            <TooltipSimple title={st.t("source.issue.startWork")}>
              {#snippet children(props)}
                <Button
                  {...props}
                  variant="ghost"
                  size="icon-sm"
                  class={cn(
                    iconButton.xs,
                    "opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100",
                  )}
                  aria-label={st.t("source.issue.startWork")}
                  onclick={() => startWorktree(issue)}
                >
                  <Icon icon={GitBranchPlusIcon} class="size-3" />
                </Button>
              {/snippet}
            </TooltipSimple>
          </div>
        {/each}
      </div>
    {/if}
    {/if}
  {/if}
</div>

<SourceWorktreeDialog
  bind:open={worktreeDialogOpen}
  {repoId}
  kind="workItem"
  number={worktreeIssueNumber}
  title={worktreeIssueTitle}
  {provider}
  linkedBranches={caps?.linkedBranches ?? false}
/>

<!-- One header recipe for all three lists: title + a button into that pane. -->
{#snippet sectionHeader(title: string, openLabel: string, onOpen: () => void)}
  <div class="flex items-center gap-1 px-1 pb-1">
    <span class={cn("min-w-0 flex-1 truncate", text.section)}>{title}</span>
    <TooltipSimple title={openLabel}>
      {#snippet children(props)}
        <Button
          {...props}
          variant="ghost"
          size="icon-sm"
          class={iconButton.xs}
          aria-label={openLabel}
          onclick={onOpen}
        >
          <Icon icon={ArrowUpRightIcon} class="size-3" />
        </Button>
      {/snippet}
    </TooltipSimple>
  </div>
{/snippet}
