<script module lang="ts">
  // One-shot guards for `recordRenderer` (see it, below, for why the renderer is
  // logged once per outcome rather than per attach). Module-level on purpose:
  // which renderer xterm can get is a property of the webview, so the first
  // terminal to find out has answered it for the whole app.
  let loggedAccelerated = false;
  let loggedFallback = false;
</script>

<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import type { Terminal } from "@xterm/xterm";
  import type { FitAddon } from "@xterm/addon-fit";
  import { WebglAddon } from "@xterm/addon-webgl";
  import "@xterm/xterm/css/xterm.css";
  import { i18n } from "$lib/i18n";
  import { clipboardRead, clipboardWrite } from "$lib/clipboard";
  import { terminals } from "$lib/state/terminals.svelte";
  import { app } from "$lib/state/app.svelte";
  import {
    acquireInstance,
    adoptInstance,
    releaseInstance,
    disposeInstance,
    disposeRenderer,
    releaseRenderer,
    rendererHidden,
    rendererShown,
    requestPtyResize,
    respawnPty,
    spawnPty,
    type TerminalInstance,
  } from "$lib/terminal/instances";
  import { isMac, routeTerminalKey, runAppAction } from "$lib/keyboard";
  import { diagnosticsLog } from "$lib/api";

  import { terminalKeyboard } from "$lib/state/terminalKeyboard.svelte";
  import { agentStatus } from "$lib/state/agentStatus.svelte";
  import { resourceMode } from "$lib/state/resourceMode.svelte";
  import { control, focus, icon } from "$lib/design";
  import { cn } from "$lib/utils";
  import { Button } from "$lib/components/ui/button";
  import { Icon } from "$lib/components/ui/icon";
  import ArrowDown01Icon from "@hugeicons/core-free-icons/ArrowDown01Icon";
  import FindBar, { type FindCount, type FindOption } from "./FindBar.svelte";
  import { findDecorations } from "$lib/terminal/findDecorations";
  import type { ISearchOptions } from "@xterm/addon-search";

  // This component is the VIEW of a terminal: it adopts the persistent xterm
  // instance for `id` (see `$lib/terminal/instances`), parents its element into
  // this pane, and drives everything visibility-shaped — fit/resize, the GPU
  // renderer's lifecycle, repaints, focus, theme. The xterm itself (buffer,
  // parser, PTY event wiring) lives on the instance and SURVIVES this component:
  // dragging a tab to another region remounts the component but only re-parents
  // the same DOM element, so nothing is replayed and no output is ever missed.
  // The instance is disposed here only when its tab no longer exists.

  // Effective terminal appearance (general theme base + per-terminal overrides:
  // font, size, line height, spacing, weight, ligatures, cursor, ANSI colors).
  const termOpts = $derived(app.resolveTerminal());

  let {
    id,
    focused,
    cwd,
    shell,
    args,
    runCommand,
    runCommandExecute = true,
    env,
    target,
    sid,
    onexit,
  }: {
    id: string;
    focused: boolean;
    cwd?: string;
    shell?: string;
    args?: string[];
    runCommand?: string;
    /** Whether `runCommand` is auto-run (Enter appended) or only pre-typed. */
    runCommandExecute?: boolean;
    env?: [string, string][];
    /** Machine to open the shell on (`ssh:<hostId>`); absent = this one. */
    target?: string;
    /** The tab's persistent session id (see `TerminalSpawnSpec.sid`). */
    sid?: string;
    onexit?: () => void;
  } = $props();

  let el: HTMLDivElement;
  let inst: TerminalInstance | undefined;
  let term: Terminal | undefined;
  let fit: FitAddon | undefined;
  // Identifies THIS mount as the instance's adopter. During a drag remount
  // Svelte may run the new mount before the old unmount, so every teardown
  // effect is gated on still being the current adopter.
  const mountToken = Symbol("terminal-mount");
  let destroyed = false;
  let resizeObserver: ResizeObserver | undefined;
  // Pending animation frames: the settled-grid fit loop, and the post-fit repaint.
  let stableFitRaf: number | null = null;
  let repaintRaf: number | null = null;
  // Tracks display:none → shown transitions so a revealed pane repaints even when
  // its grid size is unchanged (a hidden canvas can keep its pre-hide pixels).
  // Kept by the ResizeObserver (a display:none pane reports a 0×0 box), so the
  // output path can ask "am I on screen?" without measuring the DOM.
  let wasVisible = false;
  // Debounced hand-off of a hidden pane's renderer to the retention budget
  // (`rendererHidden`), so a rapid tab flick doesn't churn it.
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  // This mount's subscriptions on the instance (find results, scrolling).
  let disposeViewSubs: (() => void) | undefined;

  // --- Copy / paste --------------------------------------------------------
  function copySelection() {
    const selection = term?.getSelection();
    if (selection) void clipboardWrite(selection);
  }
  async function pasteClipboard() {
    const text = await clipboardRead();
    if (text) term?.paste(text); // fires onData → pty_write
  }
  const hasSelection = () => !!term?.getSelection();

  // --- Find in the buffer ----------------------------------------------------
  // xterm's search addon (on the instance) does the searching and marks every
  // match; this is the bar. Typing searches as you go, a beat after the last
  // key, from where the last match was.
  let findOpen = $state(false);
  let findQuery = $state("");
  let findOptions = $state<FindOption[]>([]);
  let findCount = $state<FindCount | null>(null);
  let findBar = $state<ReturnType<typeof FindBar> | null>(null);
  let findTimer: ReturnType<typeof setTimeout> | undefined;
  const FIND_DEBOUNCE_MS = 90;

  function searchOptions(incremental: boolean): ISearchOptions {
    return {
      caseSensitive: findOptions.includes("case"),
      wholeWord: findOptions.includes("word"),
      regex: findOptions.includes("regexp"),
      incremental,
      decorations: findDecorations(termOpts.theme),
    };
  }

  function runFind(direction: "next" | "previous", incremental = false) {
    clearTimeout(findTimer);
    if (!inst) return;
    if (!findQuery) {
      inst.search.clearDecorations();
      findCount = null;
      return;
    }
    try {
      const found =
        direction === "next"
          ? inst.search.findNext(findQuery, searchOptions(incremental))
          : inst.search.findPrevious(findQuery, searchOptions(false));
      if (!found) findCount = { current: 0, total: 0 };
    } catch {
      // An unfinished regular expression: nothing matches it yet.
      inst.search.clearDecorations();
      findCount = { current: 0, total: 0 };
    }
  }

  async function openFind() {
    // A one-line selection is what the person most likely wants to find.
    const selected = term?.getSelection() ?? "";
    if (selected && !selected.includes("\n") && selected.length <= 200) findQuery = selected;
    findOpen = true;
    await tick();
    findBar?.focus();
    if (findQuery) runFind("next", true);
  }

  function closeFind() {
    clearTimeout(findTimer);
    findOpen = false;
    findCount = null;
    inst?.search.clearDecorations();
    term?.focus();
  }

  function setFindQuery(query: string) {
    findQuery = query;
    clearTimeout(findTimer);
    findTimer = setTimeout(() => runFind("next", true), FIND_DEBOUNCE_MS);
  }

  function setFindOptions(options: FindOption[]) {
    findOptions = options;
    runFind("next", true);
  }

  // --- Jump to the bottom ------------------------------------------------------
  // Scrolled up into the scrollback, a button brings the view back to the live
  // end — marked when output arrived below meanwhile. Read on the next frame
  // after a scroll or a parsed write, and never for a hidden pane.
  let scrolledUp = $state(false);
  let outputBelow = $state(false);
  let scrollRaf: number | null = null;

  function noteScroll(wrote: boolean) {
    if (wrote && scrolledUp) outputBelow = true;
    if (scrollRaf !== null || !wasVisible) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      if (!term) return;
      const buffer = term.buffer.active;
      scrolledUp = buffer.viewportY < buffer.baseY;
      if (!scrolledUp) outputBelow = false;
    });
  }

  function jumpToBottom() {
    term?.scrollToBottom();
    scrolledUp = false;
    outputBelow = false;
    term?.focus();
  }

  // Minimum measured pane size we'll fit to. Below this (a transient near-zero
  // measurement mid-layout, or a collapsed pane) the fit is skipped so the PTY is
  // never pinned to a 2-column grid that a full-screen agent would reflow to.
  const MIN_FIT_WIDTH_PX = 40;
  const MIN_FIT_HEIGHT_PX = 24;

  function hasVisibleGeometry(): boolean {
    const r = el.getBoundingClientRect();
    return r.width >= MIN_FIT_WIDTH_PX && r.height >= MIN_FIT_HEIGHT_PX;
  }

  function proposeDimensions(): { cols: number; rows: number } | null {
    try {
      return fit?.proposeDimensions() ?? null;
    } catch {
      return null;
    }
  }

  // Defeat xterm's render-pause gate. xterm's RenderService uses an
  // IntersectionObserver to pause rendering when it thinks the terminal isn't
  // visible (a CPU saving for hidden tabs). In WebView2 that observer can latch a
  // *freshly created or just-revealed* pane as "not intersecting" and then never
  // fire the resume callback, so every write is swallowed (`refreshRows` only sets
  // `_needsFullRefresh` while paused) and the pane shows just its blinking cursor —
  // the intermittent blank-terminal bug, independent of the WebGL/DOM renderer.
  //
  // When we KNOW the pane is visible (real geometry) but the service is still
  // paused, clear the flag ourselves, flush any resize it deferred, and drive a full
  // refresh. Genuinely hidden panes (no geometry) are left paused, so the CPU saving
  // is preserved. Reaching into `_core._renderService` is guarded: if a future xterm
  // renames it, the optional chaining makes this a no-op instead of throwing. This is
  // the same workaround VS Code and other xterm embedders use for this exact gate.
  // (Verified against the installed xterm 6.0.0: `RenderService._isPaused` and
  // `_pausedResizeTask` are still the fields driving the gate.)
  // Returns true when it actually un-paused (so callers can repaint).
  function forceRenderResume(): boolean {
    if (!term) return false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rs = (term as any)?._core?._renderService;
    if (!rs || !rs._isPaused) return false; // not paused → fast path, nothing to do
    // Genuinely hidden → keep it paused. This runs after EVERY output chunk of
    // every terminal, hidden ones included (their render service is paused), so
    // it reads the visibility the ResizeObserver keeps instead of measuring:
    // a `getBoundingClientRect` here forced a synchronous layout per chunk while
    // an agent streamed in a background tab.
    if (!wasVisible) return false;
    rs._isPaused = false;
    try {
      rs._pausedResizeTask?.flush?.();
    } catch {
      // No deferred resize / internal shape changed — the refresh below still paints.
    }
    try {
      term.refresh(0, Math.max(0, term.rows - 1));
    } catch {
      // Terminal disposed mid-call; ignore.
    }
    return true;
  }

  // One clean full-viewport redraw on the next frame, used after an ordinary grid
  // resize. It does NOT touch the glyph texture atlas: the atlas is shared across
  // same-config terminals and clearing it desyncs every other pane's render model
  // (xterm #4480) — it is managed exclusively by xterm. The plain `refresh` also
  // drives the DOM fallback.
  function forceRepaint() {
    if (repaintRaf !== null) cancelAnimationFrame(repaintRaf);
    repaintRaf = requestAnimationFrame(() => {
      repaintRaf = null;
      if (!term) return;
      try {
        term.refresh(0, Math.max(0, term.rows - 1));
      } catch {
        // Terminal may have been disposed; ignore.
      }
    });
  }

  // Repaint on a genuine hidden→visible reveal. A hidden canvas can keep its
  // pre-hide pixels, so the whole viewport is redrawn through them.
  //
  // The texture atlas is NEVER cleared here (or anywhere else). xterm shares ONE
  // glyph atlas per font config across every terminal with that config — still
  // true in xterm 6 (`CharAtlasCache`) — and `clearTextureAtlas()` wipes those
  // shared pages while resyncing only the CALLING terminal's render model
  // (`WebglRenderer.clearTextureAtlas` clears `_model` + redraws just its own
  // viewport; `TextureAtlas.clearTexture` never sets `_requestClearModel`, unlike
  // the page-merge path). Every OTHER live terminal keeps per-cell references into
  // the recycled pages and permanently draws the WRONG glyphs in any row it doesn't
  // repaint — a full-screen agent's scrolled-off transcript, exactly the reported
  // corruption ("memoria" → "mamoria"). A reveal needs no atlas clear anyway: glyph
  // bitmaps don't go stale while a pane is hidden, and a reveal either attaches a
  // fresh renderer (fresh model) or full-refreshes the existing one below.
  function revealRepaint() {
    if (repaintRaf !== null) cancelAnimationFrame(repaintRaf);
    repaintRaf = requestAnimationFrame(() => {
      repaintRaf = null;
      if (!term) return;
      try {
        term.refresh(0, Math.max(0, term.rows - 1));
      } catch {
        // Terminal may have been disposed; ignore.
      }
      // Recompute the scrollbar/scroll-area after the reveal (below).
      syncViewport();
    });
  }

  // Force xterm to recompute its viewport scroll area + scrollbar. While a pane is
  // hidden (a background tab/workspace reports a 0×0 box) any output that streams
  // in grows the buffer, but xterm's viewport is left with a stale scroll area — so
  // on reveal the scrollbar tops out before the true end of the buffer and the user
  // can't scroll to the real top/bottom until the next keypress nudges it (a keypress
  // triggers this same sync via xterm's scroll handler). xterm 6's viewport has NO
  // ResizeObserver, so a revealed pane never re-syncs on its own — we drive it here
  // so scrolling reaches the true extent immediately, without moving the user's
  // position. Mirrors xterm's own recompute: re-measure the now-visible cell size,
  // then sync the scroll area via `viewport.syncScrollArea()` — verified against
  // the installed xterm 6.0.0: the Viewport lives at `core.viewport`
  // (browser/Terminal.ts) and `syncScrollArea` is its sync method, the same one
  // xterm calls on dimension changes; a previously-used `_viewport.queueSync`
  // never existed in 6.0 and silently no-opped. Internal fields, guarded with
  // optional chaining: a future xterm rename becomes a no-op instead of throwing
  // (same posture as `forceRenderResume`), and a keypress still re-syncs as a
  // last resort.
  function syncViewport() {
    // Only while genuinely visible: measuring/syncing against a 0×0 hidden pane
    // would re-cache the stale (zero) scroll area we're trying to fix. A later
    // reveal re-runs this.
    if (!term || !hasVisibleGeometry()) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const core = (term as any)._core;
      // Re-measure the (now visible) cell size so the scroll-area math below uses
      // real dimensions rather than the zero a hidden pane may have cached.
      core?._charSizeService?.measure?.();
      // Recompute the scroll area + scrollbar against the current buffer length.
      core?.viewport?.syncScrollArea?.();
    } catch {
      // xterm internals renamed / terminal disposed — no-op (a keypress re-syncs).
    }
  }

  // Attach the WebGL renderer — but ONLY while this pane is actually visible. Each
  // xterm WebGL renderer holds its own GPU context, and WebView2/Chromium caps the
  // number of live WebGL contexts (~16); since every terminal stays mounted across
  // all workspaces, attaching WebGL to hidden panes too piles contexts up until the
  // browser starts evicting them — new terminals then get an immediately-lost
  // context (a blank pane) and the loss/recover cycle thrashes the compositor. So
  // WebGL is attached only to a visible pane, and a hidden pane keeps it only
  // within the resource mode's budget (`rendererHidden` in `$lib/terminal/instances`).
  // The addon handle lives on the INSTANCE (it survives a drag remount along with
  // its canvas — a GPU context is not lost by re-parenting the DOM).
  //
  // On context loss we recover from a genuine one-off (WebView2 dropping the context
  // while a divider is dragged) by reattaching next frame, but NOT from a rapid
  // re-loss — that means we're over the context budget, so we stay on the DOM
  // fallback and let the next reveal reattach once contexts have been freed.
  function attachRenderer() {
    if (!inst || !term || inst.renderer || !hasVisibleGeometry()) return;
    const owner = inst;
    try {
      const webgl = new WebglAddon();
      webgl.onContextLoss(() => {
        const now = Date.now();
        const rapid = now - owner.webglLossAt < 2000;
        owner.webglLossAt = now;
        disposeRenderer(owner, webgl);
        if (rapid) {
          // Over the context budget: we stay on the DOM fallback until the next
          // reveal. That is a real drop in paint throughput, so say so.
          recordRenderer(false, "repeated WebGL context loss");
          return;
        }
        requestAnimationFrame(() => {
          if (term && inst && !inst.renderer) attachRenderer();
          forceRepaint();
        });
      });
      term.loadAddon(webgl);
      owner.renderer = webgl;
      recordRenderer(true);
    } catch (err) {
      // WebGL unavailable — xterm falls back to the DOM renderer.
      owner.renderer = undefined;
      recordRenderer(false, err instanceof Error ? err.message : String(err));
    }
  }

  // Which renderer the terminals actually got, recorded once per session per
  // outcome.
  //
  // The fallback to xterm's DOM renderer used to be a bare `catch` with a
  // comment: correct, and completely silent. But it is not a cosmetic
  // difference — the DOM renderer repaints markedly slower under heavy output,
  // which surfaces as "the terminal feels laggy" with nothing anywhere to
  // explain it, and no way to tell it apart from a slow *program*. A perf cliff
  // the app takes on your behalf belongs in the log it already keeps.
  //
  // Once per outcome, not per call: `attachRenderer` runs on every reveal, and
  // the answer is a property of the webview, not of one pane.
  function recordRenderer(accelerated: boolean, reason?: string): void {
    if (accelerated ? loggedAccelerated : loggedFallback) return;
    if (accelerated) loggedAccelerated = true;
    else loggedFallback = true;
    void diagnosticsLog(
      accelerated ? "info" : "warn",
      "terminal",
      accelerated
        ? "renderer: WebGL (accelerated)"
        : `renderer: DOM fallback, output paints slower — ${reason ?? "WebGL unavailable"}`,
    ).catch(() => {
      // Diagnostics is best-effort; never let logging break a terminal.
    });
  }

  // Fit the xterm grid to the pane, sync the PTY grid through the race-free
  // path (`requestPtyResize` — pre-spawn requests are stashed and flushed after
  // spawn, so the shell can never be left believing a stale grid), and repaint
  // whenever the canvas dimensions actually changed.
  function applyFit() {
    if (!inst || !term || !fit || !hasVisibleGeometry()) return;
    const beforeCols = term.cols;
    const beforeRows = term.rows;
    const distanceFromBottom = term.buffer.active.baseY - term.buffer.active.viewportY;
    try {
      fit.fit();
    } catch {
      // Container not measurable yet; a later resize will retry.
      return;
    }
    requestPtyResize(inst, term.cols, term.rows);
    if (term.cols !== beforeCols || term.rows !== beforeRows) forceRepaint();
    if (distanceFromBottom > 0) {
      term.scrollToLine(Math.max(0, term.buffer.active.baseY - distanceFromBottom));
    }
    // A settled fit means the pane is laid out and visible — a good moment to clear
    // any lingering paused-render latch that would otherwise leave it blank.
    forceRenderResume();
  }

  // Re-fit only once the proposed grid stops changing between animation frames.
  // A divider drag or window resize fires many intermediate sizes; applying each
  // one spams the PTY with SIGWINCH and briefly wobbles the scrollbar (a
  // one-column anchor). Waiting for the proposed grid to repeat across two frames
  // (capped at MAX_STABILITY_FRAMES) applies only the settled size. The
  // ResizeObserver restarts this wait on every layout change.
  const MAX_STABILITY_FRAMES = 8;
  function fitToPane() {
    if (stableFitRaf !== null) cancelAnimationFrame(stableFitRaf);
    let frames = 0;
    let previous: { cols: number; rows: number } | null = null;
    const tick = () => {
      stableFitRaf = null;
      if (!term || !fit || !hasVisibleGeometry()) return;
      const next = proposeDimensions();
      if (!next) {
        applyFit();
        return;
      }
      // Proposed grid already matches the live terminal — nothing to do.
      if (term.cols === next.cols && term.rows === next.rows) return;
      // Same proposal two frames running — the layout has settled; apply it.
      if (previous && previous.cols === next.cols && previous.rows === next.rows) {
        applyFit();
        return;
      }
      previous = next;
      if (++frames >= MAX_STABILITY_FRAMES) {
        applyFit();
        return;
      }
      stableFitRaf = requestAnimationFrame(tick);
    };
    stableFitRaf = requestAnimationFrame(tick);
  }

  // Undo a mount that lost the setup race: the component was destroyed while an
  // await in `onMount` was pending. Release ownership if we still hold it, and
  // dispose the instance when its tab is gone from every workspace.
  function abortMount() {
    if (inst && inst.adopter === mountToken) {
      releaseRenderer(inst);
      releaseInstance(id, mountToken);
    }
    if (terminals.workspaceOfTab(id) === undefined) disposeInstance(id);
  }

  onMount(async () => {
    const t = app.resolveTerminal();
    const { inst: acquired, created } = await acquireInstance(id, el, () => ({
      options: {
        cursorBlink: t.cursorBlink,
        cursorStyle: t.cursorStyle,
        fontSize: t.fontSize,
        lineHeight: t.lineHeight,
        letterSpacing: t.letterSpacing,
        fontWeight: t.fontWeight,
        fontWeightBold: t.fontWeightBold,
        fontFamily: t.fontFamily,
        theme: { ...t.theme },
        // Legibility floor: lifts any glyph a program paints too close to its
        // cell background (see `minimumContrastRatio` in `$lib/theme`).
        minimumContrastRatio: t.minimumContrastRatio,
        // Retained-output cap (Settings → Terminal). A live effect below keeps an
        // already-open terminal in sync when the setting changes.
        scrollback: app.terminalScrollback,
      },
      ligatures: t.ligatures,
      webLinks: app.settings.browser?.terminalLinks ?? true,
      spec: {
        cwd,
        shell,
        args,
        runCommand,
        runCommandExecute,
        env,
        // Attribution only (resource monitor): the workspace this tab lives in.
        workspace: terminals.workspaceOfTab(id),
        target,
        sid,
      },
    }));
    if (destroyed) {
      // The pane died while the instance was being built (rapid open/close or a
      // drag racing creation). Nothing was spawned yet; drop what we made if the
      // tab is gone. (If another mount adopted meanwhile, this is a no-op.)
      abortMount();
      return;
    }
    inst = acquired;
    term = inst.term;
    fit = inst.fit;
    adoptInstance(inst, el, mountToken, {
      // The write callback runs once bytes are parsed into the buffer: if xterm's
      // render service latched this (visible) pane as paused, un-pause it so the
      // output actually paints instead of leaving a blank pane with a cursor.
      onOutput: () => {
        forceRenderResume();
        noteScroll(true);
      },
      onExit: () => onexit?.(),
    });
    // Per mount (the addon lives on the instance and outlives this view).
    const viewSubs = [
      inst.search.onDidChangeResults(({ resultIndex, resultCount }) => {
        if (!findOpen) return;
        findCount =
          resultIndex === -1 && resultCount > 0
            ? { current: 0, total: resultCount, capped: true }
            : { current: resultIndex + 1, total: resultCount };
      }),
      inst.term.onScroll(() => noteScroll(false)),
    ];
    disposeViewSubs = () => viewSubs.forEach((sub) => sub.dispose());
    // An adopted instance may carry appearance from before this mount; re-apply
    // the current resolved options so a theme change never waits for the next
    // settings edit. (Fresh instances were just built from the same values.)
    if (!created) applyAppearance();

    const kbd = inst.kbd;
    const ptyWrite = (data: string) => invoke("pty_write", { id, data }).catch(() => {});

    // Leader (tmux-style one-shot override): after the leader chord, the next key
    // is routed to uxnan whatever its per-action terminal policy. Cleared after
    // one key or a short timeout.
    let leaderPending = false;
    let leaderTimer: ReturnType<typeof setTimeout> | undefined;
    // Interrupt inference (fallback for a missed Stop hook): watch — WITHOUT
    // consuming — for Ctrl+C (SIGINT, no selection) or a double-Escape, then after
    // a settle synthesize `done + interrupted`, but only if the agent is still
    // `working` and no genuine hook arrived meanwhile (so a real hook always wins).
    let lastEscAt = 0;
    let interruptTimer: ReturnType<typeof setTimeout> | undefined;
    const armInterrupt = () => {
      const armed = agentStatus.get(id);
      if (!armed || armed.status !== "working") return;
      const at = armed.lastUpdate;
      if (interruptTimer) clearTimeout(interruptTimer);
      interruptTimer = setTimeout(() => {
        const now = agentStatus.get(id);
        if (now && now.status === "working" && now.lastUpdate === at) {
          agentStatus.synthesizeInterruptedDone(id);
        }
      }, 1500);
    };
    const noteInterruptIntent = (e: KeyboardEvent) => {
      // Ctrl+C is SIGINT only when there's no selection (else it copies below).
      if (
        e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "c" &&
        !term?.hasSelection()
      ) {
        armInterrupt();
        return;
      }
      if (e.key === "Escape") {
        const now = Date.now();
        if (now - lastEscAt < 500) armInterrupt();
        lastEscAt = now;
      }
    };

    // Custom key handling (everything else — Ctrl+←/→ word nav, Home/End, … —
    // falls through to xterm's defaults and on to the PTY). Re-attached on every
    // mount (xterm keeps exactly one custom handler — attaching replaces the
    // previous mount's):
    //  - The keyboard router (`$lib/keyboard`) decides app shortcut vs TUI/agent
    //    per the person's per-action policy, with a leader one-shot override and
    //    a per-terminal focus (passthrough) mode; a resolved app action runs
    //    through the shared dispatcher (the same code the window runs).
    //  - Copy / paste: ⌘C / ⌘V on macOS; Ctrl+C (with a selection, else it is
    //    SIGINT) / Ctrl+V and the terminal convention Ctrl+Shift+C / Ctrl+Shift+V
    //    elsewhere. Paste is preventDefault-ed so the native paste never doubles it.
    //  - When an app negotiates the Kitty/CSI-u keyboard protocol, keys are
    //    encoded for it (dormant otherwise — existing behaviour is unchanged).
    //  - Shift+Enter / Alt+Enter insert a newline (xterm otherwise collapses
    //    them to a plain Enter, so agents can't get a multi-line prompt).
    term.attachCustomKeyEventHandler((e) => {
      // Key release matters only to the protocol's event-type reporting.
      if (e.type === "keyup") {
        const seq = kbd.encodeKeyUp(e);
        if (seq !== null) {
          ptyWrite(seq);
          e.preventDefault();
          return false;
        }
        return true;
      }
      if (e.type !== "keydown") return true;

      // Interrupt inference watches (never consumes) for Ctrl+C / double-Esc.
      noteInterruptIntent(e);

      // App shortcut vs TUI/agent, per the person's per-action policy, the
      // leader one-shot override and this terminal's focus (passthrough) mode.
      // A resolved app action runs through the shared dispatcher; everything
      // else falls through to the PTY below.
      const disp = routeTerminalKey(e, {
        passthrough: terminalKeyboard.passthrough(id),
        leaderPending,
      });
      // A pending leader is consumed by exactly one following key.
      if (leaderPending && disp.kind !== "leader") {
        leaderPending = false;
        if (leaderTimer) clearTimeout(leaderTimer);
      }
      if (disp.kind === "passthrough") {
        terminalKeyboard.toggle(id);
        e.preventDefault();
        return false;
      }
      if (disp.kind === "leader") {
        leaderPending = true;
        if (leaderTimer) clearTimeout(leaderTimer);
        leaderTimer = setTimeout(() => {
          leaderPending = false;
        }, 2000);
        e.preventDefault();
        return false;
      }
      if (disp.kind === "app" && runAppAction(disp.action, { terminalId: id })) {
        e.preventDefault();
        return false;
      }
      // A ⌘ shortcut left to the terminal is marked handled, so the macOS menu
      // bar does not run it behind the terminal's back (xterm ignores ⌘ keys).
      if (disp.kind === "surface" && disp.claim) e.preventDefault();

      // Copy / paste on the platform's primary modifier: ⌘ on macOS, Ctrl
      // elsewhere — plus Ctrl+Shift+C / V off macOS, the terminal convention
      // that never collides with SIGINT. On macOS Ctrl+C stays the shell's
      // SIGINT (only ⌘C copies); elsewhere Ctrl+C copies when there's a
      // selection.
      const primaryMod = isMac ? e.metaKey : e.ctrlKey;
      const clipboardChord = primaryMod && !e.altKey && (!e.shiftKey || !isMac);
      if (clipboardChord) {
        const key = e.key.toLowerCase();
        if (key === "c" && (e.shiftKey || term?.hasSelection())) {
          if (term?.hasSelection()) {
            copySelection();
            term.clearSelection();
          }
          e.preventDefault();
          return false;
        }
        if (key === "v") {
          e.preventDefault();
          void pasteClipboard();
          return false;
        }
      }

      // Modern keyboard protocol: encode the key when an app has enabled it.
      const seq = kbd.encodeKeyDown(e);
      if (seq !== null) {
        ptyWrite(seq);
        e.preventDefault();
        return false;
      }

      // Multi-line prompt convenience (when the protocol isn't driving keys).
      if (e.key === "Enter" && (e.shiftKey || e.altKey) && !e.ctrlKey) {
        ptyWrite("\n");
        e.preventDefault();
        return false;
      }
      return true;
    });

    // Let the layout settle so the first fit measures real dimensions.
    await tick();
    if (destroyed) {
      abortMount();
      return;
    }
    fitToPane();
    // Now that the pane is laid out, bind the GPU renderer if it's the visible one.
    // A pane that mounts hidden (a background workspace/tab) stays on the DOM
    // fallback until it's revealed — the ResizeObserver below attaches WebGL then —
    // so it never holds a GPU context while off-screen.
    wasVisible = hasVisibleGeometry();
    if (wasVisible) {
      attachRenderer();
      forceRepaint();
      // xterm's IntersectionObserver may still latch this just-created pane as
      // hidden (an async first callback that races layout); make sure it renders.
      forceRenderResume();
    }

    // First-time setup only: spawn the PTY. Remounts adopt the live instance —
    // its PTY, buffer and scrollback are simply still there; nothing to restore.
    if (created) {
      // Fit synchronously first (layout exists after `tick()`), so a visible
      // pane spawns its PTY at the REAL settled grid instead of xterm's 80×24
      // default — the shell's very first prompt is then laid out for the grid
      // the user actually sees. (`fitToPane`'s frame-stability dance above is
      // for divider drags; a hidden pane keeps the default and gets its resize
      // on reveal through `requestPtyResize`.)
      applyFit();
      // Replay the previous session's screen (workspace wake / boot restore)
      // before the shell spawns, so live output lands under the divider. This
      // is the PARSED-screen snapshot (SerializeAddon) — cells + attributes
      // only, never raw PTY bytes, so it can't desync the parser or trigger
      // device queries. When an agent-session resume is about to AUTO-run in
      // this pane, skip the replay entirely: the relaunched TUI redraws its own
      // conversation, and stacking it under a frozen copy of the same screen
      // reads as two sessions (the replay stays for plain shells and for
      // pre-typed-only resumes, where the old screen is the context).
      const willAutoResume = !!runCommand && runCommandExecute !== false;
      const snapshot = willAutoResume ? null : terminals.consumeSnapshot(id);
      if (snapshot) {
        term.write(snapshot);
        term.write(`\r\n\x1b[2m── ${i18n.t("terminal.restoredScrollback")} ──\x1b[0m\r\n`);
      }
      const res = await spawnPty(inst, term.cols || 80, term.rows || 24);
      if (destroyed) {
        // The tab closed while the spawn was in flight; its close path ran
        // `pty_close` before the PTY existed, so close it here.
        if (terminals.workspaceOfTab(id) === undefined) {
          void invoke("pty_close", { id }).catch(() => {});
        }
        abortMount();
        return;
      }
      if (res.error !== undefined) {
        // Surface a real spawn failure (missing shell / bad profile) in the pane
        // instead of a silent black screen; the agent command is never typed
        // into a dead PTY (`spawnFailed` gates the launch).
        term.writeln(`\r\n\x1b[31m${i18n.t("terminal.spawnFailed")}\x1b[0m`);
        term.writeln(`\x1b[90m${res.error}\x1b[0m`);
        // Keep the tab. Without this the exit that follows closes a plain
        // terminal outright and takes the message with it — the pane flashes and
        // the user is left with no idea what went wrong.
        terminals.markSpawnFailed(id);
      }
    }

    // Coalesce a burst of layout changes (divider drag, window resize) into a
    // single settled-grid fit, so the PTY isn't spammed with SIGWINCH and the
    // scrollbar doesn't wobble mid-resize. The same observer drives the GPU
    // renderer's lifecycle: a display:none pane reports a 0×0 box, so switching
    // workspace/tab is what tells a pane it went hidden or was revealed.
    resizeObserver = new ResizeObserver(() => {
      const visible = hasVisibleGeometry();
      const revealed = visible && !wasVisible;
      const hidden = !visible && wasVisible;
      // Recorded first: `forceRenderResume` (below, and after every output
      // chunk) reads it instead of measuring.
      wasVisible = visible;
      if (revealed) noteScroll(false);
      if (visible) {
        // Back before the hand-off: the renderer was never offered up.
        if (releaseTimer) {
          clearTimeout(releaseTimer);
          releaseTimer = undefined;
        }
        if (revealed) {
          // Revealed. A kept renderer only needs a repaint through the stale
          // pixels the hidden canvas kept; one that was given back is attached
          // fresh (`attachRenderer` is a no-op while one is held).
          if (inst) rendererShown(inst);
          attachRenderer();
          revealRepaint();
        } else if (!inst?.renderer) {
          // Still visible but the renderer was dropped by a recovered context loss —
          // bring WebGL back now that we can.
          attachRenderer();
          forceRepaint();
        }
        // A visible pane must never stay stuck on xterm's paused render gate.
        forceRenderResume();
      } else if (hidden) {
        // Hidden — offer the renderer to the retention budget shortly (debounced
        // so rapid tab flicking doesn't churn it). Within the budget it is kept,
        // so coming back is a repaint; beyond it the longest-hidden renderer is
        // given back. xterm keeps parsing into its buffer either way, so nothing
        // is lost.
        if (releaseTimer) clearTimeout(releaseTimer);
        releaseTimer = setTimeout(() => {
          releaseTimer = undefined;
          if (inst) rendererHidden(inst, resourceMode.policy.capabilities.hiddenTerminalRenderers);
        }, 400);
      }
      fitToPane();
    });
    resizeObserver.observe(el);
    term.focus();

    // Expose imperative copy/paste/focus so the context menu can drive them, and
    // `restart` so an exited pane can bring its shell back without losing the
    // scrollback (the instance — and its xterm — is never torn down).
    terminals.registerController(id, {
      copy: copySelection,
      paste: pasteClipboard,
      hasSelection,
      focus: () => term?.focus(),
      clear: () => term?.clear(),
      find: () => void openFind(),
      selection: () => term?.getSelection() ?? "",
      restart: async (resume) => {
        if (!inst || !term) return;
        term.write(`\r\n\x1b[2m── ${i18n.t("terminal.restarted")} ──\x1b[0m\r\n`);
        const { error } = await respawnPty(inst, resume);
        if (error !== undefined) {
          term.writeln(`\r\n\x1b[31m${i18n.t("terminal.spawnFailed")}\x1b[0m`);
          term.writeln(`\x1b[90m${error}\x1b[0m`);
          return;
        }
        applyFit();
        term.focus();
      },
    });
  });

  // When this pane becomes the focused one, re-fit and grab keyboard focus.
  // (Re-fitting on tab/pane resize is handled by the ResizeObserver above.)
  $effect(() => {
    if (focused && term) {
      queueMicrotask(() => {
        fitToPane();
        term?.focus();
      });
    }
  });

  /** Apply the current resolved appearance to the live terminal. */
  function applyAppearance() {
    const t = termOpts;
    if (!term) return;
    term.options.theme = { ...t.theme };
    term.options.fontSize = t.fontSize;
    term.options.fontFamily = t.fontFamily;
    term.options.lineHeight = t.lineHeight;
    term.options.letterSpacing = t.letterSpacing;
    term.options.fontWeight = t.fontWeight;
    term.options.fontWeightBold = t.fontWeightBold;
    term.options.cursorStyle = t.cursorStyle;
    term.options.cursorBlink = t.cursorBlink;
    // Value-gated: writing this drops xterm's contrast cache, so a no-op re-apply
    // would throw away every already-corrected color for nothing.
    if (term.options.minimumContrastRatio !== t.minimumContrastRatio) {
      term.options.minimumContrastRatio = t.minimumContrastRatio;
    }
  }

  // Re-apply appearance live when the theme or terminal overrides change. Font
  // and color changes apply in place; toggling ligatures is only wired at instance
  // creation (the ligatures addon isn't hot-swapped), so that takes effect on the
  // next terminal.
  $effect(() => {
    void termOpts;
    if (!term) return;
    applyAppearance();
    fitToPane();
  });

  // Live-apply the scrollback setting to an already-open terminal. xterm supports
  // changing this at runtime (a lower value trims the buffer, a higher one allows
  // more retained output); new terminals get it at creation.
  $effect(() => {
    const lines = app.terminalScrollback;
    if (term) term.options.scrollback = lines;
  });

  onDestroy(() => {
    destroyed = true;
    resizeObserver?.disconnect();
    disposeViewSubs?.();
    clearTimeout(findTimer);
    if (scrollRaf !== null) cancelAnimationFrame(scrollRaf);
    if (stableFitRaf !== null) cancelAnimationFrame(stableFitRaf);
    if (repaintRaf !== null) cancelAnimationFrame(repaintRaf);
    if (releaseTimer) clearTimeout(releaseTimer);
    // Only the CURRENT adopter tears down shared per-terminal state: during a
    // drag remount the new mount may already have adopted (and re-registered the
    // controller / re-parented the element) before this unmount runs.
    if (inst && inst.adopter === mountToken) {
      terminals.unregisterController(id);
      terminalKeyboard.clear(id);
      // Free the GPU context explicitly now (not at GC time) so opening/closing
      // and moving terminals never drifts toward WebView2's live-context budget.
      releaseRenderer(inst);
      releaseInstance(id, mountToken);
      if (terminals.workspaceOfTab(id) === undefined) {
        // The tab is gone from every workspace — a real close, not a re-parent.
        disposeInstance(id);
      }
    }
  });
