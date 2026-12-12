<script module lang="ts">
  /** How many of a turn's changed files its card lists until asked for all. */
  export const FILES_PREVIEW = 3;

  /** One changed file as the card lists it. */
  export interface CardFile {
    path: string;
    additions: number;
    deletions: number;
    /** How the turn changed it; an edit when absent. */
    status?: "added" | "modified" | "deleted" | string;
    /** A binary file has no line counts to show. */
    binary?: boolean;
  }
</script>

<script lang="ts">
  // The card that ends a settled turn with the files it changed: one header —
  // "20 files changed +312 −48" and the card's actions — over the first
  // few files, with *Show all N files* drawing the rest in place (*Show less*
  // goes back), so a turn that touched many files ends on a few lines, as on
  // the phone. Each file opens on a click. The one card for both measures of
  // a turn's files: the bridge's (`ChatTurnChanges`, with Review and Undo) and
  // the files a turn's edit steps name (`ChatTurnView`, outside a git
  // repository).
  import type { Snippet } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import FileEditIcon from "@hugeicons/core-free-icons/FileEditIcon";
  import FileAddIcon from "@hugeicons/core-free-icons/FileAddIcon";
  import FileRemoveIcon from "@hugeicons/core-free-icons/FileRemoveIcon";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { chat, icon, row, text } from "$lib/design";

  let {
    files,
    count = undefined,
    additions,
    deletions,
    disabled = false,
    onopen,
    actions,
  }: {
    files: CardFile[];
    /** How many files the turn changed — more than [files] when the list was cut. */
    count?: number;
    additions: number;
    deletions: number;
    /** The files can no longer be opened (their changes were undone). */
    disabled?: boolean;
    onopen: (path: string) => void;
    /** The card's actions, at the header's end. */
    actions?: Snippet;
  } = $props();

  /** Every file listed, not just the first few. */
  let all = $state(false);
  const total = $derived(count ?? files.length);
  const folds = $derived(files.length > FILES_PREVIEW);
  const listed = $derived(all || !folds ? files : files.slice(0, FILES_PREVIEW));
  /** Files the turn changed that the list itself does not carry. */
  const more = $derived(total - files.length);
</script>

<div class={cn(chat.card, "mt-1 flex flex-col gap-0.5 p-1.5")}>
  <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-1.5 pb-1 pt-0.5">
    <span class={cn(text.menuLabel, "min-w-0 truncate")}>
      {i18n.plural(total, "chat.filesChangedOne", "chat.filesChanged")}
    </span>
    <span class={cn(text.indicator, "font-mono text-emerald-600 dark:text-emerald-400")}>+{additions}</span>
    <span class={cn(text.indicator, "font-mono text-red-600 dark:text-red-400")}>−{deletions}</span>
    {#if actions}
      <!-- The actions wrap together, to the right, when the card is narrow. -->
      <span class="ml-auto flex shrink-0 items-center gap-1">{@render actions()}</span>
    {/if}
  </div>
  {#each listed as file (file.path)}
    <button
      type="button"
      class={cn(row.list, row.listInactive, disabled && "opacity-60")}
      title={file.path}
      {disabled}
      onclick={() => onopen(file.path)}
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
  {#if more > 0 && (all || !folds)}
    <span class={cn(text.meta, "px-1.5 py-0.5")}>{i18n.t("chat.turnChangesMore", { n: more })}</span>
  {/if}
  {#if folds}
    <Button
      variant="ghost"
      size="xs"
      class="self-start text-muted-foreground"
      aria-expanded={all}
      onclick={() => (all = !all)}
    >
      {all ? i18n.t("chat.showLess") : i18n.t("chat.showAllFiles", { n: String(files.length) })}
    </Button>
  {/if}
</div>
