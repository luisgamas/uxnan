// Thin, typed wrappers over the Tauri command surface. One function per Rust
// `#[tauri::command]`; keep the names and payloads in lockstep with
// `src-tauri/src/commands.rs`.

import { invoke } from '@tauri-apps/api/core';
import type { TargetExpectation, TargetId } from '$lib/target';
import type {
  Automation,
  AutomationRun,
  SaveResult,
  SchedulerStatus,
} from '$lib/automations/types';
import type {
  AgentModel,
  AgentStateEntry,
  AppData,
  AppSettings,
  BranchCleanup,
  BranchList,
  AgentHooksStatus,
  HookAgentEntry,
  CommitInfo,
  ContentQuery,
  ContentSearch,
  DetectedEditor,
  DiagnosticsReport,
  DirListing,
  FileChange,
  NativeEditor,
  FileContent,
  FileNumstat,
  FileSearch,
  ForwardInfo,
  FsEntry,
  ListeningPort,
  SshConfigAlias,
  GitReview,
  HostBridgeInstalled,
  HostBridgeState,
  HostDoctor,
  HostSession,
  RepoStatus,
  SshConnectReport,
  SshHostInventory,
  SshHost,
  SshCarrier,
  SshCarrierView,
  SshHostAdded,
  SshHostDraft,
  SshSecret,
  SshHostSession,
  SshRemoteListing,
  SshResolvedHost,
  GitIdentity,
  StaleWorktrees,
  WorktreeCleanupCandidate,
  WorktreeCleanupOutcome,
  SourceProviderStatus,
  SourceProviderId,
  SourceContext,
  ItemKind,
  ReviewThread,
  ChangeCheckout,
  ImportablePet,
  InstalledPet,
  WorkItemDetail,
  WorkItemListItem,
  HookInstall,
  HookScripts,
  McpInfo,
  HookServerInfo,
  ImageDiff,
  Label,
  MergeInfo,
  BranchCandidates,
  ChangeRequestCreateOptions,
  ChangeRequestDetail,
  ChangeRequestListItem,
  MergeOptions,
  RateLimit,
  RemoteOwner,
  RemoveOutcome,
  PipelineRun,
  QuickCommand,
  RepoData,
  ResourceConsumerKind,
  ResourceExport,
  ResourceSummary,
  SavedRun,
  SavedTerminalLayout,
  SearchFilters,
  TimelineEvent,
  UpdateInfo,
  WorktreeEntry,
  WorktreeStatus,
  ZeroSession,
} from './types';

/** Load the full persisted application state (called once at boot). */
export function getAppState(): Promise<AppData> {
  return invoke<AppData>('get_app_state');
}

/** Persist updated settings; resolves to the new full state. */
export function updateSettings(settings: AppSettings): Promise<AppData> {
  return invoke<AppData>('update_settings', { settings });
}

/** Persist the full set of user-programmed quick commands (create / edit /
 *  duplicate / delete / move / prune all funnel through this snapshot setter). */
export function quickCommandsSet(commands: QuickCommand[]): Promise<void> {
  return invoke<void>('quick_commands_set', { commands });
}

// --- Pets --------------------------------------------------------------------

/** Every installed pet (metadata only — sheets load lazily via [`petsSheet`]). */
export function petsList(): Promise<InstalledPet[]> {
  return invoke<InstalledPet[]>('pets_list');
}

/** One installed pet's spritesheet as an inline `data:<mime>;base64,…` URL. */
export function petsSheet(id: string): Promise<string> {
  return invoke<string>('pets_sheet', { id });
}

/** Pets available for import in `source` — a folder of pets, or a single pet. */
export function petsScan(source: string): Promise<ImportablePet[]> {
  return invoke<ImportablePet[]>('pets_scan', { source });
}

/** Where the Codex CLI keeps its pets, when that folder exists on this machine
 *  (`null` = nothing to offer, so the import shortcut stays hidden). */
export function petsCodexDir(): Promise<string | null> {
  return invoke<string | null>('pets_codex_dir');
}

/** Import one pet folder, recording `origin` for attribution. */
export function petsImport(
  source: string,
  origin: string,
  overwrite: boolean,
): Promise<InstalledPet> {
  return invoke<InstalledPet>('pets_import', { source, origin, overwrite });
}

/** Delete an installed pet (idempotent). */
export function petsDelete(id: string): Promise<void> {
  return invoke<void>('pets_delete', { id });
}

/** Show (creating on first use) the always-on-top desktop pet window.
 *  `width`/`height` in logical px; `x`/`y` the saved position in physical px,
 *  honored only at creation and only while still on a live monitor. */
export function petWindowShow(
  width: number,
  height: number,
  x: number | null,
  y: number | null,
): Promise<void> {
  return invoke<void>('pet_window_show', { width, height, x, y });
}

/** Tear the desktop pet window down (the overlay switch went off). */
export function petWindowHide(): Promise<void> {
  return invoke<void>('pet_window_hide');
}

/** Bring the main window to the front (the pet window asks for this when its
 *  pet is clicked, before the terminal is revealed). */
export function petFocusMain(): Promise<void> {
  return invoke<void>('pet_focus_main');
}

/** Write raw bytes to a PTY's stdin (used to type a quick command into the
 *  currently-focused terminal). */
export function ptyWrite(id: string, data: string): Promise<void> {
  return invoke<void>('pty_write', { id, data });
}

/** Backend liveness probe; resolves to `"pong"`. */
export function ping(): Promise<string> {
  return invoke<string>('ping');
}

/** List installed system font families (sorted, deduped) for the appearance
 *  font pickers. Falls back to a curated list on the backend if enumeration
 *  fails, so the result is never empty. */
export function listSystemFonts(): Promise<string[]> {
  return invoke<string[]>('list_system_fonts');
}

/** Return the subset of `commands` installed on the machine (PATH + PATHEXT),
 *  so the agent catalog can enable only the agents actually present. */
export function detectAgents(commands: string[]): Promise<string[]> {
  return invoke<string[]>('agents_detect', { commands });
}

/** Set the agent commands the backend process-detection poll looks for. */
export function setAgentCommands(commands: string[]): Promise<void> {
  return invoke('set_agent_commands', { commands });
}


// --- Resource observability --------------------------------------------------

/** The consolidated resource summary (from the buffered frames; no fresh
 *  sample). The live feed is the `resources:summary` event while subscribed. */
export function resourcesSummary(): Promise<ResourceSummary> {
  return invoke<ResourceSummary>('resources_summary');
}

/** Take (or renew) a sampling lease. Leases expire on their own, so a surface
 *  renews while open and releases on close. */
export function resourcesSubscribe(token: string, kind: ResourceConsumerKind): Promise<void> {
  return invoke<void>('resources_subscribe', { token, kind });
}

/** Release a sampling lease (idempotent). */
export function resourcesUnsubscribe(token: string): Promise<void> {
  return invoke<void>('resources_unsubscribe', { token });
}

/** Apply the resource mode's resolved parameters the monitor consumes (today
 *  just the history budget in seconds; the backend clamps defensively). */
export function resourcesSetPolicy(historySeconds: number): Promise<void> {
  return invoke<void>('resources_set_policy', { historySeconds });
}

/** The sanitized diagnostics document. Nothing is saved backend-side: the UI
 *  shows its `fields` list for consent and writes the file itself. */
export function resourcesExport(): Promise<ResourceExport> {
  return invoke<ResourceExport>('resources_export');
}

/** Coordinates of the local agent hook server (null until it's listening). */
export function getHookInfo(): Promise<HookServerInfo | null> {
  return invoke<HookServerInfo | null>('get_hook_info');
}

/** The cached last-known agent states (hook reports), to hydrate the sidebar. */
export function agentStates(): Promise<AgentStateEntry[]> {
  return invoke<AgentStateEntry[]>('agent_states');
}

/** Request (or release) keeping the system awake while an agent works. */
export function setPreventSleep(active: boolean): Promise<void> {
  return invoke('set_prevent_sleep', { active });
}

/** Paths of the bundled hook scripts the ADE wrote to `<app-data>/hooks/`
 *  (Phase 4 follow-up, ready-made per-agent hook configs). `null` if the
 *  install-on-startup step failed — the one-click install is then unavailable
 *  but precise hook reporting still works. */
