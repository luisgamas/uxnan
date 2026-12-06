# Uxnan Desktop — Agent Development Environment (ADE)

A lightweight, terminal-centric desktop app to **orchestrate multiple CLI AI
agents in parallel**, each isolated in its own git worktree and pseudoterminal.
Not an IDE — an orchestration, monitoring, and change-review layer.

Built with **Rust + Tauri 2** (backend) and **Svelte 5 / SvelteKit + Tailwind
CSS v4 + shadcn-svelte** (frontend). Terminals use xterm.js; diffs use
CodeMirror 6; icons are Hugeicons.

![Rust](https://img.shields.io/badge/Rust-000000?style=for-the-badge&logo=rust&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri_2-FFC131?style=for-the-badge&logo=tauri&logoColor=000000)
![Svelte](https://img.shields.io/badge/Svelte_5-FF3E00?style=for-the-badge&logo=svelte&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![RAM](https://img.shields.io/badge/RAM-~250_MB_measured-2ea44f?style=for-the-badge)
![i18n](https://img.shields.io/badge/i18n-EN_%7C_ES-blue?style=for-the-badge)
![Windows](https://img.shields.io/badge/Windows-0078D6?style=for-the-badge&logo=windows&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-000000?style=for-the-badge&logo=apple&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-FCC624?style=for-the-badge&logo=linux&logoColor=white)

> Part of the [Uxnan](../) monorepo. The full specification is the source of
> truth — start at [`architecture/00-index.md`](architecture/00-index.md).
> The engineering roadmap and deferred work live in [`FOR-DEV.md`](FOR-DEV.md);
> human-provided assets in [`FOR-HUMAN.md`](FOR-HUMAN.md).

<p align="center">
  <a href="https://github.com/luisgamas/uxnan/releases/latest">
    <img alt="Download from GitHub Releases" src="https://img.shields.io/badge/Download-GitHub_Releases-24292e?style=for-the-badge&logo=github&logoColor=white"/>
  </a>
</p>

## Why it helps, even in alpha

Uxnan Desktop is for developers who want a clear, multi-agent workflow without
paying the resource cost of a full IDE or an Electron shell. Because it renders
through the operating system's native webview instead of bundling its own browser,
it costs **about 250 MB of RAM** in a normal session, against the **200–500 MB**
an Electron shell routinely idles at. That difference is the point: it is meant to
be a practical choice on low-to-moderate-resource machines, not only on high-end
workstations, while still offering an intuitive interface for running and
reviewing several agents at once.

That figure is measured, not asserted — and it is worth knowing how it breaks
down, because the number Task Manager shows you is a different one:

| | |
|---|---|
| `uxnan-desktop.exe`, the Rust core | **~40 MB** — this is the row you see in Task Manager |
| the OS webview the interface renders in | six more processes, listed separately by Windows |
| **the whole thing, private memory** | **~250 MB** (236 MB with nothing open) |

Windows lists those webview processes under their own name, so uxnan looks far
smaller than it is; summing the rows the way Task Manager displays them gives
~500 MB, which over-counts, because the six share large parts of their memory.
**~250 MB is the honest figure**: private memory across the whole tree, nothing
counted twice.

Measured on Windows 11 (x64), WebView2 150.0.4078.105, release build, five
repetitions — a
[reproducible benchmark](./docs/resource-benchmarks.md) with a scenario matrix,
per-platform budgets and a regression gate is what keeps it that way. No figure is
published here without the platform, build and method behind it.

It is deliberately **not an IDE**. It is an orchestration, monitoring, and
change-review layer, and any CLI agent works inside it without modification.

## What it does

The application is **alpha-functional as a standalone app**. The capabilities
available today are:

- **A project can live on another machine.** Register an SSH host (from your own
  `~/.ssh/config`, or by hand — bastions, agents of your choosing, second
  factors and encrypted keys included), browse its folders and add one as a
  project. Its terminals open **there**, with that machine's CLIs and
  credentials, and on a Linux or macOS host they **outlive a dropped connection
  and an app restart** (the host engine keeps them); its files
  are listed, opened and saved over SFTP — a subsystem, so it behaves the same
  whatever shell the host runs, and the tree can be **changed** there too (new
  file, rename, duplicate, delete — deleting on a host is permanent, because SSH
  has no trash, and the dialog says so) and **searched** (by name and by content,
  asking git on that machine so the files never cross the link) — and **Changes
  and History work there too**, image diffs and the AI commit draft included: the
  diff, staging, commit, log and fetch/push/pull all run git on that machine,
  with your commit message travelling over SFTP so it is never quoted for someone
  else's shell. Host keys are verified with a confirmation you have to give; no
  key or password is ever stored. A remote project has no 3-second watcher — one
  command on a host costs about two seconds — so its panels refresh when you open
  them, when you act, and on their refresh button, and say as much. **A dev
  server you start there is one click away**: the ports a terminal announces
  appear in the status bar by themselves (free — the server prints its own URL),
  a button asks the host about the ones that announced nothing, and *Open* brings
  the port to `127.0.0.1` over the connection that host already has and previews
  it. GitHub still reads *this* machine's repository, so on a host it stands down
  and says so ([`docs/remote-hosts.md`](./docs/remote-hosts.md)).
- **Parallel, isolated agents.** Every task gets its own git worktree, its own
  terminal workspace, and its own agent, so one agent's work never collides with
  another's, and switching between them is a single click rather than a `git
  stash` / `git checkout` cycle. Create a worktree on a **new branch** (with an
  auto-name generator) or by **checking out any existing local or remote branch**.
  New worktrees are grouped by project under a folder uxnan manages
  (`~/uxnan/worktrees/<project>/<branch>`); **Settings → Git** switches that to a
  folder beside the repository or to one you choose, per app or per project, and
  the create dialog can still override it for a single worktree. Existing
  worktrees are never moved, and **Settings → Git → Cleanup** empties that folder
  safely: it lists only what it can prove is disposable, shows what has unsaved
  work as blocked rather than hiding it, and never looks outside the folder it
  manages. Add projects from a local folder or by cloning a pasted GitHub
  repository reference (full history, with file objects transferred on demand),
  then use the project-card **+** launcher to start from a
  new/existing branch, a pull request, or an issue and open the selected terminals,
  agents, and browser as soon as the resulting worktree is adopted; status badges
  hydrate without delaying that launch. Its first field also recognizes a full
  PR/issue URL, a labeled reference, or simply `#42` / `42`; neutral numbers are
  resolved in the active repository and routed to the matching source.
- **A sidebar you can order your way.** Sort the project cards and the worktree
  rows independently — manually (**drag to reorder**), by name, by most-recent, or
  by **agent activity** (workspaces whose agents are blocked/waiting bubble to the
  top) — and **pin** the ones you live in so they always lead. Or flip to a
  **by-status** view that pools every worktree into lanes by what its agent is
  doing (needs you · done · working · idle).
- **A sidebar that reads at a glance.** It reopens exactly as you left it, a
  collapsed project still shows its worktree count and who is working inside it,
  a header pill counts the agents waiting on *you*, and hovering a worktree opens
  its full story — path, branch, pull request with its checks, and every agent in
  it — without any row growing taller.
- **A full terminal multiplexer.** Tabs, nested splits, drag-to-reorder and the
  ability to move tabs across panes, `Ctrl+Tab` MRU cycling, hardware-accelerated
  WebGL rendering with DOM fallback, and configurable scrollback (Settings →
  Terminal) that survives recreating a pane — built on `portable-pty` and
  xterm.js. Find in a terminal (`⌘F`, with case, whole-word and regex), a
  button back to the bottom when you scrolled up, and *Send selection to chat*
  to quote a terminal's output into the workspace's chat.
- **Chats with the bridge's agents, next to your terminals.** The installer
  carries the bridge — Node included — and sets it up as your service on the
  first launch, or uses one you already installed
  ([the bridge Uxnan carries](./docs/bridge-runtime.md)). A chat tab drives any of the seven agents the bridge
  runs (Claude Code, Codex, OpenCode, pi, Antigravity, Zero and Grok), and it is
  the same conversation Uxnan Mobile shows, live in both. The **Bridge** window,
  one click from the sidebar, shows the bridge's state, updates it and draws the
  pairing QR; Settings → Bridge & mobile also sets it up or removes it and lists every paired
  phone to rename or unpair. Find in a chat (`⌘F`) marks every match in the
  loaded conversation. Agent views render inline in a lazy sandboxed frame
  with annotations and draft insertion ([chat tabs & the bridge](./docs/chat.md),
  [agent views](./docs/agent-views.md)).
- **From a terminal to a chat, and back.** A terminal running an agent holds its
  session, so nothing else writes to it. *Continue as chat* on the tab closes the
  agent there and continues its session in a chat, *Open in terminal* on a chat
  reopens it in a terminal, and a phone can take it over with *Continue here*. A
  Conversations tab lists the folder's **Agent sessions** — the agents' own,
  started in a terminal or in the agent's app, ready to continue with their
  history — and a new chat only says how many there are.
- **Integrated Git review.** Status, stage, commit, push and pull, with a unified
  or side-by-side diff viewer (CodeMirror 6), **hunk-level staging**, visual image
  diffs, **opt-in local/remote branch cleanup on worktree removal** (worktree-only
  by default, with a squash-merge safety net), WSL repositories routed through
  `wsl.exe`, and optional **AI-generated commit messages** drafted by a local CLI
  agent from your staged diff.
- **A unified multimodal file viewer.** One tab carries Edit / Preview / Changes:
  CodeMirror source, README-grade Markdown (badges, safe presentational HTML,
  relative links and images, anchors, highlighted code), raster and SVG previews,
  native PDF preview, and the file's working diff. See
  [the file viewer](./docs/file-viewer.md).
- **A file tree that searches inside files.** Beyond matching names, the Files
  tab searches file **contents** — literal, whole word or regular expression —
  and narrows either search with include/exclude globs, all gitignore-aware. A
  hit opens the file at its line, and the tree quietly expands to whatever the
  center is showing, so closing the search leaves it revealed. See
  [the file tree](./docs/file-tree.md).
- **It keeps a record of its own failures.** A rolling log under
  `<app data>/logs/` captures startup/shutdown, Rust panics and uncaught frontend
  errors on one timeline, and the app knows on the next launch whether the
  previous session ended cleanly — so a black screen or a force-close leaves
  evidence instead of nothing. No telemetry: nothing leaves your machine, and no
  token, prompt or terminal output is ever written. See
  [diagnostics](./docs/diagnostics.md).
- **Open with your editor.** An **"Open with →"** entry on the project, worktree and
  file-tree menus launches the folder or file in an external editor or IDE — VS Code,
  Cursor, Windsurf, Zed, Sublime Text, the JetBrains IDEs and more are detected
  automatically (installed apps, even without a CLI on `PATH`), text files can open in
  your OS's native editor, and in **Settings → Open with** you can browse for any other
  app, add custom ones, and set each editor's icon.
- **Agent monitoring.** Three layers — a precise local hook server, terminal-title
  inference, and process-tree detection — drive a per-state glyph (a sweeping
  **comet trail** while an agent works, a question bubble when it needs you, a
  pause when it's blocked on another system, a check when it's done), unread /
  done badges, and native idle notifications, so you always know where each agent
  stands without reading a legend.
- **Multi-agent orchestration.** A console with two surfaces: **Broadcast** routes a
  message to the agents you tick (individuals, whole types, or all), with
  backpressure; and a **run engine** (**Runs**) chains agents into a durable graph of
  steps — one step's output feeds the next, independent steps run in parallel,
  headless steps capture full output verified by exit code, and a step can pause for
  your approval. A **context picker** inserts a prior step's output into a prompt, and
  an **Examples** menu drops in ready-made runs. See
  [`docs/orchestration.md`](docs/orchestration.md).
- **AI-provider usage.** A **Providers** settings section shows **what your
  agents spent** — every model response the agents on this PC recorded, chats
  and terminal sessions alike, per day, agent and model, in cost or tokens — and
  how much of each plan is left — session / weekly / monthly windows (with
  resets), plan, account and credit — for **Codex, Claude, Copilot, Grok,
  Antigravity and OpenCode**. Both come from the bridge, which asks each
  provider's own CLI, so the app reads no credential and macOS never asks for
  Keychain access. A
  status-bar gauge surfaces the meters you pick. See
  [provider usage](./docs/providers.md).
- **Integrated developer browser.** A complete in-app browser in a right-side panel
  that temporarily hides the review panel and restores it on close only if it was
  previously open
  (a real system webview drawn inside the app window, so it loads any site and has
  real DevTools) to preview and debug what your agents build — `localhost` dev
  servers and any site — and to open the links they create. **Each workspace has
  its own browser**: a page stays in the workspace it was opened in, and an agent
  working in another worktree loads its page there, hidden, without disturbing
  yours. Links route by a policy you
  choose (in-app · system browser · ask); when allowed, agents open URLs in it
  automatically — and, through the **MCP server** registered on each agent uxnan
  launches (and only there — your agent configs are never touched), discover
  `browser_*` tools to open, read, use and screenshot what they build with no
  setup — their own local pages freely; other sites and anything that submits,
  deletes or signs in only with your approval. See
  [the integrated browser](./docs/browser.md).
- **A control surface for agents and shells.** The same MCP server gives every
  agent uxnan launches tools to read the app (`uxnan_status` — which also says
  how many agent slots the machine has left —, `project_list`, `worktree_show`,
  `terminal_list`, `agent_list`, `run_show`, `automation_show`), to show you
  things (`file_open`, in Uxnan's tab or in one of your own editors,
  `file_diff`, `terminal_reveal`, `app_focus`, and `view_render` to check a
  prepared agent view before showing it), to give a
  subtask its own worktree and agent (`worktree_create`, `terminal_create`),
  to talk to a running agent (`agent_send`, `agent_wait`, `terminal_read`) and
  to **coordinate a run of workers** — tasks, an agent of any installed kind
  per task in its own worktree, an inbox the coordinator is told about instead
  of polling, questions, stuck workers (`run_create`, `task_create`,
  `worker_start`, `inbox_check`, `question_answer`) — and to read a branch's
  change request, its CI and its review threads (`source_show`,
  `change_checks`, `change_threads`) — nothing to install. An agent you start
  anywhere else gets the same tools once and for good with
  `uxnan-cli mcp` (`claude mcp add uxnan -- uxnan-cli mcp`). From any shell,
  **`uxnan-cli`** (a separate small binary) does the same,
  and reaches the remote machines your projects live on:
  `uxnan-cli status`, `uxnan-cli terminal ls --json`, `uxnan-cli host ls`,
  `uxnan-cli host connect build-box` (it never asks for a credential — a host
  that needs one says so and stops), `uxnan-cli file diff
  src/app.ts --worktree branch:feat` — and any script on the same machine can
  post the same JSON-RPC. One catalog behind all of it, no shell access, no
  destructive git or filesystem entries by construction. See
  [the control surface](./docs/control-api.md) and
  [its API reference](./docs/control-api-reference.md).
- **Quick commands.** Program shell commands you run often and launch them from a
  top-bar **⚡** menu in the active worktree — or a project/worktree of your choice.
  Each command carries a scope (**global · project · worktree**, pruned with its
  project/worktree), substitution variables (`{worktree}` `{branch}` `{repo}` …),
  and, under advanced options, where it runs (a new tab or the focused terminal),
  whether it runs immediately or is only pre-typed, the working directory, and the
  shell. Opens with `Ctrl/⌘+Shift+P`.
- **Automations.** Recurring tasks that run **with uxnan closed**, in a working
  folder of their own (a repo or not). Each one drives a **graph of agent steps**:
  steps with no dependencies run at the same time, one that lists several waits
  for all of them, and a later agent can consume an earlier one's answer
  (`{{steps.s1.output}}` — or `{{prev.s1.output}}` to continue the previous run).
  A step counts as done only when its process exits 0. Saving one registers a task
  with your **operating system's own scheduler** (Task Scheduler · LaunchAgent ·
  systemd user timer), so uxnan keeps no clock of its own. Opens from the profile
  menu or `Ctrl/⌘+Shift+A`. See [automations](./docs/automations.md).
- **Pets.** An optional animated companion that mirrors what your agents are
  doing — working, needs you, ready, blocked — and jumps you to that agent's
  terminal when clicked. It watches your cursor while resting, hops when poked,
  runs whichever way you carry it, and floats over the whole desktop in its own
  always-on-top window by default (or stays a layer inside the app if you
  prefer).
  uxnan bundles two of its own — **Uxni** and **Nox** — and you can import more
  from `~/.codex/pets` or any folder
  (the format is Codex-compatible, so community packs load unmodified). Off by
  default; toggle it from the profile menu. See [pets](./docs/pets.md).
- **A welcome tour on first run that leaves you ready.** Seven short steps —
  chat or terminal, continuing on the phone; reaching this computer over the
  LAN, Tailscale or your own relay; agents working together with `uxnan-cli`;
  **turning on the agents found here**; **pairing your phone** with the QR of
  the bridge already running — ending with a checklist of what is set. It shows
  once per version of the tour and reopens from the profile menu → **Welcome tour**.
- **Personalization and internationalization.** Full custom theming with design
  tokens and light/dark modes, terminal profiles, per-agent launch settings and
  environment variables, a configurable launch shell, and a completely translated
  interface in **English and Spanish**.
- **In-app auto-updates.** Checks GitHub Releases on a chosen channel
  (**stable** or **nightly**), downloads new versions in the background, and
  installs on your terms — and because installing restarts the app (which stops
  running agents), it waits for agents to go idle or for your explicit go-ahead.
  See [updates & release channels](./docs/updates.md).

<details>
<summary><b>Diagram — the three-panel ADE, a worktree per task, layered monitoring</b></summary>

```mermaid
flowchart TB
  subgraph shell["Three-panel ADE shell"]
    sidebar["Projects & worktrees<br/>(sidebar)"]
    center["Terminals · diffs · files<br/>(center, splits + tabs)"]
    agents["Agents & orchestration<br/>(status panel)"]
  end

  subgraph work["A worktree per task"]
    w1["worktree A<br/>terminal + agent"]
    w2["worktree B<br/>terminal + agent"]
    w3["worktree C<br/>terminal + agent"]
  end

  subgraph mon["Agent monitoring (3 layers)"]
    l1["Layer 1 — local hook server (axum)"]
    l2["Layer 2 — terminal-title (OSC)"]
    l3["Layer 3 — process-tree detection"]
  end

  sidebar --> work
  work --> center
  work --> mon
  mon --> agents
```

</details>

## Platform support

Uxnan Desktop is cross-platform by construction — Tauri 2 targets Windows, macOS
and Linux — but **all current testing has been carried out directly on Windows**.
The full state is recorded honestly, per platform and per feature, in the
[platform support matrix](docs/platform-support.md) (machine-readable source in
`tests/platform-support.json`, checked by the test suite and gating releases).

- **Windows** — actively developed and tested; this is the exercised platform
  today (matrix level: `smoke`, with several features at `validated`).
- **Linux** — expected to work and built in CI, but not yet exercised end-to-end
  by the maintainer. If you run it on Linux, your feedback and recommendations are
  genuinely welcome; please open an issue or a discussion so the experience can be
  hardened.
- **macOS** — **experimental, unsigned builds are now produced** (separate Intel
  and Apple Silicon `.dmg`s, ad-hoc-signed). Because they aren't notarized, macOS
  flags them as from an "unidentified developer", so you authorize the app once by
  hand — see the [macOS install guide](docs/install-macos.md). It hasn't been
  validated on real hardware by the maintainer yet, so treat it as experimental;
  you can also [build it yourself](docs/build.md), and issues/PRs that improve the
  macOS installers (or help non-technical users) are very welcome.

The remaining roadmap phase is **Phase 6 (bridge integration / mobile pairing)**,
which is *optional for standalone use*. Most of it is in: the installer carries
the bridge and runs it as your service from the first launch, **chat tabs** run agent conversations on the bridge next to your
terminals — the same conversations Uxnan Mobile shows, live in both — phones are
paired, renamed and unpaired from the Bridge window and Settings, and a session
moves between a terminal and a chat ([docs/chat.md](docs/chat.md)). Still to
come: a live run of the bundled bridge's first launch and update as a real
service on every OS, and a live view on the phone of a session running in a
desktop terminal.
The detailed implementation status (phases, test counts, pre-release gaps) lives
in [`FOR-DEV.md`](FOR-DEV.md).

## Docs

Detailed docs live in [`docs/`](./docs/):
[development & running in debug](./docs/development.md) ·
[release builds & packaging](./docs/build.md) ·
[installing on macOS (experimental)](./docs/install-macos.md) ·
[platform support matrix](./docs/platform-support.md) ·
[testing & verification](./docs/testing.md) ·
[end-to-end tests](./tests/e2e/README.md) ·
[resource benchmarks](./docs/resource-benchmarks.md) ·
[resource monitoring (in-app)](./docs/resource-monitoring.md) ·
[resource mode (presets & degradation)](./docs/resource-mode.md) ·
[architecture orientation](./docs/architecture.md) ·
[design tokens](./docs/design-tokens.md) ·
[theming & appearance](./docs/theming.md) ·
[internationalization (i18n)](./docs/i18n.md) ·
[agent launch & configuration](./docs/agent-launch.md) ·
[chat tabs & the bridge connection](./docs/chat.md) ·
[the bridge Uxnan carries (bundled runtime)](./docs/bridge-runtime.md) ·
[agent views in chat](./docs/agent-views.md) ·
[remote hosts over SSH](./docs/remote-hosts.md) ·
[worktree locations](./docs/worktrees.md) ·
[file tree & search](./docs/file-tree.md) ·
[file viewer](./docs/file-viewer.md) ·
[provider usage statistics](./docs/providers.md) ·
[multi-agent orchestration](./docs/orchestration.md) ·
[automations (unattended, recurring)](./docs/automations.md) ·
[agent hooks (precise states)](./docs/agent-hooks.md) ·
[control surface (MCP tools & `uxnan-cli`)](./docs/control-api.md) ·
[control API reference (every entry, generated)](./docs/control-api-reference.md) ·
[integrated browser](./docs/browser.md) ·
[keyboard shortcuts](./docs/keyboard.md) ·
[GitHub and GitLab](./docs/source-providers.md) ·
[GitLab sandbox runbook](./docs/gitlab-sandbox-runbook.md) ·
[GitHub validation status](./docs/github-validation.md) ·
[GitHub sandbox runbook](./docs/github-sandbox-runbook.md) ·
[pets (animated companions)](./docs/pets.md) ·
[updates & release channels](./docs/updates.md) ·
[diagnostics & the app log](./docs/diagnostics.md) ·
[Windows junctions & Redirection Guard](./docs/windows-junctions.md).

The full product/engineering specification is in
[`architecture/`](architecture/00-index.md).

## Layout

```
uxnandesktop/
├── architecture/          # Spec (source of truth) — Phase 0-5+S status; Phase 6 pending;
│                          # remote hosts over SSH in 02g (phases 0-1, 3 and 4 done)
├── docs/                  # Task-focused docs (install, build, test, i18n, hooks, ...)
├── src/                   # SvelteKit frontend (SPA)
│   ├── app.css            # Tailwind v4 + shadcn-svelte tokens
│   ├── lib/
│   │   ├── api.ts         # typed wrappers over Tauri commands
│   │   ├── types.ts       # TS mirror of the Rust model
│   │   ├── state/         # reactive Svelte 5 stores (runes)
│   │   ├── i18n/          # EN/ES translations
│   │   ├── components/    # shadcn-svelte primitives + app components
│   │   └── ...            # diff.ts, clipboard.ts, agentCatalog.ts, etc.
│   └── routes/            # +layout.svelte, +page.svelte (three-panel shell)
├── src-tauri/             # Rust backend (a Cargo workspace)
│   ├── crates/
│   │   ├── control-protocol/  # the control catalog, envelope, discovery, selectors (no Tauri)
│   │   ├── uxnan-cli/         # the console client, built with the app
│   │   ├── workspace-engine/  # terminals, their screen model, files, git, folder watching and the agents' hook installer — this machine's and a host's (no Tauri)
│   │   ├── host-protocol/     # the frames and calls between the app and a host's daemon
│   │   └── uxnan-host/        # the daemon on a remote host: owns its terminals across disconnects
│   └── src/
│       ├── lib.rs         # Tauri builder, state wiring, command registration
│       ├── main.rs        # entrypoint
│       ├── model.rs       # AppData / RepoData / WorktreeData / settings
│       ├── persistence.rs # atomic JSON (write-rename) + 5 rotating backups + migrations
│       ├── state.rs       # AppState (RwLock<AppData> + PersistenceManager)
│       ├── commands.rs    # Tauri commands (git, pty, worktree, browse, agent, ...)
│       ├── pty.rs         # portable-pty manager
│       ├── git.rs         # the engine's git (CLI + git2 fast path), re-exported
│       ├── target.rs      # execution-target identity (local / ssh:<host>) + fencing
│       ├── ssh/           # remote hosts: config, dial (route), conn, auth, secrets,
│       │                  # hostkey, registry, engine + terminals (the host engine),
│       │                  # inventory, shellkind, pty, browse, sftp, git
│       ├── control/       # the control surface: the one local server (hook, browser,
│       │                  # MCP, JSON-RPC routes), catalog dispatch, services, the
│       │                  # window bridge and the discovery file
│       ├── hooks.rs       # what a hook report means (Layer 1 agent monitoring)
│       ├── agent_hooks.rs # the engine's hook installer, re-exported (+ profile repointing)
│       ├── procscan.rs    # foreground-job agent detection (Layer 3), the engine's, re-exported
│       ├── launchenv.rs   # per-terminal identity: scrubbed from this process + every child
│       ├── power.rs       # keep-awake for terminal agents (bridge's shared setting)
│       ├── browse.rs      # in-app directory picker
│       ├── fs.rs          # file read/write for the center editor
│       ├── fswatch.rs     # filesystem watcher (file-tree auto-refresh)
│       ├── repowatch.rs   # each local project's git directory → `git:repo-changed`
│       ├── pets.rs        # pet library: Codex-format manifests + validating import
│       ├── which.rs       # agent/shell install detection
│       └── error.rs       # AppError / CommandError
├── components.json        # shadcn-svelte config
└── package.json
```

## Develop

Prereqs: Node ≥ 18, Rust (stable), and the Tauri 2 system deps (WebView2 on
Windows). This sub-project uses **npm** (the machine's home `pnpm-workspace.yaml`
makes `pnpm install` no-op here).

```bash
cd uxnandesktop
npm install            # frontend deps
npm run check          # svelte-check (type check)
npm test               # Vitest unit tests (pure logic)
npm run build          # build the SPA → build/  (required by `cargo build`'s generate_context!)
npm run tauri dev      # run the desktop app (compiles Rust on first run)
```

Backend (from `src-tauri/`):

```bash
cargo test             # backend unit tests
cargo clippy --all-targets
cargo fmt
```

For a frontend-only browser flow (no Tauri shell): see
[`docs/development.md`](./docs/development.md).

## Conventions

- Rust: `snake_case` fns, `PascalCase` types, `Result` + `thiserror`, async I/O
  on Tokio, tests in-file with `#[cfg(test)]`.
- Svelte 5: runes (`$state`/`$derived`/`$effect`), `PascalCase.svelte`
  components, `camelCase` members.
- Tailwind: utility-first, dark via the `.dark` class, tokens in `app.css`.
- Commits: Conventional Commits with desktop scopes (`rust`, `svelte`,
  `terminal`, `git`, `agent`, `tauri`, `bridge-embed`, `ui`, `config`).
