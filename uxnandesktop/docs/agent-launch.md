# Agent launch & configuration

![Shell](https://img.shields.io/badge/default_launch_shell-cmd_on_Windows-0a0a0a?style=for-the-badge)
![Env](https://img.shields.io/badge/per--agent-env_vars-2ea44f?style=for-the-badge)
![Quoting](https://img.shields.io/badge/arguments-shell--aware_quoting-blue?style=for-the-badge)

How to register CLI coding agents in the ADE and tune **how** they launch:
per-agent **environment variables**, the **shell** they run in (Command Prompt by
default on Windows), **auto-launch** when you create a worktree, and the
**shell-aware quoting** that keeps arguments intact.

For getting **precise** working/done states out of an agent, see
[agent hooks](./agent-hooks.md). For driving several agents at once, see
[orchestration](./orchestration.md).

> **TL;DR.** **Settings → Agents**:
> - **Add** an installed agent from the catalog, or **Add custom agent**.
> - Per agent, set its **command**, **arguments**, **Launch in** (shell),
>   **Environment variables**, whether **workers a coordinator starts** run in
>   the CLI's automatic mode, and **logo**.
> - **Default agent** auto-launches into new worktrees; **Agent launch shell**
>   picks the default shell agents run in (Command Prompt on Windows by default).

---

## Registering agents

In **Settings → Agents**:

- **Available agents** lists the known catalog (Claude Code, Codex, Antigravity,
  OpenCode, …). The ADE detects which are **installed** on your `PATH`; click the
  **+** to add an installed one. **Add all installed** adds them in one click.
  Detection re-runs each time you open the pane, and the **refresh** button in the
  agents header re-runs it on demand — so an agent installed (or uninstalled)
  while uxnan is open appears (or disappears) without restarting the app.
- **Add custom agent** registers anything else by hand (a command on your `PATH`,
  or an absolute path to a script — e.g. a [hook wrapper](./agent-hooks.md)).

Each agent's logo resolves in a chain: a custom image you set → the agent's
mark shipped with the app → a generic glyph. **Every mark ships with the app and
nothing is fetched**, so logos render offline: the marks are the repository's
single set in `assets/agents/` — the same files the site and the root READMEs
show — copied into `static/agents/` (git-ignored) by
`scripts/sync-agent-marks.mjs`, which the `predev` / `prebuild` scripts run.

Four agents keep a drawn SVG — Claude Code, Codex, OpenClaude and Zero
(`DRAWN_MARKS` in `src/lib/agentCatalog.ts`); every other one is its vendor's
favicon, vendored as a PNG from its catalog `favicon` domain by
`web/scripts/fetch-agent-favicons.mjs`. So **a new catalog entry needs its
`favicon` domain and one run of that script** (which writes
`assets/agents/<logo>.png`); a test fails while any catalog agent has no file
there. A drawn mark in a single dark colour (Codex uses `currentColor`, which an
`<img>` resolves to black) sets `mono: true` in the catalog, and `AgentLogo`
inverts it on dark themes so it reads white there and stays dark on light ones —
favicons and custom logos are never inverted, because their colours are not
ours to flip.

Each agent profile has:

| Field | What it does |
|---|---|
| **Name** | Display name (e.g. *Claude Code*). |
| **Command** | The executable to run (e.g. `claude`). |
| **Arguments** | Space-separated args (e.g. `--model opus`). Quoted automatically — see [quoting](#argument-quoting). |
| **Launch in** | The shell this agent runs in. *Default agent shell* = the global setting below; or pin a specific terminal profile. |
| **Environment variables** | Extra env set on the agent's shell — see [below](#per-agent-environment-variables). |
| **Access when launched** | Read-only: what a launch of this agent carries for the shared access mode — see [below](#access-for-new-agents). |
| **Logo** | Optional custom image; otherwise the catalog logo resolves from the command. |

Launch an agent from the **Bot menu** on any project or worktree header in the
left sidebar, or have one launch automatically (see
[auto-launch](#auto-launch-on-worktree-create)).

---

## Per-agent environment variables

Each agent can carry its own environment variables, set on the shell it launches
in (and therefore inherited by the agent process). Use them for model overrides,
proxies, API hosts, feature flags — anything the agent reads from the environment.

**Set them:** Settings → Agents → expand an agent → **Environment variables** →
**＋ Add variable**, then fill the `NAME` and `value` boxes. Remove a row with the
**✕**.

Examples:

| `NAME` | `value` | Effect |
|---|---|---|
| `ANTHROPIC_MODEL` | `claude-opus-4-8` | Pin the model an agent uses. |
| `HTTPS_PROXY` | `http://127.0.0.1:8080` | Route the agent through a proxy. |
| `NO_COLOR` | `1` | Disable ANSI color in the agent's output. |

Notes:

- Variables apply **at launch** — relaunch the agent after changing them.
- They're scoped to **that agent's** terminals, not your other terminals.
- The ADE's own hook variables (`UXNAN_HOOK_URL` / `UXNAN_HOOK_TOKEN` /
  `UXNAN_AGENT_ID`) always **win** over a variable you set with the same name, so
  you can't accidentally break [hooks](./agent-hooks.md).
- Blank names are ignored.

---

## Access for new agents

How much a new agent may do before it asks is **one setting**: Settings →
Agents → **Access for new agents** — *Request approval*, *Approve for me*,
*Full access* or *Plan only*. It is the bridge's shared setting
(`BridgeSettings.accessMode`): the phone shows and changes the same value (PC
details), so does `uxnan-bridge config set accessMode <mode>`, and it reaches
every way an agent starts:

- a new chat, on this machine or the phone (the bridge resolves it to a mode
  that agent offers);
- **every agent launched in a terminal** — the Bot menu, the launcher, the New
  worktree dialog, a session reopened from a chat, an agent the control surface
  opens — as that CLI's **own launch flag**, added after the profile's own
  arguments (or, for the CLI that reads it from the environment, next to the
  profile's own variables);
- the workers a coordinator starts (see below).

Without a bridge the row is disabled and the launches follow the setting's
default, *Approve for me*. Full access is never the default: a person turns it
on. A chat can still change its own mode afterwards, up or down.

What each mode becomes on each CLI's terminal (`src/lib/agentAccess.ts`,
verified against each installed CLI's `--help` on 2026-12-06):

| CLI | Request approval | Approve for me | Full access | Plan only |
|---|---|---|---|---|
| `claude` | `--permission-mode default` | `--permission-mode auto` | `--dangerously-skip-permissions` | `--permission-mode plan` |
| `codex` | `--sandbox read-only --ask-for-approval on-request` | `--approve-for-me` | `--dangerously-bypass-approvals-and-sandbox` | `--sandbox read-only --ask-for-approval never` |
| `grok` | `--permission-mode default` | `--permission-mode auto` | `--permission-mode bypassPermissions` | `--permission-mode plan` |
| `agy` | — | `--mode auto` | `--dangerously-skip-permissions` | `--mode plan` |
| `opencode` | — | — | `--auto` (OpenCode 2) | — |
| `zero` | *(its TUI starts asking)* | — | `--skip-permissions-unsafe` | — |
| `pi` | — | — | `--approve` | `--tools read,grep,find,ls` |

The approve-for-me tier of the other catalog CLIs (`qwen`, `ante`, `kimi`,
`devin`, `goose` by `GOOSE_MODE`; the edits-only `command-code`, `vibe`, `omp`,
`autohand`) is kept from their own reference documentation.

A CLI with **no flag for the chosen mode** never gets more access than chosen:
it starts in the most permissive mode it has a flag for that asks more (Zero
under *Approve for me* starts asking), or, with none, as it is configured
(OpenCode under *Approve for me*). Each agent's row in Settings → Agents says
which — *Access when launched*, with the flag it adds.

Notes:

- A profile whose **arguments or environment already pick a mode** — a plan
  mode, a bypass, an allow-list, a sandbox — is left alone whatever the setting
  says: you decided. That is the per-agent override.
- A flag applies **at launch**: an agent already running keeps the mode it
  started in.

### Workers a coordinator starts

A worker a coordinator starts through the control surface (`worker/start`,
`uxnan-cli worker start`) has nobody at its terminal to click "Allow", so it
**never starts in a mode that waits for a person**: *Request approval* becomes
*Approve for me*, the CLI's reviewed automatic tier (or its edits-only tier —
shell and MCP still prompt, the coordinator reads the screen and answers, and
its receipt says `partial`). Any other shared mode — Full access included —
reaches the worker as it is. The coordinator can launch one in the shared mode
as it is with `--attended` (`unattended: false`); a terminal or a worktree an
agent opens (`terminal/create`, `worktree/create`) is attended unless that call
asks with `unattended: true`. The receipt is in
[`control-api.md`](./control-api.md) → *Unattended launches*.

---

## Agent launch shell

Agents run **inside an interactive shell** (so `PATH`/`PATHEXT` shims like
`claude.cmd` / `codex.ps1` resolve). You control which shell:

- **Per agent** — the agent's **Launch in** field. *Default agent shell* uses the
  global setting; or pick a specific terminal profile.
- **Globally** — **Settings → Agents → Agent launch shell** sets the default for
  every agent that doesn't pin its own.

The global default is **Smart default**, which means:

- **Windows → Command Prompt (`cmd.exe`).** Agent CLIs start faster and quote more
  predictably under cmd than under PowerShell (whose default execution policy and
  quoting rules trip up some npm-installed shims). This is the recommended
  default.
- **macOS / Linux → your default terminal profile** (your login shell).

The picker names whichever of those it resolves to on *this* machine —
*Smart default — zsh (login shell)* on a Mac, *Smart default — Command Prompt*
on Windows — rather than stating one platform's answer everywhere.

Prefer PowerShell, Git Bash, WSL, or a specific profile? Pick it in **Agent launch
shell** — or pin it on individual agents via **Launch in**. (Manage the available
shells in **Settings → Terminal → Profiles**.)

> This only affects **agent** launches. Plain terminals you open yourself still
> use **Settings → Terminal → Default profile**.

---

## Auto-launch on worktree create

You don't have to launch an agent by hand for every new branch:

- **Settings → Agents → Default agent** picks an agent to **auto-launch whenever
  you create a worktree**. Leave it on **None** to never start one automatically.
- The **New worktree** dialog pre-selects that default but lets you **override it
  per worktree** — choose a different agent, or **None** for that one worktree.
- The project card's **"+" launcher** takes a different route: when its target is
  **New worktree**, the **"What to open" selection is the only source of truth** —
  the default agent is deliberately *not* auto-launched, so you get exactly the
  terminals / profiles / agents (one or several) you ticked, and nothing if you
  ticked nothing.

When the worktree is created, the chosen agent starts in its own terminal in that
worktree, using the launch shell and env vars from its profile.

---

## Argument quoting

You don't need to quote agent arguments yourself. The ADE builds the launch
command line and **quotes each argument for the shell it lands in** — PowerShell,
Command Prompt, or POSIX — so arguments with **spaces or special characters**
survive intact. For example an argument `fix the bug` is sent as `'fix the bug'`
in a POSIX shell and `"fix the bug"` under cmd. Just type the raw values in the
**Arguments** field (space-separated); the ADE handles the escaping.

---

## OpenCode 2

With **OpenCode 2** installed, the ADE launches it as `opencode --standalone`
(a resumed session too: `opencode --session <id> --standalone`). You don't add
it and you don't see it in your profile — it is appended at the moment the
launch line is typed, like the MCP flags, whether or not the agent tools are on.

Why: OpenCode 2's TUI is only a client. A bare `opencode` talks to a
**background service shared by every OpenCode on the machine**, which outlives
the tab and runs the agent with the environment of whichever terminal started it
first. Everything a uxnan launch hands the agent through its tab's environment —
the terminal id its status reports carry, the hook server, the MCP tools — would
then belong to one tab for all of them, and go stale when uxnan restarts.
`--standalone` gives the launch a **private server**, child of the TUI in the tab,
with that tab's environment; it ends with the tab. It is the same shape OpenCode 1
always had: its server lived inside the TUI.

- **Only for 2.** The ADE reads `opencode --version` to decide: OpenCode 1 has no
  such flag and refuses to start with it. It asks the `opencode` a terminal would
  run — the first on `PATH`, and on Windows its runnable `.exe` / `.cmd` rather
  than the extension-less shim npm puts beside it — so two installs cannot
  disagree about which one the tab launches. The answer is cached against the
  binary and re-read when it changes, so upgrading OpenCode while the app is open
  is picked up at the next launch.
- **Your profile wins.** Arguments that already choose where OpenCode's server
  runs — `--standalone` itself, or `--server <url>` — leave the line alone.
- **The cost is memory**, measured on macOS with OpenCode 2.0.16: a standalone
  launch is about **585 MB** (TUI 183 MB + its server 401 MB) against about
  **175 MB** per TUI on the shared service plus **~470 MB** for the service once.
  Startup is the same (first frame 1.29 s vs 1.13 s). Sessions are stored on
  disk either way, so history and `--session <id>` work in both.
- **What you don't get:** following the same live session from another OpenCode
  client (its desktop or web app) attached to the shared service.
- **Platforms.** Nothing here is platform-specific — the flag, the version check
  (`PATHEXT`-aware on Windows) and the reporter are the same code on Windows,
  macOS and Linux, and their tests run on all three CI runners. The real
  OpenCode runs behind these notes (1.17.20 – 2.0.16, turns, permissions,
  sub-agents, the memory figures) were made on **macOS**; a Windows or Linux run
  that differs belongs here.
- **An `opencode` you type yourself** in a uxnan terminal still uses the shared
  service. It runs normally, but its tab gets no precise status (the reporter
  stays silent in the shared service rather than report as the wrong tab) and no
  MCP tools — see [agent hooks](./agent-hooks.md) → *OpenCode 1 and OpenCode 2*
  and [browser](./browser.md) → *How it connects*.

---

## Sessions named at launch

For the CLIs that accept a caller-chosen session id, the ADE picks one and adds
it to the command line it launches — `claude --session-id <uuid>`,
`grok --session-id <uuid>`, `pi --session-id <id>` — and stamps it on the
terminal tab straight away. That is what lets the tab come back after a restart
**even if you never wrote a message**: session capture through hooks only learns
an id once the agent has done something. Codex and OpenCode expose no such flag
and stay hook-captured; so does **Antigravity** since `agy` 1.2, whose
`--conversation <id>` only *resumes* — an id it has never seen gets
`warning: conversation "<id>" not found` and a new conversation under an id of
its own (verified in the TUI and headless on 1.2.7), so naming one at launch
stamped an id the agent never used.

Your own arguments always win: if they already choose a session (`--resume`,
`--continue`, `--session`, `--session-id`, `--fork`, `--conversation`, …) the
command line is left exactly as you configured it. Turn the behavior off in
**Settings → Agents → Name agent sessions at launch** (on by default) — the only
cost of leaving it on is one extra flag in the launched command.

How a named session is reopened — and how one is captured for the CLIs that
can't be told an id — is in [`agent-hooks.md`](agent-hooks.md#reference).

---

## Model lists (Claude): asked of the CLI

Most agent CLIs enumerate their own models and the ADE asks them directly
(`opencode models`, `agy models`, `grok models`, `pi --list-models`,
`codex app-server` `model/list`). A discovered list is only as stable as that
CLI's output format: `agy models` changed shape between 1.1.4 and 1.1.13, from a
bare id per line to a progress line plus `<id>⟨TAB⟩<label>` columns, which left
`parse_agy_models` returning **nothing** — a picker with no Antigravity model
reads as "not signed in", not as a parser that fell behind. The id column is the
`--model` routing key (it carries the reasoning tier, so no `--effort` is
passed) and the label is what the picker shows. **The bridge parses the same
output** for the phone's picker
([`../../bridge/docs/agents.md`](../../bridge/docs/agents.md)), so re-capture the
real output and fix both apps in the same change set.

**Claude Code lists its models itself**, on the stream-json `initialize`
control request — the same one the bridge asks — answered without running a
turn or spending a token (verified on claude 2.1.293).
`aicommit::claude_models` asks it and
[`parse_claude_initialize_models`](../src-tauri/crates/workspace-engine/src/agentcli.rs)
keeps the **concrete** models for the pickers in **Settings → AI commit** and
**Settings → GitHub → AI PR body**: the model each alias (`opus`, `fable`, …)
runs today, then the concrete ids the CLI lists, under the CLI's own labels.
The aliases themselves and the CLI's `default` entry are left out — a commit
message names the exact model that wrote it, and the picker offers
**Default** itself. A CLI that never answers is an error, not an empty list.

There is no table to maintain: a new Claude model appears in the picker the
moment the installed CLI lists it, for the accounts that can use it. The phone
and the chat get the bridge's list, where those current models appear by their
alias instead; in both, the older ids fold under *Older models*
([`../../bridge/docs/agents.md`](../../bridge/docs/agents.md) → *Claude Code
models*). Whether a model takes `--effort` and its context window come from the
CLI as well; only its **price** is hand-kept, in the bridge
(`bridge/src/usage/usage-prices.ts` → `CLAUDE_PRICES`).

---|---|---|
| Desktop Claude | `uxnandesktop/src-tauri/crates/workspace-engine/src/agentcli.rs` → `CLAUDE_MODELS` | the ADE's AI commit-message / PR-body pickers |
| Bridge Claude | `bridge/src/daemon-config.ts` → `DEFAULT_DAEMON_CONFIG.agents['claude-code'].models` | the mobile app's model picker (`agent/models`) |

Keep the **same ids, labels and order** across a pair, newest/most capable first.
Use canonical ids only: never append a date suffix or a routing variant (`…[1m]`,
`…-fast`) to a concrete id, and never put a bare `fable`/`opus`/`sonnet`/`haiku`
alias in a desktop table — it pins an exact version so a generated commit message
stays reproducible. The bridge documents the same rule from its side in
[`bridge/docs/agents.md`](../../bridge/docs/agents.md).

**The desktop half is only the picker; the bridge half is more.** Because this
table feeds commit-message and PR-body drafting, it carries ids and labels only.
Everything else about a model — whether it takes `--effort`, its context window,
its price — lives in the bridge (`claudeTakesEffort` / `claudeContextWindow` /
`CLAUDE_RATES`), and a new generation that changes any of them lands there in
the same change set. Haiku 5.5 is the case that made this explicit: it arrived
with 1M context and `supportsEffort`, where every earlier Haiku had 200K and
neither, so "the Haiku family" stopped being a rule and both became the single
exception `claude-haiku-4-5`.

---

## Conversation names

A session's card and tab show a generated name instead of the first words the
user typed, so two sessions opened with a similar phrase stay distinguishable.
It runs in `src-tauri/src/convtitle.rs` through the same one-shot headless runner
as the AI commit message — no provider API and no keys, just the agent's own CLI
under the account it is already authenticated with.

**Neither run leaves a session behind where the CLI allows it**
(`agentcli::no_session_args`): Claude Code `--no-session-persistence`, Codex
`--ephemeral`, pi `--no-session`, each verified on 2026-09-27 to write no
transcript. Otherwise every name and commit message would be kept like a
conversation — in the CLI's own resume picker and in the bridge's session list.
OpenCode, Grok, Zero and Antigravity have no such flag; the bridge recognizes
their runs by how the prompt opens, and the list of openings lives in
`shared/src/agents/one-shot.ts`, which a desktop test reads so a reworded prompt
here fails instead of leaking back.

**The input is the session's terminal transcript**, not the prompt. That is a
deliberate correction: measured against a real run of all seven agents, only
`claude` reports a prompt or a reply through the hook (`codex`, `opencode` and
`pi` send empty strings), so a prompt-shaped input named two agents and silently
skipped the rest. The transcript is the one material every agent has. It is
clipped to its **tail**, because a terminal opens with a banner and the
conversation is at the bottom — clipping from the front would hand the model the
boilerplate and cut off the task.

Two agents need care beyond that:

- **Antigravity reports as `antigravity` but its CLI is `agy`.** The hook kind
  and the runnable id are different vocabularies; mapping between them is what
  makes its naming work at all.
- **Zero emits no hook**, so it is named from its own poll instead. Its
  `"ACP session"` label is a placeholder Zero writes itself, not a misread.

Naming happens **once per session** and is best-effort: a missing CLI, no credit
or a timeout leaves the existing label alone and is not retried, because a retry
loop would spend real quota on a cosmetic feature. A hand-renamed tab always
wins.

Each agent names on the cheapest model we can name for it (`title_model`);
anything else runs on its CLI default rather than guessing an id the CLI would
reject. Verify a new id against the account's real `model/list` — a wrong one is
not a cosmetic mistake, the run fails and the session silently keeps its label.

**Cheapest means measured, not smallest-sounding.** Codex names on
`gpt-5.6-luna`, not the `mini` tier: Luna is cheaper on both halves of the bill
($0.20/$1.20 per 1M tokens against $0.75/$4.50) *and* spent fewer tokens naming
the same conversation (13.4k vs 18.3k) — about 5× cheaper per title. Where the
CLI separates the reasoning tier from the model id, that tier is pinned too
(`title_effort_args` → `-c model_reasoning_effort=low`), because Luna's own
default is `medium` and thinking tokens are what would undo the saving. Claude's
`haiku` already carries its tier in the id; Antigravity's model is not pinned at
all — `agy` 1.3.x retired the old id — but read from `agy models`: the lowest
tier of a flash family (`agy_title_model`, the same rule as the bridge).

**Every id here has a twin in the bridge**, which names the phone's
conversations (`claude-adapter.ts` `TITLE_MODEL`, `codex-adapter.ts`
`CODEX_TITLE_MODEL`, `antigravity-adapter.ts` `ANTIGRAVITY_TITLE_MODEL` — see
[`../../bridge/docs/agents.md`](../../bridge/docs/agents.md)). Move both halves
in the same change set, or one app keeps paying for a tier the other dropped.

**On the wait.** Measured on Windows: CLI startup is ~140 ms, the floor for any
model round-trip is ~3.3 s, and a full transcript names in ~7.5–9 s. Shrinking
the transcript does *not* speed it up (1800 / 900 / 500 chars all land in the
same range) and makes the title worse — at 500 chars it lost the subject
entirely. The time is the model's, so the input stays at the size that names
best.

---

## See also

- [Orchestration](./orchestration.md) — drive multiple running agents at once.
- [Control surface](./control-api.md) — the workers a coordinator starts, and
  their unattended launch.
- [Agent hooks — precise states](./agent-hooks.md) — `working`/`waiting`/`done`
  indicators and tighter orchestration backpressure.
- Spec: [`architecture/02d-agent-monitoring.md`](../architecture/02d-agent-monitoring.md).
