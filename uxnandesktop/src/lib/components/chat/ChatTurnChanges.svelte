<script lang="ts">
  // The files a settled turn changed, as the bridge measured them between its
  // before/after snapshots (`Turn.changes`): one card at the end of the
  // answer — "3 files changed +12 −4", Review (the turn's diff) and Undo
  // (puts those files back, after a confirmation). Every client shows the same
  // card, and an undo made anywhere shows here as "Changes undone"
  // (`stream/turn/updated`). The card itself — the first few files, the rest
  // on demand — is `ChatFilesCard`.
  import type { TurnChanges } from "$shared/models/thread";
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import ArrowTurnBackwardIcon from "@hugeicons/core-free-icons/ArrowTurnBackwardIcon";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import TurnChangesDialog from "./TurnChangesDialog.svelte";
  import ChatFilesCard from "./ChatFilesCard.svelte";
  import { useChat } from "$lib/bridge/chat.svelte";
  import { chatErrorText } from "./chatError";
  import { errorMessage } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { icon, text } from "$lib/design";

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
</script>

<ChatFilesCard
  files={changes.files}
  count={changes.fileCount}
  additions={changes.additions}
  deletions={changes.deletions}
  disabled={changes.undone}
  onopen={review}
>
  {#snippet actions()}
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
  {/snippet}
</ChatFilesCard>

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
