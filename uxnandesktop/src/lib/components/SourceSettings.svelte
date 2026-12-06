<script lang="ts">
  // Settings → Source control. One account/session panel per provider (each
  // CLI — `gh`, `glab` — owns its own sign-in), the shared toggles (dock
  // surface, status-bar readout, poll interval, notifications, confirm before
  // create/merge, what "Fix with agent" does) and AI description drafting.
  import { app } from "$lib/state/app.svelte";
  import { sourceControl } from "$lib/state/source.svelte";
  import { PRESENTATION, PROVIDER_IDS, sourceText } from "$lib/source/presentation";
  import { openExternal } from "$lib/api";
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import { i18n } from "$lib/i18n";
  import { cn } from "$lib/utils";
  import { field, text } from "$lib/design";
  import { aiCommitAgents, aiCommitModels } from "$lib/api";
  import type { AgentModel, FixWithAgent } from "$lib/types";
  // The full list resolves a logo (deprecated entries included); the choices
  // helper decides what the picker actually offers.
  import { AI_COMMIT_AGENTS, aiCommitAgentChoices } from "$lib/aiCommitPresets";
  import { Switch } from "$lib/components/ui/switch";
  import { Input } from "$lib/components/ui/input";
  import { Textarea } from "$lib/components/ui/textarea";
  import Combobox, { type ComboGroup } from "$lib/components/Combobox.svelte";
  import ModelPicker from "$lib/components/ModelPicker.svelte";
  import AgentLogo from "$lib/components/AgentLogo.svelte";
  import SettingsSection from "$lib/components/SettingsSection.svelte";
  import SettingsRow from "$lib/components/SettingsRow.svelte";
  import StatusDot from "$lib/components/StatusDot.svelte";

  const fixWithAgentGroups = $derived<ComboGroup[]>([
    {
      items: (["start", "prepare"] as const satisfies readonly FixWithAgent[]).map((value) => ({
        value,
        label: i18n.t(`source.settings.fixWithAgent.${value}`),
      })),
    },
  ]);

  function errText(e: unknown): string {
    if (e && typeof e === "object" && "message" in e) return String((e as { message: unknown }).message);
    return String(e);
  }

  function ensureSettings() {
    if (!app.settings.sourceControl) app.settings.sourceControl = {};
    return app.settings.sourceControl;
  }
  function persist() {
    void app.persistSettings();
  }

  // --- AI descriptions (mirrors Settings → AI commit messages) --------------
  /** Installed agents (null = not detected yet), so uninstalled ones show
   *  disabled rather than silently missing. */
  let aiAgentsInstalled = $state<Set<string> | null>(null);
  let aiModels = $state<AgentModel[]>([]);
  let aiModelsFor = $state(""); // which agent aiModels belongs to
  let aiModelsLoading = $state(false);
  /** Why discovery failed, if it did — distinct from an empty list (a broken or
   *  logged-out CLI is not the same as an agent with no models). */
  let aiModelsError = $state<string | null>(null);

  const aiAgentInstalled = (id: string) => aiAgentsInstalled?.has(id) ?? false;

  const aiAgentGroups = $derived<ComboGroup[]>([
    {
      items: [
        { value: "", label: i18n.t("source.settings.aiNone") },
        ...aiCommitAgentChoices(app.settings.sourceControl?.aiAgentId).map((a) => ({
          value: a.id,
          label: a.name,
          disabled: aiAgentsInstalled !== null && !aiAgentInstalled(a.id),
          meta:
            aiAgentsInstalled !== null && !aiAgentInstalled(a.id)
              ? i18n.t("settings.agentNotFound")
              : undefined,
        })),
      ],
    },
  ]);

  async function detectAiAgents() {
    try {
      aiAgentsInstalled = new Set(await aiCommitAgents());
    } catch {
      aiAgentsInstalled = new Set();
    }
  }

  async function loadAiModels(agent: string) {
    if (!agent) {
      aiModels = [];
      aiModelsFor = "";
      aiModelsError = null;
      return;
    }
    aiModelsLoading = true;
    aiModelsError = null;
    try {
      aiModels = await aiCommitModels(agent);
    } catch (e) {
      aiModels = [];
      aiModelsError = errText(e);
    } finally {
      aiModelsFor = agent;
      aiModelsLoading = false;
    }
  }

  function selectAiAgent(id: string) {
    ensureSettings().aiAgentId = id || undefined;
    ensureSettings().aiModel = undefined; // model ids are agent-specific
    persist();
    void loadAiModels(id);
  }

  // Language: "auto" + each app locale. Stored as the English language NAME, since
  // the backend prompt states it verbatim ("Write the description in Spanish").
  const aiLanguageGroups = $derived<ComboGroup[]>([
    {
      items: [
        { value: "auto", label: i18n.t("settings.aiCommitLanguageAuto") },
        { value: "English", label: i18n.t("settings.aiCommitLanguageEn") },
        { value: "Spanish", label: i18n.t("settings.aiCommitLanguageEs") },
      ],
    },
  ]);

  // The component only mounts while its Settings section is shown, so detect
  // installed agents on mount, then load the current agent's models once (the load
  // stamps aiModelsFor, so this doesn't loop).
  $effect(() => {
    if (aiAgentsInstalled === null) void detectAiAgents();
    const agent = app.settings.sourceControl?.aiAgentId ?? "";
    if (agent && aiModelsFor !== agent && !aiModelsLoading) void loadAiModels(agent);
  });
