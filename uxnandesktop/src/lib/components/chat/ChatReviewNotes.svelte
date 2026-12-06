<script lang="ts">
  // The review notes waiting for this chat's agent, above its composer: one
  // chip per note (`src/a.ts:12-18`, in the composer's attachment-chip look),
  // what it says on hover, a ✕ to drop it. They go with the next message the
  // person sends — before its words, in one message — or alone with "Send".
  // The text the agent reads is the shared formatter's (`formatReviewNotes`),
  // the same for every agent.
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import CancelIcon from "@hugeicons/core-free-icons/Cancel01Icon";
  import Comment01Icon from "@hugeicons/core-free-icons/Comment01Icon";
  import { reviewNoteLabel } from "$shared/models/review-notes";
  import type { PendingReviewNote } from "$lib/state/reviewNotes.svelte";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { chat, text } from "$lib/design";

  let {
    notes,
    disabled = false,
    onremove,
    onsend,
  }: {
    notes: PendingReviewNote[];
    disabled?: boolean;
    onremove: (id: string) => void;
    onsend: () => void;
  } = $props();
</script>

{#if notes.length > 0}
  <div class={cn(chat.card, "mb-2 flex flex-col gap-1.5 p-2")}>
    <div class="flex min-w-0 items-center gap-2">
      <Icon icon={Comment01Icon} class="size-3.5 shrink-0 text-muted-foreground" />
      <span class={cn(text.menuLabel, "min-w-0 flex-1 truncate")}>
        {i18n.plural(notes.length, "chat.reviewNotesOne", "chat.reviewNotes")}
      </span>
      <Button size="xs" variant="outline" {disabled} onclick={onsend}>
        {i18n.t("chat.sendReviewNotes")}
      </Button>
    </div>
    <div class="flex flex-wrap gap-1">
      {#each notes as note (note.id)}
        <span
          class={cn(chat.attachmentChip, "max-w-full")}
          title={note.body ? `${reviewNoteLabel(note)} — ${note.body}` : reviewNoteLabel(note)}
        >
          <span class="min-w-0 truncate font-mono text-[11px]">{reviewNoteLabel(note)}</span>
          <button
            type="button"
            class={chat.attachmentChipRemove}
            aria-label={i18n.t("chat.removeReviewNote")}
            title={i18n.t("chat.removeReviewNote")}
            onclick={() => onremove(note.id)}
          >
            <Icon icon={CancelIcon} class="size-3" />
          </button>
        </span>
      {/each}
    </div>
  </div>
{/if}
