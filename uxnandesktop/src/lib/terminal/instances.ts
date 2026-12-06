// Live xterm instances, keyed by terminal id, that OUTLIVE their Svelte
// component — the VS Code model: a terminal's xterm (buffer, parser state,
// scrollback, addons, PTY event wiring) is created ONCE and only its DOM element
// moves when the pane moves. `Terminal.svelte` mounts *adopt* the instance
// (append its wrapper element, register view hooks) and *park* it on unmount
// (detach the wrapper, keep everything alive); the instance is disposed only
// when its tab truly closes.
//
// This replaces the old destroy-and-replay model, where dragging a tab to
// another region recreated xterm from scratch and replayed the backend's raw
// output ring buffer into it. Replaying a full-screen TUI's raw byte stream is
// unsound by construction: the ring could start mid-escape-sequence (parser
// desync → dropped/garbled cells), the replay raced live `pty:output` events,
// xterm's auto-replies to queries embedded in the replayed bytes had to be
// suppressed, and ConPTY drops a same-size resize so the TUI never repainted
// over the damage. Keeping the instance alive removes that entire failure class:
// nothing is ever replayed, no output event is ever missed mid-move, and the
// buffer/scrollback survive by simply never being destroyed.
//
// PTY lifecycle note: PTY event subscriptions (`pty:output:{id}`, `pty:exit:{id}`)
// live here, on the instance, so output keeps streaming into the buffer even
// during the brief parked window of a drag. The GPU (WebGL) renderer is
// attached by the mount that shows the terminal (see `Terminal.svelte`); how
// many HIDDEN terminals keep theirs is decided here, against the resource
// mode's budget (see *GPU renderer retention* below).

import { invoke } from '@tauri-apps/api/core';
import { SvelteSet } from 'svelte/reactivity';
import { listen } from '@tauri-apps/api/event';
import { Terminal, type ITerminalOptions } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SerializeAddon } from '@xterm/addon-serialize';
import { SearchAddon } from '@xterm/addon-search';
import { LigaturesAddon } from '@xterm/addon-ligatures';
import { WebLinksAddon } from '@xterm/addon-web-links';
import type { WebglAddon } from '@xterm/addon-webgl';
import { openUrl } from '$lib/api';
import { ensureMcpLaunch, launchExecutable, withMcpLaunch } from '$lib/mcpLaunch';
import { runAgentLaunch } from '$lib/terminal/agentLaunch';
import { agentMonitor } from '$lib/state/agentMonitor.svelte';
import { KeyboardProtocol } from '$lib/terminal/keyboardProtocol';
import { DEFAULT_TERMINAL_SCROLLBACK, SNAPSHOT_SCROLLBACK } from '$lib/terminal/scrollback';
import { scanForJunctionBlock, forgetJunctionBlock } from '$lib/terminal/windowsJunctionGuard';
import {
  launchDelayMs,
  RUN_COMMAND_FALLBACK_MS,
  RUN_COMMAND_QUIET_MS,
} from '$lib/terminal/launchTiming';

/** Read CSI parameter `i` as a non-negative integer, or `def` when absent.
 *  (xterm hands sub-parameters as `number[]`; the keyboard sequences handled
 *  here never use them, so those are treated as absent.) */
function numParam(params: (number | number[])[], i: number, def: number): number {
  const v = params[i];
  return typeof v === 'number' && v >= 0 ? v : def;
}

// Shell output is debounced before typing an agent command so profile scripts
// can finish drawing their prompt. Quiet shells still launch via the fallback.
// The timing rule itself lives in `launchTiming.ts` — a shell on a host is not
// ready when its channel opens, and typing then splits the command.


/** Spawn parameters for the instance's PTY. Fixed per tab — they come from the
 *  tab's state — with one exception: `respawnPty` re-arms `runCommand` when an
 *  exited pane is restarted, since the one-shot launch has to be allowed to fire
 *  again for the new shell. */