export function getHookInstall(): Promise<HookInstall | null> {
  return invoke<HookInstall | null>('get_hook_install');
}

/** Every agent the ADE can install a reporter for, with its install state and
 *  whether the CLI itself looks present on this machine. The backend registry
 *  is the source of truth for that list — the panel renders whatever it
 *  returns, so wiring a new agent never touches the frontend. */
export function listAgentHooks(): Promise<HookAgentEntry[]> {
  return invoke<HookAgentEntry[]>('list_agent_hooks');
}

/** Install (or refresh) one agent's managed reporter, preserving whatever hooks
 *  the user already had in that agent's config. */
export function installAgentHooks(agent: string): Promise<AgentHooksStatus> {
  return invoke<AgentHooksStatus>('install_agent_hooks', { agent });
}

/** Remove one agent's managed reporter — only ever what the ADE wrote. */
export function uninstallAgentHooks(agent: string): Promise<AgentHooksStatus> {
  return invoke<AgentHooksStatus>('uninstall_agent_hooks', { agent });
}

/** Exactly what the ADE writes into one agent's config, for the "Show config"
 *  disclosure. For OpenCode and Pi — whose reporter *is* a file — its source. */
export function renderAgentHooksConfig(agent: string): Promise<string> {
  return invoke<string>('render_agent_hooks_config', { agent });
}

/** One connected host's hooks, read there by its engine. */
export function hostHooks(hostId: string): Promise<HookAgentEntry[]> {
  return invoke<HookAgentEntry[]>('host_hooks', { hostId });
}

/** Install (`on`) or remove one agent's reporter on a host. */
export function setHostHook(hostId: string, agent: string, on: boolean): Promise<AgentHooksStatus> {
  return invoke<AgentHooksStatus>('host_hook_set', { hostId, agent, on });
}

/** Exactly what the installer writes for one agent on a host. */
export function hostHookConfig(hostId: string, agent: string): Promise<string> {
  return invoke<string>('host_hook_config', { hostId, agent });
}

/** (Re)install the managed hooks for every supported agent at once. */
export function installAllHooks(): Promise<void> {
  return invoke('install_all_hooks');
}

/** Textual content of every bundled hook script (rendered Claude JSON +
 *  the three platform wrappers). `null` if the startup install step failed. */
export function getHookScripts(): Promise<HookScripts | null> {
  return invoke<HookScripts | null>('get_hook_scripts');
}

/** Persist the per-workspace terminal layout (restored on next startup). */
export function setTerminalLayout(layout: SavedTerminalLayout | null): Promise<void> {
  return invoke('set_terminal_layout', { layout });
}

/** Persist the orchestration engine's runs (opaque `Run[]` blob; restored on
 *  next startup so a run survives a restart — spec `02d` §3). */
export function setOrchestrationRuns(runs: SavedRun[]): Promise<void> {
  return invoke('set_orchestration_runs', { runs });
}

// --- Automations (spec 02f) -------------------------------------------------

/** Every saved automation. */
export function automationsList(): Promise<Automation[]> {
  return invoke('automations_list', {});
}

/** Create or update an automation **and** bring its OS task in line. The
 *  `startBoundary` is local wall-clock text we compute here — the backend does
 *  no calendar arithmetic (spec `02f` §2.1). */
export function automationsSave(
  automation: Automation,
  startBoundary: string,
): Promise<SaveResult> {
  return invoke('automations_save', { automation, startBoundary });
}

/** Enable or disable an automation, registering or removing its task to match. */
export function automationsSetEnabled(
  id: string,
  enabled: boolean,
  startBoundary: string,
): Promise<SaveResult> {
  return invoke('automations_set_enabled', { id, enabled, startBoundary });
}

/** Delete an automation, its OS task and its run history. */
export function automationsDelete(id: string): Promise<void> {
  return invoke('automations_delete', { id });
}

/** Add the shipped example automations, once ever. Returns whether anything was
 *  written — the backend owns that decision, so a machine that has already been
 *  offered them (and perhaps deleted them) is left alone. */
export function automationsSeedExamples(examples: Automation[]): Promise<boolean> {
  return invoke('automations_seed_examples', { examples });
}

/** One automation's run history, newest first. */
export function automationsRuns(id: string): Promise<AutomationRun[]> {
  return invoke('automations_runs', { id });
}

/** The directory run records live in (each run is its own file). */
export function automationsRunsDir(): Promise<string> {
  return invoke('automations_runs_dir', {});
}

/** Start a run now — the same headless runner the OS scheduler spawns. */
export function automationsRunNow(id: string): Promise<void> {
  return invoke('automations_run_now', { id });
}

/** What the OS scheduler currently thinks of this automation. */
export function automationsSchedulerStatus(id: string): Promise<SchedulerStatus> {
  return invoke('automations_scheduler_status', { id });
}

/** Whether this platform can schedule a run with the app closed. */
export function automationsSchedulerSupported(): Promise<boolean> {
  return invoke('automations_scheduler_supported', {});
}

// --- Repositories & worktrees ----------------------------------------------

/** List a directory's sub-folders (flagging git repos) for the in-app project
 *  picker. Omit `path` to start at the home directory. */
export function browseDirs(path?: string): Promise<DirListing> {
  return invoke<DirListing>('browse_dirs', { path: path ?? null });
}

/** Point (or clear with no `path`) the in-app folder browser's filesystem watch
 *  at `path`; the backend emits `browse:changed` when a folder is created/removed
 *  directly inside it, so the picker can live-refresh. */
export function browseSetWatch(path?: string | null): Promise<void> {
  return invoke<void>('browse_set_watch', { path: path ?? null });
}

/** Register a git repository by path. */
export function repoAdd(path: string): Promise<RepoData> {
  return invoke<RepoData>('repo_add', { path });
}

/** Remove a registered repository (does not touch disk). */
export function repoRemove(id: string): Promise<void> {
  return invoke('repo_remove', { id });
}

/** List registered repositories. */
export function repoList(): Promise<RepoData[]> {
  return invoke<RepoData[]>('repo_list');
}

/** Re-ask whether a project's folder is a git repository, for a project whose
 *  record still says "plain folder": `git init` in a terminal turns one into a
 *  repository the record does not know about. Resolves to the updated project
 *  when the answer changed (already persisted), `null` when it did not. */
export function repoProbeGit(id: string): Promise<RepoData | null> {
  return invoke<RepoData | null>('repo_probe_git', { id });
}

/** Update a project's display metadata (card `name` and/or `icon`) without
 *  touching the folder on disk. Only the fields present in `changes` are applied
 *  (an omitted field is left unchanged); pass an empty string to reset (`name`
 *  → the folder name, `icon` → the default glyph). */
export function repoUpdate(
  id: string,
  changes: { name?: string; icon?: string | null },
): Promise<RepoData> {
  return invoke<RepoData>('repo_update', {
    id,
    // Tauri omits `undefined` args → the backend sees `None` (leave unchanged);
    // an empty string means "reset". `null` icon (clear) is normalized to "".
    name: changes.name,
    icon: 'icon' in changes ? (changes.icon ?? '') : undefined,
  });
}

/** Set (or clear with null) a per-branch custom icon for a project. */
export function repoSetBranchIcon(
  repoId: string,
  branch: string,
  icon: string | null,
): Promise<RepoData> {
  return invoke<RepoData>('repo_set_branch_icon', { id: repoId, branch, icon });
}

/** Reorder the registered projects to the user's manual arrangement. `orderedIds`
 *  is the desired front-to-back order; any repo omitted keeps its position after
 *  the listed ones, so a stale list never drops a project. Persists the order. */
export function repoReorder(orderedIds: string[]): Promise<void> {
  return invoke('repo_reorder', { orderedIds });
}

/** Set a project's manual worktree order (child worktree paths, front-to-back).
 *  The primary worktree is always shown first regardless. Returns the updated
 *  repo so the caller can reconcile `app.repos`. */
export function setWorktreeOrder(repoId: string, paths: string[]): Promise<RepoData> {
  return invoke<RepoData>('repo_set_worktree_order', { id: repoId, paths });
}

