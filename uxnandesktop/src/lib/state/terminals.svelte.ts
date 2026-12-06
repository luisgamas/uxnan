// Terminal area state (Svelte 5 runes) — per-workspace TabGroup model.
//
// Terminals are grouped into **workspaces**: one per worktree (keyed by its
// path) plus a "Global" space (key `""`) for terminals not tied to a worktree.
// Switching the active workspace shows that worktree's terminals and hides the
// others — but every workspace (and every region/tab) stays mounted, so hidden
// terminals keep streaming losslessly and their PTYs keep running.
//
// Within a workspace the layout is a recursive tree of regions. A `TabGroup` is
// one region with its own tab strip (each tab = one PTY) and "+ New" button; an
// `AreaSplit` divides a region into two with an adjustable ratio. Restructuring
// the tree never remounts xterm or restarts a PTY.

import { tick } from 'svelte';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { diagnosticsLog, termBuffersSet } from '$lib/api';
import { renameOn } from '$lib/fsRouter';
import { sessions } from '$lib/state/sessions.svelte';
import { inheritedCwd } from '$lib/terminalCwd';
import { keyTarget, parseWorkspaceKey, samePath } from '$lib/pathid';
import { isLocalTarget, LOCAL_TARGET, sshHostId, type TargetId } from '$lib/target';
import { registerExternalChangeNotifier } from '$lib/state/externalChangeRegistry';
import { registerFlush } from '$lib/state/flushRegistry';
import { disposeInstance, serializeInstance, setParkedExitHandler } from '$lib/terminal/instances';
import { quoteTerminalSelection } from '$lib/terminal/selectionQuote';
import { repairedSession, resumeCommand, type CapturedAgentSession } from '$lib/agentResume';
import { renewPendingSession } from '$lib/agentSessionId';
import { conversationTitles } from '$lib/state/conversationTitles.svelte';
import { chatFor } from '$lib/bridge/chat.svelte';
import type { ProviderSession } from '$lib/types';
import { isImagePath } from '$lib/diff';
import { opensInPreview } from '$lib/filePreview';
import type { FsChangedEvent, SavedTab, SavedTermNode, SavedTerminalLayout } from '$lib/types';
import { i18n } from '$lib/i18n';
import { saveDiscard } from '$lib/state/confirm.svelte';
import { FileEditorState } from '$lib/state/files.svelte';
import { CommitViewerState, DiffViewerState } from '$lib/state/git.svelte';

export type SplitDir = 'row' | 'col';

/** The unassigned "Global" workspace key. */
export const GLOBAL_WORKSPACE = '';

/** Fields shared by every kind of tab in a region. */
interface BaseTab {
  /** Universal tab id. For a terminal it's also the PTY id (and the event
   *  channel suffix: `pty:output:{id}`). */
  id: string;
  title: string;
  /** A user-set tab label that overrides the derived title (from "Rename tab").
   *  For terminals it's persisted; for a file tab renaming instead renames the
   *  file on disk, so this stays a label-only override for terminal/commit. */
  customTitle?: string;
}

/** A terminal tab, backed by a single PTY. */
export interface TerminalTab extends BaseTab {
  kind: 'terminal';
  /** Stable id that survives serialize/restore (tab ids are re-minted each
   *  boot). Keys this tab's scrollback snapshot in the terminal-buffers
   *  sidecar. Persisted. */
  sid?: string;
  /** Asleep: the tab keeps its place and layout but its PTY was killed and its
   *  xterm disposed (workspace sleep). Waking respawns the shell at `cwd` and
   *  replays the stored snapshot. Persisted. */
  asleep?: boolean;
  /** The agent session that lived in this tab, captured from its hook reports
   *  — lets a restored/woken tab pre-type the CLI's own resume command.
   *  Persisted. */
  agentSession?: CapturedAgentSession;
  /** Machine this tab's shell runs on (`ssh:<hostId>`); absent = this one. */
  target?: string;
  /** The shell could not be started. Keeps the tab open so the reason written
   *  into the pane can be read. */
  spawnFailed?: boolean;
  cwd?: string;
  /** Shell executable for this tab's PTY (from the chosen terminal profile). */
  shell?: string;
  /** Shell arguments (from the chosen terminal profile). */
  args?: string[];
  /** One-shot command typed into the shell once it starts (agent launch).
   *  Transient — never serialized, so a restored layout doesn't re-run it. */
  runCommand?: string;
  /** Whether `runCommand` is auto-run (typed + Enter) or only pre-typed for the
   *  user to run. Defaults to run (`true`). Transient. */
  runCommandExecute?: boolean;
  /** Extra environment variables for this tab's PTY (agent env), as `[key,
   *  value]` pairs. Transient — applied at spawn, never serialized. */
  env?: [string, string][];
  /** Agent launched in this tab (set by `launchAgent`); drives idle monitoring
   *  + notifications and the per-agent sidebar rows. Transient. */
  agentName?: string;
  /** Logo key for the agent (catalog id), for the sidebar row. Transient. */
  agentIcon?: string | null;
  /** The launched agent's executable (e.g. `claude`), used to route orchestrated
   *  messages by agent type. Transient. */
  agentCommand?: string;
  /** The model this launch was pinned to, read off the profile's args
   *  (`modelFromArgs`). Absent when the profile pins none — the sidebar then
   *  shows no model chip rather than guessing the CLI's own default. Transient. */
  agentModel?: string;
  /** Activity inference: `true` while the tab is producing output (set by the
   *  agent monitor). Transient. */
  working?: boolean;
  /** `control` when the control surface opened this tab (an agent's
   *  `terminal/create`, `worktree/create`, `worker/start`) — the only tabs
   *  `terminal/close` may close while their shell is still alive, once the
   *  agent is done: what an agent opened it may collect; what a person opened
   *  is theirs. Persisted, so a restored worker tab is still collectable. */
  origin?: 'control';
  exited: boolean;
}

/** Which view a file tab is showing. `edit` is the CodeMirror editor, `preview`
 *  the rendered Markdown / image viewer, `changes` the file's working diff (with a
 *  staged/unstaged toggle + hunk staging). The diff that used to be a *separate*
 *  tab is now this `changes` mode of the one file tab — so a file never occupies
 *  more than one tab. */
export type FileView = 'edit' | 'preview' | 'changes';

/** A file tab. Its live state — the editor (`fileState`) and, lazily, the working
 *  diff (`fileDiffState`) — lives in the store's per-tab registries, both keyed by
 *  this tab's `id`, so closing the tab frees both. */
/** A worktree root in the one spelling every comparison here uses: forward
 *  slashes, no trailing separator. */
function normalizeRoot(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '');
}

export interface FileTab extends BaseTab {
  kind: 'file';
  /** Absolute, forward-slash path of the open file. */
  path: string;
  /** Worktree root for git-relative ops + the change gutter (null = none). */
  worktree: string | null;
  /** The active view (editor / preview / working diff). */
  view: FileView;
  /** In the `changes` view: staged (index-vs-HEAD) vs unstaged (worktree-vs-index). */
  staged: boolean;
}

/** A commit-viewer tab (read-only): the full diff a commit introduced. Its live
 *  state lives in the per-tab registry (`commitState`). Self-contained: carries
 *  its own `worktree`, independent of the right panel's active worktree. */
export interface CommitTab extends BaseTab {
  kind: 'commit';
  worktree: string;
  /** Full commit hash. */
  hash: string;
  /** Commit subject (for the tab title tooltip). */
  subject: string;
  /** When set, the tab shows only this file's slice of the commit diff. */
  file?: string;
}

/** A chat tab: a conversation the Uxnan **bridge** drives (architecture/02a
 *  §5.8.16, "one owner, two views"). The tab is a view — the thread, its agent process, queue
 *  and history live on the bridge, which the phone drives too — so this holds
 *  only the pointer. Before its first message it shows the new-chat setup
 *  (agent + model); the first message starts the thread and binds `threadId`. */
export interface ChatTab extends BaseTab {
  kind: 'chat';
  /** Working directory (the worktree) the conversation runs in. */
  cwd: string;
  /** The machine whose bridge holds the conversation — a host's own bridge
   *  for a project on that host (`02g` §5.18). Absent = this machine. */
  target?: TargetId;
  /** The bridge thread shown; absent until the first message starts one. */
  threadId?: string;
  /** Agent preselected for a chat not started yet (bridge `AgentId`). */
  agentId?: string;
  /** The composer's unsent text — a draft survives closing the app. */
  draft?: string;
  /** Drafts the composer held when a message came back into it (an edited
   *  queued or failed one), set aside instead of merged — newest first. */
  rescued?: string[];
  /** When this tab was last opened on its conversation (epoch ms, this
   *  machine's clock): a tab is the person deciding the conversation is open,
   *  as of then. A close made later on another device wins over it and closes
   *  the tab (`chatTabsMirror`); one made before is undone by it. */
  openedAt: number;
}

/** The Conversations tab: every bridge conversation, searchable, with what can
 *  be done to each (architecture/02a §5.8.21) — the catalog the phone's list is
 *  too. Opened from a folder (its "This project" scope); a view only, so like a
 *  commit tab it is not restored after a restart. */
export interface ConversationsTab extends BaseTab {
  kind: 'conversations';
  /** The folder it was opened from: what "This project" means. */
  cwd: string;
  /** The machine whose bridge it lists; absent = this one. */
  target?: TargetId;
  /** Bumped when it is asked to show [cwd]'s project again (the scope resets). */
  focusSerial?: number;
  /** What it lists when it is (re)focused: absent = the conversations. */
  view?: 'chats' | 'sessions';
}

export type GroupTab = TerminalTab | FileTab | CommitTab | ChatTab | ConversationsTab;

/** Whether two chat targets name the same machine (absent = this one). */
function sameMachine(a: TargetId | undefined, b: TargetId | undefined): boolean {
  return (a ?? LOCAL_TARGET) === (b ?? LOCAL_TARGET);
}

/** The label shown on a tab (strip + drag ghost).
 *
 *  A user-set `customTitle` always wins — renaming a tab by hand is a decision,
 *  and nothing generated may overrule it. Otherwise a terminal shows the
 *  conversation's generated name when it has one (so the tab says what the
 *  session is about, not just which agent runs it), then the agent's name, then
 *  its own title. Every other kind shows its derived title. */
export function tabDisplayTitle(t: GroupTab): string {
  // A chat bound to a thread is named by the bridge (a rename made here or on
  // the phone, or a generated name) — never by a tab-local title.
  if (t.kind === 'chat' && t.threadId) {
    const title = chatFor(t.target).threads.get(t.threadId)?.title;
    if (title) return title;
  }
  if (t.customTitle) return t.customTitle;
  if (t.kind === 'terminal') {
    return conversationTitles.get(t.id) ?? t.agentName ?? t.title;
  }
  return t.title;
}

/** The view a freshly-opened file lands on: visual binaries (images/PDF) open in
 *  Preview, everything else in the editor (Markdown stays source-first). */
function defaultFileView(path: string): FileView {
  return opensInPreview(path) ? 'preview' : 'edit';
}

/** Worktree-relative, forward-slash path of `absPath` under `worktree` (falls back
 *  to the file name when it isn't under the root). Mirrors the editor's own
 *  relativization so the diff view's keys line up with git status. */
function relOf(absPath: string, worktree: string): string {
  const base = worktree.replace(/\\/g, '/').replace(/\/+$/, '');
  const abs = absPath.replace(/\\/g, '/');
  if (abs === base) return abs.split('/').pop() ?? abs;
  if (abs.startsWith(base + '/')) return abs.slice(base.length + 1);
  return abs.split('/').pop() ?? abs;
}

/** A region: a tab strip over one-or-more terminals. */
export interface TabGroup {
  kind: 'group';
  id: string;
  tabs: GroupTab[];
  activeTabId: string;
}

/** A split of two regions/sub-splits with an adjustable ratio for child `a`. */
export interface AreaSplit {
  kind: 'split';
  dir: SplitDir;
  ratio: number;
  a: AreaNode;
  b: AreaNode;
}

export type AreaNode = TabGroup | AreaSplit;

let termCount = 0;

/** A `Ctrl+Tab` cycle settles this long after the last press: the landed tab is
 *  then promoted to the front of the MRU list. (No key-up tracking — robust
 *  across focus changes between xterm and the window.) */