export interface TerminalSpawnSpec {
  cwd?: string;
  shell?: string;
  args?: string[];
  /** One-shot agent command typed into the shell once it settles. */
  runCommand?: string;
  /** Whether `runCommand` is auto-run (Enter appended) or only pre-typed. */
  runCommandExecute?: boolean;
  env?: [string, string][];
  /** Workspace key the tab belongs to at spawn time — only so the backend's
   *  resource monitor can attribute the shell's cost to its workspace. */
  workspace?: string;
  /** Machine to open the shell on. Absent = this one. An `ssh:<hostId>` target
   *  opens a channel on that host's live session instead of spawning a process
   *  here; everything downstream (output events, resize, close) is identical,
   *  which is why nothing else in this file needs to know. */
  target?: string;
  /** The tab's persistent session id. On a host it names the terminal in that
   *  host's daemon, so a tab recreated after a restart attaches to the terminal
   *  it had there instead of opening another. */
  sid?: string;
}

/** Everything needed to build a fresh instance. */
export interface TerminalCreateOptions {
  /** Resolved appearance (theme/font/cursor) for the new xterm. */
  options: ITerminalOptions;
  /** Load the ligatures addon (must happen before WebGL — see Terminal.svelte). */
  ligatures: boolean;
  /** Make printed URLs Ctrl/Cmd-clickable via the integrated-browser policy. */
  webLinks: boolean;
  spec: TerminalSpawnSpec;
}

/** View-side callbacks of the currently-adopting mount. Empty while parked. */
export interface MountHooks {
  /** Runs after each PTY chunk is parsed (the mount un-pauses rendering). */
  onOutput?: () => void;
  /** Runs when the PTY process exits. */
  onExit?: () => void;
}

export interface TerminalInstance {
  readonly id: string;
  readonly term: Terminal;
  readonly fit: FitAddon;
  /** Serializes the PARSED screen+scrollback to ANSI (workspace sleep / the
   *  close-time snapshot). Unlike the removed raw-byte ring replay, this is
   *  sound by construction: it emits cell contents and attributes, never a
   *  mid-escape stream and never device queries. */
  readonly serializer: SerializeAddon;
  /** Find in the buffer (the pane's find bar). On the instance, like every
   *  addon, so a moved pane keeps its matches and the bar's place. */
  readonly search: SearchAddon;
  /** Kitty/CSI-u keyboard protocol state — negotiated by apps in the PTY, so it
   *  must survive remounts with the instance. */
  readonly kbd: KeyboardProtocol;
  /** The DOM element xterm renders into; mounts append/detach it to move panes. */
  readonly wrapper: HTMLDivElement;
  readonly spec: TerminalSpawnSpec;
  /** GPU renderer handle + last context-loss timestamp. Owned by mounts (bound
   *  to pane visibility); stored here so a remount finds the live addon. */
  renderer: WebglAddon | undefined;
  webglLossAt: number;
  /** Last grid the PTY is KNOWN to have (spawn size, or a `pty_resize` that was
   *  actually sent to a live session). Resize only on a real change, so a
   *  redundant SIGWINCH never makes a full-screen TUI repaint/jump. */
  lastCols: number;
  lastRows: number;
  /** Latest grid the view wants (from fits). Resizes requested before the PTY
   *  exists land here and are flushed right after spawn — a resize must never
   *  race `pty_create` (a swallowed NotFound used to poison the dedupe and leave
   *  the shell permanently on the wrong grid: prompts painted mid-screen, short
   *  names overwriting long ones). 0 = no fit has produced a grid yet. */
  desiredCols: number;
  desiredRows: number;
  /** The backend rejected the spawn (missing shell / bad profile). */
  spawnFailed: boolean;
  /** The agent `runCommand` was already typed (never re-type into a live agent). */
  launched: boolean;
  /** This PTY has produced at least one byte. On a host that is the only proof
   *  its shell is actually up: the channel opens well before the shell does. */
  sawOutput: boolean;
  /** `pty:exit` arrived while parked; the next adopting mount fires its onExit. */
  exitedWhileParked: boolean;
  /** Token of the adopting mount (null while parked). Guards against the
   *  mount/unmount overlap during a drag: Svelte may run the new mount before
   *  the old unmount, so release/dispose only act for the CURRENT adopter. */
  adopter: symbol | null;
  hooks: MountHooks;
  /* internal */
  launchTimer: ReturnType<typeof setTimeout> | undefined;
  disposables: (() => void)[];
}

const registry = new Map<string, TerminalInstance>();

