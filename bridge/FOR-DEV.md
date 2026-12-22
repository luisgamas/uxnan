# FOR-DEV — uxnan-bridge

Deferred developer work for the bridge. Each item has a greppable `FOR-DEV:`
marker at its site in the code. (Distinct from `FOR-HUMAN.md`, which tracks assets
only a human can provide.)

> **How to run/validate everything** (automated tests, real-mobile E2EE interop,
> adapter wiring, contract re-checks) is in [`docs/testing.md`](docs/testing.md).
> The implemented surface is documented in [`README.md`](README.md) +
> [`docs/`](docs/). **`## Status` below is this component's canonical
> implementation status** (the root `AGENTS.md` points here instead of keeping
> its own inventory); everything after it tracks what's left to build.

## Status

The bridge is **alpha-functional** on its primary path (LAN/Tailscale-direct,
standalone). It builds clean and the suite is green (bridge 1507, shared 152, relay
49). The **npm releases shipped** — `uxnan-bridge` is published to npm; releases
publish to the **`latest`** dist-tag (`@uxnan/shared` pinned to the same version by
the release workflow). Nothing below blocks LAN/Tailscale-direct use; the remaining
release follow-ups are the post-publish *Packaging* hardening items and real-device
push validation (FOR-HUMAN).

**Implemented (DONE):**

- **One access mode for new agent work, 2026-12-06** (architecture/02a
  §5.8.17, 02b `settings/set`; `docs/agents.md` → *Access modes*): the shared
  setting `accessMode` (default `approveForMe`) is the one place a mode is
  chosen — new conversations start in it, resolved per agent with
  `resolveAccessMode` (never more access than chosen), and Uxnan Desktop puts it
  on every terminal launch as the CLI's own flag. `defaultAccessMode` and the
  per-agent `permissionMode` config are gone; pi and Antigravity offer *Full
  access* and *Plan only*. Full access re-driven live on Claude Code, Codex,
  OpenCode, pi and Antigravity; Grok (rate limited) and Zero (provider auth
  failing under `zero acp`) were not re-run that day.
- **Live verification through a scratch bridge, 2026-12-06** (`docs/agents.md` →
  *Live matrix through a scratch bridge*): on all seven agents, a turn that
  writes two files lists them in `turn/changes`, undoes them, and refuses an
  undo when one changed after (7/7); a lost native session answers a planted
  fact from the restored history (7/7); `share_publish` through the bridge's MCP
  server ran against the real Worker bundle on the local Workers runtime on the
  six agents that reach it (Zero cannot), and so did `view_show`; Grok sees an
  inline image, reports a 256 000-token window, and goes from always-approve to
  auto in one load. It found and fixed two usage limits the classifier missed
  and an OpenCode id the server cannot parse. Zero's HTTP-MCP path is recorded
  precisely in *Uxnan Desktop's tools, views and shared links for Zero*.

- **Reversible turns and usage limits, 2026-12-05** (architecture/02a §5.8.7,
  §5.8.14; `docs/agents.md` → *What a turn changed*, *Usage limits*): the bridge
  snapshots the repository before and after every turn it drives, for every
  agent (`agents/turn-checkpoints.ts`, a seeded temporary index: 0.7 s instead
  of 6–9 s on a 42k-file repository), keeps `Turn.changes`, serves
  `turn/changes` and undoes a turn's files only when none changed since
  (`turn/undoChanges`). A turn that ends on a plan or provider limit carries
  `Turn.usageLimit` (one classifier; structured for Claude Code, Codex and
  OpenCode 2, the words for the rest), and `turn/scheduleContinue` holds a
  durable timer that continues the conversation when the limit resets.
  `stream/turn/updated` announces both. What is left is in *Turn checkpoints
  and usage limits — follow-ups*.