/** Resolve a git project's `origin` remote to its hosting owner/avatar, for the
 *  "use the account avatar" icon option. Null when there's no parseable origin. */
export function repoRemoteOwner(repoId: string): Promise<RemoteOwner | null> {
  return invoke<RemoteOwner | null>('repo_remote_owner', { id: repoId });
}

/** List a repo's local branches + the resolved default base. */
export function branchList(repoId: string): Promise<BranchList> {
  return invoke<BranchList>('branch_list', { repoId });
}

/** The git identity commits are authored with (Settings → Git), read from the
 *  global/system config rather than any open repository. Never rejects: an unset
 *  field comes back `null`, which is itself worth showing — an identity that is
 *  not set is what makes `git commit` fail later. */
export function gitIdentity(): Promise<GitIdentity> {
  return invoke<GitIdentity>('git_identity');
}

/** Where a worktree for `branch` would land, under the settings that apply to
 *  this project. Read-only, so the create dialog can show it while the user
 *  types. Empty string for an empty branch.
 *
 *  The path is deliberately NOT recomputed in the frontend: the layout (managed
 *  root, per-project override, branch sanitizing, WSL mirroring, collision
 *  suffixes) lives once in the backend, and the last time this was mirrored here
 *  the two copies drifted into different folder names. */
export function worktreePreviewPath(repoId: string, branch: string): Promise<string> {
  return invoke<string>('worktree_preview_path', { repoId, branch });
}

/** Registered projects whose folder is not on disk right now, by id.
 *
 *  NOT proof anything was deleted: an unmounted drive, an offline share and a
 *  cloud placeholder all look identical to this. The app marks such a project
 *  and stops polling it — asking git and `gh` about a path that is not there
 *  produces nothing but errors — and never removes it on its own. */
export function reposMissing(): Promise<string[]> {
  return invoke<string[]>('repos_missing');
}

/** Projects whose git bookkeeping still lists worktrees that are gone.
 *  `git worktree list` keeps reporting a worktree after its folder is deleted,
 *  so the sidebar shows checkouts that are not there. */
export function worktreeStaleScan(): Promise<StaleWorktrees[]> {
  return invoke<StaleWorktrees[]>('worktree_stale_scan');
}

/** Drop a project's records for worktrees whose folders are gone
 *  (`git worktree prune`). Removes **records, never files** — the directories
 *  it forgets are already missing. Resolves to whatever is still stale. */
export function worktreePrune(repoId: string): Promise<string[]> {
  return invoke<string[]>('worktree_prune', { repoId });
}

/** How many worktree folders the managed roots hold. Directory counting only —
 *  no git, and no size walk — because this is asked at startup to decide whether
 *  the status bar mentions the folder at all. */
export function worktreeCleanupCount(): Promise<number> {
  return invoke<number>('worktree_cleanup_count');
}

/** Worktrees inside the managed folder that can be cleaned up, plus the ones
 *  blocked by uncommitted work (listed, never removable). Read-only, and it only
 *  ever looks inside the managed roots — a worktree beside its repository is
 *  never listed and never touched. */
export function worktreeCleanupScan(target?: TargetId | null): Promise<WorktreeCleanupCandidate[]> {
  return invoke<WorktreeCleanupCandidate[]>('worktree_cleanup_scan', { target: target ?? null });
}

/** Size on disk of each path, in bytes, in the order asked. Separate from the
 *  scan because walking a checkout's `node_modules` costs more than every git
 *  query in the scan combined — the list appears first, the sizes fill in. */
export function worktreeCleanupSizes(paths: string[], target?: TargetId | null): Promise<number[]> {
  return invoke<number[]>('worktree_cleanup_sizes', { paths, target: target ?? null });
}

/** Remove the given worktrees. Every path is re-verified against a fresh scan
 *  (inside a managed root, still disposable, still clean), so a stale list can
 *  never delete the wrong folder; refusals come back with their reason. */
