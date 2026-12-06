# Desktop — testing & verification

![Backend](https://img.shields.io/badge/backend-cargo_test_%2B_clippy_%2B_fmt-000000?style=for-the-badge&logo=rust&logoColor=white)
![Frontend](https://img.shields.io/badge/frontend-svelte--check_%2B_Vitest-FF3E00?style=for-the-badge&logo=svelte&logoColor=white)
![E2E](https://img.shields.io/badge/E2E-WebdriverIO_%2B_tauri--driver-EA5906?style=for-the-badge)

The quality gates to run before considering a change done (AGENTS.md requires
compile + tests + lint/format clean, and a real UI flow for UI changes).

## The layers

Five, each with a job the one below it cannot do. The point of the split is
speed: almost everything is provable in a layer that costs milliseconds, so the
expensive layers stay small enough to remain trustworthy.

| | Layer | What it proves | Runner | Gate |
|---|---|---|---|---|
| **L0** | static | it compiles and lints | `npm run check`, `cargo clippy`, `cargo fmt` | required |
| **L1** | unit | pure logic is correct | `npm run test:node`, `cargo test` | required |
| **L2** | component | a Svelte component behaves | `npm run test:dom` | required |
| **L3** | backend integration | real files, real git, real processes | `cargo test --test *`, `npm run test:node` | required |
| **L4** | end to end | the whole app actually works | `npm run test:e2e` | manual (Windows) |
| **L5** | real compatibility | accounts, signed artifacts, physical machines | by hand | checklist |

What is covered at which layer — **and what is not** — is
[`../tests/quality-matrix.json`](../tests/quality-matrix.json), a machine-readable
file checked against the repository by `tests/quality-matrix.test.mjs`: a flow
that claims a layer must cite a file that exists, and a partially covered flow
must state its gap. Every plan that adds a feature updates its row.

## Backend (Rust)

```bash
cd uxnandesktop/src-tauri
cargo test --workspace         # unit + integration tests, app + the two control crates
                               # (on Windows/MSVC, build.rs embeds windows-test-manifest.xml
                               #  into the test binaries — see the note in that file)
cargo clippy --workspace --all-targets   # lints — must be warning-free
cargo fmt --all --check        # formatting — must be clean (run `cargo fmt --all` to fix)
```

**Windows-only code from a Mac or Linux.** A `#[cfg(windows)]` module never
compiles on the host, so a wrong `windows_sys` import path only shows up on the
Windows CI leg. Type-check it locally first — the control crates need no linker:

```bash
rustup target add x86_64-pc-windows-msvc            # once
cargo clippy --target x86_64-pc-windows-msvc -p uxnan-control-protocol -p uxnan-cli --all-targets
```

(`uxnan_control_protocol::private`, the owner-only DACL of `control.json`, is
the module this catches; the app crate's own Windows paths — `control::cli`'s
registry edit — need the full Windows toolchain and stay with CI.)

Unit tests live in-file under `#[cfg(test)]` (e.g. `model.rs`, `persistence.rs`,
`pty.rs`, `control/` (the catalog dispatch, the two
gates and end-to-end RPC/MCP over a real socket), `hooks.rs`, `agent_hooks.rs`, `procscan.rs`,
`launchenv.rs`, `updater.rs`, `which.rs`, `pets.rs`, `datadir.rs`);
**integration** tests go in
`src-tauri/tests/` and may use only the crate's public surface, which is what
keeps them integration tests rather than unit tests with a longer path —
`automations_store.rs` (10 tests) drives the store against a real `TempDir`:
round-trip across a process boundary, seed-once, a truncated file degrading
instead of panicking, nothing written outside its own root, and a path with
spaces and non-ASCII characters; `resources_processes.rs` (3 tests) drives the
resource monitor against **real spawned process trees** — live attribution, the
start-time probe agreeing with the full table read, and the orphan flow (owner
closed, child survives, cleared when it ends); `launch_env.rs` (1 test) proves a
**real spawned child** cannot see the terminal identity this process inherited —
it dumps the child's environment before and after the scrub, so the first half
proves the leak exists and the second proves it is closed; `github_cli.rs` (13 tests) drives the
**production GitHub layer through real child processes** — a scripted stand-in
`gh` on `PATH` answers with the shapes recorded in
`tests/fixtures/github/mutation-outcomes.json` (each with its provenance), so
merge refusals, degraded environments (signed out / offline / rate-limited /
truncated JSON / old gh), the Windows `.cmd` resolution path and the
non-interactive env all run for real with no network; `gitlab_cli.rs` (6 tests)
does the same for the **GitLab adapter** with a stand-in `glab` (merge argv and
environment — TLS verification forced on, host variables removed —, a merge
refused without its head commit, the CLI's own errors, a signed-out status and a
missing `glab`); `github_live.rs`
holds the **supervised live suite** (every test `#[ignore]`, armed only by
`UXNAN_GH_SANDBOX` naming the allowlisted sandbox — its 3 non-ignored tests
prove the guard refuses everything else; procedure in
[`github-sandbox-runbook.md`](github-sandbox-runbook.md)); and `gitlab_live.rs`
is its GitLab twin (7 ignored tests against a private sandbox project, armed
only by `UXNAN_GITLAB_SANDBOX`; its 3 non-ignored tests are the guard;
procedure and findings in [`gitlab-sandbox-runbook.md`](gitlab-sandbox-runbook.md)). **1,257 backend tests**
in total — 784 unit tests in the app crate, 24 in `uxnan-control-protocol`, 4
in `uxnan-control-client`, 19 in `uxnan-cli`, 321 in `uxnan-workspace-engine` (its git — libgit2 answers held to the CLI's —, the folder and git-directory watchers against the real platform watcher, libgit2 fast path, worktree placement and cleanup, and the headless runner and an automation's gate among them), 5 in `uxnan-host-protocol`, 39 in
`uxnan-host` (29 against the real daemon over its socket — a headless agent run answering from its folder and cancelled by name, and an automation's gate run in its folder, among them — among them the bridge it keeps running and its agents reaching the app's tools but never a hook, started again when it dies and let go when asked, a project's
files listed, saved and searched on the host, its git read, staged and
committed there, its worktrees made and removed there, and which agent a terminal runs
said as it changes and to a viewer that comes back, its old worktrees found and
removed but never one a terminal stands in, an agent's
report sent by the real reporter script reaching only its own terminal, and the
hooks wired into a temporary `HOME`, and a daemon run from a build folder
removing the old builds nothing runs from, and a viewer that starts empty
getting the history above the screen while one that kept its own does not,
an agent closed in a terminal whose shell stays, and a transcript read on the
host only when it is an agent's own, an MCP call from a terminal answered by the
app watching it (and failed, not left hanging, when that app goes), a URL a
terminal opens, and the tools' facts naming the daemon's endpoint), and 61 integration tests in
`tests/` — 1,194 of the 1,257 run everywhere; the other 63 are ignored probes that need something real to talk to
(one copies a built bridge runtime to a scratch folder and runs it — `live_the_built_runtime_installs_verified_and_runs_from_its_copy`; 48 live SSH probes — 45 against a real `sshd` (one of them runs an agent installed on the host, headless, and an automation's gate there: `a_headless_run_and_a_gate_happen_on_the_host`, armed by `UXNAN_SSH_TEST_HEADLESS=<agent>`; two reach it through the system `ssh` instead, sharing one login and not — `the_system_ssh_carries_every_channel_the_app_uses` and `…_without_sharing_a_login`), one of which idles for five
minutes to prove the keepalive and two of which (`ssh::dial::tests::live`, armed
by `UXNAN_SSH_TEST_ALIAS`) take the route your own `~/.ssh/config` and agent
describe, including that host as its own bastion — and two more (in
`ssh::terminals`) install the host engine there, lose the connection, and find
the terminal again: in place when the host returns, and from a fresh session —
one sees a change made on the host arrive by itself, and two more prove the
heartbeat both ways: an engine left idle for 45 s stays
up, and one whose daemon is frozen (`SIGSTOP`, that process only) is given up on,
and two more carry agent reports: one typed into a host terminal reaches the
tab that shows it after an app restart, and one — armed also by
`UXNAN_SSH_TEST_WIRE=1`, because it wires that host's real agents — runs the
host's own Claude Code once and hears its hooks — and one more has that Claude
call this app's `uxnan_status` tool through the engine and print the tab the
call was answered as, and two more have the engine serve a project there — its files (create, save,
list, duplicate, rename, search by name and content, delete) and its git
(review, stage, commit, log, the row's branch, a worktree made and removed,
git's own refusal) — and one more, armed also by `UXNAN_SSH_TEST_AGENT` (an agent
holding a key the host authorizes for its own account), pushes from the host
over SSH with the agent the connection forwards, before and after a reconnect,
after a push with no agent has failed — and one more hears the host engine say
which agent a terminal there runs, and when it ends — and one more has the
engine list what that host listens on, its own `sshd` among it, and list its
folders for the picker with their repository badges, and clean up a leftover
worktree folder under its own `~/uxnan/worktrees` —
plus **3 against a Linux host in a container**;
see below — one pwsh preflight that runs the generated PowerShell script through
a real `pwsh`, and the 7 supervised live GitHub tests and the 7 supervised live GitLab tests).

### An SSH server inside the test process

`src-tauri/src/ssh/testserver.rs` is an SSH server built from the same
library's server half, started on a loopback port per test; the transport is
proven against it on **every** `cargo test`, with no Docker and no system `sshd`
(`ssh/transport_tests.rs`). Each test configures the server like a real one: a
password then a one-time code in two keyboard-interactive rounds, a key that is
only *partial success* until a code follows, a bastion that opens `direct-tcpip`
tunnels (`ProxyJump`), a host that opens an agent channel back to us
(`ForwardAgent`), a key on file that is not the one presented (rotation), and
`StrictHostKeyChecking` in its three readings. Host and client keys come from
fixed seeds, so nothing needs randomness; the encrypted-key test uses
`ssh-keygen`, and the agent tests start a private `ssh-agent` on a socket of
their own (killed when the test ends, even on panic) so the developer's agent
never decides a result — each skips with a reason where the tool is missing.

### A Linux host, in a container

Two of those `sshd` probes belong to the ports work: one carries a real
connection through a forward (and twelve at once, over a host whose `MaxSessions`
is the default ten — the measurement the design rests on, since `direct-tcpip`
channels are not sessions), then closes it and proves the socket is really gone;
the second aims a forward at a port with **nothing behind it** and requires the app
to say so — the case that proved a channel opening is not the same as a port
answering. What a host listens on is the engine's (`ports::listening`): its parser
for `ss` / Windows `netstat` / BSD `netstat` / `lsof` is unit-tested on captured
output and on a captured kernel table, and one test that runs everywhere binds a
port and requires this machine's own listing to find it — through `/proc` on
Linux, `lsof` on macOS, `netstat` on Windows. That test is what found that
macOS hands a process other than the person's shell an empty `netstat` table.

Every other live SSH test talks to the `sshd` of the machine running it — which
on this project has always been Windows, with `cmd`. So the POSIX half of the
remote layer (`shellkind`'s classification, the inventory's `sh -lc` script, the
git script's `;` sequencing, SFTP paths rooted at `/`) had never executed
anywhere, and "it works on any OS" was a claim with nothing behind it.

```powershell
cd uxnandesktop
npm run test:ssh:linux      # builds + starts the container, then runs the suite
npm run ssh:host:down       # when you are done
```

**A Windows host, in CI.** The host engine on Windows (its named pipe, leaving
the SSH session's job, `cmd` as the shell, the `.exe` install) is proven by
`ci-desktop.yml` → `windows-ssh-host`: the `windows-latest` runner turns on its
own OpenSSH Server, puts a key for itself in `administrators_authorized_keys`,
reaches itself as `uxnan-win-self`, builds the Windows engine and runs the live
terminal suite against it (`ssh::terminals::tests::live`, minus the tests that
need a POSIX host or its Claude Code). The tests type each shell's own lines
(`print_line`) and answer ConPTY's cursor-position query (`ESC[6n`) as xterm.js
does in the app. It runs on a push or pull request that touches the SSH layer or
the engine, and on a manual dispatch — as does the Linux job.

`docker/ssh-test-host/` is the host: Debian, `sshd`, `git`, a user with a
password, a small git repository with a dirty file, and a folder that is *not* a
repository so the picker's badge has a negative case. It binds **127.0.0.1
only** and the password is public on purpose — it holds nothing.

The three tests walk what still runs through the host's own shell:
password authentication, the shell classification, the inventory probe, and
**what the host does when it runs out of channels** (held open until it refuses, then the message has to name the
number *it* enforced — this is what caught the off-by-one and the asynchronous
release). A project's files, git and folders are the host engine's now, so they are
proven where the engine is: against the real daemon over its socket on every CI
platform (`crates/uxnan-host/tests/daemon.rs`), and over SSH by the engine's live
probes (`ssh::terminals::tests::live`, which the Windows CI lane runs and any
`UXNAN_SSH_TEST_ALIAS` host can).

This lane earned its place before the engine existed: it caught the one real bug
in the shell-driven remote review — git reports an unstaged change with a
**leading space** (` M README.md`), and trimming the section as whitespace ate
it, so every path arrived a character short. The unit tests were happy, because
none of them had run a shell. They are `#[ignore]` like every other live probe,
and they **skip with a message** when the environment is not set, so a developer
without Docker sees a reason rather than a failure.

CI runs them on `ubuntu-latest`, but only when the change touches the SSH layer
or the fixture — a container build on every unrelated UI change is how a lane
gets ignored. The gate needs the full history to compare against the base
commit, and when it cannot resolve one it **runs anyway**: the first version
took the opposite branch, so a shallow checkout made the job report success in
five seconds having run nothing. A check that cannot tell whether it is needed
must err towards testing.

**Still not covered:** a macOS host, and a *Windows* host as the remote end (the
generated PowerShell is exercised against a local `pwsh`, which is not the same
thing as an `sshd` launching it).

The 735 unit tests of the app crate (784 with the ignored probes) — plus 18 in
`uxnan-control-protocol`, 4 in `uxnan-control-client` and 10 in `uxnan-cli`, the
three workspace crates behind the control surface (`docs/control-api.md` → *Verifying*) — cover the Serde model shape, persistence round-trip / atomicity /
migration / backups (including a corrupt state file and an obstructed data
directory failing cleanly instead of panicking), the GitHub layer's parsers —
including **contract tests that feed them captured real `gh` output** frozen
under `tests/fixtures/github/` (`src/source/github/fixture_tests.rs`; capture +
sanitization tool in `scripts/github/capture-fixtures.mjs`, status in
[`github-validation.md`](github-validation.md)) — and the GitLab adapter's against
captured public gitlab.com responses under `tests/fixtures/gitlab/`
(`src/source/gitlab/fixture_tests.rs`; `scripts/gitlab/capture-fixtures.mjs` for
the public project and `scripts/gitlab/capture-sandbox.mjs` for the endpoints
that need a signed-in account — only a self-hosted `glab auth status` is still
modeled, and marked so), the
provider-neutral layer (`src/source/`: the remote URL table, provider
resolution, capabilities), git + worktree ops (including
creation, opt-in branch
cleanup on removal — local/remote/force — checking out an existing branch,
staging, discard, hunk apply and commit against throwaway repos), the git2 fast
path, the PTY lifecycle,
the agent hook server, the integrated-browser scheme gate, process detection,
the updater's per-channel endpoints, the keep-awake state machine (fake
inhibitor: flip-on-change, the auto-release cap, release-on-drop — plus one
host-OS test that toggles the real inhibitor, so each CI runner exercises its
own platform branch), the pet overlay's monitor-aware placement (an unplugged
display's saved position rejected, the fallback corner provably on-screen), the
pets store (Codex-format manifest
parsing, path-traversal refusal, and the import copy staying scoped to the
manifest + its spritesheet), and the resource monitor (`resources.rs`: cadence
resolution, pid+start-time attribution, CPU/I-O delta honesty, buffer bounds,
orphan detection, the configurable history budget's clamp/trim, and the export
sanitizer's golden + schema-allow-list tests), the resource-mode settings
block (defaults, back-compat, camelCase round trip), and the per-terminal
identity scrub (`launchenv.rs`: every key `pty_create` injects is on the list,
the overrides a human sets are not, a spawned command carries none of them, and
an explicit value still wins over the scrub).

## Frontend (Svelte / TypeScript)

```bash
cd uxnandesktop
npm run check                  # svelte-check — must report 0 errors / 0 warnings
npm test                       # both Vitest projects (node + dom)
npm run test:node              # L1 only — pure logic, no DOM, a couple of seconds
npm run test:dom               # L2 only — Svelte components in jsdom
npm run build                  # production SPA build must succeed
```

Vitest runs as **two projects** (`vitest.workspace.ts`), and the split is
deliberate: the `node` project has no Svelte compiler and no jsdom, so it stays
fast — and a module that needs a `document` to be tested is a module with UI
concerns in it. Component tests are `*.svelte.test.ts`, which is also how the
`node` project knows to skip them.

### L1 — pure logic (`node`)

**Vitest** covers the pure, framework-free logic modules (node env, no DOM):
`shell.ts` (shell-aware agent-launch quoting), `orchestration.ts` (multi-agent
broadcast routing + backpressure, and `readyToReceive` — a message goes out
only to a terminal that has drawn and settled), `orchestration/run.ts` (the run engine's DAG
readiness, context templates, cycle detection, validation + status derivation),
`updaterLogic.ts` (download-progress fraction + install-policy decision),
`diffParse.ts` (unified-diff parsing), `theme.ts` (batch theme-import
normalization), `quickCommands.ts` (quick-command token substitution + scope
filters), `keyboard/` (the chord model, the per-focus key router and the per-platform
bindings — `docs/keyboard.md`),
`branchName.ts` (GitHub branch-name slugging + friendly auto-generated
worktree branch names with collision-proof uniqueness), `filePreview.ts`
(extension-to-view capability), `markdown.ts` (GitHub-flavored Markdown: alerts,
disclosures, hidden comments and the safe README HTML subset),
`markdownHighlight.ts` (Lezer language selection + highlighted token runs),
`usageSchedule.ts` (per-provider cadence and stale-snapshot decisions),
`relTime.ts` (localized
relative dates), `state/flushRegistry.ts` (the flush-on-close registry:
register / unregister + `Promise.allSettled` fan-out), `utils/pointerLock.ts`
(the orphaned-body-pointer-lock guard: orphan detection + deferred modal open),
`pathid.ts` (workspace path identity + the boot reconcile plan) and
`agentResume.ts` (the per-CLI session-resume command registry + hostile-input
rejection), `agentSessionId.ts` (which CLIs take a caller-chosen session id, and
never pinning on top of args that already choose one), `agentCatalog.ts` (every
catalog agent's mark is in `assets/agents/`, and no logo is ever a remote URL),
`terminal/scrollback.ts` (the scrollback clamp) and
`terminal/windowsJunctionDetector.ts` (the Windows Redirection-Guard failure
signature detector, incl. chunk-split matching) and `pets/` (the Codex-compatible
manifest parser, frame timing, and the agent-state → animation mapping +
priority, plus the v2 look-pose maths) and `automations/` (the recurrence
schedule + next-runs preview, the run/step display projections, the seeded
example automations, and the prompt-variable insertion) and
`state/statusSweepRegistry.ts` (the all-worktree status sweep's pacing +
its request registry) and `usageCatalog.ts` (which providers are still offered
vs merely still readable) and `platform.ts` (user-agent OS detection behind the
experimental-platform badge and every per-OS frontend default) and
`resources/policy.ts` (the resource-mode policy
engine: presets with Balanced pinned to the pre-mode constants, residue-free
normalization/clamping, headroom gating and the effective poll intervals) and
`resources/autoSleep.ts` (every auto-sleep guard under a fake clock) — plus
the **resource-benchmark harness** under
`scripts/resources/lib/` (process-tree attribution own/managed/external, the
result schema and its validation messages, percentile / CPU-rate / soak-slope
maths, absolute budgets and the regression policy, the redaction gate, the
scenario table, the pre-flight checks that mark a run invalid, the Unix collector's awk parser and the git fixture's determinism), the **`npm run tauri` wrapper and the sidecar build** (`scripts/tauri.test.mjs`: the overlay applied to `dev`/`build` only, the triple Tauri hands over, the sidecar's per-platform name) — and the **test fixtures**
under `tests/fixtures/` (the fake `gh` — incl. its scripted gh-shaped failure
outcomes — the PATH shim, the disposable and legacy profiles), the **GitHub
validation tooling** (`scripts/github/lib.test.mjs`: the sandbox allowlist's
refusals as real child processes, capture sanitization, the read/mutation
classifier), the **GitHub command inventory** check
(`tests/github-command-inventory.test.mjs` — every gh-backed function in
`source/github.rs` must have an inventoried row whose evidence exists), the
**quality matrix** check and the **platform support matrix**
check (`tests/platform-support.test.mjs` — every platform claim backed by
evidence that exists, and the announced level gated to it; see
[`platform-support.md`](platform-support.md)) and the **bundled-pet** check
(`tests/bundled-pets.test.mjs` — `BUILTIN_PET_IDS` and the packs in
`static/pets/` are the same set, each manifest's id matches its folder, and
each sheet divides exactly into the format's 192 × 208 cell; art nobody listed
ships in every build and is never shown). **2,299 tests** across both
projects, config in `vitest.config.ts` / `vitest.dom.config.ts`.

### L2 — components (`dom`)

Real Svelte 5 components mounted in jsdom, with **Tauri's own `mockIPC`** behind
them. The seam is deliberately below `src/lib/api.ts` rather than a mock of it:
`api.ts` then runs *for real* — its command names, its argument marshalling — and
only the process on the other side is fake, so a renamed command fails a test
instead of quietly agreeing with a mock nobody updated.

- `src/test/tauri.ts` — the fake backend: a typed handler table, a call log, event
  emission, and failure/latency injection. An unhandled command **rejects loudly**
  rather than returning `undefined`, which would surface later as a confusing
  null-deref inside the component.
- `src/test/render.ts` — `mount()` (component + backend + `user-event`, all torn
  down together), `mountWithProviders()` for components needing the app-level
  context the root layout provides (bits-ui tooltips throw without their
  provider — `ProviderHost.svelte`), and `until()` for the waits that have no
  DOM signal. Props are handed to Testing Library **under `props`**, never as the
  bare options object: it reads Svelte's own mount options (`target`, `context`,
  `events`, `anchor`, `intro`) out of that object, so a component prop named
  after one of them — `target`, which most of the remote-host UI takes — would be
  taken for the option and every other prop rejected as unknown.
- `src/test/setup.dom.ts` — jsdom's gaps filled once (`matchMedia`,
  `ResizeObserver`, canvas), plus a console policy: an unknown-prop or
  lifecycle-outside-component warning **fails** the test; known third-party
  teardown noise is suppressed. It also unmounts and then **waits out `bits-ui`'s
  body-style restore** — see below.
- **Dialogs leave a timer armed after they unmount.** `bits-ui` restores the body
  style 24 ms after the last scroll lock is released (a deliberate delay, so a
  modal that closes and reopens in the same tick does not flicker). If Vitest
  tears the jsdom environment down inside that window, the callback fires with no
  `document` and the whole run dies on an unhandled `ReferenceError` — *with
  every test passing*. It is a race, so it fails one platform at a time: it took
  the macOS leg of the 0.0.31 release build at 882/882 green while Linux and
  Windows won it. `setup.dom.ts` closes it by waiting ~40 ms after each test that
  actually left lock styles on the body — no cost for the tests that never open
  one. If you add a global body style for another reason, expect those files to
  pay the wait too.
- `MarkdownView.svelte.test.ts` — README-style badges render through the typed
  safe-HTML path, unsafe attributes/content stay absent, the full-width preview
  uses the native overflow treatment shared with CodeMirror, explicit badge
  dimensions survive app CSS, local/remote animated-image paths select the
  correct backend mode, and relative sibling links dispatch through the real
  file navigation callback.
- `FilePreview.svelte.test.ts` — loose-table README GIFs resolve from Windows,
  macOS, Linux, and UNC document paths and render the returned animated image
  unchanged; `markdown.test.ts` covers multiple inline-HTML images in one table.
- `SourcePanel.svelte.test.ts` — the dock's source surface names its provider in
  its own words (GitHub and pull requests; a self-hosted GitLab with its host and
  `MR !12`), tells a missing `glab` from a signed-out one, calls an unclaimed host
  an unknown provider, keeps its content
  mounted while a poll re-reads the context, an unsubmitted **Create PR** form
  survives both a poll tick and an outright remount (each worktree keeping its
  own), **Cancel** is what discards it, and a worktree that really has no context
  still says so. The bug it locks down came from real use: the panel was gated on
  "a read is in flight", so every tick unmounted it and took a half-written pull
  request with it — which is why the first assertion is that the digest is *still
  there*, not that it loaded.
- `DirectoryPicker.svelte.test.ts` — a pasted repository reference derives the
  destination, calls the real frontend API contract, registers the clone, and
  focuses the resulting project.
- `GitHubWorkItemPicker.svelte.test.ts` + `state/projects.svelte.test.ts` — open
  pull requests are selectable, cross-repository URLs are refused, and PR/issue
  worktrees both pass through the shared adoption path with readable failures.
- `LauncherDialog.svelte.test.ts` + `GithubWorktreeDialog.svelte.test.ts` — git
  projects open on the first, name-first New source tab before Worktree, PR, and
  Issue; a neutral `#<number>` resolves to its actual item type and source tab;
  GitHub item flows keep branch naming automatic and hide filesystem storage details.
- `ThemeSettings.svelte.test.ts` — Settings → Appearance → Terminal's **Bold
  text** switch changes the weight and nothing else (family, size and spacing
  come out untouched), keeps program-bold output heavier than the body weight,
  and reads the *effective* weight: against a preset that is already bold it
  shows as on and switching it off writes an explicit regular weight, because
  merely clearing the override would fall straight back onto the preset.

- `ui/icon/icon.svelte.test.ts` — the Hugeicons glyph data reaches the DOM as
  *valid* SVG. The data uses camelCase keys (`strokeLinecap`) that SVG has no
  concept of, and a browser ignores an unknown attribute silently: spread them
  verbatim and every icon renders almost right — butt caps, hairline joins — with
  nothing failing anywhere. So the assertions read the emitted attribute names.
  It also locks the reason we don't use upstream's `@hugeicons/svelte`: the glyph
  must repaint when the `icon` prop changes.
- `AgentStatusIndicator.svelte.test.ts` — the sidebar's state glyphs actually
  paint. Three of the four states are rare next to `working`, so a glyph that
  went missing would hide for a long time; and a glyph resolving to `undefined`
  still type-checks and renders an empty `<svg>`. Each assertion is about painted
  geometry: real `d`/`r` on every shape, `currentColor` so the state tint reaches
  it, the spinner (one turning `<svg>`) for `working`, and a plain dot for `idle`.
- `ProviderUsageEditor.svelte.test.ts` — a Codex reset is redeemed through the
  bridge (`usage/redeemReset`, the soonest-expiring credit, a key per attempt),
  and no provider state ever offers an OS grant: the bridge asks each CLI
  itself (`docs/providers.md`).
- `ProviderSpend.svelte.test.ts` — the spend panel: with the bridge stopped it
  offers the Bridge window; a priced agent shows its cost and an unpriced one
  reads *No price* (never $0); clicking an agent in the legend focuses the
  chart, headline and models on it, and clicking again returns to every agent;
  the tokens measure. `usageSpend.test.ts` covers the view data under it.

- `state/pets.svelte.test.ts` — the library the Pets screen renders: every
  bundled pet loads (they are static assets, faked at `fetch`, not a command),
  they keep the order `BUILTIN_PET_IDS` declares, one whose manifest can't be
  read leaves the others standing rather than emptying the shelf, an imported
  pack sharing a bundled id replaces it instead of duplicating the key, and the
  selection rests on the default pet until the user picks another. The on-disk
  half of that contract — that those manifests exist and slice — is
  `tests/bundled-pets.test.mjs` in the `node` project.

House style: query the way a user finds things — role, label, text. Reach for
`data-testid` only where there is genuinely no accessible handle. A test that
passes because it knew a class name will break on the next restyle and will keep
passing the next time someone breaks its accessibility.

### L4 — end to end

WebdriverIO + `tauri-driver` against a release binary. Setup, preconditions and
cleanup rules are in [`../tests/e2e/README.md`](../tests/e2e/README.md).

> **Two things this layer got wrong before it worked**, both worth knowing
> because neither announces itself:
>
> 1. **`tauri-driver` hands you a webview sitting at `about:blank`.** It does not
>    attach to the window the app already navigated, so every query succeeds and
>    returns `<html><head></head><body></body></html>` — which reads as "the app
>    rendered nothing" while the app is running perfectly. The session navigates
>    to `http://tauri.localhost/` in `before`, and the IPC bridge is live there:
>    `invoke("ping")` answers `"pong"` from the Rust backend, so these are real
>    end-to-end tests and not a frontend rendering against nothing.
> 2. **`tauri:options.env` did not reach the app.** A diagnostic run came up
>    showing the developer's real projects and name — the suite was driving their
>    profile, not the disposable one. The variable is now set on the driver
>    process, which the app inherits from, and `before` **refuses to run** if the
>    app under test has any project in it.

```bash
npm run bench:build      # a release binary with the frontend embedded
npm run test:e2e:setup   # fetch the WebDriver matching this machine's WebView2
npm run test:e2e         # close every other uxnan window first
npm run test:e2e:diagnose  # only when no session starts at all (see below)
```

> **This layer is green locally and does not run on a hosted runner.** Every
> `e2e-desktop.yml` run failed the same way — all 9 specs dying in `session not
> created: DevToolsActivePort file doesn't exist`, before any assertion — so the
> nightly schedule was removed rather than left red, and the workflow is now
> dispatch-only. It is the WebDriver attach, not the app: the browser process
> comes up on the runner with **no `--remote-debugging-port`**, so nothing was
> ever listening, while the identical binary and runtime answer in 611 ms here.
> Ruled out along the way: the driver pairing, the runtime version (the runner
> was forced to the same 151.0.4129.59) and `webviewOptions.userDataFolder`.
> `npm run test:e2e:diagnose` is the instrument that measured all of it
> ([`../tests/e2e/README.md`](../tests/e2e/README.md) → *When no session starts
> at all*). E2E therefore stays outside the required gate, and what is still
> owed is in [`../FOR-DEV.md`](../FOR-DEV.md).

**Eight journeys, 24 tests, ~39 s for the suite**, verified green on consecutive
runs with zero leftover processes: launch, session restore, terminals in a split,
a sleeping workspace, a git project, an agent and the hook chain, the browser
window, and a profile from an older build. A ninth journey is **opt-in**:
`github-fake.e2e.mjs` (enable with `UXNAN_E2E_FAKE_GH=1`) routes the app's `gh`
to the fixture — answering with the captured real payloads — and asserts the
GitHub chain over real IPC; it self-skips otherwise, and its first run is still
pending (it shares the operator session described in
[`github-sandbox-runbook.md`](github-sandbox-runbook.md)).

Each spec is one journey and gets its own app, started from a profile seeded for
it (`tests/e2e/journeys.mjs`). Setting a journey up by clicking through the UI
would be slower and far more brittle — twenty clicks to reach the thing you
wanted to assert, any of which can break for an unrelated reason — so the *setup*
is seeded and the *assertions* go through the real UI, over real IPC, against a
real backend.

Two habits the assertions follow, both learned by getting them wrong:

- **Ask the backend, not the screen, for facts.** The UI is localised; it renders
  in Spanish on the machine this was written on, so an assertion on visible text
  is an assertion on a translation.
- **A terminal's contents are not readable.** xterm paints through WebGL, so
  `.xterm-rows` is empty in the DOM. "Is a shell alive?" is answered from the
  process tree instead.

#### Why this driver, and not Playwright

The choice came from a spike, not a preference, and both candidates were tried
against the actual requirement — *drive the shipped app, across IPC, including
its native window*.

| | WebdriverIO + `tauri-driver` | Playwright |
|---|---|---|
| Drives a Tauri 2 window | **yes** — speaks WebDriver, delegates to `msedgedriver` | no; it drives browsers, and a Tauri app is not one |
| Crosses real IPC | **yes** | only if the frontend is served separately, in which case it does not |
| Native window / multi-window | **yes** (multi-window unproven here) | no |
| Setup cost | a Rust binary + a version-matched WebDriver | none |
| Verified | **Windows, 2026-07-30** — session established, 3 journeys green | not applicable |

Playwright could serve the frontend and click around it, and that has real value
— but a test that never crosses IPC is a component test with a browser attached.
Calling it E2E would be exactly the self-deception this harness exists to
prevent, so the component layer above uses jsdom (cheaper, same honesty) and E2E
means the real app.

**Pinned:** `webdriverio` 9.x, `tauri-driver` from crates.io, `msedgedriver`
matched to the installed WebView2 at setup time (deliberately not pinned in a
file — the runtime updates itself).

**Limitations, stated rather than discovered later:** Windows only so far;
multi-window journeys (the pet overlay, the browser panel) are unproven; and the
suite cannot run alongside another uxnan instance.

## Resource benchmarks

Type-checks and tests say the code is correct; they say nothing about what it
costs. The scenario matrix that measures uxnan's own footprint — and the budgets
and regression comparison built on it — is documented in
[`resource-benchmarks.md`](resource-benchmarks.md):

```bash
cd uxnandesktop
npm run bench:build                          # release, frontend embedded
npm run bench -- --scenario R01 --repeats 5  # measure
npm run bench:report                         # read it
```

Run it for any change that spawns a process, opens a webview, starts a watcher,
polls, caches or runs at startup, and put the numbers in the PR (the template
asks for them). Close every other uxnan window first — the harness refuses to
measure otherwise, and the doc explains why.

## Platform smoke (CI)

`.github/workflows/smoke-platforms.yml` (*Smoke — platforms*, on demand) installs
the newest desktop release on Linux (deb, under Xvfb) and Windows (NSIS) — or
builds the chosen ref with `desktop_tag=branch` — opens a local page in the
integrated browser through the control route, captures it — recording whether
the page was on screen; on a fresh start it sits in a background workspace,
the case Windows needs the off-window capture for — and keeps the PNG as a run
artifact. Script: `scripts/smoke/desktop-capture.mjs`.

The **installers** themselves are built and used by the `bundle` job of
`ci-desktop.yml` on Linux, Windows and macOS whenever the bundling setup or the
Tauri CLI changes: the AppImage checked and launched under firejail the way the
AppImage catalog tests it (`scripts/linux-appimage.sh check`, also run by the
release), NSIS reinstalled over the open app as the updater does, the MSI
installed, the macOS signature, DMG and a launch (`docs/build.md` → *Installers
are proven in CI*).

## UI / behavior verification

Type-checks and unit tests verify *code* correctness, not *feature* correctness.
For anything user-visible, also run the app and exercise the flow:

```bash
npm run tauri dev              # full app (backend + webview, hot reload, devtools)
```

Per the repo's UI workflow (AGENTS.md), UI changes are reviewed visually by the
maintainer on-device and are **not committed unilaterally** — propose → review →
adjust → approve → commit.

## L5 — the manual checklist

The things no automated layer can honestly cover: a real account, a signed
artifact, physical hardware. Run before a release, and record the date and the
machine — an unrecorded manual check is indistinguishable from one nobody did.

**Never in the required CI job.** These need credentials, cost money, or mutate
somebody's real data.

**Platform claims have their own machine-readable record**: what each
platform×feature pair has demonstrated (with date, sha, hardware, tester) lives
in [`../tests/platform-support.json`](../tests/platform-support.json), checked
by `tests/platform-support.test.mjs` and summarised in
[`platform-support.md`](platform-support.md). The per-platform release
checklists are **generated from it** (`node scripts/platform-support.mjs
checklist`), and the release workflow refuses a build whose announced platform
state exceeds the evidence (`… gate`). The table below is the cross-cutting
manual list; recording one of its platform runs means updating that matrix.

| # | Check | Why it cannot be automated here | Last verified |
|---|---|---|---|
| 1 | `gh` sign-in, then read a PR, an issue and an Actions run | Needs a real GitHub account; the suite uses a fake `gh` that never reaches the network (the *parsers* are now contract-tested on captured real output — this row is the live-account walk) | 2026-08-01 — live read chain green against the sandbox (`github_live_status_and_context…`) |
| 2 | Create a PR, review it, merge it | Mutates a real repository — scripted as the supervised sandbox suite (`github_live.rs` + `docs/github-sandbox-runbook.md`) | 2026-08-01 — first supervised run, 7/7 live tests green (`docs/github-validation.md` → *Supervised runs*) |
| 3 | Run each installed agent CLI in a terminal and confirm its status dot follows | Needs the CLIs installed and, for most, a paid account | — |
| 4 | Install a signed update from the stable channel | Needs a signed artifact and a real release | — |
| 5 | Install a signed update from the nightly channel | Same | — |
| 6 | Register an automation and confirm the OS scheduler fires it with the app closed | Needs the machine's own scheduler and a wall-clock wait | — |
| 7 | macOS: launch, agent/`gh`/editor detection, notifications, keep-awake, self-update | Needs Apple hardware; `tauri-driver` does not support macOS at all | — |
| 8 | Linux: the same walk-through | Needs a Linux machine; `tauri-driver` supports it but it has never been run | — |
| 9 | A WSL repository: open it, create a worktree, run an agent | Needs a WSL distribution with a checkout in it | — |
| 10 | The pet as a desktop overlay: visible over other apps, drag, click-to-reveal | A second always-on-top window, positioned by the OS | — |
| 11 | Open a real site in the integrated browser and use DevTools | Needs the network; the E2E journey uses a loopback fixture | — |
| 12 | Restore a session with several worktrees after a machine restart | Needs a real reboot | — |

Anything on this list that becomes automatable should move up a layer and leave
this table — a checklist is where coverage goes to be forgotten, so it should
hold only what genuinely belongs there.

## Which layer does my change need?

- **Pure function, no DOM, no IO** → L1. Nothing else.
- **A component whose behaviour a user can see** — a state it can be in, an
  action it dispatches, an error it has to survive → L2. Not its markup.
- **Anything that touches the filesystem, git, a process or a port** → L3,
  against a temp directory. Never against the developer's machine.
- **A journey that only exists when all the pieces are together** — boot,
  restore, launching an agent → L4, and only if no cheaper layer can show it.
- **A real account, a signed artifact, physical hardware** → L5, by hand, on the
  checklist. Never in the required CI job.

Then update the flow's row in
[`../tests/quality-matrix.json`](../tests/quality-matrix.json). A feature whose
row still says `planned` for the layer you just wrote is a matrix that has begun
to lie.

## Flaky tests

A test that fails intermittently is worse than no test: it trains everyone to
re-run rather than to look.

1. **Quarantine with an owner and a date**, never a silent skip. `it.skip` with a
   comment naming who and when — 14 days maximum.
2. **Keep the case at a lower layer.** Deleting an unstable E2E test is fine
   *only* if what it asserted survives in L2 or L3. Otherwise the coverage went
   away with the flake.
3. **One retry, and only for infrastructure.** A retry on a product assertion
   converts a real bug into a slow test. Where a retry is configured, the first
   failure is still recorded.
4. **Fix the wait, not the timeout.** Almost every flake here is a race dressed
   as a timing problem: assert on an observable state or an event, never a fixed
   `sleep`.

## One-shot pre-commit check (copy/paste)

```bash
cd uxnandesktop \
  && npm run check \
  && npm test \
  && npm run build \
  && ( cd src-tauri && cargo test --workspace && cargo clippy --workspace --all-targets && cargo fmt --all --check )
```