- **Agent CLI drift, 2026-12-05** (`docs/agents.md` → *Verified against the
  installed CLIs*, *When an agent loses its session*, *Access modes*): a
  conversation whose agent lost its session carries its own history into the
  replacement for all seven agents (`SendTurnOptions.recoverHistory`,
  `buildRecoveryContext`); Grok has all four access modes set on its session
  (the user's own Grok mode no longer overrides a thread that asks first) and
  takes images inline; Codex resumes with `excludeTurns`; pi switches model and
  effort in place; Claude Code shows `api_retry`; Fable 5.2 / Mythos 5.2 and
  GPT-6.2 Astra / Sol are priced. What was not finished is in *Agent CLI drift —
  follow-ups*.

- **Shared links** (architecture/02a §5.10.4, `src/shares/`,
  `handlers/share-handler.ts`, [`docs/sharing.md`](docs/sharing.md)):
  `share/create|list|update|revoke` and `stream/share/changed`; a view, an
  HTML or a Markdown file (rendered with `marked`) sealed with AES-256-GCM under
  a per-link HKDF key from a keyring master secret and uploaded as ciphertext
  only to the user's relay Worker (signed writes over a one-time challenge);
  records without keys in `~/.uxnan/shares.json`; `agentSharing` (a shared
  setting, default off) gating the MCP tool `share_publish`, re-checked on
  every call; `uxnan-bridge share …` and `config set agentSharing`. Verified
  against the real Worker bundle on the local Workers runtime, every uploaded
  byte checked for plaintext; opened in headless Chromium (2026-12-05).
- **Conversations as a catalog** (architecture/02a §5.8.21,
  `handlers/conversation-handler.ts`, `conversation/{transfer-context,
  thread-digest,thread-search}.ts`): `thread/transfer`, `thread/fork` and
  `thread/start { continueFrom }` on one path (`ThreadStore.transferThread`),
  the context a deterministic selection proven `delivered` against the real
  turn; `thread/search` over per-conversation digests, bounded per answer.
  Run live 2026-10-29 through the real adapters of all seven agents
  (`docs/agents.md` → *Continuing a conversation*).
- **The bridge Uxnan Desktop carries** (architecture/02a §5.8.18,
  `src/install-kind.ts`): a bridge running from the private runtime the desktop
  installer ships knows it (`uxnan-runtime.json` beside its tree) and reports
  `BridgeStatus.host.install: 'bundled'`; it never asks npm and leaves its
  update to the desktop. `service-status` reads back the `program` the
  registered service runs. Verified from a runtime built on macOS arm64,
  started in a scratch `HOME`: `uxnan-bridge status` answered over the local
  channel with `install: bundled`. The keychain no longer reads an access
  error as "no identity" (it used to mint a new one). Live service runs:
  `uxnandesktop/FOR-DEV.md` → *The bridge Uxnan carries*.
- **Agent views in chat** (architecture/02a §5.8.20, `src/views/`,
  `view/read`): the bridge runs its own loopback MCP server (`uxnan`) that every
  run gets next to an attached desktop's (`SendTurnOptions.mcpServers`), with
  `view_show`; pages are validated, prepared (no-network CSP and the view
  bootstrap first) and stored, and the finished step becomes a `view` block in
  one place (`convert-view-block.ts`) whatever the agent calls the tool. Run
  live on 2026-10-08 through a scratch bridge with Claude Code, Codex, OpenCode,
  pi and Grok (`docs/agents.md` → *MCP servers for every run*); that run also
  fixed Grok's MCP results arriving empty (they come in ACP `rawOutput`).
  Antigravity and Zero: see *Pending*.
  **Declarative blocks** (`src/views/blocks/`, `parseViewBlocks` in `shared`):
  `view_show` / `view_check` take `blocks` — ten typed block types drawn by the
  bridge into one page in its own design (hover readouts, choices that fill the
  composer, numbers in the host's locale), validated with errors that name the
  path and rule. **Page theme**: `src/views/view-base-css.ts` gives every page a
  light and a dark value for each variable and alone owns the status colors and
  the chart palette (`VIEW_PAGE_VARIABLES`); the bootstrap announces the theme
  with the `uxnan-theme` event. `view_check` reports fixed colors and `vh`
  heights. Unit-tested (`test/views/view-blocks.test.ts`, `view-system.test.ts`,
  `view-check.test.ts`) and measured live with Claude Code, Codex, OpenCode, pi
  and Grok (`docs/agents.md` → *Agent views*).

- **The agent CLIs are kept current** (architecture/02a §5.8.17,
  `agents/agent-updates.ts`): versions, newer releases and one-request updates
  for the seven wired agents, on every client. Run for real on macOS against
  Codex and pi in scratch npm prefixes, and through an isolated bridge with
  `uxnan-bridge agents update codex` (0.172.0 → 0.179.0).
- **The bridge updates itself** (architecture/02a §5.8.18, `self-update.ts`):
  it checks the registry hourly while it runs, tells every client
  (`stream/bridge/updated`, `bridge/status` → `update`), and on `bridge/update`
  hands over to the `self-update` helper, which installs the published version
  with the npm beside it once the bridge has stopped and starts the service
  again; the bridge that comes back reports a failure. Covered by
  `self-update.test.ts`, run for real against npm in an isolated prefix
  (install of a published version, and a failed one), and **run as the
  maintainer's live launchd service on macOS** (2026-09-26, 0.0.30): the
  helper outlived the bridge, reinstalled, recorded `update-result.json` and
  the service came back. That run found two things, both fixed: a CLI process
  the bridge had started (Grok, only to list models) kept a stopping bridge
  alive — every adapter is now stopped, and the helper force-ends a bridge
  still up after the grace — and an app keeping the bridge running restarted
  it mid-install on a half-replaced package — the bridge now hands its lock
  to the helper before stopping. Linux / Windows — see *Pending*.
- **One layer: the bridge is the source of truth** (architecture/02a §5.8.17) —
  a persistent, mirrored **project registry** (`projects/project-registry.ts`,
  `~/.uxnan/projects.json`: `project/add|remove|rename`, worktrees map to their
  repository, seeded from existing conversations, removal never deletes a
  conversation); **revisioned replica sync** (`sync/sync-ledger.ts`,
  `~/.uxnan/sync.json`, `sync/changes`) with the thread store and the registry
  as the only sources of change announcements; canonical **`Turn.seq`**; the
  shared **start folder** (`settings/get|set`, `config get|set home`);
  **presence** (`bridge/status.host|clients`, `stream/presence/updated`) and
  `Thread.origin`; **titles only in the bridge** (provisional on the first turn,
  generated with retries, a provisional rename never overwrites a final one);
  `thread/resume` changes nothing; **agent detection** from the table shared
  with the desktop (`shared/agent-locations.json`) plus the login-shell `PATH`,
  live (`stream/agents/updated`, `agent/doctor`); the bridge as the user's
  **service** (`start --service`, `service-status`, `service-start`).
- **Several clients at once** (architecture/02a §5.8.15–§5.8.16) —
  a loopback-only **local control channel** for Uxnan Desktop
  (`transport/local-control-server.ts`, discovery file
  `~/.uxnan/local-control.json`, config `localControlEnabled`) that serves the
  same router and registers the desktop as one more receiver with its own `seq`
  and replay; and every change a second client needs is broadcast —
  `stream/thread/updated|deleted`, `stream/turn/created` (with the sender's
  `clientTurnId` echo), `stream/approval|question/resolved`. Covered end to end
  by `test/transport/local-control.test.ts`, `test/agents/multi-client-sync.test.ts`
  and, from the other side, the desktop's `bridgeclient` contract test against
  this built bridge.
- **Your own relay** (architecture/02a §5.10, `relay/`) — `RelayService` is the
  one owner: it deploys the relay Worker the bridge ships into the user's
  Cloudflare account through the REST API (`relay/cloudflare.ts`: several PCs
  per Worker by key, the Worker deleted with its last PC, the token never in an
  error), keeps the endpoint as the shared setting `relay` (`BridgeSettings.relay`,
  so a phone paired on the LAN converges on it) and the setup in `relay.json`,
  remembers a token only on request (system keyring), and answers the seven
  `relay/*` methods for every client plus `stream/relay/updated`; `RelayHost`
  keeps the control socket (signed challenge, `allow` list, 30 s keepalive,
  2 s → 60 s backoff, slowest pace after a refusal) and opens one channel per
  phone on `dial`, each running the LAN's secure session. Showing the QR or the
  code mints a one-time relay ticket, and the pairing window now gates the
  relay path too. CLI `uxnan-bridge relay …` asks the running daemon; the token
  is read without echo. Covered by `test/relay/` and, against the real Worker
  on the Workers runtime, `test/transport/relay-e2e.test.ts`. Device run
  still owed — see `relay/FOR-DEV.md`.
- **E2EE transport** — direct-LAN `http+ws` server and relay channels,
  handshake, AES-256-GCM channel, byte-for-byte compatible with the mobile app;
  stable pairing session; mDNS discovery
  (`_uxnan._tcp.local`) with explicit per-IPv4 membership/announcements on
  multi-homed hosts; manual-code pairing (`GET /pair/resolve?code=`); the
  `qr_bootstrap` handshake is gated on an operator-armed pairing window
  (`PairingCodeService.arm`/`isArmed`, `PAIRING_WINDOW_MS` = 5 minutes,
  in-memory) on the LAN and the relay alike — showing the QR or the manual code
  arms it, so a device that can reach the LAN port or the relay cannot
  self-enroll as trusted outside that window; `trusted_reconnect` is unaffected.
- **OS-keychain identity persistence** + single-instance lock.
- **No agent process outlives a bridge killed hard.** Every agent process
  starts through `adapters/spawn.ts`, which records it in
  `~/.uxnan/agent-processes.json` (`adapters/child-ledger.ts`: pid, the exact
  executable + arguments, cwd, start time, the owning bridge's pid and start)
  and forgets it on exit. The daemon (`start`, after it holds the lock, before
  it serves) ends what a `SIGKILL`ed / crashed bridge left behind
  (`adapters/orphan-reaper.ts`): only recorded pids that are still running,
  orphaned (no longer the owner's child) and still running the recorded command
  since the recorded moment — `SIGTERM`, then `SIGKILL` after 3 s on POSIX;
  `taskkill /T /F` on Windows. It logs counts and agent names only. Verified
  live on macOS (2026-09-28): a scratch bridge killed with `kill -9` left two
  `opencode serve` with ppid 1; the next start ended exactly those two and left
  every other `opencode serve` on the machine running.
- **Real Git + Workspace handlers** — path-traversal-safe; working-tree
  checkpoints with **true restore** + retention pruning; `git/revert`,
  `git/deleteBranch`, `git/removeWorktree`, `workspace/exists`,
  `workspace/browseDirs`.
- **Conversation engine** — threads / turns + streaming, per-thread
  `Message.usage`, and the ordered `Message.segments` interleave (text runs,
  thoughts and work-log/diff/tool blocks in production order) — the one place
  a step or a thought lives (`Message.blocks` and `Message.thinking` are gone)
  — so a `turn/list` re-sync renders the work log, reasoning included, inline
  with the response.
  Parallel-activity blocks (e.g. a Claude Code subagent's tool landing while the
  main text streams) are flagged `beforeText` and slotted BEFORE the open text
  run — in the store and on the `stream/content/block` wire — so a text run is
  never severed mid-word, live and re-synced order always match, and subagent
  text/usage never folds into the main message.
  Native assistant envelopes from Codex, Claude and pi are separated by durable
  `assistant_response_boundary` blocks; terminal text is reconciled additively,
  so an agent's final item cannot erase progress/commentary already shown.
- **Bounded conversation store** (plans/046 phase 1, architecture/02a §5.8.3) —
  a conversation is `threads/<id>/thread.json` + one file per turn + an
  append-only journal for the turn in flight. A streamed event appends one line
  (~0.1 ms, from ~130 ms on a real 46 MB conversation); a start reads only the
  indexes (5 ms, from 474 ms and ~316 MB of heap on the real 73 conversations);
  turns load on demand into a 64 MiB cache that never drops a conversation being
  streamed into; a crash's journal is replayed on the next start; each step is
  stored once, in `segments` (an older layout's `blocks` are folded in when it
  converts). Older layouts convert once and
  are kept aside (`threads.v1/`, `threads.json.migrated`). `turn/list` skips
  re-reading a native transcript file whose size and mtime did not change
  (OpenCode, read over HTTP, is still read each time). Guarded by
  `test/conversation/thread-store-budget.test.ts`.
- **Bounded pages** (plans/046 phase 2, architecture/02a §5.8.3 *What a page
  carries*, 02b §1.5 *Historial acotado*) — `turn/list`, `turn/read` and
  `stream/turn/created` serve each reply summarized (`summarizeTurn` in
  `shared`): prose whole, each run of steps (thoughts included) one `work`
  segment; `turn/list` fits 1 MiB (newest turns first, `offset`).
  `turn/steps` / `turn/step` serve the detail on demand;
  `stream/content/block` carries a step's preview and its stored `index`
  (`ThreadStore.blockIndex`, computed before the write). Every response larger
  than one local-control frame is answered `-32011` (`HandlerRouter`). The real
  46 MB conversation's newest page went from 46 MB to 1.0 MB. The desktop and
  phone still read the old shape — their move is phase 3/4
  (`uxnandesktop/FOR-DEV.md`, `uxnanmobile/FOR-DEV.md`).
- **Conversation naming** — a thread is no longer labelled with the first ~72
  characters of its opening message (two conversations that start with the same
  phrase were indistinguishable). No agent CLI exposes a title — every one of
  them leaves that to its own client — so the bridge names its own: provisional
  from the opening message, then the agent writes a real one once the first turn
  has an answer, as a **one-shot with no session id** (nothing enters the
  thread's history) on the agent's **cheapest** model. Wired for all seven
  agents, **six verified live**; a generated title never overwrites one the user
  chose (`Thread.titleSource`), and `stream/thread/updated` converges every
  client. The bridge sets the provisional name itself when the first turn is
  stored, and asks for a generated one after any completed turn while the name
  is provisional (at most twice). Best-effort throughout: a failure keeps the
  provisional name.
- **Per-thread message queue** — a `turn/send` arriving with a turn in flight is
  queued (status `queued`) instead of clobbering it, and drains automatically on
  completion; run options are frozen at queue time; the queue holds after a stop
  or a failure until `queue/resume`/`queue/clear`; `turn/cancel` on a queued turn
  marks it `cancelled` without ever reaching an adapter; capped at 10; live state
  surfaced on `turn/list` + `stream/queue/updated`, and turns left `queued` by a
  previous run are cancelled at startup. This is also what enforces one turn per
  thread — the bridge previously started a second turn on top of the first.
- **Mid-turn delivery, at the end of the agent's step** — a follow-up sent
  while the agent works always waits in the queue (editable, cancellable,
  sendable now — the first one too). Where the agent's CLI has an input channel
  while it works, the first queued message goes to it when the step it is in
  ends (`#deliverAtPause`, marked `deliveringTurnId` and no longer cancellable
  only for that hand-over) and is placed when the agent reads it — Claude Code
  by its echo, the others on acceptance; the running turn ends there and the
  new one carries the rest of the agent's run (`#handOff`), so the answer shows
  under the message it answers. `queue/sendNow` while a turn runs stops it and
  runs that message next, on every agent (`#sendNextAfterStop`); OpenCode
  reports a stop only once its server closed the run. Live-verified
  (2026-10-01, all seven agents, both paths) for **Claude Code** (`--input-format stream-json`, prompt
  and follow-ups on an open stdin), **OpenCode** (1.x: `prompt_async` on the
  busy session; 2.x: `delivery: "steer"`; an accepted steer is waited for to
  its second idle), **pi** (`--mode rpc`, `steer` command, taken on its ACK)
  and **Codex** (`turn/steer`). A turn ending while a steer is in flight waits
  for its answer first. Antigravity, Zero and Grok have no such channel and
  keep waiting — Zero's own TUI behaves that way too. Advertised as
  `features.midTurnDelivery` + per-agent `AgentCapabilities.steering`, and every
  refusal falls back to the queue, so a message is never lost.
- **Claude Code turns end exactly** — every message is written with a `uuid`
  and echoed as the CLI reads it (`--replay-user-messages`); a `result` ends
  the turn only once none is unread, so a wake-up the CLI runs on its own no
  longer closes the user's turn. An exit without an answer, before reading a
  message, or because the bridge is stopping fails the turn with its own text
  and the tail of the CLI's stderr.
- **7 active real agents wired** — OpenCode (default), Claude Code, Codex, pi,
  Antigravity (Google's `agy`), Zero, and Grok. Each active integration drives
  its **official local CLI** with
  `shell:false`, parses the native stream, and emits structured
  `stream/content/block` events (command / diff / tool) plus
  `stream/thinking/delta` (reasoning). **Claude Code** spawns one process per
  turn (`claude -p --resume`); **pi** and **Antigravity** keep **one resident
  process per thread** (`pi --mode rpc` / `agy --input-format stream-json`,
  one turn at a time on an open stdin — no per-turn cold start, torn down after
  24 h idle, on a spawn-argument change, on cancel, or when the thread is
  archived / deleted); the
  server-based adapters run a local server process instead — **Codex**
  JSON-RPC over `codex app-server` stdio (one process per turn: Codex holds a
  single writer per thread, so the bridge lets go between turns and the same
  conversation opens in the Codex app — see
  [`docs/agents.md`](docs/agents.md)), **Zero** and **Grok** JSON-RPC over the
  Agent Client Protocol (`zero acp` / `grok agent stdio`, NDJSON over stdio —
  reusing the Codex NDJSON transport, with **real `session/request_permission`
  approvals**), and **OpenCode** HTTP + SSE over `opencode serve` (loopback) —
  OpenCode 1 and 2 alike: one adapter over a protocol client per major version,
  picked by `opencode --version` (`docs/agents.md` → *OpenCode 1 and OpenCode
  2*), validated live on 1.18.32 and 2.0.16. No further agent is planned right
  now.
- **Context compaction markers** — real native signals from Codex, Claude,
  OpenCode and pi are normalized into durable `compaction` content blocks.
  Zero/Grok ACP and Antigravity expose no trustworthy signal, so no event is
  inferred for them.
- **Per-thread agent/project selection** + per-project agent/model pins
  (`projectAgents` config); per-model run-option knobs advertised on
  `agent/models`; per-turn token usage on `stream/turn/completed`.
- **Agent commands** — `agent/commands` + `turn/send` `command`, for every
  wired agent, each asked on the surface the bridge drives: Claude
  (`initialize`), Codex (`skills/list` + `compact` + `~/.codex/prompts`),
  OpenCode (its server, v1 and v2), pi (`get_commands`), Antigravity
  (`agy -p /skills`), Grok (a session's `available_commands_update`, with a
  short session of its own for a new folder) and Zero (the skills its runs
  can load). Run natively, except Codex's custom prompts and Zero's skills,
  which the bridge expands into a prompt (`docs/agents.md` → *Agent commands*).
- **Full thread lifecycle** — `thread/rename|archive|unarchive|delete`.
- **Plug-and-play folder browsing** — `workspace/browseDirs` with a
  `browseRoots` config.
- **Cross-worktree file-link resolution** — `workspace/resolveFileLink` turns a
  path an agent cited into the viewer's `cwd + path`, picking the target's own
  Git root when the file lives outside the conversation's worktree.
- **Managed worktree locations** — `git/createWorktree` no longer requires a
  `path`: without one the bridge places the worktree itself
  (`git/worktree-location.ts`), under the same layout the desktop resolves in
  `worktreeloc.rs` — by default `<home>/uxnan/worktrees/<repo>/<branch>`,
  switchable per install (`worktrees` config) to the legacy
  `<repo>--<branch>` sibling or to a root of the operator's own. The group is
  measured from the repository's **main** worktree, branch names are folded into
  folder names valid on every OS, a taken destination takes the next free
  suffix, and two projects sharing a folder name get separate groups (one pinned
  digest, identical on both sides). Advertised as `features.managedWorktrees`;
  the ones the bridge placed are recorded in `managed-worktrees.json`.
- **Sealed push through the push gateway, 2026-12-06** (architecture/02a
  §5.9.5, §5.10.2; `docs/push-notifications.md`) — the only push path, the same
  for npm and Desktop-bundled bridges (`firebase-admin` is gone). Each phone
  registers its token and an X25519 `pushKey`; every push is sealed to that key
  (`push/push-seal.ts`, pinned to `shared/test/vectors/push-seal-v1.json`) with
  the conversation, agent, project and a short preview, and posted, signed with
  the bridge identity, to the gateway (`push/push-gateway-client.ts`; learns
  the gateway's clock on `clockSkew`). Pushes a turn's end, once per request an
  agent waiting on the person, and a `resolved` push that takes a "needs you"
  notification back once the request is settled anywhere
  (`AgentManager.onInputResolved`). A token the gateway calls gone is dropped;
  registrations persist across restarts (`push-state.json` v2), prune on
  untrust. The published gateway is deployed (`DEFAULT_PUSH_GATEWAY_URL`);
  `pushGatewayUrl` points a self-built app at its own. Tested against the real
  gateway Worker on workerd and, with a made-up token, against the deployed one;
  **not yet verified on a device** (needs a phone with the app).
- **Sanitized per-agent `auth/status`** — never tokens; login detected by
  auth-file existence only.
- **Interactive approval intake** — Echo demo + Claude Code over its stream-json
  `can_use_tool` control requests + Codex via the `codex app-server` turn protocol + OpenCode via
  `opencode serve` `permission.asked` + Zero and Grok
  via ACP `session/request_permission`; all routed through one `requestApproval`
  round-trip, validated end-to-end. A request has **no clock**: it waits until a
  person answers, the agent withdraws it, or the run ends (then `withdrawn`), and
  its outcome is stored on the card — measured 12/30-minute holds on every agent
  with an ask surface (`docs/agents.md` → *How long a request can wait*).
- **Attachments in the sentence** — each image and file reaches the agent
  where the person put it: a numbered label at its marker and a note mapping
  every label to its file, written into the directory the CLI actually runs in
  and referenced relatively; Claude Code, Codex, OpenCode, pi and Zero also get
  each image as their CLI's own input right after its label. Measured live:
  Claude, Codex, OpenCode 2, pi, Zero (vision models), Grok and Antigravity
  attribute two images to the right parts of one sentence 4/4 or better; see
  `docs/agents.md` → *Attachments in the sentence*.
- **Native-session `turn/list` convergence** for Claude, Codex, OpenCode, pi,
  Zero and Grok. Every idle read merges completed native-only turns into the
  bridge store (skipped while a transcript file and the thread are unchanged); OpenCode uses its official local server endpoint and the other
  agents use their persisted transcripts. A row already imported is refreshed
  in place rather than imported again, and a turn the bridge closed before any
  reply takes the transcript's reply in its own place (`fillEmptyReply`).
  **Native-history watcher** (plans/046 phase 4b, architecture/02a §5.8.8,
  `src/conversation/native-history-watcher.ts`): a `turn/list` keeps its thread
  watched for the client that read it (15 min after the last read, while it
  stays connected); every 2 s each watched thread with no turn in flight costs
  one `stat` (OpenCode a read every 10 s), and a merge that changed the stored
  turns — the watcher's or one inside `turn/list` — is broadcast as
  `stream/history/changed { threadId, rev }`. Idle (no timer) with nothing
  watched; started and stopped with the bridge. The clients still have to
  re-read on it and drop the phone's 3 s poll (desktop + mobile, same plan).
- **Bridge control** — `bridge/status` (real `relayConnected`),
  `bridge/removeTrustedDevice` (revokes, closes the phone's live connection on
  any route, drops its catch-up log and push registration),
  `bridge/disconnectPhone` (closes the live connection, keeps the log),
  `bridge/trustedDevices`, `bridge/connectedPhones`, `bridge/generatePairingQr`.
- **Phone transport hardening** — requests on one connection run concurrently
  on the shared `RequestLanes` (ordered per thread, per working-directory
  write and for notifications/settings; at most 16 at once; the heartbeat
  never waits); a stranger on the LAN port gets a 64 KiB frame cap, 15 s to
  finish the handshake and one of 16 unauthenticated slots; every socket's
  unsent backlog is capped at 64 MiB; `ready` names the bridge run
  (`bridgeInstanceId`) and says when catch-up has a `gap`; a retried
  `turn/send` with the same `clientTurnId` answers with the turn it made.
- **Keep awake** — while any turn runs, `uxnan-bridge start` holds an
  idle-sleep inhibitor (`caffeinate` on macOS, `systemd-inhibit` on Linux,
  `SetThreadExecutionState` through PowerShell on Windows; 2 h cap). Whether
  to is the shared setting `keepAwakeWhileWorking` (on by default), followed
  live; the phone and the desktop show the same switch, and the desktop
  holds its own for its terminal agents while it is on. Verified on macOS;
  the Linux and Windows helpers are exercised only through an injected
  spawner.
- **Push privacy** — the push gateway, FCM and APNs carry a token and
  ciphertext sealed for one phone; nothing they can read.
- **Durable global profile metrics** — the version-2 `metrics.json` ledger keeps
  conversations, message/day buckets, reported tokens, sessions and Git actions
  independently of mutable thread deletion; startup backfills legacy threads,
  complete same-PC export/import is idempotent, and five rotating local
  generations recover an unreadable primary.
- **Autostart** (`install-service` / `uninstall-service` per platform, never
  elevated), file logging with secret redaction, and the
  `start`/`stop`/`status`/`qr`/`code`/`install-service` CLI.

## Profile metrics

- [ ] **Per-phone activity profiles.** The implemented ledger is deliberately
      global per bridge PC: every authenticated phone receives the same complete
      PC snapshot. Individual profiles would enable personal stats on a shared PC
      and clean multi-phone comparisons, but they also require attributing every
      conversation/turn/token/session/Git row to a stable profile. Implement this
      in `src/metrics/metrics-store.ts` and the `metrics/*` handlers only after a
      separate profile identity and explicit recovery/rebinding flow are designed.
      Do **not** use IMEI/Android ID/IDFV or clone the phone's Ed25519 transport
      identity: hardware/platform ids are restricted and unstable, while copied
      trust keys would weaken revocation. The change will need ledger migration,
      authenticated device-to-profile mapping, lost/reinstalled-phone recovery,
      revocation behavior, `shared/` contract additions, and mobile UI/aggregation
      rules. See the inline `FOR-DEV:` marker beside `MetricsEvents`.

## Transport & connectivity

- [ ] **Bind LAN `qr_bootstrap` to a pairing-code proof.** The armed pairing
      window (`server-handshake.ts`, gated on `PairingCodeService.isArmed`) stops
      a reachable device from self-enrolling *outside* the window, but during the
      window any device that reaches the LAN socket still qualifies — it isn't
      required to prove it actually holds the QR/code. Closing that gap needs a
      phone-computed `pairingProof` (e.g. `HMAC-SHA256(pairingCode,
      serverNonce||clientNonce)`) added to `clientAuth`, verified constant-time on
      the bridge before `trustStore.upsert`. **Not done yet** because the mobile
      app has no path to carry a pairing code that far: `ManualPairingService`
      only uses the code to call `GET /pair/resolve` and returns the resulting
      `PairingPayload` — the code itself is discarded before
      `SessionCoordinator.processPairingPayload`/`SecureTransportLayer.performHandshake`
      run, so there's nothing to thread into a proof for the manual-code flow.
      Worse, the QR-scan flow (the primary pairing path) never carries a code at
      all — `PairingPayload` has no such field — so a phone that pairs by
      scanning has no shared secret to compute a proof from under the current
      wire contract. Landing this needs BOTH: (1) mobile-side plumbing to retain
      the code past the initial resolve call, and (2) very likely a `shared/`
      change to embed an equivalent secret in the QR payload too (so QR-scan
      pairing isn't left out), which is its own independently-reviewable change.
      See the `FOR-DEV:` marker in `server-handshake.ts` (`qr_bootstrap` branch).
- [ ] **Key rotation / keyEpoch advance** — blocked on a mobile trigger. (Seq-based
      catch-up on reconnect is done end-to-end; only key rotation remains.)
- [ ] **Per-direction HKDF session keys** (would retire the AAD direction byte).
      Today one derived key serves both directions, and reflection is prevented by
      binding a direction byte into the envelope AAD (`buildEnvelopeAad`, spec
      §5.9.1). Deriving a distinct key per direction is the cleaner primitive: it
      makes reflection impossible by construction instead of by a bound field, and
      removes the `ChannelRole` parameter that currently exists only so tests can
      stand up a direction-correct counterparty. Deferred, not forgotten — it
      changes key derivation on BOTH sides, so it needs a coordinated
      bridge+mobile change and another `SECURE_PROTOCOL_VERSION` bump.
- [ ] **Reverse-direction cross-language crypto vector.** The committed AAD interop
      vector proves **Node-encrypt → Dart-decrypt** only. `EnvelopeCrypto.encrypt`
      already accepts a fixed `nonce:` for tests, so a Dart test that encrypts the
      same inputs and asserts the exact ciphertext/tag would close the loop in one
      test. Low effort, meaningful coverage — the two sides being mutually
      undecryptable is the single worst failure mode of this transport.
- [ ] **Bind the LAN server to chosen interface(s)** — today it binds all
      interfaces (good for Tailscale). Advertised hosts already EXCLUDE host-only
      virtual adapters (Hyper-V/WSL/Docker/VirtualBox/VMware) via
      `isVirtualInterfaceName` in `local-hosts.ts`, so the phone no longer burns a
      connect timeout on a dead `172.x` virtual-NIC address. Remaining (optional):
      let the user restrict which interfaces are *served* (bound), and let them
      whitelist an unusual advertised address the name-based filter would skip.

## Handlers

- [ ] **`git/createPr` is GitHub-only.** It runs `gh pr create`, so the phone cannot
      open a merge request on a GitLab project (the desktop can, through its
      provider-neutral layer). **Where:** `src/git/git-service.ts` `createPr` — resolve
      the provider from `origin` the way `uxnandesktop/src-tauri/src/source/` does and
      run `glab api … merge_requests` for GitLab. **Why deferred:** the desktop's
      GitLab support landed first; the phone has no GitLab-aware screen yet.

- [ ] **Checkpoints on an unborn branch** — `capture` requires at least one commit
      (no HEAD → `-32003`). Support checkpoints on an unborn branch if a use case
      appears. Low priority.
- [ ] **Interactive approvals — pi gap.** pi's headless mode (`pi -p --mode json`)
      runs tools autonomously and emits tool events only **after** the tool ran — no
      pre-tool channel to gate them, so pi surfaces `autonomous: true` (chip + banner)
      instead of approvals. Echo + Claude (stream-json `can_use_tool`) + Codex (`app-server`) +
      OpenCode (`opencode serve` `permission.asked`) +
      Zero (`zero acp` `session/request_permission`) all have real per-action
      approvals. Real pi approvals would need its `--mode rpc`
      (two-way, adapter refactor); revisit when pi ships a stable pre-tool channel on
      a headless entry point.
- [ ] **Attachments in the sentence — OpenCode 1.x not measured live** (plan 047;
      `docs/agents.md` → *Attachments in the sentence*): `prompt_async` `file`
      parts between the text parts (`openCodeV1Parts`,
      `src/adapters/turn-input.ts`) are unit tested, but only 2.x is installed —
      run the two-image matrix on a 1.x server. Also open: add
      `.uxnan-attachments/` to a recommended `.gitignore` (cleaned per turn, but a
      crash mid-turn could leave one).
- [ ] **`auth/login` / `auth/logout`** — still stubs (driving a CLI's interactive
      login/logout). `auth/status` is done (sanitized, file-existence heuristic). An
      authoritative `requiresLogin` would run the CLI's own `whoami`/auth command
      instead of the heuristic (slower, per-CLI).
- [ ] **Uxnan Desktop's tools, views and shared links for Zero** — Claude Code,
      Codex, OpenCode, pi, Antigravity and Grok are wired and verified live
      (`docs/agents.md` → *MCP servers for every run*). Zero 0.10.0 is not
      reachable, measured precisely on 2026-12-06: `zero acp` ignores ACP
      `mcpServers` and advertises no `mcpCapabilities`; a stdio MCP server in a
      session gets `EPERM` on loopback; but Zero does reach an **HTTP** MCP
      server declared in its own user config (`mcp.servers.<name>`), calling
      its tools from `zero acp`. That config takes the URL and the headers
      **literally** — no `${VAR}` expansion in either — so wiring it means the
      bridge's per-start port and bearer token on disk in Zero's config, which
      the token rule forbids, and a dead entry prints `[zero warning] MCP server
      … unavailable, skipped` into every reply. Decision for the maintainer:
      accept a per-run `XDG_CONFIG_HOME` config (0600, in the bridge's own
      state, removed when the run ends) for Zero only, or wait for Zero to
      expand the environment in its MCP entries or to honor ACP `mcpServers`.
      The same block keeps **agent views** and **`share_publish`** off Zero.
      Marker: `src/adapters/zero-adapter.ts`.
- [ ] **Blocks, seen in the real apps** — measured live through a scratch
      bridge and drawn in a desktop-host emulation (`docs/agents.md` → *Agent
      views*), but not yet looked at in the installed desktop app or on a
      phone. Unblocked by the maintainer's review on a device.
- [ ] **More bundled view libraries** — `src/views/view-libraries.ts` ships
      Chart.js only. A diagram library is the obvious next one, but Mermaid
      (122 MB unpacked) is too large to ride in the bridge package and in every
      view that uses it. Unblocked by a small, permissively licensed diagram
      renderer, or by serving shared libraries from the clients instead of
      inlining them per view.
- [ ] **Views that load from declared domains** — pages have no network at
      all. The open MCP Apps standard lets a page declare the domains it loads
      from (`_meta.ui.csp`) for the host to show and the person to approve;
      that is needed anyway to host third-party MCP Apps. Build both together:
      `src/views/` (CSP per view), the desktop's `uxnan-view` scheme and the
      phone's WebView. Deferred by the maintainer's choice of no network by
      default (2026-10-08).
- [ ] **Desktop embedded-mode IPC** — `src/handlers/desktop-handler.ts` serves
      only `desktop/attach` / `desktop/detach` (the desktop's tools for bridge-run
      agents, local channel only); nothing for an embedded sidecar exists. This is
      the bridge half of the desktop's **Phase 6** (embedded sidecar + mobile
      pairing); see `uxnandesktop/architecture/02e-bridge-integration.md`. Unbuilt
      on both sides.

## Conversation history

- [ ] **Native-session history — order inside one transcript line.** The
      readers in `session-history.ts` keep each line's prose and thoughts in
      their order (`RawMessage.segments`, `ReplySegments`), and OpenCode's and
      Codex's steps too; but a Claude Code or pi step is paired with its result
      only on a later line, so it lands after its line's prose and thoughts. A
      line whose content interleaves text and tool calls (`text`, `tool_use`,
      `text`) loses that inner order — rare, since Claude Code writes one
      content block per line and pi puts its tool calls last. Hold the step's
      place when its call is read and fill it when its result is. See the
      `FOR-DEV:` marker in `attachBlocksToLastAssistant` (`session-history.ts`).

- [ ] **A fork keeps its agent's own memory.** `thread/fork` copies the
      messages and drops the native session (two conversations must never write
      into one transcript); since 2026-10 its first message carries a budgeted
      selection of the history (architecture/02a §5.8.21), so the agent knows
      what happened — but from a summary-sized selection, not its own session.
      Forking the native session would keep everything, per CLI:
      `claude --resume <id> --fork-session`, Codex app-server `thread/fork`,
      OpenCode's session fork route, ACP `session/fork` where Grok/Zero offer
      it, and whatever pi and `agy` have — each measured on the surface the
      bridge drives before it is wired (none is yet). Where:
      `ThreadStore.transferThread` (strategy `fork`) records the source
      session, and a new optional adapter step forks it on the fork's first
      turn, which then needs no selection. See the `FOR-DEV:` marker there.

## Agent adapters

- [ ] **A titling model for what no record names.** The naming errand follows one
      rule for every agent (`docs/agents.md` → *Naming a conversation*): its
      cheapest model when the CLI can name one (Claude Code, Codex, Antigravity),
      else the model the conversation — or, for a native session, the session
      itself — ran on, else the default. The session's own model is read for
      OpenCode 2, pi, Grok and Zero; **OpenCode 1's listing carries none**, a
      terminal tab has none, and **Grok produced no title** on 2026-10-31 (the
      account's free usage limit), so only its `-m` flag is confirmed. Those
      still fall to the CLI's default, which can have no credit; a titling model
      in daemon config would cover them.
- [ ] **OpenCode 1's naming run still leaves an untitled session behind**, and
      the desktop's twin (`uxnandesktop/src-tauri/src/convtitle.rs` → the
      one-shot runner) does not set `$PWD` or a bridge-owned `--title` for
      OpenCode at all. The bridge hides what it finds by reading the session's
      first message (`SessionTitles.isErrand`), so they are not listed, but the
      leftovers stay in OpenCode's own picker. Only OpenCode 2.2.0 was run here
      (`--title` and `$PWD` fix it there); 1.x has no binary on this machine.
- [ ] **Per-model run options — phase 4 (fast-mode / context variants).** Phases 1–3
      are DONE (reasoning effort wired per agent + the per-model option schema in
      `shared/` `agent/models` + the mobile data-driven renderer). Phase 4 is fast-
      mode / context-window variants as opt-in knobs **only where a real CLI flag
      exists**. Validated: Claude has **no** fast-mode/context argv flag, Codex/pi
      have no fast mode — so there is little to wire today. Keep the option schema
      forward-compatible (unknown `kind` ignored by the phone) and only advertise a
      knob that maps to a real flag.
- [ ] **Zero token usage** — the Agent Client Protocol carries no per-turn
      token/context usage over ACP — but it records one per turn in its own session
      store, which `readZeroUsage` now reads, so `reportsContextUsage:true`. The
      phone shows no context meter for Zero. Read usage from `zero usage` (or Zero's
      on-disk session store) and emit `usage` on `stream/turn/completed` so the meter
      lights up. See the `FOR-DEV:` marker in `zero-adapter.ts`.
- [ ] **Interactive `ask_user` for Zero** — Zero's `ask_user` tool is **non-interactive
      over ACP**: Zero's ACP agent (`internal/acp/agent.go`) wires no `OnAskUser` handler,
      so the loop auto-completes the call with "proceed with your best assumption" and
      never routes it to the client. The bridge therefore can't turn it into the
      interactive question card (the way OpenCode's `question` tool works); it only
      renders the questions legibly (`acp-tools.ts` `formatAskUser`). Making it
      answerable needs Zero to route `ask_user` to the ACP client (an **upstream** change,
      e.g. a vendor `_zero/ask_user` request or reusing `session/request_permission`);
      once it does, wire it into the existing `requestQuestion` round-trip.

### Adding the next agent (recipe — do these one by one)

**Step 0, before any code: pick the surface and write it down.** Every CLI has
several headless surfaces and they do not behave alike — one may stream token
usage while another reports none, and an on-disk store can record something the
driven surface never emits. Choose the surface deliberately, then add its row to
[`docs/agents.md`](docs/agents.md) → *Drive surface* (surface, transport/framing,
whether it reports usage) **in the same change set**. Validate every claim by
running the adapter and reading what it emits — two shipped "fixes" were
validated against a surface the bridge does not drive, and did nothing.


Pick the template that matches the CLI's headless surface. For a **resident
process per thread** (the CLI reads one turn at a time from an open stdin) copy
`pi-adapter.ts` or `antigravity-adapter.ts`; for a **one-shot per-turn CLI**
(spawns once per turn) copy `claude-adapter.ts`; for a **long-lived server** with
a pre-tool approval channel copy `codex-adapter.ts` or `zero-adapter.ts` (JSON-RPC over
stdio) or `opencode-adapter.ts` (HTTP/SSE over `opencode serve`).

1. Run the real CLI by hand once and capture a turn's machine-readable stream
   (a `--json|--format json` one-shot, or the server's event stream). **Watch for
   stdin:** a one-shot CLI hangs on an open stdin pipe — spawn with
   `stdio:['ignore','pipe','pipe']` unless the CLI genuinely reads a stream
   (`stdin: 'pipe'`). **Watch for the session id too:** the same CLI can announce
   it on one surface and not another (pi's `-p --mode json` emits a `session`
   event, its `--mode rpc` does not — ask `get_state`), and a flag that looks
   client-owned may not be (`agy --conversation` refuses an unknown id).
2. Copy the closest template; adjust the args/request builder (subcommand, model
   flag, session/continue flag, cwd) and the event parser for that CLI's shape.
   Keep `shell:false` and pass the prompt as an argv element / request body (no
   injection).
3. Register it in `startBridge` with display metadata + availability. Then wire it
   into `agent/models` (discovery), the `*-tools.ts` block mapper (structured
   content), `SessionHistoryReader` (native-session `turn/list` convergence), and approvals if
   the CLI exposes a pre-tool channel.

- [ ] **Antigravity native-session history** — `agy` exposes no history/export
      command and its `~/.gemini/antigravity-cli/conversations/<uuid>.db` stores
      opaque step payloads, so `SessionHistoryReader` deliberately does not infer
      messages from it. The same goes for
      `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl`,
      which holds the model's reasoning text (`thinking`) that the driven
      stream-json surface never emits — a contributed transcript poller was
      removed on review for exactly this reason (see `AGENTS.md`, *never validate
      an adapter against a surface the bridge does not drive*). Revisit only if
      Antigravity exposes a stable supported transcript API or documented payload
      schema (or emits reasoning on stream-json); do not reverse-engineer
      brittle blobs into user-visible history.

## Daemon lifecycle & ops

- [ ] **The orphan reap, live on Linux and Windows.** Recording and reaping
      (`adapters/child-ledger.ts`, `adapters/orphan-reaper.ts`) are covered by
      unit tests on every platform's parser and kill path, and run live on
      macOS only. Still owed: a hard-killed bridge on Linux (`ps` from procps;
      a systemd `--user` service may make the orphan's parent a subreaper, not
      init) and on Windows (PowerShell `Get-CimInstance`, `taskkill /T /F`),
      ideally from the *Smoke — platforms* workflow. Marker: `inspectProcess`.
- [ ] **Log size-rotation + retention** — `createFileLogger` does daily rotation +
      secret redaction; add size-based rotation + pruning of old log files.
- [ ] **Agent updates: the paths not run live** (`agents/agent-updates.ts`).
      The CLIs' own update commands (Claude Code, Codex, OpenCode, pi,
      Antigravity, Grok native installs), any install on Windows or Linux, and
      the Homebrew / WinGet detection are covered by unit tests only: running
      them would have changed the maintainer's own CLIs. Unblocked by a scratch
      machine or the next real release of each CLI.
- [ ] **The self-update's last live paths.** Run live on every platform by the
      *Smoke — platforms* workflow (2026-09-27): systemd `--user` on Linux, Task
      Scheduler on Windows and launchd on macOS each update to the newest
      published bridge and come back as the service, once; on Linux and macOS a
      read-only prefix fails the update and leaves the old bridge serving and
      saying why. Still owed: a **refused** update (a turn running) as a live
      service, and the Windows **Startup-folder** fallback (a machine where Task
      Scheduler is not available). Marker: `runSelfUpdateHelper`.

## Packaging — npm publish readiness

`bin`/`files`/`engines`/`repository`/`prepublishOnly` are set on the published
packages (`@uxnan/shared`, `uxnan-bridge`; `uxnan-relay` is private and ships as
the bridge's `dist/relay-worker/`),
and `.github/workflows/release-npm.yml` automates the tag-driven publish. The
**first publish shipped** (`0.0.1-alpha.20260627`, `alpha` dist-tag) — the workflow
pinned `@uxnan/shared` to the exact version at publish time, validated by the
successful run. Remaining post-publish hardening:

- [ ] **Packed-install smoke** — `npm pack` each package, `npm install -g
      ./uxnan-bridge-*.tgz`, run `uxnan-bridge qr`.
- [ ] **Executable bit** — ensure `scripts/*.sh` keep their executable bit on the
      packed tarball.

## Ops / nice-to-haves

- [ ] **CLI version-update notice** — on startup compare `BRIDGE_VERSION` against the
      npm registry and print an upgrade hint (no auto-update; silent when offline).

## Agent CLI drift — follow-ups (2026-12-05)

What the 2026-12-05 pass against the installed CLIs (claude 2.1.336, codex
0.172.0, opencode 2.4.3, pi 1.7.0, agy 1.5.25, grok 1.0.104, zero 0.10.0)
measured and did **not** finish. Each is open work, not a defect of what shipped.

- [ ] **Claude Code `model_fallback` / `model_refusal_fallback`** are dropped as
      `other` (their payload was not captured; `system/api_retry` is shown).
      Capture one, then show it like the retry line. Also decide, before 2.1.337
      reaches users, whether to set `CLAUDE_CODE_DISABLE_UNCHECKED_ACTIONS_ERROR=1`
      for *Approve for me* (`claude -p` then ends `is_error` when auto mode could
      not check an action) or to word that failure.
- [ ] **Claude Code: the control requests the adapter never sends** (`interrupt`,
      `set_permission_mode`, `set_model`, `get_context_usage`, `side_question`)
      would give a stop that keeps the session warm and exact context usage; and
      its auto-compact window is moving to ~400K on 1M models (`--autocompact`),
      so the context ring (divided by `modelUsage[model].contextWindow`) can
      read 40% when compaction fires. Needs a design: today it is one process
      per turn.
- [ ] **Codex's title model** (`CODEX_TITLE_MODEL`, `gpt-5.6-luna`) is listed as
      the *Legacy fast model* now; `gpt-6-luna` is the default. It still works;
      moving it needs the naming quality re-measured.
- [ ] **Antigravity's second surface, `agy acp`** (inline images, per-action
      `session/request_permission`, `autoReview`, `session/fork`, context-window
      updates; `initialize` read on 1.5.25) would give the only agent without
      access modes or images both. By the one-layer rule it would *replace* the
      stream-json adapter, so it is a decision, not an addition: measure it on
      a real turn (does it carry reasoning text and per-call usage?) first.
- [ ] **Smaller native surfaces not used yet:** Codex `item/autoApprovalReview/*`,
      `thread/goal/*`, `thread/queue/changed`, `requiredHumanApproval`; OpenCode
      `prompt.delivery: "queue"` + the session inbox and
      `session.retry.scheduled`; pi `get_session_stats`, `compact`, `follow_up`,
      `abort` instead of killing the process.

## Access modes — follow-ups (2026-12-06)

- [ ] **Grok and Zero were not re-driven after the shared `accessMode` landed.**
      Their mode mapping did not change (`permissionFor` in
      `src/adapters/grok-adapter.ts`, `ZERO_MODES` in
      `src/adapters/zero-adapter.ts`), but the one-turn probe of
      `docs/agents.md` → *Access modes* (a file inside the project, one outside)
      could not run: Grok's free tier answered *Rate limited*, and `zero acp`
      answered *auth error: your API key is missing or invalid* for its
      configured provider. Re-run both once Grok's allowance resets and Zero's
      provider answers; record the result in that section.
- [ ] **Zero's model picker shows only the configured model** on this machine:
      `zero providers models openrouter --json` fails inside Zero (*decode
      models response: cannot unmarshal object into … reasoning of type bool*),
      so `listModels` falls back to the provider's own model. A Zero bug, not
      the adapter's; re-check on the next Zero release.

## Turn checkpoints and usage limits — follow-ups (2026-12-05)

- [ ] **Usage limits seen live on four more agents.** Seen from real failures,
  through a scratch bridge's `turn/send` (2026-12-05 and 2026-12-06): Claude
  Code (a transcript), Grok (`Rate limited`, and its spent free allowance
  `subscription:free-usage-exhausted`) and pi (an OpenRouter 402, OpenRouter's
  upstream 429, Ollama Cloud's no-credit 402) — the last two of those were
  missed by the classifier and are fixed. Not seen: Codex (`codexErrorInfo`),
  OpenCode 2 (`provider.*` error types), Antigravity and Zero, read from each
  CLI's own code and pinned by `test/agents/usage-limit.test.ts`; Zero's only
  failure so far was a rejected key, correctly not a limit. Confirm each
  against a real limit on its driven surface and correct the table in
  `docs/agents.md` → *Usage limits*. OpenCode 1 is not installed here.
  Site: `FOR-DEV:` in `src/agents/usage-limit.ts`. Unblocked by: hitting a real
  limit on each plan (it cannot be produced without spending quota).
- [ ] **A reset for the agents that do not say one.** Antigravity, Grok and
  Zero (and OpenCode 1) give no reset time, so their card offers only
  "continue with another agent". The plan windows `agent/usageStats` already
  reads know when each resets; take the soonest exhausted window's reset for
  that agent. Site: `AgentManager#recordUsageLimit`. Why deferred: reading a
  window starts the CLI; it needs a cached reading, not a fresh one per
  failure.
- [ ] **Turn checkpoints for desktop terminal agents.** The bridge snapshots
  only turns it drives; an agent in a Uxnan Desktop terminal has turn hooks
  (`UserPromptSubmit` / `Stop`) but no snapshot, so its turns have no changes
  or undo. Site: `FOR-DEV:` in `src/agents/turn-checkpoints.ts`. Unblocked by:
  a local-channel method the desktop's hooks call at a terminal turn's start
  and end.
- [ ] **Rewind the conversation with the files.** Undo puts back files only;
  the agent still remembers the turn. A fork of the agent's session at that
  turn (where the CLI can) or a new session seeded from the history before it
  is the next step. Unblocked by: a per-agent rewind capability.

## Known issues

- [ ] **Claude fast mode is not priced (a 2x under-estimate).** Anthropic bills
      fast mode at double — $16/$80 on Fable 5.2 and Mythos 5.2, $8/$40 on Opus
      5.6 and 5.5, $10/$50 on Opus 5 (Opus 4.8 no longer has it, read 2026-12-05) — and
      Claude Code's `initialize` reports `supportsFastMode` on those.
      `CLAUDE_PRICES` in `src/usage/usage-prices.ts` does not carry the 2x, so a
      turn run in fast mode is estimated at half. The session-level
      `fast_mode_state` cannot say which responses ran in it, but a transcript's
      response `usage` now carries `speed` (`"standard"` on every response seen
      on 2.1.336; the fast value has never appeared on the maintainer's machine).
      Unblocked by reading a real fast-mode transcript: then price
      `speed: "fast"` per response and delete this item.
- [ ] **Two OpenAI price gaps, left unpriced rather than guessed** (page read
      2026-12-05). GPT-6.2 Astra / Sol list an Ultrafast tier as a promotion —
      3x Standard through 2027-02-28, 6x from 2027-03-01 — that a single row in
      `CODEX_PRICES` cannot hold (a dated price needs a record's date). And the
      Codex CLI names `gpt-6-pro`, which the page does not list. Unblocked by a
      dated band for the first and the page listing the second.
- [ ] **Echo-agent E2E flaky on Windows CI** — the end-to-end turn-routing + approval
      round-trip tests in `bridge/test/handlers/thread-handlers.test.ts` intermittently
      never report `completed` on **Windows CI runners** (time out even at 120s), while
      passing reliably on Linux CI. Skipped on Windows CI only via
      `SKIP_ECHO_E2E_ON_WIN_CI`. **Note:** a large share of the historical Windows
      `waitFor timed out` failures — including the ones that hit `agent-manager.test.ts`
      and reddened a release run — were NOT this: they were a refused atomic-write
      `rename` (EPERM), now retried in `DaemonState.writeJson`. Re-check whether this
      guard is still needed before investigating the stdio path further; it may already
      be fixed.

## Shared links

- [ ] FOR-DEV: **`share_publish` on Zero.** A real turn per agent has now run
      (2026-12-06, a scratch bridge with `agentSharing` on and the real Worker
      bundle on the local Workers runtime): Claude Code, Codex, OpenCode, pi,
      Grok and Antigravity each called the tool, and the link opened and
      decrypted to the published file. Zero answered it has no such tool — it
      cannot reach the bridge's MCP server at all (*Uxnan Desktop's tools,
      views and shared links for Zero*, above).

## Relay

What is still owed for the relay — a device run of the whole path, and
self-hosting the same Worker outside Cloudflare — is tracked in
[`relay/FOR-DEV.md`](../relay/FOR-DEV.md) (the authoritative list). The screens
that drive `relay/*` are owed by the clients: `uxnandesktop/FOR-DEV.md` and
`uxnanmobile/FOR-DEV.md` (*Relay UI*). None of it blocks the bridge.