export function worktreeCleanupRemove(
  paths: string[],
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<WorktreeCleanupOutcome> {
  return invoke<WorktreeCleanupOutcome>('worktree_cleanup_remove', {
    paths,
    target: target ?? null,
    expect: expect ?? null,
  });
}

/** Set (or clear, with `null`) a project's own managed-worktree root, overriding
 *  the global setting for that repository. Returns the updated repo. */
export function repoSetWorktreeRoot(repoId: string, root: string | null): Promise<RepoData> {
  return invoke<RepoData>('repo_set_worktree_root', { repoId, root });
}

/** Create a worktree in a repo. `fromExisting` checks out an existing local/
 *  remote branch (ignoring `base`); otherwise a new `branch` is created from
 *  `base` (omit `base` to let the backend resolve the default base). `path` is an
 *  optional custom worktree directory for this one creation (absolute, not yet
 *  existing); omit it to let the backend place it per the user's settings. */
export function worktreeCreate(
  repoId: string,
  branch: string,
  options: {
    base?: string;
    fromExisting?: boolean;
    path?: string;
    /** Machine this was prepared for. The backend refuses the call when the
     *  project no longer lives there; omitting it authorizes local work only. */
    expect?: TargetExpectation;
  } = {},
): Promise<WorktreeEntry> {
  return invoke<WorktreeEntry>('worktree_create', {
    repoId,
    branch,
    base: options.base ?? null,
    fromExisting: options.fromExisting ?? false,
    path: options.path ?? null,
    expect: options.expect ?? null,
  });
}

/** Remove a worktree. Without `force`, the backend refuses when the worktree has
 *  uncommitted changes (surface the error and offer a forced retry). Branch
 *  cleanup is opt-in via `cleanup` (delete local / remote / force); omit it to
 *  remove only the worktree. Resolves to what happened to each branch. */
export function worktreeRemove(
  repoId: string,
  path: string,
  branch: string | null,
  force: boolean,
  cleanup?: BranchCleanup,
  /** Machine this was prepared for — see `worktreeCreate`. Removal deletes a
   *  working tree and can delete branches, so a stale expectation aborts the
   *  call before any git process starts. */
  expect?: TargetExpectation,
): Promise<RemoveOutcome> {
  return invoke<RemoveOutcome>('worktree_remove', {
    repoId,
    path,
    branch: branch ?? null,
    force,
    cleanup: cleanup ?? null,
    expect: expect ?? null,
  });
}

/** List a repo's worktrees (ADE- and agent-created). */
export function worktreeList(repoId: string): Promise<WorktreeEntry[]> {
  return invoke<WorktreeEntry[]>('worktree_list', { repoId });
}

/** Whether `branch` already landed in its repo's default base — merged outright
 *  or squashed. Read-only: the same check the removal runs on its way to a safe
 *  delete, asked without deleting anything. */
export function branchIntegrated(
  path: string,
  branch: string,
  target?: TargetId | null,
): Promise<boolean> {
  return invoke<boolean>('branch_integrated', { path, branch, target: target ?? null });
}

// --- Remote hosts (SSH) ----------------------------------------------------

/** The `Host` aliases declared in the user's own OpenSSH configuration (and
 *  whatever it `Include`s), so adding a host is picking one instead of retyping
 *  what they already wrote. Read-only; empty when there is no config file. */
export function sshConfigHosts(): Promise<SshConfigAlias[]> {
  return invoke<SshConfigAlias[]>('ssh_config_hosts');
}

/** Resolve one alias to the settings OpenSSH itself would use (`ssh -G`), rather
 *  than reimplementing its precedence rules. Rejects when the alias cannot be
 *  resolved, so we never quietly connect somewhere else. */
export function sshConfigResolve(alias: string): Promise<SshResolvedHost> {
  return invoke<SshResolvedHost>('ssh_config_resolve', { alias });
}

/** The registered remote machines. */
export function sshHostsList(): Promise<SshHost[]> {
  return invoke<SshHost[]>('ssh_hosts_list');
}

/** Register a machine, or update the one already registered for it. Resolves
 *  with `recovered: true` when a previously removed machine's id was reused —
 *  its projects are live again and the user should be told. */
export function sshHostAdd(draft: SshHostDraft): Promise<SshHostAdded> {
  return invoke<SshHostAdded>('ssh_host_add', { draft });
}

/** Forget a machine, remembering enough to give its projects back if it returns.
 *  Resolves `false` when no such host is registered (removing twice is fine). */
export function sshHostRemove(hostId: string): Promise<boolean> {
  return invoke<boolean>('ssh_host_remove', { hostId });
}

/** Record the key the last probe saw, after the user confirmed its fingerprint.
 *  Only valid right after an `unknown` probe — there is deliberately no way to
 *  trust a *changed* key. */
export function sshHostTrust(hostId: string): Promise<boolean> {
  return invoke<boolean>('ssh_host_trust', { hostId });
}

/** Open an authenticated session on a host and keep it. Idempotent: a host that
 *  is already connected reports that rather than connecting twice. `secret` is
 *  passed on a retry, after the app asked for a password or a passphrase; the
 *  backend keeps it in memory for this session of the app, never on disk. */
export function sshHostConnect(hostId: string, secret?: SshSecret): Promise<SshConnectReport> {
  return invoke<SshConnectReport>('ssh_host_connect', { hostId, secret: secret ?? null });
}

/** Answer the questions a host's second factor asked (`needsAnswers`), on the
 *  connection that is waiting for them. */
export function sshHostAnswer(hostId: string, answers: string[]): Promise<SshConnectReport> {
  return invoke<SshConnectReport>('ssh_host_answer', { hostId, answers });
}

/** Give up on a connection waiting for second-factor answers. */
export function sshHostCancel(hostId: string): Promise<boolean> {
  return invoke<boolean>('ssh_host_cancel', { hostId });
}

/** Replace the key on file for a host whose key changed, after the person
 *  confirmed the change is theirs. The old entries are backed up first. */
export function sshHostReplaceKey(hostId: string): Promise<boolean> {
  return invoke<boolean>('ssh_host_replace_key', { hostId });
}

/** Edit a registered host. An imported one only takes a new label: the rest
 *  comes from `~/.ssh/config` at every connect. */
export function sshHostUpdate(hostId: string, draft: SshHostDraft): Promise<SshHost> {
  return invoke<SshHost>('ssh_host_update', { hostId, draft });
}

/** Ask a connected host what it has: OS, home, git, a multiplexer, and the agent
 *  CLIs installed there with their versions. Needs a live session — guessing it
 *  from this machine would offer agents that are not there. */
export function sshHostInventory(hostId: string): Promise<SshHostInventory> {
  return invoke<SshHostInventory>('ssh_host_inventory', { hostId });
}

/** List the folders inside `path` on a connected host. An empty `path` starts at
 *  that machine's home — only it knows where that is. */
/** Pin what carries a host's connection (`auto` lets its configuration
 *  decide). Takes effect at the next connect. */
export function sshHostSetCarrier(hostId: string, carrier: SshCarrier): Promise<SshHost> {
  return invoke<SshHost>('ssh_host_set_carrier', { hostId, carrier });
}

/** What would carry a host if it connected now, and why. */
export function sshHostCarrier(hostId: string): Promise<SshCarrierView> {
  return invoke<SshCarrierView>('ssh_host_carrier', { hostId });
}

export function sshBrowseDirs(hostId: string, path: string): Promise<SshRemoteListing> {
  return invoke<SshRemoteListing>('ssh_browse_dirs', { hostId, path });
}

/** Ask a host what TCP ports it is listening on, right now.
 *
 *  One command on that machine, so it runs when the user asks and never on a
 *  timer — the ports a dev server announces arrive for free through the
 *  `ports:announced` event instead. */
export function sshPortsListening(hostId: string): Promise<ListeningPort[]> {
  return invoke<ListeningPort[]>('ssh_ports_listening', { hostId });
}

/** Bring a port on a host to this machine over its existing connection.
 *
 *  The local port is the same number when it is free; when it is not, the one
 *  actually opened comes back in the answer. Asking twice returns the tunnel
 *  that already exists. */
export function sshForwardOpen(
  hostId: string,
  remotePort: number,
  addresses: string[] = [],
): Promise<ForwardInfo> {
  return invoke<ForwardInfo>('ssh_forward_open', { hostId, remotePort, addresses });
}

/** Close a forward. `false` when there was none — closing twice is a no-op. */
export function sshForwardClose(id: string): Promise<boolean> {
  return invoke<boolean>('ssh_forward_close', { id });
}

/** Every forward that is live right now, on any host. */
export function sshForwards(): Promise<ForwardInfo[]> {
  return invoke<ForwardInfo[]>('ssh_forwards');
}

/** Register a folder that lives on a host as a project. The path is stored the
 *  way that machine spells it; identity is the pair `(host, path)`, so the same
 *  absolute path on two machines is two projects. */
export function sshRepoAdd(hostId: string, path: string): Promise<RepoData> {
  return invoke<RepoData>('ssh_repo_add', { hostId, path });
}

/** Drop a host's session. Resolves `false` when it was not connected. */
export function sshHostDisconnect(hostId: string): Promise<boolean> {
  return invoke<boolean>('ssh_host_disconnect', { hostId });
}

/** The host ids with a live session, so the UI can show what is connected
 *  without reaching out to anything. */
export function sshHostsResumable(): Promise<string[]> {
  return invoke<string[]>('ssh_hosts_resumable');
}

/** A host's connection, step by step — the host page's check. Never signs in
 *  to find out; the steps that need a session wait for one. */
export function sshHostDoctor(hostId: string): Promise<HostDoctor> {
  return invoke<HostDoctor>('ssh_host_doctor', { hostId });
}

/** The terminals a connected host's engine holds, newest first — including ones
 *  no tab of this window shows. */
export function sshHostSessions(hostId: string): Promise<HostSession[]> {
  return invoke<HostSession[]>('ssh_host_sessions', { hostId });
}

/** End one terminal a host's engine holds, and whatever runs in it. Fenced. */
export function sshHostSessionEnd(
  hostId: string,
  session: number,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('ssh_host_session_end', { hostId, session, expect: expect ?? null });
}

/** A host's own bridge, as its engine sees it (`02g` §5.18). */
export function hostBridgeStatus(hostId: string): Promise<HostBridgeState> {
  return invoke<HostBridgeState>('host_bridge_status', { hostId });
}

/** Install the bridge into the host account, then keep it running. Fenced. */
export function hostBridgeInstall(
  hostId: string,
  expect?: TargetExpectation,
): Promise<HostBridgeInstalled> {
  return invoke<HostBridgeInstalled>('host_bridge_install', { hostId, expect: expect ?? null });
}

/** Whether the host's engine keeps its bridge running. Fenced. */
export function hostBridgeSupervise(
  hostId: string,
  on: boolean,
  expect?: TargetExpectation,
): Promise<HostBridgeState> {
  return invoke<HostBridgeState>('host_bridge_supervise', { hostId, on, expect: expect ?? null });
}

/** Open or close the host bridge's LAN listener. Fenced. */
export function hostBridgeSetLan(
  hostId: string,
  on: boolean,
  expect?: TargetExpectation,
): Promise<HostBridgeState> {
  return invoke<HostBridgeState>('host_bridge_set_lan', { hostId, on, expect: expect ?? null });
}

/** The hosts with a live session, and which incarnation each one is. */
export function sshHostsConnected(): Promise<SshHostSession[]> {
  return invoke<SshHostSession[]>('ssh_hosts_connected');
}

// --- Filesystem: file tree + editor ----------------------------------------

// Every `fs_*` call below names the machine it is for: `target` is this one
// when absent, or a host, whose files its engine serves. A mutation on a host
// carries `expect` — the machine and connection the caller prepared it for —
// and the backend refuses it when that no longer holds. `$lib/fsRouter` is the
// one caller that builds those.

/** List the immediate children of a directory (sub-dirs first, then files) for
 *  the file-tree tab. Lazy — called per folder on expand. */
export function fsListDir(path: string, target?: TargetId | null): Promise<FsEntry[]> {
  return invoke<FsEntry[]>('fs_list_dir', { path, target: target ?? null });
}

/** Read a single text file for the editor (binary / too-large guards in flags). */
export function fsReadFile(path: string, target?: TargetId | null): Promise<FileContent> {
  return invoke<FileContent>('fs_read_file', { path, target: target ?? null });
}

/** Read a previewable file (image/PDF) as an inline `data:<mime>;base64,…`
 *  URL. Rejects other types and oversized files. */
export function fsReadDataUrl(path: string, target?: TargetId | null): Promise<string> {
  return invoke<string>('fs_read_data_url', { path, target: target ?? null });
}

/** Overwrite a file with the editor's content (atomic on the backend, keeping
 *  the file's mode). */
export function fsWriteFile(
  path: string,
  content: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('fs_write_file', { path, content, target: target ?? null, expect: expect ?? null });
}

/** Rename a file on disk to a new bare file name, keeping it in the same folder.
 *  Returns the new absolute, forward-slash path. Rejects path separators,
 *  traversal, and clobbering an existing sibling. */
export function fsRename(
  path: string,
  newName: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<string> {
  return invoke<string>('fs_rename', {
    path,
    newName,
    target: target ?? null,
    expect: expect ?? null,
  });
}

/** Whether `path` currently exists on disk. Used by the boot reconciler to drop
 *  restored terminal workspaces whose worktree folder is gone. */
export function fsPathExists(path: string): Promise<boolean> {
  return invoke<boolean>('fs_path_exists', { path });
}

/** Whether `path` is a folder (false for a file or a missing path). The chat
 *  composer asks it of a dropped path: a folder is written as its path. */
export function fsIsDir(path: string): Promise<boolean> {
  return invoke<boolean>('fs_is_dir', { path });
}

/** Read the terminal scrollback-snapshot sidecar (sid → serialized ANSI), or
 *  null when absent/corrupt — restore then proceeds without scrollback. */
export function termBuffersGet(): Promise<Record<string, string> | null> {
  return invoke<Record<string, string> | null>('term_buffers_get');
}

/** Overwrite the terminal scrollback-snapshot sidecar (atomic on the backend).
 *  Written on workspace sleep and window close — never on the layout hot path. */
export function termBuffersSet(buffers: Record<string, string>): Promise<void> {
  return invoke('term_buffers_set', { buffers });
}

/** Create a new empty file at `path` inside directory `dir` (file tree "New
 *  File"). `path` is a bare name or a VSCode-style intercalated relative path
 *  (`sub/dir/file.js`) whose parent segments are created as folders; the leaf
 *  must not already exist. Returns the new absolute, forward-slash path. */
export function fsCreateFile(
  dir: string,
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<string> {
  return invoke<string>('fs_create_file', { dir, path, target: target ?? null, expect: expect ?? null });
}

/** Create a new empty directory at `path` inside `dir` (file tree "New Folder").
 *  Same intercalated-path / no-clobber guards as {@link fsCreateFile}, with every
 *  segment created as a folder. */
export function fsCreateDir(
  dir: string,
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<string> {
  return invoke<string>('fs_create_dir', { dir, path, target: target ?? null, expect: expect ?? null });
}

/** The file tree's "Delete": to the OS trash on this machine (recoverable), for
 *  good on a host, which has none — the dialog says which. Refuses a filesystem
 *  root either way. */
export function fsDelete(
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('fs_delete', { path, target: target ?? null, expect: expect ?? null });
}

/** Duplicate a single file next to itself under a unique "… copy" name (file tree
 *  "Duplicate"). Directories are refused. Returns the new absolute path. */
export function fsDuplicate(
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<string> {
  return invoke<string>('fs_duplicate', { path, target: target ?? null, expect: expect ?? null });
}

/** Project-wide filename search for the Files tab: recursively find files under
 *  `root` whose relative path matches every whitespace token of `query`. Honors
 *  `.gitignore` and skips `.git`; `includeHidden` surfaces dotfiles; `filters`
 *  narrows by include/exclude globs; `limit` caps the results (`truncated` flags
 *  an over-cap walk). */
export function fsSearchFiles(
  root: string,
  query: string,
  includeHidden: boolean,
  filters: SearchFilters,
  limit: number,
  target?: TargetId | null,
): Promise<FileSearch> {
  return invoke<FileSearch>('fs_search_files', {
    root,
    query,
    includeHidden,
    filters,
    limit,
    target: target ?? null,
  });
}

/** Project-wide **content** search for the Files tab: find the lines under `root`
 *  matching `query` (its text plus the case / whole-word / regex modes). Walks
 *  with the same gitignore rules and `filters` as [`fsSearchFiles`]; binary,
 *  oversized and unreadable files are skipped. `limit` caps total matches.
 *  Rejects with `SEARCH_INVALID` when the pattern doesn't parse. */
export function fsSearchContent(
  root: string,
  query: ContentQuery,
  includeHidden: boolean,
  filters: SearchFilters,
  limit: number,
  target?: TargetId | null,
): Promise<ContentSearch> {
  return invoke<ContentSearch>('fs_search_content', {
    root,
    query,
    includeHidden,
    filters,
    limit,
    target: target ?? null,
  });
}

/** The current conversation (title + coarse status) of the Zero agent running in
 *  `cwd` (a worktree path), read from Zero's on-disk session metadata. `null` when
 *  no matching session exists. Powers the Zero row in the left-panel agent view. */
export function zeroSession(cwd: string): Promise<ZeroSession | null> {
  return invoke<ZeroSession | null>('zero_session', { cwd });
}

/** Download an image from an http(s) URL into an inline `data:` URL (fetched in
 *  the backend to sidestep CORS). Icon/avatar reads keep their 5 MiB cap;
 *  document previews opt into the bounded 25 MiB preview cap. */
export function imageFetchDataUrl(
  url: string,
  purpose: 'icon' | 'preview' = 'icon',
): Promise<string> {
  return invoke<string>('image_fetch_data_url', { url, preview: purpose === 'preview' });
}

/** Reveal a path in the OS file manager (Explorer / Finder / etc.). */
export function revealPath(path: string): Promise<void> {
  return invoke('reveal_path', { path });
}

/** Detect the installed GUI editors/IDEs on this machine (a PATH probe plus a
 *  per-OS install-location scan), for the "Open with" menus. */
export function editorsDetect(): Promise<DetectedEditor[]> {
  return invoke<DetectedEditor[]>('editors_detect');
}

/** The platform's native plain-text editor (Notepad / TextEdit / a Linux editor),
 *  offered for text files. `null` when none is found. */
export function nativeTextEditor(): Promise<NativeEditor | null> {
  return invoke<NativeEditor | null>('native_text_editor');
}

/** Launch `path` (a folder or file) in an external editor — `command` (a detected
 *  editor's PATH command or a user-configured one) + `args`, with `path` last. */
export function openInEditor(command: string, args: string[], path: string): Promise<void> {
  return invoke('open_in_editor', { command, args, path });
}

// --- Integrated browser ----------------------------------------------------
// Each workspace owns at most one browser page: a child webview inside the main
// window (a real system webview, so it loads any site and has DevTools), placed
// by the frontend over the browser panel's slot. `openUrl` is the single
// decision point for links: in-app / OS browser / ask. Bounds are CSS (logical)
// px relative to the main window's content area. See `src-tauri/src/browser/`.

/** Route a URL per the user's browser settings (in-app / OS browser / ask). */
export function openUrl(url: string): Promise<void> {
  return invoke('open_url', { url });
}

/** Open a URL in the OS default browser unconditionally (ignores the policy). */
export function openExternal(url: string): Promise<void> {
  return invoke('open_external', { url });
}

/** A panel slot, in CSS px relative to the main window's content. */
export interface BrowserBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What a workspace's browser page is (mirrors `browser::host::SessionState`). */
export interface BrowserPageState {
  workspace: string;
  live: boolean;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean | null;
  canGoForward: boolean | null;
  zoom: number;
  visible: boolean;
  generation: number;
}

/** Open (or navigate) a workspace's page, creating it on first use. */
export function browserOpen(
  workspace: string,
  url: string,
  bounds: BrowserBounds,
  visible: boolean,
): Promise<BrowserPageState> {
  return invoke('browser_open', { workspace, url, bounds, visible });
}

/** Navigate a workspace's page. */
export function browserNavigate(workspace: string, url: string): Promise<void> {
  return invoke('browser_navigate', { workspace, url });
}

/** Place a workspace's page over the panel slot. */
export function browserSetBounds(workspace: string, bounds: BrowserBounds): Promise<void> {
  return invoke('browser_set_bounds', { workspace, bounds });
}

/** Show or hide a workspace's page. */
export function browserSetVisible(workspace: string, visible: boolean): Promise<BrowserPageState> {
  return invoke('browser_set_visible', { workspace, visible });
}

export function browserBack(workspace: string): Promise<void> {
  return invoke('browser_back', { workspace });
}

export function browserForward(workspace: string): Promise<void> {
  return invoke('browser_forward', { workspace });
}

/** Reload; `hard` bypasses the cache where the engine allows it. */
export function browserReload(workspace: string, hard = false): Promise<void> {
  return invoke('browser_reload', { workspace, hard });
}

export function browserStop(workspace: string): Promise<void> {
  return invoke('browser_stop', { workspace });
}

/** Set a page's zoom factor (1 = 100 %; clamped by the backend). */
export function browserZoom(workspace: string, zoom: number): Promise<BrowserPageState> {
  return invoke('browser_zoom', { workspace, zoom });
}

/** Toggle a page's web DevTools. */
export function browserDevtools(workspace: string): Promise<void> {
  return invoke('browser_devtools', { workspace });
}

/** Re-read what the engine does not push (in-page URL changes, history). */
export function browserRefresh(workspace: string): Promise<BrowserPageState> {
  return invoke('browser_refresh', { workspace });
}

/** Close a workspace's page. */
export function browserClose(workspace: string): Promise<void> {
  return invoke('browser_close', { workspace });
}

/** Something an agent wants to do in a page that needs the person's OK
 *  (mirrors `browser::approval::ApprovalRequest`). */
export interface BrowserApproval {
  id: string;
  workspace: string;
  agent: string;
  action: "read" | "screenshot" | "console" | "click" | "type" | "press" | "scroll";
  risk: "low" | "medium" | "high" | null;
  host: string;
  url: string;
  /** `once` (this action) or `site` (the whole site may be allowed). */
  scope: "once" | "site";
  target: string | null;
  detail: string | null;
}

/** Answer an approval: this action, the whole site (for `site` requests), or no. */
export function browserApprovalAnswer(id: string, answer: "once" | "site" | "deny"): Promise<void> {
  return invoke('browser_approval_answer', { id, answer });
}

/** Every approval still waiting (re-sync after a frontend reload). */
export function browserApprovals(): Promise<BrowserApproval[]> {
  return invoke('browser_approvals');
}

/** A still image of what a page shows now (`data:` URL), for the slot while
 *  an overlay covers it. Rejects where the platform cannot capture. */
export function browserCapture(workspace: string): Promise<string> {
  return invoke('browser_capture', { workspace });
}

/** Every live page (re-sync after a frontend reload). */
export function browserSessions(): Promise<BrowserPageState[]> {
  return invoke('browser_sessions');
}

/** Browser-control MCP coordinates + supported-agent catalog for Settings →
 *  Browser (the live `/mcp` endpoint + token for the copy-paste snippet). With
 *  an `ssh:<host>` target, the catalog a launch on that host needs — reached
 *  through its engine — rather than this machine's. */
export function mcpInfo(target?: string): Promise<McpInfo> {
  return invoke('mcp_info', target ? { target } : {});
}

/** Set (or clear with `null`) the worktree root the filesystem watcher follows.
 *  The backend then emits `fs:changed` as files under it change on disk. With a
 *  host `target`, the folder is watched **there** by the host's engine, and its
 *  changes arrive as the same event carrying that target. */
/** Watch the git directory of exactly these local projects (their main
 *  worktree paths); answers the ones now watched. Each change arrives as a
 *  `git:repo-changed` event naming the project's path. */
export function gitWatchRepos(repos: string[]): Promise<string[]> {
  return invoke('git_watch_repos', { repos });
}

export function fsSetWatch(path: string | null, target?: TargetId | null): Promise<void> {
  return invoke('fs_set_watch', { path, target: target ?? null });
}

// --- Git status, diffs & staging (right-panel review) ----------------------
//
// Every call names the machine its worktree is on: `target` is this one when
// absent, or a host, whose engine runs the same git there. A mutation on a host
// carries `expect` and is refused when it no longer holds; `$lib/gitRouter`
// is the one caller that builds those.

/** Working-tree-vs-HEAD diff for one file, for the editor's change gutter.
 *  Empty for a clean or untracked file. */
export function gitDiffHead(path: string, file: string, target?: TargetId | null): Promise<string> {
  return invoke<string>('git_diff_head', { path, file, target: target ?? null });
}

/** Everything the Changes tab draws about a worktree, in one answer.
 *  `isRepo: false` means *not a repository*, never "clean". */
export function gitReview(path: string, target?: TargetId | null): Promise<GitReview> {
  return invoke<GitReview>('git_review', { path, target: target ?? null });
}

/** A worktree's branch and its row counts. `isRepo: false` means *not read*,
 *  never "clean". */
export function gitRepoStatus(path: string, target?: TargetId | null): Promise<RepoStatus> {
  return invoke<RepoStatus>('git_repo_status', { path, target: target ?? null });
}

/** Per-file added/deleted line counts vs HEAD, on this machine — what the
 *  status watcher's snapshot refreshes (a host's arrive in `gitReview`). */
export function gitNumstat(path: string): Promise<FileNumstat[]> {
  return invoke<FileNumstat[]>('git_numstat', { path });
}

/** Unified diff for one file (`staged` = index-vs-HEAD, else worktree-vs-index). */
export function gitDiff(
  path: string,
  file: string,
  staged: boolean,
  target?: TargetId | null,
): Promise<string> {
  return invoke<string>('git_diff', { path, file, staged, target: target ?? null });
}

/** Before/after image versions for a changed image file (base64), for the visual
 *  diff viewer. `staged` mirrors `gitDiff`. */
export function gitImageDiff(
  path: string,
  file: string,
  staged: boolean,
  target?: TargetId | null,
): Promise<ImageDiff> {
  return invoke<ImageDiff>('git_image_diff', { path, file, staged, target: target ?? null });
}

/** Stage one file. */
export function gitStage(
  path: string,
  file: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_stage', { path, file, target: target ?? null, expect: expect ?? null });
}

/** Unstage one file. */
export function gitUnstage(
  path: string,
  file: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_unstage', { path, file, target: target ?? null, expect: expect ?? null });
}

/** Stage every change. */
export function gitStageAll(
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_stage_all', { path, target: target ?? null, expect: expect ?? null });
}

/** Unstage everything. */
export function gitUnstageAll(
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_unstage_all', { path, target: target ?? null, expect: expect ?? null });
}

/** Discard a file's local changes (tracked → restore HEAD; untracked → delete). */
export function gitDiscard(
  path: string,
  file: string,
  untracked: boolean,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_discard', {
    path,
    file,
    untracked,
    target: target ?? null,
    expect: expect ?? null,
  });
}

/** Apply a single-hunk unified-diff patch to stage/unstage/discard it. `cached`
 *  targets the index; `reverse` reverses the patch (unstage / discard). */
export function gitApply(
  path: string,
  patch: string,
  cached: boolean,
  reverse: boolean,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_apply', {
    path,
    patch,
    cached,
    reverse,
    target: target ?? null,
    expect: expect ?? null,
  });
}

/** Commit the staged changes with `message`. With `amend`, rewrites the current
 *  HEAD commit instead of creating a new one. With `signOff`, appends a
 *  `Signed-off-by:` trailer using the configured git identity. */
export function gitCommit(
  path: string,
  message: string,
  amend = false,
  signOff = false,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_commit', {
    path,
    message,
    amend,
    signOff,
    target: target ?? null,
    expect: expect ?? null,
  });
}

