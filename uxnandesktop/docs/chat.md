# Chat tabs and the bridge connection

A **chat tab** shows a conversation with an agent that the **Uxnan bridge**
drives — the same conversations Uxnan Mobile shows. Both apps are clients of
one owner: whatever you do in one (send a message, stop a turn, answer an
approval, rename, switch the model) shows up in the other as it happens.

Terminals are unchanged: an agent launched in a terminal is still its own TUI,
driven by you through the PTY. A chat is the other way to run an agent — as a
conversation you can take with you.

Architecture: [`architecture/02a-system-architecture.md`](../../architecture/02a-system-architecture.md)
§5.8.15 (the local control channel), §5.8.16 (how clients converge) and §5.8.17
(one layer: the bridge as the source of truth);
[`architecture/02e-bridge-integration.md`](../architecture/02e-bridge-integration.md) §3.5.

## Connecting to the bridge

**Settings → Bridge & mobile → Connection** (`settings.bridge.mode`):

| Mode | What the app does |
|---|---|
| **Off** | Nothing: no socket, no file read, no timer, no process. Chat tabs say the bridge is off and offer *Connect*. A state saved before keeps whatever mode it had, `off` included. |
| **Use a running bridge** (`attach`) | Connects to a bridge you already run — as a service (`uxnan-bridge install-service`) or with `uxnan-bridge start` in a terminal. |
| **Run it as a service** (`managed`, a fresh install's default) | Same, but when none is running Uxnan makes sure the bridge runs as **your user's service**, in this order: the registered service is started; an independent `uxnan-bridge` on `PATH` is registered (never duplicated); with neither, **the bridge Uxnan carries** is installed and registered ([bridge-runtime.md](./bridge-runtime.md)). All through the bridge's own CLI (`service-status` → `install-service` → `service-start`, `bridgeclient/service.rs`). The service keeps serving the phone while Uxnan is closed, so the app never stops it on its own. |

**The bridge Uxnan carries.** Every installer ships a private bridge — Node.js
and `uxnan-bridge` from the same commit — so nothing needs installing, not even
Node. When there is no bridge, a chat tab says so and offers **Set up the
bridge**; Settings → Bridge & mobile has the same next to the version, plus
**Use Uxnan's bridge** in place of an independent one that is too old to talk
to the desktop or does not start, **Remove the bridge** (its service and
runtime — never `~/.uxnan`), and **Check again** (re-reads what is installed,
asks the running bridge for the newest version right now —
`bridge/checkForUpdate` — and retries the connection). The app never runs npm.

**Who updates it** (architecture/02a §5.8.18, `BridgeStatus.host.install`):

- **The bridge Uxnan carries** (`bundled`) updates **with the app**. When the
  app updates and carries a newer bridge, it switches to it at a moment no
  turn runs on any client — verified before anything stops, and put back on the
  previous one if the new one does not come up. It never asks npm.
- **An independent bridge** (`npm`) **updates itself**: it checks for a newer
  version every hour; the sidebar's **Bridge** row then turns its badge blue
  (**New version**), the Bridge window offers it, and Settings → Bridge & mobile
  shows **Update**. Either asks the bridge (`bridge/update`): it stops, installs
  the published version and its service brings it back. It never happens under
  a running turn. **Update automatically** (off by default) asks as soon as a
  newer version is published. One that cannot update itself (started in a
  terminal, or older than updating itself) is offered **Use Uxnan's bridge**
  instead, never swapped unasked.

The status row names the state and, when the bridge is unreachable, why and what
fixes it:

| Status | Meaning |
|---|---|
| Connected — bridge `x.y.z` | Live. "kept running by Uxnan" in `managed` mode. |
| No bridge is running | Nothing holds the bridge's lock (`~/.uxnan/bridge.lock`). Start it, or switch to *Start the bridge when needed*. |
| Too old to talk to Uxnan Desktop | A bridge is running, but it was released before the desktop channel and does not publish it. **Use Uxnan's bridge** puts the one the app carries in its place. |
| Running without the desktop channel | A bridge that knows the channel is running without it: an older process still runs after an update (**Restart the bridge**), or it was started with `localControlEnabled: false` in `~/.uxnan/daemon-config.json`. |
| No bridge on this computer yet | `managed` found no bridge, and this build carries none to set up (a development build: it sets up the bundled bridge only when asked). |
| Could not start the service | `managed` could not install or start the bridge's service; the detail line quotes the bridge's own error. |
| Refused this app | A bridge answered but rejected the token — typically another user's bridge, or a stale file. |
| Could not connect | Anything else — including a bridge Uxnan started that exited at once; the detail line says what, and the bridge's log is in `~/.uxnan/logs/`. |

The last three states used to read as "no bridge is running": the app now reads
the bridge's lock file to tell a bridge that is not there from one that is there
but cannot talk to the desktop, and `managed` never starts a second bridge over
one that holds the lock.

While connected, the section also lists **every paired phone** — named as
every client names it (`sync/changes.devices`, `stream/devices/updated`), with
its model, OS and app version and whether it is connected now (presence,
`stream/presence/updated`) — and, when it is, **how**: *LAN* (the same
network), *Tailscale* or *Relay*, from presence's `route` (a bridge too old to
report it shows no label; the **Bridge** window's device list shows the same
label). A phone is renamed in place (`device/rename`; the
latest rename wins, even one made on the phone offline) or unpaired
(`bridge/removeTrustedDevice`). **Connect a phone** — also in the **Bridge**
window, one click away from the left sidebar's **Bridge** row under Search
(its badge's own colour is the state: green *Online*, amber *Starting* or
*Attention*, red *Stopped* or *Failed*, blue *New version* or *Updating*; beside it, how many phones are connected now; the window
holds the bridge's state and update, every paired phone and connected desktop
with whether each is connected, and this QR) — shows a QR drawn from the running bridge's own payload (its LAN hosts, its session, the pairing window
armed — the one `uxnan-bridge start` prints), with its countdown and *New
code*, and under it the same bridge's manual code (`bridge/pairingCode`, the
one `uxnan-bridge code` prints) with a copy button, for a phone that types it
instead of scanning (a bridge older than that method shows the QR alone);
with the bridge off it offers to run it as your service first, and it
notices the phone arrive (a new entry in the bridge's list, or a paired phone
connecting) and names it. Several phones can be paired. **Shared with your phones** holds the
**Computer name** every client shows for this PC and the **Start folder** the
bridge explores new projects from, on the phone and here alike
(`settings/set`).

### Remote access (your own relay)

