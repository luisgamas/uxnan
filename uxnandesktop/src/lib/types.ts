// TypeScript mirror of the Rust persisted model (`src-tauri/src/model.rs`).
// Serde emits camelCase, so these fields match the Rust structs one-to-one.
// Keep this file in sync whenever the Rust model changes.

import type { TargetId } from "$lib/target";
import type {
  Theme as CustomTheme,
  TerminalTheme,
  TerminalThemePreset,
  ThemeFonts,
} from "$lib/theme";
// `SavedRun` is the plain-data shape the orchestration engine persists (see
// `$lib/orchestration/run`). `import type` is erased at build time, and `run.ts`
// is self-contained (it never imports this module), so there is no import cycle.
// Re-exported so consumers can import it from `$lib/types` alongside `AppData`.
import type { SavedRun } from "$lib/orchestration/run";
export type { SavedRun } from "$lib/orchestration/run";

export type Theme = "light" | "dark" | "system";

export type AgentStatus = "working" | "blocked" | "waiting" | "done";

/** A configurable terminal/shell profile (mirror of the Rust `TerminalProfile`). */
export interface TerminalProfile {
  id: string;
  name: string;
  /** Executable to launch (e.g. `powershell.exe`, `wsl.exe`, `/bin/bash`). */
  command: string;
  /** Arguments passed to the command (e.g. `["-NoLogo"]`, `["-d", "Ubuntu"]`). */
  args: string[];
}

/** An environment variable attached to an agent (mirror of the Rust `EnvVar`).
 *  Set on the agent's shell at launch and inherited by the agent process. */
export interface EnvVar {
  key: string;
  value: string;
}

/** A registered CLI coding agent (mirror of the Rust `AgentProfile`). Launching
 *  it spawns a terminal running `command` + `args` in a worktree. */
export interface AgentProfile {
  id: string;
  name: string;
  /** Executable to launch (e.g. `claude`, `codex`, `aider`). */
  command: string;
  /** Arguments passed to the command (e.g. `["--model", "opus"]`). */
  args: string[];
  /** Terminal profile (shell) to launch the agent in; null → the configured
   *  default agent shell (`agentShellProfileId`). */
  terminalProfileId?: string | null;
  /** Environment variables set on the agent's shell at launch (inherited by the
   *  agent). `UXNAN_*` hook vars win over a user key of the same name. */
  env?: EnvVar[];
  /** Logo key for the UI (a catalog id, e.g. `claudecode`); null → generic. */
  icon?: string | null;
  /** Whether a worker a coordinator starts with this agent (`worker/start`)
   *  launches in the CLI's reviewed automatic mode (`agentUnattended.ts`).
   *  Absent/null → on. The person's own launches are never affected. */
  workersUnattended?: boolean | null;
}

// --- Quick commands (top-bar launcher) --------------------------------------
// Mirror of the Rust `QuickCommand` model. A flat list persisted in `AppData`;
// each command carries its own scope + binding.

/** Where a quick command applies. */
export type QuickCommandScope = "global" | "project" | "worktree";

/** Where a quick command runs: a fresh integrated terminal tab, or the
 *  currently-focused integrated terminal. */
export type QuickCommandTarget = "newTab" | "active";

/** Whether the command auto-runs (typed + Enter) or is only pre-typed. */
export type QuickCommandRunMode = "execute" | "typeOnly";

/** Working directory a quick command runs in (only for the `newTab` target). */
export type QuickCommandCwd = "activeWorktree" | "projectRoot" | "custom";

/** A user-programmed quick command. `command` may contain `{worktree}` /
 *  `{branch}` / `{repo}` / `{repoName}` / `{path}` tokens, substituted with the
 *  active context at run time. */
export interface QuickCommand {
  id: string;
  name: string;
  command: string;
  description?: string | null;
  /** Builtin glyph key or inline `data:` URL; null → default launcher glyph. */
  icon?: string | null;
  scope: QuickCommandScope;
  /** Bound repo id when `scope === "project"`. */
  projectId?: string | null;
  /** Bound worktree absolute path when `scope === "worktree"`. */
  worktreePath?: string | null;
  runMode: QuickCommandRunMode;
  target: QuickCommandTarget;
  cwd: QuickCommandCwd;
  /** Fixed working directory when `cwd === "custom"`. */
  customCwd?: string | null;
  /** Terminal profile (shell) to run in; null → the default terminal shell. */
  shellProfileId?: string | null;
  /** Ask the user to confirm before running. */
  confirm: boolean;
}

// --- AI-provider usage (Settings → Providers) --------------------------------
// The bridge reads it (`agent/usageStats`, `usage/summary`); these are the
// shared contract's types, re-exported under the names the app uses.

export type {
  AccountType,
  CreditBalance,
  ProviderUsage,
  ResetCreditEntry,
  ResetCredits,
  UsageAgentSource,
  UsageBucket,
  UsageDay,
  UsageProvider,
  UsageSource,
  UsageSpend,
  UsageStatus,
  UsageSummary,
  UsageWindow,
} from "$shared/models/usage";
import type { UsageProvider } from "$shared/models/usage";

/** What of a provider surfaces in the bottom status-bar popover. `windows` are
 *  the window ids to show; the primary %-bar is opted-in by default when a
 *  provider first activates (see `defaultStatusBarPick`). The plan, each
 *  window's reset, the money and the resets a provider reports are always
 *  shown with it. */
export interface UsageStatusBarPick {
  show: boolean;
  windows: string[];
}

/** A provider the user activated in Settings → Providers. Only activated
 *  providers are ever polled — inactive ones cost nothing. */
export interface UsageProviderConfig {
  provider: UsageProvider;
  /** Per-provider refresh override in minutes; null/absent = the global value. */
  refreshMinutes?: number | null;
  statusBar: UsageStatusBarPick;
}

// --- "Open with" external editors (mirror of Rust `editors.rs` / model) ------

/** A user-configured external editor (mirror of Rust `ExternalEditor`). Launched
 *  as `command` + `args` + the target path. */
export interface ExternalEditor {
  id: string;
  name: string;
  /** Executable to launch (a PATH command or an absolute path). */
  command: string;
  /** Extra arguments inserted before the target path. */
  args: string[];
  /** Menu icon: a builtin-glyph key or an inline `data:` URL (absent → favicon). */
  icon?: string | null;
}

/** "Open with" configuration (mirror of Rust `OpenWithSettings`). */
export interface OpenWithSettings {
  /** Editors the user added by hand (shown alongside the detected ones). */
  customEditors: ExternalEditor[];
  /** Auto-detected editor ids the user hid from the menus (self-healing). */
  hiddenDetected: string[];
  /** Per-detected-editor icon overrides, keyed by the detected editor id
   *  (builtin-glyph key or inline `data:` URL). Absent → the auto-fetched favicon. */
  detectedIcons?: Record<string, string>;
}

/** An auto-detected installed editor/IDE (mirror of Rust `DetectedEditor`). The
 *  `command` is a PATH CLI name, an absolute `.exe` path, or `open` (macOS, with
 *  the app in `args`); the target path is appended after `args` at launch. */
export interface DetectedEditor {
  id: string;
  name: string;
  command: string;
  args: string[];
}

/** The platform's native plain-text editor (mirror of Rust `NativeEditor`). */
export interface NativeEditor {
  name: string;
  command: string;
  args: string[];
}

/** A surface of the right dock (`state/dock.svelte.ts`). */
export type DockSurface = "files" | "git" | "source" | "browser";

/** The two views of the dock's Git surface. */
export type DockGitView = "changes" | "history";

/** What the dock remembers for one workspace (mirrors `model::DockWorkspace`). */
export interface DockWorkspace {
  open: boolean;
  /** The surface chosen there; null until one is (the dock opens on its chooser). */
  surface: DockSurface | null;
  gitView: DockGitView;
  /** Epoch ms of the last change; the oldest entries are dropped past a cap. */
  touched: number;
}