/** List the worktree's commit history (newest first), `limit` commits from
 *  `skip`. Powers the History tab + branch graph. */
export function gitLog(
  path: string,
  limit: number,
  skip: number,
  target?: TargetId | null,
): Promise<CommitInfo[]> {
  return invoke<CommitInfo[]>('git_log', { path, limit, skip, target: target ?? null });
}

/** Unified diff a single commit introduced (vs its first parent). */
export function gitShow(path: string, hash: string, target?: TargetId | null): Promise<string> {
  return invoke<string>('git_show', { path, hash, target: target ?? null });
}

/** Set (or clear) the worktree the backend watcher polls for live status. */
export function gitSetWatch(path: string | null): Promise<void> {
  return invoke('git_set_watch', { path });
}

/** Fetch the current branch's remote and return the refreshed working-tree
 *  status (ahead/behind now reflect the server), so the user can see whether
 *  there are new upstream commits to pull. */
export function gitFetch(
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<WorktreeStatus> {
  return invoke<WorktreeStatus>('git_fetch', { path, target: target ?? null, expect: expect ?? null });
}

/** Push the current branch. On a host it runs there, with that machine's
 *  credentials and the agent this connection forwards. */
export function gitPush(
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_push', { path, target: target ?? null, expect: expect ?? null });
}

/** Pull fast-forward-only. */
export function gitPull(
  path: string,
  target?: TargetId | null,
  expect?: TargetExpectation,
): Promise<void> {
  return invoke('git_pull', { path, target: target ?? null, expect: expect ?? null });
}

/** Draft a commit message for the worktree's staged changes using the configured
 *  AI agent (Settings → AI commit). Rejects when disabled/unconfigured, nothing
 *  is staged, or the agent fails/times out. On a host the agent runs there, in
 *  the worktree; this machine drafts it only when the host lacks the agent. */
export function generateCommitMessage(path: string, target?: TargetId | null): Promise<string> {
  return invoke<string>('git_generate_commit_message', { path, target: target ?? null });
}

/** Name an agent conversation from its opening exchange, using that session's own
 *  CLI on its cheapest model — on the machine the session runs on (a host's
 *  session is named by that host's agent). Best-effort: callers ignore a
 *  rejection and keep whatever label the session already had. */
export function generateConversationTitle(
  agentId: string,
  transcript: string,
  cwd: string,
  target?: string | null,
): Promise<string> {
  return invoke<string>('generate_conversation_title', {
    agentId,
    transcript,
    cwd,
    target: target && target !== 'local' ? target : null,
  });
}

/** Which of the supported AI-commit agents are
 *  installed in a runnable shape, so the picker offers only those. */
export function aiCommitAgents(): Promise<string[]> {
  return invoke<string[]>('ai_commit_agents');
}

/** The models offered by `agentId` for AI commit messages (static for
 *  Claude, or a live CLI query for OpenCode/Pi/Codex/Antigravity/Grok). */
export function aiCommitModels(agentId: string): Promise<AgentModel[]> {
  return invoke<AgentModel[]>('ai_commit_models', { agentId });
}

/** Captured result of a headless (print-mode) agent run: raw output + the
 *  verified process exit code (`null` if terminated by a signal). */
export interface HeadlessResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
}

