<script lang="ts">
  // Status-bar backend indicator: a colored icon that opens a popover with live,
  // accurate detail about the Rust backend connection. Color tracks the state
  // (green = connected, amber = connecting, red = unreachable).
  //
  // GitHub's passive readout (unread notifications + API rate limit — the two
  // provider values only GitHub has, per its capabilities) lives in
  // this popover instead of its own status-bar button: both answer "how is the
  // app talking to the outside", and folding them together keeps the bar quiet.
  // Unread notifications stay passively visible as a dot on the trigger, so the
  // signal the old button carried isn't lost behind a click.
  import * as Popover from "$lib/components/ui/popover";
  import ResourceSummary from "$lib/components/ResourceSummary.svelte";
  import { app } from "$lib/state/app.svelte";
  import { sourceControl } from "$lib/state/source.svelte";
  import { PRESENTATION } from "$lib/source/presentation";
  import { resources } from "$lib/state/resources.svelte";
  import { cn } from "$lib/utils";
  import { icon as iconSize, overlay, shell, text } from "$lib/design";
  import { TooltipSimple } from "$lib/components/ui/tooltip";
  import { i18n } from "$lib/i18n";
  import { Icon } from "$lib/components/ui/icon";
  // FOR-DEV: stand-in — `ServerIcon` is free on hugeicons.com but absent from
  // core-free-icons@4.2.3. Swap when it ships (FOR-DEV.md → Icons).
  import ServerIcon from "@hugeicons/core-free-icons/ServerStack01Icon";
  import SettingsIcon from "@hugeicons/core-free-icons/Settings01Icon";
  import {
    shouldPreventStatusPopoverAutoFocus,
    type StatusPopoverCloseReason,
  } from "./status-popover-focus";

  const backend = $derived(
    app.backend === "ready"
      ? {
          dot: "bg-green-500",
          icon: "text-green-600 dark:text-green-400",
          label: i18n.t("status.connected"),
        }
      : app.backend === "connecting"
        ? {
            dot: "bg-amber-500",
            icon: "text-amber-600 dark:text-amber-400",
            label: i18n.t("status.connecting"),
          }
        : {
            dot: "bg-destructive",
            icon: "text-destructive",
            label: i18n.t("status.unreachable"),
          },
  );

  // Same gate the standalone button had: the status-bar setting is on and `gh`
  // is installed + signed in (nothing to show otherwise).
  const showGithub = $derived(
    (app.settings.sourceControl?.statusBarEnabled ?? true) && sourceControl.usable("github"),
  );
  // The unread count is only polled when its setting is on; without it the store
  // holds a stale zero, which must not be shown as fact.
  const showUnread = $derived(
    showGithub && app.settings.sourceControl?.notificationsEnabled === true,
  );
  const unread = $derived(showUnread ? sourceControl.notifications : 0);
  const rate = $derived(sourceControl.rateLimit);

  // The trigger tooltip carries the unread count too — the dot says "something",
  // the tooltip says what.
  const triggerLabel = $derived(
    unread > 0
      ? `${backend.label} · ${i18n.plural(unread, "status.sourceUnreadOne", "status.sourceUnreadOther")}`
      : backend.label,
  );

  // Controlled so the settings row can close the popover explicitly.
  let open = $state(false);
  let triggerRef = $state<HTMLButtonElement | null>(null);
  let contentRef = $state<HTMLElement | null>(null);
  let triggerTooltipOpen = $state(false);
  let closeReason = $state<StatusPopoverCloseReason>("programmatic");

  // The resource section renders only while the feature is on; its sampling
  // lease follows the popover's lifecycle (open = sample, closed = parked).
  const showResources = $derived(resources.enabled);

  /** Opening is the moment to re-read the two cheap GitHub values (so the
   *  popover never shows a figure up to one poll interval old) and to take /
   *  release the resource-sampling lease. */
  function onOpenChange(next: boolean): void {
    if (next) {
      closeReason = "programmatic";
      triggerTooltipOpen = false;
    }
    if (showResources) {
      if (next) void resources.open();
      else void resources.close();
    }
    if (!next || !showGithub) return;
    void sourceControl.refreshRateLimit();
    if (showUnread) void sourceControl.refreshNotifications();
  }

  function onInteractOutside(event?: PointerEvent): void {
    closeReason = "outside";
    open = false;
    const target = event?.target;
    if (target instanceof HTMLElement) queueMicrotask(() => target.focus());
  }

  // Bits UI owns the normal dismissible layer. This window fallback keeps the
  // pointer-to-terminal handoff deterministic when the host WebView targets a
  // native surface outside the DOM tree.
  function onWindowPointerDown(event: PointerEvent): void {
    if (!open || !contentRef || !triggerRef) return;
    const target = event.target;
    if (target instanceof Node && !contentRef.contains(target) && !triggerRef.contains(target)) {
      onInteractOutside(event);
    }
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

<Popover.Root bind:open {onOpenChange}>
  <TooltipSimple bind:open={triggerTooltipOpen} title={triggerLabel}>
    {#snippet children(tp)}
      <Popover.Trigger
        bind:ref={triggerRef}
        {...tp}
        class={cn(
          shell.statusBarAction,
          "relative text-muted-foreground hover:bg-accent hover:text-accent-foreground",
        )}
        aria-label={triggerLabel}
      >
        <Icon icon={ServerIcon} class={cn(iconSize.action, backend.icon)} />
        {#if unread > 0}
          <span
            class="absolute right-1 top-1 size-1.5 rounded-full bg-primary ring-1 ring-background"
            aria-hidden="true"
          ></span>
        {/if}
      </Popover.Trigger>
    {/snippet}
  </TooltipSimple>
  <Popover.Content
    bind:ref={contentRef}
    align="end"
    side="top"
    width="status"
    padding="none"
    onInteractOutside={onInteractOutside}
    onEscapeKeydown={() => (closeReason = "escape")}
    onCloseAutoFocus={(event) => {
      triggerTooltipOpen = false;
      if (shouldPreventStatusPopoverAutoFocus(closeReason)) {
        event.preventDefault();
      } else {
        // The trigger is wrapped by TooltipSimple; keep Bits' default restoration
        // and repair the nested-scope fallback if it lands on document.body.
        queueMicrotask(() => triggerRef?.focus());
      }
    }}
  >
    <div class="flex flex-col gap-2 p-3">
      <div class="flex items-center gap-2">
        <span class={cn("size-2 shrink-0 rounded-full", backend.dot)}></span>
        <span class="text-sm font-medium text-foreground">{backend.label}</span>
      </div>
      <p class={text.meta}>{i18n.t("status.backendDesc")}</p>
      {#if app.errorMessage}
        <div
          class={cn(
            "rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-destructive",
            text.meta,
          )}
        >
          {app.errorMessage}
        </div>
      {/if}
      <div class={cn(overlay.dataRow, "border-t border-border/60 pt-2")}>
        <span class={cn("min-w-0 truncate", text.meta)}>{i18n.t("status.backendRepos")}</span>
        <span class={cn("shrink-0 font-medium tabular-nums text-foreground", text.body)}>
          {app.repos.length}
        </span>
      </div>
    </div>

    {#if showResources}
      <ResourceSummary />
      <button
        type="button"
        class="flex w-full items-center gap-1.5 border-t border-border/60 px-3 py-2 text-muted-foreground hover:text-foreground {text.meta}"
        onclick={() => {
          closeReason = "navigation";
          open = false;
          app.openSettings("resources");
        }}
      >
        <Icon icon={SettingsIcon} class="size-3.5" />
        {i18n.t("resources.settingsLink")}
      </button>
    {/if}

    {#if showGithub}
      <div class="flex flex-col gap-2 border-t border-border/60 p-3">
        <div class="flex items-center gap-1.5">
          <Icon icon={PRESENTATION.github.icon} class="size-3.5 text-muted-foreground" />
          <span class="text-sm font-medium text-foreground">{PRESENTATION.github.name}</span>
        </div>
        {#if showUnread}
          <div class={overlay.dataRow}>
            <span class={cn("min-w-0 truncate", text.meta)}>{i18n.t("status.sourceUnread")}</span>
            <span
              class={cn(
                "shrink-0 font-medium tabular-nums",
                unread > 0 ? "text-foreground" : "text-muted-foreground",
                text.body,
              )}
            >
              {unread}
            </span>
          </div>
        {/if}
        <div class={overlay.dataRow}>
          <span class={cn("min-w-0 truncate", text.meta)}>{i18n.t("source.account.rateLimit")}</span>
          <span class={cn("shrink-0 font-medium tabular-nums text-foreground", text.body)}>
            {#if rate}
              {rate.remaining} / {rate.limit}
            {:else}
              <span class="text-muted-foreground">—</span>
            {/if}
          </span>
        </div>
      </div>

      <button
        type="button"
        class="flex w-full items-center gap-1.5 border-t border-border/60 px-3 py-2 text-muted-foreground hover:text-foreground {text.meta}"
        onclick={() => {
          closeReason = "navigation";
          open = false;
          app.openSettings("source");
        }}
      >
        <Icon icon={SettingsIcon} class="size-3.5" />
        {i18n.t("status.sourceSettings")}
      </button>
    {/if}
  </Popover.Content>
</Popover.Root>
