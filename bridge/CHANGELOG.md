# Changelog — uxnan-bridge

All notable changes to the bridge daemon are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

## [0.0.60-alpha.20270102] - 20270102
### Fixed

- **A message sent while a background subagent works shows its answer under it
  again** (Claude Code). The agent read it and answered at once, but the steps
  the subagent was taking counted as the agent's own, so the message was placed
  only when they ended — minutes later, below its own answer, on every client.
- **A queued message no longer waits for work the agent is not waiting for**: a
  background subagent's steps (Claude Code), or a command left running while
  the agent goes on (Codex). It goes in when the agent's own step ends.

## [0.0.59-alpha.20261230] - 20261230
### Fixed

- **A Claude turn no longer ends while the agent still has work to do.** When
  something it left in the background finished while it was still writing, the
  turn was closed at that reply — and Claude went on to handle the notice,
  unseen, on a turn that was over: its text showed up in a finished answer and
  was gone after a reload, and the next message started a second agent on the
  same session. The turn now ends when Claude Code itself says it has nothing
  left to run (`session_state_changed`), so everything it does after waking up
  is in the same turn.
- **A message sent while the agent waits for background work reaches it at
  once** (Claude Code and OpenCode 2), without stopping that work. It used to
  wait in the queue until the work ended.
- Output that arrives after a turn ended is no longer sent to the clients.

## [0.0.58-alpha.20261222] - 20261222
### Added

- **The bridge keeps the agent CLIs current.** It reads each one's version,
  looks for a newer one every 3 hours where that CLI publishes its releases,
  and updates it on request the way it was installed: npm into the same prefix,
  a native install through its own update command. One a package manager owns
  (Homebrew, WinGet), or whose npm package was renamed, shows the command to
  run instead. No turn starts on an agent while it updates, and an agent that
  is working is not updated.
- `uxnan-bridge agents` prints the agents' versions and the updates available;
  `uxnan-bridge agents update <id>` asks the running bridge to do one.
- Prices for Opus 5.6 and Sonnet 5.6.

### Fixed

- **An agent CLI updated while the bridge runs is noticed.** Its adapter is
  rebuilt on the new install and every client is told, so new models appear
  without restarting anything.
- A Claude model is priced only by its exact id. The rate used to be found by
  prefix, so Opus 5.6 was charged as Opus 5 and Sonnet 5.6's cache reads at
  twice their price; a model without a row now shows as unpriced tokens.

## [0.0.57-alpha.20261206] - 20261206
### Added

- One place chooses how much new agent work may do: the shared setting
  `accessMode` (`settings/set`, `uxnan-bridge config set accessMode <mode>`,
  default `approveForMe`). A new conversation starts in it, resolved to a mode
  its agent offers; a conversation without a mode of its own runs in it.
- pi and Antigravity offer access modes like every other agent: *Full access*
  (pi: `--approve`; `agy`: `--dangerously-skip-permissions`) and *Plan only*
  (pi: read-only tools; `agy`: `--mode plan`). A changed mode starts a new
  resident process on the same session.
- **Background push for phones installed from the store, sealed so only the
  phone can read it.** The bridge no longer needs the app's Firebase
  credentials: each push goes through the publisher's push gateway, and its
  content is sealed for the phone's own key (X25519, HKDF-SHA256, AES-256-GCM —
  the encrypted session's primitives), so the gateway, Firebase and Apple carry
  ciphertext they cannot open. A notification can therefore say what happened
  again: the conversation, the agent, the project and the start of the reply,
  the error, the approval's action or the question. An approval or question
  answered anywhere sends a push that takes the phone's notification back.
  Requests to the gateway are signed with the bridge's identity; a gateway clock
  that disagrees is learned and used, and a token the gateway calls gone is
  dropped. New config `pushGatewayUrl` points a self-built app at its own
  gateway; with none configured, background push is off and
  `notifications/register` answers `registered: false, reason: "noGateway"`
  (and the bridge logs it at startup) — nothing else changes. The published
  gateway is deployed, and `DEFAULT_PUSH_GATEWAY_URL` is
  `https://uxnan-push-gateway.gamas.workers.dev`, so a store phone gets
  background push with no configuration.

### Changed

- A new conversation no longer starts in full access by default: it starts in
  the shared `accessMode` (approve for me until a person picks another). A stored
  mode the agent stopped offering runs as the most permissive mode it offers that
  asks more — never more access than was kept — instead of the agent's default.
- An adapter driven without a mode runs in `DEFAULT_ACCESS_MODE`, never full
  access (Claude Code, Codex, Grok, OpenCode, Zero).
- **`notifications/register` requires `pushKey`** (the phone's X25519 push
  public key, hex) and is validated against the shared schema; its answer adds
  `reason` when background push is off. `push-state.json` moves to version 2;
  older entries (no key) are dropped and the phone registers again on its next
  connection.
- **Checkpoints are 8–13× faster on large repositories.** A snapshot seeds its
  temporary index with a copy of the real one, so git re-reads only files that
  changed: 9.2 s → 0.7 s on a 41 862-file repository, 0.40 s → 0.09 s on a
  2 449-file one. The service is one instance for the bridge, so concurrent
  snapshots never lose a `checkpoints.json` record. Retention is per turn
  (`checkpointMaxTurnsPerFolder`, 50, and `checkpointTtlDays`, 30; see
  *Every turn knows what it changed* above) — `checkpointMaxPerProject` is
  gone.
- **Codex resumes a thread without its history.** `thread/resume` now asks for
  `excludeTurns`: on a 20-turn thread the answer is 12 540 bytes instead of
  236 921 (codex-cli 0.172.0). The dead `effort` on `thread/start` (ignored by
  Codex) is gone; `turn/start` still carries it.
- **pi switches model and reasoning effort in place** (`set_model`,
  `set_thinking_level`, each confirmed by pi's answer before the prompt; a
  refusal fails the turn) instead of restarting the process for each change.
- GPT-5.6 Sol is priced at its regular rate ($5 / $30, no longer the
  promotional $4 / $20); the spend cache is read again once so no sum made at
  the old price is kept.
- **Deploying the relay adds the `ShareVault` Durable Object** (binding
  `SHARES`) with the migration `v2`: a first deploy creates both classes, a
  redeploy only those added since the tag the account reports
  (`RELAY_MIGRATIONS`, `migrationsFrom`). The same token permission is enough.
  `relayVersion` reports whether a Worker serves shared links.
- Removing the relay with `--delete-worker` forgets the shared links that lived
  on it.
- **Grok goes from always-approve to approve-for-me in one step.** Measured on
  1.0.104: after `{ yoloMode: true }`, a single `{ autoMode: true }` load puts
  the session in auto (the next shell write outside the folder is asked for, as
  in a session only ever in auto); the adapter used to go back through ask
  first, three loads instead of one.