/** Run an agent headless (print-mode) for one orchestration-run step: drive the
 *  installed CLI non-interactively against `prompt` in `cwd`, capturing its full
 *  stdout + a verified exit code (the engine's completion signal). `model` empty
 *  → the CLI's default; `timeoutMs` overrides the backend default. */
export function agentRunHeadless(
  agent: string,
  model: string,
  prompt: string,
  cwd: string,
  timeoutMs?: number,
  jobId?: string,
  /** The machine `cwd` is on; a host's `ssh:<id>` runs it there. */
  target?: string,
): Promise<HeadlessResult> {
  return invoke<HeadlessResult>('agent_run_headless', {
    agent,
    model,
    prompt,
    cwd,
    timeoutMs: timeoutMs ?? null,
    jobId: jobId ?? null,
    target: target && target !== 'local' ? target : null,
  });
}

/** End a named headless run and the whole process tree under it. Resolves to
 *  whether a run by that name was in flight — a cancel that lands after the run
 *  finished is a race, not an error. Without this, stopping a run only stopped
 *  the engine: the agent it had already started kept working and kept spending. */
export function agentCancelJob(jobId: string): Promise<boolean> {
  return invoke<boolean>('agent_cancel_job', { jobId });
}

// --- Auto-updater (Settings → Updates) -------------------------------------

