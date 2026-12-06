# Bridge — testing & validation

![Runner](https://img.shields.io/badge/runner-node%3Atest-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Concurrency](https://img.shields.io/badge/--test--concurrency-1_(Windows)-blue?style=for-the-badge)

How to run the automated tests and validate the parts they can't fully cover on a
dev machine (real-device E2EE, real agent CLIs, push). Relay-specific testing is in
[`../../relay/docs/testing.md`](../../relay/docs/testing.md).

## 1. Automated tests

```bash
# repo root — builds shared → relay → bridge, then runs every suite:
npm test

# one package at a time:
npm run test -w @uxnan/shared
npm run test -w uxnan-relay
npm run test -w uxnan-bridge

# quality gates:
npm run typecheck      # tsc --noEmit across packages
npm run format:check   # prettier
```

Runner: Node's built-in `node:test` over the compiled output (`dist/test`), with
**`--test-concurrency=1`** (serialized — see flakes below). Requires Node ≥ 18
(developed/tested on Node 24, Windows).

Covered: JSON-RPC contracts + validators; E2EE crypto/handshake/replay; pairing
payload; mDNS wire encoding/query handling plus explicit per-IPv4
membership/announcements for multi-homed hosts; the **relay**: the Cloudflare
deploy against a fake of its API (`test/relay/cloudflare.test.ts`: first deploy
vs redeploy, several PCs on one Worker, actionable errors, the token never in
an error), the relay service (`test/relay/relay-service.test.ts`: setup,
remembered token, remove, URL rules) and, end to end, a real bridge with the
real relay Worker on the Workers runtime and a fake phone
(`test/transport/relay-e2e.test.ts`: pairing through the relay with a ticket,
trusted reconnect, cut-off on removal, a phone without a ticket refused, the
endpoint as a shared setting); the **phone transport** — a revoked or
disconnected phone's LAN socket closed at once (`lan-e2e.test.ts`), the LAN
port's pre-authentication frame cap, unauthenticated-socket cap and handshake
deadline, the unsent-backlog cap (`lan-server.test.ts`, `lan-e2e.test.ts`),
requests run concurrently with per-thread order and the heartbeat answered
while a slow request runs (`request-lanes.test.ts`,
`session-concurrency.test.ts`), catch-up scoped to one bridge run with `gap`
after a restart (`catch-up.test.ts`), and a retried `turn/send` never run
twice (`agent-manager.test.ts`); **keep-awake** per platform through an
injected spawner, so no test holds a real machine awake
(`test/power/keep-awake.test.ts`); git's environment (`git-runner.test.ts`);
**push** — every payload sealed to the phone's key and opened with it, the
gateway seeing no word of it (`test/push/push-service.test.ts`), the seal
reproducing the shared vector byte for byte (`push-seal.test.ts`), and the
gateway client against the real gateway Worker on workerd
(`push-gateway-client.test.ts`);
**shared links** (`test/shares/`): a real bridge
publishing to the real Worker bundle on the Workers runtime — every uploaded
byte inspected for plaintext (none), the page opened with the viewer's own
`openSharePayload`, records without keys, the same link after a restart,
Markdown/HTML rendering, file rules and the size cap, republish, revoke,
expiry, the agent switch — plus the `share/*` handlers and the `share_publish`
MCP tool (listed only while allowed, refused when off);
daemon state, identity (keychain via a
fake backend), lock file; the **agent-process record and orphan reap**
(`child-ledger.test.ts`, `orphan-reaper.test.ts` — a real harmless `node` child
for the record, and an injected inspector / signaller / command runner for every
platform's reap, so no test inspects or signals a real process); the **autostart** plan per platform; git + workspace +
**directory browsing** + checkpoints (real git in temp repos); conversation store,
held to fixed budgets on a synthetic 16 MB conversation by
`test/conversation/thread-store-budget.test.ts` (bytes one delta writes, turn
files a start reads, an unchanged transcript not re-read, a `turn/list` page
within 1 MiB, `turn/steps` answers within 256 KiB, a thought previewed in its
run and given whole by `turn/step`, the detail methods' errors); thoughts as
segments — a reasoning chunk growing the last thought or opening one at the
end, live and on journal replay, `blockIndex` counting them
(`thread-store.test.ts`, `thread-store-layout.test.ts`), an older layout's
reasoning converted to a leading thought, the reasoning order each transcript
reader keeps (`session-history.test.ts`), and a thought told in arrival order
with the prose and blocks around it (`agent-delta-batching.test.ts`); the **transcript tail** (`transcript-tail.test.ts`: every agent's transcript written cut by cut — inside lines and inside multi-byte characters — reads the same at each cut as a whole read, a rewritten / shorter / replaced file is read from its start, a half-written line waits, concurrent reads take turns and the cache keeps the last few files); the **native-history watcher** (`native-history-watcher.test.ts`, on
hand-fired timers and a fake reader that answers like the real one: interest
expiry and disconnects, no read while a turn is live, an unchanged signature
only `stat`-ed, a merge announced with its revision, OpenCode's 10 s cadence,
no overlapping ticks, one thread's failure isolated, stop) and the
`stream/history/changed` an idle `turn/list` merge broadcasts
(`thread-handlers.test.ts`); the live step preview and its index (`agent-manager.test.ts`); the
`-32011` response-size guard (`handler-router.test.ts`);
the durable metrics ledger (legacy backfill, deletion retention, rotating-file
recovery, complete same-PC export/import and idempotent merge);
the AgentManager + echo agent end-to-end; the seven active OpenCode / Claude Code /
Codex / pi / Antigravity / Zero / Grok adapter parsers + streaming (OpenCode on
both of its protocols: the V1 and V2 event translators fed events captured from
real 1.x / 2.0.16 runs, a fake server implementing the `IOpenCodeServer` contract
for the adapter's turn logic incl. the approval and question round-trips, and a
**fake `opencode` binary** — `test/helpers/fake-opencode.ts`, answering
`--version`, `models`, `run` and `serve` with the V1 or V2 routes, password
included — driving the real transport, clients and adapter end to end; Zero against a fake `zero acp` ACP process incl. a
`session/request_permission` → approval round-trip; the others against fake spawns);
and router-level wiring/error mapping.

### Environment notes / known flakes
- **Serialized runner:** several suites boot a full bridge or spawn real child
  processes (git, fake agents); running them in parallel starved the conversation
  tests' `waitFor` polling, so `npm test` uses `--test-concurrency=1` and the
  `waitFor` guards are 30 s. Keep new boot/spawn-heavy tests tolerant.
- **File locking:** a just-spawned `git` briefly holds its cwd, and a stopped
  bridge can still be flushing into its own temp dir — `rm` then fails with EBUSY
  on Windows or **ENOTEMPTY on Linux**, which is what took a `verify` leg down on
  2026-08-10. Temp cleanup goes through the retry helper `test/helpers/fs.ts`
  (`rmrf`) in **every** suite; a raw `rm(dir, { recursive: true, force: true })`
  is the bug. This is no longer only a Windows concern, and it matters more than
  it used to: a red `verify` leaves the release bump pull request unmerged.
- **Line endings:** git tests set `core.autocrlf false` so snapshots compare
  byte-for-byte; the repo itself is `autocrlf=true`, so the Prettier gate is
  effectively content-only (CRLF in the working tree is normalized to LF on commit).
- **Linux keychain:** without a running Secret Service the identity store falls
  back to in-memory (see [`../FOR-DEV.md`](../FOR-DEV.md)).

## 2. Manual validation: real mobile ↔ bridge over E2EE

The suite proves bridge-side correctness with an independent Node "fake phone"
(`test/helpers/fake-phone.ts`) that follows the documented byte contract. Before a
release, validate against the real Flutter app (`uxnanmobile` branch):

1. Start the bridge + show the QR: `node bridge/dist/src/cli.js start` (then
   `qr` from another terminal, or scan the one `start` prints).
2. Scan with the app on the same Wi-Fi and confirm: pairing/handshake completes;
   trusted reconnect works without re-scan; a JSON-RPC round-trip (Git panel →
   `git/status`); streaming (`stream/message/delta` + `stream/turn/completed`,
   using the `echo` agent until a real CLI is configured).
3. **The relay path.** Set up a relay in your own Cloudflare account
   (`node bridge/dist/src/cli.js relay setup --account <id>`, see
   [`connectivity.md`](./connectivity.md#3-your-own-relay)) — or a disposable
   one deployed by hand ([`../../relay/docs/deploy.md`](../../relay/docs/deploy.md))
   with `relay use`. With the phone paired on the LAN, confirm `relay status`
   shows `connected`; switch the phone to mobile data and confirm it reconnects
   through the relay (`connectedPhones: 1`) and the same round-trips work. Then
   show a new QR and pair a second phone **from mobile data** (the QR's ticket),
   and remove one phone from the trusted devices (`bridge/removeTrustedDevice`)
   to confirm its relay channel is cut at once.
4. The LAN path (same Wi-Fi, relay disabled with `relay disable`).
5. Open manual pairing → **Browse nearby bridges** while the phone and PC share
   the LAN. Confirm the bridge appears and selecting it only fills the host field:
   no code is exposed, no request is sent until the user supplies the code, and no
   trusted device is created before the normal E2EE bootstrap. On a multi-homed
   Windows PC, the `mDNS advertising ... via ...` log must include the Wi-Fi IPv4.
   Android's `adb shell dumpsys servicediscovery` should show
   `_uxnan._tcp.local` queries followed by a discovered/resolved service.

### Byte contracts to re-check if either side changes
Handshake transcript encoding (`buildHandshakeTranscript` — hex for byte fields,
decimal for ints, `sessionId` raw, in order); HKDF salt = raw
`clientNonce || serverNonce`, info `uxnan-e2ee-v1`; `SecureEnvelope` (`nonce` hex,
`ciphertext`/`tag` base64; phone `seq` 1-based; replay = reject `seq <= lastApplied`);
envelope AAD (`buildEnvelopeAad` in `secure-channel.ts` — `sessionId` UTF-8 ||
`0x00` || `seq` as big-endian u64 || `0x00` || direction byte, `0x01`
phone→bridge / `0x02` bridge→phone — authenticates `sessionId`/`seq`/direction
without encrypting them, so tampering any of them or reflecting a message from
the other direction now fails the GCM tag; see `secure-channel.test.ts` for the
reference vector and negative cases); pairing QR = Base64 of the UTF-8 JSON.

## 3. Validating agent adapters

- **Echo:** fully tested; use it for the streaming path with no creds.
- **OpenCode / Claude Code / Codex / pi / Antigravity / Zero / Grok (active):** see
  [`agents.md`](./agents.md) for how each is driven. To run for real, set a working
  `model` in `agents.<id>` (the shared `accessMode` picks the mode new
  conversations start in) + a real project dir, then drive a turn from the app and
  watch the streamed deltas. A one-turn access-mode probe against the real adapter
  (a file inside the project, one outside it) is the record in
  [`agents.md` → *Access modes*](./agents.md#access-modes). Capture a CLI stream
  directly with stdin closed, e.g. `cmd /c "<cli> ... < NUL"` (the one-shot CLIs hang
  on an open stdin pipe; the server-based ones — Codex, Zero, Grok, OpenCode — keep stdin
  open for their protocol). Adapter unit tests live in `test/adapters/`; Zero was also
  validated end-to-end against the real `zero.exe` (streaming + a real
  shell-command approval + completion).
- **OpenCode — run it on both majors.** The adapter speaks OpenCode 1 and 2
  through separate protocol clients, so a change to it is validated against a
  real `opencode` of **each** (1.x from `npm i opencode-ai@1.18.x` in a scratch
  directory; 2.x from its installer). Keep the run off your own setup by pointing
  `XDG_CONFIG_HOME` / `XDG_DATA_HOME` / `XDG_STATE_HOME` / `XDG_CACHE_HOME` at a
  scratch directory; the free `opencode/big-pickle` model needs no account.
  Drive the built adapter (`dist/src/index.js`) through a turn, an approval, a
  question, a steer, a cancel, `readSessionMessages`, `listModels` and
  `generateTitle`, and compare with [`agents.md`](./agents.md) → *OpenCode 1 and
  OpenCode 2*.
- **Mid-turn delivery at the next pause — every agent.** Drive the real
  `AgentManager` and adapter on a scratch store (a temp `DaemonState`, never
  `~/.uxnan`; a whole scratch bridge, `startBridge({ baseDir })`, works too —
  its identity stays in memory unless you pass `useKeychain`, which only the
  CLI does) through a turn of two commands (`sleep 15 && echo one`, then
  `sleep 4 && echo two`), send a follow-up ("end your answer with BANANA")
  while the agent is still writing, and check: `turn/send` answers `queued`;
  `stream/queue/updated` marks it `deliveringTurnId` when the first command
  starts; the first turn completes with `continuedIn` exactly when that command
  ends, the follow-up starts then, and its reply ends with BANANA; nothing runs
  twice. Agents without steering (Antigravity, Grok, Zero) must keep it queued
  until the turn ends and run it next. Verified live 2026-09-29 on all seven
  (Claude Code 2.1.284, Codex 0.157.1, OpenCode 2.0.19, pi 0.85.1, Antigravity,
  Grok, Zero); a model with credits is needed (OpenCode `opencode/big-pickle`,
  pi an OpenRouter `:free` model).
- **A request waits for a person — every agent.** Drive the real
  `AgentManager` and adapter on a scratch store, make the agent ask (an approval
  in *Request approval*, a question), leave it unanswered longer than any
  timeout under test, then answer: the request must stay pending (no
  `stream/approval|question/resolved` meanwhile) and the agent must act on the
  late answer. Cancel a turn while one is pending: it must be announced
  `withdrawn` and its stored card carry `outcome`. Verified live 2026-10-31 with
  12- and 30-minute holds — results in [`agents.md`](./agents.md) → *How long a
  request can wait*.
- **The whole bridge against a real agent — every agent.** Start a scratch
  bridge (`startBridge({ baseDir, secretStore: new InMemorySecretStore() })` from
  `dist/src/index.js`, `localControlEnabled`, the LAN, mDNS, push and relay of
  the user's off), call `startLocalControl()`, read `local-control.json` from the
  base directory and connect a WebSocket to `/control?client=desktop` with the
  bearer token: that is the same JSON-RPC surface the apps use. In a scratch git
  repository under `~/.uxnan-dev`, `thread/start` per agent, then `turn/send`
  (answer `approvalResponse` for any approval card) and check: a turn that writes
  two files → `turn/changes` lists both with their diff, `turn/undoChanges`
  restores, and refuses after a later edit; stop the bridge, break the thread's
  `agentSessionId` in its `thread.json`, start it again and ask for a fact planted
  earlier (answered from the restored history); with `agentSharing` on and
  `startLocalRelay` from `uxnan-relay/local` as the relay, ask for `share_publish`
  of a file and open the link (`openSharePayload`); ask for a `view_show` table;
  for a real failure read `Turn.usageLimit`. Run 2026-12-06 on all seven — the
  n/N is in [`agents.md`](./agents.md) → *Live matrix through a scratch bridge*.
  Pitfalls met: Grok's free allowance is one 600 000-token rolling window and a
  turn costs ~20 000, so a loop of probes locks it for hours; an agent's config
  holding a wrong `baseUrl` or an invalid stored key shows as an auth/404 error
  (point `PI_CODING_AGENT_DIR` at a copy, or put the key in the environment, for
  the run — never edit the user's own config).
- **Codex live steps.** A turn that reads a file, searches and runs a command:
  each `stream/content/block` arrives `running` and again settled with the same
  `blockId`, and the stored turn holds one row per step (verified 2026-09-26).
- **Codex's retry.** An `error` with `willRetry: true` keeps the turn going while
  Codex reconnects its model stream: verified 2026-09-27 through a proxy that
  cut the stream twice mid-turn — the turn completed.
- **No next planned agent.** The wired set is complete for now; the recipe for
  wiring a new one is in [`../FOR-DEV.md`](../FOR-DEV.md).

## 4. The service on every platform (CI)

`.github/workflows/smoke-platforms.yml` (*Smoke — platforms*, run on demand from
the Actions tab) proves on real Linux, Windows and macOS runners what no unit
test can: it installs a bridge as the user's service (systemd `--user`, Task
Scheduler, launchd), makes an update fail on a read-only install (Unix), lets
the bridge update itself to the newest published version and checks it came
back as the service, once. `bridge_from=branch` starts from the bridge built
from the chosen ref instead of a published one. The scripts are in
`scripts/smoke/`; logs are kept as run artifacts.

## 5. Push notifications (implemented, gated)

The push path goes through the publisher's push gateway (deployed). Test it
without devices or Google: `test/push/push-service.test.ts` (registration and its
off reasons, sealed payloads per event, preferences and switches, `resolved`
take-backs, dead tokens, restarts — with a fake gateway, each push opened with
the phone's key), `push-seal.test.ts` (the shared vector), and
`push-gateway-client.test.ts` (signing, clock correction and outcomes against
the gateway bundle on workerd via `uxnan-relay/local-push-gateway`, Google
replaced by a stand-in). The gateway's own suite is in `relay/docs/testing.md`.
Real delivery needs a device with the app (the gateway is deployed) — setup in
[`push-notifications.md`](./push-notifications.md), `bridge/FOR-HUMAN.md` and
`uxnanmobile/FOR-HUMAN.md`.