/** How many matches the find bar marks; past it the count reads "1000+". */
export const FIND_HIGHLIGHT_LIMIT = 1000;

/** Told when a PTY ends while its pane is parked (its workspace unmounted).
 *
 *  Without this the model hears nothing: the exit waits on the instance and is
 *  replayed the next time that tab is adopted — so a terminal that died in a
 *  background workspace looks alive until you touch it, and then closes *as you
 *  click something else*. Two tabs appearing to close together is what that
 *  looks like from the outside. The store registers the handler; keeping it a
 *  callback keeps this module free of the store it would otherwise import. */
let onParkedExit: ((id: string) => void) | null = null;

export function setParkedExitHandler(handler: (id: string) => void): void {
  onParkedExit = handler;
}
/** In-flight creations, so two overlapping mounts of the same id (drag remount)
 *  never build two instances / spawn two PTYs. */
const pending = new Map<string, Promise<TerminalInstance>>();

export function getInstance(id: string): TerminalInstance | undefined {
  return registry.get(id);
}

/** Terminals whose PTY accepts writes (spawn finished, or re-attached after a
 *  reload of the window). Reactive, so what follows a terminal's shell — the
 *  sessions its agent holds — updates when one starts or goes. */
const readyPtys = new SvelteSet<string>();

/** Whether a terminal's shell is running. Reactive. */
export function ptyRunning(id: string): boolean {
  return readyPtys.has(id);
}

/** When the person last typed (or pasted) into each terminal, epoch ms. Not
 *  reactive: it is asked at the moment something wants to type into the same
 *  prompt — a note to a coordinator must never land in a half-written line. */
const inputAt = new Map<string, number>();

/** When the person last typed into terminal `id` (epoch ms), if ever. */
export function lastUserInput(id: string): number | undefined {
  return inputAt.get(id);
}

/** Serialize a live instance's parsed screen + last `scrollback` lines as ANSI
 *  (for workspace sleep and the close-time snapshot). `null` when the instance
 *  doesn't exist or serialization throws. */
export function serializeInstance(id: string, scrollback = SNAPSHOT_SCROLLBACK): string | null {
  const inst = registry.get(id);
  if (!inst) return null;
  try {
    return inst.serializer.serialize({ scrollback });
  } catch {
    return null;
  }
}

/**
 * The terminal's visible conversation as PLAIN text — the last `maxLines`
 * non-empty lines of screen + scrollback, ANSI already resolved.
 *
 * This is the only source of a session's content that works for **every**
 * agent. The hook payload is not: measured against a real run, only Claude
 * reports a prompt or a reply through it, so anything built on `hook.prompt`
 * silently does nothing for the other six.
 *
 * Unlike {@link serializeInstance} (which emits ANSI so a pane can be
 * restored), this walks the parsed buffer, so the caller gets text a model can
 * read. Returns `null` when the instance is gone.
 */
export function readInstanceText(id: string, maxLines = 120): string | null {
  const inst = registry.get(id);
  if (!inst) return null;
  try {
    const buf = inst.term.buffer.active;
    const end = buf.length;
    const start = Math.max(0, end - maxLines);
    const lines: string[] = [];
    for (let i = start; i < end; i++) {
      const line = buf.getLine(i);
      if (!line) continue;
      const text = line.translateToString(true).trimEnd();
      // Blank rows are mostly padding from full-screen TUIs; dropping them
      // keeps the excerpt dense enough to be worth summarizing.
      if (text) lines.push(text);
    }
    return lines.join('\n');
  } catch {
    return null;
  }
}

/** Get-or-create the instance for `id`. `created` tells the caller whether it
 *  owns first-time setup (spawning the PTY). `host` is only used on creation. */
export async function acquireInstance(
  id: string,
  host: HTMLElement,
  build: () => TerminalCreateOptions,
): Promise<{ inst: TerminalInstance; created: boolean }> {
  const existing = registry.get(id);
  if (existing) return { inst: existing, created: false };
  const inFlight = pending.get(id);
  if (inFlight) return { inst: await inFlight, created: false };
  const creation = createInstance(id, host, build());
  pending.set(id, creation);
  try {
    const inst = await creation;
    registry.set(id, inst);
    return { inst, created: true };
  } finally {
    pending.delete(id);
  }
}

