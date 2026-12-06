# Bridge — configuration

![Config](https://img.shields.io/badge/file-~%2F.uxnan%2Fdaemon--config.json-0a0a0a?style=for-the-badge&logo=json&logoColor=white)
![Optional](https://img.shields.io/badge/every_field-has_a_default-2ea44f?style=for-the-badge)

The daemon reads `~/.uxnan/daemon-config.json`. Every field has a default, so the
file is optional; create it to override. Defaults live in
[`../src/daemon-config.ts`](../src/daemon-config.ts).

## Fields

| Field | Default | Purpose |
|---|---|---|
| `relay` | *(absent)* | **Your own relay** — `{ "url": "wss://…", "routingId": "<32 hex>", "enabled": true }`, how phones reach this PC from another network. **Absent by default**: the bridge is LAN/Tailscale-direct and the pairing QR carries only the direct `hosts`. **Do not write it by hand** — `uxnan-bridge relay setup` (deploys the relay into your Cloudflare account) or `relay use <wss-url>` sets it, `relay enable`/`disable` flips `enabled`, `relay rotate` changes `routingId`, `relay remove` deletes it. It is shared with every client as `BridgeSettings.relay`. An entry that is not a valid endpoint is ignored, and the retired `relayUrl` / `relayEnabled` keys are dropped when the config is read. How it was set up lives beside it in `~/.uxnan/relay.json`; a remembered Cloudflare token only in the system keyring. See [`connectivity.md`](./connectivity.md#3-your-own-relay) and [`../../relay/docs/deploy.md`](../../relay/docs/deploy.md). |
| `lanEnabled` | `true` | Serve the LAN WebSocket so the phone can connect directly. Its non-internal IPv4s (LAN + Tailscale `100.x`) are advertised as `hosts` in the pairing QR. With `false` the bridge's HTTP endpoint still runs — on `127.0.0.1` only, on a port the OS picks — for pairing from this machine, and is published nowhere (no QR hosts, no mDNS): the phone then reaches the bridge through the relay. This is how Uxnan starts a bridge it installs on a remote host. |
| `lanPort` | built-in default | LAN server port. |
| `mdnsEnabled` | `true` | Advertise the bridge on the LAN via mDNS/Bonjour (`_uxnan._tcp`) so the phone can **discover** it for manual-code pairing without typing the host. Effective only when `lanEnabled`. On multi-homed hosts, the bridge joins and emits on every eligible advertised IPv4 rather than trusting the OS multicast route. Best-effort — an unavailable UDP 5353 interface is logged and pairing still works by QR or by typing the host. Discovery never advertises the pairing code and never creates trust. |
| `localControlEnabled` | `true` | Serve the **local control channel** Uxnan Desktop uses on this machine: a WebSocket bound to `127.0.0.1` only, on a free port, authorized by a token written with the port to `~/.uxnan/local-control.json` (owner-only, fresh every start, removed on stop). Only `uxnan-bridge start` opens it. Set `false` to refuse the desktop entirely. See [connectivity](connectivity.md#4-uxnan-desktop-on-the-same-machine-local-control-channel). |
| `autoReconnect` | `true` | Not read by the current bridge: the relay control socket always reconnects (2 s → 60 s backoff) while a relay is enabled. |
| `maxConcurrentSessions` | `1` | Concurrent phone sessions. |
| `sessionTimeoutMinutes` | `30` | Idle session timeout. |
| `defaultAgent` | `opencode` | Agent used when a thread doesn't pick one. |
| `checkpointMaxTurnsPerFolder` | `50` | Keep the snapshots of the N newest turns that **changed files** per folder (`cwd`) undoable: a turn's before and after snapshots count as one (and so does each `workspace/checkpoint`); a turn that changed nothing, or ran in `plan` mode, keeps none. Older ones are pruned (ref + metadata) in the background a few seconds after a turn ends and after start — never while a turn starts. `0` = unlimited. |
| `checkpointTtlDays` | `30` | Prune a turn's snapshots once its newest one is older than N days, the same way. `0` = no age limit. A pruned snapshot's `refs/uxnan/checkpoints/*` ref is deleted; with no ref (and no reflog under `refs/uxnan/`) its objects are unreachable, and git's own housekeeping collects them on its schedule — the bridge never runs `gc` or `prune` in your repository. |
| `home` | *(your home directory)* | The **start folder** shared with every client: where exploring for a new project begins and the boundary a phone may register projects under — **whatever directory `start` ran in**. Change it with `uxnan-bridge config set home <folder>`, from the phone or from Uxnan Desktop; every client hears the change (`stream/settings/updated`). |
| `name` | *(the machine's name)* | What **every client calls this PC**: the name the pairing QR carries, the desktop's presence and the origin of its conversations. Change it with `uxnan-bridge config set name <name>`, from the phone or from Uxnan Desktop; empty goes back to the machine's name. |
| `agentSharing` | *(off)* | Whether **agents may publish shared links** (`share_publish`, see [sharing](sharing.md)). Shared with every client as `BridgeSettings.agentSharing`; change it with `uxnan-bridge config set agentSharing on|off`, from the phone or from Uxnan Desktop. Off is not written to the file. |
| `shareLifetimeDays` | *(30)* | How long a **new shared link** lives when whoever publishes it does not say: `1`, `7`, `30` or `null` (until revoked). Every publisher starts from it — Uxnan Desktop, the phone, `uxnan-bridge share create` without `--expires`, and an agent's `share_publish` without `expiresInDays`. Shared with every client as `BridgeSettings.shareLifetimeDays`; change it with `uxnan-bridge config set shareLifetimeDays 1|7|30|never`, from the phone or from Uxnan Desktop. 30 is not written to the file. |
| `accessMode` | *(approveForMe)* | The **access mode new agent work starts in**, on every surface: a new conversation from any client (resolved to a mode its agent offers), an agent Uxnan Desktop launches in a terminal (that CLI's own flag for it) and a worker a coordinator starts. `requestApproval`, `approveForMe`, `fullAccess` or `plan` — full access is never the default. Shared with every client as `BridgeSettings.accessMode`; change it with `uxnan-bridge config set accessMode <mode>`, from the phone (PC details) or from Uxnan Desktop (Settings → Agents). A conversation keeps its own mode afterwards. `approveForMe` is not written to the file. See [agents.md → *Access modes*](./agents.md#access-modes). |
| `workspaceRoots` | `[]` | Absolute project dirs registered as projects on start (`source: config`). The projects list itself is the persistent registry in `~/.uxnan/projects.json` (below). |
| `browseRoots` | `[]` | Extra absolute base dirs the phone may **browse** under (`workspace/browseDirs`), after `home` and `workspaceRoots`. |
| `worktrees` | `{ "location": "managed" }` | Where `git/createWorktree` puts a worktree when the client sends no `path` (see below). |
| `agents.<id>` | `{}` | Per-agent overrides (see below). |
| `projectAgents` | `[]` | Per-project agent/model pins (see below). |
| `keepAwakeWhileWorking` | `true` | Keep the machine from **idle**-sleeping while agents work on it. A **shared setting** (`BridgeSettings.keepAwakeWhileWorking`): the phone and Uxnan Desktop show and change this same value (`settings/set`), as does `uxnan-bridge config set keepAwakeWhileWorking on|off`, and a change applies at once. The bridge holds the inhibitor while a turn it drives runs (macOS `caffeinate`, Linux `systemd-inhibit` when installed, Windows `SetThreadExecutionState`), released as soon as no turn runs and after 2 hours at most — only the long-running `uxnan-bridge start` holds it; Uxnan Desktop holds its own for the agents in its terminals while this is on. Closing a laptop's lid still sleeps it. |
| `pushEnabled` / `pushOnAgentDone` / `pushOnAgentError` / `pushOnAgentNeedsInput` | `true` | Push-notification toggles (`pushOnAgentNeedsInput`: an agent asked for an approval or a question and is waiting on you). A push carries fixed text and opaque ids only, never what the agent said (background delivery is gated on the bridge's Firebase service account — see [`push-notifications.md`](./push-notifications.md)). |
| `pushGatewayUrl` | absent (the published gateway, `DEFAULT_PUSH_GATEWAY_URL`) | The push gateway background push goes through. Set it only when your app uses its own Firebase project and you deployed your own gateway: `https://uxnan-push-gateway.<subdomain>.workers.dev` (`http://` only for `127.0.0.1`/`localhost`). An invalid value is ignored. With neither set, background push is off and `notifications/register` answers `reason: "noGateway"`. |

## Projects: one registry every client mirrors

`~/.uxnan/projects.json` holds the projects the phone and Uxnan Desktop both
show (architecture/02a §5.8.17). A project is a canonical folder; a git
worktree belongs to its repository's project. It is registered by
`project/add` (from the phone, only inside the browse roots; from the desktop,
which publishes its own projects, anywhere), by starting a conversation in its
folder, or from `workspaceRoots`; `project/remove` takes it out and never
deletes a conversation. The first time the registry is created it is seeded
with the folders of every conversation you already had, so nothing done on the
phone alone is lost when the desktop connects. Every change carries a sync
revision (`~/.uxnan/sync.json`) and reaches every client, including one that
was away (`sync/changes`).

> **`browseRoots` bounds browsing, not reading.** A paired phone already reads
> any `cwd` it names (`workspace/readFile` confines the read to that `cwd`, not
> to a global allowlist), so `workspace/resolveFileLink` follows the same
> posture: it resolves a file the agent cited wherever it actually is — which is
> the point, since an agent working in one worktree routinely writes into
> another. What it never does is serve `.git` internals or a sensitive name
> (`.env*`, `*.pem`/`*.key`, `id_rsa*`, `credentials.json`, `.npmrc`) in any
> segment of the path, and it refuses anything that is not an existing regular
> file. The trust boundary is the pairing itself.

### Worktree location (`worktrees`)

Where a worktree goes when `git/createWorktree` is called **without** a `path`.
A client that sends one still gets exactly that path.

| `location` | Result | |
|---|---|---|
| `managed` (default) | `<home>/uxnan/worktrees/<repo>/<branch>` | Grouped by project under a folder uxnan owns |
| `sibling` | `<parent>/<repo>--<branch>` | The layout used before the managed root |
| `custom` | `<worktrees.root>/<repo>/<branch>` | The managed layout under a root you name |

```json
{ "worktrees": { "location": "custom", "root": "D:/trees" } }
```

This mirrors the desktop's **Settings → Git → Worktree location** on purpose:
both apps place worktrees for the same repositories, and the two derivations had
drifted into different folder names for the same repository and branch. The
layout lives in `src/git/worktree-location.ts` here and in
`uxnandesktop/src-tauri/src/worktreeloc.rs` there, driven by one shared table of
cases — including the digest that keeps two projects with the same folder name
apart, which both sides pin to the same value.

The rules it applies: the group is measured from the repository's **main**
worktree (creating one from inside another must not nest); branch names are
folded into folder names valid on every OS (Windows-invalid characters, trailing
dots and spaces, reserved device names like `CON`, length capped at 60 on a word
boundary); a taken destination takes the next free `-2`/`-3`; and nothing is ever
placed inside the repository's own work tree.

Every worktree the bridge creates also gets an empty `uxnan-created` file in its
own git admin directory (`<common dir>/worktrees/<name>/`), the record Uxnan
Desktop's engine writes for the worktrees it creates. The desktop reads it to tell
a checkout Uxnan made from one that appeared on its own (which its left panel sets
aside while untouched); it lives and dies with the worktree and git ignores it.

Worktrees the bridge placed itself are recorded in `~/.uxnan/managed-worktrees.json`,
so a later cleanup can tell them from checkouts that were already on disk. A
client-supplied path is not recorded — that is the client's own arrangement.

Clients discover support through `features.managedWorktrees` on `bridge/status`:
absent means the bridge still requires `path`.

### Per-agent overrides (`agents.<id>`)

`<id>` is one of the active agent ids: `opencode`, `claude-code`, `codex`,
`antigravity-cli`, `pi-agent`, `zero`, `grok`. These are the canonical `AgentId`
values — note `antigravity-cli` and `pi-agent` (not `antigravity` / `pi`). The
same id strings are used for `defaultAgent` and `projectAgents[].agentId`.
An old `gemini-cli` default, settings block or project pin is removed when the
config is loaded, and so is a per-agent `permissionMode` from an older bridge:
pi and Antigravity now run in access modes like every other agent, chosen by
the shared `accessMode`. Claude Code's *Request approval* works with the LAN on
or off: Claude asks over its own stream-json channel.

| Field | Purpose |
|---|---|
| `binaryPath` | Absolute path to the agent CLI (else auto-resolved). |
| `model` | Default model for that agent (an alias like `opus`, or an exact id). |
| `models` | Extra explicit models to show in the picker, **added after** the ones the agent's CLI reports; an id the CLI already lists keeps the CLI's entry. Each entry is a bare id string or `{ id, displayName?, description? }`. For **Claude Code** this adds an id the account does not list yet but `--model` accepts — its picker is otherwise exactly what `initialize` reports, see [agents.md](./agents.md#claude-code-models-what-initialize-reports). Currently consumed only by the Claude Code adapter; ignored by the agents whose pickers take nothing but their CLI's list (OpenCode, Codex, pi, Antigravity, Zero, Grok). |

### Per-project agent/model pins (`projectAgents`)

Pin a default agent (and optionally model) for specific projects, so opening a
thread there does not require the phone to choose every time. Each entry's `cwd`
is the project's absolute directory; `agentId` is the pinned agent and `model` an
optional default model for it.

| Field | Purpose |
|---|---|
| `cwd` | Absolute project directory the pin applies to (matched by resolved path). |
| `agentId` | Active agent the project defaults to (`opencode` / `claude-code` / `codex` / `antigravity-cli` / `pi-agent` / `zero` / `grok`). |
| `model` | Optional default model for that agent. |

When the phone starts a thread (`thread/start`) **without** an explicit
`agentId`, the bridge uses the project's pinned agent, then the global
`defaultAgent`. The pinned `model` is applied only when the resolved agent is the
pinned one — an explicit agent override never inherits a foreign model.
`project/list`/`project/resolve` also report the pin on each `Project`, so the
phone can pre-select it. (`binaryPath`/`extraArgs` on a `projectAgents` entry are
reserved and not yet consumed.)

## Example

```json
{
  "browseRoots": ["C:\\Users\\you\\Documents"],
  "defaultAgent": "claude-code",
  "accessMode": "fullAccess",
  "agents": {
    "claude-code": {
      "model": "opus",
      "models": [
        { "id": "claude-fable-5-1", "displayName": "Fable 5.1" },
        { "id": "claude-fable-5", "displayName": "Fable 5" },
        { "id": "claude-opus-5-5", "displayName": "Opus 5.5" },
        { "id": "claude-opus-5", "displayName": "Opus 5" },
        { "id": "claude-opus-4-8", "displayName": "Opus 4.8" },
        { "id": "claude-sonnet-5-5", "displayName": "Sonnet 5.5" },
        { "id": "claude-sonnet-5", "displayName": "Sonnet 5" },
        { "id": "claude-sonnet-4-6", "displayName": "Sonnet 4.6" },
        { "id": "claude-haiku-5-5", "displayName": "Haiku 5.5" },
        "claude-haiku-4-5"
      ]
    },
    "pi-agent": { "model": "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free" },
    "opencode": { "model": "provider/model" }
  },
  "projectAgents": [
    { "cwd": "C:\\Users\\you\\Documents\\my-repo", "agentId": "codex" },
    { "cwd": "C:\\Users\\you\\Documents\\docs-site", "agentId": "claude-code", "model": "opus" }
  ]
}
```

With `browseRoots` set to `Documents`, the phone browses sub-folders under it,
picks any directory as a thread's working dir, and starts an agent rooted there.
The browse API cannot navigate above the root; note the **agent process** itself is
only write-bounded by the conversation's access mode — see
[`../FOR-HUMAN.md`](../FOR-HUMAN.md) (browse root & agent scope).

## State files in `~/.uxnan/`

`daemon-config.json`, `pairing-session.json`, `trusted-phones.json`,
`threads/<threadId>/` (see below), `metrics.json`, `checkpoints.json`,
`bridge.lock`, `agent-processes.json`, `shares.json` (the shared links this
bridge published — ids, titles, sources, times; never a key: see
[sharing](sharing.md)), `logs/bridge-YYYY-MM-DD.log`. The Ed25519 identity and
the metrics sealing key live in the OS keychain, not on disk — for the bridge
the CLI starts (`uxnan-bridge start`, `qr`). A bridge started from code
(`startBridge()` in a test or a scratch run) keeps them in memory unless it
passes `useKeychain: true`, so it can never come up as your real bridge.

**`start --secret-key-stdin`** keeps them in `secrets.sealed` instead — a file
sealed with AES-256-GCM under a 32-byte key read from the first line of standard
input (64 hex digits) and never stored. It is how Uxnan Desktop runs a bridge on
a remote host, whose only keyring is often the kernel's (cleared by a reboot):
the desktop keeps the key in its own OS keychain and the host engine hands it
over at each start. The first start copies what the keychain held, so the
identity is kept; a file the key does not open stops the start (exit 1) and is
left untouched — never replaced by a new identity.

**Conversations** live one directory each: `threads/<threadId>/thread.json`
(the summary and one header per turn — no messages), `turns/<turn>.json` (one
turn's messages, rewritten when the turn ends) and, while a turn streams,
`turns/<turn>.journal` (one JSON line per streamed event, appended; folded into
the turn's file when it ends, or on the next start after a crash). A start reads
only the `thread.json` files; a turn's messages are read when a client opens it,
and served to it summarized (each run of steps — thoughts included — folded into
one `work` segment, a page within 1 MiB — the detail comes from `turn/steps` /
`turn/step`).
Conversations of an older bridge are converted on the first start that finds
them, and the originals kept aside — `threads.v1/<threadId>.json` (one file per
conversation) and `threads.json.migrated` (all in one file) — to delete by hand
once you no longer want them. Layout and rationale:
`architecture/02a-system-architecture.md` §5.8.3.

`agent-processes.json` is the running daemon's record of the agent processes it
started — `{ "version": 1, "processes": [{ pid, command, args, cwd, startedAt,
ownerPid, ownerStartedAt }] }` — added as each one starts and removed when it
exits (`adapters/child-ledger.ts`). Only `uxnan-bridge start` writes it, after it
holds `bridge.lock`. When a bridge is killed hard its children are left running;
the next `start` reads this file before it serves anything and ends each recorded
process that is still running, no longer that bridge's child, and still the
recorded command started at the recorded time (`adapters/orphan-reaper.ts`),
then starts a fresh record. A process that fails any check — a pid the system has
since given to another program — is left alone. Like `threads/`, it can hold a
prompt (a one-shot agent run takes it as an argument).

**`~/.uxnan/` is the product's home on the machine, not the bridge's alone.**
Uxnan Desktop writes one sibling here — `hooks/`, the agent reporters each
CLI's own config points at — because that config is itself one file per machine
and naming a path inside any one app profile is what let a second instance take
the machine's agents over (`uxnandesktop/docs/agent-hooks.md` → *Why not inside
the app's profile*). The bridge owns everything listed above and touches
nothing else here; the desktop owns `hooks/` and touches nothing of the
bridge's.

`metrics.json` is a versioned, global-per-PC activity ledger. It retains
conversation, message/day, reported-token, connection-session and mutating-Git
rows even after mutable thread history is deleted. Existing conversation
history is backfilled idempotently at startup and before reads/exports. Five
local generations (`metrics.json.bak1` … `.bak5`) are rotated on writes and the
newest readable generation is used if the primary is missing or malformed.
