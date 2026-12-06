<script lang="ts">
  // Settings → Bridge & mobile → Shared links: every link this computer's
  // bridge published (from any client, or by an agent), with its time left,
  // Copy and Revoke, whether agents may publish at all, and how long a new
  // link lives unless its publisher says (the shared `shareLifetimeDays`).
  //
  // A client of the bridge like every other place that shows them: it reads the
  // one replica in `shares` and asks the bridge for each change (`share/*`,
  // `settings/set { agentSharing }`). Revoking is always offered, whatever the
  // agent switch says.
  import { Button } from "$lib/components/ui/button";
  import { Switch } from "$lib/components/ui/switch";
  import { Segmented } from "$lib/components/ui/segmented";
  import { chat } from "$lib/bridge/chat.svelte";
  import { SHARE_LIFETIME_DAYS, type ShareLifetimeDays } from "$shared/models/share";
  import { Icon } from "$lib/components/ui/icon";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import SettingsSection from "$lib/components/SettingsSection.svelte";
  import SettingsRow from "$lib/components/SettingsRow.svelte";
  import CopyIcon from "@hugeicons/core-free-icons/Copy01Icon";
  import DeleteIcon from "@hugeicons/core-free-icons/Delete02Icon";
  import { bridge, bridgeErrorText } from "$lib/bridge/client.svelte";
  import { SHARED_LINKS_ANCHOR, shares, shareExpiryLabel } from "$lib/bridge/shares.svelte";
  import { clipboardWrite } from "$lib/clipboard";
  import { toast } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { icon, text } from "$lib/design";
  import type { ShareRecord } from "$shared/models/share";

  const connected = $derived(bridge.connected);
  let switching = $state(false);
  let revoking = $state<ShareRecord | null>(null);
  let confirmOpen = $state(false);

  const kindLabel = (record: ShareRecord): string =>
    record.kind === "view"
      ? i18n.t("share.kindView")
      : record.kind === "markdown"
        ? i18n.t("share.kindMarkdown")
        : i18n.t("share.kindHtml");

  async function setAgentSharing(on: boolean): Promise<void> {
    switching = true;
    try {
      await shares.setAgentSharing(on);
    } catch (err) {
      toast.error(bridgeErrorText(err));
    } finally {
      switching = false;
    }
  }

  const lifetimeOptions = SHARE_LIFETIME_DAYS.map((d) => ({
    value: d === null ? "never" : String(d),
    label: d === null ? i18n.t("share.expiryNever") : i18n.t("share.expiryDays", { n: d }),
  }));
  const lifetime = $derived(shares.defaultLifetime);
  let savingLifetime = $state(false);

  async function setLifetime(value: string): Promise<void> {
    const days: ShareLifetimeDays = value === "never" ? null : (Number(value) as ShareLifetimeDays);
    if (days === lifetime || savingLifetime) return;
    savingLifetime = true;
    try {
      await chat.setShareLifetime(days);
    } catch (err) {
      toast.error(bridgeErrorText(err));
    } finally {
      savingLifetime = false;
    }
  }

  async function copy(record: ShareRecord): Promise<void> {
    if (!record.url) return;
    await clipboardWrite(record.url);
    toast.success(i18n.t("share.copied"));
  }

  async function confirmRevoke(): Promise<void> {
    const target = revoking;
    revoking = null;
    if (!target) return;
    try {
      await shares.revoke(target.shareId);
      toast.success(i18n.t("share.revoked"));
    } catch (err) {
      toast.error(bridgeErrorText(err));
    }
  }
</script>

{#if connected && shares.supported}
  <SettingsSection
    id={SHARED_LINKS_ANCHOR}
    title={i18n.t("share.settingsTitle")}
    description={i18n.t("share.settingsDesc")}
  >
    <div class="divide-y divide-border/60">
      <SettingsRow
        label={i18n.t("share.agentSharing")}
        description={i18n.t("share.agentSharingDesc")}
        for="share-agent-switch"
      >
        {#snippet control()}
          <Switch
            id="share-agent-switch"
            checked={shares.agentSharing}
            disabled={switching}
            onCheckedChange={(on) => void setAgentSharing(on)}
          />
        {/snippet}
      </SettingsRow>

      <SettingsRow label={i18n.t("share.defaultLifetime")} description={i18n.t("share.defaultLifetimeDesc")}>
        {#snippet control()}
          <Segmented
            label={i18n.t("share.defaultLifetime")}
            value={lifetime === null ? "never" : String(lifetime)}
            options={lifetimeOptions}
            onValueChange={(v) => void setLifetime(v)}
          />
        {/snippet}
      </SettingsRow>

      {#if shares.availability !== "ready"}
        <SettingsRow
          label={i18n.t("share.unavailable")}
          description={shares.availability === "update-needed"
            ? i18n.t("share.needsUpdate")
            : i18n.t("share.needsRelay")}
        />
      {/if}

      {#if shares.shares.length === 0}
        <p class={cn(text.meta, "py-3")}>{i18n.t("share.none")}</p>
      {:else}
        <ul class="divide-y divide-border/60" aria-label={i18n.t("share.settingsTitle")}>
          {#each shares.shares as record (record.shareId)}
            <li class="flex min-h-12 items-center gap-3 py-2" data-share-id={record.shareId}>
              <div class="min-w-0 flex-1">
                <p class={cn(text.bodyStrong, "truncate")}>{record.title}</p>
                <p class={cn(text.meta, "truncate")}>
                  {kindLabel(record)} · {shareExpiryLabel(record.expiresInMs, (k, p) =>
                    i18n.t(k as never, p),
                  )}{record.publishedBy === "agent" ? ` · ${i18n.t("share.byAgent")}` : ""}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={i18n.t("share.copy")}
                title={i18n.t("share.copy")}
                disabled={!record.url}
                onclick={() => void copy(record)}
              >
                <Icon icon={CopyIcon} class={icon.action} />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                class="text-muted-foreground hover:text-destructive"
                aria-label={i18n.t("share.revoke")}
                title={i18n.t("share.revoke")}
                onclick={() => {
                  revoking = record;
                  confirmOpen = true;
                }}
              >
                <Icon icon={DeleteIcon} class={icon.action} />
              </Button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </SettingsSection>

  <ConfirmDialog
    bind:open={confirmOpen}
    title={i18n.t("share.revokeTitle", { title: revoking?.title ?? "" })}
    description={i18n.t("share.revokeDesc")}
    confirmLabel={i18n.t("share.revoke")}
    danger
    ondismiss={() => (revoking = null)}
    onconfirm={() => void confirmRevoke()}
  />
{/if}