</script>

<!-- Inset the terminal a few px from the top and left edges for breathing room
     while keeping the right and bottom edges flush with the pane: the width is
     reduced by exactly the left margin (and the height by the top margin), so the
     xterm viewport — and its scrollbar — sit hard against the right seam with no
     wasted gutter. The FitAddon reserves the scrollbar's width as a column gutter,
     so glyphs never slide under the scrollbar or the right panel. The background
     matches the xterm theme so the inset blends seamlessly. -->
<div
  class="relative"
  style:width="calc(100% - 4px)"
  style:height="calc(100% - 4px)"
  style:margin-top="4px"
  style:margin-left="4px"
>
  <div
    bind:this={el}
    style:width="100%"
    style:height="100%"
    style:background-color={termOpts.theme.background}
  ></div>
  {#if findOpen}
    <!-- Floats over the top of the pane, clear of the focus-mode badge. -->
    <div
      class={cn(
        "absolute right-3 z-20 w-[min(30rem,calc(100%-1.5rem))] rounded-lg border border-border/60 bg-popover/95 p-1 shadow-md supports-backdrop-filter:backdrop-blur-xs",
        terminalKeyboard.passthrough(id) ? "top-8" : "top-2",
      )}
    >
      <FindBar
        bind:this={findBar}
        query={findQuery}
        options={findOptions}
        count={findCount}
        placeholder={i18n.t("terminal.findPlaceholder")}
        onquery={setFindQuery}
        onoptions={setFindOptions}
        onnext={() => runFind("next")}
        onprevious={() => runFind("previous")}
        onclose={closeFind}
      />
    </div>
  {/if}
  {#if scrolledUp}
    <Button
      variant="secondary"
      size="icon-sm"
      class="absolute bottom-3 right-5 z-10 rounded-full shadow-md"
      aria-label={outputBelow ? i18n.t("terminal.newOutputBelow") : i18n.t("terminal.jumpToBottom")}
      title={outputBelow ? i18n.t("terminal.newOutputBelow") : i18n.t("terminal.jumpToBottom")}
      onclick={jumpToBottom}
    >
      <Icon icon={ArrowDown01Icon} class={icon.action} />
      {#if outputBelow}
        <span class="absolute right-0.5 top-0.5 size-1.5 rounded-full bg-primary" aria-hidden="true"></span>
      {/if}
    </Button>
  {/if}
  {#if terminalKeyboard.passthrough(id)}
    <!-- Focus mode: every key goes to the TUI/agent. Click to turn it back off. -->
    <button
      type="button"
      class={cn("absolute right-2 top-1.5 z-10 flex items-center gap-1 rounded-full bg-amber-500/90 px-2 text-[10px] font-medium text-white shadow-sm transition-colors hover:bg-amber-500", control.dense, focus.ring)}
      title={i18n.t("terminal.focusModeOn")}
      onclick={() => terminalKeyboard.toggle(id)}
    >
      {i18n.t("terminal.focusMode")}
    </button>
  {/if}
</div>
