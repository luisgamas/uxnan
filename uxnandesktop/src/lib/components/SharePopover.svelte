<script lang="ts">
  // The Share action on an artifact — an agent view in the chat, an HTML or
  // Markdown file tab. One icon button opens a small popover:
  //
  // - no link yet: how long it should live, and "Create link";
  // - a link: the link itself, Copy, Republish (a file's current content
  //   under the same link) and Revoke;
  // - the bridge's relay is not set up (or predates shared links): the line
  //   that says so and the button that opens Remote access;
  // - always, when the caller can hand over the page: "Export as HTML file",
  //   which needs no relay at all.
  //
  // The bridge does the work (`share/*`); this only asks it, through the share
  // replica of the bridge the artifact lives on.
  import { SHARE_LIFETIME_DAYS, type ShareLifetimeDays, type ShareSourceParams } from "$shared/models/share";
  import { untrack } from "svelte";
  import * as Popover from "$lib/components/ui/popover";
  import { Button } from "$lib/components/ui/button";
  import { Segmented } from "$lib/components/ui/segmented";
  import { Spinner } from "$lib/components/ui/spinner";
  import { Icon } from "$lib/components/ui/icon";
  import ShareIcon from "@hugeicons/core-free-icons/Share08Icon";
  import CopyIcon from "@hugeicons/core-free-icons/Copy01Icon";
  import DownloadIcon from "@hugeicons/core-free-icons/Download01Icon";
  import { bridgeErrorText } from "$lib/bridge/client.svelte";
  import { shareExpiryLabel, type ShareStore } from "$lib/bridge/shares.svelte";
  import { REMOTE_ACCESS_ANCHOR } from "$lib/bridge/relay.svelte";
  import { openSettingsAt } from "$lib/settingsAnchor";
  import { clipboardWrite } from "$lib/clipboard";
  import { fsWriteFile } from "$lib/api";
  import { toast } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { focus, icon, iconButton, text } from "$lib/design";

  let {
    store,
    source,
    title,
    exportHtml,
    beforePublish,
    class: className,
  }: {
    /** The share replica of the bridge this artifact lives on. */
    store: ShareStore;
    source: ShareSourceParams | null;
    /** The page's title; the bridge picks one from the artifact when absent. */
    title?: string;
    /** The self-contained page, for "Export as HTML file" (views). */
    exportHtml?: () => Promise<string>;
    /** Runs before publishing (a file tab saves its edits first). */
    beforePublish?: () => Promise<void>;
    class?: string;
  } = $props();

  let open = $state(false);
  let busy = $state<"create" | "update" | "revoke" | "export" | null>(null);
  // Starts from the bridge's default lifetime (a shared setting) every time
  // the popover opens; picking another here applies to this link only.
  let days = $state<ShareLifetimeDays>(untrack(() => store.defaultLifetime));
  $effect(() => {
    if (open) days = untrack(() => store.defaultLifetime);
  });
  const existing = $derived(source ? store.find(source) : undefined);
  const availability = $derived(store.availability);
  const label = $derived(i18n.t("share.action"));

  const expiryOptions = SHARE_LIFETIME_DAYS.map((d) => ({
    value: d === null ? "never" : String(d),
    label: d === null ? i18n.t("share.expiryNever") : i18n.t("share.expiryDays", { n: d }),
  }));

  async function run(kind: NonNullable<typeof busy>, work: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = kind;
    try {
      await work();
    } catch (err) {
      toast.error(bridgeErrorText(err));
    } finally {
      busy = null;
    }
  }

  async function copy(url: string | undefined): Promise<void> {
    if (!url) return;
    await clipboardWrite(url);
    toast.success(i18n.t("share.copied"));
  }

  const create = () =>
    run("create", async () => {
      if (!source) return;
      await beforePublish?.();
      const record = await store.create(source, days, title);
      await copy(record.url);
    });

  const republish = () =>
    run("update", async () => {
      if (!existing) return;
      await beforePublish?.();
      await store.update(existing.shareId);
      toast.success(i18n.t("share.republished"));
    });

  const revoke = () =>
    run("revoke", async () => {
      if (!existing) return;
      await store.revoke(existing.shareId);
      toast.success(i18n.t("share.revoked"));
    });

  const exportFile = () =>
    run("export", async () => {
      if (!exportHtml) return;
      const html = await exportHtml();
      const { save } = await import("@tauri-apps/plugin-dialog");
      const name = (title ?? "page").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "page";
      const path = await save({
        defaultPath: `${name}.html`,
        filters: [{ name: "HTML", extensions: ["html"] }],
      });
      if (typeof path !== "string") return;
      await fsWriteFile(path, html);
      toast.success(i18n.t("share.exported"));
    });

  async function openRemoteAccess(): Promise<void> {
    open = false;
    await openSettingsAt("bridge", REMOTE_ACCESS_ANCHOR);
  }