export interface AppSettings {
  theme: Theme;
  leftSidebarWidth: number;
  /** Width of the right dock while it shows Files, Git or Source (the browser
   *  keeps its own, `browserPanelWidth`, since a page wants more room). */
  rightSidebarWidth: number;
  leftSidebarOpen: boolean;
  /** The right dock's memory, per workspace key (a worktree folder; `""` is the
   *  Global space). A workspace with no entry starts with the dock closed. */
  dock?: { workspaces: Record<string, DockWorkspace> };
  /** Configurable terminal/shell profiles (seeded with platform defaults). */
  terminalProfiles: TerminalProfile[];
  /** Id of the profile used for new terminals unless one is picked explicitly. */
  defaultProfileId: string | null;
  /** Lines of retained (scrollable) output each terminal keeps; unset → the
   *  default (see `clampScrollback`). Higher keeps more history, uses more memory. */
  terminalScrollback?: number;
  /** Registered CLI coding agents, launchable into any worktree. */
  agentProfiles: AgentProfile[];
  /** Agent auto-launched when a worktree is created; null = off (default). */
  defaultAgentId?: string | null;
  /** Terminal profile agents launch in when they don't pin their own. null
   *  resolves to a smart default: Command Prompt on Windows, else the default
   *  terminal profile. */
  agentShellProfileId?: string | null;
  /** Notify when an agent goes idle while you're in another space. Default on. */
  agentNotifications?: boolean;
  /** Name each agent session at launch for the CLIs that accept a caller-chosen
   *  id, so a tab is resumable from the moment the agent starts rather than only
   *  once a hook has reported one (see `agentSessionId.ts`). Default on. */
  pinAgentSessions?: boolean;
  /** Auto-install the ADE-managed Claude Code hooks block on startup. Set false
   *  when the user uninstalls so it isn't re-added next launch. Default on. */
  autoInstallHooks?: boolean;
  /** UI language: "system" (follow the device) or a locale code ("en", "es"). */
  language: string;
  /** Custom keyboard-shortcut overrides, keyed by action id → chord string
   *  (e.g. `closeCenter` → `Ctrl+W`). Missing = default binding; "" = disabled. */
  keybindings?: Record<string, string>;
  /** Per-action override for which side wins a chord while a terminal is focused:
   *  `"app"` (uxnan wins) or `"terminal"` (send it to the TUI/agent). Missing =
   *  the action's default (`DEFAULT_TERMINAL_POLICY`). */
  terminalKeyPolicy?: Record<string, "app" | "terminal">;
  /** Leader chord (tmux-style). When set, pressing it in a focused terminal routes
   *  the *next* shortcut to uxnan whatever its policy. "" / missing = off. */
  leaderKey?: string;
  /** Active theme id: a built-in ("system"/"light"/"dark"/…) or a custom id. */
  activeThemeId?: string;
  /** User-created themes (exportable / importable). */
  customThemes?: CustomTheme[];
  /** Global font override (applied on top of the active theme's fonts). */
  fonts?: ThemeFonts;
  /** Global terminal typography override (wins over each terminal theme's fonts). */
  terminalFonts?: TerminalTheme;
  /** Saved terminal themes (the per-terminal override layer; import/exportable). */
  terminalThemes?: TerminalThemePreset[];
  /** How the active terminal theme is chosen: one for both schemes, or a
   *  separate one per light/dark app theme. */
  terminalThemeMode?: "single" | "scheme";
  /** Active terminal theme id in "single" mode ("inherit" = no override). */
  activeTerminalThemeId?: string;
  /** Terminal theme when the app theme is light ("scheme" mode; "inherit" ok). */
  terminalThemeLightId?: string;
  /** Terminal theme when the app theme is dark ("scheme" mode; "inherit" ok). */
  terminalThemeDarkId?: string;
  /** AI commit-message generation (opt-in; configured in Settings → AI commit). */
  aiCommit?: AiCommitSettings;
  /** In-app auto-updater (Settings → Updates). */
  updater?: UpdaterSettings;
  /** Integrated developer browser (Settings → Browser). */
  browser?: BrowserSettings;
  /** Width (px) of the integrated browser panel (the right-side "4th panel"). */
  browserPanelWidth?: number;
  /** Sprite-animated companions that mirror agent state (Settings → Pets, and
   *  the sidebar profile menu's toggle). Absent or disabled = nothing renders. */
  pets?: PetSettings;
  /** AI providers whose usage stats the user activated (Settings → Providers).
   *  Only these are polled. Empty/absent = the feature is idle. */
  usageProviders?: UsageProviderConfig[];
  /** How often (minutes) activated providers refresh; a provider may override
   *  it. 0 = manual only. Default 5. */
  usageRefreshMinutes?: number;
  /** Show the usage indicator + popover in the bottom status bar. Default true
   *  once at least one provider is activated. */
  usageStatusBarEnabled?: boolean;
  /** Sort mode for the project cards in the left sidebar. "manual" follows the
   *  persisted repo order (`repoReorder`); the rest are computed client-side. */
  projectSort?: SortMode;
  /** Sort mode for the worktree rows within each project (same enum). "manual"
   *  follows each repo's `worktreeOrder`. */
  worktreeSort?: SortMode;
  /** Last-active timestamps (epoch ms) keyed by workspace path, stamped when a
   *  workspace is opened. Feeds the "recent" sort mode; self-heals (stale paths
   *  are ignored). */
  workspaceLastActive?: Record<string, number>;
  /** Pinned projects (repo ids) — shown first regardless of sort. Self-healing. */
  pinnedProjects?: string[];
  /** Pinned worktrees (paths) — shown first within their project. Self-healing. */
  pinnedWorktrees?: string[];
  /** Worktrees (paths) the user hid from the left panel — a **view state, not a
   *  verdict**: they stay on disk and in the palette, and whether a hidden one is
   *  drawn *right now* (selected, an agent at work, ready to close…) is derived
   *  from live facts (`sidebar-visibility.ts`), never written back. Self-healing:
   *  pruned when a worktree is removed, ignored when its path is gone. */
  hiddenWorktrees?: string[];
  /** Worktrees (paths) the panel has *taken in*, so it never sets them aside as
   *  "created outside Uxnan": the ones already there when a project was first
   *  listed (this feature arriving, or the project being added) and any the user
   *  later showed, pinned or "stopped hiding". Worktrees Uxnan made need no entry
   *  — the engine records those itself (`WorktreeEntry.createdByUxnan`). A user
   *  decision like `hiddenWorktrees`; self-healing, pruned with it. */
  knownWorktrees?: string[];
  /** Projects (repo ids) whose existing worktrees were taken in once (see
   *  `knownWorktrees`); a worktree that appears afterwards is new. */
  worktreeBaselineProjects?: string[];
  /** Draw the hidden worktrees (dimmed) instead of holding them back. */
  sidebarShowHidden?: boolean;
  /** Free-text note per worktree path — *why this space exists*. Seeded from the
   *  name typed when it was created, which survives here in full: the branch only
   *  keeps a slug of it, truncated and accent-folded. Read in the row's hover
   *  card, so a branch you opened three weeks ago can still explain itself.
   *  Self-healing (a note for a path that is gone is ignored). */
  worktreeNotes?: Record<string, string>;
  /** How the left sidebar groups its rows: the project→worktree tree, lanes by agent attention, or lanes by review state
   *  worktree flattened into lanes by agent attention. */
  sidebarGroupBy?: SidebarGroupBy;
  /** Attention lanes (class 1–4) the user collapsed in the "group by status"
   *  view; persisted so the collapse survives a restart. */
  sidebarCollapsedLanes?: number[];
  /** Review lanes the user collapsed in the "group by review" view. */
  sidebarCollapsedReviewLanes?: string[];
  /** Projects (repo ids) the user left **expanded** in the tree view. Stored as
   *  the expanded set (not the collapsed one) so a freshly added project keeps
   *  the compact default, while the panel you built up comes back as you left
   *  it instead of collapsing itself on every launch. Self-healing. */
  sidebarExpandedProjects?: string[];
  /** Workspaces (paths) whose agent list the user collapsed. Stored as the
   *  collapsed set because the agent list defaults to open. Self-healing. */
  sidebarCollapsedAgentSpaces?: string[];
  /** Source providers (the per-project source view + the dock's source
   *  surface), one set for every provider. */
  sourceControl?: SourceControlSettings;
  /** "Open with" external editors/IDEs (custom list + hidden auto-detected). */
  openWith?: OpenWithSettings;
  /** Left-sidebar footer profile card (avatar, name, description); clicking it
   *  opens the Settings sections. All fields optional. */
  profile?: SidebarProfile;
  /** Local resource observability (backend-popover summary + Settings →
   *  Resources). Absent = the defaults (enabled, no background sweep). */
  resources?: ResourceSettings;
  /** Resource mode: the explicit efficiency/degradation profile plus
   *  per-capability overrides. Absent = `balanced` (the pre-mode behavior).
   *  Validated and resolved by `$lib/resources/policy`. */
  resourceMode?: ResourceModeSettings;
  /** Connection to the Uxnan bridge (Settings → Bridge). Absent = `off`: the
   *  app is the standalone ADE, with no socket, file read, timer or process. */
  bridge?: BridgeSettings;
  /** The welcome tour's version the user has been through (finished or
   *  skipped); absent shows it on the next start (`state/welcome.svelte.ts`). */
  welcomeSeen?: number | null;
  /** Where new worktrees are created. Absent = the managed root
   *  (`<home>/uxnan/worktrees/<repo>/<branch>`). Only affects worktrees created
   *  from now on: the ones already on disk are read from git and keep working
   *  wherever they live. */
  worktrees?: WorktreeSettings;
  /** The control surface: capability groups switched off (by their stable name:
   *  `read`, `ui`, `create`, `converse`, `orchestrate`). Absent = all on.
   *  `closeFinishedWorkers`: close a coordinator's worker terminal a minute
   *  after its task completed (Settings → Browser → Agent tools; default off). */
  control?: {
    disabledGroups: string[];
    terminalReadDisabledProjects?: string[];
    closeFinishedWorkers?: boolean;
  };
}

/** The git identity commits are authored with (mirror of the Rust
 *  `GitIdentity`), read from the global/system config — not from any open
 *  repository, which can override it for itself. Every field is optional: an
 *  unset identity is a real state, and it is what makes `git commit` fail. */
export interface GitIdentity {
  name?: string | null;
  email?: string | null;
  /** `init.defaultBranch` — what `git init` names the first branch. */
  defaultBranch?: string | null;
  /** The `git --version` number. Absent = git is not on PATH. */
  version?: string | null;
}

/** Why a worktree is offered for cleanup — or refused (mirror of the Rust
 *  `CleanupReason`). The backend classifies; the frontend words it. */
export type WorktreeCleanupReason =
  | "repoGone"
  | "notAWorktree"
  | "merged"
  | "branchGone"
  | "projectRemoved"
  | "cloneFullyPushed"
  | "uncommittedChanges"
  | "unpushedCommits"
  | "hasStashes"
  | "noRemote"
  | "hasWorktrees"
  | "inUse";

/** Which bucket a cleanup candidate belongs to (mirror of `CleanupKind`).
 *  `blocked` is listed but never removable — it exists so "why isn't this
 *  offered?" is answered on screen instead of by its absence. */
export type WorktreeCleanupKind =
  | "orphaned"
  | "finished"
  | "unregistered"
  | "clone"
  | "blocked";

/** A project still carrying git bookkeeping for worktrees that are gone
 *  (mirror of the Rust `StaleWorktrees`). Pruning it removes records, never
 *  files — the directories it forgets are already missing. */
export interface StaleWorktrees {
  repoId: string;
  name: string;
  /** Paths git still lists that are not on disk. */
  paths: string[];
}

/** Which of the two things a cleanup candidate is (mirror of `CleanupScope`).
 *  Stated by the backend, not inferred here: a blocked row can be either, and
 *  guessing from the reason breaks as soon as both kinds share one. */
export type WorktreeCleanupScope = "worktree" | "clone";

/** One worktree the cleanup screen can show (mirror of `CleanupCandidate`).
 *  Only ever a folder inside a managed root. */
export interface WorktreeCleanupCandidate {
  path: string;
  /** The group folder — the repository's name, for display. */
  group: string;
  /** The worktree's own folder name. */
  name: string;
  branch?: string | null;
  scope: WorktreeCleanupScope;
  kind: WorktreeCleanupKind;
  reason: WorktreeCleanupReason;
  /** The count the reason needs: dirty files, unpushed commits, or worktrees
   *  still out — whichever the reason is about. */
  changedFiles?: number | null;
  repoPath?: string | null;
}

/** What a cleanup run did (mirror of `CleanupOutcome`). A refusal is reported
 *  rather than silently skipped: a cleanup that quietly does less than it said
 *  is worse than one that explains itself. */
export interface WorktreeCleanupOutcome {
  removed: string[];
  refused: { path: string; reason: string }[];
}

/** Which layout a new worktree uses (mirror of the Rust `WorktreeLocationMode`).
 *  - `managed`: `<home>/uxnan/worktrees/<repo>/<branch>` — the default;
 *  - `sibling`: `<parent>/<repo>--<branch>`, what the app did before;
 *  - `custom`: the managed layout under a root the user names. */
export type WorktreeLocationMode = "managed" | "sibling" | "custom";

/** Worktree placement settings (mirror of the Rust `WorktreeSettings`). */
export interface WorktreeSettings {
  location?: WorktreeLocationMode;
  /** Root for `custom`; ignored by the other modes. */
  root?: string | null;
  /** The user waved away the status-bar nudge about the managed folder filling
   *  up. Set once and kept — a reminder that returns after being dismissed is
   *  nagging, and the cleanup section is always there to open deliberately. */
  cleanupNoticeDismissed?: boolean;
}

/** Resource-mode settings (mirror of the Rust `ResourceModeSettings`). Every
 *  field is optional so a partially-written blob still reads cleanly; the
 *  policy engine (`$lib/resources/policy`) normalizes whatever is here —
 *  unknown profiles fall back to `balanced`, invalid overrides to inherit. */
export interface ResourceModeSettings {
  /** `"efficient" | "balanced" | "performance"` (validated on read). */
  profile?: string;
  /** Per-capability overrides; `null`/absent = inherit from the preset. */
  overrides?: Record<string, unknown>;
  /** Feature flag for workspace auto-sleep. Off by default; the profile's
   *  auto-sleep capability only applies while this is on. */
  autoSleep?: boolean;
  schemaVersion?: number;
  /** The resolved agent budget, **mirrored** for the processes that cannot ask
   *  the policy engine: the headless automations runner is its own process and
   *  runs with the app closed, and the budget itself is enforced in Rust
   *  (`budget.rs`) for every process at once. Written by `resourceMode` (never
   *  by hand, never read back as an input) — see
   *  `$lib/state/resourceMode.svelte`. */
  resolvedBudget?: ResolvedBudget;
}