const CYCLE_COMMIT_MS = 1500;

/** Options for opening a new terminal tab/region. */
export interface NewTabOptions {
  cwd?: string;
  title?: string;
  shell?: string;
  args?: string[];
  /** One-shot command to type into the shell once it starts (agent launch). */
  runCommand?: string;
  /** Whether `runCommand` is auto-run (Enter appended) or only pre-typed. */
  runCommandExecute?: boolean;
  /** Extra environment variables for this tab's PTY (agent env). */
  env?: [string, string][];
  /** Agent launched in this tab (enables idle monitoring + notifications). */
  agentName?: string;
  /** Logo key for the agent (catalog id), for the sidebar row. */
  agentIcon?: string | null;
  /** The launched agent's executable (e.g. `claude`), for orchestration routing. */
  agentCommand?: string;
  /** The model this launch pins, for the sidebar row's chip. */
  agentModel?: string;
  /** Session named by uxnan on this launch (`agentSessionId.ts`), stamped so the
   *  tab is resumable before any hook has reported. */
  agentSession?: CapturedAgentSession;
  groupId?: string;
  /** Workspace to open in (switches the active workspace first — unless
   *  `background`). */
  workspace?: string;
  /** Machine to open the shell on (`ssh:<hostId>`); absent = this one. */
  target?: string;
  /** Open without taking the person's attention: the tab lands in its
   *  workspace (mounted, so its shell spawns) but the active workspace and the
   *  active tab stay where they are. What the control surface uses — an agent
   *  that opens a terminal or a worktree leaves a trace, never steals the
   *  focus; the person goes and looks when they choose to. */
  background?: boolean;
  /** Who opened the tab: `control` for the control surface (see
   *  `TerminalTab.origin`). */
  origin?: 'control';
}

function newTab(opts?: Omit<NewTabOptions, 'groupId' | 'workspace' | 'background'>): TerminalTab {
  termCount += 1;
  return {
    kind: 'terminal',
    id: crypto.randomUUID(),
    sid: crypto.randomUUID(),
    title: opts?.title ?? `Terminal ${termCount}`,
    cwd: opts?.cwd,
    shell: opts?.shell,
    args: opts?.args,
    runCommand: opts?.runCommand,
    runCommandExecute: opts?.runCommandExecute,
    env: opts?.env,
    agentName: opts?.agentName,
    agentIcon: opts?.agentIcon,
    agentCommand: opts?.agentCommand,
    agentModel: opts?.agentModel,
    agentSession: opts?.agentSession,
    target: opts?.target,
    origin: opts?.origin,
    exited: false,
  };
}

/** Record what the interface decided to do with a terminal that lives on another
 *  machine, on the same timeline as the backend's own SSH lifecycle lines.
 *
 *  Only remote tabs, and only the rare decisions (close / a reported exit): it
 *  is the fork that matters — "uxnan closed this tab" and "the host said this
 *  terminal ended" look identical once the pane is gone, and a report of two
 *  tabs closing together cannot be diagnosed without knowing which one happened.
 */
function noteRemoteTab(tab: GroupTab | undefined, what: string): void {
  if (tab?.kind !== 'terminal' || !tab.target || tab.target === 'local') return;
  void diagnosticsLog('info', 'terminals', `${what}: tab ${tab.id} on ${tab.target}`).catch(
    () => {},
  );
}

/** A workspace key, short enough to read in a log and specific enough to tell
 *  two of them apart: the machine plus the folder's own name. */
function wsLabel(key: string): string {
  if (!key) return 'global';
  const { target, path } = parseWorkspaceKey(key);
  const name = path.replace(/[\/]+$/, '').split(/[\/]/).pop() || path;
  return `${target}/${name}`;
}

/** The shape of the thing a close acts on, recorded because the report it
 *  serves — "I closed one tab and two disappeared" — is about topology, and the
 *  close itself already proved innocent: the sibling's PTY was never touched.
 *  Which workspace, which region, how many tabs before and after, and whether
 *  the workspace was left with nothing to render (it then stops being mounted,
 *  and every pane in it goes away at once — visually indistinguishable from its
 *  tabs closing). */
function noteTopology(what: string, detail: string): void {
  void diagnosticsLog('info', 'terminals', `${what}: ${detail}`).catch(() => {});
}

function newGroup(opts?: Omit<NewTabOptions, 'groupId' | 'workspace'>): TabGroup {
  const tab = newTab(opts);
  return { kind: 'group', id: crypto.randomUUID(), tabs: [tab], activeTabId: tab.id };
}

function* groups(node: AreaNode): Generator<TabGroup> {
  if (node.kind === 'group') {
    yield node;
  } else {
    yield* groups(node.a);
    yield* groups(node.b);
  }
}

function* allTabs(node: AreaNode): Generator<GroupTab> {
  for (const group of groups(node)) yield* group.tabs;
}

function firstGroup(node: AreaNode): TabGroup {
  return groups(node).next().value as TabGroup;
}

function findGroup(node: AreaNode, groupId: string): TabGroup | null {
  for (const group of groups(node)) {
    if (group.id === groupId) return group;
  }
  return null;
}

function groupOfTab(node: AreaNode, tabId: string): TabGroup | null {
  for (const group of groups(node)) {
    if (group.tabs.some((t) => t.id === tabId)) return group;
  }
  return null;
}

/** Replace the group `groupId` with `replacement`, returning a new tree. */
function replaceGroup(node: AreaNode, groupId: string, replacement: AreaNode): AreaNode {
  if (node.kind === 'group') {
    return node.id === groupId ? replacement : node;
  }
  return {
    ...node,
    a: replaceGroup(node.a, groupId, replacement),
    b: replaceGroup(node.b, groupId, replacement),
  };
}

/** Remove the group `groupId`; returns the new tree, or null if it was the only
 *  region. A split collapses to its surviving sibling. */
function removeGroup(node: AreaNode, groupId: string): AreaNode | null {
  if (node.kind === 'group') {
    return node.id === groupId ? null : node;
  }
  const a = removeGroup(node.a, groupId);
  const b = removeGroup(node.b, groupId);
  if (a === null) return b;
  if (b === null) return a;
  return { ...node, a, b };
}

// --- Layout ---------------------------------------------------------------

/** A rectangle in percentages of the area (0..100). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface GroupRect {
  group: TabGroup;
  rect: Rect;
}
export interface AreaDivider {
  node: AreaSplit;
  dir: SplitDir;
  rect: Rect;
}

/** Flatten the area tree into positioned regions + dividers. Rendering regions
 *  from this flat, id-keyed list keeps each region (and its terminals) mounted
 *  across tree changes. */
export function computeAreaLayout(root: AreaNode): {
  groups: GroupRect[];
  dividers: AreaDivider[];
} {
  const groupRects: GroupRect[] = [];
  const dividers: AreaDivider[] = [];

  const walk = (node: AreaNode, rect: Rect) => {
    if (node.kind === 'group') {
      groupRects.push({ group: node, rect });
      return;
    }
    if (node.dir === 'row') {
      const aw = rect.w * node.ratio;
      walk(node.a, { x: rect.x, y: rect.y, w: aw, h: rect.h });
      walk(node.b, { x: rect.x + aw, y: rect.y, w: rect.w - aw, h: rect.h });
    } else {
      const ah = rect.h * node.ratio;
      walk(node.a, { x: rect.x, y: rect.y, w: rect.w, h: ah });
      walk(node.b, { x: rect.x, y: rect.y + ah, w: rect.w, h: rect.h - ah });
    }
    dividers.push({ node, dir: node.dir, rect });
  };

  walk(root, { x: 0, y: 0, w: 100, h: 100 });
  return { groups: groupRects, dividers };
}

// --- Persistence (structure only; fresh shells spawn on restore) ----------

/** Drop **commit** and **conversations** tabs from a cloned tree (transient — never persisted) and
 *  collapse any region/split left empty, so serialization only ever sees terminal
 *  + file tabs in non-empty groups. (A file tab persists in whatever view it was
 *  in, its diff being just one of its views.) Returns null when nothing remains. */
function pruneTransient(node: AreaNode): AreaNode | null {
  if (node.kind === 'group') {
    const tabs = node.tabs.filter((t) => t.kind !== 'commit' && t.kind !== 'conversations');
    if (tabs.length === 0) return null;
    const activeTabId = tabs.some((t) => t.id === node.activeTabId)
      ? node.activeTabId
      : tabs[tabs.length - 1].id;
    return { kind: 'group', id: node.id, tabs, activeTabId };
  }
  const a = pruneTransient(node.a);
  const b = pruneTransient(node.b);
  if (!a) return b;
  if (!b) return a;
  return { ...node, a, b };
}

/** Serialize one tab to its persisted descriptor. Commit tabs are pruned before
 *  this runs (the terminal fallback arm is then an unreachable safety net). */
function serializeTab(t: GroupTab): SavedTab {
  if (t.kind === 'chat') {
    return {
      kind: 'chat',
      title: t.title,
      customTitle: t.customTitle,
      cwd: t.cwd,
      ...(t.target && !isLocalTarget(t.target) ? { target: t.target } : {}),
      threadId: t.threadId,
      agentId: t.agentId,
      ...(t.draft ? { draft: t.draft } : {}),
      ...(t.rescued?.length ? { rescued: [...t.rescued] } : {}),
      openedAt: t.openedAt,
    };
  }
  if (t.kind === 'file') {
    return {
      kind: 'file',
      title: t.title,
      path: t.path,
      worktree: t.worktree ?? undefined,
      view: t.view,
      staged: t.staged,
    };
  }
  if (t.kind === 'terminal') {
    return {
      kind: 'terminal',
      title: t.title,
      customTitle: t.customTitle,
      cwd: t.cwd,
      shell: t.shell,
      args: t.args,
      // The machine, or the tab comes back as a local shell pointed at a folder
      // on another one.
      target: t.target,
      sid: t.sid,
      asleep: t.asleep || undefined,
      agentSession: t.agentSession,
      origin: t.origin,
    };
  }
  return { kind: 'terminal', title: t.title };
}

/** Serialize one area tree to a structure-only snapshot (no PTY ids / live
 *  state). Run on a `pruneTransient`'d tree so no commit tabs or empty groups
 *  appear. */
export function serializeArea(node: AreaNode): SavedTermNode {
  if (node.kind === 'group') {
    const activeTab = Math.max(
      0,
      node.tabs.findIndex((t) => t.id === node.activeTabId),
    );
    return {
      type: 'group',
      tabs: node.tabs.map(serializeTab),
      activeTab,
    };
  }
  return {
    type: 'split',
    dir: node.dir,
    ratio: node.ratio,
    a: serializeArea(node.a),
    b: serializeArea(node.b),
  };
}

/** Rebuild one tab from its saved descriptor, assigning a fresh id. Terminals
 *  spawn a new PTY; file tabs reopen by path (a missing file surfaces an error
 *  in its editor pane). A descriptor with no `kind` is a legacy terminal. */
function buildTab(t: SavedTab): GroupTab {
  if (t.kind === 'chat') {
    return {
      kind: 'chat',
      id: crypto.randomUUID(),
      title: t.title,
      customTitle: t.customTitle,
      cwd: t.cwd,
      ...(t.target && !isLocalTarget(t.target) ? { target: t.target } : {}),
      threadId: t.threadId,
      agentId: t.agentId,
      ...(t.draft ? { draft: t.draft } : {}),
      ...(t.rescued?.length ? { rescued: [...t.rescued] } : {}),
      // A layout saved before tabs were dated: open as of now, the moment the
      // app first shows it again.
      openedAt: typeof t.openedAt === 'number' ? t.openedAt : Date.now(),
    };
  }
  if (t.kind === 'file') {
    return {
      kind: 'file',
      id: crypto.randomUUID(),
      title: t.title,
      path: t.path,
      worktree: t.worktree ?? null,
      view: t.view ?? 'edit',
      staged: t.staged ?? false,
    };
  }
  termCount += 1;
  // A tab that hosted an agent session gets the CLI's own resume command as
  // its startup command. If the agent's TUI was still running when the app
  // closed, it AUTO-relaunches — the workspace comes back exactly as it was,
  // TUIs included. If the agent had already exited, the command is only
  // pre-typed (one Enter reopens; anything else dismisses). A stale session
  // just errors visibly in the CLI itself.
  // Repair first (a session captured by a since-removed reporter names no usable
  // agent and would offer no resume at all), then: a session we named but the
  // agent never wrote comes back under a FRESH id, because it is reopened by
  // claiming an id and claiming one twice is what fails (`renewPendingSession`).
  // There is no history to lose there — it was never used.
  const repaired = t.agentSession ? repairedSession(t.agentSession) : undefined;
  const session = repaired?.pending ? renewPendingSession(repaired) : repaired;
  const resume = session ? resumeCommand(session) : null;
  return {
    kind: 'terminal',
    id: crypto.randomUUID(),
    // The stable id survives restarts (tab ids don't) — it keys this tab's
    // scrollback snapshot in the terminal-buffers sidecar.
    sid: t.sid ?? crypto.randomUUID(),
    title: t.title,
    customTitle: t.customTitle,
    cwd: t.cwd,
    shell: t.shell,
    args: t.args,
    target: t.target,
    asleep: t.asleep,
    agentSession: session,
    origin: t.origin,
    ...(resume ? { runCommand: resume, runCommandExecute: session?.live !== false } : {}),
    exited: false,
  };
}

