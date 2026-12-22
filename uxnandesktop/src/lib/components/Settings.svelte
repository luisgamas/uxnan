<script lang="ts">
  // Settings as a full-screen view (replaces the three-panel body while open).
  // The title bar stays mounted at the window level so window controls always
  // work. The status bar is hidden in settings mode to give the content more
  // room. Close with the back button, the gear in the title bar, or Escape.

  import { formatDateClock } from "$lib/clock";

  import { onDestroy, onMount } from "svelte";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
  import * as HoverCard from "$lib/components/ui/hover-card";
  import { Button } from "$lib/components/ui/button";
  import { Textarea } from "$lib/components/ui/textarea";
  import { Input } from "$lib/components/ui/input";
  import { Switch } from "$lib/components/ui/switch";
  import { app } from "$lib/state/app.svelte";
  import { registerFlush, unregisterFlush } from "$lib/state/flushRegistry";
  import { i18n, LOCALES } from "$lib/i18n";
  import type { MessageKey } from "$lib/i18n/locales/en";
  // The full list resolves a logo (deprecated entries included); the choices
  // helper decides what the picker actually offers.
  import { AI_COMMIT_AGENTS, aiCommitAgentChoices } from "$lib/aiCommitPresets";
  import { aiCommitAgents, aiCommitModels } from "$lib/api";
  import type { AiCommitSettings, AgentModel } from "$lib/types";
  import {
    TERMINAL_TEMPLATES,
    type TerminalTemplate,
  } from "$lib/terminalTemplates";
  import {
    AGENT_CATALOG,
    agentLogoKey,
    backendAgentLogo,
    backendAgentName,
    type CatalogAgent,
  } from "$lib/agentCatalog";
  import { activatableUsageProviders, usageProvider, defaultStatusBarPick } from "$lib/usageCatalog";
  import { statusMeta } from "$lib/usageFormat";
  import { detectAgents, revealPath } from "$lib/api";
  import { catalogAgents } from "$lib/state/catalogAgents.svelte";
  import { diagnostics } from "$lib/state/diagnostics.svelte";
  import { usage } from "$lib/state/usage.svelte";
  import { chat } from "$lib/bridge/chat.svelte";
  import { ACCESS_MODES } from "$lib/bridge/accessMode";
  import ChatAccessMenu from "$lib/components/chat/ChatAccessMenu.svelte";
  import type { AccessMode } from "$shared/models/thread";
  import { bridge, bridgeErrorText } from "$lib/bridge/client.svelte";
  import { toast } from "$lib/toast";
  import type { UsageProvider } from "$lib/types";
  import * as Tabs from "$lib/components/ui/tabs";
  import ProviderUsageEditor from "./ProviderUsageEditor.svelte";
  import { TooltipSimple } from "$lib/components/ui/tooltip";
  import { updater } from "$lib/state/updater.svelte";
  import { appVersion } from "$lib/api";
  import type {
    UpdaterSettings,
    UpdateChannel,
    InstallPolicy,
    BrowserSettings,
    BrowserLinkPolicy,
    SearchEngine,
    BrowserCloseAction,
    McpInfo,
  } from "$lib/types";
  import { mcpInfo } from "$lib/api";
  import { outsideMcpConfig, outsideMcpSetups } from "$lib/control/outsideMcp";
  import { clipboardWrite } from "$lib/clipboard";
  import TerminalProfileEditor from "./TerminalProfileEditor.svelte";
  import AgentProfileEditor from "./AgentProfileEditor.svelte";
  import ModelPicker from "./ModelPicker.svelte";
  import Combobox, { type ComboGroup, type ComboItem } from "./Combobox.svelte";
  import AgentLogo from "./AgentLogo.svelte";
  import StatusDot from "./StatusDot.svelte";
  import ProviderSpend from "./ProviderSpend.svelte";
  import AgentHooksPanel from "./AgentHooksPanel.svelte";
  import ThemeSettings from "./ThemeSettings.svelte";
  import QuickCommandsSettings from "./QuickCommandsSettings.svelte";
  import OpenWithSettings from "./OpenWithSettings.svelte";
  import HostsSettings from "$lib/components/HostsSettings.svelte";
  import BridgeSettings from "$lib/components/BridgeSettings.svelte";
  import GitSettings from "./GitSettings.svelte";
  import SourceSettings from "./SourceSettings.svelte";
  import PetsSettings from "./PetsSettings.svelte";
  import ResourceSettings from "./ResourceSettings.svelte";
  import ResourceModeSection from "./ResourceModeSection.svelte";
  import SettingsSection from "./SettingsSection.svelte";
  import AgentUpdatesSection from "./AgentUpdatesSection.svelte";
  import SettingsRow from "./SettingsRow.svelte";
  import AgentSettingsRow from "./AgentSettingsRow.svelte";
  import { TERMINAL_SCROLLBACK_PRESETS } from "$lib/terminal/scrollback";
  import {
    SHORTCUT_GROUPS,
    eventToChord,
    formatChord,
    isDefaultBinding,
    resolveBinding,
    resolveTerminalPolicy,
    resolveLeaderChord,
    type TerminalPolicy,
  } from "$lib/keyboard";
  import { cn } from "$lib/utils";
  import { SEARCH_ENGINES, isSearchTemplate } from "$lib/browserAddress";
  import { divider, field, focus, icon, iconButton, panel, row, tab, text } from "$lib/design";
  import { Icon } from "$lib/components/ui/icon";
  import PaletteIcon from "@hugeicons/core-free-icons/PaintBoardIcon";
  import TerminalIcon from "@hugeicons/core-free-icons/TerminalIcon";
  import BotIcon from "@hugeicons/core-free-icons/BotIcon";
  import GaugeIcon from "@hugeicons/core-free-icons/GaugeIcon";
  import LanguagesIcon from "@hugeicons/core-free-icons/LanguageSkillIcon";
  import ComputerActivityIcon from "@hugeicons/core-free-icons/ComputerActivityIcon";
  import ServerStackIcon from "@hugeicons/core-free-icons/ServerStack01Icon";
  import SmartPhoneIcon from "@hugeicons/core-free-icons/SmartPhone01Icon";
  import KeyboardIcon from "@hugeicons/core-free-icons/KeyboardIcon";
  import WebhookIcon from "@hugeicons/core-free-icons/WebhookIcon";
  import DownloadIcon from "@hugeicons/core-free-icons/Download01Icon";
  import PlusIcon from "@hugeicons/core-free-icons/PlusSignIcon";
  import RefreshCwIcon from "@hugeicons/core-free-icons/RefreshIcon";
  import ChevronDownIcon from "@hugeicons/core-free-icons/ChevronDownIcon";
  import RotateCcwIcon from "@hugeicons/core-free-icons/Rotate01Icon";
  import LoaderIcon from "@hugeicons/core-free-icons/Loading01Icon";
  import TriangleAlertIcon from "@hugeicons/core-free-icons/Alert01Icon";
  import XIcon from "@hugeicons/core-free-icons/Cancel01Icon";
  import SparklesIcon from "@hugeicons/core-free-icons/SparklesIcon";
  import GlobeIcon from "@hugeicons/core-free-icons/GlobeIcon";
  import AppWindowIcon from "@hugeicons/core-free-icons/AppWindowIcon";
  import SourceCodeIcon from "@hugeicons/core-free-icons/SourceCodeIcon";
  import GitBranchIcon from "@hugeicons/core-free-icons/GitBranchIcon";
  import CircleHelpIcon from "@hugeicons/core-free-icons/HelpCircleIcon";
  import CopyIcon from "@hugeicons/core-free-icons/CopyIcon";
  import CheckIcon from "@hugeicons/core-free-icons/CheckIcon";
  import StethoscopeIcon from "@hugeicons/core-free-icons/Stethoscope02Icon";
  import FileTextIcon from "@hugeicons/core-free-icons/Doc01Icon";
  import EnergyIcon from "@hugeicons/core-free-icons/EnergyIcon";
  import PawPrintIcon from "@hugeicons/core-free-icons/CatIcon";
  import WorkspaceAppBar from "./WorkspaceAppBar.svelte";

  // Persist (debounced for typing; immediate for discrete actions).
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  // Whether a debounced (typed) write is still waiting to hit disk — so a window
  // close can flush it, and the flush stays a no-op when nothing is pending.
  let persistPending = false;
  function schedulePersist() {
    clearTimeout(saveTimer);
    persistPending = true;
    saveTimer = setTimeout(() => {
      persistPending = false;
      void app.persistSettings();
    }, 400);
  }
  // Keep-awake is the bridge's: a change goes to it, and comes back as the
  // setting every client shows.
  let accessModeSaving = $state(false);
  async function setSharedAccessMode(mode: AccessMode): Promise<void> {
    accessModeSaving = true;
    try {
      await chat.setSharedAccessMode(mode);
    } catch (err) {
      toast.error(bridgeErrorText(err));
    } finally {
      accessModeSaving = false;
    }
  }

  let keepAwakeSaving = $state(false);
  async function setKeepAwake(on: boolean): Promise<void> {
    keepAwakeSaving = true;
    try {
      await chat.setKeepAwake(on);
    } catch (err) {
      toast.error(bridgeErrorText(err));
    } finally {
      keepAwakeSaving = false;
    }
  }

  function persistNow() {
    clearTimeout(saveTimer);
    persistPending = false;
    void app.persistSettings();
  }

  /** Force the pending (debounced) settings write immediately — called on window
   *  close so an edit typed within the debounce window isn't dropped. A no-op when
   *  nothing is pending. (The panel closing on its own is safe: the timer still
   *  fires after unmount, so only a full quit needs this.) */
  async function flushSettings(): Promise<void> {
    clearTimeout(saveTimer);
    if (!persistPending) return;
    persistPending = false;
    await app.persistSettings();
  }
  // Only registered while the panel is mounted (the sole time a pending debounce
  // can exist). Not clearing the timer on destroy is deliberate — see above.
  onMount(() => registerFlush("settings", flushSettings));
  onDestroy(() => unregisterFlush("settings"));

  function close() {
    app.settingsOpen = false;
  }

  // --- Keyboard-shortcut rebinding ------------------------------------------
  // The action id being rebound (capturing the next chord), or null.
  let capturing = $state<string | null>(null);

  function setBinding(id: string, chord: string) {
    app.settings.keybindings = { ...(app.settings.keybindings ?? {}), [id]: chord };
    persistNow();
  }
  function resetBinding(id: string) {
    const { [id]: _drop, ...rest } = app.settings.keybindings ?? {};
    app.settings.keybindings = rest;
    // Also drop any terminal-focus policy override for this action.
    const { [id]: _p, ...restPolicy } = app.settings.terminalKeyPolicy ?? {};
    app.settings.terminalKeyPolicy = restPolicy;
    persistNow();
  }

  /** Set which side wins an action's chord while a terminal is focused. */
  function setTerminalPolicy(id: string, policy: TerminalPolicy) {
    app.settings.terminalKeyPolicy = { ...(app.settings.terminalKeyPolicy ?? {}), [id]: policy };
    persistNow();
  }

  /** The leader chord is captured through the same flow, under this sentinel id. */
  const LEADER_ID = "__leader__";
  function setLeaderKey(chord: string) {
    app.settings.leaderKey = chord;
    persistNow();
  }

  // Escape closes the settings view (standard for full-screen panels). While
  // capturing a shortcut, keystrokes are consumed here instead (Escape cancels).
  // The global handler in `+page.svelte` bails whenever settings are open, so
  // app shortcuts never fire over this view.
  function onKeyDown(e: KeyboardEvent) {
    if (capturing) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        capturing = null;
        return;
      }
      const chord = eventToChord(e);
      if (chord) {
        if (capturing === LEADER_ID) setLeaderKey(chord);
        else setBinding(capturing, chord);
        capturing = null;
      }
      return;
    }
    if (e.defaultPrevented) return;
    if (e.key === "Escape" && app.settingsOpen) {
      e.preventDefault();
      close();
    }
  }

  function addBlankProfile() {
    app.settings.terminalProfiles.push({
      id: crypto.randomUUID(),
      name: "",
      command: "",
      args: [],
    });
    persistNow();
  }
  function addFromTemplate(t: TerminalTemplate) {
    app.settings.terminalProfiles.push({
      id: crypto.randomUUID(),
      name: t.name,
      command: t.command,
      args: [...t.args],
    });
    persistNow();
  }
  function removeProfile(id: string) {
    app.settings.terminalProfiles = app.settings.terminalProfiles.filter(
      (p) => p.id !== id,
    );
    if (app.settings.defaultProfileId === id) {
      app.settings.defaultProfileId = app.settings.terminalProfiles[0]?.id ?? null;
    }
    persistNow();
  }

  // --- Agents ---------------------------------------------------------------
  // What is installed and adding it is one owner (`catalogAgents`), shared
  // with the welcome tour.
  const installed = $derived(catalogAgents.installed);
  const detectingAgents = $derived(catalogAgents.detecting);
  /** Re-check what's on PATH now. Detection is a live filesystem walk, so this is
   *  all it takes for an agent installed (or uninstalled) since the app started to
   *  appear or disappear. */
  function refreshAgents() {
    void catalogAgents.detect();
  }
  // Re-check every time the Agents pane is opened — not just once per app run, or
  // an agent uninstalled meanwhile keeps showing as available until a restart.
  // Plain `let` (not `$state`) so tracking the edge can't re-trigger the effect.
  let agentsPaneWasOpen = false;
  $effect(() => {
    const open = app.settingsOpen && app.settingsSection === "agents";
    if (open && !agentsPaneWasOpen) void catalogAgents.detect();
    agentsPaneWasOpen = open;
  });

  const isInstalled = (c: CatalogAgent) => catalogAgents.isInstalled(c);

  function addCatalogAgent(c: CatalogAgent) {
    catalogAgents.add([c]);
  }
  function addAllInstalled() {
    catalogAgents.addAllInstalled();
  }
  function addCustomAgent() {
    app.settings.agentProfiles.push({
      id: crypto.randomUUID(),
      name: "",
      command: "",
      args: [],
      terminalProfileId: null,
      icon: null,
    });
    persistNow();
  }
  function removeAgent(id: string) {
    app.settings.agentProfiles = app.settings.agentProfiles.filter(
      (a) => a.id !== id,
    );
    persistNow();
  }
  // Installed catalog agents not yet configured (for the "Add all" button).
  const addableCount = $derived(catalogAgents.addable.length);

  // Single, deduplicated agents list (the original flat layout): detected
  // catalog agents you can add come first, then your configured agents, then the
  // rest of the catalog (not installed). Each group is alphabetical; configured
  // agents appear exactly once, so the catalog never shows a duplicate "add"
  // row for the same command (`catalogAgents.isConfigured`).
  const isConfigured = (c: CatalogAgent) => catalogAgents.isConfigured(c);
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  type AgentRow =
    | { kind: "catalog"; agent: CatalogAgent }
    | { kind: "profile"; agent: (typeof app.agentProfiles)[number] };
  const agentRows = $derived.by<AgentRow[]>(() => {
    const detectedUnadded = AGENT_CATALOG.filter(
      (c) => isInstalled(c) && !isConfigured(c),
    ).sort(byName);
    const configured = [...app.agentProfiles].sort((a, b) =>
      (a.name.trim() || a.command).localeCompare(
        b.name.trim() || b.command,
        undefined,
        { sensitivity: "base" },
      ),
    );
    const notDetected = AGENT_CATALOG.filter(
      (c) => !isInstalled(c) && !isConfigured(c),
    ).sort(byName);
    return [
      ...detectedUnadded.map((c) => ({ kind: "catalog" as const, agent: c })),
      ...configured.map((a) => ({ kind: "profile" as const, agent: a })),
      ...notDetected.map((c) => ({ kind: "catalog" as const, agent: c })),
    ];
  });

  // --- Providers (usage statistics) -----------------------------------------
  // On opening the Providers pane: fresh limits, and the spend of the period.
  $effect(() => {
    if (app.settingsOpen && app.settingsSection === "providers") {
      void usage.ensureFresh();
      void usage.loadSpend();
    }
  });

  const usageConfigs = $derived(app.settings.usageProviders ?? []);
  const isProviderActive = (id: UsageProvider) =>
    usageConfigs.some((c) => c.provider === id);
  /** Installed, as the bridge's agent list says (drives the picker's hint). */
  const providerPresent = (id: UsageProvider) => {
    const agentId = usageProvider(id)?.agentId;
    return agentId === undefined || chat.agents.some((a) => a.agentId === agentId && a.available);
  };

  // The provider tab currently shown. Kept valid as the list changes.
  let activeProviderTab = $state<string>("");
  $effect(() => {
    const ids = usageConfigs.map((c) => c.provider);
    if (ids.length > 0 && !ids.includes(activeProviderTab as UsageProvider)) {
      activeProviderTab = ids[0];
    }
  });

  function addProvider(id: UsageProvider) {
    const meta = usageProvider(id);
    if (!meta || isProviderActive(id)) return;
    if (!app.settings.usageProviders) app.settings.usageProviders = [];
    app.settings.usageProviders.push({
      provider: id,
      refreshMinutes: null,
      statusBar: defaultStatusBarPick(),
    });
    activeProviderTab = id; // jump to the newly added provider's tab
    persistNow();
    usage.reschedule();
    void usage.refreshOne(id);
  }
  function removeProvider(id: UsageProvider) {
    app.settings.usageProviders = usageConfigs.filter((c) => c.provider !== id);
    persistNow();
    usage.reschedule();
  }
  // A card edited a field (refresh interval / status-bar picks): persist soon.
  const onProviderChange = () => {
    schedulePersist();
    usage.reschedule();
  };

  // Combobox: providers not yet activated, with an "installed?" hint. Deprecated
  // providers are never offered — an already-activated one keeps its own tab.
  const addProviderGroups = $derived<ComboGroup[]>([
    {
      items: activatableUsageProviders()
        .filter((p) => !isProviderActive(p.id))
        .map((p) => ({
          value: p.id,
          label: p.name,
          keywords: [p.id],
          meta: providerPresent(p.id) ? undefined : i18n.t("providers.notDetected"),
        })),
    },
  ]);

  // Global refresh-interval options (the per-provider select adds a "Global").
  const usageRefreshGroups: ComboGroup[] = [
    {
      items: [
        { value: "1", label: i18n.t("providers.every1m") },
        { value: "5", label: i18n.t("providers.every5m") },
        { value: "15", label: i18n.t("providers.every15m") },
        { value: "60", label: i18n.t("providers.every60m") },
        { value: "0", label: i18n.t("providers.refreshManual") },
      ],
    },
  ];

  // Terminal scrollback (retained-output) presets, shown as a select like the
  // usage refresh interval. Values are localized numbers.
  const scrollbackGroups: ComboGroup[] = [
    {
      items: TERMINAL_SCROLLBACK_PRESETS.map((n) => ({
        value: String(n),
        label: n.toLocaleString(),
      })),
    },
  ];

  // Default agent (auto-launched on worktree create); "__none__" = off.
  const NO_DEFAULT_AGENT = "__none__";
  // Default shell agents launch in (when an agent doesn't pin its own). The
  // "smart default" sentinel = cmd.exe on Windows, else the default terminal.
  const AGENT_SHELL_DEFAULT = "__smart__";

  // --- Terminal shells: detect which template commands are installed ---------
  const ALL_TEMPLATES = TERMINAL_TEMPLATES.flatMap((g) => g.templates);
  let shellsInstalled = $state<Set<string> | null>(null);
  async function detectShells() {
    try {
      const cmds = [...new Set(ALL_TEMPLATES.map((t) => t.command))];
      shellsInstalled = new Set(await detectAgents(cmds));
    } catch {
      shellsInstalled = new Set();
    }
  }
  $effect(() => {
    if (
      app.settingsOpen &&
      app.settingsSection === "terminal" &&
      shellsInstalled === null
    ) {
      void detectShells();
    }
  });
  const isShellInstalled = (t: TerminalTemplate) =>
    shellsInstalled?.has(t.command) ?? false;
  const shellConfigured = (t: TerminalTemplate) =>
    app.terminalProfiles.some(
      (p) => p.command === t.command && p.args.join(" ") === t.args.join(" "),
    );
  function addDetectedShells() {
    for (const t of ALL_TEMPLATES) {
      if (isShellInstalled(t) && !shellConfigured(t)) addFromTemplate(t);
    }
  }
  const addableShellCount = $derived(
    ALL_TEMPLATES.filter((t) => isShellInstalled(t) && !shellConfigured(t)).length,
  );

  // --- AI commit message ----------------------------------------------------
  // Settings persisted before this feature (or the web preview) may lack the
  // object; merge over a full default so reads/writes are always complete.
  const AI_DEFAULT: AiCommitSettings = {
    enabled: false,
    agentId: "",
    model: "",
    language: "auto",
    conventional: true,
    includeBody: true,
    instructions: "",
  };
  const ai = $derived<AiCommitSettings>({ ...AI_DEFAULT, ...app.settings.aiCommit });
  function setAi(patch: Partial<AiCommitSettings>) {
    app.settings.aiCommit = { ...AI_DEFAULT, ...app.settings.aiCommit, ...patch };
  }

  // Which supported agents are installed (null = not checked yet).
  let aiAgentsInstalled = $state<Set<string> | null>(null);
  async function detectAiAgents() {
    try {
      aiAgentsInstalled = new Set(await aiCommitAgents());
    } catch {
      aiAgentsInstalled = new Set();
    }
  }
  const aiAgentInstalled = (id: string) => aiAgentsInstalled?.has(id) ?? false;
  // Models for the selected agent (loaded on demand from its CLI).
  let aiModels = $state<AgentModel[]>([]);
  let aiModelsFor = $state(""); // the agent aiModels belongs to
  let aiModelsLoading = $state(false);
  async function loadAiModels(agentId: string) {
    if (!agentId) {
      aiModels = [];
      aiModelsFor = "";
      return;
    }
    aiModelsLoading = true;
    try {
      aiModels = await aiCommitModels(agentId);
    } catch {
      aiModels = [];
    } finally {
      aiModelsFor = agentId;
      aiModelsLoading = false;
    }
  }
  function selectAiAgent(id: string) {
    setAi({ agentId: id, model: "" }); // model ids are agent-specific
    persistNow();
    void loadAiModels(id);
  }
  // On opening the pane: detect installed agents, then load the current agent's
  // models once (the load stamps aiModelsFor, so this doesn't loop).
  $effect(() => {
    if (!(app.settingsOpen && app.settingsSection === "aicommit")) return;
    if (aiAgentsInstalled === null) void detectAiAgents();
    if (ai.agentId && aiModelsFor !== ai.agentId && !aiModelsLoading) {
      void loadAiModels(ai.agentId);
    }
  });

  // Language: "auto" + each app locale (stored as the English language name so
  // the backend prompt can name it verbatim, e.g. "Write the message in Spanish").
  const AI_LANGS = [
    { value: "auto", labelKey: "settings.aiCommitLanguageAuto" as MessageKey },
    { value: "English", labelKey: "settings.aiCommitLanguageEn" as MessageKey },
    { value: "Spanish", labelKey: "settings.aiCommitLanguageEs" as MessageKey },
  ];

  // --- Updates --------------------------------------------------------------
  // Merge over a full default so reads/writes are always complete (state saved
  // before this feature, or the web preview, may lack the object).
  const UPDATER_DEFAULT: UpdaterSettings = {
    autoCheck: true,
    channel: "stable",
    autoDownload: true,
    installPolicy: "ask",
  };
  const up = $derived<UpdaterSettings>({
    ...UPDATER_DEFAULT,
    ...app.settings.updater,
  });
  function setUp(patch: Partial<UpdaterSettings>) {
    app.settings.updater = { ...UPDATER_DEFAULT, ...app.settings.updater, ...patch };
  }

  const UPDATE_CHANNELS: { value: UpdateChannel; labelKey: MessageKey; descKey: MessageKey }[] = [
    { value: "stable", labelKey: "updates.channelStable", descKey: "updates.channelStableDesc" },
    { value: "nightly", labelKey: "updates.channelNightly", descKey: "updates.channelNightlyDesc" },
  ];
  const INSTALL_POLICIES: { value: InstallPolicy; labelKey: MessageKey }[] = [
    { value: "ask", labelKey: "updates.policyAsk" },
    { value: "whenIdle", labelKey: "updates.policyWhenIdle" },
    { value: "manual", labelKey: "updates.policyManual" },
  ];
  // The running app's full version name (shown in the Updates pane). This is the
  // complete release name (e.g. 0.0.10 or 0.0.11-nightly.20260712.1), not the numeric MSI base.
  let currentVersion = $state("");
  $effect(() => {
    if (app.settingsOpen && app.settingsSection === "updates" && !currentVersion) {
      appVersion().then((v) => (currentVersion = v)).catch(() => {});
    }
  });
  const lastCheckedLabel = $derived(
    updater.lastChecked
      ? formatDateClock(new Date(updater.lastChecked), i18n.locale, { withYear: true })
      : i18n.t("updates.neverChecked"),
  );
  /** Live download fraction (0–1, or null when the total is unknown), for the
   *  Updates panel's inline progress copy — mirrors the update toast/banner. */
  const updatePct = $derived(updater.progressFraction);

  // --- Integrated browser ---------------------------------------------------
  // Merge over a full default so reads/writes are always complete (state saved
  // before this feature, or the web preview, may lack the object).
  const BROWSER_DEFAULT: BrowserSettings = {
    enabled: true,
    linkPolicy: "internal",
    allowAgents: true,
    terminalLinks: true,
    homepage: "",
    searchEngine: "google",
    searchUrl: "",
    closeAction: "blank",
    agentExternalSites: false,
    mcpEnabled: true,
    frictionFree: true,
    mcpDisabledAgents: [],
  };
  const br = $derived<BrowserSettings>({
    ...BROWSER_DEFAULT,
    ...app.settings.browser,
  });
  function setBr(patch: Partial<BrowserSettings>) {
    app.settings.browser = { ...BROWSER_DEFAULT, ...app.settings.browser, ...patch };
  }
  const LINK_POLICIES: { value: BrowserLinkPolicy; labelKey: MessageKey; descKey: MessageKey }[] = [
    { value: "internal", labelKey: "browser.policyInternal", descKey: "browser.policyInternalDesc" },
    { value: "external", labelKey: "browser.policyExternal", descKey: "browser.policyExternalDesc" },
    { value: "ask", labelKey: "browser.policyAsk", descKey: "browser.policyAskDesc" },
  ];

  // Option groups for the unified `Combobox` selectors (one searchable design for
  // every single-select field). Agent fields carry a logo via the combobox's
  // `itemPrefix`, resolved from the value.
  const languageGroups = $derived<ComboGroup[]>([
    {
      items: [
        { value: "system", label: i18n.t("settings.language.system") },
        ...LOCALES.map((l) => ({ value: l.code, label: l.name })),
      ],
    },
  ]);
  const defaultAgentGroups = $derived<ComboGroup[]>([
    {
      items: [
        { value: NO_DEFAULT_AGENT, label: i18n.t("settings.defaultAgentNone") },
        ...app.launchableAgents.map((a) => ({
          value: a.id,
          label: a.name.trim() || a.command,
          keywords: [a.command],
        })),
      ],
    },
  ]);
  const agentShellGroups = $derived<ComboGroup[]>([
    {
      items: [
        {
          value: AGENT_SHELL_DEFAULT,
          // Name the shell the smart default actually resolves to on THIS
          // machine. The label used to read "Smart default (Command Prompt)"
          // everywhere, which on a Mac announced a Windows shell the app would
          // never launch — the one thing this row exists to tell you.
          label: i18n.t("settings.agentShellSmart", {
            shell:
              app.agentShellProfile()?.name?.trim() ||
              app.agentShellProfile()?.command?.trim() ||
              i18n.t("settings.agentShellSmartUnknown"),
          }),
        },
        ...app.terminalProfiles.map((p) => ({
          value: p.id,
          label: p.name.trim() || i18n.t("terminal.unnamedProfile"),
        })),
      ],
    },
  ]);
  const aiAgentGroups = $derived<ComboGroup[]>([
    {
      items: aiCommitAgentChoices(ai.agentId).map((a) => ({
        value: a.id,
        label: a.name,
        disabled: !aiAgentInstalled(a.id),
        meta:
          aiAgentsInstalled !== null && !aiAgentInstalled(a.id)
            ? i18n.t("settings.agentNotFound")
            : undefined,
      })),
    },
  ]);
  const aiLanguageGroups = $derived<ComboGroup[]>([
    { items: AI_LANGS.map((l) => ({ value: l.value, label: i18n.t(l.labelKey) })) },
  ]);
  const channelGroups = $derived<ComboGroup[]>([
    { items: UPDATE_CHANNELS.map((c) => ({ value: c.value, label: i18n.t(c.labelKey) })) },
  ]);
  const installPolicyGroups = $derived<ComboGroup[]>([
    { items: INSTALL_POLICIES.map((p) => ({ value: p.value, label: i18n.t(p.labelKey) })) },
  ]);
  const linkPolicyGroups = $derived<ComboGroup[]>([
    { items: LINK_POLICIES.map((p) => ({ value: p.value, label: i18n.t(p.labelKey) })) },
  ]);
  const searchEngineGroups = $derived<ComboGroup[]>([
    {
      items: [
        ...Object.entries(SEARCH_ENGINES).map(([value, e]) => ({ value, label: e.name })),
        { value: "custom", label: i18n.t("browser.searchCustom") },
      ],
    },
  ]);
  const closeActionGroups = $derived<ComboGroup[]>([
    {
      items: (["blank", "home", "dock"] as const).map((value) => ({
        value,
        label: i18n.t(`browser.closeAction.${value}`),
      })),
    },
  ]);
  /** A custom search URL that cannot be used (searches then go to Google). */
  const searchUrlInvalid = $derived(
    br.searchEngine === "custom" && br.searchUrl.trim() !== "" && !isSearchTemplate(br.searchUrl),
  );

  // --- Agent browser MCP (Settings → Browser) -------------------------------
  // Runtime coordinates + supported-agent catalog, loaded once when the Browser
  // section is first opened (needs the local hook server to be listening).
  let mcpData = $state<McpInfo | null>(null);
  let mcpLoaded = $state(false);
  async function loadMcp() {
    try {
      mcpData = await mcpInfo();
    } catch {
      mcpData = null;
    }
    mcpLoaded = true;
  }
  $effect(() => {
    if (app.settingsSection === "browser" && !mcpLoaded) void loadMcp();
  });
  function mcpAgentOn(id: string): boolean {
    return !(br.mcpDisabledAgents ?? []).includes(id);
  }
  function toggleMcpAgent(id: string, on: boolean) {
    const next = new Set(br.mcpDisabledAgents ?? []);
    if (on) next.delete(id);
    else next.add(id);
    setBr({ mcpDisabledAgents: [...next] });
    persistNow();
  }
  // One-time setup for an agent Uxnan does not launch: each wired agent's own
  // `mcp add` line, running the stdio server `uxnan-cli mcp` — no port and no
  // token in it, so it keeps working across restarts — and the plain
  // `mcpServers` shape for any other client (`$lib/control/outsideMcp`).
  const outsideCli = $derived(mcpData?.cli ?? "uxnan-cli");
  const outsideSetups = $derived(outsideMcpSetups(outsideCli));
  const outsideConfig = $derived(outsideMcpConfig(outsideCli));
  let mcpCopied = $state<string | null>(null);
  let mcpCopyTimer: ReturnType<typeof setTimeout> | undefined;
  async function copyMcp(key: string, text: string) {
    await clipboardWrite(text);
    mcpCopied = key;
    clearTimeout(mcpCopyTimer);
    mcpCopyTimer = setTimeout(() => (mcpCopied = null), 1500);
  }
  const profileGroups = $derived<ComboGroup[]>([
    {
      items: app.terminalProfiles.map((p) => ({
        value: p.id,
        label: p.name.trim() || i18n.t("terminal.unnamedProfile"),
      })),
    },
  ]);

  // Grouped section nav — titled groups (like the center "+" launcher) so a long
  // flat list reads as organized areas, while each item keeps the settings-nav
  // row recipe. Group headings use the shared `text.section` token for coherence
  // with the home left sidebar's section headers.
  const navGroups = [
    {
      titleKey: "settings.groupGeneral",
      items: [
        { id: "appearance", key: "settings.appearance", icon: PaletteIcon },
        { id: "language", key: "settings.language", icon: LanguagesIcon },
        { id: "shortcuts", key: "settings.shortcuts", icon: KeyboardIcon },
        { id: "commands", key: "settings.commands", icon: EnergyIcon },
        { id: "pets", key: "settings.pets", icon: PawPrintIcon },
      ],
    },
    {
      titleKey: "settings.groupAgents",
      items: [
        { id: "agents", key: "settings.agents", icon: BotIcon },
        { id: "providers", key: "settings.providers", icon: GaugeIcon },
        { id: "aicommit", key: "settings.aiCommit", icon: SparklesIcon },
        { id: "hooks", key: "settings.hooks", icon: WebhookIcon },
      ],
    },
    {
      titleKey: "settings.groupWorkspace",
      items: [
        { id: "terminal", key: "settings.terminal", icon: TerminalIcon },
        { id: "browser", key: "settings.browser", icon: GlobeIcon },
        { id: "git", key: "settings.git", icon: GitBranchIcon },
        { id: "source", key: "settings.sourceControl", icon: SourceCodeIcon },
        { id: "openWith", key: "settings.openWith", icon: AppWindowIcon },
        { id: "hosts", key: "settings.hosts", icon: ServerStackIcon },
        { id: "bridge", key: "settings.bridge", icon: SmartPhoneIcon },
      ],
    },
    {
      titleKey: "settings.groupApp",
      items: [
        { id: "resources", key: "settings.resources", icon: ComputerActivityIcon },
        { id: "diagnostics", key: "settings.diagnostics", icon: StethoscopeIcon },
        { id: "updates", key: "settings.updates", icon: DownloadIcon },
      ],
    },
  ] as const;