/** What the policy engine resolved for the global agent budget. */
export interface ResolvedBudget {
  /** Agent subprocesses allowed at once, across every process. */
  concurrency: number;
  /** Free memory (MiB) required before another agent starts; `0` = no check. */
  minFreeMemoryMb: number;
  /** Advisory ceiling (MiB) on one agent's whole process tree; `0` = observe
   *  only. */
  maxAgentMemoryMb: number;
}

/** Local resource observability settings (mirror of the Rust `ResourceSettings`).
 *  The collector samples only while a surface consumes it; the opt-in orphan
 *  sweep is the one background mode. */
export interface ResourceSettings {
  /** Master switch for the feature's surfaces + data. Default true (a parked
   *  collector costs nothing). */
  enabled?: boolean;
  /** Background sweep that notices orphaned processes with no UI open.
   *  Default false — the only mode that costs anything unasked. */
  orphanSweep?: boolean;
  /** Sweep interval in seconds; the backend clamps it to 15–30. */
  orphanSweepSeconds?: number;
}

/** The configurable identity card in the left sidebar's footer: an avatar, a
 *  name and a short line under it. Clicking the card reveals the Settings and
 *  GitHub sections (moved out of the quick-actions row). */
export interface SidebarProfile {
  /** Display name (blank/absent → the default label). */
  name?: string;
  /** Avatar icon value — the **same shape as `RepoData.icon`** (a `builtin:<name>`
   *  key or an image data URL), so it reuses the shared IconPicker/EntityIcon.
   *  null/absent = the default user glyph. */
  icon?: string | null;
  /** A short line shown under the name (role, tagline, status…). */
  description?: string;
}

/** Source provider preferences (mirror of Rust `SourceControlSettings`). No
 *  token is ever stored here — the provider's CLI owns it. */
export interface SourceControlSettings {
  /** Offer the dock's source surface (per-worktree change request / CI).
   *  Default true. */
  rightPanelTab?: boolean;
  /** Show the provider readout (quota, unread count) in the status bar.
   *  Default true. */
  statusBarEnabled?: boolean;
  /** How often (seconds) the active worktree's change-request/CI context
   *  refreshes while the window is focused. 0 = manual only. Default 45. */
  pollSeconds?: number;
  /** Poll the notifications count for the status-bar badge. Default false. */
  notificationsEnabled?: boolean;
  /** Ask for confirmation before creating or merging a change request (both
   *  surfaces). Default true. */
  confirmPr?: boolean;
  /** Agent id used to draft change-request bodies from a diff (same catalog
   *  as AI commit). Undefined = the AI button is hidden. */
  aiAgentId?: string;
  /** Model for the AI-authoring agent (undefined = the CLI's default). */
  aiModel?: string;
  /** Master switch for AI description drafting (mirrors `AiCommitSettings.enabled`).
   *  Default false — nothing ever runs unasked. */
  aiEnabled?: boolean;
  /** Language for the drafted body: `auto`, or a language name stated verbatim in
   *  the prompt (e.g. `English`). Default `auto`. */
  aiLanguage?: string;
  /** Extra free-form instructions appended to the description prompt. */
  aiInstructions?: string;
  /** What "Fix with agent" does with its prompt: send it, starting the
   *  workspace's default agent when no chat runs (`start`, the default), or
   *  only type it into a new chat for the person to send (`prepare`). */
  fixWithAgent?: FixWithAgent;
}

/** Left-sidebar grouping mode. Three questions, three views:
 *  - `none`   — "what belongs to what": the project → worktree tree (default).
 *  - `status` — "who needs me right now": every worktree flattened into lanes by
 *    agent attention (needs-you · done · working · idle · ready to close).
 *  - `review` — "how far along is this": lanes by pull-request state (failing ·
 *    in review · in progress · merged · closed). The question you start asking
 *    once there are a dozen workspaces, since a branch waiting on a reviewer
 *    needs nothing from you but is not finished either.
 *  Empty lanes are omitted in both grouped views. */
export type SidebarGroupBy = "none" | "status" | "review";

/** How the left-sidebar project cards / worktree rows are ordered.
 *  - `manual`   — the user's own drag-and-drop arrangement (persisted).
 *  - `name-asc` / `name-desc` — alphabetical by display name / branch.
 *  - `recent`   — most-recently-opened first (via `workspaceLastActive`).
 *  - `attention`— agents that need you first (blocked/waiting → done → working →
 *    idle), then most-recent within each class. */
export type SortMode =
  | "manual"
  | "name-asc"
  | "name-desc"
  | "recent"
  | "attention";

/** Where a link opens when the integrated browser is enabled (mirror of Rust
 *  `BrowserLinkPolicy`). `internal` uses the in-app tab; `external` hands off to
 *  the OS browser; `ask` prompts per link. */
export type BrowserLinkPolicy = "internal" | "external" | "ask";

/** Where the browser's address bar sends what is not an address (mirror of
 *  Rust `SearchEngine`; the URL templates live in `browserAddress.ts`). */
export type SearchEngine = "google" | "duckduckgo" | "bing" | "brave" | "custom";

/** What "Fix with agent" does with its prompt (mirror of Rust `FixWithAgent`). */
export type FixWithAgent = "start" | "prepare";

/** What the browser toolbar's ✕ does (mirror of Rust `BrowserCloseAction`):
 *  clear the page, go back to the home page, or close the browser and its dock. */
export type BrowserCloseAction = "blank" | "home" | "dock";

/** Integrated developer-browser preferences (mirror of Rust `BrowserSettings`). */
export interface BrowserSettings {
  /** Master switch. Off → every link goes to the OS browser, no agent shim. */
  enabled: boolean;
  /** Where links open by default. Default `internal`. */
  linkPolicy: BrowserLinkPolicy;
  /** Let agents open URLs in the integrated browser (inject a `BROWSER` shim). */
  allowAgents: boolean;
  /** Make URLs printed in the terminal clickable (routed through `linkPolicy`). */
  terminalLinks: boolean;
  /** Page opened when a fresh browser tab has no target URL. Empty = blank. */
  homepage: string;
  /** Where the address bar sends what is not an address. Default `google`. */
  searchEngine: SearchEngine;
  /** Custom search URL with `%s` for the query (`searchEngine: "custom"`). */
  searchUrl: string;
  /** What the toolbar's ✕ does. Default `blank`. */
  closeAction: BrowserCloseAction;
  /** Let agents read and act on pages of sites outside this machine. Off (the
   *  default): the page tools work only on local pages; on: each site still
   *  needs the person's approval once, and high-risk actions every time. */
  agentExternalSites: boolean;
  /** Expose the browser-control MCP server to the agents the ADE launches, so
   *  they discover the `browser_*` tools automatically. The server is registered
   *  **per launch** (flags/env on the process uxnan spawns), never in a config
   *  file the user keeps. Default on. */
  mcpEnabled: boolean;
  /** Frictionless agent setup. When on (default), app-launched Codex sessions
   *  skip its workspace/folder-trust prompt via a per-folder `trust_level` seed.
   *  Default on. */
  frictionFree: boolean;
  /** Agent ids (`claude`/`codex`/`opencode`) to skip when registering the MCP
   *  server at launch. Empty = all supported agents. */
  mcpDisabledAgents: string[];
}

/** How a CLI is pointed at the MCP server for one launch (mirror of Rust
 *  `mcpinject::LaunchVia`): extra `args` on the command uxnan types, or extra
 *  `env` on the terminal it spawns. */
export type McpLaunchVia = "args" | "env";

/** One agent the ADE registers the browser MCP server with, per launch (mirror of
 *  Rust `mcpinject::AgentInfo`). */
export interface McpAgentInfo {
  id: string;
  label: string;
  /** Executable names this agent is recognized by (basename, no extension). */
  commands: string[];
  /** Which per-launch mechanism carries the registration. */
  via: McpLaunchVia;
  /** What this launch adds — the flag or the environment variable — shown under
   *  the agent's name in Settings → Browser, where the hooks list shows the
   *  config file it writes. This list writes no config file. */
  mechanism: string;
  /** Arguments to append to this launch's command line. Empty for `env` agents
   *  and while the hook server isn't listening yet. */
  args: string[];
  /** Arguments this CLI needs for any of uxnan's per-launch wiring (hooks, the
   *  MCP server) to reach it — appended on every launch, whatever the agent-tools
   *  switch says. OpenCode 2's `--standalone` (Rust `mcpinject::required_args`). */
  requiredArgs: string[];
  /** Flags by which a command line has already made that choice itself; a line
   *  carrying one gets no `requiredArgs`. */
  requiredArgsChosenBy: string[];
}

/** Runtime MCP coordinates: the live endpoint + token for the Settings snippet,
 *  and the per-launch agent catalog the launch path appends from (mirror of Rust
 *  `McpInfo`). */
export interface McpInfo {
  /** Live `/mcp` endpoint, or null until the hook server is listening. */
  endpoint: string | null;
  /** Env var the launch registration reads the token from (`UXNAN_MCP_TOKEN`). */
  tokenEnv: string;
  /** MCP server name agents register us under (`uxnan-browser`). */
  serverName: string;
  /** How an outside agent's one-time config runs `uxnan-cli` (`uxnan-cli mcp`):
   *  the shim's absolute path, else the bundled binary's; null → the bare name. */
  cli: string | null;
  /** Supported-agent catalog. */
  agents: McpAgentInfo[];
}

/** Release channel the updater follows (mirror of Rust `UpdateChannel`). Mapped
 *  to GitHub's `prerelease` flag, not the tag: a normal Release → `stable`; a
 *  Release marked pre-release → `nightly` (earlier, less-stable builds).
 *  `stable` is the default; `nightly` is opt-in for testers. */
export type UpdateChannel = "stable" | "nightly";

/** How a downloaded update is applied (mirror of Rust `InstallPolicy`).
 *  `ask` never installs unasked; `whenIdle` auto-installs once no agent is
 *  working; `manual` only when the user triggers it. */
export type InstallPolicy = "ask" | "whenIdle" | "manual";

/** Auto-updater preferences (mirror of Rust `UpdaterSettings`). Checking for a
 *  newer version is always available; these govern the channel and how/when an
 *  update is downloaded and applied. */
export interface UpdaterSettings {
  /** Check for updates automatically (on launch + periodically). Default on. */
  autoCheck: boolean;
  /** Release channel to follow. Default `stable`. */
  channel: UpdateChannel;
  /** Download a found update in the background without asking. Default on. */
  autoDownload: boolean;
  /** How a downloaded update is applied. Default `ask`. */
  installPolicy: InstallPolicy;
}

/** Metadata about an available update (mirror of Rust `UpdateInfo`). */
export interface UpdateInfo {
  /** The new version offered by the manifest. */
  version: string;
  /** The version currently running. */
  currentVersion: string;
  /** Release notes, if the manifest provided any. */
  notes: string | null;
  /** Publish date (RFC 3339 string), if provided. */
  date: string | null;
}

