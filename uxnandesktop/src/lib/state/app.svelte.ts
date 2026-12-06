// Global reactive application state (Svelte 5 runes).
//
// This is the frontend source of truth for UI/layout state and a cached mirror
// of the backend's persisted document. Backend remains authoritative for repos,
// worktrees and settings on disk; here we hold the live copy the UI binds to.

import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  getAppState,
  listAgentHooks,
  getHookInstall,
  openExternal,
  ping,
  quickCommandsSet,
  setAgentCommands,
  termBuffersGet,
  updateSettings,
} from "$lib/api";
import { i18n } from "$lib/i18n";
import { AGENT_CATALOG, agentLogoKey } from "$lib/agentCatalog";
import {
  DEFAULT_SETTINGS,
  type AgentProfile,
  type AppSettings,
  type HookAgentEntry,
  type HookInstall,
  type PetSettings,
  type QuickCommand,
  type RepoData,
  type SidebarProfile,
  type TerminalProfile,
} from "$lib/types";
import { terminals, GLOBAL_WORKSPACE, type SplitDir } from "$lib/state/terminals.svelte";
import { closeGuard, closeMatters } from "$lib/state/closeGuard.svelte";
import { browser } from "$lib/state/browser.svelte";
import { dock } from "$lib/state/dock.svelte";
import { orchestrationRun } from "$lib/state/orchestrationRun.svelte";
import { resourceMode } from "$lib/state/resourceMode.svelte";
import { flushAll } from "$lib/state/flushRegistry";
import { primeNotifications } from "$lib/notify";
import { buildRunCommand, shellKind, type ShellKind } from "$lib/shell";
import { loadMcpLaunch, syncMcpLaunchSettings } from "$lib/mcpLaunch";
import { ownedSession } from "$lib/agentSessionId";
import { resumeInvocation, type CapturedAgentSession } from "$lib/agentResume";
import { modelFromArgs } from "$lib/agentModel";
import { planLaunchAccess, unattendedMode } from "$lib/agentAccess";
import { DEFAULT_ACCESS_MODE } from "$lib/bridge/accessMode";
import type { AccessMode } from "$shared/models/thread";
import { chatIfAny } from "$lib/bridge/chat.svelte";
import { currentOS } from "$lib/platform";
import { hosts } from "$lib/state/hosts.svelte";
import { agentsFor } from "$lib/agentAvailability";
import { sshHostId, type TargetId } from "$lib/target";
import {
  BUILTIN_DARK,
  BUILTIN_LIGHT,
  BUILTIN_THEMES,
  TERMINAL_INHERIT_ID,
  mergeTerminalTypography,
  resolveTerminal,
  type ResolvedTerminal,
  type TerminalThemePreset,
  type Theme as CustomTheme,
} from "$lib/theme";
import { clampScrollback } from "$lib/terminal/scrollback";

/** Whether the OS currently prefers a dark color scheme. */
function detectSystemDark(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-color-scheme: dark)").matches
  );
}

/** Connection state of the Rust backend, surfaced in the status bar. */
export type BackendStatus = "connecting" | "ready" | "error";

/** A pane in the Settings dialog (also the deep-link target of `openSettings`). */
export type SettingsSection =
  | "appearance"
  | "language"
  | "shortcuts"
  | "commands"
  | "pets"
  | "agents"
  | "providers"
  | "aicommit"
  | "hooks"
  | "terminal"
  | "browser"
  | "openWith"
  | "git"
  | "source"
  | "hosts"
  | "bridge"
  | "resources"
  | "diagnostics"
  | "updates";

/** A pane in the inline source view (opened per-project from a project card):
 *  change requests, work items, pipelines. Its settings live in the main
 *  Settings dialog (the `"source"` section). */
export type SourceSection = "changes" | "workItems" | "pipelines";

/** Which pane the Automations screen shows (spec `02f` §6). */
export type AutomationsSection =
  | "overview"
  | "list"
  | "runs"
  | "templates"
  | "settings";

