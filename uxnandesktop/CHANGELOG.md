# Changelog — uxnan-desktop

All notable changes to the Uxnan Desktop ADE are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

## [0.0.96] - 20270102
## [0.0.95] - 20261230
### Fixed

- **A chat no longer stays behind while the agent goes on.** WebKit could give
  back the end's offset a pixel lower than it was set, and that pixel was read
  as you having scrolled up: the chat stopped following from the moment it
  opened. Now only your own scrolling — wheel, trackpad, keys, touch, the
  scrollbar — leaves the end, as on the phone, and the view is not pulled back
  while you scroll.

## [0.0.94] - 20261222
### Added

- **Update your agents with one click.** Settings → Updates lists the agents on
  this PC with their version and an *Update* button when a newer one is out
  (*Update all* for several), or the command to run when only a package manager
  can do it. The model picker offers the update of the agent you are looking
  at, and a notice says once per version that there is one (it can be turned
  off).

### Fixed

- **A chat opens at its newest message.** Its turns took their real height a
  frame after the view was put at the end, and that was read as you having
  scrolled up: the chat stayed near the top, and the wrong place was kept for
  the next time. Now only moving up leaves the end, and reopening a chat always
  lands at the end; a tab left open keeps the place you scrolled to.
- **New models appear without restarting the app.** The list is asked again
  when an agent's CLI changes version and each time the model picker opens; it
  was only read again after reconnecting to the bridge.
- A long command in a settings row scrolls inside its box in a narrow window
  instead of widening the page.

## [0.0.93] - 20261212
### Changed

- **A chat's work stays compact, however many commands the agent runs.** An
  open work group now shows its latest three steps, any step still running and
  its two latest failures, under *Show all N steps* (and *Show less* to go
  back). A live turn of 60 commands and 20 edits used to grow to 2 400 px of
  rows while it ran; it now stays at 328 px and keeps its height as steps
  arrive. Opening a settled group is compact too (2 072 px shorter for the
  same turn), and reads a summarized run's steps from the bridge only when
  you ask for all of them. The group's header says how many steps failed
  while it is still running, not only after.
- **The files a turn changed fold too.** The card at the end of a turn lists
  the first three files under its "N files changed +a −d" line, with *Show all
  N files* for the rest (Review and Undo unchanged). A turn that changed 20
  files ends on a 181 px card instead of 797 px; the test turn settles at
  336 px instead of 952 px. Outside a git repository the card now shows the
  turn's total +/− as well.

### Fixed

- **The chat's scroll rail no longer covers the timeline in a narrow pane.**
  Below 51rem the rail sat 16 px over the right end of every row — a work
  group's arrow, a step's exit code. The column now keeps the rail's lane
  free while the rail shows.

## [0.0.92] - 20261207
### Fixed

- **The macOS installers build — for real this time.** 0.0.89–0.0.91 shipped no
  macOS installers. The release job pinned Rust 1.99.1 as rustup's default, but
  the crate's `rust-toolchain.toml` selects `stable` and outranks a default, so
  the job still built with Cargo 1.100, whose build-script layout breaks the
  sidecar step on a `--target` build. The job now pins the toolchain with
  `RUSTUP_TOOLCHAIN`, which outranks the file.

## [0.0.91] - 20261207
### Fixed

- **The macOS installers build.** 0.0.89 and 0.0.90 shipped no macOS installers: the
  release job's build cache was restored from a run on Cargo 1.100, whose
  build-script layout breaks the sidecar step on a `--target` build. The cache is
  now kept per toolchain.

## [0.0.90] - 20261206
### Fixed

- **The macOS installers build again.** The release job builds with Rust 1.99.1:
  Cargo 1.100's new build-script layout made the sidecar step fail on the
  `--target` builds the macOS installers use.

## [0.0.89] - 20261206
### Added

- **Settings → Agents → Access for new agents**: the one place to choose how much
  a new agent may do before it asks — Request approval, Approve for me, Full
  access or Plan only. It is the bridge's shared setting, the same one the phone
  shows, and it reaches every agent launch: new chats, agents launched in a
  terminal (each CLI's own flag: `claude --dangerously-skip-permissions`,
  `codex --dangerously-bypass-approvals-and-sandbox`, `grok --permission-mode
  bypassPermissions`, `agy --dangerously-skip-permissions`, `opencode --auto`,
  `zero --skip-permissions-unsafe`, `pi --approve` for Full access) and the
  workers a coordinator starts. Each agent's row says what a launch carries.
- **Background push from the bridge Uxnan Desktop carries.** The bundled bridge
  sent no background notifications to the phone (it shipped without the Firebase
  SDK an npm install used). Push now goes, sealed for the phone, through the
  publisher's push gateway over plain HTTPS, so the bundled bridge notifies the
  phone exactly like any other once the gateway is live.

- **Closing a chat tab closes the conversation on every device.** Before, the
  tab's × closed only the view: the sidebar stayed clean while the phone kept
  every conversation in its list. Now it closes the conversation on the bridge
  (nothing is deleted, a running turn keeps running), so the phone's list and
  this sidebar hold the same open conversations. Opening a chat in a tab,
  **Reopen** (new, in every chat menu and the Conversations tab) or sending it
  a message reopens it; **Close** is in the same menus. A close made on the
  phone closes the tab here too, unless it holds unsent text. Each tab keeps
  when it was opened, so a tab reopens what it shows only over an older close,
  and a close made while the bridge was unreachable waits and is sent first.
  The Conversations tab marks closed chats. Control surface: `chat/list`
  reports `closed`, and **`chat/close`** (`uxnan-cli chat close <chat>`, MCP
  `chat_close`) closes one.
- **Share a view or a file as a link.** A chat view's header and an HTML or
  Markdown file tab get a **Share** button: pick how long the link lives (1, 7
  or 30 days, or until revoked — preselected from the default lifetime every
  client shares, set under Shared links → **New links work for**) and create it — the bridge encrypts the page
  end-to-end on your own relay and the link is copied. An existing link shows
  with Copy, Revoke and, for a file, Republish (its current content under the
  same link; unsaved edits are saved first). Without a relay the popover says
  so and opens Remote access.
- **Export as HTML file** on a view: the self-contained page, saved where you
  choose, no relay needed.
- **Settings → Bridge & mobile → Shared links**: every link the bridge
  published (with its time left and whether an agent published it), Copy and
  Revoke, and **Let agents publish links** (off by default).
- **What a turn changed, its diff, and Undo.** A finished turn ends with the
  bridge's own measure of the files it changed — "3 files changed +12 −4" —
  with **Review** (the turn's diff, file by file, in the diff view) and
  **Undo** (after a confirmation; the bridge refuses, and says which files, if
  any changed since). An undo made on any device shows as "Changes undone".
- **Review notes for the agent.** Rest on a line in a diff — a file's Changes
  view or a turn's diff — for a "+", press it for that line or drag for a
  range, and write a note. Notes wait above the chat composer of that folder
  as chips and go with the next message (or alone with **Send**), in one
  format every agent reads the same way.
- **A usage-limit card.** A turn that ended on the agent's usage limit says
  when it resets and offers **Continue with another agent** or **Continue
  when it resets** — the bridge continues the conversation then, even with the
  app closed, and the card counts down to it (cancellable).
- **Find in a terminal.** ⌘F / Ctrl+F in a focused terminal (or *Find…* in its
  context menu) opens a find bar over the pane: every match marked in the
  terminal's own colours, `n of N`, case / whole-word / regex, Enter and
  Shift+Enter to step, Escape to close. Off macOS, Ctrl+F stays the shell's
  unless you rebind it (Settings → Keyboard shortcuts → *Find*).
- **Back to the bottom of a terminal.** Scrolled up into the scrollback, a
  button brings you back to the live end — with a dot when output arrived
  below meanwhile.
- **Send a terminal's selection to chat.** *Send selection to chat* (context
  menu, or ⌘⇧L / Ctrl+Shift+L) quotes the selected output into the composer of
  the workspace's most recent chat as a fenced block, or opens a chat in the
  terminal's folder when there is none.
- **Find in a chat.** ⌘F / Ctrl+F with the chat focused searches your
  messages and the agent's prose across every loaded turn, marks every match
  in place, counts them and steps through them; the marks follow a reply still
  streaming.
- **Agents outside Uxnan keep their tools across restarts.** `uxnan-cli mcp` is
  the whole control catalog as an MCP server over stdio: configure an agent
  once — `claude mcp add uxnan -- uxnan-cli mcp`, or that agent's own line in
  Settings → Browser → Agent tools → *Agents outside Uxnan* (Claude Code,
  Codex, OpenCode, Pi, Antigravity, Grok, Zero, or the plain `mcpServers`
  entry) — and it keeps working when Uxnan restarts, because every call finds
  the running app afresh instead of carrying a port and a token that change on
  every start. Outside Uxnan it reaches every project; run inside a Uxnan
  terminal, only that terminal's, as before. While Uxnan is closed, a call says
  so instead of failing silently.
- **A coordinator is told, instead of polling.** When a worker reports, fails,
  asks or gets stuck, the coordinator of the run gets one short note — typed at
  its prompt once its hooks say it is idle (never while it works, waits on a
  question, or you are typing there), or as a new message when it runs in a
  chat. It can start its workers and end its turn. Measured: the note arrives
  about 0.1 s after the worker's report (median 115 ms), where a polling
  coordinator spent 240 calls an hour waiting. `run_create` answers `notify` to
  say which way applies.
- **Stuck workers reach the coordinator.** A worker stopped at its prompt for an
  approval or an answer for a minute, or busy with no sign of progress for ten,
  arrives once in the coordinator's inbox as `worker_stuck`, with how to look at
  it and answer it. A worker waiting on an approval is no longer marked done
  after the report grace.
- **Close finished workers** (Settings → Browser → Agent tools, off by default):
  a worker's terminal closes a minute after its task completed — unless you are
  looking at it or it is working again.
- **CI on the control surface.** `source_show`, `change_list`, `change_checks`
  and `change_threads` (and `uxnan-cli source show`, `uxnan-cli change
  ls|checks|threads`) let an agent read a worktree's change request, every
  check, the tail of the failed jobs' log and the unresolved review threads, on
  GitHub or GitLab — read only, redacted, and marked as data rather than
  instructions.
- **`uxnan-cli skills install`** writes a small `uxnan-control` skill into the
  skills folder of each agent installed on your machine (or only those you name
  with `--agent`). It points the agent at `uxnan-cli skills get control`, so it
  always matches the Uxnan you have. It runs only when you run it, and never
  overwrites a skill it did not write.

- **GitLab, alongside GitHub.** A project whose `origin` is on gitlab.com — or on
  a self-hosted GitLab that `glab` is signed in to — gets the same source view
  and dock surface as a GitHub one: merge requests (list, detail, diff,
  conversation, create, comment, approve, rebase, draft ⇄ ready, merge guarded
  by the head commit and the project's merge rules, merge when the pipeline
  succeeds), issues (list, detail, file with labels and assignees, comment,
  close/reopen, edit), and pipelines (list, the failed jobs' log, retry, cancel).
  Everything goes through the GitLab CLI (`glab`), which keeps the sign-in; no
  token is ever read. What GitLab does not have is not offered (no "request
  changes", no administrator bypass; a branch is updated by rebasing).
- **The dock says which provider a project uses.** The source surface opens on
  the provider's mark and name — and *Self-hosted at <host>* for an instance
  other than github.com or gitlab.com — and speaks its language: *Merge request*
  and `!12` on GitLab, *Pull request* and `#12` on GitHub. A host no signed-in
  CLI claims is shown as an unknown provider, with the sign-in command for it;
  a missing CLI and a signed-out one are told apart, with an **Install** link
  and the sign-in command.
- **Fix with agent.** On a change request whose checks fail, or that has
  unresolved review threads, one button hands them to the agent chat of the
  worktree on its branch: the failing checks with the last lines of the failed
  jobs' log, and up to 20 threads with their file and line — as one bounded
  prompt that fences everything others wrote as data, and tells the agent not to
  weaken a check, push, merge or resolve anything. A chat already running there
  receives it; otherwise it **starts a chat with your default agent and sends
  it** — or, with Settings → Source control → **When fixing with an agent** set
  to **Only prepare the prompt**, opens a new chat with it ready for you to
  review and send.
- **Publish branch.** A new worktree branch has no upstream until it is pushed,
  and the Changes panel used to offer no way to push it. It now shows **Publish
  branch**, which pushes it with `-u` to the remote git would pick, after which
  ahead/behind work as usual.
- **Settings → Source control** shows one account panel per provider (CLI
  installed, signed in, login, signed-in hosts, and GitHub's API quota).
- **GitLab fixtures are real captures.** The notes, discussions, approvals,
  labels, members, job traces, resource events and the signed-in `glab auth
  status` the contract tests lean on are frozen from the sandbox project by
  `scripts/gitlab/capture-sandbox.mjs` (read-only, scoped to the sandbox, no
  token), replacing the hand-written ones; only a self-hosted `glab auth status`
  is still modeled.

### Changed

- Agents launched in a terminal now carry the shared access mode. Before, a
  person's own launches carried no mode at all, so turning on the per-agent
  *Automatic mode when launched by an agent* switch never changed them. A CLI
  without a flag for the chosen mode starts in a more cautious one, or as
  configured; a profile whose own args or env pick a mode is left alone.
- A worker a coordinator starts (and `unattended: true`) never starts in a mode
  that waits for a person: Request approval becomes Approve for me. The control
  catalog's `unattended` texts say so.
- A chat that kept a mode its agent no longer offers runs in the most permissive
  mode the agent offers that asks more, not in the agent's own default.
- **Keeping the computer awake while agents work is one setting, owned by the
  bridge and on by default.** Settings → Agents → **Keep awake while agents
  work** is the bridge's shared switch — the same one the phone shows and
  `uxnan-bridge config set keepAwakeWhileWorking` changes — and it governs both
  the bridge's own turns and the agents in this app's terminals. The app's own
  opt-in **Prevent sleep while working** (off by default) is gone; without a
  bridge the switch shows disabled with the reason, and terminal agents keep
  the computer awake by the setting's default.

- Opening Settings at an anchor (Remote access from the relay popover or a
  Share popover) is one helper, `src/lib/settingsAnchor.ts`.
- **A Claude Code turn that dies on an API error shows as blocked, not idle.**
  Claude fires `StopFailure` instead of `Stop` then (verified on 2.1.336); the
  hook is now registered, so the agent card says so instead of spinning.
- **Antigravity and Grok have a reviewed unattended mode.** A worker a
  coordinator starts runs `agy --mode auto` (its sandbox plus a model review of
  what would leave it) and `grok --permission-mode auto` (its Auto-review
  classifier) instead of the edits-only tiers. Stale comments about what
  Antigravity's hooks can report are corrected.
- **A chat in a background tab costs nothing while its agent writes.** A
  hidden chat used to apply streamed text a few times a second; now it waits,
  whole, and lands in one go when the chat is shown again. Measured streaming a
  150-line code reply into a hidden chat: main-thread work 6.2 s → 0.04 s.
- **Long replies with code stream faster.** The code block a reply is still
  writing is highlighted incrementally instead of from the top on every update,
  and every settled message's Markdown and highlighting are kept, so a turn
  scrolled back into view or a tab shown again is not parsed again. Streaming a
  400-line block: 4.8 s → 0.4 s of parsing and highlighting; a visible chat
  streaming a 150-line reply: 6.0 s → 1.5 s of main-thread work; re-rendering
  500 settled turns: 855 ms → 5 ms.
- **Long chats lay out only what is on screen.** Settled turns off screen are
  skipped by layout and paint (`content-visibility`) — showing a chat with 500
  turns rendered: 1.46 s → 8 ms — and chat images load lazily and decode off
  the main thread.
- The editor's find bar is now the shared one the terminal and the chat use;
  it looks and works as before.
- **The manual MCP config no longer carries a token.** Settings → Browser → Agent
  tools offered a ready-to-paste config with the app's address and its current
  token, which broke the next time the app started; it is replaced by the
  one-time `uxnan-cli mcp` lines above, and the window no longer receives the
  token at all.
- **The `orchestrate` group is v3**: `run/create` answers `notify` (and
  `coordinatorChat` for a chat coordinator), the inbox has a `worker_stuck`
  kind, and `inbox/check` no longer recommends waiting in a loop.
- **A development build leaves your `uxnan-cli` alone.** A debug build of the app
  re-pointed `~/.local/bin/uxnan-cli` at its own debug CLI, which then looked for
  the development profile; it no longer touches the shim.

- **A checked-out pull or merge request tracks its head.** *Check out to
  worktree* now creates a branch that tracks the change's own branch — on
  `origin`, or on the fork it comes from (added as a remote named after its
  owner, in `origin`'s URL scheme) — so committing and pushing there updates
  the change request. When the fork does not accept the push, Uxnan says so at
  once instead of at the first push.
- **One provider-neutral layer replaces the GitHub-only one.** The backend's 38
  `github_*` commands are now 38 `source_*` commands over `src-tauri/src/source/`
  (a neutral vocabulary, a remote parser that keeps every namespace level and
  resolves SSH host aliases, and one adapter per provider), and the frontend's
  GitHub store, views and helpers became their neutral equivalents. Settings
  saved before (`settings.github`, a dock left on the GitHub surface, a
  `dockGithub` shortcut) carry over once, on load.
- **An unknown merge policy no longer unlocks risky writes.** When the provider
  cannot report a repository's merge rules, the plain head-guarded merge stays
  available but administrator bypass and auto-merge are withheld.
- The AI description drafter names the provider's own term (a GitHub pull
  request, a GitLab merge request).

### Fixed

- **GitLab, validated live against gitlab.com** — a supervised suite
  (`tests/gitlab_live.rs`, `docs/gitlab-sandbox-runbook.md`) drove every read and
  write the adapter offers against a private sandbox project and found seven
  places where the adapter and the real GitLab disagreed:
  - A merge request's and an issue's **timeline now shows closed, reopened,
    merged and label changes** — GitLab keeps them out of the notes, so none of
    them ever appeared.
  - **System notes read as plain text.** GitLab sends some as HTML (a title
    change) or Markdown (`marked … as **ready**`), which the timeline showed raw;
    a title change is now a *renamed* event and a draft toggle a *ready for
    review* / *converted to draft* event, and the timeline no longer prints the
    word "noted" in front of a provider's own sentence.
  - **A merge request nobody approved no longer reads as approved.** GitLab
    reports `approved: true` for a project with no approval rules.
  - **Pipeline logs are readable.** A real job trace carries the runner's
    timestamp and stream prefix on every line, colour sequences and the markers
    that fold sections on the web; they are stripped.
  - **A refused merge says why.** GitLab answers a bare `405 Method Not
    Allowed`; the message now names the reason from the request's merge status
    (still a draft, pipeline not green, unresolved discussions, …).
  - **A burst of calls no longer fails on the free plan's rate limit.** GitLab
    answers `HTTP 429 … retry after 2s`; a short wait is now waited out (twice at
    most) instead of surfacing as an error.
- **The desktop never misses a notification after reconnecting to a bridge
  that restarted.** When the bridge could not resume from where the desktop
  had read (it restarted, or its window moved on), the desktop's read position
  started again at 0, so a drop before the next notification made the bridge
  treat it as a brand-new client and replay nothing. It now restarts at the
  point the bridge names in its `hello` (`outboundSeq`, the same rule the phone
  follows), so everything after it is replayed (`cursor_after_hello`).
- **Reset in Settings → Keyboard shortcuts is disabled when there is nothing
  to reset** — including the actions whose default differs between macOS and
  the rest (next / previous split), whose Reset was always enabled.
- **Opening a named pipe, socket or device no longer hangs a worker.** The
  editor, the preview and chat attachments refuse anything that is not a
  regular file before opening it.
- **The app's git no longer gets in an agent's way or waits forever.** Every
  git the app runs skips optional locks (background status never takes
  `index.lock` while an agent commits) and never waits for a terminal
  password prompt; fetch and pull give up after 120 s and push after 600 s
  instead of hanging on a remote that does not answer.
- Issue rows in the dock's source surface align their icon with the title
  instead of stacking it above.

### Removed

- The per-agent *Automatic mode when launched by an agent* switch
  (`AgentProfile.workersUnattended`) and `agentUnattended.ts`: the shared access
  mode replaces both (`agentAccess.ts`).

## [0.0.88] - 20261109
### Fixed

- **The arrow keys no longer type boxes at the start or end of the message.**
  0.0.87 stopped one form of it, but an arrow with nowhere to move (→ at the
  end, ← at the start) still reached the composer as text — WKWebView writes
  it as the classic Mac key code (→ is U+001D), which 0.0.87 did not
  recognize. The editor now treats those codes, and any other control
  character an engine writes, as the key they stand for, and removes any that
  get through after an edit; line breaks and tabs stay text.

### Changed

- **The composer no longer suggests or autocorrects words.** macOS's inline
  predictions (the grey completion while typing) and its autocorrection are
  off in the chat composer, so nothing is written that you did not type.
  Misspellings are still underlined.

## [0.0.87] - 20261109
### Fixed

- **Typing in the chat composer no longer slows down as the window fills.**
  On macOS, WebKit reads the text around the caret after every keystroke and
  every frame, walking the page position by position until it reaches
  selectable text — and the app is not selectable, so the walk crossed the
  whole window (sidebar, other panes, every row of a long chat) twice per key.
  Measured in WKWebView with a busy window: 20 keystrokes took 5–16 s, now
  2–10 ms. The editor now carries a selectable stop on each side.
- **The arrow keys no longer type boxes into the composer.** When WKWebView
  hands an arrow (or Home, End…) to the page as its AppKit character
  (U+F700–U+F7FF) instead of as its command, the editor now moves the caret
  as the key meant, instead of writing an unprintable character into the
  message.
- **A file's chip stays one character on macOS.** WebKit drops
  `contenteditable="false"` from inserted markup, so the caret walked into a
  chip's name, typing there was lost, and ← could not leave it. The editor
  marks every chip atomic again after each edit, never rests the caret inside
  one, and steps ← / → over a chip itself — also before a chip that starts a
  line, where WebKit alone cannot place the caret. After a paste the caret
  lands right after the chip and its space.
- **A file whose path has spaces is mentioned whole.** Picking it from `@`,
  or dropping it from the project, writes `@"My Docs/notes v2.md"` (browsing a
  folder with spaces keeps the quote open: `@"My Docs/`), as the phone does,
  so the agent reads one path instead of two words.

## [0.0.86] - 20261103
### Changed

- **Agents reporting no longer rewrite the app's state file on every tool
  call.** Each hook report (every tool call of every agent) rewrote the whole
  `state.json` — and turned the backup ring — while holding the state lock.
  The agents' reported state is now written by one background task at most
  once a second (and on exit), so a burst of reports costs one write. Measured
  with an agent reporting 30 times a second: the app's extra CPU went from +10
  to +3 points. Every report still reaches the screen at once; only the disk
  write is grouped.
- **The five state backups are backups again.** The ring turned on every save,
  so while agents were working all five copies were from the last fraction of
  a second. It now turns at most once every 10 minutes, and the first save of a
  session still keeps what the previous session left.
- **An agent's report updates only what shows that agent.** The reported
  states were replaced as a whole on every report, so every row, tab and
  indicator reading any agent recomputed; now only the reporting agent's entry
  changes.

- **The sidebar follows git as it moves instead of asking every project every
  few seconds.** Each local repository's git directory is watched: a worktree an
  agent's CLI (or anyone) creates or removes, a commit, a stage, a checkout or a
  push that moves an upstream now reconciles that one project — its worktree
  list and its badges — the moment it happens, where before a commit or a stage
  waited for the next 15-second sweep. Only the git directory is watched (never
  the working tree, nothing indexed), so the cost does not grow with the
  project. Projects on an SSH host, and any the platform refuses to watch, keep
  the 3-second reconcile as before, and watched ones are re-checked every 30
  seconds in case an event was lost. A plain folder is watched for `.git`
  appearing in it, so it is no longer asked "are you a repository yet?" twice
  every 3 seconds. "Is this a repository?" itself is now answered by libgit2
  the way git answers it, without starting `git`. Measured on twelve real
  projects (seven repositories, five plain folders) with the app idle: **529
  `git` processes a minute before, 42 after** — the 30-second safety pass and
  the GitHub badges — and a worktree created from a terminal shows in about
  half a second.
- **Project cards no longer re-render every 3 seconds for nothing.** The check
  for project folders gone from disk replaced its answer on every pass even
  when nothing was missing, which made every card that reads it render again.
- **Badge sweeps spawn no `git` and re-render only what changed.** A worktree's
  row (changed / ahead / behind, its branch) is read from libgit2 in one pass,
  where every worktree used to cost two `git` processes on every sweep; at most
  four scans run at once on this machine and on a host's engine, so a sweep over
  every worktree no longer contends with everything else; and a worktree whose
  counts did not move keeps its badge as it was instead of every row re-reading
  a replaced record.
- **Spotting which agent a terminal runs costs the same with 1 terminal or
  30.** The process table is read once per scan and shared by every terminal,
  where it used to be rebuilt for each one (here and in a host's engine).

- `notify` 6 → 8.2 and `notify-debouncer-full` 0.3 → 0.7 (same licenses), for
  the setting that keeps a recursive watch from following symbolic links.

### Fixed

- **The app no longer slows the whole Mac down after a project as wide as your
  home folder is opened.** Watching a project for the file tree used to index
  every file under it and keep that index in memory, walking the folder again
  each time the system asked for a rescan. On a home folder — where OrbStack's
  VM folders mount the whole disk again — that index never finished and grew to
  tens of gigabytes in a day and a half, and macOS's swapping it in and out is
  what made chats, panels, scrolling and tooltips lag. The watcher now keeps no
  per-file index and follows no symbolic link out of the project: starting it on
  a home folder takes milliseconds and a few megabytes instead of growing
  without end. Switching projects while a watch is still starting no longer
  leaves several of them starting at once on the threads every other command
  shares — the latest switch wins and the start runs off them. The same watcher
  runs a project on an SSH host, which gets the same fix.

## [0.0.85] - 20261031
### Added

- **Worktrees created outside Uxnan start out hidden — until you touch them.** A
  scratch checkout an agent's CLI made, or any `git worktree add` run in a
  terminal, no longer lands in the left panel as one more row. It is set aside
  exactly like a worktree you hid yourself: counted in the same badge on the
  options button and in the project's *N hidden · Show* line, drawn again by
  *View hidden worktrees* or a search, and brought back on its own while it is
  selected, an agent works in it, it has changes or unpushed commits, an open
  pull request, or it is ready to close. *Show* it, pin it, or choose *Stop hiding
  worktrees* and it stays — showing one once makes it known. **Nothing that
  existed before disappears**: the first time a project is listed (this arriving,
  or the project being added) every worktree already there is taken in, and only
  worktrees that appear afterwards are new. Uxnan knows who made a worktree
  because whoever creates one for it — the new-worktree dialog, `worktree/create`
  (so an agent creating one through the control catalog), the pull-request and
  issue checkouts, a remote host's engine, and the bridge for the phone — leaves
  a small record in the worktree's own git folder, which lives and dies with the
  worktree. `WorktreeEntry` gains `createdByUxnan`; settings gain
  `knownWorktrees` and `worktreeBaselineProjects`.
- **Antigravity and OpenCode in Settings → Providers** and the status-bar
  usage popover — every provider the bridge reads can be pinned, six today.

### Changed

- **The left panel's header is calm again: three things in sight, the rest in
  one options menu.** Next to *PROJECTS* the header used to carry the attention
  pill, a hidden-worktrees pill and four icon buttons (add a folder, refresh,
  sort, new terminal). It now keeps the title, the attention pill — the one
  signal that must escape the tree — the **Add project** button and a single
  **panel options** button. Its menu holds *New terminal* (with its shortcut, and
  *Choose a terminal profile* as a submenu once profiles exist), the view (tree,
  by status, by review), *Sort projects* and *Sort worktrees* as submenus that
  show their current choice, *View hidden worktrees (N)* — a checkbox that only looks at the hidden rows —
  and *Stop hiding worktrees*, the action that ends the hiding, and *Refresh
  worktrees*. The held-back count that
  had its own pill is now a badge on the options button — strong while rows are
  held back, quiet once you are looking at them — so it is still visible with the
  menu closed; each project's *N hidden · Show* line is unchanged. With fewer
  buttons the *PROJECTS (N)* label keeps its count until 15rem of panel width with
  the attention pill showing (13rem without) instead of 22rem/16rem.
- **Codex spend shows its cost** in Settings → Providers — an estimate at
  OpenAI's API prices, the bridge's new Codex price table — instead of "No
  price"; Claude Sonnet 5.5's estimate reads its cache at the published 0.05x.
- **The status-bar usage popover is wider and denser.** 30rem (never wider than
  the window), one block per provider: name and plan, one line per window
  (name · bar · % used · "in 3d 6h", the clock time on hover), then its money
  and its resets; a provider that is not signed in or failed says why in its
  own block, and the list scrolls only past the window's height. Plan, resets,
  money and reset times always come with a pinned provider, so their four
  per-provider status-bar checkboxes are gone.
- **Settings → Providers** shows each provider's plan beside its status — said
  once, no account-type badge repeating it — and names the CLI it was asked
  through (`GitHub CLI (gh)`, `Antigravity (agy)`, …).
- **Banked resets from the status-bar popover**: a provider's resets show with
  their count and next expiry, and Codex's can be used from there — **Use…**
  opens the same confirmation Settings does (`RedeemResetDialog.svelte`), and
  only its confirm button redeems. Settings lists each reset with its expiry.
  Claude Code's resets are listed with how to use them (`/limit-reset` in Claude
  Code), with no button.
- **Antigravity in the spend chart**, now that the bridge reads its tokens.
- **Windows and balances are named in the UI language** ("Semanal",
  "Fable (semanal)", "120 créditos disponibles"), from the ids the bridge sends,
  through one formatter (`usageLabels.ts`); every balance a provider reports is
  listed, not just one.

### Changed

- **A chat's approval or question stays pinned until a person answers it.**
  Nothing closes it on a clock any more (the bridge no longer auto-rejects
  after five minutes). One the agent withdrew, or whose run ended, reads *No
  longer waiting for an answer* — never "Denied" or "No answer in time"
  (`chat.approvalTimedOut` / `chat.questionTimedOut` are gone).
- **A card answered elsewhere while this window was closed or offline settles
  from the bridge's stored outcome** (`Conversation.approvalOutcome` /
  `questionOutcome`) instead of offering its buttons again.


### Added

- **"Needs you" alerts for chats.** When an agent in a bridge chat asks for an
  approval or a question and that chat is not on screen, the desktop says so
  once per request: a toast while the window has the focus, an OS notification
  when it does not (`src/lib/state/chatAlerts.ts`, behind Settings → *Idle
  notifications*, whose description now says so).


### Changed

- **The new-chat screen is composer-first and never grows with the history.** The
  hero and the composer sit at a fixed anchor of the pane, and below them the
  history has a box of its own with at most the three newest conversations of the
  folder and *See all conversations (N)*. Nothing expands in place any more, and
  the history arriving from the bridge — or not at all — no longer moves the
  composer (it used to be pushed up and scrolled out of view by a long list of
  sessions).
- **Agent sessions moved to the Conversations tab.** The agents' own sessions in a
  folder that no conversation continues (started in a terminal or the agent's own
  app) are no longer listed on the new-chat screen: one quiet line, *N agent
  sessions in this folder outside Uxnan*, opens the Conversations tab on a new
  **Agent sessions** view — searchable by title, filterable by agent, with the
  same pick-up (asking the terminal that holds a session to let it go first) and
  the same note for agents that cannot list theirs. A session nothing could name
  reads *Untitled {agent} session*. The replica keeps one list per folder
  (`ChatStore.agentSessions`) that the line's count and the view both read.
- **Sessions with no title get one.** The bridge now names an agent session its CLI
  keeps no title for (OpenCode's, Codex's with no name or preview) from its first
  exchange; the view shows *Naming…* on those rows and asks again every five
  seconds (at most 18 times) until the names arrive. The sessions that were Uxnan's
  own naming runs are no longer listed.

## [0.0.84] - 20261030
### Fixed

- **The Intel Mac installer builds again.** Its bridge runtime is assembled on an
  Apple Silicon runner, and npm refuses to install another CPU's package even
  when told the target, so the x86_64 keychain addon stopped the build (and
  the Apple Silicon one with it). The target's native build is now taken from
  its published tarball after the install.

## [0.0.83] - 20261030
### Changed

- **macOS builds move to GitHub's `macos-15` runners.** CI, the platform smoke
  run, the host-engine build and the release DMGs ran on `macos-14`, whose
  images GitHub retires on 2026-11-02 (with scheduled brownouts before that,
  which already failed every pull request's macOS leg). Both DMGs are still
  built on Apple Silicon, the Intel one cross-compiled; the minimum macOS the
  app supports is unchanged.

### Added

- **Hide a worktree from the left panel, and bring it back.** *Hide from the
  list* in a worktree's right-click menu, and *Hide idle worktrees* in a
  project's ⋯ menu (it takes only the ones the panel already calls quiet: clean,
  nothing unpushed, no agent). It is a reversible view choice, not a removal:
  the worktree stays on disk, in the search palette and in the agents' control
  surface, and the panel says what it is holding back — a pill in the header
  (*N hidden*, one press to show them dimmed, again to hide them), a
  *3 hidden · Show* line under each project, and the same switch in the view
  menu, with *Show all again*. It works in the tree, by status and by review. A
  hidden worktree comes back by itself while it is **selected**, while an agent
  in it **works, waits on you or has an unread result**, and when it is **ready
  to close** — so the *Ready to close* lane and its count are never thinned out
  — and goes again when that stops. One that an agent surfaced stays put after
  its result is read, until you select another worktree, so a row never leaves
  from under the pointer. Pinning one shows it again; searching looks
  through hidden ones; the primary worktree can't be hidden. The list is saved
  with the rest of the panel (`hiddenWorktrees`, `sidebarShowHidden`).
- **The panel says why it is empty.** *Every worktree here is hidden* (with a
  *Show N hidden* button) is no longer the same message as *No projects yet*,
  and a project with no worktrees known yet says so.

### Changed

- **A worktree with no branch is named after its folder, not "(detached)".** A
  checkout of a tag, a commit or a PR used to read *(detached)* everywhere, so
  three of them were indistinguishable. The card, the hover card, the search
  palette and the remove / note / batch-close dialogs now show the folder name,
  with *detached at 9fceb02* as the second line (and *branch not read* for a
  host git couldn't be asked on).
- **Every card in the by-status and by-review views names its project.** The
  second line leads with the project's own icon and its name, a notch stronger
  than before, so two worktrees on `main` of different projects read apart at a
  glance. The tree keeps it implicit. Below 15rem the reason a worktree has no
  branch gives way to the project name.

### Added
- **The installer carries its own bridge**, so chats and the phone work on a
  machine with no Node: the official Node.js 24 LTS binary for the installer's
  platform (pinned SHA-256) plus `uxnan-bridge` built from the same commit,
  hashed file by file into a manifest (`scripts/build-bridge-runtime.mjs`,
  bundled as the `bridge-runtime/` resource; `docs/bridge-runtime.md`). The app
  copies it, verifying every file, to a per-user folder and registers it as the
  user's service through the bridge's own `install-service`.
- **First launch sets the bridge up** (`managed`, now a fresh install's
  default): a bridge already serving the local channel is used; a registered
  service is started; an independent `uxnan-bridge` on PATH is registered
  rather than duplicated; only with none is the bundled one installed. A state
  saved before keeps its mode — `off` still costs nothing.
- Settings → Bridge & mobile: **Set up the bridge**, **Use Uxnan's bridge**
  (in place of an independent one too old to talk to the desktop, or that does
  not start) and **Remove the bridge** (its service and runtime; never
  `~/.uxnan`). The version row says which bridge runs and who updates it.
- A **new welcome tour** (version 3): chat or terminal, continuing on the
  phone; reaching this computer over the LAN, Tailscale or the user's own
  relay; agents working together through `uxnan-cli`; **turning on the agents
  found here**, every one checked by default; **pairing a phone** with the
  running bridge's QR right in the tour; and a closing checklist (bridge as a
  service, agents on, phone paired).
  The tour's pictures of Uxnan Desktop and Uxnan Mobile (`welcome/mock/`) now
  speak the app's language (English and Spanish) through the app's own i18n.

### Changed
- **Agent logos ship with the app and render offline.** Every catalog agent's
  mark comes from the repository's single set in `assets/agents/` (four drawn
  SVGs and the vendored vendor favicons — the files the site and the READMEs
  show), copied into `static/agents/` by `scripts/sync-agent-marks.mjs` before
  dev and build. The app no longer asks Google's favicon service for a logo:
  the backend-fetched logo path (`agentLogoCache.ts`) is gone, in Settings →
  Agents, the welcome tour and everywhere `AgentLogo` draws.
- The bridge Uxnan installed is kept at the version the app carries: when the
  app updates, it switches the bridge at a moment no turn runs, atomically —
  the new runtime is verified before anything stops, and when it does not come
  up the service is put back on the previous one. "Update automatically" now
  only concerns an independent (npm) bridge.
- The app never runs npm any more: its npm installer (`bridgeclient/install.rs`)
  is gone, replaced by the bundled runtime (`bridgeclient/runtime.rs`).
- Settings → Agents and the welcome tour share one owner for detecting and
  adding agents (`state/catalogAgents.svelte.ts`); the Bridge window and the
  tour share one pairing surface (`PhonePairing.svelte`).
- A development build sets up the bundled bridge only when asked, never on its
  own (the service it would register is the machine's one bridge).
- The pairing countdown reads as minutes and seconds (`8:55`, `formatCountdown`
  in `clock.ts`), in the Bridge window and the tour alike.
### Added

- **A Conversations tab** — every conversation the bridge has, this project's or
  all of them: search by title and by what was said (the bridge answers, it owns
  the history), filters for agent, state, where it started and archived, grouped
  by age, with a details pane (agent, space, state, where it started, what it
  continues, the last exchange) and *Continue in chat*, *Continue in terminal*,
  *Continue with another agent…* and *Fork*. Side by side when wide, stacked when
  narrow. It is the same catalog the phone lists: closing a chat tab only closes
  a view; archiving is what takes a conversation out of the lists.
- **Continue with another agent…** from any conversation's menu: a new
  conversation with the agent and model you pick, carrying this one's context
  (*Selected context*, *Just a reference* or *Full copy*), in a chat — or in a
  terminal, where Uxnan delivers the context with your first message and then
  reopens the agent's own session. The new conversation says where it came from
  (with the exact context the agent got, one click away) and how delivery went;
  the original says where it went on.
- **Fork** and **Session info** in the chat's menu (agent, model, folder, where
  it started, its ids) — the phone already had both.
- Control surface: `chat/fork`, `chat/forward` (hand a chat to another agent as a
  new chat whose first message carries the source's context: `selection`,
  `reference` or `fork`; the receipt's `status` is the bridge's proof of
  delivery) and `chat/search` (titles and what was said, answered by the bridge,
  snippets redacted, paged). `chat/start` gains `continueFrom` and `strategy`.
  `uxnan-cli` gains `chat fork`, `chat forward`, `chat search` and
  `chat start --continue-from`. Idempotency keys reach the bridge as
  `clientTransferId`.

### Changed

- **The new-chat screen stays short:** the three newest conversations here,
  *See all conversations (N)* (the Conversations tab, this project), *Continue
  from…* to start the new chat with another one's context, and at most three of
  the agents' own sessions in the folder. The long embedded list and the
  archived section are gone (archived conversations are a filter of the tab).
- Chat control entries return the bridge's own invalid-params and not-found
  errors instead of a generic internal error.

### Fixed

- **A project removed on the phone while the app was closed no longer comes
  back.** The first sync of every start is a full snapshot without removals,
  and uniting both lists published the project again — to the phone too. The
  project mirror now remembers which local projects it has seen in the bridge's
  registry: one that left the registry meanwhile is removed here, and only
  what was added here while the bridge was away is published. A removal made
  offline is kept in the same record and always sent, also when a single
  project changed.


### Changed

- **Images and files sit inside the sentence you write.** In the chat
  composer, a pasted, dropped or picked image or file becomes a chip in the
  text, right where the caret was — *in this image ⟨a.png⟩ you can see X, and
  in this one ⟨b.png⟩ Y* — instead of a thumbnail strip above it, and the agent
  receives it in that same place, so it knows which words go with which
  picture. A chip moves with the text, goes away whole with one Backspace (or
  its ✕), copies as `[name]`, and keeps its long name readable by shortening
  it in the middle; resting on an image chip shows the image. Sent messages
  show their chips the same way, inline — resting on an image shows it whole,
  a click opens it, and a text file shows its first lines. Chips survive a
  failed send, editing a queued message, a set-aside draft and switching tabs.
  A pasted screenshot is named `image-1.png`, `image-2.png`… so two are told
  apart.

## [0.0.82] - 20261022
### Changed

- **A long conversation opens at once, and its work opens when you ask.** The
  bridge now sends each run of steps as one summary (*Ran 156 commands · 31
  edits*, how many failed, the files they changed) instead of every step in
  full — the conversation that froze the app went from 46 MB to about 1 MB.
  Opening a work group reads its steps from the bridge and draws a hundred at
  a time, with *Show 100 more steps* for the rest; a step shows the end of its
  output, with *Show the full output* (or the full command) when there is more;
  an edit reads its diff when it opens. A run the agent began before the chat
  was opened and goes on live reads as one group, its earlier steps a click
  away. If something is too large to send, the chat says so instead of
  retrying.
- **The agent's reasoning shows where it happened.** Instead of one *Thinking*
  block above the turn — cut to its start, so what the agent was thinking
  *now* never showed — each stretch of reasoning is a row among the commands
  it led to: *Thinking* while the agent is still writing it, *Thought* after,
  followed by its own words on one line. Opened, it reads as formatted text in
  a box that follows the newest words while they stream, unless you scroll up
  to read. Work groups count thoughts too (*Ran 12 commands · 4 thoughts*).
- **`chat/read` keeps listing the steps a chat took** (`uxnan-cli chat read`,
  the `chat_read` tool), read from the bridge's summaries: a turn lists its
  newest 100 steps, after a `… N earlier steps` line when it took more, and a
  command is its first 400 characters. The agent's reasoning is not listed.

### Added

- **A turn written in the agent's own app appears in its open chat.** When you
  carry on a conversation in Claude Code, Codex or another wired agent's own
  terminal, the bridge notices its transcript changed and the open chat reloads
  its newest turns — before, the desktop showed them only after reopening.

### Fixed

- **A conversation too large for the bridge channel no longer locks the app in
  a reconnect loop.** A response over the channel's 32 MiB frame limit (a long
  conversation's page) closed the connection; the app reconnected at once,
  reloaded the open chats and got the same response again — about twice a
  second, for as long as that chat stayed open, with every round costing the
  bridge the whole page. A connection that ends within ten seconds of opening
  now backs off like a failed attempt (0.5 s doubling to 30 s), the same policy
  for this machine's bridge and a host's, and the reason it closed is written
  to the diagnostics log.
- **Closed chats let go of their conversation.** Every chat opened in a session
  kept its whole history in memory until the app quit, and every reconnect
  loaded all of them again. A conversation now lives while a chat shows it —
  or until the bridge confirms a message it was still sending — and a
  reconnect reloads only the chats on screen.

## [0.0.81] - 20261015
### Changed

- **A subagent is its own card.** What the agent delegated to — its task, still
  working or failed, and its report, which opens in place — sits between the
  work groups instead of being one more row of the log, as on the phone.
- **A turn that answered in several responses folds the earlier ones too.** The
  answer is the text after the last block or after the agent's last response
  (Codex's commentary before its final answer folds with the work) — the same
  rule as the phone.

### Added

- **A question can be answered in your own words.** When the agent allows it
  (Claude Code, Codex, OpenCode), the chat's question card has a field under
  its options: what you type replaces a single choice or joins the picks of a
  multiple one, and a question with no options is answered by typing alone.
  Enter moves on, and sends on the last question.

- **Charts, tables and lists in chat.** An agent can now send a view as typed
  blocks — stats, bar and line charts, tables, lists, comparisons, choices —
  that the bridge draws in one design. The desktop shows them as any other view
  and needed no change for it.

### Fixed

- **Antigravity names conversations again.** The title run asked for a pinned
  `gemini-3.6-flash-low`, which `agy` 1.3.x no longer lists, so every name
  failed. The model is now read from `agy models`: the lowest tier of a flash
  family, else any `-low` id, else agy's own default — the same rule as the
  bridge.
- **Codex models past the first page are listed.** `model/list` is paged
  (`nextCursor`); the listing now follows it.
- **OpenCode 2's model list no longer comes back empty.** In a folder its
  background service had not seen, `opencode models` printed nothing the first
  time; OpenCode 2 is now asked with `--standalone`.
- **pi and Zero are found where they now install.** pi's managed installer
  (`~/.pi/agent/bin/pi`) and Zero's renamed npm package (`@twigpine/zero`) are
  in the shared install table (`shared/agent-locations.json`).
- **A bridge update reaches the model pickers without restarting the app.**
  The desktop kept each agent's model list for its whole session, so after the
  bridge updated itself (or was updated) the chat still offered the old list —
  Claude Code's duplicated models among them. Every reconnect now asks again
  for the lists already shown, replacing each when the answer arrives and
  keeping it if the bridge cannot answer; slash commands are asked again too.
- **Agent views match the app's colors.** A view sits on the chat card (or the
  dialog when fullscreen), its text, border, focus ring, fonts and corners follow
  the theme, and its status colors and chart palette come from the bridge. The
  view had been reading chart variables the theme does not define, and its fonts
  and corners were never sent. The font stacks end in system faces the sandboxed
  page can load.

## [0.0.80] - 20261009
### Fixed

- **A chat on a concrete Claude model reads as its alias.** A conversation
  picked as `claude-opus-5-5` before the picker moved to aliases shows
  *Opus 5.5* and its effort knob, instead of the raw id with no knob.

## [0.0.79] - 20261008
### Added

- **Agent views in chat.** When an agent shows a view (the bridge's
  `view_show`), the chat renders the page inline: fetched with `view/read` only
  when its card nears the screen, served from a dedicated `uxnan-view` scheme
  with its own no-network policy, and framed with `sandbox="allow-scripts"` alone
  (an opaque origin that cannot reach the app or its IPC). It follows the app's
  theme, reports its own height, opens links only after asking, and can be
  expanded. **Annotate** picks elements in the page: a picked element stays
  highlighted while a popover anchored to it takes the note, each note leaves
  a numbered marker (click it to edit or delete), and *Add to message* puts
  them all in the composer, like a message the page proposes — nothing is sent
  on its own. `view_render` (`view/render`, `uxnan-cli view render`) draws a
  prepared page off screen — inside a sandboxed frame, out of reach of the
  app's IPC — and returns its screenshot, console errors and height; the
  bridge's `view_check` uses it so an agent sees its page before showing it. At
  most four frames stay live. A block type the app does not know now shows a
  one-line notice instead of nothing, as on the phone. A view never folds away
  with the work behind "Worked for…": it opens the answer.

### Changed

- **`chat/read` pages a long answer and says why a turn failed.** An answer
  longer than 16 KiB used to come back as its last 16 KiB only, with no way to
  read the rest; `answerFrom` (`uxnan-cli chat read --answer-from <byte>`)
  returns the part from that byte, and every turn reports `answerFrom` and
  `answerLength` so a caller can page through all of it. A failed turn carries
  the bridge's reason in `error` (it used to read as an empty answer), and a
  view the agent showed is listed among its steps.
- **A new chat picks its access mode before the first message.** The composer
  of a new chat carries the access-mode pill, in its colours, and the
  conversation starts in the mode chosen there.
- **The agent and its model are one pill.** Its menu puts a rail of the agents'
  logos beside the chosen one's models: pointing at another agent shows its
  models, and picking one picks that agent too. An agent that is not installed
  stays on the rail, dimmed, with the reason in its tooltip. In a running
  conversation the pill leads with the agent's logo.
- **Older models fold away.** Models the agent's CLI calls older (today only
  Claude Code's, which lists its newest models by alias) sit under one
  *Older models* row at the end of the list — in the chat and in the AI commit
  and PR-body pickers — open from the start when the chosen model is one of
  them, and searched like the rest.
- **The composer attaches with a paperclip** instead of a plus.

- **The Claude model pickers list what Claude Code offers.** *Settings → AI
  commit* and *Settings → GitHub → AI PR body* now ask the installed `claude`
  for its models (its stream-json `initialize`, no turn and no tokens) instead of
  reading the hand-kept `CLAUDE_MODELS` table, which is gone. They keep showing
  exact versions — the model each alias runs today, then the older ids the
  account can use — under Claude Code's own labels, so a new model appears
  without an app release. A `claude` that will not answer shows an error rather
  than an empty list. The bridge reads the same request for the phone.

### Fixed

- **The composer fits a narrow chat.** Its toolbar used to spill past the
  composer's edge — the access mode and even the send button outside it —
  when the chat was squeezed (the built-in browser opened wide beside it): a
  toolbar pill could not shrink. Now the pills shrink and truncate; below
  36rem of composer the effort and access-mode pills keep only their icon (the
  mode keeps its colour, and both keep their tooltip), and below 24rem the
  model pill keeps only the agent's logo.

## [0.0.78] - 20261007
### Added

- **Claude Sonnet 5.5 in the Claude model pickers.** `CLAUDE_MODELS` in
  `agentcli.rs` gains `claude-sonnet-5-5`, so *Settings → AI commit* and
  *Settings → GitHub → AI PR body* can draft on it. Added to the bridge's twin
  list in the same change set.
- **Claude Haiku 5.5 in the Claude model pickers.** `CLAUDE_MODELS` in
  `agentcli.rs` gains `claude-haiku-5-5`, so *Settings → AI commit* and
  *Settings → GitHub → AI PR body* can draft on it. Added to the bridge's twin
  list in the same change set, so both surfaces offer the same versions.

## [0.0.77] - 20261006
### Changed

- **Switching tabs no longer stalls.** Moving focus between a chat's composer
  and a terminal (which every tab switch does) cost about 120 ms on each side
  in a busy workspace, and moving the pointer between regions paid the same.
  The cause was how the hover- and focus-revealed controls were styled: the
  webview re-checked every element of the page on each change. Those styles
  are now keyed to the elements that use them, and a focus change costs under
  a millisecond. Measured on a workspace with six long chats and three
  terminals: showing a terminal went from ~300 ms to 30–60 ms, showing a long
  chat from ~400 ms to 40–60 ms.
- **A long chat renders its newest turns.** The timeline starts with the newest
  six turns and brings older ones in as you scroll up or press *Load earlier
  messages*, without moving what you are reading; a chat tab in the background
  goes back to its newest turns. Hidden chats had been nearly all of the page:
  the same workspace went from ~119 000 elements to ~38 000, and the app's web
  process from ~1.8 GB to under 1 GB.
- **Switching back to a terminal is a repaint.** A hidden terminal keeps its
  GPU renderer instead of giving it back, up to a budget set by the resource
  mode — 4 in Balanced, 6 in Performance, none in Efficient (the old behavior).
  Settings → Resources shows it as *Hidden terminals kept ready*.
- **A running agent no longer keeps the app repainting.** The live
  *Working…* line and a running step's verb swept a band of light by
  animating a background gradient, which repainted the text on every frame;
  the band is now a window moved by `transform` over a brighter copy of the
  words, which the compositor draws alone (`ShimmerText`). The Comet Trail
  (nine separately animated dots) gives way to one turning spinner in the
  working colour, the same glyph the app's dialogs use while they wait —
  sidebar, tabs, project cards and the chat alike. With an agent working
  and its chat on screen the app's web process went from ~8 % busy to
  ~1–3 %, the same as with nothing moving.
- **Terminal output no longer measures the page.** Every chunk any terminal
  printed — hidden ones included — read the pane's geometry, forcing a layout
  while an agent streamed in a background tab; it now reads the visibility the
  pane already tracks.


## [0.0.76] - 20261004
### Added

- **Terminals on a Linux, macOS or Windows host outlive the connection.** A small
  program of the app's own, the host engine, is uploaded over SFTP the first
  time a terminal opens on a host and owns its terminals there: a closed lid, a
  Wi-Fi handover or an app restart no longer ends them or the agent in them.
  The tab says the connection was lost, and when the host is back the terminal
  is repainted exactly and carries on — nothing is typed into it again. After an
  app restart it also brings back what had scrolled above the screen. A
  restarted app finds each tab's terminal by its persistent id. All of a host's
  terminals share one SSH channel, and a link that goes silent is noticed in
  about 30 seconds — the tabs say so and the host is reconnected — instead of
  the two minutes the SSH keepalive takes.
- **A project on a host refreshes by itself.** With the host engine there, the
  project folder is watched on that machine: the file tree, the open tabs and
  Changes follow an agent working in it or a commit made in a terminal there,
  with nothing polled. An updated app keeps talking to the engine that holds
  the host's terminals, whichever build it is, so an update never strands them,
  and the builds no engine runs from any more are removed from the host. On
  Windows the engine listens on a pipe only your account can open and is
  started outside the SSH session, so closing it does not end your terminals;
  Ctrl+C still interrupts what runs in them.
  A host the engine cannot run on (no build for it, a `noexec` home) keeps
  plain-channel terminals, which end with the connection.
- **An agent on a host shows its state as precisely as one here.** Connecting
  to a host wires the agents it has with the same reporters this machine uses —
  only those it has, keeping everything else in their configs — and each report
  travels over the engine's channel to the tab it came from: the working /
  waiting / done cards, the checks and the notifications — with the finished
  turn's prompt and reply, read from the transcript on the host — also for a
  turn that ended while the lid was closed. Proven with Claude Code on a real Linux host.
  Follows the hooks auto-install setting. The engine can also close an agent in
  one of its terminals, with the same code this machine uses.
- **Settings → Agents → Hooks shows a host's agents too.** With a host
  connected, the title of the agents list is a picker: this machine by default,
  or a connected host, whose own agents replace the list — wired, removed and
  shown there by its engine. One machine at a time, so the pane stays the same
  length however many hosts you keep.
- **An agent on a host uses this app's tools.** The control surface's MCP tools
  and the integrated browser reach it through the host engine — launched with
  that host's own catalog (its engine's endpoint, a Claude config written there,
  `--standalone` only for an OpenCode 2 there) and answered as the tab that shows
  it. A `localhost` link it opens is brought here through a forward. Same
  settings as a local terminal.
- **Every installer carries the host engine for every platform it can run
  on** — Linux, macOS and Windows, x86-64 and ARM — whatever machine the app itself is
  on, so a Windows laptop sets up a Linux server like a Mac does. Nothing is
  downloaded, on either side: a host with no Internet access works the same.
  The six builds are about 11 MB together.

- **Hosts behind a bastion connect.** `ProxyJump` — one bastion or a chain, and
  bastions with a `ProxyJump` of their own — is followed inside the app, each hop
  with its own key check and login, and `ProxyCommand` carries the connection
  when the configuration says so. The jump-host field in the form used to be
  saved and then ignored.
- **Second factors.** A server that asks more than a password — a one-time code,
  a key *and* a code — shows its own questions in a dialog, with the code visible
  as you type it where the server allows it, and the connection waits for the
  answer.
- **Replacing a key that changed.** When a machine is reinstalled, the
  key-changed dialog offers *The machine was reinstalled — replace the key*: the
  old entries are backed up to `known_hosts.old` and only they are replaced.
- **Editing a host.** A host typed by hand can be edited in place, keeping its
  id and projects; an imported one takes a new label (the rest comes from
  `~/.ssh/config`).
- **A page for each host.** *Details* on a host's row in Settings → Hosts opens
  it: a connection check, one step per row (the route, whether its first hop
  answers and how fast, its key, sign-in, its shell, the host engine, the round
  trip, agent forwarding) that never signs in to find out; everything the
  machine reported, with each agent's version; and every terminal its engine
  holds — including ones an earlier run of the app left there — with *End*.
- **Old worktrees on a host are cleaned up there.** Settings → Git → Cleanup
  has a machine picker; on a connected host, its engine finds and removes its
  own abandoned worktrees by the same rules as here.
- **`host/list` and `host/show` describe the host engine.** The control surface
  reports, for a host running it, the engine's version and platform and the
  link's round trip; `host/show` also lists every terminal the engine holds,
  including ones no tab shows. Read from the engine already running — a read
  never starts one.
- **The desktop links to a host's own bridge.** When a connected host's account
  runs `uxnan-bridge`, the desktop now holds a link to it — its record read by
  the host engine, its socket carried by an SSH channel to that host's
  loopback, so no port is opened anywhere. It follows the host's connection,
  and looks again every 30 seconds while there is none. The window keeps a
  separate replica of each host bridge's conversations — its own unsent
  messages and seen marks, and chat tabs that name the machine — so nothing of
  one machine's chats mixes into another's.
- **The host engine installs and keeps a host's bridge.** It finds a bridge
  the account already has — one you installed yourself is the one used — or
  installs one into `~/.uxnan/bridge` with that machine's own npm (no
  administrator), and keeps it running without an OS service, restarting it
  when it ends; it updates itself there like anywhere else. A bridge it
  installs opens no port: its LAN listener starts off, and the phone is meant
  to reach it through your relay; opening the LAN on that host (for the same
  network, or a tailnet) is a separate choice, and the engine restarts the
  bridge to take it. A phone pairs with a host's bridge the way it pairs with
  this machine's — and a QR no phone could use (no relay, no LAN) is refused
  with the reason instead of drawn.
- **A host's bridge on its page.** Settings → Hosts → Details shows the host's
  own bridge — yours or Uxnan's, its version, whether it runs and who keeps it
  running, whether this window is linked to it, and how phones reach it — with
  Install, Start and keep running, and Stop; *Use my relay* puts it on the
  relay this computer already has, with no token typed (this computer's bridge
  admits its key, `relay/admitHost`), and *Set up relay* deploys one for it
  with the same dialog as here; *Open on this host's network* is the
  one switch that publishes a port there, off by default; and *Pair a phone*
  opens the pairing window for that bridge.
- **A host's bridge keeps its identity across a reboot.** Its secrets live in
  a file there sealed with AES-256-GCM, under a key this app makes for that
  host and keeps in your OS keychain (Keychain, Credential Manager, Secret
  Service) — the one secret this app stores, and only where the system encrypts
  it. The host engine is handed the key at each connect and gives it to the
  bridge when it starts it, so a reboot no longer means pairing your phone
  again. The bridge's current identity is kept when it moves to the file.
- **A host bridge's agents use this app's tools.** A chat on a host's own
  bridge gets the same tools as one here — the browser, terminals, files — through
  that host's engine: its agents call the engine's own endpoint with a token that
  reaches the tools and nothing else, the engine relays the call here, and it is
  answered as a chat's agent scoped to its conversation's folder on that host.
  Proven with a real Claude Code on a host.
- **"Continue as chat" works for a terminal on a host.** The agent session a
  host terminal holds is told to that host's own bridge, which asks it for the
  session when the phone or the desktop wants to continue it; "Continue as
  chat" opens the conversation on that bridge, and "Open in terminal" resumes
  it with that machine's own CLI.
- **Chats for a project on a host.** While a host's own bridge is connected,
  its projects offer chats like local ones — from the tab strip, the row menu,
  the launcher and the sidebar — and they run on that bridge, with that
  machine's agents. A host chat tab whose bridge goes away says whose it is
  and looks again on Retry.
- **You can see which machine a terminal is on.** A terminal tab on a host
  carries a small badge with the host's name and a dot for how it stands, and
  its title dims while the host is away. A host project's card in the sidebar
  shows the same dot, with the link's latency in its tooltip.

- **Headless work on a host runs on that host.** An orchestration's headless
  steps — and the tasks a coordinator agent adds with `task/create` — whose
  worktree belongs to a host's project run there, by its engine, with the
  host's own agent CLIs and sign-ins: the same runner, the same capture, named
  and cancellable the same way. The host engine speaks protocol 16 for it
  (`AgentRun`, `AgentCancel`, `Precondition`), and the runner it uses is the
  one this app uses, now in the workspace engine.
- **Automations on a host.** The editor has a **Machine** once you have a host:
  pick one and the folder browser lists that host's folders, and the steps
  offer the agents installed there. A run does everything on the host — the
  folder check, the precondition in that machine's shell, the per-run worktree
  under its own `~/uxnan/worktrees`, every step — and its history is kept here
  with the host's name beside the folder. A scheduled run is handed by the
  runner to the open app, which holds the connection; with the app closed or the
  host not connected the run is recorded as unavailable, saying why. An agent
  working in a host's project can propose one there (`automation/propose`;
  `automation/list` and `automation/show` report the `target`).

- **Hosts your own `ssh` reaches.** A host whose SSH configuration asks for
  something only OpenSSH itself can do — Kerberos, a FIDO2 security key, a
  smartcard, host-based authentication, a `ProxyUseFdpass` proxy or a
  `KnownHostsCommand` — is connected through this machine's own `ssh`, with your
  config, `known_hosts` and agent, and everything works over it: terminals in
  the host engine, files, git, search, ports and the host's bridge. On macOS and
  Linux it logs in once and every channel shares that login; Windows' OpenSSH
  cannot share one, so there each channel signs in on its own. It never prompts:
  a host that wants a password, or a key not in `known_hosts`, stops with
  OpenSSH's own sentence. A host's page has **Connection → Connect with**
  (*Automatic*, *Built-in client*, *System ssh*) and says which carries it and
  why; `host/list` and `host/show` report `carrier` and `systemSsh`, and
  `host/connect` can answer `systemSshFailed`.

### Changed

- **The AI commit draft for a host's project is written on the host**, by the
  agent picked in Settings → AI commit as that machine has it, standing in the
  worktree. When the host lacks that agent, it is written here from the staged
  diff read there, as before.
- **A conversation on a host is named by that host's agent.** The generated
  name for a session in a host's terminal is asked of the agent there, in its
  folder; it used to start this machine's CLI in a folder that is not here.
- **A host that drops leaves what you were looking at.** The file tree,
  Changes and History keep what they had read, under a line saying the host is
  offline and how long ago it was read, and read it again when the host is
  back. Nothing in them can be changed meanwhile.
- **The host row in Settings → Hosts wraps on a narrow window**: its actions
  drop under the host's name instead of squeezing it.

- **Your SSH configuration is read at every connect**, not once when the host
  was added, and a host typed by hand is resolved through it too — so `Host *`
  defaults, an edited `HostName` or a new bastion take effect on the next
  connect, as they would for `ssh`.
- **`IdentityAgent`, `IdentitiesOnly`, `CertificateFile`, `HostKeyAlias`,
  `UserKnownHostsFile`, `GlobalKnownHostsFile` and `StrictHostKeyChecking` are
  honoured.** A password manager's agent is used, a full agent no longer burns
  the server's attempts on unrelated keys, certificates are offered with their
  key, and `accept-new` records a new key without asking.
- **A password or passphrase is kept in memory until the app closes**, so a
  dropped connection to a host that needed one comes back on its own. It is never
  written, a wrong one is forgotten at once, and a one-time code is never kept.
- **Keys are offered in the order that interrupts you least**: an encrypted key
  nobody has unlocked is asked for only after the agent's keys have been tried.
- **A host project whose folder is gone says so.** With its host connected,
  the project is asked of the host engine, and marked missing — like a local
  one — only when that machine's filesystem says the folder is not there. A
  host that is offline leaves its projects as they were.
- **The folder picker for a host is the host engine's.** Adding a project
  that lives on a host lists its folders through the engine, with the code
  that lists this machine's; a very large folder still says it was cut. SFTP
  is now used only to put the engine on the host.
- **A host's ports are read by its engine.** The ports button asks the host
  engine, which reads that machine's own socket table — the kernel's directly
  on Linux, so a server without `ss` answers too; `lsof` on macOS; `netstat` on
  Windows — instead of commands sent through the host's shell.
- **A tab on a host is named by the agent running in it.** Start Claude Code,
  Codex or any other known agent by hand in a host terminal and the tab and
  its sidebar row follow it, as they do here: the host engine looks at that
  machine's processes — only while you are connected — and says when the agent
  in a terminal changes, including to a window that reconnects.
- **Worktrees on a host.** A project that lives on a host now lists, creates
  and removes its worktrees like a local one — new or existing branch, base,
  an optional folder of your own, and the same optional branch cleanup — done
  by the host engine with the same placement rules. They land under the host's
  own `~/uxnan/worktrees` (the global custom root is a folder on this machine,
  so only a project's own root applies there), and creating or removing is
  refused while the host is disconnected.
- **A host's git is run by its engine.** Changes, History and a project's row
  on a host now run the same git code there that they run on this machine,
  through the host engine, instead of commands sent through the host's shell:
  one answer per read, no per-shell quoting, and git's own words when it
  refuses. **Push and pull use your forwarded agent**: with `ForwardAgent` on,
  everything the engine starts — its git and its terminals — follows the agent
  of your latest connection, so it keeps working after a reconnect.
- **A host's files are served by its engine.** The file tree, the editor, the
  previews and search on a project that lives on a host now run the same code
  there that they run on this machine, through the host engine: git-ignored
  files are dimmed, a save is atomic and keeps the file's permissions, search
  works in a folder that is not a repository, and duplicating no longer pulls
  the file across the connection. Every file action is one command that names
  its machine, still fenced to the host and connection it was prepared for. A
  host where the engine cannot run says it has no project files; its terminals
  keep working.

### Fixed

- **A headless step on a host's project no longer runs in this machine's
  folder of the same path.** Orchestration and automations took a host's path
  as a folder here; when one existed with the same name, the step ran on the
  wrong machine.
- **A chat's agent is scoped to the right machine's project.** An agent of this
  computer's bridge whose folder had the same path as a project on a host could
  be scoped to the host's project; the scope now always reads a folder on the
  machine it is on.

- **A chat that finished or started asking while the desktop was reconnecting
  shows it at once.** The activity tracker adopts the bridge's live set on
  every sync (`SyncChanges.live`): working, waiting for you, or neither —
  including a thread that did not change since the last sync.
- **A terminal on a Windows host opens in the shell its owner chose for SSH.**
  With OpenSSH's `DefaultShell` set to PowerShell, the host engine still
  started `cmd` for every terminal; it now starts what an SSH login there
  starts — `DefaultShell` when set, `cmd` otherwise, as `sshd` does.

- **An encrypted key can be unlocked.** The passphrase you typed was sent as a
  password and the key was retried without it, so the app asked for it forever.
- **`ForwardAgent` works.** It was saved and never requested, so git on the host
  could not use the keys held here.
- **The handshake asks for the key types already on file first**, so a host
  with a recorded key is always checked against it instead of passing as new by
  presenting another key type.
- **An agent launched on a host is no longer pointed at this machine's
  tools.** Claude Code and Codex started on a host got the registration of this
  app's control tools — a config file in this machine's app data, a
  `127.0.0.1` address here — which names nothing on the host — and OpenCode got
  `--standalone` when this machine's OpenCode is version 2, which a host's
  OpenCode 1 rejects. A host launch is now typed as it is.
- **Saving a file keeps its permissions.** The editor saves through a new file
  renamed over the old one, which came out with default permissions: a script
  saved in the editor stopped being runnable, and a private file became
  readable by other accounts. The saved file now keeps the mode it had.
- **Wiring an agent's hooks keeps its config file's permissions.** The file
  was rewritten as a new one, so a private config (`0600`) came out readable by
  the machine's other accounts, and a shared one private.
- **The file tree's watcher reports only its own folder.** On macOS the system
  also hands over the creation of the watched folder and of the folder above
  it, which reached the tree as changes it does not show. The tree here and a
  host's engine now share one watcher, which keeps every report inside the
  folder it watches.

## [0.0.75] - 20261003
### Changed

- **The relay indicator says whether a phone is actually using it.** A relay
  that is connected but carrying no phone — phones on the same network or over
  Tailscale connect directly — now looks quiet: a muted cloud and *Ready — no
  phone is using it* on hover. Only a relay carrying phones lights up green,
  with how many beside the icon (*Carrying 2 phones*). The popover says *Ready*
  or *In use*, and with no phone on the relay it explains that nearby phones
  connect directly. Connecting, can't connect, off and the update dot are
  unchanged.

## [0.0.74] - 20261003
### Fixed

- **A new chat shows its first message at once.** The conversation's first
  read of the bridge left as the first message was sent; when it came back
  after the bridge had already created that message's turn, it put the chat
  back to empty until the next event arrived. A read that crossed a newer event
  is now asked again, so nothing a later notification brought is undone.

### Added

- **Your relay in the status bar.** Once a relay is set up, a cloud icon beside
  the backend indicator says how it stands at a glance — green connected, amber
  connecting, red can't connect, muted off — with a dot when a newer relay is
  ready to deploy. Its popover shows the bridge's reason when it cannot
  connect, the relay's address, the phones using it by name, its version with
  **Update relay**, and a way straight to Settings → Remote access. With no
  relay set up it stays out of the way.
- **How each phone is connected.** The phones list in Settings → Bridge & mobile
  and the Bridge window now label every connected phone *LAN*, *Tailscale* or
  *Relay*, as the bridge reports it. A bridge too old to say shows no label.

## [0.0.73] - 20261003
### Added

- **Remote access, in Settings → Bridge & mobile.** It explains the three ways
  a phone reaches this computer — the same Wi-Fi, Tailscale, or your own relay
  — and sets the relay up for you: paste a Cloudflare account ID and an API
  token (the *Edit Cloudflare Workers* template) and the bridge deploys a free
  relay into your own account. The token is sent once and forgotten unless you
  choose to keep it in the system keychain. Once it is there, the section shows
  whether it is connected, how many phones use it, its address and version,
  and lets you turn it off, update it, give it a new address or remove it. A
  relay you deployed yourself can be used by its address; the section shows
  the key it must list. Without a bridge, or with one too old for it, the
  section stays visible and says why.

### Changed

- **The access menu offers what the agent can do.** It lists only the modes
  the conversation's agent can honor, adds **Plan only** where the agent has
  it, and is hidden for an agent with none. A conversation whose mode its agent
  no longer offers says so above the composer, with the mode it runs in now.
  The modes read the same as on the phone: *Request approval*, *Approve for
  me*, *Full access*, *Plan only*. A new conversation starts in its agent's
  default mode, which the bridge sets.

### Fixed

- **An approval always shows its card above the composer.** When the same
  approval reached the app twice — a reload of the turn racing the live
  request — the duplicate broke the card above the composer, leaving only a
  "Waiting for you" line in the conversation and nothing to answer it with.
  A request is now one card whatever copies of it arrive.

## [0.0.72] - 20261002
### Changed

- **The *Context compacted* line says why.** Hovering it tells why the agent
  compacted and by how much (*Context reduced from 182K to about 24.5K
  tokens*), in the same words as the phone; the line itself stays quiet.

## [0.0.71] - 20261002
### Changed

- **Every queued message can be edited, cancelled or sent now — the first one
  too.** A message sent while the agent works stays yours until the agent
  takes it, which now happens when the step it is in ends, so a long or hung
  command never locks it. *Reaching the agent* shows only for that hand-over.
- **Send now forces it.** While the agent works it reads *Stop the agent and
  send this now*: it stops the running turn and that message runs next, on
  every agent — what gets an agent stuck in a command moving again.
- **The chat shows "working" the way the rest of the app does.** The pulsing
  blue dot is gone: a running turn and a running step carry the Comet Trail,
  in the same green as in the sidebar and on the project cards, and their text
  (*Working for 12s*, the step's verb) carries a soft sweep of light while it
  is live — still under reduced motion.

### Fixed

- **Files dragged from the system file manager land on the chat composer on
  macOS and Linux.** On a Retina Mac (and a scaled Linux screen) a drop on the
  composer was hit-tested at half its real position, so it missed the composer
  and the paths were typed into the active terminal instead. The drop position
  is now scaled only on Windows, the one platform that reports it in physical
  pixels.
- **One file that cannot be attached no longer loses the rest of the drop.**
  Each dropped or picked file is attached on its own; one that fails (too
  large, gone) is named in a toast and every other one is still attached.
- **A folder dropped on the composer from outside the project is written as
  its path** (quoted when it has spaces, as a terminal gets it) instead of
  failing with "is not a file". A folder of the project is still mentioned as
  `@folder`.

## [0.0.70] - 20260930
### Added

- **AppStream metadata on Linux.** The AppImage, `.deb` and `.rpm` install
  `dev.luisgamas.uxnandesktop.appdata.xml`, so software centres and the
  AppImage catalog show the app's summary, description, license and links. The
  app now declares its category too (`bundle.category`): *Development* in the
  Linux desktop entry, *Developer Tools* on macOS.

### Changed

- **A message sent while the agent works always waits in the queue**, editable
  and cancellable, and the composer says what happens next: *it reaches it at
  its next pause* on an agent that takes input mid-turn, *it goes out when it
  finishes* on any other; the send button reads *Queue*. While the bridge hands
  the first queued message to the agent, its bubble reads *Reaching the agent,
  at the end of its current step* with no actions, and it drops into place when
  the agent reads it. *Send now* is offered only when nothing is running.
- The control catalog's `chat/send` says a message sent to a working agent
  reaches it at its next pause (or when its turn ends).
- **Every time reads on the 24-hour clock** (`14:30`), whatever the language —
  chat messages, the Git history, automations, provider resets, the last
  update check. One module (`src/lib/clock.ts`) writes them all; they used to
  follow the system's 12-hour clock in some places and not in others. Uxnan
  Mobile writes times the same way.
- **The Linux packages run on older distributions.** The AppImage, `.deb` and
  `.rpm` are built on Ubuntu 22.04, so they need glibc 2.35 instead of 2.39:
  Ubuntu 22.04, Debian 12 and their derivatives can start them.
- **Tauri CLI 2.12 builds the installers.** Its newer linuxdeploy and GTK
  plugin fix AppImage crashes (`EGL_BAD_PARAMETER`) on recent Mesa, and the
  AppImage now runs natively on a Wayland session instead of forcing X11; it
  uses the system's `xdg-open` rather than carrying its own. On Windows, the
  installer an update runs now closes the open app through the Windows Restart
  Manager instead of killing it by process name.

### Fixed

- **The Linux AppImage starts for any user.** The file that launches the app
  inside it (`AppRun.wrapped`) was executable by its owner only, so an image
  mounted by someone else — under firejail, which is how the AppImage catalog
  tests every entry — stopped with *Permission denied* before drawing a
  window. The release now builds it executable by anyone, and leaves out
  `libwayland-client`, which AppImages must not carry.

## [0.0.69] - 20260928
### Added

- **The pairing code, next to the QR.** The Bridge window's *Connect a phone*
  shows the running bridge's manual code (`ABCD-EFGH`) under the QR, with a
  copy button, for a phone that types it (*Enter a code instead*) rather than
  scanning. It comes from the same bridge (`bridge/pairingCode`, what
  `uxnan-bridge code` prints); a bridge older than that shows the QR alone.

### Changed

- **Money is written one way everywhere.** Spend, cost and credit went
  through two formatters with different rules: totals followed the system
  locale, credit always showed cents. One formatter (`formatMoney`) now writes
  every amount as its currency is written, US dollars as `$1,234.56` in every
  UI language, with cents under 100 and whole units from 100 on, the same rule
  the phone uses.

- **The usage popup says when an account has nothing to meter.** A provider
  that answers fine but reports no quota window (a free Grok account, say) now
  reads "No quota to meter for this account", as Settings does, instead of
  "No data".

## [0.0.68] - 20260928
### Changed

- **Queued messages show where they will run.** Below everything, in the
  queue's order, as the outlined bubble with their position and *Send now*,
  *Edit* and cancel — instead of a list in the dock. *Edit* brings a queued
  message's images and files back too and leaves no cancelled bubble behind.
- **The composer says what happens to a message sent while the agent works**:
  *it takes this message now* on an agent that takes input mid-turn with
  nothing waiting, *it waits in the queue* otherwise. **Stop** stays next to
  Send while a message is being written.
- **A turn a message interrupted stays whole.** What the agent said before
  your message reached it is shown as written — not folded into *Worked for* —
  and ends with *Continues below*; the message is marked *Reached the agent
  while it was working*.

### Fixed

- **A message handed to the running agent no longer disappears** for a moment
  before its turn starts.
- **Send now is not offered while the agent waits on an approval or a
  question**, when the bridge would refuse it.
- **A conversation opens at its end.** A chat that loaded in a tab or
  workspace not on screen — every tab restored at start-up, a chat opened in
  the background — showed its first turn instead of its last until you
  scrolled, and a place kept in one was lost the same way. The timeline now
  settles whenever it changes size, so it reaches its end (or where you left
  it) when shown, and stays at the end as late images load.
- **The spend chart's columns keep one shape.** Only a column's top segment was
  rounded, by at most its own height, so a day whose top agent spent little
  ended flat while the next was round; and the gap between agents came out of
  each segment, so a small share could vanish. A column is now one rounded
  shape whatever it holds, and every agent's segment stays visible, apart from
  the next.

## [0.0.67] - 20260928
### Fixed

- **A chat you haven't looked at stays in the sidebar after the app
  restarts.** A conversation that finished — or failed — while its tab was not
  in view used to drop off its folder's list the moment the app restarted (an
  update included), as if you had seen it, although the phone still listed it.
  The desktop now remembers which chats you have opened, by the bridge's
  clock, so one that finished while the app was closed or before an update is
  still listed as done (or failed) until you open it. The first run after
  updating counts every chat already there as seen.

## [0.0.66] - 20260928
### Changed

- **The welcome tour teaches the terminal ⇄ chat hand-off.** Its *Terminal or
  chat* step now says a session moves between the two (*Continue as chat*,
  *Open in terminal*) and the phone step mentions *Continue here*. The tour
  shows once more to everyone who saw the previous one (`WELCOME_VERSION` 2).

### Fixed

- **The status bar's usage popup shows Codex again.** A Codex account that
  now reports its limits under different names (a single monthly window, say)
  showed "No data" in the popup while Settings → Providers had its meters, and
  no longer counted toward the gauge's colour. When the windows you chose to
  show no longer exist, the popup and the checkboxes in Settings fall back to
  the provider's first window, and the next change you make there keeps only
  windows that still exist.

## [0.0.65] - 20260927
### Added

- **Continue an agent's terminal session as a chat, and back.** A terminal
  running an agent tells the bridge which session it holds, so no chat or phone
  writes into it meanwhile: a chat of it says it is open in a terminal and
  offers *Continue here*. *Continue as chat* on the terminal tab closes the
  agent there once it is idle (a signal to its process, never keystrokes) and
  opens the conversation that continues its session, with its history; the
  phone asking for it does the same. *Open in terminal* in a chat reopens its
  session in a new terminal with the agent's own profile. Only a terminal whose
  shell runs holds a session: a tab restored from the saved layout holds it
  again once its agent is back.
- **Sessions in this folder.** A new chat lists the agents' own sessions in its
  folder that no conversation continues yet — from a terminal, here or
  elsewhere, or the agent's app — to pick up as the chat.

### Fixed

- **Naming a session or writing a commit message no longer leaves a session in
  the agent's own history.** Each of those short runs was kept by the CLI like
  a real conversation, filling `claude --resume` and every session list with
  "Below is an excerpt of a terminal session…". Claude Code, Codex and pi now
  run them without one (`--no-session-persistence`, `--ephemeral`,
  `--no-session`); for the CLIs that cannot, the bridge's session list leaves
  them out by how their prompt opens (`shared/src/agents/one-shot.ts`, checked
  by a test against the desktop's prompts).

## [0.0.64] - 20260927
### Added

- **A scroll rail for the conversation.** A short mark per message you sent
  sits faintly on the chat's right edge, the one on screen a little longer.
  Pointing at it grows the nearest marks and shows that message with the end
  of its reply; a click (or ↑ ↓ and Enter) jumps there — the rail the phone
  has for the same conversation.

- **Drop files on the chat composer.** Files dragged from Finder / Explorer or
  from the file tree land in the composer: one of the conversation's project
  is mentioned as `@path` (the agent opens it itself), an image is attached
  when the agent takes images, and anything else is attached as a file. The
  composer lights up while files hover over it.

### Fixed

- **The `/` and `@` list stays on screen.** On a new chat, where the composer
  sits mid-pane, a long list of files or commands ran up under the tabs and
  hid its first rows. It now opens below the composer when there is more room
  there and is never taller than the room it has.
- **A file dropped on the chat no longer goes to a terminal.** Every OS drop
  used to be typed into the active terminal wherever it landed; one router now
  hands a drop to what is under the pointer.

### Changed

- **Providers and usage follow the design system.** Status dots are the app's
  `StatusDot` (the Providers tabs announce their state), loading shows the
  `Spinner`, the account type is a `Badge`, the refresh interval is the same
  select as the global one, the spend section has the settings section header,
  its legend rows are full list rows with the app's focus ring, and the usage
  popover's type sizes, icons and footer button come from the tokens. The
  context ring's warm tone keeps its contrast in the light theme.

## [0.0.63] - 20260927
### Fixed

- **A provider's organization hides with the account.** Claude names an
  organization after its owner's email, which showed in full beside the
  blurred email; it now blurs and shows with it.
- **A provider asked directly says so.** Claude Code's and Codex's limits read
  *Asked of Claude Code itself* (or Codex) instead of *No data source*.
- **The browser captures a hidden page on Windows too.** A workspace whose
  page was not on screen timed out on Windows, where WebView2 does not paint a
  hidden controller: it is now shown off the window for the capture and hidden
  again. The capture now runs on real Windows and Linux machines in CI.

### Added

- **The context ring says where the plan stands.** For Claude Code, Codex and
  Grok, the ring's tooltip adds the plan's most pressing window (its used
  share and when it resets) and, when the pace so far hits the limit before
  the reset, when that happens — with a dot on the ring. The plan is read for
  the chat's agent whether or not it is activated in Providers.
- **Long messages fold.** A long message you sent shows its first ten lines
  under a fade, with *Show more* / *Show less*.
- **Back where you were.** Returning to a conversation read earlier in the
  session opens it where you left it, not at the bottom.
- **Attach any file.** "+", a paste or a drop attaches files of any kind (up
  to 20 MB each), for every agent: they travel by their name and the agent
  opens them with its own tools. They show as chips in the composer and in
  the message; images still go as images to an agent that takes them.
- **Send a queued message now.** A message waiting behind the running turn
  can go now — into that turn, for an agent that takes a message while it
  works, or as the next turn at once when nothing runs.
- **Questions one at a time, answered from the keyboard.** When the agent asks
  several questions they come one at a time (*1 of 3*, Back / Next), a single
  choice moves on by itself, and 1–9 pick an option.
- **What your agents spent, in Settings → Providers.** Every model response the
  agents on this PC recorded — chats, bridge turns and terminal sessions alike —
  per day, agent and model, over 7, 30 or 90 days, in cost or tokens: the
  headline total, a column per day stacked by agent (each agent keeps its own
  colour; hover a day for its figures), each agent's share, and the models
  behind it. Click an agent to focus the chart, the total and the models on it.
  Cost is what the provider billed where the CLI records it, else an estimate at
  API prices (said so); a model with no known price reads *No price*, never $0.

### Changed

- **One effort picker for every agent, showing the level that really runs.**
  The model's knobs left the model menu for a picker of their own beside it:
  the brain mark the phone uses for effort and the level's name, and a menu of
  the model's own levels, one per line, with its default marked. Untouched, a turn runs at that default (the bridge sends
  it), so the pill never shows a level that is not used; an agent that names no
  default offers "Default" first. A thread without a model yet shows its
  agent's default model's levels.
- **Plan limits come from the bridge, and macOS no longer asks for the
  Keychain.** Providers asks the bridge (`agent/usageStats`), which asks Claude
  Code and Codex themselves for their limits — the app reads no credential, so
  the *Access required* / *Grant access* step and its re-grant after every
  update are gone, Codex in keyring mode works, and the phone sees the same
  numbers. A Codex reset is redeemed through the bridge too.
- **The access mode says itself in colour.** The composer's access pill takes
  the phone's colours — amber when the agent asks first, green when it approves
  edits on its own, red with full access — so the mode reads at a glance, and
  each mode in its menu shows its icon in the same colour.

### Removed

- The native usage reader (`usage.rs`), the OS credential-store reader
  (`credstore.rs`) and their commands (`usage_read`, `usage_detect`,
  `usage_grant_access`, `usage_codex_redeem_reset`), with the `zeroize` and
  `security-framework` dependencies: the bridge is the one reader.

## [0.0.62] - 20260927
### Added

- **A message shows the images sent with it.** The bubble of a sent message
  showed only its words (or `[1 image attachment]`); its images now sit beside
  it as thumbnails, from the bridge (`turn/attachment`) or, while it is being
  sent, from the message itself. A click shows one whole.
- **A message that did not reach the bridge is kept, and can be retried.** Every
  chat message waits in an outbox on this machine until the bridge has it; one
  that failed — or was in flight when the app closed — comes back after a
  restart as a failed bubble with **Retry**, **Edit** and *Dismiss*. Before,
  a failed send lived only in memory.
- **Saved drafts.** Editing a queued or failed message no longer appends it to
  what the composer held: that text is set aside in a *saved drafts* card above
  the composer, kept with the tab, to put back or throw away — as on the phone.
  A failed message's images come back with it.

### Changed

- **One Bridge row in the sidebar.** "Connect a phone" and the row that appeared
  under it for a new bridge are one **Bridge** row: a coloured badge is its
  state — green online, amber starting or needing a look, red stopped or
  failed, blue a new version or an update under way — and a
  small counter says how many phones are connected now. It opens the **Bridge**
  window — the bridge's state and version with its update, every paired phone
  and connected desktop and whether each is connected, and the QR that
  connects a phone.

### Fixed

- **An answer followed by a notice stays open.** When the bridge closed a turn
  with a notice (a background task cut short), the notice counted as the
  turn's last step, so the whole answer folded away behind *Worked for…*. The
  answer and its notice now show under the fold.

## [0.0.61] - 20260926
### Changed

- **"Check again" in Settings → Bridge & mobile asks the bridge for the newest
  version right now** (`bridge/checkForUpdate`), so a release is offered the
  moment it is out instead of within the hour.

## [0.0.60] - 20260926
### Fixed — the chat composer works like the phone's

- **`@` lists the project and reaches its files through the bridge.** A bare
  `@` showed "No matching files." — the desktop searched its own disk and only
  for a name. It now asks the bridge that owns the conversation's folder, as the
  phone does: `@` or `@dir/` lists the folder, a name searches the project, and
  a picked folder drills in.
- **A `/command` is sent as a command however it got into the message.** The
  agent's commands loaded only once `/` was typed at the caret, so one recalled
  with ↑, pasted or restored from the draft went out as plain text.
- **Images: up to 10 per message, and dropped ones too.** The same limit as the
  phone (it was 8 and extra images vanished silently; a toast now says so), and
  images can be dropped onto the composer.

### Fixed

- **A click on a link that navigates late reports it.** A link through a
  redirector starts loading after the 350 ms an action was watched for, so the
  agent was told nothing changed while the page moved. A click that follows a
  link now keeps watching for up to 1.5 s; any other click answers as quickly as
  before.

### Added

- **Update the bridge in one click, from the sidebar.** While a newer bridge is
  published, a row under the phone says **Update the bridge to …**; it asks the
  bridge to update itself (`bridge/update`) — it stops, installs and its service
  brings it back — and the app says when it is back on the new version, or what
  failed. Settings → Bridge & mobile's **Update** and *Update automatically* ask
  the same way. Never under a running turn on any client.

### Changed

- **The bridge's update has one owner.** The window mirrors `update` from
  `bridge/status` and `stream/bridge/updated` in one place
  (`BridgeInstallStore`). Uxnan's own npm path is left for what the bridge
  cannot do for itself: installing it, and updating one older than updating
  itself or not run as your service — which is how a bridge from before this
  release gets updated.

## [0.0.59] - 20260926
### Fixed — chat order when the agent takes a message mid-turn

- The answer to a message the agent took while it worked now shows under that
  message, not above it: the bridge ends the running turn there and starts the
  message's own turn, which the chat already renders as a queue that moved on.
  The `delivered` turn handling is gone.

### Fixed

- **Running a development build no longer disturbs the installed app.** Both
  connected to the bridge under the same name (`desktop`), and the bridge keeps
  one connection per name, so they knocked each other off in a loop — the dev
  window flickered and the chats and agents in both froze. Each profile now
  connects under its own id, `desktop-<profile>`, derived from its profile
  directory (stable across restarts), so the installed app, a dev build and a
  disposable `UXNAN_DATA_DIR` share one bridge side by side.
- A development build wrote the Claude Code launch config for its terminals
  (`mcp/claude-<port>.json`) — and pruned stale ones — inside the installed
  app's profile; it now uses its own.

## [0.0.58] - 20260926
### Added

- **An agent can start another agent as a chat, and follow it.** `chat/start`
  (create group) starts a conversation with a bridge agent in a worktree — in
  a tab and on the phone, like one started in the chat tab — optionally with a
  first message; `chat/read` returns its newest turns (the message, the answer,
  the steps taken; redacted) and `chat/wait` waits for it to end its turn or
  ask something. On `uxnan-cli chat start|read|wait` and as MCP tools.

- **The chat shows a step while it runs.** A command, a tool call or a
  subagent appears as it starts, with the running dot, and its result replaces
  it where it stood (`LiveBlock`, replaced by `blockId` in the conversation
  replica). A step of a turn that ended never spins.

- **The chat says what every agent's tools did.** A tool row reads *Read*,
  *Searched*, *Listed*, *Fetched* or *Searched the web* with its file, pattern
  or URL — from the `kind` and `target` the bridge classifies for every agent —
  and an MCP call reads `server · tool`. A subagent opens to its report and
  shows when it failed, and a turn keeps only its latest plan instead of one
  card per update (`ChatActivity`, `timeline.ts`).

- **A welcome tour on first run.** Six steps — what Uxnan is, terminal and
  chat, the phone (with *Connect a phone*), agents calling each other through
  the CLI/MCP/API, the agents found on this machine, and the shortcuts to start
  (with *Add your first project* when there is none). The visuals are
  recreations of the app, not screenshots. It opens once per tour version
  (`welcomeSeen` in the settings) and again from the profile menu →
  **Welcome tour** (`WelcomeTour`, `welcome.svelte.ts`).

- **The chat composer does what the phone's does.** `/` lists the agent's
  commands in the folder — skills, your commands, the agent's and its
  built-ins, as the bridge learns them from the agent — and a picked one is
  sent as a command the bridge runs natively; `@` completes a project file;
  images come from **+** or a paste (scaled to 2048 px, up to 8), for agents
  that take them (`ChatSuggestions`, `composerTokens`, `imageAttachment`).

- **One layer with the phone** (architecture/02a §5.8.17). The chat's data is a
  **replica** of the bridge — threads, projects, shared settings and presence —
  converging through `sync/changes` on every (re)connect and whenever a
  revision skips one, so a conversation or a project started on the phone while
  the desktop was away is there when it connects. Turns are ordered by the
  bridge's `Turn.seq`, never by arrival.
- **Projects are one list with the phone.** `projectMirror.svelte.ts` mirrors
  the bridge's project registry both ways: a project added or removed here is
  added or removed on the phone and vice versa (conversations are never
  deleted); on connect the lists are united, never pruned by absence, and a
  removal made while the bridge was away is sent on reconnect.
- **The bridge runs as your service.** *Run it as a service* (`managed`)
  installs and starts the bridge's user service through its own CLI and only
  connects to it (`bridgeclient/service.rs`); it keeps serving the phone while
  Uxnan is closed, and Uxnan never stops it. An update re-installs and restarts
  the service.
- **Pair a phone from Settings → Bridge & mobile**: a QR drawn from the running
  bridge's own payload (`bridge_pairing_qr`, crate `qrcode`), with a countdown
  and *New code*. **Phones** lists every paired phone with its model, OS and
  app version and whether it is connected now; rename one in place (the phone
  and every other client show the new name — the latest rename wins, even one
  made on the phone offline) or unpair it. **Shared with your phones** holds
  the **Computer name** every client shows for this PC and the **Start
  folder** new projects are explored from, here and on the phone.
  The profile menu's *Edit profile* is now an icon button beside the name.
- **Connect a phone in one click.** A row under Search in the left sidebar
  invites to connect a phone — or, once one is paired, shows it by name with
  whether it is connected. It opens **Connect a phone**, one dialog for the
  whole window (`connectPhone`), also used by Settings: the QR shows at once;
  with the bridge off, one button runs it as your service first; and the
  dialog notices the phone arrive — newly paired or a paired one connecting —
  and names it, with *Pair another*.
- **Agent detection follows one rule, shared with the bridge**
  (`shared/agent-locations.json`, compiled into `agentcli.rs`): the headless
  resolver, Settings → Agents' detection, the hooks' presence check and the
  well-known `PATH` folders all read it, and it finds npm installs under the
  running node's own prefix (nvm, Homebrew, fnm).

- **A chat's lifecycle, the same on every device.** Closing a chat's tab only
  closes the view — the conversation goes on, on the bridge and the phone. The
  sidebar lists a chat only while it is open in a tab or needs attention
  (working, waiting on you, failed, finished unseen), never the idle history,
  so twenty old chats no longer appear under a worktree when the bridge starts.
  **Archive** (restorable; an open tab turns read-only with *Restore*) and
  **Delete** (confirmed, "for every device") are explicit, from one action list
  (`chatActionsFor`) shared by the sidebar row's right-click menu, the chat's
  header menu and the new-chat screen, whose history now has *Show all* and a
  collapsed *Archived* section. They go through the bridge (`thread/archive`,
  `thread/unarchive`, `thread/delete`), so the phone follows.
- **Chats on the control surface.** Three catalog entries reach the bridge's
  conversations through the app's bridge client, scoped like everything else
  (a chat whose folder is outside the caller's scope is *scope denied*):
  `chat/list` (read — id, title, agent, model, folder, working/idle; one
  worktree's with `worktree`), `chat/open` (ui — its tab, or the one showing
  it) and `chat/send` (converse — a whole message, queued behind a running turn,
  receipted and audited). As MCP tools `chat_list` / `chat_open` / `chat_send`
  and as `uxnan-cli chat ls|open|send`; *unavailable* when Uxnan is not
  connected to the bridge. `docs/control-api-reference.md` regenerated.
- **A chat's agent gets Uxnan's tools.** While connected, the desktop gives the
  bridge its MCP endpoint and a **bridge-agent token** of its own, minted every
  start (`desktop/attach`, over the local channel; `desktop/detach` when
  Settings → Browser's `mcpEnabled` goes off). On the control server that token
  is a new caller, `Caller::Bridge { cwd }`: scoped to the project of the
  conversation's folder (`x-uxnan-cwd`, percent-encoded by the bridge and
  decoded here, so a folder with spaces or non-ASCII characters is still a
  valid header), `current` naming nothing, never a hook, audited as `bridge`;
  its browser calls land in that folder's browser. The bridge registers it for
  Claude Code, Codex, OpenCode, pi and Grok (Zero and Antigravity only read a
  user-global config) — verified end to end with the branch's bridge and real
  `claude`, `codex`, `opencode` and `pi` turns calling a tool with both headers.
- **Chat drafts, recall and edit.** A chat's unsent text is kept as its tab's
  draft (saved with the layout, `SavedTab.draft`), surviving tab switches and
  restarts. On an empty composer ↑ / ↓ walk the thread's earlier messages. A
  queued message can be **edited** — taken off the queue (`turn/cancel`) and
  put back into the composer once the bridge confirms — and a message that
  failed to send offers **Edit** next to *Dismiss*. Text put back is added
  below whatever is being written, never over it.
- **Chats in the sidebar, with the phone's conversations.** A worktree's agent
  view lists its bridge conversations beside its terminal agents (`ChatRow`,
  the same row tokens): the ones open in a tab or doing something, then the
  most recent up to four (`sidebarChats`) — a conversation started on the phone
  included. One state source for every chat surface (`ThreadActivity`, fed by
  every bridge notification and by `thread/list`'s live `activeTurnId`) speaks
  the terminal agents' vocabulary: working, **waiting** on an open approval or
  question (it read as `blocked` before, against 02d), blocked on a failed
  turn, done until seen. Chats count toward the worktree's leading state, the
  needs-you count and the status sort. A chat tab's name is always its
  thread's, and a name given before the first message becomes the thread's.
- **Chat tabs: agent conversations shared with Uxnan Mobile** ("one owner, two
  views"; architecture/02a §5.8.16). A new tab kind, `chat`, sits
  next to terminals and shows a conversation the **bridge** drives — the same
  threads the phone shows, live in both at once: a message typed on the phone
  appears here before its answer streams, an approval answered here retires on
  the phone, a rename or model switch on either shows on both. **Where to find
  it:** the tab strip's "+" gains a *Chat* group (*New chat* plus the folder's
  three newest conversations — ones started on the phone included), the worktree
  row's *Launch agent* submenu opens with *New chat*, and the project launcher
  dialog offers *Chat*. Local folders only: the bridge runs on this machine.
  **A new chat** opens on one question over the composer, whose toolbar picks
  the agent (fixed for the conversation's life — a different CLI cannot
  continue a native session) and optionally a model; the folder's existing
  conversations are listed below it. **A running chat** renders the agent's
  answer from the bridge's ordered `segments` (prose via `MarkdownView`), with
  consecutive steps — commands, edits, tool calls, subagents — grouped into one
  work group of compact rows (a pulsing dot while a step runs, red when it
  failed; each opens to its output or diff) and a live *Working for 12s* line.
  **Once a turn settles** its work folds behind *Worked for 1m 3s* (*Stopped
  after …* / *Failed after …*), each group closed to a summary (*Ran 3 commands
  · 2 edits*, and how many failed), leaving the closing answer open and a card
  of the files the turn changed (a click opens the file). Open approvals and
  questions wait in a dock **pinned above the composer**, the timeline keeping a
  one-line record of each; the dock also lists queued follow-ups (each
  cancellable) and the paused-queue banner (resume, discard). Messages show
  their time and a copy button on hover. The composer's toolbar holds what can
  change mid-chat — the model (`thread/setModel`), its run options, the access
  mode — as quiet pills, plus a ring showing how full the context window is.
  Also: stops the running turn, streams thinking, pages older turns in on
  scroll. The header names the conversation and its agent, and renames (the
  thread itself, so every client shows the name) or archives it. The model is the
  bridge's own: `Thread`/`Turn`/`Message` are imported **type-only** from
  `shared/` through a new `$shared` alias, not copied. Stores:
  `src/lib/bridge/{client,chat,conversation}.svelte.ts` and the pure layout in
  `src/lib/bridge/timeline.ts`; components:
  `src/lib/components/chat/`. A chat tab persists only its pointer (`cwd`,
  `threadId`, preselected `agentId`); the conversation lives on the bridge.
  Without a connected bridge the tab says why and offers *Connect*. **Pending
  the maintainer's visual review.**
- **Install and update the bridge without leaving Uxnan.** When `uxnan-bridge`
  is missing, a chat tab says so and offers **Install** in place (plus the
  command to copy); Settings → Bridge & mobile shows the installed version
  against the newest published one with **Install** / **Update**. Both run
  `npm install -g uxnan-bridge@latest` on the user's request
  (`bridgeclient/install.rs`, commands `bridge_install_probe` / `bridge_install`),
  stream npm's output to the window, and — when Uxnan runs the bridge
  (`managed`) — restart it on the new version; a bridge the user runs is left
  alone and flagged as needing a restart. npm refusing to write its global
  folder is recognized and explained. New setting `bridge.autoUpdate` (off by
  default): update on its own once a newer bridge is published, only while no
  turn runs on any device (`bridge/status` → `activeTurns`), once per version.
  **A bridge that cannot talk to the desktop is named, not hidden.** The client
  reads the bridge's lock (`bridgeclient/lock.rs`, `~/.uxnan/bridge.lock`), so
  a running bridge that publishes no local channel reads as **too old**
  (`outdated`: released before the channel — *Update*) or **running without
  the channel** (`channelOff`: an older process after an update, or
  `localControlEnabled: false` — *Restart the bridge*, new command
  `bridge_restart`), instead of "no bridge is running". `managed` no longer
  starts a second bridge over one holding the lock, reports at once when the
  bridge it started exits, and after an *Update* restarts a bridge that serves
  no channel. Settings → Bridge & mobile gains *Check again*.
- **Settings → Bridge & mobile**: the connection mode (off / use a running
  bridge / start it when needed), the live status with the reason and the fix
  when it is unreachable (the install or start command), and the phones
  connected to the bridge right now.

- **The desktop can talk to the Uxnan bridge** (architecture/02a
  §5.8.15). A new backend module, `bridgeclient/`, connects to the bridge's
  loopback-only local control channel as one more client next to the phone:
  it reads `~/.uxnan/local-control.json` (the file is the credential — size
  capped, strictly parsed, its token redacted from every `Debug` and never sent
  to the webview), opens `ws://127.0.0.1:<port>/control?client=desktop` with
  the bearer token, calls the bridge's JSON-RPC router with numbered requests,
  timeouts and a pending map that a closed socket fails at once, and forwards
  every `stream/*` notification to the window as `bridge:notification`. It
  remembers the last `seq` it applied and resumes from it after a reconnect.
  Three modes, the new setting `bridge.mode`: **`off`** (default — no socket,
  no file read, no timer, no process), **`attach`** (use a bridge the user
  already runs) and **`managed`** (also start `uxnan-bridge start` when none is
  running, resolved on `PATH`, and stop it on exit through its own
  `uxnan-bridge stop`, so it releases its lock cleanly). New commands:
  `bridge_client_status`, `bridge_client_retry`, `bridge_call`; status changes
  are emitted as `bridge:status`. New dependency: `tokio-tungstenite` 0.30
  (MIT, no TLS features — the socket is loopback only); `futures-util` gains
  its `sink` feature.

### Changed

- **One model picker for the whole app.** `ModelPicker` replaces both
  `AiModelPicker` (Settings → AI commit, GitHub PR drafts, orchestration steps)
  and the chat's own: models searchable and grouped by provider (OpenCode and pi
  report hundreds of `provider/model` ids), "Default model" first, and — in a
  chat — the model's run options (reasoning effort, …) as segmented controls
  above the list, summarized on the trigger ("Opus 5 · High"). It comes as a
  `field` (forms) or a `pill` (the chat composer). The chat store preloads
  every agent's models the first time a chat opens, deduplicating concurrent
  requests, so the menu opens on a full list. The chat's access mode moves to
  the standard radio menu with an icon and one line per mode
  (`ChatAccessMenu`).
- **Chat replies stream at the phone's measured pace, and stay cheap as they
  grow.** Streamed prose and thinking wait in a buffer for one render window —
  16 ms for a short reply, growing with its length to 100 ms (the phone's
  `_streamCoalesceWindow`) — and any other event lands the buffer first, so
  text and blocks keep their order. The reply renders as settled Markdown
  chunks (`src/lib/bridge/streamingMarkdown.ts`, the phone's conservative
  split: never inside a fence, a list, a quote or a table), one `MarkdownView`
  each, so an update re-parses and re-renders only the chunk still being
  written; each new chunk fades in once while the turn streams. Measured in
  the browser harness on a 6.9k-character reply at the bridge's 25 ms batch,
  CPU throttled 6×: script time 4.3 s → 0.38 s, long tasks 7 (up to 346 ms) →
  0, worst frame 350 ms → 33 ms.
- **One copyable code block and one status dot for every settings pane.**
  `CodeBlock` (a command, a script or output, with a copy button) replaces the
  hooks panel's private snippet and now also shows the bridge's install command
  and npm's output; `StatusDot` replaces the hand-drawn dots of Settings →
  GitHub, SSH hosts and Bridge & mobile, so a tone means the same everywhere.
  Settings → Bridge & mobile is rebuilt on them and on the settings' own
  `Combobox` (the connection mode), laid out like Settings → Updates.

### Fixed

- **`@` (and every Option character) reaches an agent in a terminal on
  macOS.** A TUI that turns on the Kitty/CSI-u keyboard protocol — Claude Code
  among them — got ⌥Q (the `@` of a Latin American layout, ⌥2 on a Spanish
  one) as an Alt shortcut, so the `@` never arrived. On macOS Option composes
  characters, so a key it composed is now sent as its text; Option with ⌘ or
  ⌃, and Option+Enter, keep their modifier (`terminal/keyboardProtocol.ts`,
  now with its own tests).

- **A chat's answer no longer folds away as work.** Claude Code, Codex and pi
  close each response with a zero-text boundary; the timeline took it for a
  block, so an answer that ended with one was hidden behind "Worked for …" on
  the desktop (the phone showed it). The boundary is now skipped
  (`timeline.ts`).
- **The first message of a new chat no longer stays in the composer.** Its
  debounced draft save was cancelled when the view gave way to the
  conversation, which then read the stale draft back; the draft is now dropped
  when the message goes out (and given back if the conversation could not
  start).
- **Titles are the bridge's.** The desktop no longer renames a new thread from
  its first message (a late rename could overwrite the generated title); a name
  given to the tab before the first message travels with `thread/start`.

## [0.0.57] - 20260925
### Fixed

- **The GitHub view's back button no longer scrolls away.** Its close, section
  switcher and refresh sat in a toolbar inside the scrolling content, under a top
  bar that only named the repository. The view now uses the top bar Settings and
  Automations use — back, the repository, the switcher and refresh, fixed above
  the content — so the three views share one height and one back button.

## [0.0.56] - 20260924
### Fixed

- **A terminal no longer freezes when the program in it asks which modes it
  supports.** OpenCode 2 sends that question (DECRQM, `CSI ? Ps $ p`) the moment
  it starts, and Uxnan's build had turned xterm.js's answer into an error: the
  tab stopped showing anything — the TUI never appeared, and neither did
  anything printed after it — while the same command worked in any other
  terminal. The frontend is now compiled for the webviews Uxnan actually runs
  on (macOS 11's Safari 14 and newer), which ships xterm.js intact; a test
  minifies xterm.js the way the build does and fails if the answer breaks
  again. Any TUI that queried a mode was affected since desktop 0.0.14.
- **OpenCode 2 shows its state again.** OpenCode 2 replaced its plugin API, so
  Uxnan's status plugin no longer loaded ("Plugin must export a default
  definition…") and an OpenCode tab never left its gray dot. The plugin now
  speaks both APIs from one file, so OpenCode 1 and 2 — and MiMo Code and Kilo
  Code, which run the same file — report working, waiting (a permission or a
  question), done, interrupted, failed and their sub-agents. With OpenCode 2 the
  card also shows your prompt, the tool in use and the agent's last reply.
- **An OpenCode error reads as text**, not `[object Object]`.

### Changed

- **OpenCode 2 is launched `--standalone`.** Its TUI is only a client of a
  background service shared by every OpenCode on the machine, which keeps the
  environment of whichever terminal started it — so every OpenCode tab would
  have reported, and used the agent tools, as that one tab, with a token that
  stops working when Uxnan restarts. A launch from Uxnan now gets a private
  server that belongs to its tab and ends with it. Uxnan reads `opencode
  --version` to decide (OpenCode 1 rejects the flag), picks up an upgrade at the
  next launch, and leaves a profile that already chose `--standalone` or
  `--server` alone. The cost is memory: about 585 MB per OpenCode tab instead of
  ~175 MB plus ~470 MB for the shared service once.
- **With OpenCode 2, its agent tools go only to the terminal Uxnan opens to
  launch it.** Before, every terminal carried them, so an `opencode` typed by
  hand could hand them to that shared service for good. A hand-typed `opencode`
  runs as normal, without the tools or a precise state; OpenCode 1 is unchanged.

### Added

- **Choose what the browser's ✕ does** (Settings → Browser → Close button):
  clear the page (the default), go back to the home page, or close the browser
  and the panel with it.
- **The browser's address bar searches.** Anything that is not an address —
  words, a phrase, a single name like `google` — goes to a search engine, as in
  any browser, instead of failing as `https://google`. Choose it in Settings →
  Browser: Google (default), DuckDuckGo, Bing, Brave Search or a custom URL with
  `%s`. Addresses on this machine and the local network (an IPv4 address,
  `host:port`) now load over `http://` too.
- **App shortcuts work with a browser page focused.** The dock and its
  surfaces, the sidebar, new terminals and worktrees, the palettes, Settings and
  Automations are heard even while the page has the keyboard — through the menu
  bar on macOS, the page's accelerator keys on Windows and its key presses on
  Linux — after the page gets its own keys first.
- **The macOS menu bar carries the app's commands** (File, View, Settings…)
  with your shortcuts, in the app's language, rebuilt when you rebind one.
- **Asks before closing over unfinished work.** Closing the window — its button,
  Alt+F4, ⌘Q, Close Window — now asks first when an agent is mid-turn or a file
  has unsaved edits.
- **Find and replace in the file editor** (Mod+F): the app's own bar — its
  inputs, buttons and switches — with a match count, match case / whole word /
  regex, and replace on demand.
- **Clear terminal** (⌘K on macOS; off macOS Ctrl+K stays the shell's
  kill-line unless you choose otherwise).
- **Ctrl+Shift+C / Ctrl+Shift+V copy and paste in a terminal** on Windows and
  Linux, the terminal convention that never collides with SIGINT.
- **Keyboard guide** (`docs/keyboard.md`).
- **One right dock per workspace.** The right side of the window is a single
  panel offering only the surfaces the workspace on screen has: **Files** (a
  project), **Git** (a git repository), **GitHub** (a local git repository, when
  enabled) and **Browser** (when enabled). A plain folder no longer offers Git or
  GitHub, and the Global space offers only the browser. The first time a
  workspace opens its dock it shows a chooser — one card per surface, with its
  shortcut — and after that each workspace reopens its dock on the surface it
  last showed (remembered in `settings.dock`, the last 200 workspaces).
- **A surface selector in the dock's top band**, the same control the GitHub
  view uses for its sections. Each option says what is worth knowing without
  opening it: the changed files, the pull request's checks, an agent waiting for
  a browser approval.
- **Shortcuts for each surface:** Mod+Shift+E Files, Mod+Shift+G Git,
  Mod+Shift+H GitHub, Mod+Shift+B Browser — each opens the dock if needed. A
  worktree's changed-files count in the sidebar opens its Git changes.

### Changed

- **Every mode switch is one component.** A file's Edit / Preview / Changes,
  Unstaged / Staged, a diff's layout, the Git surface's Changes / History and the
  theme editors' Visual / JSON were five hand-styled copies that had drifted
  apart (separators on some, 11px text, a frame fighting the tab list's own
  padding). They are now one segmented control: a quiet track with the chosen
  option lifted out of it.
- **One keyboard layer decides every key by where the focus is** (terminal,
  editor, text field or the rest of the app), reusing the per-shortcut
  Uxnan/TUI choice, focus mode and the leader key (`src/lib/keyboard/`). It
  replaces the separate window and terminal handlers.
- **Tab cycling defaults to Ctrl+Tab on every platform.** ⌘Tab is macOS's app
  switcher and never reached the app.
- **Moving between splits defaults to Alt+←/→ on Windows and Linux.**
  Ctrl+Alt+arrows switch desktops on GNOME and rotate the screen on some Windows
  graphics drivers. macOS keeps ⌥⌘←/→.
- **Sleeping a workspace has no default shortcut.** It was ⌘⇧Z / Ctrl+Shift+Z
  — Redo — and ends the workspace's shells and idle agents. Assign one in
  Settings, or use the worktree row's menu.
- **Changes and History are one Git surface**, switched by a segmented control
  that remembers its view per workspace.
- **The browser is a dock surface, not a fourth panel.** The status bar's globe
  is gone: the dock button (Mod+J) opens and closes the dock, and it carries the
  amber dot when an agent waits for approval. Switching surface or closing the
  dock only hides the page — it is there when you come back — and the browser
  toolbar's ✕ now closes the page itself. The browser keeps its own, wider
  width.
- **On macOS, ⌘ shortcuts win while a terminal has focus.** ⌘ never reaches a
  shell, so an app shortcut bound through it (⌘W, ⌘B, ⌘S…) no longer does
  nothing because a terminal was focused. Ctrl chords still go to the terminal,
  and a custom per-shortcut setting still decides.

### Fixed

- **The browser's ✕ no longer reloads the page it closed.** The page's last
  state, arriving after it closed, carried its URL back into the session, and
  the panel loaded it again.
- **A search in the integrated browser no longer closes the app.** While the
  browser keeps its address bar in step (every 1.5 s), it asked the engine for
  the page's URL — and during a navigation WebKit briefly has none, which the
  webview library unwraps: a panic that aborted the whole app. The page is now
  asked where it is instead, in the same call that reads its history.
- **Back and Forward follow the page's whole history.** The toolbar asked the
  page's own Navigation API, which only counts entries of the current site: after
  a search result on another site, Back went dead. The engine's session history
  answers now.
- **A browser page's DevTools open in a window of their own.** Docked, WebKit's
  inspector took over the whole app window and stretched the page across it.
- **Redo no longer sleeps the workspace, and selecting text no longer splits
  the terminal.** A text field or the file editor now keeps its typing, caret,
  selection, undo/redo and clipboard chords even when an app shortcut uses the
  same one, and a key the editor already handled no longer also runs an action.
- **⌘Q quits cleanly.** macOS's Quit ended the process without the app's
  shutdown — pending writes were not flushed, the session was reported as a
  crash on the next launch. Quit now closes the window like its close button,
  and quitting from the Dock or by logging out still stops every shell.
- **F5, Ctrl+R, Ctrl+F, Ctrl+P and Alt+← no longer act like a web browser on
  Windows.** WebView2's browser keys reloaded the whole UI (losing unsaved
  edits), opened find and print bars, or navigated the app's history. They are
  off in release builds; a browser page keeps its own.
- **F12 and Ctrl+Shift+I no longer open DevTools on the app in release
  builds** — nor did Ctrl+Shift+C, which Linux users press to copy in a
  terminal. The integrated browser keeps its DevTools.
- **⌥ shortcuts on macOS match their key.** ⌥⌘S used to be read as ⌥⌘ß.
- **⌘W on macOS closes the tab instead of the app.** The default menu bar bound
  Close Window to ⌘W, and a menu shortcut runs before the app sees the key — so
  closing a tab closed the whole window, with every terminal in it. The app now
  installs its own menu bar with Close Window on ⌘⇧W, as tabbed Mac apps do.
- **Hidden side panels no longer put the window controls on top of the tabs.**
  With the left sidebar hidden, the macOS traffic lights sat over the first
  terminal tabs; with the right panel hidden, the tab strip's scroll chevron sat
  under the Quick Commands button (and, off macOS, under the window buttons).
  The center tab strip now leaves the corner it reaches to the window controls —
  only when the panel on that side is hidden, and only in the region that
  touches that corner — and the corner stays draggable. The inline GitHub view
  follows the same rule instead of a fixed right padding.
- **The browser panel and the inline GitHub view start with the app's top
  band.** Their top strip was 36px against the 40px band every other panel
  draws, so the line under the window's top band broke at their edge.
- **The GitHub tab of the right panel no longer squeezes the branch line.** In
  its scrolling column the one-line branch row could shrink to a few pixels and
  disappear under the repository header.

## [0.0.55] - 20260924
### Added

- **The control surface sees the machines your projects live on.**
  `host_list` / `host_show` describe every registered host **from its live SSH
  session** — connected or not, the shell it starts, the projects and terminals
  on it, and the channels in use against the limit that host turned out to
  enforce — and `host_connect` opens a session on one that has none, the same
  path startup takes. It never accepts a credential: a host that wants a
  password or a key passphrase, or whose host key is unknown, changed or
  revoked, says so and stops — that is yours to finish in Settings → Hosts, and
  no fingerprint or key path comes back. Adding, editing and removing hosts
  have no entry at all. From a shell: `uxnan-cli host ls | show <id> |
  connect <id>`.
- **An agent can draft an automation for you to decide on.** `automation_propose`
  opens Uxnan's automations editor filled in with what the agent suggests, under
  an amber notice saying who drafted it. Nothing is created: you read it, change
  what you want and press Save — and it is saved **paused**, so it only starts
  running once you turn it on. *Discard* asks first, because the draft was never
  stored: the dialog says what is thrown away and offers saving instead. Creating,
  editing, enabling and scheduling an automation still have no entry at all, on
  purpose: one that could schedule itself would outlive the session that made
  it. A launch token may only propose work in a folder of its own project, and
  each step must name an agent installed here. From a shell: `uxnan-cli
  automation propose --spec-file draft.json`.
- **`automation_show`**: one saved automation in full — each step's prompt,
  dependencies, failure handling and whether it approves its own tool use, plus
  the run policy and the precondition that can make a run do nothing. The list
  alone never said what a run would *do*, and `automation_run` needs an id from
  it. From a shell: `uxnan-cli automation show <id>`.
- **`file_open` can hand a file to your own editor**: `with` names one of the
  editors this machine offers (the detected ones minus the ones you hid, plus
  the ones you added in Settings → Open with), by name or by command. A caller
  names an editor, never a command, so this is not a door to running anything.
  From a shell: `uxnan-cli file open <path> --with zed`.
- **`uxnan_status` reports the agent budget**: the concurrency of this machine,
  how many slots are in use right now across this app *and* every automations
  runner, the free memory a start must leave, the memory free now and the
  advisory per-agent ceiling. A coordinator that reads it dispatches what fits
  instead of starting workers that queue behind each other. `uxnan-cli status`
  prints it.
- **Agents can read and use the pages they build.** Eight new tools in the
  control surface (MCP and `uxnan-cli browser …`): `browser_snapshot` reads the
  page as a compact outline where every link, button and field carries a
  reference; `browser_click`, `browser_type` (also picks a select option),
  `browser_press` and `browser_scroll` act on those references;
  `browser_screenshot` returns what the page looks like (an image the model can
  see — verified on macOS; Windows and Linux build on CI, first real run
  pending); `browser_console` returns what the page logged, uncaught
  errors included; `browser_wait` waits for text to appear. There is no
  "run JavaScript" tool, no selectors and no coordinates: a reference names an
  element of one document and is refused after a navigation, and an action is
  refused when its element is hidden, disabled or covered by something else.
- **What an agent may do in a page is a policy, and some of it is yours to
  approve.** On a page on this machine (the agent's dev server) reading and
  ordinary actions just run; submitting a form or anything that reads as
  deleting, paying, publishing or signing in waits for you. A site outside this
  machine is off limits unless you turn on **Settings → Browser → Let agents use
  other sites** — and then each site needs your approval once. Typing into a
  password or file field is refused everywhere. Approvals appear as an amber bar
  above the page, with the element highlighted; the status-bar globe shows a dot
  when one is waiting elsewhere. An agent waits 45 seconds, then is told to ask
  again. Every page action is written to the control audit log, typed text by
  length only.
- **A still image of the page under dialogs**: the browser panel keeps
  showing the page behind a dialog or menu instead of going blank.
- **`refused` error code** (`-32008`, `uxnan-cli` exit status 9) for anything a
  safety policy or the person turned down, and the control surface now enforces
  the `enum`, `minimum`, `maximum` and `maxLength` its schemas declare.

### Changed

- **The integrated browser lives inside the window, one per workspace.** Its
  page used to be a separate window glued over the panel, which floated above
  every other application and followed you onto every desktop. Each page is now
  a child view of the app window: it moves, minimizes and changes desktop with
  the app and is shown only while its workspace is on screen. Every workspace —
  each worktree, and the Global space — has its own browser (panel, page,
  history, zoom); switching workspace swaps them, and coming back finds the page
  where you left it. A link an agent opens lands in the workspace **its own
  terminal** runs in — hidden, when that is not the one on screen — so an agent
  can load its dev server in a background worktree without disturbing what you
  are looking at. At most three pages stay alive at once; the oldest is released
  (its URL kept) and a sleeping workspace releases its page.
- **A fuller browser toolbar.** Reload turns into Stop while a page loads
  (Shift-click reloads bypassing the cache); Back and Forward disable themselves
  when there is no history that way; the address bar shows a lock for https and
  a progress line, follows in-app (`pushState`) navigations, never overwrites
  what you type, and Esc restores it; a zoom level appears when it is not 100 %.
  Keyboard: Ctrl/Cmd+L, Ctrl/Cmd+R, Ctrl/Cmd+[ / ], Ctrl/Cmd+= / − / 0. Links
  that open a new window load in place, and downloads go to your Downloads
  folder (never overwriting a file).
- **The `browser_*` tools answer with the page.** `browser_open`,
  `browser_navigate` and `browser_reload` wait for the page to load (up to
  15 s) and return its URL, title, load state, history and whether the person
  can see it; `browser_back` / `browser_forward` say whether the page moved;
  `browser_status` reports the page of the caller's workspace. `browser_open`
  also says where the open went (`browser`, `external` or `ask`). The
  `$BROWSER` shim now names its terminal (`X-Uxnan-Agent-Id`), so its links
  land in that terminal's workspace too.
- **Tauri updated to 2.11.6** (runtime 2.11.4, with the plugins, `@tauri-apps/api`
  2.11.1 and `@tauri-apps/cli` 2.11.5), the latest 2.x: deadlock fixes in
  listeners and cookie reads, an HDC handle leak on Windows, faster custom
  protocol loads.

### Fixed

- **A development or demo profile no longer takes over your installed app's
  agents.** Each agent's hook config is one file per machine, and Uxnan wrote a
  path from *its own profile* into it — so whichever instance started last owned
  every agent on the computer, and a throwaway profile that was later deleted
  left every agent running a hook that no longer existed (`MODULE_NOT_FOUND` on
  every turn, in every agent's terminal). The reporters now live **once per
  machine**, in `~/.uxnan/hooks/`, and the registration never names a profile.
  What stays per instance is only where a report goes, which already travels in
  each terminal's environment — so an installed app and a development build run
  side by side, each getting its own agents' reports, and neither can break the
  other. Codex stops asking you to review its hooks, too: its trust hash covers
  the command, and the command no longer moves.

  **An agent you wired by hand keeps working.** The generic wrapper's path is
  that agent's *launch command*, so moving the scripts would have left it
  naming a file that is gone — the agent would not start at all. The upgrade
  rewrites those commands (and arguments) to the new location once, on the
  first launch, and saves them, so what Settings → Agents shows is what runs.
  Only paths inside the app's own hooks folder that name one of its reporters
  are touched; a copy you made somewhere of your own is yours and is left
  alone.

  Two builds can ship different reporters, so the shared directory records the
  version that wrote it and an older build never overwrites a newer one's
  copies. Reporters an older version left inside a profile are cleaned up on the
  next start; that profile's `endpoint.*` coordinates are not touched.
- **The browser no longer floats over other apps and desktops.** See above.
- **The panel no longer polls every frame.** The page slot is measured when
  something changes (a resize, the window, an overlay opening or closing), and
  frame by frame only while a menu or dialog is up.
- **Opening the browser with no home page no longer fails.** The empty page is
  a valid address again.
- **An agent reopening the URL the page already showed navigates again**
  instead of doing nothing, and the page URL is no longer taken from an iframe
  that navigated.
- **Delete in the automations list asked only once.** Cancelling the
  confirmation left the list believing the dialog was still open, so the next
  press of *Delete* did nothing at all — a destructive action that silently
  ignores you is worse than one that asks twice. The dialog now owns its own
  open state, and the shared confirmation reports **every** dismissal (the
  button, Escape, a click outside) so a caller driving it from its own state
  cannot get stuck. The same latent bug is fixed in Settings → Hosts (trusting
  a host key, removing a host).
- **Delete in that menu is painted as destructive**, like every other delete in
  the app; it was the one that read as an ordinary item.

### Security

- **The integrated browser refuses the app's own origin.** Tauri trusts a page
  on `tauri.localhost` / `ipc.localhost` / `asset.localhost` (and, in a
  development build, the dev server the app is served from) as the app itself,
  with its commands reachable without an ACL check. The browser — and every
  navigation a page starts, iframes included — now refuses those origins, on top
  of refusing every non-http(s) scheme.

## [0.0.54] - 20260922
### Changed

- **The agent budget's memory numbers are measured now, not guessed.** The
  free memory an agent must find before another starts was set conservatively
  by hand (1536 / 1024 / 512 MB). A new script,
  `node scripts/resources/agent-footprint.mjs`, runs each installed CLI through
  the real headless path and reads the peak its **process tree** holds — the
  app's own sampler, the number that lands in a run record. On macOS the worst
  was OpenCode at 562 MB (Claude Code 255, Codex 195, Antigravity 133), so the
  presets become **1024 / 768 / 512 MB**: the worst case plus the headroom each
  posture implies. Efficient asks for less than it did, which means fewer steps
  waiting on a machine that was fine. The table and the method are in
  `docs/resource-mode.md`; Windows and Linux still need their own pass.

### Added

- **Fable 5.1 and Opus 5.5 in the Claude model picker.** `CLAUDE_MODELS` in
  `agentcli.rs`, which feeds the AI commit-message and PR-body pickers, gains
  `claude-fable-5-1` and `claude-opus-5-5` above their predecessors — the same
  twelve entries, in the same order, as the bridge's seeded table.

- **What a run cost, in its record — and an advisory ceiling.** Every ten
  seconds a headless run's **whole process tree** is measured; the peak lands
  on the result and in the automation's run record (`peakMemoryMb`), so an
  execution nobody watched can still say what it took. A new capability
  (Settings → Resources) sets a ceiling per agent: a tree past it is stopped
  and the run says which limit it hit. It is **off by default**, and it is
  called *advisory* on purpose — nothing refuses an allocation, the run is
  measured and then ended. A real limit belongs to the operating system (Job
  Objects, cgroups) and this project does not claim one until it is proven on
  each platform. The first measurement is taken a second in, not ten, so a
  short step is recorded as what it cost rather than as nothing. Plan 023
  phase 4, honestly scoped.

- **One agent budget for the whole machine.** Every process that starts agent
  subprocesses — the app, and each automation runner beside it — used to cap
  itself, so the caps multiplied: three automations at four steps each is
  twelve agents on a machine that was promised four. There is now one gate
  (`budget.rs`) that every process asks, holding its claims in one ledger:
  at most the resource policy's **orchestration concurrency** at a time,
  and at least its **free-memory** requirement before another starts (a new
  overridable capability, Settings → Resources; provisional numbers, to be
  calibrated against the low-consumption baselines). A slot belongs to the
  process that took it and comes back when that process releases it **or stops
  existing** — a crashed or killed runner cannot hold one hostage, and a
  recycled pid cannot inherit one. A step that cannot get a slot **waits**
  rather than starting anyway; in the app it goes back to ready and keeps its
  attempt, and an automation that waits ten minutes stops and says so. If the
  ledger itself cannot be read, work proceeds unbudgeted: bookkeeping must
  never be what blocks the machine. Plan 023 phases 2 and 3.

### Fixed

- **Stopping a run now stops the agent.** Cancelling an orchestration run
  stopped the *engine*: a headless step already in flight kept running to the
  end — still working, still spending, still writing to the folder — because
  nothing could reach the subprocess. A dispatch is now **named** and can be
  ended by name (`agent_cancel_job`), and ending it ends its **whole process
  tree**: an agent CLI is the parent of the tools it spawns, and killing only
  the process the app held left those behind. The same ending is what a
  **timeout** now gives a run. A step ended this way is recorded as *stopped*,
  not failed, and is not retried. The name is keyed by the dispatch, so a
  cancel can never reach the retry that replaced it.

### Changed

- **An automation's output can no longer grow without bound, and its
  concurrency follows your resource policy.** A headless step's stdout and
  stderr were read to the end into memory, so an agent stuck in a loop grew
  until the timeout killed it — with the app closed, on the machine you are
  using for something else. Each stream is now captured **bounded**: past
  512 KiB the pipe is still drained (a full pipe would block the agent, and a
  blocked agent never exits) but only the head and the tail are kept, with the
  size of the gap written between them; the record keeps the true sizes and a
  `truncated` flag, and the run view says "kept the start and the end of
  340 MB" instead of showing a short output as if that were all. And a run now
  dispatches up to the **orchestration concurrency of your resource policy** —
  the same number the Runs engine and the control surface use — instead of a
  hardcoded 4 that several automations could multiply: the app mirrors the
  resolved number into its settings for the runner, which has no window to ask
  the policy engine and must not re-derive it. Nothing recorded still means 4,
  what every run used before. Plan 023's phase 1.


## [0.0.53] - 20260921
### Added

- **The quality matrix has a row for the control surface.**
  `tests/quality-matrix.json` now records what tests the catalog, the scope,
  the `create`/`converse`/`orchestrate` groups, unattended launches,
  `terminal/close` and the run inbox at each layer (L1 unit, L2 window
  bridge and components, L3 both transports over a real socket, L5 driven
  live from inside the app on macOS), and what does not yet: no E2E journey
  through the packaged `uxnan-cli`, Windows compiled but unverified, Linux
  untested beyond CI.
- **A driven run shows who drives it and what waits for them.** The Runs
  console rendered a coordinator's run like any other — tasks, gates,
  outputs — but not the queue the coordinator works from. A driven run's
  detail now opens with a strip naming the coordinator (its agent and tab,
  with a button to show that terminal; "from a shell" when `uxnan-cli`
  drives it; the outcome and summary once it is finished) and an **Inbox**
  section listing every message the coordinator has not yet acknowledged —
  worker done, worker failed, question, status — with the step it is about,
  its dispatch, when it arrived and its text, expandable. Empty means read,
  not idle. The card in the list says `driven · N in inbox`, and a driven run
  has no *Rerun*: its tasks were the coordinator's to create.
- **`terminal/close` — a coordinator can collect the workers it started.**
  The catalog had no way to close a terminal, on purpose: nothing destructive.
  But a worker's tab outlived its job — its shell had exited, the tab sat in
  the sidebar as *closed*, and only the person could remove it. The new entry
  (`uxnan-cli terminal close <terminal>`, MCP `terminal_close`) closes a tab
  the surface itself opened (`terminal/create`, `worktree/create`,
  `worker/start`; the tab now carries `origin: control`, persisted with the
  layout) once its agent is no longer working, or any terminal in scope whose
  shell has exited. A tab a person opened and is still using is refused as
  invalid; one whose agent the hooks report as working is refused as busy
  before the window is asked. Audited like every `create` entry. Found by
  driving a run from inside the app: the coordinator could not clean up
  after its worker.
- **`uxnan-cli` ships inside the app, and every terminal Uxnan opens has it.**
  The console client is now a Tauri sidecar (`bundle.externalBin`), built by
  `scripts/build-cli.mjs` and declared by the `src-tauri/tauri.cli.conf.json`
  overlay that the `npm run tauri` wrapper applies to `dev` and `build` (Tauri
  checks a declared sidecar's file on every `cargo build`, so the main config
  stays free of it and `cargo test`/`clippy` never need the binary). It lands
  next to the main executable on every platform — and the dev app's
  `target/debug/`. From there the app puts it on the PATH of every terminal it
  opens (the sidecar's folder first, plus `UXNAN_CLI` with the path), so an
  agent, a worker a coordinator started or a script needs nothing installed,
  and keeps a shim for your own shell, refreshed on every start: a symlink
  `~/.local/bin/uxnan-cli` on macOS/Linux, a copy in `%LOCALAPPDATA%\uxnan\bin`
  added once to the user PATH on Windows; a file already there that is not ours
  is left alone. `status` (and `uxnan-cli status`) report `cli.bundled` and
  `cli.shim`. `docs/build.md` → *The `uxnan-cli` sidecar*.
- **A launch budget on the control surface.** Every agent an agent (or a
  script) launches — `terminal/create` or `worktree/create` with `agent`,
  `worker/start` — now counts against the resource policy's orchestration
  concurrency, the cap the run engine already dispatches by. With as many
  agents running as the cap allows, the launch is refused as *busy*
  (`-32005`, with `live` and `cap`) before anything is created, and the caller
  waits for one to finish. A plain terminal and a person's click are not
  budgeted. The deterministic half of plan 023, at the one place the three
  doors share.
- **Unattended launches, by design.** A worker a coordinator starts
  (`worker/start`, `uxnan-cli worker start`) now launches in its CLI's
  **reviewed automatic mode by default**, so a worker with nobody at its
  terminal does not stop at every tool for an "Allow" — never the CLI's "skip
  every check" flag. The table (`src/lib/agentUnattended.ts`) grew from two
  CLIs to every CLI in the catalog that has such a tier, at two levels:
  `reviewed` (every tool auto-approved under a reviewer — `claude
  --permission-mode auto`, `codex --approve-for-me`, `qwen --approval-mode
  auto`, `ante --permission-mode auto`, `kimi --yolo`, `devin
  --permission-mode smart`, and `goose` through `GOOSE_MODE=smart_approve` in
  its environment, the one CLI without a flag) and `editsOnly` (file edits
  auto-approved, shell and MCP still prompt — `agy --mode accept-edits`, `grok
  --permission-mode acceptEdits`, `command-code --accept-edits`, `vibe --agent
  accept-edits`, `omp --approval-mode write`, `autohand --yes`). A CLI whose
  tier exists only on its one-shot `exec` subcommand and not on the TUI Uxnan
  launches (`zero`, `droid`) is deliberately absent. What is added flows
  through the launch path the profile's own arguments and environment take
  (`extraArgs` / `extraEnv`), and the detection of a profile that already
  picks a mode covers every CLI's flags (`--mode` only for the two CLIs where
  it is a mode, `--agent` only where it picks the approval agent, `--force`
  only where it is a bypass) and the environment variables some read one
  from. The receipt says `applied`, **`partial`** (an edits-only tier: the
  coordinator may still have to answer a shell prompt), `configured` or
  `unsupported`. **Settings → Agents** gained a per-agent switch, *Automatic
  mode when launched by an agent* (on by default; disabled with the reason
  for a CLI with no tier; the description says when only edits are
  auto-approved) — a person's own launches are never affected, and
  `terminal/create` / `worktree/create` with an agent stay opt-in. `uxnan-cli
  worker start` takes `--attended` next to `--unattended` to override the
  switch either way. Verified live before the default: an unattended Codex
  worker ran the Uxnan MCP tools and reported its result with no prompt.

### Changed

- **`control.json` is owner-only on Windows too.** The discovery file (the
  control token) was `0600` on Unix and, on Windows, whatever the profile
  folder handed down. The app now writes it with an explicit, protected DACL
  holding one entry for the current user, and `uxnan-cli` refuses a file whose
  access list grants any account but the user, SYSTEM and Administrators —
  both through one module (`uxnan_control_protocol::private`), so the writer
  and the reader cannot disagree about what private means. Compiled by the
  Windows CI leg; a run on real Windows is recorded in FOR-DEV.

### Fixed

- **A worktree or terminal an agent creates no longer steals the focus.**
  `worktree/create` and `terminal/create` (and so `worker/start`) used the
  dialog's path, which makes the new worktree active and its tab the one on
  screen — fine for a click, wrong for a coordinator working while you watch
  it: every worker it started yanked you to its tab. The control surface now
  creates in the **background** (`NewTabOptions.background`,
  `adoptWorktree(…, background)`): the worktree is listed, its workspace
  mounted so the shell spawns and the agent runs, but your active worktree and
  tab stay put — what an agent creates leaves a trace, it does not take the
  seat. `terminal/reveal`, `file/open` and `file/diff` are the entries that
  move the focus, on purpose.
- **Codex no longer asks to review its hooks on every launch.** Codex keys a
  hook's trust by `<hooks.json>:<event>:<group>:<handler>`, and the app wrote
  its `trusted_hash` under group `0` regardless of where the install had
  actually put Uxnan's group — after any group another product keeps in the
  same file. On such a machine Uxnan's hooks stayed untrusted (Codex's "hooks
  need review" prompt at every start, a worker stalled on it) and the other
  product's hook was shown as "modified" because its key now carried our hash.
  The trust entry now follows the index read back from the file just written,
  an entry of ours left under another index is dropped, and uninstall removes
  only the keys whose hash is ours. Nothing else in `config.toml` is touched:
  Codex launched outside Uxnan sees the same hooks it always did, trusted.
- **A multi-line first message reaches Codex.** The Enter sent 150 ms after
  a bracketed paste fell inside Codex's post-paste guard, so the preamble a
  coordinator gives its worker sat in the composer unsent; the gap is 400 ms
  now, which every driven agent submits.
- **A worker in a linked worktree is in its project's scope — and its
  coordinator can see it.** The scope of a launch token was decided from the
  project's persisted record: its checkout, its registered worktree location
  and a `worktrees` list nothing ever writes. The linked worktrees the app
  cuts under the worktree root are outside all three, so a worker
  `worker/start --worktree new` put there had **no scope at all** (`current`
  named no project, every scoped call was refused) and the coordinator back
  in the checkout could not `terminal/read` or `agent/send` to the terminal it
  had just started — `terminal/list` did not even list it, while
  `worktree/list` showed the worktree and its agent. The resolver now asks git
  for a project's worktrees (once per request) when the persisted record does
  not contain a folder, and a project scope carries those folders. Found by
  driving a run from inside the app.

## [0.0.52] - 20260920
### Added

- **A control surface: the agents Uxnan launches, a person at a shell and
  scripts can now operate the app** through one allowlisted, versioned catalog
  with two transports — MCP tools (with nothing to install, inside every
  terminal Uxnan spawns) and a new console client, **`uxnan-cli`**. Today the
  `read` and `ui` groups ship: `status`, `project/list|show`,
  `worktree/list|show`, `terminal/list|show`, `agent/list`, `run/list|show`,
  `browser/status`, `app/focus`, `terminal/reveal`, `file/open`, `file/diff` and
  the `browser/*` navigation entries; the orchestration report tools are part
  of the same catalog. Selectors (`current`, `id:`, `path:`, `branch:`, `name:`)
  name things without copying ids off the sidebar. Nothing outside the catalog
  is reachable — no shell, no raw terminal bytes, no destructive git or
  filesystem entry — and each capability group can be switched off
  (`settings.control.disabledGroups`). `uxnan-cli` finds the running app by
  itself (the environment inside a Uxnan terminal; a private `control.json`
  discovery file — pid + start time checked — from any other shell), prints
  stable `--json`, exits with a code per kind of failure, and prints the whole
  guide with `skills get control --full`. Docs: `docs/control-api.md`; spec
  `architecture/02d` §1.6.
- **The `create` group of the control surface.** An agent (or a shell) can give
  a subtask its own space: `worktree/create` makes a worktree on a new branch
  where the project's location policy puts it — the same service the
  New-worktree dialog uses — hands it to the window so it is listed and active
  like one created from the dialog, and, with `agent`, launches that
  configured agent in it with an optional first message (queued behind the
  orchestration backpressure, so it is never typed into a TUI still starting);
  `terminal/create` opens a tab in a worktree, plain or with an agent;
  `run/start` starts a saved orchestration run; `automation/run` runs a saved
  automation now (`automation/list` joins the `read` group). Every `create`
  entry answers with a **receipt** and is **idempotent by key** — a retry with
  the same `idempotencyKey` returns the first receipt instead of creating a
  second thing — and every call that reached its service is written to
  `control-audit.log` in the app's data directory (prompt text as its length
  only). A prompt needs an agent and is capped at 64 KiB. `uxnan-cli` grows
  `worktree create`, `terminal create`, `run start`, `automation ls|run`,
  `--prompt-file` and `--idempotency-key`; `launchAgent` now returns the tab
  it opened.
- **A run driven by a coordinator agent — the `orchestrate` group, v2.** An
  agent (or a script) can now take the console's seat on the orchestration
  run engine, with no second engine: `run/create` opens an empty run that
  stays running until `run/finish`; `task/create` adds tasks with
  dependencies (interactive, waiting for a worker; or headless, run by the
  engine itself); `worker/start` opens a terminal — in the coordinator's
  worktree, in a **new worktree on a new branch**, or in a given one — launches
  the agent and hands it the task behind a preamble naming its task and
  **dispatch**; `inbox/check` is the coordinator's durable FIFO (`worker_done`,
  `worker_failed`, `question`, `status`; acknowledged by id; `--wait` sleeps on
  the app's change notifier, no polling); `question/ask` lets a worker ask the
  coordinator — as a gate step the person can also answer in the Runs console
  — and `question/answer` resolves it; `task/update` closes a task by hand.
  `orchestration/reportResult` takes `taskId`, `dispatchId` and `outcome`: the
  task's current dispatch holds the completion authority, a stale report is
  refused, and a worker that goes idle without reporting is closed on the hook
  signal only after a 60 s grace. Every move but the reads and waits is
  receipted and audited. `uxnan-cli run create|finish`, `task create|ls|update`,
  `worker start`, `inbox check [--wait] [--ack]`, `ask`, `answer`. Verified
  live: a Claude Code coordinator, through the MCP tools alone, created a run
  and a task, started a Claude Code worker in a new worktree, waited on the
  inbox and finished with the worker's result; a worker asked through
  `question_ask`, the coordinator answered, the worker reported the answer.
- **A launched agent reaches only its own project.** The per-launch token
  is now scoped the way the spec always said: listings (`project/list`,
  `worktree/list`, `terminal/list`, `agent/list`, the counts in `status`) are
  narrowed to the project the caller's terminal runs in, and a selector that
  names another project's worktree or terminal answers *scope denied*
  (`-32003`) — distinct from *not found*, so an agent stops rather than
  retries. The scope is taken from the folder the caller's own PTY runs in,
  never from the request. To make that work from an agent's tool calls, **every
  launch config now sends the terminal's id with each MCP call**
  (`x-uxnan-agent-id`, expanded from `UXNAN_AGENT_ID`: `headers` for Claude
  Code and OpenCode, `env_http_headers` for Codex) — which also makes `current`
  resolve from a tool, not only from `uxnan-cli`. The manual config snippet
  spells the header out. Verified live with Claude Code and Codex.
- **The control surface's API reference, generated from the catalog.** Every
  catalog entry now carries a **result schema** (each field with its meaning,
  which fields are nullable and which are left out) and an example request.
  `uxnan-cli skills get control --full` is now the full reference — per entry
  its purpose, group, `uxnan-cli` form, MCP tool, params table, result fields,
  a JSON-RPC request and the errors it can answer; before them, *Calling the
  RPC route directly* (the discovery file and the checks to make before
  trusting it, the envelope, headers, HTTP statuses, every error code with its
  `uxnan-cli` exit status, the MCP door), all from the protocol's own
  constants. The committed `docs/control-api-reference.md` is that output and a
  test fails when it is stale; every CLI form is checked against the real clap
  command tree. The MCP `tools/list` advertises the same result schema as each
  tool's `outputSchema`. `docs/control-api.md` gained *Calling from outside
  Uxnan* (what can reach the surface and from where — same machine, same user,
  loopback only — with shell, Python and MCP-client examples and the rules a
  caller from outside should know) and *Settings* (the surface has no settings
  pane by design; the two `state.json` knobs, documented).
- **The `converse` group of the control surface: send, wait, read.**
  `agent/send` types a whole message into a running agent as one
  paste-and-submit — through the orchestration backpressure queue by default,
  so it lands only when the agent is free (`force` interrupts) — and refuses a
  terminal with no agent; `agent/wait` blocks until the agent's own hooks say
  its turn is over (`idle`), it asked the person something (`waiting`) or its
  terminal is gone (`exit`), sleeping on a new agent-change notifier rather
  than polling, at most 15 s per call; `terminal/read` returns the last lines
  of a terminal's screen with secrets **redacted** before they leave the app
  (headers, `password=`/`token=`-style assignments, private-key blocks,
  prefixed tokens), audited, and switchable off per project
  (`settings.control.terminalReadDisabledProjects`). `uxnan-cli agent send`,
  `agent wait` (heartbeats on stderr until `--timeout`) and `terminal read`.

### Changed

- **The worktree-cleanup nudge is one status-bar item.** It was a rounded
  button of its own style plus a separate ✕ to dismiss, next to the bar's
  flat items. It is now one item in the bar's own style — a broom and the
  count — that opens Settings → Git and retires itself on that click: once
  you have looked, the reminder has done its job. The "don't mention this
  again" control is gone with it.
- **The agent-tools switch stands on its own.** *Settings → Browser → Agent
  browser MCP* is now *Agent tools (MCP)*, and its master switch *Give
  launched agents the tools* registers the whole catalog — no longer gated by
  the integrated browser's master switch, which only takes away the
  `$BROWSER` shim (the browser tools then answer *unavailable*). The storage
  keys are unchanged, so nothing a person set is lost.
- **The app has one local server.** The axum server that `hooks.rs` used to
  own, and the standalone `mcp.rs`, are rebuilt as `control/`: one loopback
  server with the hook, browser, MCP and control-RPC routes behind the same two
  gates (loopback `Host`/`Origin`, then a token), and the MCP tool list is now
  the control catalog rather than a second, hand-kept list — the existing tool
  names (`browser_*`, `orchestration_report_*`) are unchanged, so every
  per-launch agent config keeps working. `hooks.rs` keeps only what a hook
  report means. The sidebar's `worktree_list` command delegates to the control
  service that answers `worktree/list`, so there is one implementation.
- **Windows test binaries carry the Common Controls 6.0 manifest.** `build.rs`
  embeds `windows-test-manifest.xml` into every test target on MSVC: the
  control surface's end-to-end tests build a Tauri mock app, which links
  comctl32 v6-only symbols, and without the manifest the test process could
  not even be loaded on Windows (`STATUS_ENTRYPOINT_NOT_FOUND`).
- **The desktop and Node CI workflows can be run on demand** (`workflow_dispatch`),
  so a multi-phase branch is verified on the platform matrix per phase instead
  of only once it is proposed for merge.
- **`src-tauri` is a Cargo workspace.** Two small member crates,
  `uxnan-control-protocol` (the contract: catalog, envelope, discovery record,
  selectors, data-dir rules — no Tauri) and `uxnan-cli` (the console client),
  inherit the app's version from `[workspace.package]`; the release tooling
  bumps their `Cargo.lock` entries with the app's. The headless automation
  runner and the app's `datadir` now take the data-directory rules from the
  protocol crate, so the runner of a development build reads the `-dev`
  profile like the app does instead of the installed app's.

### Fixed

- **A first message queued at launch could be lost in a starting agent.**
  The backpressure pump delivered a queued message the moment the tab read
  *not busy* — which a shell still starting the agent does — so the paste
  landed before the TUI existed. A message now waits until the terminal has
  drawn and sat quiet (`readyToReceive`); the busy hold and its cap are
  unchanged.
- **`agent/wait` right after `terminal/create` answered `exit`.** A tab the
  window had just opened has no PTY for a moment, which the wait read as
  *gone*. It now reads a tab the window says is open as *not reported* and
  keeps waiting.
- **`automation/list` (control surface) answered `cwd: null, agent: null`.**
  The entry mapped fields the automation record never had. It now returns the
  record's own: `description`, `tags`, `workingDir`, `worktreePerRun`,
  `schedule` (as saved) and its `steps` (id, title, agent, model), plus
  `updatedAt`; `uxnan-cli automation ls` shows the working folder, the
  schedule kind and the step count.
- **`worktree/create` without an agent put `terminal: null` in its receipt.**
  The field is now left out when no agent was asked for, as the reference
  documents.

## [0.0.51] - 20260920
### Added

- **Claude Code usage on macOS, behind a one-time Keychain grant.** Claude Code
  keeps its OAuth token in the login Keychain there (`Claude Code-credentials`),
  not in `~/.claude/.credentials.json`, so Settings → Providers had nothing to
  show. The reader now reaches the Keychain through Security.framework with a
  contract that keeps polling honest: every background read runs with **OS user
  interaction disabled**, so a refresh can never pop a dialog — when macOS would
  have to ask, the provider reports the new `accessRequired` status and a
  **Grant access** button, and only that click performs the one interactive read
  (choose *Always Allow*; the grant lives in the item's access list, revocable in
  Keychain Access, and Uxnan stores nothing about it). New `credstore.rs` is the
  single door to credentials other CLIs keep in the OS store (macOS implemented;
  Windows / Linux return `Unsupported` until a provider needs them), returning
  bytes that zeroize on drop; new `usage_grant_access` command. Token rules are
  now written down and enforced for every provider: access token only, never a
  refresh token, in memory for one call, never across the IPC or in a message.
  Same posture on Windows / Linux, where the file is read in place as before.
  `docs/providers.md` → *How Uxnan reaches a token*.
- **Claude Code: expiry check and identity.** An expired access token now reads
  *Sign in required* with "open Claude Code once so it refreshes it" instead of
  a misleading 401 → "signed out"; the "Authenticated as" line fills from
  `~/.claude.json` (`oauthAccount` email + organization, a file without
  secrets), blurred until clicked like every other provider. `CLAUDE_CONFIG_DIR`
  is honored for the file path and the Keychain service suffix, exactly as the
  CLI derives them.

### Fixed

- **Antigravity sessions are no longer named at launch.** "Name agent sessions
  at launch" added `--conversation <uuid>` to every `agy` launch, on the
  understanding that the flag both created and resumed a conversation. Since
  `agy` 1.2 it only resumes: an id it has never seen is answered with
  `warning: conversation "<id>" not found` on every start and a new
  conversation under an id of agy's own (verified in the TUI and headless on
  1.2.7), so the stamped id never matched the agent's and the tab only became
  right once a hook report replaced it. Antigravity is now hook-captured like
  Codex and OpenCode; reopening a captured conversation
  (`agy --conversation <its id>`) is unchanged and does resume. The setting's
  description lists the three CLIs it still applies to.
- **A plain-folder project that runs `git init` is now recognized as a
  repository without re-adding it.** Whether a folder is a repository was
  decided once, when it was added, and persisted; a `git init` in a terminal
  (yours or an agent's) left the record saying "plain folder". History and
  GitHub ask git directly, so they showed the repository — while the project
  card, the Changes panel and the worktree affordances trust the record and
  kept treating it as a folder. The reconcile pass that already lists every
  project's worktrees (every 3 s, or 10 s on Efficient, and on the sidebar's
  refresh) now first re-asks the backend about each **local plain folder**
  (`repo_probe_git`: one `git rev-parse`, only while the answer is still "no")
  and, when the answer changed, replaces the record in place — so everything
  derived from it follows at once. The same probe runs at startup, for a
  folder that became a repository while the app was closed. A project that is
  already a repository costs nothing here.
- **Antigravity's status hook no longer denies its tool calls.** The managed
  `uxnan-status` entry in `~/.gemini/config/hooks.json` registered the reporter
  on `PreToolUse`, which in Antigravity's hook contract is a **permission
  gate**: its answer must carry a `decision` (`allow` / `deny` / `ask` /
  `force_ask`) and there is no "no opinion" value. The reporter answers `{}`,
  and `agy` (1.2.7) read that as a refusal — every `run_command`, `view_file`
  and `write_to_file` ended in `tool call denied by pre-tool hook:`, even under
  `--dangerously-skip-permissions`, from the bridge and from a terminal alike.
  The entry now registers `PostToolUse` only (whose contract expects exactly
  `{}`), plus the loop events as before; nothing the ADE shows depended on
  `PreToolUse`, since `PreInvocation` already marks the turn working before
  the first tool. The managed entry is rewritten at every launch, so an
  existing install loses the gate the next time the app starts (#244).

## [0.0.50] - 20260917
### Fixed

- **Opening a plain-folder project no longer raises a toast the size of git's
  usage text.** A folder that is not a repository is a valid project, and the
  Changes panel reads its status through three backend calls. Two of them
  already answered "nothing" for a non-git folder; the line-count one
  (`git_numstat`) did not — `git2` could not open the folder, the CLI fallback
  ran `git diff --numstat HEAD` there, and git answers that outside a repository
  with its whole `diff` usage on stderr. Until the review-on-a-host work the
  counts were read separately and the failure swallowed; once the three reads
  were awaited together, that refusal became the review's error. The backend
  now guards that call like its siblings, and the frontend no longer asks at
  all: the project record already knows whether the folder is a repository
  (`RepoData.isGit`, decided when it was added), so a plain folder skips the
  status reads and the 3 s watcher, and the Changes panel says it is not a git
  repository instead of showing a clean tree with a commit box that cannot
  commit.

## [0.0.49] - 20260906
### Changed

- Opening the integrated browser temporarily hides the review panel. Closing it
  restores the panel only if it was previously open. The review-panel button and
  shortcut switch back from the browser without losing the saved layout preference.

## [0.0.48] - 20260904
### Fixed

- **The remove-worktree dialog stops clearing your choices while you fill it in.**
  Tick "delete remote branch", let an agent print a line, and the box silently
  cleared itself; pressing the button did it too. The effect that resets the form
  on open also *tracked* the worktree's git status and its live agent tabs — both
  of which move on their own, the status poll every few seconds and an agent tab
  on every burst of terminal output — so it was a reset-on-anything effect. The
  removal still ran with the values the click had already captured, which is why
  the only visible symptom was the boxes emptying. The reset now depends on the
  dialog opening and nothing else.

- **The orchestration console's buttons are no longer flat against its edge.**
  Its content shell is `py-0` by design — the top inset comes from the header and
  the bottom one from a footer's action band — and this console has no footer,
  since each tab owns its own actions. So the title had its full inset while the
  composer's Send sat on the border. It now carries a matching bottom inset.

- **A provider with no quota window stops being told to sign in again.** One
  sentence covered two different situations and named the wrong one: a read that
  came back live, with no windows, said *"No quota windows yet — refresh once
  signed in."* Quota windows are percentages of an allowance, so an account
  billed by spend has none to report — verified against the real API for a
  pay-as-you-go Grok account, which returns no `creditUsagePercent` at all, and
  with no on-demand cap and nothing spent has no balance worth drawing either.
  Nothing was broken; the panel just blamed a login that was fine. It now says
  the account reports no window when the read succeeded, and keeps the
  sign-in wording for the case that really is one.

- **Claude Code's provider panel stops claiming you are signed out on macOS.**
  There it writes no `~/.claude/.credentials.json` at all — the token lives in
  the login Keychain — so the reader reported "not signed in" to people who were
  signed in, and sent them off to re-run `claude login` for a problem that is
  ours. It now says what is actually true: the token is somewhere Uxnan does not
  read. The data stays unavailable, blocked on the same OS-keyring decision that
  keeps Antigravity out (`docs/providers.md`, and the FOR-DEV item).


## [0.0.47] - 20260903
### Added

- **The diagnostics log records which renderer the terminals got.** xterm draws
  on WebGL when it can and silently falls back to a DOM renderer when it cannot
  — a bare `catch` with a comment. That fallback is not cosmetic: it repaints
  markedly slower under heavy output, so it surfaces as "the terminal feels
  laggy", with nothing anywhere to explain it and no way to tell it apart from a
  slow *program*. It now writes one line per outcome per session — `renderer:
  WebGL (accelerated)`, or the DOM fallback with its reason — including the
  second path into the fallback, a repeated WebGL context loss, which used to
  leave a pane on the slow renderer just as quietly. A performance trade the app
  makes on your behalf belongs in the record it already keeps.

### Fixed

- **Terminals have colour again.** Every CLI in every terminal rendered
  monochrome — an agent's own branding included — because the shell was started
  with **no `TERM` at all**. That variable is set by terminal emulators, and
  nothing on the path from the Dock, Finder or a desktop launcher is one, so a
  GUI launch inherits an empty environment and the child shell inherits that
  emptiness. Anything that asks "can this terminal do colour?" got no for an
  answer. Running the app *from* a terminal hides it completely, since it then
  inherits that terminal's `TERM` — which is why it survived development.

  A terminal now says what it is: `TERM=xterm-256color` and
  `COLORTERM=truecolor`, exactly as the SSH path already declared for a remote
  shell, and for the same stated reason — that is what the frontend's xterm
  actually is, and claiming otherwise makes a TUI draw for a terminal that is not
  there. Both are defaults rather than overrides: they are set before the
  caller's own variables, so a profile or an agent that pins either keeps it.


- **An agent no longer gets its own launch command typed into it.** Sometimes a
  freshly launched agent found the whole line — command, session id, MCP flags —
  sitting in its prompt box, as if someone had pasted it there. Someone had: us.
  The one-shot that types the launch line is re-armed by **every** chunk of PTY
  output, and the flag it guards on was set only after two awaits (resolving the
  MCP catalog, then the write). The launch's own output lands inside exactly that
  window — the shell echoing the command, then the agent painting its TUI — so it
  armed a second timer, which fired a quiet window later and typed the line again,
  this time into the running agent. That is also why it favoured the long lines:
  a pinned session id and MCP flags are what make the echo big enough to matter.

  The sequence now lives in `$lib/terminal/agentLaunch`, which claims the
  one-shot *before* it awaits anything and hands the claim back only when the
  write genuinely failed (a PTY that is not ready must stay retryable). Making it
  a function with a contract is the point: as a comment above a `try` it was one
  stray `await` away from coming back.

- **The agent launch shell names the shell it will actually use.** The picker
  read *Smart default (Command Prompt)* on every platform, so on a Mac the one
  row whose job is to tell you which shell agents start in announced a Windows
  shell the app would never launch. It now names what it resolves to here —
  *Smart default — zsh (login shell)* — and the description covers both cases
  instead of only Windows. The behaviour was already correct and is unchanged.

- **macOS keyboard shortcuts read as shortcuts.** They rendered as `⌘`, `Shift`,
  `ArrowRight` — one symbol and two English words in separate boxes, next to
  Windows' tidy `Ctrl` + `Shift` + `ArrowRight`. Mac shortcuts now use Apple's
  symbols (⌘ ⇧ ⌥ ⌃, and glyphs for Tab and the arrows) in Apple's canonical
  modifier order, while keeping the shape every platform shares: one keycap per
  key, joined by a `+`. The menu bar's run-together `⇧⌘→` is right for a menu and
  unreadable in a settings list, so it is deliberately not copied.

## [0.0.46] - 20260903
### Added

- **A dev server running on a host is now one click away.** A server started on
  another machine listens on *that* machine's loopback, where nothing here can
  reach it — so seeing what you just started meant opening a browser over there.
  uxnan now knows about those ports two ways, and the difference is deliberate:
  what a terminal **announces** is picked up for free (the dev server prints its
  own URL, and those bytes were already on their way to the terminal — so it
  costs nothing, needs nothing installed, and works whatever shell the host
  runs), while **asking the host** what it is listening on is a button, because a
  command there costs a shell start (~2 s) and polling would keep a channel busy
  on someone else's machine to answer a question nobody asked. A new status-bar
  indicator lists them, and **Open** brings the port to `127.0.0.1` over the
  connection that host already has and opens the preview wherever your browser
  setting says (integrated window / OS browser / ask).

  Details that decide whether this is usable or merely present: the tunnel binds
  **loopback only** (binding the wildcard would republish someone else's dev
  server to your whole network); it takes the **same port number** when it is
  free, because an app writes its own address into redirects and cookies, and
  says which one it used when it could not; escape sequences are stripped before
  scanning, since Vite prints its port in bold and a raw scan finds nothing at
  all; and **nothing is forwarded on its own** — a tunnel opens a socket on your
  machine, so it waits for your click. Disconnecting a host closes its tunnels.
  A port that cannot be reached says so **before** a browser is sent at it: the
  app opens one probe channel and waits to see whether the host keeps it, because
  — measured against a real `sshd` — asking for a port with nothing behind it
  does *not* fail the channel open; the server accepts it and closes it a moment
  later. SSH distinguishes "this host does not allow forwarding at all"
  (`AllowTcpForwarding no`) from "I tried and nothing answered", and the popover
  now says which. And when the scan reports a service pinned to one address of
  that machine — a VPN or LAN interface, which answers nothing on its `127.0.0.1`
  — the tunnel is aimed there instead of at a loopback that was never going to
  reply. Spec: `architecture/02g-remote-hosts.md` §5.14.

### Changed

- **"Prevent sleep" says experimental instead of untested, and the platform
  matrix stops claiming the app has never run on a Mac.** The settings row read
  "macOS/Linux support is implemented but untested", which is both harsher and
  vaguer than what is actually known — it now names the mechanism it holds
  (`caffeinate` / `systemd-inhibit`) and says only the part that is genuinely
  unconfirmed, which is its effect on real hardware. In the same pass, the
  support matrix and `README.md`'s module tree are corrected: the app **was**
  first run on real Apple Silicon on 2026-09-02, and that run is what produced
  this release's Mac fixes. **No level moves** — `macos-aarch64` stays at
  `builds`, because what has still never been launched is the shipped DMG, and
  the Gatekeeper walkthrough, the feature smoke pass and the resource baseline
  all remain owed.

- **The status bar calls a macOS or Linux build *experimental*, not untested.**
  It read "Untested on macOS" under an alert triangle — harsher than the page
  the build was downloaded from, which says *experimental* in the README, the
  install guide and the site. Nothing about the honesty changes: the tooltip
  still says this build is validated on Windows first and has not had an
  end-to-end pass on this hardware, and invites a report. What changes is that
  the chip now states **which build this is** rather than warning about it — the
  quiet informational styling the rest of the bar uses, with a flask instead of
  a triangle, leaving amber to mean something is actually wrong (the hooks
  indicator beside it).

### Fixed

- **Agent hooks install on macOS at all.** A hook command is a literal path to
  the CLIs that take one — none of them parses quotes — so the path we hand
  them must contain no space. The ADE named its reporter where it keeps its own
  scripts, which on macOS is `~/Library/Application Support/…`: the space is in
  Apple's layout, not in anything a user chose. So the auto-install refused on
  *every* Mac, for Grok and for every declaratively-wired CLI (OpenClaude, Qwen,
  Droid, Devin, Command Code, Auggie, Cursor, Copilot) — "the hooks folder path
  contains a space and Windows won't shorten it", a message that named the
  wrong operating system because the case had only ever been reasoned about on
  Windows. The result was a permanent *Hooks not installed* badge and no precise
  agent states on any Mac.

  The reporter is now **copied into each agent's own config directory** and
  named from there (`~/.grok/hooks/`, `~/.factory/`, `~/.cursor/`, …), which
  has no space of its own; uninstall takes that copy with it. This was already
  Antigravity's answer to the identical problem — it is now the rule rather
  than the exception, which is also why the fix is one shared helper instead of
  nine. Two tests hold the line: every command-driven agent must name a
  reporter inside its own config directory, and no two may share one (a shared
  copy would let one agent's uninstall silently disarm another).

- **Dragging a panel edge no longer fails the whole settings write.** The
  persisted widths are `u32`, and pointer coordinates are whole numbers on
  Windows but **subpixel on macOS** — so the first drag of a sidebar on a Mac
  sent serde a float and it rejected the entire `AppSettings` payload
  (*invalid type: floating point `312.57421875`, expected u32*), taking every
  other setting in that snapshot with it and surfacing as a backend error. Panel
  widths are now clamped to whole pixels at the one place they are written
  (`$lib/panelWidth`), the same rule the pet's drag-to-park offsets already
  followed.

- **The macOS traffic lights sit in the app bar instead of above it.** With the
  overlay titlebar the buttons keep AppKit's own placement, which is measured
  against the 32px system titlebar it replaced — so in our 40px app bar they
  landed 4px high and tight against the window edge, reading as three dots
  pinned to the corner rather than controls belonging to the bar beside the
  brand. `tauri.macos.conf.json` now states the position explicitly
  (`trafficLightPosition: { x: 13, y: 22 }`): tao anchors the button row's
  vertical **centre** at `y`, so 22 centres the 14px buttons in the 40px bar,
  and 13 gives the same inset from the left edge as from the top. Measured on
  real Apple Silicon hardware at 19.75px / 12.5px against a 40px bar, which
  also confirms `shell.macTrafficLightsInset` (80px) still clears the row — it
  now ends at 72px.

- **An image in a host's project shows the image, not `[object Object]`.**
  Opening one from a remote project drew that string in the middle of the
  viewer, and both halves of it were bugs. The preview pane asked **this**
  machine's backend for every file it drew — the one file read that never went
  through the router the rest of the remote work is built on — so it looked for
  a host's path on the local disk; and the refusal that came back is a
  `{ code, message }` object, not an `Error`, so stringifying it produced
  `[object Object]` where the picture should have been. Images and PDFs are now
  read from the machine the file is on (`ssh_fs_read_data_url`, over the SFTP
  session that is already open, with the same 25 MiB cap and the same
  image/PDF-only guard as the local reader, and the size asked before the bytes
  cross the link), and a failed preview states the reason it failed. The same
  routing applies to the images inside a Markdown document, so a host's `README`
  renders its screenshots instead of blank frames.

- **An agent nobody launched no longer appears on a terminal.** The coordinates
  the ADE injects into every terminal it spawns (`UXNAN_AGENT_ID` + the hook
  server's url/token, and the browser / MCP endpoints) identify **one terminal of
  one launch**, but environment variables are inherited by the whole process tree
  — so an app started *from inside a uxnan terminal*, which is exactly what
  `npm run tauri dev` is, picked up the installed app's hook server and the id of
  the terminal it was launched from. Every CLI it then ran headless (an AI commit
  message, a conversation title, an automation step) inherited them too and its
  own hook reported to the *other* app claiming to be that terminal: a phantom
  agent card on a terminal that had only ever run a dev server, counted in its
  unread and needs-you badges, with a provider session stamped on the tab that a
  later restore would have tried to resume. Those keys are now dropped from the
  app's own environment at startup and from every child it spawns, so a one-shot
  run reports as what it is — nothing. Overrides a human sets on purpose
  (`UXNAN_DATA_DIR`, `UXNAN_SHELL`) are untouched. The **bridge** carried the
  same leak from the other direction — a `uxnan-bridge start` run inside an ADE
  terminal handed that terminal's identity to every agent CLI it spawned — and
  is fixed in the same change (`bridge/CHANGELOG.md`).

### Fixed

- **Running out of channels now says what is holding them.** The first wording
  asserted the host's configuration ("this host allows N") when what is actually
  known is that it refused *at* N — a channel we closed is released on that
  machine's own schedule, so the two differ. Worse, it said "close a terminal"
  without saying what else takes one, which cannot be worked out from the
  interface: a user looking at two tabs has no way to know that the file panel
  holds a channel and every command holds one while it runs. It now says what is
  open, what takes one, and the three ways out — close a terminal, disconnect
  and reconnect the host, or raise `MaxSessions` there.

- **Discarding a change on a host now updates the file you have open.** The
  panel was right and the editor was stale: the change came back the moment the
  tab was closed and reopened. Locally the backend watcher sees the file being
  rewritten and every tab reloads — a host has no watcher, so nothing said
  anything. It does not need one for this: the app made the change and knows
  exactly what it did, so it now says so directly (after a discard, a discarded
  hunk and a pull — not after staging, which moves the index and not the file).
  A tab with unsaved edits is flagged rather than overwritten, as it already was.
  What still needs asking is a change made on the host by something *else* — an
  agent working in that folder, a `git` command in a terminal there — which is
  the no-watcher decision, stated in the panel.

- **Staging, discarding and the line counts worked on Linux hosts and silently
  did not on Windows ones.** The review answer is read between markers, and the
  marker's *line* was not being dropped — only its newlines. `cmd` separates
  statements with `&`, so `echo __UXNAN_GIT_SEP__ & git …` echoes the marker
  **plus the space in front of the `&`**, and that space glued itself to the
  first status record. The panel then asked the host to stage `M AGENTS.md`,
  which is not a file, and git said so; the same slip made the per-file line
  counts stop matching their rows, since those are keyed by path. One cause,
  four symptoms. The marker's whole line is now dropped whatever the shell left
  on it, with a regression test shaped exactly like a `cmd` answer — the Linux
  container had been green for days, because `sh` does not keep that space.

- **The first changed file no longer collides with "Stage all".** The list
  positions rows by a number it is given, and both row kinds are taller than the
  number they had: a section header is 48px (a `size="sm"` button inside a
  padded row) and a file row 44px, against an estimate of 36 — so every row
  overlapped the one above, the header worst. The heights were **measured**
  against the app's own stylesheet rather than assumed, and the list is now told
  each kind's real height.

- **"Waiting for this host to connect" no longer appears over a local project.**
  The panels were reading two independent facts: the **path** from the selected
  project, and the **machine** from the focused terminal workspace. Focus a
  terminal that lives on a host while a local project is selected and those
  disagree, so the file tree — and, once they landed, Changes and History — asked
  a host about a path on this machine. With the host down that showed a message
  the user could do nothing about; with the host up it would have been a listing
  or a review of the wrong machine, which is the failure that looks like success.
  The panels now take the machine the **path itself** is registered on
  (`projects.activeReviewTarget`), and the workspace only answers when it is
  about that same path — the one case a path alone cannot resolve, the same
  absolute path registered on two machines. The message is also ruled out
  structurally: a local worktree has no host to wait for, whatever a failure
  claims. A second cause had the same symptom and is fixed too: the flag
  survived being pointed at another project — the reset cleared the error and
  everything else, but not this — so a host that had been down left its line
  above a local project's folders, which had listed perfectly well. It now
  clears when the tree changes root and whenever a listing succeeds.

- **A disconnected host's file tree stops pretending.** Disconnect a host and the
  Files panel kept showing that machine's folders — no message, no hint, a tree
  that was quietly a memory: a folder already loaded is never listed again, so
  nothing ever noticed the session had gone. It now goes back to the same
  "waiting for this host" state a cold start has, and fills itself in again when
  the host returns. Handled where the whole live set is known, so a session that
  ends on its own is caught by the same path as one the user closed.

- **uxnan no longer names a shell for your host.** A terminal already asked the
  host's `sshd` for *a* shell and let that machine choose — but one thing still
  named one: the probe that asks what a host has installed ran `powershell`,
  which is Windows PowerShell **5.1**. On a machine whose owner had installed
  PowerShell 7, that started an older engine inside the one already running. Now
  a host whose shell *is* PowerShell runs the script **in that PowerShell**,
  whichever version it is, with no interpreter named at all; only a cmd host
  needs one named, and there `pwsh` is asked for first with 5.1 as the fallback.
  The probe also takes the shell the host reported when it connected instead of
  trying POSIX and falling back, so a Windows host stops paying for a failed
  command before the real one — about two seconds per connection.

- **Browsing a host's folders is no longer slow.** The picker asked the host's
  *shell* to list a directory — and tried POSIX first, so a Windows host paid for
  **two** remote commands per click, each one starting a shell and its profile
  over there. It now goes the same way the file tree already did, over SFTP: the
  same listing measured **6.6 ms** instead of 336 ms against this machine's own
  `sshd`, and on a real host across a tailnet each of those commands had been
  measured at 2.1 s. The repository badge survives the move because the `.git`
  checks **pipeline on the one open channel** — 63 folders cost 3.3 ms asked
  together against 44 ms one after another — and they use no extra channels, so
  browsing no longer eats into the host's session limit either.

  Two things only running it could show: a Windows host answers SFTP's
  `realpath(".")` with `/C:/Users/you`, which is unusable as a project path and
  is now corrected; and the badge is decided by `.git` **existing**, because in a
  worktree it is a file rather than a folder — asserted against a real worktree.
  One trade-off, stated rather than hidden: a host with the `sftp` subsystem
  disabled can no longer be browsed. The file tree already required it.

- **A project on a host no longer wears a "folder is missing" warning.** The
  check ran `is_dir` on *this* machine against the other machine's path, so a
  perfectly healthy remote project was marked as gone — while its neighbour on a
  second host escaped only because that host happened to be this same PC, which
  made the warning look selective rather than wrong. This machine's filesystem
  cannot answer for another one, so it no longer tries; asking the host itself is
  recorded as the follow-up.

- **Project cards can be dragged again.** Their identity region — the icon and
  the name, which is the whole card — is a button so the keyboard can reach it,
  and the reorder gesture refuses to start on a control, so pressing anywhere a
  user would press did nothing. (The worktree rows underneath dragged fine,
  which is what made it look like the cards had lost the feature.) A control that
  *is* its row can now be marked as that row's drag handle; a row's action
  buttons still stay buttons.

- **Adding a second host no longer freezes the app.** Connecting one while
  another was busy left Settings spinning, and removing it spun too. The cause
  was not SSH being slow: the registry of live sessions was held **across** the
  network by nearly every remote call, and it is a fair lock — so the write a
  connect needs queued behind whatever call was mid-round-trip, and every later
  read queued behind that write. One ~2s remote command was enough to stall the
  connected list, the git panels, the file tree and the Settings dialog at once.
  Callers now take their connection and release the lock before they say a word
  to the host, which a live test holds them to. A remote command also cannot run
  forever any more: a host that stops answering fails after 60 seconds with a
  message saying so, instead of leaving whatever asked waiting for good.

- **A host is only reconnected at startup when reaching it asks nothing.** The
  first version of this trusted "did not need a password last time" — which a
  host registered five seconds ago also reports, because that mark is only
  written once a host has been connected. Reaching one whose key is not on file
  can only end in the trust prompt, so the app would have raised it by itself
  while still opening. The backend now decides, and it checks both halves.

- **A host is no longer dropped for being quiet.** An SSH connection carries
  nothing while a shell sits at its prompt, so a host nobody had typed at was
  reaped after five minutes of silence — and a host that had really gone away
  took those same five minutes to be noticed, with its terminals looking alive
  against a machine that was not there. uxnan now asks every 30 seconds and
  gives up after three unanswered asks, which is where mature SSH clients land
  (OpenSSH ships this **off**; the guidance for editors holding long sessions is
  30–60s with 3–5 misses). It also keeps a NAT or firewall from closing an idle
  connection. Proven by a test that idles longer than the old timeout and then
  uses the connection.

- **A dialog's action band no longer hangs past the dialog.** The content area
  is a grid whose single track grows to the widest thing in it — and that is the
  row of buttons, so the unsaved-changes prompt's three Spanish labels (370px)
  stretched the band to 410px inside a 384px dialog, leaving 26px of grey
  sticking out past the rounded corner. The band is now allowed to be narrower
  than its own buttons, in the shared token rather than at one call site, so
  every dialog in the app is covered by the same fix. That prompt also moves to
  the medium width: three actions need 370px and the confirmation width offers
  344. Measured in a browser against the built stylesheet — reading the CSS gave
  the wrong answer twice.

- **Three dialogs stop printing their title against the top edge.** Remove
  worktree, close-several-worktrees and import-pets opened with a plain row
  instead of `Dialog.Header`, and the dialog's top inset lives in that header —
  so they had no top padding at all. The pets dialog also had its buttons in a
  bare row rather than the shared footer, which is why it had no bottom padding
  either; both ends are now the same as every other dialog.

### Added

- **A host that drops comes back on its own.** Only the ones that can: the same
  rule startup uses — no password, no passphrase, a key already on file — so the
  app never raises a credential dialog at someone who walked away from the
  machine. It tries at 2s, 5s, 15s, 30s and 60s and then stops, because a client
  that dials forever fills a log and looks broken.

  It also stops the moment trying again cannot help, which needed the failure to
  be **typed**: "did not answer" (asleep, off the network), "no such address",
  "refused" (nothing listening — a machine still booting looks exactly like
  this) and "the handshake did not complete" lead to different actions, and one
  failure string made them indistinguishable. A name that does not resolve is
  never retried; anything that needs a person — a password, a passphrase, a host
  key that changed — is never retried in the background either. The connect
  dialog now shows that sentence, which names the machine and the port, instead
  of one blanket "could not connect".

- **Settings → Hosts says when a machine has no git.** Without it there is no
  branch, no review, no history and no search on that host, and until now the
  panels just stayed empty. What a machine *lacks* is deliberately one line and
  not a list: the catalogue knows 31 agents and a host has a handful, so listing
  the rest would be 25 rows of noise.

- **The last two panel pieces work on a host: image diffs and the AI commit
  draft.** An image diff was not a git problem but a transport one — `exec`
  turned stdout into text with a lossy conversion, which is right for everything
  that *is* text and destroys a PNG. That conversion was ours, not the channel's,
  so there is now a read that skips it: the committed side comes from `git show`
  with its bytes intact and the working-tree side over SFTP. The alternative was
  asking the host to base64 it, which needs a different tool on every OS and a
  shell redirect whose encoding differs per shell; this needs nothing installed
  and no syntax at all. Verified against a real host with bytes that are *not*
  valid UTF-8, compared byte for byte.

  The AI draft reads the diff **there** and runs the agent **here**, because the
  CLI and its sign-in are this machine's and requiring an agent on every host
  would put the feature behind an install nobody asked for.

- **Running out of channels on a host now says what the limit is.** Everything
  on a connection is a channel — every terminal, the file session, each command
  while it runs — and a host caps how many it will carry at once. Past that cap
  the next terminal failed with a library error that read as "it broke".

  The cap is **not assumed**: OpenSSH's `MaxSessions` defaults to 10, but it is
  a per-host setting and plenty of machines change it, so hard-coding ten would
  be this app deciding what someone else's `sshd` is configured to do. Channels
  are counted, and the limit is *learned* from the first refusal — after that,
  the message names the number that host actually enforces and where to change
  it. A command queues briefly for a free slot rather than failing while another
  one finishes; a terminal or a file session, which hold their channel for as
  long as they live, are told straight away instead of spinning on a slot that
  is not coming.

  Measured against a real host rather than reasoned about, which caught two
  things: the refusal count was one too high (it would have told the user to
  raise a setting to the value it already had), and a host releases a closed
  channel *asynchronously* — a refusal in that instant was being recorded as
  "this host allows 1 channel", which would have crippled the connection for the
  rest of its life.

- **A host that goes away says so, instead of waiting to be asked.** Everything
  about a dropped session was already right *when asked* — the keepalive notices
  a dead host in about two minutes, a listing opens a new channel, a connection
  that has ended stops counting as connected — but with nothing asking, a host
  that dropped while its panel was open kept looking connected until the user
  clicked something, and the click was how they found out. The backend now emits
  `ssh:session-ended` and the app re-reads which hosts are live, so the panels,
  the badges and the save button all stand down on their own. The event says
  *that* something changed rather than what is live now: the live set is read
  from the one place that knows it, so the two can never disagree. A watcher only
  ever cleans up its own incarnation, so a reconnect cannot be undone by the
  watcher of the session it replaced.

- **A host's project can be searched — by file name and by content.** The search
  box was hidden for a remote project because both searches walk *this*
  filesystem; pointed at a host they would have answered "no matches", which is
  a lie nobody can tell from an empty result.

  It asks **git on that machine** rather than walking it: `git ls-files` for the
  names and `git grep` for the lines. SFTP has no "find", so searching over it
  would mean listing every folder and reading every file one request at a time,
  across a network — thousands of round trips per keystroke. The mature remote
  clients solve this by installing a server carrying `ripgrep`; we decided
  against a host-side helper, and requiring `rg` would put the feature behind
  something most machines do not have. Git is already there — the branch, the
  review and the history all run it on the host — and it brings the right
  semantics for free: `ls-files` lists exactly what the local search walks
  (tracked and untracked, `.gitignore` respected), so the two machines answer
  about the same project. Matching lines come back; the files never do.

  The highlight offsets are computed on this side, with the **same regex the
  local search builds**, because `git grep` reports lines and not columns — so
  "what counts as a match" has one definition in the app instead of two. Case
  sensitivity, whole word and regex all carry through, "find in folder" scopes
  to that folder, and a folder that is not a repository on the host says so
  instead of answering nothing.

- **A host's file tree can be changed, not just read.** New file, new folder,
  rename, duplicate and delete all run on the machine the tree is of, over SFTP —
  so they behave the same whatever shell that host starts and need nothing
  installed there. Names are validated by the same rules as locally (a name that
  could escape its folder never reaches the host), and "must not already exist"
  is the *server's* own check rather than a look-then-create that would race the
  agent working in that folder. Every one of them carries the machine and
  connection it was prepared for, and a host that dropped can still be read but
  not changed — those actions stand down instead of failing.

  **Deleting on a host is permanent, and the dialog says so.** The local delete
  moves an entry to the OS trash and can be undone; SSH has no trash, and
  inventing a hidden one on someone else's machine would be a folder we create,
  never empty and never mention. Same button, different promise — and the
  promise is what the user is agreeing to.

  This also closes a hole rather than only adding a feature: those menu items
  were never gated, so on a host's tree they called *this* machine's filesystem
  with that machine's path. Usually it just failed — but a Windows host's
  `C:/Users/…` path can exist here too, and then a rename or a delete would have
  hit the wrong file on the wrong computer. The actions only this machine can
  carry out (reveal in the file manager, open with a local editor, search,
  register as a local project) are no longer offered for a host's entry.

- **Changes and History now work for a project that lives on another machine.**
  Both tabs used to stand down with a notice, because the diff, the index and the
  log were read through this machine's git. They now run git **on the host**,
  through the shell that machine reported, with every argument quoted for it: the
  changed-file list, per-file and per-hunk diffs, staging, discarding, committing,
  the log, a commit's patch, and fetch/push/pull — the last three with that
  machine's own credentials, since the project lives there. Everything the panel
  draws arrives in **one** command, because each remote command costs a shell
  start on someone else's computer, and your commit message and any patch travel
  over SFTP rather than through that shell, so a multi-line message with quotes
  in it arrives exactly as you typed it. Anything that changes the host names the
  machine and connection it was prepared for and is refused if either has moved
  on — the same absolute path usually exists on both machines, so a misrouted
  discard is the failure that would look like success. The editor's change gutter
  is routed the same way. A remote project has no watcher on purpose (3-second
  polling against a machine where one command costs ~2s), so the refresh control
  *is* the update and its tooltip says so; a host that has not connected yet
  reads as *waiting* rather than as an error, and both panels fill in when it
  comes up and stop offering actions when it goes away. Two pieces stay this
  machine's and are now absent rather than broken: the AI commit draft and image
  diffs, both of which read local git. Verified against a real Linux host, which
  is also what caught the one real bug here — trimming git's porcelain output as
  whitespace ate the leading space of an unstaged status, so every path arrived a
  character short and the panel listed `EADME.md`. GitHub keeps its notice: it
  reads this machine's repository and its `gh` sign-in.

- **The remote-hosts feature is now tested against a real Linux host.** Every
  live SSH test until now talked to the `sshd` of the machine running it — which
  has always been Windows — so the POSIX half of the remote layer had never
  actually executed: the shell classification, the inventory's `sh -lc` script,
  the git script's sequencing, SFTP paths rooted at `/`. "Works on any OS" was a
  claim with nothing behind it. `npm run test:ssh:linux` now builds a small
  Debian container with `sshd`, `git` and a repository to read, and walks the
  whole stack on it: password authentication, shell classification, inventory,
  SFTP (list, read, save, shorten), the folder picker with its repository badge,
  and remote `git status` including the no-upstream case. CI runs it whenever the
  SSH layer or the fixture changes. Still uncovered, and said out loud: a macOS
  host, and a Windows machine as the *remote* end.

- **Settings → Hosts shows what a machine has, as logos.** The agents a host
  reported used to be a comma-joined list of names under its address; that row
  fits about three before truncating, and a truncated list reads as "this host
  has three agents". They are now brand logos — the same strip the sidebar uses
  for running agents, `+N` and all — and clicking them opens the full picture:
  every agent, **the version that machine reported**, the OS and the multiplexer.
  The versions were being read all along and shown nowhere. A command the
  catalog does not know still appears under its own name, because it is installed
  there and dropping it would under-report the host.

- **A file on a host can be saved.** The editor writes it back over SFTP, so it
  works whatever shell that machine runs and needs nothing installed there. It
  writes **in place** rather than to a temp file that is renamed over the
  original, and that is not a shortcut: measured against a real `sshd`, renaming
  onto a path that already exists is *refused* by SFTP v3 — the atomic-overwrite
  rename is an OpenSSH extension the client library does not implement — so the
  usual strategy would fail on every save after the first. Its fallback (delete,
  then rename) trades a truncated file for a missing one, which is the worse
  loss: after a bad write the editor still holds your text, after a bad delete
  nobody does. Writing in place also keeps the file's permissions, owner and
  hard links, which a temp file silently replaces with its own.

  Two guards come with it. The save is **fenced**: it names the machine and the
  connection it was prepared for, and the backend refuses it before opening the
  file when that no longer matches — the same absolute path usually exists on
  both machines, so a misrouted save is the one that looks like success. And
  after writing, the host is asked how big the file ended up: a save that stored
  fewer bytes than were sent is reported instead of leaving the editor showing
  text the host does not have. Saving is refused, with the host named, while
  that host is disconnected.

- **Hosts come back on their own at startup.** A host that let uxnan in without
  asking for anything is reconnected when the app starts, so a project on it has
  its files, its branch and its terminal without opening Settings first. A host
  that asked for a password or a passphrase last time is deliberately left for
  the user to connect: a stack of credential prompts at launch is not a greeting.

- **A project can live on another machine.** A connected host offers *Add
  project*: walk its folders from its own home, and the folder you are in becomes
  a project. It appears in the left panel like any other, with a small badge
  naming the machine it lives on — only on projects that are *not* on this one,
  because a badge on every card is noise on the 90% that are local, and its
  absence is already the answer.

- **Folders on a host can be browsed, and one can become a project.** There is no
  filesystem to walk on another machine, only a shell, so the host is asked to
  enumerate a directory and the answer is parsed — one command with delimited
  output, for the same reason as the inventory. Only directories come back: a
  project is a folder, and shipping thousands of files nobody can pick is bytes
  spent on noise. A listing that had to be cut says so, because a picker quietly
  showing 500 of 3,000 folders is one that cannot find yours and will not admit
  it. Whether the folder is a git repository is asked of the host too — only it
  can answer, and guessing wrong would leave a real repository with permanently
  empty git panels.

- **Selecting a host's project now means that machine, everywhere.** Clicking one
  opened a terminal *here*, in this PC's home, and filled the right panel with an
  i/o error and a branch of "(detached)" — every layer had been handed a path
  with no machine attached to it. A workspace is now keyed by the pair (machine,
  folder), and a terminal takes its machine from the workspace it opens in, so
  every entry point — the card, `+`, a split, a quick command, the launcher — is
  right without each having to remember. The shell lands in the project's folder
  on the host, where that folder exists.

- **A project on a host says what it cannot show, instead of showing the wrong
  thing.** Files, changes, history and GitHub are read with this machine's
  filesystem and git; on a host they now stand down and the panel names the
  machine the project lives on, offering the terminal that does work. Same for
  the row: no branch is claimed, because none has been read — and the worst case
  was never an empty panel but a folder of the same name *here* answering
  confidently for someone else's repository. Reading git and files over SSH is a
  later phase.

- **A worktree row's indicators end at the panel's right edge.** Completion, pin,
  unread, terminals, git status and PR trailed the branch name into the middle of
  the row. A worktree row has no hover actions competing for that edge — unlike
  the project header, whose indicators stay beside its name so the actions still
  have their place — so the name now takes the free width and the indicators sit
  where the eye looks for them, at any panel width.

- **A debug build no longer shares its data with the installed app.** It writes
  to a `…-dev` profile beside the real one. They are the same product but not
  the same code, and serde drops fields it cannot name — so every save from the
  older build silently deleted the newer one's data. Running the installed app
  alongside a dev build of this branch erased the registered hosts and every
  project living on one, repeatedly, and each time it read as the app losing its
  own settings. A dev build now starts empty, and launching it no longer
  relaunches the agents of your everyday session.

- **A file on a host opens without a git error, and cannot be half-saved.**
  Opening one showed an empty "Changes" view and raised `git error: cannot change
  to …` over it, because the editor asked *this* machine's git about a path on
  another. The Changes view is no longer offered for a remote file (there is no
  remote diff yet) and no local git is run for it. Saving is refused outright and
  says why: writing went through the local filesystem, which for a host's path
  either fails or — the reason this is a guard and not a `catch` — writes a file
  of that name **here** while the editor reports success. Writing over SFTP is
  next.

- **A file tree waits for its host instead of showing an error.** Open the app
  before connecting and the panel said "connect to this host before reading its
  files" and kept saying it until you switched projects and back — nothing
  retried, because the failed root never entered the loaded set. It now says it
  is waiting, and fills itself in the moment that host connects.

- **A terminal that could not reach its host starts when the host connects.** It
  writes the reason into the pane and stays — deliberately, so the reason can be
  read — but once the host was up that pane held an explanation of a condition
  that had passed, and the only way out was to close it and open another. It now
  restarts itself, like the file tree beside it. Only terminals that *failed to
  start* are touched: one the user closed, or whose shell exited on its own, is
  left exactly as it is.

- **The file panel survives the host ending its file channel.** A connection
  carries one channel per terminal and one for files; when the host ended the
  file one, every folder answered `could not list … : session closed` — for good,
  and next to terminals on the same host that were perfectly fine, because that
  session was cached and never questioned. It is now replaced the next time it is
  used, and the app knows it is gone by watching the channel itself rather than
  by reading the error: measured against a real `sshd`, the request in flight
  when a session dies is not refused, it is simply never answered and comes back
  ten seconds later as a plain timeout — which reads as "slow host" and would
  have left the panel just as broken. What the *host* answers — no such path, no
  permission — is still reported at once, unretried. And a tree that could not be
  read no longer adds "This folder is empty." underneath the reason: nobody
  looked in that folder.

- **A connection that has ended stops claiming to be connected.** Connect
  returned "already connected" for a session whose transport was gone, so a host
  could sit there looking connected while nothing on it worked and pressing
  Connect changed nothing. A dead session is now let go — with the shell and the
  file session that belonged to it — and the host is reached again.

- **A host's project shows its real branch and how dirty it is.** Git has to be
  *run*, so this one does go through the host's shell — the one it reported when
  it connected, with every argument quoted for it. Branch, change count and
  upstream distance come from git on that machine, in one command with delimited
  output. When the host cannot answer — not a repository, no git installed, a
  shell that could not be named — the badges are left alone rather than showing
  zeroes, because "no changes" and "not read" are different answers. (Two things
  only a live test could find: chaining with `&&` let a branch without an
  upstream swallow the rest of the reply, and the distance line can be missing
  entirely.)

- **A project on a host now has its files.** The Files tab lists and opens them
  over **SFTP** — an SSH subsystem, so the same code path serves a host running
  cmd, PowerShell, WSL or Git Bash, and nothing has to be installed there. It is
  the same tree and the same editor as for a local project, because the host
  answers in the local layer's own shapes. What it does not do is said rather
  than faked: no git-ignored dimming (only git can answer that), no search (it
  walks *this* filesystem, so it would answer "no matches" to everything — the
  action is not offered instead of offered broken), no automatic refresh, and no
  writing yet. Changes, History and GitHub still stand down on a host and say so.

- **An agent launched on a host is quoted for that host's shell.** The command
  line is typed into a shell, and which shell it is decided the quoting — but the
  code asked *this* machine (`currentOS()`), so a Windows desktop driving a POSIX
  host produced cmd-style quotes and any argument with a space or a quote landed
  in a dead pane. The machine's own answer, taken when it connected, decides now;
  an unrecognisable one falls back to what that host's inventory says it runs
  rather than to a default. A remote tab also stops recording a local shell it
  never used.

- **The launcher offers the agents the host actually has.** The configured list
  describes this machine, and a host has its own CLIs — which is the reason for
  running the work there. A host that has reported its inventory now filters the
  list; one that has not been asked yet changes nothing, because absence of an
  inventory is not absence of agents.

- **Closing one terminal no longer closes its neighbour.** Two terminals in a
  workspace, close one, both disappear — while the survivor's shell went on
  running on the far machine, which is what made it look like the backend
  closing two. It was a race between two paths reacting to the same close: the
  exit event a close produces arrived while the tab was still in the tree, and
  the path that handled it decided from a tab count read *before* its own
  awaits. By then the other path had removed the closed tab, so the count said
  one, and it deleted the whole **region** — and a workspace with no regions
  renders nothing. Removal now happens before the backend round trip, and the
  event path only ever removes a region when removing *its own* tab is what
  empties it. Reproduced in a test first: it fails without the fix.

- **uxnan asks a host which shell it runs, instead of assuming one.** A terminal
  is placed in its project's folder by typing a `cd`, and the families share no
  syntax: the first version sent cmd syntax, so a machine whose sshd starts
  PowerShell answered with a parameter error and closed the channel a second
  later — every project terminal there opened and died. Guessing better was not
  the fix either, because the same person switches between cmd, PowerShell, WSL
  and Git Bash on the same machine, as they should be able to. A single probe now
  identifies the family from its own reply, once per connection, and the `cd` is
  written in that shell's own form. A reply we cannot recognise types **nothing**:
  a terminal that opens in the home directory is a small loss, one that dies is a
  broken feature. Every family's reply was measured in cmd, Windows PowerShell
  5.1, pwsh 7, Git Bash and WSL, and each is a test.

- **An agent launched on a host stops leaving uxnan's session id in its TUI.**
  The launch command is typed into the shell, and an SSH channel opens seconds
  before the remote shell has finished starting — so the front of the command
  was eaten and the tail, session id included, arrived inside the agent's own
  input box. A terminal on a host is now given until it has actually said
  something (and a wider quiet window once it has), while a shell that stays
  silent is still typed into rather than left dead.

- **Paste-and-submit works on a host.** It had no remote branch while every
  other PTY command had one, so it wrote to the local manager, which does not
  know a remote id: the run engine, the orchestration broadcast and mid-turn
  delivery each silently did nothing over SSH.

- **A terminal remembers which machine it was on across a restart.** The saved
  layout never carried it, so every remote tab came back as a local shell
  holding another machine's path — and started here, in the home directory,
  looking like the tab you left.

- **Every option in the terminal area's `+` opens where the workspace is.** The
  menu hands over the key of the workspace it is showing, and for a local project
  a key and a path are the same string — so passing one where the other was
  expected was invisible until a project on a host made them differ. Then no
  project matched, the machine fell back to local and the cwd was a string no
  filesystem has, which is why every entry in that menu — terminals, profiles,
  agents — landed in this PC's home. Those entry points now take either form.

- **A terminal that ends in a background workspace says so when it happens.** Its
  pane is parked, so the exit was held and replayed the next time that tab was
  adopted — which is to say, as you clicked something else. A tab that had been
  dead for minutes then closed in the same breath as the one you actually closed,
  which reads exactly like closing one tab closing two. The model now hears the
  exit at once. Exits a *sleeping* workspace causes are still ignored: it closed
  those PTYs on purpose, and acting on them would delete every asleep tab.

- **`+` in the terminal area opens on the machine you are looking at.** The
  Global space is the one place terminals from several machines share, so its
  workspace names none: pressing `+` beside a terminal on a host opened a shell
  on this PC, in this PC's home. A new terminal there now inherits the machine of
  the active tab; inside a project, the project's own machine still decides. The
  same rule covers a split.

- **The machine of the active workspace is derived, never stored.** A second copy
  of a fact the workspace key already carries is a second thing to keep in sync,
  and that drift is how a panel ends up reading this filesystem for a project on
  a host.

- **Remote terminals record their lifecycle in the app's log.** Opened, closed,
  and *why* one ended — uxnan closed it, the host ended the channel, or the
  connection went away and took every terminal with it. Those three look
  identical once the pane is gone, which is exactly the state a report of "one
  tab closed and took the other with it" leaves you in. Ids and host ids only,
  never a path or a byte of output; the interface logs its own side of the same
  fork, so the record says which one decided.

- **Browsing a host uses the picker you already know.** The host answers in the
  local browser's own shape, so choosing a folder over there is the same surface
  as choosing one here: address bar, ↑/↓ navigation, repository badges, a per-row
  *Add*, `Ctrl`/`⌘`+`Enter` for the folder you are in. Which folders are
  repositories now arrives *with* the listing — flagged by the host inside the
  same command, so fifty folders cost one round trip instead of fifty. What is
  genuinely different is said rather than faked: a host is not watched for
  changes (the refresh button is the reload), and a cut listing still admits it.

- **A folder on a Windows host lists correctly whatever its `sshd` launches.**
  The PowerShell the app sends is interpreted first by the shell that host is
  configured to start — `cmd`, `powershell`, `pwsh` — and each treats quotes and
  backslashes differently, so hand-escaping worked on the machine it was written
  against and produced garbage on the next one: a listing came back with a path
  of a single backslash and no folders at all. Those scripts now travel
  base64-encoded (`-EncodedCommand`), which contains no quotes, backslashes or
  spaces for an outer shell to reinterpret. Hidden dot-folders are skipped there
  too, matching what the local browser shows.

- **A terminal only inherits a folder from its own machine.** Opening a terminal
  on a host while a *local* project was the active workspace handed the remote
  shell a local path; it tried to `cd` somewhere that does not exist there and
  died at once — which looked like a terminal that flashed and refused to open.
  A workspace knows which machine it belongs to, so its folder now seeds a
  terminal only when both are on the same one. The same mistake in reverse (a
  local terminal seeded with a remote path) is closed too, before there is
  anything to trip over it.

- **A host's terminal opens in the Global space**, not inside whichever project
  happens to be selected. A terminal on another machine does not belong filed
  under a local folder it has nothing to do with; when a project can live on a
  host, it will open in that project instead.

- **A settings change no longer deletes your hosts.** Settings travel as one
  whole object, and the interface does not model the host list — so writing any
  unrelated setting used to send an empty one and wipe every host *and* every
  tombstone. Because the tombstones went too, re-adding the same machine minted
  a fresh id that no live session matched, which is why a host could sit there
  looking connected while opening a terminal on it failed. Fields the backend
  owns are now carried over rather than taken from the payload.

- **A terminal that could not start stays open.** It writes why into the pane —
  and then used to close itself immediately, because a plain terminal that exits
  is closed. The pane flashed and the reason went with it.

- **Open a terminal on a host, from the host list.** A connected machine gets an
  *Open terminal* button; the terminal opens in the main area like any other,
  because it *is* one. Disconnecting a host now ends its terminals rather than
  leaving them claiming to be alive — dropping the connection is not enough on
  its own, since a channel waiting for output never learns its session went away.
  A genuine network drop is still only noticed when the connection times out;
  that gap is recorded rather than papered over.

- **Terminals can live on another machine.** A remote terminal is one channel on
  that host's existing connection carrying a PTY and a shell — no second
  handshake, no second login. It is deliberately the *same shape* as a local one:
  the same five commands, the same output and exit events, and the terminal UI
  (xterm, splits, re-parenting on a pane move) cannot tell which kind it got. A
  second terminal implementation the interface had to branch on would drift from
  the first within a release. Two honest differences: closing ends the channel
  rather than guaranteeing every descendant dies, and there is no local process,
  so the process-detection layer of agent monitoring cannot see these — the
  title/OSC layer works untouched, because it reads the byte stream.

- **A host can say what it has.** Its OS, home, git, whether a terminal
  multiplexer is there, and **which agent CLIs are installed on it, with their
  versions** — which is what will let the launcher offer the agents that machine
  actually has instead of the ones yours does. It is deliberately *one* command
  with delimited output: a single remote command costs seconds because the host
  starts a shell for each one, so ten facts in ten commands would be ten times
  the wait. Reading only what sits between the markers also means a chatty (or
  failing) remote shell profile cannot be mistaken for an answer.

- **A host holds one live session, shared by everything that runs on it.**
  Connecting authenticates once and keeps the connection; the terminal, the
  inventory and git calls will each be a *channel* on it rather than another
  handshake and another login. Connecting a host that is already connected
  reports that instead of opening a second one. Every outcome has its own shape —
  connected, unknown host key, changed key, needs a password, needs a passphrase,
  refused — because each sends you somewhere different and "it failed" sends you
  nowhere. Whether a host asked for anything interactive is remembered, so a
  later startup can bring back the silent ones and leave the rest until you are
  there to answer.

- **Hosts can be registered, probed and trusted.** The command surface the
  Settings UI will sit on: list, add (or update), remove, probe, trust. Adding a
  host reports whether it *recovered* a machine you had removed — its projects
  come back with it, and being told beats having them reappear unannounced.
  Probing reaches the host, reports what `known_hosts` says about the key it
  presents, and writes nothing; the key itself is held by the backend rather than
  handed to the interface and back, so what gets recorded is exactly what the
  server presented. Trusting appends to `known_hosts` — never rewrites it — and
  is only possible right after an *unknown* probe: there is deliberately no way
  to trust a key that **changed**.

- **Removing a host no longer strands its projects.** A project stores only its
  target id, so deleting a host used to leave every project on it pointing at an
  id that would never exist again. Removal now remembers the machine, and
  re-adding it **reuses the old id** — the projects come back with it, and
  nothing else has to be rewritten, so there is no half-migrated state to get
  wrong. A machine is recognised by your own `~/.ssh/config` alias first (an
  address changes with the network, your name for the machine does not), else by
  host + port + user, user included: two accounts on one machine are two
  different homes. Re-importing your SSH config never overwrites a host you typed
  by hand.

- **Remote commands run as channels on one connection.** A single command
  primitive (`exec`) that opens a channel, runs, and collects stdout and stderr
  *separately* — a remote shell profile that prints noise, or fails outright as
  they commonly do on Windows over a non-interactive session, must not corrupt
  output the app is parsing. This is why the client is in-process rather than a
  spawned `ssh` per call: each command is a channel, not a new handshake and a new
  login. An exit code that never arrives stays `None` instead of being flattened
  to zero, because "the channel closed without telling us" is information.

- **You can connect with just a password.** No key to generate, nothing to
  append to `authorized_keys` on the far machine — if the host accepts a
  password, the app asks for one and connects. The exchange starts by asking the
  server *what it accepts*, so the app offers keys only to hosts that take them
  and, crucially, never reports "authentication failed" when the real answer is
  "this machine wants a password and nobody asked you for one". A rejected key
  followed by a password-capable host says both things at once: what was refused,
  and what to try next.

- **Authentication, in the order OpenSSH would use it.** The system's ssh-agent
  first — it holds keys you have already unlocked, which is what keeps connecting
  to several hosts from becoming several passphrase prompts — then the identity
  files your SSH config actually points at. **No secret is stored by the app**: a
  credential is a reference (the agent, or a path), and a passphrase lives in
  memory for one attempt. An encrypted key stops the attempt asking for a
  passphrase rather than reporting "authentication failed", because "wrong key"
  and "I could not open your key" send you to different places. Key paths that do
  not exist are dropped instead of attempted — OpenSSH lists its defaults whether
  or not they are there, and trying each one would bury the real answer.

- **The app can reach a host and decide whether to trust it.** The TCP
  connection and the SSH handshake, with one rule that shapes everything else:
  **an unverified host is never connected to, not even in order to ask.** When
  `known_hosts` has nothing on file the handshake is refused and the app reports
  the fingerprint for you to check; trusting is a separate, explicit act, after
  which it connects again. Completing the connection first and asking afterwards
  would mean a man-in-the-middle has already been talked to. Every connection
  also carries a *generation*, which is what stops an operation prepared before a
  reconnect from executing after one.

- **Host-key verification, with no way to turn it off.** The rule set the app
  will connect under: a key already in `known_hosts` connects, an unknown host
  asks you first and nothing is written until you say yes, and a host whose key
  *changed* is refused outright — the two are separate verdicts on purpose,
  because "never seen this host" and "this host's key is not the one I have" are
  not the same event. `@revoked` is refused and never offered for trust,
  `@cert-authority` lines are skipped rather than misread as the host's own key,
  and hashed entries (`HashKnownHosts yes`) are matched properly so a hashed
  file does not make every host look new. There is no "ignore host key" mode,
  not even behind a setting.

- **The app can read your own SSH configuration.** It lists the `Host` aliases
  in `~/.ssh/config` (following `Include`, globs included, surviving cycles, and
  skipping wildcard patterns — `Host *` configures defaults, it is not a host)
  and resolves one of them through **`ssh -G`** rather than interpreting the file
  itself. OpenSSH's precedence rules are subtle enough that a hand-written parser
  eventually connects somewhere your own `ssh` would not; `ssh -G` ships on all
  three platforms and prints exactly what OpenSSH would use. Nothing connects
  anywhere yet — this is the first step of remote hosts, and it is read-only.
  See [`docs/remote-hosts.md`](docs/remote-hosts.md).

- **Projects and worktrees now record which machine they live on.** Every repo
  and worktree carries an execution target (`local` today), and workspaces are
  keyed by the pair *(target, path)* rather than the path alone. Nothing changes
  for the user yet — everything existing is local, and a local workspace key is
  still the bare path — but a path stops being an identity the moment a second
  machine can be registered: `/home/u/repo` names a different folder on each of
  them, and the reconciler that heals path spellings would have merged two of
  them into one workspace. It now refuses to re-point a workspace at a different
  machine even when the paths match exactly.

- **Mutations are fenced to the machine they were prepared for.** Creating and
  removing a worktree carry the target (and its connection generation) the
  caller was looking at, and the backend refuses the call — before any git
  process starts — when that no longer matches, with an error naming both sides.
  A call that carries no target can only ever act locally.

### Changed

- **Building from source now needs Rust 1.85** (was 1.77.2). The floor comes
  from the SSH client the remote-hosts work uses; nothing consumed the old
  value as a contract — every workflow builds on `stable`, `rust-toolchain.toml`
  selects `stable`, there is no MSRV job and this crate is never published — so
  holding it back would only have meant shipping an SSH/crypto stack eight minor
  versions behind. `Cargo.lock` moves to format v4 as a consequence (cargo
  1.78+).
- Persistence schema is now **v2**: loading stamps `target: "local"` on every
  stored repo and worktree, and a document written by a newer build is refused
  rather than half-understood (an older build would otherwise ignore an unknown
  target field and treat a remote project's path as one of its own).

## [0.0.43] - 20260815
### Added

- **Cloned repositories land in `~/uxnan/repos`.** They used to go directly into
  `~/uxnan`, which left the worktree root as just another folder among the
  projects — a repository literally named `worktrees` would have collided with
  it, and the folder needed explaining. `repos/` and `worktrees/` explain
  themselves. Only the suggested destination changes: the field is editable, and
  clones already on disk are not moved.
- **New worktrees land in a folder uxnan manages, grouped by project.** The
  default is now `~/uxnan/worktrees/<project>/<branch>` — beside the folder the
  clone flow already writes to — instead of a `<project>--<branch>` sibling
  dropped next to the repository. **Settings → Git → Worktree location** offers
  the three layouts (managed, beside the project, a folder you choose), and a
  project can override the root from its own settings when it belongs on another
  volume or needs a shorter path. Nothing is migrated: worktrees already on disk
  are read from `git worktree list` and keep working exactly where they are, so
  only creation changes.
- **Branch names are folded into folder names that are valid everywhere.**
  Beyond the `/` → `-` flattening, the characters Windows rejects are dropped,
  the trailing dots and spaces it silently strips are trimmed, its reserved
  device names (`CON`, `NUL`, `COM1`, …) are escaped, and a long branch is capped
  on a word boundary. A destination that is already taken takes the next free
  `-2` / `-3` suffix rather than failing in git.
- **Settings → Git also shows the identity commits are authored with** — name,
  email, `init.defaultBranch` and the installed git version, read from git's own
  global/system configuration (never from an open repository, which can override
  it for itself). An identity that is not set says so, with the reason it
  matters: git refuses to commit without one.
- **A worktree of a WSL repository stays inside the distro**, under the same
  `~/uxnan/worktrees` layout on the Linux filesystem — never on the Windows side
  of the 9P share, where it would be slow and lose file modes.

- **Settings → Git → Cleanup empties the managed folder safely.** It lists what
  the backend can *prove* is disposable — folders git no longer owns (the
  repository is gone, or the worktree was removed elsewhere), clean checkouts
  whose branch landed or whose remote branch is gone, and those whose repository
  is **no longer a project in uxnan** — removing a project touches nothing on
  disk, so its worktrees stay behind, and without that category they would be
  invisible here forever, being neither orphaned (git still owns them) nor
  finished (the branch may never have landed). All with sizes, so the question
  "is this worth reclaiming?" has an answer on screen.

  It covers **cloned repositories** too — the ones in `~/uxnan/repos` that are no
  longer projects — but the bar there is deliberately higher, because a worktree
  is a second checkout of history while a clone *is* the history. One is offered
  only when it can be proved that deleting it loses nothing: no uncommitted
  changes, no linked worktrees, no stashes, a remote to fetch from, and **no
  commit on any local branch missing from every remote**. Fail any of those and
  it is listed blocked, naming the gate — "3 commits are on no remote" is worth
  saying out loud far more than it is worth hiding. A count git could not read
  is treated as unsafe, never as zero. Anything with
  uncommitted work is listed **blocked**, never hidden.

  The folder needed this precisely because it is out of sight: the sibling
  folders it replaced sat next to the repository and annoyed you into pruning
  them. A one-time status-bar nudge appears once the folder holds 12+ checkouts,
  counting folders rather than measuring bytes — walking every checkout's
  `node_modules` at startup to answer that would cost more than the feature is
  worth.

  Every limit is a safety property: it only ever looks inside the managed roots,
  so a worktree beside its repository is never listed and never touched; nothing
  is automatic; and every path is re-verified against a fresh scan at removal
  time rather than trusted from the caller, so a stale list cannot delete the
  wrong folder. A removed folder is moved aside first and deleted in the
  background (a `node_modules` delete is tens of seconds of otherwise-frozen
  UI), and a run interrupted mid-delete is swept at the next startup — matching
  only the names this app generates.

- **A second pet ships with the app: Nox.** Settings → Pets → Your pets now
  offers two companions instead of one — **Uxni**, the mascot, still the default,
  and **Nox**, a compact anime-styled urban hoodie character. Both are uxnan's
  own artwork in the ordinary v2 pack format (8 × 11 frames of 192 × 208, rows
  0–8 one animation each, rows 9–10 the 16 look poses), so neither is
  special-cased: they animate, react and get replaced by an import exactly like
  any community pack, and the provenance rule is unchanged — uxnan bundles only
  pets it owns.
- **Which pets ship is now a list, not a constant.** `src/lib/pets/bundled.ts`
  declares `BUILTIN_PET_IDS`; the library loads each of them, and one whose
  manifest can't be read no longer takes the rest of the shipped library down
  with it. Adding another pet is a folder in `static/pets/` plus its id in that
  list — no other code. New `tests/bundled-pets.test.mjs` holds the two halves
  together: art that was never listed (packaged into every build and never
  shown), an id with no art behind it, a manifest whose `id` disagrees with its
  folder, a sheet path that isn't a bare file name, and a sheet whose pixels
  don't divide exactly into the format's 192 × 208 cell all fail the suite.

### Changed

- **Codex names conversations on `gpt-5.6-luna`, at its lowest reasoning tier.**
  Naming used the `mini` tier, but Luna is cheaper on both halves of the bill
  ($0.20/$1.20 per 1M tokens against $0.75/$4.50) and, measured on a real title,
  also spent fewer tokens (13.4k vs 18.3k) — roughly 5× cheaper per name. The
  effort is pinned explicitly (`-c model_reasoning_effort=low`) because Luna
  defaults to `medium` and thinking tokens are what would undo the saving; the
  key is validated by the CLI, so a typo fails loudly instead of silently naming
  on the default tier. The bridge names the phone's conversations with the same
  id and moves with this change.

### Fixed

- **Antigravity's models are listed again, with readable names.** `agy models`
  changed shape (a progress line, then `<id>⟨TAB⟩<label>` columns instead of one
  bare id per line), and the parser only accepted a line with no whitespace — so
  every row was discarded and the AI-commit / PR-body pickers offered **no**
  Antigravity model at all, which reads like a CLI that isn't signed in. The
  output is now read as two columns: the id still routes `--model` (it carries
  the reasoning tier, so no `--effort` is needed) and the label is what the
  picker shows, so Antigravity reads "Gemini 3.7 Flash (High)" like every other
  agent. Bare-id output from older `agy` still parses, and prose from a
  signed-out CLI still never becomes a phantom model.
- **Agents launched outside uxnan no longer complain about uxnan's browser MCP
  server.** Until now the integrated browser was exposed to agents by writing a
  `uxnan-browser` entry into each CLI's own user-global config
  (`~/.claude.json`, `~/.codex/config.toml`, …). That entry outlived the app, so
  a Codex started in any other terminal read it, found no `UXNAN_MCP_TOKEN`, and
  aborted its whole MCP startup with a warning about a server the user never
  configured — for a browser that isn't even there.

  The server is now registered **per launch**, inside the process uxnan spawns,
  and **nothing is written to any config the user keeps**: Claude Code gets
  `--mcp-config` pointing at a file in uxnan's own app-data folder, Codex gets
  `-c mcp_servers.…` overrides, and OpenCode gets `OPENCODE_CONFIG_CONTENT` on
  its terminal (merged over its own config, which is left untouched). The token
  is still only ever named, never written. Agents launched inside uxnan discover
  the `browser_*` tools exactly as before; agents launched anywhere else never
  see the server at all, and an unclean exit leaves nothing behind either.

  On first start, uxnan **removes** the entry it used to write, from all seven
  agent configs it ever wrote to — including Grok, Qwen Code, Droid and MiMo
  Code, which are no longer auto-configured (they offer no per-launch mechanism
  today; see `docs/browser.md`). Nothing else in those files is touched.

- **A second uxnan window no longer breaks the first one's browser tools.** The
  old shared entry carried one window's port, so whichever window started last
  overwrote it and the other window's agents were left authenticating against
  the wrong app. Each window now registers its own endpoint at launch time.

- **Settings → Browser drops the MCP "Setup mode" selector.** With registration
  scoped to the launch, `Managed` and `Global` no longer differ — the master
  switch, the per-agent toggles and *Frictionless launch* say everything there
  is to say. A saved mode is ignored on load.

- **The cleanup no longer offers a live worktree's own directories for
  deletion.** A worktree placed straight in the managed root — by hand, or
  through the create dialog's custom location — was read as a *group* folder, so
  the scan descended into it and listed `bridge`, `shared`, `uxnandesktop` and
  the rest of the project's directories as abandoned worktrees. Pre-selected,
  365 MB, one click from gone.

  Two independent faults, either of which alone would have stopped it: the scan
  descended into a directory that is itself a git work tree, and `classify` read
  "this folder has no marker" as proof the repository was gone. Both are fixed:
  a work tree in the root is classified as the one worktree it is and never
  descended into, and no marker at all now proves nothing and reports nothing.
  Only a marker *naming a repository that is gone* still means orphaned.

- **A worktree with a terminal running in it is never offered.** Whatever git
  says about its branch, an agent works by writing files, and between two writes
  the checkout is momentarily clean — so "clean right now" was never enough on
  its own. Live PTY working directories are now checked first, including a
  terminal open in a subfolder, and removal refuses on the same ground.

- **A cleaned-up project no longer leaves a marker that renames the next one.**
  Removing the last worktree of a project left its group folder holding just
  `.uxnan-repo`, and that marker outlived the repository it named. Cloning the
  same project again read the stale claim as "another project owns this name"
  and hung a hash suffix on a name that was free — `skills` became
  `skills-bd229bab`, with the new worktrees inside it.

  Two fixes, because there were two faults: an empty group is now pruned (on
  removal and at startup, and only when it holds nothing but the marker), and a
  marker whose repository no longer exists is treated as litter rather than a
  claim — the name is reclaimed and the marker rewritten. A marker naming a
  repository that *does* still exist keeps its group, as before.

- **Both cleanup actions are `sm`**, the size every other action inside a
  settings section uses (25 of the 45 buttons there). The default height is for
  dialog and editor footers — all seven of its uses in Settings are in one — so
  a taller primary action next to the scan button was the odd one out, not the
  correction it looked like.
- **Each cleanup list has a select-all**, which reaches only the rows the safety
  rules allow removing — a held-back one is never picked up by it — and stays
  within its own list. It shows a mixed state when only some are selected.
- **Settings → Git → Cleanup lists worktrees and repositories separately.**
  They are different things with different risk, and mixing them made "what am I
  about to delete?" harder to answer than it needed to be. Which list a row
  belongs to is stated by the backend rather than guessed from its reason —
  both kinds can be held back by uncommitted changes.

- **A project whose folder is not on disk is marked, and stops being polled.**
  It used to stay in the sidebar looking normal while every background pass
  asked git and `gh` about a path that is not there — an endless stream of
  failed spawns (`os error 267`) for as long as the app ran. It now carries a
  warning explaining the state, the worktree reconcile and the GitHub badge poll
  skip it, and **nothing is removed**: an unmounted drive, an offline share and
  a cloud placeholder all look exactly like a deleted project, so acting on that
  guess would turn a temporary absence into a permanent loss. Removing stays in
  the project's own ⋯ menu.
- **Settings → Git → Git bookkeeping** offers to forget worktrees git still
  lists whose folders are gone. `git worktree list` keeps reporting a worktree
  after its directory is deleted, so the sidebar showed checkouts that were not
  there and opening one failed. Pruning removes **records, never files** — the
  directories it forgets are already missing — which is why it sits apart from
  the cleanup rather than among things that delete work. Never automatic, for
  the same reason as above.

- **Status-bar highlights no longer spill out of the status bar.** The backend
  and providers buttons were the standard 32px icon action inside a 28px bar, so
  their hover fill crossed the hairline above and ran past the window edge below
  — and even the 28px panel toggles overflowed by half a pixel, because the bar's
  `border-t` lives inside its own 28px box and left 27px for them.

  The bar now follows the app bar's anatomy, which had this right all along: the
  hairline is painted as an overlay instead of a border, so a control gets the
  full 28px, and every control is square and full-height
  (`shell.statusBarAction` / `shell.statusBarItem`) instead of a rounded pill
  floating inside the band. Highlights fill the bar from seam to bottom edge, the
  way the window controls and the app-bar actions already did.

- **The "needs you" pill is a badge again, not a 28px control.** It carried a
  control height, so an 11px counter sat inside an orange lozenge nearly as tall
  as the row that holds it; it now takes the same padding as every other count
  badge and hugs its contents.

- **The pill takes a bell — the general notification for the whole tree.** It
  totals `waiting` *and* `blocked` worktrees, so neither state's own glyph would
  be true of the whole count.

- **The waiting agent state keeps its question *bubble*.** At the size these are
  drawn, `done` and `blocked` are already two rings; a "?" inside a third ring
  made the one state that is about *you* the hardest of the three to pick out —
  and it silently contradicted the glyph table in `architecture/02d`.

- **An agent's brand mark now outranks its state glyph.** Both sat at 12px in
  the agent and worktree rows, so the logo was too small to identify and neither
  led the row; the mark moves to a new 16px `icon.brand` role and the state
  glyph to 14px. Who is running reads first, how it is doing reads second.

- **Unread reads the same on a project row and a worktree row.** Both now use
  the notification bubble; the worktree rows had been left on the old red dot,
  so the same signal was drawn two ways depending on where it appeared.

- **The destructive confirmation dialog no longer floats over 32px of dead
  space.** Its header holds the dialog's whole content, so it was adding a
  bottom padding meant to separate it from a following section *on top of* the
  content grid's own gap, plus a right inset reserving room for a close button
  this dialog does not show — which also wrapped the description early. The
  footer goes back to the one shared action band the rest of the dialogs use.

- **A downloaded update no longer hides the "Check now" button.**
  Settings → Updates now shows two independent buttons instead of one that
  morphs: *Check now* is always there, and the phase action (*Download* /
  *Install now*, plus *Install when idle* while an agent works) appears next to
  it only when there is one to take. The old single button became *Install* the
  moment an update was staged — which is exactly when checking matters most: an
  install waits for agents to go idle, releases keep landing meanwhile, and the
  only way to pick up a newer one was to finish the work, quit the app and
  reopen it.
- **Checking is no longer a lifecycle state.** `updater.checking` overlays
  `status`, so a check can run in any phase without erasing what is already
  downloaded — the *Install* button (and the pinned toast) stay put while it
  runs, and a check that fails no longer throws away a ready-to-install
  download.
- **A check that re-reports the version already staged no longer re-downloads
  it.** The updater compares against the *running* build, so every check kept
  offering the version sitting in memory — and each one (including the automatic
  6-hourly one) downloaded the same installer again. `checkOutcome` now decides
  between keeping the staged download, superseding it when the channel offers a
  genuinely different version (dropping any armed install-when-idle, since the
  backend rejects stale bytes), and the plain up-to-date / available cases.
- **A superseded download stops occupying memory.** New
  `updater_discard_staged` command: when a check supersedes a staged update, the
  installer bytes are released before the new download starts (awaited, so a
  late discard can't throw away the version just fetched) instead of sitting in
  memory until the app quits. Nothing is lost — those bytes could no longer be
  installed, and any older build is still a manual download from its GitHub
  Release.
- **A failed install no longer offers a retry the backend can't serve.**
  `updater_install` takes the staged bytes before it can fail — on every failure
  path — so returning the UI to "downloaded" left an *Install* button whose only
  possible answer was *no downloaded update to install*. It now returns to
  "available", which is the true state: the version is still on offer, just no
  longer downloaded. It does not re-download by itself, so an installer that
  genuinely breaks can't loop with an auto-install policy.

Tests: 5 frontend (`src/lib/updaterLogic.test.ts` — staged vs. offered version,
including the channel-switch and "release pulled" cases) + 2 Rust
(`updater.rs` — discarding frees the bytes and reports the version; discarding
nothing is a no-op).

### Changed

- **The two agent lists in Settings read like the rest of Settings.** **Hooks**
  and **Browser → Agents** each invented their own shape — Hooks nested a
  master–detail card with a navigation rail of its own inside a pane that already
  has one, and the browser MCP agents were a wrapped grid of unlabelled switches
  inside a single row. Both are now ordinary settings rows: the agent's mark and
  name on the left, one line of context under it, and the switch on the right,
  grouped under section labels above the usual body band. Nothing moved out of
  reach — every agent's state is readable at a glance again instead of one
  selection at a time. Both lists render through one shared `AgentSettingsRow`
  (itself a `SettingsRow`), so they can't drift apart into two shapes again.
- **A hook is installed per agent by its row's switch**, replacing the
  Install/Uninstall button pair and the status badge (installing still needs the
  master **Install agent hooks** switch on; removing never does). The agents on
  this machine stay first and open; the rest fold into a collapsed **Other
  agents** group. Each row's chevron discloses the config path and the exact
  bytes the ADE writes — fetched only for the row you open, as before.
- **Browser → Agents shows how each agent is wired**, in the slot where the hooks
  list shows the config file it writes: `mcp_info` returns what that launch is
  given (`McpAgentInfo.mechanism` — `--mcp-config <file>`,
  `-c mcp_servers.uxnan-browser.*`, `OPENCODE_CONFIG_CONTENT`). There is no
  config file to name here, and that is the point — see the browser MCP fix
  above.

- **Where a worktree goes is decided in one place.** It used to be computed in
  the Rust backend and mirrored in the Svelte dialogs — and the phone had a third
  copy that had already drifted into a different folder name for the same
  repository and branch. The layout now lives only in
  `src-tauri/src/worktreeloc.rs`; the create dialogs ask it for a preview
  (`worktree_preview_path`), and `branchName.ts` no longer computes paths.
- **The PR and issue worktree flows use the same location and the same reuse
  check.** Both used to build the sibling path themselves, and the issue flow
  decided "this was already checked out" by testing whether that exact folder
  existed. It now asks git which worktree is on the branch, so a re-run finds the
  existing checkout wherever it lives — including one created under the old
  layout.

## [0.0.39] - 2026-08-12

### Removed

- Removed the standalone Gemini CLI from the agent catalog, headless runner,
  AI commit/PR authoring, process/resource detection, browser MCP injection,
  quota providers and hook UI. On upgrade, saved Gemini selections are disabled
  and only Uxnan-managed stale Gemini hooks are stripped; Antigravity's `agy`
  integration, `~/.gemini/config` hooks and Gemini-family models are preserved.

### Added

- **Final work-surface and chrome density pass:** file, diff, GitHub, browser,
  automation and orchestration surfaces now consume the shared row, field,
  panel, tab and control roles instead of carrying pixel-equivalent local
  geometry. The top-level appbar is one 40px contract across the three-panel
  shell, Settings and Automations; its icon actions are square 40px targets and
  share one bottom hairline. The intentionally quieter terminal-tab close
  remains the sole 24px nested action.
- Dialog headers, full-bleed footers and hint bars now share one composition:
  form dialogs use the named 560px role, palettes use 600px, and keyboard-only
  footers retain the same 56px minimum band as action footers. Worktree search,
  project launch, profile editing and avatar/color editing therefore keep the
  same breathing room instead of shrinking around their contents.
- macOS now keeps native left-side traffic-light controls through a
  platform-specific Tauri overlay-titlebar configuration; Windows and Linux
  retain the aligned custom controls. Native time inputs also advertise the
  active light/dark color scheme so Chromium's clock glyph follows the theme.

- **Phase 4 settings/editor pass:** Settings navigation, control rows, profile
  editors, hooks, providers, quick commands, external-editor choices, resources,
  pets, and project/profile dialogs now consume shared row, field, container,
  choice, and entity-picker roles instead of recreating equivalent geometry.
  Theme editors share a Bits UI-backed Visual/JSON tab component; compact form
  controls keep a 32px target, dense icon affordances keep a 28px floor, fixed
  selector widths clamp to the pane, and multi-column editors stack safely at
  narrow widths. Theme and terminal-theme lists align their labels to the left
  and share an equal-height scroll/preview surface, configured-agent logos are
  centered consistently, and Pets/Resources use the canonical settings body
  padding.

- **Phase 3 shell/navigation pass:** named shell, row, tab, search-field and
  palette roles now govern the status bar, sidebar hierarchy, terminal strip,
  right-panel header and window chrome. Project identity is separated
  from its actions to avoid nested interactive elements; the worktree palette
  exposes valid combobox/listbox semantics, preserves its exact 52px virtual row,
  and safely represents an empty result set.

- Refined the sidebar's responsive agent presentation: 28px toggle/avatar
  targets stay on one line, a measured `+N` absorbs agents that do not fit, and
  expanded agents no longer inherit an outer relationship rail. Selected
  project/worktree cards use a quiet semantic fill without an outline, while the
  active agent uses a short vertical marker instead of a second filled surface;
  its status and logo remain centered against two-line text.

- Normalized remaining shell callers onto shared roles: the search trigger keeps
  a stable icon/label/keycap composition, audited terminal/profile/file-tree/pet
  menus use the standard width, and terminal tabs retain a compact reddish close
  action with a deliberately nested 24px target. Terminal menus also rely on the shared overlay
  lifecycle rather than a competing Escape/outside-pointer listener.

- Migrated dialogs, command popovers, menus, selects and status surfaces to the
  shared overlay density contract. Dialogs consume named width roles, menus use
  semantic width variants, and Backend/Usage status popovers use the data-rich
  width and label/value grid. Outside and Escape close paths preserve Bits UI
  focus behavior without blurring the active terminal or restoring stale
  navigation chrome.

- Consolidated overlay geometry in the shared design tokens, including menu
  surfaces/rows, context-menu rendering, hover-card width roles, and composed
  dialog widths. Terminal context menus now use the reusable menu surface while
  retaining their existing pointer, keyboard, and command behavior.

- Context and programmatic menus now expose shared `simple`, `standard`, and
  `wide` width roles with explicit call-site assignments and 36px rows. The
  terminal menu's shared primitive now handles measured viewport clamping,
  keyboard roving focus, Escape/Tab dismissal, outside-pointer dismissal, and
  documented keyboard focus return while preserving existing actions.

- Established the desktop density contract across shared UI primitives: standard
  controls are 36px, compact controls 32px, dense chrome 28px, overlay rows are
  36px, and popover/dialog widths are named, viewport-clamped roles.
  This aligns primitive sizing and spacing without migrating product screens.

- **Projects can now be cloned and added from the Add project dialog.** Its single
  input automatically distinguishes local paths from an `owner/repository`
  reference or GitHub HTTPS/SSH URL, with Local/GitHub tabs for ambiguous input.
  Clones default to `<home>/uxnan/<repository>` with missing parents created on
  first use; the destination stays editable and a native folder picker selects an
  alternative. Then clone, register, and focus
  the project in one flow. Invalid hosts are rejected locally, progress stays
  explicit across cloning and registration, and a failed partial clone is never
  deleted automatically.

- **The project launcher can create a worktree from a pull request or issue.**
  The project-card `+` dialog now uses New/Worktree/PR/Issue tabs over one source
  area, keeps New first and selected by default, lists open items, accepts a number or URL,
  rejects references owned by another repository, derives the worktree branch
  from the PR head or issue number/title, and then opens any selected terminals, agents, or browser
  in the adopted worktree. Remote titles become workspace notes; remote bodies
  are not sent to an agent automatically.

### Fixed

- GitHub-backed project and worktree creation now avoids preventable transfer
  and UI latency. Repository clones keep full history but defer file objects
  until checkout, targeted PR/issue fetches skip unrelated tags, and a newly
  created worktree becomes active without waiting for status checks across the
  rest of the project. Its own status badge still hydrates in the background.
- The worktree launcher's first, name-first field now recognizes full PR/issue
  URLs, labeled references, and neutral `#42` / `42` input. Neutral numbers are
  resolved once against the active repository and routed to their actual PR or
  Issue source without requiring a prefix. PR/issue list search now handles exact
  numbers, hash-prefixed numbers, unfinished `#` input, titles, authors,
  branches, and metadata without hiding valid matches.
- GitHub clones now have a dedicated 15-minute transfer timeout instead of the
  one-minute API-request timeout, so healthy clones are not aborted on slower
  links or larger repositories.
- GitHub PR/issue worktrees no longer ask for a redundant branch name or expose
  their filesystem path. PRs keep their real head branch, issues use a stable
  number/title slug, and item titles become the descriptive first line on the
  worktree card. When GitHub explicitly denies linked-branch creation for an
  issue, Uxnan falls back to an ordinary local branch/worktree; network and
  authentication failures still surface unchanged.

- **Codex's sub-agents show in the agent view.** Codex 0.147 reports children
  through `SubagentStart` / `SubagentStop` with the same payload Claude Code
  uses (`agent_id`, `agent_type`, `last_assistant_message`) — uxnan simply
  wasn't subscribed to the two events, so a `spawn_agent` run looked like the
  parent working alone. Verified against a real run. Grok's children are
  verified too, and OpenCode's re-verified on 1.18.15, which makes four agents
  that report a roster (Claude Code, Codex, Grok, OpenCode).

- **A sub-agent row now says what the child is doing.** Each running child shows
  its kind as a chip, plus its task or the tool it is running right now. A
  finished child's row still disappears; it stays in the parent's count badge.
  There is deliberately no elapsed time on a child — the shared clock ticks every
  30 s, so on a child that lives twelve seconds it would sit frozen and then jump.

- **OMP reports precise state too — twenty-one agents.** It ships Pi's agent
  runtime under its own home, so it loads the very same extension; only the kind
  it declares differs. Installing into Pi's directory (which is what happened
  before) left OMP with nothing, even though the server already understood its
  vocabulary. Verified against the running CLI: `before_agent_start` →
  `agent_start` → `message_end` → `agent_end` → `session_shutdown`, all reported
  as OMP. Its executable installs outside `PATH`, so presence is now also
  detected from the CLI's own plugin directory.

- **The nine agents without precise state are documented as such.** Aider, Cline,
  Continue, Crush, Codebuff, Mistral Vibe, Rovo Dev, Autohand and Ante stay in
  the catalog and launch normally — they fall back to the coarse working/idle
  inference, or to the generic wrapper for `working`/`done`. Each row says why
  (only `PreToolUse` shipped, macOS/Linux only, no published event list, hooks
  that belong to a separate GUI…), and the list is written as an invitation:
  wiring one is a table row plus an event arm, and a pull request with what the
  CLI actually emits is the fastest path for whoever uses it.

- **The integrated browser's tools reach three more agents: Qwen Code, Droid and
  MiMo Code.** They are auto-configured like the rest — the server registered in
  each CLI's user-global config, so no "approve this MCP server?" prompt appears
  and nothing lands in your project folder.

  The list stops exactly where the security rule does: **the token is never
  written to a file**, it is referenced through `UXNAN_MCP_TOKEN`, which is also
  what makes the tools useless outside uxnan. Cursor cannot expand an environment
  variable in a remote server's headers, GitHub Copilot's CLI documents header
  values as literal strings, and Antigravity's transport has no header field at
  all — so supporting them would mean leaving a live credential in a file the
  user keeps. Goose (YAML) and Kilo Code (JSONC) keep their config in formats
  uxnan vendors no writer for, and rewriting them with a JSON writer would throw
  away the user's comments. All of them are one copy-paste away in Settings, and
  a test now fails if a newly listed agent ever skips the token rule.

- **Four more agents report precise state: Goose, MiMo Code, Kilo Code and Amp**
  — twenty in total. Goose follows the Open Plugins hook spec, so it gets a
  plugin of its own under `~/.agents/plugins/` whose event names are Claude
  Code's. The other three run **in-process** plugins their CLI auto-discovers,
  so there is no config of the user's to merge at all: MiMo Code is a fork of
  OpenCode and runs the very same reporter (only the identity it declares
  changes), Kilo Code exposes the same event bus behind a different export
  shape, and Amp has a plugin API of its own — including an `agent.end` that
  says whether the turn finished or died, so it reports a real `blocked`.
  Amp's `tool.call` is a gating hook, so the reporter answers `allow`: observing
  a tool must never be the reason it didn't run.

  The reporters were validated as real modules rather than as text: each
  generated body is loaded by Node and driven against a stand-in for its CLI's
  plugin API, which is what proves Kilo's descriptor and Amp's five
  subscriptions are the shapes their loaders actually require.

  **The rest of the catalog is left uncovered on purpose, and documented as
  such** — Crush ships only `PreToolUse` (enough to start a spinner, never to
  stop it), Cline's CLI hooks are macOS/Linux-only with no published format,
  Rovo Dev documents no event list, Aider's hooks belong to a separate GUI, and
  Continue, Mistral Vibe, Codebuff, Autohand and Ante publish no turn lifecycle
  at all. They keep working under the coarse inference or the generic wrapper.

- **Ten more agents report precise state out of the box.** Alongside Claude
  Code, Codex, OpenCode, Pi, Grok and Antigravity, the ADE now installs a
  managed reporter for **Cursor, GitHub Copilot, Droid (Factory), Devin, Qwen
  Code, Auggie, Kiro, Kimi Code, Command Code and OpenClaude** — each merged
  into that CLI's own configuration (JSON for most, a marked block in TOML for
  Kimi, a file of our own for Copilot and Kiro), always leaving hooks you wrote
  yourself untouched. They are wired as **data**: one table row names the config
  file, the shape and the events, so the eighteenth agent is a row rather than
  another installer. The startup install only touches agents this machine
  actually has (executable on `PATH`, or a config already there) — the ADE knows
  how to report for far more CLIs than any one machine runs, and creating
  another product's config folder unasked is not its business. An explicit
  **Install** in Settings is not gated: asking for it is answer enough.

- **The hooks pane is a list, not a tab strip.** Agents run down the left,
  grouped into the ones on this machine and the rest, with the selected one's
  status, config path, install/uninstall and exact rendered config on the right.
  The pane now renders whatever the backend registry holds, so adding an agent
  never edits the frontend. Behind it, twenty-one per-agent Tauri commands
  collapsed into four that take the agent as an argument.

- **Codex now shows its reply, not just its status.** Measured against the
  running CLI, its `Stop` carries `last_assistant_message` — so the card's second
  line can show what the agent actually said, with no transcript file opened.

- **A third way to group the sidebar: by review state.** The tree answers "what
  belongs to what" and the status view answers "who needs me right now"; neither
  places a branch that is waiting on a reviewer — it needs nothing from you and
  is not finished either. The new view lanes every workspace by its pull request:
  **checks failing · in review · in progress · merged · closed**, ordered by how
  much of *your* action they want rather than by progress. A failing run leads
  because it is the one open state blocked on you; a draft shares the lane with
  "no pull request" because neither has been handed over.

- **Each worktree can carry a note — why this space exists.** Seeded from the
  name you typed when creating it and editable from the row's menu, shown in the
  hover card. The branch only keeps a slug of that name (folded, truncated); the
  note keeps the sentence, which is what answers "what was this again?" three
  weeks later. It is dropped when the worktree is removed.

- **Starting work in a new worktree begins with the task, not the branch name.**
  The project's "+" dialog now asks *what should happen here* first and derives
  the branch name from it as you type (`taskBranchName` — deterministic, no
  round trip, trimmed to a whole word so a sentence doesn't end mid-syllable).
  Branch, base, location and the new/existing toggle fold into a collapsed
  **Advanced** section, marked with a dot when you set something inside, so the
  dialog asks the two questions it is actually about — where, and what to open —
  and the name stays editable one click away rather than being a chore you owe
  before you can describe the work.

- **uxnan can now tell that a workspace is *finished*, not just idle.** A new
  read-only check (`branch_integrated`) asks git whether a branch already landed
  in the repo's default base — as real ancestry or as a squash — reusing the
  exact detection the removal runs before a safe delete, so whatever the sidebar
  calls finished is what the removal would agree to clean up. Combined with the
  pull request's own verdict and the working-tree status,
  `classifyCompletion` sorts a workspace into `active` / `inert` / `abandoned` /
  `done`. Only the last two are ever treated as closable: "nothing has moved in a
  while" describes every branch you mean to come back to on Monday, so it is
  allowed to dim a row and nothing more. The git call is paced with the existing
  status sweep and only spent on worktrees that already look quiet, and its
  answer is dropped whenever the branch's commits move.

- **The "Ready to close" lane can be emptied in one go.** Its header carries a
  hover-revealed *Close them all…*, which shows the split before doing anything:
  which workspaces go, which keep their branch, and — the half that matters —
  which are being **left alone and why**. A batch is stricter than the single
  dialog on purpose: there, uncommitted work is a warning you may override
  because you are looking at one worktree; here you are looking at a count, so
  anything with uncommitted changes, unpushed commits or a live agent is skipped
  and listed rather than swept up. The batch only ever does the provably safe
  part, and the toast reports what actually went.

- **"Remove worktree" now arrives already filled in for a finished space.** When
  the work landed, the dialog opens with *delete local branch* ticked and a line
  saying why, so closing a finished workspace is one button instead of three
  decisions. Defaults never destroy more than the obvious — a branch is only
  pre-ticked when its commits demonstrably landed, so the safe `git branch -d`
  accepts it — and everything that destroys *more* (forcing an unmerged branch
  delete, removing over uncommitted work) moved into a collapsed **Advanced**
  section: never a default, never hidden. Uncommitted changes, unpushed commits
  and a live agent are now stated as warnings rather than silently ignored, and
  they still don't block: wiping a dead end is sometimes the point.

- **A finished workspace now says so, and gathers in its own lane.** A worktree
  whose work landed shows a quiet chip on its row — `merged` when the pull
  request says so, `landed` when git itself confirms the branch is in the base —
  and `closed` when its PR was closed unmerged; the row also steps back so the
  work still in flight reads first. In the by-status view those rows leave the
  attention lanes for a **Ready to close** lane at the bottom: a merged worktree
  used to fall into "Idle", which is where you look for work to *resume*. The
  lane sits last on purpose — it is the only one asking for a decision rather
  than attention.

- **The left panel now says what it holds without being opened.** A collapsed
  project card carries a summary line — its worktree count and a strip of
  status-ringed agent avatars — so three working agents inside a closed project
  are visible from the outside. Only shown when there is real signal: a lone
  worktree with no agents keeps the card a single row.
- **An attention pill in the Projects header.** When an agent is waiting on you
  (`waiting`/`blocked`), the header shows the count; clicking it switches to the
  status view with the "Needs you" lane open. A permission prompt inside a
  collapsed project can no longer sit unseen.
- **A hover card on every worktree row**, replacing the path-only tooltip: full
  path, branch, working-tree state, the linked PR (number, checks colour, title)
  and every agent in that workspace with its state and last update. The detail
  lives one hover away instead of costing each row a third line.
- **Worktree rows show when they last moved** — the freshest agent report in the
  workspace, at the end of the second line.
- **Agent rows show the model the launch pinned**, read off the profile's own
  arguments (`modelFromArgs`). Absent when the profile pins none: uxnan cannot
  see a model the CLI chose on its own and does not claim one.

### Changed

- **New icon set: Hugeicons replaces lucide across the app.** All 191 glyphs the
  UI draws, at 535 call sites, now come from
  [`@hugeicons/core-free-icons`](https://www.npmjs.com/package/@hugeicons/core-free-icons)
  (MIT), imported one glyph per subpath so a screen still bundles only what it
  draws. Hugeicons strokes at 1.5 where lucide stroked at 2, which reads lighter
  at the 12-16px sizes this UI lives at. Glyphs are now *data* rather than
  components, rendered through a new `Icon` primitive
  (`components/ui/icon`) that builds the SVG declaratively — the upstream
  `@hugeicons/svelte` component was rejected because it paints inside `onMount`
  via `innerHTML` and never repaints when its `icon` prop changes, which the
  agent-state, view-mode and settings rows depend on. Built-in glyph *names*
  (`builtin:rocket`, chosen per project and branch and stored in your state) are
  unchanged: the same name simply draws the new glyph, so no saved icon is lost.
  Two names have no Hugeicons equivalent and now draw a substitute — `paw-print`
  (the pets section) and `snowflake` (a choosable branch glyph).

  The set also unlocks glyphs lucide could not provide: **GitHub now shows the
  GitHub mark** in the right panel's tab and in settings, where both had stood in
  with a pull-request glyph because lucide dropped its brand icons. History's
  graph toggle takes a commit-graph glyph instead of a branch, quick commands take
  a lightning bolt, resource settings a monitor with a pulse, and diagnostics a
  stethoscope.

- **Agent state is now a glyph, not a coloured dot.** `working` renders the new
  **Comet Trail** — a 3×3 dot matrix whose eight perimeter dots carry a bright
  head with a two-dot fading tail sweeping clockwise while the centre breathes —
  and the resting states each get their own small icon: a question bubble for
  `waiting`, a pause circle for `blocked`, a check for `done`. `idle` keeps the
  quiet grey dot on purpose: it is the most frequent state, so a glyph there
  would be constant noise. The animation is pure CSS (one keyframe plus per-dot
  negative delays, animating `opacity` only), so it runs on the compositor with
  zero JS timers and honours `prefers-reduced-motion`. `AgentStatusDot` is now
  `AgentStatusIndicator`; the collapsed avatar strip keeps its coloured ring,
  which stays legible at 16-20px where the matrix would not.
- **The sidebar remembers how you left it.** Project-card expansion and each
  workspace's agent list are persisted (`sidebarExpandedProjects`,
  `sidebarCollapsedAgentSpaces`) instead of living in component state — every
  launch used to reopen with all projects collapsed, so the panel looked empty
  even with a dozen worktrees and several agents running. A live search still
  force-expands matching cards without touching what is stored.
- **The worktree row's second line stopped repeating the first.** It showed the
  folder name, which is usually the branch name with the slashes swapped
  (`feat/login` → `feat-login`); it now prefers the linked PR's title, which says
  what the branch is *for*, and falls back to the folder name when it differs.
- The PR badge carries its **number** next to the icon — knowing there *is* a PR
  was never the useful half.
- An interrupted agent gets an amber marker on its preview line, and the agents
  under a worktree are tied to it by a hairline rail.
### Added — search inside files, and a tree that follows what you opened

The Files tab's search could only match file *names*. The magnifier still opens
exactly the same bar, with two sections underneath it that stay collapsed until
you want them ([`docs/file-tree.md`](docs/file-tree.md)):

- **Search in file contents** — a new backend walk (`fs_search_content`) that
  reads the files the name search only listed, as literal text (default), whole
  word, or a regular expression. Results are grouped by file with the line number
  and the matching line, the matched span marked; clicking one opens the file's
  Edit view **scrolled to that line**, briefly highlighted. Long lines are
  windowed around the match. Binary, oversized (> 2 MiB) and unreadable files are
  skipped; a file contributes at most 50 matches and a search 1000, and says so
  when it truncates. An unparsable regular expression is reported under the input
  rather than blanking the panel.
- **Filters** — include / exclude glob patterns that narrow **both** searches.
  `*.ts` matches a name anywhere, `src/lib/**` a path, and a bare `docs` covers
  everything inside that folder; exclude is applied after include, and a
  half-typed pattern narrows nothing instead of emptying the results.

Both walks share the existing gitignore-aware `ignore` walker and the Show hidden
files toggle, and the content walk is multi-threaded on the blocking pool.

Opening a hit no longer forces a choice between seeing the result list and seeing
where the file lives: **the tree now follows the file you're looking at.** Its
ancestors expand, its row scrolls into view and carries a quiet background mark,
all behind the still-open search — so closing search reveals a tree already
pointing at the file. The mark tracks the most recently viewed file tab that is
still open, so it moves between file tabs, survives a detour into a terminal,
falls back to the previous file when one is closed, and disappears with the last
one. The click selection stays the louder, separate mark it always was.

The file-tree toolbar buttons (search, collapse, refresh, close search) and the
new controls now carry `aria-label`s, so the panel is operable by name.

### Fixed

- **The "landed" chip appeared on worktrees that had never been touched.** A
  worktree created from `main` and left alone showed it as soon as `main` moved
  on, sitting next to genuinely merged branches. Ancestry cannot tell "has
  landed" from "has not started" — a branch that contributed nothing has all of
  its commits trivially reachable from the base, so `--is-ancestor` says yes.
  The previous guard compared the two tips, which only covers the window before
  the base moves.

  `branch_has_diverged` now asks the branch's **reflog** where it was created and
  reports it unfinished when it never moved from there. That is the only thing
  that can decide it: two branches can be the same commit — create one from
  another's tip and touch neither — while one landed real work and the other
  never began, so no walk of the commit graph can separate them. Without a
  reflog (expired, disabled, a fresh clone) it falls back to the shape of the
  history: a tip sitting on the base's own first-parent chain is an older point
  of that line, not a contribution to it. When git says nothing, the answer is
  "unfinished" — under-reporting costs a manual close, over-reporting offers to
  delete work that never happened.

- **A Grok sub-agent no longer marks its parent "Done" while it is still
  working.** Grok runs a child in a session of its own, and the child's events
  come up under the parent's terminal: its `session_end` mapped to `done` on the
  parent, and no done-gate could help because the child had already finished. Any
  event carrying a known child's session id is now attributed to that child's row
  and kept off the parent. The same bug had two more faces: the child's
  `user_prompt_submit` overwrote the parent's conversation title, and the child's
  session id landed where the tab's **resume** id belongs — so a restored tab
  would have come back on the sub-agent's conversation rather than yours. Claude
  and Codex were never affected: their children's events carry the parent's
  session id.

- **Grok's sub-agent answer reaches the roster.** Grok's payload is camelCase
  throughout, so its `lastAssistantMessage` was dropped and the child's row kept
  showing the task it had been given instead of what it replied.

- **Cursor's reports were being thrown away on Windows.** Its hook payload is
  prefixed with a UTF-8 **byte-order mark**, which `serde_json` refuses — and the
  body is parsed leniently, so the failure degraded to "no body", which for a raw
  provider event means no event name and a silently dropped report. Cursor's cards
  therefore never moved off the coarse working/idle fallback. The BOM is now
  stripped before parsing, for any agent that sends one. Found by running the real
  CLI end to end.

- **A second uxnan window stole the first one's hook reports.** Every window runs
  its own hook server on its own port with its own token, and each terminal is
  given its window's coordinates — but the reporters preferred the *endpoint
  file*, which lives at one shared path and is rewritten by whichever window
  started last. So opening a second window silently redirected every agent in the
  first one to it: cards stopped moving there, and a finished turn never showed
  its check. Measured by running the real reporter with one window's environment
  and the other's endpoint file — the report landed in the wrong window every
  time.

  The environment now wins, and the endpoint file is tried only when the
  environment's server does not answer — which is exactly the case it was added
  for (a terminal that outlived an app restart). Both paths are verified for
  every reporter uxnan ships: shell, Node relay and in-process plugin.

  Two windows also fought over the browser MCP config: closing one deleted the
  entry the other was still using. Cleanup now removes an entry only while it
  still names the window's own endpoint.

- **Codex claimed to be working from the second its TUI opened.** Opening a
  session emits `SessionStart` — measured against the running CLI, exactly
  `{"source":"startup"}` and then nothing until the first prompt — and the ADE
  read it as work. Since the next event only arrives when you finally type,
  nothing could move it: the tab pulsed green for as long as it sat unused. Grok
  had the same mapping. A session-start event is now treated as what it is, a
  **boundary**: the tab's cached turn is dropped (a new session owns it, so the
  previous prompt, tool, reply and children describe nothing) while the session
  identity it carries is kept for resume, and the tab reads as a neutral idle
  until the agent really does something. A `SessionStart` fired mid-turn by a
  compaction is excluded, so a live turn is never wiped.

- **Zero showed a completed turn the moment you opened it.** It reports no hook,
  so its state is read from its on-disk session — and it keeps every past
  conversation of a folder, so the newest one for that worktree is normally the
  last turn you finished there. Its `message` was read as `done` regardless of
  age, putting a completion check on a session that had not been asked anything.
  Now a session file that has gone quiet claims **nothing** (not `done`, not
  `waiting` — none of it is true any more), and a session older than the tab that
  is showing it is not taken as that tab's at all.

- **Zero's card is no longer the one that says least.** Every other agent shows
  what it just replied, because its hook reports it; Zero reported nothing, so
  its second line could only ever be a status label. Its own event log holds the
  answer, so the card now shows it — read from the tail of the log, not the whole
  file, since it grows for the length of the conversation.

- **Clicking into Zero's terminal made it look busy.** Its worktree dot came from
  output activity alone, so a TUI redraw read as work while the agent row right
  below it — which does read the session — said otherwise. Zero's session now
  drives both, the same way a hook does for every other agent.

- **Clicking inside a terminal made its agent look busy.** A TUI with mouse
  tracking answers a click by redrawing, and any byte of output counted as work
  — three seconds of "working" for having touched the terminal. Output now has
  to still be arriving a beat after it started, which a streaming agent does and
  a one-off redraw does not. Terminal-title inference lost its two loosest cues
  for the same reason: an ellipsis or a check glyph now only counts at the end of
  the title, not inside the truncated path every terminal writes.

- **Codex had a mapping for an event it never sends, and none for the one it
  does.** It has no `Notification` hook at all (verified against the running
  CLI); its permission prompt is `PermissionRequest`. A notification is also no
  longer read as "waiting on you" unless it says which kind it is — Grok emits
  routine ones (a tool-permission notice fired even when permissions are
  bypassed, an idle nudge once the turn ends), and taking them all at face value
  is what parked finished sessions in the **Needs you** lane. Its payload keys
  are camelCase, which the previous snake_case-only read never found.

- **A sub-agent could flip its parent's state on two of the new agents.** Cursor
  and Copilot dispatch `subagentStart` / `subagentStop` in camelCase, and
  matching only PascalCase would have routed a child's lifecycle into the
  parent's own status — marking the parent `working` whenever it spawned one and
  `done` before it had finished.

- **A brand-new worktree was immediately marked as finished.** Creating one and
  closing its terminal showed the `landed` chip right away: a fresh branch shares
  its base's tip and contributes nothing, so plain ancestry reports every commit
  on it as already in the base — "has landed" and "has not started" looked
  identical. `branch_integrated` now answers `false` while the branch still
  points at its base, which also stops the batch close from offering to delete a
  workspace that was just set up. Trade-off: a fast-forward merge shares the tip
  too and is now reported as not-finished — under-reporting costs a manual close,
  over-reporting offers to delete work that never happened.

- **A collapsed project card's summary hung outside its own selection.** The
  worktree count and the agent avatars were rendered as a sibling of the card
  header, so the selection fill and ring wrapped only the header and the summary
  read as if it belonged to the next item — crowding the project title. Header
  and summary now share one surface, the way a worktree row already shares one
  with its agents, and the line reserves its height instead of clawing back the
  header's padding (the status ring is drawn *outside* the avatar, so that line
  is taller than its text).
- **A forced branch delete that git refused was reported as success.** Removing a
  worktree with "delete local branch" + "force" ticked ran `git branch -D`, and
  when git said no — it refuses while the branch is still checked out anywhere,
  which is exactly what a half-removed worktree leaves behind on Windows — every
  outcome flag stayed `false`. The success toast is composed from those flags, so
  the app announced "Worktree removed" while the branch was still there.
  `RemoveOutcome` now carries `localBranchError` (mirroring the remote side,
  which always had one) and the reason is surfaced as a warning toast. The same
  gap mislabelled a confirmed squash-merge whose delete failed as "unmerged".
- **Codex's mark disappeared on dark themes.** Its SVG draws with
  `currentColor`, which an `<img>` resolves to black. Bundled marks that are a
  single dark colour now set `mono: true` in the catalog and `AgentLogo` inverts
  them on dark themes only — favicons and custom logos are never touched.
- **Pi had no logo source at all**: no `favicon` domain and, since its bundled
  SVG was dropped, nothing to fall back to but the generic glyph. It now
  resolves through `pi.dev`.
- **Zero and OpenClaude pointed at `gitlawb.com`**, the personal site, which
  serves neither product's mark. They now use `zero.gitlawb.com` and
  `openclaude.gitlawb.com`.

### Changed

- Agent marks are favicon-first by design: only `claudecode`, `codex`,
  `openclaude` and `zero` ship as assets under `static/agents/`; every other
  catalog entry resolves through its `favicon` domain, which is what lets a CLI
  we have never heard of show a real logo the moment someone registers it. The
  `FOR-HUMAN` request for more bundled SVGs is withdrawn.

### Fixed — dialogs open in front of the integrated browser

With the browser panel open, adding a project (or any other dialog, menu or
popover that reached the panel) opened **behind** the page and could not be
clicked. The page is not DOM: it is a real child `WebviewWindow` docked over the
panel, and an owned native window always paints above its owner's web content, so
no `z-index` could ever put a dialog in front of it. The window has to hide
instead — until now only the Settings overlay did that.

- Floating layers now register themselves in a small module
  (`$lib/overlayLayer`) from the shared `ui/` primitives — dialog scrim, dropdown
  and context menus (including submenus), popovers and selects — so the browser
  steps aside for **every** dialog in the app, including ones added later, and no
  feature component has to know the browser exists.
- The test is **overlap**, not "something is open": a menu in the left sidebar no
  longer has any effect on a preview on the far right. Tooltips are deliberately
  excluded — the browser toolbar's own tooltips open over the page, so honouring
  them would blank the preview on every hover.
- **Automations** joins Settings as a full-screen view that hides the page. It
  covers the panels exactly like Settings, so the browser used to paint straight
  over it.

### Fixed — quitting an agent's TUI no longer takes the terminal tab with it

Typing `/exit` in OpenCode's TUI closed the tab it was running in, losing the
scrollback, the conversation's resume point and the pane's place in the layout.
Verified against a real PTY (the same `portable-pty` the ADE uses): quitting the
TUI takes the **parent shell** down with it on Windows, intermittently — 5 of 13
runs — and it happens with `cmd.exe` as well as `pwsh`, and whether the launch
goes through `opencode` or `opencode.cmd`. So it is the console teardown, not the
`.ps1` shim, and uxnan cannot prevent it — but it should not amplify it into a
destroyed tab.

- `pty:exit` no longer means "close this pane" for a tab that hosted an agent. It
  now marks the tab **exited** and keeps everything: the pane, its scrollback and
  its agent session. A plain terminal still closes on exit — `exit` at a shell
  prompt *is* a request to close the pane.
- The exited pane shows an inline notice with **Restart** and **Close**. Restart
  respawns the shell **in place**, under the same xterm, so the output the agent
  produced is still there above the new prompt; a resumable agent session gets
  its resume command **pre-typed, never auto-run**.
- This also gives the long-dead `exited` tab state (a strikethrough title and the
  agent-row badge) something to display — nothing could set it before, because
  the tab was destroyed first.

### Fixed — terminal text that came out the colour of its own background

Both base themes had places where output simply wasn't there: a value printed in
ANSI black landed on the near-black dark background, and the greys and bright
whites a CLI uses for secondary text washed out on the light one. Two causes, one
of them ours and one that never can be:

- **The terminal's defaults followed the app theme's base instead of the terminal
  background it was actually drawing on.** Pick a dark terminal preset while the
  app is on a light theme (or the reverse) and every field that preset left unset
  — text colour, cursor, the whole ANSI palette — was inherited from the *opposite*
  base, so unset fields resolved to the colour of the background sitting under
  them. `resolveTerminal` now reads the resolved background's luminance and takes
  its defaults from that; the app theme's base only decides the background when
  nothing overrides it, and breaks the tie for a background it can't parse
  (`oklch(...)`, a CSS variable). The Settings preview and the live terminal agree
  again — the preview was already grouping by the preset's own base tag.
- **A contrast floor for everything uxnan doesn't own.** No palette can fix a TUI
  that paints 24-bit grey on grey, so xterm's `minimumContrastRatio` now lifts any
  glyph that lands too close to its cell background: the full WCAG-AA **4.5** on a
  light background, where bright-white and bright-yellow output is otherwise
  unreadable, and the large-text **3.0** on a dark one, which rescues
  near-background text — ANSI black on `#0b0b0c` sat at 1.07:1 — without washing
  out the saturated colours a dark palette is built on. It is re-applied only when
  the value actually changes, since writing it drops xterm's contrast cache.

### Added — bold terminal text, without changing the font

**Settings → Appearance → Terminal → Bold text.** A switch that raises the weight
of terminal output while leaving the chosen family, size, line-height and spacing
exactly as they are — it writes the same `fontWeight` override the terminal-theme
editor exposes numerically, so it composes with presets instead of fighting them.
The switch shows the *effective* weight, so it also reflects a preset that already
sets one.

Text a program marks bold now stays heavier than the body weight: uxnan derives
xterm's `fontWeightBold` two steps above the regular weight (capped at 900) rather
than leaving it pinned at 700, which would have flattened every emphasis in a
CLI's output the moment the terminal itself went bold. Weights are normalised on
the way in, so `"normal"`, `"bold"`, `"600"` and `600` all mean the same thing to
a saved theme or a hand-written JSON import.

## [0.0.28] - 2026-08-05

### Fixed — every agent gets a conversation name, and Grok's status unsticks

Shipped in 0.0.27, naming worked on **two of seven** agents. Both causes were
found by reading real data rather than reasoning about it.

- **The trigger read the user's prompt out of the hook payload.** Checked
  against a real run of all seven agents, only `claude` ever carries a prompt or
  a reply there — `codex`, `opencode` and `pi` reported empty strings — so the
  naming path returned early for everyone else. It now names from the session's
  **terminal buffer** (`readInstanceText`), the one source every agent has, and
  asks the CLI to title a transcript excerpt. The clip keeps the **tail**: a
  terminal opens with a banner and the conversation is at the bottom.
- **The hook kind and the CLI id are different vocabularies.** The hook reports
  `antigravity` while the runnable CLI is `agy`, so `agentcli::resolve` failed
  and every Antigravity title silently did nothing.
- **Zero emits no hook at all**, so it never reached the trigger, and its card
  kept snapping back to `"ACP session"` — a placeholder **Zero writes itself**
  (`internal/acp/agent.go`), not something read wrong. It is now named from its
  own poll.
- **Grok's status hung on "working".** uxnan writes PascalCase keys into Grok's
  hooks file (Grok accepts them as aliases) but Grok **dispatches in
  snake_case** — its `HookEventName` carries
  `#[serde(rename_all = "snake_case")]`, so the payload says `stop`, not `Stop`.
  `normalize_event` matched only PascalCase, so every Grok report fell through
  to `None` and was discarded, leaving nothing able to move the card. Both
  spellings are accepted now.

Verified against the real CLI on the actual delivery path (`run_headless` pipes
the prompt to **stdin** for claude/codex/opencode/pi): a transcript full of
banner, box-drawing and spinner frames produced *"Introducción al proyecto
Uxnan"*.

**On speed** (measured, since it looked slow): CLI startup is **143 ms** and not
the bottleneck; the floor for any model round-trip is **~3.3 s**; a full
transcript titles in **7.5–9.1 s**. Clipping the transcript does **not** help —
1800 / 900 / 500 chars all landed in the same range — and a shorter clip makes
the title *worse* (at 500 chars it lost the subject entirely). The time is the
model's, so the input stays at the size that titles best.

### Fixed — Antigravity reaches `done`, so it gets a name too

Its card and tab kept the product name while every other agent got titled. The
cause is not the title path: **Antigravity's hook payload names no event**.
Measured against the real CLI, its bodies carry `invocationNum` / `fullyIdle` /
`terminationReason` and no event field at all, while the reporter passed only
the agent kind — so every report arrived unidentifiable and was discarded, the
session never reached `done`, and naming never fired.

Registration is already per event, so the event name now travels as the
reporter's second argument and arrives as `X-Uxnan-Event`, which the server
prefers over anything it can dig out of the body.

### Added — Antigravity's card shows its reply, not just a status

The second line can only show what an agent actually reports, and measured
across a real run of every wired agent **only Claude fills the hook's
`summary`** (claude 15 of 34 reports; codex, opencode, pi, grok, antigravity:
zero). Antigravity, though, hands us a `transcriptPath` in its payload, so its
reply is available as data rather than as scraped terminal text.

The existing Claude transcript reader now serves both: it learned Antigravity's
flat record shape (`{"source":"MODEL","type":"PLANNER_RESPONSE","content":…}`
instead of Claude's `{message:{role,content}}`) and its transcript root, keeping
the same path gate — a request-supplied path is dereferenced only inside that
agent's own home, never anywhere else. An agent with no known transcript root
dereferences nothing and keeps showing its status, which stays the honest
fallback for any CLI that reports neither.

### Added — Grok's card shows its reply too, and naming survives a blip

Grok hands us a `transcriptPath` in its payload just like Antigravity, so its
reply is available as data. Its transcript is **ACP-shaped and streamed in
chunks**, so the reply is reassembled rather than read off the last line (which
would show the tail of a sentence), a new user chunk starts a new turn, and
`agent_thought_chunk` — the model thinking out loud — is never mistaken for the
answer. Verified against a real `~/.grok/sessions/**/updates.jsonl`.

**Naming now gets a second chance.** It used to be one attempt per session ever:
right about quota, wrong about transient failures, since a CLI that was busy or
cold cost that session its name *permanently*. Two attempts is the cheapest
number that survives a blip, and a named session still never re-names.

**And it says why it failed.** Naming is silent by design — the card just keeps
its old label — so a session that never got named left no evidence at all. Every
outcome is now logged under `[convtitle]`, with the tail of the CLI's own output
on failure.

Desktop suites **772 frontend / 501 Rust**.


## [0.0.27] - 2026-08-04

### Added — agent sessions get a real name, on the card and on the tab

The left-panel card and the tab strip labelled a session with the user's
**latest prompt**, so two sessions opened with the same phrase were
indistinguishable — and the label moved every time the user said something new.
No agent CLI helps here: they all leave titling to their own client (Codex
Desktop, the OpenCode TUI, Claude's picker), so uxnan names its own.

- New `convtitle` module + `generate_conversation_title` command. It reuses the
  AI-commit one-shot runner (`agentrun::run_headless`) — no provider API, no
  keys — on the agent's **cheapest** model (Claude → `haiku`), because naming is
  not work for the model the user is actually paying attention to. Read-only:
  the run is never given autonomy over the workspace.
- Generated once per session, when its first turn reports `done` and there is
  finally an answer to summarize. **Never retried**: a failure (no credit, CLI
  missing, timeout) leaves the session with the label it had rather than
  spending real quota in a loop.
- The card's two lines and the status dots are untouched — only what feeds the
  first line changed. `AgentView.title` now prefers the generated name and keeps
  its existing prompt → session-title → agent-name fallback chain.
- `tabDisplayTitle` puts the same name on the tab, **below** `customTitle`:
  renaming a tab by hand is a decision, and nothing generated overrules it.

- The per-agent title model is checked against each CLI's **real** model list,
  not assumed. That caught a live bug before it shipped: `agy` was mapped to
  `gemini-2.0-flash`, which Antigravity does not offer (`agy models` lists
  `gemini-3.6-flash-*`), so every Antigravity title would have failed silently.
  It is now `gemini-3.6-flash-low`; Codex uses `gpt-5.4-mini`, confirmed against
  the account's own `model/list`.

Tests: 7 Rust (prompt shape, the model table, and reducing a CLI's decorated
output to a bare title) + 6 frontend (named once, failure keeps the old label,
nothing without the pieces it needs). Desktop suites **770 frontend / 495 Rust**.


### Fixed — a background refresh no longer takes anything away

- **The right-panel GitHub tab no longer discards a half-written pull request.**
  The panel gated its entire body on "a context read is in flight", a flag the
  poll raises on every tick (45 s by default), so each tick replaced the panel
  with a *Loading…* placeholder and rebuilt it from scratch — taking an open
  **Create PR** form, and everything typed into it, with it. The placeholder now
  appears only when there is genuinely nothing to show yet for the active
  worktree (a first read, or "not a GitHub repository"); a background refresh
  updates the content in place and never unmounts it.
- **A transient `gh`/git failure no longer blanks the panel either.**
  `github_repo_context` answers `Option<RepoContext>`, so a git lock, a slow
  process spawn or a dropped network was indistinguishable from "this stopped
  being a GitHub repo" — and a single one flipped the panel to *not a GitHub
  repository*, tearing down whatever was on screen. A `null` over a context we
  already hold is now treated as a miss and has to repeat before it is believed;
  a worktree that never had a context still answers immediately, so a genuinely
  non-GitHub folder says so on arrival.
- **An unsubmitted "Create PR" form is now kept, in both places it exists** (the
  right-panel tab and the GitHub section). Title, description, base, head and the
  draft switch live in the store keyed by the form's owner, so switching
  right-panel tabs, closing the panel, opening a PR's detail, or stepping to
  another worktree and coming back all return the form exactly as it was — each
  worktree keeping its own. A draft is dropped on exactly two events: the PR is
  created, or the user presses **Cancel**. Re-reading the branch list no longer
  overwrites a base or head the user already picked.

### Fixed — sidebar indicators fill in at launch instead of trickling

- **A freshly-opened app no longer shows a sidebar with missing PR badges for
  minutes.** `setInterval` fires *after* its interval, so everything the GitHub
  poll owns — the rate-limit gauge, the unread-notifications count, and every
  non-active worktree's PR badge — stayed empty for a full poll interval and then
  filled two badges at a time (with several worktrees, minutes before the last
  one appeared). A bounded one-shot pass now fills what is empty as soon as
  polling arms or sign-in resolves, in batches no wider than a normal tick, capped
  by the resource profile. Manual-only polling (interval `0`) opts out of it, like
  every other automatic read.
- **The badge poll now prioritises missing information over stale information.**
  A worktree showing no badge at all is read before one whose badge is merely
  old, and a worktree whose git status just changed but didn't fit the tick's
  budget is carried to the next tick instead of being dropped (the projects store
  hands each change over exactly once, so nothing re-announced it).

### Changed — E2E is a local layer, and the nightly that never passed is retired

- **`e2e-desktop.yml` no longer runs on a schedule.** It never passed on a
  GitHub-hosted runner — every run, all 9 specs dying in `session not created:
  DevToolsActivePort file doesn't exist` before any assertion — and a permanently
  red nightly only teaches people to ignore CI mail. The workflow stays,
  dispatch-only, so the next attempt costs a dispatch rather than a rebuild.
  Measured cause: on the runner the browser process comes up with **no
  `--remote-debugging-port`**, so nothing is ever listening;
  `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` is dropped there and honoured locally,
  while the env-var channel itself works (the webview does take msedgedriver's
  `--user-data-dir`). Ruled out with evidence: the driver pairing, the app and
  its graphics environment, the runtime version (the runner was forced to the
  same 151.0.4129.59 the suite passes on) and `webviewOptions.userDataFolder`.
  The docs that claimed a nightly or runner smoke — `docs/testing.md`,
  `docs/platform-support.md`, `architecture/04-technical-reference.md`,
  `verify-desktop.yml` — now say what actually happens; the two remaining leads
  are in `FOR-DEV.md`.

### Fixed — the nightly E2E failure can finally be read

- **The E2E workflow uploaded no evidence at all.** Its artifact step pointed at
  `tests/e2e/.artifacts/`, and `upload-artifact` skips dot-paths unless
  `include-hidden-files` is set — so all four failed nightlies logged "No files
  were found" and threw away the driver log they existed to preserve. The
  screenshots, page sources, driver logs and the report below now leave the
  runner.
- **`npm run test:e2e:diagnose` explains a session that never starts.** Every
  scheduled run so far died in `session not created: DevToolsActivePort file
  doesn't exist` — the WebDriver attach, not the app, which the resource
  benchmarks prove launches on that same runner with a full WebView2 process
  tree. The new `tests/e2e/diagnose-session.mjs` measures the two things that
  failure leaves open: whether the app exposes a remote-debugging endpoint at
  all, and whether `msedgedriver` accepts a session when the capabilities carry
  the webview's real `userDataFolder` (verbose driver logs included). It runs
  after the suite on CI, cannot fail the job, and refuses to run beside another
  uxnan — arming its name-based reaper only once that guard has passed, so it
  can never take down an app you had open.
- **The E2E workflow now updates the runner's WebView2 Runtime before testing.**
  Run side by side, the diagnosis put the failure in one place: the app launches
  and creates its webview on the runner, but never opens the remote-debugging
  port — where the same binary and the same experiment answer in 611 ms on
  WebView2 151. The image ships 150.0.4078.105, so the Evergreen bootstrapper
  installs the current runtime and `setup-driver.mjs` re-reads the registry
  afterwards, keeping the driver matched with nothing pinned. The step cannot
  fail the job: a failed update leaves the image's runtime and the run still
  reports what it found — as the first attempt did, returning in 0.7 s without
  moving the version, so the step now also reports the `edgeupdate` service and
  policy state it depends on.
- **The diagnosis now samples the app's process tree while the attach is in
  flight**, which is what separates three failures that look identical from
  outside: no webview process at all (the automation switches prevent it), a
  webview whose command line never received `--remote-debugging-port` (the
  runtime dropped it), or one that was asked for the port and refused to listen.
  Each points at a different fix.

## [0.0.26] - 2026-08-03

### Added — the app now records its own failures

- **A rolling app log** under `<app data>/logs/` (2 MiB per file, 3 rotations
  kept). Startup — with version, OS and architecture — clean shutdown, Rust
  panics and uncaught frontend errors all land on **one timeline**, so a
  backend fault and a webview fault are comparable side by side. See
  [`docs/diagnostics.md`](docs/diagnostics.md).
- **A Rust panic hook**, so a panic is written to that log before the process
  dies. It chains to the previously installed hook rather than replacing it.
- **Uncaught frontend errors and unhandled promise rejections are captured**
  and forwarded to the same log. This is the failure mode that produced no
  evidence at all before: a render error blanks the window while the process
  stays healthy, so the OS records no crash and WebView2 writes no minidump.
  The reporter is passive — it never prevents, defaults or swallows anything the
  page does — and a failure to report is swallowed rather than becoming a second
  failure.
- **An unclean-shutdown marker.** `logs/session.active` exists while a session
  runs and is removed on the clean exit path, so the next launch can tell that
  the previous session was force-closed, killed or crashed — and says so in the
  log. That same signal explains a missing terminal scrollback, which is only
  persisted on the clean path.
- New commands `diagnostics_log` and `diagnostics_report` (the latter returns
  the log path and whether the previous session ended uncleanly).
- **The user is told when the previous session ended unexpectedly**, once per
  launch, as a dismissible card in the toast area with a **Show log file**
  action — and the same information lives permanently in **Settings → App →
  Diagnostics** (last-session state, the log's path, reveal action). Nothing
  appears after a normal shutdown. The notice explains the consequence the user
  is about to notice anyway: terminal scrollback is only persisted on the clean
  exit path, so those terminals come back empty.

No telemetry: nothing leaves the machine, and no token, prompt, terminal output
or file content is written. Messages arriving from the webview are treated as
untrusted input — bounded, stripped of control characters, and with newlines
replaced so a thrown value cannot forge additional log lines.

## [0.0.25] - 2026-08-02

### Added — richer, safer file previews

- **The unified file tab now previews PDF documents** in the operating system's
  native webview. Local PDFs travel through the same bounded backend path as
  images (`fs_read_data_url`, 25 MiB maximum, extension or magic-byte validation)
  and render from a `data:` URL; the CSP permits only `data:` objects and keeps
  frames disabled. A clear fallback remains when a platform webview has no PDF
  renderer.
- **README-style Markdown renders as README-style Markdown.** A typed safe-HTML
  parser now supports the small presentational subset common in repository
  READMEs — centered paragraphs, links, images/badges, emphasis, headings, code
  and keyboard tags — while dropping scripts, event handlers, inline styles,
  embedded documents and unsafe URLs. Rendering remains ordinary Svelte markup;
  no `{@html}` injection surface was introduced.
- **Markdown navigation and code presentation are complete:** GitHub-style
  heading anchors, in-document links, sibling-file links that open the existing
  file tab, relative/local images, remote badges fetched through the bounded
  image command, and language-aware fenced-code highlighting using the Lezer
  parsers already shipped with the editor. Explicit README image dimensions are
  preserved instead of being overridden by app CSS; local URL-encoded GIF paths
  with `?raw=true` work, and raw-HTML images separated by blank lines inside
  README tables are preserved instead of being dropped as inline HTML. Relative
  assets resolve from native Windows, macOS/Linux, and UNC document paths; remote
  animated GIFs use the preview's 25 MiB cap rather than the icon fetcher's 5 MiB
  cap. The preview owns the full panel scroller and uses the same native overflow
  treatment as the CodeMirror Edit and Changes views, with the scrollbar at the
  right edge.
- Preview capability is centralized in `filePreview.ts`: raster images and SVG
  open in Preview, Markdown keeps source-first Edit + Preview, PDFs open in
  Preview, and SVG remains editable source as well as a visual preview. See
  `docs/file-viewer.md`.

### Fixed — provider usage refresh and Codex reset reporting

- **A Codex window at 1% used no longer appears as 100% used.** Codex's
  `used_percent` is already expressed in percentage points; the reader no longer
  treats values at or below 1 as fractions. Regression coverage includes both
  `1` and `0.5` percentage points.
- Provider polling now starts when the app starts, refreshes missing/stale data
  when the window regains focus, and schedules one timer per activated provider
  so its refresh override is actually honored. Manual mode (`0`) still performs
  the initial read and explicit refreshes but creates no repeating timer.

### Added — the first supervised live GitHub run: every write verb proven against the real service

- **7/7 live tests green (2026-08-01)** against the disposable sandbox
  `luisgamas/uxnan-gh-sandbox`, created / exercised / cleaned by the harness
  with every mutation verified by a remote re-read: the read chain, the full
  issue lifecycle, PR create → comment → review-comment → self-approval
  refused → squash-merge with `--match-head-commit` → re-read `MERGED`, the
  draft and stale-head refusals, ruleset block → `--admin` bypass, and Actions
  dispatch / cancel / log. The run record and its findings:
  `docs/github-validation.md` → *Supervised runs*.
- **Two modeled refusal texts were wrong — now the live bytes.** GitHub really
  answers `Pull Request is not mergeable` for a stale head (not the modeled
  `Head branch was modified…`) and `Pull Request is still a draft` for a draft;
  `tests/fixtures/github/mutation-outcomes.json` carries the captured bytes as
  `source-exact` (plus the real `--admin` hint line on the policy block) and
  the offline suite asserts them.
- **Finding: `--admin` cannot bypass a ruleset that grants no bypass actor** —
  gh fails with `Repository rule violations found`. Production's ruleset
  grants the Repository-admin role an `always` bypass (why admin merges work
  there); the sandbox harness ruleset now mirrors that, and the failure text
  is a real outcome the app can meet on foreign repos.
- The opt-in GitHub E2E journey (`github-fake.e2e.mjs`) passed its **first
  run** the same session, over the shipped binary with `gh` answered by the
  captured real payloads.

### Added — the measured evidence the resource features promised

- **R12 (the monitor's own overhead) captured** — 5 repetitions × 3 variants,
  release build, app closed: parked sits within ~1 MB of off (the zero-cost
  promise held) and the opt-in sweep adds ~1.4 MB. The provisional budget is
  replaced by measured ceilings, keyed per variant (`R12-off/parked/sweep`) so
  the comparator actually finds them.
- **The per-preset efficiency matrix measured and its acceptance bar met**
  (`docs/resource-mode.md` → *Efficiency matrix*): Efficient drops idle CPU
  P95 from 12.4 % to 7.7 % and a sleeping workspace from 7.9 % to 4.8 % at
  identical memory; Balanced sits on the approved baseline; Performance pays
  its documented CPU price for fresher git state.
- **R10's first real 2 h soak**: own-RSS slope **1.62 MB/h**, handles P95
  4022, CPU P95 6.6 %, zero orphans — no evidence of long-run growth; a
  measured `R10` budget entry now exists.
- The full E2E suite re-ran green over the current binary in the same session.
  Still assisted: R07 (browser) and R08 (GitHub) — automating them over the
  E2E driver is the recorded follow-up.

### Added — the GitHub integration validated against real data

- **Captured real `gh` responses as parser contracts.** Every GitHub parser now
  also runs against **frozen captures of what GitHub actually sent** — PR
  list/detail/timeline/diff, the ruleset really guarding `main`, repo merge
  settings, auth status (structured + prose), labels, runs (including a live
  in-progress run's `"conclusion": ""`), rate limit — sanitized (emails, node
  ids) and recorded with per-file provenance under `tests/fixtures/github/`.
  Rust contract tests in `src-tauri/src/github/fixture_tests.rs`; frontend ones
  in `markdown.test.ts` / `diffParse.test.ts`; the read-only capture tool is
  `scripts/github/capture-fixtures.mjs` (it can never mutate: a read-allowlist
  refuses any other invocation).
- **A command → outcome inventory** (`tests/github-command-inventory.json`):
  every `gh` invocation the backend can run — read vs mutation, the
  confirmation in front of it, scopes, parser, UI consumer, and its validation
  evidence — checked against the source by
  `tests/github-command-inventory.test.mjs` so it cannot drift.
- **CLI-contract integration tests** (`src-tauri/tests/github_cli.rs`): the
  production gh layer driven through **real child processes** against a
  scripted `gh` answering with faithfully-modeled shapes
  (`tests/fixtures/github/mutation-outcomes.json`, each case citing its gh
  source or marked for live re-capture): every merge refusal surfaces gh's own
  sentence, signed-out / offline / rate-limited / truncated-JSON / old-gh
  degrade with actionable messages, and the non-interactive env really reaches
  the child.
- **A supervised live suite + sandbox harness** for the write side (mutations
  require maintainer supervision, so nothing here runs unattended):
  `src-tauri/tests/github_live.rs` (all `#[ignore]`; armed only by
  `UXNAN_GH_SANDBOX` naming the one allowlisted sandbox repo — anything else,
  the production repo above all, is refused by name, and the guard's refusals
  are themselves tested in the required suite) exercises PR/issue/merge/Actions
  lifecycles **verifying every remote outcome by re-reading**; the harness
  (`scripts/github/sandbox.mjs`) builds/protects/cleans the sandbox with
  **dry-run as the default**, an `--execute` flag, a marker-topic double-check
  before any mutation, and a failure artifact that blocks further execution
  until a human cleans up. Procedure: `docs/github-sandbox-runbook.md`; per-area
  status: `docs/github-validation.md`.
- **An opt-in GitHub E2E journey** (`tests/e2e/specs/github-fake.e2e.mjs`,
  enabled by `UXNAN_E2E_FAKE_GH=1`): the shipped app with `gh` routed to the
  fixture (answering with the captured real payloads), asserting the
  status/PR-list/rate-limit/issues chains over real IPC; self-skips otherwise.
  The fake `gh` also learned scripted outcomes (`$outcome`: stdout/stderr/exit)
  so tests can stage real refusal shapes.

### Fixed

- **Bare URLs in Markdown were silently deleted.** A GFM bare autolink
  ("see https://…") arrives from the parser as a naked `URL` node; the renderer
  dropped it, so a bot comment's "Failure details: <link>" lost its link
  entirely. Found by the captured real bot comment the moment it became a
  fixture; bare URLs now render as links (`src/lib/markdown.ts`).
- **A `gh` installed as a `.cmd`/`.bat` shim never worked.** The install probe
  resolves `PATHEXT`, but spawning searched for `gh.exe` only — so a
  shim-installed gh showed as installed while every call failed "program not
  found". The runner now resolves the concrete executable the same way the
  probe does (`resolve_gh_program`), proven by an integration test that fails
  without the fix.

### Changed

- **`gh auth status` is read structurally first** (`--json hosts`, gh ≥ 2.63,
  picking the active account and never misreading a multi-account host), with
  the prose-banner parser kept as the compatibility fallback for older gh —
  per the project rule of never interpreting human text where gh offers JSON.
  The whole fallback chain is exercised end to end in `github_cli.rs`.
- **Every `gh` invocation now logs one sanitized line** (monotonic request id,
  argv with user-authored values redacted and token shapes scrubbed, exit code,
  duration; on failure the first stderr line) through a single spawn
  choke-point — never the token, never stdout, never a body.
### Added — a platform support matrix: honest per-platform states, evidence-gated releases

- **A machine-readable platform matrix** (`tests/platform-support.json`): every
  platform×feature pair records one of six escalating levels — `code-only`,
  `builds`, `smoke`, `validated`, `signed`, `release-ready` — with the evidence
  that demonstrates it (date, commit, hardware, tester). "Supported" is never
  said without a level, and a green CI build is never promoted to `smoke`: a
  build proves the artifact compiles, not that anyone ran it. Current announced
  states: **Windows 11 x64 `smoke`** (E2E suite green locally, an approved
  11-scenario resource baseline, the maintainer's installed daily-driver build
  self-updating on both channels — several features individually `validated`),
  **macOS (both architectures) and Linux `builds`** (CI compiles + runs the
  full suites on their runners; no run on real hardware has ever been
  recorded, and the matrix says so instead of implying otherwise).
- **The matrix cannot quietly lie** (`tests/platform-support.test.mjs`, in the
  required `npm test` gate): only the six levels exist; every cell cites
  evidence and every cited file must exist; `smoke`+ requires date, sha,
  hardware and tester; a platform's announced level can never exceed its
  weakest core feature; `signed`+ requires a signing-evidence block; and the
  human-readable page must agree with the source about every announced level.
- **Release gate** (`scripts/platform-support.mjs`): `gate` exits non-zero when
  an announced state exceeds the evidence — wired into `release-desktop.yml`
  as a job the installers depend on — and `checklist` renders each platform's
  release checklist (minimum versions, install/upgrade cycles, the exact
  manual steps that advance it) from the source, so no hand-kept table can
  contradict it.
- **`docs/platform-support.md`** — the human-readable view: level definitions,
  the summary and feature×platform tables, where CI ends and hardware begins,
  a negative-scenario coverage table (unwritable data dir, corrupt state,
  occupied ports, missing CLIs/`caffeinate`/`systemd-inhibit`, hostile
  updates, channel crossing, unplugged monitors, old webviews, Gatekeeper/
  SmartScreen), and the full OS-specific code inventory mapping every
  `#[cfg]`/platform branch to its test or its checklist item. Linked from the
  README, `build.md`, `install-macos.md` and `testing.md`.
- **Updater failure & rollback path documented** (`docs/updates.md`): a corrupt
  manifest fails `check()`, a wrong-key or tampered artifact fails minisign
  verification *inside download* (nothing is ever staged), a stale staged
  download is refused at install, and a manual rollback path exists via the
  previous release's installers — plus the **key/certificate procedure**
  (creation, rotation — including the signed hop that re-keys installed apps —
  and storage rules that keep every secret out of the repo).

### Added — platform-sensitive negative tests

- **Keep-awake state machine under test** (`src-tauri/src/power.rs`): the
  worker loop is now generic over the inhibitor, so a fake records that a
  duplicate request is never re-applied, the 2 h auto-release cap fires on a
  stuck `working`, and dropping the handle releases before exit. A host-OS
  test also toggles the **real** inhibitor once, so each CI runner exercises
  its own branch (`SetThreadExecutionState` / `caffeinate` /
  `systemd-inhibit`) — previously this module had no tests at all.
- **Pet placement is monitor-aware and provably so** (`src-tauri/src/commands.rs`):
  the visibility test and the fallback resting corner are pure functions now —
  a saved position on an unplugged display is rejected (including the
  zero-monitors race), partial overlap counts as visible, and the fallback
  corner is asserted to land on the monitor that produced it, on scaled and
  offset monitors too.
- **Persistence fails cleanly when the disk fights back**
  (`src-tauri/src/persistence.rs`): saving into a data dir obstructed by a
  plain file errors without panicking or clobbering, and a corrupt
  `state.json` errors at load (the rotating backups are the recovery path).
- **Frontend OS detection under test** (`src/lib/platform.ts` +
  `platform.test.ts`): the user-agent parsing behind the untested-platform
  badge and every per-OS frontend default now takes an injectable agent string
  and answers `other` instead of guessing.
- Totals: **397 Rust** (387 unit + 10 integration) and **570 Vitest** tests.
### Added — resource mode: explicit efficiency presets with controlled degradation

- **Three presets — `Efficient` / `Balanced` / `Performance` — govern uxnan's
  background work** (Settings → Resources → Resource mode, `docs/resource-mode.md`).
  A pure policy engine (`src/lib/resources/policy.ts`: `ResourceProfile`,
  `ResourceCapabilities`, `ResolvedResourcePolicy`) resolves the preset plus
  per-capability overrides into the values every consumer reads, so no
  subsystem re-derives conditions from settings. **`Balanced` is the default
  and mirrors the pre-mode constants exactly** (a policy test pins it), so
  existing behavior does not change. The mode governs local infrastructure
  only — never an agent's model/permissions, OS priority, or any process
  uxnan did not spawn.
- **Governed consumers, all hot-switchable and reversible:** the all-worktree
  git status sweep (45 s / 15 s / 10 s) and the worktree-list reconcile poll;
  GitHub polling (×4 on Efficient; ×0.5 floored at 30 s on Performance; `0`
  stays manual); provider-usage refresh (×3 on Efficient); orchestration
  concurrency (2 / 4 / 4–6); the resource monitor's history budget (180 s on
  Efficient — a new `resources_set_policy` command feeds
  `ResourceMonitor::set_history_seconds`, clamped 60–600 s, live in the
  summary's `bufferSeconds`); and the pet's decorative idle one-shots (off on
  Efficient; state changes always animate). Forced refreshes — focus, agent
  activity, uxnan's own git actions, every manual refresh — always run.
- **Performance's extra parallelism is evidence-gated:** the orchestration
  engine is the first consumer of the resource monitor's `budget` lease (3 s),
  held only while a run is active under a profile that allows extending, and
  the 5th/6th concurrent step is granted only when a fresh summary shows
  uxnan's own CPU is known and below 50 % — no measurement never counts as
  capacity.
- **Workspace auto-sleep, behind a feature flag (off by default), double-gated**
  with the profile's level: `suggest` surfaces a toast whose action is the
  user's confirmation; the opt-in `auto` level sleeps an idle workspace through
  the existing sleep/wake lifecycle — except one with a working agent, which is
  only ever *suggested*, mirroring the manual path's confirmation. Never the
  active workspace, the Global space, an unmounted workspace, or one without a
  last-active stamp; suggestions repeat at most every 30 min per workspace.
- **Degradation is never silent:** surfaces whose cadence Efficient relaxes
  show a freshness hint (sidebar projects header, right-panel GitHub tab, the
  usage popover) whose tooltip explains the mode and whose click is a one-shot
  **refresh now** that never changes the profile.
- **Overrides without residue:** per-capability overrides (`null` = inherit)
  with hard safety limits outside them, clamped on write, unknown/invalid
  values dropped on read, a "use preset" affordance that deletes (not shadows)
  the override, a reset-all, and a newer `schemaVersion` resolving to Balanced
  with no overrides (the rollback posture). Persisted additively as
  `AppSettings.resourceMode` — no schema bump.
- **Per-preset efficiency matrix wired into the benchmark harness**
  (`npm run bench -- --resource-profile efficient|balanced|performance`): the
  preset is seeded into the scenario's disposable profile, recorded in the
  result document and suffixed into file names. The actual capture must run
  with the app closed (the harness refuses to run beside a live instance), so
  no figures or budgets change yet — tracked in `FOR-DEV.md`.
- Tests: 36 policy/auto-sleep unit tests (presets, the Balanced invariant,
  residue-free normalization, headroom, every auto-sleep guard under a fake
  clock), 8 component tests for the Settings section (accessible radio group,
  EN/ES, keyboard selection, clamped overrides + use-preset + reset, the flag
  gating, corrupt settings rendering as Balanced), 3 harness tests, and 5 Rust
  tests (history clamp/trim/summary, settings defaults + round trip). Totals:
  **655 Vitest**, **434 Rust** (421 unit + 13 integration). Full EN/ES i18n.

### Added — local resource observability: what uxnan, its terminals and its agents cost

- **A demand-driven resource monitor** (`src-tauri/src/resources.rs`,
  `docs/resource-monitoring.md`): CPU / memory / process attribution for the
  desktop process, every PTY it spawned and the agents running inside them —
  local only, never telemetry, never a general task manager. Attribution is
  evidence-based (pid + start time + parent chain, plus the explicit link each
  terminal registers at spawn with its workspace) and every figure carries a
  confidence: **exact** (identity verified), **inferred** (parent-chain),
  **unknown** (e.g. a recycled pid — the link is voided and nothing is
  claimed). Absent data is never reported as zero.
- **Zero cost unless consumed.** The sampler is fully parked (no timer, no OS
  handle) until a consumer exists: 2 s while the backend popover is open (a
  self-expiring lease the frontend renews), 3 s for a reserved budget consumer,
  and the **opt-in** 15–30 s background orphan sweep — the only mode that runs
  unasked. History is a ~10-minute in-memory circular buffer of aggregates;
  nothing per-process is persisted.
- **Surfaces**: the status bar's backend popover gains a compact *Resources*
  section (Uxnan total with peak + memory trend, per-workspace and per-agent
  rows with confidence marks, spike highlighting, ended groups frozen with a
  note, and an amber warning for **processes that outlived their closed
  terminal**); **Settings → Resources** holds the switches, explains the
  confidence labels and hosts the diagnostics export.
- **Consent-first sanitized export**: the dialog lists the JSON document's
  exact fields before anything is written; workspace/terminal ids become
  opaque labels, agent names survive only via a known-catalog allow-list, and
  golden + schema-allow-list tests fail the build on any leak or un-reviewed
  field. Command lines, environment, cwd and file names are never read at all.
- **Benchmark scenario R12** measures the feature's own promise (off / parked
  must equal the R02 baseline; the sweep is the only unattended cost), wired as
  a one-command run with a provisional Windows budget until a real baseline is
  captured with the app closed.
- Tests: 38 Rust unit tests (cadence, attribution, deltas, buffer bounds,
  orphans, the parked loop under a paused clock, the export golden tests),
  3 integration tests against real spawned process trees, 24 pure-logic Vitest
  tests and 18 component tests (states, confidence marks, the export consent
  flow). Totals: **608 Vitest**, **429 Rust** (416 unit + 13 integration).
  Full EN/ES i18n; the shared component-test harness gains
  `mountWithProviders` for components that need the app-level tooltip context.

### Added — a test pyramid: component tests, backend integration, and real end-to-end

- **Five layers, each doing what the one below cannot** (`docs/testing.md`): L0
  static, L1 unit, L2 Svelte components in jsdom, L3 backend against temp
  directories, L4 the real app driven end to end, L5 a manual checklist for
  accounts and hardware. The split exists for speed: almost everything is
  provable in a layer costing milliseconds, which is what keeps the expensive
  layers small enough to stay trustworthy.
- **Vitest now runs as two projects** (`vitest.workspace.ts`): `node` keeps the
  pure logic fast with no Svelte compiler and no jsdom, `dom` mounts real
  components. Component tests are `*.svelte.test.ts`, which is also how the node
  project knows to skip them. `npm test` runs both; `npm run test:node` /
  `test:dom` run one.
- **Component tests mock the IPC transport, not `api.ts`.** Using Tauri's own
  `mockIPC` puts the seam *below* the API layer, so `src/lib/api.ts` runs for
  real — its command names, its argument marshalling — and only the process on
  the other side is fake. A renamed command fails a test instead of quietly
  agreeing with a mock nobody updated. `src/test/tauri.ts` adds a typed handler
  table (an unhandled command rejects loudly rather than returning `undefined`),
  a call log, event emission and failure/latency injection; `src/test/render.ts`
  pairs a component with a backend and tears both down together. **No production
  code needed changing for any of this.**
- **First component tests** on `UsageMeter` (props → output, including the
  clamped bar and the nearly-empty one that must still be visible),
  `SaveDiscardDialog` (every route out of the dialog resolves its promise —
  including Escape, whose silence would hang a tab close forever) and
  `AgentLogo` (the CSP-driven fallback chain: backend fetch, failure degrading to
  the glyph, one call per URL).
- **L3 backend integration** in `src-tauri/tests/automations_store.rs`: the store
  against a real `TempDir`, through the crate's public surface only — round-trip
  across a process boundary, seed-once, a truncated file degrading instead of
  panicking, nothing written outside its own root, and a path with spaces and
  non-ASCII characters.
- **Test fixtures that cannot reach the real machine** (`tests/fixtures/`): a
  deterministic fake `gh` that refuses to run without its latch, scrubs anything
  credential-shaped from its log and fails loudly on an unstubbed command; a
  **PATH shim** that resolves every CLI the app shells out to inside a directory
  of fakes, so a test that forgets to stub one gets "blocked by the test harness"
  instead of talking to real GitHub; and disposable + legacy app profiles for the
  migration paths. The git repo, stand-in agent and loopback server are
  **shared** with the resource benchmarks rather than copied — two generators
  would drift, and the repo fixture is only useful because its hash is pinned.
- **L4 end to end with WebdriverIO + `tauri-driver`** — **eight journeys, 24
  tests, ~39 s**, green on consecutive runs with zero leftover processes: launch,
  session restore, terminals in a split, a sleeping workspace, a git project, an
  agent and the hook chain, the browser window, and a profile from an older
  build. Each spec gets its own app, started from a profile seeded for it, so a
  journey's *setup* costs nothing while its assertions still go through the real
  UI, real IPC and a real backend. Playwright was the alternative and cannot drive a Tauri
  window; it could serve the frontend, but a test that never crosses IPC is a
  component test with a browser attached. The comparison, the pinned versions and
  the stated limitations are in `docs/testing.md`; setup and cleanup rules in
  `tests/e2e/README.md`.
- **Two traps this layer hides, both found the hard way and both now guarded.**
  `tauri-driver` hands the session a webview sitting at `about:blank` rather than
  attaching to the window the app already navigated — every query then succeeds
  and returns `<html><head></head><body></body></html>`, which reads as "the app
  rendered nothing" while the app is running perfectly. The session now navigates
  to the app's own origin, and the IPC bridge is live there (`invoke("ping")`
  answers `"pong"` from Rust), so these are genuine end-to-end tests. Separately,
  **`tauri:options.env` never reached the app**: a diagnostic run came up on the
  developer's *real* profile, showing their actual projects. The variable is set
  on the driver process now, and the suite refuses to run if the app under test
  has any project in it — an isolation failure must not be something a reader has
  to notice.
- **A living quality matrix** (`tests/quality-matrix.json`) — machine-readable,
  and checked against the repository by `tests/quality-matrix.test.mjs`: a flow
  claiming a layer must cite a file that exists (globs must match something), a
  partially covered flow must state its gap, and no flow may list a layer as both
  covered and planned. It records what is *not* tested as carefully as what is.
- **CI**: component tests join the required gate immediately (they are fast and
  catch the wiring failures unit tests structurally cannot). E2E gets its own
  on-demand/nightly Windows workflow (`e2e-desktop.yml`), deliberately not
  blocking until it has a track record, uploading a screenshot and the page
  source per failed test.
- **A flake policy** in `docs/testing.md`: quarantine with an owner and a 14-day
  limit, never a silent skip; keep the case at a lower layer if an E2E test is
  removed; one retry, infrastructure only; fix the wait, not the timeout.
- Totals: **565 Vitest** (was 517), **388 Rust** (378 unit + 10 integration) and
  **24 E2E tests across 8 journeys**.
- **The manual layer is written down too.** `docs/testing.md` carries an L5
  checklist of the twelve things no automated layer can honestly cover — a real
  `gh` account, a signed update, the OS scheduler firing with the app closed,
  macOS and Linux hardware — each with *why* it cannot be automated here and a
  column for when it was last verified. Anything on it that becomes automatable
  should move up a layer and leave the table.

### Known limitation — E2E cannot run alongside another uxnan

- The same WebView2 constraint the resource benchmarks hit, and it bites harder
  here: a second instance shares the browser process, so the automation session
  drives a webview that is not this app's. It does not error — every query
  returns `<html><head></head><body></body></html>`, which reads as "the app
  renders nothing". The E2E config refuses to start and names the offending PID,
  reusing the benchmarks' check rather than reimplementing it.
- Teardown reaps **by PID, never by name**: this harness runs on machines where a
  real `uxnan-desktop.exe` is very likely open — possibly the one hosting the
  terminal the tests were started from — and a name-based sweep would take it
  down along with everything running inside it. An app outliving its session is
  matched on the run's own profile directory, killed, and reported, because a
  leak is a teardown bug rather than a passing detail.

### Added — a reproducible resource benchmark, so "it stays small" is a measurement

- **The efficiency claim now has a harness behind it** (`scripts/resources/`,
  documented in [`docs/resource-benchmarks.md`](docs/resource-benchmarks.md)):
  twelve canonical scenarios (cold start, idle, 1 / 4 terminals, a sleeping
  workspace, an agent working, a 10 000-file repo, browser, GitHub, pet off /
  layer / overlay, a 2-hour soak, restart-and-restore), a versioned result
  schema, per-platform budgets and a baseline comparator. `npm run bench`,
  `npm run bench:report`, `npm run bench:compare`.
- **Three buckets that are never summed.** `own` is the app plus its webview
  helpers, `managed` adds the shells and sidecars uxnan spawned, `external` is
  the agent CLI or program the user ran inside them. Attribution is structural —
  parent/child descent from a PID the harness spawned itself — so a same-named
  process that was already running can never be counted, and a renamed one can
  never escape. `null` means "not measurable on this platform", never zero.
- **Scenarios reach their state by seeding the app's own persisted profile**, so
  they are reproducible without driving the UI: a `state.json` is written into a
  throwaway directory and the app is pointed at it. The seeded profile also turns
  off the updater check, provider polling, the pet and hook auto-install, so a
  resting measurement measures resting.
- **Fixtures are local, offline and deterministic**: a generated git repository
  whose commit hash is a function of its arguments (pinned author, committer and
  timestamps, seeded PRNG), a stand-in agent that reproduces an agent's *shape*
  of load without a model, a network or credentials, and a fixed loopback page
  for the browser.
- **A result carries its conditions or it is not a result.** OS, webview version,
  CPU, core count, power plan, build profile and commit are required by the
  schema; a debug build is refused outright, because debug numbers are not
  comparable with anything.
- **Working set and private bytes are both published.** A webview tree is many
  processes sharing one large code region, and a working-set sum counts those
  pages once per process — so `*RssMb` over-states the machine's real burden even
  though it stays the better like-for-like signal between runs. `*PrivateMb` sums
  private committed bytes and double-counts nothing. Reporting only one of them
  would be a quiet accounting choice; reporting both makes the gap visible.
- **A memory slope is only reported over a window long enough to mean it**
  (ten minutes). Fitted over a 45-second run, warm-up alone extrapolates to
  thousands of MB/h — a fabricated leak is worse than a missing number.
- **Three ways a run can look excellent and mean nothing are now refused.** The
  binary is scanned for embedded frontend assets, because `cargo build --release`
  alone leaves Tauri in dev mode: the window opens, the Rust backend runs, real
  WebView2 processes spawn — and the UI is a connection-refused page pointing at
  `localhost:1420`. Measured that way a one-terminal scenario reports ~27 MB and
  no shell. Each scenario also asserts that the terminals its profile seeded
  actually came back, which catches a broken restore path on its own and is the
  second net under "the UI never booted".
- **Nothing personal leaves the machine.** The collectors never read a command
  line, an environment block or a window title; every document is scrubbed before
  it is written (user, host, and the folder names *under* the home directory —
  which are the project names) and the write is refused if anything personal
  survives. No telemetry, no network.
- **The gate starts in warn mode.** Absolute budgets live per platform, and the
  regression comparison only fails when a metric moves by both a relative and an
  absolute margin (>15 % *and* >10 MB / 2 pp CPU), so noise cannot trip it.
  macOS and Linux budgets ship empty on purpose and report `unknown` rather than
  borrowing a number measured on another platform.
- **A first Windows baseline is approved and committed**
  (`scripts/resources/baselines/windows/`, eleven scenarios × 5 repetitions,
  release build, Windows 11 / WebView2 150 / i7-13620H), and `budgets/windows.json`
  is derived from it with explicit margins. R07 and R08 need an operator and R10
  (the two-hour soak) has never been run, so those three carry no budget entry and
  report `unknown` — the distinction between "not judged" and "passed" is the
  whole point. What the baseline shows:
  - **sleeping a workspace really does give memory back** — 48 MB and 8 processes
    between four live terminals and the same four asleep;
  - **restart-and-restore comes back whole** — the restored session lands on the
    same 15 managed processes and within 3 % of the memory of the session it
    replaced;
  - **the pet costs nothing while off**, 28 MB as a layer, and **88 MB plus double
    the CPU as a desktop overlay**, where it is a second webview window (visible
    as an eighth `own` process);
  - **the agent's cost stays out of uxnan's figure** — the fixture agent is
    reported in `external` at 48 MB working set / 27 MB private;
  - **the published memory figure described the wrong thing.** "30–100 MB" is the
    Rust process alone (~40 MB — the row Task Manager shows); the app also runs
    six OS-webview processes that Windows lists under their own name, and the
    honest total is **236 MB private cold, 252 MB with one terminal** (~500 MB if
    you sum working sets, which counts the pages those six share once each).

### Changed — the published memory figure now says what it measures

- **"30–100 MB" became "~250 MB", everywhere at once**: both root READMEs, this
  component's README (badge + a breakdown of why Task Manager shows ~40 MB), and
  `web/src/lib/site.ts`, where `RAM_TARGET` is replaced by a measured
  `RAM_FOOTPRINT` + `RAM_CORE` pair carrying the platform, build and method in a
  doc comment. The site's hero, OG description, feature card and comparison copy
  follow from those constants, and `web/docs/content.md` records where the number
  comes from and how to re-derive it. The old figure was not wrong so much as
  about a different thing — the core, not the app — and it was checkable in
  thirty seconds by anyone with Task Manager, which is the worst property a public
  number can have.
- **A nightly / on-demand CI workflow** (`resource-benchmarks.yml`) runs the
  unattended scenarios on a Windows runner and uploads the results. It never
  fails the build: a shared VM gives a trend signal, not a gate.
- The PR template now asks for the resource impact of any change that spawns a
  process, opens a webview, starts a watcher, polls, caches, or runs at startup.

### Added — `UXNAN_DATA_DIR`, for running the app against a disposable profile

- The application data directory can be relocated for one process with
  `UXNAN_DATA_DIR` (`src-tauri/src/datadir.rs`), honoured by the app, by every
  command that reads `<app-data>`, and by the headless automation runner. It
  exists so the benchmarks (and, later, an E2E driver) can start from a known
  state *and* can never write into the real profile. A relative path is refused —
  it would resolve against whatever the working directory happened to be, so the
  same command could mean two different profiles — and the platform location is
  used instead.

### Known limitation — one uxnan at a time while benchmarking

- **WebView2 keeps one browser process per user-data folder**, and uxnan's is
  `%LOCALAPPDATA%\dev.luisgamas.uxnandesktop\EBWebView`. A second instance
  attaches to the first one's browser process, so its renderers are spawned
  outside the tree being sampled: the run would report the Rust process alone
  (~27 MB) and silently omit the entire webview. The harness therefore refuses to
  start while another instance is running, and marks any run that never grew a
  webview inside its own tree as invalid. A benchmarking constraint only — it
  does not affect normal use.
### Fixed — right-panel Git and GitHub data could stay stale

- **History now follows commits made outside Uxnan.** The 3-second Git snapshot
  includes the current `HEAD` via a cheap ref lookup on the repository already
  opened for status, so an agent commit or amend refreshes an already-loaded log
  even on a clean branch without an upstream. Uxnan commit/push/pull actions also
  refresh the cached log immediately. Async guards prevent slow History, Changes
  and numstat responses from repainting a worktree after a fast A → B → A switch.
- **The right-panel GitHub digest now follows its configured poll.** Previously
  the poll refreshed only the active branch context; the five recent PRs, Actions
  runs and issues reloaded only when the worktree or branch name changed. Every
  completed context poll now refreshes all three lists, while request sequencing
  and eager clearing prevent data from the previous repository appearing after a
  worktree switch.
### Fixed — most agent logos never rendered, and the catalog didn't notice an uninstall

- **Every logo that came from a favicon was blocked.** Only 7 of the 32 catalog
  agents ship a bundled SVG; the rest fall back to their product's favicon, and
  that URL went straight into an `<img>` — which the app's CSP (`img-src 'self'
  data: blob: asset:`) has always refused. So the fallback chain silently ended at
  the generic Bot glyph for 25 agents, **`opencode` and `grok` among them**.
  Widening the CSP wouldn't have been enough on its own either: the favicon
  service answers `301` to a different host, so the allowance would have had to
  cover the redirect target too. Logos are now fetched by the backend — the same
  `image_fetch_data_url` command project and branch icons already use — and
  rendered as `data:` URLs, which the existing CSP allows. Results (including
  failures) are memoized for the session, and concurrent asks for the same logo
  collapse into one fetch.
- **Settings → Agents kept showing agents you had uninstalled.** Detection ran
  once per app run, so a CLI removed while uxnan was open stayed listed as
  installed — and one just installed stayed missing — until a restart. The pane
  now re-checks every time it is opened, and a **refresh button** in the agents
  header re-runs it on demand (which also retries any logo that failed while the
  machine was offline). Detection was always a live filesystem walk; it was only
  the asking that was stale.

### Changed

- **Scripts from an older build are swept from the hooks dir by rule, not by
  list.** Anything named `uxnan-*` that the current build didn't just write is a
  leftover and is deleted on startup, so a reporter renamed in some future version
  cleans itself up instead of lingering until someone remembers to add it to a
  list. What can't be derived — the old names matched inside each agent's *config*,
  one of which is what silently disabled Codex resume — stays hand-kept and says
  so. Files we don't own, including the hook server's `endpoint.*`, are untouched.

### Fixed — agent sessions came back for one tab, and never for Codex

- **A reporter from an older build was mislabelling every Codex session.** Its
  pre-relay hook script (`uxnan-agent-status-hook.cjs`, shared by Codex and
  Gemini CLI) is no longer shipped, but it stayed registered in
  `~/.codex/hooks.json` and kept running: it read its agent type from a
  `UXNAN_AGENT_TYPE` env var the ADE stopped injecting, so it reported the
  literal `"agent"`. That is not an agent id — the tab's captured session was
  stamped with a type the resume registry has no entry for (so Codex was never
  offered a resume, however well its id had been captured), and no
  `normalize_event` arm matched it either, so the state was dropped. Being a Node
  program it also outran the current `curl` hook, so its POST usually landed last
  and won. Startup now sweeps the legacy reporters from the hooks dir **and** from
  every agent config, the server rejects the `"agent"` placeholder at the door,
  and a report that names no agent no longer blanks an identity we already have
  (it used to take the tab's resume command down with it).
  Sessions **already captured** under that placeholder are repaired on the way
  back rather than written off: the transcript path the same report carried says
  which CLI it really was (`~/.codex/sessions/…`, `~/.claude/projects/…`, …), so
  the tab recovers its agent and its resume. A session that can't be placed keeps
  what it had — running the wrong CLI's command line is worse than offering
  nothing.
- **Antigravity's session id was thrown away.** Its hook reports
  `conversationId`, the one spelling the server didn't accept (snake-case
  `conversation_id` was). Both are read now.
- **Only the tab you had been working in came back.** Whether a restored tab
  auto-relaunches its agent or merely pre-types the resume hangs on a `live`
  flag, and the flag was wrong twice over: writing it didn't mark the layout
  dirty, so it reached disk only if something else happened to trigger a save;
  and process detection emits on change from an empty map, so right after a
  restore every tab reported "no agent" once — before the resumed TUI had
  started — which declared the just-restored sessions dead. The tab you were
  using survived on its own hook traffic while the idle ones quietly stopped
  coming back. Liveness is now only lowered by an **observed** exit (we saw the
  agent, then we didn't), and the write persists.

### Added — Grok and Antigravity resume, and a session is named before it exists

- **`grok --resume <id>` and `agy --conversation <id>`** joined the resume
  registry (verified against each CLI's own help), so those tabs come back like
  Claude's, Codex's, OpenCode's and Pi's.
- **Sessions are named at launch instead of discovered afterwards.** A hook only
  reports a session once the agent has actually done something, so a tab you
  opened and never wrote to had nothing to come back to. For the CLIs that accept
  a caller-chosen id — `claude`/`grok`/`pi --session-id`, `agy --conversation` —
  uxnan now picks the id itself and stamps it on the tab as the agent starts.
  Because `--session-id` and `--resume` are exact complements (each refuses the
  other's case), a session the provider never wrote is reopened by claiming an id
  rather than resuming one — and it claims a **fresh** id, since claiming the
  same one twice is precisely what fails. Off switch: **Settings → Agents → Name
  agent sessions at launch** (on by default; it adds one flag to the launched
  command line).

## [0.0.24] - 2026-07-29

### Added

- **The right-panel GitHub tab became a real digest of the repo.** Under the
  branch's PR it now lists the repo's **5 most recent pull requests** and its **5
  most recent issues** (any state, with GitHub's own state icons), and every row —
  PR, CI run or issue — **opens that item's detail inside the app**: the inline
  GitHub view takes over already showing that review, that run's log or that issue
  thread. Rows used to be either dead ends or a trip to the browser. Each issue
  also reveals a **start-work** button on hover that opens the same worktree dialog
  the section uses (branch name, agent, folder preview) — the shortest path from
  "this needs doing" to a worktree with an agent in it.
  The header gained a button that **opens the GitHub view** for the project (the
  entry point the project card's ⋯ menu uses), and its refresh button finally has a
  tooltip naming what it re-reads.
  Reaching a detail from outside the section goes through `github.openSection`'s
  new optional pending-detail argument, consumed once by the section — the section
  still owns what's open, so this is a way in, not a second source of truth.
  The state icons/tones moved to `$lib/githubDisplay` so the panel and the section
  can't drift on what a merged PR looks like.

- **GitHub is reachable from a worktree's right-click menu.** Every worktree row —
  in the project tree and in the flattened **group-by-status** view — now carries a
  **GitHub → Pull Requests / Issues / Actions** submenu that opens the inline view
  for the row's **owning project** (the submenu is headed by the project name, since
  the action deliberately jumps up a level). This closes a hole rather than adding a
  feature: switching the sidebar to group-by-status replaces the project cards with
  attention lanes, and the ⋯ menu on those cards was the **only** way into the GitHub
  view — so the whole section became unreachable in that mode. Both menus now call
  one shared entry point (`github.openSection`), so there is a new way to *reach* the
  view, not a second implementation of opening it; the project card's ⋯ menu was
  rewired onto it too. Opening from a row deliberately does **not** activate that
  worktree — activating one closes the view.

- **Agent hooks: Grok and Antigravity report their own state.** Both now ship a
  managed reporter, auto-installed like the rest, so their terminals show a
  precise status instead of the coarse title/process inference. They are single
  native binaries (Rust and Go) with no Node guarantee, so they share a new
  `curl` reporter — `uxnan-event-hook.{sh,cmd}` — that takes the agent kind as an
  argument rather than baking it in (the Codex hook's bytes are frozen by its
  `trusted_hash`, so it could not simply be parameterized).
  **Grok** gets a file of its own, `~/.grok/hooks/uxnan-status.json`: Grok merges
  every `*.json` in that folder, so your hooks are never read or rewritten, and
  global hooks need no folder-trust grant. Its event vocabulary *is* Claude
  Code's, so it reports the full range — including a genuine `blocked` from
  `StopFailure`, a state only OpenCode could report before.
  **Antigravity** gets one named entry in `~/.gemini/config/hooks.json`, leaving
  any other named hook untouched. It exposes only its execution loop, with no
  prompt, permission or notification event, so it reports working and done
  precisely and can **never** claim to be waiting on you — the panel says so
  outright rather than shipping a status that silently never appears.
  Both CLIs turned out to parse a hook command as a literal path with **no
  quoting**, which quietly breaks for any account name containing a space.
  Antigravity's own docs pin the hook's working directory to the config folder, so
  its reporter is copied there and invoked dot-relative — a command with no path
  in it at all. Grok has no such escape hatch, so its command falls back to the
  path's 8.3 short form (`GetShortPathNameW`), and if the OS won't produce one the
  panel reports it unavailable instead of installing a hook that would never fire.
  Every form here was verified against the real CLIs, including with a space in
  the home path.
- **Integrated browser: Grok gets the browser tools.** `grok` joins the MCP
  injection (`~/.grok/config.toml` → `[mcp_servers.uxnan-browser]`), authenticating
  with `Authorization = "Bearer ${UXNAN_MCP_TOKEN}"` — Grok expands `${VAR}` in
  `url`/`headers`/`env` at load time, so the module's posture holds exactly: the
  token stays in the environment and never lands in a file.

### Changed

- **Agent hooks & integrated browser: Gemini CLI is no longer offered.** It is no
  longer auto-installed as a hook agent nor configured for the browser MCP, since
  Google discontinued it in favour of Antigravity. Its wiring stays: the hooks
  panel still shows its card **while its reporter is installed**, so it can be
  turned off, and the browser injector still knows its config path so an entry
  from an earlier version is still cleaned up.
- **Antigravity is not a browser-MCP agent, and won't be soon.** Its remote MCP
  transport is SSE carrying only a `serverUrl` — no header field — so there is
  nowhere to put the bearer token, and uxnan's endpoint is Streamable HTTP, which
  answers `GET /mcp` with a 405. Writing the token into the file would have solved
  neither half and would have broken the module's stated posture, so it is
  recorded as a `FOR-DEV.md` item with both blockers spelled out.

- **AI commit messages & AI PR bodies: Gemini CLI is no longer offered.** Both
  curated pickers (Settings → AI commit, Settings → GitHub → AI PR body) now offer
  exactly the five agents wired end to end for this surface — **Claude Code, Codex,
  OpenCode, Grok and Antigravity** — after verifying each against its real CLI:
  every one resolves to a spawnable binary, answers a model list (Claude from the
  curated table, Codex via `codex app-server` `model/list`, the rest from their own
  `models` command) and returns its answer on **stdout** in print mode. Codex is
  worth naming: its banner, hook lines and token tally all go to stderr, which the
  runner discards, so the message it yields is clean.
  Gemini stays *resolvable* rather than deleted, and the picker still lists it
  **while it is the saved selection**, flagged as discontinued. Hiding it outright
  would have been a lie: the backend runs whatever agent id the settings hold and
  never consults this list, so the field would have read "none" while Gemini kept
  writing commit messages. `aiCommitAgentChoices()` encodes exactly that rule.

- **Providers: Gemini CLI is no longer offered.** Google discontinued the
  standalone Gemini CLI in favour of Antigravity (`agy`), so it is filtered out of
  the **Add a provider** picker (a `deprecated` flag on its catalog entry plus a
  new `activatableUsageProviders()`, which the picker and the presence probe both
  read — a hidden provider is no longer probed on disk either). It is hidden, not
  removed: an already-activated Gemini keeps its tab, keeps refreshing and keeps
  its real name and logo, now with a one-line note saying why it is no longer
  offered. Re-enabling it is dropping the flag; genuinely retiring it is a
  contract change across `shared/`, the bridge and mobile, so that stays a
  `FOR-DEV.md` item.
- **Providers: Antigravity investigated, deferred on the credential.** `agy`'s
  quota sits behind the same Google Code Assist API the Gemini reader already
  calls (`v1internal:retrieveUserQuota`), so the parsing half is reusable — but
  `agy` keeps its OAuth token in the **OS keyring** rather than on disk, and its
  `/usage` and `/quota` commands are interactive-only. Reading it would need a new
  keyring dependency and a change to the documented "only the token the CLI
  already left on disk" posture, so nothing shipped; the full findings, the
  rejected shortcut (reusing the Gemini CLI's token, which meters a different
  quota pool) and what would unblock it are recorded in `FOR-DEV.md` and
  `docs/providers.md`.

### Added

- **Pets: a carried pet runs.** Dragging the pet now plays the **travelling run**
  matching the direction of travel (`running-right` / `running-left`, sheet rows
  1–2), settling back into the v2 looking-down pose when the hand stops. Those two
  rows were declared by the conventional set but **no state, interaction or flavour
  ever played them** — a carried v2 pack held a single static frame for the whole
  drag. Unlike a state animation, a travelling run loops its own row instead of
  settling into idle after three passes (a pet standing still mid-drag looks
  broken), and it runs at its own quicker, perfectly even pace (`CARRY_PACE` 1.25
  rather than `STATE_PACE` 2.0, with no long closing frame): a run is a loop, not
  a gesture — stretched like one it is slow motion, and a gesture's closing hold
  lands a limp in the middle of it, once per lap.
  The two presentations measure the drag differently and share the decision: the
  in-window layer reads pointer moves; the desktop window can't, since the OS owns
  that drag and swallows every pointer event, so the window's own movement both
  feeds **and arms** the carry. Arming matters: movement being the only evidence
  makes "it went still" a guess that the pet was dropped, and if only a fresh
  press could arm the carry again, pausing your hand mid-drag ended it for good —
  the pet stopped running and never resumed, however long you kept dragging. Any
  movement now re-arms it, and a carry outlives a still moment by
  `CARRY_HOLD_MS`.

### Fixed

- **Sidebar cards now notice work done by an agent that isn't standing in them.**
  A worktree's indicators (pending changes, ahead/behind, its PR badge) only
  refreshed for the worktree you had active: the 3 s backend watcher follows a
  single path, and the sidebar poll re-read statuses **only when a worktree
  appeared or disappeared**. An agent launched in the parent repo — or in a
  sibling worktree — could commit, push and open a PR while the affected card sat
  blank until you clicked it and a terminal opened.
  The projects store now sweeps **every known worktree** (`sweepStatuses`), paced
  to one pass per 15 s, single-flight, and skipped while the window is hidden.
  Three signals force it immediately: **an agent changing state** (its hook is the
  cheapest evidence that the trees moved), **the window regaining focus**, and
  **our own git actions** (commit / push / pull / fetch). The pacing itself is a
  pure, tested function (`shouldSweep`), and the signal sites reach the store
  through a tiny registry (`statusSweepRegistry`) rather than an import cycle.
  PR badges follow at their own, cheaper rhythm: each GitHub poll re-reads up to
  **2** non-active worktrees — first the ones whose git status just changed (a
  branch that just gained commits is exactly when its PR appears), then one in
  rotation — because every context is a `gh` call against the API rate limit.

- **Opening GitHub for one project no longer shows another project's data.** With
  more than one project registered, opening the GitHub view from a second
  project's ⋯ / worktree menu kept listing the first project's PRs, issues and
  runs — while the header named the project you actually picked, which is what
  made it look like a rendering glitch instead of a wrong repo.
  Two causes, both fixed at the source. (1) `ensureSectionRepo()` compared the
  selected path to the registered projects with `===`, but git prints a worktree
  as `C:/repo` where the project was registered as `C:\repo`; the repo the user
  explicitly picked therefore read as unregistered and was silently replaced by
  the fallback — *the active worktree's* repo, i.e. whatever project you had open.
  It now compares with `samePath`, and `selectSectionRepo` canonicalizes the path
  to the registered spelling so every later comparison (including the section's
  `selectedRepoId`, which gates the worktree actions) sees one spelling per
  folder. (2) `loadSectionContext()` had no sequence guard, so among the several
  context loads an open fires, an earlier repo's slower answer could land last and
  leave the header naming a project the lists weren't showing — it now carries the
  same `#seq` token `loadContext` already used.

### Changed

- **GitHub's status-bar readout moved into the backend popover.** The passive
  GitHub indicator no longer takes a slot of its own in the bottom bar: its
  unread-notifications count and API rate limit are now a block inside the
  **backend (server) popover**, followed by a row that opens **Settings → GitHub**.
  Both answer the same question — how the app is talking to the outside — and the
  indicator was already click-less, so a permanent icon bought nothing but width
  in a bar that keeps gaining entries. What a popover *would* have swallowed is
  the passive alert, so unread notifications now show as a **dot on the backend
  icon** and spell themselves out in its tooltip. Opening the popover also
  re-reads both values, which otherwise sat up to one poll interval (45 s by
  default) stale. `GithubStatusButton.svelte` is gone; the **Status-bar readout**
  and **Notifications badge** settings keep working and now describe where the
  values actually appear.

- **Pets: the long-lived states are calmer.** The idle personality's one-shots are
  spaced against how long a state actually lasts: working and ready every 25–50 s,
  blocked every 20–40 s (from 8–16, 9–20 and 9–18). A one-shot costs *two* bursts
  of movement, not one — ending it restarts the base animation, so the state
  replays its whole row as well — and `done` sticks for up to half an hour, so at
  the old cadence a finished turn left the pet celebrating for thirty minutes.
  Resting (14–34 s) and needs-you (6–13 s) are unchanged: insisting is the latter's
  entire job.
- **Pets: a state whose agent is still reporting no longer vanishes.** State
  lifetimes (3 min busy, 30 min for anything waiting on a human) dropped the agent
  outright, so a long task left the pet resting on top of live work — and pointing
  nowhere, since the click target decays with the state: poking the pet mid-task
  went nowhere at all. A decayed state whose agent reported within the last 90 s
  now starts its clock over; keeping a spinner off screen is the animation's job,
  not the lifetime's. An agent that goes quiet (finished, crashed, terminal closed)
  decays exactly as before.
- **Pets: the pet points at the agent that spoke last.** When several agents share
  the winning state, the one the pet is *about* — its tooltip's task, the terminal
  a click reveals — used to be the first match in map order, i.e. roughly whichever
  agent first reported since launch: neither the agent being driven nor the one
  that just moved. It is now the most recent report. Deliberately not filtered to
  the selected worktree, which would go quiet exactly when something elsewhere
  needs you.
- **Pets: the gestures move at the pace the carry run set.** `STATE_PACE` 2.4 →
  **1.3**, putting a gesture at **182–195 ms a frame** instead of 288–360. The
  stretch exists because the reference's raw 120–150 ms reads as a twitch beside an
  idle that breathes every 6.6 s — but the bound on the other side turned out to be
  the binding one: past roughly a fifth of a second a held frame stops reading as a
  pose and starts reading as a **pause**, and the gesture goes stepped and
  mechanical. 1.3 is the same register as the carry run's 150 ms, with a gesture
  keeping the slightly longer beat it should. The click reaction tracks the pace
  (`REACTION_MS` 2 s → 1.1 s, still exactly one pass of the jump row, with no still
  frame tacked on the end), the idle breathing is untouched, and a pack that
  declares its own `fps` still keeps it.
- **Pets: an interrupted turn reads as Blocked, not Ready.** Esc / Ctrl-C reports
  `done` carrying an interrupt flag — true for every other consumer (sidebar,
  notifications, badges keep seeing `done`), but a pet answering a cancelled turn
  with the pleased "ready" gesture said the opposite of what happened. Only the pet
  re-reads it (`petStateOf`). It is also what makes Blocked reachable at all: of
  the five agents that report, only OpenCode can raise a genuine error state (its
  `session.error`), so the sheet's failed row — and the `sad` flavour that only
  fires from it — were effectively dead.
### Fixed

- **AI commit / PR body: the prompt now reaches each CLI the way that CLI wants
  it.** Both generators built their arguments with a hard-coded
  `PromptSource::Argv`, so the prompt — which carries a diff — always rode in the
  command line. That is the one channel bounded by the OS (Windows caps a command
  line at ~32 KiB *total*), and it ignored the per-agent `prompt_delivery()` map
  the codebase already had. They now go through `agentrun::run_headless`, the same
  one-shot runner the orchestration engine and automations use, so **Claude, Codex
  and OpenCode receive the prompt on stdin and Grok through a prompt file** — all
  uncapped — while Antigravity keeps the argv path that is its only option, now
  with the shared cap applied.
  This also makes **Codex** deliberate instead of lucky: `codex exec` reads stdin
  *even when the prompt is a positional argument*, and the old path only avoided
  hanging because it happened to close stdin. Verified against all five real CLIs
  through the new channel. `aicommit::run_generate` is gone — its spawn logic was
  a slightly weaker copy of the runner's — leaving one one-shot runner in the app.

- **Pets: the pet watches the cursor again during a live state.** The glance
  toward the pointer (and so the little follow after you put the pet down) was
  gated on the agent state being `idle`. That was the same thing as "the pet is
  visually at rest" only while every state expired within minutes; once a state
  started living for as long as its agent keeps reporting, the pet quietly stopped
  glancing at all during a long task. It now keys off the **animation** having
  played through (`hasSettled`), which keeps the original rule intact — a gesture
  is never interrupted mid-move — and restores the behaviour. Resuming after a
  glance picks up at the loop point rather than replaying the whole gesture.
- **Pets: no more selection box around the pet.** Clicking the pet (and then any
  keystroke, Esc included, which is what re-evaluates the focus-visible flag) left
  the webview's **default focus ring** drawn around the whole sprite cell — a
  rectangle the size of the frame, floating over the desktop. The desktop pet
  window now drops the ring outright (`outline-none`): it holds a single sprite and
  nothing else to move focus between, so the ring never carried information. The
  in-window layer follows the shared Button instead of the webview default — no ring
  from a pointer poke (focus is released on pointer-up, which does not affect the
  click that follows), a proper design-system ring for Tab navigation.

## [0.0.23] - 2026-07-26

### Added — Automations: unattended, recurring multi-agent tasks that run with the app closed

- New **automations engine** (`src-tauri/src/automations/`): an automation is a
  **recurring** task that runs in **its own working folder** (a git repo or any plain
  folder — never bound to the selected project) and drives a **graph of agent steps**,
  so several providers work **in parallel** and a later agent consumes their outputs
  via `{{steps.s1.output}}`. Independent steps dispatch together; a step listing
  several dependencies waits for all of them (parallel + fan-in fall out of
  `dependsOn` alone). Completion is **verified by exit code**, a failure propagates
  down its whole branch as `skipped` while independent branches keep going, and
  `onFailure: retry` re-dispatches up to `maxAttempts`.
- The binary now has a **headless runner mode**: `main.rs` inspects its arguments
  **before** Tauri builds a window, and `--automation-run <id> [--trigger …]` takes a
  plain Tokio path that never creates a webview or window (nor a console on Windows).
  That is what lets an automation fire **while uxnan is closed**. There is exactly one
  execution path — the OS scheduler and the app's "Run now" both spawn this same
  subprocess — so scheduled and manual runs can't drift apart. Exit codes: `0` ran or
  was legitimately skipped, `1` a step failed, `2` not runnable.
- **Why the engine is in Rust:** the orchestration console's engine lives in
  TypeScript inside the webview, which cannot exist with the app closed; duplicating a
  scheduler in two languages would guarantee drift. The TypeScript engine keeps its own
  job (live agents in real terminals) and is **untouched** — the two surfaces coexist.
- **Recurrence only, no calendar math in Rust.** `Schedule` is `every N
  minutes|hours|days|weeks` plus daily / weekdays / weekly presets — **no one-shot**
  (an automation is recurring by definition) and **no cron** (it doesn't translate
  cleanly to Task Scheduler or systemd). The OS scheduler owns *when* a run fires, so
  Rust only describes the frequency; the "next runs" preview is frontend-only and
  display-only. No new dependency.
- **Context across runs:** `{{prev.s1.output}}` plants the previous run's output, so a
  recurring automation can continue yesterday's work. Unresolved references become ""
  and are recorded in the run's `missingRefs` rather than failing it.
- **Policy:** missed-run catch-up, overlap (`skip`/`queue`/`cancelPrevious`) with a
  stale-run guard so a killed runner can't block every future run, a **shell
  precondition** (exit 0 = proceed, with a timeout and full capture), a whole-run time
  ceiling, and history **retention**. Optional **worktree per run** on a repo working
  folder, so unattended work never touches the tree you're using.
- **Persistence with a single writer per file** (`<app-data>/automations/`):
  `automations.json` is written only by the app, `runs/<automationId>/<runId>.json`
  only by its own runner (atomic write-rename, rewritten as steps advance so the app
  can show live progress by watching the directory). No locks, no lost updates; a
  corrupt record is skipped instead of hiding the history around it. The runner
  resolves the same app-data directory **without** a Tauri handle.
- Run records keep what an unattended execution needs to explain itself afterwards:
  the **prompt as actually sent**, captured output, verified exit code, stderr,
  attempts, per-step timings, the precondition capture, and the graph edges (copied in,
  so history stays readable after the automation is edited or deleted).
- **No human gates on purpose** — a task that blocks at 3 AM waiting for a click is a
  broken task. Anything needing live approval stays in the orchestration console.
- The runner applies the app's **`PATH` enrichment** before resolving anything: a run
  launched by the OS scheduler inherits an even barer environment than a GUI launch
  (launchd hands a job the minimal `PATH`), which would make **every** agent read as
  "not installed".
- 44 new Rust tests (310 total). Docs: new `docs/automations.md` (linked from the
  README) and new spec page `architecture/02f-automations.md` (registered in
  `architecture/00-index.md`: doc table + status table + tree).

### Added — the values a prompt can carry are now offered where the prompt is written

- `{{steps.s1.output}}` was invisible knowledge: nobody discovers it by looking at a
  text box, and someone who has not read the docs has no way to know an automation can
  pass one agent's answer to the next. Every value a step can plant is now listed under
  its prompt field, **in plain language**, one click away — the same idea as the
  orchestration console's context picker, with the variables that exist on this side.
- Three groups, each explained: **from an earlier step in this run** (its answer, its
  name), **from the previous run** (what that step answered last time, for picking up
  where it left off), and **about this run** (the working folder).
- Inserting a value from an earlier step also makes the step **wait** for it, and says
  so before you click. A prompt quoting a step it does not depend on is the classic way
  to end up with an empty hand-off; now the common path cannot produce one.
- The value lands **at the cursor** and replaces a selection, because a value usually
  belongs mid-sentence rather than appended; the caret ends up after it so typing
  continues naturally. That logic is pure and unit-tested (`$lib/automations/insert`),
  including a backwards selection, a stale caret past the end of the text, and a step
  that would otherwise be made to wait for itself.
- Replaces the bare "insert output" chips, which showed a token without ever saying
  what it was.
- 10 new Vitest tests (285).

### Added — Automations ship with four working examples

- A machine that has never seen them is offered **four example automations** the first
  time the screen opens, so the overview, the list, a detail view and the editor all
  have something real to show instead of four dead ends. They are ordinary automations
  after that: editable, runnable, deletable.
- All four land **paused**, and nothing registers a scheduled task until the user
  enables one — an example must not start firing because the app was opened.
- Between them they cover every idea worth understanding: **parallel work feeding one
  consolidating agent** (nightly triage), the **same question answered by different
  providers** with a third comparing them (cross-provider consensus), a run that
  **continues the previous one** via `{{prev.s1.output}}` (daily relay), and a **cheap
  shell check** deciding whether an agent turn is worth spending at all (watch for new
  commits, gated on `git log --since`).
- Every example is **multi-agent** — a single agent on a timer is what this feature is
  not — and its agents are drawn from the CLIs actually installed, cycling so two
  installed CLIs still make a genuinely multi-provider example. With none installed the
  slots are left empty and the editor asks, rather than naming an agent that isn't there.
- Seeding happens **once ever**, recorded by a flag in the store that ordinary saves
  carry over: deleting an example is a decision, and bringing it back next launch would
  be arguing with it. The **Templates** section can restore any of them on demand, under
  the same stable id, so a restore replaces rather than accumulates.
- The definitions live in one place (`$lib/automations/examples.ts`) and are used by both
  the seeding and the Templates section, so the two cannot drift.
- 4 new Rust tests (353) and 13 Vitest (275), including checks that every example is
  multi-agent, that its steps really chain, that no prompt quotes a step it does not
  wait for, that none of them approve their own tools, and that the shipped English
  prompts — not stand-ins — are what gets asserted. Verified live: the watch example ran
  against a real repository, its precondition passed, Claude summarized the commits and
  Codex read that summary and flagged what to look at.

### Added — Antigravity and Grok can write commit messages and PR bodies

- **Model discovery for both**, which is what actually wires an agent into this
  surface: `agy models` prints one bare id per line, `grok models` wraps a bulleted
  list in prose (and names a default that is already in the list, so reading it too
  would duplicate the entry). Both parsers are pinned to output captured from the real
  CLIs, and both refuse to mint a model out of a not-signed-in sentence — a phantom
  entry would be offered to the user as if it were real.
- `AI_COMMIT_AGENTS` is now Claude Code, Codex, OpenCode, Grok, Gemini CLI and
  Antigravity. It is a **curated subset** of the headless set, not a mirror of it:
  being drivable is necessary but not sufficient, since an agent with no model list
  leaves the picker empty and looks broken. The comment above the list now says so,
  and its test enforces the one direction that matters — every entry must be
  something the backend can run — instead of demanding the two lists be equal, which
  was the wrong invariant.
- 4 new Rust tests (349) and 4 Vitest (262).

### Fixed — a chained prompt is no longer clipped at 28 KB, and Zero can run a step

- **The argv cap is gone for every agent that offers another channel.** A prompt
  passed as a command-line argument is bounded by the OS (~32 KiB total on Windows),
  and a chained automation step planting the previous step's whole output hit that
  ceiling easily — silently losing the tail of its own context. `agentcli` now
  declares a **prompt delivery** per agent, verified against each CLI rather than
  assumed: **stdin** for Claude, Codex, OpenCode and Pi; a **prompt file** for Grok
  (`--prompt-file`) and Zero (`-f`); `argv` only for Antigravity and Gemini, which
  accept nothing else and stay capped. Proven with a 39 KB prompt whose only
  instruction sat on the last line: the agent answered it.
- The prompt file is removed when it goes out of scope, so a timed-out or panicking
  run cannot leave the user's prompts lying around in `%TEMP%`. The stdin pipe is
  closed after writing — that close *is* the CLI's end-of-input, and without it the
  agent would wait forever.
- **Zero** joins the headless set via `zero exec` (npm `@gitlawb/zero`), bringing
  `agentcli::SUPPORTED` to eight and closing the gap against the agents the bridge
  drives. Its autonomy is a level rather than a switch, so the per-step flag maps to
  `--auto high`, which its own help documents as the one that enables unsafe tools.
- `build_args` now takes a `PromptSource` saying where the prompt lives, instead of
  always embedding it. AI commit passes `Argv` — its prompts are short.
- 4 new Rust tests (345 total). **Verified end to end** with the app closed: a 39 KB
  stdin prompt survived intact, a 35 KB prompt reached Grok through a prompt file and
  left no temporary behind, and Zero resolved and ran (this machine's Zero account has
  no credits, so its *successful* completion is still unverified — see `FOR-DEV.md`).

### Added — Antigravity and Grok run headlessly, and a step can be allowed to act on its own

- **Antigravity (`agy`) and Grok** join the headless agent set, so an automation, an
  orchestration headless step or an AI commit message can be driven by either. Both
  ship a single native binary rather than an npm package, so they resolve straight
  off `PATH`. `agentcli::SUPPORTED` is now seven agents.
- **Per-step autonomy** (`Step.autonomous`, off by default). A headless agent cannot
  ask a human, so with tools involved several CLIs **auto-deny** and come back with
  nothing — Antigravity says so in as many words. A step that must actually *change*
  something therefore needs this, and it is opt-in per step precisely because it lets
  an agent edit files and run commands with nobody watching. It maps to each CLI's own
  flag: `--dangerously-skip-permissions` (Claude, Antigravity),
  `--dangerously-bypass-approvals-and-sandbox` (Codex), `--auto` (OpenCode),
  `--permission-mode bypassPermissions` (Grok). The editor exposes it as a switch whose
  helper text changes to state what is true in each position.
- **Argument order is now part of the contract for the prompt-taking CLIs.**
  Antigravity stops recognizing options once `--print` has consumed the prompt, so a
  flag placed after it is *silently ignored* — and the run then hangs until agy's own
  five-minute print timeout waiting for a permission nobody can grant. Both natives now
  emit every option before the prompt, and a test pins the exact shape. This was found
  by running it, not by reading the help.
- `agent_run_headless` takes an optional `autonomous`; omitting it keeps the safe
  default, so the orchestration console is unaffected. AI commit passes `false` — it
  only ever asks for text back.
- 4 new Rust tests (341 total). **Verified end to end** with the app closed: a
  three-step automation where Grok answered, Antigravity used the autonomy flag to read
  a real file, and Claude consumed both outputs.

### Added — Automations: the screen

- **Entry point + shortcut**: *Automations* in the left sidebar's profile menu, and
  **`Mod+Shift+A`** (rebindable in Settings → Keyboard shortcuts, dispatched through
  the shared `runAppAction` like every other action).
- **A full-screen view inside the window, built like Settings** — an overlay over the
  content region that covers the three panels and the status bar while leaving the
  body **mounted**, so no terminal or PTY is torn down by visiting it. It owns its own
  keys (including Escape) exactly as Settings does. Section rail on the left with the
  same recipe and tokens, so the two screens read as one family.
- **Everything inline.** The only floating surfaces are the shared destructive confirm
  and the folder picker, which is modal by nature — no dialog-driven editing.
- **Overview** leads with what needs attention: active automations the OS is *not*
  actually firing, then what runs next and what just happened.
- **List** with search and grouping by **lead agent / task type / frequency / folder /
  status**, since an automation is rarely one agent and the same set reads differently
  depending on the question. Each row shows the **stack of every agent involved**, plus
  run-now, pause/resume and a ⋯ menu (edit, **create from this**, delete).
- **Editor** as a full page: identity, its own working folder (with the in-app folder
  browser), frequency with a **live preview of the next five runs**, the **step graph**
  and the policy. It validates against the same rules as the backend, so Save explains
  why it is disabled instead of failing on the round trip. A prompt that references a
  step it does not `dependsOn` is flagged with a one-click fix — that is precisely the
  mistake that makes a hand-off arrive empty.
- **Runs** — global history filterable by automation and outcome; each step expands to
  the **prompt as actually sent**, the captured output, the verified exit code, stderr
  and the reason for any refusal (including the precondition's own capture).
- **Templates** — ready-made multi-agent automations (parallel review with a
  consolidated report, cross-provider consensus with a judge, a daily relay that
  continues the previous run via `{{prev.s1.output}}`). Each lands **paused** in the
  editor: a template must never start firing before it has been read.
- **The scheduling badge never flatters**: it states the truth in all four states and,
  when registration failed, shows **the operating system's own message** instead of a
  friendlier one that hides what to fix.
- **Calendar math lives in the frontend** (`automations/schedule.ts`), which is what
  produces the next-runs preview and the local `startBoundary` handed to the backend.
  The backend still does none of it — the OS scheduler remains the authority on *when*.
- 33 new Vitest tests (258 total) over the schedule math (interval anchoring, weekend
  skipping, month boundaries, local-time formatting) and the display logic (grouping,
  multi-tag membership, search, step-id reuse). `svelte-check` clean; full EN/ES i18n.
- Docs: `docs/automations.md` gains a screen section, `architecture/02f` §6 is written
  up (including why the calendar math is where it is), and the `00-index` status row,
  `FOR-DEV.md` and the monorepo `AGENTS.md` note are updated. Reviewed on-device by
  the maintainer; there are still no Svelte component or E2E tests, so the automated
  coverage is the pure logic underneath it.

### Added — Automations: scheduled by the operating system, so they fire with the app closed

- Saving or enabling an automation now **registers a task with the OS's own scheduler**,
  which spawns the headless runner: **Task Scheduler XML** on Windows
  (`schtasks /Create /XML`), a **LaunchAgent** on macOS (`launchctl bootstrap gui/<uid>`),
  a **systemd user timer** on Linux (`systemctl --user enable --now`). All per user,
  **no elevation**. uxnan keeps no clock of its own.
- Two policy fields are **delegated to the OS** instead of being enforced only by our
  runner: `overlap` becomes `MultipleInstancesPolicy` (and equivalents) and `catchUp`
  becomes `StartWhenAvailable` / `Persistent`, so a run whose moment passed while the
  machine was off is recovered rather than lost. An interval is emitted as a repeating
  trigger, the clock-time presets as a **calendar** trigger that stays pinned to the
  wall clock across DST. On systemd a monotonic interval deliberately omits
  `Persistent=`, which only applies to `OnCalendar` — claiming a catch-up that would
  never happen would be a lie in a config file.
- We register full **XML** rather than `schtasks`' short flags because the flags cannot
  express the four things that matter: hidden execution, the multiple-instances policy,
  the execution time limit and missed-run recovery. The document is written as UTF-16
  with a BOM, which Task Scheduler requires.
- **Honest degradation**: if registration fails (unsupported platform, corporate
  policy, permissions) the automation is **still saved**, the returned status carries
  the message the OS actually printed, and it keeps running while uxnan is open. There
  is no state in which an automation looks active without being active. Documented
  caveat: on Windows the task uses `InteractiveToken`, so it fires only while the user
  is logged on — running with the session closed would mean storing their password.
- New **Tauri command surface** (`automations/commands.rs`) holding one invariant so
  the UI never has to remember it: **the stored definition and the OS task always move
  together**. Every mutation returns the resulting scheduler status. "Run now" spawns
  the *same* runner the scheduler spawns, tagged `manual`.
- **Status queries never match on error text.** Telling "no such task" apart from "I
  cannot see the task store" by matching the message is a trap — it is localized, so on
  a Spanish, German or Japanese Windows nothing would match and every automation would
  report as failed (exactly what happened on this machine before the round-trip test
  caught it). The query now probes whether the scheduler responds at all.
- 27 new Rust tests (337 total), including a `#[ignore]`d **round-trip against the real
  Task Scheduler** (`cargo test -- --ignored windows_round_trip`) — the only way to
  catch Windows rejecting the document, since it does so with a message that says
  nothing about the cause. Verified end to end on Windows: a real task launched the
  runner with the app closed and left its run record. macOS and Linux registration is
  built and unit-tested but **not yet validated on real hardware** (`FOR-DEV.md`).

### Fixed — Codex print-mode runs work outside a git repository

- `agentcli::build_args` now passes Codex **`--skip-git-repo-check`**. Codex refuses to
  start outside a Git repository and asks the human to confirm — a prompt nothing can
  answer in print mode, so the run simply failed. Every invocation through this path is
  programmatic, in a directory the user picked, so the interactive guard has nothing to
  protect. Fixes headless Codex steps in the **Global** orchestration workspace and in
  an automation whose working folder is deliberately not a repo; a no-op for AI-commit
  (always a repo). Folder **trust** is a separate decision and is left untouched — the
  automations runner seeds it the same way `mcpinject` already does when launching
  Codex into a workspace.

### Fixed — the project "+" launcher now really opens what you picked in a brand-new worktree

- Creating a worktree from the project card's **"+" → New worktree** with a terminal,
  a profile, one or more agents (or the browser) selected created the worktree and the
  branch **but opened nothing**. The launcher's reset effect (which picks a default
  target and clears the "what to open" selection each time the dialog opens) also read
  `projects.worktreesByRepo` and `projects.activeWorktreePath` as tracked dependencies.
  Creating a worktree changes both — so the effect re-ran **mid-submit**, across the
  `await`, and wiped `selected` before `runActions` could launch it: the loop then
  iterated over an empty list. Verified against Svelte 5.56's scheduler (the effect
  re-ran twice per create).
- `LauncherDialog.svelte` now (a) wraps the reset body in `untrack` so it depends
  **only** on `open`, and (b) **snapshots the selection before the first `await`** and
  launches that snapshot — so nothing that runs during creation can change what opens.
  Selecting an existing worktree as the target was never affected (no `await` in that
  path), and "create only" (nothing selected) is unchanged.

### Added — Pets: animated companions that mirror agent state

- **A new opt-in companion** that floats over the ADE and animates according to what
  the agents are doing, driven straight off the precise hook layer: `working` →
  `running`, `waiting` → `waiting`, `done` → `review`, `blocked` → `failed`, nothing
  reporting → `idle`. A report older than 30 min is treated as stale and ignored, so
  the pet rests instead of miming work that already ended. **Clicking the pet reveals
  the terminal of the agent it is showing**, so it doubles as a shortcut to whatever
  needs you.
- **One pet**, showing the most urgent agent state when several report at once
  (**needs you → blocked → ready → working**).
- **Codex-compatible pet format**, so packs built for that ecosystem (including the
  community galleries) load unmodified: a folder holding `pet.json` (or `avatar.json`)
  plus one spritesheet, with `frame` (default 8 × 9 frames of 192 × 208) and named
  `animations` of row-major frame indices, `fps`, `loop` and `fallback` chains. Every
  field is optional — a pack that is only a spritesheet still animates.
- **Import from `~/.codex/pets` or any folder** (Settings → Pets), listing what was
  found and importing individually or all at once. Import is a **validating copy, not
  a directory clone**: only the manifest and the single spritesheet it references are
  copied, ids are checked against path traversal, `spritesheetPath` must be a bare
  file name beside the manifest, the sheet must be ≤ 24 MiB and sniff as an image, and
  the declared grid is bounded — so an untrusted pack can't drop files into app data.
  The manifest stored on disk is the sanitized one that was parsed.
- **Attribution is explicit.** uxnan bundles exactly one pet — its own, `Uxni`
  (`static/pets/uxni/`). Every other pet is imported by the user and stays its
  author's work; the library and the import dialog say so (the notice in the
  library is dismissible), and each imported pet records its origin, shown under
  its name.
- **Toggle in the sidebar profile menu** ("Show pet", plus a "Choose pet" submenu once
  more than one is installed) and a full **Settings → Pets** section in the General
  group: master switch, corner, size, animate, click-to-focus, the
  library grid with a live preview you can step through each state, and the import
  flow. The pet can also be **dragged anywhere** and snaps to the nearest corner,
  remembering its offset.
- **Cheap and accessible by construction**: the renderer wakes only on real frame
  boundaries (an 8 fps sprite costs 8 wakeups/s, not 60), parks entirely while the
  window is hidden, renders a single still frame under `prefers-reduced-motion` (or
  with *Animate* off), hides itself while Settings is open, and **loads nothing at all
  until pets are enabled**.
- **Fixed: the pet ran non-stop.** The working state was wired to the sheet's
  *travelling* run (row 1) instead of the in-place busy animation (row 7), so the
  pet sprinted for as long as a task lasted. The conventional row map now matches
  the reference implementation exactly, including the `sad`/`bounce`/`wave`/
  `move_*` aliases.
- **Animations settle instead of repeating.** Each state animation is now its
  row played three times *followed by the idle frames*, looping from where idle
  begins — so the pet reacts and then calms down rather than performing a state
  for as long as it lasts. Timing moved from a flat frame rate to **per-frame
  durations**: idle holds its resting poses for 1.68 s and 1.92 s while passing
  through the in-betweens in 0.66 s, one breath every **6.6 s**, where the
  previous flat loop took 1.2 s and read as frantic. State rows keep a longer
  closing frame than they run (the reference's 120/220 ms shape, played at the
  ambient pace — see below).
- **Pet states expire instead of mirroring.** A state is shown for a lifetime
  measured from when the agent *entered* it (busy: 3 min; anything waiting on the
  user: 30 min), so a hook firing on every tool call can't renew it and a long
  task no longer pins the pet to one animation. Same idea as the reference
  implementation's `RUNNING_LIFETIME`.
- **Bigger sizes.** The ladder was 64/96/128/160 px, which left even "extra
  large" smaller than the reference desktop pet at its *middle* setting (~200 px).
  It is now 96/144/200/260 with the default at 144, and the rendered size snaps to
  the ladder so the picker and the pet can never disagree.
- **One ambient pace for every gesture.** The reference's raw row timings
  (120–150 ms a frame) are tuned for a glance at a terminal; beside an idle that
  breathes every 6.6 s they read as a twitch — every Settings preview except
  *Resting* looked too fast to follow, and so did the live pet on any state
  change, poke or first appearance. The derived rows now all play at the
  reference times × 2.4 (`STATE_PACE`), which is the pace the idle decoration
  already played at and was approved at — promoted from a flavour-only stretch
  to *the* pace, so a wave looks identical whether it decorates the idle,
  answers a click, or fires because the agent needs you. A pack that declares
  its own `fps` keeps it. `bounce` also left the resting pool: it is an alias of
  `jumping` (both row 4), so listing both quietly made the hop twice as likely
  as the wave.
- The attention halo behind the pet is gone — the animation carries the state.
- **Idle personality.** The five-state map alone leaves a pet that only ever
  stands or runs — and a pack ships more than five animations (the bundled one
  has eleven). On top of the state's base loop the pet now plays short one-shots
  and returns: it looks around, bounces or hops while resting, **waves for
  attention while it needs you**, turns around while running, sags while blocked.
  A real state change always cancels the flavour, so texture never hides a
  signal; it is disabled in the Settings preview, under `prefers-reduced-motion`
  and with *Animate* off. Scheduling is a pure, unit-tested module
  (`src/lib/pets/personality.ts`).
- The bundled pet is **Uxni**, the real mascot, shipped as an ordinary v2 pack in
  `static/pets/uxni/` — an 8 x 11 sheet whose rows 0–8 hold one animation per
  state (idle, running, waving, jumping, sad, waiting, blocked, celebrating) and
  whose rows 9–10 hold the 16 look-direction poses. It is data, not generated
  art: swapping the mascot means replacing the files in that folder.
- **The pet answers the mouse**, the way the desktop reference does. While
  resting, a v2 pack **watches the cursor**: rows 9–10 of the sheet are a
  16-pose clockwise look loop (22.5° steps, 0° = looking up; neutral/front is
  the pointer deadzone, which rests on idle), and the pet holds the pose facing
  the pointer, lingering a few seconds after it stops. **Clicking pokes it** — a
  jump reaction, on top of the existing jump-to-the-agent click. **Dragging
  carries it**: it holds the v2 looking-down pose (or wiggles through `jumping`
  for packs without look rows) until released. Look maths are a pure,
  unit-tested module (`src/lib/pets/look.ts`).
- **Fixed: any import or delete broke every generated pack's animations.** The
  library is rebuilt on each reload but the spritesheet cache is not, and the
  sheet loader skipped re-deriving the grid and animations for a cached sheet —
  leaving the freshly-parsed pets animation-less, so the renderer fell back to
  **sweeping the entire sheet at 125 ms a frame** (an 11-second flicker through
  every row, look poses included, fast enough that individual poses barely
  registered). A pet now records when its layout is final and the loader
  re-measures fresh objects even when their sheet is cached.
- **Imported packs keep the fields uxnan doesn't interpret.** The validating
  re-write on import dropped unknown manifest fields, including
  `spriteVersionNumber` — without which Codex rejects a v2 pack's 11-row sheet,
  so a pet imported here and copied back to `~/.codex/pets` stopped loading
  there. Unknown fields now round-trip verbatim.
- **Generated packs work without hand-editing.** A `hatch-pet` pack — which is
  what Codex's `/hatch` and the community galleries produce — ships only an id, a
  description and a sheet path: no `frame`, no `animations`, because the layout is
  the format's convention rather than per-pack data. Both are now recovered from
  the image: the grid from its dimensions (sheets differ — v2 is 8 x 11 =
  1536 x 2288, older ones 8 x 9, and assuming would slice every frame at the wrong
  offset), and the animations from the conventional row order with its declared
  per-row frame counts — a row is often partly used (a generated wave is 4 frames
  in an 8-wide grid) and playing the blank remainder makes the pet flicker out of
  existence. A pack that declares either is trusted as-is.
- **The pet floats over the desktop by default.** The pet lives in its **own
  borderless, transparent, always-on-top window** — visible over other apps and
  while uxnan is minimized, like the Codex desktop pet; turning *Settings →
  Pets → Float over the desktop* off keeps it as a layer inside the uxnan
  window instead. It drags anywhere via the OS-native window drag (correct
  across monitors and DPI scales), remembers where it was parked (a spot on an
  unplugged monitor falls back to the primary corner), clicking it still jumps
  to the agent's terminal — with **Bring uxnan to the front on click** as its
  own switch, off by default, so a poke never covers what you are doing unless
  you ask — and it is destroyed with the main window so the app never keeps
  running as nothing but a pet. The window is a thin, stateless renderer fed by
  the main window over Tauri events; it carries its own per-window capability
  (`capabilities/pet.json` — without one, a second window gets no permissions
  and renders empty) and loads by query, per mode (`/?window=pet` in dev,
  `index.html?window=pet` packaged — the static build has no per-route files,
  and the dev server serves routes only at `/`).
- An empty import result **explains itself** instead of only reporting nothing
  found: Codex's own eight pets are compiled into its binary rather than written
  to disk, so `~/.codex/pets` stays empty until you install one
  (`npx codex-pet-cli add <name>`) or create one with `/hatch`. Pointing the
  picker at a plain folder explains what a pet folder looks like instead.
- Backend `src-tauri/src/pets.rs` (+ `pets_list` / `pets_sheet` / `pets_scan` /
  `pets_codex_dir` / `pets_import` / `pets_delete`), persisted `AppSettings.pets`
  (`PetSettings`, off by default), frontend logic in `src/lib/pets/`
  (`manifest` / `animator` / `status`), store `state/pets.svelte.ts`, components
  `PetSprite` / `PetLayer` / `PetsSettings`. Full EN/ES i18n. 9 Rust + 55 Vitest tests
  cover manifest parsing, traversal refusal, import scoping, the `.webp` +
  `avatar.json` shape community packs actually ship, the unknown-field round-trip,
  frame maths, the v2 look poses, idle flavour decay and the state priority.
  Docs: [`docs/pets.md`](docs/pets.md).


### Changed — GitHub: a per-project inline view replaces the full-screen section

- The full-screen GitHub overlay is gone. GitHub now opens **per project** from each
  project card's **⋯ menu → GitHub → Pull Requests / Issues / Actions**, as an **inline
  view that replaces the center + right panels** (`GitHub.svelte`, gated on
  `app.githubInline`) — the **left sidebar and the browser panel stay visible**. It's
  scoped to the opened project (no repo selector), shows only the chosen section, and
  its **close (left) / section switcher / refresh (right)** live in the view's own
  toolbar (not a window-height header). **Activating any worktree closes it** and opens
  the terminal as usual — centralized so every terminal/agent open (`app.openTerminal` /
  `app.launchAgent`, hence the sidebar +, quick commands, agent launch and PR→worktree)
  leaves the view rather than opening a terminal hidden behind it.
- **Overview** was removed. **Account / Session + the GitHub preferences moved to
  Settings → GitHub** (`GithubSettings.svelte`, in the "Workspace" group above Updates).
  The **status-bar GitHub button is now a passive indicator** (notifications + rate-limit
  tooltip, no navigation); the profile-menu "GitHub" item and the **`Ctrl/Cmd+G`**
  shortcut were removed (GitHub is reached from the cards). The right-panel per-worktree
  GitHub tab and all review/merge/protection logic are unchanged; its "big view" buttons
  now open the inline view for the active repo. New state `app.githubInline` /
  `openGithubInline` / `closeGithub`, `SettingsSection` gains `"github"`, `GithubSection`
  is now `pulls | issues | actions`. Docs: `docs/github.md`, `architecture/02a` §3 +
  `02c` §6 + `04`, plus the `FOR-DEV.md` `## Status` entry and the monorepo
  `AGENTS.md` status note (both still described the removed full-screen section).

### Changed — left sidebar: a configurable profile card replaces the GitHub/Settings nav buttons

- The left sidebar's **quick actions** row is now just **Search**. **GitHub** and
  **Settings** moved into a new **profile card pinned to the sidebar footer**
  (`SidebarProfile.svelte`), shadcn-sidebar-footer style: an **avatar, a name and a
  description line**. Clicking it opens a menu **to the right** (bottom-anchored, so it
  never runs off the window) with GitHub · Settings — both keeping their shortcut hints
  — plus **Edit profile**. The GitHub notifications badge moved here too (a dot on the
  avatar + the count on the menu item); the global `Ctrl/Cmd+,` / `Ctrl/Cmd+G` shortcuts
  are unchanged.
- The card is **user-configurable** and persists in `AppSettings.profile`
  (`SidebarProfile`: `name` / `icon` / `description`; frontend-owned shape stored
  opaquely by the backend, absent by default). The **avatar reuses the shared
  `IconPicker` / `EntityIcon`** already used for project-card icons, so it accepts a
  built-in glyph (with an accent color) or a custom image (file or URL). Edited from
  `SidebarProfileDialog.svelte` — the icon applies immediately, name/description on
  save. EN/ES strings under `sidebarProfile.*`.

### Added — "Check remote" (fetch) button in the Changes panel

- The Changes tab header gains a **fetch button** (cloud-download icon) next to the
  existing local **refresh**. Local refresh only re-reads the working tree, so the
  push/pull bar's *behind* count was stale until something else fetched. The new
  button runs `git fetch` for the current branch's remote and re-reads ahead/behind:
  if the remote has new commits it toasts how many and the **Pull** button appears
  (via the ahead/behind sync bar), otherwise it toasts **"Everything is up to date"**.
  Read-only — it never touches the working tree. New Tauri command `git_fetch`
  (`git::fetch_remote` → refreshed `WorktreeStatus`), `gitFetch` API wrapper, a
  `git.fetching` store flag (also gating the live status listener), and EN/ES strings
  (`rightPanel.fetchRemote`, `toast.fetchUpToDate`, `toast.fetchBehind*`).

### Fixed — the curated Claude model list had drifted behind the bridge's

- `CLAUDE_MODELS` (`src-tauri/src/agentcli.rs`), which fills the model pickers for
  AI commit messages and AI PR bodies, now offers **Opus 5** and **Sonnet 5**, and
  lists newest/most capable first (Fable 5 had drifted to the bottom of the array).
  Claude Code has no list-models command, so this table is hand-kept — and it is a
  **twin** of the bridge's curated list, which had gained Sonnet 5 while this one
  had not. **Opus 4.5** and **Sonnet 4.5** were added on top (both still accepted
  by the CLI), so the two lists now hold the same ten models in the same order.
- The rule that the two lists must be updated **together** is now written down at
  every site that matters: the `CLAUDE_MODELS` doc comment, a new *"Curated model
  lists (Claude & Gemini)"* section in [`docs/agent-launch.md`](docs/agent-launch.md)
  (which also covers the equivalent Gemini pair), and the repo-wide `AGENTS.md`
  documentation checklist. Ids stay canonical — no date suffixes, no `…[1m]`/`…-fast`
  routing variants and no bare aliases, so a generated message stays reproducible.

### Added — experimental macOS installer (Intel + Apple Silicon)

- The release pipeline now builds an **experimental, unsigned macOS build**: two
  separate DMGs, one per architecture (`aarch64-apple-darwin` Apple Silicon,
  `x86_64-apple-darwin` Intel), each **ad-hoc-signed**
  (`bundle.macOS.signingIdentity "-"`, `hardenedRuntime false`,
  `minimumSystemVersion 11.0`) so the Apple Silicon binary runs at all — **no Apple
  Developer account needed**. It is **not notarized**, so users clear Gatekeeper
  once by hand; a new [macOS install guide](docs/install-macos.md) documents the
  non-technical / technical / advanced paths, and the root + desktop READMEs flag
  it as experimental and invite issues/PRs (self-build stays supported).

### Fixed — macOS CLI detection under a Finder/Dock launch

- A macOS app launched from Finder inherits `launchd`'s minimal `PATH`, so Homebrew
  (`/opt/homebrew` on Apple Silicon, `/usr/local` on Intel), npm globals, node
  version managers and `~/.local/bin` were invisible — agent CLIs, `gh`, `git` and
  CLI editors all reported "not installed" although present. A new `path_env` module
  enriches the process `PATH` once at startup (macOS only) from the user's
  login+interactive shell (time-bounded so a slow rc can't hang launch) plus
  well-known directories, so detection and every PTY shell find the user's tools.
  The seeded terminal profile is now a real login shell (`-l`) and `default_shell()`
  falls back to `zsh` on macOS instead of `/bin/bash`.

### Changed — CI verifies macOS; the release builds it

- `verify-desktop.yml` is parameterized with an `os-list` input; desktop CI now also
  verifies on the Apple Silicon runner (`macos-14`) so a Mac-only regression surfaces
  on PRs, while the **release gate stays on Linux + Windows**. The release build
  matrix adds both macOS legs on Apple Silicon runners — the Intel (`x86_64`) DMG is
  **cross-compiled** since GitHub's Intel runners are being retired — with
  `fail-fast: false`, so a failing mac leg never drops the Windows/Linux artifacts.
  +5 Rust tests (266 total).

### Fixed — theme-tinted, text-shaped editor text selection

- Selecting text in the file editor / diff no longer paints an opaque, full-width block
  that hid the glyphs. It now uses the **native (text-shaped) selection** that follows
  the text and wraps at line ends — like VSCode — instead of the full-width rectangles
  `drawSelection()` drew (which is removed from the editor; the caret is now the native
  one, coloured via `caret-color`). The band is **tinted from the theme's `--primary`**
  at low alpha with **`color: inherit`**, so it inherits a custom theme's colour, stays
  translucent, and never recolours or hides selected text on any theme. Applied to the
  editor, the diff, and an app-wide `::selection` (inputs, etc.); terminals keep their
  own selection.

### Changed — rename is inline in the tree too

- Renaming a file/folder (F2 or the context menu) now edits the name **in place** in
  the tree instead of opening a modal: the row becomes an input with the basename
  pre-selected — Enter/Esc/blur confirm/cancel and a backend error shows inline. It
  shares the exact field of the inline create, now extracted as a reusable
  `TreeInlineInput`; the old `FileNamePromptDialog` is removed. Delete still uses the
  shared destructive confirm dialog.

### Added — file-tree keyboard shortcuts

- With a file/folder selected in the tree, **F2** renames and **Delete** (or
  **Cmd+Backspace** on macOS) moves it to the OS trash — reusing the same rename
  dialog and destructive confirm as the row context menu. **Enter / Space** open a
  file or toggle a folder (native to the focused row `<button>`). The rename/delete
  keys never fire while typing in the search box or an inline create draft.

### Changed — VSCode-style file-tree focus & clearable selection

- Opening (or switching to) a file tab no longer auto-focuses the CodeMirror editor;
  focus stays where it was — e.g. on the file tree — so **Esc** deselects and the tree
  stays keyboard-operable. Click into the editor to place the cursor and start editing
  (VSCode-style). Global shortcuts (Ctrl+Tab tab-cycling, Ctrl+W, …) are unaffected:
  they run from a window-level handler regardless of which pane has focus.
- The file-tree row highlight now tracks the **selection** (the last-clicked row)
  rather than "open in a tab", so **Esc** or a click on the empty area actually clears
  it and several open files no longer all read as selected. Being open in a tab is now
  only a subtle bold hint, not a persistent background highlight.

### Added — VSCode-style inline file/folder creation

- **Inline create in the file tree.** "New file" / "New folder" no longer open a
  modal: an editable row is inserted at the creation site inside the tree
  (`FileTreeDraftRow.svelte`) — type the name, Enter confirms, Esc cancels, blur
  confirms when valid, and a failed create shows the backend error inline. The name
  may be an **intercalated path** (`folder/file.js`), which creates the intermediate
  folders (`mkdir -p` style, reusing existing ones) without clobbering the leaf.
  Being inline, it also sidesteps the bits-ui body pointer-lock the modal dialog had
  to dance around.
- **Create from the toolbar.** The header **"…"** menu now offers New file / New
  folder, so a new entry can be made even when a large tree leaves no empty space to
  right-click. The target follows VSCode: the selected folder (or a selected file's
  parent), else the worktree root. The last-clicked row is highlighted
  (`fileTree.selectedEntry`).
- **Deselect + root actions (VSCode-style).** Pressing **Esc** clears the file-tree
  selection, and the **empty area below the tree** is now interactive: a click clears
  the selection, and a right-click opens **project-root actions** (New file / New
  folder at the worktree root, Reveal, Collapse all) — so the root is reachable even
  when a large tree leaves no row-free space to right-click.
- Backend: `fs_create_file` / `fs_create_dir` now accept a relative intercalated
  path (creating the intermediate folders; leaf no-clobber; guarded against `..`,
  empty segments, `\`, and escaping the base directory). Rename keeps the bare-name
  guard (`validate_bare_name`).

### Fixed — a right-click (or mere focus) no longer switches tabs

- **Right-panel & other bits-ui tabs.** The shared `Tabs` wrapper now defaults to
  `activationMode="manual"`, so a tab activates only on left-click / Enter / Space —
  never on focus. On Windows a right-click *focuses* the trigger button, and bits-ui's
  default "automatic" mode switched the tab on that focus; now it doesn't. This is
  what made the Files / Changes / History / GitHub right-panel tabs change on
  right-click. Any tab set can still opt back in via `activationMode`.
- **Terminal / file (center) tabs.** A right-click on a center tab now only opens its
  context menu (whose actions target the clicked tab by id) instead of activating the
  tab first — so right-click + Close on a background tab never flips to it. Selecting
  a tab is left-click only. Uniform across Windows, Linux and macOS.

### Added — flexible worktree creation & safe, opt-in removal

- **New worktree — two modes.** The creation form now has a **New branch** /
  **Existing branch** toggle. *New branch* keeps the base-branch picker and adds a
  **generate** button that fills a friendly, collision-proof name
  (`wt/<adjective>-<noun>`). *Existing branch* checks out **any local or remote
  branch** into an isolated worktree (a remote-only branch gets a local tracking
  branch); branches already checked out elsewhere are shown disabled. The whole
  form is a **shared `WorktreeCreateFields` component**, so it is identical in the
  **dedicated New-worktree dialog** and the **project "+" launcher** (they can no
  longer drift). Backend: `worktree_create` gains `fromExisting`; `branch_list`
  now returns `remoteBranches`; `git::add_worktree_from_existing` handles both
  local and remote-only checkout.
- **New worktree — optional custom location.** A collapsible *Location* section lets
  you edit the target path or **browse** to a parent folder; left untouched, the
  worktree still lands in the automatic sibling location. `worktree_create` gains an
  optional absolute `path` (validated + normalized), and returns git's own listing
  of the created worktree so a custom path lines up with the workspace key.
- **Worktree removal is worktree-only by default.** Removing a worktree no longer
  deletes its branch behind your back. The confirm dialog offers opt-in
  **Delete local branch** (safe `-d`, with a **Force** for unmerged commits and the
  squash-merge safety net preserved) and **Delete remote branch** (`origin/<branch>`,
  shown only when it exists). Backend `worktree_remove` takes a `cleanup`
  (`deleteLocal` / `forceLocal` / `deleteRemote`); `RemoveOutcome` now reports each
  branch's fate (deleted / squash-merged / kept-unmerged / remote error).
- **In-app folder browser — refresh + live change detection.** The shared folder
  browser (extracted as `DirectoryBrowser`, reused by "Add project" and the new
  worktree-location picker) gained a **manual refresh** button and a **live
  filesystem watch** (`browse_set_watch` → `browse:changed`), so a folder created
  or removed in the browsed directory appears without navigating away and back.

### Changed — asynchronous actions now show in-place progress

- Added the shadcn-svelte `Spinner` primitive and a consistent pending-action
  pattern: the control that started a longer filesystem, Git, GitHub, agent-hook,
  theme, or project operation is disabled, keeps a stable compact footprint, and
  shows an inline spinner with its existing localized progress label.
- Applied the pattern to shared destructive confirmations and the create, add,
  rename, save, import, stage/unstage, commit, push/pull, hook-management, and
  GitHub action surfaces. Multi-action views now retain the pending operation's
  identity so unrelated disabled controls do not appear to be running too.

### Added — configurable terminal scrollback

- Per-terminal scrollback (retained, scrollable output) is now a setting
  (**Settings → Terminal → Scrollback**, 1,000–200,000 lines) instead of a fixed
  5,000-line cap, and the default is raised to **20,000**. Verbose agent CLIs
  (e.g. Codex) could silently drop the start of a long session once past the old
  cap — you'd switch tab/app and come back to find the top of the transcript
  gone; the higher default plus the knob fix that. Changing it applies to new
  terminals and live-updates open ones, and the sleep/wake scrollback snapshot
  grew to match (`src/lib/terminal/scrollback.ts`).

### Added — Windows junction / Redirection-Guard guidance

- A command that traverses a symlink/junction (npm-workspace links in
  `node_modules`, OneDrive Files On-Demand placeholders) can fail *inside* a
  Uxnan terminal with `os error 448` ("untrusted mount point") / `errno -4094`
  while it works in a standalone shell — Windows' redirection-trust mitigation,
  inherited by the app's child processes. Uxnan now **detects** the failure and
  shows a one-time toast guiding you to the fix (move the project to a local path
  outside OneDrive, e.g. `C:\dev\…`). Uxnan does **not** sandbox the shell and does
  **not** relax the OS mitigation (`src/lib/terminal/windowsJunctionGuard.ts`); see
  [`docs/windows-junctions.md`](docs/windows-junctions.md). A structural
  alternative (spawning PTYs off the WebView2 host) is tracked in `FOR-DEV.md`.

## [0.0.18] - 2026-07-19

### Fixed — agent session resume now works end-to-end

- **The captured session never reached the tabs.** The backend captured every
  provider session id correctly (verified against the live server), but the
  `agent:status-changed` event it broadcasts was built field-by-field and
  omitted `session` — so the frontend never stamped the owning tab, restored
  tabs had nothing to resume (a dead snapshot over a bare shell), and waking
  re-fired the tab's **original** launch command, silently starting a
  brand-new agent conversation. The event now mirrors the cached entry, with
  a regression test pinning the field.
- **OpenCode and Pi reporters now forward their session identity.** The
  OpenCode plugin attaches the ROOT session's `sessionID` to every state event
  it reports (a sub-agent child session can never overwrite it), enabling
  `opencode --session <id>` on restore/wake. The Pi extension sniffs explicit
  session fields (`session_id`/`session_file` spellings, or a dedicated
  `session` object — never a generic `.id`) from its event payloads and rides
  them on every report, enabling `pi --session <file|id>`. `conversation-id`
  joined the server's accepted id spellings.
- **Waking a tab without a resumable session no longer relaunches the agent
  fresh.** The leftover one-shot launch command (agent launch / quick command)
  is cleared on wake instead of re-firing into the new pane.
- **No more "two sessions stacked" on resume.** When a resume auto-runs, the
  pane skips the old-screen replay — the relaunched TUI redraws its own
  conversation. The replay (with its dim divider) remains for plain shells
  and for pre-typed-only resumes, where the old screen is useful context.

## [0.0.17] - 2026-07-18

### Fixed — a restored session now re-binds to its project at boot

- **Restoring terminals no longer leaves the app half-selected.** The persisted
  layout's active workspace used to come back on screen (shells respawned at
  their old cwd) while the sidebar selection stayed empty, so the git panel,
  fs watcher, GitHub context and agent targeting all ran against nothing until
  a manual click. On boot the app now loads the worktree world first and
  re-binds the restored workspace through the same path a sidebar click takes
  — selection, watchers and launch targeting follow with zero clicks.
- **Stale terminal workspaces are purged at boot.** Workspace keys whose
  worktree folder no longer exists on disk (removed in some earlier session)
  used to pile up in the persisted layout forever; the boot reconciler drops
  them. Surviving keys are re-spelled to the canonical (git-emitted) path, so
  a path-separator/case difference can no longer split one folder into two
  workspaces (`src/lib/pathid.ts` is the shared path-identity helper).
- **Boot no longer respawns every saved workspace's shells at once.** Only the
  active workspace mounts (and spawns) at startup; background workspaces mount
  on first activation. Boot cost scales with the workspace you're looking at,
  not the whole saved session.

### Added — workspace sleep/wake, live-space indicators, scrollback restore

- **Sleep workspace** (worktree context menu, or `Mod+Shift+Z` on the active
  workspace): stops every terminal's process and frees its renderer memory
  while keeping all tabs, splits and titles in place. Each terminal's parsed
  screen + last 1 000 scrollback lines are serialized first
  (`@xterm/addon-serialize` — parsed cells, never raw PTY bytes). Sleeping a
  workspace with a *working* agent asks for explicit confirmation (the
  keyboard shortcut declines instead and says so). Waking — automatic when the
  workspace is activated, or via the in-pane button — respawns each shell at
  its cwd with the previous screen replayed above a dim divider.
- **Scrollback survives restarts.** On window close (and on every sleep) the
  serialized screens are written to a `terminal-buffers.json` sidecar next to
  `state.json` (atomic write; snapshots stay off the debounced state hot
  path). A restored terminal replays its previous session's screen before the
  fresh shell prompt.
- **Live-space indicators**: project cards and worktree rows show a small
  terminal count while a workspace has open terminals, dimmed with a moon
  glyph when the workspace is asleep.

### Added — agent CLI sessions can be resumed after a restart or wake

- The local hook server now captures each agent's **provider session id** (and
  session/transcript file, when reported) from the hook payloads it already
  receives, sanitized as hostile input at ingestion (bounded length/charset,
  no option injection) and cached with the agent state (TTL-pruned as before).
  Session ids are identifiers, not credentials.
- A terminal tab that hosted an agent session remembers it with the layout.
  When that tab comes back — app restart or workspace wake — the workspace
  returns **as it was, TUIs included**: if the agent was still running when
  the app closed (or the workspace slept), the CLI's resume command
  **auto-runs** in the respawned shell and the conversation reopens by
  itself; if the agent had already exited (tracked live via process
  detection), the command is only **pre-typed** — one Enter reopens it,
  anything else dismisses it. Verified resume entry points:
  `claude --resume <id>`, `codex resume <id>`, `opencode --session <id>`,
  `pi --session <file|id>`. Gemini CLI exposes no session resume today
  (captured, not offered); Zero is not wired (no verified resume command).

### Fixed — the file editor rendered unstyled (oversized line numbers, invisible content) in packaged builds

- **Opening a file's Edit view in a packaged build showed only giant, stacked
  line numbers and no content** (Markdown preview and the diff views were fine,
  and the bug never reproduced under `tauri dev`). Root cause: the main window
  ships a Content-Security-Policy with `style-src 'self' 'unsafe-inline'`, but
  `app.security.dangerousDisableAssetCspModification` was unset, so at build time
  Tauri appended a style **nonce** (and style hashes) to `style-src`. Per the CSP
  spec, once a `style-src` directive carries a nonce/hash source the browser
  **ignores `'unsafe-inline'`** — which silently voided the very allowance the app
  relies on. The file editor is CodeMirror 6, which injects **all** of its
  structural and theme CSS at runtime as a plain, non-nonced `<style>` tag
  (`style-mod`), so every editor style was blocked in production: the gutter
  rendered as oversized stacked line numbers and the content was invisible. The
  terminal (xterm), Markdown preview and diff views use compiled static CSS served
  under `'self'`, so they were unaffected; in `tauri dev` no CSP applies, hence it
  was invisible during development. Fix: `tauri.conf.json` → `app.security` now
  sets `"dangerousDisableAssetCspModification": ["style-src"]`, exempting **only**
  `style-src` from Tauri's build-time modification so the declared
  `'unsafe-inline'` is what actually ships. `script-src` keeps its full nonce
  hardening (it is not in the exempt list), and no CSP source was widened — the
  policy shipped is exactly the one authored.

### Fixed — an orphaned modal lock could freeze the whole window to the mouse

- **A modal layer torn down without its cleanup — classically a dialog opened from
  a dropdown/context-menu item — could leave `document.body` stuck at
  `pointer-events: none` with no owner.** Every click then died at `<body>` while
  the keyboard kept working, and only killing the process recovered (losing any
  un-flushed work and every live agent conversation). This is the well-documented
  bits-ui/Radix "orphaned body pointer-lock" race: the dialog captures the closing
  menu's `pointer-events: none` as the body's "initial" style and faithfully
  restores it forever on close. Two defenses now ship. (1) An **app-level guard**
  (`$lib/utils/pointerLock`, installed in the root layout) registers a
  capture-phase `pointerdown` watchdog: on the first click during such a freeze it
  detects that the body lock has no open-modal (`[data-state="open"]`) owner and —
  after a short re-check that outlives the library's own ~24 ms cleanup window —
  clears the inline `pointer-events`, so the first click heals the app and the
  second lands normally. It never touches any other style (bits-ui still owns the
  scroll-lock restore) and is idle until an actual freeze. (2) The **menu→dialog
  flows now defer the dialog open past the menu's close** (project card, worktree
  and branch row actions, file-tree context menu), and the New-worktree dialog can
  no longer be unmounted while open — so the race is also prevented at the source.


## [0.0.16] - 2026-07-18

### Fixed — the window's Close (✕) button now actually closes the app

- **Clicking Close (or otherwise requesting a window close) left the window open.**
  The flush-on-close handler (`app.svelte.ts`) calls `getCurrentWindow().destroy()`
  after flushing pending writes, but the Tauri capability set
  (`src-tauri/capabilities/default.json`) granted `core:window:allow-close` and
  **not** `core:window:allow-destroy` — so `destroy()` was rejected by the
  permission layer and the window stayed open (the `close()` still fired
  `onCloseRequested`, which `preventDefault()`s, so nothing ever closed it). Added
  the missing `core:window:allow-destroy` permission. This shipped with the
  flush-on-close change (whose manual QA was skipped in a headless env); it is now
  exercised. Additionally hardened the handler: the flush is now bounded by a short
  deadline (`Promise.race`), so even a persist write that never resolves can no
  longer keep the window from reaching `destroy()`.

### Added — "Open with" external editors & IDEs

- **Every workspace and file menu now has an "Open with →" submenu** that launches
  the target folder/file in an external editor or IDE: the project card's ⋯ menu
  and the right-click menu on branches/worktrees (`RowActionsMenu`), plus the
  right-panel **Files** tab's "More actions" menu and each file-tree entry's
  right-click menu (`FileTreeContextMenu`). Installed GUI editors are **detected
  automatically** on `PATH` (VS Code + Insiders/VSCodium, Cursor, Windsurf, Zed,
  Sublime Text, Fleet, the JetBrains IDEs, Android Studio, Nova) via a new native
  `editors_detect` command (`src-tauri/src/editors.rs`, a pure `which` probe over a
  known catalog **plus a per-OS install-location scan** — so an editor is found
  even when its CLI isn't on `PATH` (which is the common case): Windows checks the
  known `Program Files` / per-user install paths, macOS scans `/Applications` +
  `~/Applications` for the `.app` bundle). Launching goes through a new
  `open_in_editor` command with **no console flash**: on Windows a native `.exe` is
  spawned directly and windowless while a bare CLI name (a `.cmd`/`.bat` shim like
  `code.cmd`) runs under a windowless `cmd /C`; macOS uses `open -a <App>`;
  elsewhere the command is spawned directly. **Text files** additionally offer the
  OS's native text editor (Notepad / TextEdit / a detected Linux editor, via
  `native_text_editor`), and a **Browse…** button in Settings adds any application
  from a native file picker (`@tauri-apps/plugin-dialog`). A new
  **Settings → Open with** pane lets the user hide any detected editor and add
  **custom editors** (name + launch command + optional args), persisted in
  `AppSettings.openWith` (`OpenWithSettings` / `ExternalEditor`). **Editor icons**:
  each menu entry shows the editor's **favicon** (best-effort, fetched once from its
  known website via the existing `image_fetch_data_url` and cached for the session)
  with a generic glyph fallback, and any editor's icon can be **overridden** with a
  built-in glyph or an uploaded image / SVG through the shared `IconPicker`
  (`ExternalEditor.icon` / `OpenWithSettings.detectedIcons`). Shared submenu
  component `OpenWith.svelte` (works in both dropdown and context menus) + the
  `openWith` store cache the detected list + favicons for the session. Completes the
  "Open with" `FOR-DEV` item. 10 backend tests (`editors.rs`) + 2 `openWith`
  settings serde round-trip tests (`model.rs`); the Rust suite is now **251 tests**.

### Changed — right panel floors at its tab strip, and the launcher "what to open" selector no longer lingers open

- **The right panel can no longer be dragged narrower than its own tab strip.** Its
  minimum width is now the **measured** intrinsic width of the tab row
  (Files / Changes / History / GitHub), so the four tabs always fit — no clipping
  or horizontal scroll — regardless of the UI language or whether the GitHub tab is
  shown. At exactly that minimum the strip fills the panel edge-to-edge, so the
  tabs read as centered; dragging the panel wider leaves them left-aligned. The
  floor is measured live in `RightPanel.svelte` and published through a small
  `rightPanel` layout store that the shell (`+page.svelte`) reads as the resize
  minimum (replacing the old fixed `300 px`).
- **The launcher's ("+") "What to open" picker no longer stays/re-expands after a
  selection.** Picking a terminal/agent/browser closes the popover instead of
  keeping it open, so a single-item launch doesn't force a click elsewhere (which
  risked closing the whole dialog) to dismiss it; reopen the picker to add more.
  Implemented as an opt-in `closeOnSelect` on the shared `MultiSelect` component,
  enabled by `LauncherDialog`.
### Security — main-window CSP + an http(s)-only integrated browser (defense-in-depth)

Two layered-defense hardenings around the webviews. Neither closes an active
break — Svelte auto-escaping already prevents HTML injection (`markdown.ts`
renders without `{@html}`; no `innerHTML`/`eval` anywhere) and the browser window
has no IPC (`capabilities` scope it to `["main"]`) — but each adds a cheap second
layer:

- **The main window now ships a Content-Security-Policy.** The privileged window
  renders agent-controlled text (hook `prompt`/`tool`/`summary`, transcript
  previews, orchestration MCP report text) *and* holds the full Tauri command
  surface (`fs_*`, `pty_*`, `git_*`), yet previously ran with `csp: null` — so
  auto-escaping was the *only* barrier against a future `{@html}` regression or a
  compromised UI dependency escalating to local file read/write + PTY spawn. It
  now enforces `default-src 'self'`, with `img-src` / `style-src` / `connect-src`
  widened only as far as the app truly needs (`data:`/`blob:`/`asset:` icons and
  image previews, inline Tailwind/Svelte `<style>`, the Tauri `ipc:` bridge) and
  `object-src` / `frame-src` set to `'none'`. `script-src` stays `'self'` — no
  `'unsafe-inline'`, no `'unsafe-eval'`, no remote origins.
- **The integrated browser only loads http(s) URLs.** Both entry points — the
  open/navigate commands and in-page navigations (`on_navigation`) — now refuse
  any non-`http(s)` scheme (`BROWSER_BAD_URL`), so an agent (via the browser MCP
  or the `$BROWSER`/`/browser` route) or an open redirect can no longer steer the
  docked window onto a `file:`, `tauri:`, `data:` or `javascript:` origin. The
  window's IPC isolation was already correct; this keeps it off local/privileged
  origins entirely, and is the boundary a future `browser_evaluate` tool would
  rely on.

### Changed — bounded the always-on backend watchers and the icon fetch

Three always-on resource drains were trimmed, each behavior-preserving:

- **The 3 s git watcher scans the working tree once per tick (was twice).** It
  previously ran two full `repo.statuses()` walks — the expensive part, with
  untracked recursion and rename detection — one for the file list
  (`status_files`) and one for the summary (`worktree_status`), even though the
  summary's `dirty` count is just the file list's length. A new
  `git::status_with_summary` (fast path `gitfast::status_with_summary`, with the
  same `git2`→CLI fallback shape as the standalone wrappers) returns the file
  list and the ahead/behind summary from a single scan, halving the watcher's
  git cost. The on-demand `git_status` command path is unchanged.
- **The 2 s agent process scan pauses while the window is unfocused.** It
  refreshed the whole OS process table *with command lines* every 2 s while any
  terminal was live — even backgrounded. It now honors the same `focused` gate
  the git watcher already had (re-scanning on the first tick after focus
  returns), and the blocking, syscall-heavy `sysinfo` refresh now runs on a
  blocking thread (`spawn_blocking`) instead of stalling a Tokio worker.
- **Icon fetches from URLs are time- and size-bounded.** `image_fetch_data_url`
  now builds its client with a 15 s timeout (matching the usage-stats client)
  and streams the response body chunk-by-chunk, enforcing the 5 MiB cap as it
  grows — so a server that lies about (or omits) `Content-Length` can no longer
  hang the command or balloon memory.

### Security — hardened the local hook/MCP server (defense-in-depth)

The in-process `axum` server (loopback, ephemeral port) that serves the
agent-status hook (`/hook`), the in-app browser route (`/browser`) and the
browser-control MCP endpoint (`/mcp`) gained four defense-in-depth hardenings.
None fixed an active break — the posture was already loopback-bound, with a
122-bit per-launch token that's never written to disk — but each closes a gap:

- **Constant-time token comparison.** The shared per-launch token is now checked
  by comparing SHA-256 digests of both sides (`hooks::token_eq`, reused by the
  MCP authorizer) instead of `==` on the raw secret, removing the short-circuit
  timing side channel. `sha2` was already a dependency (Codex trust hashing), so
  no new crate.
- **Loopback `Host`/`Origin` gate.** Every state-changing route now rejects a
  request whose `Host` isn't absent-or-loopback or whose `Origin` isn't
  absent-or-a-loopback-`http(s)`-origin (`403`), before the token check — an
  explicit guard against browser-driven CSRF / DNS-rebinding that no longer
  depends on the token or CORS-preflight behavior.
- **Transcript-path constraint.** A Claude `done` report's `transcript_path` is
  now dereferenced only when it is a `.jsonl` file that canonicalizes to inside
  the user's `~/.claude` home; any other path (a `..` traversal, a wrong
  extension, an arbitrary readable file) is skipped and the report still
  succeeds without the preview.
- **Escaped reporter command interpolations.** The generated Codex (POSIX) and
  Gemini reporter command strings now escape the app-data script path
  (POSIX single-quote `'\''` for Codex; `\"` + newline-strip for Gemini), so a
  `'`/`"` in the path (a home-dir edge case) can no longer break out of the
  quoting. Quote-free paths are byte-identical to before, so installed Codex
  hooks keep their reproduced `trusted_hash`.

### Fixed — hunk-level `git apply` can't stall on a large failing patch

- **`git apply` (hunk staging, hunk unstage and hunk discard) now drains git's
  output while feeding the patch on stdin**, instead of writing the whole patch
  to completion and only then waiting for the process. On a chatty rejection (a
  large patch git refuses with a lot of stderr), the old order could block: we
  blocked writing a full stdin pipe while git blocked writing a full stderr
  pipe. The stdin write and the process wait now run concurrently
  (`tokio::join!`, `git.rs::apply_patch`), so stdin drains as git reads it and
  git's output is consumed as it's produced.

### Added — the destructive git mutation paths are now under test

- **Staging, discard, hunk-apply and commit in the git CLI layer
  (`git.rs`) have direct tests** — previously only its parsers were covered.
  Twelve `#[tokio::test]`s drive the real `git` binary against throwaway repos to
  pin today's behavior: `stage`/`unstage` (single file + all), tracked-file
  restore-to-`HEAD` and untracked-file delete discard, the four documented
  `apply_patch` `cached`/`reverse` combinations (stage / unstage / discard a
  hunk, plus an invalid-patch error), and `commit` (message, `--amend` keeps the
  commit count, sign-off trailer, empty-index error). This guards the app's most
  destructive git surface against a silent argument-mapping regression. The
  backend suite is now **239 tests** (was 217 — 12 added here, 6 from the
  hook/MCP hardening above, 1 from the watcher change above, 3 from the browser
  scheme gate above).

### Fixed — debounced saves survive a window close, and a startup error can't wipe a restored layout

- **Pending (debounced) saves of the terminal layout, orchestration runs,
  workspace-recency stamps and typed Settings edits are now flushed when the
  window closes**, so a split, a tab move, a run edit, a workspace switch or a
  Settings field typed within the debounce window right before quitting is no
  longer silently lost. A small flush registry
  (`src/lib/state/flushRegistry.ts`) lets every debounced-persist site force its
  pending write, and the main window's `onCloseRequested` handler holds the close
  (`preventDefault`), runs every registered flush, then closes for real
  (`destroy`). The web preview (no Tauri window) is unaffected — its debounced
  writes stay best-effort. Previously nothing listened for the window close and
  `TerminalArea`'s `onDestroy` merely *cleared* the pending timer, dropping the
  write.
- **A startup error can no longer replace an already-restored terminal layout
  with the default.** `app.init()` now tracks whether the layout was restored and
  only falls back to the default when the restore itself failed; a throw *after* a
  successful restore previously wiped the layout, which the debounced persist then
  wrote to disk permanently.

### Fixed — stale Git status responses cannot overwrite the active worktree

- **Changes panel: a slow status response from a previously selected worktree
  can no longer overwrite the list (or drive staging actions) for the current
  one.**

### Fixed — browser-MCP config injection can no longer clobber a user's CLI configs

- **The MCP config injector now writes each agent CLI's user-global config
  atomically and skips (never overwrites) a config it cannot read or parse.**
  Previously, when a CLI config (`~/.claude.json`, `~/.gemini/settings.json`,
  `~/.config/opencode/opencode.json`, `~/.codex/config.toml`) failed to read or
  parse, `write_entry`/`undo_entry` (`src-tauri/src/mcpinject.rs`) silently fell
  back to an empty document and wrote a one-key stub back — destroying the user's
  settings, MCP servers and account/project state (a parse failure is realistic:
  the CLIs write these files concurrently, so a read can catch one mid-write).
  The write was also a plain truncate-then-write that a crash or a concurrent CLI
  write could corrupt. Now both paths route through an atomic temp+rename+`.bak`
  helper (`agent_hooks::write_json_atomic` for JSON, a new sibling
  `write_text_atomic` for the Codex TOML), and a config that exists but can't be
  read or parsed is left **untouched** — the agent is simply skipped for that
  session (injection is documented best-effort). The Codex branch is gated on a
  successful TOML parse too, since `toml_codex` would otherwise rebuild from an
  empty document. Covered by 7 new regression tests in `mcpinject.rs`; the backend
  suite is now **217 tests**.

### Fixed — shell painting at wrong rows/columns: the spawn/resize race is gone

- **A fresh terminal could come up with ConPTY believing xterm's default 80×24
  grid while the pane really measured e.g. 147×40 — and stay that way.** Symptoms
  (intermittent, per-tab): PowerShell painting its prompt/edit line mid-screen,
  `dir` output overlaying earlier rows, short file names written over long ones
  ("CLAUDE.mdONDUCT.md"), doubled headers, stacked partial prompts. Root cause: the
  first fit settles on an animation frame while `pty_create` is still in flight;
  the fit's `pty_resize` then hit **NotFound** (session not registered yet), the
  error was swallowed, **and the change-dedupe recorded the size as sent** — so
  the correction was never retried and the shell stayed on the wrong grid until
  something else happened to resize the pane (which is why switching tabs
  sometimes "fixed" it). This race predates the instance refactor; it is now
  removed by construction, with grid syncing confined to one race-free path
  (`requestPtyResize` in `src/lib/terminal/instances.ts`): a resize is **never
  sent before the PTY exists** (pre-spawn requests are stashed as the desired
  grid and flushed the moment `pty_create` returns), a **failed resize can never
  poison the dedupe** (the known-grid resets so the next fit retries), and a
  visible pane now **fits synchronously before spawning**, so the PTY is born at
  the real settled grid and the shell's very first prompt is laid out for the
  grid the user actually sees.

### Fixed — terminal glyph corruption: never clear the shared WebGL texture atlas

- **Text in a terminal no longer mutates into same-length gibberish ("memoria" →
  "mamoria", "release" → "rn,ease") while other panes are revealed.** Root cause,
  verified in the installed xterm 6.0.0 / addon-webgl 0.19.0 sources: xterm keeps
  **one shared glyph texture atlas per font config** across every terminal with that
  config (`CharAtlasCache` — still shared in 6.0), and `clearTextureAtlas()` clears
  those shared pages while resyncing **only the calling terminal's** render model
  (`TextureAtlas.clearTexture` never sets `_requestClearModel`, unlike the
  page-merge path that #4480 fixed). `Terminal.svelte` called it on **every
  hidden→visible reveal**, so any co-visible terminal (splits / multiple regions)
  kept per-cell references into the recycled pages and permanently drew the wrong
  glyphs in every row it doesn't repaint — precisely a full-screen agent's
  scrolled-off transcript, while its constantly-redrawn input area stayed clean.
  The clear is **removed** (not conditioned): glyph bitmaps can't go stale while a
  pane is hidden, and a reveal already gets a fresh render model (new WebGL
  attach) or a full-viewport `refresh`. The atlas is now managed exclusively by
  xterm. (`src/lib/components/Terminal.svelte`.)

### Changed — terminal panes re-parent one live xterm; raw-output snapshot/replay removed

- **A terminal's xterm now lives as long as its tab.** Instances (buffer, parser
  state, scrollback, addons, Kitty/CSI-u keyboard state, PTY event wiring) are kept
  in a registry keyed by terminal id (`src/lib/terminal/instances.ts`) — the VS Code
  model. `Terminal.svelte` is now purely the *view*: on mount it **adopts** the
  instance (re-parents its DOM element into the pane) and on unmount it **parks** it;
  the instance is disposed only when the tab no longer exists in any workspace.
  Dragging a tab to another region — which remounts the Svelte component — no longer
  recreates the terminal: the same element moves, nothing is restored, and PTY events
  keep streaming into the live buffer even during the move (subscriptions live on the
  instance), so no output is ever missed.
- **Removed: the backend raw-output ring buffer and `pty_snapshot` (91 → 90
  registered commands).** Replaying a full-screen TUI's raw byte stream into a fresh xterm was
  unsound by construction — the ring could start mid-escape-sequence (parser desync →
  dropped/garbled cells), the replay raced live `pty:output` events (`reset()` could
  wipe bytes that arrived between snapshot and replay), xterm's auto-replies to
  queries embedded in the replayed bytes had to be suppressed (`replaying` flag), and
  ConPTY drops a same-size resize so the TUI never repainted over the damage. With
  live instances the mechanism has no reason to exist, so it was deleted rather than
  patched: `OutputBuffer` + `PtyManager::snapshot` + the `pty_snapshot` command and
  its per-chunk buffering (a mutex lock on every PTY read) are gone. The backend
  suite drops its 4 buffer/snapshot tests.
- `pty_create` returning `false` now has exactly one meaning: the webview reloaded
  over a live backend (dev/HMR) — in-app remounts never respawn. For that case the
  frontend sends a **row-bounce resize nudge** (ConPTY has no reattach protocol and
  drops a same-size resize), so the running app repaints its screen instead of the
  pane sitting empty until the next byte.

### Fixed — agent detection: non-agent processes mislabeled as agents (Layer 3)

- **A non-agent command that spawns an agent CLI as a background helper no longer
  hijacks the tab.** Layer 3 process detection (`src-tauri/src/procscan.rs`) used to
  walk the terminal's **entire descendant tree** and attribute the tab to *any*
  known-agent process found anywhere below the shell. So running a program that
  itself launches an agent CLI in the background (e.g. `node .\bridge\dist\src\cli.js
  start`, whose bridge spawns a long-lived `zero acp` child) made the worktree card
  and tab adopt that agent's name/logo/status a few seconds later — even though the
  foreground job was never an agent. Detection now identifies only the shell's
  **foreground job**: it descends **through shells only** (seeing through a
  `.cmd`/`.ps1`/shell shim that runs the real agent as its child), and treats any
  non-shell process as a dead end — its background helpers are never attributed to
  the terminal.
- **Look-alike misidentification — launching one agent showing another's name/logo —
  fixed.** Matching used to tokenize the process's **whole command line** and
  substring-match every segment against the agent catalog, so a prompt or flag that
  mentioned another agent (`claude "compare with codex"`) or a path segment that
  collided with an agent name could win the wrong identity. A process is now
  identified only by its **executable name** and — for a language interpreter — the
  **path of the script it runs** (`node …\@openai\codex\cli.js` → Codex); prompt
  text, flags and the working directory are ignored.
- Both fixes are covered by new unit tests in `procscan.rs` (foreground-job
  discipline, shell-shim transparency, script-path identity, prompt-text immunity);
  the backend suite is now **183 tests**. A launched tab still carries its true launch
  identity, and a hook report still seals identity by the agent's self-declared type —
  neither path is affected. Spec: `architecture/02d-agent-monitoring.md` §1.4.

### Changed — terminal scrollbar restyled after the xterm 6 upgrade

- **Restored uxnan's slim, hover-only terminal scrollbar.** xterm 6 replaced the
  native viewport scrollbar with VS Code's `ScrollableElement`, so uxnan's old
  `::-webkit-scrollbar` styling no longer targeted it and the terminal picked up the
  wider default bar. Re-styled the new `.xterm-scrollable-element` scrollbar in
  `src/app.css` to the previous slim light pill and made it **hover-only** (hidden
  until the pointer is over the terminal, then it fades in). Presentation only — the
  slider stays a real interactive element (faded with `opacity`, never `display`), so
  mouse-wheel / keyboard / drag scrolling is unchanged.

### Fixed — terminal scroll: scrollbar stuck short of the end after switching tabs

- **Returning to a terminal that produced output while it was hidden no longer
  traps the scroll.** Switching to another tab/workspace hides a terminal (its pane
  reports a `0×0` box); output that streams in meanwhile — e.g. a bridge run printing
  a second QR — grows xterm's buffer, but its viewport is left with a **stale scroll
  area** computed against the hidden pane. On return the scrollbar topped out before
  the real end of the buffer, so the last lines were unreachable until a keypress
  nudged it (pressing Home/End "fixed" it because any key triggers xterm's own
  scroll-area sync). `Terminal.svelte` now recomputes the viewport on reveal
  (`syncViewport()` re-measures the now-visible cell size, then calls
  `viewport.syncScrollArea()`), so
  scrolling reaches the true top/bottom immediately **without moving the user's
  position**. xterm 6's viewport has no `ResizeObserver`, so a revealed pane never
  re-syncs on its own — this drives it. Runs only while the pane is genuinely visible
  (a rapid tab-flick that re-hides it before the frame is a no-op; a later reveal
  re-runs it) and is guarded with optional chaining (a future xterm rename degrades to
  a no-op, same posture as `forceRenderResume`). **Correction (internal-API audit):**
  this entry originally shipped calling `_viewport.queueSync()`, an API that does not
  exist in the installed xterm 6.0.0 — the optional chaining made the sync a silent
  no-op. Auditing every internal-API touchpoint against the installed 6.0.0 sources
  fixed it to the real method (`core.viewport.syncScrollArea()`, the same one xterm
  itself calls on dimension changes) and re-verified the rest:
  `RenderService._isPaused` / `_pausedResizeTask` (render-pause release) and
  `CharSizeService.measure` are present and behave as the workarounds assume.

### Fixed — terminal rendering: blank panes on launch & doubled text

- **Intermittent blank terminal on launch (cursor blinks, no prompt) — the primary
  fix.** On Windows, ConPTY/PowerShell emit a cursor-position query (DSR `ESC[6n`)
  at startup and **block until the terminal replies**; xterm generates that reply and
  delivers it through `onData`. `onData` was wired **after** `pty_create`, but the
  query arrives *while `pty_create` is still awaited*, so the reply was parsed before
  the handler existed, got dropped, and the shell hung forever without printing its
  prompt — an intermittent blank pane (confirmed by instrumentation: the shell sent
  exactly the 4-byte `ESC[6n` and then went silent). `onData` is now registered
  **before** `pty_create`, so the reply is always sent and the shell always starts. A
  `replaying` guard suppresses `onData` while a snapshot is replayed into a remounted
  xterm, so replies to queries embedded in the replayed bytes don't leak into the live
  shell. (`src/lib/components/Terminal.svelte`.)
- **Deformed / doubled / ghosted text after a terminal or panel resize — root-cause
  fix by upgrading xterm.js to the 6.x line.** With the WebGL renderer, resizing a
  pane (or a uxnan panel) could reflow the text on top of a **stale copy of the old
  content** at the left edge, and it stayed corrupted through further resizes
  (sometimes leaving ghost fragments). The cause is xterm 5.x's **shared WebGL glyph
  texture atlas** — one atlas is cached per font config and shared across *every*
  terminal with that config (confirmed in xterm's `CharAtlasCache`), so multi-tab /
  multi-resize churn corrupts it (glyphs at wrong coordinates); a known xterm issue
  (xtermjs/xterm.js #4065, #4480) that also blocked clearing it on resize, since
  clearing a *shared* atlas garbles the co-visible panes. xterm **6.0.0 reworks the
  texture atlas** (and lands many WebGL/ligature render fixes: #5253, #5276, #5277,
  #5305, #5335), so we upgraded the whole xterm set **in lockstep** —
  `@xterm/xterm@^6.0.0`, `addon-webgl@^0.19.0`, `addon-ligatures@^0.10.0`,
  `addon-fit@^0.11.0`, `addon-web-links@^0.12.0` — and re-synced the lockfile. This
  also resolves a prior lockstep mismatch (core was pinned to `^5.5.0` while
  `addon-webgl@^0.19.0` belongs to core 6.0). **No `Terminal.svelte` source change was
  needed:** every public + internal xterm API uxnan relies on
  (`_renderService`/`_isPaused` render-pause release, `clearTextureAtlas`,
  `onContextLoss`, `scrollToLine`, `registerCsiHandler`, `proposeDimensions`, buffer
  scroll offsets, …) is still present in 6.0; `svelte-check` and the production build
  pass clean.
- **Renderer hardening (secondary, in `Terminal.svelte`).** Ligatures are loaded
  **before** WebGL so the glyph atlas is baked with ligatures resolved from the first
  frame; the shared texture atlas is never cleared manually (see the atlas-corruption
  fix above — the reveal-time clear this entry originally shipped turned out to be
  the corruption trigger and was removed); WebGL is bound to
  **visible panes only** — attached on reveal, and on hide/close the GPU context is
  **explicitly released** (`WEBGL_lose_context.loseContext()` + zeroing the canvas,
  since plain `dispose()` doesn't reclaim the ANGLE context on Windows), capping live
  WebGL contexts to the few visible panes so many open terminals/worktrees can't
  approach WebView2's ~16-context limit; and a visible pane that xterm's
  `IntersectionObserver` has latched as paused is force-resumed. Hidden terminals keep
  streaming into their buffer via the DOM fallback, so no output or scrollback is lost.

### Added — OpenCode sub-agents in the agent view

- OpenCode's delegated sub-agents (the `task` tool, which OpenCode runs as **child
  sessions**) now appear as nested rows under the parent, the same as Claude's. The
  OpenCode status plugin detects a child session (a `session.created` carrying a
  `parentID`), reports its lifecycle as `SubagentStart` / `SubagentStop` (named from
  its title `"… (@<name> subagent)"`), and — the key fix — **no longer lets a child
  session's busy/idle flip the parent's status** (a background child finishing used
  to read the parent as done). The backend sub-agent routing is now agent-agnostic
  (`is_subagent_event`), so Claude and OpenCode share one roster path. **Validated
  against OpenCode 1.17.20** by capturing real bus events.
  (`static/hooks/uxnan-opencode-status-plugin.js`, `src-tauri/src/hooks.rs`.)

### Changed — left-panel polish

- Subtle refinements to the left panel, keeping the neutral token-driven style
  (projects stay borderless): the agent-view **"Agents · n"** label is more legible
  (8px → 10px), the **unread / "needs review"** dot on project & worktree cards is a
  touch larger with a soft halo (so a finished-but-unreviewed agent reads at a
  glance without tinting the card), and the collapsed agent-avatar strip gains a
  tactile hover + a more legible "+N". (`AgentSpace.svelte`, `WorktreeRow.svelte`,
  `ProjectCard.svelte`.)

### Added — configurable terminal keyboard arbitration + interrupt inference

- **You now control which shortcuts go to uxnan vs the TUI/agent while a terminal
  is focused.** A single per-action policy (**Settings → Keyboard shortcuts** — a
  uxnan/TUI toggle on each shortcut) replaces the two old hardcoded switches. The
  default reserves the low-collision chords for uxnan and **yields the ones shells
  & TUIs rely on** — `Ctrl+W` (delete-word), `Ctrl+P` (history), `Ctrl+S` (XOFF),
  `Ctrl+J` (newline), `Ctrl+B` (tmux prefix). Cross-platform via the `Mod` (⌘ on
  macOS, Ctrl elsewhere) + `Alt` (⌥) tokens. (Behaviour change from before:
  `Ctrl+W` no longer steals delete-word from the shell, and `Ctrl+,` /
  `Ctrl+Shift+P` now work inside a terminal.)
- **Focus mode (passthrough)** — flip a terminal so every key reaches the TUI (even
  reserved uxnan shortcuts), shown by an on-terminal badge; click it (or bind
  `toggleTerminalPassthrough`) to exit.
- **Leader key (tmux-style, opt-in)** — set a leader chord in Settings; in a focused
  terminal, press it then a shortcut to send that one to uxnan whatever its policy.
- **Interrupt inference** — `Ctrl+C` / double-`Esc` while an agent is `working` with
  no closing `Stop` hook now settles its card to `done + interrupted`. The keys are
  **observed, never consumed** (the agent still gets its SIGINT/Esc), and a genuine
  later hook always wins.
- Refactor: a shared dispatcher (`keyactions.ts` `runAppAction`) and a pure,
  unit-tested arbiter (`terminalArbiter.ts` `decideTerminalKey` — 10 new Vitest
  cases → 137); settings `AppSettings.terminalKeyPolicy` + `leaderKey`. Spec:
  `architecture/02b` §4.b.

### Added — sub-agent (Task-tool child) tracking in the agent view

- When a Claude Code session spawns **sub-agents** (via the Task tool), they now
  appear as **nested rows** under the parent in the left-panel agent view, each
  with its own status dot, and the parent shows a **count badge** (active / total).
  The parent is **done-gated**: it won't flash "Done" while a spawned child is
  still working (a background child can outlive the parent's own Stop).
- Rides the same hook transport: the ADE now subscribes Claude's `SubagentStart` /
  `SubagentStop` and tracks children in a **per-session roster** on the parent's
  cache entry (keyed by a child id pulled from the raw payload, capped at 32),
  **without ever touching the parent's own status**. The roster is **agent-generic**,
  so any agent that later reports child signals plugs in (OpenCode sub-sessions are
  wired too — see the OpenCode entry above).
- `src-tauri/src/model.rs` (`SubagentEntry` + `upsert_subagent`), `hooks.rs`
  (`source_subagent`, subagent routing in `handle_hook`, `subagents` on
  `AgentStatusEvent`), `agent_hooks.rs` (`CLAUDE_EVENTS`), and the frontend
  (`types.ts`, `agentStatus.svelte.ts`, `agentDisplay.ts` done-gate, `AgentRow.svelte`
  nested rows + badge, EN/ES i18n). 4 new Rust tests (163 total). **Validated against
  Claude Code 2.1.209** by capturing real hook payloads: `SubagentStart` / `SubagentStop`
  both carry `agent_id` + `agent_type`, and `SubagentStop` adds the child's final reply.
  The extractor stays defensive — it **ignores an event with no stable child id** (no
  bogus rows) — since the fields are version-sensitive.

### Fixed — agent status no longer sticks on "Waiting for input" after a turn ends

- **Claude:** a finished turn now reads as **Done**, not "Waiting for input".
  When Claude finishes it fires `Stop` (→ `done`) and then, sitting idle at the
  prompt, a `Notification` with `notification_type: "idle_prompt"`. The ADE was
  mapping that idle notice to **`waiting`**, which — because the state cache is
  last-write-wins — clobbered the `done` and left the worktree card stuck on
  "Waiting for input" (and pinned in the **Needs you** lane). `idle_prompt` now
  maps to **`done`** (the resting/finished state) and the transient `auth_success`
  notice is ignored; only genuine mid-turn prompts (`permission_prompt` /
  `elicitation_dialog` / `agent_needs_input`) still mean `waiting`. This affected
  Claude only — Codex doesn't subscribe to `Notification`, and Gemini/OpenCode/Pi
  already map their idle/finish events to `done`. (`src-tauri/src/hooks.rs`.)
- A **stale** `waiting`/`blocked` hook state (no update in > 30 min and no closing
  event) now decays to a neutral **`idle`** in the UI instead of dominating the
  **Needs you** lane forever — an agent-agnostic backstop for any agent that gets
  stuck without a terminal event. (`src/lib/state/agentDisplay.ts`.)

### Changed — a hook report now establishes the tab's agent identity

- An agent started **by hand** in any ADE terminal (not just via the launch
  button) now appears in the agent view — and drives the worktree status dot — as
  soon as its **first hook** arrives, instead of waiting for (or depending on)
  process-tree detection matching its executable name. A hook is self-declared (it
  carries the agent type), so a wrapper / renamed / `node`-launched agent that
  process detection can't name is no longer invisible while still reporting precise
  states. Process detection remains the fallback for agents with no hook.
  (`src/lib/state/agentStatus.svelte.ts`.)

### Added — user quick commands (top-bar ⚡ launcher + Settings)

- Program shell commands you run often and launch them in the active
  worktree — or a project/worktree of your choice — from a new **⚡ launcher** in
  the top bar. It sits in the fixed window-controls slot (left of
  minimize/maximize/close), so a hidden panel never covers it. Empty → a "create
  your first command" entry that jumps to settings; otherwise a stable menu with
  two titled sections — **active worktree/project** commands, then **global** ones
  — plus **Manage commands…**. Opens with **`Ctrl/⌘+Shift+P`** (rebindable in
  Settings → Keyboard shortcuts).
- **Settings → Quick commands** — create / edit / duplicate / delete / **move**
  commands. Each command has: a name + optional icon, the command line with
  **insertable variables** (`{worktree}` `{branch}` `{repo}` `{repoName}` `{path}`,
  substituted at run time, each a click-to-insert chip with a tooltip), a **scope**
  (global / project / worktree — the move target), and, under **Advanced options**,
  where it runs (**a new terminal tab** or the **currently-focused terminal**),
  whether it **runs immediately or is only pre-typed**, the **working directory**
  (active worktree / project root / a custom path), the **shell** (any configured
  terminal profile), and an optional **confirm-before-running** toggle.
- Commands persist flat in `AppData.quickCommands` (new `quick_commands_set`
  command; `#[serde(default)]`, so older state loads with no schema bump).
  Project- and worktree-scoped commands are **pruned automatically** when their
  project or worktree is removed. Running reuses the existing terminal
  `runCommand` launch path (so PowerShell/pwsh's slower startup is handled by the
  same shell-settle timing as agent launch), threading a new `runCommandExecute`
  flag to omit the trailing Enter for "type only". EN/ES i18n; 10 new Vitest cases
  in `src/lib/quickCommands.test.ts` (token substitution, cwd resolution, scope
  filters).

### Changed — agent MCP/trust setup no longer writes to your project or prompts

- The browser-control MCP server is now injected **only** into each CLI's
  **user-global** config (`~/.claude.json`, `~/.codex/config.toml`,
  `~/.gemini/settings.json`, `~/.config/opencode/opencode.json`) — **never a file in
  your project folder**. User-global config isn't project-approval-gated, so no CLI
  shows an "approve this MCP server?" prompt. This replaces the old project-scoped
  `Workspace` mode, which was the only thing that dropped files in the working
  directory and triggered per-project approval. The injection setting is now
  `Off | Managed (default) | Global`; a saved `Workspace` choice migrates to
  `Managed`.
- Gemini's injected entry now carries `trust: true`, so it no longer asks for
  per-tool confirmation of the browser server.
- New **Frictionless launch** setting (Settings → Browser → Agent browser MCP;
  default on, Managed mode only): app-launched agents skip the CLI's "trust this
  folder?" prompt — Gemini via the `GEMINI_CLI_TRUST_WORKSPACE` env var
  (version-robust; an unknown env var is a no-op, unlike the `--skip-trust` flag that
  newer Gemini rejects), Codex via a per-folder
  `[projects."<cwd>"].trust_level = "trusted"` seed — keyed with **forward slashes**
  as Codex itself stores project paths (even on Windows), canonicalized, and
  respecting any explicit user choice. Turn it off to keep the CLIs' native prompts.
- Agent status **hooks** are unchanged — they were already written to user-global
  config (`~/.claude/settings.json`, `~/.gemini/settings.json`, `~/.codex/hooks.json`)
  and the OpenCode/Pi plugin dirs, never the project.

### Added

- Settings → Agents → Hooks: **every** agent card now has a **Show config**
  disclosure (previously Claude Code only) that inspects and copies the exact config
  the ADE installs — the `hooks` block for Claude Code / Gemini CLI, the
  `~/.codex/hooks.json` body for Codex, and the plugin / extension source for
  OpenCode / Pi.

### Fixed

- Terminal text selection no longer starts one or two columns before the click, and the selection highlight no longer appears to sit on top of the glyphs. With ligatures enabled the terminal was falling back to xterm's DOM renderer, which shapes text off the fixed monospace grid while the mouse maps selection to the grid; ligatures now render through the WebGL renderer's character joiner (as in VS Code), so every terminal stays on the grid-aligned accelerated renderer.
- Terminals no longer leave ghosted/stale frames after resizing an adjacent panel: the WebGL renderer now recovers from a lost GPU context (`onContextLoss`) instead of compositing a frozen frame, and a grid change or pane reveal forces a single full repaint (clearing the glyph atlas and cell model) instead of tearing down and recreating the render surface each time (which also removes a disposer race that could leave a pane blank).
- Stabilized agent launch by waiting for interactive shell startup before typing the command, and preserved scrollback position across pane fits.

### Changed

- The terminal always uses xterm's WebGL renderer (the accelerated path VS Code uses), including when ligatures are enabled; the DOM renderer remains only as an automatic fallback when WebGL is unavailable.

### Fixed — updater notification phases and responsive layout

- The update notification no longer shows release notes while the installer is
  downloading; that link appears only in the persistent ready-to-install state.
- The pinned update card now uses a compact vertical layout aligned with the app
  tokens: a larger title, normal-sized supporting text, top-right dismissal, and
  full-width actions at the bottom.
- Release-note URLs now follow the selected stable/nightly release tag.

### Fixed — provider usage popover focus and live worktree discovery

- The status-bar provider-usage popover no longer moves focus to **Refresh** on
  open or restores focus to the status-bar trigger on close, preventing tooltips
  from appearing while the pointer is elsewhere. Any pending gauge or Refresh
  tooltip is also cancelled when the popover closes.
- The Projects sidebar now reconciles each registered repository's worktree list
  every 3 seconds. Worktrees created externally by an agent or Git therefore
  appear automatically in the project card and in the **By status** view; only
  changed lists are applied to keep ordering stable.
### Added — richer provider usage (reset time, Codex resets, account type, $)

- **Absolute reset time.** Every quota window and credit line now shows *when* a
  limit resets (a localized clock/date — "resets in 2h · 3:00 PM"), not just a
  relative countdown, in the Settings card and (opt-in) the status-bar popover.
- **Codex "reset credits" (reinicios).** Settings → Providers now reads Codex's
  redeemable rate-limit resets (dedicated endpoint) and shows how many are available
  and **when each one expires** (per‑credit) — and lets you **redeem one directly
  from uxnan** (`usage_codex_redeem_reset` → the provider's `consume` endpoint)
  **behind a confirmation** (uxnan's shared `ConfirmDialog`) that spells out which
  reset is used, how many remain, and their expiries, then refreshes so the count
  and windows update.
- **Real $ balance for Grok.** The Grok reader now surfaces the on-demand spend vs
  cap (and any prepaid balance) the billing API exposes, as a $ credit line.
- **Account type.** The "Authenticated as …" line now carries an account-type badge
  (Subscription / Pay-as-you-go / Free / Team / Enterprise), derived per provider,
  so the kind of account is clear beyond the plan name.
- **Status-bar toggles.** New per-provider popover toggles to show/hide the reset
  time and Codex's reset credits, alongside the existing plan/credit/window picks.
- Contract additions (`shared/…/usage.ts`, `architecture/02b`): `account.accountType`,
  `ProviderUsage.resetCredits`, `CreditBalance.available` — all additive.

### Added — Orchestration run engine (chaining, headless, HITL gates, MCP)

- The multi-agent orchestration console gains a second surface. It is now two tabs:
  **Broadcast** (the fan-out router — **pick recipients explicitly** and route a
  message to them, backpressured) and **Runs** (a new deterministic **run engine**).
- **Runs** are a graph (DAG) of **steps**. Build a run in the console (New run → Add
  step), then Start / Pause / Resume / Cancel / Re-run it. Each step targets an agent,
  carries a prompt, and declares which steps it **runs after** — so steps chain,
  fan out in parallel, and fan in.
- **Context passing (A → B → C).** A step's prompt can plant a prior step's captured
  output with `{{steps.s1.output}}` / `.summary` / `.title` (insert-chips in the
  editor auto-add the dependency). Headless output is the full stdout; interactive
  output is the agent's hook summary or — when the step feeds a later one and the
  agent is MCP-capable — a structured report the ADE nudges it to send.
- **Three step types.** *Interactive* types the prompt into a live agent's terminal
  (completes on the hook/idle signal). *Headless* runs an installed CLI in print-mode
  in a chosen worktree — the ADE **owns the process**, so it captures the full stdout
  and **verifies completion by exit code** (new `agent_run_headless` backend command,
  reusing `agentcli`). *Human gate* pauses the run for an Approve/Reject decision
  (with a note that feeds later steps + a native notification).
- **Auto-repair.** Per-step *On failure* policy: **Stop the run** or **Retry** (up to
  a configurable Max attempts; an interactive retry may re-bind to another live agent
  of the same type, a headless retry re-spawns).
- **Durable + re-attachable.** The run graph, step states and captured outputs persist
  across restarts (opaque `orchestrationRuns` blob via the new `set_orchestration_runs`
  command, mirroring `terminal_layout`); the engine re-attaches on load, keeping
  completed outputs and returning a mid-flight step to *ready*.
- **Cooperative agent→ADE channel.** New orchestration MCP tools
  (`orchestration_report_result` / `orchestration_report_progress`) on the injected
  MCP server let an interactive agent report its **structured result** (attributed by
  `UXNAN_AGENT_ID`), captured verbatim as the step output — better than the coarse
  hook summary.
- The status-bar entry point now also appears when any run exists (not only with ≥2
  live agents), so a saved run stays reachable. Pure engine logic
  (`src/lib/orchestration/run.ts`) is unit-tested (23 Vitest cases); the headless
  runner (`src-tauri/src/agentrun.rs`) and the persistence field are unit-tested too.
  Full EN/ES i18n. Spec: `architecture/02d-agent-monitoring.md` §3.

### Changed — Broadcast: explicit recipient selection (coordinator retired)

- The Broadcast tab now picks recipients **explicitly**: a checkbox per running
  agent (grouped by type, with a per-type "all") plus **All / None** presets and a
  live "N of M selected" count. The **coordinator / workers** concept (the crown) is
  **removed** — you choose exactly who receives, so "everyone" no longer implicitly
  bundled a designated coordinator.

### Fixed — reliable prompt delivery to agent terminals

- Prompts are typed into an agent's PTY as a **paste** and submitted with a
  **separate** Enter (new `pty_paste_submit` command). Fixes agents that left the
  message sitting in their composer (so a second send concatenated into
  "message1message2"), and keeps multi-line prompts from submitting at the first
  newline (multi-line goes via bracketed paste; single-line verbatim, so
  paste-guarding agents still submit).
- Backpressure no longer wedges on an agent that reads **busy** forever (no hooks /
  a stuck status): a queued message — or a blocked interactive step — is
  **force-delivered** after a 12 s hold cap, and the Broadcast list shows a
  "waiting for the agent to be free…" hint meanwhile.
- A **multi-line** paste now waits longer (150 ms vs 50 ms) before its Enter, so
  Claude Code-family agents that briefly *guard* the post-paste Enter still submit.

### Changed — Run builder: clearer authoring + ready-made examples

- **Contextual variable picker.** The step editor's cryptic "insert output" chips
  are replaced by an **Insert from context** picker that lists the prior steps and,
  per field (`output` / `summary` / `title`), shows a description **and a live
  preview** of the captured value once the step has run. **Insert** drops the token
  **at the cursor** and auto-adds the dependency — no more guessing `{{steps.s1.…}}`.
- **Step type as cards, headless first.** The type is chosen from three cards
  (Headless / Interactive / Human gate); a new step defaults to **headless** (full
  output, verified — best for chaining). A visible hint + the context picker state
  that an **interactive** step's output is a thin summary — real content only if the
  agent reports via MCP (Claude / Codex / Gemini / OpenCode) — so use headless for
  full chaining.
- **Searchable pickers.** Agent / model / worktree now use the shared **Combobox**
  (and **AiModelPicker** for models: searchable, `provider/model` split, a **loading
  state** for CLIs queried live) instead of a plain Select that could overflow.
- **Roomier console.** The modal is wider and uses the full height, so the builder
  isn't cramped.
- **Examples.** A new **Examples** menu adds ready-made runs — *Read & summarize*
  (A→B), *Parallel review → merge* (fan-in), *Draft → approve → polish* (gate) — as
  editable drafts with **headless** steps preset to an installed agent (paid like
  Claude/Codex, else free like OpenCode/Pi). Pure builder unit-tested
  (`orchestration/examples.test.ts`).
- **Status-bar attention.** The orchestration entry point highlights subtly when it
  (re)appears, clearing when you open the console.

### Added — Grok provider usage

- Added Grok to Settings → Providers, using the Grok CLI's own
  `~/.grok/auth.json` credential and official billing endpoint to show the
  current credit-usage window, reset time, plan and account without storing or
  logging the credential.
- Added native parsing and detection tests; expired credentials degrade to a
  sign-in-required state without affecting other providers.

### Changed — Desktop stable and nightly releases now have separate, enforced tags

- **Stable:** `desktop-stable-v0.0.PATCH` produces a normal GitHub Release and
  updates only the stable updater manifest.
- **Nightly:** `desktop-nightly-v0.0.PATCH-nightly.YYYYMMDD.N` produces a GitHub
  pre-release and updates only the nightly updater manifest.
- A shared tag parser validates both forms in CI; the release workflow derives
  the draft's pre-release flag from it, and the manifest workflow rejects a
  manually altered flag. This removes the former ambiguous `desktop-v…-alpha…`
  convention and prevents stable/nightly cross-publication.

### Fixed

- **The merge panel no longer tells you to do things it can't do.** Three dead ends,
  each one a message with no action behind it:
  - "This branch is behind its base — **update it before merging**" had no way to update
    it. Now offers **Update branch** (`gh pr update-branch`) with a *Rebase instead*
    variant.
  - "**Auto-merge is on**" was a one-way door — nothing could disarm it. Now offers
    **Turn off** (`gh pr merge --disable-auto`).
  - A **draft** PR could be created here but never taken out of draft, so it could only
    be readied on github.com. Now offers **Mark ready for review** (`gh pr ready`),
    reversible with *Convert to draft*.
- **The merge bypass is reachable on any repository.** It was gated on
  `viewerCanAdminister`, which only knows about **repo admins** — GitHub also grants
  bypass through a ruleset's `bypass_actors` (a team, a custom role, an app), and the
  probe fails outright on GHES or a logged-out `gh`. On any repo where that flag was
  false, a blocked PR had **no visible way forward**. The option is now offered whenever
  GitHub is holding the merge back (`BLOCKED`, `BEHIND` or `UNSTABLE`), like GitHub's own
  UI; when the right can't be confirmed the confirm dialog says so and lets `gh`'s error
  be the authority, rather than us guessing and hiding the control.
- **Bot comments render properly.** The Markdown renderer now covers the GitHub-flavored
  constructs bot comments are built from; a CodeRabbit comment used to render as a wall
  of noise (also improves the file viewer's Markdown Preview):
  - **HTML comments are hidden**, as GitHub does — bots use them as machine markers
    (`<!-- review_stack_entry_start -->`) and we drew each one as a code box.
  - **Alerts** (`> [!WARNING]` …) render as colored, iconed callouts, instead of the
    literal link `!WARNING` that Lezer parses the marker into.
  - **`<details>`/`<summary>`** render as real collapsibles. Three bugs: the `>`
    blockquote markers Lezer leaves on a nested HTML block's source were dumped on
    screen verbatim; a disclosure split across blocks by a blank line (which ends an
    HTML block in CommonMark) rendered as two bare tags; and a **greedy match ran from
    the first `<details>` to the *last* `</details>`, swallowing sibling disclosures
    into the first one's body** — the shape every bot comment has. Folding is now
    depth-aware, and an unclosed disclosure is left raw rather than eating the comment.
  - Long raw-HTML lines **scroll** instead of being clipped (`.md-html` was missing the
    `overflow-x` its `.md-pre` sibling had).

### Added — GitHub integration (dedicated section + right-panel tab), `gh`-backed

- **Request reviewers; label and assign new issues.** The reviewers row *displayed*
  reviewers but couldn't request any — now it takes comma-separated logins
  (`gh pr edit --add-reviewer`, new `github_pr_add_reviewers`). Creating an issue offers
  the repo's real **labels** (colored chips via the new `github_labels` → `gh label list`)
  and **assignees** (new `github_assignees` → the assignees API), so one filed here lands
  as triaged as one filed on github.com instead of a bare title someone has to label
  later. Logins and label names are validated against a leading `-` before being passed
  as args — not an injection risk (args are a vector, never a shell), but a leading dash
  would silently turn `--add-reviewer -x` into a different command.
- **Edit a PR or issue after opening it.** The pencil in the detail header edits the
  **title and description** in place (`gh pr edit` / `gh issue edit`, new
  `github_pr_edit` / `github_issue_edit`). Until now you could create a PR or issue from
  here but never fix a typo in it without leaving for github.com. The editor replaces the
  header while open (so you edit where you were reading), never survives switching to
  another item, and reloads the detail on save so the view shows what GitHub stored.
- **PR detail split into Conversation / Files tabs.** The changed-files diff used to sit
  stacked under the whole conversation, so neither was scannable. It's now its own tab
  (with a file count), leaving Conversation to the timeline + the collapsed CI checks.
  The **bottom action bar stays available from both tabs** — reviewing the diff is
  exactly when you want to approve or comment.
- **Either side of a PR can be any branch.** The base offered only `origin` branches and
  the head only local ones; both now list **every** branch (marked *local only* where
  relevant), because a PR isn't always "my branch → main" — it may target a colleague's
  branch, a release branch, or another feature branch it stacks on. The unpushed-branch
  warning now covers the base too.
- **A real "AI PR authoring" settings section — and the model pickers now tell the
  truth.** GitHub's AI settings were two bare comboboxes listing the **raw agent id**,
  with no logos, no install state, no enable switch and no way to tell a broken CLI from
  an agent with no models. It's now built like **Settings → AI commit messages**: an
  enable switch (off by default), an agent picker with **logos** that shows uninstalled
  agents **disabled + "not found"** rather than omitting them, the shared
  `AiModelPicker`, plus **language** and **instructions** knobs the PR body needs more
  than a commit subject does. `GithubSettings` gains `aiEnabled` / `aiLanguage` /
  `aiInstructions` (all defaulted, so older state loads unchanged), and
  `github_ai_draft_pr` reads them from settings on the backend — matching
  `git_generate_commit_message`, so a caller can't run an agent other than the
  configured one.
- **Fixed: model discovery silently swallowed failures** (this also fixes AI commit).
  `run_list` never checked the child's **exit status**, so a CLI that failed reached the
  UI as an empty list — indistinguishable from "no models". Three concrete bugs:
  - **OpenCode**: when `opencode-ai`'s postinstall doesn't run (`--ignore-scripts`, or
    pnpm), the installed `opencode.exe` is a **shell stub, not a PE**. `exe_runnable`
    did `.unwrap_or(true)` when it couldn't read a PE header, so the stub passed as
    *installed* and appeared **enabled** in the picker while being unable to run at all.
    A non-PE `.exe` is now correctly treated as not runnable (Windows can't execute
    one), and OpenCode's stderr is captured so its own complaint reaches the user.
  - **Pi**: `parse_pi_models` accepted any line with ≥6 whitespace-separated columns.
    Pi answers with **prose** when no provider is authenticated ("No models available.
    Use /login…") — 16 words — so it minted a **phantom model literally named
    `No/models`**. Rows are now recognized by their `yes`/`no` flag columns, and ANSI is
    stripped like OpenCode's.
  - The doc-comment claiming pi prints its table to **stderr** was wrong (it's stdout).
  A failed discovery now surfaces **the CLI's own message** in the settings pane.
- **PR/issue → worktree is now a real dialog, and finally launches an agent.**
  *Check out to worktree* and *Start work* were a single click with a hard-coded branch
  name (`pr-<n>` / `issue-<n>`) and no options. They also **skipped
  `projects.createWorktree`**, so a GitHub-born worktree arrived with **no agent
  launched** — unlike every other worktree in the app. Both now open a settings +
  confirmation dialog modeled on the New-worktree dialog: an **editable branch name**
  (pre-filled with the old generic default, so Enter reproduces the previous behavior;
  issues also offer the GitHub-style slug `17-fix-the-login` in one click), a **launch-agent
  picker** (same global default as everywhere else), a live **worktree-folder preview**,
  and a warning when a worktree already exists at that folder. The created worktree is
  adopted through the same path as a hand-made one (the new shared
  `projects.adoptWorktree`), so it lands in the left-panel Projects tree identically.
  `github_pr_checkout` / `github_issue_develop` take an optional `branch`, validated
  against git's ref rules up front (new `git::is_valid_branch_name`) so a bad name names
  the field instead of surfacing a raw git error — and can't be smuggled in as a flag.
- **Merging now respects branch protection, and can bypass it properly.** The merge
  controls previously offered a fixed squash/merge/rebase list and defaulted to
  **squash + delete-branch** regardless of the repo — so on a repo whose `main` forbids
  rebase (as this one's does) the app happily offered a merge GitHub would reject, and
  its defaults contradicted the repo's own (`viewerDefaultMergeMethod`,
  `deleteBranchOnMerge`). The new `github_merge_info` command resolves, per PR:
  the repo's allowed methods **intersected with the base branch's rules**
  (`gh api repos/{owner}/{repo}/rules/branches/{base}` — the **rulesets** API, which is
  the source of truth: a branch protected by a ruleset makes the classic
  `/branches/{b}/protection` endpoint answer **404 "Branch not protected"**, which would
  have us report a protected branch as free), plus `allow_auto_merge`,
  `viewerCanAdminister`, and the PR's live `mergeStateStatus`. The UI now: offers only
  the methods the base actually allows, seeds the method + delete-branch toggle from the
  repo's own preferences, **explains why a blocked PR is blocked** (required approvals,
  unresolved threads, required checks, stale-review dismissal), and gives GitHub's
  recommended escape hatches in order — **Enable auto-merge** (`--auto`, only when the
  repo has auto-merge on) before **Merge as administrator** (`--admin`, only when you
  actually can administer the repo, behind a danger confirm naming the branch). Every
  merge also passes **`--match-head-commit`** with the head the UI is showing, so a push
  landing mid-review can't be merged unseen. `mergeStateStatus` is fetched in a
  **separate best-effort call** rather than added to `PR_DETAIL_FIELDS` — one unknown
  field makes gh reject the whole request, which is what once left PR detail stuck
  loading. `github_pr_merge` now takes a `PrMergeOptions` object.
- **Pick the PR's branches (base ← head).** The create-PR form now shows, and lets you
  choose, **which branch the PR targets and which it comes from** — previously neither
  was selectable: `gh` silently used the repo's default branch as the base and whatever
  branch happened to be checked out as the head, which in the **section** (scoped to a
  *repo*, not a worktree) meant opening a PR from a branch you never picked. The base
  offers the repo's **`origin` branches** (GitHub can only target a branch that exists
  on the remote) defaulting to the repo's default branch; the head offers **local
  branches**, defaulting to the checked-out one. In the **right-panel tab** the head is
  pinned to the active worktree's branch and shown read-only — that tab *is* that
  worktree. The form refuses a base == head PR up front, warns when the head isn't
  pushed to `origin` yet (`gh` runs with prompts disabled, so it would otherwise fail
  opaquely), and the confirm dialog names both branches. **AI-drafted PR bodies now
  diff against the chosen base** rather than the repo's default, and against
  `origin/<base>` when it exists, so the body describes the changes the PR actually
  carries instead of a stale local branch's. New backend command `github_branches`;
  `PrCreateOptions` gains `head` (its `base` was already plumbed but never sent).
- **PR/issue list & detail polish.** The PR and issue **lists** now show a colored
  **status icon** per row (open / merged / closed / draft; open vs closed issues), a
  **search bar** (`gh …list --search`), legible **relative dates** ("2 days ago" /
  "hace 2 días" via `Intl.RelativeTimeFormat`), and roomier rows. The PR-list CI icon's
  popover now lists the **full checks** (GitHub-style), and the list query carries them.
  **Issue detail** gains a **Close / Reopen** button and legible "opened … / edited …"
  metadata; **Start work → worktree** got a tooltip and a **robustness fix** (it
  surfaces `gh issue develop` errors and materializes the linked branch with an explicit
  refspec instead of failing cryptically). **PR detail** was restructured GitHub-style:
  the reply box + **review / merge / Close-PR / checkout** tools moved to a **bottom
  action bar**; CI moved from a popover to an **expandable checks section** (plus a CI
  popover on the head commit in the timeline); **commits show a "Verified" badge** when
  their signature is verified; and the header shows the **last-edit time**. New backend
  commands: `github_issue_close/reopen`, `github_pr_close/reopen`.
- A brand-new **GitHub section** — a full-screen overlay (like Settings, entered from
  the left sidebar or the status bar) with its own left nav: **Overview**, **Pull
  Requests**, **Issues**, **Actions** and **Settings** (Account/Session folded into
  Settings). A **repository selector** at the top of the section's left nav picks which
  registered project the section acts on, so it works **without** an active worktree
  (defaulting to the active worktree's repo, then the active project, then the first git
  repo). The right-panel GitHub tab, by contrast, stays bound to the **active worktree**
  (empty state when none, like the other tabs). PR detail rendering keys its checks list
  by index (matrix CI can emit duplicate check names, which would otherwise crash the
  detail view), and the diff renderer is wrapped in an error boundary. Pull requests
  open a full **review view** (metadata + files + checks roll-up + the unified diff
  via the existing `DiffView`) with **approve / request-changes / comment** reviews
  and **merge** (squash/rebase/merge + delete-branch); issues open a detail view;
  Actions runs open their **logs** with re-run / re-run-failed / cancel.
- **Richer PR & issue detail views.** PRs now render a **colored state pill**
  (open = green / merged = purple / closed = red / draft = muted) plus summary pills
  (review decision, checks roll-up, `+/−`, commit & file counts, labels), a
  **reviewers** row, a **conversation** card (the description + every comment and
  review verdict, oldest-first) with a **comment field**, a collapsible **commits
  list**, a **checks** list (colored status dots + workflow name + link to the run),
  and a **per-file diff**: one collapsible row per changed file, **collapsed by
  default** (each `DiffView` mounts only while expanded, so a huge PR stays cheap),
  with **Expand all / Collapse all**. **Merge / approve / request-changes are gated
  to open PRs** — a closed/merged PR shows a read-only notice (checkout still
  available) instead of dead action buttons. Issues gain the same **conversation**
  card (description + comments) with a **comment field** and a colored open/closed
  pill. Comments post through `gh pr comment` / `gh issue comment`
  (`github_pr_comment`, `github_issue_comment`).
- **GitHub-style timeline.** The PR/issue conversation is now a single **chronological
  vertical rail** (like GitHub) that interleaves *everything* — the opening
  description, comments, review verdicts, commits, and smaller events (labeled,
  assigned, closed, merged, reopened, renamed, review-requested, force-pushed,
  cross-referenced, ready-for-review, …). Comments and text reviews render as cards on
  the rail; the rest are compact one-line events with a per-type icon and color.
  Backed by GitHub's **Timeline Events API** via a new `github_pr_timeline`
  (`gh api repos/{owner}/{repo}/issues/{n}/timeline --paginate`, serving both PRs and
  issues); if that call fails it falls back to the reviews/comments already in the
  detail, so the conversation is never lost. The separate collapsible commits list is
  gone (commits now live in the timeline).
- **Markdown rendering in the timeline.** PR/issue descriptions, comments and reviews
  now render as **Markdown** (headings, lists, task lists, tables, code blocks,
  blockquotes, links that open externally, and **inline images/screenshots**) via the
  existing in-house Lezer renderer (`MarkdownView`, new compact `inline` variant) —
  never `{@html}`, so untrusted repo content can't script the webview. The timeline
  cards were also given more breathing room (roomier padding, larger nodes, more
  vertical rhythm) to match Uxnan's spacing.
- **CI as a popover (GitHub-style).** The PR detail's long checks card is replaced by a
  compact **CI status box** for the head (last) commit — "All checks passed" / "N
  failing" with the full check list in a **popover**. Each **PR-list row** now shows a
  colored **CI status icon** whose popover breaks down passed/failing/pending (the list
  query now carries `statusCheckRollup`). The checks / files / diff sections were also
  loosened (roomier headers, rows and diff padding).
- **Worktree-native GitHub:** **check out a PR into a new worktree**
  (`gh pr checkout` → `git worktree`) and **start work on an issue** as a new worktree
  (`gh issue develop`). PRs/issues become first-class citizens of the sidebar tree.
- A configurable **right-panel "GitHub" tab** (4th tab) scoped to the active worktree:
  its PR (with a colored **checks roll-up**), quick actions, this branch's CI runs, and
  a full **create-PR form** (title + body, manual or AI-drafted) right in the panel. The
  tab stays put whenever enabled (toggle in GitHub → Settings) and shows a "connect" /
  "not a GitHub repo" state instead of appearing/disappearing; the right-panel **tab
  strip now scrolls horizontally** (never clips) and the panel has a min width that keeps
  the four tabs visible.
- **Confirmation for PR actions** (create / merge) — on by default, configurable in
  GitHub → Settings, applied in **both** the section and the right-panel tab.
- Opens with a keyboard shortcut (**`Ctrl/Cmd+G`**, rebindable in Settings → Keyboard
  shortcuts, with its keycap shown on the sidebar button). The section header reserves
  the window-controls zone, and detail views (PR / issue / run log) surface a clear
  error + retry instead of hanging — every `gh` call is bounded by a 60 s timeout, and
  the PR-view field set is trimmed to what all `gh`/GHES versions accept. UI aligned to
  the app's design tokens & clean-desktop patterns (section headers, framed cards,
  status pills, proper empty states).
- **Sidebar-card PR badge** on worktree rows (colored by CI checks), a **status-bar
  GitHub button** (opens the section; shows the API rate-limit remaining + an optional
  unread-notifications count), and a post-push **"Create PR"** toast (the Zed pattern).
- **Optional AI PR-body drafting** — draft a PR description from the branch diff with an
  installed CLI agent (the same one-shot, non-interactive runner as AI commit messages;
  configured in GitHub → Settings). Manual typing is always available.
- **Posture:** everything is backed by the local **GitHub CLI (`gh`)** (including
  `gh api` for rate-limit/notifications). **No token is ever stored or read by the app**
  — `gh` owns it in the OS keychain; the app only reads sanitized status
  (login/scopes/host). Every agent-automatable action has an identical manual path, so
  GitHub features keep working with zero agent quota. Backend: `src-tauri/src/github.rs`
  (30 commands) + `AppSettings.github` (`GithubSettings`, all fields default). User guide:
  [`docs/github.md`](docs/github.md).

### Changed — Desktop stable and nightly releases now have separate, enforced tags

- **Stable:** `desktop-stable-v0.0.PATCH` produces a normal GitHub Release and
  updates only the stable updater manifest.
- **Nightly:** `desktop-nightly-v0.0.PATCH-nightly.YYYYMMDD.N` produces a GitHub
  pre-release and updates only the nightly updater manifest.
- A shared tag parser validates both forms in CI; the release workflow derives
  the draft's pre-release flag from it, and the manifest workflow rejects a
  manually altered flag. This removes the former ambiguous `desktop-v…-alpha…`
  convention and prevents stable/nightly cross-publication.

## [0.0.9-alpha.20260711] - 2026-07-11

### Added — group the sidebar by agent attention

- A new **View** control in the Projects sort menu switches the sidebar between the
  **Tree** (project → worktree) and **By status** — every worktree flattened into
  **collapsible lanes by agent attention**: **Needs you** (blocked/waiting) ·
  **Done** (unreviewed) · **Working** · **Idle**. Empty lanes are omitted and each
  row is labeled by its project (rows leave their tree) with a short project-
  relative path tooltip. The mode **and each lane's collapse state** persist
  (`sidebarGroupBy` / `sidebarCollapsedLanes`); pinned worktrees float to the top
  of their lane. Pure, unit-tested `buildStatusGroups`; a plain collapsible lane
  list (no board view).

### Added — sidebar sort modes, manual drag-reorder + agent-attention smart sort

- The **Projects** header sort menu now drives **two independent axes** — the
  project cards and the worktree rows — each offering **Manual · Name (A–Z / Z–A) ·
  Recent · Agent activity**. The chosen mode is persisted per axis (`projectSort` /
  `worktreeSort`).
- **Manual order is now real drag-and-drop** (it was a no-op before): press-and-drag
  a project card or a worktree row to reorder it, with a floating label and an
  insertion marker. It uses pointer events (Tauri suppresses HTML5 dnd in the
  webview — the same approach as the terminal tab-strip), promotes to a drag only
  past a small threshold so taps still select, and swallows the trailing click.
  A drag switches that axis to "manual". Project order persists via the new
  `repo_reorder` command (reorders the `Vec<RepoData>`; repos absent from the list
  keep their place *after* the listed ones, so a stale list never drops one); a
  project's worktree order persists in the new `RepoData.worktree_order` (paths) via
  `repo_set_worktree_order`. Both self-heal — removed items drop out, newly-seen
  ones fall to the end.
- **"Agent activity" (smart) sort** surfaces the workspaces that need you: agents
  that are **blocked/waiting** first, then **done** (unreviewed), then **working**,
  then **idle** — tie-broken by the freshest signal and recency. It reuses the hook
  server's precise states (`resolveAgentDisplay`); a project aggregates the
  most-urgent state across its worktrees. **Recent** sort is fed by a per-workspace
  last-opened timestamp (`workspaceLastActive`, stamped on open, debounced persist).
- **Anti-jump layer** (`createStableOrder`): the time-varying modes freeze their
  rendered order and only reshuffle after a short settle delay (or immediately on a
  structural add/remove), so rows don't jump while you read; static modes
  (manual/name) apply instantly.
- Pure, unit-tested ordering logic in `sidebar-sort.ts`; reusable
  `createDragReorder` / `createStableOrder` helpers; `reorder_by_ids` covered by
  Rust tests.

### Added — pin (favorite) projects and worktrees

- **Pin** a project (its ⋯ menu) or a worktree (its right-click menu; child
  worktrees only — the primary always leads) to float it to the **top** of the
  list, on top of whatever sort is active; pinned rows carry a pin glyph. Persisted
  in `pinnedProjects` / `pinnedWorktrees` (self-healing). Pure `partitionPinned`,
  unit-tested.

### Added — unified file viewer: image/Markdown preview + one tab per file (diff folded in)

- **The center file tab is now multimodal, with view modes.** Opening a file gives a
  single tab with an **Edit / Preview / Changes** switch (only the views a file
  supports appear): the CodeMirror editor, a rendered **Markdown preview** or **image
  viewer**, and the file's **working diff** (unified/side-by-side + hunk staging + a
  staged/unstaged toggle). New `FileTabView.svelte` owns the one header; each visited
  view stays mounted, so switching never remounts the editor (losing unsaved edits)
  or re-reads git. `FileEditor`/`DiffPane` are now header-less bodies of this shell.
- **Images render instead of the "binary" dead-end.** New backend `fs_read_data_url`
  (`fs.rs`, registered in `commands.rs`/`lib.rs`) reads a local image into an inline
  `data:` URL (extension MIME via `git::image_mime` + a shared magic-byte sniff, 25 MiB
  cap); `FilePreview.svelte` shows it on a checkerboard with fit / zoom / actual-size
  and a dimensions·size readout. SVG previews as an image *and* stays editable as
  source. Rust unit tests cover the image / non-image / oversized paths.
- **Markdown preview, in-house, with zero new dependencies.** `markdown.ts` parses
  GitHub-flavored Markdown with the already-installed Lezer parser (`@lezer/markdown`)
  into a typed AST that `MarkdownView.svelte` renders with plain Svelte markup —
  **never `{@html}`**, so a document from any repo can't script the webview; raw HTML
  blocks are shown as escaped text. Covers headings, lists + task lists, tables,
  blockquotes, fenced code, links (opened externally) and images (local ones resolved
  via `fs_read_data_url`). `.md` opens source-first with a one-click Preview toggle.
  13 unit tests.
- **One tab per file — the diff is no longer a second tab.** Clicking a changed file
  in the Changes panel now **focuses that file's tab and flips it to the Changes view**
  (with the staged/unstaged toggle) instead of opening a separate diff tab — so a
  single file no longer sprawls across an editor tab plus a staged and an unstaged
  diff tab, and it is read from git once, not twice. The standalone `diff` tab kind is
  removed; the working diff is now a lazily-built sub-state of the file tab (keyed by
  the tab id, so it's freed when the tab closes). Renames/moves re-point it, and
  emptying the diff (staging/discarding the last hunk) falls back to the editor
  instead of closing a possibly-dirty tab. Commit (History) tabs stay separate.
- **i18n:** EN/ES strings for the view switch, the preview/image controls, the
  staged/unstaged toggle and the empty states.

### Fixed — agent misidentification + black terminals on launch

- **Wrapper agents no longer show the wrong name/icon.** Process detection matched
  a running process to the *first* configured command by list order and by loose
  substring, so `openclaude` (which contains `claude`) resolved to Claude Code, and
  a Zero run intermittently resolved to Antigravity. `procscan` now scores matches
  by specificity (exact ▸ `cmd-`/`cmd_` variant ▸ substring, longer wins) and walks
  **breadth-first**, so the process nearest the shell — the agent you launched —
  wins deterministically. And a uxnan-launched tab already knows its identity, so
  process detection **no longer overrides** it (it only names hand-started agents).
- **Surface PTY spawn failures instead of a silent black pane.** A failed
  `pty_create` was swallowed (`.catch(() => true)`), leaving an empty terminal; a
  real backend spawn failure (missing shell / bad profile) is now written into the
  pane (new `terminal.spawnFailed` string) and the agent command isn't typed into a
  dead PTY. Separately, on Windows with no shell profile configured, agent launch
  now spawns **cmd.exe** explicitly (matching the cmd-style quoting + the documented
  default) instead of falling through to the backend's PowerShell default, whose
  execution policy trips npm `.ps1` shims.
- **Defensive arch check for OpenCode's binary.** The AI-commit resolver
  (`agentcli.rs`) now verifies an `opencode.exe` candidate's PE machine type against
  the host before using it, so a wrong-architecture binary npm may have installed
  (the "not compatible with the version of Windows" error) is skipped in favor of a
  runnable install. *(The interactive-launch form of that error is an external
  opencode packaging issue — reinstall opencode for your architecture.)*

### Added — left-panel "agent view" (conversation title + collapsed logo strip) + Zero

- Each agent under a worktree is now a **two-line row**: status dot + logo +
  **conversation title** + relative time, with a muted **preview** line (the current
  tool while working, else the latest reply, else the status). The title/preview come
  from data the hook server **already captures** into `agentStatus` (`prompt` = the
  user's latest prompt, `tool`, `summary`) — previously only used for notifications.
  New `resolveAgentView` (`state/agentDisplay.ts`) composes it, falling back to the
  agent's name + a status label when no prompt is known. New `AgentRow.svelte`; a
  30 s-ticking `clock` + pure `relTime` (`time.svelte.ts` / `relTime.ts`).
- **Collapsed**, the agent list shows a **compact strip** of each agent's logo ringed
  by its status color (`AgentAvatar.svelte`) + the count; clicking an avatar reveals
  that agent. (A distinct treatment, not a copy of any reference.)
- **Zero** is now a first-class agent in the view: it reports no hook and sets no
  terminal-title, so a native reader (`src-tauri/src/zero.rs`, `zero_session`) reads
  its on-disk session (`~/.local/share/zero/sessions/<id>/metadata.json`) matched by
  the worktree cwd and surfaces the **real conversation title** + a coarse status.
  Polled by `state/zeroSessions.svelte.ts` while a Zero agent is open.

### Added — drag a file-tree entry onto a terminal to insert its path

- A file/folder row in the **Files** tab can be **dragged onto any terminal**; its
  path (double-quoted when it contains spaces, space-separated for a future
  multi-drop) is written to that terminal's PTY at the cursor — **not executed**
  (no trailing newline) — and **focus moves to that terminal** so the user keeps
  typing there. A short drag threshold keeps normal clicks (open/expand) working,
  and a floating label follows the pointer while dragging.
- Implemented with **pointer events**, not HTML5 drag-and-drop: Tauri's native
  OS file-drop suppresses HTML5 dnd inside the webview (the same reason tab
  reordering is pointer-based). The drop resolves the target terminal by
  hit-testing `data-pty-id` under the pointer. Shared `terminalDrop.ts` helper
  (`quoteDropPath` / `dropPayload` / `dropPathsIntoTerminal`); the native OS
  file-drop path now reuses it too.

### Changed — Files tab search is project-wide; toolbar reorganized

- The Files-tab search now scans the **whole project recursively** (backend
  `fs_search_files`, via ripgrep's `ignore` walker — respects `.gitignore` and
  skips `.git`). Matches are shown **as a tree** (folders + files, same design as
  the browser — matched files nested under collapsible ancestor folders), not a
  flat list. Previously it only filtered folders that had already been expanded, so
  a file in a never-opened folder could never be found. Debounced, capped (with a
  "narrow your search" hint past the cap), and **"Find in Folder"** now roots the
  same search at one subtree.
- **Toolbar reorganized**: primary actions stay as icon buttons (search ·
  collapse · refresh) and a new **"…" overflow menu** holds secondary actions —
  **Reveal in file manager** and a **"Show hidden files"** toggle (dotfiles, which
  filters both the tree and the search). The tree row was extracted to
  `FileTreeRow.svelte` (shared by the tree + the search-results tree).

### Added — file-tree context menu with full file operations

- Every entry in the right panel's **Files** tab now has a **right-click context
  menu** (reusing `ui/context-menu`, styled like the worktree row menu). Actions,
  shown by entry kind: **New File**, **New Folder**, **Copy Path**, **Copy
  Relative Path**, **Duplicate** (files), **Add as Project…** (folders not already
  registered), **Open in Terminal** (folders — opens in the worktree workspace at
  that folder), **View File** (files), **Collapse Folder** (expanded folders),
  **Find in Folder** (scopes the search to one subtree, with a clearable chip in
  the search bar), **Reveal in File Explorer**, **Rename**, and **Delete**.
- **Delete moves to the OS trash** (Recycle Bin / Trash / freedesktop — recoverable)
  behind the shared destructive `ConfirmDialog`; never a permanent unlink. New
  `trash` crate; a `check_deletable` guard refuses a filesystem root.
- New backend fs ops (`src-tauri/src/fs.rs` + commands): `fs_create_file`,
  `fs_create_dir`, `fs_delete`, `fs_duplicate` — all reusing the bare-name /
  no-clobber guards of `fs_rename` (extracted `validate_bare_name`), with unit
  tests. Duplicate picks a unique "… copy" name.
- Create / rename go through a shared `FileNamePromptDialog` (validation +
  extension-change warning on rename); the tree reloads the affected folder and
  **open editor tabs follow a rename or close on a delete** (new
  `terminals.repathTabs` / `closeTabsUnder`). New EN/ES strings under `fileTree.*`.

### Changed — region tab strip scrolls via edge chevrons + wheel (no native scrollbar)

- The center-pane region tab strip no longer shows a native scrollbar. When tabs
  overflow, **edge chevrons (`<` / `>`)** appear at the strip's borders and the
  strip scrolls with the **mouse wheel** (vertical delta → horizontal scroll).
  The native bar was removed because grabbing it also started a window drag
  (the strip's empty areas are a Tauri drag region), so it was unusable. The
  drag region is kept — empty strip areas still move the window, while tabs and
  the chevrons/`+` stay clickable (no-drag islands). Overflow state is tracked
  **per region** and re-measured on scroll, wheel, resize and tab changes; the
  active tab is auto-revealed when it scrolls out of view. Chevrons use the
  standard `iconButton.action` footprint + `text-muted-foreground` hover/focus
  tokens and the app's focus ring. Added `tab.scrollLeft` / `tab.scrollRight`
  i18n strings (EN/ES). New `.uxnan-scrollbar-none` utility in `app.css`.

### Fixed — reporters must be silent on the agent's side (no warnings / prompts)

- **Claude Code no longer warns on startup.** The pre-relay installer wrote a
  `hooks.__uxnan_managed_hooks__` marker that current Claude Code flags as an
  "Unknown hook event". Install/uninstall now sweep that legacy marker (and the
  legacy dedicated `uxnan-claude-hook.cjs` entries) so the config is clean and
  self-heals on the next launch.
- **OpenCode no longer rejects its config.** The installer wrote an invalid
  `plugins` key into `opencode.json` ("Unrecognized key: plugins"). OpenCode
  auto-discovers plugins from its `plugins/` directory, so we now **only** drop
  the plugin file there and **never touch `opencode.json`** — and repair a bad
  `plugins` key an earlier build may have written. The plugin exports a single
  named factory (loaded once).
- **Codex trust hardened.** The managed `hooks.json` entry now omits `timeout`
  (Codex applies its 600 s default), and the reproduced `trusted_hash` is folded
  at that default — the exact identity our golden vectors verify — to maximize
  the chance Codex auto-trusts the hook instead of prompting. (Unlike a
  tool that launches agents itself with a managed `CODEX_HOME`, the ADE writes
  trust into the user's real `~/.codex`; if a Codex version still prompts, accept
  once — Codex then records its own trust.)
- Legacy sweep: Codex install now also removes a prior node-relay Codex entry so
  the old and new reporters don't double-report.

### Changed — precise per-agent status hooks (Claude Code, Codex, Gemini CLI, OpenCode, Pi)

- **Reworked the Layer-1 reporters for shell-robust, out-of-the-box precise
  states** across every common shell (cmd, PowerShell, PowerShell 7, Git Bash,
  WSL, bash, zsh, fish). Each agent now uses the reporter that best sidesteps
  "which shell runs the hook":
  - **Claude Code** — a dependency-free Node relay invoked in **exec form**
    (`command:"node", args:[…]`), which bypasses the shell entirely (Claude *is*
    Node, so `node` is guaranteed). Merged **per-event** into
    `~/.claude/settings.json`, **preserving the user's existing hooks** (the old
    install replaced the whole `hooks` block). `done` now enriches its
    notification from the session transcript **server-side** (no dedicated Node
    hook script needed).
  - **Gemini CLI** — the same relay via `node "<relay>"`; correct turn events
    (`BeforeAgent`/`AfterAgent`/`BeforeTool`/`AfterTool`, previously wrong) and a
    **milliseconds** timeout. Emits `{}` on stdout (Gemini parses hook stdout).
  - **Codex** — a `curl` hook (`.sh`/`.cmd`; Codex is a Rust binary with no Node
    guarantee) **plus a reproduced `trusted_hash`** written to
    `~/.codex/config.toml` (`codex_trust.rs`). Codex 0.129+ gates hooks on this
    trust, so the previous `source_paths` approach never fired; the hash is
    pinned to known-good golden vectors.
  - **OpenCode** — the status plugin rewritten to OpenCode's real event API
    (async factory returning an `event` hook; re-labels the native bus).
  - **Pi / OMP** — a **new** in-process status extension installed into
    `~/.pi/agent/extensions/` (Pi has no JSON hook surface). Reports
    `working`/`done`.
- **Endpoint file for restart survival.** The hook server writes
  `endpoint.env` / `endpoint.cmd` (live url + token) on start and injects
  `UXNAN_ENDPOINT_FILE`; every reporter prefers it, so a terminal that outlived
  an app restart still reaches the live server instead of a dead port.
- **Shell reporters no longer build JSON.** The agent id / kind / state ride in
  HTTP headers (`X-Uxnan-Agent-Id` / `-Type` / `-Status`) and the raw event is
  forwarded as the body — removing a class of cross-shell quoting bugs. The hook
  server (`hooks.rs`) accepts three report shapes (JSON envelope, raw-body +
  headers, header-only direct status), caps the body at 1 MiB, and normalizes +
  reads the Claude transcript itself.
- **WSL (basic).** `WSLENV` now carries the `UXNAN_*` vars (with `/p`
  path-translation for the endpoint file) into WSL. Note: WSL2's `127.0.0.1`
  still targets the WSL VM, not the Windows host — a documented limitation.
- **Hardened terminal-title inference (Layer 2 fallback).** Word-boundary
  lookarounds stop a status keyword inside a path (`~/codex/ready`) or a longer
  word (`already` ⊃ `ready`) from minting a false state.
- **Fixed** the generic launcher wrapper dropping the `done` report (it `exec`'d
  the agent, so the exit report never ran) and clobbering across shells.
- **Settings → Agents → Hooks** now has a card per agent including **Pi**, with
  honest install/uninstall status per agent.
### Added — AI-provider usage statistics (Settings → Providers)

- **New Settings section "Providers"** to surface AI-provider usage: quota/rate
  windows (percent **consumed** + reset countdown), plan/account, and credit
  balance, for **only the providers the user activates** (nothing is polled
  otherwise, to save resources). Mirrors the Agents catalog pattern.
- **Native Rust reader** (`src-tauri/src/usage.rs`, commands `usage_read` /
  `usage_detect`) — reads each CLI's own stored token and calls the provider's
  **official usage API**. Wired providers: **Codex** (`~/.codex/auth.json` →
  chatgpt backend; monthly/weekly windows + credits + email), **Claude**
  (`~/.claude/.credentials.json` → `api.anthropic.com/api/oauth/usage`; parses
  the `limits[]` array — session/weekly + model-scoped windows — with ISO-8601
  reset parsing), **Copilot** (token from `gh auth token` → `api.github.com`;
  quota snapshots + GitHub login via `/user`), **Gemini** (`~/.gemini/oauth_creds.json`
  → cloudcode-pa; best-effort, no client-secret harvesting). Each provider
  degrades to a `status` (`ok`/`authRequired`/`notInstalled`/`error`) with a
  message, so a slow/broken provider never sinks the others. **Posture:** never
  browser cookies, never pasted API keys.
- **UI:** a coherent container with an "add provider" combobox (detects which
  CLIs are present) and a **tab per activated provider**; each tab shows its live
  windows (each bar labeled "% used" with a caption clarifying it's the consumed
  percent), credit, and **account identity** ("Authenticated as …" with a
  **click-to-reveal blur** on the email/login). Per-provider refresh interval and
  **status-bar visibility** options (which windows / plan / credit to surface)
  live inside each tab.
- **Status-bar indicator** — a gauge button + popover (next to the backend
  indicator) showing the chosen providers/windows; the primary %-bar is opted-in
  by default; tinted amber/red as usage nears the limit. Global refresh interval
  and a master on/off toggle in the section header.
- **Config:** `AppSettings.usageProviders` / `usageRefreshMinutes` /
  `usageStatusBarEnabled` (persisted). **Contract-first:** the wire shape mirrors
  the new `shared` `agent/usageStats` method so the bridge can serve the same
  payload to the phone later (Phase 6). Full EN/ES i18n. Tests: 7 Rust unit tests
  (`usage::tests`) + `usageFormat` frontend tests.
### Changed — agent catalog
- Removed **OpenClaw** and **Hermes** from the Settings → Agents catalog (narrow,
  special-purpose agents better launched by hand). **OpenClaude** now resolves its
  favicon (`openclaude.gitlawb.com`).

### Changed — Settings UI consistency (Agents & Terminal)
- Agents and Terminal panes now follow the standard section pattern used across
  Settings: a large section title + description once at the top, then each
  sub-container carries a small `text.section` label over a `px-7 py-6`
  (`panel.settingsBody`) card — consistent spacing and sizing with the rest of the
  app. Collapsible agent/terminal profile cards get more vertical breathing room.

### Changed — Settings → Appearance redesign (theme picker)
- The app-theme and terminal-theme pickers are now a **scrollable name list + a
  live preview**, replacing the swatch-card grids. **Interface**: clicking a theme
  previews its palette in a themed card that lists every color role (background,
  foreground, primary, …); **Use** applies it. **Terminal**: the preview is a
  **non-interactive mini terminal** that recolors to the selected theme (prompt,
  path, git, error, selection, code) so real color usage is visible — the
  surrounding UI stays on the app theme. With "separate light/dark schemes" on,
  the terminal shows two lists (dark / light), each with its own preview. Fonts and
  the "Themes" action row are plain section items (label + description + controls);
  containers use the standard `panel.settingsBody`. See [`docs/theming.md`](docs/theming.md).

### Fixed
- **Destructive confirmation dialogs unified and overflow fixed.** Close-all-tabs,
  remove-project and remove-worktree confirmations now share one canonical
  `ConfirmDialog` (identical layout, danger hero icon, design tokens), so they no
  longer drift apart in style. The remove-worktree dialog had its body and buttons
  render *outside* the backdrop: `Dialog.Content` is a CSS grid, and a long worktree
  path (or project name) grew the grid track past `max-width`, pushing content past
  the padding. The content is now a flex column with `min-w-0` so `break-words`
  wraps long paths inside the box. `ConfirmDialog` also gained an optional inline
  error band and an `onconfirm` that can return `false` to keep the dialog open
  (the remove-worktree force-remove flow reuses this).
- **Center panel: terminal rendering, scrollbar and resize seams reworked.**
  A cluster of center-pane bugs (an ungrabbable / hidden terminal scrollbar, the
  terminal reading as if it sat "under" the right panel, excess empty space at the
  right edge, and a stuck ghost frame after resizing a panel) are resolved
  together:
  - **Column resize handle no longer covers the center pane.** The divider
    between the center workspace and the right panel (and the other sidebars) was
    an `absolute` strip straddling the boundary with its half over the center's
    right edge capturing pointer events — which blocked the xterm scrollbar and
    made the right panel read as overlapping the center. The grab strip now sits
    entirely on the *adjacent panel* side of the seam (off the center's
    scrollbar-bearing edge), a bit wider so it's easy to grab; the seam hairline
    is a separate `pointer-events-none` element that only shows on hover.
  - **Less wasted space at the right edge.** The terminal host now insets with an
    asymmetric margin (`4px` top + left, **flush right + bottom**: `calc(100% -
    4px)` with matching `margin-top`/`margin-left`) instead of a symmetric `m-1`
    inset, so the xterm viewport and its scrollbar sit hard against the right seam
    with no reserved right margin. The scrollbar is a solid **10px** rounded thumb
    (down from 12px, and without the old `2px transparent border` +
    `background-clip: padding-box` that had shrunk the painted thumb to ~4px), so
    it's grabbable without over-reserving the FitAddon's scrollbar gutter.
  - **Settled-grid fit (no scrollbar wobble, correct agent sizing).** The
    `ResizeObserver` re-fit waits until `FitAddon.proposeDimensions()` reports the
    same grid across two animation frames (capped at 8) before fitting and
    resizing the PTY, so a divider drag or window resize no longer spams the PTY
    with intermediate `SIGWINCH`es (which wobbled the scrollbar and could leave a
    full-screen agent TUI sized to a stale grid). A minimum pane-size floor keeps
    a transient near-zero measurement from pinning the PTY to a 2-column grid.
  - **No stuck frame after resize (Canvas renderer).** The terminal previously
    rendered via the WebGL addon, whose canvas could leave a stale sliver of the
    previous frame at the right edge when shrunk on WebView2 (Windows). It now
    renders via the Canvas renderer, which repaints cleanly on resize and is
    plenty fast for agent TUIs (DOM stays the fallback; ligatures still force
    DOM). A guarded repaint (clear the glyph atlas + refresh every row) also
    covers a pane revealed from `display:none`, where a canvas can otherwise keep
    compositing its pre-hide pixels. Does not touch layout.

### Changed
- **Terminal renderer switched from WebGL to Canvas.** `@xterm/addon-canvas`
  (0.7.0) replaces `@xterm/addon-webgl` as the accelerated renderer for the
  center-pane terminals — see the *No stuck frame* fix above for the rationale.
  a `FOR-HUMAN` asset.

## [0.0.8-alpha.20260705] - 2026-07-05

### Added
- **`TooltipSimple` â€” reusable Bits UI tooltip wrapper.** Replaces native HTML
  `title={...}` attributes across the entire desktop UI with styled Bits UI
  tooltips (`bg-foreground text-background`, `text-[11px] font-medium`,
  `rounded-md px-2 py-1`, `shadow-sm`, animation). Covers 30+ components
  (status bar, sidebar, worktree/project cards, terminal tabs, file tree,
  settings, window controls, agent panels, and more). To add a tooltip, use:
  ```svelte
  <TooltipSimple title="â€¦">
    {#snippet children(tp)}
      <element {...tp}>â€¦</element>
    {/snippet}
  </TooltipSimple>
  ```
- **`TooltipProvider` wrapper in `+layout.svelte`** â€” required by Bits UI v2
  tooltip primitives for context.

### Added â€” project/branch icons, project settings & tab rename

- **Project card â‹¯ menu.** Each project header gains a three-dots overflow menu
  (replacing the header right-click menu) with the project-level actions only â€”
  *Project settings*, *Change icon*, *Reveal in file manager*, *Copy path*,
  *Configure* (agents/terminals) and *Remove*. Launching terminals/agents stays on
  the header's `+`. Right-clicking a **worktree row** still opens its full context
  menu (cross-platform).
- **Per-project settings dialog.** Rename a project (card label only â€” the folder
  on disk keeps its real name) and change its icon, alongside read-only info
  (location, git/folder type, remote owner, worktree count). Reachable from the â‹¯
  menu.
- **Custom project & branch icons.** Pick from a curated built-in glyph set (with
  an accent color), a local image file, an image URL, or â€” for a git project â€” the
  `origin` host account avatar (GitHub/GitLab). Every image source is downloaded
  (URLs/avatars are fetched in the Rust backend, sidestepping CORS) and rasterized
  to a small square PNG stored **inline** in the app state, so icons persist and
  work offline. Branch icons are set from the worktree row's right-click menu and
  keyed per branch.
- **Rename center-panel tabs.** A tab's context menu (all kinds) gains *Rename*:
  terminals/diffs/commits get a free-form label; a **file tab renames the real
  file on disk** (same folder) with a confirmation that states the file is being
  renamed and warns when the extension changes or is dropped, re-pointing the open
  editor without losing content. Terminal labels persist across restarts.
- **Close all tabs.** A tab's context menu (and the terminal pane menu) gains
  *Close all tabs*, which closes every tab in the **active** workspace (with a
  single aggregated save/discard prompt for any unsaved files).

New backend commands: `repo_update`, `repo_set_branch_icon`, `repo_remote_owner`,
`fs_rename`, `image_fetch_data_url` (adds a `reqwest`/rustls dependency, already in
the tree via the updater). `RepoData` gains `icon` + `branchIcons`; the persisted
terminal tab gains an optional `customTitle`.

### Added â€” batch theme import (multiple files + lists of themes)
- **Theme import (Settings â†’ Appearance, both Interface and Terminal) now imports
  in batches.** The file picker accepts **multiple `.json` files at once**
  (`multiple: true`), and â€” for both the file and the **Paste JSON** flows â€” each
  document may hold a **single theme, a JSON array of themes, or a wrapper object**
  (`{ "themes": [...] }` for interface, `{ "terminalThemes": [...] }` for
  terminal). Previously only one theme from one file/paste could be imported.
- New pure helpers `normalizeImportedThemes` / `normalizeImportedTerminalThemes`
  in `src/lib/theme.ts` normalize one-or-many entries, each getting a fresh `id`
  with missing colors backfilled from the built-in base. Malformed entries are
  **skipped and reported** without aborting the rest of the batch; the last valid
  entry becomes active, and a summary line ("Imported N themes", plus any skipped
  count) is shown. Covered by 12 new Vitest cases in `src/lib/theme.test.ts`
  (45 frontend tests total).
- Docs: `docs/theming.md` gains an *Importing many themes at once* section; i18n
  (EN/ES) gains `appearance.importedOne/Many`, `appearance.skippedOne/Many`, and
  an updated `appearance.pasteDesc`.

### Added â€” add several projects at once (parent vs. sub-folders) + reliable picker keyboard nav
- **New two-step "Add project" flow.** The directory picker's primary
  **"Add this folder"** now opens a second dialog (`AddProjectDialog.svelte`)
  where you choose to add **this folder as one project** or **tick sub-folders to
  add each as its own project** â€” repos are pre-checked, a select-all toggles the
  lot, and only the ticked folders (repos **and** non-repos alike) are added.
  When the browsed folder has no sub-folders, the primary action still adds it
  directly (no empty dialog). Backed by a new `projects.addProjectPaths()` that
  adds in order, skips failures, and toasts a summary (`toast.projectsAdded` /
  `toast.projectsAddedSome`).
- **The picker keeps its per-folder Add and gains an informational note.** Each
  listed folder still has its own hover **Add** for one-off registration; when git
  repos are detected among the children, a quiet banner notes it (no action of its
  own â€” the choice lives in the new dialog).
- **Keyboard navigation in the picker is fixed.** Arrow-key navigation is now
  handled at the dialog level (not only the path field), so **â†‘/â†“ keep working
  regardless of which control has focus** â€” and the highlighted row now scrolls
  into view, so selection no longer runs off-screen and appears to stall. Added
  **`Ctrl/âŒ˜+Enter`** to trigger the primary "Add this folder" action from the
  keyboard.
- **New `Checkbox` UI primitive** (`components/ui/checkbox`, bits-ui + lucide),
  matching the existing shadcn-svelte components.
- **Files:** `AddProjectDialog.svelte` (new), `components/ui/checkbox/*` (new),
  `DirectoryPicker.svelte` (note banner, second-dialog trigger, dialog-level key
  handling, scroll-into-view, `autocomplete="off"`), `state/projects.svelte.ts`
  (`addProjectPaths`), EN/ES i18n (`picker.bulkHint`, `picker.hintAdd`,
  `addProject.*`, `toast.projectsAdded*`).

### Changed â€” "New worktree" is gated to git repos, not just the Global space
- **"New worktree" affordances are now disabled for non-git project folders.**
  Worktrees need a git repo, so for a registered folder that isn't one:
  - the center empty-state **"New worktree"** button renders disabled (with a
    tooltip explaining the folder isn't a git repo);
  - the center tab-strip **"+"** launcher menu omits its **New worktree** option
    (terminals / agents / browser stay available);
  - the `newWorktree` keyboard shortcut and its empty-state hint are inert.
  Backed by a new `projects.activeGitRepo` getter (the active repo only when
  `isGit !== false`); `requestNewWorktree()` now checks it. The project card's
  launcher dialog already hid the option for non-git folders.
- **Files:** `state/projects.svelte.ts` (`activeGitRepo`, gated
  `requestNewWorktree`), `TerminalArea.svelte` (git-gated empty-state button +
  tab-strip menu + hint), EN/ES i18n (`terminal.worktreeNeedsGitRepo`).

### Removed â€” redundant Cancel button in the project launcher dialog
- **Removed the redundant Cancel button from the project launcher dialog**
  (`LauncherDialog`) â€” the top-right âœ• and Esc already dismiss it, matching the
  add-project dialogs.
- **Files:** `LauncherDialog.svelte`.

## [0.0.7-alpha.20260705] - 2026-07-05

### Changed
- **Update toast redesigned as elevated card** (`UpdateToast.svelte`): solid
  `bg-[var(--ux-elevated)]` background with `border-border/70` border, replacing
  the previous transparent/default card style. Added a **release notes link**
  pointing to the version's GitHub Releases page. Per-thread activity indicator
  preserved.
- **i18n**: added `updates.releaseNotes` and `updates.releaseNotesTitle` keys (en
  and es) for the new release notes link.
- **FOR-HUMAN.md**: removed the "Updater minisign keypair" entry â€” the keypair is
  already generated, configured in `tauri.conf.json`, and set as GitHub secrets.

## [0.0.6-alpha.20260704] - 2026-07-04

### Added â€” agents discover & drive the integrated browser via an MCP server
- **The integrated developer browser is now exposed to agents as Model Context
  Protocol tools, so they discover it automatically â€” no docs, no prompt.** Before,
  an agent could only open a URL in the in-app browser if it *knew* to POST to the
  `/browser` hook route (it had to read `docs/browser.md` first). Now the ADE runs a
  small **browser-control MCP server** and registers it in each launched agent's own
  MCP config, so `browser_*` tools show up in the agent's tool list like any native
  capability.
- **MCP server** (`src-tauri/src/mcp.rs`) â€” a minimal, spec-correct Streamable-HTTP
  MCP endpoint mounted at **`/mcp`** on the existing local hook server (same
  ephemeral `127.0.0.1` port), authorized with the same per-launch token
  (`Authorization: Bearer <token>`, or the legacy `x-uxnan-token`). Control-only tool
  surface: **`browser_open`**, **`browser_navigate`**, **`browser_reload`**,
  **`browser_back`**, **`browser_forward`**, **`browser_status`**. `open`/`navigate`
  reuse the existing link-policy path (`browser::route_url` â†’ the frontend panel);
  `status` reports the live open/URL/policy via a new `AppState.browser_url` tracker.
- **Config injection** (`src-tauri/src/mcpinject.rs`) â€” writes each CLI's native MCP
  config so it finds the server on startup, for **Claude Code, Codex, Gemini CLI and
  OpenCode**. The **token is never written to a file**: every config references
  the `UXNAN_MCP_TOKEN` env var (injected into the agent's PTY), so the secret stays
  in the process env *and* the injected config is inert outside a uxnan-launched
  terminal (an agent run elsewhere can't authenticate â€” it won't hijack the browser).
  Merges into existing config files without clobbering (JSON via `serde_json`, Codex
  TOML via the new `toml_edit` dep); files it creates are hidden from Git (added to
  the repo's `info/exclude`, worktree-aware via `git2`) and removed on exit.
- **Injection modes** (`BrowserSettings.mcpInjection`) â€” **`workspace`** (default:
  a project-scoped config in the terminal's cwd, covering hand-typed and app-launched
  agents there, cleaned on exit), **`global`** (each CLI's global user config), or
  **`off`** (wire it by hand from the Settings copy-paste snippet). Per-agent opt-out
  via `mcpDisabledAgents`; master switch `mcpEnabled` (default on). New `mcp_info`
  command surfaces the endpoint + token + supported-agent catalog to Settings.
- **Extensible** â€” a new agent (e.g. `agy`/Antigravity, Cursor, Grok, amp, Pi) is one
  row in `mcpinject::AGENTS` plus a match arm in `config_path`/`write_entry`; recipe
  in `docs/browser.md`.

## [0.0.5-alpha.20260703] - 2026-07-03

### Fixed â€” blank white screen on startup (0.0.4 regression)
- **0.0.4 crashed to a blank white screen right after the splash.** The pinned
  update-toast driver added in 0.0.4 (`initUpdateToast`) uses the `$effect` rune,
  but it lived in a plain **`updateToast.ts`** â€” and Svelte 5 runes are only
  compiled in `.svelte` / `.svelte.ts` files. In a plain `.ts` the `$effect` call
  is left untransformed, so at runtime it's an undefined identifier: calling
  `initUpdateToast()` during `+page.svelte` mount threw a `ReferenceError`, which
  took the whole page down (blank screen). CI didn't catch it because
  `svelte-check` types `$effect` as an ambient global and Vitest only exercises
  pure logic â€” neither mounts the real app.
- **Fix:** renamed `updateToast.ts` â†’ **`updateToast.svelte.ts`** (so the Svelte
  compiler processes the rune; matches the repo convention for rune-using
  non-component modules, e.g. `state/*.svelte.ts`) and updated the import in
  `routes/+page.svelte` to `$lib/updateToast.svelte`. Verified via the dev-server
  browser flow: the module now compiles `$effect` to `$.user_effect` and the app
  mounts; `svelte-check` + Vitest green.
- **Prevention:** added a CI/`npm run check` guard (`scripts/check-runes.mjs`,
  new `check:runes` script) that **fails** if a Svelte rune appears in a plain
  `.ts` file â€” the exact gap that let this ship green. Documented the rule in
  `docs/development.md`.

## [0.0.4-alpha.20260703] - 2026-07-03

### Changed â€” update prompt is a pinned sonner toast; download/install from Settings
- **The fixed top-of-page update banner is gone.** The "update available /
  downloading / ready to install" prompt is now a **persistent sonner toast**
  (`UpdateToast.svelte`, driven by `updateToast.ts` with a stable id +
  `duration: Infinity`, so it never auto-dismisses and re-appears on reload when a
  staged download is restored). Same phases, copy and actions as the old banner
  (Download / Install now / Install when idle / Dismiss); dismissal goes through
  `updater.dismiss()`. `UpdateBanner.svelte` removed.
- **Settings â†’ Updates now exposes the download/install actions inline.** When a
  version is available you can **Download** it, and when it's downloaded you can
  **Install now** (or **Install when idle** while an agent is busy) â€” consistent
  with the selected install policy â€” without leaving Settings for the toast.
- Native OS notifications (agent-idle) are unchanged. No backend/Rust changes;
  the existing `updater` store already exposed everything. Vitest + `svelte-check`
  green. Spec: `architecture/00-index.md`, `architecture/04-technical-reference.md`
  (updater UI), `docs/updates.md`.

## [0.0.3-alpha.20260702] - 2026-07-02

### Build
- **Production app icons regenerated from a 1024Â² master.** The icon set is now
  derived from the final 1024Ã—1024 brand PNG, kept in-repo as
  `src-tauri/app-icon.png` for reproducible regeneration
  (`npm run tauri icon src-tauri/app-icon.png`): crisper `icon.icns` / `icon.ico`
  and every PNG size (including the macOS 512@2x slot). The mobile
  `icons/android` & `icons/ios` output was dropped (desktop-only app);
  `tauri.conf.json â†’ bundle.icon` wiring is unchanged. Closes the last app-icon
  `FOR-HUMAN` item (final artwork provided + signed off).

### Added
- **History: expand a commit to per-file diffs + a details hover-card.** Clicking a
  commit in the History tab now **expands it inline to its changed-file list**
  (status letter + path) instead of opening one giant diff; clicking a file opens
  **just that file's slice** of the commit diff as a center tab (much more
  readable). The commit diff is fetched once (`git_show`) and split per file
  **client-side** (new `diffParse` util, unit-tested â€” no new backend). Under the
  branch graph, an expanded commit keeps the graph continuous by drawing straight
  lane continuations through its file rows. Hovering a commit shows a new reusable
  **`ui/hover-card`** (bits-ui `LinkPreview`, app-styled) with the full subject,
  body message, short+full hash, author (name Â· email), absolute date and refs.
  `VirtualList` gained exact **per-index row heights** (`estimateSize` may now be a
  `(index) => number`) so the mixed commit/file rows virtualize without runtime
  measurement.
- **Reusable `ContextMenu` primitive + shared actions menu.** Added a
  `ui/context-menu` wrapper (bits-ui `ContextMenu`, styled to match our
  `dropdown-menu`: same popover surface, ring, animation, submenus, with
  scroll-capped content/sub-content, at the skill's menu density â€”
  `min-h-7 gap-2 px-2 py-1.5`). A single reusable `RowActionsMenu` renders the
  body â€” new terminal (default) + a *by-profile* submenu, **Launch agent** and
  **Active agents** submenus (both scroll when long), reveal in file manager,
  copy path, a Configure submenu (agents / terminals), and a destructive remove â€”
  and is shared by **both** the worktree/branch rows **and** the project-card
  header via **right-click**. The always-visible **â‹¯ overflow buttons were
  removed** from every worktree row **and** the project header (the right-click
  menu replaces them; the header keeps only expand + the launcher **+**).
- **Reusable searchable selectors (`Combobox`, `MultiSelect`).** Extracted the
  searchable-select pattern that had lived inside `FontPicker` (Popover + Command:
  a search box, grouped options, comfortable padding, a check on the current
  value) into two generic components sharing a `ComboItem` / `ComboGroup` shape:
  `Combobox.svelte` (single value, `{ groups, value, onChange }`) and
  `MultiSelect.svelte` (a token-input multi-select â€” chosen values are compact
  removable chips, an "Add" trigger opens the searchable grouped list, so the
  field stays the same small size for 3 or 300 options). Both take optional
  `itemPrefix` / `triggerContent` snippets (logos, badges, custom triggers). Used
  by the launcher window; the building blocks for future selectors.
- **Project launcher window (`LauncherDialog`).** The project card's **+** now
  opens a dialog instead of a floating menu. The flow reads as a sentence â€” pick
  **where** (an existing worktree via the searchable `Combobox`, or **New
  worktreeâ€¦** which reveals the branch name + base + folder preview) and **what**
  to open there (a searchable `MultiSelect` over terminals / every profile / every
  agent / the browser â€” one *or several* at once), then **Open** / **Create &
  open**. Selecting a target switches and links the workspace, and creating a
  worktree no longer force-launches the default agent (the "what to open"
  selection is the single source of truth). Replaces the previous per-worktree
  floating menu on the project header, which repeated every option once per branch
  and overflowed the screen on projects with several worktrees.

### Changed â€” clean desktop UI redesign
- **Appearance settings rebuilt on the shared settings language.** The pane
  dropped its ad-hoc soft-boxed blocks for the same rhythm as the other panes:
  each of **Interface** and **Terminal** now has a real `SettingsSection` header
  (title + description over a divider) and, within it, **Fonts first, then
  Themes**. Font/typography options are `SettingsRow`s (label + a helper line +
  right-aligned control) inside a soft band â€” including the terminal font family,
  size, line-height, letter-spacing and ligatures (the redundant **font-weight**
  control was removed; typefaces carry their own weight). Theme selection moved to
  the app's neutral selection language (`surface.active`), and the theme/terminal
  preview grids are now **scroll-capped** (`max-h` + `uxnan-scroll`) so a large
  collection stays a bounded, scrollable region instead of a runaway grid. New
  per-row description i18n keys (EN/ES).
- **Empty center panel gained a quiet name footnote.** Pinned to the bottom of the
  empty canvas (both the Global scratch space and an empty project/worktree): a
  two-line, muted footer â€” `Uxnan Â· /uÊƒ.nan/` over the subtitle *"a name with no
  relation to, or derivation from, any existing product."* (localized EN/ES). New
  `terminal.nameNote` / `terminal.nameSub` i18n keys.
- **Terminal & workspace keyboard shortcuts + empty-state hints.** New configurable
  shortcuts (Settings â†’ Keyboard shortcuts): **New terminal** (`Mod+T`) opens in the
  **active workspace's folder**; **New global terminal** (`Mod+Shift+T`) opens in the
  Global scratch space (home); **New worktree** (`Mod+Shift+N`) creates a worktree in
  the active repo (a no-op outside one). The empty center panel now lists these plus
  **Add project** (`Mod+O`) as informative text + keycap hints below its buttons. The
  **project-card context menu** shows the *New terminal* keycap. The new-worktree
  dialog moved to the shell (shared `projects.activeRepo` / `newWorktreeOpen`) so the
  shortcut and the empty-state button drive the same dialog. All keycaps render via
  `KeyChord` (âŒ˜ on macOS via `Mod`).
- **Terminal split moved to the context menu + keyboard.** Removed the two
  split-vertical / split-horizontal buttons from the center tab strip; splitting
  now lives only in each terminal's right-click menu (pane or tab). That menu was
  restyled to match the app's other menus (soft popover ring, rounded rows) and
  now shows a trailing **keycap hint** for every action that has a shortcut. Added
  three configurable shortcuts (Settings â†’ Keyboard shortcuts): **New terminal**
  (`Mod+Shift+T`), **Split right** (`Mod+Shift+â†’`) and **Split down**
  (`Mod+Shift+â†“`) â€” picked to avoid clobbering shell signals (Ctrl+C/D/\, â€¦) and to
  sit in the same directional family as focus-split (`Mod+Alt+â†’/â†�`). All three stay
  bound to the **active workspace**: new terminal opens in its focused region
  (bootstrapping the first one when the workspace is empty, same as the empty-state
  button), and split acts on the focused region â€” a **no-op when there's nothing to
  split**, so a shortcut never spawns an out-of-context pane and no chooser is shown.
  New `app.splitActiveTerminal`; the shortcuts are handled both globally (`+page`)
  and while a terminal is focused (`Terminal.svelte`). Also gave the copy/paste/close
  menu items their keycap hints (`Ctrl+C` / `Ctrl+V` / the `closeCenter` chord).
- **History graph button reads as a toggle.** The show/hide-graph button in the
  History header now shows a clear pressed state (soft primary fill + `text-primary`,
  `aria-pressed`) when the graph is on, instead of only tinting the icon â€” so its
  on/off state is obvious while it stays a ghost icon button like its neighbors.
- **New-worktree dialog redesigned + unified on `Combobox`.** The branch field
  gained a leading branch glyph; the **base ref** and **agent** pickers moved from
  the raw `Select` to the shared searchable `Combobox` (agent logos via its
  `itemPrefix`), matching every other single-select in the app; the destination
  preview is a softer bordered band with a folder glyph.
- **Add-project folder browser redesigned.** Rebuilt on the **same shell as the
  quick-switch palette** â€” `Dialog.Content` is `overflow-hidden p-0` so the rounded
  card clips every section (the scroll list and its scrollbar included) and nothing
  bleeds past the frame; each stacked section (header Â· address bar Â· folder list Â·
  footer) owns its `px-4` and a hairline divider. The path row is a file-manager
  address bar (parent-up + an editable path field with a leading folder glyph,
  `min-w-0` so a long path can't overflow). Repos are flagged by a git-folder icon
  and a quiet primary tag (replacing the tiny outline badge), with a hover "Add"
  (filled `secondary` for repos); loading/empty states are centered with an icon. The three sections were
  rebuilt rather than merely spaced out: the **search** row is roomier with the
  input as the focal point (15px) and a live result count on the right; **results**
  are now two-line rows (branch over its folder path) with a soft leading branch
  glyph chip and the repo as a trailing tag, at a comfortable 52px; the **empty
  state** is a centered icon + message; and the **hint bar** got more breathing
  room. New `palette.countOne/Other` i18n (EN/ES).
- **Keyboard shortcuts render as individual keycaps.** New reusable `KeyChord`
  splits a chord into one `Kbd` per key with a faint "+" between (Mac keeps the
  tight `âŒ˜`-cluster, no "+"), so `Ctrl+,` reads as `Ctrl` `+` `,` instead of one
  crammed cap. Backed by a new `formatChordParts` in `keybindings.ts`; wired into
  the left sidebar's quick actions (search Â· settings Â· add project).
- **Left sidebar nav buttons** (search Â· settings) now match the Settings section
  nav height (`h-8`) instead of the slightly shorter `h-7`.
- **Project card header** no longer paints a hover background; the three header
  actions still reveal on hover and the active-project highlight is unchanged.
- **Clicking a worktree/branch row now opens a terminal.** Left-click (or
  Enter/Space) selects and links the worktree and opens a **default-profile
  terminal** when that workspace has none yet â€” so a click lands you in a working
  terminal instead of an empty pane. Repeated clicks don't stack duplicates (it
  only opens one when the workspace is empty).
- **Center tab strip.** Tabs now sit flush (removed the inter-tab gap and the
  always-reserved insertion markers, which collapse to zero width until they are
  the active drop target) and the **whole tab chip is the click target** (a tap
  anywhere on the colored chip selects it â€” previously only the label text did,
  a tiny hit area for short names like "pi"). Drag-to-reorder/move is unchanged.
- **Project / worktree cards rebuilt.** Dropped the heavy bordered card (we now
  reserve borders for the few places that need them): a project is a **borderless
  group** â€” an identity header (icon Â· name) whose three actions reveal on hover
  (collapse/expand Â· a unified launcher **+** Â· an overflow **â‹¯** with copy-path /
  remove-project). Expanding lists the worktrees as rows: the primary (main) first,
  then the children â€” identified by its "main" branch name (no badge). Each row
  shows an aggregate **agent-status dot** (or the branch icon when idle), the branch
  name, a second line with the worktree folder, git status, and a hover **â‹¯**
  (copy-path / remove-worktree, or remove-project for main); selection keeps the
  quiet sidebar-accent highlight. The project header's **+** opens the
  `LauncherDialog` window (see *Added*); the `LauncherMenu` dropdown (grouped by
  type â€” terminals Â· agents Â· browser Â· worktree) remains on the **center tab
  strip's +** for the single active worktree (replaces the separate terminal
  button + `LaunchAgentMenu`, now removed). `openTerminalAt` gained an optional
  `profileId`.
- **Compact agent space under each worktree.** The per-worktree agent block
  (`AgentSpace`) now reads as part of the worktree: the "Agents Â· n" toggle
  shrank to a quiet 10px header, and the agents nest under a **subtle vertical
  guide line** that ties them to their worktree/branch. The agent currently
  shown in the center gets a **firm accent bar** over that line, so you can tell
  which agent you're on at a glance. Rows keep our own status dot + agent logo.
A token-driven visual refresh (via the `svelte-clean-desktop-ui` system) toward a
calm, **comfortable**, tool-like desktop feel â€” readable type and breathable rows,
not a cramped grid â€” with no UI-library changes and no behavior or accessibility
regressions.
- **Title-bar-less layout.** Removed the top window title bar; the three panels
  now run to the very top of the window. The brand (logo Â· "Uxnan Desktop" Â·
  Alpha) moved to a header atop the **left sidebar**, and the min/max/close window
  controls to a header atop the **right panel** â€” rendered as a fixed top-right
  overlay so they stay reachable even when that panel is hidden (the OS chrome is
  disabled). The left sidebar's search + settings became borderless,
  settings-style nav buttons (tighter, a quiet accent when active), and the center
  pane's "+ Terminal" launcher (default shell + profiles) moved into the
  **Projects** header as a compact "+" menu, next to smaller add/refresh/sort
  icons. Vertical panel separation stays borderless (resize handles are invisible
  until hover), while a subtle horizontal divider marks the **top band** of each
  panel â€” the brand header, the center tab strip and the right-panel
  window-controls header â€” plus one under the right-panel tabs; those top sections
  share a height (h-9) and the center tab strip is tinted like the side panels, so
  the top band reads as one continuous strip. The window stays draggable via the
  top sections, and each shell region carries a `Region:` comment for reference.
- **Token-driven, equal header icons.** The compact action icons in the projects
  header and the right-panel toolbars (Files / Changes / History) now use the
  shared `icon.action` (14px) + `iconButton.xs` tokens instead of hardcoded sizes,
  so the left and right panels match exactly. Added `icon.action` to `design.ts`
  and `docs/design-tokens.md`.
- **Reusable divider token + status-bar divider.** Factored the top-band hairline
  into a `divider` token (`design.ts`: `divider.bottom` / `divider.top`, one
  `--border` hairline) and applied it at every divider site, and added
  `divider.top` to the bottom status bar so it's separated like the other sections.
- **Flush panels (zero-gap resize).** The column resize handles no longer occupy
  any layout width, so the left/right/browser panels sit flush against the center
  with no visible seam (it was most noticeable behind split terminals). Drag-to-resize
  still works via a wider invisible hit strip, with a hairline that appears only on
  hover. Factored into one reusable `resizeHandle` snippet.
- **Active tabs restyled; worktree bar removed.** Tabs no longer read as a floating
  badge â€” an active tab reads like a selected worktree, via a shared `tab` token
  (`design.ts`): the **center** terminal tabs use a quiet sidebar-accent fill + a
  firm foreground underline, while the **right-panel** view tabs use just the
  underline (no fill â€” cleaner on those small tabs). The shared `tabs-trigger`
  primitive (the right panel is its only consumer) was simplified to a neutral base
  so the token fully drives the active look. Removed the small vertical primary bar
  on the selected worktree (the surface fill already marks selection), and the
  status-bar panel toggles moved off the retired `surface.tab` to a plain neutral
  active fill. `docs/design-tokens.md` updated.
- **Center top band aligned + flush.** Dropped the 1px frame + rounding each
  terminal region drew around itself â€” it inset the top region's tab strip by 1px,
  so the center's top divider sat slightly below and inset from the left/right
  panel dividers, with a faint seam. The center now sits flush and its divider
  lines up with the others; the active-pane focus indicator is a non-insetting
  inset ring that only appears when the workspace is actually split.
- **Comfortable scale + bundled UI font.** **Geist** â€” a humanist, low-contrast
  variable sans â€” is the single UI face for **both body and titles** (the
  title/body hierarchy comes from size + weight, not a second face); it renders
  soft and light at 12â€“13px chrome, the opposite of a rigid geometric face. Both
  Geist and DM Sans are bundled as variable woff2 (`@fontsource-variable/geist` +
  `@fontsource-variable/dm-sans`, imported in `app.css`) so the leading family
  always resolves regardless of the OS â€” DM Sans is now only a fallback. A small
  global `letter-spacing` (0.01em) and grayscale antialiasing keep text even. The
  whole type/control scale moved up one
  notch toward a roomier desktop density: body text 12â†’13px, item titles 13â†’14px,
  metadata 11â†’12px, indicators 10â†’11px, section headings 14â†’15px; control icons
  14â†’16px; the default button, inputs and select triggers 32â†’36px tall; and the
  `row` recipes grew to ~32â€“36px with more horizontal rhythm. Because these are
  `design.ts` tokens + shared primitives, the new proportions propagate across the
  whole app. The left panel (sidebar search/settings/header, project & worktree
  rows, agent rows) and the Settings sections also got roomier inline padding,
  gaps and row heights so the breathing room is felt, not just the type size.
- **Foundations (`app.css` + `theme.ts`).** Added a layer of theme-aware semantic
  surface tokens â€” `--ux-shell`, `--ux-sidebar-accent`, `--ux-panel`,
  `--ux-panel-muted`, `--ux-editor-surface`, `--ux-elevated`, plus hover/subtle-border
  tints â€” derived from the base palette via `color-mix` (one formula darkens light
  themes and lightens dark ones), so every built-in and custom theme gains coherent
  shell/sidebar/panel depth automatically. Exposed them to Tailwind via `@theme inline`
  (`bg-ux-panel`, â€¦). Added a `can-hover:` variant so hover-reveal controls never
  stick on touch, sleek theme-aware scrollbars (`.scrollbar-sleek`,
  `.worktree-sidebar-scrollbar`), and a `prefers-reduced-motion` guard. **Geist**
  is the UI face for both `--ux-font-body` and `--ux-font-title` (DM Sans only a
  fallback), kept in sync between `app.css` and `DEFAULT_FONTS`.
- **Font overrides now carry a fallback (fixes "custom font doesn't apply").**
  A user-picked UI or terminal font was written to the CSS variable / xterm
  option **bare** (`"Some Font"` with no fallback), so the moment that one name
  couldn't resolve the text dropped to the browser's proportional serif â€” which
  read as "the app fell back to a basic system font". A new `composeFontStack()`
  composes any single picked family in front of the role's bundled stack
  (Geist / DM Sans / OS UI for sans, the full mono stack for terminals), applied
  in `applyTheme` and `resolveTerminal`, so a missing or misspelled family now
  degrades gracefully to the bundled face instead of serif.
- **Terminal typography defaults.** The default terminal font is now a richer
  cross-platform mono stack (`"SF Mono", â€¦ "Cascadia Mono", "JetBrains Mono", â€¦
  Nerd Font fallbacks, monospace`) at a lighter default weight (300) and 14px,
  for a cleaner, softer terminal face (still fully overridable per the terminal
  typography settings).
- **Font picker â€” choose from the installed system fonts.** Replaced the
  free-text font fields (a tiny hardcoded `datalist`) with a reusable
  **`FontPicker`** combobox (Popover + Command) that lists the machine's real
  installed fonts, each previewed in its own face, with the app's bundled faces
  (Geist / DM Sans) surfaced on top and a "use a custom family" escape hatch for
  names that only exist on another machine / SSH host. A new Rust
  `list_system_fonts` command enumerates families per-OS (PowerShell
  `InstalledFontCollection` on Windows, `fc-list` on Linux, `system_profiler` on
  macOS) through the windowless spawn helper, with a curated fallback so the list
  is never empty; the result is fetched once and shared across pickers. The same
  picker now drives the global UI/terminal font overrides **and** the per-theme /
  per-terminal-theme font fields, so all four font controls behave identically.
- **Unified launcher on the center tabs "+".** The center tab strip's "+" no
  longer opens a bare terminal â€” it now opens the same floating launcher as the
  project card, reusing `LauncherMenu` in a new single-worktree mode that groups
  the actions by **type section** (Terminals Â· Agents Â· Browser Â· Worktree) for
  the active worktree, in the current clean menu style. (The Global terminal
  space, which has no worktree to launch into, keeps the plain new-terminal "+".)
  `surface.active` / `activeNested` / `tab` tokens switched from primary-tinted
  fills to quiet sidebar-accent / foreground-mixed surfaces (propagating to the
  project & worktree cards, nested agent rows and panel tabs that consume them).
  Extended the module with layered `surface.{shell,sidebar,panel,panelMuted,elevated}`,
  dense `row` recipes, `field` (input + field-like search), `panel`
  (settings body / section header / cards) and a shared `focus` ring, plus
  `icon.nav`, `iconButton.{xs,sm,toolbar}` and `text.{pageTitle,subheading,bodyStrong}`.
  `docs/design-tokens.md` updated to match.
- **UI primitives.** Audited the shadcn-svelte primitives against the clean-desktop
  bar â€” button, input, badge, card, select, tabs, dropdown-menu and popover are
  already polished (compact density, foreground-mixed `ring-1` elevation, proper
  focus/disabled/invalid states) and were left intact. Fixed the one real gap:
  **`Dialog.Content` had no drop shadow** (only a hairline ring), so a modal read
  flatter than a dropdown â€” added a proper elevation shadow (light + dark) so the
  modal sits clearly above the overlay.
- **Left sidebar, project & worktree rows.** The project list now uses the sleek,
  hover-revealed sidebar scrollbar with a stable gutter (no more chunky track, no
  row shift). Project cards gained a soft `sidebar-border/60` border + a faint
  `sidebar-foreground` surface and a roomier header; project and worktree row hover
  switched from an accent tint to a quiet foreground-mixed fill. Selection stays the
  neutral sidebar-accent; the worktree active-indicator bar is the one deliberate
  primary accent (a focus marker).
- **Shell, agent space, right panel & terminal chrome.** Quieted the structural
  chrome so it recedes behind the content: the window resize handles and the
  terminal split dividers are now soft (`border/50`â€“`/60`) until hover
  (`ring/70`), and the status-bar, right-panel tab strip and terminal tab strips
  use softened `border/60` dividers. The nested agent rows hover with the same
  neutral foreground-mixed fill as the other rows, and the status-bar panel
  toggles now read as neutral lifted segments (stale "primary tint" comment
  corrected). Panel separation is still carried by the sidebar/canvas surface
  delta, so softer borders don't lose structure.
- **Completed the hairline softening.** Moved the shared `divider` token to
  `border-border/60` and dropped every remaining full-strength `border-border`
  seam to `/60` across the panel chrome â€” the Files/Changes/History toolbars and
  footers (`border-sidebar-border`), the commit / diff / file-editor headers, the
  browser toolbar, and the diff / theme-editor toggle dividers â€” so no structural
  hairline renders as a hard, crisp line (the earlier passes had only reached the
  top-band and tab-strip dividers).
- **Settings shell.** Widened the content column to `max-w-3xl` with the sleek
  scrollbar and roomier `px-8 py-7` padding; polished the section nav (steady
  `h-8` rows, 13px tracking-tight labels, foreground hover) and softened the
  header/nav dividers to `border/60`. The top band (back button + window
  controls) now carries a subtle horizontal divider so it separates from the
  content, and the section nav is **organized into titled groups** (General Â·
  Agents Â· Workspace Â· Application) using the shared `text.section` heading â€” the
  same section-header treatment as the home left sidebar â€” so the long flat list
  reads as areas. The deeper per-section "header over a soft body band"
  restructure is in progress (see below; tracked in `FOR-DEV.md`).
- **Settings sections â†’ clean-desktop pattern (in progress).** New reusable
  **`SettingsSection`** (strong title + description over a soft `panel.settingsBody`
  band) and **`SettingsRow`** (label + helper text, control right-aligned on wide
  screens, quiet `divide-y` between rows â€” no per-row card) replace the flat
  ad-hoc group stacks. Each setting now uses the **right control for its shape**:
  on/off settings are **`Switch`es**, not on/off comboboxes. Migrated to the
  section/row pattern: **Language, Browser, Updates, AI commit**; and **every
  on/off setting across Settings is now a Switch** (Browser Ã—4, AI commit Ã—3,
  Updates Ã—2, plus agent notifications + keep-awake) â€” multi-option settings
  (link policy, release channel, install policy, language, agent/model) stay
  Selects. **All nine sections** now use the section shell: settings-style ones
  (Language, Browser, Updates, AI commit, the agents settings) use the soft band
  of rows; list/editor-heavy ones (the agents catalog, hooks, shortcuts, terminal
  profiles) use a `bare` `SettingsSection` (consistent header, no band â€” avoids
  card-in-card) with softened `/60` borders. The top band also dropped from h-12
  to h-9 to match the home top band. **Appearance** (Interface + Terminal) was
  brought into the same shell. **Shortcuts** moved from per-group bordered boxes
  to one band with divider-separated rows. **Hooks** dropped its duplicate inner
  header. The **agents** and **terminal-profiles** lists are now single
  divider-separated containers where each item is a **collapsible row** that
  expands to its config (agent: command/args/shell/env; profile: command/args);
  for agents, configured ones sit first and the remaining known agents follow as
  add-rows, greyed when not found on PATH.
- **One combobox for every single-select field.** All the settings dropdowns
  (Language, default agent, agent shell, AI-commit agent + language, update
  channel + install policy, browser link policy, terminal default profile)
  switched from the plain `Select` to the shared searchable **`Combobox`**
  (Popover + Command) â€” the same field the font pickers, the AI model picker and
  the launcher window use. The **agent** selectors now show each agent's **logo**
  on the trigger and rows (consistent with the AI-commit list) via the combobox
  `itemPrefix`. Removed the now-dead per-field label derivations.
- **Bigger agent catalog + favicon logo fallback.** The known-agent catalog
  (`agentCatalog.ts`) grew from 11 to 33 CLI agents (Cursor `cursor-agent`,
  Aider, Amp, Cline, Droid, GitHub Copilot, Continue `cn`, Kiro `kiro-cli`,
  Auggie, Crush, Codebuff, Command Code, MiMo Code, Devin, Hermes, Mistral Vibe
  `vibe`, Rovo Dev, Autohand, OpenClaude, OpenClaw, OMP, Ante), so more agents
  are detected on PATH and one-click addable in Settings â†’ Agents. Every agent
  now shows a real logo via a fallback chain in `AgentLogo` â€” a user's custom
  logo â†’ a bundled `static/agents/<logo>.svg` â†’ the product's **favicon**
  (`favicon` field per catalog entry, via Google's favicon service; new
  `agentIconSources`/`faviconUrl`) â†’ the generic Bot glyph â€” each candidate
  advancing on `onerror`. This applies everywhere logos render: the Agents list,
  every agent combobox, and the left-panel project/worktree cards. So the 22 new
  agents get logos without shipping SVGs; a bundled SVG (still optional, now
  tracked as a *crispness* upgrade in `FOR-HUMAN.md`) simply takes priority.

### Fixed
- **Terminal copy/paste respect the platform modifier.** Copy/paste in a terminal now
  use the primary modifier â€” **âŒ˜ on macOS**, Ctrl elsewhere â€” instead of Ctrl on every
  platform. On macOS `âŒ˜+C`/`âŒ˜+V` copy/paste and `Ctrl+C` stays the shell's SIGINT; the
  right-click menu shows `âŒ˜C`/`âŒ˜V`. Windows/Linux behavior is unchanged.
- **New terminals open in the active project's folder, not the PC home.** A terminal
  created for a worktree â€” the empty-state button, the tab-strip `+`, the *New
  terminal* shortcut, or a split â€” now defaults its working directory to that
  workspace's folder. Before, it spawned in the home directory unless the caller
  passed an explicit `cwd` (only the card context menu did), so the shortcut/`+`
  terminals all landed in home even inside a project. Centralized in
  `terminals.create`/`split` via a `cwdFor` helper; the Global scratch space (which
  has no folder) still opens in home.
- **Integrated browser: re-docks when the app window moves/resizes.** The browser
  is a separate owned webview positioned in absolute screen coords over the panel
  slot; its bounds were only re-pushed when the slot's *window-relative* rect
  changed, so moving the whole app window (whose relative rect is unchanged) left
  the browser stranded at the old screen position with an empty panel. `BrowserPanel`
  now listens to the main window's `onMoved`/`onResized` and re-places the docked
  window from the new origin.
- **Integrated browser: window controls no longer cover its toolbar.** When the
  browser panel is open it's the right-most panel, so the min/max/close overlay
  (fixed top-right) landed on top of the browser's back/forward/reload + address
  bar. The panel now leads with the same `h-9` drag strip the right panel uses, so
  those controls float over an empty strip and the toolbar sits clear below it.
- **History: overlapping stale rows after expand/collapse (+ graph polish).**
  Expanding then collapsing a commit could leave its file rows painted on top of
  the following commits with the branch graph looking cut. Root cause was in the
  shared `VirtualList`: it pushed the virtualizer's `count`/sizes in a *post-render*
  `$effect`, so the render that reads the derived rows saw the previous options for
  one frame â€” enough to strand the absolutely-positioned rows. It now syncs options
  in `$effect.pre` (before the render reads them), so the row set is always current.
  Also, in the History tab: the commit row no longer paints an accent background
  (it sat *behind* the graph gutter and clashed with the node's background-punch),
  and an expanded commit's file rows no longer draw graph lanes through them â€” the
  graph stays put instead of stretching down the file list (rows keep their gutter
  indent via a plain spacer). Removed the now-unused `contGutter`/`continuingLanes`.
- **Kilo Code detection command.** The catalog listed Kilo Code under `kilocode`;
  its real PATH executable is `kilo`, so it now detects correctly.
- **Install-policy field readability.** Settings â†’ Updates â†’ Installation kept its
  compact `w-56` combobox but with short option labels (Ask me / Automatically /
  Manually) and a trimmed one-line description; a small `?` beside it opens a
  hover-card explaining all three policies (`SettingsRow` gained an optional
  `help` snippet for this).
- **Git status not reflected in the UI (file-tree coloring + Changes tab empty).**
  The active worktree's git status was loaded only inside `RightPanel` â€” which
  mounts only while the right panel is open â€” so the file-tree change coloring,
  the project-card dirty badges and the Changes tab could all show nothing despite
  real changes. The load now lives in the always-mounted shell (`+page.svelte`),
  next to the filesystem watcher and keyed off the active worktree, so the status
  follows the worktree regardless of which panel/tab is open. The live
  `git:status-changed` subscription moved with it.
- **Window drag lost in the center panel.** With the top title bar removed, the
  center had no drag handle. Its top band â€” the tab strip (its empty area + the
  flex spacer) and the empty-state canvas (logo + copy) â€” is now a
  `data-tauri-drag-region`, so the window drags again from the center while tabs
  and buttons stay clickable (Tauri matches the exact target).
- **Invisible scrollbars on light themes.** The dense-panel scrollbar
  (`.uxnan-scroll`, used by the file tree, changes/commit panels, diff breadcrumb,
  directory picker, theme editors and virtualized lists) used a fixed white thumb,
  so it disappeared on light themes. It's now a theme-aware `muted-foreground` tint
  (via `color-mix`), visible on both light and dark. The xterm terminal viewport
  keeps its own light thumb (it renders on its own dark surface).

### Changed â€” docs
- **Desktop UI skill consolidated.** The monorepo `AGENTS.md` now scopes a single
  canonical Svelte/desktop skill, `svelte-clean-desktop-ui` (from
  `https://github.com/luisgamas/skills`), to `uxnandesktop/` â€” replacing the prior
  trio (`shadcn-svelte`, `svelte-code-writer`, `svelte-core-bestpractices`). It is
  the token-driven clean desktop UI/UX system to use for all `uxnandesktop/` UI work.

## [0.0.2-alpha.20260628] - 2026-06-28

### Added â€” integrated developer browser
- **A complete in-app developer browser** to preview/debug the systems agents build
  and open the links agents produce â€” **not** a general-purpose browser. It lives in
  a new **right-side "4th panel"**: toggle it from the status bar (globe), or let a
  link route into it. Chrome: back / forward / reload / address bar /
  open-in-system-browser / DevTools.
- **Rendered with a real `WebviewWindow`** (`src-tauri/src/browser.rs` +
  `BrowserPanel.svelte`): the page is a frameless system webview (Chromium/WebView2
  on Windows) **owned by** and **docked to** the main window â€” it loads **any** site
  (Google included, no embedding restrictions) and exposes **real DevTools**, while
  staying light (it reuses the OS webview the ADE already runs). The toolbar lives in
  the panel's DOM; the page window is glued over the panel's content area and
  follows the app's move/resize, so it reads as a 4th panel. It's created lazily on
  open and destroyed on close, and never persists across restarts. The page **fills
  the panel and resizes with it** (the window is non-resizable on its own â€” only the
  panel's handle changes its size); the panel width is persisted (`browserPanelWidth`).
  *(Note: this supersedes an earlier `<iframe>` attempt â€” too limited, blocked by
  `X-Frame-Options` â€” and a native child-webview attempt that froze the app on
  Windows; the owned `WebviewWindow` is the stable, complete approach.)*
- **One link-routing decision point** (`open_url` â†’ `browser::route_url`): every
  link the ADE opens funnels through the user's policy â€” the in-app browser, the OS
  browser, or a per-link prompt â€” with the OS browser always available as a fallback
  (`open_external`).
- **`BrowserSettings` / `BrowserLinkPolicy`** in the persisted `AppSettings`
  (`enabled` Â· `linkPolicy` internal/external/ask Â· `allowAgents` Â· `terminalLinks`
  Â· `homepage`; all `#[serde(default)]` so older state loads unchanged) with a new
  **Settings â†’ Browser** pane (EN/ES).
- **Agents open links in-app automatically.** When the browser is enabled and
  *allow agents* is on, each agent terminal gets `UXNAN_BROWSER_URL` +
  `UXNAN_BROWSER_TOKEN` and a `$BROWSER` shim (`static/hooks/uxnan-browser.{sh,cmd}`,
  written alongside the hook scripts). A URL the agent opens is POSTed to the hook
  server's new **`/browser`** route, which applies the same link policy. Agents can
  also open one explicitly: `curl -X POST "$UXNAN_BROWSER_URL" -H "X-Uxnan-Token:
  $UXNAN_BROWSER_TOKEN" -d '{"url":"â€¦"}'`.
- **Clickable terminal links** (`@xterm/addon-web-links`): **Ctrl/Cmd-click** a URL
  printed in the terminal to open it through the link policy (a plain click is just
  text, like VS Code). Toggle in Settings â†’ Browser.

### Fixed â€” no more console windows flashing open on Windows
- **The packaged Windows app no longer flashes a cascade of console windows on
  launch (and during use).** A release build runs under the Windows `windows`
  subsystem (no console of its own), so every child process the app spawned â€”
  `git` (including the 3s status watcher and the initial repo load), `wsl.exe`
  for WSL repos, and the agent CLIs probed for model discovery / AI commit
  messages â€” got a brand-new console **window** allocated by Windows. They
  appeared as terminal windows blinking open and shut, one after another. The bug
  was invisible in `cargo tauri dev` because a debug build keeps a console the
  children inherit.
- **Fix:** a new `src-tauri/src/winproc.rs` helper (`winproc::command`) creates
  every spawned `tokio::process::Command` with the `CREATE_NO_WINDOW` creation
  flag on Windows (no-op elsewhere). `git.rs` (`git_command`, covering `git` +
  `wsl.exe`) and `aicommit.rs` (agent generation + Codex/Claude/Gemini model
  discovery) now route through it. PTY-hosted shells were never affected â€” they
  run under ConPTY, which is already windowless.

## [0.0.1-alpha.20260627] - 2026-06-27

### Added â€” in-app auto-updater (Settings â†’ Updates)
- **The ADE now checks GitHub Releases for a newer version, downloads it in the
  background and installs it on your terms** â€” built on `tauri-plugin-updater`.
  A slim, dismissible banner under the title bar announces an available version,
  shows download progress, and offers the install choices.
- **Download and install are separate, deliberate steps.** Downloading is
  non-disruptive and runs in the background; *installing restarts the app, which
  stops every running agent* (each agent is a PTY child of the app â€” a restart
  can't keep it alive). So the install is guarded: when an agent is working the
  banner offers **Install when idle** (auto-installs the moment all agents go
  quiet), **Install now** (with a clear "an agent is running" warning), or
  dismiss for later. Before installing, the backend closes terminals cleanly
  (same path as app exit) so nothing is killed mid-write.
- **Update channels: stable Â· nightly** (default *stable*), mapped to GitHub's
  **`prerelease` flag** â€” a normal Release feeds *stable*, a Release marked
  pre-release feeds *nightly* â€” **not** the tag. So a `â€¦-alpha.YYYYMMDD` tag still
  ships to stable as long as the Release isn't flagged pre-release. The updater
  polls a rolling per-channel manifest
  (`â€¦/releases/download/desktop-updater-<channel>/latest.json`). Version
  *comparison* uses the numeric base (`0.0.5`) the MSI bundles, so bump that base
  per release; the pre-release suffix is display-only.
- **Settings â†’ Updates** pane: current version (the **full** release name via the
  new `app_version` command, e.g. `0.0.5-alpha.20260628`, not just the MSI base) +
  manual "Check now", release channel, check-automatically and
  download-automatically toggles (both on by default), and an install policy
  (*Ask me* / *Automatically when agents are idle* / *Only when I trigger it*;
  default *Ask me*). Full EN/ES i18n.
- **Backend** (`src-tauri/src/updater.rs`): `updater_check`, `updater_download`
  (stages the signed installer in memory, emits `updater:download-progress` +
  `updater:downloaded`), `updater_staged`, `updater_install` and `app_version`
  (full display version) commands; a per-channel `endpoint_for`; `UpdaterSettings`
  / `UpdateChannel` (stable/nightly) / `InstallPolicy` added to the persisted
  `AppSettings` (all defaulted, so older state loads unchanged). Signature
  verification uses a free minisign `pubkey` in `tauri.conf.json` (unrelated to OS
  code-signing).
- **Release CI**: `release-desktop.yml` now signs the updater artifacts when the
  `TAURI_SIGNING_PRIVATE_KEY` (+ password) secrets are present and injects the
  full release name as the `UXNAN_VERSION` build env (for `app_version`); a new
  `release-desktop-manifest.yml` reads the published release's `prerelease` flag
  and copies its `latest.json` onto the rolling stable/nightly release the updater
  polls. Both degrade cleanly until the signing key + a published, signed release
  exist (see [`docs/updates.md`](docs/updates.md) and `FOR-HUMAN.md`).
- **Tests**: +2 Rust (`updater.rs` per-channel endpoints) and +6 Vitest
  (`updaterLogic.test.ts` â€” progress fraction + install-policy decision), for
  **100 Rust + 25 Vitest**.

### Fixed â€” history log CLI fallback order
- The `git log` CLI fallback now uses `--date-order` (was `--topo-order`) so it
  matches the primary git2 path (`Sort::TOPOLOGICAL | TIME`). The fast path was
  already correct, so this only affects repos `git2` can't open. `src-tauri/src/git.rs`.

### Changed â€” history branch graph: VS Code swimlane curves
- **The History graph now uses the VS Code swimlane model + true arc
  connectors.** Lanes *compact* â€” when a branch merges, the extra lanes waiting
  for the commit collapse into the node and the lanes to their right shift one
  column left â€” so the graph narrows with flowing curves instead of leaving
  parallel gaps. Connectors are real circular arcs: a quarter-circle (radius â‰ˆ
  one lane) into/out of a node, and a gentle S when a passing lane shifts
  column â€” replacing the previous stable-lane layout and tiny rounded-step
  "L" connectors. Node dots are unchanged (solid dot, with a separate outer
  ring on merges). `src/lib/gitGraph.ts` (swimlane layout â†’ per-row `GraphEdge`
  list) + `src/lib/components/HistoryPanel.svelte` (arc path geometry).

### Changed â€” file tree: dim git-ignored entries
- **The Files tab now dims git-ignored entries (muted + italic),** so files and
  folders git ignores (`node_modules`, `build`, `.env`, â€¦) read as clearly apart
  from tracked/untracked ones â€” matching the convention an IDE file tree uses and
  the mobile app's file browser. The git *change* colours (untracked green,
  deleted red, modified/staged amber) are unchanged; "ignored" is a distinct
  concept layered on top, and it wins over a change colour (an ignored entry
  never has a git change anyway).
- **Backend (`fs.rs` + `gitfast.rs`).** `FsEntry` gained an `ignored: bool`;
  `list_dir` fills it per-listing via the new `gitfast::ignored_flags` (git2
  `is_path_ignored`, run on the blocking pool, best-effort so a non-repo
  directory just leaves every entry un-flagged). Mirrors `git check-ignore`:
  tracked files matching a rule are not flagged. Because the check is per-listing,
  an ignored directory's children are each flagged when it's expanded â€” no
  frontend ancestor-propagation needed. `git status` / the Changes panel are
  untouched (ignored entries never appear there).
- **Frontend** (`FileTreePanel.svelte`, `types.ts` `FsEntry.ignored`): ignored
  rows render muted + italic. Tests: +2 Rust (`gitfast`: `ignored_flags` matches a
  `.gitignore` for files + dirs; all-false outside a repo) â†’ **98** backend tests.

### Added â€” git: visual image diffs
- **Image files now diff visually (before/after) instead of as binary text.**
  Opening the diff of a `.png`/`.jpg`/`.jpeg`/`.gif`/`.webp`/`.bmp`/`.ico`/
  `.svg`/`.avif`/`.tif(f)` change shows the two versions side by side on a
  checkerboard backing, with an "Added (new file)" / "Removed" placeholder for a
  one-sided change. New backend `git::image_diff` + `git_image_diff` command
  (base64-encoded blobs via the new `base64` dep; `HEAD`â†’index for the staged
  view, indexâ†’working-tree otherwise; routes through `wsl.exe` for WSL repos) and
  `image_mime`. Frontend: `isImagePath` (`src/lib/diff.ts`), `DiffViewerState`
  loads the image versions, and the new `ImageDiffView.svelte` renders them
  (DiffPane picks it for image files). 3 new backend tests + EN/ES strings.

### Added â€” git: optional AI commit-message generation
- **Draft commit messages from the staged diff with a local agent (opt-in).** A
  new **Settings â†’ AI commit** section turns it on and keeps it
  non-technical: pick an **agent** (only the installed ones of Claude Code,
  Codex, Gemini, OpenCode, Pi are selectable) and a **model** from a
  **searchable shadcn-svelte Combobox** (`AiModelPicker.svelte`, Popover +
  Command â€” added the `command` + `input-group` ui primitives) with a fixed-width
  trigger, so the hundreds of models OpenCode/Pi can report stay filterable
  instead of overflowing: "Default" plus a live `opencode models` /
  `pi --list-models` / `codex app-server` `model/list`
  query, or Claude's exact concrete versions (`claude-opus-4-8`, â€¦, maintained in
  `agentcli.rs::CLAUDE_MODELS` with a how-to-update guide) / Gemini's curated
  set, the message **language** (Automatic / English / Spanish), **Conventional
  Commits** subject on/off, **extended body** on/off, and free-form **extra
  instructions** â€” no command/flags to configure. When enabled, a **Generate**
  button appears in the commit composer; it runs the agent non-interactively (a
  one-shot subprocess â€” *not* a PTY â€” with stdin closed, a 120 s timeout and
  `kill_on_drop`; no provider API/SDK/keys, just the local CLI), feeds it the
  staged diff (capped at 24 KB) and fills the summary + body. New backend
  `src-tauri/src/agentcli.rs` (resolves each CLI the way the bridge does â€”
  `node <entry.js>` for npm installs, native binary otherwise, so the
  non-interactive run works on Windows) + `src-tauri/src/aicommit.rs` +
  `git_generate_commit_message` / `ai_commit_agents` / `ai_commit_models`
  commands + `git::staged_diff`; `which::resolve`; new `AiCommitSettings`
  (agent + model) on `AppSettings` (off by default, back-compat defaulted);
  `AppError::Agent` variant. Frontend: the settings section (agent + model
  pickers), the composer button (`git.generateMessage`), `aiCommitPresets.ts`
  (supported-agents list), and EN/ES strings. 14 new backend tests (CLI
  resolution / arg building / model-list parsing + prompt building / diff
  truncation / output sanitizing + settings round-trip).

### Added â€” git: WSL repos run through `wsl.exe`
- **Repos opened from a WSL distro now use the distro's own git.** When a repo
  path is a WSL UNC path (`\\wsl.localhost\<distro>\â€¦` or the legacy `\\wsl$\â€¦`,
  in either slash form), the git layer routes every command through
  `wsl.exe -d <distro> git -C <linux-path> â€¦` instead of running the Windows
  `git.exe` against the slow 9P share (which can also disagree with Linux git on
  line endings / file modes / hooks). The new `src-tauri/src/wsl.rs` parses the
  UNC path, `git::git_command` builds the routed invocation (translating any
  WSL-path argument, e.g. a worktree path, to its Linux form), `worktree_list`
  translates the Linux paths git reports back to the registered UNC form so
  per-worktree workspace keys line up, and the `git2` fast path is skipped for
  WSL repos (libgit2 can't see them the way the in-distro git does). Windows-only
  routing; a no-op elsewhere. 8 new unit tests (`wsl` parse/round-trip +
  `worktree_path_for` under a WSL prefix).

### Added â€” git: squash-merged branch cleanup on worktree removal
- **Removing a worktree now cleans up a squash-merged branch.** After the safe
  `git branch -d` (which only deletes truly merged work), the backend now detects
  **patch-equivalence** for a squash merge â€” it synthesizes a dangling commit
  with the branch's tree on top of `merge-base(base, branch)` and asks
  `git cherry` whether the base already contains an equivalent patch â€” and, when
  confirmed, force-deletes the branch (`-D`); otherwise the branch is **kept** so
  no work is ever lost (`src-tauri/src/git.rs` `is_squash_merged` +
  `RemoveOutcome`; 2 new integration tests). `worktree_remove` now returns a
  `RemoveOutcome` (`branchDeleted` / `branchPreserved` / `squashMerged`), and the
  removal toast reflects what happened to the branch
  (`src/lib/state/projects.svelte.ts`, new `toast.worktreeRemoved*` strings).

### Changed â€” git & worktrees follow-ups
- **Commit composer fields use shadcn components.** The commit **summary** and
  **extended description** are now `shadcn-svelte` `Textarea`s, and each
  co-author row is a `shadcn-svelte` `Input`, replacing the hand-rolled
  `<textarea>`/`<input>` markup so the composer inherits the design-system
  focus ring, sizing and dark-mode tokens like the rest of the UI
  (`src/lib/components/ChangesPanel.svelte`).

### Added â€” agents: multi-agent orchestration, per-agent env vars, configurable launch shell
- **Multi-agent orchestration console (spec `02d` Â§3).** A new modal â€” opened
  from the status bar once **â‰¥2 agents** are running â€” lists every live agent
  grouped by type and routes a message to them: to **all** agents, to **one type
  (fan-out)** (e.g. every `claude`), or to the **coordinator's workers**. Mark
  any agent as the **coordinator** (the in-memory task-graph root) to unlock the
  workers target. Delivery is **backpressured** â€” each agent receives its next
  queued message only once it reports free again (precise hook state when
  available, else coarse output activity), so a slow worker is never flooded.
  Per-agent queue depth, status dots and a "go to terminal" jump are shown
  inline. Pure routing/queue logic in `src/lib/orchestration.ts` (unit-tested);
  reactive store (live agents, backpressure timers, PTY delivery) in
  `src/lib/state/orchestration.svelte.ts`; UI in `OrchestrationConsole.svelte`.
- **Per-agent environment variables.** Each agent profile can now carry `env`
  vars (e.g. `ANTHROPIC_MODEL=â€¦`, a proxy/host override), edited as key/value
  rows in **Settings â†’ Agents**. They're set on the agent's shell at launch
  (inherited by the agent process); the ADE's own `UXNAN_*` hook vars always win
  on a key clash. New `EnvVar` model + `env` field on `AgentProfile` (Rust + TS),
  threaded through `launchAgent` â†’ `pty_create` (new `env` param).
- **Configurable agent launch shell â€” Command Prompt by default on Windows.**
  Agents that don't pin their own shell now launch in a configurable default
  (**Settings â†’ Agents â†’ "Agent launch shell"**). The smart default is
  **`cmd.exe` on Windows** (agent CLIs start faster and quote more predictably
  than under PowerShell), else the default terminal profile. New
  `agentShellProfileId` setting + `app.agentShellProfile()` resolver.
- **Shell-aware argument quoting.** The agent launch command line is now quoted
  for the syntax of the shell it lands in (PowerShell / cmd / POSIX), so agent
  args with spaces or special characters (paths, `-p "a prompt"`) survive instead
  of breaking. New pure `src/lib/shell.ts` (`shellKind`, `quoteArg`,
  `buildRunCommand`), unit-tested, replacing the previous whitespace-only quoter.
- **Verified: agent auto-launch on worktree create.** The create-worktree flow
  already auto-launches the chosen agent (global default pre-selected, override
  or "None" per worktree); it now also benefits from the configurable launch
  shell. Removed from `FOR-DEV.md`.
- **End-user docs.** New [`docs/orchestration.md`](docs/orchestration.md) (what
  it is, where to find it, how to activate it, routing, the coordinator/worker
  graph, backpressure, caveats) and
  [`docs/agent-launch.md`](docs/agent-launch.md) (registering agents, per-agent
  env vars, the launch shell, auto-launch, quoting), both linked from the README
  Docs list and cross-linked with `docs/agent-hooks.md`.

### Added â€” frontend unit tests (Vitest)
- First **frontend test harness**: Vitest (`npm test`) with unit tests for the
  pure agent-launch and orchestration logic (`shell.test.ts`,
  `orchestration.test.ts` â€” 19 tests). Minimal `vitest.config.ts` (node env,
  `$lib` alias); no component tests yet.

### Added â€” terminal: tab reorder/MRU, backend ring buffer, CSI-u keyboard protocol
- **Tab reorder + drag between regions.** Tab chips can be dragged: drop one
  elsewhere in its strip to reorder it, or onto another region's strip to move
  it there (an insertion marker shows where it'll land, a label follows the
  pointer, and a region emptied by a move collapses). Implemented with **pointer
  events** (`pointerdown`/`move`/`up` + `elementFromPoint` hit-testing, like the
  split dividers) â€” **not** HTML5 drag-and-drop, which Tauri's native OS
  drag-drop (the file-drop-into-terminal feature) suppresses inside the WebView,
  so dragging didn't work at all. New `terminals.moveTab()` + the handlers in
  `TerminalArea.svelte`. Reordering within a region never remounts xterm;
  crossing regions remounts the pane, which transparently restores from the new
  backend snapshot (below). `src/lib/state/terminals.svelte.ts`.
- **MRU tab cycling + split focus, as configurable shortcuts.** `Ctrl+Tab` /
  `Ctrl+Shift+Tab` cycle the active region's tabs in most-recently-used order (a
  frozen order while you keep pressing; the landed tab becomes most-recent once
  the cycle settles), and `Ctrl+Alt+â†’` / `Ctrl+Alt+â†�` move focus between split
  regions. Both are **rebindable in Settings â†’ Keyboard shortcuts** (new
  "Terminal tabs & splits" group: `cycleTabNext/Prev`, `focusSplitNext/Prev`),
  dispatched by the global handler and, while a terminal is focused, by
  `Terminal.svelte` via `matchAction` so they never reach the PTY.
  `terminals.cycleTab()` / `focusSplit()` + the per-tab MRU list in the store.
- **`Close tab` (Ctrl/âŒ˜+W) now closes any tab â€” including a terminal â€”** with
  the usual save/discard/cancel prompt for an unsaved file (it previously only
  closed file/diff tabs and left Ctrl+W to the shell). Rebindable like the rest;
  rebinding it away restores the shell's `Ctrl+W` (delete-word).
- **Backend hidden-tab ring buffer.** Each PTY now keeps a bounded (256 KiB)
  ring of its most recent output in Rust (`OutputBuffer` in `pty.rs`), marked
  *stale* once it overflows. New `pty_snapshot` command returns it, and
  `pty_create` now reports whether the session was freshly spawned (`created`).
  A pane whose xterm is recreated (e.g. a tab dragged to another region) replays
  the snapshot so its scrollback isn't lost (`Terminal.svelte`). Supersedes the
  client-only `scrollback: 5000` reliance for the remount case.
- **Modern keyboard protocol (Kitty / CSI-u).** New `keyboardProtocol.ts`
  implements the terminal half of the progressive keyboard-enhancement protocol
  (flag stack, query/push/pop/set negotiation via `registerCsiHandler`, and a
  validated `CSI <code> ; <mods> [: <event>] u` encoder). It is **dormant until
  an app enables it**, so existing key handling is unchanged; when active it
  disambiguates `Ctrl+I`/Tab, `Esc`, modified specials and `Ctrl`/`Alt`+letter
  combos, and supports report-event-types / report-all-keys. Functional/nav keys
  fall through to xterm's legacy encoding (see `FOR-DEV.md`).
- **Alt-screen wheel scrolling** is provided by xterm.js (wheel â†’ arrow keys in
  the alternate buffer); verified, no override added that would defeat it.
- **Tests:** +4 Rust unit tests for the ring buffer (now **69** backend tests);
  the CSI-u encoder was validated against known Kitty values during development.
- **Spec/docs:** `architecture/02b-terminal-engine.md` (PTY buffer Â§2, tab/MRU,
  keyboard protocol), `README.md` (test count), `FOR-DEV.md` (items removed),
  `keybindings.ts` + en/es shortcut strings (new "Terminal tabs & splits" group).

### Changed â€” history branch graph looks like VS Code
- **Branch-stable lane colors.** The history graph colored lanes by *column
  index*, so two unrelated branches that happened to share a column looked like
  the same branch. Each lane now carries a color id assigned when it's born and
  kept for its whole life (a reused lane gets a fresh one), so a branch keeps
  its color even as it shifts columns â€” matching VS Code. `src/lib/gitGraph.ts`.
- **Rounded-step connectors + ringed merge nodes.** Branch/merge edges are now
  drawn as VS Code-style rounded steps (vertical â†’ quarter-arc â†’ horizontal)
  instead of straight diagonals, and merge commits render as a solid dot with a
  separate outer ring. `src/lib/components/HistoryPanel.svelte`.
- The log itself was already correct (git2 `Sort::TOPOLOGICAL | TIME` / CLI
  `--topo-order`, offset paging, no merge-shortstat parsing) â€” only the graph's
  visuals changed. Docs: `architecture/02c-git-worktrees.md` Â§6.4.

### Changed â€” agent notifications: precise, hook-driven, enriched
- **No more "agent is idle" notifications.** The coarse output-activity inference
  no longer raises any notification or unread badge â€” it only drives the visual
  "working" dot (`agentMonitor.svelte.ts`). It used to fire ~12 s after an agent
  fell quiet, even when no task had run (just leaving an agent at its prompt).
- **Notifications now come from the precise hook layer** (`agentStatus.svelte.ts`)
  on meaningful transitions â€” `done` / `waiting` / `blocked` (never `working`):
  app in background â†’ native OS notification; app focused â†’ in-app toast; already
  looking at that terminal â†’ nothing. Each non-`working` result also flags the
  worktree unread.
- **Enriched completion notifications.** The Claude Stop hook now reads the
  session transcript and sends the task (last user prompt) + a short **response
  preview** (`summary`, new field threaded through the hook payload â†’ report â†’
  cache â†’ `agent:status-changed` event). The `done` notification reads
  "{agent} finished the task" with the preview (or the task) as the body.
- **Spec/docs:** `architecture/02d-agent-monitoring.md` Â§1/Â§2.1 (payload `summary`,
  notification behavior), `docs/agent-hooks.md` (payload table).

### Changed â€” window chrome relocation: status bar + sidebar
- **Settings entry moved to the projects sidebar** (a full-width outline button
  with a Kbd shortcut hint, under the search button) and removed from the title
  bar. Closing still uses the Settings view's own back button.
- **Status bar reorganized.** The active-workspace **breadcrumb** (repo / branch)
  moved out of the center terminal strip to the **left** of the status bar
  (shared `projects.activeContext`). The **show/hide panel toggles** (left & right)
  now live at the **right** of the status bar and are selectable â€” the primary
  tint (`surface.tab`) shows when a panel is visible, mirroring the right-panel
  tabs. The left toggle left the title bar and the right toggle left the terminal
  strip.
- **Backend indicator is now an icon + popover** (`BackendStatus.svelte`, new
  shadcn `popover`). The color tracks the connection (green/amber/red) and the
  popover surfaces live detail (state, error, project count). The flat
  "N repositories" status-bar text was removed (the count lives in the popover).

### Changed â€” sidebar search palette, shortcuts & command-dialog polish
- **Sidebar search is now a full-width button** (`LeftSidebar.svelte`) that opens
  the command palette, with a `Kbd` shortcut hint (Ctrl/âŒ˜+P). Removed the
  separate quick-switch (Zap) button â€” the search button is the single entry
  point. New reusable `Kbd.svelte` keycap for surfacing shortcuts on big actions.
- **Add-project keyboard shortcut** (`addProject`, default Ctrl/âŒ˜+O, rebindable
  in Settings â†’ Keyboard shortcuts). The directory picker is now mounted at the
  page root and opened via shared `projects.pickerOpen`, so the shortcut works
  even when the sidebar is collapsed.
- **Coherent command dialogs.** The quick-switch palette and the add-project
  picker share a navigation hint bar (`DialogHints.svelte`: â†‘â†“ navigate Â· â†µ
  select Â· Esc exit). The palette gained an accessible `Dialog.Title`/
  `Description` (was missing), and the picker now supports â†‘/â†“ + Enter keyboard
  navigation over its folder list.
- **Spanish (MX) copy fixes.** Replaced "Saltar a un worktree" with "Buscar un
  proyecto o worktree"; reworded the palette/shortcut strings accordingly.
- **Settings â†’ Keyboard shortcuts is grouped into sections** (General Â· Projects
  & navigation Â· Panels Â· Editor) instead of one flat unordered list, so a
  shortcut is easy to locate (`KeyAction.category` + `SHORTCUT_GROUPS`).

### Changed â€” left/right panel polish + any-folder projects + window state
- **Right-panel tabs (Files | Changes | History)** now show a clear, primary-
  tinted **active indicator** matching the left panel's selected card (shared
  `surface` design token in `design.ts`), instead of the easy-to-miss underline.
- **Selection language unified.** Project/worktree cards and the active tab use
  `surface.active` (`bg-primary/15` + primary ring); the selected **agent row**
  uses the lighter `surface.activeNested` (`bg-primary/10`) so it always reads as
  subordinate to its parent card (`ProjectCard`/`WorktreeRow`/`AgentSpace`).
- **Hooks indicator moved.** Removed the per-terminal-tab "install hooks" hint
  (`TerminalArea.svelte`). A single indicator now lives in the **status bar,
  bottom-right** (next to the repo count) and only appears when hooks actually
  need attention â€” not installed, unreadable, or the OS refused them. Backed by
  new `app` hook-health state (`hookInstall`/`claudeHooks`/`hooksNeedAttention`,
  refreshed on startup and after a Settings â†’ Hooks toggle). Claude + generic
  hook scripts still auto-install on startup (`auto_install_hooks` default on).
- **Any folder is now a project.** `repo_add` accepts any directory (git or not)
  instead of rejecting non-git folders; `RepoData.is_git` records which. Non-git
  folders synthesize a single main worktree (`git::list_worktrees`), and
  `git_status`/`worktree_status` return empty/default for them (no error toast).
  The picker can add any folder; non-git project cards hide the worktree
  affordances and use a plain folder icon (`DirectoryPicker`/`ProjectCard`).
- **Window size remembered.** Added `tauri-plugin-window-state` so the window
  reopens at the last size/position/maximized state; bumped the first-run default
  to 1480Ã—920 (`tauri.conf.json`).

### Added â€” filesystem watcher: file tree auto-refresh
- **Backend watcher** (`src-tauri/src/fswatch.rs`, `notify` +
  `notify-debouncer-full`): watches the active worktree root recursively
  (debounced ~300 ms, `.git` filtered) and emits a `fs:changed` event. New
  `fs_set_watch(path?)` command + `FsWatcher` in `AppState`; the watch is aimed
  at the active worktree centrally in `+page.svelte`.
- **File tree** reloads only the affected (already-loaded) directories on
  `fs:changed`, preserving expansion â€” files created/deleted on disk (e.g. by an
  agent) now appear without a manual refresh (`fileTree.svelte.ts`). Unit tests
  for the `.git` path filter. Closes the FOR-DEV "External-change watcher" item.

### Added â€” unified center tabs (terminal | file | diff) + mixed splits
- The center area's `GroupTab` is now a discriminated union
  (`terminal | file | diff`, `terminals.svelte.ts`); files and diffs are real
  tabs in the same region tree instead of full-size singleton overlays, enabling
  any mix of agents/files/diffs across tabs and **mixed splits** (e.g. terminal
  left, editor right). Realizes the already-documented mixed-content tab design
  (`architecture/02b-terminal-engine.md` Â§3.1/Â§3.3).
- Per-tab editor/diff live state lives in an id-keyed registry
  (`FileEditorState` in `files.svelte.ts`, self-contained `DiffViewerState` in
  `git.svelte.ts`) kept out of the serialized tree, so CodeMirror/xterm never
  remount on split/reorder and typing doesn't churn the persisted layout. File
  tabs are restored on startup (by path); diff tabs are transient.
- `DiffPanel.svelte` removed (overlay) â†’ new `DiffPane.svelte`; `+page.svelte`
  no longer overlays the editor/diff; `Ctrl/Cmd+W` closes the active center tab.

### Added â€” unsaved-edit guard + external-change handling
- Closing a dirty file tab prompts **Save / Discard / Cancel**
  (`SaveDiscardDialog.svelte` + `confirm.svelte.ts` service); closing a region
  with several dirty files asks once. Every close path runs the guard and
  disposes per-tab state. Closes the FOR-DEV "Unsaved-edit guard" item.
- When an open file changes on disk while dirty, the editor offers **Reload /
  Keep my changes** (clean files reload silently; diffs reload). New EN/ES i18n
  keys.
- **Spec sync:** `architecture/02c-git-worktrees.md` Â§6 (file-tree watcher,
  editor-as-tab, unsaved-edit guard, external-change, `fs_set_watch`) and
  `architecture/02b-terminal-engine.md` Â§3.3 (editor/diff tabs implemented).

### Added â€” right-panel commit composer options + "History" tab with branch graph
- **Commit composer â€” optional fields (collapsed by default).** `ChangesPanel.svelte`
  now exposes an "Options" `Collapsible` under the summary box with: an **extended
  description** (commit body), one or more **`Co-authored-by:`** entries, an
  **amend last commit** toggle, and a **sign-off** (`Signed-off-by:`) toggle. The
  message is composed in the frontend (`git.svelte.ts â†’ buildCommitMessage`):
  `subject` + blank line + body + blank line + `Co-authored-by:` trailers;
  sign-off is applied by git itself (`-s`) so it uses the configured identity.
- **New "History" tab** (`HistoryPanel.svelte`, third tab in `RightPanel.svelte`).
  Shows the active worktree's commit log (newest first), virtualized
  (`VirtualList`) and paginated ("Load more"), with per-commit ref badges
  (`HEAD`/branches/`tag:`), author and localized relative time. Filterable;
  empty/`not a repo`/`no commits` states handled. Clicking a commit opens its
  full diff as a center **tab** (`CommitPane.svelte`, read-only `DiffView`),
  backed by a self-contained `CommitViewerState` registered in the terminals
  store â€” consistent with how file/diff tabs now open.
- **Integrated branch graph.** A toggle in the History header draws a colored
  lane gutter (branches, merges, splits) left of each commit, computed purely on
  the frontend from each commit's parents (`gitGraph.ts â†’ computeGraph`). The
  graph is shown only over the unfiltered log (a filter would break parent chains).
- **Backend (additive).** `git.rs`/`gitfast.rs`: new `CommitInfo`, `log(limit,
  skip)` (git2 revwalk + CLI fallback, topological order, unborn-HEAD tolerant)
  and `show(hash)` (first-parent diff; hex-validated). `commit()` gained `amend`
  and `sign_off` flags. New Tauri commands `git_log` / `git_show` and the extended
  `git_commit(amend, sign_off)`, registered in `lib.rs`. Unit tests cover
  `parse_log`/`parse_refs` and a real-repo `log`/`show`/pagination round-trip.
- **Spec + i18n updated.** `architecture/02c-git-worktrees.md` Â§3.5 (history/show
  commands) and Â§6 (the right panel is now three tabs + Â§6.4 History/graph). EN/ES
  strings added under `rightPanel.*` (composer) and a new `history.*` namespace.

### Changed â€” Tauri bundle id renamed `com.uxnan.desktop` â†’ `dev.luisgamas.uxnandesktop`
- **`src-tauri/tauri.conf.json` `identifier` rewritten.** The Tauri 2 runtime
  derives its app-data directory from the bundle identifier, so the on-disk
  paths used by `app.path().app_data_dir()` change everywhere:
  - Windows: `%APPDATA%/dev.luisgamas.uxnandesktop/`
    (was `%APPDATA%/com.uxnan.desktop/`)
  - macOS: `~/Library/Application Support/dev.luisgamas.uxnandesktop/`
    (was `~/Library/Application Support/com.uxnan.desktop/`)
  - Linux: `~/.local/share/dev.luisgamas.uxnandesktop/`
    (was `~/.local/share/com.uxnan.desktop/`)
- **Spec updated.** `uxnandesktop/architecture/03-implementation-guide.md`
  Â§"Directorio de Datos de la Aplicacion", `uxnandesktop/docs/build.md` bundle
  identity note, and `uxnandesktop/docs/agent-hooks.md` per-OS hook-installer
  paths all reflect the new id. The Rust code paths are unaffected
  (`app.path().app_data_dir()` is the only thing the app uses, and it follows
  the new identifier automatically).
- **Visible product name unchanged.** `tauri.conf.json` `productName` stays
  `Uxnan Desktop` and the window title stays `Uxnan Desktop`.
- **No user data migration is included.** A pre-existing `com.uxnan.desktop`
  data directory (state JSON + backups + installed Claude hook scripts) is
  not migrated; the next launch starts fresh under the new directory. The
  `FOR-DEV.md` row that mentioned `com.uxnan.desktop` was kept untouched as
  a historical snapshot.

### Changed â€” brand icon, theme variants & startup splash
- **Refreshed brand mark + new dark variant.** `static/logo.svg` (black
  mark on a white, rounded surface) and `static/logo_nb.svg` (black
  stroke, light surfaces) were updated, and `static/logo_wnb.svg` (white
  stroke, dark surfaces) added. `static/favicon.png` and the whole
  `src-tauri/icons/*` set were regenerated from `logo.svg` (rounded,
  transparent corners â€” the Windows/menu icon keeps the PNG alpha).
- **In-app marks swap by theme instead of inverting.** `TitleBar.svelte`
  and the empty-terminal placeholder in `TerminalArea.svelte` now render
  `logo_nb` on light themes and `logo_wnb` on dark themes (toggled by the
  `.dark` class) rather than applying a `dark:invert` filter to a single
  black mark.
- **Startup splash.** A brand splash is painted by `app.html` the instant
  the webview loads â€” before SvelteKit hydrates â€” so the previously blank
  startup window now shows the animated mark (70% â†’ 100% scale while
  untwisting a half-turn). It is theme-aware via `prefers-color-scheme`
  and dismissed on first paint by `+layout.svelte`
  (`window.__uxnanSplashDone`), with a 4 s fallback.

### Added â€” brand mark across every desktop surface
- **Brand assets**: `static/logo.svg` (with white bg, splash fallback) +
  `static/logo_nb.svg` (no bg, the brand mark used in-app and in the
  Tauri icon set); `static/favicon.png` regenerated from the SVG
  (256Ã—256). `src-tauri/icons/*` regenerated from the same source:
  `32x32 / 128x128 / 128x128@2x / Square* / StoreLogo / icon.png /
  icon.ico (16/24/32/48/64/128/256) / icon.icns (16/32/64/128/256/512)`.
- **Title bar brand mark** (`TitleBar.svelte`): the brand mark now
  sits to the left of the "Uxnan Desktop" label, inside the existing
  drag region (so it doesn't break window-dragging). Theme-aware via
  Tailwind's `dark:invert` filter â€” no second SVG variant. The ALPHA
  pill is unchanged.
- **Empty terminal state** (`TerminalArea.svelte`): when an active
  workspace has no terminals, the centered placeholder is now the
  brand mark (`size-24`, `dark:invert`) and the single "+ New
  terminal" button becomes **two actions**:
  - **New terminal** â€” always available (unchanged).
  - **New worktree here** â€” enabled when the active workspace is
    inside a registered repo's context (resolved from
    `terminals.activeWorkspace`); opens `NewWorktreeDialog` pre-pointed
    at that repo. In the Global workspace the button is disabled with
    a tooltip ("Pick a project or worktree in the left panel to enable
    this.").

### Added â€” agent state toasts + auto-installed hooks
- **Agent state toasts**: when an agent's hook reports a meaningful transition,
  a toast fires â€” **done** (success), **blocked** (warning), **waiting** (info),
  named by the agent. `working` is skipped (too noisy). Gated by the existing
  **Settings â†’ Agents â†’ Idle notifications** toggle. (`agentStatus.svelte.ts`.)
- **Auto-installed Claude Code hooks**: the ADE-managed `hooks` block is merged
  into `~/.claude/settings.json` on startup by default (idempotent; self-heals a
  moved script path), so precise states work out of the box. **Settings â†’ Agents
  â†’ Hooks** now has an **Install agent hooks** switch: turning it off removes the
  block and stops re-installing it next launch (`AppSettings.autoInstallHooks`,
  honored in `lib.rs` setup). Docs: `docs/agent-hooks.md`.

### Fixed â€” agent launch command re-typed after visiting Settings
- Opening Settings used to unmount the whole three-panel body, so returning
  remounted every terminal â€” re-running each agent tab's launch command (e.g.
  `opencode` typed again into the already-running agent) and blanking xterm.
  Settings now **overlays** the still-mounted body (`+page.svelte`), and the
  launch command is guarded to be sent **once per terminal id** (`Terminal.svelte`).

### Added â€” in-app toasts (svelte-sonner)
- A `<Toaster/>` (shadcn-svelte `sonner`, themed from the active app theme) mounted
  in `+page.svelte`, with a `$lib/toast.ts` wrapper (`toast`, `toastError`).
- The inline dismissible **error banners** (left sidebar `projects.error`, right
  panel `git.error`) are replaced by non-blocking error toasts, plus **success
  toasts** for commit / push / pull / worktree-removed / project-removed.
  Dialog-scoped inline errors (new-/remove-worktree, directory picker) stay inline.

### Changed â€” git2 fast path for status/diff
- **`gitfast.rs`** (git2 / vendored libgit2): `status_files`, `worktree_status`,
  `diff_file`, `diff_head` and `numstat` now run through libgit2 (off the async
  runtime via `spawn_blocking`), avoiding a `git` subprocess on every 3 s status
  poll and per diff. Each keeps a **CLI fallback** in `git.rs` (spec `02c` Â§3.1:
  git2 + CLI fallback); worktree management, branch listing, staging, commit,
  push/pull and patch-apply stay on the git CLI. 2 git2 integration tests.

### Changed â€” pointer cursor on interactive elements
- Buttons and other clickable controls (roles: button / menuitem / tab / option /
  switch / â€¦, links, `summary`, associated labels) now show the hand cursor;
  disabled controls show `not-allowed`. A global base rule in `app.css` (native
  buttons otherwise default to the arrow cursor).

### Added â€” separate terminal theme per light/dark app theme
- A **switch** in the Terminal themes section: off (default) keeps the single
  grid (Inherit + presets, click to select). On splits the presets into two
  subsections â€” **for the dark app theme** (top) and **for the light app theme**
  (bottom) â€” and you pick one terminal theme in each; it applies by the resolved
  app-theme base. (`AppSettings.terminalThemeMode` + `terminalThemeLightId` /
  `terminalThemeDarkId`; `resolveActiveTerminalTheme` chooses by base.)
- Terminal themes carry a **`base`** tag (light/dark, set in the editor; default
  dark) used only to group them into those subsections â€” additive, it doesn't
  change any existing behavior.

### Changed â€” appearance layout + global terminal fonts + settings hierarchy
- **Settings â†’ Appearance** is now one scrolling page (no tabs): an **Interface**
  heading then a **Terminal** heading, each starting with its **Fonts** section
  then its **Themes** grid.
- **Global terminal typography override** (`AppSettings.terminalFonts`,
  `mergeTerminalTypography`): font family/size/line-height/letter-spacing/weight/
  ligatures applied on top of every terminal theme (wins over each preset's font).
- **Visual hierarchy** via new design tokens (`text.heading`, `text.subheading`):
  every Settings pane now leads with a consistent larger/bolder section heading
  (Appearance, Language, Keyboard shortcuts, Agents, Hooks, Terminal) for coherence.

### Added â€” custom themes + terminal appearance (personalization)
- **Theming engine** (`src/lib/theme.ts`): a `Theme` is a single palette with a
  declared `base` (light/dark) covering every shadcn token, the corner radius,
  and the title/body/mono fonts. `applyTheme` writes the values as CSS variables
  on `<html>` (instant, no rebuild) and toggles `.dark` from the base. Built-ins:
  System, Light, Dark, Midnight, Latte.
- **Settings â†’ Appearance** (`ThemeSettings.svelte`), two sub-tabs (shadcn Tabs):
  - **Interface**: theme grid (applies live), **New theme** / **Edit** open an
    editable **draft** previewed live and **saved only on Save** (Cancel/closing
    discards); **Duplicate**, **Delete**, **import/export** as JSON via file
    (native dialog) or clipboard (partial imports fill from the base); and a
    **global font override** (title/body/mono) that wins over each theme's fonts.
  - **Terminal**: terminal themes are saved **presets** that override the app
    theme *in the terminal only* â€” Inherit + presets, draft Save/Cancel,
    import/export, and per-field **overrides** dots (with the inherited value as
    placeholder). Covers font family/size/line-height/letter-spacing/weight,
    **ligatures** (`@xterm/addon-ligatures`, DOM renderer), cursor style + blink,
    and the full color set (background, text, cursor, selection + 16 ANSI).
- **Themeable fonts**: `--ux-font-body` (UI), `--ux-font-title` (titles, via the
  `font-title` design token) and `--ux-font-mono` (editor + diffs) routed through
  Tailwind's font utilities. Fonts are referenced by installed family name
  (importing font *files* is a tracked follow-up â€” `FOR-DEV.md`).
- **Editors** (`ThemeEditor.svelte`, `TerminalThemeEditor.svelte`) built from
  shadcn-svelte components (Input, Textarea, Switch, Label, Select, Tabs, Dialog).
- **Model**: `AppSettings.activeThemeId` + `customThemes` + `fonts` +
  `terminalThemes` + `activeTerminalThemeId` (frontend-owned shapes, persisted
  opaquely in Rust like `terminalLayout`).
- **Docs**: `docs/theming.md` (app + terminal theme JSON templates).

### Changed â€” agent-hooks docs enriched
- **`docs/agent-hooks.md` rewritten as a guided installer.** Now opens with a
  TL;DR, a state-table ("what do I get"), the ready-made scripts and the
  env-injection contract, then step-by-step install for **Claude Code** (one
  click) and **any other agent** via the generic wrapper, with a
  per-platform breakdown:
  - **Windows â€” PowerShell** (`uxnan-hook-wrapper.ps1`): the
    `-Type / -Command / -Args` argument shape and the quoting caveats.
  - **Windows â€” cmd / batch** (`uxnan-hook-wrapper.cmd`): when to fall back
    from PowerShell and the `%2`â€“`%9` arg-list limit.
  - **macOS / Linux â€” Bash** (`uxnan-hook-wrapper.sh`): exact app-data
    paths for both platforms.
  - **WSL** and **Git Bash on Windows**: which wrapper applies in each
    shell context.
  - **Verify** checklist for all platforms + a **Troubleshooting** section
    covering stale tokens, dimmed (`stale`) reports, "401" from the
    wrapper, and "dot never changes from `working`".
- Adds **app-data path table** per OS (Windows / macOS / Linux) and a
  **reference** section with the full request contract + env vars moved
  here for one-stop lookup.

### Added â€” precise agent states in the terminal tab bar + hooks-discovery hint
- **Tab bar now uses the precise `AgentStatusDot`** (`TerminalArea.svelte`):
  every terminal tab in a region shows the four-state dot (working green /
  blocked amber / waiting orange / done blue / idle gray; stale dimmed) driven
  by `resolveAgentDisplay`, with the same priority as the sidebar
  (hook â€º title â€º output-activity). The coarse pulsing dot from
  `tab.working` is gone â€” a plain terminal with no agent and no activity now
  shows no dot at all.
- **Install-hooks hint** on agent tabs that aren't being driven by the hook
  server: a subtle `Webhook` icon button next to the status dot, only when
  `display.source !== "hook"` and the tab is an *agent* terminal (so plain
  shells and already-hook-driven agents don't see it). Clicking opens
  **Settings â†’ Hooks** so users discover the ready-made per-agent hook
  configs and can wire them up. EN/ES (`monitor.installHooksHint`).

### Added â€” configurable keyboard shortcuts
- **Settings â†’ Keyboard shortcuts**: rebind the app's shortcuts (click a chord to
  record a new one, reset to default, or disable). Persisted in
  `AppSettings.keybindings` (Rust + `types.ts`). Actions: close file/diff
  (`Ctrl/Cmd+W`), save file (`Ctrl/Cmd+S`), quick-switch worktree (`Ctrl/Cmd+P`),
  open settings (`Ctrl/Cmd+,`), toggle left / right sidebar (`Ctrl/Cmd+B` / `J`).
- **`keybindings.ts`**: platform-agnostic chords (`Mod` = Ctrl/âŒ˜), an eventâ†’chord
  matcher, and a CodeMirror-key converter (for the editor's save key). The global
  handler in `+page.svelte` routes shortcuts (skipping terminal focus + the
  settings view); `Ctrl/Cmd+W` only closes the center overlay when one is open.

### Changed â€” right-panel + settings polish (review feedback)
- **Tabs** now carry icons (file tree / git compare), sized from the design tokens.
- **Changes tab header reworked**: dropped the "Changes Â· worktree" label for a
  **changed-file count**, plus a **search/filter** and refresh. **Stage all** /
  **Unstage all** stay in their section headers as secondary (outline) buttons.
  Each file row now shows its **`+added âˆ’deleted`** line counts (`git_numstat` â†’
  `git diff --numstat HEAD`, live with the status watcher).
- **File-tree "expand all"** now loads + expands the tree level by level (capped
  at 1500 folders so it can't freeze on a giant tree).
- **File-tree tab**: dropped the redundant "Files" label (worktree name only) and
  added a toolbar â€” **search/filter**, **collapse all**, **expand all**, **reveal
  in the OS file manager** (`reveal_path` command, via the opener plugin), and
  refresh. The active worktree (left panel) and the open file/diff now use a
  clearer selected style (primary tint + ring).
- **Changes tab**: removed the "view diff" eye button â€” **clicking a file row**
  opens its diff (matching the file tree); the stage/unstage/discard actions stay
  on hover.
- **Settings (full-screen)**: section content is centered in a column (text stays
  left-aligned), **Hooks moved to its own nav item** (fixes the agents-pane scroll
  and declutters it), and a **Keyboard shortcuts** item was added.

### Added â€” right-panel file tree + center file editor
- **Tabbed right panel** (`RightPanel.svelte`, shadcn-svelte Tabs): the existing
  version-control view is now the **Changes** tab (`ChangesPanel.svelte`,
  extracted verbatim), and a new **Files** tab is first, left-to-right. The
  active worktree's git status is loaded by the always-mounted parent so the
  Files tab is colored even while the Changes tab is unmounted.
- **File-tree tab** (`FileTreePanel.svelte` + `fileTree.svelte.ts` store): the
  whole working tree of the selected project/worktree, **lazily expanded one
  folder at a time** (`node_modules`/`target` never load until opened); folders
  first then files, `.git` hidden. Files with a git-tracked change are colored
  (untracked green / deleted red / modified amber) and the **parent folders that
  contain changes** are colored too, reusing the right-panel git status. Tree
  expansion survives tab switches; clicking a file opens it in the center editor.
- **File editor** (`FileEditor.svelte`, overlays the center panel like the diff
  viewer): editable **CodeMirror 6** with **syntax highlighting** per file
  extension (`editorLang.ts`: JS/TS/JSON/CSS/HTML/Markdown/Rust/Python/YAML/XML/
  C++/Java/PHP/SQL/Go), line numbers and undo/redo. A **git change gutter** shows
  added lines (vs `HEAD`) with a light highlight and a small left-edge marker
  that **peeks only the removed lines** on demand â€” never the full diff. **Save**
  with the button or **Ctrl/Cmd+S** writes the file and refreshes the gutter +
  git status. Binary / too-large (> 2 MiB) files show a notice instead of loading.
- **Backend** (`src-tauri/src/fs.rs` + `git::diff_head`): new commands
  `fs_list_dir`, `fs_read_file` (binary / too-large guards), `fs_write_file`
  (atomic temp-write + rename), and `git_diff_head` (working-tree-vs-`HEAD` diff
  for the editor gutter). 3 new unit tests cover the listing order / `.git`
  hiding, the binary / too-large flags, and the atomic overwrite.
- **i18n**: EN/ES strings for the tabs, the file tree, and the editor.
- **Dependencies**: `@codemirror/language`, `@codemirror/commands`,
  `@lezer/highlight`, and the per-language `@codemirror/lang-*` packages for
  syntax highlighting; the `tabs` shadcn-svelte component.
- **Spec**: `architecture/02c-git-worktrees.md` Â§6 (file-tree tab + editor + the
  new filesystem Tauri commands).

### Added â€” ready-made per-agent hook configs (Phase 4 follow-up)
- **Bundled hook scripts** (`static/hooks/`, embedded in the binary at compile
  time and written to `<app-data>/hooks/` on every startup, idempotent):
  - `uxnan-claude-hook.cjs` â€” Node CJS, no deps, cross-platform. Maps Claude
    Code's `UserPromptSubmit` / `PreToolUse` / `PreCompact` / `Notification`
    / `PermissionRequest` / `Stop` / `SessionEnd` events to the ADE's
    `working` / `waiting` / `done` / `blocked` states, POSTing each to
    `UXNAN_HOOK_URL` with `X-Uxnan-Token` + `UXNAN_AGENT_ID`.
  - `uxnan-hook-wrapper.sh` / `.ps1` / `.cmd` â€” generic wrapper for any CLI
    agent. Posts `working` before exec and `done` on exit (with
    `interrupted: true` if the agent crashed). Bash for Unix + Git Bash +
    WSL, PowerShell for Windows, cmd / batch as the no-PowerShell fallback.
- **Settings â†’ Agents â†’ Hooks** (`AgentHooksPanel.svelte`): a one-click
  **Install** for Claude Code that merges an ADE-managed `hooks` block into
  `~/.claude/settings.json` (preserves every other key, marks the block with
  `__uxnan_managed_hooks__: true` so Uninstall only touches ours), plus
  the platform wrappers and their absolute paths so users can wire any
  other agent as the launch command. Honest "Installed" / "Not installed" /
  "Unavailable" badge, "Show JSON config" disclosure with copy-to-clipboard,
  and EN/ES translations.
- **Backend** (`src-tauri/src/agent_hooks.rs`): idempotent install of the
  four scripts to `<app-data>/hooks/`, atomic read/modify/write of
  `~/.claude/settings.json` (sibling-temp + rename), and the
  `__uxnan_managed_hooks__` marker that scopes Install / Uninstall to the
  ADE's own block (user-installed `hooks` survive). New commands:
  `get_hook_install`, `get_claude_hooks_status`, `install_claude_hooks`,
  `uninstall_claude_hooks`, `get_hook_scripts`. 6 new unit tests cover the
  marker detection, the `{{HOOK_SCRIPT}}` substitution, the install
  idempotency, and the camelCase serialization of the Tauri surface.

### Added â€” keep-awake on macOS/Linux + untested-platform notice
- **Keep-awake now covers all three platforms** (`power.rs`): Windows
  (`SetThreadExecutionState`), macOS (`caffeinate -i`), Linux (`systemd-inhibit`),
  each held by the keep-awake worker and released on exit. **macOS/Linux are
  implemented but UNTESTED** (developed on Windows).
- **Untested-platform notice**: when running on macOS/Linux, the status bar shows
  an amber "Untested on <os>" badge (`platform.ts`), and the prevent-sleep setting
  notes the same. The app is only validated on Windows so far (alpha).

### Added â€” Phase 5 (UI batch B): palette, split buttons, virtual lists, sleep toggle
- **Quick worktree switcher** (`WorktreeSearch`): a command-palette opened with
  **Ctrl/Cmd+P** or the sidebar âš¡ button â€” type to filter every worktree across
  projects (branch / path / project), â†‘/â†“ to move, Enter to jump (activates it).
- **TabGroup split buttons**: each terminal region's tab bar now has visible
  split-right (columns) and split-down (rows) buttons, not just the right-click
  menu.
- **Virtualized lists** (`VirtualList`, `@tanstack/svelte-virtual`): the worktree
  palette and the right-panel changed-files list render only visible rows, so a
  huge changeset (e.g. an agent that touched hundreds of files) stays smooth.
  The right panel is now a single virtualized scroll (Staged + Changes sections
  with headers). The diff is already virtualized via CodeMirror; the hierarchical
  project tree is intentionally left non-virtualized (FOR-DEV).
- **Prevent-sleep toggle** (Settings â†’ Agents): exposes `AppSettings.preventSleep`
  (the keep-awake feature added earlier); default off.

### Added â€” Phase 5: full-size diff panel + side-by-side + hunk staging (UI)
- **Diff opens full-size in the center panel** (`DiffPanel`), overlaying the
  terminals (which stay mounted underneath â€” no PTY/xterm torn down). Replaces
  the cramped, fixed-size modal. Header shows the file + Staged/Working badge +
  close; closing returns to the terminals.
- **Right-panel file list**: rows are no longer click-anywhere â€” only the
  buttons act. Each file has an **eye** button to open its diff, a **revert**
  (â†º) button to discard (clearer than a trash can), and stage/unstage (+/âˆ’). The
  changed file's **name is colored** by status (modified/added/deleted/renamed)
  and the open file's row is highlighted.
- **Unified + side-by-side toggle** (`DiffView`): unified is one column;
  side-by-side is two synced CodeMirror views (old left / new right). Both stay
  mounted; CodeMirror is remeasured on reveal/resize so neither renders blank.
- **Per-hunk staging**: a bar above the diff lists each hunk (`#1, #2â€¦`,
  click to scroll to it) with stage / unstage / discard actions, built on the
  `git_apply` backend below. Kept outside the CodeMirror render so it can't
  blank the editor.

### Added â€” Phase 5: hunk-level staging (backend)
- **`git_apply` command** (`git::apply_patch`): applies a unified-diff patch fed
  on stdin, with `cached` (index) and `reverse` flags â€” the backend half of
  hunk-level staging (stage / unstage / discard a single hunk).

### Added â€” Phase 5: keep system awake while an agent works (opt-in)
- **Prevent sleep** (`power.rs`, `AppSettings.preventSleep`, default off): while
  enabled and an agent is working, the ADE asks the OS not to sleep, and releases
  it when no agent is working. A long-lived worker thread owns the request
  (Windows `SetThreadExecutionState` is thread-affine) and **auto-releases after
  2 h** as a safety cap. Windows implemented; macOS/Linux are a no-op for now
  (FOR-DEV). Command `set_prevent_sleep`; the frontend drives it from
  `preventSleep && anyAgentWorking()`. The Settings toggle ships with the UI batch.

### Added â€” Phase 5: rotating backups + schema-migration hardening
- **5 rotating backups** (`persistence.rs`): before each atomic write, the live
  `state.json` is rotated into a numbered ring (`state.bak.1` â€¦ `state.bak.5`,
  oldest dropped), so a bad write or migration can be recovered. Rotation is
  best-effort â€” a backup error never blocks the save. Closes a Phase 0 follow-up.
- **Sequential schema migrations**: `migrate` now applies one `v â†’ v+1` step at a
  time up to `SCHEMA_VERSION` (each future bump is an independent, testable
  transform) and rejects a future version. A missing `version` is still treated
  as current. (Debounced async writes remain a follow-up; the frontend already
  debounces the high-frequency layout writes.)

### Added â€” Phase 4 (Layer 1): local agent hook server + precise states
- **HTTP hook server (`axum`).** The backend binds a small server to an
  ephemeral `127.0.0.1` port at startup (`hooks.rs`). An agent's hook `POST`s a
  JSON state report to `/hook` â€” `{ agentId, status, agentType?, prompt?, tool?,
  interrupted? }`, `status âˆˆ working|blocked|waiting|done` â€” and the ADE
  normalizes it, caches it, and broadcasts `agent:status-changed` to the
  frontend. Unlike the coarse output-activity inference, this distinguishes the
  four precise states. Requests must present the per-launch token in the
  `X-Uxnan-Token` header (rejects stray local processes).
- **Env injection.** Every terminal is spawned with `UXNAN_HOOK_URL`,
  `UXNAN_HOOK_TOKEN` and `UXNAN_AGENT_ID` (the PTY id), inherited by any agent
  run inside it, so a hook knows where to report and which terminal it is
  (`PtySpec.env`, applied in `pty_create`).
- **Persistent cache (TTL 7 d / stale 30 min, spec Â§1.5).** Reports upsert into
  `AppData.agent_cache` (now keyed by `agentId`, carrying status/type/prompt/
  tool/interrupted + first-seen/last-update), persisted atomically and
  TTL-pruned on load (`prune_agent_cache`). New commands `get_hook_info` and
  `agent_states`; the frontend hydrates from the cache and stays live via the
  event (`agentStatus` store; `isStale` after 30 min).
- Wiring a specific agent to call the hook is per-agent configuration â€” see
  [`docs/agent-hooks.md`](docs/agent-hooks.md). Consuming the precise state in
  the sidebar/tab indicators lands in a follow-up increment.

### Added â€” Phase 4 (Layer 2): terminal-title state inference
- **OSC title â†’ state (fallback).** Agents that update the terminal title
  (OSC 0/2, surfaced by xterm's `onTitleChange`) get their state inferred from
  it â€” "thinkingâ€¦/runningâ€¦" â†’ working, "waiting/approval/review" â†’ waiting,
  "error/failed" â†’ blocked, "done/finished/âœ“" â†’ done (`agentTitle.ts`,
  `agentMonitor.noteTitle`). Unknown titles (a plain cwd or `user@host`) are
  ignored. Needs no hook setup; complements Layer 1 for agents that don't report.
- **Unified status resolver** (`agentDisplay.ts`, `resolveAgentDisplay`): merges
  the layers with a clear priority â€” hook (precise) â€º title â€º output-activity â€”
  so the sidebar/tab indicators have one effective state to render.

### Added â€” Phase 4: precise status dots + unread/done badges
- **Colored status dots** (`AgentStatusDot.svelte`) on each agent sidebar row,
  driven by `resolveAgentDisplay`: working = green (pulsing), blocked = amber,
  waiting = orange (pulsing), done = blue, idle = gray; a stale report
  (no update >30 min) is dimmed, with the state + "stale" in the tooltip.
  Replaces the single green working spinner with the four precise states.
- **Unread / done badge** (`unread` store, spec Â§2): when an agent finishes
  (`done`, or settles idle while you're not looking at it), its worktree is
  flagged â€” a red dot on the worktree row and on the project header (so a
  collapsed project still surfaces a child worktree's result). The flag clears
  when you open that worktree or refocus the window; the dock/taskbar shows the
  count via `setBadgeCount` (best-effort per OS). The hook server owns this when
  it's driving a tab, so the coarse inference doesn't double-fire.

### Added â€” Phase 4: custom agent logos
- **Custom logo per agent** (Settings â†’ Agents): the logo is now a button â€”
  pick any image and it's stored inline as a 64Ã—64 PNG `data:` URL on
  `AgentProfile.icon` (`logo.ts`), so it persists with no filesystem path to
  resolve; a small âœ• resets to the catalog logo. Custom logos render everywhere
  catalog logos do (`agentLogoSrc` now passes `data:`/`http`/absolute through).

### Changed â€” agents: per-worktree agent override
- **Choose the agent when creating a worktree** (New worktree dialog): a "Launch
  agent" picker (None + your configured agents, with logos) preselects the global
  default and overrides what launches into that worktree
  (`projects.createWorktree` gains an `agentId`: a specific id, `null` for none,
  or omit for the global default).

### Changed â€” agents: detect in any terminal + close-on-exit
- **Process detection (any terminal).** A background scan (every 2 s, `procscan`
  + `sysinfo`) walks each terminal's process tree and reports the agent running
  in it â€” matching the catalog + your configured agents by exe name or
  command-line token (incl. `cmd-cli` package folders like `gemini-cli`), so it
  covers real exes (`claude.exe`) *and* node-shim CLIs (`codex`/`gemini`/â€¦). A
  terminal that starts an agent â€” even one you typed by hand â€” gets its agent
  sidebar row + tab name; when the agent exits, the row disappears and the tab
  reverts to the shell name. The tab title follows the current agent
  (`agentName ?? base title`), so re-running a different agent renames it. The
  frontend syncs the commands to look for via `set_agent_commands`.
- **Accurate terminal close.** Shell exit is now detected by waiting on the
  shell process (`try_wait`) instead of the PTY's read-EOF, which on Windows
  ConPTY was unreliable â€” it could fire during a full-screen agent's teardown
  (closing the tab when the shell was still alive) or *not* fire when the shell
  exited (leaving an unwritable pane). Now running `exit` closes the tab
  completely, while an agent quitting just drops you back to the shell. Added a
  close shortcut: **Cmd+W** (mac) / **Ctrl+Shift+W** (plain Ctrl+W stays the
  shell's delete-word).

### Changed â€” sidebar: per-agent rows + collapsible agent spaces
- **Cards declutter into agent rows.** The generic activity dot and the
  open-terminal count are gone from project/worktree card headers (only the git
  diff badge stays). Each project and worktree now shows a **collapsible list of
  its agent terminals** (`AgentSpace`): one clickable row per *agent* terminal
  (plain terminals get no row), with the agent's logo, a spinner while it's
  working, and click-to-jump to that terminal. Collapsed, it shows a count + a
  working spinner.
- **Space-aware notifications.** An agent-idle notification now fires when you're
  not looking at that terminal (a different workspace/tab is showing, or the
  window is unfocused) â€” not just on window blur. New **Settings â†’ Agents â†’ Idle
  notifications** toggle (`AppSettings.agentNotifications`, default on).
- Agent terminals are tagged at launch (`tab.agentName` + `tab.agentIcon`) so the
  rows and monitoring know which terminals are agents.

### Added â€” Phase 4 (increment 1): agent activity monitoring
- **Activity inference** (universal, no agent setup): a terminal producing output
  is "working", quiet for 3 s is idle, exited is done. A pulsing dot shows on the
  worktree row/card and the terminal tab while it's working (`agentMonitor` +
  `tab.working`).
- **Native notification** (`tauri-plugin-notification`) when an *agent* terminal
  settles idle (â‰¥ 12 s) while the app is **unfocused** â€” i.e. an agent likely
  finished/paused while you were away. One per idle period, re-armed on new
  output; permission is requested lazily on first use.
- Precise per-state monitoring (working/blocked/waiting/done) is deferred to a
  hook-based approach â€” see FOR-DEV.

### Fixed â€” terminal: fewer resize jumps + multi-line key
- **No redundant PTY resizes.** `fitToPane` resizes the PTY only when cols/rows
  actually change, and the `ResizeObserver` is debounced â€” so a spurious SIGWINCH
  no longer makes a full-screen agent TUI repaint and the viewport jump (e.g.
  while dragging a split divider). Scrolling *inside* a live full-screen agent is
  still disabled by the agent's alternate screen buffer (standard, like vim/htop).
- **Shift+Enter / Alt+Enter insert a newline** (xterm otherwise collapses them to
  a plain Enter) for multi-line agent prompts. `Ctrl+â†�/â†’` word-nav already passes
  through to the shell/agent.

### Added â€” terminal shell detection + working default profiles
- **Seeded profiles** on a fresh install are now the platform's guaranteed shells
  (Windows: **Windows PowerShell** with `-ExecutionPolicy Bypass` + **Command
  Prompt**; Unix: login shell + bash) instead of one empty placeholder. An
  untouched empty-starter install is upgraded to this seed on load.
- **PowerShell launches with `-ExecutionPolicy Bypass`** (process-scoped) so
  npm-installed agent shims (`.ps1`) run under Windows' default Restricted policy
  â€” fixes agents that wouldn't start in Windows PowerShell.
- **Shell detection in Settings â†’ Terminal**: the Add-profile template picker
  greys out shells that aren't installed and offers **"Add detected shells"** to
  seed every installed one in one click (PowerShell 7, Git Bash, WSL surface only
  when present). Reuses the command-detection backend.

### Fixed â€” worktrees, status sync & error banners
- **Robust worktree removal.** The worktree's terminals/agents are now killed
  *before* removal â€” on Windows a shell whose CWD was inside the worktree held
  the folder open and blocked deletion, leaving half-removed worktrees ("not a
  working tree" / "not a git repository", empty leftover folders, and a sibling
  vanishing when prune then swept it up). Backend removal is best-effort now:
  graceful â†’ forced â†’ prune â†’ delete any leftover directory (with retry), and it
  tolerates an already-broken worktree instead of erroring.
- **Canonical worktree paths** (forward slashes, matching `git worktree list`).
  A freshly-created worktree's per-worktree terminal-workspace key now lines up
  with its sidebar row â€” fixing the auto-launched **default agent** opening in an
  invisible workspace (it looked like it didn't launch).
- **Live project-card status.** The git review panel pushes the worktree's
  dirty/ahead/behind to the project card, so the badge clears right after a
  commit â€” no manual "Refresh worktrees & status".
- **Dismissible error banners** (left sidebar + right panel) with an Ã—, so a git
  error no longer sticks until the next refresh.

### Added â€” auto-launch a default agent on worktree create
- **Default agent** setting (Settings â†’ Agents â†’ "Default agent", `None` by
  default): when set, creating a worktree auto-launches that agent in the new
  worktree's terminal workspace. Opt-in â€” `None` never starts an agent unasked.
  New `AppSettings.defaultAgentId`; `projects.createWorktree` calls
  `app.launchAgent` after the worktree is created and selected.

### Changed â€” Phase 3 closed: diff viewer on CodeMirror 6
- **Diff viewer rebuilt on CodeMirror 6** (`@codemirror/state` + `@codemirror/
  view`): read-only, **virtual-scrolls large diffs**, supports text selection,
  and colorizes add/remove/hunk lines via line decorations (replacing the
  hand-rolled renderer). Diff fetches now abort after **30 s** so the UI can't
  hang on a pathological diff.
- This closes Phase 3 (status + diffs + live watcher + push/pull + diff viewer).
  Side-by-side view, hunk/line staging and virtual-scroll polish move to Phase 5;
  the `git2` migration and AI commit messages remain tracked in FOR-DEV.

### Added â€” Phase 3 (increment 2): live status + push / pull
- **Real-time status.** A background watcher (Tokio interval, 3 s) polls the
  worktree the right panel is reviewing and emits `git:status-changed` only when
  it changes; the panel updates live as an agent edits files. The watcher
  **pauses while the window is unfocused** (Tauri `WindowEvent::Focused`). The
  frontend sets the watched worktree via `git_set_watch` and applies events for
  the worktree it's showing (skipping mid-action to avoid flicker).
- **Push / pull.** `git_push` and `git_pull --ff-only` with an ahead/behind bar
  in the commit composer (counts + Pull/Push buttons, enabled per ahead/behind).
  Push is never retried; pull is fast-forward-only so it can't start a surprise
  merge.

### Added â€” Phase 3 (first increment): git status & diffs in the right panel
- **Right-panel review** (`RightPanel`): the active worktree's changed files split
  into **Staged** and **Changes** (untracked included), each row showing its
  status code; click a file to see its diff.
- **Diff viewer** (`DiffView`): a colorized unified diff in a dialog (added/removed/
  hunk lines). CodeMirror 6 is a follow-up.
- **Staging & commit**: per-file stage / unstage / discard (discard confirms
  first), stage-all / unstage-all, and a commit composer (message + Commit).
- **Backend** (git CLI, `git.rs`): `git_status` (porcelain v1 `-z`, rename-aware),
  `git_diff` (tracked + untracked via `--no-index`), `git_stage`/`git_unstage`/
  `git_stage_all`/`git_unstage_all`/`git_discard`/`git_commit`. New `FileChange`
  type (`types.ts`), `api.ts` wrappers, and a `git` store keyed by the active
  worktree (reloads on switch / after each action / manual refresh).
- Deferred (FOR-DEV): real-time 3 s status polling + Tauri events, CodeMirror,
  hunk/line-level staging, AI commit message, image diffs, push/pull/sync, the
  `git2` migration.

### Changed â€” agents: shell-aware launch, install detection, brand logos
- **Agents now launch inside a shell.** Instead of spawning the bare command â€”
  which only worked for real `.exe` agents (`claude`, `agy`) and failed for npm
  `.ps1`/`.cmd` shims (`codex`, `gemini`, `opencode`, `pi`) â€” the ADE opens the
  agent's terminal profile and types the command into it, so PATH/PATHEXT shims
  resolve. Fixes agents not starting under Windows PowerShell.
- **Per-agent terminal.** Each agent picks which terminal profile (shell) to
  launch in â€” any built-in or user-added profile â€” defaulting to the default
  terminal profile. New `AgentProfile.terminalProfileId`. The command is typed
  into the freshly-started shell (transient, never persisted/re-run on restore).
- **Install detection + catalog.** Settings â†’ Agents shows a catalog of known
  agents (Claude Code, Codex, Gemini CLI, OpenCode, Pi, Antigravity, Goose,
  Grok, Kilo Code, Kimi, Qwen Code); the backend (`agents_detect`, PATH+PATHEXT)
  reports which are installed and only those are addable â€” one-click, or "Add all
  installed". Replaces the old static template list. "Add custom agent" remains.
- **Brand logos** (`static/agents/*.svg`, `AgentLogo`) in the catalog, the agent
  editor and the launch menu. New `AgentProfile.icon` stores the logo key; logos
  also resolve by command (`agentLogoKey`), so agents added before icons existed
  still show their brand mark.

### Fixed
- **Project sort menu**: relabel the default ordering "Default" (was the awkward
  "Added order"), and widen the menu (`min-w-44`) to match the other dropdowns.

### Added â€” agents track (registry + launch)
- **Agents registry** in **Settings â†’ Agents**: register CLI coding agents
  (name + command + args) from built-in templates (Claude Code, Codex, Gemini,
  Aider, opencode) or a blank entry. Persisted in `AppSettings.agentProfiles`
  (Rust `AgentProfile` + `types.ts`), round-tripped through `update_settings`
  with a `#[serde(default)]` so older state still loads.
- **Launch an agent into a worktree**: a Bot menu on every project header and
  worktree row (`LaunchAgentMenu`) lists the configured agents and runs the
  chosen one in a terminal inside that worktree's checkout (its workspace), or
  deep-links to **Settings â†’ Agents** when none are configured yet.
- Settings panes are now deep-linkable (`app.openSettings(section)`).
- Fully internationalized (EN/ES) and built on the design tokens.
- Out of scope here (Phase 4): agent **status** monitoring, hooks server,
  notifications, and auto-launch on worktree create.

### Changed â€” full i18n coverage + icon-only panel toggles
- **i18n now covers the whole UI**: the right "Changes" panel, the status bar
  (backend state + repository count), the terminal-profile editor, the Settings
  terminal section, the "exited" tab badge, the "Alpha" tooltip, and the shadcn
  dialog close labels are translated. From here on every new string goes through
  `i18n.t`.
- **Panel toggles use Lucide icons** (`PanelLeft` / `PanelRight`) instead of the
  hardcoded `â˜°` / `â‡†` glyphs, matching the other toolbar buttons.

### Added â€” internationalization (i18n)
- **Multilingual UI** (English default + Spanish): a dependency-free i18n layer
  (`src/lib/i18n/`) with one dictionary file per locale (`en.ts` is the
  source-of-truth `MessageKey` type; other locales are
  `Record<MessageKey, string>`, so a missing key fails to compile). `i18n.t(key,
  params)` interpolates `{placeholders}` and is reactive to the language setting;
  `i18n.plural(n, â€¦)` handles counts.
- **Language follows the device** (`navigator.language`) by default and can be
  set manually in **Settings â†’ Language** (System / English / EspaÃ±ol). Persisted
  in `AppSettings.language` (backend `model.rs` + `types.ts`).
- Translated the main surfaces: left panel (sidebar/project/worktree cards +
  menus + dialogs), terminal area (top bar, breadcrumb, context menu, empty
  state), the new-worktree and directory-picker dialogs, the title bar and
  Settings. Adding a language is one file + one line â€” see `docs/i18n.md`.

### Added â€” design tokens (sizing & emphasis)
- **Reusable sizing/emphasis scale** in `src/lib/design.ts` (icon sizes, ghost
  icon-button footprint, text roles) documented in `docs/design-tokens.md`.
  Informational text/icons are intentionally smaller and muted; control icons
  and titles get their own role. Applied across the left panel
  (`LeftSidebar`, `ProjectCard`, `WorktreeRow`), the terminal top bar
  (`TerminalArea`) and the directory picker to fix the uneven density (oversized
  header/card icons, too-large floating-menu text, over-bold informational text).

### Changed â€” left panel redesign: projects with nested worktrees
- **Single hierarchical Projects tree** (`LeftSidebar.svelte`, `ProjectCard.svelte`,
  new `WorktreeRow.svelte`; `WorktreeCard.svelte` removed) replaces the two flat
  Projects/Worktrees lists that were confusing (duplicate "main"s, unclear
  parent/child). Each **project header is its own "main" context** (selectable)
  and **expands to show its non-main worktrees as nested sub-rows**. Selecting a
  project or worktree makes it the active terminal context (its terminals show);
  the row is highlighted. Search filters projects and their worktrees and
  auto-expands matches.
- **Per-row status + "running terminals" indicators**: each project/worktree
  shows its dirty/ahead/behind badges and, when it has live terminals, a
  terminal-count indicator â€” so you always see where your shells are.
- **Terminal context is read-only in the top bar** (`TerminalArea.svelte`): the
  confusing workspace-selector dropdown is replaced by a `repo / branch`
  breadcrumb; the **left panel is the single place to switch context**. Creating
  a worktree selects it.

### Added â€” Phase 2: per-worktree terminal workspaces (completes Phase 2)
- **Terminals are now grouped into workspaces** (`terminals.svelte.ts`): one per
  worktree (keyed by its path) plus a **Global** space (`""`) for unassigned
  terminals. Selecting a worktree shows its terminal set and hides the others,
  while every workspace (and every region/tab) stays mounted so background
  worktrees keep streaming and their PTYs keep running. The store gained a
  workspace layer (proxying the existing region/split logic to the active
  workspace via getters), `setWorkspace`/`dropWorkspace`, all-workspace
  serialize/restore, and cross-workspace `markExited`.
- **Workspace switcher** in the terminal top strip (`TerminalArea.svelte`): a
  dropdown listing Global + each worktree that has terminals, showing the active
  one. Clicking a worktree card (`projects.setActiveWorktree`) or its "open
  terminal" / a project's "open terminal" switches to that workspace; removing a
  worktree drops its workspace (killing its PTYs).
- **Persistence** now stores every workspace's layout + the active key
  (`SavedTerminalLayout`); restored on startup.

### Changed â€” directory picker: manual path entry
- The in-app directory picker's current-path display is now an editable input:
  type or paste any path and press Enter to jump there (git repos in the listing
  are still flagged). Complements click-to-navigate.

### Added â€” Phase 2: in-app directory picker
- **In-app project picker** (`DirectoryPicker.svelte`) replaces the OS-native
  folder dialog: a shadcn `Dialog` that browses sub-folders (up/down), flags git
  repositories, and adds the current or any listed repo. Backed by a new
  `browse_dirs` command + `browse` module (lists dirs, marks `.git`, hidden
  folders excluded, sorted; +1 test, 25 passing). The projects store gains
  `addProjectPath`; the unused `pickDirectory`/`@tauri-apps/plugin-dialog`
  frontend wrapper is removed.

### Added â€” Phase 2: worktree status badges
- **Status badges on worktree cards** (`WorktreeCard.svelte`): each worktree
  shows its uncommitted-change count and ahead/behind-upstream counts. Backed by
  a new `worktree_status` command + `git::worktree_status` (parses
  `git status --porcelain=v1 --branch`); the projects store keeps a
  `statusByPath` map refreshed on load and after create/remove. +2 tests
  (`parse_status_porcelain`), 24 passing.

### Added â€” Settings screen & terminal profiles
- **Settings screen** (`Settings.svelte`, opened from a gear in the title bar):
  a dialog with a section nav â€” **General** (theme: System/Light/Dark, applied
  live and persisted) and **Terminal**. New `app.settingsOpen` state.
- **Configurable terminal profiles** (`TerminalProfile { command, args }` in
  `AppSettings`): each new terminal is spawned from a profile, so PowerShell,
  Command Prompt and WSL (Windows) â€” or any shell â€” are first-class. The backend
  seeds a single **empty starter profile** (placeholders teach configuration) and
  replaces an untouched legacy auto-seed; a blank command falls back to the
  platform default shell. `pty_create` now accepts `args` (`PtySpec.args`).
- **OS-grouped profile templates** (`terminalTemplates.ts`): Settings â†’ Terminal
  â†’ **"Add profile â–¾"** offers presets grouped by Windows / macOS / Linux (plus a
  blank profile); a per-profile editor (name, command, args) and a default-profile
  picker.
- **Profile-aware new terminals**: the title-strip **+ Terminal** opens the
  default profile and its â–¾ caret picks any profile; region "+", splits, the
  context menu and project/worktree "open terminal" all use the default profile.
  The chosen shell/args **persist in the saved layout**.

### Changed
- **Terminal follows the app theme**: xterm colors and the terminal-area
  background switch with light/dark (`app.terminalPalette()`) and re-theme live â€”
  fixing unreadable text on a forced-dark surface in light mode.
- **Terminal content padding**: panes get inner padding (the FitAddon accounts
  for it) so output no longer touches the edges.

### Added â€” Phase 2 (git & worktrees) â€” left-panel UX rework
- **shadcn-svelte component library**: real components from the official registry
  under `src/lib/components/ui/` (button, input, dialog, dropdown-menu,
  collapsible, separator, badge, card, tooltip, select), plus the canonical
  `WithElementRef` / `WithoutChild*` type helpers in `utils.ts`. `tailwind-merge`
  bumped to v3 (correct for Tailwind v4); `bits-ui`, `tailwind-variants` and
  `@lucide/svelte` added. The monorepo `AGENTS.md` now scopes the Svelte/desktop
  skills (shadcn-svelte, svelte-code-writer, svelte-core-bestpractices) to
  `uxnandesktop/` and the Flutter skills to `uxnanmobile/`.
- **Redesigned left panel** (`LeftSidebar.svelte`): the Projects/Worktrees tabs
  are gone. One panel with a top **search** box (filters projects *and* worktrees
  together) over two **collapsible** sections â€” Projects and Worktrees (collapsed
  by default). Either section expands to fill the remaining height while the
  other is collapsed, or they share it 50/50.
- **Project cards** (`ProjectCard.svelte`): name, path and a worktree-count badge,
  with top-right actions â€” open a terminal in the repo, **New worktreeâ€¦**, and a
  â‹¯ menu (copy path, remove project with confirmation).
- **New-worktree dialog** (`NewWorktreeDialog.svelte`): branch name + a
  **base-branch picker** (shadcn `Select`, preloaded with the resolved default)
  + a live preview of the worktree folder path.
- **Worktree cards** (`WorktreeCard.svelte`): branch (+ `main` badge), owning
  repo and path; click to mark active; actions to open a terminal there and a â‹¯
  menu (copy path, remove). Removal **escalates to a forced remove** when the
  worktree has uncommitted changes.
- **Worktree backend** (`git.rs`, `commands.rs`): `branch_list` (local branches +
  resolved default base `origin/HEAD` â†’ `main` â†’ `master` â†’ `HEAD`);
  `worktree_create` now takes a `base` and uses `--no-track` (avoids a false
  "behind upstream" before first push); `worktree_remove` with a dirty-changes
  preflight, `prune`, and a safe branch delete. +1 test (17 â†’ 18 passing).

### Changed
- **The app starts with no terminal open** (`terminals.svelte.ts`,
  `TerminalArea.svelte`): the center area begins empty with a "New terminal"
  empty-state and a global **+ Terminal** button in the top strip; terminals are
  opened from a project/worktree or that button. A persisted layout from a
  previous session is still restored, and closing the last terminal now leaves
  the area empty instead of respawning a shell.
- **Webview default context menu suppressed** (`+page.svelte`): the browser/dev
  right-click menu no longer appears (kept on text fields for paste); the
  terminal's own tab/pane menus are unaffected.

### Added â€” Phase 1 completion (persistence & lifecycle)
- **Terminal layout persistence**: the region/tab layout is serialized
  (structure only â€” splits, ratios, per-tab title/cwd, active tab) and saved
  (debounced, atomic) via a new `set_terminal_layout` command into
  `AppData.terminal_layout`; restored on startup in `app.init` (`serializeArea`
  / `restore` in the store). Fresh shells spawn on restore; the UI waits for the
  store to hydrate before mounting terminals so none is spawned then discarded.
- **Kill all PTYs on app exit** (`PtyManager::close_all` wired to
  `RunEvent::ExitRequested` in `lib.rs`) so no shell/agent is left running after
  the window closes.
- **Bounded terminal scrollback** (`scrollback: 5000`) caps per-terminal memory
  â€” the effective limit for hidden terminals (which stay mounted).
- With this, **Phase 1 (terminal core) is complete**; remaining terminal items
  (tab reorder / drag-between-regions / MRU, the backend ring buffer, and
  per-worktree terminal association) are Tier 2 / Phase 2 and tracked in
  `FOR-DEV.md`.

### Added â€” Phase 1 (terminal splits & interaction)
- **TabGroup region layout** (`src/lib/state/terminals.svelte.ts`,
  `TerminalArea.svelte`): the center area is now a tree of regions
  (`AreaNode = TabGroup | AreaSplit`). Each region has its own tab strip (each
  tab = one PTY) and "+ New" button; **Split right/down** divides a region into
  two with a draggable ratio (nestable). Terminals render in a flat,
  PTY-id-keyed layer positioned from `computeAreaLayout`, so splitting/closing
  **never remounts xterm or restarts a process** â€” fixing the earlier bug where
  the first pane reprinted its shell startup and running processes were killed
  on split/close.
- **Terminal copy/paste**: `Ctrl+C` (copies when there's a selection, else
  SIGINT) / `Ctrl+V`, plus a right-click context menu (Copy Â· Paste Â· Split
  right/down Â· New terminal Â· Close terminal) on both the terminal and the tab.
  Clipboard via `tauri-plugin-clipboard-manager` (`src/lib/clipboard.ts`, with a
  `navigator.clipboard` fallback for the web preview).
- **File drag-and-drop**: dropping files onto a terminal inserts their quoted
  paths into the terminal under the cursor (Tauri `onDragDropEvent`).

### Fixed
- **`pty_create` is idempotent** (`src-tauri/src/pty.rs`): re-creating an
  existing PTY id is a no-op instead of spawning a replacement, so a stray
  double-create can never restart a live shell/agent. +1 test (16 â†’ 17 passing).

### Changed â€” UI
- **Right-panel toggle relocated** out of the title bar (next to min/max/close)
  into a slim strip at the top-right of the center panel, so it stays visible
  when the right panel is hidden.
- **Slim themed scrollbars** for the terminal viewport and sidebars
  (`.xterm-viewport` / `.uxnan-scroll` in `app.css`) instead of the chunky OS
  default.

### Added â€” Phase 2 (git & worktrees, in progress)
- **Git backend** (`src-tauri/src/git.rs`): repo/worktree ops via the git CLI
  (`tokio::process::Command`, `shell:false`) â€” `is_git_repo`, `repo_name`,
  `worktree_path_for`, `add_worktree` (`git worktree add -b`), and
  `list_worktrees` with a `--porcelain` parser that surfaces **worktrees created
  by CLI agents**, not just ADE-created ones. Commands: `repo_add` /
  `repo_remove` / `repo_list` (repos persisted in `AppData`), `worktree_create`,
  `worktree_list`. New `AppError::Git` / `AppError::Invalid`; Tokio `process`
  feature enabled; `tauri-plugin-dialog` added for the native folder picker.
- **Tabbed left sidebar** (`LeftSidebar.svelte`): **Projects** tab (add a repo
  via the native folder picker â†’ `repo_add`, list, remove) and **Worktrees** tab
  (create on a new branch via a minimal form â†’ `worktree_create`, list per repo,
  and an "Open terminal here" action that spawns a shell in the worktree's cwd).
  Terminals now accept an optional `cwd` (`terminals.create({ cwd })`).
- âš ï¸� The add-project / create-worktree **UX is intentionally superficial** for
  this review pass and must be reworked (proper dialog, validation, feedback,
  base-branch picker, richer cards). Tracked as the top Phase 2 item in
  `FOR-DEV.md`.

### Changed â€” UI
- **Custom title bar** (`TitleBar.svelte`): the OS window chrome is disabled
  (`decorations: false`) and replaced with an in-app bar matching the app's
  surfaces â€” drag region, sidebar toggles, an **ALPHA** badge (neutral, readable
  in light and dark), and minimize / maximize / close controls
  (`@tauri-apps/api/window`; capability permissions added). Degrades gracefully
  in a plain browser.
- **Layout fix**: the center terminal area and its tab stack are now
  `overflow-hidden`, so the xterm canvas can no longer paint over the right
  panel when the left sidebar is toggled (was visible in the web build).

### Added â€” Phase 1 (terminal core, in progress)
- **PTY backend** (`src-tauri/src/pty.rs`): `PtyManager` over `portable-pty` 0.9
  (ConPTY on Windows). `create(PtySpec, on_output, on_exit)` spawns a shell in a
  pseudoterminal and streams stdout/stderr from a dedicated reader thread via
  caller-supplied sinks (so it's unit-testable without an `AppHandle`); plus
  `write`, `resize`, and idempotent `close` (kills the child). Default shell =
  PowerShell on Windows / `$SHELL` elsewhere; default cwd = home.
- **PTY commands** (`commands.rs`, registered in `lib.rs`): `pty_create`,
  `pty_write`, `pty_resize`, `pty_close`. The frontend picks the `id` and
  subscribes to `pty:output:{id}` before spawning, so no early output is lost;
  `pty:exit:{id}` fires when the process ends. `AppState` now owns the
  `PtyManager`. New `AppError::Pty` / `AppError::NotFound` variants.
- **Terminal UI**: `Terminal.svelte` (xterm.js + fit + WebGL-with-DOM-fallback,
  bidirectional PTY wiring, refit on resize/activate) and `TerminalArea.svelte`
  (tab bar: create / close / switch; hidden tabs stay mounted so their PTYs keep
  streaming). Wired into the center panel; tab state in
  `src/lib/state/terminals.svelte.ts`. Deps: `@xterm/xterm`,
  `@xterm/addon-fit`, `@xterm/addon-webgl`.
- Tests: 4 PTY unit tests (lifecycle incl. real shell writeâ†’echoâ†’readâ†’close with
  a ConPTY `ESC[6n` responder, unknown-id `NotFound`, idempotent close, default
  shell). Backend `cargo test` 12 passing, clippy + fmt clean; frontend
  `npm run check` 0/0, `npm run build` OK.
- Deferred to later Phase 1 increments (see `FOR-DEV.md`): pane splits
  (recursive binary tree), tab reorder/MRU, tab/split layout persistence,
  backend hidden-tab ring buffer, kill-all-on-exit.

### Fixed â€” docs
- **Stale internal cross-links in the architecture spec** corrected so every
  reference resolves to an existing file (`architecture/00-index.md`,
  `01-product-vision.md`, `02d-agent-monitoring.md`). The broken targets came
  from the pre-reorganization numbering; mapped by topic to
  `02b-terminal-engine.md`, `02c-git-worktrees.md`, `02d-agent-monitoring.md`,
  and the old `02e-implementation-guide.md` â†’ `03-implementation-guide.md` (the
  "GuÃ­a de ImplementaciÃ³n" nav) / `04-technical-reference.md` (the "fases, MVP,
  estimaciones" reference). `01`'s "Ver tambiÃ©n" header now lists every sibling
  doc.

### Added â€” docs
- **`docs/` directory**: `development.md` (prerequisites, running in debug, UI
  iteration, the npm-not-pnpm gotcha), `build.md` (release builds, bundle
  targets, signing pointers), `testing.md` (verification gates), and
  `architecture.md` (orientation + monorepo context). Linked from a `## Docs`
  section in the README. The monorepo `AGENTS.md` now requires a `docs/` per
  component (development / build / testing / component-specific).

### Added â€” Phase 0 (base infrastructure)
- **Project scaffold**: Tauri 2 + SvelteKit (SPA via `adapter-static`,
  `ssr=false`) + Svelte 5, branded as `uxnan-desktop` / `com.uxnan.desktop`.
  Window `1280Ã—800` (min `880Ã—560`). Uses **npm** (the host's home
  `pnpm-workspace.yaml` hijacks `pnpm install` in this directory).
- **Styling foundation**: Tailwind CSS v4 via `@tailwindcss/vite` +
  shadcn-svelte design tokens (`src/app.css`, neutral/oklch, `.dark` variant),
  `cn()` helper (`src/lib/utils.ts`), and `components.json` so
  `shadcn-svelte add` works later. No components generated yet (kept minimal).
- **Rust data model** (`src-tauri/src/model.rs`): `AppData` â†’ `RepoData` â†’
  `WorktreeData`, plus `AppSettings`, `AgentStateEntry`, `Theme`, `AgentStatus`,
  and `SCHEMA_VERSION`. Serde `camelCase`, mirrored in `src/lib/types.ts`.
- **Atomic persistence** (`src-tauri/src/persistence.rs`): `PersistenceManager`
  with crash-safe write-rename and a schema-version migration hook (v1).
- **Shared state + IPC** (`state.rs`, `commands.rs`, `error.rs`): managed
  `AppState { RwLock<AppData>, PersistenceManager }`; Tauri commands
  `get_app_state`, `update_settings`, `ping`; serializable `CommandError` with
  stable `code`s. State is loaded from the OS app-data dir at startup.
- **Three-panel UI** (`src/routes/+page.svelte`, `+layout.svelte`): resizable
  left/center/right panels (pointer-drag handles, persisted widths), sidebar
  toggles, theme sync, and a backend-status bar. Global reactive store in
  `src/lib/state/app.svelte.ts` hydrates from the backend on mount.
- Verified: `npm run check` (0 errors/0 warnings), `npm run build` (SPA â†’
  `build/`), `cargo test` (8 passing), `cargo clippy` + `cargo fmt` clean.

### Notes
- The full engineering roadmap (Phases 1â€“6) and deferred items are tracked in
  [`FOR-DEV.md`](FOR-DEV.md); human-provided assets in [`FOR-HUMAN.md`](FOR-HUMAN.md).
- Default Tauri placeholder icons are in `src-tauri/icons/` â€” branded icons are
  a `FOR-HUMAN` asset.
