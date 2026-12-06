<script lang="ts">
  // The files a settled turn changed, as the bridge measured them between its
  // before/after snapshots (`Turn.changes`): one card at the end of the
  // answer — "3 files changed +12 −4", Review (the turn's diff) and Undo
  // (puts those files back, after a confirmation). Every client shows the same
  // card, and an undo made anywhere shows here as "Changes undone"
  // (`stream/turn/updated`).
  import type { TurnChanges } from "$shared/models/thread";
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import FileEditIcon from "@hugeicons/core-free-icons/FileEditIcon";
  import FileAddIcon from "@hugeicons/core-free-icons/FileAddIcon";
  import FileRemoveIcon from "@hugeicons/core-free-icons/FileRemoveIcon";
  import ArrowTurnBackwardIcon from "@hugeicons/core-free-icons/ArrowTurnBackwardIcon";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import TurnChangesDialog from "./TurnChangesDialog.svelte";
  import { useChat } from "$lib/bridge/chat.svelte";
  import { chatErrorText } from "./chatError";
  import { errorMessage } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { chat as chatTokens, icon, row, text } from "$lib/design";

  let {
    changes,
    threadId,
    turnId,
    folder,
  }: { changes: TurnChanges; threadId: string; turnId: string; folder: string } = $props();

  const chat = useChat();
  let reviewOpen = $state(false);
  let reviewPath = $state<string | undefined>(undefined);
  let confirmOpen = $state(false);
  let undoError = $state<string | null>(null);

  function review(path?: string) {
    reviewPath = path;
    reviewOpen = true;
  }

  /** Undo, keeping the dialog open with the reason when the bridge refused. */
  async function undo(): Promise<boolean> {
    undoError = null;
    try {
      const result = await chat.undoTurnChanges(threadId, turnId);
      if (!result.undone) {
        undoError = i18n.t("chat.undoConflicts", { files: result.conflicts.join(", ") });
        return false;
      }
      return true;
    } catch (err) {
      undoError = chatErrorText(errorMessage(err));
      return false;
    }
  }

  const more = $derived(changes.fileCount - changes.files.length);
</script>

<div class={cn(chatTokens.card, "mt-1 flex flex-col gap-0.5 p-1.5")}>
  <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-1.5 pb-1 pt-0.5">
    <span class={cn(text.menuLabel, "min-w-0 truncate")}>
      {i18n.plural(changes.fileCount, "chat.filesChangedOne", "chat.filesChanged")}
    </span>
    <span class={cn(text.indicator, "font-mono text-emerald-600 dark:text-emerald-400")}>+{changes.additions}</span>
    <span class={cn(text.indicator, "font-mono text-red-600 dark:text-red-400")}>−{changes.deletions}</span>
    <!-- The actions wrap together, to the right, when the card is narrow. -->
    <span class="ml-auto flex shrink-0 items-center gap-1">
      {#if changes.undone}
        <span class={cn(text.meta, "flex items-center gap-1")}>
          <Icon icon={ArrowTurnBackwardIcon} class={cn(icon.status, "shrink-0")} />
          {i18n.t("chat.turnChangesUndone")}
        </span>
      {:else}
        <Button size="xs" variant="ghost" onclick={() => review()}>{i18n.t("chat.turnChangesReview")}</Button>
        <Button
          size="xs"
          variant="ghost"
          class="text-muted-foreground hover:text-destructive"
          onclick={() => {
            undoError = null;
            confirmOpen = true;
          }}
        >
          <Icon icon={ArrowTurnBackwardIcon} class={icon.action} />
          {i18n.t("chat.turnChangesUndo")}
        </Button>
      {/if}
    </span>
  </div>
  {#each changes.files as file (file.path)}
    <button
      type="button"
      class={cn(row.list, row.listInactive, changes.undone && "opacity-60")}
      title={file.path}
      disabled={changes.undone}
      onclick={() => review(file.path)}
    >
      <Icon
        icon={file.status === "added" ? FileAddIcon : file.status === "deleted" ? FileRemoveIcon : FileEditIcon}
        class={cn(icon.decorative, "shrink-0 opacity-70")}
      />
      <span class="min-w-0 flex-1 truncate text-left font-mono text-[11px] text-foreground/90">{file.path}</span>
      {#if !file.binary}
        <span class={cn(text.indicator, "shrink-0 font-mono text-emerald-600 dark:text-emerald-400")}>
          +{file.additions}
        </span>
        <span class={cn(text.indicator, "shrink-0 font-mono text-red-600 dark:text-red-400")}>
          −{file.deletions}
        </span>
      {/if}
    </button>
  {/each}
  {#if more > 0}
    <span class={cn(text.meta, "px-1.5 py-0.5")}>{i18n.t("chat.turnChangesMore", { n: more })}</span>
  {/if}
</div>

{#if reviewOpen}
  <TurnChangesDialog
    bind:open={reviewOpen}
    {threadId}
    {turnId}
    {folder}
    initialPath={reviewPath}
    overlapped={changes.overlapped === true}
  />
{/if}

<ConfirmDialog
  bind:open={confirmOpen}
  title={i18n.t("chat.undoTitle")}
  description={i18n.plural(changes.fileCount, "chat.undoDescOne", "chat.undoDesc") +
    (changes.overlapped ? ` ${i18n.t("chat.undoOverlapped")}` : "")}
  confirmLabel={i18n.t("chat.undoConfirm")}
  danger
  error={undoError}
  onconfirm={undo}
/>
