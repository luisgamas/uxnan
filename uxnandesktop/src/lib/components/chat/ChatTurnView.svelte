<script lang="ts">
  // One turn of a chat: the user's message and the agent's answer.
  //
  // The answer renders from its `segments` (the text and blocks in the order
  // the agent produced them), grouped by `timeline.ts`: consecutive steps —
  // and the runs of them a page summarizes — become one work group.
  //
  //  - While the turn runs everything is in view, with a "Working for 12s" line
  //    under it.
  //  - Once it settles, the work that led to the answer folds behind one line
  //    ("Worked for 1m 3s"). The closing answer stays open, and the files the
  //    turn changed are gathered into one card at its end: the bridge's own
  //    measure of them when it has one (`Turn.changes` — with the turn's diff
  //    and Undo, `ChatTurnChanges`), else the files its edit steps name (a
  //    folder that is not a git repository).
  //  - A turn that ended on the agent's usage limit ends with a card that
  //    continues elsewhere or when the limit resets (`ChatUsageLimit`).
  //
  // The agent's reasoning is part of its work: each stretch of it is a
  // thought in its place among the steps (`ChatActivity`), never a block of
  // its own above the turn.
  import { untrack } from "svelte";
  import * as Collapsible from "$lib/components/ui/collapsible";
  import { Icon } from "$lib/components/ui/icon";
  import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
  import ArrowRight01Icon from "@hugeicons/core-free-icons/ArrowRight01Icon";
  import CornerDownRightIcon from "@hugeicons/core-free-icons/CornerDownRightIcon";
  import FileEditIcon from "@hugeicons/core-free-icons/FileEditIcon";
  import type { Turn } from "$shared/models/thread";
  import MarkdownView from "$lib/components/MarkdownView.svelte";
  import ChatUserText from "./ChatUserText.svelte";
  import ChatBlock from "./ChatBlock.svelte";
  import ChatMessageMeta from "./ChatMessageMeta.svelte";
  import ChatWorkGroup from "./ChatWorkGroup.svelte";
  import ChatTurnChanges from "./ChatTurnChanges.svelte";
  import ChatUsageLimit from "./ChatUsageLimit.svelte";
  import { useChat } from "$lib/bridge/chat.svelte";
  import {
    assistantOf,
    userAttachments,
    userText,
    type Conversation,
  } from "$lib/bridge/conversation.svelte";
  import { plainTextOf } from "$lib/bridge/composerAttachments";
  import { sentChips } from "$lib/bridge/inlineMessage";
  import {
    changedFiles,
    formatElapsed,
    groupParts,
    lastStepOf,
    splitAnswer,
    type TimelineItem,
  } from "$lib/bridge/timeline";
  import { splitStreamingMarkdown } from "$lib/bridge/streamingMarkdown";
  import { terminals } from "$lib/state/terminals.svelte";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { chat, focus, icon, row, text } from "$lib/design";
  import ChatWorkingGlyph from "./ChatWorkingGlyph.svelte";
  import ShimmerText from "../ShimmerText.svelte";

  let {
    turn,
    threadId,
    cwd,
    conversation,
    joinedRun = false,
  }: {
    turn: Turn;
    threadId: string;
    cwd: string;
    conversation: Conversation;
    /** This message reached the agent while it was answering an earlier one
     *  (that turn's `continuedIn` is this one): its run went on here. */
    joinedRun?: boolean;
  } = $props();
  // The replica of the machine this chat is on (its pane provides it).
  const chatStore = useChat();

  const prompt = $derived(userText(turn));
  /** The images and files the user's message carries, kept by the bridge and
   *  drawn where they sit in its text. */
  const chips = $derived(sentChips(userAttachments(turn), (id) => chatStore.attachment(threadId, id)));
  /** What copying the message takes: its words, each attachment as `[name]`. */
  const promptPlain = $derived(plainTextOf(prompt, chips));
  const assistant = $derived(assistantOf(turn));
  const streaming = $derived(conversation.activeTurnId === turn.id);
  const answered = $derived(turn.status !== "queued" && turn.status !== "cancelled");
  /** The run went on in a later turn: what this one holds is the answer so
   *  far, shown as it was written — never folded away as finished work. */
  const continued = $derived(!streaming && turn.continuedIn !== undefined);
  let workOpen = $state(false);

  /** The answer as an ordered list of text runs and blocks (its text alone,
   *  for a message that carries no segments). */
  const parts = $derived.by<unknown[]>(() => {
    if (!assistant) return [];
    if (Array.isArray(assistant.segments) && assistant.segments.length > 0) {
      return assistant.segments;
    }
    const content = typeof assistant.content === "string" ? assistant.content : "";
    return content ? [{ type: "text", text: content }] : [];
  });
  const items = $derived(groupParts(parts));
  /** The thought being written: the turn's last part while it runs — any
   *  later activity settles it. */
  const liveThought = $derived.by(() => {
    if (!streaming) return undefined;
    const step = lastStepOf(parts[parts.length - 1]);
    return step?.type === "thinking" ? step : undefined;
  });
  const split = $derived(splitAnswer(items));
  const files = $derived(streaming || turn.changes ? [] : changedFiles(parts));
  /** The usage limit the turn ended on, on this machine's clock. */
  const limit = $derived(turn.status === "error" ? conversation.limitOf(turn.id) : undefined);
  const latest = $derived(conversation.turns[conversation.turns.length - 1]?.id === turn.id);
  /** The closing answer's text, for its copy button. */
  const answerText = $derived(
    split.answer.map((i) => (i.kind === "text" ? i.text : "")).join("\n\n"),
  );

  // --- elapsed time ---------------------------------------------------------
  let now = $state(untrack(() => Date.now()));
  $effect(() => {
    if (!streaming) return;
    now = Date.now();
    const tick = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(tick);
  });
  const elapsed = $derived(
    streaming
      ? formatElapsed(now - turn.createdAt)
      : turn.completedAt
        ? formatElapsed(turn.completedAt - turn.createdAt)
        : null,
  );
  const foldLabel = $derived.by(() => {
    if (turn.status === "aborted") {
      return elapsed ? i18n.t("chat.stoppedAfter", { time: elapsed }) : i18n.t("chat.stopped");
    }
    if (turn.status === "error") {
      return elapsed ? i18n.t("chat.failedAfter", { time: elapsed }) : i18n.t("chat.failed");
    }
    return elapsed ? i18n.t("chat.workedFor", { time: elapsed }) : i18n.t("chat.showWork");
  });

  function openFile(path: string) {
    const absolute = path.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(path) ? path : `${cwd}/${path}`;
    terminals.openFile(absolute, cwd);
  }