/** Adopt the instance into a mount: move its element under `host`, register the
 *  mount's hooks, and deliver an exit that happened while parked. */
export function adoptInstance(
  inst: TerminalInstance,
  host: HTMLElement,
  token: symbol,
  hooks: MountHooks,
): void {
  inst.adopter = token;
  inst.hooks = hooks;
  // appendChild MOVES the node when it's already parented elsewhere (a drag
  // remount that runs before the old unmount) — never a copy, never a remount
  // of xterm's internals.
  host.appendChild(inst.wrapper);
  if (inst.exitedWhileParked) {
    inst.exitedWhileParked = false;
    queueMicrotask(() => inst.hooks.onExit?.());
  }
}

/** Park the instance (unmount without closing): detach its element and drop the
 *  mount's hooks, keeping xterm + PTY wiring alive. No-op unless `token` is the
 *  current adopter (see `adopter`). Returns whether it released. */
export function releaseInstance(id: string, token: symbol): boolean {
  const inst = registry.get(id);
  if (!inst || inst.adopter !== token) return false;
  inst.adopter = null;
  inst.hooks = {};
  inst.wrapper.remove();
  return true;
}

/** Destroy the instance for real (its tab closed): unlisten PTY events, dispose
 *  xterm (which disposes its loaded addons, including any live renderer), and
 *  forget it. Idempotent. */
export function disposeInstance(id: string): void {
  const inst = registry.get(id);
  if (!inst) return;
  registry.delete(id);
  forgetHidden(inst);
  readyPtys.delete(id);
  inputAt.delete(id);
  forgetJunctionBlock(id);
  if (inst.launchTimer) clearTimeout(inst.launchTimer);
  for (const dispose of inst.disposables.splice(0)) {
    try {
      dispose();
    } catch {
      // Listener already gone (teardown race) — keep disposing the rest.
    }
  }
  try {
    inst.term.dispose();
  } catch {
    // Core already torn down — nothing left to free.
  }
  inst.wrapper.remove();
}

// --- GPU renderer retention ------------------------------------------------
//
// Showing a terminal that kept its WebGL renderer is a repaint. Showing one
// that gave it back rebuilds the renderer from nothing — a new GPU context, its
// shaders and glyph textures — which took 0.4–0.8 s per pane in a debug build:
// the stall people felt switching to a terminal tab. So a hidden terminal keeps
// its renderer, up to the resource mode's `hiddenTerminalRenderers` budget,
// and the ones hidden longest give theirs back first. The budget exists
// because every kept renderer holds GPU memory and a webview caps its live
// WebGL contexts (WebView2 at 16, shared with the panes on screen); Efficient
// keeps none, which is the release-on-hide this replaced.

/** Hidden terminals holding a renderer, the longest hidden first. */
const hiddenRenderers: TerminalInstance[] = [];

function forgetHidden(inst: TerminalInstance): void {
  const index = hiddenRenderers.indexOf(inst);
  if (index >= 0) hiddenRenderers.splice(index, 1);
}

/** The terminal is on screen again: its renderer is no longer a hidden one. */
export function rendererShown(inst: TerminalInstance): void {
  forgetHidden(inst);
}

/** The terminal went off screen: keep its renderer while the budget allows,
 *  and give back the renderers hidden longest beyond it. */
export function rendererHidden(inst: TerminalInstance, budget: number): void {
  forgetHidden(inst);
  if (inst.renderer) hiddenRenderers.push(inst);
  // A renderer lost to a context loss while hidden no longer counts.
  for (let i = hiddenRenderers.length - 1; i >= 0; i--) {
    if (!hiddenRenderers[i]!.renderer) hiddenRenderers.splice(i, 1);
  }
  while (hiddenRenderers.length > Math.max(0, budget)) {
    const oldest = hiddenRenderers.shift();
    if (oldest) releaseRenderer(oldest);
  }
}

/** Dispose a renderer defensively. xterm's WebGL disposer reaches into the
 *  terminal core (to swap back to the DOM renderer), which throws if the core
 *  is mid-teardown (unmount / HMR races); an uncaught throw there would leave
 *  xterm with no renderer at all — a blank pane. Swallow it and clear the
 *  handle (only when it is still the instance's current one). */