</script>

<svelte:window onkeydown={onKeyDown} />

{#if app.settingsOpen}
  <div class="flex h-full w-full flex-col bg-background text-foreground">
    <!-- Header (draggable on Tauri via the title bar; the buttons inside are
         not part of the drag region). -->
    <WorkspaceAppBar title={i18n.t("settings.title")} onback={close} />

    <div class="flex min-h-0 flex-1">
      <!-- Section nav (left sidebar): titled groups + settings-nav rows. -->
      <nav
        class="scrollbar-sleek flex w-56 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border/60 p-2"
        aria-label={i18n.t("settings.title")}
      >
        {#each navGroups as group (group.titleKey)}
          <div class="flex flex-col gap-0.5">
            <span class={cn("px-2 pb-0.5", text.section)}>{i18n.t(group.titleKey)}</span>
            {#each group.items as item (item.id)}
              {@const glyph = item.icon}
              <button
                type="button"
                class={cn(
                  row.settingsNav,
                  focus.ring,
                  app.settingsSection === item.id
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
                aria-current={app.settingsSection === item.id ? "page" : undefined}
                onclick={() => (app.settingsSection = item.id)}
              >
                <Icon icon={glyph} class={icon.button} />
                {i18n.t(item.key)}
              </button>
            {/each}
          </div>
        {/each}
      </nav>

      <!-- Section content (centered column; text stays left-aligned). The extra
           bottom padding lets the last options scroll clear of the window edge. -->
      <!-- Each section uses the clean-desktop pattern: a `SettingsSection` header
           (title + description over a divider), with a soft `panel.settingsBody`
           band of `SettingsRow`s for settings-style sections, or `bare` (header
           only) for sections whose body is a self-contained list/editor (agents
           catalog, hooks, shortcuts, terminal profiles) to avoid card-in-card.
           The right control per setting: a Switch for on/off, a Select only for
           3+ choices; borders only where they divide. -->
      <div class="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-8 py-7">
        <div class="mx-auto w-full max-w-3xl pb-16">
        {#if app.settingsSection === "appearance"}
          <ThemeSettings />
        {:else if app.settingsSection === "language"}
          <SettingsSection
            title={i18n.t("settings.language")}
            description={i18n.t("settings.language.desc")}
          >
            <SettingsRow label={i18n.t("settings.language")}>
              {#snippet control()}
                <Combobox
                  value={app.settings.language}
                  groups={languageGroups}
                  triggerClass={field.selectStandard}
                  searchPlaceholder={i18n.t("common.search")}
                  onChange={(v) => { app.settings.language = v; persistNow(); }}
                />
              {/snippet}
            </SettingsRow>
          </SettingsSection>
        {:else if app.settingsSection === "shortcuts"}
          <SettingsSection bare title={i18n.t("settings.shortcuts")} description={i18n.t("settings.shortcutsDesc")}>
            <div class="space-y-6">
              <div class="space-y-2">
                <span class={cn("px-1", text.section)}>{i18n.t("shortcuts.catTerminalKeyboard")}</span>
                <div class="space-y-3 rounded-xl border border-border/50 bg-card/50 px-5 py-3 shadow-xs">
                  <p class={text.meta}>{i18n.t("shortcuts.terminalKeyboardIntro")}</p>
                  <div class="flex items-center gap-3">
                    <div class="min-w-0 flex-1">
                      <div class={text.body}>{i18n.t("shortcuts.leaderKey")}</div>
                      <div class={cn("line-clamp-2", text.meta)}>{i18n.t("shortcuts.leaderKeyDesc")}</div>
                    </div>
                    <TooltipSimple title={i18n.t("shortcuts.rebind")}>
                      {#snippet children(tp)}
                        <Button
                          {...tp}
                          variant="outline"
                          size="sm"
                          class={cn(
                            "min-w-24 shrink-0 font-mono",
                            focus.ring,
                            text.body,
                            capturing === LEADER_ID
                              ? "border-primary text-primary"
                              : "border-border hover:bg-accent/50",
                          )}
                          onclick={() => (capturing = capturing === LEADER_ID ? null : LEADER_ID)}
                        >
                          {#if capturing === LEADER_ID}
                            {i18n.t("shortcuts.press")}
                          {:else if resolveLeaderChord()}
                            {formatChord(resolveLeaderChord())}
                          {:else}
                            <span class="text-muted-foreground">{i18n.t("shortcuts.leaderOff")}</span>
                          {/if}
                        </Button>
                      {/snippet}
                    </TooltipSimple>
                    <TooltipSimple title={i18n.t("shortcuts.disable")}>
                      {#snippet children(tp)}
                        <Button
                          {...tp}
                          variant="ghost"
                          size="icon"
                          class={iconButton.action}
                          disabled={resolveLeaderChord() === ""}
                          onclick={() => setLeaderKey("")}
                        >
                          <Icon icon={XIcon} class={icon.button} />
                        </Button>
                      {/snippet}
                    </TooltipSimple>
                  </div>
                </div>
              </div>
            {#each SHORTCUT_GROUPS as group (group.titleKey)}
              <div class="space-y-2">
                <span class={cn("px-1", text.section)}>{i18n.t(group.titleKey)}</span>
                <div class="divide-y divide-border/60 rounded-xl border border-border/50 bg-card/50 px-5 shadow-xs">
                  {#each group.actions as action (action.id)}
                    {@const chord = resolveBinding(action.id)}
                    {@const isCapturing = capturing === action.id}
                    <div class="flex items-center gap-3 py-3">
                      <div class="min-w-0 flex-1">
                        <div class={text.body}>{i18n.t(action.labelKey)}</div>
                        <div class={cn("line-clamp-2", text.meta)}>{i18n.t(action.descKey)}</div>
                      </div>
                      {#if action.id !== "toggleTerminalPassthrough"}
                        <TooltipSimple title={i18n.t("shortcuts.terminalPolicyHint")}>
                          {#snippet children(tp)}
                            <Button
                              {...tp}
                              variant="outline"
                              size="sm"
                              class={cn(
                                "shrink-0",
                                focus.ring,
                                text.meta,
                                resolveTerminalPolicy(action.id) === "app"
                                  ? "border-primary/40 text-primary"
                                  : "border-border hover:bg-accent/50",
                              )}
                              onclick={() =>
                                setTerminalPolicy(
                                  action.id,
                                  resolveTerminalPolicy(action.id) === "app" ? "terminal" : "app",
                                )}
                            >
                              {resolveTerminalPolicy(action.id) === "app"
                                ? i18n.t("shortcuts.termWinsUxnan")
                                : i18n.t("shortcuts.termWinsTui")}
                            </Button>
                          {/snippet}
                        </TooltipSimple>
                      {/if}
                      <TooltipSimple title={i18n.t("shortcuts.rebind")}>
                        {#snippet children(tp)}
                          <Button
                            {...tp}
                            variant="outline"
                            size="sm"
                            class={cn(
                              "min-w-24 shrink-0 font-mono",
                              focus.ring,
                              text.body,
                              isCapturing
                                ? "border-primary text-primary"
                                : "border-border hover:bg-accent/50",
                            )}
                            onclick={() => (capturing = isCapturing ? null : action.id)}
                          >
                            {#if isCapturing}
                              {i18n.t("shortcuts.press")}
                            {:else if chord}
                              {formatChord(chord)}
                            {:else}
                              <span class="text-muted-foreground">{i18n.t("shortcuts.disabled")}</span>
                            {/if}
                          </Button>
                        {/snippet}
                      </TooltipSimple>
                      <TooltipSimple title={i18n.t("shortcuts.disable")}>
                        {#snippet children(tp)}
                          <Button
                            {...tp}
                            variant="ghost"
                            size="icon"
                            class={iconButton.action}
                            disabled={chord === ""}
                            onclick={() => setBinding(action.id, "")}
                          >
                            <Icon icon={XIcon} class={icon.button} />
                          </Button>
                        {/snippet}
                      </TooltipSimple>
                      <TooltipSimple title={i18n.t("shortcuts.reset")}>
                        {#snippet children(tp)}
                          <Button
                            {...tp}
                            variant="ghost"
                            size="icon"
                            class={iconButton.action}
                            disabled={isDefaultBinding(action.id)}
                            onclick={() => resetBinding(action.id)}
                          >
                            <Icon icon={RotateCcwIcon} class={icon.button} />
                          </Button>
                        {/snippet}
                      </TooltipSimple>
                    </div>
                  {/each}
                </div>
              </div>
            {/each}
            </div>
          </SettingsSection>
        {:else if app.settingsSection === "commands"}
          <QuickCommandsSettings />
        {:else if app.settingsSection === "pets"}
          <PetsSettings />
        {:else if app.settingsSection === "agents"}
          <div class="flex flex-col gap-6">
            <SettingsSection title={i18n.t("settings.agents")} description={i18n.t("settings.agentsDesc")}>
              <div class="divide-y divide-border/60">
                <SettingsRow label={i18n.t("settings.defaultAgent")} description={i18n.t("settings.defaultAgentDesc")}>
                  {#snippet control()}
                    <Combobox
                      value={app.settings.defaultAgentId ?? NO_DEFAULT_AGENT}
                      groups={defaultAgentGroups}
                      triggerClass={field.selectStandard}
                      searchPlaceholder={i18n.t("common.search")}
                      itemPrefix={agentPrefix}
                      onChange={(v) => {
                        app.settings.defaultAgentId = v === NO_DEFAULT_AGENT ? null : v;
                        persistNow();
                      }}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow label={i18n.t("settings.agentShell")} description={i18n.t("settings.agentShellDesc")}>
                  {#snippet control()}
                    <Combobox
                      value={app.settings.agentShellProfileId ?? AGENT_SHELL_DEFAULT}
                      groups={agentShellGroups}
                      triggerClass={field.selectWide}
                      searchPlaceholder={i18n.t("common.search")}
                      onChange={(v) => {
                        app.settings.agentShellProfileId = v === AGENT_SHELL_DEFAULT ? null : v;
                        persistNow();
                      }}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow label={i18n.t("settings.agentNotifications")} description={i18n.t("settings.agentNotificationsDesc")}>
                  {#snippet control()}
                    <Switch
                      checked={app.settings.agentNotifications !== false}
                      onCheckedChange={(c) => { app.settings.agentNotifications = c; persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>

                <!-- The one place an access mode is chosen (architecture/02a
                     §5.8.17, the bridge's shared setting the phone shows too):
                     new chats, this window's terminal launches and workers. Each
                     agent row below says what it becomes on that CLI. -->
                <SettingsRow
                  label={i18n.t("settings.accessMode")}
                  description={bridge.connected
                    ? i18n.t("settings.accessModeDesc")
                    : `${i18n.t("settings.accessModeDesc")} ${i18n.t("settings.accessModeNoBridge")}`}
                >
                  {#snippet control()}
                    <ChatAccessMenu
                      value={chat.sharedAccessMode}
                      modes={ACCESS_MODES}
                      side="bottom"
                      disabled={!bridge.connected || accessModeSaving}
                      onChange={(mode) => void setSharedAccessMode(mode)}
                    />
                  {/snippet}
                </SettingsRow>

                <!-- The bridge's shared setting (architecture/02a §5.8.17): the same
                     switch the phone shows, governing the bridge's turns and this
                     window's terminals. Without a bridge it cannot change, and
                     says why — like Remote access. -->
                <SettingsRow
                  label={i18n.t("settings.keepAwake")}
                  description={bridge.connected
                    ? i18n.t("settings.keepAwakeDesc")
                    : `${i18n.t("settings.keepAwakeDesc")} ${i18n.t("settings.keepAwakeNoBridge")}`}
                  for="settings-keep-awake"
                >
                  {#snippet control()}
                    <Switch
                      id="settings-keep-awake"
                      checked={chat.keepAwakeWhileWorking}
                      disabled={!bridge.connected || keepAwakeSaving}
                      onCheckedChange={(c) => void setKeepAwake(c)}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow
                  label={i18n.t("settings.pinAgentSessions")}
                  description={i18n.t("settings.pinAgentSessionsDesc")}
                >
                  {#snippet control()}
                    <Switch
                      checked={app.settings.pinAgentSessions !== false}
                      onCheckedChange={(c) => { app.settings.pinAgentSessions = c; persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>
              </div>
            </SettingsSection>

            <!-- Single agents list (the original flat layout): detected catalog
                 agents you can add first, then your configured agents (each row
                 expands to its command / args / shell / env config), then the
                 remainder of the catalog (greyed when not on PATH), each group
                 alphabetical. Configured agents appear once, so the catalog never
                 shows a duplicate "add" row for the same command. -->
            <div class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2 px-1">
                <span class={text.section}>{i18n.t("settings.yourAgents")}</span>
                <div class="flex items-center gap-1.5">
                  <TooltipSimple title={i18n.t("settings.refreshAgents")}>
                    {#snippet children(tp)}
                      <Button
                        {...tp}
                        variant="ghost"
                        size="icon-sm"
                        disabled={detectingAgents}
                        aria-label={i18n.t("settings.refreshAgents")}
                        onclick={refreshAgents}
                      >
                        <Icon icon={RefreshCwIcon} class={cn(icon.button, detectingAgents && "animate-spin")} />
                      </Button>
                    {/snippet}
                  </TooltipSimple>
                  {#if addableCount > 0}
                    <Button variant="outline" size="sm" onclick={addAllInstalled}>
                      <Icon icon={PlusIcon} data-icon="inline-start" />
                      {i18n.t("settings.addAllInstalled")}
                    </Button>
                  {/if}
                  <Button variant="outline" size="sm" onclick={addCustomAgent}>
                    <Icon icon={PlusIcon} data-icon="inline-start" />
                    {i18n.t("settings.addCustomAgent")}
                  </Button>
                </div>
              </div>
              {#if installed === null}
                <p class={cn("px-1", text.meta)}>{i18n.t("settings.detecting")}</p>
              {/if}
              <div class={cn("flex flex-col divide-y divide-border/60", panel.settingsBody)}>
                {#each agentRows as row (row.kind === "profile" ? row.agent.id : row.agent.id)}
                  {#if row.kind === "profile"}
                    <AgentProfileEditor
                      agent={row.agent}
                      onchange={schedulePersist}
                      onremove={() => removeAgent(row.agent.id)}
                    />
                  {:else}
                    {@const c = row.agent}
                    {@const inst = isInstalled(c)}
                    <div class={cn("flex items-center gap-2.5 px-1 py-3", !inst && "opacity-55")}>
                      <span class="flex size-7 shrink-0 items-center justify-center">
                        <AgentLogo logo={c.logo} class="size-5" />
                      </span>
                      <div class="min-w-0 flex-1">
                        <div class={cn("truncate font-medium text-foreground", text.body)}>{c.name}</div>
                        <div class="truncate font-mono text-[11px] leading-4 text-muted-foreground">{c.command}</div>
                      </div>
                      {#if inst}
                        <Button variant="ghost" size="sm" class="shrink-0 gap-1" onclick={() => addCatalogAgent(c)}>
                          <Icon icon={PlusIcon} class={icon.button} />
                          {i18n.t("common.add")}
                        </Button>
                      {:else}
                        <span class={cn("shrink-0", text.meta)}>{i18n.t("settings.agentNotFound")}</span>
                      {/if}
                    </div>
                  {/if}
                {/each}
              </div>
            </div>

          </div>
        {:else if app.settingsSection === "providers"}
          <div class="flex flex-col gap-6">
            <SettingsSection title={i18n.t("settings.providers")} description={i18n.t("settings.providersDesc")}>
              <div class="divide-y divide-border/60">
                <SettingsRow label={i18n.t("providers.refreshInterval")} description={i18n.t("providers.refreshIntervalDesc")}>
                  {#snippet control()}
                    <Combobox
                      value={String(app.settings.usageRefreshMinutes ?? 5)}
                      groups={usageRefreshGroups}
                      triggerClass={field.selectNarrow}
                      onChange={(v) => {
                        app.settings.usageRefreshMinutes = Number(v);
                        persistNow();
                        usage.reschedule();
                      }}
                    />
                  {/snippet}
                </SettingsRow>
                <SettingsRow label={i18n.t("providers.statusBarEnabled")} description={i18n.t("providers.statusBarEnabledDesc")}>
                  {#snippet control()}
                    <Switch
                      checked={app.settings.usageStatusBarEnabled !== false}
                      onCheckedChange={(c) => {
                        app.settings.usageStatusBarEnabled = c;
                        persistNow();
                      }}
                    />
                  {/snippet}
                </SettingsRow>
              </div>
            </SettingsSection>

            <ProviderSpend />

            <!-- Your providers: a section label OUTSIDE the container, then one
                 coherent container holding the add-header (title · desc ·
                 combobox), a subtle divider, and a tab per activated provider.
                 Each tab shows that provider's live data + status-bar options. -->
            {#snippet providerPrefix(item: ComboItem)}
              <AgentLogo logo={usageProvider(item.value as UsageProvider)?.logo ?? item.value} class={icon.brand} />
            {/snippet}
            <section class="space-y-4">
              <h2 class={text.pageTitle}>{i18n.t("providers.yourProviders")}</h2>
              <div class={panel.settingsBody}>
                <div class="flex flex-wrap items-start justify-between gap-4">
                  <div class="min-w-0 space-y-1">
                    <h3 class={text.heading}>{i18n.t("providers.addProvider")}</h3>
                    <p class="max-w-md text-[13px] leading-5 text-muted-foreground">{i18n.t("providers.yourProvidersDesc")}</p>
                  </div>
                  <Combobox
                    value=""
                    groups={addProviderGroups}
                    triggerClass={field.selectStandard}
                    placeholder={i18n.t("providers.addPick")}
                    searchPlaceholder={i18n.t("common.search")}
                    itemPrefix={providerPrefix}
                    onChange={(v) => addProvider(v as UsageProvider)}
                  />
                </div>
                <div class="mt-5 border-t border-border/60 pt-5">
                  {#if usageConfigs.length === 0}
                    <p class={cn("py-2 text-center", text.meta)}>{i18n.t("providers.empty")}</p>
                  {:else}
                    <Tabs.Root bind:value={activeProviderTab} class="flex flex-col gap-5">
                      <Tabs.List
                        class={cn(
                          "h-8 max-w-full shrink-0 justify-start gap-1 overflow-x-auto scrollbar-sleek rounded-none bg-transparent p-0",
                          divider.bottom,
                        )}
                      >
                        {#each usageConfigs as config (config.provider)}
                          {@const m = usageProvider(config.provider)}
                          {@const snap = usage.byProvider[config.provider]}
                          {@const st = statusMeta(snap?.status ?? "notInstalled")}
                          <Tabs.Trigger
                            value={config.provider}
                            class={cn(
                              tab.panelTrigger,
                              "gap-1.5",
                              tab.base,
                              activeProviderTab === config.provider ? tab.activeLine : tab.inactiveLine,
                            )}
                          >
                            <AgentLogo logo={m?.logo ?? config.provider} class={icon.brand} />
                            {m?.name ?? config.provider}
                            <StatusDot tone={st.tone} label={i18n.t(st.labelKey)} />
                          </Tabs.Trigger>
                        {/each}
                      </Tabs.List>
                      {#each usageConfigs as config (config.provider)}
                        <Tabs.Content value={config.provider}>
                          <ProviderUsageEditor
                            {config}
                            snapshot={usage.byProvider[config.provider]}
                            loading={usage.loading}
                            onchange={onProviderChange}
                            onremove={() => removeProvider(config.provider)}
                            onrefresh={() => usage.refreshOne(config.provider)}
                          />
                        </Tabs.Content>
                      {/each}
                    </Tabs.Root>
                  {/if}
                </div>
              </div>
            </section>
          </div>
        {:else if app.settingsSection === "aicommit"}
          <SettingsSection title={i18n.t("settings.aiCommit")} description={i18n.t("settings.aiCommitDesc")}>
            <div class="divide-y divide-border/60">
              <SettingsRow label={i18n.t("settings.aiCommitEnabled")} description={i18n.t("settings.aiCommitEnabledDesc")}>
                {#snippet control()}
                  <Switch
                    checked={ai.enabled}
                    onCheckedChange={(c) => { setAi({ enabled: c }); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>

              <SettingsRow
                label={i18n.t("settings.aiCommitAgent")}
                description={aiAgentsInstalled !== null && aiAgentsInstalled.size === 0
                  ? i18n.t("settings.aiCommitNoAgents")
                  : i18n.t("settings.aiCommitAgentDesc")}
              >
                {#snippet control()}
                  <Combobox
                    value={ai.agentId}
                    groups={aiAgentGroups}
                    placeholder={i18n.t("settings.aiCommitAgentNone")}
                    searchPlaceholder={i18n.t("common.search")}
                    triggerClass={field.selectStandard}
                    itemPrefix={aiAgentPrefix}
                    onChange={(v) => selectAiAgent(v)}
                  />
                {/snippet}
              </SettingsRow>

              {#if ai.agentId && aiAgentInstalled(ai.agentId)}
                <SettingsRow label={i18n.t("settings.aiCommitModel")} description={i18n.t("settings.aiCommitModelDesc")}>
                  {#snippet control()}
                    <ModelPicker
                      models={aiModels}
                      value={ai.model}
                      loading={aiModelsLoading}
                      onSelect={(id) => { setAi({ model: id }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>
              {/if}

              <SettingsRow label={i18n.t("settings.aiCommitLanguage")} description={i18n.t("settings.aiCommitLanguageDesc")}>
                {#snippet control()}
                  <Combobox
                    value={ai.language}
                    groups={aiLanguageGroups}
                    triggerClass={field.selectStandard}
                    searchPlaceholder={i18n.t("common.search")}
                    onChange={(v) => { setAi({ language: v }); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>

              <SettingsRow label={i18n.t("settings.aiCommitConventional")} description={i18n.t("settings.aiCommitConventionalDesc")}>
                {#snippet control()}
                  <Switch
                    checked={ai.conventional}
                    onCheckedChange={(c) => { setAi({ conventional: c }); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>

              <SettingsRow label={i18n.t("settings.aiCommitBody")} description={i18n.t("settings.aiCommitBodyDesc")}>
                {#snippet control()}
                  <Switch
                    checked={ai.includeBody}
                    onCheckedChange={(c) => { setAi({ includeBody: c }); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>

              <SettingsRow label={i18n.t("settings.aiCommitInstructions")} description={i18n.t("settings.aiCommitInstructionsDesc")}>
                {#snippet children()}
                  <Textarea
                    class="mt-1 min-h-0 resize-none text-xs"
                    rows={2}
                    placeholder={i18n.t("settings.aiCommitInstructionsPlaceholder")}
                    value={ai.instructions}
                    oninput={(e) => setAi({ instructions: e.currentTarget.value })}
                    onchange={persistNow}
                  />
                {/snippet}
              </SettingsRow>
            </div>
          </SettingsSection>
        {:else if app.settingsSection === "hooks"}
          <SettingsSection bare title={i18n.t("settings.hooks")} description={i18n.t("settings.hooksDesc")}>
            <AgentHooksPanel />
          </SettingsSection>
        {:else if app.settingsSection === "updates"}
          <div class="flex flex-col gap-6">
          <SettingsSection title={i18n.t("settings.updates")} description={i18n.t("settings.updatesDesc")}>
            <div class="divide-y divide-border/60">
              <!-- Current version + manual check (a plain row, not a boxed card). -->
              <div class="flex items-center justify-between gap-3 py-3.5 first:pt-0">
                <div class="min-w-0 space-y-0.5">
                  <div class={cn("font-medium text-foreground", text.body)}>
                    {i18n.t("updates.currentVersion", { version: currentVersion || "—" })}
                  </div>
                  <p class="text-[12px] leading-5 text-muted-foreground">
                    {#if updater.checking}
                      {i18n.t("updates.checking")}
                    {:else if updater.status === "available"}
                      {i18n.t("updates.bannerAvailable", { version: updater.update?.version ?? "" })}
                    {:else if updater.status === "downloading"}
                      {updatePct !== null
                        ? i18n.t("updates.bannerDownloadingPct", {
                            version: updater.update?.version ?? "",
                            pct: String(Math.round(updatePct * 100)),
                          })
                        : i18n.t("updates.bannerDownloading", { version: updater.update?.version ?? "" })}
                    {:else if updater.status === "downloaded"}
                      {i18n.t("updates.bannerDownloaded", { version: updater.update?.version ?? "" })}
                    {:else if updater.status === "installing"}
                      {i18n.t("updates.bannerInstalling")}
                    {:else}
                      {i18n.t("updates.lastChecked", { when: lastCheckedLabel })}
                    {/if}
                  </p>
                  <!-- Amber note: installing restarts the app and stops the running agent. -->
                  {#if updater.status === "downloaded" && updater.agentsBusy}
                    <span class="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                      <Icon icon={TriangleAlertIcon} class={icon.decorative} />
                      <span class={text.indicator}>{i18n.t("updates.agentsBusyWarning")}</span>
                    </span>
                  {/if}
                </div>

                <!-- Two independent actions, never one morphing into the other:
                     "Check now" is always present (a newer release can land while
                     a downloaded one waits for idle agents — the user must be able
                     to pick it up without restarting the app), and the phase action
                     (download / install) only appears when there is one to take. -->
                <div class="flex flex-wrap items-center justify-end gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={updater.checking ||
                      updater.status === "downloading" ||
                      updater.status === "installing"}
                    onclick={() => void updater.checkNow()}
                  >
                    {#if updater.checking}
                      <Icon icon={LoaderIcon} data-icon="inline-start" class="animate-spin" />
                    {:else}
                      <Icon icon={RotateCcwIcon} data-icon="inline-start" />
                    {/if}
                    {i18n.t("updates.checkNow")}
                  </Button>

                  {#if updater.status === "available"}
                    <Button size="sm" onclick={() => void updater.download()}>
                      <Icon icon={DownloadIcon} data-icon="inline-start" />
                      {i18n.t("updates.download")}
                    </Button>
                  {:else if updater.status === "downloading"}
                    <Button size="sm" disabled>
                      <Icon icon={LoaderIcon} data-icon="inline-start" class="animate-spin" />
                      {updatePct !== null
                        ? i18n.t("updates.bannerDownloadingPct", {
                            version: updater.update?.version ?? "",
                            pct: String(Math.round(updatePct * 100)),
                          })
                        : i18n.t("updates.download")}
                    </Button>
                  {:else if updater.status === "downloaded"}
                    {#if updater.agentsBusy}
                      <Button variant="outline" size="sm" onclick={() => updater.installWhenIdle()}>
                        {i18n.t("updates.installWhenIdle")}
                      </Button>
                    {/if}
                    <Button size="sm" onclick={() => void updater.installNow()}>
                      {i18n.t("updates.installNow")}
                    </Button>
                  {:else if updater.status === "installing"}
                    <Button size="sm" disabled>
                      <Icon icon={LoaderIcon} data-icon="inline-start" class="animate-spin" />
                      {i18n.t("updates.bannerInstalling")}
                    </Button>
                  {/if}
                </div>
              </div>

              <SettingsRow label={i18n.t("updates.channel")} description={i18n.t("updates.channelDesc")}>
                {#snippet control()}
                  <Combobox
                    value={up.channel}
                    groups={channelGroups}
                    triggerClass={field.selectStandard}
                    searchPlaceholder={i18n.t("common.search")}
                    onChange={(v) => {
                      setUp({ channel: v as UpdateChannel });
                      persistNow();
                      void updater.checkNow();
                    }}
                  />
                {/snippet}
              </SettingsRow>

              <SettingsRow label={i18n.t("updates.autoCheck")} description={i18n.t("updates.autoCheckDesc")}>
                {#snippet control()}
                  <Switch
                    checked={up.autoCheck}
                    onCheckedChange={(c) => { setUp({ autoCheck: c }); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>

              <SettingsRow label={i18n.t("updates.autoDownload")} description={i18n.t("updates.autoDownloadDesc")}>
                {#snippet control()}
                  <Switch
                    checked={up.autoDownload}
                    onCheckedChange={(c) => { setUp({ autoDownload: c }); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>

              <SettingsRow label={i18n.t("updates.installPolicy")} description={i18n.t("updates.installPolicyDesc")}>
                {#snippet help()}
                  <HoverCard.Root>
                    <HoverCard.Trigger>
                      {#snippet child({ props })}
                        <button
                          {...props}
                          type="button"
                          class={cn(iconButton.xs, "inline-flex items-center justify-center rounded-md text-muted-foreground/70 transition-colors hover:text-foreground", focus.ring)}
                          aria-label={i18n.t("updates.installPolicyHelpTitle")}
                        >
                          <Icon icon={CircleHelpIcon} class="size-3.5" />
                        </button>
                      {/snippet}
                    </HoverCard.Trigger>
                        <HoverCard.Content width="form">
                      <p class={cn("mb-2 font-medium text-foreground", text.body)}>{i18n.t("updates.installPolicyHelpTitle")}</p>
                      <dl class="space-y-2">
                        {#each [["updates.policyAsk", "updates.policyAskHelp"], ["updates.policyWhenIdle", "updates.policyWhenIdleHelp"], ["updates.policyManual", "updates.policyManualHelp"]] as [nameKey, helpKey] (nameKey)}
                          <div>
                            <dt class={cn("font-medium text-foreground", text.body)}>{i18n.t(nameKey as never)}</dt>
                            <dd class="text-[12px] leading-5 text-muted-foreground">{i18n.t(helpKey as never)}</dd>
                          </div>
                        {/each}
                      </dl>
                    </HoverCard.Content>
                  </HoverCard.Root>
                {/snippet}
                {#snippet control()}
                  <Combobox
                    value={up.installPolicy}
                    groups={installPolicyGroups}
                    triggerClass={field.selectStandard}
                    searchPlaceholder={i18n.t("common.search")}
                    onChange={(v) => { setUp({ installPolicy: v as InstallPolicy }); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>
            </div>
          </SettingsSection>
          <AgentUpdatesSection />
          </div>
        {:else if app.settingsSection === "browser"}
          <SettingsSection bare title={i18n.t("settings.browser")} description={i18n.t("settings.browserDesc")}>
            <div class="space-y-6">
              <!-- Integrated browser settings. -->
              <div class={panel.settingsBody}>
                <div class="divide-y divide-border/60">
                <!-- On/off settings are Switches (not on/off comboboxes). -->
                <SettingsRow label={i18n.t("browser.enabled")} description={i18n.t("browser.enabledDesc")}>
                  {#snippet control()}
                    <Switch
                      checked={br.enabled}
                      onCheckedChange={(c) => { setBr({ enabled: c }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>

                <!-- Link policy has three options, so it stays a Select. -->
                <SettingsRow label={i18n.t("browser.linkPolicy")} description={i18n.t("browser.linkPolicyDesc")}>
                  {#snippet control()}
                    <Combobox
                      value={br.linkPolicy}
                      groups={linkPolicyGroups}
                      disabled={!br.enabled}
                      triggerClass={field.selectStandard}
                      searchPlaceholder={i18n.t("common.search")}
                      onChange={(v) => { setBr({ linkPolicy: v as BrowserLinkPolicy }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow label={i18n.t("browser.allowAgents")} description={i18n.t("browser.allowAgentsDesc")}>
                  {#snippet control()}
                    <Switch
                      checked={br.allowAgents}
                      disabled={!br.enabled}
                      onCheckedChange={(c) => { setBr({ allowAgents: c }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow label={i18n.t("browser.agentExternalSites")} description={i18n.t("browser.agentExternalSitesDesc")}>
                  {#snippet control()}
                    <Switch
                      checked={br.agentExternalSites}
                      onCheckedChange={(c) => { setBr({ agentExternalSites: c }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow label={i18n.t("browser.terminalLinks")} description={i18n.t("browser.terminalLinksDesc")}>
                  {#snippet control()}
                    <Switch
                      checked={br.terminalLinks}
                      disabled={!br.enabled}
                      onCheckedChange={(c) => { setBr({ terminalLinks: c }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow label={i18n.t("browser.homepage")} description={i18n.t("browser.homepageDesc")}>
                  {#snippet control()}
                    <Input
                      class="w-72 max-w-full"
                      value={br.homepage}
                      placeholder={i18n.t("browser.homepagePlaceholder")}
                      disabled={!br.enabled}
                      oninput={(e) => setBr({ homepage: e.currentTarget.value })}
                      onchange={() => persistNow()}
                    />
                  {/snippet}
                </SettingsRow>

                <SettingsRow label={i18n.t("browser.searchEngine")} description={i18n.t("browser.searchEngineDesc")}>
                  {#snippet control()}
                    <Combobox
                      value={br.searchEngine}
                      groups={searchEngineGroups}
                      disabled={!br.enabled}
                      searchable={false}
                      triggerClass={field.selectStandard}
                      onChange={(v) => { setBr({ searchEngine: v as SearchEngine }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>

                {#if br.searchEngine === "custom"}
                  <SettingsRow
                    label={i18n.t("browser.searchUrl")}
                    description={searchUrlInvalid ? i18n.t("browser.searchUrlInvalid") : i18n.t("browser.searchUrlDesc")}
                  >
                    {#snippet control()}
                      <Input
                        class={field.selectWide}
                        value={br.searchUrl}
                        placeholder="https://example.com/search?q=%s"
                        aria-invalid={searchUrlInvalid}
                        disabled={!br.enabled}
                        oninput={(e) => setBr({ searchUrl: e.currentTarget.value })}
                        onchange={() => persistNow()}
                      />
                    {/snippet}
                  </SettingsRow>
                {/if}

                <SettingsRow
                  label={i18n.t("browser.closeAction")}
                  description={br.closeAction === "home" && !br.homepage.trim()
                    ? i18n.t("browser.closeActionNoHome")
                    : i18n.t("browser.closeActionDesc")}
                >
                  {#snippet control()}
                    <Combobox
                      value={br.closeAction}
                      groups={closeActionGroups}
                      disabled={!br.enabled}
                      searchable={false}
                      triggerClass={field.selectStandard}
                      onChange={(v) => { setBr({ closeAction: v as BrowserCloseAction }); persistNow(); }}
                    />
                  {/snippet}
                </SettingsRow>
                </div>
              </div>

              <!-- Agent tools (MCP) — the control surface's per-launch wiring, its own
                   titled group (title outside the card). Independent of the browser
                   master switch above: the tools are the whole catalog, of which
                   the browser tools are six entries. -->
              <div class="space-y-2">
                <span class={cn("px-1", text.section)}>{i18n.t("browser.mcpHeading")}</span>
                <div class={panel.settingsBody}>
                  <div class="divide-y divide-border/60">
                  <SettingsRow label={i18n.t("browser.mcpEnabled")} description={i18n.t("browser.mcpEnabledDesc")}>
                    {#snippet control()}
                      <Switch
                        checked={br.mcpEnabled}
                        onCheckedChange={(c) => { setBr({ mcpEnabled: c }); persistNow(); }}
                      />
                    {/snippet}
                  </SettingsRow>

                  <SettingsRow label={i18n.t("browser.frictionFree")} description={i18n.t("browser.frictionFreeDesc")}>
                    {#snippet control()}
                      <Switch
                        checked={br.frictionFree}
                        disabled={!br.mcpEnabled}
                        onCheckedChange={(c) => { setBr({ frictionFree: c }); persistNow(); }}
                      />
                    {/snippet}
                  </SettingsRow>

                  <SettingsRow label={i18n.t("browser.closeFinishedWorkers")} description={i18n.t("browser.closeFinishedWorkersDesc")}>
                    {#snippet control()}
                      <Switch
                        checked={app.settings.control?.closeFinishedWorkers ?? false}
                        onCheckedChange={(c) => {
                          app.settings.control = {
                            disabledGroups: [],
                            ...app.settings.control,
                            closeFinishedWorkers: c,
                          };
                          persistNow();
                        }}
                      />
                    {/snippet}
                  </SettingsRow>

                </div>
                </div>
              </div>

              <!-- Which agents get wired, one row each: the agent's mark and what
                   its launch is given (a flag, or a variable on its terminal),
                   with the switch on the right — the same shape Settings → Hooks
                   lists its agents in. Nothing is written to their configs, so
                   the row names the mechanism where hooks name a file. -->
              {#if mcpData && mcpData.agents.length > 0}
                <div class="space-y-2">
                  <div class="px-1">
                    <span class={text.section}>{i18n.t("browser.mcpAgents")}</span>
                    <p class={cn("mt-1", text.meta)}>{i18n.t("browser.mcpAgentsDesc")}</p>
                  </div>
                  <div class={panel.settingsBody}>
                    <div class="divide-y divide-border/60">
                      {#each mcpData?.agents ?? [] as agent (agent.id)}
                        <AgentSettingsRow
                          logo={backendAgentLogo(agent.id)}
                          name={agent.label}
                          path={agent.mechanism}
                        >
                          {#snippet control()}
                            <Switch
                              checked={mcpAgentOn(agent.id)}
                              disabled={!br.mcpEnabled}
                              aria-label={i18n.t("browser.mcpAgentAria", { agent: agent.label })}
                              onCheckedChange={(c) => toggleMcpAgent(agent.id, c)}
                            />
                          {/snippet}
                        </AgentSettingsRow>
                      {/each}
                    </div>
                  </div>
                </div>
              {/if}

              <!-- Agents Uxnan does not launch: one line each, run once. The
                   stdio server finds the running app on every call, so nothing
                   here goes stale when the app restarts. Same row shape as the
                   list above; the switch is a copy button. -->
              <div class="space-y-2">
                <div class="px-1">
                  <span class={text.section}>{i18n.t("browser.mcpOutside")}</span>
                  <p class={cn("mt-1", text.meta)}>{i18n.t("browser.mcpOutsideDesc")}</p>
                </div>
                <div class={panel.settingsBody}>
                  <div class="divide-y divide-border/60">
                    {#each outsideSetups as setup (setup.id)}
                      <AgentSettingsRow
                        logo={backendAgentLogo(setup.id)}
                        name={backendAgentName(setup.id)}
                        path={setup.command}
                      >
                        {#snippet control()}
                          <Button
                            variant="ghost"
                            size="sm"
                            class="gap-1 px-1.5 text-[11px]"
                            aria-label={i18n.t("browser.mcpCopyFor", { agent: backendAgentName(setup.id) })}
                            onclick={() => copyMcp(setup.id, setup.command)}
                          >
                            {#if mcpCopied === setup.id}
                              <Icon icon={CheckIcon} class="size-3" />{i18n.t("browser.mcpCopied")}
                            {:else}
                              <Icon icon={CopyIcon} class="size-3" />{i18n.t("browser.mcpCopy")}
                            {/if}
                          </Button>
                        {/snippet}
                      </AgentSettingsRow>
                    {/each}
                  </div>
                </div>
              </div>

              <!-- Any other MCP client: the standard `mcpServers` shape. -->
              <div class="space-y-2">
                <div class="px-1">
                  <span class={text.section}>{i18n.t("browser.mcpSnippet")}</span>
                  <p class={cn("mt-1", text.meta)}>{i18n.t("browser.mcpSnippetDesc")}</p>
                </div>
                <div class={panel.settingsBody}>
                  <div class="relative">
                    <Button
                      variant="ghost"
                      size="sm"
                      class="absolute right-1.5 top-1.5 gap-1 px-1.5 text-[11px]"
                      onclick={() => copyMcp("config", outsideConfig)}
                    >
                      {#if mcpCopied === "config"}
                        <Icon icon={CheckIcon} class="size-3" />{i18n.t("browser.mcpCopied")}
                      {:else}
                        <Icon icon={CopyIcon} class="size-3" />{i18n.t("browser.mcpCopy")}
                      {/if}
                    </Button>
                    <pre class="scrollbar-sleek overflow-x-auto rounded-lg border border-border/50 bg-muted/40 p-3 pr-16 font-mono text-[11px] leading-relaxed text-foreground/80">{outsideConfig}</pre>
                  </div>
                </div>
              </div>
            </div>
          </SettingsSection>
        {:else if app.settingsSection === "openWith"}
          <OpenWithSettings />
        {:else if app.settingsSection === "git"}
          <GitSettings />
        {:else if app.settingsSection === "source"}
          <SourceSettings />
        {:else if app.settingsSection === "hosts"}
          <HostsSettings />
        {:else if app.settingsSection === "bridge"}
          <BridgeSettings />
        {:else if app.settingsSection === "resources"}
          <div class="flex flex-col gap-10">
            <ResourceModeSection />
            <ResourceSettings />
          </div>
        {:else if app.settingsSection === "diagnostics"}
          <div class="flex flex-col gap-6">
            <SettingsSection
              title={i18n.t("settings.diagnostics")}
              description={i18n.t("settings.diagnosticsDesc")}
            >
              <div class="divide-y divide-border/60">
                <SettingsRow
                  label={i18n.t("diagnostics.lastSession")}
                  description={diagnostics.previousSessionUnclean
                    ? i18n.t("diagnostics.lastSessionUnclean")
                    : i18n.t("diagnostics.lastSessionClean")}
                >
                  {#snippet control()}
                    <span
                      class={cn(
                        "inline-flex items-center gap-1.5",
                        text.body,
                        diagnostics.previousSessionUnclean
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-muted-foreground",
                      )}
                    >
                      {#if diagnostics.previousSessionUnclean}
                        <Icon icon={TriangleAlertIcon} class={icon.decorative} />
                        {i18n.t("diagnostics.statusUnclean")}
                      {:else}
                        <Icon icon={CheckIcon} class={icon.decorative} />
                        {i18n.t("diagnostics.statusClean")}
                      {/if}
                    </span>
                  {/snippet}
                </SettingsRow>
                <SettingsRow
                  label={i18n.t("diagnostics.logFile")}
                  description={diagnostics.logPath ?? i18n.t("diagnostics.logUnavailable")}
                >
                  {#snippet control()}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!diagnostics.logPath}
                      onclick={() => {
                        const path = diagnostics.logPath;
                        if (path) void revealPath(path).catch(() => {});
                      }}
                    >
                      <Icon icon={FileTextIcon} data-icon="inline-start" />
                      {i18n.t("diagnostics.revealLog")}
                    </Button>
                  {/snippet}
                </SettingsRow>
              </div>
            </SettingsSection>
          </div>
        {:else}
          <div class="flex flex-col gap-6">
          <SettingsSection title={i18n.t("settings.terminal")} description={i18n.t("settings.terminalDesc")}>
            <div class="divide-y divide-border/60">
              <SettingsRow label={i18n.t("settings.defaultProfile")} description={i18n.t("settings.defaultProfileDesc")}>
                {#snippet control()}
                  <Combobox
                    value={app.settings.defaultProfileId ?? undefined}
                    groups={profileGroups}
                    placeholder={i18n.t("terminal.chooseProfile")}
                    triggerClass={field.selectStandard}
                    searchPlaceholder={i18n.t("common.search")}
                    onChange={(v) => { app.settings.defaultProfileId = v; persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>
              <SettingsRow label={i18n.t("settings.scrollback")} description={i18n.t("settings.scrollbackDesc")}>
                {#snippet control()}
                  <Combobox
                    value={String(app.terminalScrollback)}
                    groups={scrollbackGroups}
                    triggerClass={field.selectNarrow}
                    onChange={(v) => { app.settings.terminalScrollback = Number(v); persistNow(); }}
                  />
                {/snippet}
              </SettingsRow>
            </div>
          </SettingsSection>

          <div class="space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2 px-1">
              <span class={text.section}>{i18n.t("settings.profiles")}</span>
              <div class="flex items-center gap-1.5">
                {#if addableShellCount > 0}
                  <Button variant="outline" size="sm" onclick={addDetectedShells}>
                    <Icon icon={PlusIcon} data-icon="inline-start" />
                    {i18n.t("settings.addDetectedShells")}
                  </Button>
                {/if}
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    {#snippet child({ props })}
                      <Button variant="outline" size="sm" {...props}>
                        <Icon icon={PlusIcon} data-icon="inline-start" />
                        {i18n.t("settings.addProfile")}
                        <Icon icon={ChevronDownIcon} data-icon="inline-end" />
                      </Button>
                    {/snippet}
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content width="standard" align="end">
                    {#each TERMINAL_TEMPLATES as group (group.os)}
                      <DropdownMenu.Group>
                        <DropdownMenu.GroupHeading class={text.menuLabel}>
                          {group.os}
                        </DropdownMenu.GroupHeading>
                        {#each group.templates as t (t.name)}
                          {@const notFound = shellsInstalled !== null && !isShellInstalled(t)}
                          <DropdownMenu.Item
                            class={text.menu}
                            disabled={notFound}
                            onclick={() => addFromTemplate(t)}
                          >
                            <Icon icon={TerminalIcon} class={icon.button} />
                            {t.name}
                            {#if notFound}
                              <span class={cn("ml-auto", text.meta)}>{i18n.t("settings.agentNotFound")}</span>
                            {/if}
                          </DropdownMenu.Item>
                        {/each}
                      </DropdownMenu.Group>
                    {/each}
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item class={text.menu} onclick={addBlankProfile}>
                      <Icon icon={PlusIcon} class={icon.button} />
                      {i18n.t("settings.blankProfile")}
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </div>
            </div>

            {#if app.terminalProfiles.length > 0}
              <!-- One list: each profile is a row that expands to its command/args. -->
              <div class={cn("flex flex-col divide-y divide-border/60", panel.settingsBody)}>
                {#each app.terminalProfiles as profile (profile.id)}
                  <TerminalProfileEditor
                    {profile}
                    onchange={schedulePersist}
                    onremove={() => removeProfile(profile.id)}
                  />
                {/each}
              </div>
            {:else}
              <p class={cn("px-1", text.meta)}>
                {i18n.t("settings.noProfiles")}
              </p>
            {/if}
          </div>
          </div>
        {/if}
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- Leading logo for the agent selectors (shown on the trigger and each row),
     resolved from the item value. -->
{#snippet agentPrefix(item: ComboItem)}
  {#if item.value !== NO_DEFAULT_AGENT}
    {@const a = app.launchableAgents.find((x) => x.id === item.value)}
    {#if a}<AgentLogo logo={agentLogoKey(a.icon, a.command)} class="size-4 shrink-0" />{/if}
  {/if}
{/snippet}

{#snippet aiAgentPrefix(item: ComboItem)}
  {@const a = AI_COMMIT_AGENTS.find((x) => x.id === item.value)}
  {#if a}<AgentLogo logo={a.logo} class="size-4 shrink-0" />{/if}
{/snippet}
