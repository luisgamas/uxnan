# FOR-DEV — uxnandesktop

Deferred developer work for the desktop ADE. Each deferred code item has, or will
have, a greppable `FOR-DEV:` marker at its site. (Distinct from `FOR-HUMAN.md`,
which tracks assets only a human can provide.)

> The implemented surface is documented in [`README.md`](README.md) +
> [`docs/`](docs/) and the phase plan in
> [`architecture/04-technical-reference.md`](architecture/04-technical-reference.md).
> **`## Status` below is this component's canonical implementation status** (the
> root `AGENTS.md` points here instead of keeping its own inventory); everything
> after it tracks what's left.

## Status

**Phases 0–5 + cross-cutting (S) are DONE — the ADE is alpha-functional as a
standalone app** (three-panel shell, PTY terminals + splits, git worktrees, git
status/diff/stage/commit/history, agent monitoring with the axum hook server +
OSC/process layers, settings/themes/i18n, multi-agent orchestration,
**in-app auto-updater**, **one-click agent CLI updates** (through the bridge, `docs/updates.md`), **a control surface for agents and shells (MCP tools + `uxnan-cli`, `docs/control-api.md`)**, **orchestration run
engine**, **user quick commands**, **GitHub integration (`gh`-backed, its read
side validated against captured real GitHub data — `docs/github-validation.md`)**,
**"Open with" external editors/IDEs**, **automations**, **pets**, **a reproducible
resource benchmark**, **an in-app resource monitor**, **a resource mode with
explicit efficiency presets — Efficient / Balanced / Performance — governing the
background consumers**, `docs/resource-mode.md`), **post-mortem diagnostics**
(`docs/diagnostics.md`), **generated conversation names on the agent card and
the tab strip** (`convtitle.rs`, the agent's own CLI on its cheapest model,
named from the session's **terminal transcript** — the only material every agent
has, since only Claude reports a prompt through the hook; a hand-renamed tab
always wins), **chat tabs that drive the Uxnan bridge's conversations next to
the terminals, the same ones the phone shows** (`bridgeclient/` + `src/lib/bridge/`,
`docs/chat.md`; closing a chat tab closes the conversation on every device and a
tab reopens what it shows as of when it was opened — `chatTabsMirror`,
`chatDecisions`, architecture/02a §5.8.16 —, so the sidebar and the phone list
the same open conversations; each settled turn shows the files it changed with **Review** and
**Undo**, a turn that hit a usage limit offers to continue elsewhere or at the
reset, and diff lines take **review notes** for the folder's chat agent), **shared links — Share on chat views and on HTML/Markdown file
tabs, Export as HTML file, and Settings → Shared links with the agent switch,
asking the bridge's `share/*`** (`docs/agent-views.md` → *Sharing a view*), **a bridge that comes inside the installer** — a private Node
runtime copied, verified, to a per-user folder and run as the user's service
from the first launch, updated with the app, switched atomically with rollback
(`bridgeclient/runtime.rs`, `docs/bridge-runtime.md`) — and **a welcome tour
that leaves it ready**: the agents found turned on (one owner with Settings →
Agents) and a phone paired with the running bridge's QR. 1,260 Rust tests (787 unit in the app crate + 24 in `uxnan-control-protocol` + 4 in `uxnan-control-client` + 19 in `uxnan-cli` + 321
in `uxnan-workspace-engine` + 5 in `uxnan-host-protocol` + 39 in `uxnan-host` (29 against the daemon itself) + 61
integration), of which 63 are ignored probes that need something real to talk to
(one copies and runs a built bridge runtime, 48 live SSH probes — 3 of them against a **Linux host in a
container**, `npm run test:ssh:linux` — and 7 supervised live
GitHub tests and 7 supervised live GitLab tests) + 2,339 frontend Vitest tests across two
projects — pure logic and **Svelte
component tests** — plus a **real E2E suite** (WebdriverIO + tauri-driver: 8
journeys, 24 tests, green on Windows, plus an opt-in GitHub journey pending its
first run). macOS now ships an
**experimental, unsigned** build (Intel + Apple Silicon; CI verifies `{ubuntu,
windows, macOS}`, release gate stays `{ubuntu, windows}`) but is **not yet validated
on real hardware**. **Every platform claim now lives in the platform support
matrix** (`tests/platform-support.json` + `docs/platform-support.md`, checked by
the suite and gating releases): Windows announces `smoke`, macOS (both arches)
and Linux announce `builds`. **Phase 6 (bridge integration) is PARTIAL:** the
desktop is a **client** of an installed bridge over its loopback local control
channel (modes off / attach / managed — `managed` keeps the bridge running as
the user's service, `docs/chat.md`); chat tabs show and drive the bridge's
threads live alongside the phone, as a revisioned **replica** of the bridge's
threads, projects, shared settings and presence, keeping every message in an
outbox until the bridge has it (a failed one survives a restart with Retry),
writing images and files as chips inside the message's text where they go
(plan 047, `docs/chat.md` → *Commands, files and images*) and
setting the composer's text aside as a saved draft when a message comes back;
keeping an agent's approval or question pinned until a person answers it (no
clock; settled from the bridge's stored outcome after a reconnect) and saying
so with a toast or an OS notification when its chat is not on screen;
finding in a chat (Mod+F over the loaded turns) and quoting a terminal's
selection into it; a chat that is not on screen applying no streamed text
until it is shown, settled Markdown and code parsed and highlighted once, the
block still being written highlighted incrementally, and off-screen turns
skipped by layout (`docs/chat.md` → *For developers*); work groups kept
compact — latest steps, running ones and recent failures, *Show all N steps*
on demand — so a turn of many commands stops growing (`compactWork`), and its
changed files folded to the first three (`ChatFilesCard`);
the desktop's projects and the phone's are **one mirrored registry**; a phone
is **paired from the Bridge window** (the sidebar's Bridge row, or Settings)
with the running bridge's own QR, and renamed or unpaired from Settings; and
agent detection follows the table shared with the bridge
(`shared/agent-locations.json`). **Pending the maintainer's visual review** of
the chat (including the new lazy sandboxed agent-view cards) and Bridge & mobile
UI; still left: packaging the bridge without Node
(`02e` §3.1–§3.4, plan 007) and a live read-only view of a terminal's session on
the phone while it runs (below, *Terminal-launched sessions*). The hand-off itself —
Continue as chat / Open in terminal, holds and the sessions list — is built
(`docs/chat.md` → *From a terminal to a chat, and back*).

**Built (DONE), in detail:**

- **Three-panel resizable shell** with atomic JSON persistence (5 backups turned at most every 10 min, agent reports
  written coalesced, sequential schema migrations). The right side is **one dock per
  workspace** offering only the surfaces that workspace has (Files · Git ·
  GitHub · Browser), with a first-open chooser and a surface selector.
- **One keyboard layer** (`src/lib/keyboard/`, `docs/keyboard.md`): a router
  that decides every key by focus (terminal with its per-shortcut Uxnan/TUI
  policy, focus mode and leader key; editor; text field; app), per-platform
  defaults, and a native half that carries the global shortcuts into browser
  pages and the macOS menu bar; closing asks over unfinished work.
- **PTY terminals** (`portable-pty 0.9`, xterm WebGL + DOM fallback) — tabs +
  nested splits that never remount on split, drag-to-reorder / move tabs across
  regions (each terminal's xterm instance stays alive and is **re-parented** on a
  move — registry in `src/lib/terminal/instances.ts`; nothing is replayed),
  `Ctrl+Tab` MRU cycling, the Kitty/CSI-u keyboard protocol, find in the
  scrollback (`@xterm/addon-search` on the instance, the shared `FindBar`), a
  jump-to-bottom button and *Send selection to chat*. Tabs can be
  **renamed** (free-form label for terminals/diffs, persisted; on-disk rename for
  file tabs via `fs_rename`, with an extension-change warning) and **closed all at
  once** per active workspace. Scrollback is **user-configurable** (Settings →
  Terminal, default 20,000 lines; `src/lib/terminal/scrollback.ts`). On Windows, a
  command blocked by **Redirection Guard** on a junction/OneDrive path is detected
  and the user is guided to a fix (`src/lib/terminal/windowsJunctionGuard.ts`;
  `docs/windows-junctions.md`).
- **Git worktrees** — per-worktree terminal workspaces, hierarchical Projects
  tree, unified local-folder/GitHub-clone project picker, worktree palette
  (Ctrl/Cmd+P), WSL repos routed
  through `wsl.exe`. **Creation** offers two modes — a **new branch** from a base
  (with a friendly auto-name generator) or **checking out any existing local /
  remote branch** into an isolated worktree — plus an **optional custom location**
  (editable path + an in-app folder browser). **Where a new worktree lands** is
  decided once, in `crates/workspace-engine/src/worktreeloc.rs`: by default the managed root
  `~/uxnan/worktrees/<project>/<branch>`, switchable in **Settings → Git** to the
  legacy `<project>--<branch>` sibling or to a root of the user's own, and
  overridable per project. Branch names are folded into folder names valid on
  every OS, a taken destination takes the next free suffix, the group is always
  measured from the repository's **main** worktree, and a WSL repo's worktrees
  stay inside the distro. Existing worktrees are never moved. **Cleanup**
  (Settings → Git) lists what the backend can prove is disposable — folders git
  no longer owns, clean checkouts whose branch landed or whose remote branch is
  gone, and those belonging to a repository the user removed from the app (which
  touches nothing on disk, so its worktrees stay behind) — with uncommitted work
  shown **blocked** rather than hidden. It also covers the **cloned
  repositories** in `~/uxnan/repos` that are no longer projects, but only when
  every commit is already on a remote — a clone *is* the history, so the bar is
  "this can be cloned again and nothing is lost", with unpushed commits, stashes,
  a missing remote or live worktrees each blocking it by name. It only
  ever looks inside the managed roots, re-verifies every path against a fresh
  scan at removal time, and moves a folder aside before deleting it in the
  background (a `node_modules` delete is tens of seconds). A one-time status-bar
  nudge appears once the folder holds 12+ checkouts. A project whose folder is
  **not on disk right now** is marked and stops being polled (git and `gh`
  against a missing path produce nothing but errors) but is never removed — an
  unmounted drive looks identical — and **Settings → Git → Git bookkeeping**
  offers to forget worktrees git still lists whose folders are gone, which
  removes records, never files. **Removal is worktree-only by
  default**: the branch is kept unless the user opts into **deleting the local
  branch** (safe `-d`, with a force for unmerged work and the squash-merge
  safety net preserved) and/or the **remote branch** on `origin`. The **in-app
  folder browser** (shared by "Add project" and the worktree-location picker) has
  a **manual refresh** and a **live filesystem watch** (`browse_set_watch` →
  `browse:changed`) so newly created folders appear without navigating away.
  Projects carry a
  **⋯ actions menu + per-project settings** (rename the card label without
  touching the folder) and a **custom icon**; branches carry a **per-branch icon**
  (both from a built-in glyph set, a file, a URL, or a git-host account avatar —
  rasterized to an inline PNG via `image_fetch_data_url` / `repo_remote_owner` and
  persisted in `RepoData.icon` / `branchIcons`). The project-card **+** launcher
  also creates from an open pull request or issue, accepts a scoped number or URL,
  derives the branch from the PR head or issue title, and opens any selected terminals, agents, or browser
  only after shared worktree adoption succeeds. Clones preserve full history with
  file objects fetched on demand; targeted item fetches skip tags, and adoption no
  longer waits for status hydration across unrelated worktrees. The first New
  field resolves neutral `#<number>` / `<number>` input against the active
  repository and routes it, URLs, and labeled references to their real source;
  those lists search consistently across numbers and visible item metadata.
- **Full git review** — status / diff / stage / commit / push / pull with a 3 s
  focus-paused Tokio watcher, CodeMirror 6 diff viewer, hunk-level staging,
  side-by-side toggle, visual image diffs, and optional AI commit-message
  generation via a local CLI agent. The Changes header also offers **Check remote**
  (`git_fetch` → refreshed ahead/behind, read-only), so the *behind* count and the
  **Pull** button stop waiting on some other fetch.
- **Unified multimodal file viewer** — one file tab owns Edit / Preview / Changes;
  README-grade Markdown includes safe presentational HTML and badges, relative
  links/images, anchors and highlighted fences; images include editable SVG; PDFs
  use the native webview renderer through a validated, bounded data URL. Details:
  [`docs/file-viewer.md`](docs/file-viewer.md).
- **File tree with content search** — lazy gitignore-aware tree plus three search
  surfaces sharing one walker: file **names** (`fs_search_files`), file
  **contents** (`fs_search_content` — literal / whole word / regex, matching lines
  that open the file at their line) and **include/exclude globs** narrowing both.
  Binary, oversized (> 2 MiB) and unreadable files are skipped; per-file and total
  match caps are reported as truncation. The tree marks and reveals whatever the
  center area is showing, independently of the click selection. Details:
  [`docs/file-tree.md`](docs/file-tree.md).
- **Agent monitoring (Phase 4)** — Layer 1 local HTTP hook server (`axum`, precise
  `working/blocked/waiting/done` + persistent cache) + Layer 2 terminal-title
  (OSC, path/word-boundary-hardened) + Layer 3 process-tree detection; colored
  status dots, unread/done badges, custom agent logos, per-worktree agent override.
- **Sub-agent rosters — four agents, each validated by running it**: Claude Code
  2.1.225, Codex 0.147.0, Grok 0.2.118 and OpenCode 1.18.15. A running child is a
  nested row under its parent (kind, task or current tool, elapsed), a finished one
  leaves only the count badge, and the parent is done-gated. Where a child owns a
  **session of its own** (Grok, OpenCode) its events are attributed to the child and
  kept off the parent — the fix for a Grok child marking its parent `done`,
  overwriting its conversation title, and hijacking the tab's resume id. Droid fires
  `SubagentStop` with no child id, so it is ignored rather than shown as a nameless
  row; Pi has no children; Antigravity and OMP have them but expose them only where
  we don't drive (its execution-loop hooks / its RPC layer).
- **Precise per-agent reporters (auto-installed, multi-shell)** — Claude Code
  uses a Node relay (`node` guaranteed, in exec-form so no shell is involved);
  Codex uses a `curl` hook + a reproduced `trusted_hash` in
  `~/.codex/config.toml` (golden-vector-tested `codex_trust.rs`); OpenCode a
  plugin — one file speaking both plugin APIs, validated on real turns with
  OpenCode 1.17.20, 1.18.32 and 2.0.16 (turn, permission, question, sub-agent,
  interruption) and Kilo 7.7.9, load-checked on MiMo 0.1.15; OpenCode 2 is
  launched `--standalone` so its server carries the tab's identity, and the
  reporter stays silent in OpenCode 2's shared service (`docs/agent-hooks.md` →
  *OpenCode 1 and OpenCode 2*) — Pi an in-process extension. **Grok** owns a file in `~/.grok/hooks/`
  (Claude's event vocabulary, so it reaches every state incl. a real `blocked`
  from `StopFailure`) and **Antigravity** one named entry in
  `~/.gemini/config/hooks.json` (loop events only — `agy` 1.5.25 has no
  permission/notification event, so it never reports `waiting`; its plugin hooks'
  portable `UserPromptSubmit` is unmeasured on that file, see *Agent hooks* below); both drive `uxnan-event-hook.{sh,cmd}`,
  and both CLIs parse a hook command as an unquoted literal path, handled by a
  dot-relative command (Antigravity) and an 8.3 short-path fallback (Grok).
  **Fifteen more agents are wired declaratively** — OpenClaude, Qwen Code,
  Droid, Devin, Command Code, Auggie, Cursor, GitHub Copilot, Kiro, Kimi Code,
  Goose, MiMo Code, Kilo Code, Amp and OMP — as rows in `agent_hooks::TABLE_AGENTS`
  (config path, detection command, entry shape, events) driving the shared
  `uxnan-event-hook`, or — for the last three — an in-process plugin the CLI
  auto-discovers (MiMo and Kilo run OpenCode's reporter with only the agent kind
  rewritten at install; Amp has its own source); adding one is a row plus
  a `normalize_event` arm with the same id, which a test enforces. Startup only
  installs the agents the machine actually has (`PATH` or an existing config).
  Per-event merge preserves user hooks and is tag-scoped, so two of our own
  reporters can share one config file; shell
  reporters pass id/kind/state in headers (no JSON building) and answer `{}` on
  stdout (Cursor gates tool use on the hook's reply); an endpoint file
  (`UXNAN_ENDPOINT_FILE`) survives app restarts; `WSLENV` carries the vars into
  WSL (WSL2 host-loopback is a documented gap). Settings → Agents → Hooks is a
  master–detail list (agents on this machine first) + a master install switch,
  rendered from the backend registry, over four generic Tauri commands.
  **More than one uxnan window works.** Each window has its own port + token and
  injects them per terminal; the shared `endpoint.*` file is now only the rescue
  when the environment's server stops answering (it is one path, so the last
  window to start owns it — preferring it sent the first window's agents to the
  second). Every reporter uxnan ships follows that order and both paths are
  verified. The browser MCP entry still belongs to the last window to start (a
  config file has no per-window environment to read a URL from), but a window
  closing no longer deletes the live window's entry.

  **Live-verified this cycle:** Codex (its `SessionStart {"source":"startup"}`
  before any prompt — the bug that made it read as working forever — and the
  `last_assistant_message` its `Stop` carries), Grok (still reporting through the
  reporter that now answers `{}`), and Cursor's install (merged into a real
  `~/.cursor/hooks.json` beside another tool's hooks, then removed cleanly).
  Cursor's `-p` print mode **does** run hooks (2026.08.04) — the earlier reading
  came from launching it out of Git Bash, where its own shell layer dies on
  `syntax error near unexpected token '&'` and blocks every tool before a hook is
  reached; from PowerShell it is clean. Run end to end that way, it turned up the
  **BOM** its payload carries (fixed) and the fact that a `Task` sub-agent fires
  `preToolUse` but **no `subagentStart`/`subagentStop`**, matching the open report
  on Cursor's own forum. Its two sub-agent events stay registered — harmless, and
  ready the day the CLI emits them.
- **Multi-agent orchestration** (spec `02d` §3) — a two-tab console (status bar,
  shown with ≥2 live agents or any saved run): **Broadcast** (**explicit recipient
  selection** — tick individuals / whole types / all; coordinator retired — with
  robust paste+submit delivery and a busy-agent hold cap) + a **run engine**
  (**Runs**): a DAG of steps with context passing (`{{steps.s1.output}}`),
  parallel/fan-in dependencies, **headless** steps (print-mode, verified by exit
  code), **HITL gates**, per-step **retry**, durable persistence + re-attach, and
  orchestration **MCP tools** for structured agent reports (auto-nudged into
  chaining interactive steps when the agent has the tool). The builder has a
  **contextual variable picker** (per-field descriptions + live previews, insert at
  cursor), **type cards** (headless the default for chaining), **searchable**
  agent/model/worktree pickers, and an **Examples** menu of ready-made runs.
- **Automations — engine only, no UI yet** (spec `02f`) — unattended, **recurring**
  tasks that run in **their own working folder** (repo or not; never bound to the
  selected project) driving a **multi-agent graph**: parallel + fan-in from
  `dependsOn`, context passing (`{{steps.s1.output}}`, plus `{{prev.s1.output}}` from
  the previous run), completion **verified by exit code**, skip propagation down a
  failed branch, per-step retry, shell **precondition**, optional **worktree per
  run**, overlap policy with a stale-run guard, and history **retention**. The binary
  doubles as a **headless runner** (`--automation-run <id>`, branched in `main.rs`
  before Tauri builds a window) so a run fires **with the app closed**; one execution
  path serves both the OS scheduler and "Run now". Persistence uses a **single writer
  per file** (`<app-data>/automations/`). **Registration with the OS scheduler is
  done** — Task Scheduler XML / LaunchAgent / systemd user timer, per user and
  without elevation, with the overlap policy and missed-run catch-up delegated to the
  OS and **honest degradation** when registration fails — plus the Tauri command
  surface that keeps the stored definition and the OS task in lockstep.
  **Validated live** with the app closed: OpenCode ∥ Codex in parallel with Claude
  consuming both outputs, and a real Windows task firing the runner end to end.
  The **screen** is built too (spec `02f` §6): a full-screen view like Settings,
  opened from the sidebar profile menu or `Mod+Shift+A`, with a section rail
  (Overview / Automations / Runs / Templates / Settings), a list groupable by lead
  agent / task type / frequency / folder / status, an **inline** editor with a
  next-runs preview, run history showing the **prompt as actually sent**, and the
  honest scheduling badge. Two things make it usable by someone who has not read
  the docs: **four example automations are seeded on a first visit** (all paused,
  all multi-agent, restorable from Templates under their own ids) so no section is
  an empty page, and under every prompt field the editor **lists the values that
  prompt can carry** — an earlier step's answer, what a step answered in the
  previous run, the working folder — each explained in plain language and inserted
  at the cursor, with an earlier step's answer also making the step wait for it.
  **Budgeted** (plan 023 phase 1): a run dispatches up to the resource policy's
  orchestration concurrency — the number the app mirrors into its settings for
  this process, which has no window to ask (`runner::concurrency_budget`,
  `resolvedOrchestrationConcurrency`) — and each step's output is captured
  bounded (512 KiB per stream, head + tail, the pipe still drained so the child
  cannot block), with the true sizes and a `truncated` flag in the run record
  and in the run view.
  `src-tauri/src/automations/`, `src/lib/automations/`,
  `src/lib/components/automations/`, [`docs/automations.md`](docs/automations.md).
- **Cross-cutting (S)** — Settings (theme + terminal profiles w/ OS templates),
  design tokens, full EN/ES i18n + Language picker, agents registry + install
  detection + manual + auto-launch, per-agent env vars, a configurable agent
  launch shell (Command Prompt by default on Windows), virtualized lists
  (`@tanstack/svelte-virtual`), keep-awake for terminal agents, governed by the
  bridge's shared `keepAwakeWhileWorking` (on by default; Settings → Agents shows
  the bridge's switch, disabled with the reason when no bridge runs). The left sidebar's
  quick actions are just **Search**: Settings moved into a configurable **profile
  card pinned to the sidebar footer** (`SidebarProfile.svelte` — avatar via the
  shared `IconPicker`/`EntityIcon`, name, description; persisted in
  `AppSettings.profile`, edited from `SidebarProfileDialog.svelte`).
- **The left panel's worktree rows** (`LeftSidebar.svelte`, `ProjectCard.svelte`,
  `WorktreeRow.svelte`). A worktree with no branch is **named after its folder**,
  with *detached at <sha>* as a hint (`worktree-label.ts`, one function for the
  row, hover card, palette and dialogs); in the by-status / by-review views every
  card leads its second line with **its project's icon and name**; and a worktree
  can be **hidden from the list and shown again** — a reversible, persisted view
  state (`hiddenWorktrees`, `sidebarShowHidden`) that is derived, never written
  back: a hidden one is drawn anyway while selected, while an agent in it works /
  waits / left an unread result, and when ready to close (and lingers after its
  result is read until another worktree is selected), so *Ready to close* and
  its count are never thinned out (`sidebar-visibility.ts`, `docs/worktrees.md` →
  *The left panel*). The header says what is held back (a count badge on its
  one **options** menu — new terminal and profiles, view, both sorts, hidden
  worktrees, refresh — `SidebarOptionsMenu.svelte`; beside the *Add project*
  button), each project says it too, and an empty panel tells *nothing here* from *everything is
  hidden*. A worktree **created outside Uxnan** (no `uxnan-created` record in its
  git admin directory — written by `worktreeloc::create`, the PR/issue checkouts
  and the bridge's `createWorktree`) is set aside by the same rule while untouched,
  unless it was already there when its project was first listed or the user showed,
  pinned or "stopped hiding" it (`knownWorktrees`, `worktreeBaselineProjects`). **Pending the maintainer's visual review.**
- **In-app auto-updater** (`tauri-plugin-updater`) — Settings → Updates with
  stable/nightly channels (mapped to GitHub's pre-release flag), background
  download + agent-idle-guarded install (a restart stops agents, so the install
  waits for the safe window or explicit consent), banner UI, EN/ES i18n. Endpoint
  per channel + signing/CI in [`docs/updates.md`](docs/updates.md); signing key is
  a `FOR-HUMAN.md` item.
- **AI-provider usage statistics (Settings → Providers)** — from the bridge, the
  one reader every client asks: **what the agents spent** (`usage/summary` — per
  day, agent and model, cost or tokens, a stacked chart with agent focus and a
  models table; `ProviderSpend.svelte`) and **plan limits** (`agent/usageStats`
  for **Codex, Claude, Copilot, Grok, Antigravity, OpenCode**; every one is
  asked of its own CLI, so there is no Keychain grant on macOS and neither the
  app nor the bridge reads a credential), with Codex resets redeemed through
  `usage/redeemReset`. Tabbed UI with per-provider quota windows ("% used"),
  plan badge, account ("Authenticated as …" with click-to-reveal blur), credit,
  per-provider refresh interval + status-bar visibility, and a 30rem status-bar
  gauge popover — one block per pinned provider (plan, a line per window with
  its reset, money, resets, or why it has no data). Polling starts at boot,
  catches up on focus, honors each provider's interval.
- **User quick commands** — a top-bar ⚡ launcher (in the fixed window-controls
  slot, left of min/max/close, so a hidden panel never covers it) + a Settings →
  Quick commands editor. Commands are persisted flat in `AppData.quickCommands`
  (`quick_commands_set`), each scoped **global / project / worktree** and pruned
  when its project/worktree is removed (frontend-side, where live worktree paths
  are known). Runtime (`projects.runQuickCommand`) reuses the terminal
  `runCommand` launch path: substitutes `{worktree}`/`{branch}`/`{repo}`/
  `{repoName}`/`{path}` tokens, resolves the shell (a terminal profile) + cwd, and
  dispatches to a **new tab** or the **focused terminal** (`pty_write`), running
  immediately or only pre-typing (`runCommandExecute`). Opens with **`Mod+Shift+P`**.
- **Source providers — GitHub (`gh`) and GitLab (`glab`)** — one provider-neutral
  layer (`src-tauri/src/source/`: the vocabulary in `model.rs`, a remote parser
  that keeps every namespace level, resolves SSH aliases and refuses Windows
  paths, provider resolution — github.com / gitlab.com, or a host a signed-in CLI
  claims — and capability-gated dispatch to the `github.rs` / `gitlab.rs`
  adapters through one CLI runner); the UI branches on a provider only through
  `$lib/source/presentation` (names, `#`/`!`, icons, the provider's words in both
  locales) and on capabilities. **GitLab** covers merge requests (list, detail,
  diff, notes timeline, create, comment, approve, rebase, draft ⇄ ready,
  head-guarded merge with its policy, auto-merge), issues (list, detail, create
  with labels/assignees, comment, close/reopen, edit), pipelines (list, failed
  job log tails, retry, cancel), unresolved discussions and fork-aware checkout,
  contract-tested against captured gitlab.com payloads — public-project and
  sandbox captures — and a stand-in `glab`, and **validated live against gitlab.com**
  by a supervised suite (`tests/gitlab_live.rs`, 7 ignored tests;
  `docs/gitlab-sandbox-runbook.md` has what it found). Still unexercised: a
  self-hosted instance, a subgroup, a fork and protected-branch rules
  (`FOR-HUMAN.md`). The dock names the
  provider (mark, name, *Self-hosted at <host>*) or an unknown host, and tells a
  missing CLI from a signed-out one. **Fix with agent** hands a change's failing
  checks (log tail) and unresolved threads to the worktree's agent chat as one
  bounded, fenced prompt — never resolving, pushing or merging. **Publish
  branch** (`push -u`) closes the gap that left new worktree branches
  unpushable, and a checked-out change request tracks its head (a fork through
  its own remote). The GitHub side, as before:
  a **per-project inline source view**
  (Pull Requests / Issues / Actions, opened from each project card's **⋯ menu →
  GitHub** *or* any **worktree row's right-click menu → GitHub** — which acts on the
  owning project and is the only way in while the sidebar is grouped by status, both
  routed through the shared `sourceControl.openSection`; it replaces the center + right
  panels, leaving the left sidebar and the browser panel in place, and closes when
  any worktree is activated — `app.sourceInline`), with one **Account / Session** panel per provider and every
  preference in **Settings → Source control** (`SourceSettings.svelte`); a configurable
  **right-panel GitHub tab** (the branch's PR + checks, plus the repo's 5 latest
  PRs / CI runs / issues — every row opening that item's detail inside the app via
  `sourceControl.openSection`'s pending-detail, and each issue offering the worktree
  dialog), **sidebar-card PR
  badges**, a passive **readout inside the status bar's backend popover**
  (rate limit + optional unread count, an unread dot on the backend icon and a row
  into Settings → GitHub; it has no status-bar button of its own and never
  navigates on its own), and a post-push **"Create PR"** toast. PR **review** (approve/request-changes/comment) + **merge** +
  **close/reopen** + the unified **diff** (**split per file**, collapsed by default +
  expand/collapse-all); a **GitHub-style timeline** (a chronological vertical rail
  interleaving description + comments + review verdicts + commits + events —
  labeled/assigned/closed/merged/…, via the Timeline Events API; bodies/comments/reviews
  rendered as **Markdown** incl. inline images; a **Verified** badge on signed commits)
  with **comment fields** on both PRs and issues; **reviewers**, colored **state/status
  icons**, **search bars**, legible localized **relative dates** (`Intl.RelativeTimeFormat`),
  an **expandable CI checks section** + a **CI popover** on the head commit and each
  PR-list row, and the review/merge/close **tools in a bottom action bar**, with
  merge/approve/request-changes **gated to open PRs**; **issue** triage/create +
  **close/reopen** (+ **labels/assignees** from the repo's real sets when filing);
  PR/issue **title+description editing** in place (`gh pr/issue edit`) and **reviewer
  requests** (`--add-reviewer`);
  **Actions** logs + re-run/cancel; **worktree-native** `gh pr checkout`
  / `gh issue develop` — both behind a compact **agent + confirmation dialog**
  (automatic item-derived naming, existing-worktree warning) that adopts the result through the
  same path as a hand-made worktree, so it gets its agent like any other; optional
  **AI PR-body drafting** (the `aicommit` one-shot runner) configured in a full
  **AI-PR-authoring settings section** built like Settings → AI commit (enable switch,
  agent picker with logos + install state, the shared `ModelPicker`, language,
  instructions).
  PR detail is split into **Conversation / Files-changed tabs** with the action bar
  available from both. Creating a PR **picks its `base ← head`** — **either side can be
  any branch** (local ∪
  `origin`, marked *local only* where relevant), defaulting to the repo's default branch
  / the checked-out one (head pinned in the right-panel tab); it refuses base == head,
  warns on an unpushed branch, and drafts the AI body against the **chosen** base. **Merging is protection-aware**: methods are the
  repo's settings ∩ the base branch's **rulesets** (`gh api …/rules/branches/{base}` —
  the classic protection endpoint 404s on ruleset-protected branches), defaults follow
  `viewerDefaultMergeMethod`/`deleteBranchOnMerge`, a blocked PR **says why**, and the
  escape hatches are **auto-merge** (`--auto`, gated on `allow_auto_merge`) then
  **admin bypass** (`--admin`, offered on **any** blocked PR rather than gated on
  `viewerCanAdminister` — that flag misses ruleset `bypass_actors` and fails on GHES;
  behind a danger confirm that says when the right is unconfirmed);
  every merge passes `--match-head-commit`. Every state the panel reports carries the
  action that answers it: `BEHIND` → **Update branch** (`gh pr update-branch`, + rebase
  variant), armed auto-merge → **Turn off** (`--disable-auto`), draft → **Mark ready**
  (`gh pr ready`, reversible). All via the local **`gh` CLI** (incl.
  `gh api` for rate-limit/notifications/timeline/rulesets) — **no token stored/read by
  the app**; every agent action has a manual twin. Backend `src-tauri/src/source/`
  (38 `source_*` commands) + `AppSettings.sourceControl`. See
  [`docs/source-providers.md`](docs/source-providers.md).
  **Caveat: the write side is implemented but not yet exercised against real GitHub
  data** (this repo has no PRs/issues/collaborators) — see *Validation status* under
  "GitHub integration — follow-ups" before trusting any of it in anger.
- **Resource benchmark** (`scripts/resources/`) — twelve canonical scenarios, a
  versioned result schema, structural own/managed/external process attribution,
  deterministic offline fixtures (generated git repo, stand-in agent, loopback
  page), per-platform budgets in warn mode, a baseline comparator, a redaction
  gate that refuses to write anything personal, and a nightly/on-demand CI
  workflow. Scenarios reach their state by seeding a disposable app profile
  (`UXNAN_DATA_DIR`, `src-tauri/src/datadir.rs`), never by driving the UI.
  See [`docs/resource-benchmarks.md`](docs/resource-benchmarks.md).
  **Caveats: only Windows has been run on real hardware; R07/R08 still need an
  operator; the gate is warn-only.** See "Resource benchmarks — follow-ups".

## Agent hooks — follow-ups ☐

- [ ] FOR-DEV: **Build on Cargo 1.100's layout.** Cargo 1.100 puts build-script
      output one directory deeper (`build/<pkg>/<hash>/out`); tauri-build 2.6.x
      then resolves the profile directory as `release/build/` and, on a `--target`
      build, fails to place the `uxnan-cli` sidecar there (a directory of that
      name exists). `release-desktop.yml` pins Rust 1.99.1 until then. Fix:
      move Tauri as a set (tauri-build ≥ 2.8 pulls tauri-utils 2.11, which
      `tauri` 2.11.x's `test` feature does not compile against), then unpin the
      release job. Where: `src-tauri/Cargo.toml`, `.github/workflows/release-desktop.yml`.
- [ ] **Antigravity `UserPromptSubmit`.** `agy` 1.5.x documents a portable
      `UserPromptSubmit` for plugin `hooks.json` files (Agent Plugins 1.1.0).
      Whether the user file Uxnan writes (`~/.gemini/config/hooks.json`) dispatches
      it, and with what payload, was not measured (it needs a real turn with a
      hook written to that file — a user-global config, so a deliberate run, not
      a drive-by probe). If it does, registering it with its name in the command
      gives the Antigravity card an exact `working` at the prompt instead of the
      first invocation. `agent_hooks::ANTIGRAVITY_LOOP_EVENTS`, `hooks.rs`.

## Diagnostics — follow-ups ☐

**Recording and surfacing are both complete** (rolling log, panic hook,
uncaught-frontend-error capture, unclean-shutdown marker, the startup notice and
Settings → App → Diagnostics; `docs/diagnostics.md`).

- [ ] **Decide whether an agent's terminal death deserves its own log line.**
      An agent CLI running inside a uxnan terminal cannot tell an app crash from
      a force-close from a dead PTY host, which is exactly what made the
      2026-08-02 cut sessions unfalsifiable. Recording PTY child exits (pid,
      exit status, whether uxnan asked for it) would separate those three, but
      it needs a rate limit — a busy session spawns and reaps constantly — so it
      is deliberately not part of the first pass.

## Resource benchmarks — follow-ups ☐

**The harness is complete and runs.** What is left is coverage and confidence,
not missing machinery.

- [ ] **Re-measure the published figure on a modest machine.** The ~250 MB now
      quoted everywhere comes from a 16 GB box, and WebView2 is more generous with
      memory when there is memory to spare — so the number a low-RAM user actually
      sees is probably lower, and is currently unknown. That is the machine the
      claim is aimed at, so it is the machine it should be measured on.
- [ ] **Leave the gate in warn mode for two weeks of real runs, then flip
      `"mode": "enforce"`** in `budgets/windows.json`. The limits are derived
      from the 2026-07-30 baseline with explicit margins (the rule is written
      into the file), but flipping before the noise floor is known on a second
      machine is how a gate earns a reputation for false positives and gets
      switched off.
- [ ] **Capture R07 and R08 — preferably by automating them, not by an
      operator.** R10 ran its first real two-hour soak on 2026-08-01 (own-RSS
      slope 1.62 MB/h, zero orphans; budget entry recorded), so long-run growth
      now has evidence. R07/R08 remain the only unmeasured scenarios: rather
      than scheduling a person to click, convert them from `assisted` to `auto`
      over the E2E driver that now exists (see the automation item below).
- [ ] **Run the Unix collector on real macOS and Linux hardware.** It is
      implemented and shares the schema, but has never executed anywhere: until
      it has, `budgets/{macos,linux}.json` stay empty and no figure for those
      platforms may be published. macOS additionally needs its own definition of
      the `own` bucket — WebKit's content process lives outside the app's tree,
      so the Windows framing does not transfer.
- [ ] **Automate R07 (browser) and R08 (GitHub) over the E2E driver.** The
      driver exists now (WebdriverIO + tauri-driver, plan-of-record since the
      test pyramid landed), so the remaining work is design + wiring, not
      waiting: the open question is how the harness drives its *measured* app
      instance (the bench launches the binary itself, the driver launches via
      `tauri-driver` — either the bench adopts a driver session for the
      interaction phase, or the interaction is seeded state the app replays).
      The metric names will not change when they flip to `auto`; R08 stays out
      of CI regardless, because it needs a real `gh` login. Same for R04's
      *wake* half — the asleep cost is automatic, the wake latency and
      scrollback fidelity are still on the checklist.
- [ ] **Per-run WebView2 profile, if a way appears.** Tauri forces the webview
      user-data folder to `LocalData/<identifier>` when a window config does not
      set one, which is why two instances share a browser process and why the
      harness has to refuse to run alongside another uxnan. Isolating it per run
      would remove that precondition; it needs either a config-level
      `dataDirectory` uxnan controls per launch or an upstream hook.

## Resource monitor — follow-ups ☐

**The in-app resource monitor is built and tested** (`src-tauri/src/resources.rs`,
`docs/resource-monitoring.md`): demand-driven sampling, pid+start-time
attribution with explicit confidence, orphan detection, the popover + Settings
surfaces, and the consent-first sanitized export. What is left is measurement
and platform confidence, not machinery.

- [ ] **An L4 journey for the popover round trip.** No E2E spec opens the
      backend popover against the real binary yet — the suite could not run
      beside the live instance this feature was built next to, and an
      unverifiable spec is worse than an honest gap. The journey is viable with
      the existing WebdriverIO pattern (click the status-bar trigger, assert
      the Resources section renders and the lease releases on close); until
      then the round trip is covered at L2 (component) + L3 (monitor against
      real processes), per `tests/quality-matrix.json` →
      `resource-observability`.
- [ ] **Validate the metrics on real macOS/Linux hardware.** The collector is
      portable `sysinfo` and compiles everywhere, but only Windows figures have
      been checked against reality — `capabilities.validated` is `false` off
      Windows and the UI says "best effort" on purpose. Validating means: start
      times round-trip (the identity scheme), CPU normalization looks sane, and
      macOS's out-of-tree WebKit content process is measured for what the
      `desktop` group misses there. Until then no non-Windows figure may be
      published.
- [ ] *(optional)* **A first Rust-side consumer for the internal event
      stream.** The `budget` lease kind now has its consumer — the
      orchestration engine's headroom check holds it while a run is active
      under a resource profile with extended concurrency
      (`docs/resource-mode.md`) — but `ResourceMonitor::subscribe_events`
      (the Rust broadcast of every ingested frame) still has no backend
      subscriber. It stays in the contract as the hook for a future
      backend-side consumer (e.g. a Tokio-driven limits engine), so that
      engine will not need a second sampler.

## Resource mode — follow-ups ☐

**The resource mode is built and tested** (`src/lib/resources/policy.ts`,
`docs/resource-mode.md`): three presets with Balanced pinned to the pre-mode
behavior, residue-free overrides, governed consumers (git sweeps,
GitHub/provider polling, orchestration concurrency with headroom-gated
extension, monitor history, pet flavour), freshness hints with manual refresh,
and flag-gated workspace auto-sleep. The per-preset efficiency matrix was
measured on 2026-08-01 and met its acceptance bar (`docs/resource-mode.md` →
*Efficiency matrix*); what is left is soak and a few declared gaps — not
machinery or measurement.

- [ ] **Do NOT retire the auto-sleep feature flag until it has soaked on all
      three platforms.** The flag (off by default) is the rollback lever; the
      `auto` level additionally needs live-process verification (a real dev
      server / watcher in a background workspace) on Windows, macOS and Linux
      before the flag can even be discussed. Windows-only today. (The new
      Settings section + freshness hints passed the maintainer's on-device
      review on 2026-07-31.)
- [ ] **An E2E journey for a hot preset switch.** No spec drives Settings →
      Resource mode against the real binary (same live-instance constraint as
      the popover journey above); the switch is covered at L1 (policy) + L2
      (component) instead, per `tests/quality-matrix.json` → `resource-mode`.
- [ ] **Measure the agent footprint on Windows and Linux.** The budget's
      free-memory numbers (`orchestrationMinFreeMemoryMb`: 1024 / 768 / 512 MB)
      are derived from what an agent's process tree actually holds, measured on
      **macOS** with `scripts/resources/agent-footprint.mjs` (OpenCode 562 MB
      was the worst of the installed CLIs; the table is in
      `docs/resource-mode.md`). The same script runs anywhere the runner does:
      run it on the other two platforms with the matrix (005), and if a CLI
      costs materially more there, the presets need a per-platform answer
      rather than one number. Pi was not measurable here (its provider refused
      for want of credits) and Grok, Qwen and Kimi are not installed on this
      machine — they are the other gaps in the table.
- [ ] **A real ceiling per agent, imposed by the OS.** The per-agent memory
      ceiling (`orchestrationMaxAgentMemoryMb`, off by default) is **advisory**:
      the run's process tree is sampled every 10 s and ended when it goes past,
      which is not the same as an allocation being refused. Real enforcement is
      Job Objects (Windows) and cgroups (Linux), with no macOS equivalent —
      and plan 023 forbids calling a limit hard until enforcement *and*
      descendant containment are proven on each platform, so this belongs with
      the platform matrix (005). Until then the UI and the docs must keep
      saying advisory. `FOR-DEV:` marker in `src-tauri/crates/workspace-engine/src/agentrun.rs`
      (`watch_memory`).
- [ ] **Ungoverned recurring work, declared:** the 1 s agent-detection tick and
      the OSC title layer are deliberately outside the policy in v1 — pacing
      them risks stale "needs you" states, which the mode must never cause
      (see the inventory in `docs/resource-mode.md`). Revisit only with a
      design that keeps attention states honest.

## Automations — follow-ups ☐

**The feature is complete and works.** The engine, the headless runner, the
OS-scheduler registration and the screen are all done and verified end to end on
Windows (see `## Status`). Nothing below is a hole in it — the list mixes three
different kinds of item, so it is grouped by kind rather than left as one pile.
Spec: `02f`.

### Unverified, not unbuilt

Built and unit-tested, but never exercised on real hardware or a real account.
Someone has to go and look.

- ☐ **The scheduler on macOS and Linux** — the LaunchAgent plist and the systemd
  units are produced by pure functions that are tested on every platform, but neither
  has ever been registered on a real machine. Windows has a `#[ignore]`d round-trip
  test against the real Task Scheduler (`cargo test -- --ignored windows_round_trip`);
  the other two need the equivalent run by hand.
- ☐ **A successful Zero run** — the recipe (`zero exec`, `--auto high`, prompt via
  `-f`) is wired, and its resolution, exit code and error capture are all confirmed
  against the real CLI. But this machine's Zero account has no credits, so a Zero step
  has never been seen to *complete*. Every other supported agent has.

### Deferred work, marked in the code

Real gaps, small and scoped. Each has a `FOR-DEV:` marker at its site.

- ☐ **A native notification from the runner** (`automations/runner.rs`) — a failed
  unattended run should raise an OS notification. The runner has no Tauri app handle,
  so it needs its own per-OS path (`notify.rs` is webview-side). Until then a failure
  is visible in the app but nowhere else.
- ☐ **Garbage-collect per-run worktrees** (`automations/place.rs`) —
  `worktree_per_run` leaves each run's worktree in place on purpose, because you want
  to inspect what an unattended run did — next to the store here, under the host's
  managed worktree root on a host. Nothing removes them yet, so they accumulate;
  pruning a run record should offer to remove its worktree, and the UI should show how
  much disk they hold.

### Optional enhancements — nothing is missing without them

Ideas that would make automations *better*, not complete. Both are deliberately
undone rather than half-done, because the cheap version of each is worse than
leaving it alone.

- ☐ **A typed hand-off between steps.** Today one agent's answer reaches the next as
  prose, and the next agent reads it — which works, and is what every example does.
  Grok accepts `--json-schema` and Codex an `--output-schema` file, so a step *could*
  return JSON matching a shape the next step relies on. The trap: just asking for a
  "JSON output format" without a schema returns the whole transcript as JSON instead of
  the answer, which would make `{{steps.sN.output}}` **worse**. Doing it properly needs
  a per-step schema field, UI to author it, and an honest answer for the agents that
  support neither.
- ☐ **Tokens and cost per run.** Runs already record duration, exit codes and full
  output; this would add what each one *spent*. The bridge's `usage/summary` reads
  what each agent spent per day, but tying a specific run to specific tokens means matching it to a
  provider session by time window — an inference that quietly produces wrong numbers
  when two things overlap. Worth doing only with a visible "couldn't attribute this"
  state instead of a confident guess.

- **Pets** — an opt-in animated companion that mirrors agent state, driven off the
  precise hook layer (`working`→`running`, `waiting`→`waiting`, `done`→`review`,
  `blocked`→`failed`, else `idle`; reports older than 30 min are stale and ignored).
  **One pet**, showing the most urgent agent state (needs-you → blocked → ready →
  working). Clicking it reveals that agent's
  terminal; the pet drags anywhere. By default it renders in its **own
  borderless, transparent, always-on-top desktop window** (`pets.overlay`,
  switchable back to a layer inside the uxnan window; visible over other apps
  and with uxnan minimized; native window drag, position persisted + validated
  against live monitors, its own `capabilities/pet.json`, loaded by query per
  mode — `/?window=pet` in dev, `index.html?window=pet` packaged — a thin
  stateless renderer fed by the main window over events; raising uxnan on a pet
  click is its own switch, off by default). The pet is
  **interactive**: while resting it watches the cursor (the v2 sheet's rows 9-10
  are 16 clockwise look poses, 0° = up, front = deadzone), a click pokes it (jump
  reaction), and dragging **carries it running** — the travelling run of rows 1-2 in
  the direction of travel (looping its own row), settling back into the looking-down
  carry pose when the hand stops. On top of the state's base
  animation it plays occasional one-shots (look around while resting, wave while
  waiting on you, take a breather while working) so the whole sheet is used and the
  pet doesn't read as a spinner. A one-shot is always a **different** row than the
  state's own: ending one restarts the base animation, which replays the state's row
  for free (that is what re-shows a settled state), so the state's own row would
  stack the two and the pet performs twice per cycle. Cadence tracks how long a
  state lasts — needs-you 6-13 s, resting 14-34 s, the long-lived ones 25-50 s —
  `pets/personality.ts`, pure and tested. The on-disk
  format is **Codex-compatible** (`pet.json`/`avatar.json` + one spritesheet, 8 × 9
  frames of 192 × 208 by default, `fallback` chains), so community packs load
  unmodified; import from `~/.codex/pets` or any folder is a **validating copy**
  (manifest + referenced sheet only, traversal-checked ids, bare-filename sheet path,
  ≤ 24 MiB, image sniff, bounded grid). uxnan bundles **only its own pets** —
  **Uxni** (the default) and **Nox** — and says
  so in the library + import dialog; each imported pet records its origin. Renderer
  wakes only on frame boundaries, parks while hidden, one still frame under
  `prefers-reduced-motion`, and loads nothing until enabled. Backend
  `src-tauri/src/pets.rs` + `AppSettings.pets`; frontend `src/lib/pets/` +
  `state/pets.svelte.ts` + `PetSprite`/`PetLayer`/`PetsSettings`. See
  [`docs/pets.md`](docs/pets.md). The bundled pets are normal packs in
  `static/pets/<id>/` (8 x 11 sheet, one animation per row) — swapped by replacing
  the files, not regenerated — listed by id in `src/lib/pets/bundled.ts` and held
  to the art actually on disk by `tests/bundled-pets.test.mjs` (art nobody listed
  ships unseen; an id with no art leaves the library short). A generated pack declares neither `frame` nor
  `animations`, so both are recovered from the image — grid from its dimensions,
  animations from the conventional row order with its declared per-row frame counts (the
  reference map: `running` is the in-place row 7, not the travelling run on rows 1-2,
  which is what a *carried* pet plays;
  each state animation is its row three times followed by the idle frames, looping from idle
  (a travelling run is the exception on both counts: it repeats its own row for as long
  as the carry lasts, evenly and at the quicker CARRY_PACE — a run is a loop, not a gesture); frames carry individual durations — idle breathing once every 6.6 s, state rows at the reference times x STATE_PACE 1.3 = 182-195 ms a frame, one ambient pace for every gesture, capped so no frame is held long enough to read as a pause between stills). States **expire** rather
  than mirror — busy 3 min, anything waiting on the user 30 min, from when the
  agent entered the state — **unless the agent is still reporting** (a hook within
  90 s), which starts the clock over rather than resting the pet on top of live work
  with no terminal to point at. Among agents sharing the shown state, the pet is
  about the **freshest report** (`pickDriver`), not map order.

## Pets — follow-ups ☐

- [ ] **Pin the desktop pet across virtual desktops (Windows)** — the overlay
      window stays on the virtual desktop it was created on; switching desktops
      leaves it behind, while the Codex desktop pet follows. Tauri's
      `visible_on_all_workspaces` covers only macOS/Linux; on Windows this needs
      the `IVirtualDesktopManager` COM pinning dance (as PowerToys does).
      **Where:** `pet_window_show` in `src-tauri/src/commands.rs`, after the
      window is built.

- [ ] **AI pet generation ("hatch")** — create a pet from a text description instead
      of importing one. The blocker is image generation: a usable pack needs ~72
      *consistent* frames on a single 1536 × 1872 sheet, which the one-shot local-CLI
      runner (`aicommit.rs`) can't produce on its own — it needs a CLI with real
      image-generation output, and a prompt/pipeline that keeps the character stable
      across frames. Deferred deliberately: import (from `~/.codex/pets` or a folder)
      already covers "have several pets" end-to-end, so this is additive.
      **Where:** a new `pets_generate` command beside `pets_import` in
      `src-tauri/src/pets.rs`, driven from the Settings → Pets library header.
- [ ] **Per-project / per-worktree pet binding** — today the active pet is global.
      Binding a pet to a project or worktree (like `projectAgents` does for agents)
      would let each workspace have its own companion. **Where:** extend
      `PetSettings` with a bindings map + resolve in `state/pets.svelte.ts`
      (`get active()`), which is already the single resolution point.
- [ ] **React to non-agent events** — the pet currently only reflects agent state.
      It could also react to CI/PR outcomes already tracked by the GitHub layer
      (checks failed → `failed`, PR approved → `review`). **Where:**
      `state/pets.svelte.ts` `instance`, folding `state/source.svelte.ts` into the
      same priority collapse.
- [ ] **End the desktop pet's carry on a real signal, not a stall** — the overlay
      window's drag belongs to the OS, which swallows every pointer event, so
      "carried" is armed by window movement and released after `CARRY_HOLD_MS`
      (900 ms) of stillness. It behaves correctly (a paused hand keeps carrying,
      releasing settles a beat later), but it is a heuristic: Windows knows
      exactly when the drag ends (`WM_EXITSIZEMOVE`), and Tauri does not surface
      it. **Where:** `PetWindow.svelte`'s `onMoved` effect, plus a window event
      the Rust side would have to raise from a message hook.


## Source providers (GitHub, GitLab) — follow-ups ☐

**GitLab (`glab`) — open items:**
- [ ] **Request reviewers on GitLab** — needs a username → user-id lookup
      (`reviewer_ids`). **Where:** `source/gitlab.rs` + flip `capabilities().reviewers`.
- [ ] **Merge-request commits in the timeline** and a per-row CI roll-up in the
      merge-request list (today: no per-row call, so rows show no CI icon).
      **Where:** `source/gitlab.rs` `timeline` / `mr_list`.
- [ ] **Clone a GitLab project from Add project** (`glab repo clone` exists in the
      adapter and cloned a private project live; the dialog's input parser and tab
      are GitHub-only). `glab repo clone` authenticates **git** through whatever
      credential helper the machine has, not through `glab`'s own session — with a
      stale Keychain entry for gitlab.com it fails with "could not read Username".
      The live suite hands git `glab auth git-credential` through the child's
      environment; the dialog must do the same (or surface that error).
      **Where:** `src/lib/source/input.ts` + `DirectoryPicker.svelte`, and
      `gitlab::clone` for the credential environment.
- [ ] **Re-run a whole pipeline** (GitLab only retries failed jobs; a fresh pipeline
      for the ref is a different action). Declared unsupported until designed.

**Fix with agent — open items:**
- [ ] **Terminal agents and the phone.** Delivery is to the worktree's agent *chat*
      (every agent the bridge drives); an agent running in a terminal tab is not
      offered it, and the phone has no button. **Where:** `src/lib/source/fixWithAgent.ts`
      (a `pty_paste_submit` path) and a bridge method the phone can call. Needs a
      decision on routing (which terminal agent receives it).

**GitHub — open items:**

**Validation status — read this first.** The full per-area picture is
[`docs/github-validation.md`](docs/github-validation.md); the short version:

- **Read side: validated against real data.** Every parser runs against
  **captured real `gh` responses** from `luisgamas/uxnan`, sanitized and frozen
  in `tests/fixtures/github/` (`src-tauri/src/source/github/fixture_tests.rs` +
  frontend contract tests; capture tool `scripts/github/capture-fixtures.mjs`).
  A machine-checked **command inventory**
  (`tests/github-command-inventory.json`) maps every gh invocation to its
  parser, confirmation, UI consumer and evidence.
- **Runner + failure modes: validated offline through real processes.**
  `src-tauri/tests/github_cli.rs` drives the production layer against a
  scripted `gh` (shapes + provenance in
  `tests/fixtures/github/mutation-outcomes.json`): merge refusals, signed-out /
  offline / rate-limited / truncated-JSON / old-gh degradation, the Windows
  `.cmd` resolution fix, env hygiene.
- **Write side: validated live (2026-08-01).** The first supervised sandbox run
  executed the full runbook against `luisgamas/uxnan-gh-sandbox` — 7/7 live
  tests green (issue lifecycle, PR create/comment/merge with `--match-head-commit`,
  stale-head and draft refusals, ruleset block → `--admin` bypass, Actions
  dispatch/cancel/log), every mutation verified by a remote re-read, cleanup
  verified, refusal texts re-captured as `source-exact` bytes, and the opt-in
  E2E journey (`github-fake.e2e.mjs`) passed its first run the same session.
  Findings and the run record: `docs/github-validation.md` → *Supervised runs*
  (notably: two modeled refusal texts were wrong and are now the live bytes,
  and a ruleset only honors `--admin` when it grants a bypass actor — the
  harness now mirrors production's admin bypass grant).
- [ ] **Single-account limits** (cause: no second GitHub account / cross-fork):
      review **approve/request-changes** on someone else's PR, **reviewer
      requests**, and cross-fork PRs can't be executed — the self-approval
      *refusals* are covered offline and asserted live.
- [ ] **Still unexercised even by the live suite** (runbook extensions for a
      later supervised pass): `pr_update_branch` (needs a deliberately-behind
      branch), `pr_reopen`, PR-side `pr_edit`, `issue_develop` + the PR/issue →
      worktree dialog end-to-end (on-device), auto-merge arm/disarm,
      `run_rerun`. Driving the GitHub *views* by clicking (PR detail, merge
      dialog) stays a known E2E gap.

The `gh`-backed integration above is otherwise complete for the standalone desktop app.
Deferred:
- [ ] **Cross-fork PRs.** The head picker offers this repo's branches (local ∪ `origin`)
      only; GitHub's `owner:branch` form — a PR from someone's fork — isn't expressible.
      `gh pr create --head owner:branch` supports it; the picker and `PrBranches` would
      need to carry the fork's remotes.
- [ ] **Pagination.** Lists are capped (50 PRs / 50 issues / 30 runs) with no "load
      more", so a busy repo silently shows a window of its work. `gh` paginates with
      `--limit`; the UI needs an explicit control rather than a bigger constant.
- [ ] **Resolve review threads.** A blocked PR can say "every review thread must be
      resolved" and offers no way to resolve one — `gh pr` has no verb for it, so this
      needs the GraphQL `resolveReviewThread` mutation via `gh api graphql`. Pairs with
      the inline-diff-comments item below.
- [ ] **Cache the merge policy per repo.** Opening a PR fires ~6 `gh` calls
      (view + diff + timeline + `merge_info`'s repo-view + REST repo + rules). The
      repo-level and ruleset answers are near-static per repo/base, so a session cache
      would cut half of them. Fine for one developer against a 5000/h limit; worth doing
      before the notifications/poll surface grows. Pairs with the ETag item below.
- [ ] **`gh pr` verbs still unwired:** `revert`, `lock`/`unlock` (and their `gh issue`
      twins: `delete`, `pin`/`unpin`, `transfer`). None are review-flow blockers; add on
      demand.
- [ ] **Native (no-`gh`) sign-in.** An OAuth **device-flow** login (public `client_id`,
      no secret) + **OS-keychain** token storage (the `keyring` crate), so GitHub works
      without `gh` installed. Closes the T2.4 / keyring item below. Needs a registered
      GitHub OAuth App `client_id` (a `FOR-HUMAN.md` item).
- [ ] **Other hosts** (Bitbucket, Gitea, Azure DevOps). A host no signed-in CLI claims
      shows as an unknown provider; another adapter is a row in
      `$lib/source/presentation` plus a module beside `source/github.rs`.
- [ ] **PR review as a dockable center tab.** Today review/diff/issue/log open as a
      master-detail inside the inline source view (which itself replaces the center +
      right panels while it is open). Making them **center tabs**
      that coexist with terminals needs a new tab kind across the terminals tab system
      (`terminals.svelte.ts` + `TerminalArea.svelte` rendering + serialization) — a
      larger, riskier change deferred as a UX refinement.
- [ ] **WSL repos.** A Windows `gh` can't see a `\\wsl.localhost\…` checkout, so GitHub
      features degrade to "not a GitHub repo" there (same class of gap as the WSL2
      hook-loopback limitation). Would need routing `gh` through `wsl.exe`.
- [ ] **Eager per-worktree PR badges.** Sidebar PR badges are shown for *visited*
      worktrees (context cache), not eagerly for every worktree (that would poll a PR
      per worktree). A batched/GraphQL "my PRs for these branches" query could fill it.
- [ ] **Inline diff comments.** CI ships as an expandable section + a popover on the head
      commit (PR detail) and a per-row icon+popover in the PR list; **line-level review
      comments** on the per-file diff are still deferred.
- [ ] **List hovercards + label editing.** The issue/PR rows show a status icon, labels
      and counts, but not GitHub's **hover preview card** for a linked/cross-referenced
      item (would fetch the referenced issue/PR on hover). Also deferred: **editing labels**
      (add/remove) from the detail — needs a label list + `gh … edit --add/remove-label`.
- [ ] **P2/P3 niceties:** mark-files-as-viewed during review, `#`/`@` autocomplete +
      hover cards, a unified **notifications inbox**, **releases** (list/create), a
      write-only **Actions secrets/variables** setter, and native **conditional-request
      (ETag/304) polling** to make the status layer quota-cheaper (today it re-calls `gh`).
- [ ] **Cross-component (mobile):** surface PR/CI/issue status on the paired phone via
      new `shared` `github/*` JSON-RPC methods served by the embedded bridge (Phase 6).
- [ ] **Svelte component tests** for the GitHub UI (part of the standing component-test
      TODO below); the pure backend logic is unit-tested in `source/` (the neutral
      layer, both adapters and their fixture tests).

## Integrated developer browser ☐

**Goal:** a complete in-app developer browser to preview/debug the systems agents
build and open the links agents produce — **not** a general-purpose browser. Lives
as a surface of the right dock (`architecture/02a` §4.2b). Agent link interception
**on by default**; one central link-policy decision point with an always-working OS
fallback.

**Engine decision:** every page is a **child webview of the main window**
(`Window::add_child`, Tauri's multi-webview API behind the `unstable` feature), one
per workspace, placed over the panel slot; the toolbar lives in the panel's DOM.
Inside the window it moves, minimizes and changes desktop with the app and never
floats over other applications — the owned `WebviewWindow` it replaced did, on
every desktop. The first child-webview attempt froze Windows because the webview
was created from a **synchronous** command (it runs on the main thread, inside the
app webview's IPC callback, where WebView2 cannot finish creating a controller):
every command that creates or touches a page is `async`. A plain `<iframe>` stays
rejected (`X-Frame-Options`, no DevTools).

**Done (code-complete, validated by clippy/fmt/tests + svelte-check + a dev-build
run on macOS, including a real agent opening its page hidden in a background
worktree):** `BrowserSettings`/`BrowserLinkPolicy` + `browserPanelWidth` model +
Settings → Browser pane; the page host (`browser/host.rs`: `browser_open` /
`_navigate` / `_set_bounds` / `_set_visible` / `_back` / `_forward` / `_reload` /
`_stop` / `_zoom` / `_devtools` / `_refresh` / `_close` / `_sessions`, the
`browser:state` event, downloads to the Downloads folder, `target=_blank` in
place) + the URL gate (`browser/mod.rs`: http(s) only, never the app's own
origin) + the per-workspace store (`state/browser.svelte.ts`: one session per
workspace, `MAX_LIVE_PAGES` = 3 with LRU release, sleep releases the page) +
`BrowserPanel.svelte` (back/forward with history state, reload/stop, address bar
with lock + progress, zoom, open-external, DevTools, keyboard shortcuts, slot
measured on change) + the right-side panel + status-bar toggle;
`open_url`/`open_external` routing (shared `browser::route_url`) + the
`browser:open-url` listener (with the target workspace); **agent
auto-interception** (`UXNAN_BROWSER_*` env + `$BROWSER` shim
`src-tauri/crates/workspace-engine/hooks/uxnan-browser.{sh,cmd}`, which names its terminal, + the hook-server
`/browser` route, gated on `enabled && allow_agents`); **Ctrl/Cmd-clickable
terminal links** (`@xterm/addon-web-links`).

**Done — agents read and use the page (plans 018/019), validated end to end on
macOS by a real Claude Code agent over MCP:** the page script
(`browser/page.js`, injected before the page's code; one frozen entry point, no
general eval) and its channel (`browser/page.rs`, bounded JSON over the engine's
own evaluation); `browser/snapshot|screenshot|console|wait` (read) and
`browser/click|type|press|scroll` (ui) in the catalog, the CLI and MCP (a
screenshot is an MCP image block); references bound to one document; the risk
policy (`browser/policy.rs`) and the person's approval (`browser/approval.rs`,
the amber bar in `BrowserApprovalBar.svelte` — walked by the maintainer on a
dev build, 2026-09-23: bar, in-page highlight, **Allow** running the submit —,
the dock button's dot — the globe's, when walked —, 45 s wait); the
`agentExternalSites` setting; the `Refused` error code (`-32008`, exit 9); the
params validator now enforcing `enum` / `minimum` / `maximum` / `maxLength`; page
actions in the control audit log with typed text by length; a still image of the
page under dialogs.

- [ ] **Browser — validate the child-webview engine on Windows and Linux.** It
      builds and its suites are green on every CI leg (run 35927031616), but it
      was run on macOS only (dev build). Windows is the platform that froze the first
      attempt (see the engine decision): run `npm run test:e2e -- --spec browser`
      (the journey now opens, loads and closes a page) and walk the panel by hand —
      workspace switch, a dialog over the page, the window minimized/moved to
      another desktop. Linux (WebKitGTK child views) has never been seen at all.
      Record the result in `tests/platform-support.json` → `browser`.

**Done — browser-control MCP (backend, spec `02d` §1.6):** the browser is now
**discoverable** to agents as MCP tools, not just via the `/browser` curl. The
control surface (`control/`) serves a minimal Streamable-HTTP MCP endpoint at
`/mcp` whose tool list is the control catalog — the browser entries are
`browser_open/navigate/reload/back/forward/status` (same launch token);
`mcpinject.rs` registers that server **per launch, in the process uxnan spawns**,
and writes to **no config file the user keeps** — Claude via `--mcp-config
<app-data>/mcp/claude-<port>.json`, Codex via `-c mcp_servers.…` overrides,
OpenCode via `OPENCODE_CONFIG_CONTENT` merged over its own config; every form
names the `UXNAN_MCP_TOKEN` env var, so the token never lands in a file or an
argument. The frontend appends the flag-based ones at the single point where a
launch command is typed (`$lib/mcpLaunch` ← `terminal/instances.ts`), which covers
a fresh launch, a resumed session and a woken tab alike. `BrowserSettings.mcp*`
(enabled / `friction_free` / disabled-agents) + `mcp_info` command (endpoint,
token, per-agent launch args). **Frictionless** (`friction_free`): app-launched
agents skip the CLI folder-trust prompt — Codex via
`codex_trust::ensure_project_trust` seeding `[projects."<cwd>"].trust_level`, the
one thing here that still touches the user's own config. A startup
`sweep_legacy` removes the user-global entry older versions wrote into all seven
CLI configs. See `docs/browser.md` → *Agent browser MCP*.

**Trade accepted:** an agent **typed by hand** in a uxnan terminal no longer gets
the tools (OpenCode excepted — its registration is an env var, so it covers every
terminal uxnan spawns). Registering an agent *everywhere* requires a config file
that follows the user out of the app, which is exactly what caused the bug below.

**Why it changed (the bug it fixes):** the user-global entry outlived the app, so
agents launched **outside** uxnan discovered a server they could never reach and
said so — Codex aborts its whole MCP startup with *"Environment variable
UXNAN_MCP_TOKEN for MCP server 'uxnan-browser' is not set"*. The same shared entry
carried one window's port, so a **second** uxnan window silently broke the first
window's agents.

Spec synced: `architecture/02a` §4.2b documents the integrated browser, `02d` §1.6
the browser MCP; user guide in `docs/browser.md`.

### Still pending
- [ ] **Browser MCP — add more agents.** Only CLIs with a **verified per-launch**
      mechanism are auto-configured (Claude Code, Codex, OpenCode). Grok has no
      MCP-config flag (`grok -h`) and only a signed enterprise `GROK_MANAGED_CONFIG`;
      Qwen Code, Droid and MiMo Code are config-file-only integrations today. Adding
      one = prove a per-launch flag/env against the real CLI (a throwaway MCP server
      is enough), then a row in `mcpinject::AGENTS` + an arm in `launch_args` /
      `launch_env`. Never re-introduce writing into a config the user keeps: that is
      what made agents outside uxnan report a broken server. Recipe in
      `docs/browser.md` → *Adding another agent*.
## Control surface — MCP tools + `uxnan-cli` ☐

**Goal:** let the agents Uxnan launches, a person at a shell and scripts
**operate the app** through one allowlisted, versioned catalog — never a shell,
never raw PTY bytes, never destructive git/filesystem. Spec: `architecture/02d`
§1.6; guide: `docs/control-api.md`.

**Done (groups `read`, `ui`, `create` and `converse`, and the surface itself):** the workspace crate
`uxnan-control-protocol` (catalog, JSON-RPC envelope + error codes, discovery
record, selectors, data-dir rules); the app's **one local server**
(`control/server.rs`: `/hook`, `/browser`, `/mcp`, `/control/v1/rpc`, two gates,
two tokens) — it replaced the server half of `hooks.rs` and the whole of
`mcp.rs`, which is now the MCP adapter over the catalog (`control/mcp.rs`);
the dispatcher (catalog → group switch → argument validation → service); the
services (`status`, `project/*`, `worktree/*`, `terminal/*`, `agent/list`,
`run/*`, `app/focus`, `file/open|diff`, `browser/*`, `orchestration/report*`),
with the sidebar's `worktree_list` command delegating to the same service; the
window bridge (`control:request` → `control_respond`) for tabs, files and runs;
the discovery file `control.json` (0600, pid + start time, removed on exit) and
`settings.control.disabledGroups`; the console client `uxnan-cli` (`crates/
uxnan-cli`: every `read`/`ui` entry, `rpc`, `skills get control [--full]`,
`--json`, exit codes) with a hand-rolled loopback HTTP client. The `create`
group: `worktree/create` (the dialog's creation core moved into the service,
adoption by the window over the bridge, agent launch + queued first message),
`terminal/create`, `run/start`, `automation/run` (+ `automation/list`), with
receipts, idempotency by key (`control/receipts.rs`) and the audit log
(`control/audit.rs`); `uxnan-cli worktree create` / `terminal create` /
`run start` / `automation ls|run`, `--prompt-file`, `--idempotency-key`. The
`converse` group: `agent/send` (paste-and-submit through the backpressure
queue, or forced), `agent/wait` on the hook-reported state over a new
`AppState.agent_changes` notifier, `terminal/read` from the window's terminal
buffer with secret redaction (`control/redact.rs`) and a per-project opt-out;
`uxnan-cli agent send|wait`, `terminal read`. **The reference:** every
catalog entry carries a result schema and an example request; `uxnan-cli
skills get control --full` generates the whole API reference (per entry: CLI
form, MCP tool, params, result fields, request, errors; plus the wire contract
for a script — discovery file, envelope, HTTP statuses, error codes) and the
committed `docs/control-api-reference.md` is that output, guarded by a test;
MCP `tools/list` advertises the same result schema as `outputSchema`. **No
settings pane, by design** — the two knobs (`settings.control.disabledGroups`,
`terminalReadDisabledProjects`) are honoured from `state.json` and documented
in `docs/control-api.md` → *Settings*. **The launch token's scope is
enforced** (`control/resolve.rs` → `Scope`, from the caller's own PTY folder):
a launched agent sees and names only its terminal's project, anything else is
`-32003`; every launch config sends the terminal's id with each MCP call
(`x-uxnan-agent-id`, expanded from `UXNAN_AGENT_ID` per CLI), so `current`
works from an agent's tool calls — verified live with Claude Code and Codex.
The agent-tools switch (Settings → Browser → *Agent tools (MCP)*) stands on
its own, no longer under the browser's master switch. A first message queued
at launch is delivered only once the agent's terminal has drawn and settled
(`readyToReceive`), and a wait right after `terminal/create` reads a tab
whose PTY is not up yet as *not reported*, not `exit`. **Group `orchestrate`
v2 — a run driven by a coordinator agent** (no second engine: a driven run is
a run, tasks are steps, a worker's question is a gate): `run/create|finish`,
`task/create|list|update`, `worker/start` (worktree — own, new on a new
branch, or given — + terminal + agent + preamble naming task and dispatch),
`inbox/check` (durable FIFO with ack; `--wait` on the change notifier),
`question/ask|answer`; `reportResult` takes `taskId`/`dispatchId`/`outcome`
and the active dispatch holds the completion authority (a stale report is
refused); a 60 s report grace before the idle signal closes a worker's task.
`uxnan-cli run create|finish`, `task create|ls|update`, `worker start`,
`inbox check`, `ask`, `answer`. Verified live: a Claude Code coordinator
driving a Claude Code worker in a new worktree through the MCP tools alone;
a worker's question answered by the coordinator. **Hardened:** `control.json`
is owner-only on Windows too (`uxnan_control_protocol::private`, one module
for the writer and the CLI's check); every launch (`terminal/create` /
`worktree/create` with `agent`, `worker/start`) is budgeted by the resource
policy's orchestration concurrency (`launch/admit` over the bridge; `-32005`
*busy* with `live`/`cap` before anything is created); **a worker is
unattended by design**: every agent launch carries the shared access mode
(`BridgeSettings.accessMode`, Settings → Agents → *Access for new agents*) as
the CLI's own flag (`src/lib/agentAccess.ts`: `claude`, `codex`, `grok`, `agy`,
`opencode`, `zero`, `pi` per mode, plus the approve-for-me tier of `qwen`,
`ante`, `kimi`, `devin`, `goose` by env and the edits-only `command-code`,
`vibe`, `omp`, `autohand`), and `worker/start` never starts one in a mode that
waits for a person unless the caller says `unattended: false` (`--attended`); receipt
`applied` / `partial` / `configured` / `unsupported`; `terminal/create` and
`worktree/create` with an agent stay opt-in — verified live (before the
default) with an unattended Codex worker that ran the MCP tools and reported
with no prompt, once its hook trust was seeded under the right key
(`codex_trust`, group index read back from `hooks.json`) and the multi-line
preamble submitted (400 ms post-paste Enter). A coordinator collects the
workers it started with `terminal/close` (a tab the surface opened, once its
agent is done, or any exited one; a person's live tab and a working agent are
refused). 50 app tests (15 end to end over a real socket with Tauri's mock
app, one creating a worktree on a real repository, one waiting on a real
PTY), 18 protocol, 14 CLI, 27 window-bridge Vitest plus the access table
(`agentAccess.test.ts`) and what each agent row says it carries. **In the console**, a driven run's
detail opens with who drives it (agent + tab, reveal button; "from a shell"
for `uxnan-cli`; outcome + summary once finished) and its inbox — the
unacknowledged messages, by kind, step, dispatch and text — and its card in
the list says `driven · N in inbox` (`RunInbox.svelte`, 4 component tests).
**Group `orchestrate` v3 — the coordinator is told, not polled:** one note per
batch of unread inbox messages (`pendingWake` / `wakeNote`, `run.ts`), typed at
a terminal coordinator's prompt only while its hooks say `done`, its screen has
settled, nobody typed there for 10 s and nothing is queued; sent as a chat
message to a chat coordinator (bound at `run/create` to the one conversation in
the caller's folder with a turn running); `run/create` answers `notify`;
`worker_stuck` for a worker `waiting` 1 min or quiet 10 min, once per dispatch
and reason, and a `waiting` worker is no longer completed by the grace;
`settings.control.closeFinishedWorkers` (Settings switch, off by default)
closes a finished worker's terminal a minute later. Measured live with
stand-in agents: note at the prompt 103–133 ms after the report (median 115,
n = 8) versus 240 calls/hour for a polling coordinator. **Read group — CI:**
`source/show`, `change/list|checks|threads` over the neutral source layer,
redacted and bounded, live-checked against GitHub. **Outside agents:**
`uxnan-cli mcp` (stdio, re-discovers the app per call; one MCP message layer
shared with the app in `uxnan_control_protocol::mcp`), the per-agent setup
lines in Settings (the window no longer receives the token), and
`uxnan-cli skills install` (a thin `uxnan-control` stub per installed agent).

### Still pending
- [ ] **Coordinator notes with every real agent, on every surface.** The note was
      verified live with stand-in agents that report through `/hook`, and by
      tests for both channels; not yet with each wired CLI as the coordinator —
      the paste lands in Claude Code, Codex, OpenCode, Pi, Antigravity, Grok and
      Zero TUIs the way `agent/send` does, but whether each one's `done` arrives
      promptly enough (and Zero, which has no hooks, is never typed into — it can
      only coordinate with `inbox check --wait`) needs a run per agent. The chat
      channel (`turn/send` to the coordinator's thread) has no live run yet: it
      needs a bridge-run coordinator calling `run/create`. **Where:**
      `state/orchestrationRun.svelte.ts` → `wakeCoordinator`. Unblocked; a
      cheap real turn per agent in a scratch project.
- [ ] **`skills install` — live listing for Antigravity, Grok and OpenCode.** The
      stub was listed live by Claude Code, Codex, Pi and Zero from a scratch
      `HOME`; Antigravity needs a sign-in there, Grok an ACP session and OpenCode
      2 its managed service (one already runs for the person), so their folders
      (`~/.gemini/config/skills`, `~/.grok/skills`, `~/.config/opencode/skills`)
      come from their own documentation and the bridge's command scan, not from a
      listing. Same for OpenCode 2's `mcp list` health check of `uxnan-cli mcp`.
      **Where:** `crates/uxnan-cli/src/skills.rs` (`AGENTS`). Needs a signed-in
      disposable profile per CLI.
- [ ] **The published `uxnan-control` skill as a stub.** `skills install` writes
      the stub the published skill can become (see `docs/control-api.md` → *For
      the agent*); the skills repository still carries the regenerated catalog.
      A maintainer decision, in that repository.
- [ ] **The Windows shim on uninstall.** The app keeps a copy of `uxnan-cli`
      in `%LOCALAPPDATA%\uxnan\bin` and adds that folder to the user `PATH`
      once (`control::cli`); the NSIS/MSI uninstallers do not remove either.
      Add an uninstall hook (NSIS `uninstaller` hooks / a WiX `RemoveFolder` +
      environment component) and verify the PATH edit and its broadcast on the
      platform matrix (005) — this code was written on macOS and only compiled
      on the Windows CI leg.
- [ ] **Windows ACL of `control.json` — run it on real Windows.** The app now
      writes the file with an explicit owner-only DACL and `uxnan-cli` refuses
      one whose access list grants anyone else (`uxnan_control_protocol::private`,
      Win32 `SetEntriesInAclW` / `SetNamedSecurityInfoW` /
      `GetExplicitEntriesFromAclW`). Written on macOS and compiled by the Windows
      CI leg only: confirm on the platform matrix (005) that `icacls` shows the
      single entry, that another local user cannot read the file, and that the
      CLI's refusal fires on a file re-shared by hand.
## Phase 6 — Bridge integration (embedded bridge / mobile pairing) ☐

**Goal:** let the desktop act as the mobile bridge (single-install). The standalone
bridge (`../bridge/`) is already implemented and is the contract reference
(`architecture/02e-bridge-integration.md`); this phase embeds it.

**Done so far (see `## Status`):** the desktop is a
**client** of an installed bridge over its loopback local control channel
(`src-tauri/src/bridgeclient/`, modes off / attach / managed, `02e` §3.5), and
**chat tabs** drive the bridge's conversations next to the phone
(`docs/chat.md`). What remains is below.

### Chat tabs — the bounded history contract (plans/046 phase 3) ☐
- [ ] **Validate against a real bridge serving summarized pages.** The chat
      tab reads the bounded history (`work` runs, step previews placed by
      `index`, thoughts built in place by `appendThinkingSegment`, `turn/steps` /
      `turn/step` on demand, pages
      that start at `offset`, `ResponseTooLarge` shown as the chat's error —
      `docs/chat.md` → *A long conversation's work*) and `chat/read` lists a
      turn's newest steps through `turn/steps`, all tested against stand-ins
      shaped by `shared/src/models/history.ts`, and drawn in a browser preview
      for review. Still owed: a supervised run against a scratch bridge of this
      branch (a long real conversation, a turn joined mid-way, `uxnan-cli chat
      read`), and the maintainer's visual review (AGENTS.md → *UI changes*).
- [ ] **Regenerate the `uxnan-control` skill** (repo `luisgamas/skills`): the
      `chat/read` entry's `steps` description changed (`docs/control-api.md` →
      *For the agent*); `references/catalog.md` is regenerated from
      `uxnan-cli skills get control --full`, never hand-edited.

### Conversations tab and continuing with another agent (2026-10-29)
- [ ] **Pending the maintainer's visual review** (AGENTS.md → *UI changes*): the
      composer-anchored new-chat screen (three recent + one *agent sessions* line)
      and the Conversations tab's *Agent sessions* view, rendered in a browser
      preview (1280→380 px, EN/ES, light/dark; heavy fixture of 30 conversations
      and 15 sessions, few and empty) against seeded state, never in the packaged
      app.
- [ ] **Pending the maintainer's visual review** (AGENTS.md → *UI changes*): the
      Conversations tab, the shorter new-chat screen, the *Continue with another
      agent* dialog, *Session info* and the transfer banner were rendered in a
      browser preview (1280→420 px, EN/ES) against a fake bridge, never in the
      packaged app. Iterate from that review.
- [ ] **`uxnan-cli chat fork|forward|search` and `chat start --continue-from`
      not yet run against a running app** — covered by Rust unit tests of the
      entries and the CLI; the bridge methods they call were run live.
- [ ] **"Started in a terminal" is not a filter yet.** `Thread.origin` knows
      `phone | desktop`; a conversation picked up from a terminal session is
      not marked as such. Needs an origin kind from the bridge (`thread/start`
      with `agentSessionId`) and both apps — `src/lib/bridge/conversationsView.ts`.

### Chat composer — attachment chips in the text (plan 047)
- [ ] **Verify the chip editor on WebKitGTK (Linux), and in the packaged
      macOS app.** `InputGroup.ChipEditor`
      (`src/lib/components/ui/input-group/input-group-chip-editor.svelte`) is
      a `contenteditable` field. Checked in jsdom (Vitest), in a real Chromium
      (WebView2's engine) and — since the WKWebView fixes (chips re-marked
      atomic, caret kept out of chips, ← / → stepping over one, AppKit arrow
      characters, the selectable stops that keep typing fast) — in a real
      WKWebView driven with real `NSEvent`s and `insertText:` (typing, arrows,
      Shift+Enter, chips inserted mid-line and at a line start, a busy window).
      Still owed: the same checks on Linux's WebKitGTK, and a real paste/drop
      in `npm run tauri dev` on macOS (the clipboard path the harness could not
      drive). Fix in the editor (one layer) what differs. Unblocked by: a Linux
      WebKitGTK run and a maintainer session on macOS.

### Chat tabs — parity with the phone's conversation screen
- [ ] **Pending the maintainer's visual review** (AGENTS.md → *UI changes*): the
      chat tab, the new-chat setup and Settings → Bridge & mobile were built and
      exercised against a real bridge in a browser harness, never on the
      maintainer's screen. Iterate on sizes/spacing/copy from that review.
- [ ] **Not yet validated in the packaged app with a real agent + a paired
      phone.** The Rust client is tested against the real built bridge and the
      UI against a real bridge (echo agent); the full loop — `npm run tauri dev`,
      a real CLI (Claude Code is the recommended pilot) and
      the phone on the same thread — still needs a supervised run.

### Find, jump to bottom and send-to-chat (terminal + chat, 2026-12)
- [ ] **Pending the maintainer's visual review** (AGENTS.md → *UI changes*): the
      terminal find bar, the jump-to-bottom button, *Find…* / *Send selection
      to chat* in the terminal menu, and the chat find bar were checked in a
      browser harness at 1280 px and 760–300 px, not on the maintainer's screen.
- [ ] **Find in a chat covers only the loaded turns.** `chatFind.ts` searches
      what the timeline holds; history the bridge has not sent yet is not
      searched (the person loads it with *Load earlier messages*). The real fix
      is a thread filter on the bridge's `thread/search` that returns the turn
      ids of older matches, so the bar can page them in
      (`bridge/src/conversation/thread-search.ts`; FOR-DEV marker in
      `src/lib/components/chat/chatFind.ts`). Unblocked by: that bridge change
      (another workstream), then `shared/` + the phone.
- [ ] **A match inside a folded long message is clipped.** A user bubble past
      ten lines is folded (`ChatUserText`); a match below the fold is counted
      and marked but stays under the fade until *Show more*. Unfold the bubble
      when the current match is inside it.

### Turn changes, review notes and the usage-limit card (2026-12)
- [ ] **Pending the maintainer's visual review** (AGENTS.md → *UI changes*): the
      turn changes card (Review / Undo and its confirmation), the turn diff
      dialog, the review-note gutter and editor in the diff view, the notes
      strip above the composer and the usage-limit card were checked in a
      browser harness at 1280 px and 760–320 px, not on the maintainer's
      screen.
- [ ] **Review notes: persistence and anchors** (plan 017, later phases). A
      note lives in memory until it is sent; it is not kept across a restart,
      re-anchored when the file changes (exact selection + context, else
      *outdated*), tracked as delivered / resolved, or sent to a terminal
      agent (`agent/send`). Notes are written only in the unified view, and
      not on a pull request's diff (another workstream's panel). Site:
      `FOR-DEV:` in `src/lib/state/reviewNotes.svelte.ts`. Unblocked by: the
      anchor model and sidecar store plan 017 describes.

### Remote access (the user's own relay)
- [ ] **Visual approval and a live run of Settings → Bridge & mobile → Remote
      access.** Built: the section (`RelaySettings.svelte`), the setup dialog
      (`RelaySetupDialog.svelte`), the shared token field
      (`RelayTokenField.svelte`) and the one replica of the relay
      (`$lib/bridge/relay.svelte.ts`, fed by `relay/status` on every connect and
      `stream/relay/updated`), with component and store tests. Still owed: the
      maintainer's visual review of the proposal (screenshots rendered from the
      frontend only), and a run in `npm run tauri dev` against a bridge that
      ships `relay/*` — a real deploy into a Cloudflare account, update,
      new address and remove (with and without a remembered token) — then a
      phone reaching this computer through it from another network.
- [ ] **Visual approval and a live run of the status-bar relay indicator and
      the per-phone route labels.** Built: `RelayStatusButton.svelte` (hidden
      until a relay is set up; state — connected split into a quiet *standing
      by* and a lit, counted *in use* — `lastError`, address, phones on the
      relay, version and the way to Remote access) and `ConnectionRouteLabel.svelte`
      (*LAN* / *Tailscale* / *Relay* from presence `route`, in Settings →
      Phones and the Bridge window), with component tests; screenshots rendered
      from the frontend only. Still owed: the maintainer's review, then a run
      in `npm run tauri dev` with one phone on the LAN and one through the
      relay, checking each label and the indicator follow a phone switching
      networks.

### Shared links (2026-12)

- [ ] FOR-DEV: **Visual review and a live run.** The Share popover on chat views
      and HTML/Markdown file tabs (`SharePopover.svelte`), Export as HTML file,
      and Settings → Shared links (`ShareSettings.svelte`) are component-tested
      only; they need the maintainer's visual review (light/dark, 300–1280 px
      panes) and a run against a bridge whose relay serves shared links (the
      deployed-Worker check itself is done: `relay/FOR-DEV.md` → *Shared links*).
- [ ] FOR-DEV: **No `uxnan-cli share …`, by design for now.** `uxnan-cli` talks
      to the desktop app; the owner of shared links is the bridge, whose CLI
      has `uxnan-bridge share …`. If agents in desktop terminals should publish
      too, the route is a control-catalog entry that forwards to the bridge's
      `share/create` behind the same `agentSharing` switch — and the published
      `uxnan-control` skill must be regenerated with it. Maintainer decision.

### Terminal-launched sessions
- [ ] **A live view of a terminal's session on the phone while it runs.** The
      hand-off is built (holds, Continue as chat, Continue here, Open in
      terminal); what a terminal does shows in the chat once its turns complete
      (native-history convergence). Following it turn by turn from the phone
      needs a watch of the transcript (`agent/watchSession`), measured per CLI
      for how soon each one writes. Where: the bridge's catalog handler +
      `session-history.ts`.
- [ ] **A supervised click-through of the hand-off with a paired phone.**
      Verified live with the branch bridge as the service and `tauri dev`: a
      real Claude Code in a desktop terminal holds its session, a turn on it is
      refused (`-32010`), a second client asking for it gets `released` (the
      agent closed, the shell kept), and the chat continues it with its history
      — the agent recalls what it was told in the terminal. Still to click
      through by hand: *Continue as chat* on the tab, *Open in terminal* on the
      chat, and *Continue here* on a real phone.


### The bridge Uxnan carries (bundled runtime) ☐

Built and verified on macOS arm64: the runtime assembled by
`scripts/build-bridge-runtime.mjs`, copied and hash-verified by
`bridgeclient/runtime.rs` (also live, from the real 128 MiB tree), and a bridge
started from that copy in a scratch `HOME` answering `bridge/status` over the
local channel with `install: bundled`. What has not run yet:

- [ ] **A live first launch, switch and removal as a real service** — on
      macOS, Windows (Task Scheduler and the Startup-folder fallback) and Linux
      (systemd `--user`): install-and-register on a clean machine, an app update
      switching the bundled bridge with a phone connected, a forced failure
      rolling back, **Remove the bridge**. Every step runs the bridge's own CLI
      and is unit-tested, but registering a service touches the machine's one
      bridge, so it needs a clean machine or VM (the CI installer job opens the
      app on a fresh Windows runner, which exercises the first launch there).
      Marked at `BridgeClient::install_bundled` (`FOR-DEV:`).
- [ ] **arm64 Linux and Windows installers.** The runtime script knows both
      triples (pinned Node hashes included); the release matrix builds neither
      installer yet.
- [ ] **Visual review of the welcome tour v3** and the new Bridge & mobile rows
      by the maintainer (AGENTS.md → *UI changes*); screenshots are in the
      change's report.

## Remote hosts over SSH ☐

**Goal:** connect to a remote machine over SSH and run agents *there* — the UI
stays local, the work happens on the host with its CLIs and its credentials.

**Landed — phases 0, 1, 3 (files, git and search; a remote project still exposes one root, no worktrees) and 4.** Execution-target identity (every repo/worktree
carries a `target`, workspaces key on `(target, path)`, schema v2, and
`target::check` refuses a mutation aimed at another machine); the user's own SSH
configuration read through `ssh -G`; host-key verification with its four
verdicts and TOFU — read from every `known_hosts` file the configuration names,
under `HostKeyAlias`, with `StrictHostKeyChecking`, an anti-downgrade key order
and a guided replacement of a rotated key; the route resolved at every connect,
through bastions (`ProxyJump`, in process) or a `ProxyCommand`; authentication
in the order that interrupts least (agent keys the config names → unlocked key
files → other agent keys unless `IdentitiesOnly` → a passphrase prompt), with
`IdentityAgent`, certificates, `ForwardAgent`, keyboard-interactive second
factors and partial success, and what the person typed held in memory for the
app's session (`ssh/dial.rs`, `ssh/auth.rs`, `ssh/secrets.rs`); one connection
with N channels and a generation each; the host inventory; a remote terminal;
browsing a host's folders and registering one as a project; **using** that
project (its workspace keys on the machine, its terminals open there in its
folder, and the panels that read this machine stand down and say so); and the
launcher filtered by what the host reported.

**The rule this phase paid for:** nothing may assume the host's environment. The
shell a host starts is *asked* (`ssh/shellkind.rs`) and everything typed into it
— a terminal's `cd`, an agent's quoted command line — follows that answer; an
unrecognisable answer types nothing rather than guessing. Assuming cmd killed
every project terminal on a PowerShell host, twice.

Specs: `architecture/02a` §2.9 and `architecture/02g-remote-hosts.md`;
user-facing `docs/remote-hosts.md`.

**On the control surface (2026-09-23):** `host/list`, `host/show` and
`host/connect` describe and open these sessions without the interface
(`docs/control-api.md` → *Hosts*), but they are **the person's surface today**:
a terminal on a host is a remote PTY with none of the `UXNAN_*` launch
variables, so an agent running *there* cannot call the API at all, and a local
terminal's project is local, so its scope names no host. The scope rule is
already written for the day phase 2 below lands — nothing to relax then.

### Backend (Rust)
- [ ] **The host engine: terminals done, the rest owed.** A host's terminals
      live in `uxnan-host` when the app has a build for that platform: uploaded
      over SFTP into `~/.uxnan/host/versions/<version>/`, they outlive a dropped
      connection and an app restart (found again by the tab's `sid`), with one
      SSH channel for all of them (`ssh/engine.rs`, `ssh/terminals.rs`; proven
      against a real Linux host). Owed, in order:
      1. **The first release run of the host engines.** Every installer now
         bundles all six (`scripts/build-host-engine.mjs`, `docs/build.md` →
         *The host engines*); the `host-engine` job in `release-desktop.yml`
         that builds them has never run on GitHub yet. Verify the six land in
         each installer of the next release.
      2. **Windows hosts beyond the one proven.** The engine runs on a Windows
         host (named pipe, out of the session's job — CI's `windows-ssh-host`
         against an `sshd` that starts `cmd`, and a second leg whose
         `DefaultShell` is Windows PowerShell — which found that the engine's
         terminals opened in `cmd` regardless; they now open in
         `DefaultShell`, `uxnan-host` → `login_shell`). Not yet run: the
         ARM64 build on an ARM64 machine, and a
         Win32-OpenSSH whose job refuses breakaway (the daemon then ends with
         the session; the log says so). `ssh/pty.rs` **stays**, decided
         2026-10-03: it is the terminal for a host the engine cannot run on
         (no build, `noexec` home) — a fallback, never a parallel path.
      3. **A host's automations while this app is closed.** A host's
         automation runs through the window that holds the connection: the
         OS-scheduled runner hands the run over (`automations/handoff.rs`),
         and with the app closed or the host not connected the run is
         recorded as unavailable, saying why (`02f` → *On a host*). Running it
         with this machine off needs something **on the host** that keeps
         time — its engine scheduling the run, or the host's own bridge —
         which is a decision for the maintainer, not a fix. `FOR-DEV:` marker
         in `automations/handoff.rs`.

- [ ] **Transport gate — do this before any UI.** Five things to prove; failing
      any of them is a stop-and-rethink, not a workaround.
      1. *Builds and packages on all three platforms, with no extra toolchain for
         the user.* **Measured on Windows: yes** — `russh` 0.62.6 compiles clean
         in ~2m20s and needs no new build tooling (its crypto backend
         `aws-lc-rs` is already in the tree via `rustls`/`reqwest`). **Attached
         decision:** it needs rustc 1.85 while `src-tauri/Cargo.toml` declares
         `rust-version = "1.77.2"` — without raising that, cargo silently
         resolves to russh 0.54.6, eight releases behind. CI builds on `stable`
         and there is no MSRV job, so the bump is one line; but a declared MSRV
         is a public compatibility claim, so it is the maintainer's call.
         macOS/Linux still unverified.
      2. ~~One connection sustains ≥8 concurrent channels.~~ **Proven** against
         a real remote Windows host over a private tailnet: password
         authentication succeeded and eight `exec` calls ran on the one
         connection, each with the right output and a zero exit code, with no
         second handshake and no second login
         (`ssh/auth.rs` → `one_connection_carries_many_channels`, driven by
         `UXNAN_SSH_TEST_{HOST,USER,PASSWORD}` from the operator's own shell so
         the password never leaves their process).
         **Measured, and the answer changes the design:** `one channel: 2109 ms
         | 8 concurrent: 3170 ms | ratio 1.5x`. Concurrency is fine — eight cost
         1.5x one, not 8x. What is expensive is a single `exec`: 2.1 s for an
         `echo`, because that host's sshd starts PowerShell and loads the user
         profile for every command. So batching is a requirement, not a
         preference: the inventory is one command with delimited output, and the
         doctor should report this per-host cost since it has a user-side fix
         (`DefaultShell` = cmd, or a fast path in their profile). See
         `architecture/02g` §5.3.
      3. ~~Authentication through the Windows agent named pipe.~~ **Proven end
         to end**: the named pipe is spoken to, an identity it holds is offered,
         the server accepts it, and a command then runs on that authenticated
         session. The live test uses `USERNAME` (overridable with
         `UXNAN_SSH_TEST_USER`) so it works on any machine whose sshd authorizes
         a key that machine's agent holds, and degrades to "agent consulted, no
         key authorized" rather than failing where none is.
      4. ~~`known_hosts` verification, including the *changed fingerprint*
         case.~~ **Proven live**, first against the sshd on this machine and
         then against a *real remote host over a private tailnet*: unknown host
         refused with a usable fingerprint, the recorded key verifying on the
         next connect, and a mismatching key reported as *changed* with both
         fingerprints. Both fingerprints our code computed match
         `ssh-keygen -lf` byte for byte. Point any host at it with
         `UXNAN_SSH_TEST_HOST=<host[:port]>`.
      5. Idle cost of an open connection, measured with `npm run bench`.
**Landed from phase 3:** a host's files — listing (git-ignored entries marked),
opening, **saving** (atomic, keeping the file's mode, fenced) and **previewing**
an image or PDF — served by its engine with the app's own file code, on one set
of `fs_*` commands that name the machine (`02g` §5.10); the folder
picker moved off the host's shell onto SFTP (336 ms → 6.6 ms on loopback, and it
was paying for two failed shell starts per click on a Windows host); the branch
and change count read by running git *on* the host; **Changes and History on a
host** — the changed-file list, per-file and per-hunk diffs, staging, discard,
commit, log and fetch/push/pull, with the patch and the commit message travelling
over SFTP because `exec` has no stdin, every mutation fenced, and the whole review
answered in one command (`02g` §5.10c); **creating, renaming, duplicating and
deleting in a host's tree**, by the engine and fenced, with deletion permanent
because a host has no trash and the dialog saying so (`02g` §5.10d); **searching a
host's project** by name and by content, walked there by the engine with the
same `.gitignore` rules as here (`02g` §5.10e); **a reconnect ladder** with typed
reachability failures, for the hosts that can come back without asking anything
(`02g` §5.12); **the host's inventory in Settings** — its agents with the
versions that machine reported, and the one absence that changes what uxnan can
do there, git (`02g` §5.13); **a dropped session announcing
itself** instead of waiting to be asked (`02g` §5.10f); **a channel budget** that
learns each host's own limit instead of assuming one (`02g` §5.10g); **image
diffs and the AI commit draft** — the last two panel pieces, with the image bytes
travelling as bytes and the draft written by the host's own agent in the
worktree, or here on the diff read there when the host lacks it (`02g`
§5.10h); a keepalive so a quiet host is not reaped
and a dead one is noticed in ~2 min; and silent, known-key hosts reconnecting at
startup. The host-side helper is **decided against** — the
reasoning, with the measurements that removed its justification, is in
`architecture/02g-remote-hosts.md` §5.11.

**Landed — plan phase F8 (a host's own bridge, and headless work there).** A
host's own bridge, installed and kept running by its engine, with secrets that
survive a reboot (sealed under a key this app keeps in the OS keychain), its
page, the relay (`relay/admitHost`), pairing a phone, chats for host projects,
the terminal → chat hand-off with a real Claude Code, and this app's tools for
that bridge's agents (`02g` §5.18). **Headless work runs on the host by its
engine** (protocol 16 — `AgentRun`, `AgentCancel`, `Precondition`): an
orchestration's headless steps and coordinator tasks, the AI commit draft, a
conversation's generated name, and automations — their gate, their per-run
worktree and every step — with the same `agentrun` and `precondition` code that
runs them here (`02g` §5.19). Proven live on a real Linux host with its own
Claude Code (`a_headless_run_and_a_gate_happen_on_the_host`).

**Landed — plan phase F9 (the system `ssh` as a carrier).** A host whose
configuration needs what only OpenSSH can do (Kerberos, a FIDO2 key, a
smartcard, host-based authentication, `ProxyUseFdpass`, a `KnownHostsCommand`) —
or one pinned to it on its page — is carried by this machine's own `ssh`: one
shared login on macOS/Linux, a login per channel on Windows, never a prompt, every
channel the app uses (`02g` §5.20). Proven live on a real Linux host both ways.

**Landed — phase 4 (ports).** A host's ports are known two ways, on purpose:
what a terminal **announces** is read from the output on its way to the screen
(free, nothing installed, any shell — and escape sequences are stripped first,
because Vite prints its port in bold and a raw scan finds nothing), and
**asking** the host is a button, since a command there costs a shell start.
"Open" carries the port to `127.0.0.1` over the existing connection and previews
it through `openUrl`. The tunnel is loopback-only, keeps the same port number
when it is free and says which it used when not, and closing it aborts the task
that owns the listener — the OS accepts backlogged connections while the socket
exists, so "closed" has to mean the socket is gone (`02g` §5.14).

- [ ] **A host that is not Linux or Windows has still never been driven.** The
      remote stack now runs against a real Linux `sshd` in CI
      (`npm run test:ssh:linux`, `docs/testing.md`), and Windows is what it is
      developed against. **macOS** takes the same POSIX path Linux does, so it
      *should* work — nobody has run it. A second container cannot answer this
      one; it needs a real machine or a hosted runner.
- [ ] **A Windows machine as the *remote* end is only half-covered.** The
      generated PowerShell is executed against a local `pwsh` (the preflight
      test), which proves the script is valid but not that an `sshd` hands it
      through intact. Windows containers on a Linux runner cannot do this; a
      `windows-latest` runner with OpenSSH Server enabled could.
- [ ] **The in-process SSH server covers the transport, not yet the channels.**
      `ssh/testserver.rs` runs on every `cargo test` and proves authentication,
      bastions, agent forwarding and the host-key decisions
      (`ssh/transport_tests.rs`, `docs/testing.md`). Still covered only by the
      live suite, or not at all: SFTP behaviour, a channel that dies
      mid-request, and a server that answers slowly. Extend the server with an
      SFTP subsystem and a fault switch (`ssh/testserver.rs`); nothing blocks it.
- [ ] **Orphans on the far side.** Closing a remote terminal ends its channel;
      anything the shell left detached keeps running on that host, and nothing
      here can see it — the resource monitor walks *local* processes. Raised by
      the user after a disconnect ("did it close, or is it still running in the
      background?"), which is the honest question: today the app cannot answer
      it. Options, none chosen yet: ask the host for its own process list on
      demand (an `exec`, so it costs a round trip), or narrow it to processes
      whose parent was a terminal we opened. Whatever it becomes, it belongs
      beside the existing orphan sweep rather than as a second popup — the user
      should not have to learn two places to ask "what is still running".

### Frontend (Svelte)
- [ ] **What a remote project still cannot do.** Files, Changes and History all
      work on a host now, and so do the tree's own actions — create, rename,
      duplicate, delete — searching it, image diffs, the AI commit draft and the
      image/PDF preview, all served by the host engine (`src/lib/fsRouter.ts`,
      `src/lib/gitRouter.ts`), and the folder is **watched there** so the
      panels refresh by themselves (`02g` §5.10, §5.16). What is left is
      **GitHub**, which reads this machine's repository and its `gh` sign-in.
      Spec: `02g` §5.10–§5.11, §5.16.

      **The lesson this item keeps earning:** a call that does not *look* like a
      file read is where the routing gets forgotten. The preview pane asked this
      machine for every image it drew, months after every other read had been
      routed, because it returns a `data:` URL rather than text. Anything new
      that touches a path belongs behind `fsRouter` / `gitRouter` on the day it
      is written.
- [ ] **Launching a dev build must not resume the everyday session's agents.**
      Half-fixed: a debug build now has its own profile, so it restores its own
      tabs rather than the installed app's — which is what made a second agent
      attach to a conversation already in progress. What is *not* settled is the
      general case: two uxnan windows (or a wake, or a restore) can each
      relaunch a tab holding the same agent session id, and nothing stops the
      second one. Decide whether a live session id may be claimed twice at all,
      or whether a restored tab must ask first. Until then, treat "open the same
      workspace in two windows" as unsupported rather than as working.
- [ ] **Ports — what phase 4 deliberately left out.** A forwarded port shows its
      number and how many connections it has carried, and nothing else: no
      process name (the engine's listing could carry the owning process, but
      only the account's own processes are visible to it), no reverse forward (a port *here*
      published *there* — `russh` has `tcpip_forward`, nobody has asked for it),
      and no memory across restarts (a tunnel dies with the app, which matches
      what the connection does). Ports are only scanned on hosts; a local dev
      server needs no tunnel, so announcing it would be noise.
- [ ] **The host check does not measure the per-command cost** (`02g` §5.3).
      `ssh/doctor.rs` → `HostDoctor` reports the first hop's TCP time and the
      engine's round trip, not what one `exec` costs on that host (2.1 s on a
      Windows host whose sshd loads a PowerShell profile) — the number that has
      a fix on the user's side. Deferred because measuring it costs exactly
      that `exec`, and with the engine running repeated work no longer pays it;
      it matters for a host the engine cannot run on. Add it as an opt-in step
      of the page when one is needed.

### Deferred deliberately
- [ ] **Fencing covers `worktree_create` / `worktree_remove` only.** Those are the
      path-bound writes worth running on the wrong machine. Every other mutator
      (fs writes/deletes, git mutations, `pty_close`) adopts
      `repo_path_for_mutation` as its remote counterpart lands: a target check is
      meaningless until there is a second target for it to be wrong about.
- [ ] **WSL is still detected by sniffing UNC paths** (`wsl.rs`, `git.rs`) instead
      of being a `wsl:<distro>` target. The id is reserved and `TargetId::parse`
      rejects it on purpose; promoting it is its own refactor.
- [ ] Remote resource snapshots (CPU/memory of a host's agents). Session
      survival across an app restart landed with the host engine (`02g` §5.16).

## Deferred follow-ups (non-blocking) — by area

**Agent hooks**
- [ ] **OpenCode 2: one server for every tab instead of one per tab.** uxnan
      launches OpenCode 2 `--standalone` (`mcpinject::required_args`) because
      its shared background service runs every session with one terminal's
      environment, and nothing in a session says which tab's TUI created it —
      so status reports, the MCP tools' `x-uxnan-agent-id` and the agent's shell
      commands (`uxnan-cli current`) could not be told apart. The price is
      ~400 MB per extra OpenCode tab (measured: ~585 MB standalone vs ~175 MB per
      TUI + ~470 MB for the service once).

      *Where:* an uxnan-owned `opencode serve` per window, started with the
      window's environment, every tab launched `--server <url>`, and the plugin
      (plus a `ctx.shell.hook()` for per-command `UXNAN_AGENT_ID`) keying its
      reports on a session → tab map instead of `process.env`.

      *What unblocks it:* OpenCode exposing which client created or is attached
      to a session (a client id on `session.created`, or a per-client header the
      TUI can be given). Re-measure the per-tab cost first: if OpenCode's server
      shrinks, standalone may stay the simpler answer.
- [ ] **Zero: precise states + its `specialist` sub-agents, blocked on the CLI.**
      Zero has everything needed — a hooks CLI of its own (`zero hooks add <id>
      --event <event> --command <cmd> --arg <v> --user`, written to
      `~/.config/zero/hooks.json`), the four lifecycle events we would map
      (`beforeTool`/`afterTool` → `working`, `sessionStart` → boundary,
      `sessionEnd` → `done`) and **`specialistStart`/`specialistStop`** for its
      sub-agents, which would make it the fifth agent with a roster.

      *Why it is not wired:* measured on **Zero 0.6.0 / Windows**, registering
      **any** hook makes the agent refuse every tool — *"blocked by hook … hook
      timed out before returning a verdict"* — while the hook's command is
      **never executed**: a probe whose whole body appended one line to a file
      and printed `{}` left that file empty. Reproduced in the **TUI** (the
      surface uxnan actually drives) and headless (`-p`, `exec`), with the
      command written as a `.cmd`, as `cmd.exe /c …` and as a bare `curl.exe`.
      Removing the hooks restores the agent immediately. Installing ours would
      therefore break Zero for every user who has it.

      *What unblocks it:* a Zero release that runs a hook it accepted. Re-test
      with one harmless hook and check that the command actually ran before
      wiring anything. Until then Zero keeps reading its state from its own
      on-disk session (`zero.rs`), which works and costs the user nothing.

**Left panel — hidden worktrees and project identity**
- [ ] **A mark is keyed by path, so the same absolute path on two machines
      shares it.** `hiddenWorktrees` follows what `pinnedWorktrees` and
      `worktreeNotes` already do (a bare path). A project on a host whose
      worktree sits at the same path as a local one would show both hidden.
      *Where:* key all three (now four: `knownWorktrees` too) by
      `projects.workspaceFor(path)` (machine + path) in `projects.svelte.ts`, with a
      one-time migration of the stored paths.
      *Why deferred:* it changes three persisted lists and the collision needs two
      machines with an identical path; do it as one change, not for hiding alone.
- [ ] **A plain folder (non-git) project has no row in the by-status / by-review
      views.** Those views flatten `mainWorktree()` and the children, and a folder
      has neither, so its agents are only visible in the tree. *Where:*
      `projects.statusGroups` / `reviewGroups`. Not new — found while checking that
      the empty state could not strand a flat view.

**Icons**
- [ ] **Four glyphs are drawing a stand-in because the npm package lags
      hugeicons.com.** `WholeWordIcon`, `ServerIcon`, `TrendingUpIcon` and
      `TrendingDownIcon` are free stroke-rounded icons on the site (e.g.
      `hugeicons.com/icon/whole-word?style=stroke-rounded`) but are **not** in
      `@hugeicons/core-free-icons@4.2.3`, the newest release (5,437 glyphs,
      published 2026-07-21). Until they ship, the file-search "whole word"
      toggle draws `Text`, the backend-status + `server` catalog glyph draw
      `ServerStack01`, and the resource summary's trend arrows draw
      `ChartUp`/`ChartDown` — all chosen and approved on their own merits, so
      this is a nice-to-have, not a defect.

      *What unblocks it:* a `@hugeicons/core-free-icons` release containing
      them. Check with
      `ls node_modules/@hugeicons/core-free-icons/dist/esm | grep -E '^(WholeWord|Server|TrendingUp|TrendingDown)Icon'`
      after any bump; if they appear, swap the four imports (search for
      `TextIcon` in `FileTreePanel.svelte`, `ServerStack01Icon`, and
      `ChartUpIcon`/`ChartDownIcon` in `ResourceSummary.svelte`) and drop this
      item.

**Terminal**
- [ ] **OPTIONAL — persistent PTY host, so a session never has to be resumed at
      all. Needs the maintainer's go-ahead before any code is written: it changes
      what uxnan does while it is closed.**

      *The idea.* Today the PTYs die with the app and a restored tab relaunches
      the agent's CLI with its resume flag — the conversation comes back, but the
      process was gone and the TUI has to redraw itself. If instead the PTYs lived
      in a small **host process that outlives the window**, reopening uxnan would
      just re-attach: the agent never stopped, nothing is typed into the shell,
      and it works for a conversation that never happened *and* for whatever else
      was running in a tab (a dev server, a watcher) — none of which the resume
      path can bring back.

      *Why it is a maintainer call, not a technical one.* It trades uxnan's
      current posture — close it and nothing of ours is left running — for
      continuity. The agent CLIs stay resident (idle, but resident) after quit.
      Decide first: is that acceptable at all; on by default or opt-in; and what
      ends the host's life (last session closed / an idle timeout / a "stop
      everything on quit" switch). Everything below is wasted work until that is
      answered.

      *The route, if it is approved.* The groundwork is already in place, which is
      why this is worth writing down rather than forgetting: `PtyManager::create`
      (`src-tauri/src/pty.rs`) is **already create-or-attach** — a second create
      for a live id keeps the running session — and every terminal tab already
      persists a **stable `sid`** across restarts (`terminals.svelte.ts`, today
      used to key its scrollback snapshot). Those are the two hard parts of the
      idea already solved. What is missing:
      - a host process. Reuse the pattern that already exists: the binary
        branches on a flag in `main.rs` before Tauri builds a window (see
        `--automation-run`), so `--pty-host` needs no second executable;
      - a local transport with a token — named pipe on Windows, unix socket
        elsewhere — plus a pid/health file, a **protocol version**, and
        stale-host detection so a host left behind by a previous *version* is
        retired instead of talked to;
      - **output history in the host.** `pty.rs` deliberately keeps none today
        (the frontend's xterm is the single source of scrollback — see the module
        header, which explains why replaying raw PTY bytes was unsound). A host
        must hold a bounded per-session ring and hand it over on attach, with an
        aggregate memory cap and a documented drop policy;
      - `pty_create` keyed on the tab's `sid` instead of its per-run tab id, so
        "create or attach" survives a restart rather than only a webview reload;
      - orphan handling: sessions whose tab no longer exists, and a host with no
        client for a long time.

      *What must NOT change.* The frontend contract — the same Tauri commands and
      the same `pty:output:<id>` / `pty:exit:<id>` events — so the host stays
      behind `pty.rs` and the UI needs no rewrite. And the current resume path
      stays exactly as it is: it is the fallback for every case where the host
      isn't there (machine rebooted, app updated, host crashed), so it is never
      dead code.
- [ ] Keyboard protocol — extend the Kitty/CSI-u surface beyond the current
      encoder: functional/navigation keys as CSI-u (arrows, F-keys, Home/End,
      keypad — they fall through to xterm's legacy encoding today), the
      alternate-keys (4) and associated-text (16) flags, and super/hyper/meta
      modifiers. Needs validation against a real Kitty-protocol TUI. The base
      protocol (negotiation + disambiguate / event-types / all-keys) is
      implemented in `src/lib/terminal/keyboardProtocol.ts`.
- [ ] **Workspace lifecycle — implemented, pending on-device validation.** The
      live-space indicator (terminal count on cards/rows, moon variant when
      asleep), **Sleep workspace** (row menu + `Mod+Shift+Z`; keeps every
      tab/split, kills PTYs, disposes xterms, snapshots each parsed screen via
      `@xterm/addon-serialize` into the `terminal-buffers.json` sidecar),
      wake-on-activation with scrollback replay, and the boot re-bind/reconcile
      pass (restored workspace selects its worktree; dead workspace keys
      dropped; canonical re-keying via `src/lib/pathid.ts`) are all
      code-complete with green gates. Semantics deliberately changed from the
      original idea: sleep must NOT close tabs — the space survives; only its
      processes stop. (Raw-byte ring replay remains off the table; the replay
      is the PARSED screen from SerializeAddon, which is sound.) **Still owed:**
      the maintainer's on-device QA pass (sleep/wake round-trip, boot re-bind,
      indicator/i18n review — UI changes need visual approval before commit);
      remove this item when validated. Follow-ups (non-blocking): a setting to
      opt OUT of the TUI auto-relaunch (today a live-at-close agent session
      always auto-resumes; an exited one is pre-typed only), a sleep action in
      the worktree palette, and a card-level sleep for a whole project.
- [ ] **Agent session resume — on-device validation + parity.** Session capture
      (hook session id/file → `agent_cache.session` + the tab's persisted
      `agentSession`), the resume registry (claude / codex / opencode / grok /
      antigravity / pi; `src/lib/agentResume.ts`) and ids **named at launch** for
      the CLIs that accept one (`src/lib/agentSessionId.ts`) are code-complete
      with green gates, and the three faults that made restore unreliable are
      fixed (legacy reporter mislabelling every Codex session as `"agent"`,
      Antigravity's `conversationId` spelling dropped, and a `live` flag that
      neither persisted nor survived the first post-restore detection tick).
      **Still owed:** an end-to-end on-device pass per agent (run → quit app →
      relaunch → the conversation reopens; same via sleep→wake), explicitly
      including **two tabs of the same agent at once** — the case that used to
      restore only the focused one — and a tab opened but never written to (it
      should come back under a fresh pinned id). Bridge/mobile parity rides
      Phase 6 (the backend capture half is reusable as-is). **Not a follow-up:**
      Zero stays unresumable by design, not for want of checking — it resumes only in its headless
      one-shot mode (`zero exec --resume [id]`), and the interactive TUI a
      terminal tab runs rejects the flag.
- [ ] **Resume fallback that reads the CLI's own session store (Codex,
      OpenCode).** Neither CLI accepts a caller-chosen session id, so a tab whose
      hook never fired (reporter off, or the agent started outside uxnan) still
      has nothing to restore. Both keep their sessions on disk / behind their own
      command — `~/.codex/sessions/**/rollout-*.jsonl` and `opencode session
      list` — so the most recent session for that tab's working directory can be
      found and offered when no id was captured. Deferred: everything a reported
      bug depends on is fixed without it, and it wants a Rust reader plus its own
      hostile-input handling (same posture as the Zero session reader).
- [ ] **Windows junction / Redirection-Guard — structural fix (alternative to the
      shipped detection).** A command that traverses an "untrusted" reparse point
      (npm-workspace junctions in `node_modules`, OneDrive Files On-Demand
      placeholders) can fail *inside* a terminal with `os error 448` / `errno -4094`
      while it works in a standalone shell, because the app's child processes
      inherit Windows' redirection-trust enforcement. The **shipped** fix DETECTS
      this and GUIDES the user to move the repo to a local path
      (`src/lib/terminal/windowsJunctionGuard.ts` + `docs/windows-junctions.md`),
      preserving Uxnan's posture — the shell is never sandboxed and the OS
      mitigation is never relaxed. The **structural alternative** — spawn PTYs from
      a **separate process off the WebView2 host** so terminal children don't
      inherit the enforcement — would let junction traversal work without moving the
      repo, but it's a large, cross-platform change (Windows/macOS/Linux) needing
      validation on OSes not available here, so it stays a documented alternative.
      A `2C` diagnostic (read `GetProcessMitigationPolicy` for the host + a child
      shell, confirm the enforcement source is inherited-and-clearable) should gate
      any attempt. Marker: `src-tauri/src/pty.rs`.

**Agents** — env vars per agent, shell-aware quoting, the configurable Windows
launch shell (cmd by default), auto-launch on worktree create, and multi-agent
orchestration — **Broadcast** (fan-out + backpressure) and the **run engine** (DAG
of steps, context passing, headless with verified completion, HITL gates, retry,
durable persistence, orchestration MCP tools) — are **done** (see `CHANGELOG.md` +
`architecture/02d` §3). Remaining orchestration follow-ups:
- [ ] **Headless large context via stdin.** The headless prompt is passed as a CLI
      argument and capped (~28 KB) to stay under the OS argv limit
      (`agentrun.rs::MAX_PROMPT_BYTES`); a chained, context-heavy prompt is clipped.
      Add a per-agent stdin variant for large prompts (pattern in
      `aicommit::codex_models_inner`).
- [ ] **Headless in-distro WSL routing.** A headless step in a `\\wsl$` worktree runs
      the Windows-side CLI against the 9P share (functional but slow); route it
      through `wsl.exe -d <distro>` with the Linux-side CLI (see `wsl.rs` +
      `git.rs`'s WSL path). `FOR-DEV:` marker in `agentrun.rs`.
- [ ] **Per-agent PTY submit strategy.** `pty_paste_submit` (bracketed paste + a
      delayed Enter, 400 ms for multi-line — 150 ms was swallowed by Codex's
      post-paste guard) submits on every driven agent today, but one with a
      *longer* guard would still leave a multi-line prompt unsent when driven
      interactively. Add a per-agent submit override (delay / key) if one is
      found. `FOR-DEV:` marker in `commands.rs` (`pty_paste_submit`). Headless
      avoids typing entirely, so it's the workaround.
- [ ] **Remediation + evaluator-optimizer.** `onFailure: "remediate:<stepId>"` (run a
      fix step, then retry) and a `kind: "eval"` step (generate → evaluate → loop) —
      the DAG/model supports them; the scheduler + UI don't yet.
- [ ] **`orchestration_raise_gate` MCP tool / agent-created steps.** Let a coordinator
      agent request a human gate or spawn worker steps over the injected MCP channel
      (the report tools exist; step-creation from an agent doesn't).
- [ ] **Background (Tokio) run engine.** The engine advances while the app is open;
      runs are durable and re-attach on load, but a closed app doesn't progress a
      run. A backend driver would let runs advance headless. (LangGraph-style:
      durable data, re-attachable driver — the data half is done.)
- [ ] **Orchestration lineage in the *main* sidebar.** The coordinator→workers
      relation and a run's step graph are surfaced in the console today (spec `02d`
      §3.8 / §3.1). Moving the nested lineage into the left project tree is a larger
      sidebar-tree refactor, deferred.
- [ ] Persist the per-worktree launch agent onto `WorktreeData.agentId` (today
      the choice drives the one-shot launch but isn't recorded on the worktree).

**Integrated developer browser**
- [ ] **Antigravity (`agy`) as a browser-MCP agent — blocked on three counts now.**
      Its remote MCP transport is **SSE with only a `serverUrl`** (no `headers`
      field, per its own bundled `agy-customizations` guide), so there is nowhere to
      put the bearer token; uxnan's endpoint is **Streamable HTTP**, whose
      `GET /mcp` deliberately answers 405 (`mcp.rs`); and it has no **per-launch**
      config channel at all, which is now the entry requirement (`mcpinject.rs`) —
      writing `~/.gemini/config/mcp_config.json` is exactly the persistent-entry
      pattern that was removed. Unblocking it means `agy` growing header support
      *and* a launch flag/env, or a small **stdio** MCP proxy it can launch with
      `command` + `env` — which keeps the token out of files but adds a binary to
      build, sign and ship for one agent. Do **not** "solve" it by putting the token
      in the `serverUrl`.

**File tree / mixed tabs**
- [ ] Tree virtualization (TanStack Virtual) for very large folders.
- [ ] Multi-worktree external-change watching (the watcher follows the active
      worktree only).
- [ ] Tab/region reorder + drag for the mixed `terminal|file|commit` tabs.

**Theming**
- [ ] Import font *files* (.ttf/.otf/.woff2) via `@font-face` (today: installed
      family name only).
- [ ] Live ligature toggle (currently applies on the next terminal).
- [ ] Drop the legacy `theme` field (superseded by `active_theme_id`; kept for
      back-compat).

**Polish / quality**
- [ ] **Agent sign-in status as the list's second line.** In Settings → Agents,
      the unified list shows each agent's `command` as the second (muted) line.
      Replace it (where available) with the agent's real session/sign-in status —
      e.g. "Signed in as <user> · <plan>" / "Not signed in" — like the providers
      list in the reference UI. Needs the sanitized per-agent `auth/status` (it
      lives on the bridge side today) surfaced to the desktop settings; never show
      tokens. Where status is unknown, fall back to the command.
- [ ] Sidebar project-tree virtualization (worktree lists already virtualized).
- [ ] Stronghold/keyring for any secret (never plaintext JSON) — needed with Phase 6.
- [ ] **Grow the component and E2E layers.** Both harnesses exist and work; what
      they cover is still thin — see *Test pyramid — follow-ups* below.

## Test pyramid — follow-ups ☐

**The harness is built and all five layers have real tests.** What is left is
coverage and confidence, not machinery. `tests/quality-matrix.json` is the
authoritative list of gaps — it is checked against the repo, so it cannot quietly
go stale; these are the ones worth calling out.

- [ ] **Component tests for the flows that carry the most risk**: `TerminalArea`
      (splits, moving a tab without remounting its xterm), Settings (persistence
      + migration through the UI), the GitHub panels, and the orchestration
      builder. Three components have tests today; the matrix lists the rest as
      `planned` with the reason.
- [ ] **E2E for the actions a user takes, not just the states they arrive in.**
      The eight journeys seed a state and assert it end to end; what none of them
      does is *drive* the UI — create a worktree from the dialog, close a
      terminal, wake a sleeping workspace, change a setting. Those need stable
      handles on the controls, which is the next piece of work.
- [ ] **Wake fidelity.** A sleeping workspace is proven to spawn no shells; that
      the replayed scrollback matches what was captured is still only checked by
      hand.
- [ ] **The fixture agent's own reporter does not reach the hook server.** The
      journey covers the chain by posting a report itself, which is what a
      reporter does and what uxnan owns. Why the fixture's own POST never lands is
      unresolved and worth knowing, since it is the same path a real CLI takes.
- [ ] **Feed the legacy profiles to a booting app.** `tests/fixtures/appdata.mjs`
      has the old shapes (missing `isGit`, no terminal profiles, tabs without a
      `kind`, a truncated file) and nothing consumes them yet — so the migration
      path is covered in Rust but never end to end.
- [ ] **E2E on a hosted runner: measured, unresolved, and no longer on a
      schedule.** `e2e-desktop.yml` never passed on `windows-latest` — four
      nightlies plus three diagnostic dispatches (2026-08-01 … 08-04), all 9
      specs dying in `session not created: DevToolsActivePort file doesn't exist`
      before any assertion, while the same suite is green locally. The cron is
      **removed** (dispatch-only): a permanently red nightly teaches people to
      ignore CI mail. **E2E is a local layer today**, and the required gate stays
      out of reach until a runner can attach at all.

      **The cause, measured** (`npm run test:e2e:diagnose`, both sides, same
      release binary): on the runner the browser process comes up with **no
      `--remote-debugging-port`** and none of msedgedriver's other switches, so
      nothing was ever listening. `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` is
      dropped there and honoured here. The env-var channel itself is fine — the
      webview does pick up msedgedriver's `--user-data-dir`
      (`C:\Windows\SystemTemp\scoped_dir…`) — so it is the additional
      *arguments* specifically.

      | | local (green) | runner (red) |
      |---|---|---|
      | remote-debugging endpoint | **611 ms** | never, at 90 s |
      | session, capabilities as sent | **956 ms** | refused at 60 s |
      | session + `webviewOptions.userDataFolder` | 748 ms | refused at 60 s |
      | webview processes under automation | — | **6** (browser, gpu, renderer, …) |
      | of those carrying `--remote-debugging-port` | — | **0** |

      Ruled out, with the evidence, so none of it is re-investigated:

      - **The driver pairing.** `setup-driver.mjs` fetches the matching driver on
        the runner as it does locally, and a mismatch says so explicitly.
      - **The app, and the graphics environment.** `resource-benchmarks.yml` is
        green on the same image, and the diagnosis sees the webview come up
        under automation too — 6 processes, renderer and GPU included.
      - **The runtime version.** With the `edgeupdate` service started (it ships
        `Stopped`, which is why the first attempt was a silent no-op) the
        bootstrapper does work: the runner ran 151.0.4129.59, byte for byte what
        the green machine runs, and failed identically.
      - **`webviewOptions.userDataFolder`.** No difference — and locally
        `DevToolsActivePort` is absent from that folder on a *passing* run, so it
        was never the mechanism.

      One lead left, if CI E2E is ever worth another attempt: **a machine policy
      stripping the switch.** `HKLM\SOFTWARE\Policies\Microsoft\{Edge,EdgeWebView,
      EdgeUpdate}` and `…\Windows\WebView2` are **empty** on the machine where the
      suite passes; the workflow now dumps all four, so one dispatch answers it.
      That attempt costs a push-per-dispatch CI cycle (~35 min, dominated by the
      release build).

      **DECIDED, 2026-08-04 — the app will NOT carry the switch itself.** Passing
      `--remote-debugging-port` from inside the app (wry's
      `additional_browser_args` / Tauri's `additionalBrowserArgs`, gated on
      `TAURI_WEBVIEW_AUTOMATION`) would make the runner work, and it is rejected:
      it puts test-only behaviour in the binary users install, and a shipped app
      that can be told to open a debugging port is a different product than the
      one that cannot. Do not re-propose it — losing CI E2E is the accepted cost.
- [ ] **Multi-window journeys are unproven** with this driver — the pet overlay
      and the browser panel are both separate windows. Find out before promising
      coverage for either.
- [ ] **macOS and Linux E2E.** `tauri-driver` supports Linux (WebKitWebDriver)
      and does **not** support macOS. Neither has been run here, and the harness
      does not claim a platform nobody has executed.
- [ ] **Accessibility assertions.** The component layer queries by role and label,
      which nudges in the right direction, but nothing yet asserts an accessible
      name exists where one is required.

## Platform validation

**The record is the platform support matrix** — `tests/platform-support.json`
(machine-readable: level + date + sha + hardware + tester per platform×feature,
verified by `tests/platform-support.test.mjs` in the required suite) rendered in
`docs/platform-support.md`, with per-platform release checklists generated from
it (`node scripts/platform-support.mjs checklist`) and a release gate
(`… gate`, wired into `release-desktop.yml`) that refuses to build installers
when an announced state exceeds the evidence. Announced today: **Windows
`smoke`** (several features `validated`), **macOS aarch64/x64 and Linux
`builds`**. Everything below advances a cell in that matrix; record the run
(date, sha, hardware, tester) when it happens.

- [ ] **macOS** — an **experimental, unsigned** build now ships (two ad-hoc-signed
      DMGs, Intel + Apple Silicon; `docs/install-macos.md`), CI compiles + tests it on
      an Apple Silicon runner, and the Finder/Dock `PATH` gap is fixed (`path_env.rs`).
      Still **not validated on real hardware** by the maintainer — needs a smoke test
      of launch, agent/`gh`/editor detection, notifications, keep-awake and a
      self-update on both architectures (the x86_64 binary has never executed
      anywhere). Full checklist: `matrix → checklists.macos-aarch64 / macos-x64`.
- [ ] **Linux** — full suites green on `ubuntu-latest` and installers ship. Since
      2026-09-29 the packages are built on `ubuntu-22.04` (glibc 2.35 floor) and
      CI's `bundle` job launches the AppImage under firejail until its window
      paints (`scripts/linux-appimage.sh check`, also run by the release) — a
      runner, not a desktop. No human has installed/launched any of them; the
      systemd user timer, keep-awake,
      the pet overlay under a compositor, and the first-ever Linux E2E run
      (`tauri-driver` supports it) are all unexecuted. Full checklist:
      `matrix → checklists.linux-x64`.
- [ ] **Windows to `validated`** — what blocks the announced level from rising:
      two recorded install→upgrade→uninstall cycles (config preserved, no
      leftovers — cannot run on the dev machine while its live instance is the
      thing being tested), the wake-fidelity check, R07/R08/R10, and one recorded
      hostile-update run against a staging channel. Full checklist:
      `matrix → checklists.windows-x64`.
- [ ] **Keyboard on Windows and Linux** — the app's global shortcuts inside a
      browser page (WebView2 accelerator-key event, GTK key press —
      `keyboard.rs`), WebView2's browser keys off in a release build, the
      Alt+←/→ split defaults and Ctrl+Shift+C/V in a terminal compile and are
      unit-tested, but nobody has pressed them on a real machine.
- [ ] **keep-awake** (terminal agents) is implemented for macOS/Linux and its
      state machine + spawn/kill path are unit-tested (each CI runner toggles
      its own real inhibitor once), but **whether the machine actually stays
      awake** is untested there (`power.rs`); Windows works. (The bridge's own
      hold for chat turns is verified on macOS.)
- [ ] **Update UI (pinned sonner toast + in-Settings download/install) — visual +
      functional validation pending.** The former top banner is now a pinned
      sonner toast (`UpdateToast.svelte` + `updateToast.svelte.ts`) and the
      download/install actions were surfaced inline in **Settings → Updates**.
      `svelte-check` + Vitest pass, but the toast's on-screen appearance and the
      end-to-end download → install flow haven't been exercised in a running build
      yet. The repo is now **public** and updates flow (the maintainer has verified
      stable + nightly on each release), so this is no longer blocked — validate the
      toast look/feel and the Settings actions in the next update.

## CI/CD — release

- ✅ **Verify** — `.github/workflows/ci-desktop.yml` runs svelte-check + `npm test`
  (Vitest) + vite build + cargo fmt/clippy/test. CI covers `{ubuntu, windows,
  macos-15}` (via `verify-desktop.yml`'s `os-list` input; one Apple Silicon leg —
  Intel runners are being retired and the code is arch-identical); the release gate
  keeps the default `{ubuntu, windows}`. 1,260 Rust + 2,339 Vitest tests (both
  projects: pure logic and components). E2E has its own **dispatch-only** Windows
  workflow (`e2e-desktop.yml`), outside the required gate — and it does not pass
  on a hosted runner at all: E2E is a local layer, for the measured reason in the
  open item above.
- ✅ **`release-desktop.yml`** — `tauri-action` bundles on a `desktop-*-v*` tag →
  draft GitHub Release, **and signs the updater artifacts** when the signing secrets
  are set. The build now also depends on the **platform-support gate**
  (`node scripts/platform-support.mjs gate`): a release whose announced platform
  state exceeds the matrix's evidence fails before any installer is built. Builds Windows + Linux + **experimental unsigned macOS** (two ad-hoc-signed
  DMGs, both built on Apple Silicon `macos-15` with the Intel `x86_64` DMG
  **cross-compiled**, `fail-fast: false`). Windows and macOS ship without OS
  code-signing (SmartScreen / Gatekeeper warnings).
- ✅ **Auto-updater** — `tauri-plugin-updater` wired end-to-end in the app
  (`src-tauri/src/updater.rs` + Settings → Updates with inline download/install +
  a pinned sonner toast `UpdateToast.svelte`; stable/nightly channels via GitHub's
  pre-release flag; background download + idle-guarded install). The rolling per-channel `latest.json` is published by
  `release-desktop-manifest.yml`. The signing keypair is configured and
  `desktop-v0.0.1-alpha.20260627` shipped signed installers + a `latest.json`
  on the `desktop-updater-stable` channel. See [`docs/updates.md`](docs/updates.md).
- [ ] **Manifest workflow needs `contents: write` for first-time channel creation** —
      `release-desktop-manifest.yml`'s `gh release create` of a channel's rolling
      release 403'd because the repo's `default_workflow_permissions` is `read`
      (the workflow's `permissions: contents: write` was not honored for the
      create). Worked around by publishing `desktop-updater-stable` manually;
      subsequent uploads to an existing channel succeed. To fully automate, set
      Settings → Actions → Workflow permissions to **Read and write**
      (`gh api -X PUT repos/luisgamas/uxnan/actions/permissions/workflow -f default_workflow_permissions=write`).
- [ ] **Code-signing (OS)** — Windows Authenticode + macOS Developer ID +
      notarization (human-provided **paid** certs — see `FOR-HUMAN.md`). Independent
      of the (free) updater signature above; without them Windows ships unsigned
      (SmartScreen) and macOS ships the **experimental ad-hoc** build (Gatekeeper
      "unidentified developer", cleared per `docs/install-macos.md`). Apple Developer
      ID + notarization is the optional path to a warning-free macOS install.

## Cross-cutting / standing rules

- [ ] Tests for every public function (AGENTS.md, ALPHA) — Rust done; pure-logic
      and **component** layers both covered by Vitest. What is thin is *which*
      components; see the quality matrix.
- [ ] Lint/format gate before "done": `cargo clippy` + `cargo fmt` + `npm run check`
      + `npm test`.
- [ ] Tauri capabilities: expose only the commands a window needs; no arbitrary
      FS/network from the frontend (spec §4.2). **Not yet audited.**
