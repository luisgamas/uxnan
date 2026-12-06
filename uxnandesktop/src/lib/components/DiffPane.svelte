<script lang="ts">
  // The **Changes** view of a center file tab: the file's working diff vs the
  // index/HEAD, with the unified/side-by-side toggle and per-hunk staging (image
  // files diff visually, before/after). Its state is the `DiffViewerState` passed
  // in; the tab shell (`FileTabView`) owns the header and the staged/unstaged
  // toggle. Self-contained — hunk actions apply against the diff's own worktree.
  // Lines take review notes, which wait in the composer of that worktree's chat
  // (`reviewNotes`).
  import type { DiffViewerState } from "$lib/state/git.svelte";
  import { cn } from "$lib/utils";
  import { text } from "$lib/design";
  import { i18n } from "$lib/i18n";
  import DiffView from "./DiffView.svelte";
  import ImageDiffView from "./ImageDiffView.svelte";
  import { reviewNotes } from "$lib/state/reviewNotes.svelte";
  import { toast } from "$lib/toast";

  let { state }: { state: DiffViewerState } = $props();
</script>

<div class="h-full min-h-0 overflow-hidden bg-background p-2">
  {#if state.diffLoading}
    <p class={cn("p-4", text.meta)}>{i18n.t("common.loading")}</p>
  {:else if state.isImage}
    {#if !state.imageOld && !state.imageNew}
      <p class={cn("p-4", text.meta)}>{i18n.t("changes.none")}</p>
    {:else}
      <ImageDiffView old={state.imageOld} new={state.imageNew} />
    {/if}
  {:else if state.diff.trim().length === 0}
    <p class={cn("p-4", text.meta)}>{i18n.t("changes.none")}</p>
  {:else}
    <DiffView
      diff={state.diff}
      area={state.staged ? "staged" : "changes"}
      onHunk={(patch, action) => void state.applyHunk(patch, action)}
      notePath={state.file}
      onnote={(note) => {
        const added = reviewNotes.add(state.worktree, { ...note, path: state.file });
        toast(i18n.t(added ? "chat.reviewNoteAdded" : "chat.reviewNotesFull"));
      }}
    />
  {/if}
</div>