export function disposeRenderer(
  inst: TerminalInstance,
  target: WebglAddon | undefined = inst.renderer,
): void {
  if (inst.renderer === target) inst.renderer = undefined;
  try {
    target?.dispose();
  } catch {
    // Already disposed or core torn down — nothing else to clean up.
  }
}

/** Give a terminal's GPU context back now. `dispose()` alone reverts xterm to
 *  the DOM renderer but on Windows/ANGLE does NOT reclaim the WebGL context
 *  promptly — it waits for GC, so released renderers would keep counting
 *  against WebView2's live-context budget until new terminals can't get a
 *  context (a blank pane). So after disposing, the context is explicitly lost
 *  and the canvas zeroed, freeing the slot now. xterm keeps parsing into the
 *  buffer through the DOM fallback, so no output is lost; the next reveal
 *  attaches a fresh renderer. */
export function releaseRenderer(inst: TerminalInstance): void {
  forgetHidden(inst);
  if (!inst.renderer) return;
  // Capture the WebGL canvas BEFORE dispose detaches it. Queried on the
  // wrapper: that is where xterm's DOM lives, whichever mount parents it.
  const canvases = Array.from(inst.wrapper.querySelectorAll('canvas'));
  disposeRenderer(inst, inst.renderer);
  for (const canvas of canvases) {
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl2');
    } catch {
      gl = null;
    }
    if (!gl) continue; // a non-WebGL (DOM/2D) canvas — nothing to release
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // Context already lost — the slot is freed regardless.
    }
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** Test seam: the hidden terminals currently keeping a renderer, longest
 *  hidden first. */
export function hiddenRendererIds(): string[] {
  return hiddenRenderers.map((inst) => inst.id);
}

/** Ask for the PTY grid to match the view's grid. This is the ONLY path that
 *  may call `pty_resize`, and it upholds two invariants that kill the
 *  spawn/resize race for good:
 *
 *  1. **Never resize a PTY that doesn't exist yet.** A fit can settle while
 *     `pty_create` is still in flight; sending the resize then hits NotFound,
 *     and swallowing it while recording the size as "sent" used to poison the
 *     change-dedupe — the correction was never retried, leaving ConPTY on the
 *     spawn-default 80×24 while xterm showed the real grid (PowerShell painting
 *     its prompt mid-screen, short names overwriting long ones, doubled
 *     headers). Pre-spawn requests are stashed in `desiredCols/Rows` and
 *     flushed by `spawnPty` the moment the session exists.
 *  2. **Never let a failed resize block a future one.** On a rejected
 *     `pty_resize` the known-grid is reset so the next fit retries instead of
 *     being deduped away. */
export function requestPtyResize(inst: TerminalInstance, cols: number, rows: number): void {
  if (cols <= 0 || rows <= 0) return;
  inst.desiredCols = cols;
  inst.desiredRows = rows;
  if (!readyPtys.has(inst.id)) return; // stashed — spawnPty flushes it
  if (cols === inst.lastCols && rows === inst.lastRows) return;
  inst.lastCols = cols;
  inst.lastRows = rows;
  invoke('pty_resize', { id: inst.id, cols, rows }).catch(() => {
    // Don't let a lost resize masquerade as the PTY's real grid.
    inst.lastCols = 0;
    inst.lastRows = 0;
  });
}

/** Spawn the instance's PTY (first-time setup, called by the creating mount
 *  after the first fit so the grid is real). Resolves `fresh: false` when the
 *  backend already had a live PTY for this id — that can only mean the webview
 *  reloaded (dev/HMR) over a surviving backend, since in-app remounts adopt the
 *  live instance and never respawn; a repaint nudge is sent for that case. On a
 *  backend rejection (missing shell / bad profile) resolves with `error` so the
 *  mount can surface it in the pane; outside Tauri (plain web preview) there is
 *  no backend and the spawn quietly reports `fresh: true`. */
