<script lang="ts">
  // Reusable "create change request" form (base ← head, title + body, manual or
  // AI-drafted), shared by the source view and the dock's source surface, in the
  // provider's own words (pull vs merge request). Honors the "Confirm
  // change-request actions" setting via ConfirmDialog.
  //
  // The branch row is always visible, even when it can't be edited: a change silently
  // opened from whatever branch happened to be checked out is the bug this form
  // exists to prevent. `lockHead` is what differs between the two callers — the
  // right-panel tab IS the active worktree, so its head is that worktree's branch
  // and nothing else; the section acts on a *repo*, so there the head is a choice.
  import { untrack } from "svelte";
  import { app } from "$lib/state/app.svelte";
  import { sourceControl } from "$lib/state/source.svelte";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { control, surface, text } from "$lib/design";
  import { toast, toastError } from "$lib/toast";
  import { sourceChangeCreate, sourceAiDraftDescription, sourceBranches, openExternal } from "$lib/api";
  import type { BranchCandidates, SourceProviderId } from "$lib/types";
  import { sourceText } from "$lib/source/presentation";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Spinner } from "$lib/components/ui/spinner";
  import { Textarea } from "$lib/components/ui/textarea";
  import { Switch } from "$lib/components/ui/switch";
  import Combobox, { type ComboGroup } from "./Combobox.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import { Icon } from "$lib/components/ui/icon";
  import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
  import GitBranchIcon from "@hugeicons/core-free-icons/GitBranchIcon";
  import ArrowLeftIcon from "@hugeicons/core-free-icons/ArrowLeft01Icon";

  let {
    worktreePath,
    defaultTitle = "",
    compact = false,
    lockHead = false,
    draftKey = null,
    provider = null,
    onCreated,
    onCancel,
  }: {
    worktreePath: string | null;
    /** The repository's provider, for its words. */
    provider?: SourceProviderId | null;
    defaultTitle?: string;
    compact?: boolean;
    /** Pin the head to the worktree's checked-out branch (right-panel tab). */
    lockHead?: boolean;
    /** Where to park what the user typed, so a remount can't lose it. Whoever
     *  owns this form derives "is it open?" from the same draft — see
     *  `sourceControl.changeDraft`. `null` keeps the form purely local. */
    draftKey?: string | null;
    onCreated?: () => void;
    onCancel?: () => void;
  } = $props();

  // Restore whatever the user already typed into THIS form. Nothing that
  // remounts the panel — a background poll, a right-panel tab switch, stepping
  // to another worktree and back — may cost them their work, so every field is
  // seeded from the parked draft and mirrored back as they type.
  const st = $derived(sourceText(provider));
  const parked = untrack(() => sourceControl.changeDraft(draftKey));

  // One-time seed from the branch name; the field is user-editable afterwards.
  let title = $state(parked?.title ?? untrack(() => defaultTitle));
  let body = $state(parked?.body ?? "");
  let draft = $state(parked?.draft ?? false);
  let busy = $state(false);
  let aiDrafting = $state(false);
  let confirmOpen = $state(false);

  // Branch pickers. `base`/`head` stay "" until loaded; submitting with an empty
  // value would silently fall back to gh's own inference — the old behavior — so
  // the create button waits for them.
  let branches = $state<BranchCandidates | null>(null);
  let branchesLoading = $state(false);
  let branchesError = $state<string | null>(null);
  let base = $state(parked?.base ?? "");
  let head = $state(parked?.head ?? "");

  // Mirror every edit into the draft. `untrack` around the write keeps this a
  // one-way street: the store read inside `updateChangeDraft` must not re-trigger us.
  $effect(() => {
    const key = draftKey;
    const snapshot = { title, body, base, head, draft };
    if (!key) return;
    untrack(() => sourceControl.updateChangeDraft(key, snapshot));
  });

  /** Forget the parked draft. Called only from the two outcomes that end the
   *  form — created, or explicitly cancelled. Never from a refresh. */
  function clearDraft(): void {
    if (draftKey) sourceControl.discardChangeDraft(draftKey);
  }

  // The AI button appears only when the feature is switched on AND an agent is
  // picked — the switch is what lets a configured agent be kept while off.
  const aiAgent = $derived(
    (app.settings.sourceControl?.aiEnabled ?? false) ? app.settings.sourceControl?.aiAgentId : undefined,
  );

  // Both sides offer EVERY branch: a PR isn't always "my branch → main", and
  // restricting the base to `origin` (or the head to local) hid perfectly valid
  // targets — a stacked PR onto a colleague's remote branch, or a base that only
  // exists locally and is about to be pushed. Remote-only branches are marked so
  // the distinction stays visible without being enforced; anything not on the
  // remote is flagged by `headUnpushed` / `baseUnpushed` below.
  const allBranches = $derived(
    branches ? [...new Set([...branches.local, ...branches.remote])].sort() : [],
  );
  const branchGroups = $derived<ComboGroup[]>([
    {
      items: allBranches.map((b) => ({
        value: b,
        label: b,
        meta: branches?.remote.includes(b)
          ? undefined
          : st.t("source.pr.branchLocalOnly"),
      })),
    },
  ]);

  // A PR into itself is rejected by GitHub; say so before the round trip.
  const sameBranch = $derived(!!base && !!head && base === head);
  const canSubmit = $derived(
    !!worktreePath && !!title.trim() && !!base && !!head && !sameBranch && !busy,
  );

  // Either side may be a local branch that was never pushed. gh runs with prompts
  // disabled, so rather than let it fail with gh's own opaque error, warn first.
  const headUnpushed = $derived(!!head && !!branches && !branches.remote.includes(head));
  const baseUnpushed = $derived(!!base && !!branches && !branches.remote.includes(base));

  $effect(() => {
    const path = worktreePath;
    if (!path) return;
    branchesLoading = true;
    branchesError = null;
    // A restored draft already carries the branches the user picked, so only the
    // sides they haven't chosen get seeded — re-reading the branch list must
    // never silently retarget a PR they already aimed.
    const seeding = !base;
    sourceBranches(path)
      .then((info) => {
        branches = info;
        if (!base) base = info.defaultBase;
        if (!head) head = info.current ?? "";
        // Preselect a base that isn't the head, so the form doesn't open in an
        // invalid state when the worktree IS the default branch.
        if (seeding && base === head) {
          base = [...info.remote, ...info.local].find((b) => b !== head) ?? base;
        }
      })
      .catch((e) => {
        branches = null;
        branchesError = e instanceof Error ? e.message : String(e);
      })
      .finally(() => (branchesLoading = false));
  });

  function submit() {
    if (!canSubmit) return;
    if (app.settings.sourceControl?.confirmPr ?? true) {
      confirmOpen = true;
    } else {
      void doCreate();
    }
  }

  async function doCreate(): Promise<boolean> {
    if (!worktreePath || !title.trim()) return false;
    busy = true;
    try {
      const url = await sourceChangeCreate(worktreePath, {
        title: title.trim(),
        body,
        base,
        head,
        draft,
      });
      toast.success(st.t("source.toast.prCreated"));
      clearDraft();
      await sourceControl.refreshContext();
      if (url) void openExternal(url);
      onCreated?.();
      return true;
    } catch (e) {
      toastError(e);
      return false;
    } finally {
      busy = false;
    }
  }

  async function draftBody() {
    if (!worktreePath || !aiAgent) return;
    aiDrafting = true;
    try {
      // Draft against the base actually selected, so the body describes the diff
      // this PR carries rather than the one against the repo's default branch.
      body = await sourceAiDraftDescription(worktreePath, base || null);
    } catch (e) {
      toastError(e);
    } finally {
      aiDrafting = false;
    }
  }
