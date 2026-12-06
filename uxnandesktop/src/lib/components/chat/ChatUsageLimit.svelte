<script lang="ts">
  // A turn that ended on the agent's usage limit (`Turn.usageLimit`): what
  // happened, when the limit resets, and the two ways on — continue with
  // another agent now (the same "Continue with another agent…" every menu
  // offers, `thread/transfer`), or let the bridge continue this conversation
  // when the limit resets (`turn/scheduleContinue`). The bridge holds that
  // timer, so it fires with the app closed; once set the card counts down to
  // it and can cancel it. The phone shows the same card.
  import { untrack } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import Clock01Icon from "@hugeicons/core-free-icons/Clock01Icon";
  import type { LocalUsageLimit } from "$lib/bridge/conversation.svelte";
  import { useChat } from "$lib/bridge/chat.svelte";
  import { chatActionUi } from "$lib/bridge/chatActions.svelte";
  import { formatReset, formatResetAbsolute } from "$lib/usageFormat";
  import { toastError } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { chat as chatTokens, icon, text } from "$lib/design";

  let {
    limit,
    threadId,
    turnId,
    latest,
  }: {
    limit: LocalUsageLimit;
    threadId: string;
    turnId: string;
    /** The conversation's newest turn: only then is there anything to continue. */
    latest: boolean;
  } = $props();

  const chat = useChat();
  const agentName = $derived(
    chat.agents.find((a) => a.agentId === limit.agentId)?.displayName ?? limit.agentId,
  );

  // A countdown re-reads the clock once a minute.
  let now = $state(untrack(() => Date.now()));
  $effect(() => {
    const tick = setInterval(() => (now = Date.now()), 30_000);
    return () => clearInterval(tick);
  });
  const resetsIn = $derived((void now, formatReset(limit.resetsAt)));
  const resetsAt = $derived((void now, formatResetAbsolute(limit.resetsAt)));
  const continuesIn = $derived((void now, formatReset(limit.continueAt)));

  let busy = $state(false);
  async function act(run: () => Promise<unknown>) {
    busy = true;
    try {
      await run();
    } catch (err) {
      toastError(err);
    } finally {
      busy = false;
    }
  }

  function continueElsewhere() {
    const thread = chat.threads.get(threadId);
    if (thread) chatActionUi.transferring = thread;
  }
</script>

<div class={cn(chatTokens.card, "mt-1 flex flex-col gap-2")} role="status">
  <div class="flex min-w-0 items-start gap-2">
    <Icon icon={Clock01Icon} class={cn(icon.status, "mt-0.5 shrink-0 text-amber-600 dark:text-amber-400")} />
    <div class="flex min-w-0 flex-col gap-0.5">
      <span class="text-[13px] font-medium text-foreground">
        {i18n.t("chat.limitTitle", { agent: agentName })}
      </span>
      <span class={text.meta}>
        {#if continuesIn}
          {i18n.t("chat.limitScheduled", { time: continuesIn })}
        {:else if resetsIn}
          {resetsAt
            ? i18n.t("chat.limitResetsAt", { time: resetsIn, at: resetsAt })
            : i18n.t("chat.limitResets", { time: resetsIn })}
        {:else if limit.resetsAt !== undefined}
          {i18n.t("chat.limitResetPassed")}
        {:else}
          {i18n.t("chat.limitResetUnknown")}
        {/if}
      </span>
    </div>
  </div>
  {#if latest}
    <div class="flex flex-wrap items-center gap-1.5">
      <Button size="sm" variant="outline" disabled={busy} onclick={continueElsewhere}>
        {i18n.t("chat.limitContinueOther")}
      </Button>
      {#if limit.continueAt !== undefined}
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onclick={() => void act(() => chat.cancelContinue(threadId, turnId))}
        >
          {i18n.t("chat.limitCancel")}
        </Button>
      {:else if resetsIn}
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onclick={() => void act(() => chat.scheduleContinue(threadId, turnId))}
        >
          {i18n.t("chat.limitContinueAtReset")}
        </Button>
      {/if}
    </div>
  {/if}
</div>