export async function spawnPty(
  inst: TerminalInstance,
  cols: number,
  rows: number,
): Promise<{ fresh: boolean; error?: string }> {
  const { spec } = inst;
  try {
    const fresh = await invoke<boolean>('pty_create', {
      id: inst.id,
      cwd: spec.cwd,
      shell: spec.shell,
      args: spec.args,
      env: spec.env,
      cols,
      rows,
      // "" is the global workspace — meaningless as an attribution target.
      workspace: spec.workspace || null,
      target: spec.target ?? null,
      // The agent this terminal is opened to launch, if any: an env-based MCP
      // registration that must not reach every shell (OpenCode 2's) goes only
      // on the terminal that launches it.
      launching: launchExecutable(spec.runCommand ?? '') || null,
      sid: spec.sid ?? null,
    });
    // The PTY now exists at exactly `cols`×`rows`; record that as the known
    // grid, then flush any fit that settled while the spawn was in flight so
    // the shell and xterm can never disagree about the grid.
    inst.lastCols = cols;
    inst.lastRows = rows;
    readyPtys.add(inst.id);
    if (inst.desiredCols > 0 && inst.desiredRows > 0) {
      requestPtyResize(inst, inst.desiredCols, inst.desiredRows);
    }
    // A terminal that already existed is running whatever it was running — a
    // webview reload over a live PTY, or a tab that found its terminal again in
    // a host's daemon after a restart. Its one-shot launch is spent: typing it
    // now would land the command in the middle of the agent it already started.
    if (!fresh) inst.launched = true;
    // Quiet-prompt fallback: shells whose profile prints nothing still launch.
    scheduleAgentLaunch(inst, RUN_COMMAND_FALLBACK_MS);
    // Nudge against the grid the PTY was just synced to (not the spawn args —
    // the flush above may have moved it).
    if (!fresh) await nudgeRepaint(inst, inst.lastCols, inst.lastRows);
    return { fresh };
  } catch (e) {
    if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
      inst.spawnFailed = true;
      const error =
        e && typeof e === 'object' && 'message' in e
          ? String((e as { message: unknown }).message)
          : String(e);
      return { fresh: true, error };
    }
    // Plain web preview — no backend to spawn; the xterm still renders.
    return { fresh: true };
  }
}

/** Respawn this instance's shell **in place**, after the previous one ended.
 *
 *  Keeps the xterm — and with it the whole scrollback — and replaces only the
 *  dead PTY behind it, so restarting a terminal never costs the user what the
 *  agent already printed. `pty_close` runs first because the backend still holds
 *  the finished session under this id and `pty_create` is idempotent per id: it
 *  would report the corpse as "already there" and spawn nothing.
 *
 *  `runCommand` re-arms the one-shot launch (an agent's resume command,
 *  pre-typed unless `execute` says otherwise, so nothing auto-runs behind the
 *  user's back); omitting it brings back a bare shell. */
export async function respawnPty(
  inst: TerminalInstance,
  runCommand?: { command: string; execute?: boolean },
): Promise<{ error?: string }> {
  await invoke('pty_close', { id: inst.id }).catch(() => {
    // Already reaped by the backend — the respawn below is what matters.
  });
  if (inst.launchTimer) {
    clearTimeout(inst.launchTimer);
    inst.launchTimer = undefined;
  }
  // Back to the pre-spawn state: a fresh PTY knows nothing of the old grid, and
  // the one-shot launch has to be allowed to fire again for the new shell.
  readyPtys.delete(inst.id);
  inst.spawnFailed = false;
  inst.launched = false;
  inst.lastCols = 0;
  inst.lastRows = 0;
  inst.spec.runCommand = runCommand?.command;
  inst.spec.runCommandExecute = runCommand ? runCommand.execute === true : undefined;
  const { error } = await spawnPty(
    inst,
    inst.term.cols || inst.desiredCols || 80,
    inst.term.rows || inst.desiredRows || 24,
  );
  return { error };
}

/** Ask a pre-existing PTY (webview reload over a live backend) for a full
 *  repaint. ConPTY has no reattach protocol and drops a same-size resize, so
 *  bounce the row count once: the real WINCH makes a full-screen TUI redraw its
 *  screen instead of leaving the fresh xterm empty until the next byte. */
async function nudgeRepaint(inst: TerminalInstance, cols: number, rows: number): Promise<void> {
  if (cols <= 0 || rows <= 0) return; // grid unknown (a resize just failed) — skip
  try {
    await invoke('pty_resize', { id: inst.id, cols, rows: Math.max(1, rows - 1) });
    await invoke('pty_resize', { id: inst.id, cols, rows });
    inst.lastCols = cols;
    inst.lastRows = rows;
  } catch {
    // Backend gone mid-call — nothing to repaint.
  }
}