**Settings → Bridge & mobile → Remote access** is how a phone reaches this
computer away from home. The bridge owns the relay (architecture/02a §5.10): it
deploys it into your Cloudflare account, keeps it connected and reports it; the
app only asks, through `relay/*`, and follows `stream/relay/updated`
(`$lib/bridge/relay.svelte.ts` is the one copy of that status here; spec:
`architecture/02e` §5.4).

- **Not set up:** the three ways a phone connects — the same Wi-Fi (works
  already), Tailscale (works automatically with it on both; the pairing QR
  carries those addresses) and your own relay (any network). **Set up your
  relay** asks for your Cloudflare **account ID** (Workers & Pages overview)
  and an **API token** made from the *Edit Cloudflare Workers* template at
  `dash.cloudflare.com/profile/api-tokens`, then the bridge deploys it
  (`relay/setup`, up to about a minute). The token is sent once and the field
  is emptied as soon as the bridge answers; **Remember the token on this PC
  (system keychain)**, off by default, lets the bridge keep it for a later
  update or removal. **Use a relay you deployed** takes the address of one you
  run yourself (`relay/use`) and shows this computer's key, which that relay
  must list in `UXNAN_HOST_KEYS`.
- **Set up:** **Use the relay** (on/off, `relay/set`), its state with the
  bridge's reason when it cannot connect, the phones using it now, its address,
  its version with **Update relay** when the bridge ships a newer one
  (`relay/update`; asks for the token when none is remembered; a relay you
  deployed yourself is updated where you deployed it), **New address**
  (`relay/rotate` — phones away from home reconnect after their next visit to
  the home network) and **Remove** (`relay/remove`, optionally deleting it from
  Cloudflare too).
- **No bridge, or one older than `relay/*`:** the section stays, disabled, with
  the reason.

Once a relay is set up, the **status bar** carries a relay indicator beside the
backend one (`RelayStatusButton.svelte`; the same icon-trigger + status popover
as the ports and usage indicators). Its cloud icon says the state at a glance,
and a connected relay has two looks, because being connected is not being used:
phones on the same network or over Tailscale reach the bridge directly and never
touch it. **Standing by** (connected, `relay/status.connectedPhones` is 0) is as
quiet as off — a muted icon, *Ready — no phone is using it (phones on this
network connect directly)* on hover. **In use** (one phone or more on it) is the
only lit look: a green icon with the count beside it (the orchestration count's
shape), *Carrying N phone(s)* on hover. The rest are unchanged — amber
*Connecting…*, red *Can't connect*, muted *Off* — and a dot marks a newer relay
to deploy. The popover shows the state (*Ready* / *In use* while connected) with
the bridge's reason when it cannot connect, the relay's address, the phones on
it (the relay's own count, named from presence where `route` is `relay`; with
none, it says phones on the same network or over Tailscale connect directly),
the deployed version, **Update relay** when the bridge ships a newer one, and
**Remote access settings**; both open Settings → Bridge & mobile scrolled to
Remote access, where the update (and its token prompt) lives. Like the ports and
usage indicators, it is hidden when there is nothing to say: no bridge, a bridge
older than `relay/*`, or no relay set up. It reads the same two replicas as
Settings (`relay` and `chat.clients`) and keeps no state of its own.

## One list of projects with the phone

Your projects here and the phone's are the bridge's one registry
(`projects.json`, architecture/02a §5.8.17), mirrored both ways by
`src/lib/bridge/projectMirror.svelte.ts`: a project you add here is published
to the registry, one the phone adds appears here, and removing one on either
side removes it on the other — its conversations are never deleted: they list
under *No project* (the Conversations tab, scope *All*) until the project is
added again, and continuing one never brings the project back (architecture/02a
§5.8.17). After every full sync the two lists **converge** without trusting
that every removal arrived: the mirror remembers, in the window's storage and
per bridge state (`storeId`), which local projects it has seen in the registry
(`uxnan.bridge.projectMirror`). A mirrored project the registry no longer has
was removed elsewhere while this window could not hear it — it is removed here
too; one the registry never had (added here while the bridge was away) is
published; a registry project with no local twin is added here. A removal made
here while the bridge was unreachable waits in the same record and is sent on
the next sync. Only local projects take part (an SSH project is on another
machine). Folders are compared through the bridge's own resolution, which
follows symlinks and maps a worktree to its repository.

The chat's data is a **replica** (`src/lib/bridge/chat.svelte.ts`): threads,
projects, the shared settings and presence converge through `sync/changes` on
every (re)connect and whenever a notification's revision is not the next one —
never by trusting that every notification arrived. A conversation's turns are
ordered by the bridge's `Turn.seq`.

### How the connection works

The bridge publishes `~/.uxnan/local-control.json` — its loopback port and a
token minted fresh at every start, owner-only (`0600`). The backend
(`src-tauri/src/bridgeclient/`) reads it, opens
`ws://127.0.0.1:<port>/control?client=desktop-<profile>` with the token, and from then on
calls the bridge's JSON-RPC methods and receives its `stream/*` notifications
exactly as a phone does. The token never leaves the Rust side: the window only
sees the status (`bridge:status`), the notifications (`bridge:notification`)
and call results (`bridge_call`). After a reconnect the bridge replays what the
app missed, or says it cannot (a restart), and the app re-reads what it shows.

The client id is derived from the app's profile directory (`desktop-` + 12 hex
of its SHA-256), so it is stable across restarts and differs between the
installed app, a development build and a disposable `UXNAN_DATA_DIR`. The
channel keeps one live connection per id: two apps sharing one would knock each
other off in a reconnect loop (the windows flicker and the chat freezes).

## Opening a chat

Chats are offered for folders on **this** machine, and for a folder on an SSH
host while **that host's own bridge** is connected — the account there runs
`uxnan-bridge`, and the conversation runs on it, with that machine's agents and
sign-ins (`docs/remote-hosts.md`). A host without one is not offered a chat;
a host chat tab whose bridge goes away says so, and comes back with it:

- the tab strip's **+** → *Chat* → **New chat**, plus the folder's three newest
  conversations (one started on the phone included);
- a worktree row's right-click → *Launch agent* → **New chat**;
- the project card's launcher dialog → *What to open* → **Chat**.

## In the sidebar

A worktree's agent view lists its bridge conversations next to its terminal
agents, in the same rows (`ChatRow`): the state glyph, the agent's mark, the
title and when it last moved; a second line says what it is doing, or — idle —
that it is a chat and on which model. A chat is listed while it is **open** —
the working set the bridge keeps for every device, so the phone lists the same
ones (architecture/02a §5.8.16) —, while a tab here shows it, or while it
**needs attention** (working, waiting on you, failed, finished and not yet
seen) — never the closed history (`sidebarChats`). A click opens it in a chat tab, or focuses the tab showing
it; right-click offers its actions. "Not yet seen" survives a restart or an
update: a chat that finished while the app was closed, or before you opened
it, is still listed until you open it (see the state below).