/** The full human-facing app version for display (e.g. `0.0.5-alpha.20260628`).
 *  Unlike `@tauri-apps/api/app`'s `getVersion()` (the numeric MSI-safe base CI
 *  bundles, e.g. `0.0.5`), this is the full release name CI injects at build
 *  time; falls back to the crate version for local/dev builds. */
export function appVersion(): Promise<string> {
  return invoke<string>('app_version');
}

/** Check the configured release channel for a newer version. Resolves to `null`
 *  when the app is up to date. Downloads nothing. */
export function updaterCheck(): Promise<UpdateInfo | null> {
  return invoke<UpdateInfo | null>('updater_check');
}

/** Download the available update in the background, staging it for install.
 *  Emits `updater:download-progress` while running and `updater:downloaded` on
 *  success; resolves to the downloaded version's info. */
export function updaterDownload(): Promise<UpdateInfo> {
  return invoke<UpdateInfo>('updater_download');
}

/** The staged (downloaded-but-not-installed) update version, or `null`. */
export function updaterStaged(): Promise<string | null> {
  return invoke<string | null>('updater_staged');
}

/** Drop a staged download without installing it, freeing the installer bytes the
 *  backend holds in memory. Resolves to the discarded version, or `null` when
 *  nothing was staged. Used when a check supersedes a staged update: those bytes
 *  can no longer be installed, so the app stops paying for them. */
export function updaterDiscardStaged(): Promise<string | null> {
  return invoke<string | null>('updater_discard_staged');
}

/** Apply the staged update and restart into the new version. **Stops every
 *  running agent** (the app restarts) — call only when it's safe to do so. */
export function updaterInstall(): Promise<void> {
  return invoke('updater_install');
}

// --- Source providers (GitHub `gh`, GitLab `glab`; see src-tauri/src/source/) --
// Every call names a neutral operation; the backend resolves which provider the
// worktree's `origin` belongs to. No token ever crosses this boundary.

/** A provider's sign-in status (never the token). */
export function sourceStatus(provider: SourceProviderId): Promise<SourceProviderStatus> {
  return invoke<SourceProviderStatus>('source_status', { provider });
}

/** The worktree's source context (provider, repository, branch, the branch's
 *  change request, capabilities). `null` when `origin` is missing or not a
 *  network remote; `provider: null` for a host no signed-in CLI claims. */
export function sourceContext(worktreePath: string): Promise<SourceContext | null> {
  return invoke<SourceContext | null>('source_context', { worktreePath });
}

/** Whether a project-scoped number names a change request or a work item. */
export function sourceItemKind(worktreePath: string, number: string): Promise<ItemKind> {
  return invoke<ItemKind>('source_item_kind', { worktreePath, number });
}

/** List change requests. `state` is `open|closed|merged|all`. */
export function sourceChangeList(
  worktreePath: string,
  state: string,
  search: string | null,
  limit: number,
): Promise<ChangeRequestListItem[]> {
  return invoke<ChangeRequestListItem[]>('source_change_list', { worktreePath, state, search, limit });
}

/** Full detail for one change request. */
export function sourceChangeView(worktreePath: string, number: string): Promise<ChangeRequestDetail> {
  return invoke<ChangeRequestDetail>('source_change_view', { worktreePath, number });
}

/** The unified diff of a change request. */
export function sourceChangeDiff(worktreePath: string, number: string): Promise<string> {
  return invoke<string>('source_change_diff', { worktreePath, number });
}

/** The timeline of a change request or work item. */
export function sourceTimeline(
  worktreePath: string,
  kind: ItemKind,
  number: string,
): Promise<TimelineEvent[]> {
  return invoke<TimelineEvent[]>('source_timeline', { worktreePath, kind, number });
}

/** Unresolved review threads of a change request (capped). Read-only. */
export function sourceReviewThreads(worktreePath: string, number: string): Promise<ReviewThread[]> {
  return invoke<ReviewThread[]>('source_review_threads', { worktreePath, number });
}

/** Create a change request; resolves to its URL. `options.base`/`head` pick the
 *  branches (omitted = the default branch / the checked-out branch). */
export function sourceChangeCreate(
  worktreePath: string,
  options: ChangeRequestCreateOptions,
): Promise<string> {
  return invoke<string>('source_change_create', { worktreePath, options });
}