class AppStore {
  /** Registered repositories (and their worktrees). */
  repos = $state<RepoData[]>([]);
  /** Persisted UI/app settings. */
  settings = $state<AppSettings>({ ...DEFAULT_SETTINGS });
  /** User-programmed quick commands (top-bar launcher). A flat list; each item
   *  carries its own scope + binding. Persisted separately from settings. */
  quickCommands = $state<QuickCommand[]>([]);
  /** Bindable open state for the top-bar quick-commands menu, so a keyboard
   *  shortcut can open it without the trigger being focused. */
  quickCommandsMenuOpen = $state(false);
  /** Currently selected worktree, or null when none is active. */
  activeWorktreeId = $state<string | null>(null);
  /** Backend reachability for the status bar. */
  backend = $state<BackendStatus>("connecting");
  /** Last backend error message, if any. */
  errorMessage = $state<string | null>(null);
  /** Whether the Settings dialog is open. */
  settingsOpen = $state(false);
  /** Whether the multi-agent orchestration console is open. */
  orchestrationOpen = $state(false);
  /** Which Settings pane is shown (deep-linked via `openSettings`). */
  settingsSection = $state<SettingsSection>("appearance");
  /** Whether the inline source view is showing (it replaces the center + right
   *  panels for the project selected in `source.sectionRepoPath`, leaving the left
   *  sidebar and the browser panel in place). Opened per-project from a project
   *  card's ⋯ menu; closed by its close button or by activating a workspace. */
  sourceInline = $state(false);
  /** Which source pane the inline view shows (pulls / issues / actions). */
  sourceSection = $state<SourceSection>("changes");
  /** Whether the Automations screen is open. Like Settings it is a
   *  full-screen overlay over the still-mounted body, so no terminal or PTY is
   *  torn down while the user is in it. */
  automationsOpen = $state(false);
  /** Which Automations pane is shown. */
  automationsSection = $state<AutomationsSection>("overview");
  /** The automation opened for editing/inspection, or null for the list. */
  automationsSelectedId = $state<string | null>(null);
  /** Live OS dark-mode preference (kept in sync via a matchMedia listener), so
   *  the "System" theme reacts to the OS switching light/dark at runtime. */
  systemDark = $state(detectSystemDark());
  /** A theme being previewed in the editor (un-saved). When set it overrides the
   *  active theme so edits show live without persisting until the user saves. */
  previewTheme = $state<CustomTheme | null>(null);
  /** A terminal theme being previewed in the editor (un-saved). */
  previewTerminalTheme = $state<TerminalThemePreset | null>(null);

  // --- Agent hooks health (drives the status-bar indicator) ----------------
  /** On-disk hook scripts layout, or `null` if the startup install step failed. */
  hookInstall = $state<HookInstall | null>(null);
  /** Latest per-agent hook install status (read on startup + after a toggle). */
  hookAgents = $state<HookAgentEntry[]>([]);
  /** Whether we've performed at least one hook-status check (so the indicator
   *  stays hidden until we actually know, instead of flashing on launch). */
  hooksChecked = $state(false);

  /** Whether the agent hooks need the user's attention — the only condition
   *  under which the status-bar indicator shows. The hooks auto-install on
   *  startup, so this is true only when something actually went wrong: the
   *  script/install step degraded, the status couldn't be read, or an agent the
   *  user actually has is missing its reporter while auto-install is on.
   *
   *  Scoped to the agents that are **present**: the ADE knows how to report for
   *  far more CLIs than any one machine has, and flagging "not installed" for
   *  agents the user has never heard of would make the indicator meaningless. */
  get hooksNeedAttention(): boolean {
    if (!this.hooksChecked) return false;
    if (this.hookInstall === null) return true;
    const mine = this.hookAgents.filter((a) => a.present);
    if (mine.length === 0) return false;
    return mine.some(
      (a) =>
        (a.status.unavailable && !a.status.installed) ||
        (!a.status.installed && this.settings.autoInstallHooks !== false),
    );
  }

  /** Refresh the cached hook status (install layout + every agent's state).
   *  Best-effort: a failed read leaves the indicator showing "needs attention".
   *  Called once after hydrate and again whenever the Hooks pane changes it. */
  async refreshHooksStatus(): Promise<void> {
    try {
      this.hookInstall = await getHookInstall();
    } catch {
      this.hookInstall = null;
    }
    try {
      this.hookAgents = await listAgentHooks();
    } catch {
      this.hookAgents = [];
    }
    this.hooksChecked = true;
  }

  /** Open the Settings dialog, optionally jumping straight to a pane. */
  openSettings(section: SettingsSection = "appearance"): void {
    this.settingsSection = section;
    this.settingsOpen = true;
  }

  /** Open the inline source view on `section` (pulls / issues / actions). The repo
   *  it acts on is whatever the caller has selected via `source.selectSectionRepo`
   *  (the project card does this before calling), so this stays free of a direct
   *  github-store import. */
  openSourceInline(section: SourceSection = "changes"): void {
    this.sourceSection = section;
    this.sourceInline = true;
  }

  /** Close the inline source view, returning to the center + right panels. */
  closeSource(): void {
    this.sourceInline = false;
  }

  /** Open the Automations screen, optionally on a specific pane. */
  openAutomations(section: AutomationsSection = "overview"): void {
    this.automationsSection = section;
    this.automationsOpen = true;
  }

  /** Close the Automations screen. */
  closeAutomations(): void {
    this.automationsOpen = false;
  }