## A chat's lifecycle

The bridge owns every conversation, so these mean the same on the desktop and
the phone:

| Action | What happens | Where |
|---|---|---|
| **Close** | You are done with it for now, **on every device**: it leaves the sidebar here and the phone's list (folded under its project's *N closed conversations*). Nothing is deleted or stopped — a running turn keeps running —, it stays in the Conversations tab, and it comes back to the lists if its agent finishes, fails or needs you. | the tab's ×, the sidebar row menu, the chat header menu, Conversations tab, `uxnan-cli chat close` |
| **Reopen** | Back in the open conversations on every device. Opening it in a tab reopens it too, and so does sending it a message (here, on the phone or through an agent). | the same menus, or just open it |
| **Archive** | Out of every list on every device (the bridge stops a running turn first). Restorable; an open tab of it turns read-only with *Restore*. | sidebar row menu, chat header menu, Conversations tab |
| **Restore** | Back in the lists, on every device. | Conversations tab → *Filters → Archived only*, an archived tab |
| **Delete** | Gone for every device, with its history — after a confirmation that says so. A tab still showing it offers a new chat instead. | the same menus |
| **Fork** | A copy with the same agent: the history copied, and its first message carries a selection of it (the fork's agent session starts empty). | the same menus |
| **Continue with another agent…** | A new conversation with the agent you pick, carrying this one's context — see below. This one stays as it is. | the same menus, Conversations tab |
| **Session info** | Agent, model, folder, where it started, the conversation's id and the agent's own session id (to resume it in its own CLI). | the same menus |

One list of actions for every surface (`chatActionsFor`), one set of dialogs
for the window (`ChatActionDialogs`: rename, delete, continue with another
agent, session info).

**A chat tab is a dated decision.** Each chat tab keeps when it was opened
(`ChatTab.openedAt`, saved with the layout). Whenever a tab shows a
conversation the bridge has closed, the window asks the bridge to reopen it
*as of that moment* (`src/lib/bridge/chatTabsMirror.svelte.ts`): a close made
before — or the bridge's one-time close of conversations idle since before
closing existed — loses, and the conversation is open everywhere again; a close
made after, on the phone or by an agent, wins, and the tab closes here too
(unless it holds unsent text, which is never thrown away). A close made while
the bridge is unreachable is kept, dated, in the window's storage
(`src/lib/bridge/chatDecisions.ts`) and sent before the next `sync/changes` is
read, so no stale "open" undoes it.

### The Conversations tab

*See all conversations* on a new chat opens the **Conversations** tab (one per
machine; a view, so not restored after a restart). It lists every conversation
the bridge has — **This project** (the folder's project as the bridge resolves
it) or **All** (with the ones of removed projects under *No project*) — newest
first, grouped *Today / This week / Earlier*, each with its agent, project ·
branch, where it started and its state. **Search** filters titles at once and
asks the bridge for what was said (`thread/search`: the person's messages and
the agents' replies, never the steps); a content match shows its snippet with
the match marked, *Search older conversations* asks for the next page. A bridge
that predates the method gets a titles-only search. **Filters**: agent, state
(working, needs you, failed, idle), where it started (phone, desktop), archived
only. The selected conversation's details: agent and model, space, state, where
it started, what it continues and what continues it, its last exchange (one
`turn/list { limit: 1, fromEnd }`), and *Continue in chat*, *Continue in
terminal* (the same agent's session reopened through `agentResume.ts`; always
shown, and off with its reason under it when it cannot: Zero has no interactive
resume, a conversation with no message yet has no session, or a terminal
already holds it), *Continue with another agent…*, *Fork* and the rest of the
menu. Wide, list and details sit side by
side; narrow (≤ 44rem), the details replace the list until *Back*.

The switch at the start of its toolbar picks the other view, **Agent sessions**
(with its count): the agents' own sessions in the tab's folder that no
conversation continues yet — the one place they are listed
(`ConversationSessions.svelte`; the new-chat screen only links here). Newest
first, each with its agent and age; one the bridge could not name (no readable
history, nothing asked yet, or its naming failed) reads *Untitled {agent} session*. The search field
filters their titles, *Filters* offers the agent, and the scope control hides
(sessions belong to one folder). Picking one continues it as a chat: its
history comes in and its first message resumes it. One that a terminal of this
window holds says *In a terminal*; picking it asks that terminal to let it go
first (`agent/requestHandoff`, then `thread/start { agentSessionId }`). An agent
whose CLI cannot list its sessions (Antigravity) is named under the list. A
session whose CLI keeps no title is named by the bridge, on the model it ran on
(architecture/02a §5.8.19): its row reads *Naming…* while `titlePending`, and the replica asks
again every `TITLE_FOLLOW_UP_MS` (5 s, at most `TITLE_FOLLOW_UP_ROUNDS` = 18
times) until the names come. Rules:
`src/lib/bridge/conversationsView.ts`.

### Continuing with another agent

No CLI continues another's native session, so a conversation never changes
agent: *Continue with another agent…* makes a **new** one (`thread/transfer`,
architecture/02a §5.8.21). Pick the agent and model, the context to carry —
**Selected context** (default: the opening request, the newest exchanges whole,
older ones shortened, the files changed, up to ~16k tokens), **Just a
reference** (title, opening request, last exchange) or **Full copy** (the whole
history copied for you to see; the agent gets the selected context) — and an
optional first message, sent whole after the context. The bridge builds the
context (no model writes it) and proves its delivery against the turn: the new
conversation's first line reads *Continued from …* with ≈ tokens and *goes with
the first message* / *being delivered* / *delivered* / *delivery unproven*
(sent again with the next message), and *Show context* shows exactly what the
agent read; the original shows *Continued with <agent> in …*.

**In a terminal**: the dialog asks for the first message (a brief is
prefilled), the bridge delivers the context with it in the chat, and once the
agent has answered its own session — which now holds the context — is reopened
in a terminal through the same path as *Open in terminal* (`agentResume.ts`).
Zero cannot reopen a session interactively, so it offers only a chat. Launching
the CLI with the context as its initial prompt was ruled out: up to 64 KB on a
command line breaks on Windows.

The state is the one every chat surface reads (`ThreadActivity`), the same five
a terminal agent shows: **working** while a turn runs, **waiting** while an
approval or a question waits on you, **blocked** when the last turn failed,
**done** when a turn finished and you have not looked yet, and idle. It comes
from the bridge's own stream — turns starting and ending, requests raised and
resolved — so a chat needs no hooks; right after connecting, `thread/list`'s
live `activeTurnId` says which conversations are already working. Chats count
toward the worktree's leading state, its "last moved" time, the needs-you
count and the sidebar's status order.

**What you have seen is remembered.** Opening a chat (or having it in view
when a turn ends) records the thread's `updatedAt` — the bridge's clock, never
this machine's — in the window's storage (`uxnan.chat.seen`), next to a
one-time `baseline`: the newest `updatedAt` there was the first time it ran,
so an upgrade does not flag the whole history. Every thread list the replica
adopts (at start-up, on reconnect, after a missed revision) converges on it:
a thread with nothing running that moved since it was seen asks the bridge
for its newest turn only (`turn/list` with `limit: 1, fromEnd: true`) and is
**done** again when that turn completed after the mark, **blocked** when it
failed; a rename or a stopped turn is not news, and the mark moves up instead.
The marks of threads that no longer exist are dropped with each list.

**Names.** A chat's title is its thread's, the same on every client: the bridge
names a new conversation from its first message and then asks the agent for a
real title; renaming the tab renames the thread (`thread/rename`), a rename on
the phone shows here, and a name given to a new chat's tab before its first
message becomes the thread's name (`thread/start { title }`).

## The chat's agent gets Uxnan's tools

While the desktop is connected, the agent of a chat gets the same MCP server the
agents launched in a terminal get — the browser, terminals, other agents, the
whole control catalog — scoped to the project the conversation's folder belongs
to (`docs/control-api.md` → *Callers*). The desktop hands the bridge its
endpoint and a token of its own for chat agents (`desktop/attach`, over the
local channel only; the token rotates on every start and the bridge forgets it
when the desktop disconnects). Settings → Browser's switch that gives the
agents Uxnan's tools (`mcpEnabled`) governs chats too. The bridge registers it
for **Claude Code**, **Codex**, **OpenCode**, **pi** (outside its read-only
posture) and **Grok** (when its CLI advertises HTTP MCP servers); **Zero** and
**Antigravity** only read a user-global config, so their chats run without it
for now (`bridge/docs/agents.md` → *Uxnan Desktop's tools*).

## A new chat

A new chat opens on one question — *What should we build in <folder>?* — over
the composer. Its toolbar carries the **agent and model** in one pill — its menu
has a rail of the agents' logos beside the chosen one's models (an agent not
installed stays there, dimmed; picking another agent's model picks that agent)
— the agent stays with the conversation, because another CLI cannot continue a
native session, and *Default model* lets the agent decide. Beside it, the
model's knobs and the **access mode** the conversation will start in — the
shared *Access for new agents* setting (Settings → Agents), resolved to a mode
that agent offers — which can be changed before the first message. The first message starts the thread in the tab's
folder — in that mode — and the thread is titled from that message until the
agent writes a better name.

The screen is **composer-first**: the hero and the composer sit at a fixed
anchor of the pane (a share of its height above them), and the history below has
a box of its own, so no amount of history — nor the moment it arrives from the
bridge — moves them; a pane too short for it scrolls, with the composer still the
first thing in it. Below the composer, kept short and never expanding in place:
**Recent here** — the three newest conversations of this folder, whichever app
started it — and **See all conversations (N)**, which opens the Conversations tab
on this project. **Continue from…** (or *Continue from this in a new chat* in a
recent one's menu) starts this chat as the continuation of another: a line over
the composer names it and the context to carry, and the first message carries
that context to the agent chosen here (`thread/start { continueFrom }`).

The agents' own sessions in this folder that no conversation continues yet —
started in a terminal, here or elsewhere, or in the agent's own app
(`agent/sessions`, architecture/02a §5.8.19) — are **not listed here**: one quiet
line, *N agent sessions in this folder outside Uxnan →*, opens the Conversations
tab on its *Agent sessions* view. The count comes from the replica
(`ChatStore.agentSessions`, asked once per folder and again after a reconnect),
the same list that view shows; the line appears only when there is something to
say and only after the conversations loaded, so it never moves what is above.

## From a terminal to a chat, and back

A terminal running an agent the bridge drives tells the bridge which session it
holds (`agent/hold`, and whether the agent is working). While it does,
the session has one writer — the terminal: a chat of it shows *This
conversation is open in a terminal on <PC>*, its composer waits, and the phone
shows the same. Only a tab whose shell runs holds: one restored from the saved
layout keeps its session but runs nothing until its workspace is shown, and
holds it again when its agent is back and reports it. On start the desktop also
lets go of any hold the bridge still keeps for it that no tab holds — the
bridge's connection outlives a reload of the window.

- **Continue as chat** (the terminal tab's menu, or the pane's): once the agent
  is not working, Uxnan closes it in that terminal — a signal to the agent's
  process (`pty_stop_agent`), never keystrokes; the shell and the tab stay —
  and opens the conversation that continues its session. The same happens on
  its own when the phone (or a chat) asks for the session with *Continue here*.
  An agent nothing runs any more (it exited, or its restored tab's shell has
  not started) offers it too; one that left its shell is closed as a no-op.
- **Open in terminal** (the chat's menu): the agent reopens the session in a new
  terminal, with its own profile (`app.launchAgent` with `resume`, the command
  `agentResume.ts` knows). Not while the agent is working, and not for Zero,
  whose terminal UI cannot resume a session.

The terminal side lives in `src/lib/state/terminalSessions.svelte.ts`; the
replica of every hold, in the chat store (`chat.holds`).

Agents offered are the bridge's (`agent/list`), not the desktop's agent
profiles: a chat runs on the bridge's drive surface for each CLI
(`bridge/docs/agents.md`), so availability is what the bridge resolves.

## In a chat

- **Header**: the conversation's name, its agent (fixed), and *Rename* (renames
  the thread, so the phone shows the same name) / *Archive*.
- **Timeline, while a turn runs**: everything in view, in the order the agent
  produced it — prose, and between it the steps it takes. A **subagent** the
  agent delegated to is its own card, as on the phone — what it was asked to
  do, still working or failed, and its report, which opens in place
  (`ChatSubagent.svelte`). Consecutive steps (commands, edits, tool calls) form
  one **work group**: a compact
  row per step (icon, verb, detail; while it runs its verb carries a soft
  sweep of light and the working spinner sits where the state goes, red when it
  failed), each one opening to its output or diff. An open group is
  **compact**, so a turn of a hundred commands takes the room of a handful: it
  shows its latest three steps, every step still running and its two latest
  failures (a failure stays in view after newer steps pass it), under
  *Show all N steps*, which draws every step in place (*Show less* goes back).
  A live group therefore stops growing once it holds a few steps, and keeps
  its height as new ones arrive; its header counts what it holds (*Ran 60
  commands · 20 edits*), how many failed — while it runs too — and the
  spinner (`compactWork` in `timeline.ts`). The phone keeps the same groups
  (consecutive steps, split by the agent's prose) as one closed *Work log*
  line with its latest step; each client groups on its own, by the same
  rule. A *Working for 12s* line —
  the same spinner and sweep — sits under the turn. The spinner is the app's
  one "working" mark, in the same hue as in the sidebar and on the project
  cards (`ChatWorkingGlyph`, `stateHue.working`). Both move on the compositor
  alone (`transform`), so a running agent costs the app no repaint per frame
  (`ShimmerText.svelte`, `ui/spinner`). When the agent
  compacts its context, one quiet *Context compacted* line between hairlines
  marks the spot; its tooltip (and screen-reader label) says why and by how
  much — the same words as on the phone, the token counts through the one
  `formatTokenCount` the context ring uses too.
- **A long conversation renders its newest turns.** The timeline starts with
  the newest six turns and brings older ones in as you scroll up (or press
  *Load earlier messages*) — first the ones already loaded, then older pages
  from the bridge — without moving what you are reading. While you read
  history the window holds still as new turns arrive; when the tab goes to the
  background with you at the end, it goes back to the newest turns, so a chat
  tab you are not looking at keeps only those in the page (one long
  conversation used to hold 56 000 elements, and hidden chats were nearly all
  of a workspace's page). Jumping to a message on the scroll rail brings it in
  first. A place you left in history (and saved across a restart) gets the
  whole loaded page, so it reopens exactly where it was
  (`src/lib/components/chat/chatWindow.ts`).
- **Find in a chat** (`⌘F` / Ctrl+F while the chat has the focus — the same
  *Find* shortcut as a terminal's, `docs/keyboard.md`): a bar over the timeline
  that searches what you can read — your messages and the agent's prose, not
  the timeline's own labels — across every turn loaded (the window opens to all
  of them while the bar is open), with case, whole-word and regex, a count, and
  Enter / Shift+Enter to step. Every match is marked in place with the CSS
  Custom Highlight API (ranges over the text already there, so nothing
  re-renders), the current one stronger; the marks follow a reply still
  streaming. Older history the bridge has not sent yet is not searched — load
  it first (*Load earlier messages*) (`src/lib/components/chat/chatFind.ts`).
- **A terminal's output, quoted.** *Send selection to chat* (a terminal's
  context menu, or ⌘⇧L / Ctrl+Shift+L) puts what is selected in the terminal
  at the end of the composer of the workspace's most recently used chat — as a
  fenced `text` block, so the agent reads it as quoted output — and brings that
  chat forward; with no chat in the workspace it opens a new one in the
  terminal's folder with the quote as its draft (`terminals.sendSelectionToChat`,
  `src/lib/terminal/selectionQuote.ts`). It is plain text, so every agent gets it
  the same way.
- **Timeline, once a turn settles**: the work that led to the answer — and,
  when the agent answered in several responses (Codex's commentary before its
  final answer), its earlier responses — folds behind one line — *Worked for 1m 3s* (or *Stopped after …* / *Failed after
  …*) — which opens back to it, each work group then closed to its summary
  (*Ran 3 commands · 2 edits*, and how many failed), which opens compact. The closing answer stays
  open — with any notice the bridge added after it (a background task cut
  short) — followed by a card of the **files the turn changed**. In a git
  repository it is the bridge's own measure (`Turn.changes`, from snapshots it
  takes before and after every turn, for every agent — `architecture/02a`
  §5.8.7): "3 files changed +12 −4" over the first three files, each with its
  +/− (a turn that changed more lists the rest under *Show all N files*, in
  place, with *Show less* to go back — as the phone folds its list;
  `ChatFilesCard.svelte`), **Review** (the
  turn's whole diff in a dialog: the files on one side, the chosen file's
  diff on the other, unified or side by side; `TurnChangesDialog.svelte`,
  `turn/changes`) and **Undo** (after a confirmation, `turn/undoChanges`: the
  turn's files go back to how they were before it and nothing else moves; the
  bridge refuses, and the dialog names the files, when one changed after the
  turn, or while an agent works in the same folder). An undo made anywhere
  shows as *Changes undone* (`stream/turn/updated`). Outside a git repository
  the same card lists the files the turn's edit steps name, and a click opens
  one (`ChatTurnChanges.svelte`). Scrolling to the top loads older
  turns.
- **A turn that ended on the agent's usage limit** ends with a card that says
  so, when the limit resets (counted down on this machine's clock from the
  age the bridge sent) and the two ways on: **Continue with another agent**
  (the same dialog as the menu's) and **Continue when it resets** — the bridge
  holds the timer and sends "Continue where you left off." on the
  conversation a minute after the reset, with the app closed too; the card
  then counts down to it and *Don't continue* cancels it
  (`ChatUsageLimit.svelte`, `turn/scheduleContinue`, `architecture/02a`
  §5.8.14). An agent that does not say when its limit resets gets only the
  first. The phone shows the same card.
- **Review notes for the agent** (plan 017, first phase). In a file's Changes
  view and a turn's diff, resting on a line of code shows a **+** in the
  gutter; press it for that line, or drag for a range (within one hunk), and a
  small editor under the diff asks what the note says (⌘/Ctrl+Enter adds it,
  Escape drops it; `diffNotes.ts`, `diff.ts` → `noteRange`). Notes wait above
  the composer of the chat working in that folder, one chip per note
  (`src/a.ts:12-18`, the note on hover, ✕ to drop it), and go with the next
  message — before its words — or alone with **Send**
  (`ChatReviewNotes.svelte`, `state/reviewNotes.svelte.ts`). The text is the
  shared `formatReviewNotes`, so every agent reads the same thing. Notes live
  while the app runs: they are not kept, re-anchored after the file changes,
  or tracked as resolved yet (`FOR-DEV.md`).
- **The agent's reasoning sits where it happened**: each stretch of it is a
  thought among the steps of its work group (`{ type: 'thinking', text }`,
  built live from `stream/thinking/delta` by the bridge's own rule,
  `appendThinkingSegment`). Folded, a thought is one line — *Thinking* (with
  the working sweep and spinner) while it is the last thing the running turn
  did, *Thought* once anything follows it — and its own words, Markdown
  stripped, cut to the row's width. Open, it is Markdown in a box that scrolls
  past 16 rem; while it is being written the box follows the newest words,
  unless you scrolled up in it (scrolling back to its bottom follows again). A
  long thought's preview is its first 600 characters: *Show all of it* reads
  the rest (`turn/step`). The group's summary counts thoughts too (*Ran 12
  commands · 4 thoughts*).
- **A long conversation's work** is read when you open it (the bridge's
  bounded history, `architecture/02a` §5.8.8). A page brings each settled run
  of steps as one summary — its counts, how many failed, the files it changed
  and its last step — so a
  turn of hundreds of steps costs about what its prose does. Opening a work
  group shows such a run by its last step and reads nothing; *Show all N
  steps* reads its steps (`turn/steps`, in pages the bridge fits to 256 KiB)
  and draws 100 at a time, with *Show 100 more steps* for the rest (the next
  page is read when the drawn ones run out). A step is its preview: a
  command's first 400 characters and its output's last 1 200 — opening it
  shows that with an ellipsis where it was cut, and *Show the full output* (or
  *Show the full command*) reads the whole step (`turn/step`); an edit reads
  its diff when it opens, since no preview carries one. A live step arrives as a preview with its
  place in the turn (`index`): one that settles replaces itself, and a run the
  agent began before the chat was read (a page's summary) and goes on live is
  one group — its latest step in view, and under *Show all*, *Show N earlier
  steps* for the rest.
  What was read is kept while the conversation lives and goes with it
  (`chat.release`). A failure — an answer too large for the connection
  (`ResponseTooLarge`) included — says why, with *Retry*; nothing is asked
  again by itself (`ChatOnDemand.svelte`, `chatError.ts`).
- **Where you were**: a conversation opens at its end, as on the phone. A reader
  who scrolled up keeps their place while its tab stays open, also behind other
  tabs. Only the reader leaves the end, as on the phone (`followsEnd`): moving up
  counts while they have a hand on the timeline — the wheel or trackpad, a key,
  a finger, its scrollbar (`watchReader`) — and nothing else that moves the view
  does: turns taking their real height as a chat opens, a finished turn folding
  its work, the composer changing size, WebKit rounding the offset it was given
  by a pixel. While their hand is on it the view is never pulled back.
  The place is settled whenever the timeline changes size
  (`src/lib/components/chat/chatScroll.ts`): a chat tab or workspace that is
  not on screen is hidden and has no height, so one that loaded there reaches
  its end — or its kept place — the moment it is shown, and a reply streaming
  in or an image loading late keeps a reader at the end there. Scrolling up
  stops following; scrolling back to the end, sending, or the jump-to-end
  button resumes it.
- **Messages**: a long message you sent folds to its first ten lines under a
  fade, with *Show more* / *Show less* (copying always takes the whole text).
  Hovering one shows when it was sent and a copy button (the copy writes each
  attachment as its `[name]`). The images and files sent with a message sit
  **inside its text, where they were written**, as the same chips the
  composer draws (`ChatSentAttachment.svelte`, cut by
  `src/lib/bridge/inlineMessage.ts`): resting on an image shows it whole and a
  click opens it; resting on a text file shows its first lines. The bridge
  keeps them with the message and hands each over with `turn/attachment`. A
  message stored before attachments had a place in the text shows them after
  its words.
- **Approvals and questions** wait in a dock **pinned above the composer**
  until they are answered — however long that takes: nothing closes them on a
  clock (the bridge keeps them pending until a person answers, the agent
  withdraws one, or its run ends). Several questions asked at once come one at a
  time (*1 of 3*, *Back* / *Next*, *Answer* on the last; a single choice moves
  on by itself), and **1–9** pick the options of the one on screen (never
  while a field has the focus); the timeline keeps a one-line record of each (what
  was asked, then how it ended). One answered on the phone settles here too —
  live, or from the outcome the bridge stores on the card when this window was
  closed or offline (`Conversation.approvalOutcome` / `questionOutcome`); one
  the agent withdrew, or from a turn that already ended, says *No longer
  waiting for an answer* and never offers its buttons again. When a card
  arrives in a chat that is not on screen, the desktop says so once — a toast
  while the window has the focus, an OS notification when it does not
  (`src/lib/state/chatAlerts.ts`, behind Settings → *Idle notifications*).
- **Queue**: a message sent while the agent works always waits in the queue,
  and the composer says what happens next before it is sent — *it reaches it
  at its next pause* on an agent that takes input mid-turn, *it goes out when
  it finishes* on any other; the send button reads **Queue** and **Stop** stays
  next to it while a message is being written. Queued messages show **in
  place**, below everything and in the queue's order, as the outlined bubble
  (`chat.queuedBubble`) with their position (*Next in the queue*, *2 in the
  queue*) and three actions on every one, the first included: **Send now**,
  **Edit** (takes it off the queue and puts it back in the composer with its
  images and files — only once the bridge confirms — and leaves no cancelled
  bubble behind) and cancel. On an agent that takes input mid-turn the bridge
  hands the first one over when the step the agent is in ends — a long or hung
  command never locks it — or at once when the agent finished its reply and is
  waiting for work it left in the background; only during that hand-over the bubble reads
  *Reaching the agent* (`queue.delivering`, from `deliveringTurnId`) with a
  spinner and no actions, and it drops into place when the agent reads it.
  **Send now** (`queue/sendNow`) forces it: while the agent works it reads
  *Stop the agent and send this now* — it stops the running turn and that
  message runs next, on every agent; with nothing running it just runs it
  next. A turn stopped with **Stop** pauses the queue: *Resume* or *Discard*,
  in the dock.
- **A message taken mid-answer**: the turn it interrupted (`Turn.continuedIn`)
  stays whole — its prose is the answer so far, not folded into *Worked for* —
  and ends with *Continues below, with your next message*; the message it
  continued in is marked *Reached the agent while it was working*.
- **Drafts and recall**: the composer's unsent text is the tab's draft, saved
  with the layout, so it survives switching tabs and restarting; its chips are
  kept with the tab in memory (`src/lib/bridge/composerAttachments.ts` — the
  bytes are too large for the layout), so they survive switching tabs and a
  new chat becoming a conversation, and a draft that comes back after a
  restart keeps its words without them. On an empty composer **↑** recalls the
  thread's earlier messages (newest first; an attachment as its `[name]`) and
  **↓** walks back.
- **Nothing written is lost.** Every message waits in the chat's outbox
  (`src/lib/bridge/outbox.ts`, this machine's storage) from the moment it is
  sent until the bridge has it. One that did not get there — refused,
  unreachable, or the app closed before an answer (*Not sent*) — stays as a
  failed bubble, across restarts, with **Retry** (sent again as written,
  attachments and model options included), **Edit** and *Dismiss*. A message
  whose attachments did not fit the storage comes back as its words alone
  (`withAttachments`), never with markers the bridge would refuse.
- **Saved drafts.** A message coming back into the composer (**Edit** on a
  queued or failed one) never merges with what is being written: that text is
  set aside, whole, in a *saved drafts* card in the dock, kept with the tab.
  Clicking one puts it back — setting aside whatever the composer holds then —
  and the bin throws it away. A failed or queued message brings its images
  and files back too, each at its place in the words (a queued one's are read
  back from the bridge, `turn/attachment`); a saved draft keeps its chips.
- **Composer**: Enter sends, Shift+Enter breaks the line; while the agent works
  the round button stops it; the paperclip attaches files. A narrow chat keeps
  the toolbar inside the composer: its pills shrink, then the effort and access
  pills drop to their icon, then the model pill to the agent's logo. Its toolbar holds
  what can change mid-chat — the model, behind the agent's logo (every client
  sees the change; models the CLI calls older fold under *Older models*), the model's knobs beside it when it has
  any — one picker for every agent (`RunOptionsPicker`): the brain mark the
  phone uses for effort and the level's name, a menu of the model's own levels
  (one per line) with the one it runs at by
  default marked (untouched, the bridge sends that default, so what the pill
  shows is what the turn uses; an agent that names no default offers
  "Default") — and the access mode — only the modes the conversation's agent offers, out of
  *Request approval* / *Approve for me* / *Full access* / *Plan only* (the menu
  is hidden for an agent with none; a new chat starts in the shared *Access
  for new agents* mode, resolved for its agent by the bridge; a mode the agent
  no longer offers is said above the composer, with the one it runs in — the
  most permissive it offers that asks more; what each mode does per agent is in
  `bridge/docs/agents.md` → *Access modes*)
  — and a ring showing how full the context window is, when the agent reports
  it (amber past 75%, red past 90%; the figures are in its tooltip). For an
  agent with a plan the bridge reads (Claude Code, Codex, Grok) the tooltip
  adds that plan's most pressing window — its used share, when it resets and,
  when the pace so far hits the limit first, when (`usagePace.ts`) — and a dot
  on the ring marks that pace; the chat reads the plan
  (`usage.ensureProvider`) whether or not it is activated in Providers.
- **Commands, files and images** — what the phone's composer does, the same
  way. **`/`** at the start of a message lists the agent's commands in this
  folder (`agent/commands`, as the bridge learns them from the agent itself,
  loaded as soon as the agent is known), grouped as *Skills*, *Your commands*,
  *Agent commands* and *Built-in*; ↑ ↓ move, Enter or Tab completes, Esc
  closes, and a known `/name args` is sent as `turn/send { command }` — the
  bridge runs it natively or expands it — even when it was recalled, pasted or
  restored rather than typed, while an unknown `/word` goes as text. **`@`**
  asks the bridge that owns the conversation's folder, as the phone does: a
  bare `@` (or `@dir/`) lists that folder (`workspace/list`), a name searches
  the whole project (`workspace/searchFiles`, `.gitignore` honoured); a picked
  folder drills in and a picked file is inserted as its relative path —
  quoted when it has spaces, `@"My Docs/notes.md"` (a folder being browsed
  keeps the quote open, `@"My Docs/`), exactly as the phone writes it
  (`mentionText` in `src/lib/bridge/mentions.ts`).
  **Images and files** come from **+**, a paste or a drop onto the composer —
  from the system file manager (Finder, Explorer, the Linux one) or a row of
  the file tree — and each becomes a **chip inside the text, at the caret**,
  like a word of the sentence: *in this image ⟨a.png⟩ you can see X, and in
  this one ⟨b.png⟩ Y*. The message goes out exactly so — one
  `ATTACHMENT_MARKER` (U+FFFC) per chip in `turn/send { text }`, the
  attachments in the same order (`shared/src/models/inline-attachments.ts`) —
  and the bridge hands every agent the same interleaving
  (`bridge/docs/agents.md`). A chip is atomic: the caret steps over it,
  Backspace removes it whole, its ✕ takes it out (with the space that set it
  apart), copying a selection writes it as `[name]`, and pasted text arrives
  plain (never formatting, never a marker). The field is a `contenteditable`
  (`InputGroup.ChipEditor`), and WebKit needs it to do some of that itself: it
  re-marks every chip atomic after each edit (`insertHTML` drops
  `contenteditable="false"`), moves a caret that lands inside a chip to just
  after it, steps ← / → over a chip, turns an arrow that arrives as a character
  — AppKit's U+F700–U+F7FF or the classic Mac key codes (→ is U+001D), which
  WKWebView writes for an arrow with nowhere to move — into the move it meant
  (and removes any such character an edit still leaves), and carries a selectable
  stop on each side — without them, macOS WebKit's per-keystroke look at the
  text around the caret walks the whole unselectable window. macOS's inline
  predictions and autocorrection are off in it (`writingsuggestions`,
  `autocorrect`); misspellings are still underlined. Its label is the file name,
  shortened in the middle when long; an image shows a tiny thumbnail and
  resting on it shows the image whole; a file shows its type's glyph
  (`attachmentIcon.ts`). A pasted screenshot without a name of its own is
  `image-<n>.<ext>`, so two in one sentence are told apart. What each dropped
  item becomes:
  - an **image**, when the agent takes images — attached as an image;
  - a **file or folder of the conversation's project** — **mentioned**
    (`@path`, or `@"path"` with spaces, as if picked from `@`: the agent opens
    it itself);
  - a **folder from outside the project** (or the project's own folder) —
    written at the caret as its absolute path, quoted when it has spaces, the
    same text a terminal gets (`fs_is_dir` tells a folder from a file);
  - **any other file** — attached like **+** does.

  Each item stands on its own: one that cannot be attached (larger than the
  20 MB limit, gone) is named in a toast and every other item of the same drop
  is still taken. Drops go through one router, `src/lib/fileDrop.ts`: Tauri's
  native drag-drop owns the OS gesture (HTML5 file drops never reach the
  WebView), so the router hit-tests where the files land — the composer, a
  terminal pane (the path is typed at its cursor), or, for an OS drop anywhere
  else, the active terminal. The drop's position is hit-tested in CSS pixels
  (`dropPointToCss`): the webview reports it in CSS pixels on macOS and Linux
  and in physical pixels only on Windows, so it is scaled down there alone —
  dividing everywhere put the point at half its place on a Retina Mac, and a
  drop on the composer fell through to the terminal.

  The `/` and `@` panel opens above the composer while it fits and below it when a new chat's mid-pane composer has more room there,
  never taller than the room it has (`src/lib/floatingFit.ts`).
- **The scroll rail** — the phone's, for a mouse. A faint mark per message the
  user sent sits on the conversation's right edge (`ChatScrollRail.svelte`,
  anchors from `src/lib/bridge/railAnchors.ts`); the message on screen has a
  longer mark. Pointing at the strip grows the nearest mark and its two
  neighbours and shows that message with the last paragraph of its reply; a
  click, or ↑ ↓ then Enter once it has the focus, scrolls to it. It needs at
  least two messages (`railShown`). While it shows, a pane too narrow for the
  centered column to clear it (below 51rem) keeps a lane free on the
  column's right (`chat.railGutter`), so the rail never sits over a row's
  state or arrow.
  Images are scaled to 2048 px on the long edge (JPEG 85 % when larger, as on
  the phone), up to 10 per message (the phone's limit — past it a toast says
  so), and go as images only to an agent that takes them
  (`capabilities.images`). Anything else — and an image for an agent that takes
  none — goes as a **file** (`type: 'file'` with its name, up to 20 MB and 10
  per message; `fs_read_attachment` reads a picked one): the bridge writes it
  under its name in the agent's folder, so every agent opens it with its own
  tools.

## For developers

- Stores: `src/lib/bridge/client.svelte.ts` (connection + call + notification
  fan-out), `chat.svelte.ts` (thread list, actions), `conversation.svelte.ts`
  (one thread's timeline reducer, including `openRequests` for the dock; its
  turns are `$state.raw` — a turn is replaced, never mutated, which read a
  30-turn page of 400-step turns in 0.5 ms against 38 ms through deep
  proxies — and it places a live block by its stored `index` (`placeBlock`)
  and keeps what the timeline read on demand: `stepRun` / `loadSteps`,
  `fullStep` / `loadFullStep`),
  `timeline.ts` (pure: grouping a turn's parts — steps and the `work` runs a
  page summarizes — into work groups, splitting the closing answer, work
  summaries, changed files, durations; a step's failed/running state is the
  shared rule, `stepFailed` / `stepRunning` in `shared/src/models/history.ts`) and
  `streamingMarkdown.ts` (the phone's streaming split and render window).
- **One store and one replica per machine with a bridge.** `bridge` / `chat` are
  this machine's; a connected host whose account runs its own bridge gets its
  own `BridgeClientStore` (`bridges.for("ssh:<id>")`, fed by the
  `bridge:host-status` / `bridge:host-notification` events) and its own
  `ChatStore` (`chatFor(target)`), with seen marks and outbox kept apart
  (`hostSeenStore`, `outboxKey`). A chat tab carries the `target` its thread
  lives on, and its pane provides that machine's replica to every chat
  component below it (`provideChat` / `useChat`); outside a pane, actions find
  the replica by thread (`chatOfThread`). Reads from derived values use
  `chatStatusesAt(target, path)` / `chatStatusOf(target, threadId)`, which
  never create a replica. The chat UI does not offer host projects yet
  (`02g` §5.18).
- **Streaming performance.** Deltas are coalesced per render window
  (`streamCoalesceWindow`: 16–100 ms by reply length) and a reply renders as
  settled Markdown chunks, one `MarkdownView` each, so only the chunk being
  written re-renders. To measure a change, stream a long synthetic reply at the
  bridge's 25 ms batch in a browser with the CPU throttled (6×) and compare
  script time, long tasks and the worst frame before and after. Components:
  `src/lib/components/chat/`.
  - **A chat nobody can see applies nothing.** Each mounted view tells its
    conversation whether it is on screen (`Conversation.setOnScreen`, from the
    timeline's own size: a hidden tab has none); while no view is, streamed
    text waits in the conversation's buffer with no timer and lands in one
    render when a view shows again. Every other event (a block, a turn ending,
    the queue, an approval) still applies at once, the buffer first, so the
    state and its order are exactly what they would have been.
  - **Parsed once, highlighted once.** `renderMarkdown` keeps an LRU of parsed
    documents (600 / 4 M characters; a document over 200 K characters is not
    kept) and `highlightMarkdownCode` one of highlighted blocks (600 / 4 M
    characters; a block over 250 K characters stays plain), so a turn scrolled
    back into the window, a tab shown again or a remount costs a lookup. The
    chunk a reply is still writing is `live`: it is parsed without filling the
    cache, and its open code block is highlighted incrementally
    (`highlightLiveCode`: Lezer re-parses from the previous tree and only the
    lines from the last complete one are emitted again); once the turn settles
    it is highlighted from scratch, once. The results are shared and read-only.
  - **Off-screen turns are not laid out.** A settled turn carries
    `content-visibility: auto` with a remembered intrinsic size
    (`.chat-turn-settled` in `app.css`); the streaming turn does not. Chat
    images load lazily and decode off the main thread.
- The conversation model is the bridge's own, imported **type-only** from
  `shared/src` through the `$shared` alias (`svelte.config.js`): no copy that can
  drift.
- A chat tab (`ChatTab` in `terminals.svelte.ts`) persists only `cwd`,
  `threadId` and the preselected `agentId`.
- Tests: `src/lib/bridge/*.svelte.test.ts`, `src/lib/bridge/timeline.test.ts`,
  `src/lib/markdownHighlight.test.ts` (the incremental highlight equals a full
  one at every step of a growing block), `src/lib/components/chat/chatFind.svelte.test.ts`,
  `src/lib/components/ChatRow.svelte.test.ts`,
  `src/lib/components/BridgeSettings.svelte.test.ts`,
  `src/lib/state/chatTabs.svelte.test.ts`,
  `src/lib/components/chat/ChatBlock.svelte.test.ts`, and in Rust
  `cargo test bridgeclient` — which includes a contract test against the real
  built bridge (`bridge/dist`; skipped when it is not built).
- To iterate on the chat UI in a plain browser (`npm run dev`) there is no
  backend, so a chat tab shows the "bridge is off" state; drive the real flow
  with `npm run tauri dev` and a running bridge.
- To drive it against the bridge in this checkout (for instance before a bridge
  release carries a contract change): `npm run build` at the repository root,
  stop any other bridge (`uxnan-bridge stop`), run
  `node bridge/dist/src/cli.js start`, and pick *Use a running bridge*.
