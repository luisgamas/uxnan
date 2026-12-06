<script lang="ts">
  // Settings + confirmation for the two worktree-native source flows: "Check
  // out to worktree" (a change request) and "Start work" (a work item). Both
  // used to be a single click with a hard-coded branch name and no agent —
  // unlike every other worktree in the app. Naming is automatic from the
  // selected item; the only remaining choice is what agent, if any, should
  // start there. Words follow the provider (pull vs merge request, `#`/`!`).
  import * as Dialog from "$lib/components/ui/dialog";
  import Combobox, { type ComboGroup } from "./Combobox.svelte";
  import { Button } from "$lib/components/ui/button";
  import { Spinner } from "$lib/components/ui/spinner";
  import { projects } from "$lib/state/projects.svelte";
  import { app } from "$lib/state/app.svelte";
  import { cn } from "$lib/utils";
  import { text } from "$lib/design";
  import { i18n } from "$lib/i18n";
  import { toast, toastError } from "$lib/toast";
  import { worktreePreviewPath } from "$lib/api";
  import { itemBranch } from "$lib/source/input";
  import { changeRef, sourceText } from "$lib/source/presentation";
  import type { ItemKind, SourceProviderId } from "$lib/types";
  import AgentLogo from "./AgentLogo.svelte";
  import { agentLogoKey } from "$lib/agentCatalog";
  import { Icon } from "$lib/components/ui/icon";
  import TriangleAlertIcon from "@hugeicons/core-free-icons/Alert01Icon";

  let {
    open = $bindable(false),
    repoId,
    kind,
    number,
    title = "",
    headBranch = null,
    provider = null,
    linkedBranches = true,
    onDone,
  }: {
    open?: boolean;
    repoId: string | null;
    /** Which flow: a change-request checkout or a work item's branch. */
    kind: ItemKind;
    number: number | null;
    /** The PR/issue title — seeds the suggested slug branch name. */
    title?: string;
    /** The change's real head branch; work items derive one from number/title. */
    headBranch?: string | null;
    /** The project's provider, for its words. */
    provider?: SourceProviderId | null;
    /** The provider links a work item's branch itself (else it is local). */
    linkedBranches?: boolean;
    onDone?: () => void;
  } = $props();

  const NONE = "__none__";
  let agentId = $state<string>(NONE);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const repo = $derived(app.repos.find((r) => r.id === repoId) ?? null);
  const launchable = $derived(app.launchableAgents);
  const agentGroups = $derived<ComboGroup[]>([
    {
      items: [
        { value: NONE, label: i18n.t("newWorktree.agentNone") },
        ...launchable.map((a) => ({ value: a.id, label: a.name.trim() || a.command })),
      ],
    },
  ]);

  const branch = $derived(
    number === null ? "" : itemBranch(kind, number, title, headBranch),
  );
  const st = $derived(sourceText(provider));

  // Where it would land, per the user's worktree-location settings. Resolved by
  // the backend (the single owner of that layout) rather than recomputed here.
  let previewPath = $state("");
  let previewSeq = 0;
  $effect(() => {
    const id = repoId;
    const name = branch.trim();
    if (!open || !id || !name) {
      previewPath = "";
      return;
    }
    const seq = ++previewSeq;
    void worktreePreviewPath(id, name)
      .then((path) => {
        if (seq === previewSeq) previewPath = path;
      })
      .catch(() => {});
  });
  // A worktree already ON THIS BRANCH means the PR/issue was checked out before.
  // The issue flow silently reuses it; the PR flow would fail in git. Say so.
  // Matched by branch, not by path, so it holds wherever that checkout lives —
  // including one created before the managed location existed.
  const existing = $derived(
    !!branch.trim() && projects.worktreesOf(repoId ?? "").some((w) => w.branch === branch.trim()),
  );

  $effect(() => {
    if (!open) return;
    error = null;
    const def = app.defaultAgent();
    agentId = def ? def.id : NONE;
  });

  async function submit() {
    if (!repoId || number === null || !branch.trim() || busy) return;
    busy = true;
    error = null;
    try {
      const path = await projects.createSourceWorktree(
        repoId,
        kind,
        number,
        branch.trim(),
        agentId === NONE ? null : agentId,
      );
      if (!path) {
        error = projects.error;
        return;
      }
      if (title.trim()) projects.setNote(path, title.trim());
      toast.success(
        st.t(kind === "change" ? "source.toast.checkedOut" : "source.toast.branchCreated"),
      );
      open = false;
      onDone?.();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      toastError(e);
    } finally {
      busy = false;
    }
  }
</script>

{#snippet agentPrefix(item: { value: string })}
  {@const a = launchable.find((x) => x.id === item.value)}
  {#if a}
    <AgentLogo logo={agentLogoKey(a.icon, a.command)} class="size-4 shrink-0" />
  {/if}
{/snippet}

<Dialog.Root bind:open>
  <Dialog.Content size="medium">
    <Dialog.Header>
      <Dialog.Title>
        {kind === "change" ? st.t("source.worktree.prTitle") : st.t("source.worktree.issueTitle")}
      </Dialog.Title>
      <Dialog.Description>
        {kind === "change"
          ? st.t("source.worktree.prDesc", { item: changeRef(provider, number ?? 0) })
          : linkedBranches
            ? st.t("source.worktree.issueDesc", { n: number ?? 0 })
            : st.t("source.work.localBranchDesc", { n: number ?? 0 })}
      </Dialog.Description>
    </Dialog.Header>

    <div class="flex flex-col gap-4 py-1">
      {#if launchable.length > 0}
        <div class="flex flex-col gap-1.5">
          <span class={cn("font-medium", text.body)}>{i18n.t("newWorktree.agent")}</span>
          <Combobox
            value={agentId}
            groups={agentGroups}
            triggerClass="w-full"
            searchPlaceholder={i18n.t("common.search")}
            itemPrefix={agentPrefix}
            onChange={(v) => (agentId = v)}
          />
          <p class={text.meta}>{i18n.t("newWorktree.agentDesc")}</p>
        </div>
      {/if}

      {#if existing}
        <div class={cn("flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2", text.meta)}>
          <Icon icon={TriangleAlertIcon} class="mt-px size-3.5 shrink-0 text-amber-600 dark:text-amber-500" />
          <span>{i18n.t("source.worktree.exists")}</span>
        </div>
      {/if}

      {#if error}
        <p class="text-xs text-destructive">{error}</p>
      {/if}
    </div>

    <Dialog.Footer>
      <Button variant="ghost" onclick={() => (open = false)}>{i18n.t("common.cancel")}</Button>
      <Button onclick={submit} disabled={!branch.trim() || busy || !repoId}>
        {#if busy}
          <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
        {/if}
        {busy ? i18n.t("common.creating") : i18n.t("newWorktree.create")}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