</script>

{#if source && store.supported}
  <Popover.Root bind:open>
    <Popover.Trigger
      title={label}
      aria-label={label}
      data-share-trigger
      class={cn(
        iconButton.xs,
        "inline-flex shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
        focus.ring,
        existing && "text-foreground",
        className,
      )}
    >
      <Icon icon={ShareIcon} class={icon.action} />
    </Popover.Trigger>
    <Popover.Content width="form" align="end" side="bottom" class="gap-3">
      <div class="space-y-1">
        <p class={text.bodyStrong}>{i18n.t("share.title")}</p>
        <p class={text.meta}>{i18n.t("share.privacy")}</p>
      </div>

      {#if existing}
        <div class="flex min-w-0 items-center gap-2 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1.5">
          <span class="min-w-0 flex-1 truncate font-mono text-xs" title={existing.url ?? ""}>
            {existing.url ?? i18n.t("share.linkLost")}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={i18n.t("share.copy")}
            title={i18n.t("share.copy")}
            disabled={!existing.url}
            onclick={() => void copy(existing.url)}
          >
            <Icon icon={CopyIcon} class={icon.action} />
          </Button>
        </div>
        <p class={text.meta}>{shareExpiryLabel(existing.expiresInMs, (k, p) => i18n.t(k as never, p))}</p>
        <div class="flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" class="mr-auto text-destructive" disabled={busy !== null} onclick={revoke}>
            {#if busy === "revoke"}<Spinner data-icon="inline-start" />{/if}
            {i18n.t("share.revoke")}
          </Button>
          {#if "path" in (source ?? {})}
            <Button variant="outline" size="sm" disabled={busy !== null} onclick={republish}>
              {#if busy === "update"}<Spinner data-icon="inline-start" />{/if}
              {i18n.t("share.republish")}
            </Button>
          {/if}
        </div>
      {:else if availability === "ready"}
        <div class="space-y-1.5">
          <p class={text.meta}>{i18n.t("share.expiryLabel")}</p>
          <Segmented
            fill
            label={i18n.t("share.expiryLabel")}
            value={days === null ? "never" : String(days)}
            options={expiryOptions}
            onValueChange={(v) => (days = v === "never" ? null : (Number(v) as ShareLifetimeDays))}
          />
        </div>
        <Button size="sm" class="w-full" disabled={busy !== null} onclick={create}>
          {#if busy === "create"}<Spinner data-icon="inline-start" />{/if}
          {busy === "create" ? i18n.t("share.creating") : i18n.t("share.create")}
        </Button>
      {:else}
        <p class={cn(text.meta, "text-foreground/80")}>
          {availability === "update-needed" ? i18n.t("share.needsUpdate") : i18n.t("share.needsRelay")}
        </p>
        <Button variant="outline" size="sm" class="w-full" onclick={() => void openRemoteAccess()}>
          {i18n.t("share.openRemoteAccess")}
        </Button>
      {/if}

      {#if exportHtml}
        <div class="border-t border-border/60 pt-2.5">
          <Button variant="ghost" size="sm" class="w-full justify-start" disabled={busy !== null} onclick={exportFile}>
            {#if busy === "export"}
              <Spinner data-icon="inline-start" />
            {:else}
              <Icon icon={DownloadIcon} class={icon.button} data-icon="inline-start" />
            {/if}
            {i18n.t("share.export")}
          </Button>
          <p class={cn(text.meta, "px-2.5")}>{i18n.t("share.exportHint")}</p>
        </div>
      {/if}
    </Popover.Content>
  </Popover.Root>
{/if}