  /** Show the browser of `workspace` (default: the one on screen) in its dock,
   *  loading `url` when one is given. With none, the page it already has stays
   *  as it is; a workspace without one opens the configured home page, or an
   *  empty browser waiting for an address. */
  openBrowser(url?: string, workspace?: string): Promise<void> {
    const ws = workspace ?? browser.activeKey;
    const target = url?.trim();
    if (target) return browser.open(target, ws);
    const session = browser.sessions[ws];
    if (session?.live) {
      dock.show("browser", ws);
      return Promise.resolve();
    }
    const home = this.settings.browser?.homepage?.trim();
    const resume = session?.url || home;
    if (resume) return browser.open(resume, ws);
    dock.show("browser", ws);
    return Promise.resolve();
  }

  /** Subscribe to OS dark-mode changes so the "System" theme tracks them live. */
  watchSystemTheme(): void {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    mq?.addEventListener?.("change", (e) => (this.systemDark = e.matches));
  }

  /** Every selectable theme (built-ins + the user's custom themes). */
  allThemes(): CustomTheme[] {
    return [...BUILTIN_THEMES, ...(this.settings.customThemes ?? [])];
  }

  /** The resolved active theme — a live preview if one is open; else "system"
   *  maps to the built-in light/dark by the OS preference; else the matching
   *  built-in or custom theme. */
  resolveActiveTheme(): CustomTheme {
    if (this.previewTheme) return this.previewTheme;
    const id = this.settings.activeThemeId ?? "system";
    if (id === "system") return this.systemDark ? BUILTIN_DARK : BUILTIN_LIGHT;
    return this.allThemes().find((t) => t.id === id) ?? BUILTIN_LIGHT;
  }

  /** The active theme with the global font override applied on top of its own
   *  fonts (what actually gets rendered). */
  effectiveTheme(): CustomTheme {
    const theme = this.resolveActiveTheme();
    const g = this.settings.fonts;
    if (!g) return theme;
    const fonts = {
      title: g.title?.trim() || theme.fonts?.title,
      body: g.body?.trim() || theme.fonts?.body,
      mono: g.mono?.trim() || theme.fonts?.mono,
    };
    return { ...theme, fonts };
  }

  /** Every saved terminal theme. */
  allTerminalThemes(): TerminalThemePreset[] {
    return this.settings.terminalThemes ?? [];
  }

  /** The active terminal theme preset (a live preview if open; else by the
   *  selection mode: a single theme, or a per-light/dark choice; "inherit" →
   *  null = follow the app theme with no terminal override). */
  resolveActiveTerminalTheme(): TerminalThemePreset | null {
    if (this.previewTerminalTheme) return this.previewTerminalTheme;
    let id: string;
    if ((this.settings.terminalThemeMode ?? "single") === "scheme") {
      const dark = this.resolveActiveTheme().base === "dark";
      id =
        (dark ? this.settings.terminalThemeDarkId : this.settings.terminalThemeLightId) ??
        TERMINAL_INHERIT_ID;
    } else {
      id = this.settings.activeTerminalThemeId ?? TERMINAL_INHERIT_ID;
    }
    if (id === TERMINAL_INHERIT_ID) return null;
    return this.allTerminalThemes().find((t) => t.id === id) ?? null;
  }

  /** Effective terminal options (font + xterm theme): the active theme's base
   *  defaults, overlaid with the active terminal preset, overlaid with the global
   *  terminal-typography override (which wins over each preset's fonts). */
  resolveTerminal(): ResolvedTerminal {
    const merged = mergeTerminalTypography(
      this.resolveActiveTerminalTheme(),
      this.settings.terminalFonts,
    );
    return resolveTerminal(this.resolveActiveTheme().base, merged);
  }