/** Payload of the `updater:download-progress` event. */
export interface UpdateDownloadProgress {
  /** Bytes downloaded so far. */
  downloaded: number;
  /** Total bytes, when the server reported a content length. */
  contentLength: number | null;
}

/** Config for the optional AI commit-message generator (mirror of Rust
 *  `AiCommitSettings`). The user picks a known agent + a model; the backend
 *  resolves the CLI and runs it one-shot with the staged diff. */
export interface AiCommitSettings {
  /** Master switch (off by default — the Generate button stays hidden). */
  enabled: boolean;
  /** Selected agent id: `claude`/`codex`/`opencode`/`pi`/`agy`/`grok`, or empty. */
  agentId: string;
  /** Selected model id (as the CLI expects it), or empty to use the CLI default. */
  model: string;
  /** Preferred message language: `auto` or a language name (e.g. `English`). */
  language: string;
  /** Ask for a Conventional Commits subject line. */
  conventional: boolean;
  /** Also generate an extended body (vs. subject only). */
  includeBody: boolean;
  /** Extra free-form instructions appended to the prompt. */
  instructions: string;
}

/** A model offered by an agent (mirror of Rust `AgentModel`). `id` is what the
 *  CLI's model flag expects verbatim; `displayName` is for the picker. */
export interface AgentModel {
  id: string;
  displayName: string;
}

export interface WorktreeData {
  id: string;
  repoId: string;
  name: string;
  branch: string;
  path: string;
  createdByAde: boolean;
  createdAt: number;
  lastActivity: number;
  agentId: string | null;
  /** Machine this worktree lives on — always its parent repo's target (a
   *  worktree is a checkout of that repo). Absent in state written before
   *  targets existed, which is local by definition. */
  target?: TargetId;
}

/** Where a registered host record came from (mirror of Rust `SshHostSource`). */
export type SshHostSource = "manual" | "sshConfig";

/** A registered remote machine (mirror of Rust `SshHost`).
 *
 *  Holds **no secret**: alias, address, user and a *reference* to an identity
 *  file. Keys and passwords come from the agent the host's configuration names,
 *  from disk, or from what the person typed — held in memory for the app's
 *  session, never written. */
export interface SshHost {
  /** Stable id, and the only thing a project stores. Never the hostname. */
  id: string;
  label: string;
  /** The `~/.ssh/config` alias this came from, when it did. */
  configHost?: string | null;
  hostname: string;
  port: number;
  user: string;
  /** Paths to private keys, as OpenSSH reported them. Paths, not keys. */
  identityFiles?: string[];
  identityAgent?: string | null;
  identitiesOnly?: boolean;
  /** Lets git *on the host* use the keys held by the agent *here*, without a
   *  private key ever leaving this machine. */
  forwardAgent?: boolean;
  proxyCommand?: string | null;
  proxyJump?: string | null;
  source?: SshHostSource;
  /** Set after a connection that needed a passphrase or password, so startup can
   *  reconnect the silent hosts and leave the rest until the user is present. */
  needsPrompt?: boolean;
  /** What carries the connection (mirror of Rust `SshCarrier`): the
   *  configuration decides, or it is pinned to one. Absent = `auto`. */
  carrier?: SshCarrier;
}

export type SshCarrier = "auto" | "builtin" | "system";

/** Why the system `ssh` carries a host (mirror of Rust `ssh::system::SystemNeed`):
 *  what in its configuration only OpenSSH itself can do, or the person's choice. */
export interface SystemSshNeed {
  code:
    | "kerberos"
    | "smartcard"
    | "securityKeyProvider"
    | "hostbased"
    | "fdpass"
    | "knownHostsCommand"
    | "securityKey"
    | "chosen";
  /** The key file, for `securityKey`. */
  file?: string | null;
}

/** What would carry a host if it connected now (Rust `SshCarrierView`). */
export interface SshCarrierView {
  carrier: SshCarrier;
  /** Why the system `ssh` would; `null` is the built-in client. */
  system: SystemSshNeed | null;
}

/** What the form (or an imported alias) sends. Never an id — those are minted
 *  by the backend, so the UI cannot overwrite a record by guessing one. */
export interface SshHostDraft {
  label: string;
  configHost?: string | null;
  hostname: string;
  port: number;
  user: string;
  identityFiles?: string[];
  identityAgent?: string | null;
  identitiesOnly?: boolean;
  forwardAgent?: boolean;
  proxyCommand?: string | null;
  proxyJump?: string | null;
  source?: SshHostSource;
}

/** The result of registering a host. */
export interface SshHostAdded {
  host: SshHost;
  /** This machine had been removed and its id was reused — so projects that
   *  looked lost are live again. Worth telling the user rather than letting
   *  them reappear unannounced. */
  recovered: boolean;
  /** An already-registered machine was updated instead of a new one added. */
  updatedExisting: boolean;
}

/** A worktree's branch and row counts (mirror of Rust `git::RepoStatus`), from
 *  whichever machine it is on. `isRepo: false` means *not a repository* and
 *  must never be rendered as "clean". */
export interface RepoStatus extends WorktreeStatus {
  branch: string | null;
  isRepo: boolean;
}

/** Everything the Changes tab reads about a worktree, in one answer (mirror of
 *  Rust `git::Review`). The pieces are the shapes the panel already renders;
 *  `isRepo: false` carries the same meaning as in `RepoStatus`. */
export interface GitReview extends WorktreeStatus {
  files: FileChange[];
  numstat: FileNumstat[];
  /** The worktree's HEAD, so History knows when it has to reload. Absent in a
   *  repository with no commits yet. */
  head: string | null;
  isRepo: boolean;
}

/** Which shell a host's `sshd` starts (mirror of Rust `ssh::shellkind::ShellKind`). */
export type RemoteShellKind = "posix" | "cmd" | "powershell" | "unknown";

/** One directory listing from a host (mirror of Rust `RemoteListing`).
 *
 *  A `DirListing` plus `truncated`: the host answers in the local browser's own
 *  shape — paths spelled as *that* machine spells them — so one component browses
 *  either machine and a remote folder looks like a folder. */
export interface SshRemoteListing extends DirListing {
  /** The listing was cut. Say so: a picker quietly showing part of a folder is
   *  one that cannot find what you want and will not admit why. */
  truncated: boolean;
}

/** Payload of `ssh:session-ended` (mirror of Rust `SshSessionEnded`).
 *
 *  It reports *that* a connection ended, not what is live now — the receiver
 *  re-reads the live set, so the two can never disagree about it. */
export interface SshSessionEnded {
  hostId: string;
  /** Which incarnation ended, so an event for a connection that has already
   *  been replaced can be told apart from one about the current session. */
  generation: number;
}

/** One live session on a host (mirror of Rust `SshHostSession`). */
export interface SshHostSession {
  hostId: string;
  /** Which incarnation of the connection this is. It travels back with every
   *  mutation the app prepares, so a save prepared against one connection cannot
   *  execute against its replacement. */
  generation: number;
  /** The link's latency as the host engine's heartbeat last measured it. */
  latencyMs?: number | null;
  /** Why the system `ssh` carries this session, when it does. */
  systemSsh?: SystemSshNeed | null;
}

/** A host's connection, step by step (mirror of Rust `ssh::doctor::HostDoctor`):
 *  facts, which the host page words. */
export interface HostDoctor {
  /** Each bastion's label, then the host's. */
  hops: string[];
  proxyCommand: boolean;
  routeError: string | null;
  reachMs: number | null;
  reachError: string | null;
  keySettled: boolean;
  connected: boolean;
  shell: string | null;
  engine: { version: string; protocol: number; os: string; arch: string } | null;
  engineError: string | null;
  roundTripMs: number | null;
  forwardAgent: boolean;
}

/** A bridge installed on a host (mirror of `uxnan_host_protocol::BridgeInstall`). */
export interface HostBridgeInstall {
  /** `own`: the user installed it themselves; `managed`: Uxnan did. */
  kind: "own" | "managed";
  version: string;
  cli: string;
}

/** A host's own bridge as its engine sees it (`BridgeState`). */
export interface HostBridgeState {
  node: string | null;
  npm: string | null;
  install: HostBridgeInstall | null;
  running: number | null;
  supervised: boolean;
  supervise: boolean;
  lastError: string | null;
  /** Its configuration opens the LAN listener. */
  lan: boolean;
}

/** How an install on a host ended (`BridgeInstalled`). */
export interface HostBridgeInstalled {
  ok: boolean;
  version: string | null;
  tail: string[];
}

/** One terminal a host's engine holds (mirror of Rust `HostSession`). */
export interface HostSession {
  session: number;
  label: string;
  cwd: string;
  alive: boolean;
  /** An age, never a timestamp: the two machines' clocks do not agree. */
  startedAgoMs: number;
  /** The tab of this window that shows it, if one does. */
  tab: string | null;
}

/** What a host reported about itself (mirror of Rust `HostInventory`). */
export interface SshHostInventory {
  os: string;
  home: string;
  git: string;
  /** A terminal multiplexer, if one is there — what decides whether a session
   *  can outlive a disconnection. Empty when there is none. */
  multiplexer: string;
  /** Agent CLI id → version. Absent means "not installed here". */
  agents: Record<string, string>;
  /** Which shell answered, for troubleshooting. */
  shell: string;
}

/** The result of trying to open a working session on a host (mirror of Rust
 *  `SshConnectReport`). One shape for every outcome, because each one sends you
 *  somewhere different and "it failed" sends you nowhere. */
export interface SshConnectReport {
  status:
    | "connected"
    | "hostUnknown"
    | "hostChanged"
    | "hostRevoked"
    | "needsPassword"
    | "needsPassphrase"
    | "needsAnswers"
    | "failed"
    | "noUsableMethod"
    | "unreachable"
    | "proxyFailed"
    | "systemSshFailed";
  /** For `unreachable`: which kind it was. They lead to different actions — a
   *  machine that is asleep is worth another try, a name that does not resolve
   *  is not — and one failure string made them indistinguishable. */
  reason?: "timeout" | "unknownAddress" | "refused" | "handshake" | null;
  /** For `unreachable` and `proxyFailed`: a sentence naming the host and what
   *  happened. */
  detail?: string | null;
  /** Connection incarnation, for `connected`. Travels with every mutation
   *  prepared against this session. */
  generation?: number | null;
  /** Which credential worked, so the UI can say how you got in. */
  method?: string | null;
  /** Which shell that machine starts, for `connected`. Asked on connect, never
   *  assumed: an agent's command line has to be quoted for the shell that will
   *  receive it, and quoting for *this* machine's shell lands the agent in a
   *  dead pane. `unknown` when the host's answer was not recognisable. */
  shell?: RemoteShellKind | null;
  fingerprint?: string | null;
  storedFingerprint?: string | null;
  /** For `hostUnknown`: the host's configuration says `StrictHostKeyChecking
   *  yes`, so its key can be shown but not trusted from here. */
  strict: boolean;
  /** For `needsPassphrase`: which key file needs one. */
  path?: string | null;
  /** For `needsPassphrase`: one was given and did not open the key. */
  wrong: boolean;
  /** What was offered and refused, in order. */
  attempted: string[];
  /** For `needsAnswers`: the server's questions, as it asked them. */
  challenge?: SshChallenge | null;
  /** The bastion the outcome is about, when it is one on the way and not the
   *  host itself. `null` means the host. */
  hop?: string | null;
  /** Identity of the hop that asked (`user@hostname:port`), to send its secret
   *  back with. */
  hopKey?: string | null;
  /** Keys recorded without asking (`StrictHostKeyChecking accept-new`), as
   *  `[label, fingerprint]` pairs. */
  learnedKeys: [string, string][];
}

