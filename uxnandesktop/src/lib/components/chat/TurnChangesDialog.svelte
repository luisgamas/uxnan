<script lang="ts">
  // What one turn changed, as the bridge measured it between the snapshot it
  // took before the turn ran and the one when it ended (`turn/changes`): the
  // files on the left, the chosen file's diff on the right (`DiffView`,
  // read-only). Lines of the diff take review notes for this conversation's
  // agent (`reviewNotes`, sent from the composer). At a narrow width the list
  // sits above the diff.
  import { untrack } from "svelte";
  import type { TurnChangesResult } from "$shared/jsonrpc/methods";
  import type { TurnChangedFile } from "$shared/models/thread";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Icon } from "$lib/components/ui/icon";
  import { Spinner } from "$lib/components/ui/spinner";
  import FileEditIcon from "@hugeicons/core-free-icons/FileEditIcon";
  import FileAddIcon from "@hugeicons/core-free-icons/FileAddIcon";
  import FileRemoveIcon from "@hugeicons/core-free-icons/FileRemoveIcon";
  import DiffView from "$lib/components/DiffView.svelte";
  import { commitFileDiff } from "$lib/diffParse";
  import { useChat } from "$lib/bridge/chat.svelte";
  import { reviewNotes } from "$lib/state/reviewNotes.svelte";
  import { chatErrorText } from "./chatError";
  import { errorMessage, toast } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { focus, icon, row, text } from "$lib/design";

  let {
    open = $bindable(false),
    threadId,
    turnId,
    folder,
    initialPath,
    overlapped = false,
  }: {
    open?: boolean;
    threadId: string;
    turnId: string;
    /** The conversation's folder: notes written here wait in its composer. */
    folder: string;
    /** The file to show first. */
    initialPath?: string;
    overlapped?: boolean;
  } = $props();

  const chat = useChat();
  let result = $state<TurnChangesResult | null>(null);
  let error = $state<string | null>(null);
  let selected = $state<string | null>(null);

  // Each opening shows the file it was opened on; the diff is read once.
  $effect(() => {
    if (open) untrack(load);
  });

  function load() {
    selected = initialPath ?? result?.files[0]?.path ?? null;
    if (result) return;
    error = null;
    chat
      .turnChanges(threadId, turnId)
      .then((r) => {
        result = r;
        if (!selected || !r.files.some((f) => f.path === selected)) selected = r.files[0]?.path ?? null;
      })
      .catch((err) => (error = chatErrorText(errorMessage(err))));
  }

  const fileDiff = $derived(result && selected ? commitFileDiff(result.diff, selected) : "");

  function fileIcon(file: TurnChangedFile) {
    return file.status === "added" ? FileAddIcon : file.status === "deleted" ? FileRemoveIcon : FileEditIcon;
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content size="workspace" class="flex h-[80vh] max-h-[80vh] flex-col overflow-hidden pb-5">
    <Dialog.Header>
      <Dialog.Title>{i18n.t("chat.turnChangesTitle")}</Dialog.Title>
      {#if overlapped || result?.truncated}
        <Dialog.Description>
          {overlapped ? i18n.t("chat.turnChangesOverlapped") : ""}
          {result?.truncated ? i18n.t("chat.turnChangesTruncated") : ""}
        </Dialog.Description>
      {/if}
    </Dialog.Header>

    {#if error}
      <p class={cn(text.meta, "px-1")}>{error}</p>
    {:else if !result}
      <div class="flex flex-1 items-center justify-center"><Spinner /></div>
    {:else if result.files.length === 0}
      <p class={cn(text.meta, "px-1")}>{i18n.t("chat.turnChangesEmpty")}</p>
    {:else}
      <div class="flex min-h-0 flex-1 flex-col gap-2 sm:flex-row">
        <nav
          class="uxnan-scroll flex max-h-40 shrink-0 flex-col gap-0.5 overflow-y-auto sm:max-h-none sm:w-56"
          aria-label={i18n.t("chat.turnChangesTitle")}
        >
          {#each result.files as file (file.path)}
            <button
              type="button"
              class={cn(row.list, selected === file.path ? row.listActive : row.listInactive, focus.ring)}
              aria-current={selected === file.path ? "true" : undefined}
              title={file.path}
              onclick={() => (selected = file.path)}
            >
              <Icon icon={fileIcon(file)} class={cn(icon.decorative, "shrink-0 opacity-70")} />
              <span class="min-w-0 flex-1 truncate text-left font-mono text-[11px]">{file.path}</span>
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
        </nav>
        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
          {#if fileDiff.trim().length === 0}
            <p class={cn(text.meta, "p-4")}>{i18n.t("changes.none")}</p>
          {:else}
            <DiffView
              diff={fileDiff}
              notePath={selected ?? ""}
              onnote={(note) => {
                if (!selected) return;
                const added = reviewNotes.add(folder, {
                  path: selected,
                  side: note.side,
                  startLine: note.startLine,
                  endLine: note.endLine,
                  quote: note.quote,
                  body: note.body,
                });
                toast(i18n.t(added ? "chat.reviewNoteAdded" : "chat.reviewNotesFull"));
              }}
            />
          {/if}
        </div>
      </div>
    {/if}
  </Dialog.Content>
</Dialog.Root>