</script>

{#snippet timeline(list: TimelineItem[], live: boolean)}
  {#each list as item, i (i)}
    {#if item.kind === "text"}
      {@const chunks = splitStreamingMarkdown(item.text)}
      <!-- One MarkdownView per settled chunk: a chunk that did not change keeps
           its parsed document and DOM, so a streamed update re-renders only the
           chunk still being written (`streamingMarkdown.ts`) — and that one,
           the reply's growing tail, is parsed and highlighted as live. -->
      <div class={cn(text.body, chat.prose, live && "chat-streaming")} data-chat-find="">
        {#each chunks as chunk, ci (ci)}
          <MarkdownView
            source={chunk}
            baseDir={cwd}
            inline
            live={live && i === list.length - 1 && ci === chunks.length - 1}
            onopenfile={openFile}
          />
        {/each}
      </div>
    {:else if item.kind === "work"}
      <ChatWorkGroup parts={item.parts} {live} {liveThought} turnId={turn.id} {conversation} />
    {:else}
      <ChatBlock block={item.block} {threadId} {conversation} {live} compact />
    {/if}
  {/each}
{/snippet}

<div class="flex flex-col gap-2">
  {#if prompt || chips.length > 0}
    <div class="group/message flex flex-col items-end gap-0.5">
      <ChatUserText
        text={prompt}
        attachments={chips}
        class={cn(turn.status === "cancelled" && "opacity-60")}
      />
      <ChatMessageMeta text={promptPlain} at={turn.createdAt} align="end" />
      {#if joinedRun}
        <p class={cn(text.meta, "flex items-center gap-1")}>
          <Icon icon={CornerDownRightIcon} class={cn(icon.status, "shrink-0")} />
          {i18n.t("chat.joinedRun")}
        </p>
      {/if}
    </div>
    {#if turn.status === "cancelled"}
      <p class={cn(text.meta, "-mt-1 text-right")}>{i18n.t("chat.cancelled")}</p>
    {/if}
  {/if}

  {#if answered}
    <div class="group/message flex min-w-0 flex-col gap-1">
      {#if streaming}
        {@render timeline(items, true)}
        <div class={cn(text.meta, "flex items-center gap-2 px-2 py-1")}>
          <ChatWorkingGlyph />
          <ShimmerText class="tabular-nums">{i18n.t("chat.workingFor", { time: elapsed ?? "" })}</ShimmerText>
        </div>
      {:else if continued}
        {@render timeline(items, false)}
        <div class="flex items-center gap-2 px-0.5">
          <span class={cn(text.meta, "flex shrink-0 items-center gap-1")}>
            <Icon icon={ArrowDown01Icon} class={cn(icon.status, "shrink-0")} />
            {i18n.t("chat.continuesBelow")}
          </span>
          <span class={chat.foldRule} aria-hidden="true"></span>
        </div>
      {:else}
        {#if split.work.length > 0}
          <Collapsible.Root bind:open={workOpen}>
            <div class="flex items-center gap-2 px-0.5">
              <Collapsible.Trigger class={cn(chat.fold, focus.ring)}>
                <span class="tabular-nums">{foldLabel}</span>
                <Icon
                  icon={ArrowRight01Icon}
                  class={cn(icon.status, "shrink-0 transition-transform", workOpen && "rotate-90")}
                />
              </Collapsible.Trigger>
              <span class={chat.foldRule} aria-hidden="true"></span>
            </div>
            <Collapsible.Content>
              <div class="mt-1 flex flex-col gap-1 border-l border-border/60 pl-2">
                {@render timeline(split.work, false)}
              </div>
            </Collapsible.Content>
          </Collapsible.Root>
        {:else if turn.status === "aborted" && split.answer.length === 0}
          <p class={cn(text.meta, "px-2")}>{i18n.t("chat.stopped")}</p>
        {/if}

        {@render timeline(split.answer, false)}

        {#if turn.changes}
          <ChatTurnChanges changes={turn.changes} {threadId} turnId={turn.id} folder={cwd} />
        {:else if files.length > 0}
          <div class={cn(chat.card, "mt-1 flex flex-col gap-0.5 p-1.5")}>
            <span class={cn(text.menuLabel, "px-1.5 pb-1 pt-0.5")}>
              {i18n.plural(files.length, "chat.filesChangedOne", "chat.filesChanged")}
            </span>
            {#each files as file (file.filename)}
              <button type="button" class={cn(row.list, row.listInactive)} onclick={() => openFile(file.filename)}>
                <Icon icon={FileEditIcon} class={cn(icon.decorative, "shrink-0 opacity-70")} />
                <span class="min-w-0 flex-1 truncate text-left font-mono text-[11px] text-foreground/90">
                  {file.filename}
                </span>
                <span class={cn(text.indicator, "shrink-0 font-mono text-emerald-600 dark:text-emerald-400")}>
                  +{file.additions}
                </span>
                <span class={cn(text.indicator, "shrink-0 font-mono text-red-600 dark:text-red-400")}>
                  −{file.deletions}
                </span>
              </button>
            {/each}
          </div>
        {/if}

        {#if limit}
          <ChatUsageLimit {limit} {threadId} turnId={turn.id} {latest} />
        {/if}

        {#if answerText}
          <ChatMessageMeta text={answerText} at={turn.completedAt} />
        {/if}
      {/if}
    </div>
  {/if}
</div>