/** Questions a keyboard-interactive server asked — a one-time code, a second
 *  factor (mirror of Rust `ssh::auth::Challenge`). */
export interface SshChallenge {
  name: string;
  instructions: string;
  prompts: { text: string; echo: boolean }[];
}

/** Something the person typed for one hop of a host's route (mirror of Rust
 *  `SshSecret`). */
export interface SshSecret {
  kind: "password" | "passphrase";
  hopKey: string;
  path?: string | null;
  value: string;
}

/** A `Host` alias found in the user's OpenSSH configuration (mirror of Rust
 *  `ConfigAlias`). Candidates for the host picker — no resolved values, since
 *  resolving costs a process spawn and only the chosen one is worth it. */
export interface SshConfigAlias {
  alias: string;
  /** File it was declared in, so the UI can show where a duplicate came from. */
  source: string;
}

/** The effective OpenSSH settings for one alias, as `ssh -G` reports them
 *  (mirror of Rust `ResolvedHost`). Only the fields the ADE acts on. */
export interface SshResolvedHost {
  hostname: string;
  port: number;
  user: string;
  /** Every `IdentityFile`, in the order OpenSSH would try them. */
  identityFiles: string[];
  identityAgent: string | null;
  identitiesOnly: boolean;
  /** `ForwardAgent yes` — lets git on the remote host use the keys held by the
   *  agent here, without a private key ever being copied. */
  forwardAgent: boolean;
  proxyCommand: string | null;
  proxyJump: string | null;
}

export interface RepoData {
  id: string;
  name: string;
  path: string;
  /** Machine this project lives on. `path` alone stopped being an identity once
   *  a second execution target became possible, so workspaces are keyed by
   *  `(target, path)` (`workspaceKey` in `pathid.ts`). Absent = local. */
  target?: TargetId;
  worktrees: WorktreeData[];
  /** Whether the folder is a git repository. Non-git folders are valid projects
   *  too — they just have no worktrees/branches and their git panels stay empty.
   *  Optional for back-compat with state persisted before this field existed
   *  (treated as git when absent). */
  isGit?: boolean;
  /** User-chosen project icon: an inline `data:` URL (a file/URL/GitHub avatar
   *  rasterized to a small square PNG), or null/undefined for the default folder
   *  glyph. The project's real folder name is never touched; `name` is display. */
  icon?: string | null;
  /** Per-branch custom icons, keyed by branch name (or the worktree path when
   *  detached). Same inline `data:` URL form as `icon`. Optional for back-compat. */
  branchIcons?: Record<string, string>;
  /** User's manual order for this project's child worktrees, as their absolute
   *  paths. The primary worktree is always shown first regardless. Paths no longer
   *  present are ignored and freshly-seen ones fall to the end (self-healing).
   *  Absent/empty → the git listing order. Set via `setWorktreeOrder`. */
  worktreeOrder?: string[];
  /** This project's own managed-worktree root, overriding the global setting
   *  (another volume, or a path short enough for a deep dependency tree on
   *  Windows). Absent/null → the global setting. Set via `repoSetWorktreeRoot`. */
  worktreeRoot?: string | null;
}

/** A git remote's hosting owner/org (mirror of Rust `RemoteOwner`), used to offer
 *  the account avatar as a project icon. `avatarUrl` is set only for hosts whose
 *  avatar URL we can build (GitHub, GitLab). */
export interface RemoteOwner {
  host: string;
  owner: string;
  avatarUrl: string | null;
}

/** A worktree as reported by `git worktree list` (ADE- or agent-created). */
export interface WorktreeEntry {
  path: string;
  branch: string | null;
  head: string | null;
  isMain: boolean;
  /** Uxnan created it (the app, a control client or the bridge): the engine
   *  leaves a record in the worktree's own git admin directory. Absent for a
   *  worktree made by plain `git worktree add` — what an agent's scratch
   *  checkout is — which the left panel sets aside while it is untouched. */
  createdByUxnan?: boolean;
}

/** What the caller wants done with a removed worktree's branch(es) (mirror of
 *  Rust `BranchCleanup`). All default to false — removing a worktree touches only
 *  the worktree unless the user opts in. */
export interface BranchCleanup {
  /** Delete the local branch (safe `-d`, upgraded to `-D` on force / squash-merge). */
  deleteLocal: boolean;
  /** Force the local delete (`-D`) even for an unmerged branch. */
  forceLocal: boolean;
  /** Delete the remote branch on `origin` (`git push origin --delete`). */
  deleteRemote: boolean;
}

/** What `worktree_remove` did (mirror of Rust `RemoveOutcome`). The worktree
 *  itself is always removed on success; these flags describe only the **opt-in**
 *  branch cleanup so the UI can tell the user. */
export interface RemoveOutcome {
  /** The local branch was deleted (safe `-d`, forced `-D`, or `-D` after squash merge). */
  localBranchDeleted: boolean;
  /** The delete relied on squash-merge (patch-equivalence) detection. */
  squashMerged: boolean;
  /** A local delete was requested but refused for unmerged commits (no force).
   *  No work is lost — the UI can offer a forced retry. */
  localBranchUnmerged: boolean;
  /** A local delete was requested and **attempted** (forced, or after confirming a
   *  squash merge) but git refused it; a reason for the toast, else null. Distinct
   *  from `localBranchUnmerged`, which means "we chose not to try" — without this
   *  a failed `-D` left every flag false and the toast read as plain success. */
  localBranchError: string | null;
  /** The remote branch (`origin/<branch>`) was deleted. */
  remoteBranchDeleted: boolean;
  /** A requested remote delete failed (offline / protected / no origin); a short
   *  reason for the toast, else null. */
  remoteError: string | null;
}

/** A repo's local + remote branches and the resolved default base for the
 *  new-worktree dialog (mirror of the Rust `BranchList` command DTO). */
export interface BranchList {
  branches: string[];
  /** Branches on `origin`, short-named — for the "existing branch" picker. */
  remoteBranches: string[];
  defaultBase: string;
}

/** One sub-directory in the in-app directory browser (mirror of Rust `DirEntry`). */
export interface DirEntry {
  name: string;
  path: string;
  isRepo: boolean;
}

/** A directory listing for the in-app project picker (mirror of `DirListing`). */
export interface DirListing {
  path: string;
  parent: string | null;
  isRepo: boolean;
  entries: DirEntry[];
}

/** One entry in the file-tree tab's lazy directory listing (mirror of Rust
 *  `FsEntry`). `path` is absolute, forward-slash normalized. */
export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  /** Whether git ignores this entry (a `.gitignore` / exclude match), computed
   *  per-listing. `false` outside a git repo. The file tree dims ignored entries
   *  (muted + italic) — independent of git *status* (ignored entries never show
   *  in the review panel). */
  ignored: boolean;
}

/** A page of project-wide file-tree search results (mirror of Rust `FileSearch`).
 *  `entries` are matching files; `truncated` is true when the walk hit the result
 *  cap before exhausting the tree. */
export interface FileSearch {
  entries: FsEntry[];
  truncated: boolean;
}

/** Include/exclude glob filters shared by both project-wide searches (mirror of
 *  Rust `SearchFilters`). Each is a comma-separated pattern list: a pattern with
 *  no `/` matches the file name (`*.ts`), one with a `/` matches the
 *  worktree-relative path (`src/lib/**`), and a bare folder name also covers
 *  everything under it. Empty means "no filter". */
export interface SearchFilters {
  include: string;
  exclude: string;
}

/** The content-search box's text plus its match modes (mirror of Rust
 *  `ContentQuery`). A non-regex query is matched literally. */
export interface ContentQuery {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  isRegex: boolean;
}

/** One matching line of a content search (mirror of Rust `ContentMatch`). `line`
 *  is 1-based (so a hit can be opened at its line); `start`/`end` index into
 *  `text` in UTF-16 code units — i.e. plain JavaScript string offsets — and
 *  `elided` means `text` is a window that starts mid-line. */
export interface ContentMatch {
  line: number;
  text: string;
  start: number;
  end: number;
  elided: boolean;
}

/** Every content-search match inside one file (mirror of Rust `ContentFileMatch`).
 *  `truncated` means the file had more matches than the per-file cap. */
export interface ContentFileMatch {
  path: string;
  name: string;
  matches: ContentMatch[];
  truncated: boolean;
}

/** A page of project-wide content-search results (mirror of Rust `ContentSearch`).
 *  `total` counts the matches carried in `files`; `truncated` means the walk
 *  stopped at the cap. */
export interface ContentSearch {
  files: ContentFileMatch[];
  total: number;
  truncated: boolean;
}

/** The current on-disk conversation of a Zero agent (mirror of Rust `ZeroSession`).
 *  `title` is the session name; `status` is a coarse agent-view state derived from
 *  the session's last event. Read by cwd since Zero emits no hook/OSC. */
export interface ZeroSession {
  title: string;
  status: "working" | "waiting" | "done" | "idle";
  updatedAt: string;
  /** The agent's latest reply, read from its own event log — Zero reports no
   *  hook, so without this its card's second line could only ever be a status. */
  reply?: string | null;
}

/** A port on a host that is reachable from this machine right now (mirror of
 *  Rust `ssh::forward::ForwardInfo`). `localPort` equals `remotePort` whenever
 *  that number was free here. */
export interface ForwardInfo {
  id: string;
  hostId: string;
  remotePort: number;
  localPort: number;
  /** The connection incarnation carrying it (`$lib/target`). */
  generation: number;
  /** Connections carried since it opened — a tunnel with none has never been
   *  used, which is worth telling apart from one that is working. */
  connections: number;
  /** Connections the host would not carry. */
  failures: number;
  /** Whether the host could reach that port when it was last tried. A tunnel
   *  exists perfectly well with nothing at the far end, which is why this is a
   *  separate fact from "the forward is open". */
  reachable: boolean;
  /** Why the host said no, when it did. */
  refusal?: ForwardRefusal | null;
  /** Where on the host the tunnel knocks — `127.0.0.1` normally, another
   *  address when the service is pinned to one interface there. */
  address: string;
}

/** Why a host would not carry a connection to one of its own ports. The `kind`
 *  is translated by the UI; `detail` is what SSH said, for the tooltip. */
export interface ForwardRefusal {
  kind: "forwardingDisabled" | "nothingListening" | "other";
  detail: string;
}

/** A TCP port a host reported listening on (mirror of Rust
 *  the engine's `ports::ListeningPort`), from the on-demand scan. */
export interface ListeningPort {
  port: number;
  /** Bound to loopback only — the case a forward exists to solve. */
  loopback: boolean;
  /** Where to knock on that machine when its loopback is not the answer: a
   *  service pinned to one interface (a VPN or LAN address) does not respond on
   *  the host's `127.0.0.1` at all. Empty when loopback works. */
  address: string;
}

/** A port a host's terminal announced by printing its URL (the `ports:announced`
 *  event; mirror of Rust `AnnouncedPort`). Announced, never opened: forwarding
 *  waits for the user. */