</script>

<div class={cn("space-y-2 rounded-lg p-3", surface.panel)}>
  <!-- base ← head: where this PR goes, and where it comes from. -->
  <div class="flex items-center gap-1.5">
    <Icon icon={GitBranchIcon} class="size-3.5 shrink-0 text-muted-foreground" />
    <Combobox
      value={base}
      groups={branchGroups}
      triggerClass={cn(control.compact, "min-w-0 flex-1")}
      placeholder={branchesLoading ? st.t("source.loading") : st.t("source.pr.baseLabel")}
      searchPlaceholder={i18n.t("common.search")}
      disabled={branchesLoading || !branches}
      onChange={(v) => (base = v)}
    />
    <Icon icon={ArrowLeftIcon} class="size-3.5 shrink-0 text-muted-foreground" />
    {#if lockHead}
      <!-- The right-panel tab is bound to the active worktree: its branch IS the
           head. Shown read-only so it's visible without pretending to be a choice. -->
      <span
        class={cn(
          "min-w-0 flex-1 truncate rounded-md border border-border/60 bg-muted/40 px-2 py-1 font-medium",
          text.meta,
        )}
        title={head}
      >
        {head || (branchesLoading ? st.t("source.loading") : "—")}
      </span>
    {:else}
      <Combobox
        value={head}
        groups={branchGroups}
        triggerClass={cn(control.compact, "min-w-0 flex-1")}
        placeholder={branchesLoading ? st.t("source.loading") : st.t("source.pr.headLabel")}
        searchPlaceholder={i18n.t("common.search")}
        disabled={branchesLoading || !branches}
        onChange={(v) => (head = v)}
      />
    {/if}
  </div>

  {#if branchesError}
    <p class={cn("text-destructive", text.meta)}>{st.t("source.pr.branchesError")}</p>
  {:else if sameBranch}
    <p class={cn("text-destructive", text.meta)}>{st.t("source.pr.sameBranch")}</p>
  {:else if headUnpushed || baseUnpushed}
    <p class={cn("text-amber-600 dark:text-amber-500", text.meta)}>
      {st.t("source.pr.headUnpushed", { branch: headUnpushed ? head : base })}
    </p>
  {/if}

  <Input placeholder={st.t("source.pr.titleLabel")} bind:value={title} />
  <div class="relative">
    <Textarea placeholder={st.t("source.pr.bodyLabel")} bind:value={body} rows={compact ? 4 : 5} />
    {#if aiAgent}
      <Button
        variant="ghost"
        size="sm"
        class={cn(control.compact, "absolute right-1 top-1 gap-1 px-2")}
        disabled={aiDrafting}
        onclick={draftBody}
      >
        {#if aiDrafting}
          <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
        {:else}
          <Icon icon={SparklesIcon} class="size-3" />
        {/if}
        {aiDrafting ? st.t("source.pr.generating") : st.t("source.pr.generateBody")}
      </Button>
    {/if}
  </div>
  <label class="flex items-center gap-2 text-[13px]">
    <Switch checked={draft} onCheckedChange={(v) => (draft = v)} />
    {st.t("source.pr.draftLabel")}
  </label>
  <div class="flex justify-end gap-2">
    <!-- Cancel is what *closes* a draft-backed form (dropping the draft is what
         the owner derives "closed" from), so it shows for those too. -->
    {#if onCancel || draftKey}
      <Button
        variant="ghost"
        size="sm"
        onclick={() => {
          clearDraft();
          onCancel?.();
        }}
      >
        {i18n.t("common.cancel")}
      </Button>
    {/if}
    <Button size="sm" disabled={!canSubmit} onclick={submit}>
      {#if busy}
        <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
      {/if}
      {st.t("source.pr.create")}
    </Button>
  </div>
</div>

<ConfirmDialog
  bind:open={confirmOpen}
  title={st.t("source.confirm.createTitle")}
  description={st.t("source.confirm.createDesc", { base, head })}
  confirmLabel={st.t("source.pr.create")}
  onconfirm={doCreate}
/>