  /** Hydrate from the backend: confirm liveness, then load persisted state. */
  async init(): Promise<void> {
    this.watchSystemTheme();
    // Track whether the terminal layout was already restored, so a throw *after*
    // the successful restore can't wipe it back to the default (see the catch).
    let restored = false;
    try {
      await ping();
      const data = await getAppState();
      this.repos = data.repos;
      this.settings = data.settings;
      this.quickCommands = data.quickCommands ?? [];
      this.backend = "ready";
      this.errorMessage = null;
      // Load the scrollback sidecar BEFORE restoring the layout, so the first
      // terminal mounts can replay their previous session's screen.
      let buffers: Record<string, string> | null = null;
      try {
        buffers = await termBuffersGet();
      } catch {
        buffers = null;
      }
      terminals.restore(data.terminalLayout ?? null, buffers);
      restored = true;
      // Re-attach the orchestration engine to its durable runs (spec 02d §3).
      orchestrationRun.hydrate(data.orchestrationRuns ?? null);
      // Leave the headless automations runner the concurrency this policy
      // resolves to: it runs with the app closed and has no other way to know.
      resourceMode.syncRunnerBudget();
      this.syncAgentCommands();
      // Browser MCP: mirror the settings that gate it, and warm the per-launch
      // catalog so the first agent launched already carries its registration
      // (`$lib/mcpLaunch`). Best-effort — a cold catalog only means the launch
      // reloads it, never that it fails.
      syncMcpLaunchSettings(this.settings.browser);
      void loadMcpLaunch();
      // Check hook health in the background (drives the status-bar indicator).
      void this.refreshHooksStatus();
      // Bring the registered hosts back up, in the background. Until now this
      // only happened when Settings → Hosts was opened, so after a restart a
      // project on a host had a panel, a terminal and a save button that all
      // needed a session nobody had asked for (`hosts.resume`).
      void hosts.resume();
    } catch (err) {
      this.backend = "error";
      this.errorMessage = err instanceof Error ? err.message : String(err);
      // Still hydrate (with the default layout) so terminals render even when the
      // backend is unreachable (e.g. the web preview) — but never overwrite an
      // already-restored layout: a post-restore throw would otherwise replace it
      // with the default, which the debounced persist then writes to disk for good.
      if (!restored) terminals.restore(null);
    }
    // Route URLs the backend decides to open internally to the browser tab
    // (independent of backend health above; a no-op without the Tauri event bus).
    void this.listenOpenUrl();
    // Flush pending debounced writes when the window is asked to close.
    void this.listenCloseRequested();
  }

  /** Route backend `browser:open-url` events to the integrated browser. Fired
   *  by `open_url` (terminal link clicks, the agent `BROWSER` shim) and the
   *  control surface; `workspace` names the workspace whose browser should load
   *  it (absent = the one on screen). For the `ask` policy the user picks
   *  in-app vs the OS browser. */
  private async listenOpenUrl(): Promise<void> {
    void browser.start();
    try {
      await listen<{ url: string; ask: boolean; workspace?: string | null }>("browser:open-url", (e) => {
        const { url, ask, workspace } = e.payload;
        if (ask && !confirm(i18n.t("browser.askPrompt", { url }))) {
          void openExternal(url).catch(() => {});
          return;
        }
        void this.openBrowser(url, workspace ?? undefined).catch(() => {});
      });
    } catch {
      // No Tauri event bus (web preview) — nothing to route.
    }
  }

  /** Close the window — which quits the app — without losing work: ask first
   *  when an agent is mid-turn or a file has unsaved edits (`closeGuard`), then
   *  flush pending debounced writes (terminal layout, orchestration runs,
   *  workspace-recency stamps) so a change made inside a debounce window at
   *  quit time isn't dropped. Every way of closing lands here: the close
   *  button, Alt+F4, ⌘Q and Close Window (the macOS menu closes the window).
   *  `preventDefault` holds the close, then `destroy()` closes for real (it
   *  does not re-fire this handler). Wrapped in try/catch so the web preview
   *  (no Tauri window) — where debounced writes are best-effort — keeps working. */
  private async listenCloseRequested(): Promise<void> {
    try {
      const win = getCurrentWindow();
      let closing = false;
      await win.onCloseRequested(async (event) => {
        event.preventDefault(); // hold the close while we ask and flush
        if (closing) return; // re-entry guard
        closing = true;
        const work = terminals.unfinishedWork();
        if (closeMatters(work)) {
          // A hidden or minimized window still has to show the question.
          await Promise.allSettled([win.unminimize(), win.show(), win.setFocus()]);
          if (!(await closeGuard.request(work))) {
            closing = false;
            return;
          }
        }
        try {
          // Bound the wait so the window ALWAYS closes: `flushAll` already
          // contains a *throw* (`allSettled`), but a flush whose backend `invoke`
          // never resolves would otherwise leave `destroy()` (in the `finally`)
          // unreached and trap the window open. Race the flush against a short
          // deadline — the normal case resolves in a few ms; a stalled write
          // costs at most this wait, never the close.
          await Promise.race([
            flushAll(),
            new Promise<void>((resolve) => setTimeout(resolve, 1500)),
          ]);
        } finally {
          // Always close, even if a flush threw or stalled — never trap the user
          // in an unclosable window; the cost is a lost write in that rare case.
          await win.destroy();
        }
      });
    } catch {
      // No Tauri window (web preview) — debounced writes are best-effort there.
    }
  }

  /** Persist the current settings snapshot to disk. */
  async persistSettings(): Promise<void> {
    // Keep the launch-time MCP gate in step with the settings being written
    // (master switch / per-agent toggles), so the next agent launched honors
    // them without waiting for a reload.
    syncMcpLaunchSettings(this.settings.browser);
    try {
      await updateSettings($state.snapshot(this.settings));
    } catch (err) {
      this.errorMessage = err instanceof Error ? err.message : String(err);
    }
  }