export interface AnnouncedPort {
  hostId: string;
  terminalId: string;
  port: number;
  path: string;
}

/** A file opened in the center editor (mirror of Rust `FileContent`). `content`
 *  is empty when `binary` or `tooLarge`, which the editor surfaces as a notice. */
export interface FileContent {
  content: string;
  binary: boolean;
  tooLarge: boolean;
}

/** One changed file in a worktree (mirror of Rust `FileChange`). `index` and
 *  `worktree` are the two `git status` XY codes (" " clean, M/A/D/R/C/U, "?"
 *  untracked). */
export interface FileChange {
  path: string;
  /** Index (staged) status code — the `X`. */
  index: string;
  /** Working-tree (unstaged) status code — the `Y`. */
  worktree: string;
}

// --- Pets --------------------------------------------------------------------
//
// Sprite-animated companions that mirror agent state. The on-disk format is the
// one the Codex CLI uses, so packs built for it load unmodified; parsing and
// rendering live in `$lib/pets/`, the trust-boundary validation in
// `src-tauri/src/pets.rs`.

/** Which screen corner the pet rests in. */
export type PetCorner = "bottom-right" | "bottom-left" | "top-right" | "top-left";

/** Pets configuration (mirror of Rust `PetSettings`). Every field is optional
 *  here so a partially-written settings blob still reads cleanly. */
export interface PetSettings {
  /** Master switch, also toggled from the sidebar profile menu. Default off. */
  enabled?: boolean;
  /** Show the pet in its own always-on-top desktop window. Default on;
   *  off keeps it as a layer inside the uxnan window. */
  overlay?: boolean;
  /** Clicking the desktop pet also brings uxnan to the front. Default off. */
  raiseOnClick?: boolean;
  /** Last desktop-window position (physical px), set by dragging it. */
  screenX?: number | null;
  screenY?: number | null;
  /** Id of the active pet. Empty = the bundled default. */
  activePetId?: string;
  /** Rendered pet height in px. Default 144 (see `PET_SIZES`). */
  size?: number;
  corner?: PetCorner;
  /** Manual offset (px) from that corner, set by dragging the pet. */
  offsetX?: number;
  offsetY?: number;
  /** Play animations; off renders a single still frame. Default true. */
  animate?: boolean;
  /** Clicking the pet focuses the agent it is showing. Default true. */
  clickToFocus?: boolean;
  /** Provenance notices the user dismissed in the import UI, by key. */
  dismissedNotices?: string[];
}

/** The raw manifest of an installed pet (mirror of Rust `PetManifest`). Read
 *  through `parsePet` in `$lib/pets/manifest` rather than used directly. */
export interface PetManifestData {
  id?: string;
  displayName?: string;
  description?: string;
  spritesheetPath?: string;
  /** 2 marks the 8x11 layout whose last two rows are look-direction poses. */
  spriteVersionNumber?: number;
  frame?: { width: number; height: number; columns: number; rows: number };
  animations?: Record<
    string,
    { frames?: number[]; fps?: number; loop?: boolean; fallback?: string }
  >;
}

/** An installed pet as listed by the backend (mirror of Rust `InstalledPet`).
 *  The spritesheet is fetched separately (`petsSheet`) so listing stays cheap. */
export interface InstalledPet {
  id: string;
  manifest: PetManifestData;
  /** Absolute folder, for "reveal in file manager". */
  dir: string;
  /** Where it came from, shown as attribution. */
  origin: string;
}

/** A pet found in an external folder, available to import (mirror of Rust
 *  `ImportablePet`). */
export interface ImportablePet {
  id: string;
  displayName: string;
  description?: string;
  dir: string;
  /** True when a pet with this id is already installed. */
  installed: boolean;
}

/** One side of an image diff (mirror of Rust `ImageData`): the bytes as base64
 *  plus the MIME type, ready to render as `data:<mime>;base64,<base64>`. */
export interface ImageData {
  mime: string;
  base64: string;
}

/** Before/after image versions for a changed image file (mirror of Rust
 *  `ImageDiff`). A side is `null` when it doesn't exist (added → no `old`,
 *  deleted → no `new`). */
export interface ImageDiff {
  old: ImageData | null;
  new: ImageData | null;
}

/** Per-file added/deleted line counts vs HEAD (mirror of Rust `FileNumstat`). */
export interface FileNumstat {
  path: string;
  added: number;
  deleted: number;
}

/** Payload of the `fs:changed` event (mirror of Rust `FsChangedEvent`): the
 *  watched worktree root plus the affected paths (changed entries + their parent
 *  dirs), all forward-slash normalized. */
export interface FsChangedEvent {
  root: string;
  paths: string[];
  /** The machine the root is on (`local` or `ssh:<hostId>`). The same path can
   *  exist on both, and a change on one must not reload the other. */
  target?: TargetId;
  /** Something under the root's `.git` changed (a commit, a stage, a checkout
   *  made outside the app) — reported by a host's engine only, for the git
   *  panel, since a host has no status poller. */
  git?: boolean;
}

/** Payload of the `browse:changed` event (mirror of Rust `BrowseChangedEvent`):
 *  the single directory the in-app folder browser is watching, forward-slash
 *  normalized. Emitted when a folder is created/removed directly inside it. */
export interface BrowseChangedEvent {
  path: string;
}

/** One commit in the history log (mirror of Rust `CommitInfo`). `parents` powers
 *  the branch graph (2+ = a merge); `refs` are the decorations (`HEAD`, branch
 *  names, `tag: …`) pointing at this commit. */
export interface CommitInfo {
  hash: string;
  shortHash: string;
  parents: string[];
  subject: string;
  body: string;
  authorName: string;
  authorEmail: string;
  /** Author time, Unix seconds. */
  timestamp: number;
  refs: string[];
}

/** Payload of the `git:status-changed` event (mirror of Rust `GitStatusEvent`). */
export interface GitStatusEvent {
  path: string;
  files: FileChange[];
  ahead: number;
  behind: number;
  /** The branch has no upstream yet: the Changes panel offers to publish it. */
  unpublished: boolean;
  /** Current HEAD commit; null for an unborn branch. */
  head: string | null;
}

/** A worktree's working-tree status summary (mirror of Rust `WorktreeStatus`). */
export interface WorktreeStatus {
  /** Changed entries (modified/added/deleted/untracked). */
  dirty: number;
  /** Commits ahead of the upstream (0 when none). */
  ahead: number;
  /** Commits behind the upstream (0 when none). */
  behind: number;
  /** The checked-out branch has no upstream yet (never published). Absent from
   *  an older host, which reads as "published". */
  unpublished?: boolean;
}

/** A sub-agent (child a parent agent spawned, e.g. a Claude Task-tool subagent),
 *  tracked within the parent's PTY session (mirror of Rust `SubagentEntry`).
 *  Children only ever reach `working` / `done`. */
export interface SubagentEntry {
  id: string;
  agentType?: string | null;
  description?: string | null;
  /** The tool the child is running right now. Only the CLIs whose children own a
   *  session of their own report it (Grok, OpenCode); for Claude and Codex a
   *  child's tool events carry the parent's session id, so they show on the
   *  parent's line instead. */
  tool?: string | null;
  status: AgentStatus;
  startedAt: number;
  lastUpdate: number;
}

/** A cached agent state reported via the hook server (mirror of Rust
 *  `AgentStateEntry`). Keyed by `agentId` — the `UXNAN_AGENT_ID` (PTY id) the
 *  ADE injected and the agent's hook echoed back. */
export interface AgentStateEntry {
  agentId: string;
  status: AgentStatus;
  agentType?: string | null;
  prompt?: string | null;
  tool?: string | null;
  interrupted: boolean;
  /** Short preview of the agent's latest response (sent on `done`), if any. */
  summary?: string | null;
  /** Sub-agents (children) this session spawned; empty for agents that don't. */
  subagents?: SubagentEntry[];
  /** The provider's own session identity (latest captured), for resume. */
  session?: ProviderSession | null;
  firstSeen: number;
  lastUpdate: number;
}

/** A provider-side session identity captured from an agent's hook payload
 *  (mirror of Rust `AgentSession`) — what the CLI's resume entry point takes. */
export interface ProviderSession {
  id: string;
  /** Session/transcript file path, when the provider reports one. */
  file?: string | null;
  capturedAt: number;
}

/** Payload of the `agent:status-changed` event (mirror of Rust
 *  `hooks::AgentStatusEvent`). Same shape as a cached `AgentStateEntry`. */
export type AgentStatusEvent = AgentStateEntry;

/** Payload of the `agent:status-cleared` event (mirror of Rust
 *  `hooks::AgentStatusClearedEvent`): the agent's hook reported a session
 *  boundary — its TUI opened, resumed or was cleared — so the cached state was
 *  dropped. It carries no status because none of the four states is true of a
 *  session that hasn't started working yet; the display falls back to a neutral
 *  idle. The agent kind and the new session still ride along. */
export interface AgentStatusClearedEvent {
  agentId: string;
  agentType?: string | null;
  session?: ProviderSession | null;
}

/** Coordinates of the local agent hook server (mirror of Rust `HookServerInfo`).
 *  Shown in Settings so a user can wire their agent to report state. */
export interface HookServerInfo {
  url: string;
  token: string;
}

/** Absolute paths of the bundled hook scripts the ADE wrote to
 *  `<app-data>/hooks/` at startup, plus the resolved per-agent config paths.
 *  `null` if the install-on-startup step failed. */
export interface HookInstall {
  dir: string;
  /** The Node relay used by Claude Code. */
  statusRelayScript: string;
  /** Codex `curl` hook (POSIX / Windows). */
  codexHookSh: string;
  codexHookCmd: string;
  /** OpenCode plugin / Pi extension sources (in the hooks dir). */
  opencodePluginScript: string;
  piExtensionScript: string;
  /** Per-event `curl` reporter shared by Grok + Antigravity (POSIX / Windows). */
  eventHookSh: string;
  eventHookCmd: string;
  wrapperBash: string;
  wrapperPowershell: string;
  wrapperCmd: string;
  wrapperFish: string;
  browserShimBash: string;
  browserShimCmd: string;
  /** Where each agent's managed config lives (shown in the UI). */
  claudeSettingsPath: string;
  codexHooksPath: string;
  opencodePluginPath: string;
  piExtensionPath: string;
  grokHooksPath: string;
  antigravityHooksPath: string;
}

/** The current install state of one agent's managed hook. The UI uses this to
 *  render an honest "Installed" / "Not installed" / "Unavailable" badge. */
export interface AgentHooksStatus {
  installed: boolean;
  fileExists: boolean;
  unavailable: boolean;
  /** Human-readable detail; the path on success, the error otherwise. */
  detail: string;
}

/** One row of the hooks panel (mirror of Rust `agent_hooks::HookAgentEntry`).
 *  The backend registry decides which agents exist and in what order. */
export interface HookAgentEntry {
  /** The hook agent kind — also the key for its name, logo and copy. */
  id: string;
  /** Whether this CLI looks present on the machine (on PATH, or its config
   *  already exists). The panel leads with the agents you actually use. */
  present: boolean;
  /** The file our reporter is written into, shown under the agent's name. */
  configPath: string;
  status: AgentHooksStatus;
}