/** Debounced one-shot typing of the agent launch command, once the PTY is ready
 *  and the shell's profile output has gone quiet.
 *
 *  This is also where uxnan's browser MCP server is registered with the agent:
 *  the command line gets that CLI's per-launch flags appended
 *  (`$lib/mcpLaunch`), so the `browser_*` tools exist for this process and
 *  nowhere else — plus any flag the CLI needs for that per-launch wiring to
 *  reach it at all (OpenCode 2's `--standalone`). Doing it here instead of at each call site covers a fresh
 *  launch, a resumed session and a woken tab with one transform, and leaves
 *  every non-agent command untouched. */
export function scheduleAgentLaunch(inst: TerminalInstance, delay = RUN_COMMAND_QUIET_MS): void {
  const { runCommand, runCommandExecute = true } = inst.spec;
  if (!runCommand || !readyPtys.has(inst.id) || inst.spawnFailed || inst.launched) return;
  if (inst.launchTimer) clearTimeout(inst.launchTimer);
  const wait = launchDelayMs({
    target: inst.spec.target,
    sawOutput: inst.sawOutput,
    requested: delay,
  });
  inst.launchTimer = setTimeout(() => {
    inst.launchTimer = undefined;
    // `runAgentLaunch` claims the one-shot before awaiting anything — see it for
    // why that ordering is the whole correctness argument, and what typed the
    // launch line into the running agent when it was not.
    void runAgentLaunch(inst, async () => {
      await ensureMcpLaunch(inst.spec.target);
      const command = withMcpLaunch(runCommand, inst.spec.shell, inst.spec.target);
      // Auto-run appends Enter; "type only" leaves the line for the user to run.
      await invoke('pty_write', {
        id: inst.id,
        data: runCommandExecute ? `${command}\r` : command,
      });
    });
  }, wait);
}