- **The live checks that were owed ran, on all seven agents.** Through a scratch
  bridge and its real JSON-RPC surface: per-turn changes with undo and conflict
  refusal (7/7), lost-session recovery (7/7), `share_publish` against the real
  Worker bundle on the local Workers runtime (6/6 that reach the bridge's
  tools), `view_show` (6/6), Grok inline images (4/4) and context window. Zero's
  HTTP-MCP behaviour is recorded precisely in `docs/agents.md`
  (`FOR-DEV.md` → *Uxnan Desktop's tools, views and shared links for Zero*).
- **Checkpoints are 8–13× faster on large repositories.** A snapshot seeds its
  temporary index with a copy of the real one, so git re-reads only files that
  changed: 9.2 s → 0.7 s on a 41 862-file repository, 0.40 s → 0.09 s on a
  2 449-file one. The service is one instance for the bridge, so concurrent
  snapshots never lose a `checkpoints.json` record, and `checkpointMaxPerProject`
  defaults to 200 (a turn that changed files keeps two).
- **Codex resumes a thread without its history.** `thread/resume` now asks for
  `excludeTurns`: on a 20-turn thread the answer is 12 540 bytes instead of
  236 921 (codex-cli 0.172.0). The dead `effort` on `thread/start` (ignored by
  Codex) is gone; `turn/start` still carries it.
- **pi switches model and reasoning effort in place** (`set_model`,
  `set_thinking_level`, each confirmed by pi's answer before the prompt; a
  refusal fails the turn) instead of restarting the process for each change.
- GPT-5.6 Sol is priced at its regular rate ($5 / $30, no longer the
  promotional $4 / $20); the spend cache is read again once so no sum made at
  the old price is kept.
- **Deploying the relay adds the `ShareVault` Durable Object** (binding
  `SHARES`) with the migration `v2`: a first deploy creates both classes, a
  redeploy only those added since the tag the account reports
  (`RELAY_MIGRATIONS`, `migrationsFrom`). The same token permission is enough.
  `relayVersion` reports whether a Worker serves shared links.
- Removing the relay with `--delete-worker` forgets the shared links that lived
  on it.

### Removed

- The per-agent `agents.<id>.permissionMode` config (pi and Antigravity's posture
  beside every other agent's access mode); an older config's value is dropped on
  load. The shared `accessMode` setting is the one place a mode is chosen.
- **The bridge's direct FCM path**: `createBridgePushSender`, the
  `firebase-admin` optional dependency (158 packages fewer in a full install),
  `~/.uxnan/firebase-service-account.json` and `UXNAN_FCM_SERVICE_ACCOUNT`, and
  the fixed English push texts (`notificationText`) — the phone writes the copy
  in its own language now.

- **Closing a conversation, for every device.** `thread/close` and
  `thread/reopen` keep, on the bridge, whether a conversation is open — the
  working set the desktop's sidebar and the phone's list both show. Nothing is
  deleted or stopped (a running turn keeps running); each decision is dated
  and the latest wins (`ageMs` for one made offline), on its own clock beside
  archiving, which it never overrides. A person's message to a closed
  conversation reopens it. Every change goes out as `stream/thread/updated`
  with its revision. Conversations stored before this that had not moved for
  a day are closed once at start (`closeIdleUndecidedThreads`), dated at their
  creation so any real decision — a desktop tab that shows one — wins. On a
  scratch state of 23 conversations with 3 desktop tabs open, the phone went
  from listing 23 to the same 5 the desktop lists.
- **The machine stays awake while a turn runs.** A turn started from the phone
  or the desktop chat ran on a computer nobody was touching, so it could fall
  asleep in the middle of the agent's work. While any turn runs, `uxnan-bridge
  start` now holds an idle-sleep inhibitor (`caffeinate` on macOS,
  `systemd-inhibit` on Linux when installed, `SetThreadExecutionState` on
  Windows) and lets go as soon as none does, or after 2 hours at most. It is
  one **shared setting**, `BridgeSettings.keepAwakeWhileWorking` (on by
  default): the phone and Uxnan Desktop show the same switch, Uxnan Desktop
  follows it for the agents in its terminals, `uxnan-bridge config set
  keepAwakeWhileWorking on|off` changes it, and a change applies at once —
  turned off mid-turn the hold is released, turned on mid-turn it is taken.
  Closing a laptop's lid still sleeps it.
- **New shared links last 30 days unless someone picks otherwise.** One shared
  setting, `BridgeSettings.shareLifetimeDays` (`1`, `7`, `30` or `null` for
  until revoked; 30 by default), is where every publisher starts: the apps
  preselect it, and `share/create` without `expiresInMs` — what
  `uxnan-bridge share create` without `--expires` and an agent's
  `share_publish` without `expiresInDays` send — takes it. Before, the CLI and
  the agents' tool published links that never expired. `share/create` takes
  `expiresInMs: null` for a link that lives until revoked. `uxnan-bridge
  config set shareLifetimeDays 1|7|30|never` changes it.
- **Every turn knows what it changed, and can be undone.** The bridge snapshots
  the conversation's git repository before each turn it drives and when the
  turn ends — every agent, since the bridge looks at the files — and keeps
  `Turn.changes` on the turn. `turn/changes` serves the turn's diff;
  `turn/undoChanges` puts back only that turn's files, and refuses (touching
  nothing) when one of them changed after the turn, or while an agent works in
  the same repository. A turn that changed nothing keeps no snapshots; a
  folder that is not a git repository, or a snapshot past 10 s, simply has no
  changes. A turn in `plan` mode, where the agent cannot write, takes no
  snapshot at all. `stream/turn/updated` tells every client.
  Retention keeps the **50 newest turns that changed files** per folder
  (`checkpointMaxTurnsPerFolder`; a turn's two snapshots count as one) and
  nothing older than **30 days** (`checkpointTtlDays`), pruned in the
  background a few seconds after a turn ends and after start — never inside a
  snapshot. Taking pruning off the snapshot path saves 13–14 ms per snapshot
  at the old cap (median, 40 interleaved runs: 85 → 73 ms on a 50-file repo,
  96 → 82 ms on a 2 578-file one, 165 → 152 ms on a 40 000-file one), and
  `checkpoints.json` holds half as many records per folder. Pruned refs go in
  one `git update-ref --stdin` per repository; with no reflog under
  `refs/uxnan/`, their objects are unreachable and git's own housekeeping
  collects them (the bridge never runs `gc` in your repository). The
  before-snapshot stays sequential with the dispatch: the earliest agent write
  measured came 2.2 s after `turn/send`, against a 60–165 ms snapshot, but
  nothing guarantees that margin, and an Undo that misses a write is worse
  than a fraction of a second.
- **A turn that ends on a usage limit says so.** One classifier for every
  agent: Claude Code (`error: "rate_limit"`, `rate_limit_event`), Codex
  (`codexErrorInfo`) and OpenCode 2 (`provider.*` limit errors) name it in a
  field; pi, Antigravity, Grok and Zero in words, which the bridge reads — with
  the reset when the agent gives one. The turn carries `Turn.usageLimit`
  (ages, not timestamps), and `turn/scheduleContinue` keeps a durable timer
  that sends "Continue where you left off." on the conversation a minute after
  the limit resets — with every app closed, and after a bridge restart
  (`turn/cancelContinue` takes it back).

- **A conversation whose agent lost its session carries its own history into the
  new one.** When a CLI refuses the session id the bridge stored (deleted from
  another client, expired, another folder), every adapter started a fresh
  session on its own and the agent went on as if the conversation had just
  begun — while the screen still showed all of it. Now the bridge builds the
  conversation's history from its settled turns (the selection a continuation
  carries, framed as the conversation itself, within the same byte budget) and
  the replacement session's first prompt starts with it: Claude Code, Codex,
  OpenCode, Grok, Zero, Antigravity and pi. Antigravity 1.5.20+ now exits on an
  unknown `--conversation` (`conversation "<id>" not found`), which used to fail
  the turn; and pi, which opens an unknown `--session-id` as an *empty* session
  without saying so, is caught by its `messageCount: 0`. Run for real on each
  CLI with a planted fact in the history: the answer named it.
- **Grok: all four access modes, set on the session.** *Request approval*,
  *Approve for me* (Grok's own reviewer; what it will not allow goes to the
  person), *Full access* (always-approve) and *Plan only* (Grok's plan mode,
  which refused the edit when measured). Each is put on the session explicitly,
  so a user's own Grok mode (`[ui] permission_mode`, Claude settings) can no
  longer override a thread that asks first — the measured `rm -rf` that ran
  unasked under `auto`.
- **Grok images go inline** (`promptCapabilities.image` is true on 1.0.104):
  each image rides as an ACP `image` block right after its label.
- **Claude Code shows an API retry.** While the CLI backs off a failed call
  (`system/api_retry`: a 429, an overloaded API) the turn showed nothing; it now
  carries one warning line — attempt, wait, HTTP status — replaced by each new
  attempt.
- **Prices:** Claude Fable 5.2 and Mythos 5.2 ($8 / $40, cache read 0.025x), and
  Codex GPT-6.2 Astra and Sol (Standard and Fast), read from the providers'
  pages on 2026-12-05.
- **Shared links** (architecture/02a §5.10.4). `share/create`, `share/list`,
  `share/update` and `share/revoke`, and `stream/share/changed`: an agent view,
  an HTML file or a Markdown file becomes a link anyone can open in a browser,
  end-to-end encrypted on the user's own relay Worker. The bridge seals the
  page with AES-256-GCM under a per-link key (HKDF-SHA256 from a master secret
  kept in the system keyring as `shares.master-secret`), uploads only the
  ciphertext with a write signed by its host key, and keeps the record without
  any key in `~/.uxnan/shares.json`. Markdown is rendered with `marked`
  (18.4.0, MIT, no dependencies) into a page in the views' design.
- **`agentSharing`**, a shared setting (default off; `settings/set`,
  `uxnan-bridge config set agentSharing on|off`): while on, the bridge's MCP
  server lists **`share_publish`** to the agents it drives; the setting is
  checked again on every call.
- **`uxnan-bridge share create --view <id> | --file <path> [--title]
  [--expires <days>|never]`**, `share list`, `share update <id>`,
  `share revoke <id>` — asking the running bridge.
- New guide: `docs/sharing.md`.
- Grok's notice that its own permission mode "will not ask" and the reading of
  `~/.grok/config.toml` and the Claude settings behind it
  (`grokPermissionSource`): the thread's mode is set on the session now.

### Fixed

- **Two snapshots of one repository no longer race.** Turn snapshots of the same
  repository now take turns; on Windows two that started in the same second could
  fail in `git commit-tree` (both writing the same object). Different
  repositories still snapshot side by side.

- **Two real usage limits the bridge did not recognise now end the turn as
  one.** Found by driving real turns through a scratch bridge on 2026-12-06:
  Grok's spent free allowance (`subscription:free-usage-exhausted … You've
  used all the included free usage`) and Ollama Cloud's no-credit `402` through
  pi (`Add usage credits or subscribe`) failed the turn as a plain error, so
  neither app offered the "continue with another agent" card. Both now carry
  `Turn.usageLimit`.
- **An OpenCode session id the server cannot parse no longer fails the turn.**
  OpenCode 2.4.3 answers `400`, not `404`, for a stored id that is not one of
  its own (`ses_…`); it was read as "known" and the turn then died on the
  access-mode request. It is now read as a lost session, and the turn starts a
  new one from the conversation's history like any other.
- **A slow request no longer makes the phone reconnect.** A phone's requests
  ran one at a time, so one slow call — a large diff, a CLI asked for its
  models, a search — held up the heartbeat behind it until the phone gave up
  and reconnected. They now run concurrently on the same lanes the desktop
  channel uses (ordered per thread, per working-directory change, and for
  notification and settings changes; at most 16 at once); the heartbeat is
  never made to wait. Measured with a 2 s request in flight: the heartbeat was
  answered in ~2,003 ms before, under 1 ms now.
- **Phone catch-up keeps working after the bridge restarts.** The phone
  remembered the last message it applied by number only; after a restart the
  bridge counted from 1 again, so the phone's saved number was never reached
  and nothing missed was ever replayed. `ready` now names the bridge's run,
  says when part of what was missed is gone (`gap`) and where the stream to the
  phone stood (`outboundSeq`); a phone (or desktop, whose `hello` carries the
  same) that is not resuming from its own position restarts it there, so even a
  drop right after loses nothing, and catches up by revision. Anything recorded
  for a phone while its connection is being set up is replayed too.
- **A message is never run twice when its send is retried.** A `turn/send`
  whose reply was lost — a dropped connection, the desktop closed mid-send —
  and that the client sent again ran the prompt a second time. The bridge now
  keeps each message's `clientTurnId` with its turn (on disk, so it survives a
  restart) and answers a repeat with the turn it already made.
- **The bridge's git never waits on a prompt or blocks your own git.** Every
  git command runs with `GIT_TERMINAL_PROMPT=0`, read-only ones also with
  `GIT_OPTIONAL_LOCKS=0` (a status refresh no longer takes `index.lock` while
  you commit in a terminal), and push, pull and `gh` get 180 s instead of the
  30 s that could cut a large push short.
- **Reading a very long JSON line is linear.** The line reader every agent's
  output goes through re-scanned a growing line on every chunk; a 5 MB line in
  4 KiB chunks took ~620 ms, now ~6 ms.
- A turn still running (or queued) no longer appears in a conversation's digest
  — what a search scans and a continuation selects from: half an exchange is not
  what either means to read.
- Grok's per-session model and effort are forgotten when its process restarts,
  so a session a new process loads is told them again.
- **Pushing a new branch from the phone now makes it track the remote.**
  `git/push` publishes a branch that tracks nothing with `-u`, so after the
  first push the branch has an upstream and status reports ahead/behind
  against it — the same as the desktop's **Publish branch**. A branch that
  already tracks an upstream keeps it.

### Security

- **A background push no longer carries what was said.** A push used to put up
  to 120 characters of the agent's reply — or the command an approval asked
  for, or the question's text — in the notification FCM delivers, readable by
  the push services on the way. Its title and body are now fixed sentences per
  event ("Turn completed", "Approval needed", …) and its data only the opaque
  ids the phone needs to open the conversation; the words reach the phone only
  over the encrypted session. Tapping a push still opens its conversation.
- **Removing a phone cuts its live connection at once.** `bridge/removeTrustedDevice`
  revoked a phone's trust but left its open LAN or Tailscale connection
  working — with full access — until it happened to drop. It now closes the
  connection on every route; `bridge/disconnectPhone` closes it too (and keeps
  the phone trusted), which it never did.
- **The LAN port holds strangers to tight limits.** Before completing the
  encrypted handshake a socket may send frames of at most 64 KiB (it was
  100 MiB), must finish the handshake within 15 s (it could wait 90 s), and at
  most 16 such sockets may be open at once (unbounded). A paired phone keeps
  frames of up to 100 MiB for inline attachments. A socket with more than
  64 MiB queued unsent is closed and catches up when it reconnects, and a
  protocol error on a socket can no longer stop the bridge.

## [0.0.56-alpha.20261103] - 20261103
### Changed

- **A conversation that keeps going somewhere else no longer makes the bridge
  re-read its whole transcript.** While a phone or the desktop shows a thread
  whose agent is running in a terminal (or another app), every time the
  transcript grew the bridge read and parsed all of it again: on a real 92 MB
  Claude Code transcript that was ~270 ms and a few hundred megabytes of heap
  every two seconds, on the loop every client is served from. Each transcript
  is now read on from where the last read stopped (`TranscriptTails`): the
  parser of each agent — Claude Code, Codex, pi, Zero and Grok — keeps what it
  carries from line to line, only new whole lines are parsed, and a file that is
  no longer the one read (another inode, shorter, or different where it was
  already read) is read from its start. The same transcript growing now costs
  6–11 ms a read, and the answer is unchanged: checked byte cut by byte cut
  against a whole read for every agent, and on this machine's real transcripts
  of all five against the published bridge. The first read is faster too (read
  in 4 MB chunks: 115 ms for that 92 MB file), and only the last eight
  transcripts read are remembered.

## [0.0.55-alpha.20261031] - 20261031
### Added

- **A worktree the phone creates is marked as Uxnan's own.** `git/createWorktree`
  now leaves an empty `uxnan-created` file in the new worktree's git admin
  directory (`markWorktreeCreated`), the same record Uxnan Desktop's engine writes,
  so the desktop's left panel — which sets aside worktrees that appeared outside
  Uxnan while they are untouched — does not hide a checkout made from the phone.
  Best-effort: a failure to write it never fails the creation.
- **Codex spend is priced** at OpenAI's published API rates (`CODEX_PRICES`,
  read 2026-10-31, pinned by tests): one row per exact model id and service
  tier (standard, flex, fast, ultrafast — from the rollout's
  `thread_settings_applied`), with long-context prices past 272K input tokens.
  Cached input is priced at its own rate, reasoning once as output; a request
  with cache writes, an unknown id or tier stays unpriced, never guessed.
- **Antigravity and OpenCode plan limits** in `agent/usageStats`. Antigravity
  is asked through `agy -p /usage` and `agy -p /credits` (agy 1.1.11 and later
  answer them without an agent turn; the version is checked first, and an
  answer that ran a turn stops further asks for the life of the process): a
  weekly window per model group and the AI credits once above zero. OpenCode 2
  is asked through `opencode api --standalone GET /api/experimental/usage/limits`:
  the OpenCode Go meters and the OpenCode Console budget.
- **Antigravity in `usage/summary`.** Its spend is read from the conversation
  databases `agy` keeps (`~/.gemini/antigravity-cli/conversations/*.db`), whose
  per-call usage matches what the driven stream-json surface reports; tokens
  only, as Antigravity bills by plan quota. Every wired agent with a store that
  records tokens is now charted.
- **Claude Code's limit resets** are listed from `get_usage`
  (`rate_limits.cedar_ember`) with `resetCredits.redeemCommand: "/limit-reset"`:
  the CLI spends one only interactively, so `usage/redeemReset` answers with that
  instruction instead of redeeming.
- **Provider reads are coalesced and parallel.** Every provider is read side by
  side, and one already being read answers a second client from that read.

### Changed

- **An approval or a question waits for a person — no clock.** The five-minute
  auto-reject / auto-skip (`APPROVAL_TIMEOUT_MS`) and its phone-connected
  countdown (`isPhoneConnected`, `approvalTimeoutMs`, `onPhoneConnected` /
  `onPhoneDisconnected`, `SessionRegistry.anyActive`) are deleted. A request now
  ends only when someone answers it, when the agent withdraws it, or when the
  run that asked ends — completed, stopped, failed or its CLI exited
  (`AgentManager.#forgetRun` withdraws whatever it still waited on, so a dead
  CLI never leaves a card open). Withdrawn requests are announced with
  `withdrawn: true` (was `timedOut`). Measured on each agent's driven surface
  with a request left unanswered for 12 and 30 minutes: no CLI times it out and
  every one took the late answer (`docs/agents.md` → *How long a request can
  wait*), so no client needs a countdown.
- **The stored card records how it ended.** As a request settles, the bridge
  writes `outcome` over its stored `approval` / `question` block
  (`ThreadStore.settleStep`, by `blockId`) before it announces
  `stream/approval|question/resolved`, so a client that missed the notification
  reads the same outcome from `turn/list`.
- **No provider is read from a credential any more.** Grok is asked over the
  ACP surface it is driven on (`grok agent stdio` → `_x.ai/billing`), and
  GitHub Copilot through `gh api /copilot_internal/user`, where `gh` sends its
  own sign-in. The bridge no longer reads `~/.grok/auth.json` or runs
  `gh auth token`; every snapshot is `source: "cli"`.
- **Balances are a list** (`credits`): Grok reports on-demand and prepaid
  together, OpenCode every Console budget (a per-model one names its models in
  `scope`). Claude's model-scoped weekly window carries its `model`, and Grok's
  window id is its period (`weekly`, `monthly`, `daily`), so clients name every
  window in their own language.
- **An unknown provider id is skipped, not refused**, so a newer client asking
  for a provider this bridge does not know still gets the rest.
- **Codex** reports a seat's spend limit (`individualLimit`) as a window and
  names its plans as Codex does (`ent26` → Enterprise, `prolite` → Pro Lite, …).

### Added

- **"Needs you" push.** `AgentManagerOptions.onInputRequested` fires once per
  approval or question; `PushService.onInputRequested` pushes it to every
  registered phone whose `needsInput` preference is on (absent = on), behind the
  new `pushOnAgentNeedsInput` config switch (default `true`). The push carries
  `data.requestId` so the phone can drop it once the request is answered.
- **The bridge names the agents' own sessions that have no title** (architecture/02a
  §5.8.19). `agent/sessions` lists a session its CLI keeps no title for (OpenCode's
  never-named ones, Codex's with no name or preview, a session only a terminal
  hold knows) as `titlePending`, queues it, and the answer to the next ask carries
  the name — the same errand as a conversation's (`generateTitle`, one layer),
  fed the session's first exchange read from the agent's own history. Bounded: two
  runs at a time, a queue of 12, 30 runs an hour, two tries per session; kept in
  `session-titles.json`. `thread/start { agentSessionId }` with no title takes it.
  A session is named on **the model it last ran on**, read from its own record
  (`NativeSessionInfo.model`: OpenCode 2's session list, pi's last `model_change`,
  Grok's `summary.json`, Zero's `metadata.json`), before the agent's default.
- **Naming a conversation follows one model rule for every agent**: the agent's
  cheapest model when its CLI can name one (Claude Code, Codex, Antigravity),
  else the conversation's own model (`GenerateTitleOptions.model`, passed by the
  manager), else the default. OpenCode (`--model`), pi (`--model`), Grok (`-m`)
  and Zero (`-m`) now take the conversation's model instead of always their own
  default — which, on a machine whose default has no credit, made every title
  fail. Measured on all seven real CLIs (`docs/agents.md` → *Naming a
  conversation*).


### Fixed

- **"Untitled session" rows that were Uxnan's own naming runs.** An OpenCode
  one-shot keeps its session, untitled and listed like a person's, and its first
  message (the naming prompt) could not be seen in the list. The run now carries
  a bridge-owned `--title` (OpenCode 2) and `$PWD` — OpenCode takes its project
  from `$PWD`, so its session landed in the bridge's own folder — and a session
  whose first message is one of Uxnan's one-shots is left out of the list.
- **OpenCode 1's `New session - <time>` placeholder** counts as untitled, so the
  bridge names it.
- **Zero's naming run is read-only** (`zero exec --plan`).
- **Claude Sonnet 5.5 cache reads cost 0.05x** ($0.10 per million), as
  Anthropic's table now publishes, not $0.20.
- The spend cache is versioned, so a price change re-reads every transcript
  instead of keeping sums made at the old prices.
- **Grok showed no bar on a free account.** Its billing answer is protobuf
  JSON, which leaves zero values out: a current period with no
  `creditUsagePercent` is now the weekly window at 0%, with its reset.
- **Copilot Free showed premium requests "100% used"** for a quota its plan
  does not include (`has_quota: false`, entitlement 0); it is skipped, and the
  plan reads `Copilot Free` instead of `Individual`.
- **Claude's usage credits would have read 100× too high** once enabled: the
  amounts are minor units (`spend.{used,limit}.amount_minor` with `exponent`,
  or `extra_usage` with `decimal_places`), so 4000 is $40.00, not $4,000.

## [0.0.54-alpha.20261030] - 20261030
### Added

- **Continue a conversation with another agent** (architecture/02a §5.8.21).
  `thread/transfer`, `thread/fork` and `thread/start { continueFrom }` are one
  path (`handlers/conversation-handler.ts` → `ThreadStore.transferThread`): a
  NEW conversation for the agent chosen, recorded on both ends
  (`Thread.transfer`, `Thread.continuations`), idempotent by
  `clientTransferId`. Its context is a deterministic selection of the source
  built by the bridge (`conversation/transfer-context.ts`: the opening request,
  the newest exchanges whole, older ones cut to 240 characters, the files edited,
  ≤64 000 bytes; `reference` carries only a pointer; `fork` copies the history
  and carries a selection), written to `threads/<id>/transfer.md` and readable
  with `thread/transferContext`. The first turn that runs carries it before the
  person's words — never shortened — and its status is proven against that turn:
  `sent`, then `delivered` when the agent answered, back to `pending` when the
  turn failed before it did, `unverifiable` after a restart (the next message
  carries it again). `thread/transfer { message }` sends a first message at once.
  Verified live through the real adapters: all seven agents take a 60 KB first
  turn and recall it on the next (`docs/agents.md` → *Continuing a
  conversation*); a Claude Code conversation continued with Codex and OpenCode
  answered from the carried context.
- **`thread/search`: titles and what was said, in every conversation.** Answered
  from `threads/<id>/digest.json` — per settled turn, the prompt, the reply's
  text, the files edited and the commands counted — which the store rewrites
  with each turn file (one writer) and builds once, turn by turn and outside its
  lock, for a conversation stored before it. A search never reads a turn; each
  answer covers ≤50 conversations and ≤250 ms and yields between conversations.
  Measured on 73 conversations / 162.6 MB (the largest 45 MB, 8 883 steps):
  first search 990 ms over 4 answers with a 17 ms worst event-loop block, warm
  25–93 ms, after a restart 79 ms.
- `BridgeFeatures.conversations`.

### Changed

- `thread/fork` copies the history **and** its first message carries a selection
  of it, so the fork's agent — whose session starts empty — knows what happened.
- `turn/send`'s runtime options (agent, model, folder, access mode, the
  terminal-hold check, the desktop's tools) live in one place
  (`handlers/turn-runtime.ts`), shared with the first message a transfer sends.
- Deleting a continuation takes it off its source's `continuations`.


### Added
- A bridge can come **inside Uxnan Desktop**: a private Node runtime the app
  copies, verified, to a per-user folder and registers as the user's service
  (`uxnandesktop/docs/bridge-runtime.md`). The bridge knows when it is one
  (`install-kind.ts`, from the `uxnan-runtime.json` manifest beside its tree)
  and reports it as `BridgeStatus.host.install` (`bundled` | `npm` | `source`).
- `uxnan-bridge service-status` also prints the `program` the registered
  service runs (its Node and `cli.js`, read back from the LaunchAgent, systemd
  unit, scheduled task or Startup launcher), so a client can tell the bridge
  Uxnan installed from one the user registered.

### Changed
- A bundled bridge is updated by Uxnan Desktop, which carries the new version:
  it never asks npm (no hourly registry check, no update notice on `start`),
  `bridge/update` refuses with `unsupported` and no npm command, and
  `update.unsupportedReason` says the app updates it. An npm install updates
  itself exactly as before (architecture/02a §5.8.18).

### Fixed
- An OS keychain that **denies** access (a locked keychain, or a different
  Node binary than the one that stored the identity) no longer reads as "no
  identity stored": the bridge used to mint a fresh identity over the real one
  and unpair every phone. Only a missing entry is `null` now; any other error
  stops the start with the reason.

<!-- plan 047: attachments in the sentence -->
### Changed

- **The agent gets a message's images and files where the person put them**
  (architecture/02a §5.8.12; plan 047). `turn/send` text carries one U+FFFC
  marker per attachment, in order; the bridge keeps the markers in the stored
  message and every attachment beside it, named (images too). For the agent,
  each marker becomes a numbered label at its place — `[Image 1: a.png]`,
  `[File 1: b.pdf]` — and a closing note maps every label to the file written
  into its folder (now `<cwd>/.uxnan-attachments/<turnId>/<n>/<name>`, for
  every agent, Zero included). Claude Code, Codex, OpenCode, pi and Zero also
  get each image as their CLI's own image input right after its label
  (`takesInlineImages`, `src/adapters/turn-input.ts`): stream-json `image`
  blocks, app-server `image` items, OpenCode 2 `files` with a `mention` on the
  label (1.x `file` parts), pi `images`, ACP `image` blocks — on a mid-turn
  message too. Grok and Antigravity read the labelled files with their tools
  (`agy` stream-json takes only `text` blocks: measured). The per-agent matrix
  is in `docs/agents.md` → *Attachments in the sentence*.
- `turn/send` refuses (`invalidParams`) a message whose markers do not match
  its attachments one for one (counted in `command.args` for a command), and
  an attachment without bytes — it used to drop one quietly, which would now
  move every later attachment onto the wrong marker.
- The provisional and the generated title read each marker as `[name]`.

### Removed

- `materializeAttachments` and the trailing "[Attached images …]" note, and
  Zero's `handlesAttachments` path (replaced by the shared delivery above).
<!-- /plan 047 -->

## [0.0.53-alpha.20261022] - 20261022
### Added

- **`turn/steps`, `turn/step`: what a page leaves out, on demand.**
  `turn/steps { threadId, turnId, from, to }` answers the previews of the steps
  stored in that range (at most 256 KiB, always one step, `next` to continue);
  `turn/step { threadId, turnId, index }` one stored block whole — a thought's
  full text too. An unknown thread, turn or index answers `-32008`.
- **No answer can close a connection by its size.** The dispatcher measures
  every serialized response: one larger than a local-control frame (32 MiB less
  1 KiB) is answered `-32011` (`ResponseTooLarge`, `data: { bytes, limit }`)
  on every transport, and the connection stays up. A 46 MB page had been
  dropped by the desktop, which reconnected and asked again in a loop (~2 800
  reconnects in a day). The largest legitimate answer, a 20 MiB PDF in base64,
  still fits.
- **The bridge tells clients when history changed outside Uxnan**
  (plans/046, phase 4b; architecture/02a §5.8.8). A `turn/list` keeps its
  thread watched for the client that read it — for 15 minutes after its last
  read, and only while it stays connected. Every 2 s the bridge checks each
  watched thread that has no turn in flight with one `stat` of its transcript
  (OpenCode, read through its server, at most every 10 s), merges it when it
  changed, and broadcasts the new **`stream/history/changed { threadId, rev }`**
  when the stored turns changed — also for a merge run inside a client's
  `turn/list`, so every other client showing the conversation converges too.
  One owner does both (`NativeHistoryWatcher`); with nothing watched it arms no
  timer, a tick never overlaps the last, one thread's failure never stops it,
  and it starts and stops with the bridge. `NativeHistoryReconcileResult` now
  carries the thread's `rev` after a change.

### Changed

- **The agent's reasoning is stored where it happened** (plans/046, phase 4c).
  Each stretch of it is a thought — `{ type: 'thinking', text }` — in the
  reply's `segments`, before the command it led to or between two sentences,
  instead of one `thinking` string per message that said nothing of where.
  A reasoning chunk grows the last segment when that is a thought and opens a
  new one at the end otherwise (`appendThinkingSegment` from `shared`, applied
  live and on journal replay alike; never slotted before an open text run).
  `stream/thinking/delta` is unchanged, but is now sent in arrival order with
  the prose and blocks around it — ahead of its write, as a block is — so a
  client applying the same rule builds the same `segments`, and a block's
  `index` counts the thoughts before it. A page folds thoughts into the `work`
  run they sit in (`thoughts`); `turn/step` gives one whole. Transcripts read
  back keep the reasoning in the order the agent's file has it — Claude Code's
  `thinking` blocks, Codex's `reasoning` items (which, with the tool events,
  now lead the reply they belong to instead of following its text, and no
  longer slip into another turn's reply), OpenCode's `reasoning` parts (and
  its tool parts, now in part order), pi's `thinking` blocks (read for the
  first time) and `think` tags, Grok's thought chunks. A conversation of the
  previous layout gets its message's reasoning as one thought at the start of
  `segments` when it converts.
- **A page of a conversation no longer grows with it** (plans/046, phase 2).
  `turn/list`, `turn/read` and `stream/turn/created` serve each reply with its
  prose whole and every run of consecutive steps (commands, edits, tool calls,
  thoughts) as one `work` segment — its stored index range, counts per kind,
  failed, running, changed files and a preview of its last step. `turn/list`
  serves the newest turns of the window that fit 1 MiB (at least one) and
  reports `offset`. Measured on the real 46 MB conversation: its newest page
  went from 46 MB to 1.0 MB.
- **A live step streams as its preview, with its index.** `stream/content/block`
  carries a step's `StepPreview` (command head, output tail, an edit without its
  body, each with the size of what was cut) and `index`, its position in the
  stored `segments`, computed before the write (`ThreadStore.blockIndex`). A
  block the store would refuse — output after the turn ended — is no longer
  announced.
- **`Message.blocks` is gone.** `segments` is the one place a step lives, on
  disk and on the wire, and every assistant message carries it (a prose-only
  one too). Transcript imports produce `segments`; a conversation of the
  previous layout that kept steps only in `blocks` gets them folded into
  `segments` when it converts. The bridge's own readers (titles, the reply's
  text, native reconciliation) still read whole turns.

- **A long conversation no longer slows the whole bridge.** The conversation
  store is rebuilt so no everyday cost grows with a conversation's length
  (plans/046, phase 1). A conversation is now a directory —
  `threads/<id>/thread.json` (summary + one header per turn), one file per turn,
  and an append-only `.journal` for the turn in flight:
  - a streamed delta, reasoning chunk or step appends one line to the journal
    instead of rewriting the conversation — measured on a real 46 MB one,
    ~0.1 ms instead of ~130 ms of blocked event loop per delta. It is still on
    disk before any client is told;
  - a start reads only the `thread.json` files — 5 ms and no resident turn data
    on the real 73 conversations, from 474 ms and ~316 MB of heap;
  - a turn's messages are read when a client opens it (`turn/list` reads only
    its page) and kept in a cache bounded at 64 MiB of turn files, which never
    drops a conversation being streamed into;
  - when a turn ends its file is written once, folding the journal; a journal
    left by a crash is replayed (a half-written last line is ignored) on the
    next start;
  - each step is stored once, in `segments` (199 MB of real data became
    121 MB);
  - `setUsage` no longer copies the whole conversation to update metrics, and
    a turn's usage is recorded before its end so the turn is written once.
- **Conversations of an older bridge are converted once, at the first start.**
  Each `threads/<id>.json` is written in the new layout and moved to
  `threads.v1/<id>.json`; a remaining `threads.json` is converted and kept as
  `threads.json.migrated`. An interrupted conversion is redone from the
  original. Both backups can be deleted by hand.
- **`turn/list` no longer re-reads an unchanged agent transcript.** A transcript
  that is one file is read and merged again only when its size or modification
  time changed, or the thread gained, lost or ended a turn
  (`SessionHistoryReader.sourceSignature`, `ThreadStore.nativeHistoryCurrent`):
  a real 40 MB Claude Code transcript had been parsed on every open (~115 ms).
  OpenCode's history, read through its server, is read as before.

### Fixed

- **A queued message no longer misses a step end that comes while the previous
  one is being handed over.** A step that ended while a mid-turn delivery was
  still being persisted was ignored, so the next queued message waited for a
  later step end or the end of the run; that pause is now taken as soon as the
  delivery lands.

## [0.0.52-alpha.20261015] - 20261015
### Added

- **Questions from every agent whose CLI can ask.** Claude Code's
  `AskUserQuestion`, Grok's `ask_user_question` (`_x.ai/ask_user_question`) and
  Codex's `item/tool/requestUserInput` reach the question card like OpenCode's
  `question` tool; the answer goes back in each CLI's own shape. A question can
  take the person's own words (`QuestionItem.custom`: Claude, Codex `isOther`,
  OpenCode forms' `custom`). Codex's requests had been answered as approvals
  with an empty set, and Grok's were refused.
- **Leaving plan mode is one rule for every agent.** Claude Code's
  `ExitPlanMode` and Grok's `_x.ai/exit_plan_mode` show the plan as the turn's
  text; *Plan only* refuses, *Full access* and *Approve for me* go on, *Request
  approval* asks with a "Start implementing this plan" card
  (`ApprovalRequestInfo.action`). Grok had been answered with an error, which
  aborted the turn and left it stuck in plan mode.
- **A request the agent settles itself closes its card.** Approvals and
  questions take an `AbortSignal`; Codex withdraws on `serverRequest/resolved`
  and when its process goes away, Claude when its turn's process ends.
- **Task lists from Claude Code 2.x, Antigravity and OpenCode 2's subagents.**
  `TaskCreate` / `TaskUpdate` build the plan block (one list per thread);
  Antigravity's `brain/<conversation>/task.md` checklist becomes the plan block
  instead of a diff; OpenCode 2's `subagent` tool is a subagent row.
- **Antigravity: one model per family, with its effort knob, and `/compact`.**
  `gemini-3.8-flash-{low,medium,high}` is one model whose reasoning option runs
  the tiered id (every `agy` version takes it), defaulting to the account's own
  tier (`agy -p /model --output-format json`). `/compact` is offered and its
  `checkpoint` step is a compaction marker.
- **Codex: every `model/list` page, generated images, stdin approvals.** The
  listing follows `nextCursor`; an `imageGeneration` item is a
  `generate_image` row naming the saved file; a `writeStdin` approval says it
  writes to a running command's input and shows no input text.

- **Charts, tables and lists drawn by the bridge.** `view_show` and `view_check`
  take `blocks`: up to 16 typed blocks (`text`, `stats`, `bar-chart`,
  `line-chart`, `breakdown`, `table`, `list`, `callout`, `compare`, `choices`)
  that the bridge draws into one page in its own design, so every agent's
  charts look alike and follow light and dark mode on both clients. Exactly
  one of `blocks`, `html` or `path` is accepted; a JSON string of the array is
  accepted too. An invalid block comes back as a tool error naming the path and
  the rule (`parseViewBlocks` in `@uxnan/shared`). Bar and line charts have
  hover readouts, a line chart a crosshair, and numbers follow the locale the
  host reports; `choices` buttons fill the person's composer through
  `window.uxnan.sendMessage`. The estimated height is the view's first frame
  height. Clients need no change: a blocks view is an ordinary view.
- **A base stylesheet in every page** (`src/views/view-base-css.ts`), placed
  after the metas and before the bootstrap. It gives every theme variable a
  light and a dark value (dark by `data-uxnan-theme`, or by the system before a
  host answers), styles text, headings, lists, code, tables, buttons, inputs and
  the helper classes `.num`, `.muted` and `.tag[data-tone]`, and defines the
  status colors and the chart palette (`--color-chart-1` to `-6`, `-muted`,
  `-grid`) on every client alike. Every rule is in `:where()`, so any rule the
  agent writes wins.
- **The bootstrap announces the theme.** It sets `data-uxnan-theme` on `:root`
  and dispatches the `uxnan-theme` window event on each host context, so a
  canvas chart can redraw.
- **`view_check` findings** for fixed colors written as literals (hex, `rgb()`,
  `hsl()`, `oklch()` outside a `var(--x, …)` fallback) and for heights in `vh`
  or `height: 100%` on `html`/`body`, which keep the frame growing.
  A thick border on one edge of a box (a colored stripe) is reported too: the
  app separates with hairlines.
- **Blocks look like the app.** Neutral surfaces and 1px hairlines; color only
  on data marks and small status icons — no stripe along a card's edge, no
  tinted panels. A `text` block that carries a Markdown table or `#` heading is
  refused with the block to use instead, since it would show raw.

### Changed

- **Claude Code asks over its own stream-json channel.** Every turn runs with
  `--permission-prompt-tool stdio`; tools, questions and plan exits arrive as
  `can_use_tool` control requests answered on stdin. *Request approval* no
  longer depends on the LAN or the bridge's HTTP endpoint. The `PreToolUse` hook,
  its script under `~/.uxnan/hooks/` (deleted at startup when an older bridge
  left it), the `POST /agent-hook/approval` route and its token are gone.
  "Allow for the session" now holds: Claude's own rule for the call is kept for
  the session (`destination: "session"`) — verified live, the same command is not
  asked twice — and never written into the project's `.claude/settings.local.json`,
  which is what echoing Claude's suggestion as offered does.
- **pi's models come from RPC `get_available_models`** on a short-lived
  `pi --mode rpc --no-session` (pi ≥ 0.74): exact context windows, `name`, and
  only the reasoning levels pi allows each model (`thinkingLevelMap`). The
  `--list-models` table parser is gone.
- **Grok's context meter reads the last model call** (`session/prompt` →
  `_meta.totalTokens`); `turn_completed` sums every call of the turn and is only
  the fallback. Its model list follows `_x.ai/models/update` and each
  `session/new` instead of being kept for the process's life.
- **OpenCode: models by name, deprecated ones folded.** `/api/model`'s `name` is
  the display name and `status: "deprecated"` sets `isLegacy`.
- **One line reader for every newline-delimited stream** (`src/json-lines.ts`):
  agents' stdout, the JSON-RPC transport, the MCP proxy and the usage scanner.
  Node's `readline` also split a line at U+2028 / U+2029, which `JSON.stringify`
  leaves unescaped, so a reply carrying one failed to parse.
- **Approvals time out in one place.** The Codex adapter's own 5-minute timer
  is gone: it answered Codex but left the card open, and it ran while no phone
  could see the card.

- **The tool description and server instructions are rewritten** for blocks: the
  agent is told to prefer `blocks` for charts, numbers, tables, lists and
  comparisons, given the layout the page sits in (a card under its title, already
  padded and in the app's font: no repeated title, no outer card, no `100vh`,
  it must work at 340 px), the color variables and the chart rules. `height` is
  described for `html` and `path` only. The description also asks HTML pages for the
  same clean look, and `view_show`'s answer tells the agent the person already
  sees the page, so the reply should not repeat its figures.
- **The tool step keeps `blockCount` in place of `blocks`**, as `htmlBytes`
  stands in for `html`, so a blocks view never rides the stream or the thread
  store.

### Fixed

- **Antigravity names conversations again.** The title model was pinned to
  `gemini-3.6-flash-low`, which `agy` 1.3.x no longer has; it is now the lowest
  flash tier `agy models` lists.
- **An Antigravity `/compact` no longer reads as an error.** Its empty
  `SUCCESS` after a `checkpoint` completes the turn.
- **A pi command pi handles itself no longer hangs the turn.** A `prompt`
  answered `disposition: "handled"` (pi ≥ 0.99) starts no run; the turn ends.
- **An OpenCode multi-select question no longer hangs the turn.** 2.x sends
  `type: "multiselect"`; the reply is an array of each option's `value`, and a
  reply the server refuses dismisses the form instead of being swallowed.

- **An agent whose CLI moves is picked up where it is now.** A refresh only
  rebuilt an adapter when an agent's *availability* flipped, so a CLI relocated
  while the bridge ran (npm global → `~/.local/bin`) left a stale adapter
  spawning the path that was gone — 0 models, failing turns — while
  `agent/doctor` already showed the new one. The adapter is now rebuilt
  whenever the located command differs (binary path or prepended args), as well
  as when the agent appears, and never while the agent has a turn running: then
  nothing is recorded and the next refresh retries. A move alone announces
  nothing (`stream/agents/updated`): the agent list the clients hold did not
  change, only the path behind one of them.
- **A renamed or deleted project folder no longer empties the model picker.**
  Every adapter kept `start()`'s first turn's folder as its agent-wide default
  (`#defaultCwd`) and ran its agent-wide work there forever — OpenCode 2
  answered `GET /api/model` with a 404 `LocationNotFoundError` and pi's
  `--list-models` spawn failed, so the picker showed 0 models. That default is
  now the user's home, chosen with the adapter and never moved by a turn:
  `#runTurn` no longer passes a turn's `cwd` to `adapter.start`, and Codex
  resolves a turn's file changes (and the `git diff` behind them) against that
  turn's own folder.


## [0.0.51-alpha.20261009] - 20261009
### Fixed

- **Claude Code's picker no longer repeats models after an upgrade.** Bridges
  before 0.0.49 froze their built-in Claude list into
  `agents.claude-code.models` every time they saved the config, and since that
  list left the code it read as the user's own pins — `Opus 5.5`, `Fable 5.1`
  and the rest of that list showed a second time, `Opus 4.5` among them though
  the CLI no longer offers it. An entry identical to that old list is now dropped when the
  config is read (the user's own pins — a bare id, another label — are kept),
  and no pin repeats a model the CLI already offers under another id: the
  model an alias runs, or a dated snapshot's bare id.
- **A thread on a concrete Claude id keeps its effort default.** One picked as
  `claude-opus-5-5` matches the `opus` alias that runs it, so the turn still
  gets the alias's default effort.

## [0.0.50-alpha.20261008] - 20261008
### Added

- **Agent views in chat.** Every run gets the bridge's loopback `uxnan` MCP
  server with `view_show`. The bridge prepares pages with a strict no-network
  CSP, stores them under `~/.uxnan/views/`, and replaces completed tool blocks
  with compact view references; clients read the prepared page through
  `view/read`. The step becomes the view whatever the agent calls the tool
  (OpenCode reaches it from its code-mode `execute`, Grok through `UseTool`);
  run live with Claude Code, Codex, OpenCode, pi and Grok. Not on Zero, and
  not yet run live on Antigravity (`FOR-DEV.md`). Agents show a view on their
  own: the tool's description and the server's instructions state when, and
  Codex — which does not read an MCP server's instructions — gets them as its
  thread's developer instructions. Measured on an ordinary question about
  numbers: Claude Code, Codex, pi and Grok showed one every time. OpenCode,
  which hides MCP tools behind code mode and drops their instructions, gets
  them as each session's instruction entry (OpenCode 2) or the prompt's
  `system` (OpenCode 1), and shows a view on most such questions.
  **Bundled libraries:** a page loads Chart.js with
  `<script src="uxnan:chart.js"></script>`; the bridge puts the library's code
  there when it prepares the page, so charts need no network.
  **`view_check`:** an agent can see a page before showing it — what the
  no-network policy will block and whether it follows the theme, and, with a
  desktop attached, a screenshot of how it renders, its console errors and its
  height (the desktop's `view_render`).

### Fixed

- **Grok's MCP tool results were empty.** Grok reports an MCP tool's answer
  only in the ACP update's `rawOutput` (`{ type: 'MCP', output: { OkayOutput }
  }`), never in `content`, so every MCP step — the desktop's tools included —
  showed no output. The bridge reads `rawOutput` when `content` has no text.

### Changed

- **One MCP server list per run.** The bridge's view server and an attached
  desktop server now travel together through each adapter, with attachment
  changes invalidating resident sessions. Antigravity's stdio proxy fronts the
  whole list (and still the desktop's own server for an `agy` the desktop
  launches in a terminal). Zero remains unreachable because its ACP ignores MCP
  servers and its sandbox blocks loopback.

- **Claude Code's picker lists each model once, as the CLI does.** Its current
  models come through their alias only, under the CLI's own label (`Opus 5.5`,
  no more `(latest)` beside a second `Opus 5.5`), and picking one follows the
  tier to its next release. The concrete ids the CLI lists that no alias runs
  today are flagged `isLegacy` — eight on a Max account today, Opus 5 to
  Haiku 4.5. No other wired CLI marks older models (Codex's `hidden` is for
  internal ones, OpenCode only dates them), so only Claude's list is flagged.
### Changed

- **Claude Code's models come from Claude Code.** `agent/models` for Claude is
  now the list its stream-json `initialize` control request answers — the same
  request `agent/commands` already asks, with no turn and no tokens — instead
  of four aliases plus a hand-kept list of fourteen ids. The picker shows the
  aliases with the model they run today (`Opus 5.5 (latest)` → `claude-opus-5-5`),
  that concrete model on its own, then the older ids the account can use, with
  the CLI's own labels and descriptions. A new Claude model appears without a
  bridge release, and a model the account cannot use is no longer offered:
  `claude-opus-4-5` and `claude-sonnet-4-5`, which the list carried, are not
  among the models Claude Code 2.1.293 lists. The list is asked once and reused (refreshed
  behind the last answer after a minute), so a turn never waits on it.
- **Reasoning effort is offered with each model's own levels.** They come from
  the model's `supportedEffortLevels`: Opus 4.6 and Sonnet 4.6 no longer offer
  `xhigh`, which they do not take, and the one model with no effort (Haiku 4.5)
  is the one that says so, rather than an id the bridge recognized.
- **The context window is the one the turn reports.** A Claude turn's usage
  takes the `contextWindow` its `result` reports for the model it ran on (1M on
  Haiku 5.5, 200K on Haiku 4.5) instead of a rule keyed on model names.
- **What a turn with no model runs is marked as the default** — the CLI's own
  `default` entry decides it — unless `agents.claude-code.model` is set.

### Removed

- The built-in Claude model list in `DEFAULT_DAEMON_CONFIG` and the merge that
  unioned it with the user's (`mergeAgentModels`). `agents.claude-code.models`
  keeps working: its ids are added after what the CLI lists. Also gone:
  `claudeTakesEffort()` and the name-keyed `claudeContextWindow(model)` (now
  `claudeContextWindow(windows, model)`, reading the turn's report).

## [0.0.49-alpha.20261007] - 20261007
### Fixed

- **Claude spend is priced at Anthropic's actual rates.** The price table was
  wrong for four models, and wrong *silently* — a spend screen simply showed a
  number. Claude Opus 5.5 was billed at **$10/$50** per million tokens, which is
  Fable 5.1's rate and **2.5x** the published $4/$20; it had been added on the
  line next to Fable with the same figure. Claude Sonnet 4.6 was billed at
  Sonnet 5's $2/$10 rather than its own $3/$15. Fable 5.1 and Mythos 5.1 were
  billed a cache *read* at a tenth of their input price, where Anthropic charges
  a **twenty-fifth** — so every cached token was overcharged **4x**. Every rate is
  now pinned to the published table by a test that probes the real estimator, so
  a wrong price fails CI instead of a screen.
- **A cache read is no longer assumed to cost a tenth of the input price.**
  Anthropic prices it at 0.025x on Fable 5.1 and Mythos 5.1, 0.05x on Opus 5.5
  and 0.1x elsewhere — so the rate takes the multiplier instead of deriving it.
- **A long Haiku 5.5 conversation is no longer under-priced.** It is the one
  model Anthropic prices by prompt length: past 100 000 tokens **every** rate is
  five times the one below ($0.50/$2.50 rather than $0.10/$0.50), which the flat
  table could not express and so priced every such turn at a fifth of its cost.
  The whole prompt — fresh input, cache hits and cache writes — counts against
  the threshold.

### Added

- **Claude Sonnet 5.5 in the phone's model picker.** `claude-sonnet-5-5` joins
  the built-in `agents.claude-code.models` baseline, leading the Sonnets — it
  is also what the account's own default resolves to, so a fresh install could
  name a model the picker never offered. Priced at $2/$10 per MTok, given its
  own row rather than inheriting the `claude-sonnet-5` prefix's.
- **Claude Haiku 5.5 in the phone's model picker.** `claude-haiku-5-5` joins
  the built-in `agents.claude-code.models` baseline (the live code seed, so
  every install gets it without editing `~/.uxnan/daemon-config.json`), led by
  the `haiku` alias, which now resolves to it. `usage-prices.ts` prices it at
  $0.10/$0.50 per MTok, over Haiku 4.5's $1/$5.

### Fixed

- **Haiku is no longer one model as far as effort and context are concerned.**
  Haiku 5.5 arrives with 1M tokens of context and a `--effort` knob, where every
  earlier Haiku had 200K and neither — so `claudeContextWindow` was reporting a
  window five times too small, and `claudeTakesEffort` hid the reasoning knob
  the model does take. Both are now keyed on the one id that is really the
  exception, `claude-haiku-4-5`; the bare `haiku` alias is 1M with effort,
  because `initialize` resolves it to 5.5. Read off Claude Code's own
  `initialize` control request on 2.1.293, which reports
  `supportsEffort`/`supportsAutoMode` per model — the first time the rule could
  not be a family. *Approve for me* (`--permission-mode auto`) likewise works on
  Haiku 5.5; the docs said it did not.

## [0.0.48-alpha.20261006] - 20261006
### Fixed

- **Two Codex chats at once no longer swap their answers.** One Codex
  app-server carries every Codex conversation the bridge drives, and each of
  its notifications was handed to whichever turn happened to be first in
  flight: with two chats running, one streamed the other's text, steps, plan
  and even approval prompts, and each finished with the other's answer. Every
  notification and approval request now goes to the turn of the Codex thread
  it names (`threadId`, or `conversationId` on the legacy approval requests);
  one for a thread with no turn here is ignored.


## [0.0.47-alpha.20261004] - 20261004
### Fixed

- **A phone shows which chats are working the moment it reconnects.** Every
  `sync/changes` answer now carries the live set (`SyncChanges.live`): each
  thread with a turn in flight or an approval or question open. The phone keeps
  its sync cursor across restarts, so an incremental answer used to leave out a
  thread whose turn had started before — it read as idle until opened.

### Added

- **`start --secret-key-stdin`: secrets sealed in a file, for a host with no
  lasting keychain.** Given a 32-byte key on standard input (64 hex digits),
  the bridge keeps its identity, the metrics seal key and a remembered relay
  token in `~/.uxnan/secrets.sealed`, sealed with AES-256-GCM, instead of the OS
  keychain — which on a server is often only the kernel's, cleared by a reboot.
  The first start copies what the keychain held, so the identity is kept; a file
  the key does not open stops the start and is left as it is, never replaced by
  a fresh identity. The bridge never stores the key: Uxnan Desktop keeps it and
  the host engine hands it over.

- **`relay/admitHost`: let one of your other machines use your relay.** The
  bridge that deployed the relay adds another bridge's identity key to the
  Worker — a remote host's own bridge, for example — with the token it
  remembers, so that bridge joins with `relay/use` and nobody types the token
  again. Accepted over the local control channel only, never from a phone.

### Changed

- **Turning the LAN off no longer turns off Claude Code's "request approval".**
  With `lanEnabled: false` the bridge's HTTP endpoint still runs, on
  `127.0.0.1` only and on a port the OS picks, for the agents' approval hook —
  and it is published nowhere (no QR hosts, no mDNS). It is how Uxnan Desktop
  starts a bridge it installs on a remote host, which opens no port by
  default.

## [0.0.46-alpha.20261003] - 20261003
### Fixed

- **A phone no longer uses the relay right next to its PC after the PC changed
  networks.** The PC's addresses only travelled in the pairing QR, so a phone
  paired on one network kept dialling it on every other one and fell back to
  the relay. The bridge now publishes where it listens (`BridgeSettings.hosts`),
  rechecks its network every 15 s, tells every paired phone when it changes —
  over the relay too — and re-announces itself on mDNS with the new addresses.
- **Link-local addresses (`169.254.x.x`) are no longer offered to phones**: an
  interface whose DHCP failed gives itself one, and dialling it only cost the
  phone a timeout.

## [0.0.45-alpha.20261003] - 20261003
### Added

- **Every client knows how each phone is connected.** Presence and
  `bridge/connectedPhones` carry each phone's `route`: `lan`, `tailscale` (by
  the address it connected from) or `relay`.

### Fixed

- **A phone that vanished no longer stays "connected".** A phone connection
  that has received nothing for 90 s — three missed heartbeats — is closed,
  handshake included. A relay channel whose phone switched from mobile data to
  Wi-Fi used to stay open forever, so the relay kept counting a phone that was
  gone.
- **A phone's newer connection closes its older one**, instead of leaving it
  open beside it.

## [0.0.44-alpha.20261003] - 20261003
### Changed

- **Each access mode means the same on every agent, and each agent offers only
  the ones it can keep.** Verified live per CLI:
  - Claude Code — *Request approval* always asks (the `PreToolUse` hook is no
    longer opt-in; `interactiveApprovals` is gone), *Approve for me* runs
    Claude's own reviewer (`--permission-mode auto`; a model without it, such
    as haiku, is said so in the turn), *Plan only* is `--permission-mode plan`.
  - Codex — *Request approval* asks for everything but safe reads, *Approve
    for me* lets Codex's own reviewer decide what leaves the workspace, *Plan
    only* runs read-only; the mode is sent on every turn.
  - OpenCode — *Approve for me* works inside the project and asks beyond it,
    *Plan only* runs on OpenCode's own `plan` agent.
  - Zero — its own `ask` / `auto` / `plan` modes; no *Full access* (its sandbox
    cannot be lifted over ACP).
  - Grok — *Request approval* and *Full access* only.
  - pi and Antigravity offer no modes and run as configured.
- **A conversation starts in its agent's default mode**, set by the bridge on
  `thread/start`; `thread/setAccessMode` refuses a mode the agent does not
  offer, and a stored one it no longer offers runs as the default.
- `permissionMode` in `daemon-config.json` now applies only to pi and
  Antigravity.

### Fixed

- **Approving a Codex request works.** The bridge answered Codex's approval
  requests in the older protocol's words (`approved`), which Codex ignored and
  asked again — so *Request approval* never got past the first question. Each
  request is now answered in its own shape (`accept` / `acceptForSession` /
  `decline`), and the card shows the command (now a plain string).

- **An approval no longer shows up twice — or not at all on the desktop.**
  The bridge stores an approval or a question before announcing it, so a
  client that reloaded the turn in between received it twice; on the desktop
  the duplicate emptied the card above the composer and left only a
  "waiting for you" line. Every approval and question now carries its own id
  as `blockId`, so the second copy replaces the first everywhere.
- **OpenCode follows the conversation's access mode on every turn.** OpenCode
  kept the permission rules a session was created with, so a conversation
  switched to Full access kept asking — and one switched back to Ask for
  approval kept running without asking. The bridge now re-applies the rules
  whenever the mode changes, and on the first turn of a session it did not
  create. Verified on OpenCode 1.18.34 and 2.0.19.

### Added

- **Your own relay, deployed and run by the bridge.** For a phone on another
  network without a VPN, the bridge deploys the relay Worker it ships
  (`dist/relay-worker/`) into the user's own Cloudflare account through the
  REST API — `workers.dev` subdomain check, upload with the `RELAY` Durable
  Object binding and `UXNAN_HOST_KEYS` (its own public key added, other PCs'
  kept), the SQLite class migration on the first deploy only, `workers.dev`
  enabled — and waits for `wss://uxnan-relay.<subdomain>.workers.dev` to
  answer. Several PCs share one Worker by key; removing the last one deletes
  it. `RelayService` (`relay/relay-service.ts`) is the single owner of the
  relay; `RelayHost` (`relay/relay-host.ts`) keeps one control socket open
  (signed challenge, the trusted phones' keys, a keepalive every 30 s,
  reconnect backoff 2 s → 60 s) and opens one channel per phone when the relay
  dials, running the same `handleSecureConnection` as the LAN on each.
- **Seven methods, open to every client:** `relay/status`, `relay/setup`,
  `relay/use`, `relay/set` (with `ageMs`: a decision made offline applies only
  if nobody decided later), `relay/update`, `relay/rotate`, `relay/remove`
  (`deleteWorker` takes this PC off the Worker); and the notification
  `stream/relay/updated`. A phone can set the relay up without the desktop —
  the token travels inside the E2EE channel and is never echoed back.
- **`uxnan-bridge relay status | setup --account <id> [--remember] |
  use <wss-url> | enable | disable | update [--remember] | rotate |
  remove [--delete-worker]`**, which talk to the running daemon. The token is
  read from the terminal without echo (or piped stdin) — never an argument.
- **The pairing window opens a relay ticket.** Showing the QR or the code also
  hands the relay the SHA-256 of a fresh one-time ticket for the window's
  length; the QR carries the ticket, so a phone that is not on the PC's
  network can pair through the relay.
- `start` connects to the relay when one is set up and enabled
  (`Bridge.startRelay()`), and says which relay it uses.

### Changed

- **Config: `relay` replaces `relayUrl` / `relayEnabled`.** The optional
  `relay: { url, routingId, enabled }` in `daemon-config.json` is set only by
  `relay/*` and shared with every client as `BridgeSettings.relay` (through
  `settings/get`, `sync/changes` and `stream/settings/updated`), so a phone
  paired on the LAN reaches the PC from any network without pairing again. The
  retired keys are dropped when the config is read. How the relay was set up
  is kept in `~/.uxnan/relay.json`.
- **Pairing QR v3:** `relay` is `{ url, routingId, ticket? }`, present only
  while a relay is set up and enabled.
- Plain `ws://` relay URLs are accepted only for `localhost` / `127.0.0.1`.

### Security

- **The pairing window now gates the relay path too.** A first-time
  (`qr_bootstrap`) handshake through the relay is refused outside the
  operator-opened pairing window, as on the LAN; before, the relay path was
  gated only by its session id.
- **A Cloudflare token is never stored unless the user asks.** It is used for
  the call and dropped; `remember` keeps it in the system keyring
  (`relay.cloudflare-token`), never in a file. It never appears in a response,
  a notification or an error (Cloudflare's text is shown without it), and the
  log redaction now also masks `apiToken`.
- **The phone's push token no longer reaches the relay.** A bridge without a
  Firebase service account — or with the relay enabled — sent the token to the
  relay (`POST /push/register`, at the default relay URL `wss://relay.uxnan.io`
  even when the relay was off) and asked it to deliver each notification
  (`POST /push/notify`), so the relay saw the token and every notification's
  title and body in plaintext. The bridge now sends the token nowhere but FCM.

### Removed

- **The relay push fallback.** Background push is delivered only by the bridge,
  straight to FCM (`createBridgePushSender` → `PushService`), on any transport.
  Without a Firebase service account (`UXNAN_FCM_SERVICE_ACCOUNT` or
  `~/.uxnan/firebase-service-account.json`) background push is off:
  `notifications/register` answers `registered: false`, the log says
  `push: no Firebase service account at <path> — background push disabled`, and
  the phone's foreground notifications keep working. `PushService` no longer
  takes `relayUrl` / `fetchFn`, registrations no longer keep a
  `notificationSecret`, and `push-state.json` entries without a push token are
  dropped when the bridge loads them.
- **The old relay client:** `connectRelayAsMac` (`transport/relay-client.ts`,
  the `x-role: mac` / `x-session-id` connection to a shared relay URL),
  `Bridge.connectRelay(sessionId)`, its one-phone serve loop and
  `nextRelayBackoff` (with `relay-backoff.test.ts`). The bridge's relay is now
  the user's own, served by `RelayService` / `RelayHost`.

## [0.0.43-alpha.20261002] - 20261002
### Fixed

- **Claude Code comes back as many times as its work needs.** When Claude left
  work running in the background and ended its turn, the bridge waited and
  Claude reported back — but only once: if that report started another wait
  ("CI is green; now I wait for the release"), the bridge had already told
  Claude no more input was coming, so the second wait was stopped seconds
  later and Claude never returned. The bridge now keeps the turn open from one
  wake-up to the next, until Claude ends a turn with nothing left running.
  Verified on the real CLI with two waits in a row.
- **OpenCode 2 reports the work it left running, in the same turn.** When
  OpenCode moved a command to the background and ended its step, the turn
  closed on its "I'll let you know", and the report OpenCode wrote when the
  command finished never reached the conversation. The turn now stays open
  until that report arrives — through as many background commands as it
  starts. Every other wired agent was re-checked: none of them comes back on
  its own (`docs/agents.md` → *When a turn ends*).

## [0.0.42-alpha.20261002] - 20261002
### Changed

- **Every queued message stays yours until the agent takes it.** The first
  queued message now goes to an agent that takes input mid-turn when the step
  it is in **ends**, not when it starts: a long or hung command no longer locks
  a message you sent by mistake. It is marked as being delivered only for that
  hand-over.
- **Send now forces it, on every agent.** `queue/sendNow` while a turn runs
  stops that turn and runs the chosen message next — the one way to reach an
  agent stuck in a step. What the agent had done stays in the stopped turn,
  and the rest of the queue keeps its order. Verified live on all seven agents.

### Fixed

- **A message taken mid-answer no longer folds away the answer it interrupted.**
  The hand-off is announced before it is written, so a client that re-read the
  ended turn at once got the copy from before — no end, no *continues below* —
  and showed the answer so far folded under *See the work*. A turn or page read
  now waits for the writes already asked for (`turn/read`, `turn/list`).
- **An OpenCode turn started right after a stop no longer inherits the stopped
  run.** A stop counted at once, so the cut-short tool and the run's end that
  OpenCode sends afterwards landed on the next turn and aborted it too. The stop
  now ends when OpenCode closes the run, and what it still sends is dropped.

## [0.0.41-alpha.20260930] - 20260930
### Changed

- **A message sent while the agent works always waits in the queue, and an
  agent that takes input mid-turn gets it at its next pause.** The bridge used
  to hand it over the moment it arrived: it never showed as queued, could not
  be edited or cancelled, and nobody could tell when the agent read it. Now it
  is queued like any other; the first queued message goes to Claude Code,
  Codex, OpenCode or pi while the agent is inside a step (a command, a tool),
  marked `deliveringTurnId` and no longer cancellable, and is placed in the
  conversation when the agent reads it — Claude Code when it echoes it, the
  others once that step ends. One at a time, in order; one that meets no pause
  runs when the turn ends. Antigravity, Grok and Zero keep it until their turn
  ends, as before. Verified live on all seven agents.
- **`queue/sendNow` no longer hands a message into a running turn** — the next
  pause does — and says why; it still starts a paused queue's message at once.
- **A follow-up Claude Code never read goes back to the queue** instead of
  failing the turn it was sent into.

### Fixed

- **A setting no longer counts as activity.** `thread/setModel`,
  `thread/setAccessMode` and the agent's native session id kept moving a
  thread's `updatedAt`, which every client sorts and dates rows by — the phone
  writes the default access mode when a conversation is first opened, so opening
  one moved it to the top of every activity-sorted list with the current time.
  They still reach clients as a change of their own (`rev`).

- **A bridge started from code no longer borrows your real identity.**
  `startBridge()` read the OS keychain by default — while its own doc comment
  said "in-memory" — so a scratch or test bridge came up with the real
  bridge's device id and private key, and every phone paired with it trusted
  the real identity (found running a scratch bridge against an Android
  emulator; nothing was written, only read). The identity now stays in memory
  unless `useKeychain: true` is passed, which only the CLI's `start` and `qr`
  do.

## [0.0.40-alpha.20260928] - 20260928
### Fixed

- **Grok's money and plan are read again (`agent/usageStats`).** Since the
  bridge took usage reading over from Uxnan Desktop, Grok's credit was never
  read, so the "Show credit" option had nothing to show. The billing answer's
  `{val}` amounts now fill `credit` in USD: on-demand spend of its cap
  (`onDemandUsed` / `onDemandCap`, resetting with the billing period) once a cap
  is set or anything was spent, otherwise a `prepaidBalance` above zero,
  otherwise nothing — a free account answers all three as 0 and shows no
  credit. The plan was read from a `subscriptionTier` the billing answer never
  carries; it now comes from `GET /v1/user?include=subscription`, the call the
  Grok CLI takes its tier from (same host and credential, 5 s timeout; a
  failure only drops the plan). A personal account with no tier reads `Free`,
  as the CLI calls it; a team member without one claims no plan.
- **Every provider reports its account type again.** Uxnan Desktop's
  Settings → Providers shows a badge for it (subscription, pay-as-you-go,
  free, team, enterprise), but no reader set `account.accountType` after usage
  moved to the bridge. Claude Code, Codex, GitHub Copilot and Grok now classify
  their plan by keyword (`classifyPlan`: enterprise, team or business, free,
  otherwise a subscription), the rule the desktop's own reader used; a Grok
  account with money but no plan reads pay-as-you-go.
- **A turn that ended before any reply gets its reply back, in its place.** A
  turn closed before the bridge received a word of its answer — by a crash, or
  by 0.0.38 ending a Claude Code turn on a wake-up's result — while the agent
  answered on in its own transcript used to gain that answer as a new turn at
  the end of the conversation, below everything said since, leaving the
  question empty where it was asked. The same prompt started inside that
  turn's run now identifies it, and the answer is filled into it; a copy an
  older read already added at the end folds back in.

## [0.0.39-alpha.20260928] - 20260928
### Fixed

- **A Claude Code turn no longer ends on a result that is not its answer.**
  The adapter now writes each message with a uuid and asks the CLI to echo it
  as it reads it (`--replay-user-messages`); a `result` ends the turn only once
  every message was read. A wake-up the CLI runs on its own — a resumed
  session's owed `<task-notification>`, background work that finished — or the
  model turn a late message missed no longer closes the user's turn: seen live,
  one closed in a second while the agent worked on for 13 minutes, unseen.
- **A turn that did not finish no longer reads as completed.** A Claude Code
  process that exits without answering, before reading a message, or because
  the bridge is stopping fails the turn, with the tail of its stderr (now read,
  so a full pipe can no longer stall it). A cancelled turn reports only that it
  was stopped.
- **A message is never sent to the agent twice, nor left stranded.** A run's
  end waits for a mid-turn delivery in flight, so a message the agent accepted
  just as it finished is answered in its turn instead of being queued again; a
  message queued while its turn was ending still runs.
- **pi and OpenCode report a mid-turn message as taken only when it is.** pi's
  adapter waits for pi's answer to the `steer` (a refusal keeps it queued);
  OpenCode's holds the turn open when the session went idle during the
  hand-over, until the run the server started for it ends.
- **Stopping and archiving leave nothing behind.** Cancelling by the id of a
  turn that already handed its run on no longer stops the new one; archiving a
  thread cancels what was waiting in its queue; a stopped turn keeps the
  agent's session; a Claude session that is gone is refused by the id it was
  resumed with.
- **An exchange is not imported twice from a transcript.** A row imported
  under an older reader's id — or while the agent was still answering — is
  recognised by its prompt and start time, refreshed and kept once.

### Added

- **`continuedIn`** on a turn that handed its run on to a later message
  (`Turn.continuedIn`, and on its `stream/turn/completed`).

## [0.0.38-alpha.20260928] - 20260928
### Fixed

- **Agent processes no longer outlive a bridge that is killed hard.** A bridge
  stopped with `SIGKILL` (`launchctl kickstart -k`), a crash or an OOM kill
  could not close its children, and their `opencode serve`, resident `pi` /
  `agy`, Codex app-server and ACP servers kept running with no parent —
  nine `opencode serve` were found after a few forced restarts. The bridge now
  records every agent process it starts in `~/.uxnan/agent-processes.json`
  (pid, the exact command and arguments, cwd, when it started, and which bridge
  started it) and forgets it when it exits; `uxnan-bridge start` first ends
  what a previous bridge left behind. It ends only a recorded process that is
  still running, no longer that bridge's child, and still the recorded command
  started at the recorded moment — a pid the system has handed to another
  program is left alone, and nothing the bridge did not record is looked at.
  `SIGTERM`, then `SIGKILL` after 3 seconds on macOS and Linux (`ps`);
  `taskkill /T /F` on Windows (PowerShell `Get-CimInstance`). The log says how
  many and which agents, never a command line. Zero's model and skill listings
  now start through the same spawn path as every other agent process.
- **`uxnan-bridge status` asks the running bridge instead of starting one.** It
  used to stand up a second, in-process bridge to describe itself — logging
  "bridge ready" and "bridge stopping" and reporting that throwaway's one
  millisecond of uptime, no clients, `launchedBy: "cli"` and a "started in a
  terminal" update note, even with the service running. It now asks the running
  bridge for its own `bridge/status` over the local control channel and prints
  that, with `"running": true` added. With none running it prints
  `{"running": false, "version", "platform"}` and starts nothing: no LAN server,
  relay, keyring or state files. A bridge that holds the lock but has no local
  channel is reported running with its `pid` and why its live status cannot be
  read.
- **`uxnan-bridge code` asks the running bridge for its code instead of starting
  one.** It stood up a throwaway bridge too, whose code reached the service only
  through the shared code file, without opening the service's pairing window.
  It now asks the running bridge with the new `bridge/pairingCode` (local
  control channel only; a phone is refused), which answers with its code and
  opens its window, as `uxnan-bridge qr` already did for the QR. With no bridge
  answering (none running, one without the channel, or one older than the
  method) it prints the code from the store every bridge shares
  (`~/.uxnan/pairing-code.json`), which the next bridge started accepts, says so
  on stderr, and starts nothing.

## [0.0.37-alpha.20260928] - 20260928
### Fixed

- **OpenCode no longer shows "context compacted" on a brand-new conversation.**
  With a model whose context window is too small for OpenCode's own prompt and
  tools (a 36,864-token model, for one), OpenCode compacts a new session before
  its first step — it rewrites the prompt it was just given, there is no
  earlier conversation — and the first turn used to carry a compaction marker.
  A compaction is now marked only once the session holds something to compact:
  after a model step, or on a conversation continued from an earlier turn.
  When OpenCode stops because its automatic compaction found nothing to compact
  ("Nothing to compact yet"), the turn's error now says why — the model's
  context window, with its size, is too small for OpenCode — and to pick a
  larger model, instead of OpenCode's bare message. The bridge never asks
  OpenCode to compact; both come from OpenCode's own automatic compaction
  (verified against opencode 2.0.16 through the adapter).

## [0.0.36-alpha.20260927] - 20260927
### Added

- **Pick up any agent session.** `agent/sessions` lists every agent's own
  sessions in a folder — ones started in a terminal, in the agent's app, or by
  the bridge — each read through the agent's CLI (Codex's app-server, OpenCode's
  server, Zero's ACP `session/list`, and Claude Code's, pi's and Grok's session
  stores, head and tail only). `thread/start` with `agentSessionId` continues
  one as a conversation: its history comes in and its first turn resumes it.
  Verified against all seven CLIs with a session each made on its own (every
  one recalled a word from before; Antigravity has no listing and no readable
  history, so its sessions are continued from the terminal that holds them).
- **A session open in a terminal has one writer.** Uxnan Desktop tells the
  bridge which sessions its terminals hold (`agent/hold` / `release`,
  local channel only); the bridge refuses turns in a held session (`-32010`),
  lets go of the process it kept for the conversation, and announces every
  change (`stream/agent/held`). Any client can ask for a held session
  (`agent/requestHandoff`): the holding desktop is asked and answers.
- **Naming a chat on Claude Code leaves no session** in Claude's own history
  (`--no-session-persistence`).

### Changed

- The thread → native session map lives once, in `BaseAgentAdapter`, instead of
  one copy per adapter (`setNativeSession` / `refuseNativeSession`), and
  `nativeSessionId` / `adoptNativeSession` are part of `IAgentAdapter`.

### Fixed

- **A Claude Code turn no longer says its background work was interrupted when
  it was not.** A background command that exited with an error (`failed`), or
  one the model stopped itself while the run went on, was reported as "left
  running, and interrupted when the turn ended". Only work the CLI stops after
  its input closes, or that is still running when it exits, is reported now.
- **A conversation keeps its agent's memory after the bridge restarts or
  updates itself.** Only Codex continued the native session a conversation had
  stored; Claude Code, OpenCode, pi, Grok, Zero and Antigravity opened a new one
  on the first turn after a restart, so the agent had forgotten everything the
  phone still showed. Every adapter now continues the stored session (verified
  against all seven CLIs). One that no longer exists — deleted meanwhile — is
  refused once and the turn runs in a fresh session instead of failing: Claude
  Code's `No conversation found` is caught before anything ran, and OpenCode
  asks its server first.
- **A fork no longer writes into the original's agent session.** It copied the
  native session id, so a Codex fork's turns landed in the original thread.
  A fork now opens a session of its own on its first turn.

## [0.0.35-alpha.20260927] - 20260927
### Fixed

- **A Claude Code conversation no longer grows stray and duplicate turns.**
  The transcript reader took every "user" line Claude Code writes on its own —
  an image's size note, a loaded skill, a hook's context (`isMeta`), a
  compaction summary — for a prompt, so one run became a turn per line, and
  `turn/list` imported them beside the bridge's own record of that run. The
  phone, which reads `turn/list` every three seconds, showed them as duplicate
  bubbles, `[Image: original …]` and skill text as messages, and flickered as
  each read imported more. Only a real prompt opens a turn now; a native turn
  that starts inside a run the bridge drove is never imported (for every
  agent); rows imported that way are dropped on the next read; and reconciling
  is idempotent.

## [0.0.34-alpha.20260927] - 20260927
### Added

- **Files as attachments.** `turn/send` takes any file (`type: 'file'` with its
  `name`), up to 20 MB each: written under its own name in the agent's folder
  for the turn, named in the prompt as an attached file, and kept with the
  message for `turn/attachment`. A larger one is refused rather than dropped.
- **Send a queued message now** — `queue/sendNow`: the person picks one queued
  message and it goes into the running turn (agents that take input mid-turn,
  through the same hand-off as the automatic delivery), or, with nothing
  running, starts at once ahead of the rest and through a pause. Refused, with
  the reason, when the running agent cannot take it or waits on an answer.

- **What the agents spent, from their own transcripts** — `usage/summary`:
  tokens and cost per local day, agent and model for every model response the
  agent CLIs on this PC recorded (Claude Code, Codex, pi, Grok, OpenCode 2,
  Zero — Antigravity records no token counts),
  the bridge's turns and a person's own terminal sessions alike. Billed cost
  where the CLI records it, Claude priced from the CLI's own rates, anything
  else shown as unpriced. Incremental, cached in `~/.uxnan/usage-scan.json`.
- **`usage/redeemReset`**: redeem one of Codex's rate-limit resets.

### Changed

- **The metrics ledger counts activity, not tokens, and never the echo agent.**
  Turn rows lose `tokens`/`tokenDay` and `metrics/get` serves no per-agent token
  figure: `usage/summary` is the one count of what the agents spent. The
  development echo agent's conversations and turns are left out of every
  metrics figure.

- **Plan limits are asked of Claude Code and Codex themselves.** Each CLI
  answers for the account it is signed in to (`get_usage` / `account/rateLimits/read`),
  so the bridge reads no credential file and no Keychain item — and Claude's
  limits now reach the phone from a Mac too. Both of each CLI's answers (the
  account and the limits) are awaited in whatever order they come.

- **The effort a picker shows as the default is the effort the turn runs at.**
  Every reasoning knob now names the level its model runs at when nobody picks
  one, and the bridge sends that level itself instead of leaving it to the CLI's
  configuration: Claude Code models default to `high` (Haiku has no effort
  knob), pi models to the level pi's own settings give them (and pi's `max` is
  offered), Codex and Grok keep the default they report. OpenCode 2 models now
  offer their reasoning variants.

### Fixed

- **The bridge updates itself on a standard Windows install.** Global packages
  live under `%APPDATA%\npm` there while npm lives with Node in
  `C:\Program Files\nodejs`, and the bridge looked for npm only beside itself,
  so it answered "npm is not installed beside this bridge" and never offered
  to update. It now also uses the npm that came with the Node running it.
- **Updating under systemd no longer leaves the bridge stopped.** systemd stops
  every process of the service's unit when the bridge exits to be replaced,
  the helper that installs the new version and starts the service again among
  them. On Linux the helper now runs in a scope unit of its own
  (`systemd-run --user --scope`).
- **A long machine name no longer stops the bridge.** Advertising on the LAN
  (mDNS) threw "label too long" for a machine name over 63 bytes and took the
  bridge down, over and over under its service. Names are cut to what a DNS
  label holds, and an answer that cannot be built is logged, never thrown.

## [0.0.33-alpha.20260927] - 20260927
### Added

- **A user message keeps its images.** The images sent with a message were
  handed to the agent and then lost: history kept the text, or
  `[N image attachments]` for an image-only message, so neither app could show
  them. The thread store now writes them to
  `~/.uxnan/attachments/<threadId>/`, names them on the message
  (`Message.attachments`) and serves each with the new `turn/attachment`; a
  fork copies them and deleting the thread removes them. An image-only message
  is stored as its images, without placeholder words.

### Fixed

- **A turn position is never handed out twice.** The next position was the
  highest one left plus one, so dropping a turn (a duplicate import) freed its
  position for the next turn — and a phone still holding the dropped one mixed
  the two. The store now keeps the highest position it ever gave.

## [0.0.32-alpha.20260926] - 20260926
### Fixed — a conversation read from the agent's transcript renders again

- **One assistant message per turn, always.** Turns read from an agent's own
  transcript kept a message per transcript line, so the desktop showed only
  the first (often empty) one — a chat with no formatting — and the phone kept
  replacing one with the next, flickering. They now come out as the bridge
  stores the turns it runs: one assistant message whose `segments` hold the
  prose and the steps in order. Rows already imported the old way are
  reshaped when the store loads.
- **Claude's wake-ups are no longer prompts.** Claude Code writes the end of a
  background task as a user line (`<task-notification>…`); it was imported as
  a message from you. It opens no turn now, and its reply continues the turn
  it belongs to; such rows are dropped on load.
- **A message an older bridge took mid-turn gets its reply back.** Stored as a
  turn with no reply (the reply went on in the turn before it), it no longer
  brings the transcript's copy of the exchange in a second time, and the part
  of the previous turn from where its reply begins moves back under it.

### Added

- **`bridge/checkForUpdate`**: "Check again" asks the bridge for the newest
  version now, past the hourly check.

## [0.0.31-alpha.20260926] - 20260926
### Fixed — a bridge that stops, stops

- **A CLI process the bridge started kept it from exiting.** Stopping only
  stopped the adapters that had run a turn, so Grok — started just to list its
  models — stayed alive, and so did the bridge: a restart or a self-update
  waited on it for good (found running the self-update on a real service).
  Every adapter is stopped now, Grok ends its `grok agent stdio`, and the
  update helper force-ends a bridge still up after the grace.
- **A second bridge could start on a half-installed package.** An app that
  keeps the bridge running starts it the moment it goes, which during a
  self-update is mid-install. The bridge now hands its lock to the update
  helper before stopping, and the helper lets go only right before starting
  the service, so any bridge started meanwhile exits at once.

## [0.0.30-alpha.20260926] - 20260926
### Added — the bridge updates itself

- **`bridge/update`.** Run as the user's service from a global npm install, the
  bridge installs the published version and restarts on it when any client asks
  — Uxnan Desktop or a phone — and never while a turn runs on any client. It
  hands over to a helper (`uxnan-bridge self-update`, internal) and stops; the
  helper installs with the npm that sits beside the bridge (a service's PATH has
  none), into the same prefix, checks the version left on disk, records the
  outcome in `~/.uxnan/update-result.json` and starts the service again. The
  bridge that comes back reports a failure with npm's last lines and the command
  to run by hand. Installing after the bridge stopped is what works on Windows,
  where a running process keeps its native modules locked (`self-update.ts`).
- **`uxnan-bridge update`** asks the running bridge to update itself — a
  terminal is one more client of the same owner, never a second installer.
- **`stream/bridge/updated`** tells every client when a newer version is found
  or an update starts or fails; `bridge/status` carries the same `update`.

### Verified

- Codex against a live turn: `turn/steer` hands a follow-up into the running
  turn, and each live step (read, search, command) appears running and settles
  in its own row. The retry path (`error` with `willRetry`) stays unit-tested
  only.

### Fixed

- **A running bridge learned of a new version up to a day late.** Its periodic
  check obeyed the 24 h cache meant for short CLI commands, so a release
  published after it started went unseen — and neither app offered the update.
  The daemon now asks the registry every hour.
- **A failed CLI command exited 0.** `main()` overwrote the exit code a command
  had set, so a failure (`service-start` with no service installed, `stop`
  that could not signal) looked like success to Uxnan Desktop, which reads it.
  A command's own exit code is kept now.

## [0.0.29-alpha.20260926] - 20260926
### Fixed — an answer no longer shows above the message it answers

- A message the agent took into its running turn (Claude Code, Codex,
  OpenCode, pi) was stored as a turn of its own with no reply, while the
  agent's answer kept growing in the turn before it — so on the phone and the
  desktop the message showed **below** the answer to it, and moved around
  between the live view and a re-read. The running turn now ends where the
  agent took the message (with what it had said), and the message's turn
  carries the rest of the same run: its prose, its steps, its end, its usage.
  The adapter keeps naming its run by the id it started with; the manager maps
  it to the turn now showing its output, for events, `turn/cancel` and the next
  hand-off. A step that started before the hand-off and settles after it is
  written back to its own row, and the run's final text is not copied into the
  new turn. Turns stored the old way (`delivered`) read as `completed`.

### Fixed — a development build of the desktop no longer fights the installed one

- **Each desktop profile is its own local client.** The channel keeps one live
  connection per client id, and every desktop connected as `desktop`, so the
  installed app and a development build superseded each other in an endless
  reconnect loop: both windows flickered, chats froze, and the replay log and
  presence flipped between the two. The bridge now recognizes every
  `desktop-<profile>` id (`isDesktopClientId`) as a desktop presence of its own.
- **Each desktop keeps its own tools for the bridge's agents.** They were one
  slot the last `desktop/attach` overwrote, so the second app took the first
  one's, and its leaving left the first with none. Now each connected desktop
  keeps its own, a turn runs with the tools of the desktop that sent it (a
  phone's turn, with the longest-attached one's), and one leaving never takes
  another's.

## [0.0.28-alpha.20260926] - 20260926
### Added — a step shows while it runs, for every agent

- Every adapter emits a call's row as it starts (`status: 'running'`, with a
  `blockId`) and its result replaces it in place: Claude (`tool_use`), Codex
  (`item/started`), OpenCode (`session.tool.called` / a `running` part), pi
  (`tool_execution_start`), Zero and Grok (the first ACP `tool_call`),
  Antigravity (the `ACTIVE` step). Verified on a real turn of each but Codex
  (its login on the verifying machine had expired; covered by tests on the
  app-server's own item shapes).
- The store replaces a block by its `blockId`, and a turn that ends settles
  any step its agent left running.

### Fixed

- **Paths read the same on Windows.** A step's file, as shown from the project,
  now uses `/` on every platform (as git does), so the phone and the desktop
  show `src/app.ts` whichever system the bridge runs on. Grok's permission
  notice names its settings file as `~/.claude/settings.json` on Windows too
  (it printed the full path), and a Zero skill in `~/.agents/skills` is told
  apart by folder rather than by a separator.

- **Codex turns no longer end when its stream drops and it reconnects.** The
  app-server reports a retry as an `error` with `willRetry: true`
  ("Reconnecting... 2/5"); the adapter ended and interrupted the turn on it.
  An error it will not retry now shows its real message (`error.message`),
  not "codex app-server error".

### Fixed — Grok's effort and approvals, verified on a real Grok

- **The reasoning effort you pick now reaches Grok.** Grok offers it as a
  session config option (`reasoning_effort`, category `thought_level`), set
  with `session/set_config_option`; the adapter used `session/set_mode`, which
  Grok accepts for any value and ignores.
- **A permission request for no turn of the bridge's is refused** (Grok and
  Zero approved it).
- **A thread that asks first is told when Grok will not.** Grok decides by
  itself whether to ask — its `[ui] permission_mode`, or the `defaultMode` of
  the Claude settings it also reads — and under `auto` it ran `rm -rf` on a
  thread set to request approval. ACP offers no per-session way to turn that
  off, so the turn carries a warning, once per session, naming the mode and
  the file that sets it. With Grok asking, the approval reaches the phone and
  a rejection blocks the command (verified).

### Changed — every agent's work reads the same

Measured on a real turn of each wired agent (Claude Code, Codex, OpenCode 2,
pi, Antigravity, Zero, Grok):

- **Tool calls say what they did.** `toolBlock` classifies every call —
  `Read`, `read_file`, `view_file`, Grok's `ReadFile`… — into one `kind`
  with a `target` to show (`describeTool`), and the agent manager shows every
  path from the project (`withProjectPaths`) instead of the absolute paths
  Claude, Zero, Grok and Antigravity report.
- **Subagents are subagents**: Claude's `Agent`/`Task`, OpenCode's `task`,
  Codex's `spawnAgent`/`followupTask` and Antigravity's subagents become a
  `subagent` block with their report, not a generic tool row. Claude's
  `ToolSearch` (the model looking up its own tools) is no longer shown.
- **Diffs show what changed.** Edits are aligned line by line
  (`diffLines`): a snippet keeps its unchanged lines as context, and a whole
  file gets real hunks with line numbers (`fileDiffBlock`) — Zero no longer
  shows every line removed and written again. Antigravity 1.2.x reports only
  which file a step changed, once it is applied, so the adapter diffs it
  against the text the agent last read or wrote in the turn, else the
  committed file: its diffs were empty and are now exact.
- **Codex**: commands show what ran, without the `/bin/zsh -lc '…'` wrapper
  (`unwrapShellCommand`); a created file shows its content (the change kind
  is an object, it was read as a string); MCP calls carry their server,
  arguments and result; web searches, image views and subagents appear; and
  the to-do list arrives from `turn/plan/updated`.
- **Zero and Grok share one ACP mapper** (`acp-tools.ts`, replacing
  `zero-tools.ts` and `grok-tools.ts`): the tool is named by Grok's
  `rawInput.variant` or Zero's title, the ACP `kind` is kept, and the call
  that wrote the plan is no longer shown next to the plan itself.

### Changed — agent commands come from the agents themselves

- **Grok** lists its commands before the first turn: a folder no thread has
  opened gets a short ACP session of its own (no prompt, no tokens) whose
  `available_commands_update` — its built-ins with their argument hints and
  the skills it finds — is kept per folder; `always-approve` (the thread's
  access mode is the bridge's), `statusline` and `memory` are left out. Verified
  on a real Grok, including a native `/session-info`.
- **Zero** lists the skills its runs can load (`zero skills list --json`, its
  own skills folder — a Zero run over ACP never loads the shared
  `~/.agents/skills`), and a picked one becomes a prompt asking it to load the
  skill with its skill tool; verified end to end with a scratch skill.
- A skill's folded or literal `description: >-` is read as its text
  (`extractFrontMatter`), where it was read as `>-`.
- **Claude Code** lists its commands by asking the CLI (`initialize` control
  request over stream-json: no turn, no tokens) in the thread's folder —
  every built-in, custom command, skill and plugin it has there, with
  descriptions and argument hints — instead of a hand-kept list, a folder
  scan and the names the last turn happened to report. What only its terminal
  runs (its own `terminal_slash_commands`) and what the bridge owns (`clear`,
  `rename`, `model`, `effort`, `config`, `status`, …) are left out.
- **Codex** lists the skills its app-server has in the folder (`skills/list`)
  and runs one as a native skill input item; `compact` runs as
  `thread/compact/start`; custom prompts are still expanded by the bridge.
- **OpenCode** asks its server (v1 `GET /command`, v2 `GET /api/command` +
  `/api/skill`) and runs commands and skills natively on it — config-defined
  commands and the built-in `init`/`review` included; the bridge's own folder
  scan and template expansion for OpenCode are gone.
- **pi** lists its prompts and skills with `get_commands` (a short-lived RPC
  process with the turn's posture, so project ones appear exactly when pi
  trusts the project) and expands them natively; extension commands are left
  out.
- **Antigravity** lists its skills (`agy -p /skills --add-dir <cwd>`) and
  expands them natively.
- **Zero** no longer advertises commands: its ACP server never sends
  `available_commands_update` and invokes skills only in its TUI.
- `AgentCommand.source` gains `skill`.

### Fixed

- **A pi extension that asks the user something no longer hangs the turn.**
  Its dialog (`select`, `confirm`, `input`, `editor` → `extension_ui_request`)
  waited for an answer nobody on the bridge's surface gives, so the turn never
  ended; the adapter now declines it at once (`extension_ui_response
  { cancelled: true }`, pi's answer for a dismissed dialog). Checked against
  pi's documented RPC protocol, not yet with a real dialog-opening extension.

### Added — phones and the PC have names every client shares

- **Phones stop showing as their id.** A phone describes itself after
  connecting (`device/describe`: name, model, platform, OS and app version);
  its own name applies until a person names it with `device/rename`, from any
  client. The latest decision wins, on whichever side, so a rename made on the
  phone offline and one made on the desktop settle the same everywhere.
  `trusted-phones.json` keeps what only the bridge needs (the phone's own name,
  when a name was decided) beside the public record; re-pairing keeps the name.
- **The PC's name is a shared setting** (`settings.name`, default the machine's
  name): the one the pairing QR carries, the desktop's presence and the origin
  of its conversations. `settings/set` takes `name` and `ageMs`, and each
  setting's last decision is kept in `settings-decided.json`.
  `uxnan-bridge config get|set name`.
- `sync/changes` carries `devices`; `stream/devices/updated` announces every
  pairing, description, rename and removal, and a connected phone's presence
  follows its new name at once.

### Added — actions taken offline: the latest one wins

- `thread/rename`, `thread/archive`, `thread/unarchive` and `thread/delete`
  accept `ageMs`: a client sending an action it took while offline says how
  long ago it was decided, and the bridge dates it `now - ageMs`. Each thread
  privately remembers when its title (a hand rename — a generated title does
  not count) and its status were last decided; an action decided earlier than
  that is superseded and changes nothing. A delete decided before the thread's
  last activity (a turn, a rename, an archive) keeps the conversation — nobody
  deletes work they had not seen — and leaves its agent session alone. A
  replayed action dates the thread's `updatedAt` when it was decided, not when
  it arrived.

### Changed — one layer: the bridge is the source of truth (architecture/02a §5.8.17)

- **Projects are a persistent registry every client mirrors.** `projects.json`
  replaces the list derived from `workspaceRoots` or the directory `start` ran
  in (which showed a desktop-launched bridge's phone only `/`). New
  `project/add`, `project/remove` (conversations are never deleted),
  `project/rename`; `stream/project/updated|removed`. A worktree belongs to its
  repository's project; folders are canonicalized. The first run seeds the
  registry with every existing conversation's folder, and every start relinks
  conversations to their project. `thread/start` files a conversation by its
  folder and registers the project.
- **Replica sync by revision.** One persisted revision counter (`sync.json`)
  numbers every change to a thread's summary, a project or the shared
  settings; the thread store and the project registry are the only sources of
  those announcements, written to disk before they are sent, each carrying its
  `rev`. `sync/changes { since, storeId }` returns what changed, or a snapshot
  (`reset`) — how a phone that was away, or that connected after a bridge
  restart, catches up without trusting the replay window.
- **`Turn.seq`**: a turn's position in its conversation, handed out once;
  clients order by it. An imported native turn takes the next position.
- **The start folder is a shared setting** (`home`, default the home
  directory): `settings/get|set`, `stream/settings/updated`,
  `uxnan-bridge config get|set home <folder>`. Browsing starts there whatever
  directory `start` ran in.
- **Presence and origin**: `bridge/status.host { launchedBy, machineName }` and
  `clients`, `stream/presence/updated`; `Thread.origin`.
- **Titles are the bridge's alone.** The provisional name is set when the first
  turn is stored; a generated one is asked for after any completed turn while
  the name is provisional, at most twice (a failed or stopped first turn, or a
  message queued behind it, no longer leaves it provisional for good); a
  provisional rename never overwrites a generated or hand-picked name.
- **`thread/resume` changes nothing** — it used to mark the thread active and
  bump `updatedAt` without telling anyone, un-archiving what a phone opened.
- **Agent detection is one rule, live.** The seven `resolve-*.ts` resolvers are
  replaced by `locateAgent` over the table shared with Uxnan Desktop
  (`@uxnan/shared/agent-locations.json`), which also looks under the running
  node's own npm prefix and Homebrew's; `start` adds the user's login-shell
  `PATH`; `agent/list` re-checks (≤ every 10 s) and an agent installed later
  gets its adapter built where it was found (`agents/agent-installs.ts`,
  `stream/agents/updated`); `agent/doctor` shows where each was looked for.
- **A proper user service.** `install-service` registers `start --service` with
  absolute paths, the home directory as working directory, and restarts only a
  crashed bridge (a deliberate stop stays stopped; a service start finding a
  bridge already running exits cleanly instead of looping); new
  `service-status` and `service-start`. A service prints no pairing QR or code
  (its output is a log file, and both are credentials while the window is
  open) and does not open the pairing window when it starts.
- **`uxnan-bridge qr` pairs with the bridge that is running.** It asks the
  daemon for its own payload over the local control channel
  (`bridge/generatePairingQr`), which opens that daemon's pairing window — so
  scanning pairs with the service. Before, it printed a separate process's
  payload whose window the daemon never saw, and the only way to pair a
  console-less daemon was the manual code.
- **Uxnan Desktop's tools for Antigravity** through one secret-free
  `uxnan-browser` entry in its global MCP config, kept by the running daemon
  (`agents/global-mcp-entry.ts`) and served by `uxnan-bridge mcp-proxy`
  (`adapters/mcp-proxy.ts`, sharing its MCP client with the pi extension) —
  verified with a real `agy` turn; removed by `uninstall-service`. Zero stays
  unreachable (its sandbox denies its MCP servers the network; `FOR-DEV.md`).
  79 JSON-RPC methods, 21 streaming notifications.

### Fixed

- **`bridge/generatePairingQr` answers with the running process's own payload,
  window armed** — its LAN hosts and persisted pairing session, exactly what
  `start` prints. It built a separate payload without hosts or session and
  never armed the pairing window, so a QR a client asked for (Uxnan Desktop's
  "Pair a phone") could not complete a LAN pairing.
- **A CLI that is not installed can no longer take the bridge down.** The
  Grok, Zero, Codex `app-server` and line-protocol spawns had no `error`
  listener, so asking an uninstalled Grok for its models (`agent/models`)
  crashed the process with `spawn grok ENOENT`. Every long-lived agent process
  now starts through `spawnPiped` and every one-shot through `defaultSpawn`,
  both guarded (`guardChild`: the process and its stdin), and `NdjsonRpc`
  rejects what is pending when its process closes instead of waiting forever.
- **Availability is true.** The resolvers used to fall back to the bare
  launcher name and report it available ("PATH lookup at spawn"), so the phone
  and the desktop offered agents that could not run. They now scan `PATH`
  (`adapters/path-scan.ts`, one helper for all seven) and report a missing CLI
  unavailable.

### Added

- **Uxnan Desktop's tools for the agents the bridge runs.** `desktop/attach
  { mcpUrl, token }` / `desktop/detach` (`handlers/desktop-handler.ts`), accepted
  only from a local-control client — the local dispatch now marks its requests
  with `RequestSession.local`, and a phone gets `-32001` — and only for a
  loopback `/mcp` endpoint. Turns started afterwards carry
  `SendTurnOptions.desktopTools`; the bridge forgets them when that client
  disconnects. Each adapter registers the server under `uxnan-browser` for its
  own conversation, the token never in argv or a file, and the conversation's
  folder percent-encoded in `x-uxnan-cwd`: **Claude Code** with
  `--mcp-config '<json>'` (claude 2.1.282); **Codex** with a per-thread `config`
  on `thread/start` / `thread/resume` (codex-cli 0.156.1); **OpenCode** with
  `OPENCODE_CONFIG_CONTENT` on the folder's `opencode serve`, restarted when idle
  if the attachment changed (opencode 2.0.16); **pi** through a bridge-shipped
  extension (`adapters/pi-desktop-extension.ts`, loaded with `-e`: a Streamable
  HTTP MCP client registering one pi tool per MCP tool; not in the read-only
  posture), the resident process recycling on a change of attachment (pi
  0.85.1, run through the bridge); **Grok** with ACP `mcpServers` on
  `session/new` / `session/load`, only when `initialize` advertises
  `mcpCapabilities.http` (unit-tested; the binary was not available to run).
  **Zero** (`zero acp` 0.9.0 ignores `mcpServers`) and **Antigravity** (no
  per-run mechanism) are not wired (`FOR-DEV.md`). `OPENCODE_CONFIG_CONTENT` is
  now also scrubbed from an inherited environment. 72 JSON-RPC methods.
- **`thread/list` and `thread/read` carry each thread's live `activeTurnId`**
  (never persisted), so a client that just connected — the desktop's sidebar,
  the phone's list — shows which conversations are working without reading
  each one's turns.
- **Local control channel for Uxnan Desktop** (architecture/02a §5.8.15).
  `uxnan-bridge start` now also opens a WebSocket listener bound to
  **`127.0.0.1` only**, on a free port, and publishes its address plus a fresh
  256-bit token in `~/.uxnan/local-control.json` (owner-only `0600`, written
  atomically, removed on stop). A client on the same machine connects to
  `/control?client=<id>` with `Authorization: Bearer <token>`; a request with an
  `Origin` header (any browser) or from a non-loopback peer is refused before
  the upgrade. The client is served by the **same router** the phones use and
  is registered in the session registry as `local:<id>`, so it receives every
  `stream/*` broadcast with its own `seq` and a reconnect replays what it
  missed — or says it cannot (`hello.gap`, e.g. after a bridge restart), so it
  resyncs instead. Requests naming one thread run in arrival order; others run
  concurrently. A connected local client counts as "someone is there" for the
  approval countdown, like a phone. New config key `localControlEnabled`
  (default `true`); `bridge/status` reports `features.localControl` while the
  listener is up. Short-lived commands (`qr`, `code`, `status`) never open it.

- **Every client converges on the same conversations** (architecture/02a
  §5.8.16). The thread handlers broadcast `stream/thread/updated` with the whole
  thread after `thread/start`, `fork`, `rename`, `setModel`, `setAccessMode`,
  `archive` and `unarchive`, and `stream/thread/deleted` after `thread/delete`,
  so a thread started on the desktop appears on the phone (and the reverse)
  without a refresh. `AgentManager` announces each stored user turn with
  `stream/turn/created` — the user's message, before `stream/turn/started`,
  echoing the sender's `clientTurnId` (≤ 128 chars, never persisted) — and
  every settled approval or question with `stream/approval/resolved` /
  `stream/question/resolved`, including a timeout, so a card answered on one
  client stops being actionable on the others.

- **`uxnan-bridge version`** (also `--version`, `-v`) prints the installed
  version and nothing else, without starting a daemon — how Uxnan Desktop tells
  which bridge is installed.

- **`bridge/status` reports `activeTurns`**: threads with a turn in flight right
  now, whichever client started it. Uxnan Desktop waits for `0` before an
  automatic bridge update restarts it, so nobody's running turn is cut.

### Changed

- The generated thread title is announced as `stream/thread/updated` (the whole
  thread) instead of the retired `stream/thread/renamed`.

## [0.0.27-alpha.20260924] - 20260924
### Added

- **OpenCode 2 works from the phone, and OpenCode 1 keeps working.** OpenCode 2
  kept `opencode serve` but replaced its whole API — a required password,
  `/api/*` routes, a new event stream, questions as forms, the model per session,
  history in a new shape — so a thread on OpenCode 2 could not even start. The
  bridge now reads `opencode --version` and speaks the installed version's
  protocol: turns with streaming text and reasoning, tool blocks, usage with the
  context window, approvals, questions, mid-turn messages, cancel, history,
  model lists and titles, on 1.x and 2.x alike (validated live on 1.18.32 and
  2.0.16). On 2.x a conversation title runs `opencode run --standalone`, so it
  never starts OpenCode's shared background service.

### Changed

- **One OpenCode adapter over a protocol client per version.** The adapter now
  speaks a version-neutral contract (`opencode-protocol.ts`); `opencode-v1.ts`
  and `opencode-v2.ts` translate each protocol into it, over a shared
  `opencode-transport.ts`, and `opencode-version.ts` picks one. The V1 history
  parser moved out of `session-history.ts` into the V1 client, which now hands
  the reader normalized messages. `opencode-server.ts` and its exports
  (`OpenCodeServer`, `parseSseRecord`, `OpenCodePermissionRule`,
  `OpenCodePromptBody`, `OpenCodeServerEvent`) are replaced by the new modules'.

### Fixed

- **A second OpenCode project no longer fails to start.** Every OpenCode 1
  release checked (1.17.20 – 1.18.32) ignores `--port 0` and binds 4096, so a
  second project's server — or anything else on 4096 — died with "opencode serve
  exited before listening". The bridge now picks a free loopback port itself.
- **The context percentage survives OpenCode 1's cold start.** Its first
  `opencode models` on a fresh install prints nothing while it downloads the
  catalog, and the adapter settled on that for the whole session; it now retries
  on a later turn until a load brings a context window.

## [0.0.26-alpha.20260922] - 20260922
### Added

- **Claude Code offers Fable 5.1 and Opus 5.5 by version.** The seeded
  `claude-code` model table in `daemon-config.ts` gains `claude-fable-5-1` and
  `claude-opus-5-5`, each placed above its predecessor, so the phone's picker
  lists twelve pinned versions headed by the newest. The `fable`/`opus` aliases
  were already routing to them; this makes the concrete versions pickable. The
  desktop's twin table (`agentcli.rs` → `CLAUDE_MODELS`) gets the same two.

## [0.0.25-alpha.20260920] - 20260920
### Added

- **Antigravity token usage.** `AntigravityAdapter` advertises
  `reportsContextUsage: true` and every completed turn carries `usage.tokens`:
  the context the conversation occupies, read from the **last `agent_response`
  `step_update`** of the turn (`input_tokens + cache_read_tokens +
  output_tokens`). Not from `result.usage` — captured live on `agy` 1.2.7, that
  block is summed over the whole conversation (`num_turns`), so a meter fed from
  it climbs forever. (`docs/agents.md` → *Drive surface*.)
- **Antigravity tool blocks.** A finished `tool` step becomes a structured
  `stream/content/block` — `run_command` a command block, `write_to_file` and
  `replace_file_content` diff blocks, anything else a generic tool block — with
  `agy`'s own parameter names (`CommandLine`, `TargetFile`, `CodeContent`,
  `TargetContent`, `ReplacementContent`). No `thinking` event: the stream-json
  surface carries only a `thinking_tokens` count, never the reasoning text.
- **pi context window from the session.** The adapter reads the model's
  `contextWindow` from pi's `get_state` response, so `usage.contextWindow` is
  right for the session's actual model even when `--list-models` never listed it.

### Changed

- **pi and Antigravity run one resident process per thread** instead of one
  process per turn (contributed in #234 / #235, integrated with the fixes
  below). `pi --mode rpc` and `agy --input-format stream-json --output-format
  stream-json` both read one turn at a time from an open stdin, so the same
  authenticated process, with the session already in memory, answers turn after
  turn — no per-turn cold start (`agy` re-ran its sign-in check every turn:
  2.5 s cold vs 1.0 s warm, measured; pi re-read its session JSONL from disk).
  A process is torn down after 24 hours without a turn
  (`DEFAULT_PI_IDLE_TIMEOUT_MS` / `DEFAULT_ANTIGRAVITY_IDLE_TIMEOUT_MS`, re-armed
  by every completed turn), when a spawn argument changes (cwd, model, effort,
  posture — the new process resumes the same session), on cancel (a kill is the
  cancel for both; pi's `abort` is no longer sent into a process about to die),
  and when the thread is archived or deleted: `thread/archive` and
  `thread/delete` now call `AgentManager.closeThreadSession`, which cancels the
  running turn, drops the queue and asks every adapter to release the thread's
  process (`closeSession`, an optional adapter capability). A later turn spawns
  a new process on the same session id, so a teardown costs one cold start,
  never history. `agy` turns run under `--print-timeout 2h`, a per-turn cap
  (verified not to touch an idle process).
- **`agent/usageStats` — Claude Code reader.** Reports an **expired** access token
  as `authRequired` with "open Claude Code once so it refreshes it" instead of
  letting a 401 read as signed-out (the bridge never refreshes a token itself);
  fills the account's email + organization from `~/.claude.json`
  (`oauthAccount`, no secrets); honors `CLAUDE_CONFIG_DIR`; and on **macOS**,
  where Claude Code keeps its token in the login Keychain rather than on disk,
  says so and points at the desktop app instead of claiming the user is signed
  out. Opening the Keychain from the bridge is deliberately not done — see
  `FOR-DEV.md` → *Handlers*. The reader takes an injectable `platform` for
  tests. Picks up `UsageStatus.accessRequired` from `@uxnan/shared` (not
  emitted by the bridge yet).

### Fixed

- **Antigravity lost its conversation on every turn with `agy` ≥ 1.2.** The
  adapter minted the `--conversation` uuid itself; since 1.2.x `agy` answers an
  unknown id with `warning: conversation "<id>" not found` and a **new**
  conversation, so the second turn no longer knew the first (verified live:
  asked what it had just said, it answered "None"). A thread's first process
  now runs without `--conversation`, the adapter adopts the id `agy` announces
  on `init`, and every later spawn for the thread resumes it.
- **pi lost its session on every turn.** `--mode rpc` emits no `session` event
  (verified on pi 0.85.1; `-p --mode json` does, which is where the id was read
  before the move to RPC), so no id was ever captured and no `--session-id` was
  ever passed.
  The adapter now sends `get_state` right after spawning and reads `sessionId`
  from the response; a recycle passes it as `--session-id`.
- **pi turns end on `agent_settled`, not `agent_end`.** `agent_end` closes one
  agent *run*, and pi retries a run by itself after a retryable provider error
  (`willRetry: true`); on a resident process the bridge's next prompt then
  landed on a busy agent and was refused ("Agent is already processing").
  `agent_settled` is pi's own idle signal and now ends the turn (verified live
  with a 521 from a free OpenRouter model, which pi retried and answered).

## [0.0.24-alpha.20260903] - 20260903
### Changed

- **`typescript` is declared where it is used.** Every bridge script that
  matters (`build`, `typecheck`, `test`, `prepublishOnly`) runs `tsc`, but the
  compiler was only ever reached by hoisting from the monorepo root — so the
  package was not installable and buildable on its own. It now names the
  dependency itself; the resolved version is unchanged (5.9.3 satisfies both
  this floor and the root's).

### Fixed

- **An agent the bridge spawns no longer inherits a desktop terminal's
  identity.** The desktop ADE injects `UXNAN_AGENT_ID` plus its hook server's
  url/token (and the browser / MCP endpoints) into every terminal it opens, and
  environment variables are inherited by the whole process tree — so a
  `uxnan-bridge start` run **inside** one of those terminals handed that identity
  to every agent CLI it spawned, and their hooks reported to the ADE claiming to
  be that terminal: an agent card on a terminal where nobody launched an agent.
  Every spawn now runs with an explicit environment stripped of those keys
  (`agentEnv` in `src/adapters/spawn.ts`). The bridge's **own** approval-hook
  coordinates are unaffected: it sets them per turn, and what it sets wins over
  the scrub — only an inherited value is dropped. Same fix as the desktop's, on
  the other side of the same leak.

## [0.0.23-alpha.20260815] - 20260815
### Fixed — Antigravity's model list is usable again

Picking any Antigravity model on the phone failed the turn with *"invalid model
selection … is not recognized as a known model"*, and the picker listed
`Fetching available models...` as if it were a model — marked **Default**, so it
was what a fresh conversation ran on.

`agy models` changed shape between 1.1.4 and 1.1.13: it now prints a progress
line, then `<id>⟨TAB⟩<label>` rows. The parser still assumed one value per line,
so it took the progress line as a model and sent the **whole line** —
`gemini-3.7-flash-high⟨TAB⟩Gemini 3.7 Flash (High)` — as `--model`. It is now
read as two columns: the id routes (it already carries the reasoning tier, so no
`--effort` is passed) and the label is what the phone shows, which also gives
Antigravity the same two-line rows as every other agent in the model picker.
Bare-id output (older `agy`) is still accepted, and prose never becomes a
phantom model. A conversation whose stored model is the old whole-line value is
repaired on send instead of failing, so no thread needs re-picking.

Verified live against `agy` 1.1.13: `--model gemini-3.5-flash-low` and `--model
"Gemini 3.5 Flash (Low)"` both run; the whole line is rejected.

### Changed — naming a conversation stops spending the working model's quota

Two fixes to the same idea: a six-word title must run on the cheapest model the
agent offers, never the one the user is working with.

- **Antigravity named on the account's frontier model.** The adapter passed no
  `--model` at all, so every title ran on `agy`'s default — while both the spec
  and the desktop app said it named on the cheap flash tier. It now passes
  `gemini-3.6-flash-low`, which is what they always claimed.
- **Codex names on `gpt-5.6-luna` instead of `gpt-5.4-mini`.** Luna is cheaper
  on both halves of the bill ($0.20/$1.20 per 1M tokens against $0.75/$4.50)
  and, measured on a real title, also spent fewer tokens (13.4k vs 18.3k) —
  about 5× cheaper per name. Its reasoning effort is pinned to `low` (`-c
  model_reasoning_effort=low`) because Luna defaults to `medium`, and thinking
  tokens are exactly what would undo the saving on a task this small.

The other five agents were audited in the same pass and were already correct:
Claude Code names on `haiku`, and OpenCode, pi, Grok and Zero route through many
providers, so they run on their own default rather than a pinned id that a
different provider set would reject. The desktop app pins the same ids for its
terminal-tab titles and moves with this change.

### Fixed — a Codex conversation started on the phone now opens in the Codex app

Starting a conversation on Codex from the phone made it **unopenable everywhere
else**: Codex Desktop (and `codex resume`, and an IDE) answered that the
conversation was not available. The bridge kept one `codex app-server` alive for
the whole session, and Codex allows exactly **one writer per thread**, held for
as long as that thread is loaded in a process — so every conversation the phone
had ever touched stayed locked, for days, by a process that was doing nothing.

The app-server is now spawned per turn and **released as soon as no turn is in
flight**, which is what hands the thread back; the next turn re-attaches with
`thread/resume`. Measured against codex-cli 0.147.0: `thread/unsubscribe`
answers `unsubscribed` but keeps the thread loaded and the writer held (it does
**not** hand over), while a second client's `thread/resume` succeeds the moment
the holding process exits. The handover costs ~250ms to respawn plus
~200–750ms to resume (the upper end on a 7k-line rollout), once per turn.

This completes the convergence documented in `architecture/02a` §5.8.8 in both
directions: turns written from Codex Desktop already flowed into the phone, and
the phone's own conversations are now openable there.

### Added
- Turns taken while another Codex client holds the conversation report **who has
  it** ("open in another Codex client… close it there") instead of the raw
  protocol error. If the rollout is gone (deleted from another client), the
  conversation continues in a fresh Codex thread rather than dead-ending.
- `thread/start` sets `threadSource: 'user'`. A person typed the message on
  their phone, so the thread is classified like every other human-started one —
  the app-server otherwise leaves the field unset, which no first-party Codex
  client does.
- **A restarted bridge continues the same Codex thread.** The native session id
  was persisted but never handed back, so after a restart the next turn opened a
  *new* Codex thread while the phone still showed the history (read off the
  rollout) — the agent had lost the context. The `AgentManager` now offers the
  stored id back through the optional `adoptNativeSession` capability, and only
  when it belongs to the same agent.
- **The conversation's name is mirrored onto the Codex thread**
  (`thread/name/set`, right after the bridge names a thread), so it is
  recognizable in Codex Desktop / `codex resume` instead of showing up
  untitled — a thread the bridge starts comes back with `name: null`, because
  every Codex client titles its own. `setNativeTitle` is an optional adapter
  capability, so agents whose CLI keeps no name are unaffected.

### Changed
- **Codex access mode applies mid-conversation.** The thread's
  `(approvalPolicy, sandbox)` now rides on every `thread/resume`, so changing the
  access mode from the phone takes effect on the next turn instead of only on
  threads created afterwards. Verified live: resuming a `never`/`read-only`
  thread as `on-request`/`workspace-write` wrote the new pair into that turn's
  `turn_context`. (Closes the matching `FOR-DEV` item.)

## [0.0.22-alpha.20260813] - 20260813
### Added — the bridge places worktrees itself, where the desktop places them

`git/createWorktree` no longer requires a `path`. Without one it resolves the
location from the new `worktrees` config — by default the managed root
`<home>/uxnan/worktrees/<repo>/<branch>`, the same layout
`uxnandesktop/src-tauri/src/worktreeloc.rs` produces — and advertises
`features.managedWorktrees` on `bridge/status` so a client can ask instead of
guessing from a version string. A client that still sends a path gets exactly
that path, unchanged.

The point is that both apps place worktrees for the **same** repositories. The
phone derived `<parent>/<repo>-<branch>` and the desktop `<parent>/<repo>--<branch>`
with different sanitizing, so one project's checkouts were split across two
schemes depending on which app created them. The layout now exists once per
runtime, driven by one shared table of cases:
`src/git/worktree-location.ts` here, `worktreeloc.rs` there — including the
digest that disambiguates two projects with the same folder name, which both
sides pin to the same value.

What the resolver guarantees: the group is measured from the repository's
**main** worktree (so creating one from inside another does not nest), branch
names are folded into folder names valid on every OS (Windows-invalid
characters, trailing dots and spaces, reserved device names, length capped on a
word boundary), a taken destination takes the next free `-2`/`-3` suffix, and a
second project of the same name gets its own group.

`managed-worktrees.json` — declared since the daemon's first state layout and
never written — now records the worktrees the bridge placed, so a later cleanup
can tell them from checkouts that were already on disk. Only the ones it located
itself are recorded: a client-supplied path is the client's own arrangement.

### Configuration

- **`worktrees`** — `{ location: 'managed' | 'sibling' | 'custom', root?: string }`.
  Default `{ location: 'managed' }`. `sibling` reproduces the pre-managed
  `<repo>--<branch>`; `custom` puts the managed layout under `root`.

## [0.0.21-alpha.20260812] - 2026-08-12

### Fixed — a tool step could be announced after the sentence that followed it

The work log is ordered by the order the phone is told, and a content block was
told last. Its branch notified *after* awaiting the store write, and adapters
emit without awaiting the handler — so only a handler's synchronous prefix runs
in arrival order. A delta arriving during that write overtook the block: the
phone showed "Son 24." before the command whose output that sentence describes.

The block is now announced from the synchronous prefix, with the store write
following it, exactly as the streamed prose above already works. When something
becomes durable is a separate question from when the phone is told about it.

Found by CI rather than by a person: the ordering test had been asserting a
fixed 80 ms snapshot, which hid the reorder as a "missing" block; waiting for
the three notifications instead is what showed the real order.

## [0.0.20-alpha.20260812] - 2026-08-12

### Changed — streamed prose is coalesced before it leaves the bridge

Agents emit text in bursts, not at a steady rate: on a real OpenCode turn, 60%
of deltas arrived within 5 ms of the previous one (911 deltas, gaps p10 1.4 ms /
p50 3.0 ms / p90 27.7 ms). Each one was paying a JSON serialization, an AES-GCM
seal and a WebSocket frame for a handful of characters, and the phone paid the
mirror of that to open them.

Text deltas are now batched over a 25 ms window, or 512 characters, whichever
comes first. `stream/message/delta` carries the accumulated run, so nothing
changes shape on the wire or in the app — there are simply fewer, larger
deltas. Replayed over that recording the policy cut 911 notifications to 244
(3.7x); driven live it carried the same prose at 22.1 characters per
notification instead of 4.1. The window is the worst case a character can wait,
well under the ~100 ms at which a person notices a pause.

**Order is preserved, and that is the part with teeth.** Any non-delta event
flushes the open batch first, so a content block still lands against the text
run it belongs to (`beforeText`) and a turn's completion never overtakes the
prose before it. Adapters emit events without awaiting the handler, so only each
handler's synchronous prefix runs in arrival order — the delta is buffered
there, before its store write. Buffering it after that write let the completion
flush an empty buffer and arrive first, which the suite caught.

Durability is untouched: every delta is still persisted individually as it
arrives. The batching decides how often the phone is told, never when the
conversation becomes durable.

### Changed — one file per conversation, so a streamed reply stops fighting the disk

Replies arrived on the phone in lurches, and the longer your history got the
worse it was. The cause was not the phone: every streamed token mutates a
conversation, and while all of them lived in a single `threads.json` each token
re-read, re-serialized and rewrote the **entire** store.

Measured on a real 8.4 MB one: 36 ms to read and parse, 33 ms to serialize
(blocking the event loop) and 24 ms to write — **93 ms per delta**. Those calls
queue behind the store's mutex, and the notification to the phone is sent only
after the write, so the disk — not the agent — set the pace. Driving the real
OpenCode adapter with the same prompt against that store and against an empty
one: **116 s versus 26 s**, 5.8 deltas/s versus 24.5, with gaps between deltas
of 109 ms (p50) and 573 ms (max) versus 4 ms and 89 ms.

Conversations now live one per file under `~/.uxnan/threads/<threadId>.json`,
and only the conversation that changed is rewritten — a few KB in the median
case instead of the whole history. They are also held in memory between
mutations (this process is their only reader and writer, guaranteed by the
single-instance lock), which removes the re-read entirely.

**No durability guarantee changes:** every mutation still writes its file before
it resolves. Nothing is deferred, so there is no window in which a crash could
lose a reply.

The same measurement after the change: **19.2 s**, 38 deltas/s, gaps of 2.8 ms
(p50) and 161 ms (max) — the real store now performs like an empty one, which
was the whole point. A legacy `threads.json` is split into per-conversation
files on first read and kept as `threads.json.migrated`; verified against a real
store (79 conversations, 116 turns, 249 messages, byte-identical after the move).

### Fixed — a whole exchange stored twice after reading the agent's own log

A conversation came back doubled on the phone — the prompt **and** the reply,
identical copies that survived reopening it. The duplicate carried a second turn
id: the agent's own session id. `turn/list` reconciles the agent-owned
transcript on every idle read, and that turn was failing to match the bridge's
own record of the same exchange, so it was imported beside it.

The match compared the two turns message by message. They never line up: the
bridge accumulates **one** assistant message per turn, while these logs split
the same reply across several — one per tool step, most of them carrying no
prose at all (OpenCode writes a text-less message per tool call, Claude Code
likewise; Zero keeps the final answer without the preamble it streamed). So
every turn in which the agent used a tool mismatched and was imported a second
time. Turns that used no tool matched fine, which is why a short "hola" never
duplicated and a real question always did.

A turn is now identified by its content: prompt and reply, each concatenated
across however many messages carry it, compared ignoring whitespace — and, for a
log holding a different rendition of the same reply, by the same prompt plus one
reply containing the other plus a native start inside that turn's own run
window, all three required so a turn genuinely written elsewhere still imports.

Stores that already hold such a pair converge on the next idle read: the
imported copy is dropped once its bridge-created twin is recognized. Verified
against a real store — 12 duplicated turns removed across OpenCode, Claude Code
and Zero threads, with every bridge-created turn left intact.

## [0.0.19-alpha.20260810] - 2026-08-10

### Added — `git/worktrees`

Answers which directories are worktrees of the repository at `cwd`, parsed from
`git worktree list --porcelain`. Read-only, so it is not recorded as a git
action in the profile tally.

Outside a repository it returns an empty list rather than throwing: the caller
asks once per configured root, and a root that is not a repository is an
ordinary case, not an error.

The parser is exported and pure (`parseWorktreePorcelain`) so its shapes are
pinned as text — detached heads, locked worktrees, bare repos and branch names
containing a slash are all tedious to stage on disk and easy to get subtly
wrong. `isMain` is **positional**: git marks nothing, it simply prints the main
worktree first. Ten tests, one of which runs real `git` to prove the text being
parsed is the text git prints.

The bridge now exposes **70 JSON-RPC methods**.

### Removed

- Removed the standalone Gemini CLI adapter, resolver, hook reporter, session
  reader, usage reader, command parser and descriptor. Persisted daemon config
  drops only the retired `gemini-cli` id while preserving every active agent,
  including Antigravity and its Gemini-family models.

## [0.0.18-alpha.20260805] - 2026-08-05

### Fixed — Grok's token usage actually reaches the phone this time

0.0.17 claimed to fix Grok and did not: it accepted `_x.ai/session/update`,
while the update that carries the usage arrives on **`_x.ai/session_notification`**.
Captured off the live wire *while the adapter drove a real turn*, then verified
end to end through the adapter itself — `turn_completed` now emits
`{tokens: 24381, contextWindow: 500000}`.

### Fixed — Zero no longer claims a context meter it can never fill

0.0.17 flipped `reportsContextUsage` to true after reading a `provider_usage`
event out of Zero's session store. That event is real — and it is written only
for a session driven by `zero exec`. Verified by running the adapter and reading
the store it wrote: an **ACP-driven** session holds `message` events and nothing
else, so the meter showed and stayed at zero, which is worse than hiding it.

The capability is honest again and the reader is deleted rather than left
unwired.

### Added — a per-agent drive-surface table

Both bugs above are the same mistake: validating against a surface the bridge
does not drive. `docs/agents.md` now records, per agent, **which** headless
surface is driven, its transport/framing, and whether usage is reported on it —
with the two cases where the CLI reports usage *somewhere else* called out
explicitly. It also states plainly that every model list is discovered live
except **Claude Code's**, which is the one curated, hand-maintained list.


## [0.0.17-alpha.20260805] - 2026-08-05

### Fixed — Codex's context meter works: usage is not on `turn/completed`

Codex had usage-parsing code all along, and it read a field that does not
exist. Probed against a **live `codex app-server`** (the surface the adapter
actually drives), a completed turn carries only
`{ id, items, itemsView, status, error, startedAt, completedAt, durationMs }` —
no `tokenUsage`. Usage arrives on its own notification:

```
thread/tokenUsage/updated { threadId, turnId, tokenUsage: {
  total: { totalTokens, inputTokens, cachedInputTokens, outputTokens,
           reasoningOutputTokens }, last: {…}, modelContextWindow } }
```

The adapter now listens for it and carries the numbers to the turn's
completion. `total` is used, not `last`: the meter shows the **thread's**
cumulative context, not the newest turn's slice. `modelContextWindow` rides on
the same notification, so the window no longer depends on a `models_cache.json`
lookup that could miss the model — that stays only as a fallback.

The old parser read the **rollout file's** snake_case shape
(`input_tokens`, …), which the app-server never sends; it now reads the real
one, and the test that asserted the old shape is rewritten rather than deleted.

### Fixed — Zero reports its token usage, from its own session store

Zero's ACP stream genuinely carries no usage — but Zero records one itself,
appending a `provider_usage` event per turn to
`<XDG_DATA_HOME|~/.local/share>/zero/sessions/<sessionId>/events.jsonl`.
Captured from a real run against a live Zero: `{ promptTokens,
completionTokens, totalTokens, cachedInputTokens, reasoningTokens }`.

The adapter now reads the **last** such event when a turn completes (an earlier
one under-reports a context that has grown) and uses `totalTokens`, falling back
to prompt + completion. `cachedInputTokens` is a subset of `promptTokens` and is
never added, or the meter would read high. The context window comes from Zero's
model registry, which already carries it.

Best-effort by contract: an unreadable or absent store means the turn completes
without usage, never that it fails.

### Fixed — Grok reports its token usage, so context and stats work for it

Grok was the only wired agent reporting no usage at all, which left the phone
with no context indicator and no consumption stats for it. Two causes, both
found by running the real CLI against a local sink and reading its own ACP
transcript:

- **Its stream arrives on two methods.** The adapter accepted only
  `session/update`, but Grok emits `turn_completed` — the update that carries
  the usage block — on **`_x.ai/session/update`**. Every usage report was
  dropped before it was ever parsed.
- **The capability said it had none.** `reportsContextUsage` was `false` with a
  `FOR-DEV` noting it was unverified because the account was balance-blocked.
  It reports a full block: `{ inputTokens, outputTokens, totalTokens,
  cachedReadTokens, reasoningTokens }`.

`totalTokens` is used as the turn's size, falling back to input + output.
`cachedReadTokens` is a subset of `inputTokens` (as in Codex's
`cached_input_tokens`) and is not added, or it would double-count. The context
window comes from the model cache, which already carries Grok's own
`totalContextTokens` from the ACP handshake.


## [0.0.16-alpha.20260804] - 2026-08-04

### Added — the bridge names a conversation instead of reusing its first words

A thread was named after the first ~72 characters of its opening message, so
two conversations that start with the same phrase are indistinguishable in the
list. **No agent CLI can help here**: every one of them leaves titling to its
own client, and the headless protocols uxnan drives expose no title — a thread
uxnan creates comes back from `codex thread/list` with `name: null`, a fresh
OpenCode session stays `"New session - <timestamp>"`, and Claude's session name
is derived from the folder, not the content. uxnan is the client, so it names
its own conversations, exactly as their desktop clients do.

- Two stages, so a thread is never nameless and never stuck with a weak name:
  the opening message still titles it instantly (`provisionalTitle`), and once
  the first turn has an answer to summarize the agent writes a real one.
- `IAgentAdapter.generateTitle` is a **side errand, not a turn** — a fresh
  one-shot with **no session id**, so nothing enters the thread's history, no
  streaming event fires and the agent's context is untouched. It runs on the
  agent's *cheapest* model (Claude: `haiku`), never the conversation's own.
- Entirely best-effort and bounded (30s): no credit, a missing CLI or a timeout
  leaves the provisional title in place and never disturbs the thread.
- `ThreadStore.applyGeneratedTitle` refuses to overwrite a `user` title, so a
  rename made while the turn was running always wins over the generated name.
  `stream/thread/renamed` then converges every connected client.
- `thread/rename` gained `source`; absent still means the user renamed it.

Verified against the real cheap model through the adapter: two conversations
opening with the **identical** phrase ("Hola, quiero que me ayudes con una cosa
del proyecto") were named *"Corregir expiración JWT en login"* and *"Despliegue
automático a Cloudflare Pages"* — the exact collision this replaces — each in
the user's own language, in ~5-7s.
- **Every active agent names conversations**, each through its own CLI's
  one-shot form, and each chosen so the errand leaves no trace in the
  conversation it names:
  - **Claude Code** — `-p` with no `--resume`, on `haiku`.
  - **Codex** — `codex exec --ephemeral -s read-only --skip-git-repo-check
    -o <file>` on `gpt-5.4-mini`. Three flags carry the guarantee: `--ephemeral`
    persists no session, `read-only` denies the sandbox any write, and `-o`
    yields the final message **alone** (stdout carries a banner, hook lines and
    a token count, so parsing it would be guesswork).
  - **pi** — `pi -p --no-session`. **OpenCode** — `opencode run` with no
    `--session`/`--continue`. **Antigravity** — `agy -p` with no
    `--conversation`. **Grok** — `grok -p`. **Zero** — `zero exec`.
- Model ids were **verified against each account's real list**, not assumed: a
  wrong id is not cosmetic, the CLI rejects the run. OpenCode, pi and Grok route
  through many providers and so have no fixed cheap tier — they title on their
  own default (tracked in `FOR-DEV.md`).

Tests: 7 new (`test/agents/thread-title.test.ts`) covering the provisional
title, the prompt, and reducing a CLI's decorated output to a bare title.
### Added — a queued follow-up can reach the agent without waiting for the turn

A message sent while an agent worked has always waited for the whole turn to
end. The CLIs do not work that way: they take what you type at the next tool
boundary, inside the running turn, which is what makes it possible to correct
an agent's course without stopping it. The bridge now does the same wherever
the agent's CLI actually allows it.

- `AgentManager` hands a just-queued turn to the running one through the new
  optional `IAgentAdapter.steerTurn`, then marks it `delivered` (linked to the
  turn it joined) and emits `stream/turn/delivered`. `turn/send` answers
  `{ delivered: true }` instead of `{ queued: true }`.
- The hand-off is deliberately narrow, so a thread's order can never be
  rearranged: only when the adapter advertises `steering`, a turn is really in
  flight, the queue is **empty** (anything already waiting was sent first) and
  **not paused** (the queue pauses precisely because the user stopped the agent
  or it broke — pushing more at it then is the one outcome nobody wants).
- Every refusal falls back to the queue that shipped before: a `false` return, a
  thrown transport error, or a turn that ended mid-hand-off all leave the
  message `queued`, so it costs a wait and nothing else.
- `ThreadStore.deliverQueuedTurn` persists the new terminal status. A delivered
  turn is not `cancelled` — the message *did* reach the agent — so `queue/clear`
  leaves it alone and the drain path never replays it as a turn of its own.
- Turn text resolution (a `/command` expansion, an image attachment
  materialized into the workspace) is now shared by both paths, so a steered
  message behaves identically to one that waited. The attachment temp dir is
  keyed to the **running** turn, which is the one whose completion sweeps it.
- `bridge/status` advertises `features.midTurnDelivery`, so a client asks rather
  than inferring it from a version.

Tests: 9 new (`test/agents/agent-midturn-delivery.test.ts`) covering the
hand-off, the no-replay guarantee, a non-steering agent's unchanged behaviour,
a decline, a throw, queue ordering, a paused queue, an idle thread and
`queue/clear`.

### Changed — Claude Code takes its prompt on stdin, and follow-ups mid-turn

- The Claude adapter now runs `claude -p --input-format stream-json …` and
  writes the prompt as a stream-json user message instead of passing it as an
  argv element. That open pipe is the input channel `steerTurn` writes into, so
  a follow-up reaches the agent at its next tool boundary rather than waiting
  for the whole turn. The spawn is still `shell:false`, so the prompt is no
  closer to a shell than before, and `--resume` continuity is unchanged
  (verified: turn 2 of a probe recalled a number given in turn 1, same session
  id, deltas still streaming).
- **The pipe must be closed for the turn to end.** In this mode the CLI waits
  for another message after emitting `result` instead of exiting, so the
  adapter closes stdin at every terminal path — completion, error, and the
  background-task case, where the turn is held open for work the model left
  running and the pipe now closes once the last task resolves.
- A follow-up is refused (not written) once the turn has produced its result:
  the CLI would read a late write as a NEW turn and stream a second reply into
  a turn the bridge already closed.
- `SpawnedProcess` gained an optional `stdin` and `SpawnExtra` a `stdin:'pipe'`
  opt-in. The default stays `'ignore'` — the one-shot CLIs hang on an open pipe.

Verified end-to-end against the real `claude` 2.1.220 driving the built
adapter: a message steered 7s into a five-`sleep` turn was taken after the
first tool returned, the remaining sleeps were abandoned, and the run produced
one `turn_started` and one `turn_completed`, every event on the original turn.
Tests: 5 new in `test/adapters/claude-adapter.test.ts`.

### Added — OpenCode takes a follow-up into the turn it is already running

- `OpenCodeAdapter.steerTurn` sends another `prompt_async` on the SAME session
  while the server is busy. No second `ActiveRun` is created on purpose: events
  route by session, so the extra assistant message the server opens for the
  answer already folds into the running turn — registering a second run would
  instead retire the first as stale and split the reply in two.
- The running turn's model and variant stay in force; a message *inside* a turn
  must not switch models mid-answer.
- If the turn goes idle while the prompt round-trip is in flight, it still
  counts as **delivered**: the server accepted the message, so it is at the
  agent. Answering "not taken" would make the bridge queue it and send the same
  text a second time, and an instruction acted on twice is worse than a reply
  the bridge could not attribute.

Verified end-to-end against the real `opencode` 1.18.11 driving the built
adapter: a message steered 6s into a five-`sleep` turn was taken after the
first tool returned, the remaining sleeps were abandoned, and the run produced
one `turn_started` and one `turn_completed`, every event on the original turn.
Tests: 5 new in `test/adapters/opencode-adapter.test.ts`.

### Added — Codex steers a running turn through the app-server's `turn/steer`

- `CodexAdapter.steerTurn` calls `turn/steer { threadId, expectedTurnId, input }`
  — the app-server's own mid-turn follow-up, the protocol equivalent of
  pressing Enter (rather than Tab) on a message in the Codex TUI.
- `expectedTurnId` is a precondition the app-server enforces: it rejects the
  request when that turn is no longer active, so the race we would otherwise
  have to guess at is decided by the server. A rejection is reported as "not
  taken", never as an error, and the message stays queued.

**Not yet verified against a live Codex turn.** Implemented and unit-tested
against the published protocol schema (`codex app-server generate-json-schema`,
codex-cli 0.146.0), but the account's weekly limit was exhausted (0 credits)
when this landed, so no real turn could be steered. Tracked in
`bridge/FOR-DEV.md`; run the probe once credits return.
Tests: 4 new in `test/adapters/codex-adapter.test.ts`.

### Changed — pi runs in `--mode rpc`, and takes follow-ups mid-turn

- The pi adapter now spawns `pi --mode rpc` instead of `pi -p --mode json`, and
  sends the prompt as an RPC command on stdin rather than as an argv element.
  Print mode reads **all** of stdin as the initial prompt, so it has no input
  channel while it works; RPC mode has a first-class `steer` command, drained by
  pi's agent loop at its next boundary. Both modes emit the identical
  `AgentSessionEvent` JSON lines, so the whole event-parsing path is unchanged.
- As with Claude, **the pipe must be closed for the turn to end**: in RPC mode pi
  waits for the next command and only exits when stdin ends.
- `parsePiLine` now understands RPC command acknowledgements. A *failed*
  `prompt` response ends the turn with its error (the agent never started, so
  nothing else is coming); a failed `steer` deliberately does **not** — the
  follow-up did not land, but the turn is fine, and the manager already treats
  a refusal as "leave it queued".

Verified end-to-end against the real `pi` 0.81.1 driving the built adapter: a
message steered 7s into a five-`sleep` turn was taken after the first tool
returned, the remaining sleeps were abandoned, and the run produced one
`turn_started` and one `turn_completed`, every event on the original turn.
Tests: 5 new in `test/adapters/pi-adapter.test.ts`. Bridge suite
**625 passing**.

## [0.0.15-alpha.20260803] - 2026-08-03

### Fixed — the published package pins the matching `@uxnan/shared`

`0.0.14-alpha.20260803` was published pinning `@uxnan/shared@0.0.11-alpha.20260729`:
its release workflow reads the `latest` dist-tag at build time, and both tags were
pushed together, so it resolved shared **before** `0.0.12-alpha.20260803` was on npm.
That shared build knows 68 methods, so an install of `0.0.14` would have answered
`workspace/resolveFileLink` — the file-link resolution this cycle adds — with
"method not found", since `HandlerRouter` validates every request against
`isKnownMethod` from the shared registry.

No bridge source changed between `0.0.14` and `0.0.15`; this release only carries
the correct `@uxnan/shared@0.0.12-alpha.20260803` pin. Push a `shared-v*` tag and
let it publish **before** pushing `bridge-v*`.

## [0.0.14-alpha.20260803] - 2026-08-03

### Fixed — a turn no longer ends while the agent is still working

An agent that says *"I left that running, I'll report back"* was being reported
to the phone as finished. Verified against the real `claude` CLI, timed: it
emits its end-of-turn `result` and **keeps running**, and when the background
work finishes in time it **wakes the model** and produces a second, complete
turn on the same process. The bridge was ending the turn at the first `result`.

- **Background tasks are now tracked, so a `result` with live work does not end
  the turn.** `system` stream lines are no longer all parsed as `init`: a
  `task_started` / `task_notification` pair is recognized, and while a task is
  live the completion is held until the CLI produces its follow-up turn or
  exits. One `turn_completed` per turn, carrying **both** replies — the CLI's
  `result` only ever holds the latest turn's text, so the first reply survived
  only in the accumulated narration.
- **Work the CLI killed is reported instead of passing as a clean success.**
  The CLI gives background work only a few seconds' grace after the turn ends
  and then kills it (`status:"stopped"`) — measured at ~4–6 s, with the work
  genuinely lost. The turn now carries a warning block saying the agent left
  work running and it was interrupted, rather than the phone showing a clean
  finish over lost work. A task still open when the process exits counts the
  same way.
- **A turn that has ended stays ended** (`ThreadStore`). `appendDelta`,
  `appendThinking`, `appendBlock` and `completeTurn` now ignore a turn in a
  terminal status instead of mutating it: a second completion could previously
  **overwrite the reply the user had already read**, and late output landed on a
  closed turn. This guard is adapter-agnostic on purpose — every adapter except
  Antigravity ends its turn on a protocol event while its CLI keeps running, so
  late output is reachable for all of them.
- **The message queue is not drained twice** (`AgentManager`). A duplicate
  terminal event would have started the next queued turn against a CLI that was
  still running — the exact serialization the queue exists to enforce.

New `warningBlock` content block (`kind:'warning'`, the `SystemContent` shape the
phone already renders); no wire contract changed, so no client update is needed.

### Added — safe cross-worktree file-link resolution

- Added `workspace/resolveFileLink { cwd, href }`, which canonicalizes a local
  path cited by an agent and returns the `cwd + relative path` pair consumed by
  Mobile's existing file viewer.
- Relative links resolve from the conversation cwd. Absolute paths, `file:`
  URLs and `..` references may target another worktree; the target's Git root
  becomes the viewer root, with a narrow containing-directory fallback for
  non-Git files.
- The resolver requires an existing regular file and rejects remote schemes,
  `.git` internals and sensitive path segments. Percent-encoded paths,
  fragments and common `:line[:column]` citations are normalized.
- `path-guard` now rejects a sensitive name in **any** segment below a
  workspace root, not just the file's own name, so a read can no longer reach
  into a `.env/` directory. Segments above the root are left alone: the user
  chose that root, and judging its ancestors would deny every read of a project
  that merely lives under a matching folder name.

### Added — native-session turns converge back into Uxnan

- `turn/list` now reconciles the agent-owned transcript on every idle read,
  even when the bridge already has stored turns. Completed prompts and answers
  written from Codex Desktop/CLI, OpenCode Desktop, Claude Code, pi, Zero or
  Grok therefore join the same Uxnan thread without duplicating bridge-owned
  turns or replacing their richer segments, queue state or usage.
- Codex, Claude and pi use their persisted JSONL transcripts. OpenCode reads
  the official `opencode serve` session-message endpoint (with its legacy JSON
  store as a compatibility fallback). Zero reads `events.jsonl`; Grok rebuilds
  only ACP turns closed by `turn_completed` from `updates.jsonl`.
- Native-only turns receive deterministic ids and are refreshed additively on
  later reads. Missing native history never deletes bridge history, and a
  native transcript is not consulted while that bridge thread has a live turn.
- Antigravity remains explicitly unsupported for cross-client history: its
  conversation database stores opaque payloads and `agy` exposes no reliable
  history/export command, so the bridge does not guess.

### Fixed — terminal events can no longer erase earlier agent responses

- Codex now accumulates every `agentMessage` item instead of replacing the turn
  with the last item at `turn/completed`. Its native `commentary` and
  `final_answer` phases are persisted as response boundaries.
- Claude Code and Pi now reconcile each native assistant-message envelope
  independently, including envelopes that did not stream deltas, and persist
  their boundaries. Agents whose protocols expose one accumulated response
  continue unchanged.
- `ThreadStore.completeTurn` is lossless for every adapter: a terminal text may
  extend or repeat streamed prose, but a divergent last-message payload is
  appended as another response and never deletes text already shown to a user.

### Added — durable context-compaction events

- Codex `item/completed { type:'contextCompaction' }`, Claude Code
  `system/compact_boundary`, OpenCode `session.compacted`, and pi's successful
  `compaction_end` now become structured `compaction` content blocks. They use
  the normal persisted block/segment path, so the marker survives reconnects
  and `turn/list` reconciliation in the same position seen live.
- Pi and Claude preserve their reported reason/token metadata. Codex and
  OpenCode report a marker with `reason:'unknown'` because their event does not
  carry a trustworthy cause. Zero/Grok's ACP updates and Antigravity's text-only
  one-shot output expose no compaction event, so the bridge deliberately emits
  nothing for them.
- The four truthful integrations advertise `reportsCompaction:true`.

### Changed — Gemini CLI is now non-runnable legacy

- `agent/list` retains Gemini only as `deprecated:true, available:false` for
  legacy inspection. `AgentManager` rejects new turns and returns no models or
  commands for deprecated adapters. Antigravity remains the supported Google
  agent.

### Changed — reliable PDF delivery for the mobile workspace viewer

- `workspace/readFile` now identifies `.pdf` files by extension and returns
  their original bytes as base64. Previously, a PDF whose first 8,000 bytes had
  no NUL could be decoded as UTF-8 and corrupted before it reached the phone.
- PDF reads have a separate, bounded 20 MiB ceiling; the existing 5 MiB text
  and 10 MiB image limits are unchanged. The workspace path guard and
  sensitive-file exclusions still run before every read.
- Added a bridge regression proving that a text-looking PDF prefix round-trips
  byte-for-byte.

## [0.0.13-alpha.20260729] - 2026-07-29

### Added — a per-thread message queue (and the serialization hole it closes)

The agent CLIs let you type a follow-up while they work and hold it for the
current turn. The bridge now does the same for the phone — and doing so fixes a
real hole: **`AgentManager.sendTurn` never checked whether a turn was already in
flight.** It overwrote `#activeTurnByThread` and started the second turn on top
of the first. OpenCode's adapter retired the earlier run (leaving it hanging on
the phone forever); Claude Code, Gemini, pi and Antigravity run one-shot per
turn, so it meant two CLI processes on the same `--resume` session. Only the UI
refusing to send a second message kept it from happening.

- **Queue instead of clobber.** A `turn/send` that arrives with a turn in flight
  — or with a non-empty queue, even a paused one, since jumping ahead of
  messages sent earlier would run them out of order — is persisted as a turn
  with the new `queued` status and parked. It drains automatically on
  `turn_completed`, taking the identical command/attachment/adapter path a
  normal turn takes.
- **Run options are frozen at queue time** (model, effort, access mode,
  attachments): a follow-up runs the way it looked when it was written, not the
  way the thread is configured minutes later.
- **The queue holds after a stop or a failure** (`turnAborted` / `turnError`)
  rather than firing the follow-ups at an agent the user just stopped or that
  just broke. `queue/resume` and `queue/clear` are the two ways out.
- **`turn/cancel` on a queued turn** never reaches an adapter: the turn leaves
  the queue and is marked `cancelled` — kept in the thread, not deleted, so the
  user's message stays visible with its mark. `cancelled` is deliberately
  distinct from `aborted` (never ran vs. interrupted mid-flight).
- **Capped at 10** queued turns per thread; `queue: false` opts out of queueing
  and gets `AgentBusy` (`-32009`) instead.
- **`turn/list`** now reports `queuedTurnIds` / `queuePaused` /
  `queuePausedReason` alongside `activeTurnId`, and every change broadcasts
  `stream/queue/updated` (whole state, not a delta) plus
  `stream/turn/cancelled`.
- **Startup cleanup.** The queue is live state and does not survive a restart
  (neither does the turn it was waiting behind), so
  `ThreadStore.cancelOrphanedQueuedTurns()` closes out any turn left `queued` on
  disk as `cancelled` instead of stranding it.
- `ThreadStore` gains `queueTurn` / `beginQueuedTurn` / `cancelQueuedTurn` /
  `queuedTurnIds`, and `#setTurnStatus` only stamps `completedAt` for a terminal
  status (promoting `queued` → `streaming` is a turn starting, not ending).
- **`bridge/status` now advertises `features.messageQueue`**, so a client can
  ask whether this bridge can queue instead of comparing version strings. A
  client that guesses wrong makes an older bridge start a second concurrent turn
  and kill the running one — which is exactly what a pre-queue bridge did when a
  newer app offered the action.
- 14 new tests (560 total). Spec: `architecture/02a` §5.8.13, `02b` §1.2–1.4.

### Fixed — an attachment on a `cwd`-less turn was written where no agent could read it

- `materializeAttachments` fell back to the **OS temp dir** (with an absolute
  reference) whenever `turn/send` carried no `cwd`. Every agent is confined to
  its workspace, so the file was simply unreachable — verified against the real
  CLI: Claude answers *"the read was blocked by a permission prompt"* for the
  very same image under the temp dir, while it describes it correctly from a
  workspace-relative path.
- The fallback is now the **adapter's own working directory**, which is where
  the CLI actually runs. A new optional `IAgentAdapter.defaultCwd()`
  (implemented by all eight adapters) reports it, so the reference stays
  workspace-relative and inside the sandbox. The temp dir remains a last resort
  for an adapter that reports none.

### Fixed — Zero receives an attachment as a real image, not a path it can't read

- Zero's `read_file` tool is line-oriented **text**, so the bridge's file-path
  delivery had it read a PNG as garbage — while its ACP advertises
  `promptCapabilities.image` and decodes an inline `{ type: "image", mimeType,
  data }` block straight into the model's image input.
- The Zero adapter now sends attachments **natively** as inline ACP image
  blocks. New optional `IAgentAdapter.handlesAttachments()` lets an adapter say
  it delivers attachments itself, and the bridge then writes no file and appends
  no path note for it (pointing a text reader at a binary is worse than saying
  nothing). Every other adapter keeps the CLI-agnostic file path.
- Covered by unit tests (the emitted prompt blocks, an image-only turn, and the
  manager skipping materialization); **not yet exercised end to end** — the
  local Zero account is credit-blocked.

### Fixed — Antigravity and Grok now accept image attachments

- Both declared `capabilities.images: false`, so the phone hid the "+" attach
  action for them entirely. Verified against the real CLIs with a four-quadrant
  probe image, which **both described correctly**: `agy` opens a workspace file
  with its own tools (its models are the multimodal Gemini family), and Grok
  does the same — its ACP `promptCapabilities.image: false` only rules out an
  *inline* image block on `session/prompt`, which is not how the bridge delivers
  an attachment. Both are now `images: true`.
- Whether the *model* sees pixels or reasons about the bytes with tools is the
  model's business (a non-multimodal OpenCode model still answers — it inspects
  the file), now documented per agent in `docs/agents.md` → *Image attachments*,
  alongside the delivery rules (spec: `architecture/02a` §5.8.12).

## [0.0.12-alpha.20260724] - 2026-07-24

### Added — Claude Opus 5 in the built-in Claude Code model list

- `DEFAULT_DAEMON_CONFIG` now seeds `claude-opus-5` ("Opus 5") among the pinned
  concrete Claude Code versions, right after Fable 5. Claude Code has no
  enumerate command, so this curated seed is the only way a concrete version
  reaches the phone's model picker (the `opus`/`sonnet`/`haiku` aliases stay the
  moving "latest" entries). Because the seed is a live baseline unioned in at
  load time, existing `~/.uxnan/daemon-config.json` installs pick it up with no
  edit. `claudeContextWindow` already reports 1M tokens for any `opus` id, so the
  phone's context-usage indicator shows a percentage for it out of the box.
- `claude-opus-4-6`, `claude-opus-4-5` and `claude-sonnet-4-5` are seeded too:
  every concrete model the installed `claude` CLI still accepts and that the
  account can reasonably pick, ten in total. Invitation-only models
  (`claude-mythos-*`), date-suffixed snapshots and routing variants
  (`…[1m]`, `…-fast`) are deliberately excluded, and a test now enforces that.
  The bridge list and the desktop app's hand-kept twin
  (`uxnandesktop/src-tauri/src/agentcli.rs` `CLAUDE_MODELS`) hold exactly the
  same ten models in the same order.

### Added — the `fable` "latest" alias was missing from the picker

- `CLAUDE_MODEL_ALIASES` now advertises **`fable`** alongside `opus`/`sonnet`/
  `haiku`, shown as `Fable (latest)`. `claude --help` (2.1.x) documents `fable`
  as a valid `--model` alias, so the phone was missing the only auto-updating
  entry for the top tier — Fable was selectable solely as a pinned version.
  Aliases are ordered most capable first and are still flagged `isLatestAlias`,
  so the phone's "show latest models" toggle hides all four together.

### Changed — the curated Claude model list is documented as a two-place edit

- `docs/agents.md` gains a *"Maintaining the built-in list — it has a twin in the
  desktop app"* section: a table naming both hand-kept lists and what each one
  feeds, the id rules (canonical ids only — no date suffixes, no `…[1m]`/`…-fast`
  routing variants, no bare aliases), and a note that a model in an existing tier
  needs no `claudeContextWindow` edit. The seed's own comment in
  `src/daemon-config.ts` now points at the desktop twin as well.

## [0.0.11-alpha.20260721] - 2026-07-21

### Fixed — LAN discovery now works on multi-homed Windows hosts

- The dependency-free mDNS advertiser now joins `224.0.0.251:5353` explicitly
  on every eligible advertised IPv4 and sends each announcement/response once
  through every successfully joined interface. Previously it called
  `addMembership()` without an interface and never set the outbound multicast
  interface, so Windows could choose a lower-metric disconnected Ethernet,
  Tailscale, Hyper-V or WSL route instead of the Wi-Fi shared with the phone.
  Direct TCP pairing still worked while Android sent `_uxnan._tcp.local`
  queries forever with no answer.
- Startup logs now name the IPv4 interfaces used for mDNS and report individual
  membership/send failures, making UDP 5353 routing/firewall faults observable
  without logging any pairing secret. The fallback remains QR or a typed host.
- Security is unchanged: mDNS advertises only untrusted discovery hints
  (display name, bridge id, address and port), never the pairing code. Choosing
  a result only fills one host field; the user must still enter the code, that
  code is sent only to the chosen host, and trust is created only after the
  operator-gated E2EE bootstrap.

### Changed — profile activity is retained in a complete durable ledger

- `~/.uxnan/metrics.json` is now a version-2 global ledger for conversations,
  turn message/day buckets, reported tokens, connection sessions and mutating
  Git actions. Thread creation/turn usage is projected incrementally and an
  idempotent startup/read/export backfill migrates existing `threads.json` data.
- Deleting a thread no longer subtracts its conversations, messages or tokens
  from `metrics/get`. The mutable conversation store and historical activity
  ledger now have intentionally different retention semantics.
- `metrics/export` and `metrics/import` now seal and merge the complete ledger,
  so a same-PC restore recovers conversations, messages and token activity as
  well as sessions and Git work. Legacy version-1 backups remain importable.
- Ledger writes remain atomic and now retain five rotating local generations
  (`metrics.json.bak1` … `.bak5`); reads automatically recover from the newest
  available generation if the primary file is missing or malformed.

## [0.0.10-alpha.20260721] - 2026-07-21

### Changed — `start` always re-checks for a new bridge version
- `uxnan-bridge start` now bypasses the 24h update-check cache (`ttlMs: 0`).
  Reported after 0.0.9 shipped: a bridge that had checked while 0.0.8 was newest
  stayed silent for up to a day, so the operator never learned an update existed
  and kept pairing a version-incompatible pair. Short-lived commands
  (`status`/`qr`/`code`) keep using the cache so they stay fast.

### Added — `/pair/resolve` now logs its outcome
- The manual-pairing endpoint logs accepted / rejected / rate-limited per client
  IP (**never the code — it is a shared secret**). Without it, a request that
  never arrived and a request that was rejected looked identical in the bridge
  log, which is exactly how a Tailscale connect-timeout was misdiagnosed as a
  bad pairing code.

### Fixed — a refused atomic write could hang a turn forever (Windows)
- **`DaemonState.writeJson` now retries the `rename`.** Renaming over an existing
  file is intermittently refused on Windows with `EPERM` (also `EBUSY`/`EACCES`)
  when anything holds a momentary handle on the target — antivirus, the Search
  indexer, a backup agent. POSIX `rename` has no such window, which is why this
  only ever bit on Windows. The write itself was fine; only the swap was refused.
  A short capped backoff (5/15/40/100/250 ms, ~410 ms worst case) turns the
  spurious failure into a successful write; a non-transient error (e.g. `ENOSPC`)
  still surfaces immediately, and the temp sibling is cleaned up either way.
- **Why it mattered beyond a flaky test.** `ThreadStore` persists every streamed
  turn through `writeJson`, and `AgentManager` swallows event-handling errors, so
  a single refused rename on the `turn_completed` write left the turn stuck at
  `streaming` **forever** — the phone sat on "responding…" until the app was
  killed. It is also the long-standing "Windows CI flake": the bridge suite would
  burn its full 120 s `waitFor` budget on a different test each run, and it
  reddened `main` and a release run during the 0.0.9 cycle. Reproduced locally,
  root-caused from the actual `EPERM` stack, and the previously-hanging file now
  passes 3/3 consecutive runs (full suite 535/535).
- **Defense in depth:** if a terminal event (`turn_completed`/`turn_error`/
  `turn_aborted`) still throws, `AgentManager` now fails the turn and notifies the
  phone instead of leaving it `streaming` — a visible error beats a silent hang.
- `renameWithRetry` is exported with an injectable rename so the retry policy is
  unit-tested without provoking a real `EPERM`.

## [0.0.9-alpha.20260720] - 2026-07-20

### Security
- **Authenticate the E2EE envelope's `sessionId`/`seq`/direction as AES-GCM AAD**, closing a gap where replay protection relied entirely on the unauthenticated `seq` field: a malicious relay or on-path attacker could bump a captured envelope's `seq` to re-trigger a non-idempotent handler, wedge the channel with an out-of-range `seq`, or reflect a bridge→phone envelope back as if it were inbound phone traffic (the same session key is used both directions with no prior direction binding). `bridge/src/transport/crypto.ts`'s `aesGcmEncrypt`/`aesGcmDecrypt` now accept an optional `aad` (mirroring the existing `metrics-seal.ts` pattern); `bridge/src/transport/secure-channel.ts` adds `buildEnvelopeAad(sessionId, seq, direction)` and binds it on every seal/decrypt, so tampering `seq` or reflecting a message from the other direction now fails the GCM tag instead of silently passing the old unauthenticated `seq <= lastInboundSeq` check. Nonce generation and HKDF session-key derivation are unchanged. Ships together with the matching `uxnanmobile` change (see its CHANGELOG) — envelopes are not wire-compatible across the version gap.
- **Enforce `SECURE_PROTOCOL_VERSION` in the handshake (now `2`).** Both sides
  already exchanged `protocolVersion` in `clientHello`/`serverHello` but neither
  validated it, so the AAD change above would have failed as a **silent hang**:
  the handshake is untouched, so pairing/reconnect completes and both ends report
  "connected", after which the bridge drops every phone request in
  `session-handler.ts`'s bare `catch { continue; }` and the phone's RPC
  correlator never resolves — every action just times out with nothing to
  diagnose. `server-handshake.ts` now rejects a `clientHello` whose
  `protocolVersion` differs, before any key derivation or trust mutation, with a
  message naming both versions. Covered by a new test asserting the rejection
  *and* that nothing was trusted on the way.
- **Gate the LAN `qr_bootstrap` handshake on an operator-armed pairing window.**
  Previously, the direct-LAN/Tailscale server accepted a first-time (`qr_bootstrap`)
  handshake unconditionally: it verified only the phone's own transcript
  signature (an attacker signs that with their own key) and then trusted the
  identity, with no check that the operator had actually opened a pairing
  window. Since the LAN server binds all interfaces (intentional, for
  Tailscale), any reachable LAN/Tailscale peer could self-enroll as a trusted
  device and drive `turn/send` and other handlers. Now `PairingCodeService`
  exposes an `arm()`/`isArmed()` pairing window (3-minute TTL, in-memory), and
  `server-handshake.ts` rejects a `qr_bootstrap` outside the window, before any
  `trustStore` mutation and before `ready` is sent. Three operator actions arm
  it: showing the QR (`generatePairingQr`), showing the manual code
  (`currentPairingCode`), and a **successful `GET /pair/resolve`** — a caller
  that produces the current code proved it read the code off the PC, which is
  the same consent signal (and the only one that reaches a hidden daemon, since
  `qr`/`code` run in a separate process and share the code through disk while
  arming stays in-memory). So pairing keeps working exactly as before, including
  against an autostarted, console-less daemon and at any time after start —
  what changed is that a peer which never saw the PC screen is now refused.
  `trusted_reconnect` is unaffected — an already-trusted phone reconnects with
  no arming required. The relay path is unaffected too (it already scopes
  bootstrap to one `expectedSessionId` per connection). Two follow-ups are
  tracked in `FOR-DEV.md`: binding the proof to *this* phone rather than to
  *some* open window (needs coordinated mobile work), and arming a hidden daemon
  for the QR-**scan** path (a scanned QR never calls `/pair/resolve`; pair with
  the manual code there).
- Bound the pairing-code service's per-IP rate-limit map (`PairingCodeService`
  `#rate`) against unbounded memory growth from IP rotation — trivial over an
  allocated IPv6 /64 — which previously grew the map by one entry per new
  source address forever, turning the anti-brute-force control into a memory
  sink. `rateLimited` now sweeps expired entries whenever it opens a new window
  for an IP, and enforces a hard `rateMaxKeys` cap (default 10,000; oldest
  entry evicted first) as a backstop against a burst of still-unexpired IPs. A
  single IP's own throttling budget is unaffected. Covered by 3 new tests in
  `test/pairing/pairing-code-service.test.ts` (single-IP throttling preserved,
  the map never exceeds `rateMaxKeys`, expired entries are swept instead of
  accumulating).

### Fixed
- Back off the relay reconnect loop when a session ends almost immediately
  (relay accept-then-close, a bounce, or the session already being taken).
  Previously only a `dial()` rejection was delayed (`RELAY_RECONNECT_DELAY_MS`);
  an accepted-then-closed session re-dialed with zero delay, so a bouncing relay
  could drive the bridge into a tight, CPU-spinning reconnect loop. The loop now
  applies a capped exponential backoff (`nextRelayBackoff` in `src/bridge.ts`,
  base 2s / cap 30s) after any session shorter than 3s, and resets to the base
  delay once a session actually carries a phone. Covered by
  `test/transport/relay-backoff.test.ts` (5 tests).

### Tests
- Add direct unit tests for the workspace path-traversal guard (`resolveWithinRoot` / `isSensitiveName` in `src/workspace/path-guard.ts`), covering every escape branch (parent, multi-level, absolute-outside-root), the `.git` rejection (leading and nested segment) and every `SENSITIVE_PATTERNS` entry — previously only one traversal case was exercised, and only indirectly through a handler test.

## [0.0.8-alpha.20260719] - 2026-07-19

### Added — Antigravity (`agy`) wired as the 8th real agent
- Wired **Antigravity**, Google's `agy` CLI (the successor to the deprecated
  standalone Gemini CLI; its models are the Gemini family), as a real one-shot
  per-turn adapter (`adapters/antigravity-adapter.ts` +
  `adapters/resolve-antigravity.ts`, registered in `startBridge`). Validated live
  against `agy` 1.1.4 — the thin-`-p` blockers that had it deferred (no `--model`,
  no output to a piped stdout, no session id) are resolved:
  - each turn spawns `agy --conversation <uuid> --add-dir <cwd>
    (--dangerously-skip-permissions | --mode plan) [--model "<label>"] -p <text>`
    and streams the plain-text stdout as `delta`s + a `turn/completed`;
  - **continuity** via a client-owned `--conversation <uuid>` — it CREATES the
    conversation on the first turn and RESUMES it after, so no log parsing;
  - **workspace targeting** via `--add-dir <cwd>` (`agy` has no `-C/--cwd`, and
    without it edits a private scratch dir instead of the project);
  - **permission posture** from the thread `accessMode`: `approveForMe`/
    `fullAccess` → `--dangerously-skip-permissions` (autonomous — the only posture
    under which headless `agy` can edit at all), `requestApproval` → read-only
    `--mode plan` (`agy -p` cannot prompt for approval, so "ask me first" safely
    degrades to plan-only);
  - **model discovery** via `agy models` (`listModels`); capabilities advertise
    `planMode` + `streaming` + `autonomous` (no interactive approvals, no per-turn
    token usage). Auth falls back to binary availability (like the Gemini adapter).
- 11 new adapter unit tests (bridge suite now **493**, on top of the session-recovery
  fix's +7).

### Fixed — parallel subagent activity no longer corrupts the text↔work-log order
- **Claude Code subagent (Task) events are now recognized and ordered correctly.**
  With parallel subagents, `claude --output-format stream-json` interleaves the
  subagent's `assistant`/`user` lines (marked `parent_tool_use_id`) with the main
  loop's partial text deltas. The adapter treated them as main-loop events, so a
  subagent tool result landing mid-delta severed the open text run — the stored
  `Message.segments` (and the live phone view) rendered the sentence **split
  mid-word by a Work-log card** (verified against a real session: 3 mid-word cuts
  in one 355-segment turn). Now (`claude-adapter.ts`):
  - the parser surfaces `parent_tool_use_id` plus `content_block_start/stop`
    boundaries, and the adapter tracks whether a MAIN text run is open;
  - a block emitted while the run is open is flagged **`beforeText`** — the store
    (`thread-store.appendBlock`) and the `stream/content/block` notification both
    slot it BEFORE the open run, so the run is never severed and live/re-sync
    order match; sequential blocks keep plain arrival order;
  - subagent **text** never folds into the main message (the no-partials
    `assistant_text` fallback previously could) and subagent **usage** no longer
    overwrites the main context-meter fallback. Subagent tool results still feed
    the Work log.
- **`completeTurn` keeps the interleave when the final text merely extends the
  streamed deltas.** `reconcileSegmentsWithText` now folds an unstreamed tail
  onto the trailing text run instead of collapsing the whole turn to
  blocks-first + one merged paragraph; only a genuinely divergent final text
  still falls back (`thread-store.ts`).
- Tests: +7 → **482** (subagent parsing/flagging ×3, store placement ×2,
  completion-tail reconcile, wire flag end-to-end through `AgentManager`).

### Fixed — `activeTurnId` clears before a turn's terminal status is observable
- **A just-ended turn could momentarily still report as active.** In
  `AgentManager`, `store.completeTurn`/`failTurn`/`abortTurn` flip the turn's
  status to a terminal value **inside** their mutation — observable via
  `getTurn` before the promise even resolves — while `#activeTurnByThread`, the
  map `turn/list` derives `activeTurnId` from, was cleared only afterwards. A
  `turn/list` (or a test) that observed the terminal status in that window still
  saw the turn as **completed yet active**, so the phone briefly kept the
  "responding…" indicator on an idle thread. The in-flight marker is now deleted
  **before** each terminal store call in all three handlers, so no observer ever
  sees a turn that is terminal yet still active; the status and `activeTurnId`
  flip together (`agent-manager.ts`). This makes the `activeTurnId …` /
  `turn/list … clears it on completion` tests deterministic (they were
  timing-dependent and flaked on the loaded node-24/ubuntu CI leg).

### Docs
- Sync the JSON-RPC method-count badges, the AGENTS.md agent roster (add Grok), the npm publish status and the PR-template test count with the code.

### Security
- Use constant-time comparisons for LAN approval-hook tokens.

## [0.0.7-alpha.20260716] - 2026-07-16

### Fixed — an omitted `params` no longer fails methods whose fields are all optional
- **`metrics/export` with no passphrase now works.** JSON-RPC 2.0 makes the
  `params` member optional and the phone omits it whenever every field is unset,
  but the optional param readers ran it through `asObject()`, which rejects an
  absent value — so the **default, no-passphrase** export was answered with
  `-32602 params must be an object`. The phone surfaces that as "couldn't create
  the backup, make sure you're connected to a PC", which pointed at the
  connection rather than the real cause. Exporting *with* a passphrase was
  unaffected (it sends an object).
- Root-caused in `handlers/params.ts`: `optionalString` / `optionalBoolean` /
  `optionalNumber` now read through an `optionalParams()` helper that treats an
  absent `params` as "no field set". Readers for a **required** field keep using
  `asObject()`, so a method that needs params still rejects an omitted one, and a
  `params` that is present but malformed is still `-32602`.
- Same bug, same fix: **`thread/list`** with no `projectId` (the threads screen's
  "list every thread" call) was rejected too, and `loadThreads` swallows the
  error — the bridge-side list sync silently no-op'd. `workspace/browseDirs`
  carried a local `p ?? {}` workaround for this; it's now redundant and removed
  in favour of the root fix.
- Covered by `test/handlers/params.test.ts` (8 tests, dispatched through the real
  router with `params` omitted exactly as the phone sends it).

## [0.0.6-alpha.20260716] - 2026-07-16

### Fixed — activity day buckets are timezone-stable
- The `metrics/get` `activity[].day` bucket key is now **UTC midnight of the
  bridge host's local calendar date** (`utcDayKey`, was the local-midnight
  *instant*). A local-midnight instant (e.g. `06:00Z` for a UTC-6 host)
  reconstructed on a phone in another timezone landed on the wrong calendar day,
  so the profile heatmap painted nothing while the stat tiles still showed the
  counts. UTC-midnight encoding matches the phone's per-cell key in any timezone.

### Added — bridge-owned profile metrics + tamper-proof backup (`metrics/*`)
- The bridge now **serves `metrics/get`, `metrics/export`, `metrics/import`** (66
  JSON-RPC methods now). It becomes the source of truth for the mobile profile
  metrics, which were phone-local and lost on an app uninstall.
- **Observation (the phone can't inflate the numbers):**
  - `metrics/metrics-store.ts` persists an event log at `~/.uxnan/metrics.json`
    (sessions + git actions, each with a stable id so imports merge idempotently).
  - **Connection sessions** are logged by `handleSecureConnection` (transport
    threaded through as `relay`/`direct`); a session left open by a crash is
    closed at startup at its own start time (counts the session, never inflates
    connected time).
  - **Git actions** are counted in `git-handler` for the mutating operations
    (commit/push/pull/checkout/createBranch/createWorktree/discard/createPr/
    undoCommit/switchBranch/revert/deleteBranch/removeWorktree), with outcome.
  - **Conversation counts** (conversations, messages, distinct agents/models,
    per-agent, member-since, per-day activity) are computed live from the
    `ThreadStore` (`conversationMetrics()`).
  - **Per-day per-agent activity** (`byAgentDay`): conversations, messages and
    **tokens processed** (each assistant turn's reported `usage.tokens`) summed
    per agent + UTC calendar day, for the unified agent-activity view. Agents
    that don't report usage still count their conversations/messages with tokens
    0; tokens are **processed, not billed cost** (`agent/usageStats` stays money).
- **Tamper-proof export/import** (`metrics/metrics-seal.ts`): the backup file is
  sealed with AES-256-GCM under a **32-byte key held in the OS keychain**
  (`metrics-seal-key`, via the existing `SecretStore`), with the header bound as
  AAD. Only the same bridge can verify + decrypt it, so users cannot fabricate or
  edit their stats; a foreign/edited file is rejected. **Same-PC only** by design.
  An optional user passphrase adds a scrypt-derived confidentiality layer.
- New `BridgeContext.metrics` (`MetricsService`); `metrics.json` added to
  `DAEMON_FILES`; `metrics-handler` registered. Spec: `architecture/02a` §5.8.11,
  `02b` §1.2 (method total 63 → 66).
- **Tests (+3 files):** `test/metrics/metrics-seal.test.ts` (round-trip,
  foreign-device, wrong-key, edited ciphertext/header, passphrase),
  `metrics-store.test.ts` (record/read, dangling-close, idempotent merge),
  `metrics-service.test.ts` (snapshot aggregation, live-session duration,
  export/import round-trip + rejection, passphrase). Transport/e2e tests that
  build a bridge switched to the resilient `rmrf` cleanup (the new async metric
  writes were racing plain `rm` on Windows).

### Fixed — CLI help/comment no longer calls `start` a skeleton
- The `start` usage line and the `cli.ts` header comment claimed a
  "skeleton: no live transport yet" — stale wording from an early increment.
  `start` boots the live LAN (and optional relay) transport with QR +
  manual-code pairing; the help and comment now say so.

### Added — `agent/usageStats` provider usage reader (bridge side)
- The bridge now **serves `agent/usageStats`** — previously a known method with no
  handler (`-32601`). A new TS reader (`src/usage/usage-reader.ts`) ports the
  desktop's native Rust reader: for each provider the user activated (**Codex,
  Claude, Copilot, Gemini, Grok**) it reads that CLI's own already-stored OAuth
  token (or `gh auth token` for Copilot) → the provider's official usage API and
  returns quota windows (% used + reset), plan/account and credit balance. Only the
  CLI's own token is read — never browser cookies or pasted keys. Each provider is
  isolated and best-effort: a slow/failed one degrades to its own `status`
  (`ok`/`authRequired`/`notInstalled`/`error`) + message and never rejects the whole
  call; 15 s per‑request timeout; 401/403 → `authRequired`. Handler
  `src/handlers/usage-handler.ts` validates the provider list. No new method (it was
  already in `METHOD_NAMES`); the phone-side UI is the remaining piece (mobile).

### Added — agent commands: discovery (`agent/commands`) + invocation (`turn/send` `command`)
- **What:** the bridge now discovers each agent's special ("slash") commands and
  runs them remotely. New handler `agent/commands` (`src/handlers/agent-handler.ts`)
  → `AgentManager.getCommands(agentId, cwd?)`; `turn/send` accepts a `command`
  (`{ name, args? }`) which `AgentManager.sendTurn` resolves to the prompt the
  agent runs. **63 JSON-RPC methods** now (`METHOD_NAMES`).
- **Two command classes, one invocation path** — every command runs through the
  existing streaming turn:
  - **Custom prompt-template commands** (`source: 'custom'`) — the bridge scans
    the agent's command directories and **expands the template itself** (argument
    substitution) via `expandCommand`, so they work even though the CLI's headless
    mode does not expand them. New shared helper `src/adapters/command-scan.ts`
    (dependency-free markdown-front-matter + TOML parsers; **Codex**
    `~/.codex/prompts/*.md`, **Gemini** `.gemini/commands/*.toml`, **OpenCode**
    `.opencode/command(s)/*.md`).
  - **Native control commands** — sent as the CLI's `/name args` form: **Claude
    Code** (advertised from the `system/init` `slash_commands` list captured per
    turn, ∪ a curated headless-safe built-in set ∪ `.claude/commands/*.md`; run
    against the thread's `--resume` session), and the **ACP agents Zero/Grok**
    (advertised from the ACP `available_commands_update` notification the adapters
    now capture instead of dropping; invoked via `session/prompt`).
- **Capability:** the five command-capable adapters set `capabilities.commands =
  true`. `pi` advertises none (no documented command surface).
- **History:** a command turn persists the `/name args` form (not the expansion)
  as the user message. Covered by new `command-scan` + `agent-manager` tests.

## [0.0.5-alpha.20260711] - 2026-07-11

### Fixed — turn errors are surfaced with the real reason and survive re-sync
- **Real error detail (ACP adapters):** when an ACP turn fails (Grok / Zero), the
  useful reason (e.g. a 402 `API error (status 402 Payment Required): … usage
  balance exhausted`) lives in the JSON-RPC error's **`data.message`**; the
  adapters were surfacing only the generic top-level `message` ("Internal error").
  `errorMessage()` in `grok-adapter.ts` and `zero-adapter.ts` now prefers
  `data.message` when present, so the `stream/turn/error` the phone renders tells
  the user *why* the turn failed.
- **Persisted for re-sync:** on `turn_error` the `AgentManager` now appends a
  `system`/`error` content block (`errorBlock` in `content-blocks.ts`) to the
  turn's history (via `store.appendBlock`), so a `turn/list` re-sync — e.g. after a
  bridge restart — still shows the failure reason. It is **not** broadcast as a
  `stream/content/block` (the phone renders the failure live from `turn/error`, so
  notifying too would double the banner). Covered by new `grok-adapter` +
  `agent-manager` tests.

### Added — Grok agent wired over the Agent Client Protocol (ACP)
- **What:** **Grok** (xAI's coding CLI, `grok`) is now a real wired agent (AgentId
  `grok`, display name `Grok`) — the **seventh** alongside OpenCode, Claude Code,
  Codex, pi, Gemini CLI and Zero. New adapter `src/adapters/grok-adapter.ts` (+
  `grok-tools.ts`, `resolve-grok.ts`), registered in `startBridge`.
- **Transport (ACP):** the bridge drives `grok agent stdio`, which speaks
  **JSON-RPC 2.0 over newline-delimited stdio** (the Agent Client Protocol, the
  same protocol as Zero) — the bridge is the ACP *client*, like an editor. The
  adapter reuses the Codex NDJSON transport; turns run as ACP `session/new` +
  `session/prompt`, with `session/load` restoring a persisted session for
  continuity. The native `grok` executable (`~/.grok/bin/grok`) spawns directly
  with `shell:false` (no shell shim), resolved by `resolve-grok.ts`.
- **Real interactive approvals:** ACP `session/request_permission` is routed
  through the bridge's shared `requestApproval` round-trip (the same one Claude /
  Codex / OpenCode / Gemini / Zero use); the phone's decision maps by the ACP
  option `kind` to `allow_once` / `allow_always` / `reject_once`. The thread's
  `accessMode` selects the posture (`requestApproval` asks the phone;
  `approveForMe` / `fullAccess` answer without it). `approvals` capability **`true`**.
- **Plan + streaming:** `planMode`, `streaming` and `forking` are `true` — plan
  updates and streamed content/thinking are re-emitted as the same structured
  `stream/*` shape as every other agent (`grok-tools.ts` maps ACP tool calls / plan
  steps to the shared content blocks, so the phone renders **the same widgets** —
  PlanCard, DiffBlock, CommandCard — regardless of Grok's own tool names). `images`
  is **`false`** (Grok's ACP `promptCapabilities.image` is false).
- **Model discovery (real, from the handshake):** Grok reports its models —
  **with context window (`totalContextTokens`) and per-model reasoning-effort
  knobs (`reasoningEfforts`)** — directly in the `initialize` handshake's
  `_meta.modelState`, so `agent/models` needs no extra CLI call or session. The
  chosen model is applied via the standard ACP `session/set_model`; the chosen
  reasoning effort via `session/set_mode` (Grok exposes effort as its ACP "modes").
- **Sign-in status:** `auth/status` reports Grok via the presence of
  `~/.grok/auth.json` (provider `xai`), never reading the token.
- **Verification caveat:** the ACP envelope, handshake and model discovery were
  exercised against a live `grok 0.2.93`. The per-turn streaming shapes
  (`tool_call` / `plan` / `session/request_permission`), whether Grok reports token
  usage, and whether `session/set_mode` actually applies the effort could **not** be
  exercised end-to-end because the test account's Grok Build balance was exhausted
  (HTTP 402) — tracked in `FOR-DEV.md`. `reportsContextUsage` is `false` pending
  that check.
- **Validated:** **18 unit tests** in `test/adapters/grok-adapter.test.ts` (model
  mapping, streaming, effort, interactive/auto approvals, plan blocks, session reuse,
  cancel) + cross-agent consistency assertions in `plan-blocks.test.ts` (Grok/Zero
  plan + execute blocks normalize identically to the CLI agents) + `account-status`
  coverage. The bridge suite is green at **424 tests**.

### Added — Zero agent wired over the Agent Client Protocol (ACP)
- **What:** **Zero** (https://github.com/Gitlawb/zero), an open-source Go coding
  agent, is now a real wired agent (AgentId `zero`, display name `Zero`) — the
  sixth alongside OpenCode, Claude Code, Codex, pi and Gemini CLI. New adapter
  `src/adapters/zero-adapter.ts` (+ `zero-tools.ts`, `resolve-zero.ts`), registered
  in `startBridge`. There is **no remaining planned agent** (the previously-listed
  Aider is no longer planned).
- **Transport (ACP):** the bridge drives `zero acp`, which speaks **JSON-RPC 2.0
  over newline-delimited stdio** (the Agent Client Protocol) — the bridge is the
  ACP *client*, like an editor. The adapter reuses the Codex NDJSON transport; turns
  run as ACP `session/new` + `session/prompt`, with `session/load` restoring a
  persisted session for continuity.
- **Real interactive approvals:** ACP `session/request_permission` is routed through
  the bridge's shared `requestApproval` round-trip (the same one Claude / Codex /
  OpenCode / Gemini use); the phone's decision maps by the ACP option `kind` to
  `allow_once` / `allow_always` / `reject_once`. The thread's `accessMode` selects
  the ACP **session mode**: `requestApproval` → `ask` (interactive), while
  `approveForMe` / `fullAccess` → `auto` (answered without the phone). The
  `approvals` capability is **`true`**.
- **Plan + streaming:** `planMode`, `streaming`, `forking` and `images` are `true` —
  plan updates and streamed content/thinking are re-emitted as the same structured
  `stream/*` shape as the other agents (`zero-tools.ts` maps ACP tool calls / plan
  steps to content blocks).
- **Model discovery (real, per-install):** the model list is Zero's **own configured
  providers**, not a built-in registry — `zero providers list --json` enumerates the
  configured providers and, per available provider, `zero providers models <name>
  --json` lists its models; the results are unioned and de-duplicated into
  `AgentModel[]` (with `contextWindow`). If the structured probe yields nothing it
  falls back to parsing `zero models list` text. The list is cached per adapter.
- **Interactive questions (`ask_user`):** Zero's `ask_user` tool is **non-interactive
  over ACP** — Zero's ACP agent wires no answer handler, so the call auto-completes
  with "proceed with your best assumption" and the turn continues. The bridge can't
  answer it, but renders the questions/options it asked **legibly** (instead of a raw
  args dump) so the user still sees what was asked. Making it answerable needs an
  upstream Zero change (tracked in `FOR-DEV.md`).
- **No context usage over ACP:** ACP carries no per-turn token usage, so Zero reports
  `reportsContextUsage:false` and the phone shows no context meter for it (tracked in
  `FOR-DEV.md`, together with the still-missing on-disk `turn/list` history reader for
  Zero's ACP sessions).
- **Validated:** end-to-end against the real `zero.exe` (streaming + a real
  shell-command approval + completion + real per-install model discovery) plus **9
  unit tests** in `test/adapters/zero-adapter.test.ts`. The bridge suite is green at
  **408 tests**.

### Changed — OpenCode now runs via `opencode serve` (real interactive approvals)
- **Why:** the old adapter drove `opencode run --format json`, a one-shot,
  non-interactive process that ran tools autonomously and emitted tool events only
  *after* the tool ran — so the bridge could never gate a sensitive action
  (`approvals` was `false`), plan/to-do arrived as a doubly-emitted `todowrite` we
  de-duped by hand, and every turn respawned the CLI.
- **What:** the adapter now speaks HTTP + Server-Sent-Events to a long-lived,
  loopback-bound `opencode serve` process (one per working directory, spawned
  lazily), mirroring the Codex `app-server` adapter. New `opencode-server.ts` is a
  dependency-free HTTP/SSE client (`IOpenCodeServer`); the adapter maps the `/event`
  bus onto bridge events:
  - **Streaming** — `message.part.delta`/`message.part.updated`, routed to assistant
    text vs `thinking` by the part's *type* (both stream as `field:"text"`), and
    filtered to the assistant message (the user's echoed text part no longer leaks).
  - **Real approvals** — `permission.asked` is routed through the bridge's shared
    `requestApproval` round-trip (the same one Claude/Codex/Gemini use); the reply
    maps `approve|approveSession|reject` → `once|always|reject`. `accessMode`
    becomes a per-session permission ruleset: `ask` on `edit`/`bash`/`webfetch`/
    `external_directory` (interactive by default), `allow` for approveForMe·fullAccess.
    `approvals` capability is now **`true`**.
  - **Plan mode** — native `todo.updated` replaces the `todowrite` double-emit hack
    (still merged into one plan card at turn close).
  - **Completion / usage** — `session.idle` completes the turn; per-turn tokens come
    from `step-finish.tokens` / the assistant message; `session.error` → `turn_error`.
  - **Continuity** — one server session per thread, persisted (survives a server
    restart; still feeds the on-disk `turn/list` history fallback). Cancellation via
    `POST /session/{id}/abort`.
  - **Race-free startup** — the server's `start()` now AWAITS the `/event` SSE
    subscription being established before the first session/prompt. The bus only
    delivers events emitted after a subscriber connects, so a fire-and-forget
    subscription dropped the entire first turn on slower/remote setups ("first turn
    shows nothing", and the stuck turn then confused follow-ups); found in on-device
    testing. A superseded, never-idled run is also retired when a new turn starts.
  - **All elicitation channels handled (no hangs)** — besides `permission.asked`
    (v1), the adapter routes `permission.v2.asked` (`action`/`resources` shape)
    through the same approval round-trip, and surfaces `question.asked` /
    `question.v2.asked` (the agent's multiple-choice `question` tool) as a new
    **interactive question** flow: the bridge emits a `question` content block
    (`{ questionId, questions:[{question,header?,options:[{label,description?}],multiple?}] }`),
    the phone answers via `turn/send { questionResponse: { questionId, answers } }`,
    and the adapter replies to `/question/{id}/reply` so the agent continues with
    the user's choice (an empty/timed-out answer rejects the question to unblock).
    New shared contract `QuestionRequestBlock`/`QuestionResponse`;
    `AgentManager.requestQuestion`/`respondQuestion` mirror the approval round-trip.
    Validated end-to-end against a live `opencode serve` (agent asks → phone answers
    → agent uses the answer → turn completes).
  - **Debug tracing** — set `UXNAN_OPENCODE_DEBUG=1` to log the turn/event/approval
    flow to stderr (session/prompt, each meaningful `/event`, the `permission.asked`
    → decision → reply round-trip, completion) for diagnosing a stuck turn.
- Model discovery + context windows keep the short-lived `opencode models`
  (`--verbose`) spawns (unchanged). Validated end-to-end against a live
  `opencode serve` (streaming + a real `edit` approval → file written). New unit
  tests: `opencode-adapter.test.ts` (16) + `opencode-server.test.ts` (6).

### Fixed — OpenCode plan/todo now emits a single, status-advancing plan card
- **Root cause:** OpenCode's `todowrite` tool fires **up to twice per turn** with
  the same (or progressively-updated) todo list, and `planMode` was advertised as
  `false`, so the mobile both rendered two near-duplicate plan cards and hid the
  plan-mode capability chip.
- **Fix (`opencode-adapter.ts` + `opencode-tools.ts`):** the adapter now collects
  `todowrite` steps into a turn-scoped `planSteps` buffer and merges every emit via
  the new `mergePlanSteps` (dedup by `description`, advance status strictly
  forward `pending → in_progress → completed`, order-stable), then emits **one**
  `plan` block at turn close (`finish`). `planMode` is now advertised `true` so the
  mobile shows the plan-mode chip and banner. Added unit tests in
  `test/adapters/plan-blocks.test.ts`.

### Fixed — stop-turn now cancels turns on non-default agents
- **Root cause:** `AgentManager.cancelTurn` resolved the adapter from the configured
  `defaultAgent`, but `turn/cancel` never passes an `agentId`. A thread running on
  any **non-default** agent (Zero, OpenCode, …) had its cancel routed to the wrong
  adapter, which no-oped — so the phone's Stop button did nothing and the turn kept
  running. It only appeared to work when the thread happened to be on the default
  agent.
- **Fix (`agent-manager.ts`):** `cancelTurn` now resolves the thread's **own** agent
  from `#agentByThread` (the same lookup `respondApproval` / `respondQuestion` use),
  falling back to the default only when the thread has no recorded agent. Added a
  regression test in `test/agents/agent-manager.test.ts`.

## [0.0.4-alpha.20260703] - 2026-07-03

### Changed — npm releases now publish to the `latest` dist-tag
- `release-npm.yml` published every version under the **`alpha`** dist-tag, so
  `npm install -g uxnan-bridge` kept resolving the **first** version ever
  published (`latest` was stuck at `0.0.1-alpha.20260627`, never advanced). The
  workflow now publishes to **`latest`**, so the newest release is what
  `npm install` and the self-update check resolve. Pre-release channels
  (`alpha`/`beta`) are opt-in — add them manually per build
  (`npm dist-tag add uxnan-bridge@<version> beta`). Convention documented in
  `VERSIONS.md`; a one-time manual `npm dist-tag add` is needed to move the
  already-published packages' `latest` forward (see `VERSIONS.md`).

### Added — self-update check (CLI notice + `bridge/status` fields for the phone)
- **Background npm update check** (`src/update-check.ts`): the bridge is the
  ecosystem's core engine, so it now checks whether a newer build has been
  published to npm under the `latest` dist-tag and nudges the user to update. It
  queries `registry.npmjs.org/-/package/uxnan-bridge/dist-tags`, caches the
  result in `~/.uxnan/update-check.json` (24h TTL, new `DAEMON_FILES.updateCheck`),
  and compares versions with the new shared `isNewerVersion` (SemVer precedence).
  The check is best-effort and non-blocking — any offline/parse failure is
  swallowed (reported as "unknown"), and the daemon refreshes it in the
  background on boot and every 6h (unref'd timer, cleared on stop).
- **CLI notice:** `start`, `status`, `qr` and `code` print a one-line
  "A newer bridge is available: <version> … npm install -g uxnan-bridge@latest"
  to **stderr** (so it never corrupts the stdout of `status`/`code`) when the
  running version is outdated; silent otherwise.
- **`bridge/status` now carries `latestVersion` + `updateAvailable`** (shared
  `BridgeStatus`), populated from the cached check via the new
  `BridgeContext.updateStatus()`. Lets the phone show a "bridge update available"
  hint **without querying npm itself** (see `uxnanmobile`). `buildBridgeStatus`
  includes the fields only when known.
- **`version.ts`** now also exports `BRIDGE_PACKAGE_NAME` (read from
  `package.json`), so the update check can never drift from what's published.
- Tests: 11 new (`test/update-check.test.ts`) covering the registry parse, TTL
  caching, offline fallback, and the CLI notice message. Reflected in
  `shared/` (`compareVersions`/`isNewerVersion`, `BridgeStatus` fields),
  `architecture/02a` (§5.8 bridge status) and `02b` (`bridge/status` result).

## [0.0.3-alpha.20260702] - 2026-07-02

### Fixed — seeded model list no longer frozen to disk (new models reach existing installs)
- **Root cause:** `initConfig` wrote the *entire* `DEFAULT_DAEMON_CONFIG` —
  including the seeded `agents.claude-code.models` — to `~/.uxnan/daemon-config.json`
  on first run, and `resolveDaemonConfig` let that persisted list **replace** the
  code default. So a new app version that added a model to the seed (e.g. Sonnet 5)
  never reached an existing install; the user had to hand-edit the file.
- **Fix (`src/daemon-config.ts`, `src/daemon-state.ts`):**
  - `resolveDaemonConfig` now **unions** the built-in seeded `models` with the
    user's, deduped by id (new `mergeAgentModels`): the seed is a live baseline
    from code, the user's entries are additions/overrides (a same-id entry wins
    its `displayName`; a new id is appended). A persisted (stale) list can no
    longer shadow newly-seeded models.
  - `initConfig` persists the seed **without** the `agents` block, so the built-in
    model lists are never frozen to disk.
  - Behavior change: an empty `"models": []` no longer clears the baseline (the
    union always keeps it). Docs updated (`docs/agents.md`, `docs/configuration.md`).
  - 4 tests added/updated (`daemon-config.test.ts`, `daemon-state.test.ts`),
    incl. a persisted-list-still-gains-new-models case and a no-freeze-to-disk case.

### Added — Claude Code aliases flagged `isLatestAlias` on `agent/models`
- **`ClaudeCodeAdapter.listModels()`** (`src/adapters/claude-adapter.ts`) now
  sets `isLatestAlias: true` on each stable alias entry (`opus`/`sonnet`/`haiku`)
  it advertises. The concrete pinned versions leave it absent. This is the
  `@uxnan/shared` `AgentModel.isLatestAlias` contract field — it lets the phone
  offer to hide the moving-target aliases and show only exact versions without
  hardcoding ids. 2 assertions added to `claude-adapter.test.ts`.

### Added — Claude Code `Sonnet 5` in the seeded model picker
- **`claude-sonnet-5` ("Sonnet 5")** seeded in Claude Code's default
  `models` list (`src/daemon-config.ts`), so a fresh install offers the newest
  Sonnet-tier version as an explicit pick alongside the auto-updating
  `opus`/`sonnet`/`haiku` aliases. The `sonnet` alias already tracks "latest",
  so this is a convenience/visibility entry; `claudeContextWindow` already maps
  any `sonnet` id to the 1M window, so no adapter change was needed. Docs
  (`docs/agents.md`, `docs/configuration.md`) and the `daemon-config` seed test
  updated to match.

## [0.0.2-alpha.20260628] - 2026-06-28

### Added — `workspace/searchFiles` handler (repo-wide fuzzy file search)
- **`WorkspaceService.searchFiles(root, query, limit?)`**
  (`src/workspace/workspace-service.ts`) + the `workspace/searchFiles` handler
  registration — a fuzzy file search across the whole repo for the mobile `@`
  picker. In a git repo it gathers candidates via a single `git ls-files
  --cached --others --exclude-standard` (tracked + untracked, honoring
  `.gitignore`) plus their ancestor directories; outside a repo it falls back to
  a bounded recursive walk. Excludes `.git` + sensitive files (same posture as
  `workspace/list`); ranks basename-substring > path-substring > subsequence;
  clamps `limit` (default 40, max 100) and flags `truncated`. 5 new
  `workspace-service` tests. Contract lives in `@uxnan/shared`.

## [0.0.1-alpha.20260627] - 2026-06-27

### Fixed — recovered conversations keep the real text↔work-log order
- **The thread store now records an ordered `Message.segments` interleave**
  (`src/conversation/thread-store.ts`). Each assistant message kept `text`
  (concatenated deltas) and `blocks` (the structured work-log/diff/tool blocks)
  in **separate** fields, which lost the order they streamed in — so on a
  `turn/list` re-sync (a phone reconnecting to a still-running bridge) the
  recovered turn rendered every command/log stacked **above** one merged
  paragraph instead of inline with the response. `appendDelta` / `appendBlock`
  now also append to a `segments` array (text runs grown in place, blocks pushed
  as they land), `completeTurn` reconciles it against the authoritative final
  text, and `toMessage` emits `segments` whenever the turn carries a structured
  block. `content` + `blocks` are unchanged (back-compat + reconciliation), and a
  plain-text turn ships no `segments` (its lean wire shape is untouched). The
  on-disk history fallback (`session-history.ts`, after a bridge restart) still
  emits blocks-first — tracked in `FOR-DEV.md`. Tests: +3
  (`thread-store.test.ts`: interleave preserved across a delta→block→delta turn;
  a plain-text turn ships no segments; a no-delta turn appends the final text
  after its blocks) → **360 bridge**. Spec: `architecture/02b` (`Message`).

### Fixed — `git/log` commit order matches the desktop ADE and GitHub
- **`git/log` now uses `--date-order` instead of `--topo-order`**
  (`src/git/git-service.ts`). `--topo-order` groups each branch's commits
  together regardless of commit date, so on the phone some commits appeared far
  above/below others made around the same time. `--date-order` orders by commit
  time while still never showing a parent before its children — matching the
  desktop ADE (git2 `Sort::TOPOLOGICAL | TIME`) and GitHub's commit list. It is
  still a valid topological order, so the swimlane graph stays clean. Spec:
  `architecture/02a` `handleGitLog`.

### Added — `workspace/list` flags git-ignored entries
- **`workspace/list` now reports `ignored: true` on entries git ignores**
  (`src/workspace/workspace-service.ts`). A single `git check-ignore -z --stdin`
  per listing classifies the directory's names; a non-repo (or any git error)
  just leaves every entry un-flagged, so the file browser keeps working outside a
  repository. Tracked files matching an ignore rule are *not* flagged (git knows
  they're tracked). Lets the mobile file browser dim ignored entries (muted +
  italic). It is **not** a `git/status` field — ignored entries never appear in
  the changed-file list, so the flag rides on the listing and the Git screen's
  change counts are untouched.
- **`runGit` accepts an `input` option** (`src/git/git-runner.ts`) to feed a
  command's stdin (used for `check-ignore --stdin`); the write is guarded against
  a closed pipe. Tests: +2 (`workspace-service.test.ts`: a listing flags an
  ignored file + directory and leaves tracked/clean ones alone; a non-repo
  listing flags nothing) → **357 bridge**.

### Added — `workspace/list` entries carry a last-modified time
- **`workspace/list` now returns `mtime` (epoch ms) on file entries**
  (`src/workspace/workspace-service.ts`). It reuses the same `stat` call that
  already produced `size`, so there's no extra I/O; directories carry neither
  `size` nor `mtime`. Lets the mobile file browser show a per-file "modified"
  line. Test: `workspace-service.test.ts` now asserts file entries carry
  `size` + `mtime` and directory entries carry neither.

### Fixed — stop advertising unreachable virtual-NIC addresses (Bug A relink latency)
- **`src/transport/local-hosts.ts` now excludes host-only virtual adapters** from
  the directly-reachable hosts advertised in the pairing QR / mDNS. Hyper-V and WSL
  virtual switches (`vEthernet (…)`), the Hyper-V "Default Switch", Docker bridges
  (`docker0`, `br-…`), VirtualBox and VMware host-only nets all report a
  non-internal IPv4 (e.g. `172.27.192.1`) that is **not reachable from a phone**, so
  the phone wasted a full connect timeout (~2 s) on each dead address on every
  (re)connect — a confirmed contributor to the post-resume relink latency captured
  in the `[reconn]` logs. The new `isVirtualInterfaceName` name filter is
  deliberately conservative: it never matches a real LAN NIC (`Ethernet`, `Wi-Fi`)
  or Tailscale (`Tailscale` / `tailscale0` / `utunN`), so direct LAN + Tailscale
  keep working. Tests: +2 (`test/transport/local-hosts.test.ts`) → **355 bridge**.

### Added — surface the in-flight turn on `turn/list` (phone re-attach)
- **`turn/list` now returns `activeTurnId`** when a turn is in flight for the
  thread. New `AgentManager.activeTurnId(threadId)` exposes the live
  `#activeTurnByThread` state (set on `sendTurn`, cleared on
  completion/error/abort), and the `turn/list` handler attaches it to the
  result (`src/agents/agent-manager.ts`, `src/handlers/thread-context-handler.ts`).
  This is authoritative "is a turn running NOW?" state — unlike a stored turn's
  `streaming` status it is absent after a bridge restart (the agent child died),
  so the phone never re-attaches to a turn that already ended. Lets a phone that
  reconnected mid-turn restore its "responding…" indicator + Stop button instead
  of treating the turn as dead (the mobile companion fix; see
  `uxnanmobile/CHANGELOG.md`). Spec: `architecture/02b` (`TurnList` + `turn/list`).
  Tests: `test/agents/agent-manager.test.ts` (getter set/clear) +
  `test/handlers/thread-handlers.test.ts` (turn/list in-flight → activeTurnId).
  Suite: 353 bridge.

### Added — per-turn access-mode enforcement for Gemini & Codex
- **Gemini and Codex now honor the thread's `accessMode`** (the per-thread
  approval mode chosen on the phone), not just Claude. Each maps
  `SendTurnOptions.accessMode` to its own per-turn permission posture, with the
  configured `permissionMode` as the fallback when no mode is set:
  - **Gemini** (`src/adapters/gemini-adapter.ts`, new `#effectiveMode`):
    `approveForMe` → `--approval-mode auto_edit`, `fullAccess` →
    `--approval-mode yolo`, `requestApproval` → interactive `BeforeTool` hook
    (`--approval-mode default`) when the bridge endpoint is resolvable, else a
    fallback to the configured posture (so a bridge without a wired hook never
    fails the turn). Gemini spawns one CLI per turn, so the mode applies
    per-turn with no continuity caveat.
  - **Codex** (`src/adapters/codex-adapter.ts`, new `#effectiveMode`):
    `requestApproval` → `(on-request, workspace-write)`, `approveForMe` →
    `(never, workspace-write)`, `fullAccess` → `(never, danger-full-access)`.
    Applied at `thread/start`, so it governs a thread from its first turn; a
    mid-thread access-mode change does not re-issue `thread/start` and only
    affects threads started afterward (FOR-DEV: per-turn re-apply on an existing
    app-server thread).
  - Closes the bridge side of "Access-mode enforcement for non-Claude agents"
    (see `uxnanmobile/FOR-DEV.md`). pi/OpenCode still can't gate tools (headless
    modes have no pre-tool channel), so they don't map `accessMode`.
  - Spec: `architecture/02b-contracts-and-requirements.md`
    (`thread/setAccessMode` → *Enforcement*). Tests: `test/adapters/gemini-adapter.test.ts`
    (4 cases) + `test/adapters/codex-adapter.test.ts` (2 cases). Adds 6 bridge tests.

### Fixed — git/log dropped commits & produced a tangled graph
- **`git/log` no longer loses commits or invents lanes on a branchy history.**
  Three coupled fixes in `src/git/git-service.ts`:
  - **Topological order** (`--topo-order`) instead of git's default date order,
    so a commit's parents immediately follow it — the phone's swimlane graph
    stays clean (no lanes dangling across unrelated commits → no phantom lanes)
    and matches `git log --graph` / VS Code.
  - **Offset pagination** (`--skip <n>`, `cursor` = an opaque offset token)
    replacing the previous `<cursor>^` (first-parent) scheme, which skipped a
    merge's second-parent history across page boundaries and silently dropped
    real commits.
  - **Merge-safe shortstat parsing.** Merge (and empty) commits emit no
    `--shortstat`, so the record after a merge began with a bare `-z` NUL
    terminator; the parser assumed a `\n<stat>\n` prefix, mis-split the fields
    and dropped that commit. It now strips the leading NUL before splitting.
  - Tests: a merge-DAG pagination test asserting no commit is dropped.

### Added — richer git history (refs + commit detail)
- **`git/log` now decorates commits with refs.** `GitService.log` runs with
  `--decorate=full` and a `%D` field, parsed into `GitCommit.refs[]`
  (HEAD / local branch / remote branch / tag) — powering branch/tag chips and
  HEAD highlighting in the mobile history graph. `src/git/git-service.ts`
  (`parseRefs`, log format/args).
- **New `git/commitShow { cwd, sha }` method.** Returns a commit's full detail:
  metadata (incl. `refs`), the files it touched joined from `--name-status`
  (status + rename `oldPath`) and `--numstat` (per-file +/-, `binary`), and the
  complete unified diff (capped at ~400 KB → `diffTruncated`). Wired through
  `git-handler.ts` (`requireString` cwd + `requireSafe` sha) and the
  `GitService.commitShow` / `#commitFiles` helpers (`mapNameStatus`,
  `renameNewPath`, `parseCommitMeta`). Tests in `test/git/git-service.test.ts`.

### Fixed — tool approvals no longer auto-reject while the phone is backgrounded
- **Connection-aware approval timeout.** `AgentManager.requestApproval`'s
  auto-reject countdown (`APPROVAL_TIMEOUT_MS`, 5 min) now only runs while a
  phone has a live channel. While no phone is connected the approval **waits**
  (its card is already replayed from the per-device outbound log on reconnect),
  so a turn that hits an approval (incl. Claude's `AskUserQuestion`) while the
  app is backgrounded no longer defaults to `reject` on a prompt the user never
  saw — which made the agent take an unauthorized default and the turn appear
  "cut". A phone (re)connect grants a fresh window; the last disconnect pauses
  the countdown. Wired via `SessionRegistry.anyActive()` →
  `AgentManager.isPhoneConnected`, with `onPhoneConnected` / `onPhoneDisconnected`
  called from the session handler on sink register/unregister. New
  `approvalTimeoutMs` option (test seam). Files: `src/agents/agent-manager.ts`,
  `src/transport/session-registry.ts`, `src/transport/session-handler.ts`,
  `src/bridge.ts`. Tests: `test/agents/agent-manager.test.ts` (offline-wait +
  disconnect-pause).
- **Approval hooks wait long enough for the user to return.** The Claude
  `PreToolUse` hook (and the Gemini `BeforeTool` hook) now set an explicit
  `timeout` of 1800 s, well above the CLI's ~60 s default. Without it the CLI
  aborted the hook (defaulting the tool to deny) long before a backgrounded
  phone could reconnect and answer — the other half of the same "auto-answered"
  bug. Files: `src/adapters/claude-adapter.ts`, `src/adapters/gemini-adapter.ts`.

### Changed — push notifications doc moved here, rewritten bridge-first
- `relay/docs/push-notifications.md` → **`bridge/docs/push-notifications.md`**.
  Reframed bridge-first: background push is delivered **directly by the bridge**
  via FCM by default (the bridge owns the Firebase service account at
  `~/.uxnan/firebase-service-account.json` and sends on any transport); a
  self-hosted relay holding the credential is now documented only as the
  optional delivery fallback. The "Docs" links in both `bridge/README.md` and
  `relay/README.md` were updated to point here.

### Changed — macOS LaunchAgent label renamed `com.uxnan.bridge` → `dev.luisgamas.bridge`
- **`LAUNCH_LABEL` constant updated** in `src/service-installer.ts`. The
  label is the reverse-DNS identifier used by `launchctl` (and is also the
  basename of the per-user LaunchAgent plist):
  - Plist path: `~/Library/LaunchAgents/dev.luisgamas.bridge.plist`
    (was `~/Library/LaunchAgents/com.uxnan.bridge.plist`)
  - Plist `Label` key: `dev.luisgamas.bridge` (was `com.uxnan.bridge`)
- **Legacy install script mirrored.** `scripts/install-service-macos.sh`
  rewrites the plist path, label and trailing echo to use the new id (the
  script is the reference recipe; the live code path is the in-process
  installer in `service-installer.ts`).
- **Test aligned.** `test/service-installer.test.ts` "macOS plan writes a
  LaunchAgent plist and loads it" now asserts the plist path under
  `dev.luisgamas.bridge.plist`. The Linux and Windows plans are unaffected
  (Linux uses a `uxnan-bridge.service` systemd unit, Windows uses a Task
  Scheduler entry named `UxnanBridge` — neither was namespace-derived).
- **No uninstall migration.** The old plist (if previously installed as
  `com.uxnan.bridge.plist`) is **not** auto-removed — the user must run the
  uninstall path once (`uxnan-bridge service uninstall`) to drop the old
  file before installing under the new label. Re-install under the new
  label works without uninstalling first; macOS just keeps both plists.
- **Spec updated.** `architecture/02a-system-architecture.md` §5.8.4
  LaunchAgent path, and `uxnandesktop/architecture/02e-bridge-integration.md`
  autostart table, both reflect the new id.

### Fixed
- **A stale connection no longer clobbers a reconnecting phone's live session
  (LAN/direct).** On the direct path a returning phone opens a *new* connection
  whose handshake re-registers its push sink, active session and session-state
  entry — while the old connection's socket may still be half-open. When that
  stale connection finally tore down, its `finally` unconditionally removed the
  sink (`SessionRegistry.unregister`), the `SessionState` entry and the
  `pushService` active session — silently killing the **newer** connection's
  push/streaming delivery after a background reconnect. `unregister` now takes
  the sink and only removes it when it is still the current one (returns
  `false` when superseded), and `handleSecureConnection`'s teardown is gated on
  that result so a superseded connection leaves the live session untouched.
  Covered by `test/transport/notify.test.ts`
  ("a stale unregister does not drop a sink a reconnect already replaced").

### Added
- **Agent plan / to-do lists mapped to `plan` content blocks.** A new
  `planBlock` builder + tolerant `extractPlanSteps` (content-blocks.ts) turn an
  agent's plan-tool input into the `{ type:'plan', state:{ title?, steps:[{
  description, status }] } }` block the phone renders as a checklist. Wired per
  agent: **Claude** `TodoWrite` (confident), **OpenCode** `todowrite`, **pi**
  `todo`, **Codex** `update_plan` item. Emits a block only when ≥1 step parses
  (a wrong/absent shape → no block, never a malformed one). Codex/OpenCode/pi
  tool names + shapes are ASSUMED and flagged `FOR-DEV:` for live confirmation;
  Claude is verified by shape. Covered by `test/adapters/plan-blocks.test.ts`.
- **Per-thread access mode is now enforced per turn (Claude).** `turn/send`
  reads the thread's persisted `accessMode` (`ThreadRuntime.accessMode` →
  `SendTurnOptions.accessMode`) and the Claude adapter maps it to the right CLI
  posture: `requestApproval` keeps the interactive `PreToolUse` hook,
  `approveForMe` → `--permission-mode acceptEdits` (hook suppressed),
  `fullAccess` → `--dangerously-skip-permissions`. Non-breaking: a thread with
  no mode keeps the adapter's configured posture (the validated interactive
  approvals are untouched), and `requestApproval` without a usable hook falls
  back to that posture instead of denying. Other agents accept the field and
  ignore it for now. Covered by four adapter tests + a runtime test.
- **Agent session id surfaced + per-thread access mode persisted.**
  `toThread` now includes `agentSessionId` (the agent's native session id) so
  `thread/read`/`thread/list` carry it for the phone's "resume from the CLI".
  New `thread/setAccessMode { threadId, mode }` handler + `ThreadStore.setAccessMode`
  (idempotent) persist the per-thread approval mode (`AccessMode`); `toThread`
  returns `accessMode`. Covered by `test/conversation/thread-store.test.ts`.
- **`turn/list` newest-first pagination.** The handler now accepts
  `fromEnd?: boolean` and the response carries `total` (full turn count).
  `ThreadStore.listTurns` (and the on-disk-history `paginateTurns` fallback)
  honour `fromEnd` by returning the last `limit` turns and always report
  `total`, so the phone can open a long thread at its newest messages and page
  backward by computing offsets instead of pulling the whole thread. Cursor
  semantics (forward offset, oldest→newest) are unchanged and backward
  compatible. Covered by `test/conversation/thread-store.test.ts`.
- **Seq-based catch-up on reconnect (bridge half)** — the bridge now retains
  every bridge→phone message (replies AND notifications) in a per-device
  **`OutboundLog`** (architecture/02a §5.9.2): a continuous, monotonic `seq`
  counter that **survives reconnects** plus a sliding window of the recent
  **plaintext** (caps `MAX_BRIDGE_OUTBOUND_MESSAGES` / `_BYTES`). On the
  handshake, `performServerHandshake` reads
  `clientHello.resumeState.lastAppliedBridgeOutboundSeq` (tolerant: absent /
  invalid → 0) and the session handler **replays every retained entry with a
  greater seq**, re-encrypted under the new session key (`BridgeSecureChannel.
  encryptReplay`), BEFORE registering the live sink so the backlog precedes new
  traffic. Plaintext (not envelopes) is retained because each reconnect derives
  a fresh key. The channel's `seq` is now owned by the log, so it continues
  across reconnects instead of restarting at 1; messages sent while a device is
  offline are recorded in its log (not a separate buffer) and replayed too. The
  log is created on first use, kept across disconnects, and dropped only when
  the device is untrusted (`SessionRegistry.forget`, wired into
  `bridge/removeTrustedDevice`). Replaces the old `OutboundMessageBuffer`
  (offline-only, no seq, drain-on-register) with `OutboundLog`. Covered by
  `outbound-log.test.ts`, `secure-channel.test.ts` (log continuity +
  `encryptReplay`), and an end-to-end reconnect catch-up test
  (`catch-up.test.ts`): a phone that applied seq 1–2, went offline while the
  bridge produced seq 3–4, reconnects with `resumeState:{...Seq:2}` and receives
  exactly seq 3–4 under the new key. **Mobile half still pending:** the phone
  must persist `lastAppliedBridgeOutboundSeq` and send it in `clientHello.
  resumeState` (until then the bridge replays nothing, since the phone reports
  no resume point) — tracked in FOR-DEV.
- **Codex real approvals via the `codex app-server` turn protocol** — the
  bridge's Codex adapter is refactored from one-shot `codex exec --json` to
  a **long-lived** `codex app-server` JSON-RPC process. The new path speaks
  the full turn protocol (`initialize` → `thread/start` → `turn/start`) and
  surfaces the approval elicitations the desktop app uses — `applyPatch
  Approval`, `execCommandApproval`, plus the v2 `item/commandExecution/
  requestApproval`, `item/fileChange/requestApproval`, `item/permissions/
  requestApproval`, and `mcpServer/elicitation/request`. Every elicitation
  is mapped to the bridge's generic `requestApproval` round-trip
  (architecture/02a §6.2), so the phone's interactive approval card just
  works for Codex. A user's `approveSession` decision becomes a session-
  wide `approved_for_session`; `approve` → `approved`; `reject` → `denied`.
  Verified end-to-end against `codex-cli` 0.139.0: handshake, turn
  lifecycle, deltas, reasoning, blocks, usage, errors, app-server crash
  mid-turn, `turn/interrupt` cancellation, and the approval elicitations
  (the `item/commandExecution/requestApproval` elicitation round-trips to
  the phone, the bridge replies with the user's decision; an unknown
  elicitation is auto-rejected so the app-server does not hang).
- **Gemini CLI real approvals via the `BeforeTool` hook** — the bridge's
  Gemini adapter now opts into interactive approvals the same way Claude
  Code does, with the same `requestApproval` round-trip the phone already
  speaks (`turn/send { approvalResponse }`). Setting
  `agents['gemini-cli'].interactiveApprovals: true` (gated on `lanEnabled`)
  makes the bridge write `~/.uxnan/hooks/gemini-approval-hook.cjs` (a
  dependency-free Node script that POSTs each `BeforeTool` event to the
  bridge's local HTTP endpoint) AND, per turn, a `<cwd>/.gemini/
  settings.json` with a `BeforeTool` hook pointing at it. `--approval-mode`
  is set to Gemini's `default` ("prompt for approval" in their
  vocabulary); the hook is the gate, NOT a TTY prompt (since `-p` is
  non-interactive). Without the hook the prompt would block the CLI
  forever; the adapter only injects the hook when the LAN endpoint is
  resolvable, otherwise the turn fails with a clear "agent not running"-
  style error. New `permissionMode: 'interactive'` value on
  `GeminiAdapterOptions` (the other modes — `default`/`plan`,
  `acceptEdits`/`auto_edit`, `bypassPermissions`/`yolo` — are unchanged).
  Existing user settings (other hooks, theme, …) are preserved: the
  bridge MERGES its `uxnan-approval` entry under
  `hooks.BeforeTool[*]`. Gemini uses the same hook contract as Claude
  Code (the CLI ships a `gemini hooks migrate` command that imports
  Claude hook settings). Covered by `test/adapters/gemini-adapter.test.ts`
  (mode mapping, env injection, `<cwd>/.gemini/settings.json` write) and
  `test/hooks/gemini-approval-hook.test.ts` (allow/deny/no-URL/
  unreachable paths). **Validated end-to-end against a real
  `gemini -p ... --approval-mode default` run with a fake bridge in the
  loop** — the CLI invoked the hook for both `update_topic` and
  `list_directory` and waited for the response (the bridge received the
  POSTs with the right payload shape). See `bridge/FOR-DEV.md` for the
  per-adapter status; **OpenCode / pi remain documented as gaps** —
  their headless modes don't expose a pre-tool protocol the bridge can
  intercept, so no per-action gate is possible without driving their
  server/RPC entry points (a much bigger refactor; tracked separately).

### Changed
- **Codex real approvals via the `codex app-server` turn protocol** — the
  bridge's Codex adapter is refactored from one-shot `codex exec --json` to
  a **long-lived** `codex app-server` JSON-RPC process. The new path speaks
  the full turn protocol (`initialize` → `thread/start` → `turn/start`) and
  surfaces the approval elicitations the desktop app uses — `applyPatch
  Approval`, `execCommandApproval`, plus the v2 `item/commandExecution/
  requestApproval`, `item/fileChange/requestApproval`, `item/permissions/
  requestApproval`, and `mcpServer/elicitation/request`. Every elicitation
  is mapped to the bridge's generic `requestApproval` round-trip
  (architecture/02a §6.2), so the phone's interactive approval card just
  works for Codex. A user's `approveSession` decision becomes a session-
  wide `approved_for_session`; `approve` → `approved`; `reject` → `denied`.
  Verified end-to-end against `codex-cli` 0.139.0: handshake, turn
  lifecycle, deltas, reasoning, blocks, usage, errors, app-server crash
  mid-turn, `turn/interrupt` cancellation, and the approval elicitations
  (the `item/commandExecution/requestApproval` elicitation round-trips to
  the phone, the bridge replies with the user's decision; an unknown
  elicitation is auto-rejected so the app-server does not hang).

### Changed
- **Codex `permissionMode` default switched from `acceptEdits` to
  `interactive`.** The old default auto-approved every tool via
  `-s workspace-write` (a silent footgun); the new default is the app-
  server's `on-request` + `workspace-write`, so the phone actually gets
  asked. `acceptEdits` is still accepted for back-compat and maps to the
  same no-prompt behavior. New `interactive` mode is the recommended
  production posture; `bypassPermissions` and `default` (read-only)
  unchanged.
- **Agent-manager `requestApproval` return type widened** from
  `'allow' | 'deny'` to the full `ApprovalDecision`
  (`'approve' | 'reject' | 'approveSession'`). The Claude `PreToolUse`
  hook caller (the bridge's local HTTP server) translates the decision to
  `'allow' | 'deny'` for the hook's wire shape; the Codex adapter uses the
  full decision to emit the right `ReviewDecision` kind. The shared
  pending-map is keyed by `approvalId` and a single `respondApproval` call
  resolves both backends.

### Added (earlier)
- **Richer block/tool reconstruction in the on-disk history fallback** —
  `SessionHistoryReader` (`src/conversation/session-history.ts`) now ALSO
  reconstructs the structured MessageContent blocks (`command_execution` /
  `diff` / generic `tool`) the live adapter would have emitted, so the
  phone's Work log and Changed files populate for history-fallback turns the
  same way they do for live turns. Each agent's tool-call entries are
  mapped using the same `*-tools.ts` helpers the live adapter uses, so the
  on-the-wire block shape stays in lock-step:
    - **Claude Code** — pairs `tool_use` (assistant) with the next
      `tool_result` (user) by `tool_use_id`.
    - **Codex** — handles BOTH the legacy `command_execution` /
      `file_change` / `mcp_tool_call` format AND the newer codex-cli 0.98+
      `function_call` + `function_call_output` / `custom_tool_call` +
      `custom_tool_call_output` format (paired by `call_id`). Codex tool
      events AND reasoning items precede the assistant text, so they're
      queued and flushed onto the next assistant message. `shell_command`
      → `command_execution`; `apply_patch` → `diff`; others → generic `tool`.
    - **OpenCode** — reads each message's `tool` parts (already paired
      with their result in the same part) and maps the tool name to a
      structured block (`bash`/`edit`/`write` get typed blocks, others
      → generic `tool`).
    - **pi** — pairs the `toolCall` content block inside an assistant
      message with the subsequent `role:'toolResult'` message (by
      `toolCallId`). The `think` tags embedded in the assistant text
      are extracted into `Message.thinking`.
    - **Gemini CLI** — the `gemini` messages already include `toolCalls`
      with both args and result inline; each one maps to a structured
      block.
  Covered by 12 new unit tests (basic pairing per agent, error exit
  code, reasoning-from-summary, internal-tool filtering, etc.) AND
  smoke-tested against real on-disk agent logs: parsed 44 Gemini blocks
  from one session, 26 OpenCode blocks from another, and 4 Codex blocks
  from a third — all from the actual `~/.gemini/tmp`, `~/.local/share/
  opencode/storage`, and `~/.codex/sessions` directories. `turn/list`
  is unchanged on the wire; the phone now sees structured Work log /
  Changed files for history-fallback turns that previously rendered
  empty.
- **Gemini CLI on-disk session history** — the `SessionHistoryReader`
  (`src/conversation/session-history.ts`) now parses the Gemini CLI's real
  per-snapshot JSON log under `~/.gemini/tmp/<projectHash>/chats/
  session-<ts>-<shortId>.json`, so `turn/list` falls back to the agent's own
  history when the in-memory store is empty (bridge missed the turns,
  `threads.json` was lost, or the session was driven from a terminal). The
  adapter already persists the native session id, so the locator is now wired.
  Per the `gemini-cli` 0.46.0 format: top-level `{ sessionId, projectHash,
  startTime, lastUpdated, messages:[{id, timestamp, type, content, thoughts?}] }`,
  with the 8-char short id in the filename = first 8 hex chars of the UUID
  (dashes stripped). The reader (a) walks every `tmp/<hash>/chats/` dir looking
  for `session-*-<shortId>.json`, (b) keeps ONLY files whose top-level
  `sessionId` matches, (c) merges messages across snapshots deduplicating by
  message `id`, (d) sorts by timestamp, (e) maps `user`→user and `gemini`→
  assistant (skipping `info`/`error`), and (f) joins `thoughts[].description`
  into the assistant message's `thinking` field. The multi-file path cache
  (60s TTL) reuses the resolved file list. Best-effort + read-only: tolerant
  of malformed JSON, returns `null` for unknown/unsupported agents, a
  non-UUID session id, or a missing log. Covered by 7 new tests in
  `test/conversation/session-history.test.ts` (basic, thoughts, multi-part
  content, multi-snapshot merge + dedup, shortId collision, multi-project
  scan, TTL re-scan) AND smoked end-to-end against a real on-disk gemini-cli
  session log (verified parses of all 3 turns with user/gemini messages and
  extracted thinking). `turn/list` is unchanged on the wire; the phone just
  sees history it previously couldn't. Aider remains the only remaining agent
  without an on-disk history reader (its CLI doesn't ship a per-session log —
  follow-up in `FOR-DEV.md`).

### Docs
- **Synced the spec (`architecture/02a-system-architecture.md` and
  `architecture/02b-contracts-and-requirements.md`) with the code.** This
  is a docs-only change in the bridge; no runtime behavior changed. Per
  `AGENTS.md` → *Spec drift control (non-negotiable)*, every `DONE` in
  this monorepo's `FOR-DEV.md` is now reflected in the spec. The spec was
  behind the code (relay was already optional, push was already
  bridge-direct, manual-code pairing was already bridge-first, Aider was
  the only remaining agent, the per-agent `auth/status` was already
  sanitized, etc.). The spec now matches.
  - `architecture/02a-system-architecture.md`: section 2 (topologies, with
    LAN/Tailscale-direct as primary and relay demoted to self-hosted
    fallback); section 3 (`IAgentAdapter` updated with `respondApproval`,
    `listModels` returning `AgentModel[]`, `nativeSessionId`,
    `SendTurnOptions`, `gitRevert`/`gitDeleteBranch`/`gitRemoveWorktree`,
    `browseDirs`, `exists`, and the 5 wired agents listed); section 5.5.3
    (manual-code pairing reframed as bridge-first);
    section 5.5.4 (`PairingPayload` v2 with optional `relay` + `hosts` +
    Base64 UTF-8 JSON encoding); section 5.10 (relay demoted to
    self-hosted; push split into bridge-direct primary + relay fallback).
  - `architecture/02b-contracts-and-requirements.md`: the canonical 59
    JSON-RPC methods (organized by domain: threads/turns 15, git 18,
    workspace 9, projects 2, agents 2, auth 3, notifications 3, bridge
    control 7) + 8 streaming notifications (`stream/turn/started`,
    `stream/message/delta`, `stream/thinking/delta`,
    `stream/content/block`, `stream/turn/completed`, `stream/turn/error`,
    `stream/turn/aborted`, `stream/model/resolved`) + cross-cutting
    shapes (`PairingPayload` v2, `TurnSendParams`, `TurnAttachment`,
    `ApprovalResponse`, `AgentModel`, `AgentCapabilities`, `TurnUsage`,
    `ApprovalRequestBlock`). Obsolete methods removed from the spec
    (with a note for each: `initialize`/`initialized`, `bridge/version`,
    `getAuthStatus`, `account/*`, `project/add`/`remove`,
    `git/branch/create`, `git/worktree/managed/create`,
    `git/stacked/publish`, `thread/turns/list`, `thread/turn/start`,
    `desktop/*`, etc.) — see the spec for the full list with
    replacements.
  - `architecture/00-index.md` (mobile side): implementation status
    table updated to the current state (Neural Expressive, manual-code
    pairing bridge-first, voice, image attachments, per-model run-option
    knobs, context-usage indicator, per-agent `auth/status`, interactive
    approval, full Git, etc.).
- **Updated this monorepo's `README.md`** to reflect the ALPHA state
  (status section, the 5 wired agents, the new push architecture, the
  manual-code pairing + mDNS, the new bridge-control methods, the
  test count).

### Changed
- **Gemini model list is the full `VALID_GEMINI_MODELS` set, plus `auto`.**
  The Gemini CLI has no headless enumerate command (only Codex via
  app-server and OpenCode/pi via their list commands can; Claude Code can't
  either), so `listModels()` returns a hand-kept table sourced from the CLI's
  own constants (`packages/core/src/config/models.ts` in
  google-gemini/gemini-cli): the `auto` routing alias and every id in the
  CLI's `VALID_GEMINI_MODELS` set. The concrete model a run resolves to is
  still surfaced via `model_resolved`. Curated ids:
  - `auto` *(default, → CLI picks the best model)*
  - Pro: `gemini-3-pro-preview`, `gemini-3.1-pro-preview`,
    `gemini-3.1-pro-preview-customtools`, `gemini-2.5-pro`
  - Flash: `gemini-3-flash-preview`, `gemini-3.5-flash`, `gemini-3-flash`,
    `gemini-2.5-flash`
  - Flash-Lite: `gemini-3.1-flash-lite`
  - *Experimental* (CLI's `experimentalGemma` flag): `gemma-4-31b-it`,
    `gemma-4-26b-a4b-it`
  `git/revert` (creates a revert commit, preserving history),
  `git/deleteBranch` (`git branch -d`, refuses an unmerged branch unless
  `force` → `-D`), `git/removeWorktree` (`git worktree remove`, refuses a dirty
  worktree unless `force` → `--force`, then prunes) in `git-service.ts` +
  `git-handler.ts`; and `workspace/exists` (`workspace-handler.ts`) probing
  whether a thread's `cwd` still exists (folders/worktrees removed outside the
  app). Deletion safety is git's own default; `force` is the explicit override.
  Covered by `git-service.test.ts` + `git-workspace-handlers.test.ts`.
- **Interactive approval intake** — `turn/send` now accepts a control-only
  `approvalResponse: { approvalId, decision }` (no new turn) and routes the
  decision to the agent via `AgentManager.respondApproval` →
  `IAgentAdapter.respondApproval`. Agents request approval by emitting an
  `approval` content block (`approvalBlock()` in `content-blocks.ts`).
  - **Echo dev-agent demo (works now, no real agent):** a turn whose text is
    `approval-demo` emits a sample high-risk approval and PAUSES until the phone
    replies, then completes with the decision — start an **`echo`** thread and
    send `approval-demo` to validate the mobile approval card end-to-end.
  - **Claude Code real approvals (opt-in) — DONE & validated end-to-end** against
    `claude` 2.1.177. Set `agents['claude-code'].interactiveApprovals: true` (needs
    `lanEnabled`): the adapter injects a **`PreToolUse` hook** via
    `--settings … --permission-mode default` so every tool round-trips to the
    bridge's local `POST /agent-hook/approval` endpoint (token-guarded). The
    bridge emits the `approval` block to the phone and **holds** the hook's
    response until the user answers (`turn/send { approvalResponse }`), then the
    hook returns `allow`/`deny` to the CLI. `src/hooks/claude-approval-hook.cjs`
    (written to `~/.uxnan/hooks/`) is the dependency-free hook; fail-safe → deny;
    5-min timeout → deny. Verified live: an allowed Write runs, a denied Write is
    blocked. (Earlier discovery: headless `claude -p` has **no**
    `control_request`/`control_response` channel — the hook is the real path.)
  - **Codex:** real approvals still need the app-server turn protocol
    (`codex exec` is non-interactive) — deferred, see `FOR-DEV.md`.
- **Turn image attachments delivered to the agent** — `turn/send` now accepts
  `attachments: TurnAttachment[]` (inline base64 images the phone picks in the
  composer) and allows an **image-only** message (empty/omitted `text`). The new
  `src/agents/attachments.ts` materializes each image **inside the thread's
  working directory** (`<cwd>/.uxnan-attachments/<turnId>/`) and
  `AgentManager.sendTurn` appends a **cwd-relative** reference to the prompt, so
  **every** file/vision-capable agent CLI (Claude, Codex, OpenCode, pi, Gemini)
  can open it within its sandbox — no per-adapter image handling. Writing under
  the cwd (not the OS temp dir) is required: sandboxed agents (Gemini, Codex
  `workspace-write`, Claude `acceptEdits`) reject a path outside the workspace.
  The dir is removed when the turn ends. The persisted user message stays
  faithful (original text, or a `[N image attachment(s)]` placeholder). Tolerant
  parser drops malformed attachments. Unblocks the mobile "Attach" composer.
  Covered by `test/agents/attachments.test.ts`, `agent-manager.test.ts`,
  `handlers/thread-handlers.test.ts`.
- **Manual-pairing code is shared + always visible** — the code now persists to
  `~/.uxnan/pairing-code.json`, so the **running daemon** (which serves
  `/pair/resolve`) and a separate `qr`/`code` command — or an autostarted,
  console-less daemon — hand out the **same** code (previously the code was
  per-process and the one printed by `qr` never matched the daemon's). `start`
  now **prints the pairing code** under the QR, and a new `uxnan-bridge code`
  command prints just the current code. Covered by `pairing-code-service.test.ts`.
- **Manual-code pairing (bridge-side)** — pair without scanning a QR by trading a
  short code shown on the PC for the pairing payload; reframes the relay's off-LAN
  `/trusted-session/resolve` as a bridge-first feature.
  - **Phase 1 — code + resolve:** `src/pairing/pairing-code-service.ts` issues a
    rotating, expiring (10 min), 8-char Crockford-base32 pairing code (shown by the
    `qr` CLI; `Bridge.currentPairingCode()`). The LAN server is now an `http.Server`
    with the WebSocket transport attached, and serves `GET /pair/resolve?code=<code>`
    — constant-time validated + per-IP rate-limited — returning the full
    `PairingPayload` (the same data the QR carries). The code is a consent gate, not
    a new secret.
  - **Phase 2 — mDNS discovery:** `src/transport/mdns-advertiser.ts` advertises the
    bridge on the LAN via DNS-SD (`_uxnan._tcp.local`, PTR/SRV/TXT/A) so the phone
    discovers it without typing the host. Hand-rolled over `node:dgram`
    (dependency-free — no third-party mDNS stack / native build). Toggle via
    `config.mdnsEnabled` (default true, LAN-only). Best-effort: a failed bind
    degrades silently. Verified with unit tests + a real multicast smoke.
- **Gemini CLI agent adapter** — `@google/gemini-cli` wired as a real agent
  (`src/adapters/gemini-adapter.ts`), driven via `gemini -p --output-format
  stream-json --approval-mode <mode> --skip-trust` (validated live, gemini-cli
  0.45.2). Parses the NDJSON stream for streamed text, paired `tool_use`/`tool_result`
  → structured diff/command/tool blocks (`gemini-tools.ts`, internal `update_topic`
  filtered), and `result.stats` → per-turn token usage (1M context window). Session
  continuity via a generated `--session-id <uuid>` then `--resume <uuid>`; the
  concrete model an alias resolves to (from `stats.models`) is surfaced as
  `model_resolved`. Curated model list (`gemini-2.5-pro`/`flash`/`flash-lite`).
  Approval posture configurable (`default`→`plan`, `acceptEdits`→`auto_edit`,
  `bypassPermissions`→`yolo`). Binary resolved via `resolve-gemini.ts`. Exposed
  through the existing `agent/list`/`agent/models` contract — no mobile change.
- **Per-phone push targeting + prune-on-untrust** — the secure transport now tags
  each request with its session identity (`RequestSession { sessionId, deviceId }`),
  threaded through `router.dispatch` to the handlers, so `notifications/register|
  update|unregister` act on the **requesting** phone instead of a single shared
  "active" session — several concurrent phones each manage their own registration
  (falls back to the active session for single-phone setups). `bridge/removeTrustedDevice`
  now also prunes that device's push registration (`PushService.unregisterDevice`),
  so a revoked phone stops receiving background push immediately instead of lingering.
- **On-disk session history fallback for `turn/list` (§5.8.8)** — when the store
  has no turns for a thread, the bridge now reads the agent's own session log from
  disk so the phone can still show history (e.g. the bridge missed the turns, or
  `threads.json` was lost). New `src/conversation/session-history.ts`
  (`SessionHistoryReader`) parses each agent's real on-disk format — Claude Code
  (`~/.claude/projects/<cwd>/<sessionId>.jsonl`), Codex
  (`~/.codex/sessions/.../rollout-*-<sessionId>.jsonl`), OpenCode (JSON
  message/part store under `~/.local/share/opencode/storage`, no SQLite dep) and
  pi (`~/.pi/agent/sessions/<cwd>/*_<sessionId>.jsonl`) — with a 60s path cache.
  To locate the file the agent's native session id is now persisted per thread:
  adapters expose `nativeSessionId(threadId)`, `AgentManager` records it via
  `ThreadStore.setAgentSession` on turn end, and the `turn/list` handler reads it
  through `getHistorySource`. Read-only and tolerant; returns nothing for
  unknown/unsupported agents. `turn/list` is unchanged on the wire.
- **Direct FCM push from the bridge (PRIMARY path; relay optional)** — background
  push is now delivered by the bridge itself over any transport (direct LAN,
  Tailscale, or relay), not only via a hosted relay. New `src/push/push-sender.ts`
  (`createBridgePushSender`) lazily loads `firebase-admin` (FCM HTTP v1) and reads
  the Firebase service account from `UXNAN_FCM_SERVICE_ACCOUNT`, defaulting to
  `~/.uxnan/firebase-service-account.json` (plug-and-play, no env var needed).
  `PushService` keeps the real device token and delivers direct-first, falling
  back to the relay `POST /push/notify` only when there's no local credential (or
  `relayEnabled`). `firebase-admin` is an `optionalDependency`: absent creds/module
  degrade to a silent no-op (foreground local notifications still work). Live FCM
  init validated against the real `uxnan-app` service account.

### Fixed
- **Push worked only with the relay enabled** — `register` previously always
  forwarded the token to the relay (and stored only the relay secret), so on the
  relay-off default nothing was stored and background push never fired. It now
  stores the device token locally for the direct path and contacts the relay only
  when that path is actually used.

### Fixed (agent wiring, validated live)
- **pi file edits now show as diffs** — pi's `edit` tool is
  `{ path, edits: [{ oldText, newText }] }` (verified live), not
  `old_string`/`new_string`; the mapper handles the `edits` array, so edits land
  in Changed files instead of an empty block.
- **Codex file changes now show a real per-line diff** — `file_change` reports
  only the path + kind, so the adapter runs `git diff HEAD -- <file>` to get the
  actual `−old/+new` hunks with accurate +/- counts (instead of painting the
  whole file green), falling back to the file's content as additions for new/
  untracked files or non-git dirs. (Caveat: `git diff HEAD` is the change since
  the last commit, so it includes any other uncommitted edits to that file.)
- **Context usage persists across re-open** — a turn's `usage` is now stored on
  its assistant message (`Message.usage`, via `ThreadStore.setUsage`) and
  returned in `turn/list`, so the phone restores the context meter instead of
  resetting it to 0.

### Added
- **Thinking + structured commands/tools/diffs for Codex, pi and OpenCode**
  (extends the Claude Code slices to every agent). A shared `content-blocks.ts`
  defines the `command_execution` / `diff` / generic `tool` block builders, and
  per-agent mappers (`codex-tools.ts`, `opencode-tools.ts`, `pi-tools.ts`)
  translate each CLI's events:
  - **Codex** (`exec --json` items): `reasoning` → thinking; `command_execution`
    → command block; `file_change` → per-file diff blocks; `mcp_tool_call` →
    tool block.
  - **OpenCode** (`run --format json` parts): `reasoning` → thinking (suffix
    deltas); `tool` parts (emitted at their terminal state) → command/diff/tool.
  - **pi** (`-p --mode json`): `thinking_delta` → thinking; tools paired from
    top-level `tool_execution_start` (args) + `tool_execution_end` (result) by
    `toolCallId` → command/diff/tool.

  > **Verified live** against codex-cli 0.139, opencode 1.17.4 and pi 0.79.1 by
  > running real turns and inspecting the JSON. This corrected the initial
  > guesses: OpenCode's event is `tool_use` (not `tool`); Codex `mcp_tool_call`
  > `result` is `{content:[{text}]}` (not a string); pi reports tools via paired
  > `tool_execution_*` events (not `tool_use` blocks in the message content).
  > Codex `file_change` carries the path only (no hunk/counts); pi/OpenCode
  > `reasoning` wiring is in place but those probe models didn't emit it.

### Fixed
- **Streamed answer no longer shrinks on re-sync.** On a tool-using turn,
  `claude`'s final `result.result` is often only the last segment of the answer;
  the adapter was storing that, so re-entering a conversation (which re-syncs
  from `turn/list`) dropped the earlier paragraphs. The completed turn now keeps
  the full streamed text (`full`) whenever partials were streamed, falling back
  to `result.result` only when nothing streamed.
- **Context usage reported even when the `result` event omits it.** The Claude
  adapter now also reads `usage` from each `assistant` message and uses the
  latest as a fallback, so the phone's context meter fills in instead of showing
  0 when `result.usage` is absent.

### Added
- **Structured tool / command / diff blocks** (second structured-content slice).
  The Claude adapter (`claude-adapter.ts` + new `claude-tools.ts`) parses the
  `tool_use` blocks from each `assistant` message and pairs them with the
  matching `tool_result` from the following `user` message, mapping them to
  MessageContent JSON: **Bash → `command_execution`**, **Edit/MultiEdit/Write/
  NotebookEdit → `diff`** (synthesized −old/+new hunks with +/- counts), and
  **everything else → a generic `tool`** block (output truncated to 4 KB). The
  `AgentManager` emits each as a new `stream/content/block` notification and
  `ThreadStore.appendBlock` persists it; `Message.blocks` is serialized so it
  survives `turn/list`. Contracts: `AgentStreamEvent 'block'`,
  `StreamNotification.ContentBlock` + `ContentBlockParams`, `Message.blocks?`.
  This is what populates the phone's Work log / Changed files. (Codex/pi next.)
- **Agent "thinking" streamed and persisted** (first structured-content slice).
  The Claude adapter (`claude-adapter.ts`) now parses extended-thinking
  `thinking_delta` blocks from the stream-json output and emits a new
  `thinking` agent event (kept separate from answer text). The `AgentManager`
  forwards it as a new `stream/thinking/delta` notification and accumulates it on
  the assistant message via `ThreadStore.appendThinking`; `Message.thinking` is
  serialized so it survives `turn/list`. Contracts: `AgentStreamEvent` gains
  `'thinking'`, `StreamNotification.ThinkingDelta` + `ThinkingDeltaParams`, and
  `Message.thinking?`. (Codex/pi thinking + structured commands/diffs are the
  next slices.)
- **pi agent wired** (`src/adapters/pi-adapter.ts`, `resolve-pi.ts`, registered in
  `bridge.ts`): drives the `pi` CLI (`@earendil-works/pi-coding-agent`) via
  `pi -p --mode json`, parsing its newline-JSON stream (streamed `text_delta`s,
  final text + `usage.totalTokens`, `session` id for `--session-id` continuity,
  `stopReason`/`errorMessage` and plain-text startup errors). Model selection
  (`--model provider/model`), reasoning effort (`--thinking`, advertised per model
  from `pi --list-models`' `thinking` column), and a tool posture
  (`permissionMode`: `acceptEdits` default / `default` read-only / `bypassPermissions`)
  are all wired. Auth detected by `~/.pi/agent/auth.json` existence. Reports
  `reportsContextUsage`. Validated against `pi` 0.79.1.
- **Agents advertise `reportsContextUsage`** (`claude-adapter.ts`,
  `codex-adapter.ts`): Claude and Codex set the new capability flag so the phone
  shows their context meter (at 0 before the first turn); OpenCode leaves it
  false (it reports no usage).
- **Per-model run-option knobs advertised + applied** (`src/adapters/run-options.ts`,
  `claude-adapter.ts`, `codex-adapter.ts`, `opencode-adapter.ts`,
  `agent-manager.ts`, `handlers/thread-context-handler.ts`): `agent/models` now
  advertises a `reasoning` effort enum per model, and `turn/send` accepts the
  chosen values under `options` (mapped to `--effort` / `-c
  model_reasoning_effort=` / OpenCode `--variant`). The legacy flat `effort`
  remains a fallback. The effort levels are the **real per-agent options**:
  **Codex** discovers them per model from the app-server `model/list`
  (`supportedReasoningEfforts` + `defaultReasoningEffort` — so each model offers
  exactly what it supports, e.g. `low/medium/high/xhigh` with the right default;
  the `config.toml` fallback uses a generic set); **Claude** uses the levels its
  `--effort` flag accepts (`low/medium/high/xhigh/max`, verified against `claude
  --help` — `ultrathink`-style keywords are prompt triggers, not effort levels).
  OpenCode advertises no knob yet (its `--variant`s are provider/model-specific,
  enumerated at runtime). Phase 2–3 of the per-model run-options seam (the phone
  renders whatever is advertised, so new levels need no app change).

### Fixed
- **pi model picker no longer empty** (`src/adapters/pi-adapter.ts`, `src/adapters/spawn.ts`):
  `pi --list-models` prints its table to **stderr**, but `listModels()` only read
  stdout, so `agent/models` returned `[]` and the phone's model selector showed no
  models when pi was the agent. The adapter now accumulates **both** stdout and
  stderr before parsing (stdin/stdout split verified against `pi` 0.79.1: `-p --mode
  json` events stay on stdout, so turn streaming is unaffected). `SpawnedProcess`
  gains an optional `stderr` stream.
- **Reasoning effort now reaches Claude Code and Codex** (`src/adapters/claude-adapter.ts`,
  `src/adapters/codex-adapter.ts`): `turn/send`'s `effort` was carried by the
  contract but silently dropped by both adapters (only OpenCode consumed it via
  `--variant`). Claude now passes `--effort <low|medium|high|xhigh|max>` and Codex
  passes `-c model_reasoning_effort=<low|medium|high>` (both flags verified against
  the installed CLIs' `--help`). Closes the silent-drop gap with the existing
  `effort` field — phase 1 of "Per-model run options" in `FOR-DEV.md`.

### Added
- **Claude Fable 5 model** (`src/daemon-config.ts`, `src/adapters/claude-adapter.ts`):
  seed Claude Code's picker with `claude-fable-5` ("Fable 5", the new top tier
  above Opus) and map it to a 1M context window in `claudeContextWindow()` so the
  phone shows context usage as a percentage. The `opus`/`sonnet`/`haiku` aliases
  still cover "latest" for their tiers.
- **`auth/status` sanitized, per-agent** (`src/account-status.ts`,
  `src/handlers/account-handler.ts`): replaces the not-implemented stub with a
  real handler that takes `{ agentId }` and returns a SANITIZED `AuthStatus`
  (`agentId`, `requiresLogin`, `loginInProgress`, `authenticatedProvider?`,
  `transportMode: 'local'`, `platform`) — **never** tokens/keys. Login is detected
  by the EXISTENCE only of each agent's well-known auth file (Codex
  `~/.codex/auth.json`, Claude `~/.claude/.credentials.json`/`~/.claude.json`,
  OpenCode `~/.local/share/opencode/auth.json`) — contents are never read; an
  agent without a mapping falls back to binary availability, an unknown agent is
  rejected with `-32602`. `AgentManager` gains `isAvailable(agentId)`.
  `auth/login`/`auth/logout` remain stubs (interactive CLI login is a follow-up).
- **Checkpoint retention (prune)** (`src/workspace/checkpoint-service.ts`,
  `src/daemon-config.ts`): each `workspace/checkpoint` now prunes old checkpoints
  beyond a per-project count cap (`checkpointMaxPerProject`, default 25) and/or an
  age TTL (`checkpointTtlDays`, default 0 = off), deleting both the
  `refs/uxnan/checkpoints/*` anchor and the `checkpoints.json` entry — so the set
  no longer grows unbounded.
- **Per-project agent/model pins** (`src/daemon-config.ts`,
  `src/projects/project-registry.ts`, `src/handlers/thread-context-handler.ts`):
  a new `projectAgents: AgentConfig[]` config (each entry's `cwd` identifies the
  project) lets a repo pin a default `agentId`/`model`. `ProjectRegistry` now
  consumes it — `project/list`/`resolve` surface the pin on `Project` and a new
  `agentConfigFor(cwd)` exposes it — and `thread/start` falls back to the pinned
  agent (then the global `defaultAgent`) when the phone omits `agentId`. The
  pinned model only applies when the resolved agent IS the pinned one, so an
  explicit agent override never inherits a foreign model. Consumes the shared
  `AgentConfig` that was previously defined-but-unused.
- **Push registrations persist + multi-session** (`src/push/push-service.ts`,
  `src/bridge.ts`): registrations are now keyed by relay `sessionId` and stored
  to `~/.uxnan/push-state.json` (atomic write), restored at startup via
  `PushService.load()`. Background push therefore survives a bridge restart
  WITHOUT the phone re-registering (the relay still holds its sessionId→token
  map; the bridge only needs `sessionId` + `notificationSecret` to notify). A
  turn-end now pushes to **every** registered phone, so multiple paired devices
  each receive background push. `register`/`updatePreferences`/`unregister` act
  on the active session.
- **`bridge/removeTrustedDevice` implemented** (`src/handlers/bridge-control-handler.ts`):
  revokes a phone's trust (`trustStore.remove`) and drops any live session/sink
  (`sessions.remove` + `sessionRegistry.unregister`) so a removed device is both
  untrusted and disconnected immediately. Idempotent — removing an absent device
  is not an error (the phone deletes locally first and calls this best-effort).
  Previously threw `methodNotImplemented`. Unblocks the device-management UI.
- **Thread lifecycle handlers** (`src/handlers/thread-context-handler.ts` +
  `src/conversation/thread-store.ts`): `thread/rename`, `thread/archive`,
  `thread/unarchive` and `thread/delete` are now wired. `ThreadStore` gains
  `renameThread` / `archiveThread` / `unarchiveThread` (status → `archived` /
  `active`, returning the updated `Thread`) and `deleteThread` (removes the
  thread and its turns, rejecting an unknown id with `-32008`). The mobile app
  already called these best-effort to mirror local changes; they now persist on
  the bridge so archive/rename/delete survive a phone reinstall or a second
  device. Closes the "Thread management" item in `FOR-DEV.md`.

### Changed
- **Checkpoint `apply` is now a true worktree restore**
  (`src/workspace/checkpoint-service.ts`): besides restoring the snapshot's file
  contents (recreating deleted files, overwriting modified ones), it now also
  DELETES files created after the checkpoint, so the working tree matches the
  snapshot exactly — full parity with the mobile `AiChangeSet` revert. Extras are
  detected by snapshotting the current tree into a temp index (HEAD + `add -A`,
  respecting `.gitignore`, leaving the user's real index untouched) and diffing
  snapshot → now; the op stays worktree-only and never removes gitignored files.
- **`bridge/status.relayConnected` reflects the real relay connection**
  (`src/bridge-context.ts`, `src/bridge.ts`, `src/handlers/bridge-control-handler.ts`):
  the handler previously hard-coded `false`. `BridgeContext` now exposes
  `relayConnected()`, backed by the live relay-serve state (`relayState.connected`),
  so the phone's `bridge/status` reports whether a relay session is actually
  serving. `bridge/trustedDevices` also reads through `ctx.trustStore` now.

### Fixed
- **`thread/start` on a browsed folder no longer fails with "unknown project".**
  `src/handlers/thread-context-handler.ts` required `projects.byId(projectId)`
  to resolve, but a directory picked via `workspace/browseDirs` is SYNTHESIZED
  into a project that isn't in `workspaceRoots`, so `byId` threw
  `ResourceNotFound` and the thread was never created — every later `turn/send`
  then failed with `-32008 thread not found`. The phone always sends the chosen
  `cwd`, so use it directly and only resolve the project by id as a cwd fallback
  when none is given. This unblocks the plug-and-play folder-browser flow.

### Changed
- **Relay is off by default** (`daemon-config.ts`): `relayEnabled` now defaults
  to `false`, so a fresh install is LAN/Tailscale-direct with **zero hosting**
  and the pairing QR carries only the direct `hosts`. The relay is **optional
  and self-hosted** — set `relayEnabled: true` + `relayUrl` to your own relay to
  add an off-LAN fallback. Docs updated with how to enable + self-host
  (`docs/connectivity.md`, `docs/configuration.md`, `relay/docs/deploy.md`).
- **Directory browsing defaults to the bridge's launch directory** — when no
  `browseRoots`/`workspaceRoots` are configured, `workspace/browseDirs` now
  roots at `process.cwd()` (where the bridge was started) instead of the user's
  home directory, matching `ProjectRegistry`. Zero-config plug-and-play: start
  the bridge in the folder you want the phone to reach and that folder (plus its
  sub-directories) is the root. (`workspace/browse-service.ts`.)

### Added — per-turn token usage
- **Context usage reporting** (`adapters/claude-adapter.ts`,
  `adapters/codex-adapter.ts`, `agents/agent-manager.ts`): Claude parses the
  `result` event's `usage` and reports `tokens` (input + cache + output) with
  the model's context window (Opus/Sonnet 1M, Haiku 200K); Codex sums
  input + output + reasoning tokens from `turn.completed.usage` (no window in
  exec mode). `AgentManager` forwards `usage` onto the `turn/completed`
  notification. Exposes `claudeContextWindow`/`claudeUsageTokens`/`codexUsageTokens`.

### Added — account-aware model discovery for Codex & Claude Code
- **Codex `listModels()`** (`adapters/codex-adapter.ts`): `codex exec` has no
  enumerate command, so the adapter drives the same protocol the desktop app
  uses — spawns `codex app-server` and runs the `initialize` → `model/list`
  JSON-RPC handshake (newline-delimited JSON over stdio). The list is
  account-aware (free vs paid changes it). Falls back to `~/.codex/config.toml`
  (`model` + the `[tui.model_availability_nux]` table) when the app-server is
  unavailable. Exposes `parseCodexModelList` / `parseCodexConfigModels`.
  Verified live against `codex-cli` 0.138 (returned `gpt-5.5` + `gpt-5.4-mini`).
- **Claude Code resolved-version surfacing** (`adapters/claude-adapter.ts`):
  `parseClaudeLine` now extracts `model` from the `system/init` event and the
  adapter emits a `model_resolved` stream event, so the phone can show the
  concrete version an alias mapped to (e.g. `opus` → `claude-opus-4-8`).
  `model_resolved` is forwarded as `stream/model/resolved` by `AgentManager`.

- **Pinned Claude Code models via config** (`daemon-config.ts`,
  `adapters/claude-adapter.ts`): new `agents.<id>.models` setting — an array of
  bare id strings or `{ id, displayName?, description? }` specs — surfaces
  concrete, versioned models in the picker **alongside** Claude Code's stable
  aliases. The aliases now render as `Opus (latest)` / `Sonnet (latest)` /
  `Haiku (latest)`; pinned ids that collide with an alias are dropped.
  `DEFAULT_DAEMON_CONFIG` seeds Claude Code with `claude-opus-4-8`/`-4-7`,
  `claude-sonnet-4-6`, `claude-haiku-4-5` so a fresh install shows exact
  versions out of the box. Docs: [`docs/agents.md`](docs/agents.md),
  [`docs/configuration.md`](docs/configuration.md).
- **Per-agent config merge** (`resolveDaemonConfig`): agent settings are now
  deep-merged one level, so a partial override (e.g. just `permissionMode`)
  preserves seeded defaults like `models` instead of replacing the whole agents
  map. Set an explicit empty value (`models: []`) to clear a seeded default.

### Changed
- **`listModels()` / `agent/models` return structured `AgentModel[]`** instead
  of bare id strings (Claude/OpenCode/Codex adapters + `AgentManager.getModels`).
  Claude exposes the stable aliases with readable labels (`Opus`/`Sonnet`/
  `Haiku`) and a description; OpenCode/Codex carry id + displayName + default.

### Added — direct LAN/Tailscale transport (relay now optional)
- **Advertise direct addresses in the pairing QR**: `src/transport/local-hosts.ts`
  enumerates the bridge's non-internal IPv4s (LAN + a Tailscale `100.x` address) and
  `generatePairingQr` includes them as `hosts`. The phone tries these first and
  falls back to the relay. Verified on a real machine (QR carried the LAN + Tailscale
  addresses).
- **`relayEnabled` config** (`daemon-config.ts`, default `true`): set `false` for a
  pure LAN/Tailscale setup — the bridge skips the relay connection and the QR carries
  only `hosts`. `cli.ts start` prints the direct addresses and only dials the relay
  when enabled.
- This makes **LAN-direct the primary plug-and-play path**, **Tailscale (or any mesh
  VPN) the recommended remote option with no hosting**, and the **hosted relay
  optional**. Docs: [`docs/connectivity.md`](docs/connectivity.md).
- Tests: `localHostPorts` enumeration; QR includes/omits `hosts`/`relay`; shared
  pairing validation for the optional-transport contract.

### Added — autostart (install-service / uninstall-service)
- **`uxnan-bridge install-service` / `uninstall-service`** (`src/service-installer.ts`
  + `src/cli.ts`): register the bridge to start at user logon, **as the logged-in
  user and never elevated** (`node <cli.js> start`; works for a global install or a
  dev checkout). Per platform: Windows Task Scheduler logon task (`/SC ONLOGON /RL
  LIMITED`) with a **hidden Startup-folder `.vbs` fallback** when Task Scheduler is
  denied (restricted accounts/policy — no admin, no console window); macOS LaunchAgent
  (`RunAtLoad`+`KeepAlive`); Linux systemd `--user` unit. `buildServicePlan` is pure
  (unit-tested per platform); execution uses `execFile` (no shell). Validated
  end-to-end on Windows (Task-Scheduler-denied → Startup `.vbs` launches node hidden).
- Tests: per-platform plan shape + the Windows Startup fallback launcher.

### Added — plug-and-play directory browsing
- **`workspace/browseDirs`** (`src/workspace/browse-service.ts` +
  `src/handlers/workspace-handler.ts`): the phone navigates sub-directories under a
  configured base root (e.g. `Documents`), sees which are git repos, and picks ANY
  directory (git or not) as a thread's cwd — no per-project pre-configuration. The
  result includes the list of configured roots (for a root picker), the current
  path/parent (`parent` is `null` at the root — the phone cannot go above it), the
  absolute `cwd` to pass to `thread/start`, and the sub-directories. Confinement
  reuses `resolveWithinRoot` (rejects `..`/absolute escapes; excludes `.git` and
  sensitive names).
- **Config `browseRoots`** (`daemon-config.ts`): absolute base dirs the phone may
  browse; falls back to `workspaceRoots`, then the user's home directory. Exposed
  on `BridgeContext.browse` (`BrowseService`).
- **Security note:** this confines the phone-facing browse/workspace API, NOT the
  agent process — once a directory is chosen, the agent CLI runs there and acts on
  that subtree (writes bounded by each agent's sandbox posture). Documented in
  `FOR-HUMAN.md`.
- Tests: `BrowseService` (root listing, git-repo marking, `.git`/sensitive
  exclusion, descend path/parent/cwd, escape rejection, unknown-root rejection,
  empty-roots fallback).

### Added — Codex agent
- **Codex adapter** (`src/adapters/codex-adapter.ts`): real agent driven by
  `codex exec --json`. Spawns one process per turn with stdin closed (Codex blocks
  on an open stdin pipe), parses its JSONL event stream (`thread.started` /
  `item.completed` `agent_message` / `turn.completed` / `turn.failed`) into bridge
  events, keeps Codex's `thread_id` per thread for `exec resume <id>` continuity,
  and runs in the thread's cwd (`-C`). The prompt is an argv element
  (`shell:false`) — never shell-interpolated. Always passes `--skip-git-repo-check`
  so a thread can run in any directory. Codex emits complete `agent_message` items
  (no token deltas), so each is streamed as one chunk; `turn.completed` finalizes,
  `turn.failed` surfaces as a turn error. Resume continuity validated live against
  `codex-cli` 0.137.
- **Binary resolution** (`src/adapters/resolve-codex.ts`): runs the npm
  `@openai/codex/bin/codex.js` entry via `node` (keeps `shell:false`; the entry
  locates the right native binary), or the `codex` launcher on PATH.
- **Configurable headless sandbox posture** (reuses `AgentSettings.permissionMode`):
  `acceptEdits` (default — `-s workspace-write`), `default` (`-s read-only`), or
  `bypassPermissions` (`--dangerously-bypass-approvals-and-sandbox`).
- Codex is registered in `startBridge` alongside OpenCode and Claude Code and
  exposed via `agent/list`; no shared-contract or mobile change was needed (the
  `'codex'` AgentId already existed). Codex's `app-server`/`exec-server`/
  `mcp-server` modes are **not** used — `codex exec` is the one-shot entry point.
- Tests: Codex parser + adapter (delta/complete/error/thread resume, sandbox-flag
  mapping).

### Added — Claude Code agent
- **Claude Code adapter** (`src/adapters/claude-adapter.ts`): real agent driven by
  `claude -p --output-format stream-json --verbose --include-partial-messages`.
  Spawns one process per turn with stdin closed, parses its JSONL event stream
  (`system`/`stream_event` `content_block_delta` `text_delta`/`assistant`/`result`)
  into bridge events, keeps Claude's `session_id` per thread for `--resume`
  continuity, and runs in the thread's cwd. The prompt is an argv element
  (`shell:false`) — never shell-interpolated. Token deltas stream from
  `text_delta`; if no partials arrive, the complete `assistant` message is emitted
  as one chunk; the terminal `result` carries the authoritative final text (or
  surfaces `is_error` as a turn error). `listModels()` exposes the stable `--model`
  aliases (`opus`/`sonnet`/`haiku`) since Claude Code has no enumerate command.
- **Binary resolution** (`src/adapters/resolve-claude.ts`): prefers the native
  installer binary at `~/.local/bin/claude[.exe]`, then the npm-global
  `@anthropic-ai/claude-code/cli.js` run via `node` (keeps `shell:false`), then the
  `claude` launcher on PATH.
- **Configurable headless permission posture** (`AgentSettings.permissionMode`):
  `acceptEdits` (default — file edits auto-apply, other tools stay gated),
  `default` (no flag), or `bypassPermissions` (`--dangerously-skip-permissions`).
- Claude Code is registered in `startBridge` alongside OpenCode and exposed via
  `agent/list` / `agent/models`; no shared-contract or mobile change was needed
  (the `'claude-code'` AgentId already existed).
- Shared spawn helper extracted to `src/adapters/spawn.ts` (reused by the OpenCode
  and Claude Code adapters).
- Tests: Claude parser + adapter (delta/complete/error/session continuity,
  assistant-message fallback, permission-flag mapping, model aliases).

### Changed — test runner
- `npm test` now runs with `--test-concurrency=1` (serialized) to avoid
  CPU-starvation flakes in the bridge end-to-end tests on Windows: several suites
  boot a full bridge and/or spawn real child processes (git, fake agents), and
  running them in parallel starved the conversation tests' `waitFor` polling. The
  `waitFor` guards were also raised to 30s as a backstop.

### Added — Phase 5b (real OpenCode agent + agent/project selection)
- **OpenCode adapter** (`src/adapters/opencode-adapter.ts`): real agent driven by
  `opencode run --format json`. Spawns one process per turn with stdin closed
  (OpenCode blocks on an open stdin pipe), parses its NDJSON event stream
  (`step_start`/`text`/`step_finish`/`error`), keeps the OpenCode `sessionID` per
  thread for `--session` continuity, and runs in the thread's cwd. The prompt is
  an argv element (`shell:false`) — never shell-interpolated. `resolve-opencode.ts`
  locates the native `opencode.exe` on Windows. OpenCode is now the default agent.
- **Per-thread agent + project selection**: `thread/start` accepts
  `{ agentId, model, cwd }` and persists them; `turn/send` drives the thread's
  agent/model in its cwd. `ProjectRegistry` + real `project/list`/`project/resolve`
  from `config.workspaceRoots` (fallback: the bridge cwd). `agent/list` exposes
  registered agents, capabilities and availability.
- **Agent model discovery**: `agent/models` runs `opencode models` and parses the
  provider/model ids (`OpenCodeAdapter.listModels()` → `AgentManager.getModels()`;
  `IAgentAdapter.listModels` is optional, returns `[]` for agents without it).
- **Change a thread's model mid-conversation**: `thread/setModel`
  (`ThreadStore.setModel` + `thread-context-handler.ts`) repoints the thread's
  `model`; subsequent `turn/send`s use it.
- **Config**: `defaultAgent` (now `opencode`), `workspaceRoots`, per-agent
  `agents.<id>.{binaryPath,model}`.
- Tests: OpenCode parser + adapter (delta/complete/error/session continuity),
  `ProjectRegistry`, `agent/list`, project-scoped `thread/start`.

### Added — Phase 6 (push notifications, gated)
- **Push bridge** (`src/push/push-service.ts`): `notifications/register|update|
  unregister` handlers (`src/handlers/notifications-handler.ts`) register the FCM
  token with the relay; `AgentManager`'s `onTurnEnd` hook pushes a turn-end
  notification, and `session-handler.ts` marks the active relay session as the
  push target. End-to-end push stays **gated** behind relay-side Firebase creds
  (`config.push*`); the bridge no-ops cleanly without them. Follow-ups (FOR-DEV):
  persist the registration to `~/.uxnan/push-state.json`; multi-session support.

### Changed
- **Stable pairing session** (`src/bridge.ts`, `daemon-state.ts`): the pairing
  `sessionId` is persisted to `~/.uxnan/pairing-session.json` and reused across
  restarts (was a fresh UUID each boot), so a trusted phone keeps reconnecting to
  the same session.
- **Relay connection stays alive across phone reconnects** (`connectRelay` in
  `src/bridge.ts`): a background loop serves one phone session, then immediately
  re-arms on the relay — trusted-reconnect works without re-scanning a QR.

### Added — Phase 7 (ops & packaging)
- **File logging** (`src/logger.ts` `createFileLogger`): daily-rotated logs at
  `~/.uxnan/logs/bridge-YYYY-MM-DD.log` with a secret-redaction pass
  (`redactSecrets`: JWTs, `token=`/`secret=` values, PEM key blocks). `startBridge`
  now logs to file + stderr. Logging never throws.
- **Autostart scripts**: real `scripts/install-service-{windows.ps1,macos.sh,
  linux.sh}` (Task Scheduler / LaunchAgent / systemd user unit).
- **npm packaging**: `repository` + `prepublishOnly` on all packages; publish
  checklist (publish `@uxnan/shared` first, pin the `*` deps) in FOR-DEV.md.

### Added — Phase 5 (conversation engine + agent adapters)
- **Conversation store** (`src/conversation/thread-store.ts`): persistent
  threads → turns → messages in `~/.uxnan/threads.json`, with serialized
  mutations.
- **Real thread/turn handlers** (`thread/list|read|start|resume|fork`,
  `turn/list|read|send|cancel`) replacing the stubs.
- **AgentManager** (`src/agents/agent-manager.ts`): routes `turn/send` to an
  adapter, persists the streamed reply, and broadcasts `stream/*` notifications
  to connected phones.
- **Adapter framework**: `ProcessAgentAdapter` (drives a CLI over newline-JSON
  stdio) and a working `EchoAgentAdapter` reference agent that exercises the full
  turn pipeline end-to-end. Codex/OpenCode are `ProcessAgentAdapter` subclasses
  (metadata only — their real CLI protocol is FOR-DEV) and are not wired by
  default; only `echo` is registered.
- Tests: thread-store CRUD/pagination, AgentManager + echo end-to-end,
  ProcessAgentAdapter against a fake agent, and a router-level
  `thread/start` → `turn/send` flow.

### Added — Phase 4b (workspace checkpoints)
- `workspace/checkpoint`, `workspace/diffCheckpoint`, `workspace/applyCheckpoint`
  (`src/workspace/checkpoint-service.ts`). A checkpoint snapshots the whole
  working tree — tracked changes AND untracked files — without touching the
  user's index (temp `GIT_INDEX_FILE` + `commit-tree`), anchored under
  `refs/uxnan/checkpoints/<id>` and recorded in `~/.uxnan/checkpoints.json`.
  `diff` returns the unified diff + per-file status; `apply` restores file
  contents via `git restore`. Unknown ids → `-32008`.
- Limitations (see FOR-DEV.md): `apply` restores contents but does not delete
  files created after the checkpoint; snapshot commits use a fixed internal
  identity and are never pushed.

### Added — Phase 4 (real Git + Workspace handlers)
- **Git handlers** (`src/git/`): `git/status`, `git/diff`, `git/commit`,
  `git/push`, `git/pull`, `git/checkout`, `git/createBranch`,
  `git/createWorktree`, run via `child_process.execFile` (no shell → no command
  injection). Failures map to `-32003 GitOperationFailed`; git output is stripped
  of the project cwd and home dir before being sent to the phone.
- **Workspace handlers** (`src/workspace/`): `workspace/readFile` (utf-8 or
  base64 for binaries), `workspace/readImage`, `workspace/list`,
  `workspace/applyPatch`. All access is **confined to the project root**
  (path-traversal → `-32004 WorkspaceAccessDenied`), the `.git` directory and
  sensitive files (`.env`, keys, credentials) are denied/excluded, and returned
  paths are relative — never absolute (§5.8.9). Read size caps: 5 MB / 10 MB.
- Untrusted-param validators (`src/handlers/params.ts`) reject bad types and
  option-injection (leading `-`) in git refs/paths.

### Added — Phase 3 (identity persistence + pairing hardening)
- **OS-keychain identity persistence** (`KeyringSecretStore`) via the optional
  `@napi-rs/keyring` native module (Windows Credential Manager, macOS Keychain,
  Linux Secret Service). `createDefaultSecretStore()` uses it by default and
  falls back to an in-memory store (with a warning) when the keychain is
  unavailable, so the daemon still runs. The Ed25519 identity now survives
  restarts — a prerequisite for real pairing.
- **Single-instance lock** (`LockFile`, `~/.uxnan/bridge.lock`): `start` refuses
  to launch if another live daemon holds the lock; stale locks (dead pid) are
  taken over. `stop` reads the lock and signals the running daemon (SIGTERM).
- Pairing QR now matches the mobile contract end-to-end (Base64 JSON; the fix
  lives in `@uxnan/shared`).

### Added — Phase 2b (bridge → phone notifications + outbound buffer)
- `SessionRegistry`: tracks the live encrypted sink per connected device so the
  bridge can push JSON-RPC notifications (e.g. streamed agent events).
- `OutboundMessageBuffer`: sliding-window buffer (spec caps
  MAX_BRIDGE_OUTBOUND_MESSAGES / _BYTES) for messages sent while a device is
  offline; flushed in FIFO order on (re)connect.
- `bridge.notify(deviceId, method, params)` and `BridgeContext.sessionRegistry`
  for handlers/managers to push to a phone; returns whether it was sent live or
  buffered.
- Tests: buffer eviction caps, registry buffer→flush, and an end-to-end
  `bridge.notify` delivered to and decrypted by a connected phone.

### Clarified
- `mac` / `iphone` are protocol ROLE names, not platforms. The bridge and relay
  run on Windows, macOS and Linux (developed/tested on Windows); the mobile role
  covers Android and iOS.

### Added — Phase 2 (live E2EE transport + relay)
- **Secure transport** (`src/transport/`) implementing the bridge (server) side
  of the E2EE protocol, interoperable byte-for-byte with the mobile app:
  - `crypto.ts`: X25519 + HKDF-SHA256 key derivation, AES-256-GCM
    encrypt/decrypt, Ed25519 verification — all via `node:crypto` (no external
    crypto deps).
  - `server-handshake.ts`: clientHello → serverHello → clientAuth → ready, with
    transcript signing/verification and `qr_bootstrap` / `trusted_reconnect`.
  - `secure-channel.ts`: AES-256-GCM envelopes with 1-based outbound seq and
    replay-protected inbound seq.
  - `session-handler.ts`: decrypts envelopes, dispatches JSON-RPC through the
    router, returns encrypted responses.
  - `relay-client.ts` / `lan-server.ts`: live `ws` transports (relay `mac`
    connection and direct-LAN server), adapted via a shared `MessageIO`.
  - `trust-store.ts`: trusted-phone persistence (`trusted-phones.json`),
    written on `qr_bootstrap` and read by `bridge/trustedDevices`.
- `startBridge` now exposes `connectRelay(sessionId)` and `startLan()`; the CLI
  `start` boots the LAN server and connects to the relay for a pairing session.
- Depends on the new `uxnan-relay` package for end-to-end tests.
- Tests: crypto round-trips, secure-channel replay/seq, an in-memory two-party
  handshake, a real-WebSocket LAN exchange, and a full phone ↔ relay ↔ bridge
  end-to-end (handshake + encrypted `bridge/status`). 33 bridge tests total.

### Added — Phase 1 (skeleton)
- Initial bridge daemon **skeleton** (TypeScript, ESM, Node ≥18).
- Daemon state under `~/.uxnan/` with atomic JSON writes (`DaemonState`) and
  config defaults/merge (`DaemonConfig`, `resolveDaemonConfig`).
- Ed25519 identity (`SecureDeviceState`) with a pluggable `SecretStore`
  (in-memory implementation) and message signing.
- JSON-RPC `HandlerRouter` with envelope validation and typed error mapping
  (unknown → -32601, malformed → -32600, `RpcError` → its code, other → -32603).
- Real bridge-control handlers (`bridge/status`, `bridge/generatePairingQr`,
  `bridge/connectedPhones`, `bridge/trustedDevices`, `bridge/disconnectPhone`).
- Stub handlers for git/workspace/thread/project/account domains (clear,
  greppable `FOR-DEV` not-implemented errors).
- Pairing QR generation (`generatePairingPayload`, `renderPairingQr`).
- Agent adapter base class plus Codex and OpenCode stubs.
- `uxnan-bridge` CLI: `start`, `status`, `qr`, `stop`, `install-service`, `help`.
- In-memory session registry, bridge status snapshot, leveled logger.
- Tests (node:test): daemon state, identity (sign/verify), router, QR, and an
  end-to-end `startBridge` wiring test.

### Deferred (see FOR-DEV.md)
- Outbound buffer + catch-up on reconnect; key rotation / epoch advance.
- OS-keychain-backed identity persistence (required before real pairing).
- Real git/workspace/thread/account handlers and Codex/OpenCode adapters.
- Daemon process manager (`stop`), autostart scripts, file logging.
- Relay hardening (rate limiting, pairing-code resolution, push endpoints).

### Notes
- Built on TypeScript (the architecture sketches `.js`); same file names, `.ts`
  sources compiled to `dist/`. Justified by end-to-end type-safety with the
  `@uxnan/shared` contracts.
- The bridge identity is in-memory only this increment, so no secret is written
  to disk in plaintext (per AGENTS.md security rules).