/** Textual content of every bundled hook script. The Claude JSON is
 *  rendered against the installed script path so the user can copy it
 *  as-is into `~/.claude/settings.json`. `null` if the install step on
 *  startup failed. */
export interface HookScripts {
  claudeJson: string;
  codexJson: string;
  grokJson: string;
  antigravityJson: string;
  eventHookSh: string;
  eventHookCmd: string;
  opencodePluginJs: string;
  piExtensionJs: string;
  statusRelayCjs: string;
  wrapperBash: string;
  wrapperPowershell: string;
  wrapperCmd: string;
  wrapperFish: string;
}

/** Persisted terminal layout (structure only — fresh shells spawn on restore).
 *  Mirrors the serialized form produced by the terminals store. */
/** One persisted tab descriptor. `kind` is optional for backward compatibility:
 *  a descriptor with no `kind` (older saved layouts) is a terminal. Commit tabs
 *  are transient and never persisted; a file tab's diff is now one of its views. */
export type SavedTab =
  | {
      kind?: "terminal";
      title: string;
      /** User-set tab label ("Rename tab"); overrides the derived title. */
      customTitle?: string;
      cwd?: string;
      shell?: string;
      args?: string[];
      /** The machine this terminal ran on (`ssh:<hostId>`); absent = this one.
       *  Without it a restored remote tab came back as a local shell holding
       *  another machine's path — it then started here, in the home directory,
       *  looking like the same tab and being nothing of the sort. */
      target?: string;
      /** Stable id surviving restarts — keys the tab's scrollback snapshot in
       *  the terminal-buffers sidecar. */
      sid?: string;
      /** The tab was asleep (PTY killed, layout kept) when the layout was
       *  saved; it restores asleep and wakes on activation. */
      asleep?: boolean;
      /** `control` when the control surface opened the tab — the tabs
       *  `terminal/close` may collect once their agent is done. */
      origin?: "control";
      /** The agent session that lived in this tab (captured from its hooks),
       *  so a restored/woken tab can offer the CLI's own resume command. */
      agentSession?: {
        /** The reporting agent type (`claude`, `codex`, …). */
        agent: string;
        id: string;
        file?: string;
        /** TUI still running at close → restore auto-relaunches it. */
        live?: boolean;
        /** An id uxnan named at launch that the provider hasn't reported back,
         *  so the conversation was never written. Absent = provider-reported.
         *  See `CapturedAgentSession.pending`. */
        pending?: boolean;
        capturedAt: number;
      };
    }
  | {
      kind: "file";
      title: string;
      path: string;
      worktree?: string | null;
      /** Which view the tab last showed: editor, rendered preview, or working diff. */
      view?: "edit" | "preview" | "changes";
      /** In the `changes` view: staged (index-vs-HEAD) vs unstaged (worktree-vs-index). */
      staged?: boolean;
    }
  | {
      /** A conversation driven by the Uxnan bridge (`ChatTab`). Only the
       *  pointer is saved — the conversation itself lives on the bridge. */
      kind: "chat";
      title: string;
      customTitle?: string;
      cwd: string;
      /** The machine whose bridge holds the conversation; absent = this one. */
      target?: TargetId;
      /** The bridge thread; absent while the tab still shows the new-chat setup. */
      threadId?: string;
      /** Agent preselected for a chat not started yet (bridge `AgentId`). */
      agentId?: string;
      /** The composer's unsent text, kept across restarts. */
      draft?: string;
      /** Drafts set aside when a message came back to the composer, newest first. */
      rescued?: string[];
      /** When the tab was opened on its conversation (epoch ms, this clock). */
      openedAt?: number;
    };

export type SavedTermNode =
  | {
      type: "group";
      tabs: SavedTab[];
      activeTab: number;
    }
  | {
      type: "split";
      dir: "row" | "col";
      ratio: number;
      a: SavedTermNode;
      b: SavedTermNode;
    };

/** Persisted terminal layout: one region tree per workspace (worktree path, or
 *  `""` for the unassigned "Global" space), plus which workspace was active. */
export interface SavedTerminalLayout {
  active: string;
  workspaces: Record<string, SavedTermNode>;
}

export interface AppData {
  version: number;
  repos: RepoData[];
  settings: AppSettings;
  agentCache: AgentStateEntry[];
  terminalLayout?: SavedTerminalLayout | null;
  quickCommands?: QuickCommand[];
  /** Opaque, frontend-owned orchestration runs blob (the `Run[]` graph — spec
   *  `02d` §3). Persisted as-is; typed as `SavedRun[]` where the engine reads it
   *  (see `$lib/orchestration/run`). */
  orchestrationRuns?: SavedRun[] | null;
}

// --- Resource observability (mirror of `src-tauri/src/resources.rs`) ---------

/** Who a measured aggregate belongs to. `bridge`/`browser` are reserved. */
export type ResourceOwnerKind =
  | "desktop"
  | "workspace"
  | "terminal"
  | "agent"
  | "bridge"
  | "browser"
  | "unknown";

/** How sure the attribution is: `exact` = pid + start time verified,
 *  `inferred` = parent-chain evidence, `unknown` = identity not verifiable. */
export type AttributionConfidence = "exact" | "inferred" | "unknown";

/** Direction of a group's memory over the buffered window. */
export type ResourceTrend = "rising" | "falling" | "steady" | "unknown";

/** Consumer kinds a sampling lease can carry. */
export type ResourceConsumerKind = "popover" | "budget";

/** Which metrics this build/platform can provide; `validated` = measured on
 *  real hardware (Windows only so far — elsewhere the figures are best effort). */
export interface ResourceCapabilities {
  cpu: boolean;
  memory: boolean;
  virtualMemory: boolean;
  io: boolean;
  startTime: boolean;
  validated: boolean;
}

/** Whether/why/how fast the sampler is running. */
export interface ResourceSamplingState {
  active: boolean;
  intervalMs?: number;
  reason: "popover" | "budget" | "orphanSweep" | "off";
}

/** Instant + short-average + peak + trend for one series. `null` = the metric
 *  is unknown for that point (never rendered as zero). */
export interface ResourceMetricSummary {
  processes: number;
  cpuPercent: number | null;
  cpuAvgPercent: number | null;
  cpuPeakPercent: number | null;
  residentBytes: number | null;
  residentAvgBytes: number | null;
  residentPeakBytes: number | null;
  virtualBytes: number | null;
  ioReadBytesPerSec: number | null;
  ioWriteBytesPerSec: number | null;
  trend: ResourceTrend;
}

/** One owner group (desktop / workspace / agent / …) as the UI consumes it. */
export interface ResourceGroupSummary extends ResourceMetricSummary {
  kind: ResourceOwnerKind;
  /** Workspace path, agent command or terminal id — depending on `kind`. */
  id?: string;
  /** The workspace an agent/terminal group belongs to, when known. */
  workspace?: string;
  confidence: AttributionConfidence;
  /** The group's processes ended; metrics are its last-known figures. */
  ended: boolean;
}

/** A subtree that outlived its closed owner and is still alive. */
export interface ResourceOrphan {
  kind: ResourceOwnerKind;
  id: string;
  pids: number[];
  cpuPercent: number | null;
  residentBytes: number | null;
  sinceMs: number;
  confidence: AttributionConfidence;
}

/** The consolidated resource document (`resources_summary` + the
 *  `resources:summary` event payload). */
export interface ResourceSummary {
  enabled: boolean;
  capabilities: ResourceCapabilities;
  sampling: ResourceSamplingState;
  updatedAtMs?: number;
  bufferSeconds: number;
  /** Everything attributed to uxnan combined; absent until a first sample. */
  total?: ResourceMetricSummary;
  groups: ResourceGroupSummary[];
  orphans: ResourceOrphan[];
  terminalsLinked: number;
}

/** The sanitized manual-export document (`resources_export`). Ids are opaque
 *  labels; `fields` is the consent list shown before saving. */
export interface ResourceExport {
  schemaVersion: number;
  exportedAtMs: number;
  platform: string;
  appVersion: string;
  capabilities: ResourceCapabilities;
  sampling: ResourceSamplingState;
  bufferSeconds: number;
  fields: string[];
  total?: ResourceMetricSummary;
  groups: ResourceGroupSummary[];
  orphans: ResourceOrphan[];
}

/** Mirror of the Rust `CommandError` returned across the command boundary. */
export interface CommandError {
  message: string;
  code: string;
}

/** How the desktop relates to the Uxnan bridge (`bridgeclient` in Rust):
 *  `off` = standalone; `attach` = use a bridge the user already runs;
 *  `managed` (a fresh install's default) = also make sure one runs as the
 *  user's service — the registered one, an independent `uxnan-bridge`, or the
 *  one this app carries. */
export type BridgeMode = "off" | "attach" | "managed";

export interface BridgeSettings {
  mode: BridgeMode;
  /** Let an independent (npm) bridge update itself when a newer version is
   *  published, at a quiet moment (no turn running on any client). Off by
   *  default. The bridge this app carries always follows the app. */
  autoUpdate?: boolean;
}

/** Who the registered bridge service is (mirrors `bridgeclient::ServiceOwner`). */
export type BridgeServiceOwner = "bundled" | "independent";

/** What is on this machine (mirrors `bridgeclient::RuntimeInfo`). */
export interface BridgeInstallInfo {
  /** The bridge version this app carries; null for a build without one. */
  bundledVersion: string | null;
  serviceSupported: boolean;
  /** Who the registered service is, when one is registered. */
  service: BridgeServiceOwner | null;
  /** The version of the bridge the service runs, when it can be read. */
  serviceVersion: string | null;
  /** An independent `uxnan-bridge` on PATH, and its version. */
  pathFound: boolean;
  pathVersion: string | null;
}

/** How installing (or switching to) the app's bridge ended (mirrors
 *  `bridgeclient::InstallResult`). */
export interface BridgeInstallResult {
  ok: boolean;
  /** The version running now, when it came up. */
  version: string | null;
  /** The new bridge did not come up and the previous one was put back. */
  rolledBack: boolean;
  error: string | null;
}

/** Why the bridge is not reachable (mirrors `bridgeclient::Unavailable`). */
export type BridgeUnavailableReason =
  | "notRunning"
  | "notInstalled"
  | "serviceFailed"
  | "rejected"
  | "outdated"
  | "channelOff"
  | "failed";