  // --- Sidebar profile -----------------------------------------------------

  /** The left-sidebar footer profile (avatar, name, description). Always an
   *  object so the UI can read fields without null-checking. (Named
   *  `sidebarProfile` to avoid clashing with the terminal-`profile(id)` lookup.) */
  get sidebarProfile(): SidebarProfile {
    return this.settings.profile ?? {};
  }

  /** Merge a partial profile update into settings and persist. Used by the
   *  profile editor (name/description on save, avatar the moment it's picked). */
  updateSidebarProfile(patch: Partial<SidebarProfile>): void {
    this.settings.profile = { ...(this.settings.profile ?? {}), ...patch };
    void this.persistSettings();
  }

  // --- Pets ----------------------------------------------------------------

  /** Pets configuration. Always an object so the UI reads fields without
   *  null-checking; every field has a documented default in `state/pets`. */
  get petSettings(): PetSettings {
    return this.settings.pets ?? {};
  }

  /** Merge a partial pets update into settings and persist. Used by the profile
   *  menu's toggle, the Settings section and the drag-to-park handler. */
  updatePets(patch: Partial<PetSettings>): void {
    this.settings.pets = { ...(this.settings.pets ?? {}), ...patch };
    void this.persistSettings();
  }

  // --- Quick commands ------------------------------------------------------

  /** Persist the current quick-commands snapshot to disk. */
  async persistQuickCommands(): Promise<void> {
    try {
      await quickCommandsSet($state.snapshot(this.quickCommands));
    } catch (err) {
      this.errorMessage = err instanceof Error ? err.message : String(err);
    }
  }

  /** Replace the whole quick-commands list and persist. */
  setQuickCommands(list: QuickCommand[]): void {
    this.quickCommands = list;
    void this.persistQuickCommands();
  }

  /** Append a quick command and persist. */
  addQuickCommand(cmd: QuickCommand): void {
    this.quickCommands.push(cmd);
    void this.persistQuickCommands();
  }

  /** Replace a quick command (matched by id) and persist. */
  updateQuickCommand(cmd: QuickCommand): void {
    const i = this.quickCommands.findIndex((c) => c.id === cmd.id);
    if (i >= 0) this.quickCommands[i] = cmd;
    void this.persistQuickCommands();
  }

  /** Remove a quick command by id and persist. */
  removeQuickCommand(id: string): void {
    this.quickCommands = this.quickCommands.filter((c) => c.id !== id);
    void this.persistQuickCommands();
  }

  /** Duplicate a quick command (a fresh id, a "copy" suffix) and persist. */
  duplicateQuickCommand(id: string): void {
    const src = this.quickCommands.find((c) => c.id === id);
    if (!src) return;
    const copy: QuickCommand = {
      ...$state.snapshot(src),
      id: crypto.randomUUID(),
      name: i18n.t("commands.copyName", { name: src.name }),
    };
    const i = this.quickCommands.findIndex((c) => c.id === id);
    this.quickCommands.splice(i + 1, 0, copy);
    void this.persistQuickCommands();
  }

  /** Drop worktree-scoped commands bound to `path` (called when the worktree is
   *  removed). No-op + no write when nothing matches. */
  pruneWorktreeCommands(path: string): void {
    const before = this.quickCommands.length;
    this.quickCommands = this.quickCommands.filter(
      (c) => !(c.scope === "worktree" && c.worktreePath === path),
    );
    if (this.quickCommands.length !== before) void this.persistQuickCommands();
  }

  /** Drop project-scoped commands bound to `repoId` and any worktree-scoped ones
   *  under `worktreePaths` (called when the whole project is removed). */
  pruneProjectCommands(repoId: string, worktreePaths: string[]): void {
    const paths = new Set(worktreePaths);
    const before = this.quickCommands.length;
    this.quickCommands = this.quickCommands.filter(
      (c) =>
        !(c.scope === "project" && c.projectId === repoId) &&
        !(c.scope === "worktree" && c.worktreePath != null && paths.has(c.worktreePath)),
    );
    if (this.quickCommands.length !== before) void this.persistQuickCommands();
  }

  // --- Terminal profiles ---------------------------------------------------

  /** The configured terminal profiles. */
  get terminalProfiles(): TerminalProfile[] {
    return this.settings.terminalProfiles;
  }

  /** User-configured retained-output cap (lines) for terminals, clamped to the
   *  supported range (Settings → Terminal; falls back to the default when unset). */
  get terminalScrollback(): number {
    return clampScrollback(this.settings.terminalScrollback);
  }

  /** The default profile (or the first one) for new terminals. */
  defaultProfile(): TerminalProfile | undefined {
    const id = this.settings.defaultProfileId;
    return (
      this.terminalProfiles.find((p) => p.id === id) ?? this.terminalProfiles[0]
    );
  }