async function createInstance(
  id: string,
  host: HTMLElement,
  opts: TerminalCreateOptions,
): Promise<TerminalInstance> {
  const wrapper = document.createElement('div');
  wrapper.style.width = '100%';
  wrapper.style.height = '100%';
  // In the document before `open()` so xterm measures real font metrics.
  host.appendChild(wrapper);

  const term = new Terminal({
    ...opts.options,
    // Bounded scrollback caps per-terminal memory (instances stay alive for the
    // tab's whole life, so this is the effective limit on retained output). The
    // value is user-configurable (Settings → Terminal, passed in via
    // `opts.options.scrollback`); the fallback covers callers that don't set it.
    scrollback: opts.options.scrollback ?? DEFAULT_TERMINAL_SCROLLBACK,
    // The find bar marks every match through xterm's decoration API, which
    // xterm still files under its proposed API.
    allowProposedApi: true,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  const serializer = new SerializeAddon();
  term.loadAddon(serializer);
  const search = new SearchAddon({ highlightLimit: FIND_HIGHLIGHT_LIMIT });
  term.loadAddon(search);
  term.open(wrapper);

  // Ligatures are loaded BEFORE the WebGL renderer, on purpose. xterm bakes its
  // glyph texture atlas when WebGL activates; a ligatures addon loaded afterwards
  // registers its character joiner too late to reach the already-baked atlas, so
  // ligated glyphs render doubled/ghosted over their plain forms on ligature-heavy
  // TUIs (Codex) — xterm #3303. Registering the character joiner first means the
  // atlas is built with ligatures resolved from the very first frame. (WebGL is
  // attached later, per-mount, and only while the pane is visible.)
  if (opts.ligatures) {
    try {
      term.loadAddon(new LigaturesAddon());
    } catch {
      // Ligatures addon unavailable — glyphs still render, just without ligatures.
    }
  }

  // Make printed URLs clickable, routed through the integrated-browser link
  // policy (in-app tab / OS browser / prompt). Like VS Code: only Ctrl/Cmd-click
  // follows a link; a plain click is just text selection.
  if (opts.webLinks) {
    try {
      term.loadAddon(
        new WebLinksAddon((event, uri) => {
          if (!event.ctrlKey && !event.metaKey) return;
          event.preventDefault();
          void openUrl(uri).catch(() => {});
        }),
      );
    } catch {
      // web-links addon unavailable — URLs just stay non-clickable.
    }
  }

  const inst: TerminalInstance = {
    id,
    term,
    fit,
    serializer,
    search,
    kbd: new KeyboardProtocol(),
    wrapper,
    spec: opts.spec,
    renderer: undefined,
    webglLossAt: 0,
    lastCols: 0,
    lastRows: 0,
    desiredCols: 0,
    desiredRows: 0,
    spawnFailed: false,
    launched: false,
    sawOutput: false,
    exitedWhileParked: false,
    adopter: null,
    hooks: {},
    launchTimer: undefined,
    disposables: [],
  };

  const ptyWrite = (data: string) => invoke('pty_write', { id, data }).catch(() => {});

  // Layer 2 monitoring: agents that update the terminal title (OSC 0/2) report
  // their state in it ("thinking…", "waiting for input", "done"); map it.
  const titleSub = term.onTitleChange((title) => agentMonitor.noteTitle(id, title));
  inst.disposables.push(() => titleSub.dispose());

  // User input → PTY stdin. Wired at creation — BEFORE the PTY spawns — because
  // on Windows ConPTY/PowerShell emit a cursor-position query (DSR `ESC[6n`) at
  // startup and BLOCK until the terminal replies; xterm generates that reply and
  // delivers it here. If this handler didn't exist yet, the reply would be
  // dropped and the shell would hang forever without printing its prompt. With
  // instances there is also never a snapshot replay, so every reply xterm emits
  // belongs to the live shell — no suppression window needed.
  const dataSub = term.onData((data) => {
    inputAt.set(id, Date.now());
    void ptyWrite(data);
  });
  inst.disposables.push(() => dataSub.dispose());

  // Kitty/CSI-u protocol negotiation: an app enables/queries it via these
  // prefixed `… u` sequences. The handlers update `kbd`'s flag stack (which
  // must survive remounts — hence instance-level); a query is answered straight
  // back to the PTY.
  for (const handler of [
    term.parser.registerCsiHandler({ prefix: '?', final: 'u' }, () => {
      void ptyWrite(inst.kbd.queryReply());
      return true;
    }),
    term.parser.registerCsiHandler({ prefix: '>', final: 'u' }, (params) => {
      inst.kbd.push(numParam(params, 0, 0));
      return true;
    }),
    term.parser.registerCsiHandler({ prefix: '<', final: 'u' }, (params) => {
      inst.kbd.pop(numParam(params, 0, 1));
      return true;
    }),
    term.parser.registerCsiHandler({ prefix: '=', final: 'u' }, (params) => {
      inst.kbd.set(numParam(params, 0, 0), numParam(params, 1, 1));
      return true;
    }),
  ]) {
    inst.disposables.push(() => handler.dispose());
  }

  // PTY event wiring lives on the INSTANCE (not the mount) so output keeps
  // streaming into the buffer while parked mid-drag — no event is ever missed,
  // which is what makes remount-without-replay lossless. Subscribed before
  // `pty_create` can run, so no early output is missed either. Outside Tauri
  // (plain web preview) `listen` rejects — the xterm still works locally.
  try {
    const unOutput = await listen<number[]>(`pty:output:${id}`, (e) => {
      const bytes = new Uint8Array(e.payload);
      inst.sawOutput = true;
      inst.term.write(bytes, () => inst.hooks.onOutput?.());
      agentMonitor.noteOutput(id);
      scheduleAgentLaunch(inst);
      // Windows only: guide the user when a command trips the OS redirection-trust
      // mitigation on a junction/symlink in this path (see `windowsJunctionGuard`).
      scanForJunctionBlock(id, bytes);
    });
    const unExit = await listen(`pty:exit:${id}`, () => {
      if (inst.hooks.onExit) inst.hooks.onExit();
      else {
        // Keep the flag: an adopting mount still needs to render the ended
        // state. But tell the model *now*, so the tab reflects it where the
        // user can see it rather than at the next adoption.
        inst.exitedWhileParked = true;
        onParkedExit?.(id);
      }
    });
    inst.disposables.push(unOutput, unExit);
  } catch {
    // No Tauri event bus (web preview) — leave the terminal render-only.
  }

  return inst;
}