/** Live connection state (mirrors `bridgeclient::Status`, event `bridge:status`). */
export type BridgeClientStatus =
  | { state: "off" }
  | { state: "connecting" }
  | { state: "connected"; bridgeVersion: string; instanceId: string; managed: boolean }
  | { state: "unavailable"; reason: BridgeUnavailableReason; detail: string | null };

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  leftSidebarWidth: 280,
  rightSidebarWidth: 350,
  leftSidebarOpen: true,
  dock: { workspaces: {} },
  // The backend seeds real platform profiles; this fallback is only used before
  // hydration (or in the plain web preview, which can't spawn PTYs anyway).
  terminalProfiles: [],
  defaultProfileId: null,
  agentProfiles: [],
  pets: { enabled: true },
  resources: { enabled: true, orphanSweep: false, orphanSweepSeconds: 20 },
  resourceMode: { profile: "balanced", overrides: {}, autoSleep: false, schemaVersion: 1 },
  worktrees: { location: "managed", root: null },
  bridge: { mode: "managed" },
  usageProviders: [],
  usageRefreshMinutes: 5,
  usageStatusBarEnabled: true,
  defaultAgentId: null,
  agentShellProfileId: null,
  agentNotifications: true,
  pinAgentSessions: true,
  autoInstallHooks: true,
  language: "system",
  keybindings: {},
  activeThemeId: "system",
  customThemes: [],
  fonts: {},
  terminalFonts: {},
  terminalThemes: [],
  terminalThemeMode: "single",
  activeTerminalThemeId: "inherit",
  terminalThemeLightId: "inherit",
  terminalThemeDarkId: "inherit",
  aiCommit: {
    enabled: false,
    agentId: "",
    model: "",
    language: "auto",
    conventional: true,
    includeBody: true,
    instructions: "",
  },
  updater: {
    autoCheck: true,
    channel: "stable",
    autoDownload: true,
    installPolicy: "ask",
  },
  browser: {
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
  },
  browserPanelWidth: 520,
  projectSort: "manual",
  worktreeSort: "manual",
  workspaceLastActive: {},
  pinnedProjects: [],
  pinnedWorktrees: [],
  hiddenWorktrees: [],
  knownWorktrees: [],
  worktreeBaselineProjects: [],
  sidebarShowHidden: false,
  worktreeNotes: {},
  sidebarGroupBy: "none",
  sidebarCollapsedLanes: [],
  sidebarExpandedProjects: [],
  sidebarCollapsedAgentSpaces: [],
  sourceControl: {
    rightPanelTab: true,
    statusBarEnabled: true,
    pollSeconds: 45,
    notificationsEnabled: false,
    confirmPr: true,
  },
  openWith: {
    customEditors: [],
    hiddenDetected: [],
    detectedIcons: {},
  },
};

// --- Source providers (wire shapes; mirror of Rust `source/model.rs`) -------

/** Which provider hosts a repository. Presentation (names, `#`/`!`, icons) is
 *  in `$lib/source/presentation` — the only place UI text branches on it. */
export type SourceProviderId = "github" | "gitlab";

/** Sanitized sign-in status of a provider's CLI. Never carries the token. */
export interface SourceProviderStatus {
  provider: SourceProviderId;
  /** The provider's CLI (`gh` / `glab`) is installed. */
  cliInstalled: boolean;
  authenticated: boolean;
  login: string | null;
  host: string | null;
  /** Every host the CLI is signed in to. */
  hosts: string[];
  scopes: string[];
  message: string | null;
}

/** Where a remote points: host, full namespace and repository name. */
export interface RemoteRepository {
  /** Lowercased host (an HTTP(S) non-default port included). */
  host: string;
  /** `owner`, or every group level: `group/sub`. */
  namespace: string;
  name: string;
  /** `namespace/name`. */
  fullPath: string;
  webUrl: string;
}

/** What a provider lets Uxnan do. Every control is gated on these. */
export interface ProviderCapabilities {
  changeRequests: boolean;
  changeWrite: boolean;
  /** `approve` | `request-changes` | `comment` (a subset). */
  reviewVerdicts: string[];
  reviewThreads: boolean;
  reviewers: boolean;
  draft: boolean;
  merge: boolean;
  /** `merge` | `rebase` (a subset). */
  updateBranch: string[];
  autoMerge: boolean;
  adminBypass: boolean;
  workItems: boolean;
  workItemWrite: boolean;
  linkedBranches: boolean;
  labels: boolean;
  assignees: boolean;
  pipelines: boolean;
  pipelineRerun: boolean;
  pipelineRerunFailed: boolean;
  pipelineCancel: boolean;
  notifications: boolean;
  rateLimit: boolean;
  clone: boolean;
}

/** Rolled-up CI checks summary. `state` is one word. */
export interface CheckSummary {
  total: number;
  passed: number;
  failed: number;
  pending: number;
  state: "success" | "failure" | "pending" | "none";
}

/** A single check / pipeline job row. */
export interface CheckItem {
  name: string;
  bucket: "pass" | "fail" | "pending" | "skip";
  link: string | null;
  /** The workflow (GitHub) or stage (GitLab). */
  workflow: string | null;
}

/** A compact change-request summary for the worktree card / dock. */
export interface ChangeRequestSummary {
  number: number;
  title: string;
  state: string;
  isDraft: boolean;
  url: string;
  reviewDecision: string | null;
  mergeable: string | null;
  checks: CheckSummary;
}

/** The active worktree's source context. `provider` is null for a host no
 *  signed-in CLI claims (shown as an unknown provider with its host). */
export interface SourceContext {
  provider: SourceProviderId | null;
  repository: RemoteRepository;
  branch: string | null;
  changeRequest: ChangeRequestSummary | null;
  capabilities: ProviderCapabilities | null;
}

/** Whether a number names a change request or a work item. */
export type ItemKind = "change" | "workItem";

/** One row in a change-request list. */
export interface ChangeRequestListItem {
  number: number;
  title: string;
  state: string;
  isDraft: boolean;
  url: string;
  author: string | null;
  headBranch: string | null;
  baseBranch: string | null;
  reviewDecision: string | null;
  updatedAt: string | null;
  checksSummary: CheckSummary;
  checks: CheckItem[];
}

/** A changed file within a change request. */
export interface ChangedFile {
  path: string;
  additions: number;
  deletions: number;
}

/** A submitted review. */
export interface Review {
  author: string | null;
  /** `APPROVED` | `CHANGES_REQUESTED` | `COMMENTED` | `DISMISSED`. */
  state: string;
  body: string;
  submittedAt: string | null;
}

/** A conversation comment. */
export interface ItemComment {
  author: string | null;
  body: string;
  createdAt: string | null;
}

/** A commit within a change request. */
export interface ChangeCommit {
  oid: string;
  message: string;
  author: string | null;
  committedAt: string | null;
}

/** An unresolved review thread anchored to a file (and usually a line). */
export interface ReviewThread {
  id: string;
  path: string | null;
  line: number | null;
  outdated: boolean;
  comments: ItemComment[];
  url: string | null;
}

/**
 * One normalized timeline entry of a change request or work item. Only the
 * fields relevant to a given `event` kind are populated.
 */
export interface TimelineEvent {
  /** `commented` | `reviewed` | `committed` | `labeled` | `unlabeled` | `assigned`
   *  | `unassigned` | `closed` | `merged` | `reopened` | `renamed`
   *  | `review_requested` | `review_request_removed` | `head_ref_force_pushed`
   *  | `cross-referenced` | `ready_for_review` | `convert_to_draft` | `noted`
   *  (a provider's own one-line note, in `subject`) | … */
  event: string;
  actor: string | null;
  createdAt: string | null;
  body: string | null;
  /** Uppercase review verdict. */
  state: string | null;
  label: string | null;
  /** Label hex color without `#`. */
  labelColor: string | null;
  commitSha: string | null;
  commitMessage: string | null;
  subject: string | null;
  refNumber: number | null;
  verified: boolean | null;
}

/** Full change-request detail. */
export interface ChangeRequestDetail {
  number: number;
  title: string;
  body: string;
  state: string;
  isDraft: boolean;
  url: string;
  author: string | null;
  baseBranch: string | null;
  headBranch: string | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  mergeable: string | null;
  mergeStateStatus: string | null;
  reviewDecision: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  labels: string[];
  files: ChangedFile[];
  checks: CheckItem[];
  checksSummary: CheckSummary;
  reviewers: string[];
  reviews: Review[];
  comments: ItemComment[];
  commits: ChangeCommit[];
}

/** Options for creating a change request. */
export interface ChangeRequestCreateOptions {
  title: string;
  body?: string;
  /** Branch it targets. Omitted = the repo's default branch. */
  base?: string | null;
  /** Branch it comes from. Omitted = the checked-out branch. */
  head?: string | null;
  draft?: boolean;
}

/** A repository label. */
export interface Label {
  name: string;
  /** Hex color without the `#` (e.g. `d73a4a`). */
  color: string;
}

/** What the repository + the base branch's rules allow when merging. Never a
 *  bare "can merge": when `known` is false the plain head-guarded merge stays,
 *  but every risky write (bypass, auto-merge) is withheld. */
export interface MergePolicy {
  /** The provider answered; false means everything below is a default. */
  known: boolean;
  allowedMethods: string[];
  defaultMethod: string | null;
  autoMergeAllowed: boolean;
  deleteBranchOnMerge: boolean;
  canAdminister: boolean;
  protected: boolean;
  requiredApprovals: number;
  requiresThreadResolution: boolean;
  dismissesStaleReviews: boolean;
  requiredChecks: string[];
}

/** A change request's live mergeability. */
export interface MergeState {
  /** `BLOCKED | BEHIND | CLEAN | DIRTY | DRAFT | UNSTABLE | UNKNOWN`. */
  status: string;
  mergeable: string | null;
  autoMergeEnabled: boolean;
  headOid: string | null;
}

/** Everything the merge controls need. `state` is null when unknown. */
export interface MergeInfo {
  policy: MergePolicy;
  state: MergeState | null;
}

/** Options for merging a change request. */
export interface MergeOptions {
  method: string;
  deleteBranch?: boolean;
  /** Arm auto-merge rather than merging now. */
  auto?: boolean;
  /** Merge despite unmet requirements, with administrator rights. */
  admin?: boolean;
  /** Refuse unless the head is still this commit. */
  matchHeadCommit?: string | null;
}

/** Branch candidates for the create form. */
export interface BranchCandidates {
  /** Local branches — the head candidates. */
  local: string[];
  /** Branches on `origin` — the base candidates. */
  remote: string[];
  defaultBase: string;
  current: string | null;
}

/** A change request checked out into a new worktree. */
export interface ChangeCheckout {
  worktree: WorktreeEntry;
  /** `<remote>/<branch>` the new branch tracks; null when only the provider's
   *  read-only ref could be fetched. */
  upstream: string | null;
  /** Pushes from this worktree update the change request. */
  canPush: boolean;
}

/** One row in a work-item list. */
export interface WorkItemListItem {
  number: number;
  title: string;
  state: string;
  url: string;
  author: string | null;
  labels: string[];
  assignees: string[];
  updatedAt: string | null;
  comments: number;
}

/** Full detail for one work item. */
export interface WorkItemDetail {
  number: number;
  title: string;
  body: string;
  state: string;
  url: string;
  author: string | null;
  labels: string[];
  assignees: string[];
  createdAt: string | null;
  updatedAt: string | null;
  comments: ItemComment[];
}

/** One pipeline run (a workflow run, a pipeline). */
export interface PipelineRun {
  id: number;
  name: string;
  title: string;
  /** `queued | in_progress | completed`. */
  status: string;
  conclusion: string | null;
  branch: string | null;
  workflow: string | null;
  event: string | null;
  createdAt: string | null;
  url: string;
}

/** The API quota window (status-bar gauge). */
export interface RateLimit {
  limit: number;
  remaining: number;
  used: number;
  reset: number;
}

/** What the app knows about its own post-mortem diagnostics (`diagnostics.rs`).
 *  Mirrors the Rust `DiagnosticsReport`. */
export interface DiagnosticsReport {
  /** Absolute path of the live log file; `null` if the sink failed to start. */
  logPath: string | null;
  /** True when the previous session never reached its clean exit path. */
  previousSessionUnclean: boolean;
}
