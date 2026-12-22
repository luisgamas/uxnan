<script lang="ts">
  // Settings → Updates: the agent CLIs on this PC, the version each one is and
  // a one-click update when a newer one is out. The bridge owns it — it knows
  // the versions, updates each CLI the way it was installed and says how it
  // went (`AgentDescriptor.update`) — so the phone offers the same. An install
  // only its package manager can update shows the command to run instead.
  import { Button } from "$lib/components/ui/button";
  import { Switch } from "$lib/components/ui/switch";
  import { Spinner } from "$lib/components/ui/spinner";
  import { Icon } from "$lib/components/ui/icon";
  import DownloadIcon from "@hugeicons/core-free-icons/Download01Icon";
  import RotateCcwIcon from "@hugeicons/core-free-icons/Rotate01Icon";
  import AgentLogo from "$lib/components/AgentLogo.svelte";
  import CodeBlock from "$lib/components/CodeBlock.svelte";
  import SettingsRow from "$lib/components/SettingsRow.svelte";
  import SettingsSection from "$lib/components/SettingsSection.svelte";
  import type { AgentUpdate } from "$shared/agents/agent-capabilities";
  import { bridgeAgentLogo } from "$lib/bridge/agents";
  import { requestAgentUpdate } from "$lib/bridge/agentUpdates";
  import { bridge } from "$lib/bridge/client.svelte";
  import { chat } from "$lib/bridge/chat.svelte";
  import { app } from "$lib/state/app.svelte";
  import { toastError } from "$lib/toast";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { icon, text } from "$lib/design";

  let checking = $state(false);

  const agents = $derived(chat.agents.filter((a) => a.available));
  /** Updates the bridge can do, for "Update all". */
  const ready = $derived(
    agents.filter((a) => a.update?.available && a.update.canApply && a.update.phase !== "updating"),
  );

  async function check() {
    checking = true;
    try {
      await chat.checkAgentUpdates();
    } catch (err) {
      toastError(err);
    } finally {
      checking = false;
    }
  }

  function versionLine(update: AgentUpdate | undefined): string {
    if (!update) return i18n.t("agentUpdates.unknown");
    const version = update.installedVersion;
    if (update.phase === "updating") {
      return i18n.t("agentUpdates.updatingFrom", { version, latest: update.latestVersion ?? "" });
    }
    if (update.available) {
      return i18n.t("agentUpdates.available", { version, latest: update.latestVersion ?? "" });
    }
    return update.latestVersion ? i18n.t("agentUpdates.current", { version }) : version;
  }
</script>

{#snippet actions()}
  <div class="flex flex-wrap items-center justify-end gap-1.5">
    <Button variant="outline" size="sm" disabled={checking} onclick={() => void check()}>
      {#if checking}
        <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
      {:else}
        <Icon icon={RotateCcwIcon} data-icon="inline-start" />
      {/if}
      {i18n.t("updates.checkNow")}
    </Button>
    {#if ready.length > 1}
      <Button size="sm" onclick={() => ready.forEach((a) => void requestAgentUpdate(chat, a.agentId))}>
        <Icon icon={DownloadIcon} data-icon="inline-start" />
        {i18n.t("agentUpdates.updateAll")}
      </Button>
    {/if}
  </div>
{/snippet}

{#snippet updateControl(agentId: string, update: AgentUpdate)}
  {#if update.phase === "updating"}
    <Button size="sm" disabled>
      <Spinner data-icon="inline-start" aria-label={i18n.t("common.loading")} />
      {i18n.t("agentUpdates.updating")}
    </Button>
  {:else if update.available && update.canApply}
    <Button size="sm" onclick={() => void requestAgentUpdate(chat, agentId)}>
      <Icon icon={DownloadIcon} data-icon="inline-start" />
      {i18n.t(update.phase === "failed" ? "agentUpdates.retry" : "agentUpdates.update")}
    </Button>
  {/if}
{/snippet}

<SettingsSection
  title={i18n.t("agentUpdates.title")}
  description={i18n.t("agentUpdates.desc")}
  headerAction={bridge.connected ? actions : undefined}
>
  {#if !bridge.connected}
    <p class={text.meta}>{i18n.t("agentUpdates.noBridge")}</p>
  {:else}
    <div class="divide-y divide-border/60">
      {#each agents as agent (agent.agentId)}
        {@const update = agent.update}
        {@const command = update?.failure?.command ?? (update?.available ? update.command : undefined)}
        {#snippet control()}
          {#if update}{@render updateControl(agent.agentId, update)}{/if}
        {/snippet}
        <SettingsRow
          label={agent.displayName}
          description={versionLine(update)}
          control={update?.phase === "updating" || (update?.available && update.canApply) ? control : undefined}
        >
          {#snippet leading()}
            <AgentLogo logo={bridgeAgentLogo(agent.agentId)} class={icon.brand} />
          {/snippet}
          {#if update?.failure || (update?.available && command)}
            <div class="space-y-1.5">
              {#if update.failure}
                <p class={cn(text.meta, "text-destructive")}>{i18n.t("agentUpdates.failed")}</p>
                <p class={cn(text.meta, "break-words whitespace-pre-line")}>{update.failure.message}</p>
              {/if}
              {#if command}
                <p class={text.meta}>
                  {i18n.t(update.failure ? "bridge.orRunIt" : "agentUpdates.runIt")}
                </p>
                <CodeBlock value={command} />
              {/if}
            </div>
          {/if}
        </SettingsRow>
      {/each}
      <SettingsRow label={i18n.t("agentUpdates.notices")} description={i18n.t("agentUpdates.noticesDesc")}>
        {#snippet control()}
          <Switch
            checked={app.settings.agentUpdateNotices !== false}
            aria-label={i18n.t("agentUpdates.notices")}
            onCheckedChange={(on) => {
              app.settings.agentUpdateNotices = on;
              void app.persistSettings();
            }}
          />
        {/snippet}
      </SettingsRow>
    </div>
  {/if}
</SettingsSection>