  /** A profile by id (falls back to the default when unknown/unset). */
  profile(id?: string): TerminalProfile | undefined {
    if (!id) return this.defaultProfile();
    return this.terminalProfiles.find((p) => p.id === id) ?? this.defaultProfile();
  }

  /** Open a terminal from a profile (default unless `profileId` is given),
   *  resolving the profile's shell/args. A blank `command` falls back to the
   *  backend's platform default shell. `title` defaults to the profile name. */
  openTerminal(opts?: {
    cwd?: string;
    title?: string;
    profileId?: string;
    /** Workspace to open in (its workspace key, or "" for Global). */
    workspace?: string;
    /** Machine to open it on. Omitted, the workspace's own machine is used. */
    target?: string;
  }): void {
    // A terminal is being shown → leave the inline source view (it replaces the
    // center pane, so a new terminal would otherwise open hidden behind it). This
    // is the single choke point for every terminal open (sidebar +, worktree
    // activation, quick commands…).
    this.closeSource();
    const profile = this.profile(opts?.profileId);
    const command = profile?.command?.trim();
    const name = profile?.name?.trim();
    terminals.create({
      cwd: opts?.cwd,
      title: opts?.title ?? (name || undefined),
      shell: command || undefined,
      args: command ? profile?.args : undefined,
      workspace: opts?.workspace,
      target: opts?.target,
    });
  }

  /** Open a terminal in the Global scratch space (not tied to any project),
   *  switching to it. The counterpart to `openTerminal`, which targets the
   *  active workspace. */
  openGlobalTerminal(): void {
    this.openTerminal({ workspace: GLOBAL_WORKSPACE });
  }

  /** Split the active workspace's focused terminal region in `dir`, opening a
   *  new terminal from the default profile in the fresh pane. Stays bound to the
   *  active workspace; a no-op when there's no region to split (nothing selected
   *  / an empty workspace), so a keyboard shortcut does nothing rather than
   *  surprising the user with an out-of-context split. */
  splitActiveTerminal(dir: SplitDir): void {
    const profile = this.defaultProfile();
    const command = profile?.command?.trim();
    terminals.split(terminals.activeGroupId, dir, {
      shell: command || undefined,
      args: command ? profile?.args : undefined,
    });
  }

  // --- Agents --------------------------------------------------------------

  /** The registered CLI coding agents. */
  get agentProfiles(): AgentProfile[] {
    return this.settings.agentProfiles;
  }

  /** The agents that can actually be launched (a non-blank command). */
  get launchableAgents(): AgentProfile[] {
    return this.agentProfiles.filter((a) => a.command.trim().length > 0);
  }

  /** The agents launchable **on a given machine**.
   *
   *  The configured list describes this one; a host has its own CLIs, which is
   *  the reason for running the work there. Offering ours for a host invites
   *  launching something that is not installed — a pane that dies seconds later
   *  with a message from a shell instead of from us. A host that has been asked
   *  filters the list to what it actually reported; one that has not been asked
   *  yet changes nothing, because absence of an inventory is not absence of
   *  agents. */
  launchableAgentsOn(target?: string | null): AgentProfile[] {
    const hostId = sshHostId(target as TargetId | undefined);
    if (!hostId) return this.launchableAgents;
    return agentsFor(this.launchableAgents, hosts.inventories[hostId]);
  }

  /** The agent auto-launched on worktree create, if one is set and launchable. */
  defaultAgent(): AgentProfile | undefined {
    const id = this.settings.defaultAgentId;
    if (!id) return undefined;
    return this.launchableAgents.find((a) => a.id === id);
  }

  /** The terminal profile agents launch in when they don't pin their own.
   *  An explicit `agentShellProfileId` wins; otherwise it resolves to a smart
   *  default — Command Prompt (`cmd.exe`) on Windows, where agent CLIs start
   *  faster and quote more predictably than under PowerShell — else the default
   *  terminal profile. */
  agentShellProfile(): TerminalProfile | undefined {
    const id = this.settings.agentShellProfileId;
    if (id) {
      return this.terminalProfiles.find((p) => p.id === id) ?? this.defaultProfile();
    }
    if (currentOS() === "windows") {
      const cmd = this.terminalProfiles.find((p) =>
        /(^|[\\/])cmd(\.exe)?$/i.test(p.command.trim()),
      );
      if (cmd) return cmd;
    }
    return this.defaultProfile();
  }