/** Rebuild an area tree from a saved snapshot, assigning fresh ids. */
function buildFromSaved(saved: SavedTermNode): AreaNode {
  if (saved.type === 'group') {
    const tabs: GroupTab[] = saved.tabs.length > 0 ? saved.tabs.map(buildTab) : [newTab()];
    const activeIdx = Math.min(Math.max(0, saved.activeTab), tabs.length - 1);
    return {
      kind: 'group',
      id: crypto.randomUUID(),
      tabs,
      activeTabId: tabs[activeIdx].id,
    };
  }
  return {
    kind: 'split',
    dir: saved.dir,
    ratio: saved.ratio,
    a: buildFromSaved(saved.a),
    b: buildFromSaved(saved.b),
  };
}

// --- Imperative pane handles (copy/paste/focus) ---------------------------

export interface TermController {
  copy: () => void;
  paste: () => Promise<void>;
  hasSelection: () => boolean;
  focus: () => void;
  /** Clear the screen and scrollback, keeping the prompt line. */
  clear: () => void;
  /** Respawn this pane's shell in place, keeping the xterm and its scrollback.
   *  `resume` re-arms the one-shot launch (an agent's resume command). */
  restart: (resume?: { command: string; execute?: boolean }) => Promise<void>;
  /** Open (or focus) the terminal's find bar. */
  find: () => void;
  /** The text selected in the terminal (`""` when nothing is). */
  selection: () => string;
}

/** A mounted chat tab's handles: its find bar (a conversation has one; a chat
 *  still choosing its agent has nothing to search) and its composer. */
export interface ChatController {
  find?: () => void;
  /** Add text to the composer's draft, after what is already there. */
  quote: (text: string) => void;
}

class TerminalStore {
  /** Region tree per workspace (worktree path, or `""` for Global). `null` = the
   *  workspace exists but has no terminal open. */
  workspaces = $state<Record<string, AreaNode | null>>({});
  /** Active region id per workspace. */
  activeGroups = $state<Record<string, string>>({});
  /** The currently-shown workspace key. */
  activeWorkspace = $state<string>(GLOBAL_WORKSPACE);
  /** True once the persisted layout has been restored (or defaulted). The UI
   *  waits for this before mounting terminals, so no shell is spawned and then
   *  discarded by a restore. */
  hydrated = $state(false);
  /** See [`mountedWorkspaceKeys`]. Seeded by `restore`, grown by `setWorkspace`. */
  private mountedKeys = $state<string[]>([GLOBAL_WORKSPACE]);
  private controllers = new Map<string, TermController>();
  private chatControllers = new Map<string, ChatController>();
  /** Per-tab live state for `file` tabs, keyed by tab id (kept out of the
   *  serialized tree so typing never churns the persisted layout). */
  private fileStates = new Map<string, FileEditorState>();
  /** Per-tab live state for `diff` tabs, keyed by tab id. */
  private diffStates = new Map<string, DiffViewerState>();
  /** Per-tab live state for `commit` tabs, keyed by tab id. */
  private commitStates = new Map<string, CommitViewerState>();
  private fsListening = false;

  /** Most-recently-used tab ids, most-recent first (across all workspaces). Plain
   *  (non-reactive) — it only orders the `Ctrl+Tab` quick-switch, never renders. */
  private mru: string[] = [];
  /** The same order restricted to **file** tabs. Reactive, because it drives the
   *  file tree's "this is the file you're looking at" highlight (see
   *  [`activeFilePath`]) — which is rendered, unlike the quick-switch order. */
  private fileMru = $state<string[]>([]);
  /** Frozen MRU order for an in-progress `Ctrl+Tab` cycle (null = not cycling).
   *  Freezing keeps repeated presses walking a stable list instead of reshuffling
   *  under their own feet; the landed tab is promoted to MRU-front when the cycle
   *  settles (`CYCLE_COMMIT_MS` after the last press). */
  private cycleOrder: string[] | null = null;
  private cycleIndex = 0;
  private cycleTimer: ReturnType<typeof setTimeout> | undefined;

  // The active workspace's tree / active region, proxied so all the per-tree
  // methods below operate on the visible workspace without change.
  get root(): AreaNode | null {
    return this.workspaces[this.activeWorkspace] ?? null;
  }
  set root(value: AreaNode | null) {
    this.workspaces = { ...this.workspaces, [this.activeWorkspace]: value };
  }
  get activeGroupId(): string {
    return this.activeGroups[this.activeWorkspace] ?? '';
  }
  set activeGroupId(value: string) {
    this.activeGroups = { ...this.activeGroups, [this.activeWorkspace]: value };
  }

  /** Workspace keys that currently have at least one terminal open. */
  get openWorkspaceKeys(): string[] {
    return Object.keys(this.workspaces).filter((k) => this.workspaces[k] != null);
  }
  /** Every workspace key, including empty (null-tree) entries — the boot
   *  reconciler sweeps all of them, not just the ones with tabs. */
  get workspaceKeys(): string[] {
    return Object.keys(this.workspaces);
  }
  /** Workspace keys whose trees have been shown at least once this session —
   *  the only ones TerminalArea mounts. A restored background workspace stays
   *  unmounted (its shells unspawned) until first activation, so boot cost
   *  scales with the active workspace, not the whole saved session. Once
   *  mounted, a workspace stays mounted (live panes are never remounted). */
  get mountedWorkspaceKeys(): string[] {
    return this.mountedKeys.filter((k) => this.workspaces[k] != null);
  }
  /** A specific workspace's tree (for rendering every workspace mounted). */
  workspaceRoot(key: string): AreaNode | null {
    return this.workspaces[key] ?? null;
  }
  /** A specific workspace's active region id. */
  workspaceActiveGroupId(key: string): string {
    return this.activeGroups[key] ?? '';
  }
  /** Number of terminals open in a workspace (for the "running" indicator). */
  terminalCount(key: string): number {
    const tree = this.workspaces[key];
    if (!tree) return 0;
    let count = 0;
    for (const _tab of allTabs(tree)) count += 1;
    return count;
  }

  /** Number of *awake* terminal tabs in a workspace — the ones whose PTY a
   *  sleep would actually stop (feeds the auto-sleep candidate snapshot). */
  liveTerminalCount(key: string): number {
    const tree = this.workspaces[key];
    if (!tree) return 0;
    let count = 0;
    for (const tab of allTabs(tree)) {
      if (tab.kind === 'terminal' && !tab.asleep) count += 1;
    }
    return count;
  }

  /** Switch the visible workspace (creating an empty entry if unknown).
   *  Switching INTO an asleep workspace wakes it — activation is the wake
   *  gesture. (Sleeping the already-active workspace shows its panes asleep;
   *  those wake via their in-pane button.) */
  setWorkspace(key: string): void {
    const switching = key !== this.activeWorkspace;
    if (!(key in this.workspaces)) {
      this.workspaces = { ...this.workspaces, [key]: null };
    }
    if (!this.mountedKeys.includes(key)) {
      this.mountedKeys = [...this.mountedKeys, key];
    }
    if (switching) noteTopology('workspace switch', `${wsLabel(this.activeWorkspace)} -> ${wsLabel(key)}`);
    this.activeWorkspace = key;
    if (switching) this.wakeWorkspace(key);
  }

  // --- Workspace sleep/wake --------------------------------------------------
  //
  // Sleeping a workspace keeps every tab and its split layout but kills the
  // processes and frees the renderer memory: each terminal's parsed screen is
  // serialized (ANSI) into the terminal-buffers sidecar, its PTY is closed and
  // its xterm instance disposed. Waking (automatic on activation) respawns each
  // shell at its cwd and replays the snapshot above a dim divider. The same
  // snapshots are captured on window close, so a restored session gets its
  // scrollback back too.

  /** Persisted scrollback snapshots, keyed by tab `sid`. Loaded before
   *  `restore`; written on sleep and window close (never on the debounced
   *  layout hot path). */
  private snapshots: Record<string, string> = {};
  /** Per-tab snapshot cap — a serialized `SNAPSHOT_SCROLLBACK`-line scrollback
   *  stays under this; the cap only guards against pathological cell attributes
   *  (and keeps the atomic sidecar bounded). */
  private static readonly SNAPSHOT_MAX = 2_000_000;

  /** Whether every terminal tab of a workspace is asleep (and there is at
   *  least one) — drives the dimmed indicator + the wake affordances. */
  isWorkspaceAsleep(key: string): boolean {
    const tree = this.workspaces[key];
    if (!tree) return false;
    let terminalTabs = 0;
    for (const tab of allTabs(tree)) {
      if (tab.kind !== 'terminal') continue;
      terminalTabs += 1;
      if (!tab.asleep) return false;
    }
    return terminalTabs > 0;
  }

  /** Work closing the app would lose, across every workspace: agents in the
   *  middle of a turn and files with unsaved edits. Asked before the window
   *  closes (`closeGuard`). */
  unfinishedWork(): { working: number; unsaved: number } {
    let working = 0;
    let unsaved = 0;
    for (const tree of Object.values(this.workspaces)) {
      if (!tree) continue;
      for (const tab of allTabs(tree)) {
        if (tab.kind === 'terminal' && tab.agentName && tab.working && !tab.asleep) working += 1;
        if (tab.kind === 'file' && this.fileStates.get(tab.id)?.dirty) unsaved += 1;
      }
    }
    return { working, unsaved };
  }

  /** Titles of this workspace's agent tabs that are still working — surfaced as
   *  blockers before a sleep (killing a mid-turn agent needs an explicit OK). */
  sleepBlockers(key: string): string[] {
    const tree = this.workspaces[key];
    if (!tree) return [];
    const out: string[] = [];
    for (const tab of allTabs(tree)) {
      if (tab.kind === 'terminal' && tab.agentName && tab.working && !tab.asleep) {
        out.push(tab.customTitle ?? tab.title);
      }
    }
    return out;
  }

  /** Put a workspace to sleep: snapshot + kill every terminal's PTY and dispose
   *  its xterm, keeping tabs/layout in place. Idempotent per tab. */
  async sleepWorkspace(key: string): Promise<void> {
    const tree = this.workspaces[key];
    if (!tree) return;
    const slept: TerminalTab[] = [];
    for (const tab of allTabs(tree)) {
      if (tab.kind !== 'terminal' || tab.asleep) continue;
      tab.sid ??= crypto.randomUUID();
      const snap = serializeInstance(tab.id);
      if (snap != null && snap.length <= TerminalStore.SNAPSHOT_MAX) {
        this.snapshots[tab.sid] = snap;
      }
      invoke('pty_close', { id: tab.id }).catch(() => {});
      tab.asleep = true;
      tab.working = false;
      slept.push(tab);
    }
    if (slept.length === 0) return;
    this.workspaces = { ...this.workspaces };
    // Let the asleep panes unmount (their mounts park the instances), then
    // dispose the parked instances for real — that's the memory being freed.
    await tick();
    for (const tab of slept) disposeInstance(tab.id);
    void this.flushSnapshots();
  }