</script>

{#snippet aiAgentPrefix(item: { value: string })}
  {@const a = AI_COMMIT_AGENTS.find((x) => x.id === item.value)}
  {#if a}
    <AgentLogo logo={a.logo} class="size-4 shrink-0" />
  {/if}
{/snippet}

{#snippet pill(label: string)}
  <span
    class="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
  >
    {label}
  </span>
{/snippet}

<div class="space-y-8">
  <!-- Account / session, one block per provider: each CLI owns its own sign-in. -->
  {#each PROVIDER_IDS as provider (provider)}
    {@const st = sourceText(provider)}
    {@const status = sourceControl.statusFor(provider)}
    {@const usable = sourceControl.usable(provider)}
    <SettingsSection title={st.t("source.account.title")} description={st.t("source.account.desc")}>
      <SettingsRow label={st.t("source.account.status")}>
        {#snippet control()}
          <span class={cn("inline-flex items-center gap-1.5", text.body)}>
            <Icon icon={PRESENTATION[provider].icon} class="size-3.5 text-muted-foreground" />
            <StatusDot tone={usable ? "ok" : "off"} />
            {usable ? st.t("source.account.connected") : st.t("source.account.disconnected")}
          </span>
        {/snippet}
      </SettingsRow>
      <SettingsRow label={st.t("source.account.cli")}>
        {#snippet control()}
          {#if status?.cliInstalled}
            <span class={cn(text.body)}>{st.t("source.account.installed")}</span>
          {:else}
            <Button variant="outline" size="sm" onclick={() => void openExternal(PRESENTATION[provider].installUrl)}>
              {st.t("source.provider.install")}
            </Button>
          {/if}
        {/snippet}
      </SettingsRow>
      {#if status?.login}
        <SettingsRow label={st.t("source.account.signedInAs")}>
          {#snippet control()}
            <span class={cn("font-medium", text.body)}>{status.login}</span>
          {/snippet}
        </SettingsRow>
      {/if}
      {#if status && status.hosts.length > 0}
        <SettingsRow label={st.t("source.account.hosts")}>
          {#snippet control()}
            <div class="flex flex-wrap justify-end gap-1">
              {#each status.hosts as host (host)}{@render pill(host)}{/each}
            </div>
          {/snippet}
        </SettingsRow>
      {/if}
      {#if status && status.scopes.length > 0}
        <SettingsRow label={st.t("source.account.scopes")}>
          {#snippet control()}
            <div class="flex flex-wrap justify-end gap-1">
              {#each status.scopes as scope (scope)}{@render pill(scope)}{/each}
            </div>
          {/snippet}
        </SettingsRow>
      {/if}
      {#if provider === "github" && sourceControl.rateLimit}
        <SettingsRow label={st.t("source.account.rateLimit")}>
          {#snippet control()}
            <span class={cn(text.body)}>{st.t("source.account.rateLimitValue", { remaining: sourceControl.rateLimit?.remaining ?? 0, limit: sourceControl.rateLimit?.limit ?? 0 })}</span>
          {/snippet}
        </SettingsRow>
      {/if}
      {#if status?.cliInstalled && !usable}
        <SettingsRow label={st.t("source.notSignedIn")}>
          {#snippet control()}
            <span class={cn("text-muted-foreground", text.meta)}>{st.t("source.account.signInHint")}</span>
          {/snippet}
        </SettingsRow>
      {/if}
    </SettingsSection>
  {/each}

  <!-- Integration toggles. -->
  <SettingsSection title={i18n.t("source.settings.title")} description={i18n.t("source.settings.desc")}>
    <SettingsRow label={i18n.t("source.settings.rightPanelTab")} description={i18n.t("source.settings.rightPanelTabDesc")}>
      {#snippet control()}
        <Switch
          checked={app.settings.sourceControl?.rightPanelTab ?? true}
          aria-label={i18n.t("source.settings.rightPanelTab")}
          onCheckedChange={(v) => { ensureSettings().rightPanelTab = v; persist(); }}
        />
      {/snippet}
    </SettingsRow>
    <SettingsRow label={i18n.t("source.settings.statusBar")} description={i18n.t("source.settings.statusBarDesc")}>
      {#snippet control()}
        <Switch
          checked={app.settings.sourceControl?.statusBarEnabled ?? true}
          aria-label={i18n.t("source.settings.statusBar")}
          onCheckedChange={(v) => { ensureSettings().statusBarEnabled = v; persist(); }}
        />
      {/snippet}
    </SettingsRow>
    <SettingsRow label={i18n.t("source.settings.poll")} description={i18n.t("source.settings.pollDesc")}>
      {#snippet control()}
        <Input
          type="number"
          class="w-24"
          aria-label={i18n.t("source.settings.poll")}
          value={String(app.settings.sourceControl?.pollSeconds ?? 45)}
          onchange={(e) => { ensureSettings().pollSeconds = Math.max(0, Number((e.currentTarget as HTMLInputElement).value) || 0); persist(); sourceControl.startPolling(); }}
        />
      {/snippet}
    </SettingsRow>
    <SettingsRow label={i18n.t("source.settings.notifications")} description={i18n.t("source.settings.notificationsDesc")}>
      {#snippet control()}
        <Switch
          checked={app.settings.sourceControl?.notificationsEnabled ?? false}
          aria-label={i18n.t("source.settings.notifications")}
          onCheckedChange={(v) => { ensureSettings().notificationsEnabled = v; persist(); if (v) void sourceControl.refreshNotifications(); }}
        />
      {/snippet}
    </SettingsRow>
    <SettingsRow label={i18n.t("source.settings.confirmPr")} description={i18n.t("source.settings.confirmPrDesc")}>
      {#snippet control()}
        <Switch
          checked={app.settings.sourceControl?.confirmPr ?? true}
          aria-label={i18n.t("source.settings.confirmPr")}
          onCheckedChange={(v) => { ensureSettings().confirmPr = v; persist(); }}
        />
      {/snippet}
    </SettingsRow>
    <SettingsRow label={i18n.t("source.settings.fixWithAgent")} description={i18n.t("source.settings.fixWithAgentDesc")}>
      {#snippet control()}
        <Combobox
          value={app.settings.sourceControl?.fixWithAgent ?? "start"}
          groups={fixWithAgentGroups}
          searchable={false}
          triggerClass={field.selectWide}
          onChange={(v) => { ensureSettings().fixWithAgent = v as FixWithAgent; persist(); }}
        />
      {/snippet}
    </SettingsRow>
  </SettingsSection>

  <!-- AI descriptions — the sibling of Settings → AI commit messages. -->
  <SettingsSection title={i18n.t("source.settings.ai")} description={i18n.t("source.settings.aiDesc")}>
    <div class="divide-y divide-border/60">
      <SettingsRow label={i18n.t("source.settings.aiEnabled")} description={i18n.t("source.settings.aiEnabledDesc")}>
        {#snippet control()}
          <Switch
            checked={app.settings.sourceControl?.aiEnabled ?? false}
            aria-label={i18n.t("source.settings.aiEnabled")}
            onCheckedChange={(v) => { ensureSettings().aiEnabled = v; persist(); }}
          />
        {/snippet}
      </SettingsRow>

      <SettingsRow
        label={i18n.t("source.settings.aiAgent")}
        description={aiAgentsInstalled !== null && aiAgentsInstalled.size === 0
          ? i18n.t("settings.aiCommitNoAgents")
          : i18n.t("source.settings.aiAgentDesc")}
      >
        {#snippet control()}
          <Combobox
            value={app.settings.sourceControl?.aiAgentId ?? ""}
            groups={aiAgentGroups}
            placeholder={i18n.t("source.settings.aiNone")}
            searchPlaceholder={i18n.t("common.search")}
            triggerClass="w-56"
            itemPrefix={aiAgentPrefix}
            onChange={selectAiAgent}
          />
        {/snippet}
      </SettingsRow>

      {#if app.settings.sourceControl?.aiAgentId && aiAgentInstalled(app.settings.sourceControl.aiAgentId)}
        <SettingsRow label={i18n.t("source.settings.aiModel")} description={i18n.t("settings.aiCommitModelDesc")}>
          {#snippet control()}
            <ModelPicker
              models={aiModels}
              value={app.settings.sourceControl?.aiModel ?? ""}
              loading={aiModelsLoading}
              onSelect={(id) => { ensureSettings().aiModel = id || undefined; persist(); }}
            />
          {/snippet}
        </SettingsRow>
        {#if aiModelsError}
          <SettingsRow label={i18n.t("source.settings.aiModelsFailed")}>
            {#snippet children()}
              <p class={cn("mt-1 whitespace-pre-wrap text-destructive", text.meta)}>{aiModelsError}</p>
            {/snippet}
          </SettingsRow>
        {/if}
      {/if}

      <SettingsRow label={i18n.t("settings.aiCommitLanguage")} description={i18n.t("source.settings.aiLanguageDesc")}>
        {#snippet control()}
          <Combobox
            value={app.settings.sourceControl?.aiLanguage ?? "auto"}
            groups={aiLanguageGroups}
            triggerClass="w-56"
            searchPlaceholder={i18n.t("common.search")}
            onChange={(v) => { ensureSettings().aiLanguage = v; persist(); }}
          />
        {/snippet}
      </SettingsRow>

      <SettingsRow label={i18n.t("settings.aiCommitInstructions")} description={i18n.t("source.settings.aiInstructionsDesc")}>
        {#snippet children()}
          <Textarea
            class="mt-1 min-h-0 resize-none text-xs"
            rows={2}
            placeholder={i18n.t("source.settings.aiInstructionsPlaceholder")}
            aria-label={i18n.t("settings.aiCommitInstructions")}
            value={app.settings.sourceControl?.aiInstructions ?? ""}
            onchange={(e) => { ensureSettings().aiInstructions = (e.currentTarget as HTMLTextAreaElement).value; persist(); }}
          />
        {/snippet}
      </SettingsRow>
    </div>
  </SettingsSection>
</div>