  /** Resolve a detected agent command to a display name + logo (a configured
   *  agent wins over the catalog; an unknown command shows the command itself). */
  resolveAgent(command: string): { name: string; icon: string | null } {
    const c = command.trim().toLowerCase();
    const prof = this.agentProfiles.find((a) => a.command.trim().toLowerCase() === c);
    if (prof)
      return {
        name: prof.name.trim() || prof.command,
        icon: agentLogoKey(prof.icon, prof.command),
      };
    const cat = AGENT_CATALOG.find((a) => a.command.toLowerCase() === c);
    if (cat) return { name: cat.name, icon: cat.logo };
    return { name: command, icon: agentLogoKey(null, command) };
  }

  /** Tell the backend which commands count as agents for process detection
   *  (the catalog + the user's configured agents). */
  syncAgentCommands(): void {
    const commands = new Set<string>();
    for (const c of AGENT_CATALOG) commands.add(c.command);
    for (const a of this.agentProfiles) {
      const cmd = a.command.trim();
      if (cmd) commands.add(cmd);
    }
    void setAgentCommands([...commands]).catch(() => {});
  }

  /** Launch an agent: open a terminal on its chosen shell (its terminal profile,
   *  or the default one) in `workspace` (a worktree path, or "" for Global) and
   *  type the agent command into it. Running inside an interactive shell — rather
   *  than spawning the bare command — lets PATH/PATHEXT shims (`.cmd`/`.ps1`)
   *  resolve. No-op for an agent with a blank command. */
  launchAgent(
    agent: AgentProfile,
    opts: {
      cwd?: string;
      workspace?: string;
      title?: string;
      target?: string;
      background?: boolean;
      /** Nobody watches this terminal (a worker, `unattended: true` on the
       *  control surface): it never starts in a mode that waits for a person
       *  (`launchAccess`). */
      unattended?: boolean;
      /** `control` when the control surface launches (a collectable tab). */
      origin?: "control";
      /** Reopen this session instead of starting one: a conversation handed
       *  back from a chat (`terminalSessions.openInTerminal`). Its resume
       *  arguments follow the profile's, and the tab carries the session. */
      resume?: CapturedAgentSession;
    },
  ): string | null {
    const command = agent.command.trim();
    if (!command) return null;
    // Launching an agent opens its terminal → leave the inline source view
    // (not for a background launch, which changes nothing the person sees).
    if (!opts.background) this.closeSource();
    // Ask for notification permission now (focused, user-initiated) so an
    // agent-idle alert later isn't lost waiting on the OS prompt.
    primeNotifications();
    // Resolve the shell: the agent's pinned profile, else the configured default
    // agent shell (cmd.exe on Windows by default). The command line is quoted for
    // *that* shell's syntax so args with spaces/special chars survive.
    const shellProfile = agent.terminalProfileId
      ? this.profile(agent.terminalProfileId)
      : this.agentShellProfile();
    // With no profile configured on Windows, spawn cmd.exe explicitly — the backend
    // default is PowerShell, which mismatches the cmd-style quoting below and trips
    // npm `.ps1` shims on the default execution policy (agents land in a dead pane).
    const shell =
      shellProfile?.command?.trim() ||
      (currentOS() === "windows" ? "cmd.exe" : undefined);
    // Which shell will actually receive this command line.
    //
    // On a host it is **that machine's**, asked when it connected — never this
    // one's, and never the local terminal profile, which the remote side does
    // not use at all (a remote terminal always gets the host's own login shell).
    // Quoting for the wrong family is how an argument with a space or a quote
    // turns into a dead pane, which is the same mistake that once sent cmd
    // syntax to a PowerShell host and killed every terminal there.
    const remoteHost = sshHostId(opts.target as TargetId | undefined);
    const kind = remoteHost
      ? (hosts.shellOf(remoteHost) ?? remoteFallbackShell(remoteHost))
      : shellKind(shell);
    // Name the session ourselves when this CLI accepts a caller-chosen id, so the
    // tab is resumable from the moment the agent starts. A hook only reports a
    // session once the agent has actually done something, which left a
    // conversation you opened and never used with nothing to come back to.
    // Opt-out: Settings → Agents.
    // A resumed session is already named, by the CLI that made it.
    const resumed = opts.resume ? resumeInvocation(opts.resume) : null;
    const owned =
      resumed || this.settings.pinAgentSessions === false
        ? null
        : ownedSession(command, agent.args);
    // The shared access mode, as this CLI's own launch flag (or variable).
    const access = this.launchAccess(agent, { target: opts.target, unattended: opts.unattended });
    const runCommand = buildRunCommand(
      command,
      [...agent.args, ...(access.extraArgs ?? []), ...(resumed?.args ?? owned?.args ?? [])],
      kind,
    );
    // Per-agent env vars → real environment on the spawned shell (inherited by
    // the agent). Blank keys are dropped; the backend prepends them before its
    // own `UXNAN_*` so those always win.
    const env = [...(agent.env ?? []), ...Object.entries(access.extraEnv ?? {}).map(([key, value]) => ({ key, value }))]
      .map((e) => [e.key.trim(), e.value] as [string, string])
      .filter(([k]) => k.length > 0);
    const name = agent.name.trim() || command;
    // Base tab title = the worktree folder, so the name reverts from the agent
    // back to the shell once the agent exits (the display is agentName ?? title).
    const baseTitle = opts.cwd
      ? (opts.cwd.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? undefined)
      : undefined;
    return terminals.create({
      cwd: opts.cwd,
      title: opts.title ?? baseTitle,
      // A local shell choice means nothing on a host: a remote terminal always
      // gets that machine's own login shell. Recording one anyway would put a
      // `cmd.exe` on a tab whose shell is somebody else's zsh, and the saved
      // layout would carry the fiction into the next session.
      shell: remoteHost ? undefined : shell,
      args: !remoteHost && shell ? shellProfile?.args : undefined,
      runCommand,
      env: env.length ? env : undefined,
      agentName: name,
      agentIcon: agentLogoKey(agent.icon, agent.command),
      agentCommand: agent.command.trim(),
      // Read off the profile's own args, not inferred: absent when the profile
      // pins no model, so the sidebar chip never claims a default it can't see.
      agentModel: modelFromArgs(agent.args) ?? undefined,
      // Stamp the session we just named on the tab, in the same breath as the
      // launch: nothing else has to happen for this tab to be restorable. A hook
      // report later overwrites it with the provider's own view (same id).
      agentSession: resumed && opts.resume
        ? { ...opts.resume, live: true, pending: false }
        : owned
        ? {
            agent: owned.agent,
            id: owned.id,
            live: true,
            // Ours until the provider reports it: nothing has been said to the
            // agent yet, so the conversation doesn't exist on disk and the way
            // back in is to claim the id again rather than resume it.
            pending: true,
            capturedAt: Math.floor(Date.now() / 1000),
          }
        : undefined,
      workspace: opts.workspace,
      target: opts.target,
      origin: opts.origin,
      background: opts.background,
    });
  }