  /** Wake a workspace: asleep tabs remount, respawn their shells at their cwd
   *  and replay their stored snapshot (see `consumeSnapshot`). A tab that
   *  hosted an agent session gets that CLI's resume command pre-typed. */
  wakeWorkspace(key: string): void {
    const tree = this.workspaces[key];
    if (!tree) return;
    let woke = false;
    for (const tab of allTabs(tree)) {
      if (tab.kind === 'terminal' && tab.asleep) {
        tab.asleep = false;
        // As on restore: repair an unusable agent type, and a session we named
        // that was never written comes back under a fresh id (it is reopened by
        // claiming one, and claiming the same one twice is what fails).
        if (tab.agentSession) {
          const s = repairedSession(tab.agentSession);
          tab.agentSession = s.pending ? renewPendingSession(s) : s;
        }
        const resume = tab.agentSession ? resumeCommand(tab.agentSession) : null;
        if (resume) {
          // Sleep killed a live TUI → waking relaunches it automatically;
          // an already-exited agent only gets the command pre-typed.
          tab.runCommand = resume;
          tab.runCommandExecute = tab.agentSession?.live !== false;
        } else {
          // No resumable session: CLEAR any leftover one-shot launch command
          // (the original agent launch / quick command). The woken pane builds
          // a FRESH instance, so a stale command would silently re-fire and
          // start a brand-new agent session over the restored scrollback.
          tab.runCommand = undefined;
          tab.runCommandExecute = undefined;
        }
        woke = true;
      }
    }
    if (woke) this.workspaces = { ...this.workspaces };
  }

  /** Record the provider session identity a hook report carried onto its tab
   *  (persisted with the layout), so restore/wake can offer the resume. */
  recordAgentSession(
    tabId: string,
    agentType: string | null | undefined,
    session: ProviderSession,
  ): void {
    if (!agentType) return;
    const tab = this.findTab(tabId);
    if (!tab || tab.kind !== 'terminal') return;
    tab.agentSession = {
      agent: agentType,
      id: session.id,
      file: session.file ?? undefined,
      // A hook just fired, so the TUI is running right now; process detection
      // (`agent:detected`) keeps this current if the agent exits later.
      live: true,
      // The provider itself is telling us about this session, so the
      // conversation now exists — an id we named at launch stops being
      // `pending` here, and from now on the tab resumes rather than re-claims.
      capturedAt: session.capturedAt,
    };
    // Nudge the tree, as `noteAgentLiveness` does: what watches the layout
    // (its persist effect, and the terminals' session holds —
    // `terminalSessions`) tracks the tree, not this nested field, so without
    // it a session reported after the tab opened reached neither the saved
    // layout nor the bridge.
    this.workspaces = { ...this.workspaces };
  }

  /** Record whether the agent that owns this tab's captured session is running
   *  right now. It decides whether the resume AUTO-RUNS on the way back or is
   *  only pre-typed, so it has to survive the app closing: the write nudges the
   *  layout's persist effect, which watches the tree and not this nested field
   *  (a plain mutation here used to reach disk only if something else happened
   *  to trigger a save — which is why some tabs came back and others didn't).
   *  Callers must only report `false` for an OBSERVED exit; see `agentMonitor`. */
  noteAgentLiveness(tabId: string, live: boolean): void {
    const tab = this.findTab(tabId);
    if (!tab || tab.kind !== 'terminal' || !tab.agentSession) return;
    if (tab.agentSession.live === live) return;
    tab.agentSession = { ...tab.agentSession, live };
    this.workspaces = { ...this.workspaces };
  }

  /** The stored scrollback snapshot for a (re)mounting terminal, if any — the
   *  mount writes it into the fresh xterm before spawning the shell. */
  consumeSnapshot(tabId: string): string | null {
    const tab = this.findTab(tabId);
    if (!tab || tab.kind !== 'terminal' || !tab.sid) return null;
    return this.snapshots[tab.sid] ?? null;
  }

  /** Capture every live terminal's snapshot, prune entries whose tab is gone,
   *  and persist the sidecar. Runs on sleep and on window close (flush). */
  async flushSnapshots(): Promise<void> {
    const live = new Set<string>();
    for (const { tab } of this.tabsWithWorkspace()) {
      if (tab.kind !== 'terminal') continue;
      tab.sid ??= crypto.randomUUID();
      live.add(tab.sid);
      if (tab.asleep) continue; // keep the snapshot taken at sleep time
      const snap = serializeInstance(tab.id);
      if (snap != null && snap.length <= TerminalStore.SNAPSHOT_MAX) {
        this.snapshots[tab.sid] = snap;
      }
    }
    for (const sid of Object.keys(this.snapshots)) {
      if (!live.has(sid)) delete this.snapshots[sid];
    }
    try {
      await termBuffersSet(this.snapshots);
    } catch {
      // No backend (web preview) — snapshots just don't persist.
    }
  }

  /** Re-spell a workspace key in place (same folder, canonical spelling — see
   *  `$lib/pathid`). Live panes are untouched: only the key under which the
   *  tree/region/mount state is filed changes. A no-op when the target
   *  spelling already exists as a workspace (nothing is merged on a guess). */
  rekeyWorkspace(oldKey: string, newKey: string): void {
    if (oldKey === newKey || !(oldKey in this.workspaces) || newKey in this.workspaces) return;
    const { [oldKey]: tree, ...restWs } = this.workspaces;
    this.workspaces = { ...restWs, [newKey]: tree ?? null };
    const { [oldKey]: group, ...restAg } = this.activeGroups;
    this.activeGroups = group !== undefined ? { ...restAg, [newKey]: group } : restAg;
    this.mountedKeys = this.mountedKeys.map((k) => (k === oldKey ? newKey : k));
    if (this.activeWorkspace === oldKey) this.activeWorkspace = newKey;
  }

  /** Restore per-workspace trees from a saved snapshot, then mark hydrated.
   *  `snapshots` is the terminal-buffers sidecar (sid → serialized scrollback),
   *  loaded by the caller BEFORE restore so the first mounts can replay it. */
  restore(
    saved: SavedTerminalLayout | null | undefined,
    snapshots?: Record<string, string> | null,
  ): void {
    this.snapshots = snapshots ?? {};
    // Capture every live terminal's scrollback when the window closes, so the
    // next boot can replay it under the restored layout.
    registerFlush('terminal-buffers', () => this.flushSnapshots());
    // Our own writes on a host reach the open tabs through here: there is no
    // watcher on that machine, and the publisher cannot import this store
    // without closing a cycle (`externalChangeRegistry`).
    registerExternalChangeNotifier((root, target) => this.noteExternalChangeUnder(root, target));
    const ws: Record<string, AreaNode | null> = {};
    const ag: Record<string, string> = {};
    if (saved?.workspaces) {
      for (const [key, node] of Object.entries(saved.workspaces)) {
        try {
          const tree = buildFromSaved(node);
          ws[key] = tree;
          ag[key] = firstGroup(tree).id;
        } catch {
          // Skip a corrupt workspace entry.
        }
      }
    }
    const active = saved?.active ?? GLOBAL_WORKSPACE;
    if (!(active in ws)) ws[active] = null;
    this.workspaces = ws;
    this.activeGroups = ag;
    this.activeWorkspace = active;
    // Only the restored active workspace mounts (and spawns shells) at boot;
    // the other saved workspaces wait for their first activation.
    this.mountedKeys = [active];
    this.hydrated = true;
    this.registerFileStates();
    void this.startFsListening();
  }