/** Branch candidates for the create form: local branches (head), `origin`
 *  branches (base), the default base and the checked-out branch. */
export function sourceBranches(worktreePath: string): Promise<BranchCandidates> {
  return invoke<BranchCandidates>('source_branches', { worktreePath });
}

/** Comment on a change request's conversation. */
export function sourceChangeComment(worktreePath: string, number: string, body: string): Promise<void> {
  return invoke('source_change_comment', { worktreePath, number, body });
}

/** Submit a review verdict (`approve|request-changes|comment`). */
export function sourceChangeReview(
  worktreePath: string,
  number: string,
  verb: string,
  body: string | null,
): Promise<void> {
  return invoke('source_change_review', { worktreePath, number, verb, body });
}

/** Merge a change request, or arm auto-merge for it (head-guarded). */
export function sourceChangeMerge(
  worktreePath: string,
  number: string,
  options: MergeOptions,
): Promise<void> {
  return invoke('source_change_merge', { worktreePath, number, options });
}

/** Edit a change request's title and/or body; a `null` field is left untouched. */
export function sourceChangeEdit(
  worktreePath: string,
  number: string,
  title: string | null,
  body: string | null,
): Promise<void> {
  return invoke('source_change_edit', { worktreePath, number, title, body });
}

/** Edit a work item's title and/or body; a `null` field is left untouched. */
export function sourceWorkItemEdit(
  worktreePath: string,
  number: string,
  title: string | null,
  body: string | null,
): Promise<void> {
  return invoke('source_work_item_edit', { worktreePath, number, title, body });
}

/** Bring a change request's branch up to date with its base. */
export function sourceChangeUpdateBranch(
  worktreePath: string,
  number: string,
  rebase: boolean,
): Promise<void> {
  return invoke('source_change_update_branch', { worktreePath, number, rebase });
}

/** Mark a change request ready for review, or (`undo`) draft again. */
export function sourceChangeReady(worktreePath: string, number: string, undo = false): Promise<void> {
  return invoke('source_change_ready', { worktreePath, number, undo });
}

/** Turn off a change request's armed auto-merge. */
export function sourceChangeDisableAutoMerge(worktreePath: string, number: string): Promise<void> {
  return invoke('source_change_disable_auto_merge', { worktreePath, number });
}

/** The merge policy for `base` plus the change request's live state. */
export function sourceMergeInfo(
  worktreePath: string,
  number: string,
  base: string,
): Promise<MergeInfo> {
  return invoke<MergeInfo>('source_merge_info', { worktreePath, number, base });
}

/** Close a change request without merging (`open: false`) or reopen it. */
export function sourceChangeSetOpen(worktreePath: string, number: string, open: boolean): Promise<void> {
  return invoke('source_change_set_open', { worktreePath, number, open });
}

/** Check out a change request into a new worktree that tracks its head (a
 *  fork's branch through a named remote). `branch` names it. */
export function sourceChangeCheckout(
  repoId: string,
  number: string,
  branch?: string | null,
): Promise<ChangeCheckout> {
  return invoke<ChangeCheckout>('source_change_checkout', {
    repoId,
    number,
    branch: branch ?? null,
  });
}

/** List work items. `state` is `open|closed|all`. */
export function sourceWorkItemList(
  worktreePath: string,
  state: string,
  search: string | null,
  limit: number,
): Promise<WorkItemListItem[]> {
  return invoke<WorkItemListItem[]>('source_work_item_list', { worktreePath, state, search, limit });
}

/** Full detail for one work item. */
export function sourceWorkItemView(worktreePath: string, number: string): Promise<WorkItemDetail> {
  return invoke<WorkItemDetail>('source_work_item_view', { worktreePath, number });
}

/** Comment on a work item. */
export function sourceWorkItemComment(
  worktreePath: string,
  number: string,
  body: string,
): Promise<void> {
  return invoke('source_work_item_comment', { worktreePath, number, body });
}

/** Close (`open: false`) or reopen a work item. */
export function sourceWorkItemSetOpen(worktreePath: string, number: string, open: boolean): Promise<void> {
  return invoke('source_work_item_set_open', { worktreePath, number, open });
}

/** File a work item; resolves to its URL. */
export function sourceWorkItemCreate(
  worktreePath: string,
  title: string,
  body: string,
  labels: string[] = [],
  assignees: string[] = [],
): Promise<string> {
  return invoke<string>('source_work_item_create', {
    worktreePath,
    title,
    body,
    labels,
    assignees,
  });
}

/** The repository's labels. */
export function sourceLabels(worktreePath: string): Promise<Label[]> {
  return invoke<Label[]>('source_labels', { worktreePath });
}

/** People assignable in the worktree's repository. */
export function sourceAssignees(worktreePath: string): Promise<string[]> {
  return invoke<string[]>('source_assignees', { worktreePath });
}

/** Request reviews on a change request. */
export function sourceChangeAddReviewers(
  worktreePath: string,
  number: string,
  logins: string[],
): Promise<void> {
  return invoke('source_change_add_reviewers', { worktreePath, number, logins });
}

/** Start work on a work item in a new worktree (a provider-linked branch where
 *  the provider links them, else a local branch). `branch` names it. */
export function sourceWorkItemDevelop(
  repoId: string,
  number: string,
  branch?: string | null,
): Promise<WorktreeEntry> {
  return invoke<WorktreeEntry>('source_work_item_develop', {
    repoId,
    number,
    branch: branch ?? null,
  });
}

/** Recent pipeline runs (optionally for a branch). */
export function sourcePipelineList(
  worktreePath: string,
  branch: string | null,
  limit: number,
): Promise<PipelineRun[]> {
  return invoke<PipelineRun[]>('source_pipeline_list', { worktreePath, branch, limit });
}

/** A run's log (`failed` = failed jobs only). */
export function sourcePipelineLog(
  worktreePath: string,
  runId: string,
  failed: boolean,
): Promise<string> {
  return invoke<string>('source_pipeline_log', { worktreePath, runId, failed });
}

/** Re-run a run (`failed` = only failed jobs). */
export function sourcePipelineRerun(
  worktreePath: string,
  runId: string,
  failed: boolean,
): Promise<void> {
  return invoke('source_pipeline_rerun', { worktreePath, runId, failed });
}

/** Cancel a running run. */
export function sourcePipelineCancel(worktreePath: string, runId: string): Promise<void> {
  return invoke('source_pipeline_cancel', { worktreePath, runId });
}

/** The provider's API quota (providers with `capabilities.rateLimit`). */
export function sourceRateLimit(provider: SourceProviderId): Promise<RateLimit> {
  return invoke<RateLimit>('source_rate_limit', { provider });
}

/** Unread notifications (providers with `capabilities.notifications`). */
export function sourceNotificationsCount(provider: SourceProviderId): Promise<number> {
  return invoke<number>('source_notifications_count', { provider });
}

/** Clone a repository with the provider's CLI; resolves to the destination. */
export function sourceClone(provider: SourceProviderId, repo: string, dest: string): Promise<string> {
  return invoke<string>('source_clone', { provider, repo, dest });
}

/** Draft a change-request description via a local CLI agent, from the diff
 *  against `base` — the branch it targets. The agent/model/language/instructions
 *  come from `AppSettings.sourceControl`, read on the backend (like
 *  `generateCommitMessage`), so the settings are the only source. */
export function sourceAiDraftDescription(worktreePath: string, base?: string | null): Promise<string> {
  return invoke<string>('source_ai_draft_description', { worktreePath, base: base ?? null });
}

/** Record one line into the app's own log (`<app-data>/logs/`). Used by the
 *  uncaught-error reporter so a frontend failure — the one kind that leaves no
 *  OS crash report — lands on the same timeline as the backend's events. */
export function diagnosticsLog(level: string, source: string, message: string): Promise<void> {
  return invoke<void>('diagnostics_log', { level, source, message });
}

/** Where the log lives, and whether the previous session ended without reaching
 *  its clean exit path (a crash, a force-close, or a kill). */
export function diagnosticsReport(): Promise<DiagnosticsReport> {
  return invoke<DiagnosticsReport>('diagnostics_report');
}