  /** The access mode new agent work starts in on this machine: its bridge's
   *  shared setting, or that setting's default while no bridge is known. */
  get sharedAccessMode(): AccessMode {
    return chatIfAny(undefined)?.sharedAccessMode ?? DEFAULT_ACCESS_MODE;
  }

  /** What a launch of `agent` on `target` carries for the access mode new
   *  agent work starts in — the shared setting of the bridge that owns that
   *  machine (`BridgeSettings.accessMode`; its default while none is known) —
   *  as that CLI's own flag (`agentAccess.ts`). `unattended`: nobody watches
   *  the terminal, so never a mode that waits for a person. Every launch takes
   *  it; a profile whose own args or env pick a mode is left alone. */
  launchAccess(
    agent: Pick<AgentProfile, "command" | "args" | "env">,
    opts: { target?: string; unattended?: boolean } = {},
  ): ReturnType<typeof planLaunchAccess> {
    const shared = chatIfAny(opts.target as TargetId | undefined)?.sharedAccessMode ?? DEFAULT_ACCESS_MODE;
    return planLaunchAccess(agent, opts.unattended ? unattendedMode(shared) : shared);
  }

  /** A launchable agent by what a caller may call it: its profile name, its
   *  command (`claude`, `codex`) or its profile id — case-insensitively. What the
   *  control surface resolves an `agent` argument with. */
  findLaunchableAgent(selector: string): AgentProfile | undefined {
    const wanted = selector.trim().toLowerCase();
    if (!wanted) return undefined;
    return this.launchableAgents.find(
      (a) =>
        a.id === selector.trim() ||
        a.name.trim().toLowerCase() === wanted ||
        a.command.trim().toLowerCase() === wanted,
    );
  }

  /** Whether the dark base applies right now (drives the `.dark` class). */
  prefersDark(): boolean {
    return this.resolveActiveTheme().base === "dark";
  }
}

/** What to quote for when a host is connected but its shell could not be named.
 *
 *  Not a guess dressed as a default: the inventory already asked that machine
 *  what OS it runs, so a Windows host is quoted the way both of its shells
 *  accept (double quotes), and everything else POSIX. If even the inventory is
 *  missing, POSIX — the majority of hosts, and the form whose failure mode is a
 *  visible quoting error rather than a silently truncated argument.
 *
 *  It exists so an unrecognised shell degrades instead of blocking the launch;
 *  most agent arguments need no quoting at all, so this rarely decides anything.
 */
function remoteFallbackShell(hostId: string): ShellKind {
  return hosts.inventories[hostId]?.os === "windows" ? "cmd" : "posix";
}

/** Singleton store shared across the app. */
export const app = new AppStore();