  /** Create the per-tab editor state for every restored `file` tab (the tree
   *  carries only the path; the live content loads lazily), and eagerly build the
   *  diff sub-state for any tab restored into its Changes view. */
  private registerFileStates(): void {
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      for (const tab of allTabs(tree)) {
        if (tab.kind !== 'file') continue;
        if (!this.fileStates.has(tab.id)) {
          this.fileStates.set(
            tab.id,
            new FileEditorState(tab.path, tab.worktree, keyTarget(key)),
          );
        }
        if (tab.view === 'changes') this.ensureDiff(tab);
      }
    }
  }

  /** Snapshot of every non-empty workspace + the active key (for persistence).
   *  Commit tabs are pruned (transient); empty regions are collapsed. */
  serialize(): SavedTerminalLayout {
    const workspaces: Record<string, SavedTermNode> = {};
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      const pruned = pruneTransient(tree);
      if (pruned) workspaces[key] = serializeArea(pruned);
    }
    return { active: this.activeWorkspace, workspaces };
  }

  // --- Filesystem external-change wiring ------------------------------------

  /** Subscribe to `fs:changed` (once) so open file/diff tabs react to on-disk
   *  edits: a clean file reloads silently, a dirty one shows a reload-vs-keep
   *  banner, a diff reloads. The file tree handles its own subscription. */
  async startFsListening(): Promise<void> {
    if (this.fsListening) return;
    this.fsListening = true;
    try {
      await listen<FsChangedEvent>('fs:changed', (e) =>
        this.applyExternalChange(e.payload.paths, e.payload.target ?? LOCAL_TARGET),
      );
    } catch {
      this.fsListening = false; // no Tauri event bus (web preview)
    }
  }

  private applyExternalChange(paths: string[], target: TargetId): void {
    const set = new Set(paths);
    for (const st of this.fileStates.values()) {
      if (st.target === target && set.has(st.path)) st.noteExternalChange();
    }
    for (const st of this.diffStates.values()) {
      const root = st.worktree.replace(/\\/g, '/').replace(/\/+$/, '');
      if (set.has(`${root}/${st.file}`)) st.noteExternalChange();
    }
  }

  /** Files under `root` on `target` changed, and the app is the one that changed
   *  them — reload the tabs showing them.
   *
   *  Locally nobody calls this: the backend watcher sees the write and emits
   *  `fs:changed`, which is the same path an edit from *outside* the app takes.
   *  A host has no watcher (polling one every 3 s over SSH would be a shell
   *  start on someone else's machine, `02g` §5.11), so the app tells itself what
   *  it just did — which needs no watcher at all, because it knows.
   *
   *  This covers our own actions only. A file that changes on the host for any
   *  other reason — an agent working in that folder, a `git pull` in a terminal
   *  there — is still only noticed when something asks, and the panels say so.
   *
   *  A tab with unsaved edits is **flagged**, never overwritten
   *  (`FileEditorState.noteExternalChange`). */
  noteExternalChangeUnder(root: string, target: TargetId): void {
    const base = normalizeRoot(root);
    const prefix = `${base}/`;
    for (const st of this.fileStates.values()) {
      // The machine matters as much as the path: the same absolute path on two
      // machines is two different files, and reloading the wrong one would
      // replace what the user is looking at with another computer's bytes.
      if (st.target === target && (st.path === base || st.path.startsWith(prefix))) {
        st.noteExternalChange();
      }
    }
    for (const st of this.diffStates.values()) {
      const wt = normalizeRoot(st.worktree);
      if (st.target === target && wt === base) st.noteExternalChange();
    }
  }

  // --- Focus / selection ---------------------------------------------------
  setActiveGroup(groupId: string): void {
    this.activeGroupId = groupId;
  }
  setActiveTab(groupId: string, tabId: string): void {
    if (!this.root) return;
    const group = findGroup(this.root, groupId);
    if (group) group.activeTabId = tabId;
    this.activeGroupId = groupId;
    this.endCycle();
    this.noteActivation(tabId);
  }
  /** PTY id of the active tab of the active region — only when that tab is a
   *  terminal (a file/diff active tab yields null, so file-drop and the agent
   *  "are you viewing it" check behave correctly). */
  /** The thread of the chat tab shown in the active group, if it is one. */
  activeChatThreadId(): string | null {
    if (!this.root) return null;
    const group = findGroup(this.root, this.activeGroupId) ?? firstGroup(this.root);
    const tab = group?.tabs.find((t) => t.id === group.activeTabId);
    return tab?.kind === 'chat' ? (tab.threadId ?? null) : null;
  }

  activePtyId(): string | null {
    if (!this.root) return null;
    const group = findGroup(this.root, this.activeGroupId) ?? firstGroup(this.root);
    if (!group) return null;
    const tab = group.tabs.find((t) => t.id === group.activeTabId);
    return tab?.kind === 'terminal' ? tab.id : null;
  }

  // --- Tabs ----------------------------------------------------------------
  private cwdFor(
    explicit: string | undefined,
    workspace: string,
    target: string | undefined,
  ): string | undefined {
    return inheritedCwd(explicit, workspace, target);
  }

  /** Add a tab to a region (defaults to the active region of the active
   *  workspace). `opts.workspace` switches workspace first; an empty workspace
   *  opens its first region. A terminal with no explicit `cwd` inherits the
   *  target workspace's folder (see [`cwdFor`]). */
  create(opts?: NewTabOptions): string {
    const workspace = opts?.workspace ?? this.activeWorkspace;
    if (opts?.background) {
      this.mountWorkspace(workspace);
    } else if (opts?.workspace !== undefined) {
      this.setWorkspace(opts.workspace);
    }
    const target = opts?.target ?? this.inheritedTarget(workspace, opts?.groupId);
    const cwd = this.cwdFor(opts?.cwd, workspace, target);
    const tab = newTab({ ...opts, cwd, target });
    if (opts?.background) {
      this.insertTabInto(workspace, tab);
    } else {
      this.insertTab(tab, opts?.groupId);
    }
    return tab.id;
  }

  /** Make a workspace's panes mount (so their shells spawn) without showing
   *  it: the key exists, it is in the mounted list, and its sleeping tabs
   *  wake as on a switch. The active workspace does not change. */
  private mountWorkspace(key: string): void {
    if (!(key in this.workspaces)) {
      this.workspaces = { ...this.workspaces, [key]: null };
    }
    if (!this.mountedKeys.includes(key)) {
      this.mountedKeys = [...this.mountedKeys, key];
      noteTopology('workspace mounted in background', wsLabel(key));
      this.wakeWorkspace(key);
    }
  }

  /** Add a tab to a workspace's tree without activating it: appended to that
   *  workspace's active region (or a new root region), the region's active tab
   *  untouched unless the tab is the region's first. The tree may belong to a
   *  workspace that is not the visible one. */
  private insertTabInto(key: string, tab: GroupTab): void {
    const tree = this.workspaces[key] ?? null;
    if (!tree) {
      const group: TabGroup = { kind: 'group', id: crypto.randomUUID(), tabs: [tab], activeTabId: tab.id };
      this.workspaces = { ...this.workspaces, [key]: group };
      this.activeGroups = { ...this.activeGroups, [key]: group.id };
      return;
    }
    const group = findGroup(tree, this.activeGroups[key] ?? '') ?? firstGroup(tree);
    group.tabs.push(tab);
    if (!this.activeGroups[key]) {
      this.activeGroups = { ...this.activeGroups, [key]: group.id };
    }
  }

  /** Which machine a new terminal opens on when the caller does not say.
   *
   *  A project workspace names its machine in its own key, and that wins: a
   *  terminal opened in a project on a host belongs on that host, wherever the
   *  click came from.
   *
   *  The Global space names none — it is the one space that holds terminals from
   *  several machines at once (a host's own terminal lands there). So it falls
   *  back to **the tab you are looking at**: press `+` beside a terminal on a
   *  host and you get another one there, which is the only reading of "+" that
   *  is not a surprise. Without this, the `+` in the terminal area opened a
   *  local shell next to a remote one and left the user staring at this PC's
   *  home directory. */
  private inheritedTarget(workspace: string, groupId?: string): string {
    const fromWorkspace = keyTarget(workspace);
    if (fromWorkspace !== LOCAL_TARGET) return fromWorkspace;
    if (workspace !== GLOBAL_WORKSPACE) return fromWorkspace;
    const root = this.workspaces[workspace];
    if (!root) return fromWorkspace;
    const group = findGroup(root, groupId ?? this.activeGroupId) ?? firstGroup(root);
    const active = group?.tabs.find((t) => t.id === group.activeTabId);
    return active?.kind === 'terminal' ? (active.target ?? LOCAL_TARGET) : LOCAL_TARGET;
  }

  /** Insert an already-built tab into a region (the target region, the active
   *  region, or — when the workspace is empty — a fresh first region), make it
   *  active, and focus its region. Shared by terminal / file / diff opens. */
  private insertTab(tab: GroupTab, groupId?: string): void {
    if (!this.root) {
      const group: TabGroup = {
        kind: 'group',
        id: crypto.randomUUID(),
        tabs: [tab],
        activeTabId: tab.id,
      };
      this.root = group;
      this.activeGroupId = group.id;
      this.noteActivation(tab.id);
      return;
    }
    const group = findGroup(this.root, groupId ?? this.activeGroupId) ?? firstGroup(this.root);
    group.tabs.push(tab);
    group.activeTabId = tab.id;
    this.activeGroupId = group.id;
    this.noteActivation(tab.id);
  }

  /** Open `absPath` as a file-editor tab (or focus it if already open). The file
   *  loads into its own per-tab state; `worktree` drives the git change gutter. */
  openFile(
    absPath: string,
    worktree: string | null,
    opts?: { workspace?: string; groupId?: string },
  ): string {
    const existing = this.findFileTab(absPath);
    if (existing) {
      this.revealTab(existing.workspace, existing.tab.id);
      return existing.tab.id;
    }
    if (opts?.workspace !== undefined) this.setWorkspace(opts.workspace);
    const id = crypto.randomUUID();
    const tab: FileTab = {
      kind: 'file',
      id,
      title: absPath.split('/').pop() ?? absPath,
      path: absPath,
      worktree,
      view: defaultFileView(absPath),
      staged: false,
    };
    this.fileStates.set(id, new FileEditorState(absPath, worktree, keyTarget(this.activeWorkspace)));
    this.insertTab(tab, opts?.groupId);
    return id;
  }

  /** Open (or focus) `absPath` and scroll its editor to `line` (1-based) — how the
   *  file tree opens a content-search hit. Forces the **Edit** view, since that is
   *  where a matched line lives (an SVG, say, would otherwise open in Preview).
   *  The reveal is queued on the file's state, so it also works for a file that is
   *  still loading. */
  openFileAtLine(
    absPath: string,
    worktree: string | null,
    line: number,
    opts?: { workspace?: string; groupId?: string },
  ): string {
    const id = this.openFile(absPath, worktree, opts);
    this.setFileView(id, 'edit');
    this.fileStates.get(id)?.requestReveal(line);
    return id;
  }

  /** Open (or focus) the file tab for a worktree-relative `file` and switch it to
   *  its **Changes** view showing the `staged`/unstaged diff — the single entry
   *  point the right-panel Changes list uses, so reviewing a diff and editing a
   *  file share one tab instead of spawning a second. Works for a deleted file too
   *  (the editor pane degrades to an error; Changes still shows the diff). */
  openFileChanges(
    worktree: string,
    file: string,
    staged: boolean,
    opts?: { workspace?: string; groupId?: string },
  ): string {
    const abs = `${worktree.replace(/\\/g, '/').replace(/\/+$/, '')}/${file}`;
    const id = this.openFile(abs, worktree, opts);
    const tab = this.findFileTabById(id);
    if (tab) tab.staged = staged;
    this.setFileView(id, 'changes');
    return id;
  }

  /** Switch a file tab's view. Entering `changes` lazily builds its diff sub-state. */
  setFileView(id: string, view: FileView): void {
    const tab = this.findFileTabById(id);
    if (!tab) return;
    tab.view = view;
    if (view === 'changes') this.ensureDiff(tab);
  }

  /** Toggle a file tab's Changes view between staged and unstaged, reloading the
   *  diff (building it first if the view hasn't been opened yet). */
  setFileChangesStaged(id: string, staged: boolean): void {
    const tab = this.findFileTabById(id);
    if (!tab) return;
    tab.staged = staged;
    const st = this.diffStates.get(id);
    if (st) st.setStaged(staged);
    else this.ensureDiff(tab);
  }

  /** Build the working-diff sub-state for a file tab (once), keyed by the tab id so
   *  the standard `disposeTab` frees it. No-op for a file outside any worktree. */
  private ensureDiff(tab: FileTab): void {
    const wt = tab.worktree;
    if (!wt || this.diffStates.has(tab.id)) return;
    const rel = this.fileStates.get(tab.id)?.rel || relOf(tab.path, wt);
    // The machine comes from the workspace the tab lives in — the same source
    // the editor reads, so a file and its diff can never disagree about which
    // computer they are on.
    const key = this.workspaceOfTab(tab.id) ?? this.activeWorkspace;
    this.diffStates.set(
      tab.id,
      new DiffViewerState(wt, rel, tab.staged, () => this.onDiffEmpty(tab.id), keyTarget(key)),
    );
  }

  /** A file tab's diff went empty (its last hunk was staged/discarded). Unlike a
   *  standalone diff tab, we must NOT close it — it may hold an editable,
   *  possibly-dirty document. Fall back to the editor where that view exists; an
   *  image tab just keeps its (now empty) Changes view. */
  private onDiffEmpty(id: string): void {
    const tab = this.findFileTabById(id);
    if (tab && !isImagePath(tab.path)) tab.view = 'edit';
  }

  /** Open a read-only commit-viewer tab for `hash` in `worktree` (or focus it if
   *  already open). Carries its own worktree, independent of the right panel. */
  openCommit(
    worktree: string,
    hash: string,
    subject: string,
    opts?: { workspace?: string; groupId?: string; file?: string },
  ): string {
    const file = opts?.file;
    const existing = this.findCommitTab(worktree, hash, file);
    if (existing) {
      this.revealTab(existing.workspace, existing.tab.id);
      return existing.tab.id;
    }
    if (opts?.workspace !== undefined) this.setWorkspace(opts.workspace);
    const id = crypto.randomUUID();
    const tab: CommitTab = {
      kind: 'commit',
      id,
      title: file ? (file.split('/').pop() ?? file) : hash.slice(0, 7),
      worktree,
      hash,
      subject,
      file,
    };
    this.commitStates.set(
      id,
      new CommitViewerState(worktree, hash, subject, file, keyTarget(this.activeWorkspace)),
    );
    this.insertTab(tab, opts?.groupId);
    return id;
  }

  /** Open a chat tab (a conversation the bridge drives) in `cwd`. With a
   *  `threadId` it shows that thread — focusing the tab already showing it, if
   *  any; without one it opens the new-chat setup, with `agentId`
   *  preselected and `draft` already in its composer (sent only when the
   *  person sends it). Returns the tab id. */
  openChat(opts: {
    cwd: string;
    /** The machine whose bridge holds it; absent = this one. */
    target?: TargetId;
    threadId?: string;
    agentId?: string;
    /** The first message, typed for the person but not sent. */
    draft?: string;
    workspace?: string;
    groupId?: string;
  }): string {
    if (opts.threadId) {
      for (const { tab, workspace } of this.tabsWithWorkspace()) {
        if (
          tab.kind === 'chat' &&
          tab.threadId === opts.threadId &&
          sameMachine(tab.target, opts.target)
        ) {
          // Opening it again is deciding again that it is open.
          tab.openedAt = Date.now();
          this.revealTab(workspace, tab.id);
          return tab.id;
        }
      }
    }
    if (opts.workspace !== undefined) this.setWorkspace(opts.workspace);
    const id = crypto.randomUUID();
    const tab: ChatTab = {
      kind: 'chat',
      id,
      title: i18n.t('chat.newChat'),
      cwd: opts.cwd,
      ...(opts.target && !isLocalTarget(opts.target) ? { target: opts.target } : {}),
      ...(opts.threadId ? { threadId: opts.threadId } : {}),
      ...(opts.agentId ? { agentId: opts.agentId } : {}),
      ...(opts.draft && !opts.threadId ? { draft: opts.draft } : {}),
      openedAt: Date.now(),
    };
    this.insertTab(tab, opts.groupId);
    return id;
  }

  /** The chat tab bound to a thread whose folder is `cwd` on this machine —
   *  the conversation already running in that worktree — or null. */
  chatTabIn(cwd: string): { tabId: string; threadId: string; workspace: string } | null {
    for (const { tab, workspace } of this.tabsWithWorkspace()) {
      if (
        tab.kind === 'chat' &&
        tab.threadId &&
        isLocalTarget(tab.target ?? LOCAL_TARGET) &&
        samePath(tab.cwd, cwd)
      ) {
        return { tabId: tab.id, threadId: tab.threadId, workspace };
      }
    }
    return null;
  }

  /** Open the Conversations tab (focusing the one already open for that
   *  machine), scoped to `cwd`'s project. Returns the tab id. */
  openConversations(opts: {
    cwd: string;
    target?: TargetId;
    groupId?: string;
    /** `sessions`: the agents' own sessions in `cwd` instead of the conversations. */
    view?: 'chats' | 'sessions';
  }): string {
    for (const { tab, workspace } of this.tabsWithWorkspace()) {
      if (tab.kind === 'conversations' && sameMachine(tab.target, opts.target)) {
        tab.cwd = opts.cwd;
        tab.view = opts.view;
        tab.focusSerial = (tab.focusSerial ?? 0) + 1;
        this.revealTab(workspace, tab.id);
        return tab.id;
      }
    }
    const id = crypto.randomUUID();
    const tab: ConversationsTab = {
      kind: 'conversations',
      id,
      title: i18n.t('conversations.tab'),
      cwd: opts.cwd,
      ...(opts.target && !isLocalTarget(opts.target) ? { target: opts.target } : {}),
      ...(opts.view ? { view: opts.view } : {}),
    };
    this.insertTab(tab, opts.groupId);
    return id;
  }

  /** Point a chat tab at a thread — the one its first message started, or one
   *  picked to continue — so a restart reopens that conversation. `undefined`
   *  sends it back to the new-chat setup (its thread was deleted elsewhere). */
  bindChatThread(tabId: string, threadId: string | undefined): void {
    for (const { tab } of this.tabsWithWorkspace()) {
      if (tab.kind === 'chat' && tab.id === tabId) {
        // Reactive: the layout-persistence effect picks the change up. Once
        // bound, the thread's own title names the tab (`tabDisplayTitle`).
        if (threadId !== tab.threadId) tab.openedAt = Date.now();
        tab.threadId = threadId;
        if (threadId) delete tab.customTitle;
        return;
      }
    }
  }

  /** The live editor state for a file tab (undefined for other kinds). */
  fileState(id: string): FileEditorState | undefined {
    return this.fileStates.get(id);
  }
  /** The live working-diff state for a file tab's Changes view (undefined until the
   *  Changes view has been opened, or for a file outside a worktree). */
  fileDiffState(id: string): DiffViewerState | undefined {
    return this.diffStates.get(id);
  }
  /** The live commit-viewer state for a commit tab (undefined for other kinds). */
  commitState(id: string): CommitViewerState | undefined {
    return this.commitStates.get(id);
  }
  /** Drop the per-tab registry entry for a tab leaving the tree (no-op for a
   *  terminal). Called from every close path so editor/diff/commit state can't
   *  leak. */
  private disposeTab(id: string): void {
    this.fileStates.delete(id);
    this.diffStates.delete(id);
    this.commitStates.delete(id);
    this.removeFromMru(id);
  }

  private findFileTab(path: string): { tab: FileTab; workspace: string } | undefined {
    for (const { tab, workspace } of this.tabsWithWorkspace()) {
      if (tab.kind === 'file' && tab.path === path) return { tab, workspace };
    }
    return undefined;
  }
  /** The file tab with this id, wherever it lives (for the merged-tab view/staged
   *  mutators). */
  private findFileTabById(id: string): FileTab | undefined {
    for (const { tab } of this.tabsWithWorkspace()) {
      if (tab.kind === 'file' && tab.id === id) return tab;
    }
    return undefined;
  }
  private findCommitTab(
    worktree: string,
    hash: string,
    file?: string,
  ): { tab: CommitTab; workspace: string } | undefined {
    for (const { tab, workspace } of this.tabsWithWorkspace()) {
      if (
        tab.kind === 'commit' &&
        tab.worktree === worktree &&
        tab.hash === hash &&
        tab.file === file
      )
        return { tab, workspace };
    }
    return undefined;
  }
  /** Whether a file is already open in some tab (for the tree's open-row mark). */
  isFileOpen(path: string): boolean {
    return this.findFileTab(path) !== undefined;
  }

  /** Path of the file the user is looking at — the most recently activated file
   *  tab that is still open, or null when no file tab is left. The file tree
   *  highlights this row, so the highlight follows the viewer: it moves when the
   *  user switches between file tabs, survives a detour into a terminal tab (the
   *  file is still open, just not frontmost), falls back to the previous file when
   *  the current one is closed, and goes away once the last file tab is gone.
   *  Stale ids clean themselves up here — a closed tab simply stops resolving. */
  get activeFilePath(): string | null {
    for (const id of this.fileMru) {
      const tab = this.findFileTabById(id);
      if (tab) return tab.path;
    }
    // Nothing has been activated yet this session (a restored layout assigns tabs
    // without going through `setActiveTab`), so fall back to what the center is
    // actually showing: the active region's active tab, when it is a file.
    if (!this.root) return null;
    const group = findGroup(this.root, this.activeGroupId) ?? firstGroup(this.root);
    const tab = group?.tabs.find((t) => t.id === group.activeTabId);
    return tab?.kind === 'file' ? tab.path : null;
  }
  /** Whether a file's Changes view is the one currently showing this `staged` side
   *  (for the right-panel changed-file "open" mark). */
  isFileChangesOpen(worktree: string, file: string, staged: boolean): boolean {
    const abs = `${worktree.replace(/\\/g, '/').replace(/\/+$/, '')}/${file}`;
    const found = this.findFileTab(abs);
    return found?.tab.view === 'changes' && found.tab.staged === staged;
  }
  /** Whether a commit (optionally a specific file's slice) is already open in some
   *  tab (for the history-list open mark). */
  isCommitOpen(worktree: string, hash: string, file?: string): boolean {
    return this.findCommitTab(worktree, hash, file) !== undefined;
  }

  // --- Agent activity monitoring (read by the agent monitor + the sidebar) ---

  /** Find a tab by id across all workspaces (for the activity monitor). */
  findTab(tabId: string): GroupTab | undefined {
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      const group = groupOfTab(tree, tabId);
      const tab = group?.tabs.find((t) => t.id === tabId);
      if (tab) return tab;
    }
    return undefined;
  }

  /** The workspace key (worktree path, or "") that holds a given tab, if any. */
  workspaceOfTab(tabId: string): string | undefined {
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (tree && groupOfTab(tree, tabId)) return key;
    }
    return undefined;
  }

  /** Every open tab paired with its workspace key (for the activity monitor). */
  *tabsWithWorkspace(): Generator<{ tab: GroupTab; workspace: string }> {
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      for (const tab of allTabs(tree)) yield { tab, workspace: key };
    }
  }

  /** Whether any terminal in a workspace is currently producing output. */
  workspaceWorking(key: string): boolean {
    const tree = this.workspaces[key];
    if (!tree) return false;
    for (const tab of allTabs(tree)) if (tab.kind === 'terminal' && tab.working) return true;
    return false;
  }

  /** The agent terminals open in a workspace (tabs launched as an agent), in
   *  tab order — these get their own clickable rows in the sidebar. */
  agentTabs(key: string): TerminalTab[] {
    const tree = this.workspaces[key];
    if (!tree) return [];
    const out: TerminalTab[] = [];
    for (const tab of allTabs(tree)) {
      if (tab.kind === 'terminal' && tab.agentName) out.push(tab);
    }
    return out;
  }

  /** Reveal a specific terminal: show its workspace and make it the active tab
   *  of its region (so clicking a sidebar agent row jumps to its terminal). */
  revealTab(key: string, tabId: string): void {
    this.setWorkspace(key);
    const tree = this.root;
    if (!tree) return;
    const group = groupOfTab(tree, tabId);
    if (group) this.setActiveTab(group.id, tabId);
  }

  /** If `tab` is a file tab with unsaved edits, prompt save/discard/cancel and
   *  return whether the close may proceed (false = the user cancelled). "Save"
   *  persists the live document first; a failed save also aborts so edits aren't
   *  lost. Non-file (and clean file) tabs proceed without a prompt. */
  private async confirmDirty(tab: GroupTab): Promise<boolean> {
    if (tab.kind !== 'file') return true;
    const st = this.fileStates.get(tab.id);
    if (!st || !st.dirty) return true;
    const choice = await saveDiscard.request({
      title: i18n.t('editor.unsavedTitle'),
      description: i18n.t('editor.unsavedDesc', { file: st.rel || st.name }),
      saveLabel: i18n.t('editor.saveAndClose'),
      discardLabel: i18n.t('editor.discardClose'),
    });
    if (choice === 'cancel') return false;
    if (choice === 'save') {
      try {
        await st.save(st.content);
      } catch {
        return false; // save failed → keep the tab open so edits survive
      }
    }
    return true;
  }

  /** Close one tab in the active workspace: guard unsaved file edits, kill its
   *  PTY (terminals only), drop its per-tab state; if it was the region's last
   *  tab, collapse the region (or empty the workspace if it was the last). */
  async closeTab(
    groupId: string,
    tabId: string,
    /** `closeConversation: false` — the conversation was already closed
     *  elsewhere; only the view goes. */
    opts: { closeConversation?: boolean } = {},
  ): Promise<void> {
    if (!this.root) return;
    const group = findGroup(this.root, groupId);
    if (!group) return;
    const tab = group.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    if (!(await this.confirmDirty(tab))) return;
    // Closing a chat's tab is the person being done with that conversation
    // for now — on every device, not only here (architecture/02a §5.8.16):
    // the bridge closes it, and a running turn keeps running.
    if (tab.kind === 'chat' && tab.threadId && opts.closeConversation !== false) {
      void chatFor(tab.target).close(tab.threadId).catch(() => undefined);
    }
    if (tab.kind === 'terminal') {
      noteRemoteTab(tab, 'closing a tab the user closed');
      noteTopology(
        'closing',
        `ws=${wsLabel(this.activeWorkspace)} region=${groupId.slice(0, 8)} ` +
          `tabsHere=${group.tabs.length} regions=${[...groups(this.root)].length} ` +
          `otherWorkspaces=${this.openWorkspaceKeys.filter((k) => k !== this.activeWorkspace).map(wsLabel).join(',') || 'none'}`,
      );
    }
    // The model first, the backend second — never the other way round.
    //
    // Awaiting `pty_close` before this left the tab in the tree for the length
    // of a round trip, and the exit event that the close itself produces lands
    // in exactly that gap. `handleShellExit` then found a tab that was still
    // there, routed it to `closeTabAnywhere`, and that path — taking it for the
    // region's last tab — removed the whole **region**. A workspace with no
    // regions renders nothing, so both panes left the screen at once while the
    // survivor's PTY went on running on the far machine: closing one tab took
    // its neighbour, and looked for all the world like the backend closing two.
    this.disposeTab(tabId);
    group.tabs = group.tabs.filter((t) => t.id !== tabId);
    if (group.tabs.length === 0) {
      this.collapseGroup(groupId);
    } else if (group.activeTabId === tabId) {
      group.activeTabId = group.tabs[group.tabs.length - 1].id;
    }
    if (tab.kind === 'terminal') {
      try {
        await invoke('pty_close', { id: tabId });
      } catch {
        // Already gone — idempotent.
      }
    }
  }

  /** Close the active tab of the active region (the `closeCenter` shortcut). */
  closeActiveTab(): void {
    if (!this.root) return;
    const group = findGroup(this.root, this.activeGroupId) ?? firstGroup(this.root);
    if (group) void this.closeTab(group.id, group.activeTabId);
  }

  /** A tab's shell process ended. What that means depends on the tab:
   *
   *  - **A plain terminal** closes, as it always has: `exit` at a shell prompt is
   *    a request to close the pane.
   *  - **A tab that hosted an agent stays.** Its shell can die as *collateral* of
   *    the agent quitting — quitting OpenCode's TUI with `/exit` takes the parent
   *    PowerShell down with it on Windows, intermittently (verified against a
   *    real PTY; it happens with `opencode.cmd` too, so it is the console
   *    teardown, not the `.ps1` shim). Destroying the tab there threw away the
   *    scrollback, the conversation's resume point and the pane's place in the
   *    layout for something the user never asked for. Now the pane survives,
   *    marks itself exited and offers a restart.
   *
   *  "Hosted an agent" is read from `agentCommand`/`agentName` (this session's
   *  launch) or `agentSession` (persisted, so a restored tab still counts). */
  /** Record that a tab's shell never started, so the exit that follows does
   *  not close it before the reason can be read. */
  markSpawnFailed(tabId: string): void {
    const tab = this.findTab(tabId);
    if (tab?.kind === 'terminal') tab.spawnFailed = true;
  }

  handleShellExit(tabId: string): void {
    const tab = this.findTab(tabId);
    // A sleeping workspace closed its own PTYs on purpose; the exits that
    // follow are that act finishing, not shells dying. Acting on them would
    // delete every asleep tab the moment the workspace went to sleep.
    if (tab?.kind === 'terminal' && tab.asleep) return;
    noteRemoteTab(tab, 'the shell reported an exit');
    // A shell that never started keeps its tab, whatever it was hosting: the
    // pane holds the reason it failed, and closing it is how that reason turns
    // into a tab that flashes and vanishes. (Seen with a remote terminal whose
    // host had no live session — the error was written and immediately thrown
    // away.)
    if (tab?.kind === 'terminal' && tab.spawnFailed) {
      tab.exited = true;
      tab.working = false;
      return;
    }
    if (tab?.kind === 'terminal' && (tab.agentCommand || tab.agentName || tab.agentSession)) {
      tab.exited = true;
      tab.working = false;
      // The one-shot launch already fired for the dead shell; leaving it set
      // would silently start a brand-new agent session on any later remount.
      tab.runCommand = undefined;
      tab.runCommandExecute = undefined;
      return;
    }
    void this.closeTabAnywhere(tabId);
  }

  /** Bring an exited tab's shell back in place: same pane, same cwd and profile,
   *  same xterm — so the scrollback the agent produced is still there above the
   *  new prompt. A resumable agent session is pre-typed (never auto-run): the
   *  user sees the command and decides. */
  /** Bring back every terminal on `hostId` that never started because the host
   *  was not connected yet.
   *
   *  A terminal opened before its host is up writes the reason into the pane and
   *  stays there — deliberately, so the reason can be read. But once the host
   *  connects, that pane is stale: it holds an explanation of a condition that no
   *  longer applies, and the only way out was to close it and open another. The
   *  file tree already fills itself in (`fileTree.retryForHost`); a terminal
   *  should not be the one thing that still needs doing by hand.
   *
   *  Only tabs that **failed to start** are touched. A remote terminal the user
   *  closed, or one whose shell exited on its own, is left exactly as it is. */
  restartFailedOnHost(hostId: string): void {
    const target = `ssh:${hostId}`;
    for (const { tab } of this.tabsWithWorkspace()) {
      if (tab.kind !== 'terminal' || tab.target !== target) continue;
      if (!tab.spawnFailed) continue;
      tab.spawnFailed = false;
      tab.exited = false;
      void this.restartTab(tab.id);
    }
  }

  async restartTab(tabId: string): Promise<void> {
    const tab = this.findTab(tabId);
    if (tab?.kind !== 'terminal') return;
    // Only the mounted pane can respawn in place (it owns the xterm). With no
    // controller there is nothing to restart, so leave the tab exited rather
    // than clearing the notice and stranding the user with a dead pane.
    const ctl = this.controller(tabId);
    if (!ctl) return;
    const resume = tab.agentSession ? resumeCommand(tab.agentSession) : null;
    tab.exited = false;
    await ctl.restart(resume ? { command: resume, execute: false } : undefined);
  }

  /** Close a tab in whichever workspace holds it (even a hidden one): kill its
   *  PTY and remove it, collapsing an emptied region/workspace. Called when a
   *  plain terminal's process exits (the user ran `exit`) so the pane doesn't
   *  linger open-but-unwritable — it closes completely. */
  async closeTabAnywhere(tabId: string): Promise<void> {
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      const group = groupOfTab(tree, tabId);
      if (!group) continue;
      const tab = group.tabs.find((t) => t.id === tabId);
      if (tab && !(await this.confirmDirty(tab))) return;
      if (tab?.kind === 'terminal') {
        try {
          await invoke('pty_close', { id: tabId });
        } catch {
          // Already gone — idempotent.
        }
      }
      // Both awaits above yield, and this tab can be closed meanwhile by the
      // very path that produced the exit we are reacting to. So decide from what
      // the region holds **now**, and only remove the region when removing
      // *this* tab is what empties it.
      //
      // Reading a length captured before the yield is what let one close take
      // its neighbour: the other path had already removed the closed tab, the
      // count here was therefore 1, and this branch deleted the whole region —
      // leaving a workspace with no regions, which renders nothing. Both panes
      // left the screen at once while the survivor's shell went on running on
      // the host, so it read as the app closing two terminals.
      if (!group.tabs.some((t) => t.id === tabId)) return;
      this.disposeTab(tabId);
      const remaining = group.tabs.filter((t) => t.id !== tabId);
      if (remaining.length > 0) {
        group.tabs = remaining;
        if (group.activeTabId === tabId) {
          group.activeTabId = remaining[remaining.length - 1].id;
        }
      } else {
        // Last tab in the region → drop the region from its workspace.
        const newTree = removeGroup(tree, group.id);
        if (newTree === null) {
          noteTopology('workspace emptied by an exit', `ws=${wsLabel(key)}`);
        }
        this.workspaces = { ...this.workspaces, [key]: newTree };
        if (newTree) {
          const ag = this.activeGroups[key];
          if (!ag || !findGroup(newTree, ag)) {
            this.activeGroups = {
              ...this.activeGroups,
              [key]: firstGroup(newTree).id,
            };
          }
        } else {
          const { [key]: _drop, ...rest } = this.activeGroups;
          this.activeGroups = rest;
        }
      }
      return;
    }
  }

  // --- MRU quick-switch + tab move (reorder / cross-region drag) -----------

  /** Promote a tab to the front of the MRU list (most-recently-used), and — when
   *  it is a file tab — of the file-only order the tree highlight follows. */
  private noteActivation(tabId: string): void {
    const i = this.mru.indexOf(tabId);
    if (i !== -1) this.mru.splice(i, 1);
    this.mru.unshift(tabId);
    if (this.findFileTabById(tabId)) {
      this.fileMru = [tabId, ...this.fileMru.filter((id) => id !== tabId)];
    }
  }
  /** Forget a tab that's leaving the tree (called from every close path via
   *  `disposeTab`), and drop it from any in-progress cycle. */
  private removeFromMru(tabId: string): void {
    const i = this.mru.indexOf(tabId);
    if (i !== -1) this.mru.splice(i, 1);
    const j = this.cycleOrder?.indexOf(tabId) ?? -1;
    if (j !== -1) this.cycleOrder!.splice(j, 1);
    if (this.fileMru.includes(tabId)) {
      this.fileMru = this.fileMru.filter((id) => id !== tabId);
    }
  }
  /** End an in-progress `Ctrl+Tab` cycle (the next activation reseeds it). */
  private endCycle(): void {
    clearTimeout(this.cycleTimer);
    this.cycleTimer = undefined;
    this.cycleOrder = null;
  }

  /** Cycle the active region's tabs in MRU order: `Ctrl+Tab` (forward = toward
   *  less-recently-used), `Ctrl+Shift+Tab` (backward). Repeated presses walk a
   *  frozen order; the landed tab becomes most-recently-used once the cycle
   *  settles (`CYCLE_COMMIT_MS`). No-op for a region with fewer than two tabs. */
  cycleTab(forward: boolean): void {
    if (!this.root) return;
    const group = findGroup(this.root, this.activeGroupId) ?? firstGroup(this.root);
    if (!group || group.tabs.length < 2) return;
    if (!this.cycleOrder) {
      // Freeze the order from MRU, appending any region tabs not yet seen (e.g.
      // freshly restored) in tab order; start the cursor at the active tab.
      const ids = new Set(group.tabs.map((t) => t.id));
      const order = this.mru.filter((id) => ids.has(id));
      for (const t of group.tabs) if (!order.includes(t.id)) order.push(t.id);
      this.cycleOrder = order;
      this.cycleIndex = Math.max(0, order.indexOf(group.activeTabId));
    }
    const n = this.cycleOrder.length;
    if (n < 2) return;
    this.cycleIndex = (this.cycleIndex + (forward ? 1 : -1) + n) % n;
    const target = this.cycleOrder[this.cycleIndex];
    // Activate without reshuffling MRU so the frozen order stays stable.
    group.activeTabId = target;
    this.activeGroupId = group.id;
    this.controller(target)?.focus();
    clearTimeout(this.cycleTimer);
    this.cycleTimer = setTimeout(() => {
      this.cycleOrder = null;
      this.cycleTimer = undefined;
      this.noteActivation(target);
    }, CYCLE_COMMIT_MS);
  }

  /** Move keyboard focus to the next/previous split region of the active
   *  workspace (in visual layout order), focusing that region's active terminal.
   *  No-op when there's one region or none. */
  focusSplit(dir: 1 | -1): void {
    if (!this.root) return;
    const ids = computeAreaLayout(this.root).groups.map((g) => g.group.id);
    if (ids.length < 2) return;
    const cur = Math.max(0, ids.indexOf(this.activeGroupId));
    const next = ids[(cur + dir + ids.length) % ids.length];
    this.activeGroupId = next;
    const group = findGroup(this.root, next);
    const tab = group?.tabs.find((t) => t.id === group.activeTabId);
    if (tab) {
      this.noteActivation(tab.id);
      if (tab.kind === 'terminal') this.controller(tab.id)?.focus();
    }
  }

  /** Move a tab to a position in a (possibly different) region — the tab-strip
   *  drag & drop. `toIndex` is the insertion slot in the target region (clamped;
   *  omitted = append). Within a region this just reorders (no remount). Across
   *  regions the tab's Svelte component remounts, but a terminal's live xterm
   *  instance survives and is re-parented into the new pane (see
   *  `$lib/terminal/instances`) — nothing is restored or replayed; files reopen
   *  by path. A region left empty by the move collapses. */
  moveTab(tabId: string, toGroupId: string, toIndex?: number): void {
    if (!this.root) return;
    const fromGroup = groupOfTab(this.root, tabId);
    const toGroup = findGroup(this.root, toGroupId);
    if (!fromGroup || !toGroup) return;
    const from = fromGroup.tabs.findIndex((t) => t.id === tabId);
    if (from === -1) return;
    let insertAt = toIndex ?? toGroup.tabs.length;
    // Removing an earlier slot in the same region shifts later indices left.
    if (fromGroup === toGroup && from < insertAt) insertAt -= 1;
    const [tab] = fromGroup.tabs.splice(from, 1);
    insertAt = Math.max(0, Math.min(insertAt, toGroup.tabs.length));
    toGroup.tabs.splice(insertAt, 0, tab);
    toGroup.activeTabId = tab.id;
    this.activeGroupId = toGroup.id;
    this.noteActivation(tab.id);
    if (fromGroup !== toGroup && fromGroup.tabs.length === 0) {
      // Cross-region move took the region's last tab → drop the empty region.
      this.collapseGroup(fromGroup.id);
    } else if (fromGroup !== toGroup && fromGroup.activeTabId === tabId) {
      fromGroup.activeTabId = fromGroup.tabs[fromGroup.tabs.length - 1].id;
    }
  }

  // --- Regions (split / close) --------------------------------------------
  /** Split a region into two, spawning a new region beside/below it. */
  split(
    groupId: string,
    dir: SplitDir,
    opts?: { cwd?: string; shell?: string; args?: string[]; target?: string },
  ): void {
    if (!this.root) return;
    const group = findGroup(this.root, groupId);
    if (!group) return;
    // The new pane inherits the active workspace's folder when no cwd is given,
    // so a split in a project opens in that project (not the PC home) — and on
    // the same machine, so splitting a host's terminal stays on that host.
    const target = opts?.target ?? this.inheritedTarget(this.activeWorkspace, groupId);
    const cwd = this.cwdFor(opts?.cwd, this.activeWorkspace, target);
    const fresh = newGroup({ ...opts, cwd, target });
    this.root = replaceGroup(this.root, groupId, {
      kind: 'split',
      dir,
      ratio: 0.5,
      a: group,
      b: fresh,
    });
    this.activeGroupId = fresh.id;
  }

  /** Close a whole region: guard unsaved file edits (a single aggregated prompt
   *  when several files are dirty), kill every terminal's PTY, drop per-tab
   *  state, and collapse it. */
  async closeGroup(groupId: string): Promise<void> {
    if (!this.root) return;
    const group = findGroup(this.root, groupId);
    if (!group) return;
    const dirty = group.tabs.filter((t) => t.kind === 'file' && this.fileStates.get(t.id)?.dirty);
    if (dirty.length > 0) {
      const choice = await saveDiscard.request({
        title: i18n.t('editor.unsavedTitle'),
        description: i18n.t('editor.unsavedManyDesc', { n: dirty.length }),
        saveLabel: i18n.t('editor.saveAllClose'),
        discardLabel: i18n.t('editor.discardAllClose'),
      });
      if (choice === 'cancel') return;
      if (choice === 'save') {
        for (const t of dirty) {
          const st = this.fileStates.get(t.id);
          if (!st) continue;
          try {
            await st.save(st.content);
          } catch {
            return; // a save failed → abort the close so edits survive
          }
        }
      }
    }
    for (const tab of group.tabs) {
      if (tab.kind === 'terminal') invoke('pty_close', { id: tab.id }).catch(() => {});
      this.disposeTab(tab.id);
    }
    this.collapseGroup(groupId);
  }

  /** Rename a terminal/diff/commit tab to a free-form label (an empty value
   *  clears it back to the derived title). File tabs rename the file on disk
   *  instead — see `renameFileTab`. */
  renameTab(tabId: string, title: string): void {
    const trimmed = title.trim();
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      const tab = groupOfTab(tree, tabId)?.tabs.find((x) => x.id === tabId);
      if (tab) {
        tab.customTitle = trimmed || undefined;
        return;
      }
    }
  }

  /** Rename a file tab's underlying file on disk (kept in the same folder) and
   *  re-point the open editor at the new path — the bytes and any unsaved edits
   *  are preserved. Throws (with the backend message) on failure so the caller
   *  can surface it. Returns the new absolute path. */
  async renameFileTab(tabId: string, newName: string): Promise<string> {
    let target: FileTab | undefined;
    // The workspace the tab lives in names its machine: renaming through *this*
    // machine's filesystem would fail on a host's path, or — when that path
    // happens to exist here too — rename the wrong file entirely.
    let machine: TargetId = LOCAL_TARGET;
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      const tab = groupOfTab(tree, tabId)?.tabs.find((x) => x.id === tabId);
      if (tab?.kind === 'file') {
        target = tab;
        machine = keyTarget(key);
        break;
      }
    }
    if (!target) throw new Error('file tab not found');
    const host = sshHostId(machine);
    const newPath = await renameOn(
      machine,
      target.path,
      newName,
      host === null ? undefined : sessions.generationOf(host),
    );
    await this.fileStates.get(tabId)?.repoint(newPath);
    if (target.worktree) this.diffStates.get(tabId)?.repoint(relOf(newPath, target.worktree));
    target.path = newPath;
    target.title = newPath.split('/').pop() ?? newPath;
    return newPath;
  }

  /** Re-point any open file tabs affected by a rename/move on disk (the file
   *  tree's Rename). Handles a file rename (`oldPath` is the tab's own path) and a
   *  folder rename (a tab whose path sits under `oldPath + "/"`): the path prefix
   *  is rewritten and the editor repointed, so unsaved edits and the change gutter
   *  follow the file to its new location. */
  async repathTabs(oldPath: string, newPath: string): Promise<void> {
    const prefix = oldPath + '/';
    for (const { tab } of this.tabsWithWorkspace()) {
      if (tab.kind !== 'file') continue;
      let next: string | null = null;
      if (tab.path === oldPath) next = newPath;
      else if (tab.path.startsWith(prefix)) next = newPath + tab.path.slice(oldPath.length);
      if (next === null) continue;
      tab.path = next;
      tab.title = next.split('/').pop() ?? next;
      await this.fileStates.get(tab.id)?.repoint(next);
      if (tab.worktree) this.diffStates.get(tab.id)?.repoint(relOf(next, tab.worktree));
    }
  }

  /** Force-close any open file tabs at (or under) `path` — used when the file tree
   *  deletes a file/folder. The bytes are already gone, so this skips the unsaved
   *  changes prompt; each tab's state is disposed and an emptied region/workspace
   *  is collapsed. */
  closeTabsUnder(path: string): void {
    const prefix = path + '/';
    const ids: string[] = [];
    for (const { tab } of this.tabsWithWorkspace()) {
      if (tab.kind === 'file' && (tab.path === path || tab.path.startsWith(prefix))) {
        ids.push(tab.id);
      }
    }
    for (const id of ids) this.forceRemoveTab(id);
  }

  /** Remove, at once and wherever they live, the chat tabs showing [threadId]
   *  on the machine [target] names — the conversation was closed (here from a
   *  menu, or on another device). Only the views go: nothing is sent. */
  closeChatTabsOf(threadId: string, target: TargetId | undefined): void {
    const ids: string[] = [];
    for (const { tab } of this.tabsWithWorkspace()) {
      if (tab.kind === 'chat' && tab.threadId === threadId && sameMachine(tab.target, target)) {
        ids.push(tab.id);
      }
    }
    for (const id of ids) this.forceRemoveTab(id);
  }

  /** Remove a file tab from wherever it lives with no save prompt or PTY (file
   *  tabs have neither), disposing its state and collapsing an emptied
   *  region/workspace. Mirrors the removal branch of `closeTabAnywhere`. */
  private forceRemoveTab(tabId: string): void {
    for (const key of Object.keys(this.workspaces)) {
      const tree = this.workspaces[key];
      if (!tree) continue;
      const group = groupOfTab(tree, tabId);
      if (!group) continue;
      this.disposeTab(tabId);
      if (group.tabs.length > 1) {
        group.tabs = group.tabs.filter((t) => t.id !== tabId);
        if (group.activeTabId === tabId) {
          group.activeTabId = group.tabs[group.tabs.length - 1].id;
        }
      } else {
        const newTree = removeGroup(tree, group.id);
        this.workspaces = { ...this.workspaces, [key]: newTree };
        if (newTree) {
          const ag = this.activeGroups[key];
          if (!ag || !findGroup(newTree, ag)) {
            this.activeGroups = { ...this.activeGroups, [key]: firstGroup(newTree).id };
          }
        } else {
          const { [key]: _drop, ...rest } = this.activeGroups;
          this.activeGroups = rest;
        }
      }
      return;
    }
  }

  /** Close every tab in the active workspace (the "Close all tabs" tab action):
   *  one aggregated save/discard prompt for any unsaved files, then kill all the
   *  PTYs, drop per-tab state and empty the workspace. A no-op when nothing is
   *  open. */
  async closeAllTabs(): Promise<void> {
    const tree = this.root;
    if (!tree) return;
    const tabs = [...allTabs(tree)];
    const dirty = tabs.filter((t) => t.kind === 'file' && this.fileStates.get(t.id)?.dirty);
    if (dirty.length > 0) {
      const choice = await saveDiscard.request({
        title: i18n.t('editor.unsavedTitle'),
        description: i18n.t('editor.unsavedManyDesc', { n: dirty.length }),
        saveLabel: i18n.t('editor.saveAllClose'),
        discardLabel: i18n.t('editor.discardAllClose'),
      });
      if (choice === 'cancel') return;
      if (choice === 'save') {
        for (const t of dirty) {
          const st = this.fileStates.get(t.id);
          if (!st) continue;
          try {
            await st.save(st.content);
          } catch {
            return; // a save failed → abort so edits survive
          }
        }
      }
    }
    for (const tab of tabs) {
      if (tab.kind === 'terminal') invoke('pty_close', { id: tab.id }).catch(() => {});
      this.disposeTab(tab.id);
    }
    // Empty the active workspace's region tree (shows the empty-state canvas).
    this.root = null;
    this.activeGroupId = '';
  }

  private collapseGroup(groupId: string): void {
    if (!this.root) return;
    const newRoot = removeGroup(this.root, groupId);
    if (newRoot === null) {
      // The workspace now renders nothing — and drops out of the mounted set,
      // taking every pane in it off screen in one go.
      noteTopology('workspace emptied', `ws=${wsLabel(this.activeWorkspace)}`);
    }
    // `null` means the last region closed → the workspace becomes empty.
    this.root = newRoot;
    if (newRoot === null) {
      this.activeGroupId = '';
    } else if (!findGroup(newRoot, this.activeGroupId)) {
      this.activeGroupId = firstGroup(newRoot).id;
    }
  }

  /** Drop a workspace entirely: kill all its PTYs and forget it (used when its
   *  worktree is removed). Switches to Global if it was active. */
  dropWorkspace(key: string): void {
    const tree = this.workspaces[key];
    if (tree) {
      for (const tab of allTabs(tree)) {
        if (tab.kind === 'terminal') {
          invoke('pty_close', { id: tab.id }).catch(() => {});
          if (tab.sid) delete this.snapshots[tab.sid];
        }
        this.disposeTab(tab.id);
      }
    }
    const { [key]: _root, ...restWs } = this.workspaces;
    const { [key]: _grp, ...restAg } = this.activeGroups;
    this.workspaces = restWs;
    this.activeGroups = restAg;
    this.mountedKeys = this.mountedKeys.filter((k) => k !== key);
    if (this.activeWorkspace === key) this.activeWorkspace = GLOBAL_WORKSPACE;
  }

  // --- Controllers ---------------------------------------------------------
  registerController(ptyId: string, controller: TermController): void {
    this.controllers.set(ptyId, controller);
  }
  unregisterController(ptyId: string): void {
    this.controllers.delete(ptyId);
  }
  controller(ptyId: string): TermController | undefined {
    return this.controllers.get(ptyId);
  }
  registerChatController(tabId: string, controller: ChatController): void {
    this.chatControllers.set(tabId, controller);
  }
  unregisterChatController(tabId: string, controller: ChatController): void {
    // A remount may register its replacement before the old one goes.
    if (this.chatControllers.get(tabId) === controller) this.chatControllers.delete(tabId);
  }
  chatController(tabId: string): ChatController | undefined {
    return this.chatControllers.get(tabId);
  }

  /**
   * Quote a terminal's selection into a chat of the same workspace: the one
   * used most recently there, or a new chat in the terminal's folder when the
   * workspace has none. The chat is brought forward with the quote at the end
   * of its draft. `false` when the terminal has nothing selected.
   */
  sendSelectionToChat(ptyId: string): boolean {
    const quote = quoteTerminalSelection(this.controller(ptyId)?.selection() ?? '');
    if (!quote) return false;
    const workspace = this.workspaceOfTab(ptyId) ?? this.activeWorkspace;
    const tree = this.workspaces[workspace];
    const source = tree ? [...allTabs(tree)].find((t) => t.id === ptyId) : undefined;
    const chats = tree ? [...allTabs(tree)].filter((t): t is ChatTab => t.kind === 'chat') : [];
    const rank = (t: ChatTab) => {
      const i = this.mru.indexOf(t.id);
      return i === -1 ? Number.MAX_SAFE_INTEGER : i;
    };
    let chat: ChatTab | undefined = chats.sort((a, b) => rank(a) - rank(b))[0];
    if (!chat) {
      const where = parseWorkspaceKey(workspace);
      const cwd = source?.kind === 'terminal' && source.cwd ? source.cwd : where.path;
      const id = this.openChat({
        cwd,
        ...(isLocalTarget(where.target) ? {} : { target: where.target }),
        workspace,
      });
      chat = [...allTabs(this.workspaces[workspace]!)].find((t): t is ChatTab => t.id === id && t.kind === 'chat');
      if (!chat) return false;
    }
    this.revealTab(workspace, chat.id);
    const controller = this.chatController(chat.id);
    if (controller) controller.quote(quote);
    else chat.draft = chat.draft ? `${chat.draft}\n\n${quote}` : quote;
    return true;
  }

  /** The id of the tab the active region shows, whatever its kind. */
  activeTabId(): string | null {
    if (!this.root) return null;
    const group = findGroup(this.root, this.activeGroupId) ?? firstGroup(this.root);
    return group?.activeTabId ?? null;
  }
}

/** Singleton terminal store shared across the app. */
export const terminals = new TerminalStore();

// A PTY that ends while its pane is parked reaches the model here, at once,
// instead of waiting to be replayed when that tab is next adopted.
setParkedExitHandler((id) => terminals.handleShellExit(id));
