# Architecture (as built)

![Layers](https://img.shields.io/badge/Clean_Architecture-core_%E2%86%92_domain_%E2%86%92_app_%E2%86%92_infra_%E2%86%92_ui-0553B1?style=for-the-badge)
![State](https://img.shields.io/badge/Riverpod_3.x-manual_DI-blue?style=for-the-badge)
![Persistence](https://img.shields.io/badge/drift-SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)

A developer-oriented map of the actual code. The canonical design is the
monorepo [`architecture/`](../../architecture/00-index.md) spec — when this doc
and the spec disagree, the spec wins (the project is ALPHA; code follows spec).

Dart package: `uxnan` (imports are `package:uxnan/...`). Android applicationId /
iOS bundle: `dev.luisgamas.uxnanmobile`. State management: **Riverpod 3.x, manual** (no
codegen). Local persistence: **drift** (SQLite). UI: **Material 3**.

## Layers

Clean Architecture under `lib/`, with a strict dependency direction:

```text
presentation ─▶ application ─▶ domain ◀─ infrastructure
     └──────────────▶ domain ◀──────────────┘
                       core (no deps)
```

| Layer | Path | Responsibility | May depend on |
|---|---|---|---|
| `core/` | `lib/core/` | Pure helpers (logger, extensions). | nothing |
| `domain/` | `lib/domain/` | Entities, value objects, enums, repository **interfaces**, domain services. Pure Dart, no Flutter. | core |
| `application/` | `lib/application/` | Coordinators, managers, processors — orchestration and use-case logic. | domain |
| `infrastructure/` | `lib/infrastructure/` | Transport (WebSocket + E2EE), storage (drift), repository **implementations**, crypto, notifications, platform. | domain |
| `presentation/` | `lib/presentation/` | Screens, widgets, Riverpod providers (DI), router, theme. | domain, application |

Rule of thumb: `domain` never imports Flutter; `presentation` never reaches into
`infrastructure` except through a provider.

## Directory map (the parts you'll touch most)

- `domain/entities/` — `Thread`, `Message`, `TrustedDevice`, `AgentDescriptor`
  (+ `AgentCapabilities`), `SecureSession`, git entities, …
- `domain/value_objects/message_content.dart` — the sealed `MessageContent`
  hierarchy + its tolerant JSON codec (text/code/image/tool/diff/mermaid/system/
  command + `approval`/`plan`/`subagent`/`compaction`/
  `assistant_response_boundary` + `UnknownContent` fallback). Compaction and
  response-boundary variants are zero-text timeline metadata.
- `domain/repositories/` — `IThreadRepository`, `IMessageRepository`,
  `ITrustedDeviceRepository`, git log repo (interfaces only).
- `application/coordinators/session_coordinator.dart` — connection lifecycle:
  transport selection, E2EE handshake, secure channel, request/response
  correlation, auto-reconnect with backoff. Exposes streams.
- `application/managers/` — `ThreadManager` (threads + active timeline),
  `GitActionManager` (status/commit/push), `FileBrowserManager` (lazy workspace
  tree, search, guarded file/image reads, writes and Git diffs), and
  `PushRegistrar` (FCM token and push key, notification taps, and the local
  notifications for replies, errors and an agent waiting on the user).
  `application/processors/incoming_message_processor.dart` turns bridge
  notifications into `DomainEvent`s.
- `infrastructure/transport/` — `WebSocketTransport`, `SecureTransportLayer`
  (handshake), `SecureChannel` (AES-256-GCM + seq/replay), `RequestCorrelator`,
  `BackoffCalculator`, `OutboundMessageBuffer`, and how a PC is reached:
  `DirectTransportSelector` races the PC's direct LAN/Tailscale hosts — and,
  on a local network, what an mDNS look-up reveals (see *Following the PC
  across networks* below) — and only then dials the PC's own relay through
  `RelayClient` (`relay_protocol.dart`
  mirrors `shared/src/relay/protocol.ts`). The relay client answers the
  relay's challenge with the phone's identity key, waits for `ready`, and
  hands back the socket — the E2EE handshake runs over it exactly as over a
  direct one. A refusal is a `RelayException` naming why (`RelayFailure`, one
  per relay close code); no direct host answering with no relay switched on
  is a `TransportException` of kind `noRoute`.
- **The route** of the live channel (`ConnectionRoute`: `lan`, `tailscale`,
  `relay` — `domain/enums/connection_route.dart`, mirroring
  `shared/src/models/session.ts`, including `isTailscaleAddress`) is
  classified once, by `SessionCoordinator`, from the endpoint the channel
  settled on (`connectedRouteStream` → `connectedRouteProvider`). Every badge,
  the connection log's relay/direct split and the remote-access hint read it;
  nothing else classifies an endpoint.
- **Back home is back to direct.** `NetworkChangeMonitor`
  (`infrastructure/transport/network_change_monitor.dart`, over
  `connectivity_plus`, settled for 2 s) tells `SessionCoordinator
  .handleNetworkChange` when the phone moves to another network; `resume()`
  does the same on foreground. While the route is the relay and the PC
  advertises direct hosts, the coordinator dials them once
  (`TransportSelector.selectDirect`, the selector's 2 s per-host timeout).
  If one answers it runs the handshake over it while the relay session stays
  live (new requests wait in the buffer), skips the bridge frames the relay
  already delivered (`SecureChannel.skipInboundThrough`), and commits it like
  a validated switch. The bridge closes the relay connection when the direct
  one registers; that close is expected, not a reason to reconnect. If no host
  answers, or the handshake fails, nothing changes. A direct session on a
  network change is only re-verified (`bridge/status`).
- **Following the PC across networks.** The direct addresses
  (`TrustedDevice.hosts`) start as the pairing QR's and are then written only
  by `BridgeReplica` from the bridge's live `BridgeSettings.hosts`
  (`sync/changes`, `stream/settings/updated`; parsed by
  `IncomingMessageProcessor.hostsOfSettings`): the list is **replaced**,
  never appended to; a field that is absent (a bridge older than it) or
  malformed changes nothing; a present, empty list means the PC's LAN server
  is off and is stored as such (`ITrustedDeviceRepository.recordHosts`). When
  they change the replica calls `SessionCoordinator.handlePcAddressesChanged`,
  and a session on the relay to that PC tries them after a 1 s debounce.
  Every try reads the stored addresses first (`_withStoredRoutes`, also used
  before every dial) and is single-flight: asked again while one runs, it
  runs at most one more after it, so a flapping network never stacks tries,
  and a failed try never touches the working relay session.
- **Selection order and timing** (`DirectTransportSelector`): (1) every
  stored address is dialed at once, each bounded by `directTimeout` (2 s), so
  an unreachable Tailscale address never delays a reachable LAN one; (2) at
  the same time — only for a PC with stored addresses, and only when
  `NetworkChangeMonitor.isOnLocalNetwork()` says Wi-Fi or Ethernet — a
  `MdnsLanBridgeFinder` look-up (the same `BridgeDiscoveryService` the
  pairing sheet uses, `_uxnan._tcp`) runs for at most `mdnsWindow` (2.5 s),
  keeping only the service whose TXT `id` is the PC's `macDeviceId`, and each
  local IPv4 literal it reveals (`DiscoveredBridge.directHosts`) joins the
  same attempt; (3) a socket that opens is only a candidate: the caller's
  `TransportSecurer` (the E2EE handshake, `SessionCoordinator._secureOver`)
  runs over one candidate at a time, bounded by `directHandshakeTimeout`
  (8 s) — stored candidates first, an announced one only once no stored
  address is still being dialed or waiting (an mDNS announcement is
  unsigned); (4) the first handshake to succeed wins, every other transport
  is closed and the browse cancelled; a candidate whose handshake fails
  (wrong identity, protocol error, silence) is closed and never retried in
  that attempt; (5) only when no candidate passed and the browse is over is
  the relay dialed — in the same attempt — and secured the same way. With no
  relay on, the attempt ends with the last handshake error (or `noRoute` when
  nothing answered) and the reconnect loop's usual backoff applies, so a
  spoofer on the LAN can neither keep the phone off its relay nor make it
  retry in a loop. The upgrade from the relay (`selectDirect`) runs the same
  candidates and keeps the relay session whatever they do. Discovered addresses are never stored — once connected the
  bridge publishes where it listens. When the browse saw the PC but nothing
  answered, the selection carries `RelayReason.sameNetworkUnreachable`, and
  when a direct address answered but failed its handshake,
  `RelayReason.directHandshakeFailed` (recorded, never shown);
  `SessionCoordinator.relayReason` (→ `relayReasonProvider`) holds it while
  the route is the relay, and PC details shows one line under the route
  badge. Worst case before the relay: about 2.5 s with nothing announced,
  up to 4.5 s when the PC is announced late and does not answer.
- Each PC record (`TrustedDevice.relay`, a `RelayEndpoint`) is written only
  by `BridgeReplica`, from the bridge's shared settings (`sync/changes`,
  `stream/settings/updated`), and re-read by `SessionCoordinator` before
  every dial; the pairing QR's one-time relay ticket is passed to the first
  dial and never stored. `RelayManager` mirrors the relay's status
  (`relay/status`, `stream/relay/updated`) and asks the bridge for the
  `relay/*` actions — the bridge owns the relay. The calls that wait on
  Cloudflare (set up, update, delete) get `RelayManager.cloudflareTimeout`
  instead of the correlator's 30 s. The relay switch, turned while its PC is
  out of reach, goes through the `ActionOutbox` like a rename
  (`PendingActionKind.setRelay`, sent with `ageMs`).
- The relay's screens: **Remote access** on a PC's details
  (`screens/profile/remote_access_section.dart`, its dialogs in
  `relay_dialogs.dart`) and the setup page (`relay_setup_screen.dart`, a child
  pushed from it). A Cloudflare token typed there goes straight into the
  E2EE request and is cleared when the call returns — never stored on the
  phone. Why the relay refused a connection reaches the UI as
  `ConnectionRecoveryState.lastRelayFailure` (the reconnect loop) or the
  thrown `RelayException` (a Connect action), and "no route from this network"
  as `lastTransportFailure == noRoute` or the thrown `noRoute` exception;
  `connect_failure_text.dart` is the one place that turns any of them into
  words (`connectFailureText`, `recoveryFailureText`).
- `infrastructure/storage/local_database.dart` — the drift schema + migrations.
- `infrastructure/storage/secure_store.dart` — OS-backed secrets. Android backup
  rules exclude the plugin's encrypted preference files; iOS uses a non-migrating
  Keychain accessibility class. An installation without its original secret gets
  a fresh pairing identity, while the root app shell keeps `metricsSnapshotsProvider`
  alive so every (re)connection rehydrates profile activity from the bridge.
- `infrastructure/repositories/` — drift implementations of the domain repos.
- `presentation/providers/` — `infrastructure_providers.dart` (infra DI) and
  `application_providers.dart` (coordinators/managers + derived stream/family
  providers the UI watches).
- `presentation/screens/` — `devices/`, `threads/`, `conversation/`,
  `workspace/`, `onboarding/`, `pairing/`. `workspace/` holds what belongs to a
  working folder rather than to a conversation: `files/` owns the
  capability-based source, Markdown, image, SVG, PDF and Git-diff viewer
  described in [`file-viewer.md`](file-viewer.md), and `git/` the source-control
  screens. Both entry screens are routes (`AppRoutes.workspaceFiles` /
  `workspaceGit`, the folder as the `cwd` query parameter) opened from a
  conversation's bar and from a folder row alike. `presentation/router/app_router.dart` is
  the flat GoRouter table, wrapped in a single `ShellRoute`.
  `presentation/theme/` holds the design tokens — including `icons.dart`, the
  `UxIcons` catalogue every glyph is named in.

**Wide windows get a permanent drawer, and only that changes.** `AppShell`
(`presentation/screens/shell/app_shell.dart`) is the `ShellRoute` builder: on
compact and medium it returns the routed screen as-is, so the phone keeps its
plain screen stack; on expanded and above it puts that screen in
`TwoPaneScaffold`'s content pane beside `NavDrawer`.

**One place answers the system back button, on every route.** `_SystemBack`
(same file) wraps the shell at one fixed spot in the tree, and it has to be
exactly one, always mounted, because of *where* the router's `Navigator` sits:
`AppShell` is above it, so the scope registers on the route **above** that
navigator. Two things follow, and both shipped as bugs before they were
understood.

Android acts on a claim published *before* the press —
`SystemNavigator.setFrameworkHandlesBack`, derived from the last
`NavigationNotification` to reach `WidgetsApp` — and a route publishes one
whenever its pop entries change. Returning the navigator bare on the
full-screen routes removed that scope and published "this app does not handle
back", so the OS closed the app rather than popping Settings, while the app
bar's arrow (a direct pop, never routed through the OS) kept working.

And the navigator underneath publishes its own claim on every history change,
from below the scope: an ordinary `Navigator` upgrades a "cannot pop" from its
subtree when it *can* pop, but nothing upgrades one that comes from a navigator
below the route answering for it. A pane opened with `go` holds one page and
says "nothing to pop", which overruled the tablet's own back handling. So
`_SystemBack` performs that upgrade itself while back is the app's to answer.

What back then means is unchanged: pop the screen you opened; with a permanent
drawer, empty the pane (`closePane`'s rule, for a deep link that left nothing
behind); on a phone with nothing to pop, walk up the hierarchy the phone would
have built; and at the overview, leave the app.

**Destinations are never wrapped.** Onboarding and pairing because there is
nothing to navigate to yet (and pairing would offer to switch to a PC you are
mid-way through adding); **settings and profile** because they are somewhere you
*went*, not something you opened from the list — and Settings splits into its
own two panes, so a drawer beside it would be a third column showing
conversations that cannot change anything on that screen. The decision is made
from the route, not the width, so it holds while a raw-pushed child screen (a
settings section) is open and across a rotation.

The route table itself does not change. A second navigator, or a branch per
pane, would give tablets their own navigation model, and every deep link, push
notification and `context.go` would have to work in both.

`NavDrawer` is **three zones and nothing else**: the PC — the header IS the PC
switcher, with one PC too (a real `switchMac` behind it; its menu lists the PCs,
opens **Manage PCs** — `AppRoutes.devices`, the phone's own PC screen — in the
pane, and pairs another; the pairing call to action takes its place when
nothing is paired) — the spaces tree via `ThreadsScreen(embedded: true)`, and the profile row
that returns the content pane to the overview. It is a `Material` rather than a
`NavigationDrawer`: that component models N fixed destinations with one
selected, and its own scrollable would nest inside the tree's.

Navigation inside the shell goes through `context.openInPane` / `closePane`
(`presentation/router/pane_navigation.dart`), which is where "a tap means two
different things" is decided instead of at every call site — list rows, the
drawer, a notification's tap and a fork all open through it, and **every back
arrow** in the app is `closePane`. On a phone it pushes and pops. On a wide
window it **replaces**: nothing was left behind, so a stack there is one the
layout gives you no way to see. Two rules hold in both layouts:

- **A screen's own guard is always asked.** The workspace screens' children (a
  file, the commit history) open with a raw `Navigator.push`, landing above the
  routed page, so `openInPane` empties `shellNavigatorKey` first (`clearPane`)
  — asking each route through its `popDisposition`, never popping it behind
  its back. A file with unsaved edits stops the pane from emptying and asks.
- **What is already open is not opened again** (a notification for the
  conversation on screen).

`closePane` pops whatever is stacked in the pane first (the git screen pushed
over a conversation returns to it); what remains is the pane's first screen,
which a wide window closes and a phone leaves one level UP — rotate a tablet
and a replaced pane becomes a stack of one, so `NeScaffold` shows its back
arrow whenever there is a level above, not only when there is something to pop.

One level up, like everything else a location says, comes from
`RouteFacts` (`presentation/router/route_facts.dart`): the ONE reader of the
route table's shape — which PC and which conversation a location belongs to,
and its parent (a PC's archive or stats → its list, a folder's screen → the
conversation it was opened from, a conversation → its PC's list).

The two panes are separate **semantics containers**. Every route a navigator
shows sits behind a modal barrier that blocks the semantics of everything
painted before it in the same container; sharing one, the content pane's
navigator hid the whole drawer from TalkBack.

**Two panes is the ceiling.** Where a surface already sits beside the drawer,
or is itself split, the next level down stacks inside its pane through a nested
`Navigator` rather than becoming a third column — see `docs/conventions.md`.
Settings uses it for its sections' own children — which is also why Settings
does not yet survive a tablet rotation: that nested stack exists only in the
wide layout, and the phone's pushed sections only in the narrow one, so
rotating mid-section loses one or strands the other (open in `FOR-DEV.md` →
*Settings survives a rotation*). The file browser and git
screens get the same shape from `shellNavigatorKey`, which is why they fill the
content pane and leave the drawer alone — whether a conversation or a folder
row in the drawer opened them.

A repository's identity is `repoKeyFor(path)`, namespaced away from the folder
at the same path: collapse state is a set of these strings, and sharing one made
collapsing the main folder collapse the whole project.

Which PC it shows comes from `shellDeviceProvider(location)`, resolved by how
much each source knows — the PC the route belongs to (`routeDeviceProvider`:
the one it names, or its conversation's), then the **PC in focus**
(`focusedDeviceProvider`, persisted through `ThreadListPreferencesStore`), then
the connected PC, then any paired PC — each answer checked against the PCs
actually paired, so a removed PC never leaves "no devices" behind while others
remain. The focus has one writer and three ways in, all acts of going to a PC:
the shell reports every route that belongs to one, the drawer's PC switcher
focuses its choice (and empties the pane, whose contents belong to the PC you
left), and a newly paired PC takes the focus as it appears.

A conversation reads **its own** timeline (`threadTimelineProvider(threadId)`),
never "whatever the thread manager has in front": two conversations can be
mounted at once (a notification's pushed over the one you were reading), and
the one underneath used to show the other's messages once you went back. It
listens to `paneRouteObserver` to take the thread manager back when it returns
to the front, and closes itself when its thread is deleted.

The home screen (`presentation/screens/devices/my_devices_screen.dart`) is the
**overview**. Its bar carries the product's identity rather than the screen's —
`_BrandMark` as the title, a `ProfileAvatarView` action on the right — and its
heading is `_OverviewHeadline`, a two-row greeting plus a status line that
simply scrolls away under the pinned bar. Facts come from
`phoneNameProvider` (the name the person gave this phone, the one every PC
shows — never the device's model name), `trustedDevicesProvider`,
`connectedDeviceProvider` and
`memberSinceProvider`; each is dropped rather than faked when absent.
`memberSinceProvider` reads the metrics **cache** only — `profileMetricsProvider`
falls back to aggregating the whole local database, which the app's first screen
must not trigger.

Each PC card is an identity row (glyph with a status dot · name · address · a
labelled last-connection line · overflow menu) over a row of `NeBadge`s —
connection, and a live one when agents are working — with Connect and the
conversation count on the bottom row. Status and route share one badge,
`ConnectionStatusBadge` (`widgets/transport_badge.dart`) — the same one the
PC's details wear, and the same label/icon mapping (`connectionRouteLabel`,
`connectionRouteIcon`) the drawer's `TransportBadge` uses, so none of them can
drift apart. The connected card also carries `RemoteAccessHintCard`
(`screens/devices/remote_access_hint.dart`) while the phone reaches the PC on
the LAN or Tailscale and the PC has no relay or has it off
(`remoteAccessHintProvider`): *Set up* opens the relay setup page, *Turn on*
sends `relay/set`, and closing it hides it for that PC for good
(`RemoteAccessHintStore`). The counts come
from the local thread cache (`deviceThreadCountProvider`,
`deviceWorkingCountProvider`, both on `deviceThreadsProvider`), so they describe
a PC the phone is not currently connected to. Those providers count only threads **explicitly tagged** with that
`deviceId`: the threads list deliberately shows untagged legacy threads under
every PC, and counting them the same way would inflate every card by the same
threads.

The profile screen carries no identity card — that would duplicate the
overview's header one screen deeper. Editing the profile and the ledger
export/import live in its app-bar overflow menu (`profile_backup_actions.dart`),
disabled while no PC is connected because the bridge is what seals and verifies
the file.

Connection feedback stays scoped to the actual PC card, and says only what is
known:

- A live session's connection badge names its route (`LAN`, `Tailscale`,
  `Relay`, each with its own glyph) — falling back to a plain "Connected" when
  the route is not known yet, never to an empty badge.
- A PC whose attempt is in flight reads `Detecting…`. The path is deliberately
  withheld until the channel is live, because it is not known yet.
- A disconnected PC reads `Disconnected`, and only its own card's Connect button
  goes to `Connecting…` while its own attempt runs.

The status dot on the machine glyph carries the same three states, so the card
is readable before any of its text is.

A PC's conversations are grouped by the **folder** they run in, by
`groupThreadsByWorkspace` (`application/services/workspace_grouping.dart`) — a
pure function over `threadsProvider` + `projectsProvider`, so the whole
inference is testable and the `git/worktrees` contract can replace it without
touching the UI. Paths are matched after normalising separators and case; the
path shown and copied is the one that was reported. `projectsProvider` is the
PC's **project registry** as the replica keeps it — the list Uxnan Desktop
shows — so a folder that is a project takes its name, a project with no
conversation yet still gets its (empty) row, and the long-press sheet of a
project folder offers removing it from the registry (`project/remove`: the
folder and its conversations stay).

**A conversation belongs to a project by its `projectId`, not by its folder**
(architecture/02a §5.8.17). Once the registry has loaded, a conversation whose
`projectId` is no longer registered — the project was removed on the phone or
on the desktop — goes to the one **Other conversations** group
(`kOtherGroupKey`, last in the list, no folder actions) instead of heading a
group under its old folder's name, which read as the project never having
left. Removing a project neither deletes nor archives its conversations.
Before the registry loads, and for a conversation stored by a bridge older than
the registry (no `projectId`), the folder still decides.

**Open and closed** (architecture/02a §5.8.16). Whether a conversation is open
is the bridge's (`ThreadStatus.active` / `closed`), the same set the desktop's
sidebar shows: closing a desktop chat tab closes it here too. Inside each
folder the list shows the open conversations, plus a closed one while it needs
the person (`agentRunStatusProvider` not idle), then one **N closed
conversations** row that unfolds the rest (`splitOpenConversations` in
`application/services/open_conversations.dart`, pure; the unfolded folders are
`expandedClosedFoldersProvider`, in memory, so every launch opens on the
working set). Swiping a row toward the start closes it — or reopens a closed
one — with an undo snackbar; the long-press menu offers the same
(`ThreadManager.closeThread` / `reopenThread`, through the `ActionOutbox`
like archive). Sending a message to a closed conversation reopens it, locally at
once and on the bridge when it stores the turn. Reading one changes nothing.

**The catalog** (`conversation_catalog_screen.dart`, architecture/02a §5.8.21)
is every conversation of a PC in one searchable list — the search action of
the conversations list, and *See all* on the new-conversation screen (scoped to
its project). Filters: scope (*This project* / *All*, when opened for a
project), agent, state (`CatalogState` over `agentRunStatusProvider`), origin
and archived (`CatalogFilters`, pure). Empty query: grouped by age
(`CatalogAge`: today, this week, earlier). With a query, **titles** are
matched here over the replica, instantly, and **what was said** is asked of the
bridge (`thread/search`, debounced 250 ms, at least two characters, paged by
`nextCursor`) — the bridge owns the history and keeps a text digest of it,
while the phone holds only what it opened. The two are listed apart; an
answer to an older query is dropped. Content search needs
`features.conversations` and a live channel to that PC; otherwise the catalog
says so and still filters titles.

**Continuing a conversation** (`conversation_continuity.dart`) is one pair of
actions shared by the list's long-press sheet and the conversation's menu:
*Continue with another agent…* (`ContinueConversationSheet` → `thread/transfer`
with an idempotency key, the agent cards of the new-conversation screen, a
model, the strategy — selected context, a reference, a full copy — and an
optional first message) and *Fork* (`thread/fork`). Both make a NEW
conversation; the source stays. A continuation shows where it came from at its
start (`TransferOriginCard`: source, agent, ~tokens carried, the status the
bridge proved — pending, sent, delivered, unverifiable — and the exact context
via `thread/transferContext`); its source lists it after its last message
(`ContinuationsCard`). The new-conversation screen shows the folder's three
latest conversations, *See all (N)* and *Continue from…*
(`thread/start { continueFrom }`). `Thread.transfer` / `continuations` are kept
in `threads_table.continuity_json` (schema v14).

A **repository level** sits above the folders when the bridge can prove one:
`git/worktrees` (`workspaceRepoTableProvider`) says which folders are worktrees
of which repository. It asks about the folders **on the list** — the distinct
`cwd`s of this PC's conversations — not about the bridge's configured roots:
`workspaceRoots` is optional and frequently empty, since a conversation can be
started anywhere through the folder picker. One reply names every sibling of its
repository, so folders already covered are skipped and ten worktrees of one repo
cost one call. It is never inferred from
path prefixes — a worktree can live anywhere (beside its repository, or grouped
under the folder uxnan manages, where it shares a prefix with worktrees of other
repositories), so a shared prefix says nothing, and inferring it is what sank the
first attempt at this level.

`buildWorkspaceTree` then applies the two rules that keep it honest: a
repository node appears only when it relates **two or more** folders (a heading
over one folder is chrome, not structure), and a folder that relates to nothing
stays where it is rather than being swept into an "other" bucket. On a bridge
without the method the table is empty and the list is exactly the flat one it
was before.

`ThreadsScreen` flattens the folders into typed rows (`_WorkspaceRow`,
`_ThreadRow`) so the sliver stays lazy. Folder collapse is persisted as the set
of **closed** keys (`collapsedProjectsProvider`), so a folder seen for the first
time is open. **Each level has its own ordering, persisted the same way**:
`listSortProvider(SortLevel.projects | worktrees | agents | archive)` — one
`ListSortSetting` class, one `ListSort` enum. `projects` orders the WHOLE top
level, one-folder projects and repositories alike: comparing two repositories
by one setting and a repository with a folder by another is not an ordering,
and the list came out however the sort visited it. `worktrees` orders the
folders inside a project and is only offered when one has them; `archive`
offers fewer. The list takes the projects of the PC it shows
(`projectsProvider(deviceId)`), and the worktree table only when that PC is the
connected one — it is the connected bridge that answers `git/worktrees`:

| | Meaning |
|---|---|
| `status` | What wants you first: waiting, then blocked, then working. Ties break on recent activity — what you were most likely looking at. |
| `activity` | What moved last. |
| `created` | Newest first. A folder has no creation date of its own (the bridge reports a path, not a history), so `workspaceCreatedAt` stands in with the **oldest conversation inside it**: when work there began. |
| `name` | Alphabetical. |

The worktrees **inside** a project are ordered by the same setting as the
top-level ones: `buildWorkspaceTree` takes a comparator instead of sorting them
itself, which is what previously put them out of the menu's reach. Without one
it still leads with the main worktree.

The menu itself asks in **two steps** — levels, then that level's orderings —
because offering all of them at once was seventeen entries and ran off the
screen. Both steps open at the same anchor (`menuPositionUnder`), so the second
does not read as a different control; the first shows each level's current
ordering so the common question is answered without drilling in; and a screen
with one level to order skips straight to its orderings.

Only the agent ordering is persisted; the other two are in memory, because they
are usually changed to answer a question rather than set once as a preference.
The archive offers a **reduced** set (`kArchiveSorts`: created and name):
archived work is finished by definition, so `status` and `activity` would sort
by a value that can no longer change.

A folder row is two lines whose **second one changes with the fold**: open, just
the conversation count, since every conversation carries its own agent mark and
state one row below; closed, the agents inside it as well, plus the strongest
state among them on the first line. Folding must not hide what the screen exists
to surface. The count yields before the marks do, so a long translation
ellipsizes instead of overflowing the row.

The **archive** (`archived_threads_screen.dart`) stays a flat list on purpose.
The active list groups because the question it answers is *where work is
happening*; the archive answers *which one was it*, and a search field with a
date sort answers that better than a hierarchy you have to expand — grouping
would put a navigation step in front of a lookup.

Each folder's **git state** comes from `workspaceGitProvider`
(`presentation/providers/workspace_git_provider.dart`), a per-cwd
`git/status`. Its rules are about cost: only while connected to that PC, only
while the indicators are on screen (`autoDispose` — a collapsed folder draws
none, so nothing is watched and nothing is fetched), and at most one request per
folder per `kWorkspaceGitThrottle` (15 s). The refresh that matters arrives on
`gitStatusBusProvider` after a commit, push or pull, so the poll is the slow
safety net rather than the mechanism. The row omits zeros, caps at three
signals, and draws nothing at all when it has no answer — never "clean".

A thread row reads state → agent → text (`thread_tile.dart`), mirroring
`uxnandesktop`'s agent rows: `AgentStatusIndicator`, then a bare `AgentLogo` a
step larger, then the title over its second line.

An agent's state in the thread list is **derived, not reported**:
`agentRunStatusProvider` (`presentation/providers/agent_run_state_provider.dart`)
folds turn activity, the pending-question set, sign-in status, queue state and
unread into one `AgentRunState` plus two modifiers. The desktop's equivalent
comes from a hook server it owns; nothing in the bridge carries it, so this must
not be mistaken for a fact the PC sent.

The pending-question set is the piece that makes it useful in a list:
`ThreadManager.awaitingInputStream` records the approval/question blocks as they
arrive **for every thread**, not just the open one, and clears them when the user
answers or the turn ends. It is in-memory only, and rebuilt on resync because
`turn/list` serves those blocks as stored (only steps are summarized).

An approval or question **never closes on a clock**: the bridge keeps it
pending until a person answers it here or on another client, the agent
withdraws it, or the run that asked ends. A card's settled state is, in order,
the outcome the bridge stored on the block (`ApprovalRequest.outcome` /
`QuestionRequest.outcome`, read through `ApprovalResponseState.settled` /
`QuestionResponseState.settled`) — so a card answered on the desktop while the
phone was asleep settles from the next history read — then this phone's own
record (`ApprovalResponses` / `QuestionResponses`, persisted). A withdrawn one
(`withdrawn`: no person answered) reads *No longer waiting for an answer*,
never a decision nobody made. When a card arrives, `PushRegistrar` raises one
local notification for it (keyed by the request id, behind the *Needs you*
preference) unless that conversation is on screen, and removes it when the
request is resolved anywhere.

### Background push is sealed for this phone

With the app in the background or closed, the bridge reaches the phone through
the push gateway (architecture/02a §5.10.2), and what arrives is sealed to the
phone's own X25519 push key (§5.9.5):

- `PushKeyStore` (`infrastructure/notifications/push_key_store.dart`) creates
  the key once and keeps its private half in secure storage
  (`SecureStore.pushPrivateKey`); `PushRegistrar` sends the public half as
  `pushKey` on `notifications/register` and reports the bridge's answer
  (`registered` / `reason`) to `backgroundPushOffProvider`, which Settings →
  Notifications explains when the PC cannot push.
- `PushSealCrypto` (`infrastructure/crypto/push_seal_crypto.dart`) opens a
  sealed push: X25519 + HKDF-SHA256 + AES-256-GCM, pinned to the bridge by the
  shared vector `shared/test/vectors/push-seal-v1.json`.
- `SealedPushHandler` (`infrastructure/notifications/sealed_push_handler.dart`)
  opens it, parses `SealedPushPayload` (`domain/value_objects/`), shows the
  notification once (`SeenPushIdsStore`) with `PushNotificationStrings.forPush`
  — or takes it back for a `resolved` push — and drops anything that does not
  open, silently.
- `firebaseMessagingBackgroundHandler` runs that handler in the isolate FCM
  wakes, with the copy from `backgroundPushStrings()` (the language picked in
  the app, else the device's); the app's foreground handler runs the same one
  behind the usual suppression (conversation on screen, or a live session).

## Dependency injection / provider graph

Manual Riverpod. Infrastructure is constructed in `infrastructure_providers.dart`
and composed in `application_providers.dart`. The important ones:

- `sessionCoordinatorProvider` → the `SessionCoordinator`.
- Stream providers off the coordinator: `connectionPhaseProvider`,
  `connectionRecoveryProvider`, `activeMacProvider`, `trustedDevicesProvider`.
- `threadManagerProvider` → `ThreadManager`; UI watches `threadsProvider`
  (all threads) and `activeTimelineProvider` (the open conversation).
- `bridgeReplicaProvider` → `BridgeReplica` (created eagerly in `app.dart`, so
  it syncs from the first connection); `projectsProvider` (the connected PC's
  registry), `bridgeHomeProvider` (its start folder), `bridgePresenceProvider`
  / `desktopLinkedProvider` (who else is on that bridge) and
  `agentsChangedProvider` (`stream/agents/updated`, re-reads `agent/list`).
- `agentsProvider` (`agent/list`), `agentModelsProvider(agentId)`
  (`agent/models`, read again when `agentVersionProvider` changes: that agent's
  CLI was updated on the PC), and `agentCapabilitiesProvider(agentId)` (capabilities with
  a permissive default when unknown).
- `gitActionManagerProvider` + `gitRepoStateProvider` / `gitActiveActionProvider`.
- `pushRegistrarProvider` (kept alive by `_PushHost` in `app.dart`).

## Data flow (bridge → UI)

1. `SessionCoordinator` connects, performs the E2EE handshake, and opens a
   `SecureChannel`. Outbound RPCs go through `sendRequest`; inbound frames are
   exposed as the `incomingMessages` stream. **Each frame is decoded once per
   layer, one frame at a time:** `SecureTransportLayer.decodeFrame` parses the
   frame's JSON once and hands it on (the envelope is built from it), the
   channel decrypts, and `JsonPayloadDecoder` parses the plaintext — on a
   background isolate (`Isolate.run`) when it is 64 KiB or more, a page of
   history; in place for everything smaller. Frames queue behind each other
   (`_inbound`), each finished before the next starts, so a page decoding off
   the UI isolate is never overtaken by a delta that arrived after it, and the
   envelope sequence advances in order. A frame that cannot be read is
   dropped without stopping the ones behind it.
2. `IncomingMessageProcessor` classifies inbound notifications into typed
   `DomainEvent`s (turn started/delta/completed/error/aborted, git progress).
3. `BridgeReplica` keeps what the bridge owns — conversations, projects, the
   start folder, presence — as a **replica** (architecture/02a §5.8.17). Per
   PC it stores a cursor `{ storeId, rev, home }` (`replica_cursors`) and calls
   `sync/changes` on connect, on app resume and whenever a notification's
   `rev` skips one; the answer is either what came after the cursor or a full
   snapshot (`reset`), which replaces that PC's threads and projects. A
   notification is applied only when it is newer than what was applied, so a
   late one never undoes a newer state. Threads are written through
   `ThreadManager.applyReplicaThreads` — the **only** path by which a thread
   the bridge reports reaches the store — so no second writer can disagree
   with it. Messages sort by the bridge's `Turn.seq`
   (`orderIndex = seq * 1000`, the prompt before its reply).
   What the user does while a PC is out of reach — renaming, archiving,
   unarchiving or deleting a conversation, renaming the PC — shows at once and
   waits in `ActionOutbox` (`pending_actions`). The replica sends it
   **first** when that PC is back, each action with `ageMs` (how long ago it
   was decided, so the two clocks never have to agree), and reads nothing if
   it could not: the bridge applies an action only if nothing decided the same
   thing later elsewhere — the latest one wins.
   Names are shared too: the PC's (`settings.name`, adopted into the paired
   PC's record here) and each phone's. On connecting, `PhoneNameManager`
   describes this phone (`device/describe`) with its name and how long ago it
   was chosen, and adopts a name given to it on another client later.
4. `ThreadManager` applies streaming events to a `TurnTimelineSnapshot` (via a
   reducer), persists finalized messages to drift, and exposes the timeline as a
   `BehaviorSubject` stream. A completion re-reads the authoritative turn and
   reconciles terminal text additively, so a final payload cannot overwrite
   earlier native assistant messages. **Deltas are coalesced, in a window
   that grows with the reply** (`_streamCoalesceWindow`, 16→100 ms): the reply
   is rendered as Markdown while it streams, so rebuilding per delta re-parsed
   all of it every time, making a turn quadratic in its own length. A fixed
   one-frame window does not help — deltas land in bursts, even after the
   bridge coalesces the agent's output over 25 ms before sending — so
   the window widens as the text grows, which is where the cost is (measured on
   a 6 000-char reply: 18.9 s of rebuild work per delta, 3.4 s at 100 ms).
   Nothing is dropped: whatever lands inside the window renders together on the
   next frame. Only deltas coalesce — a completed turn, a content block or a
   re-sync still renders immediately.
   **A settled paragraph is no longer rebuilt at all.** Streaming prose is cut
   at boundaries that cannot move again (`streaming_markdown_split.dart`) and
   each finished chunk keeps its widget instance, which Flutter skips rather
   than rebuilding; only the chunk still growing is rebuilt. The cut refuses any
   blank line inside a code fence or before a line that could continue the block
   above it, and the two renderings are compared **pixel by pixel** in
   `streaming_markdown_fidelity_test.dart` — Markdown split in the wrong place
   renders differently, so "it looks the same" is asserted, not assumed.
   Measured on device before this: 5.4 ms per frame at p95 under 4 500
   characters against 28.1 ms past it, with the raster flat at 3.7 ms.
   **Do not lower the coalescing window to chase more smoothness.** Once a
   rebuild became cheap it looked like the obvious next step, and it is a dead
   end: measured across twelve samples the actual repaint rate always sat well
   under what the window already allows (17 per 3 s where 100 ms permits 30).
   The rate is limited by how fast text arrives, not by the window. The lever
   that IS left is a display buffer decoupled from arrival — see `FOR-DEV.md`,
   and note it is perception rather than throughput. How to re-measure any of
   this is in [`testing.md`](testing.md).
5. `assistant_response_boundary` metadata keeps those native messages ordered;
   `compaction` metadata marks only protocol-confirmed context compactions. Both
   survive `turn/list` re-sync and are excluded from copy text and previews.
6. **Nothing polls.** The bridge watches the native transcript of every
   conversation a client reads and announces a merge with
   `stream/history/changed { threadId, rev }` (architecture/02a §5.8.8, *The
   history watcher*). For the open conversation, `ThreadManager` re-reads the
   newest page — the same bounded resync as opening it — so completed turns
   written from another supported client arrive as ordinary user + assistant
   messages; a change to a conversation that is not open is ignored (it is read
   when it opens). Reads are deduplicated: one already in flight takes at most
   one queued follow-up, so a change announced mid-read is never lost and a
   burst is one more read. Reconnect, resume and navigation still re-read at
   once, and local user messages are matched by turn id.
   A newest-page read also **drops the messages of a turn the bridge no longer
   reports** — the bridge owns which turns a thread has, and without this a turn
   it removed (a duplicate its own history import had created) would render from
   the phone's store forever. Deliberately narrow: only inside the window that
   page covers, so an older page loaded by scrolling up is untouched; never the
   streaming turn, a queued one, or an echo that has no turn id yet; and never a
   message written after the read began, so a send that lands while the page is
   in flight survives.
7. The UI watches the derived stream providers and rebuilds reactively. Partial
   assistant prose and settled prose both pass through the shared
   `MarkdownBody` + `uxnanMarkdownStyleSheet` path, so formatting does not switch
   from visible source syntax when a turn completes. While its turn runs
   (the timeline's `streamingTurnId`) everything stays visible; once it
   settles, the work that led to the answer — the steps, and the earlier
   responses when the agent answered in several — folds under one quiet line,
   the desktop's rule (`splitAnswer`, the same in `uxnandesktop/src/lib/bridge/
   timeline.ts`): the answer is the text after the last block or after the
   agent's last response boundary, and the views it showed stay with it. The
   line reads **Worked for 5m 52s** when the turn's duration is known
   (`Turn.completedAt − createdAt` from `turn/list` / `turn/read`, kept on the
   assistant message as `Message.turnDuration`), else **Show the work**, and
   opens through the same segment builder as the answer (`_responseSegments`:
   prose + collapsed work-log groups).
   **A delta builds the live reply and nothing else.** The timeline's messages
   are drawn by `ConversationMessageList` (one lazy `SliverList.builder`),
   which keeps each message's bubble widget with what it was built from — the
   `Message`, whether its turn is running, whether it was steered — and hands
   the same instance back while those stay equal; Flutter skips an identical
   widget without building it. Settled messages are the very same objects
   from one snapshot to the next (`ThreadManager` keeps the stored window and
   rebuilds only the live message), and a message read again from the store
   compares equal, so it is kept too. Counted, not timed, in
   `conversation_message_list_rebuild_test` (8 settled bubbles, 40 deltas:
   320 → 0 bubble rebuilds, 37 760 → 0 element rebuilds). Images decode once:
   every message image goes through `MessageImageBytes`, whose inline bytes
   come from `Base64BytesCache` — the same buffer for the same payload, so the
   image cache hits — and the chat thumbnail is a `ResizeImage` at its drawn
   size. Code blocks use `HighlightedSource`, which parses per element once and
   keeps the last parses in `HighlightParseCache`. A Markdown body parses when
   it mounts and again only if its text or style sheet changes
   (`flutter_markdown_plus`), which is why `uxnanMarkdownStyleSheet` must give
   equal sheets for an equal theme (`markdown_style_sheet_stability_test`).
8. **Opening a conversation draws it in the first frame, at its newest
   message.** `ConversationScreen` opens its conversation in `initState`, and
   `threadTimelineProvider` reads `ThreadManager.timeline` directly until the
   stream catches up, so the screen's first build already has it.
   `ThreadManager` keeps the opening window (newest 12 messages + 1) of the
   last 8 conversations shown in memory and, each time a PC's replica syncs,
   reads it ahead for that PC's 6 most recently active open conversations
   (`warmRecentWindows`; one not moved since its last read is skipped). The
   store's watch and the newest page then replace it as before. A
   conversation with nothing stored is `reading` (loader) until its newest page
   is answered — never "No messages yet" in between. **The timeline is laid
   out from its newest message**: `CustomScrollView(reverse: true)` with the
   slivers listed bottom-up (composer spacer, continuations, messages, "show
   earlier", transfer card, top-bar spacer) and `ConversationMessageList`
   newest-first (index 0 = newest; `findChildIndexCallback` keeps each
   message's element when one arrives below it). Offset 0 is the newest
   message, so the first frame lays out only what fits at the bottom and a
   streaming reply grows upward in view. `TimelineScrollController` keeps a
   reader who scrolled away still: each message is a `TimelineAnchor`, and
   after every layout pass the controller checks that the topmost message on
   screen is where the offset alone would put it; if something below it
   changed size (reply, turn cards, composer, a new message, the keyboard) it
   corrects the offset in that same layout (at most 4 corrections a frame).
   Positions are read from layout data (the list's `layoutOffset`, its
   `precedingScrollExtent`, the height the anchor cached), never from sizes
   or transforms, which may not be read mid-layout. While the reader follows,
   it rests at offset 0; a saved position is the distance from the newest
   message (`holdAt`); "show earlier" adds older messages above without
   moving anything; the rail jumps by measuring the bubble against the top
   bar. The replica's `live` set marks
   every thread of the PC as turn-state-known, so the composer does not hedge
   with *Queue* while the page loads. Guarded by `conversation_open_test`,
   `conversation_message_list_rebuild_test`,
   `timeline_scroll_controller_test` and `thread_manager_open_test`.
9. Assistant prose sends explicit Markdown links, detected bare local paths and
   inline-code paths through one callback. `FileBrowserManager` asks the bridge
   to resolve the citation on the PC, then opens `FileViewerScreen` with the
   returned `cwd + path`. A relative citation stays rooted at the conversation;
   an absolute or parent-relative citation may switch the viewer to a sibling
   worktree's Git root. Mobile never tries to reinterpret PC paths locally.

## Connection log and diagnosis

Why the phone cannot reach a PC is answered from the phone's own record of
trying (architecture/02c §11.5):

- **One log.** `ConnectionLog` (`application/services/connection_log.dart`)
  keeps the last 200 `ConnectionLogEntry`s, oldest first, across app runs
  (`PreferencesConnectionLogRepository`, one write per burst after 2 s). Each
  entry names its PC (`deviceId`, never copied out), a kind, the route (LAN /
  Tailscale / relay), whether it worked, a `ConnectionLogReason` and a time.
- **Three writers, none of them the session.** `DirectTransportSelector`
  writes what it tries — each dial, a local-network sighting, each handshake,
  the relay's answer, *no route*; `ConnectionLogRecorder` follows the
  coordinator's public streams for sessions gained and lost, retries and
  giving up; `app.dart` writes the resume / network-change triggers (a resume
  only while disconnected). `SessionCoordinator` does not know the log
  exists.
- **Redacted by construction.** A failure is named by `connectionErrorReason`
  (`infrastructure/transport/`) from a closed vocabulary — socket refused /
  unreachable / timed out / name not found, the bridge closing the socket
  during the handshake, an expired handshake (clocks), another device at the
  address, the relay's close codes. No address, routing id, key, code or
  exception text is ever stored, so the log is copied as it is
  (`connectionLogReport`, with ages instead of clock times).
- **One diagnosis.** `diagnoseConnection` (`domain/services/`) reads one PC's
  entries since it was last connected and names the most likely
  `ConnectionCause`, from stated refusals (version, phone removed, clocks,
  relay full, PC offline) down to inferences from silence (Wi-Fi isolation,
  bridge not listening, different networks, phone offline, PC asleep).
- **Checks that test, in place.** `ConnectionDetailsScreen` shows the likely
  cause above a fixed set of eight connection checks (`ConnectionCheckKind`):
  the phone's network, the PC's LAN and Tailscale addresses, the relay, the
  secure session, the round trip, the bridge's version and notifications. They
  run when the screen opens and on *Check again*; each row (icon, title, one
  line, a state mark) updates where it is — a run never adds a row.
  `ConnectionCheckRunner` (`application/services/connection_checks.dart`)
  drives them over `ConnectionCheckProbes`, whose real implementation
  (`SessionConnectionCheckProbes`) asks each owner and never disturbs a live
  session: `TransportSelector.reach` opens a socket to each address of a route
  and closes it with **no handshake** (the bridge never registers it, so it
  cannot replace the session); `RelayClient.reach` asks the relay
  `GET /v1/version` over HTTPS (no room is touched); the session check opens
  one only when the phone holds none for another PC — the way *Connect* does
  (`switchMac`) or by hurrying the retry already waiting (`resume`), never a
  second attempt beside one under way; the round trip is the
  `verifyConnection` the app already uses. What the route probes find is kept
  in memory as evidence (`ConnectionCheckRun.evidence`, never written to the
  log) and read by `diagnoseConnection` together with the log. A direct route
  that does not answer is a failure only while no session is held.
- **The log is its own screen.** `ConnectionLogScreen` lists the PC's log
  newest first, filters it to the failures and by route, and copies or shares
  the whole redacted report — with the latest checks, in the same fixed codes
  — whatever the filters show. Both screens open from the offline banner on a
  PC's conversation list and from the PC's details (the log through the
  details screen). On an expanded window or pane the cause and the log link
  sit beside the checks.

Conversation titles come from the bridge only: a provisional one from the first
prompt, then a generated one, the same for the phone and the desktop. The app
never renames on its own; a manual rename (`thread/rename`) is the user's and
the bridge never overwrites it.

## Bounded history (plans/046)

No cost of opening or following a conversation grows with its length. The
bridge serves a page the way it reads (architecture/02a §5.8.3, *What a page
carries*), and the phone keeps that shape end to end:

- **Stored as served.** A reply's contents are its text runs, its other blocks,
  and each run of steps (commands, edits, tool calls, thoughts) as one
  `WorkRunContent` (`type: 'work'`: stored index range, counts — `thoughts`
  among them — failed, running, changed files, a preview of its last step).
  There is no `Message.blocks` and no reasoning of the turn as a whole: a
  stretch of reasoning is a `ThinkingContent` step where it happened, built
  live from `stream/thinking/delta` by the bridge's one rule
  (`appendThinkingSegment`: grow the last segment if it is a thought, else open
  one at the end), and live only while it is the last segment of the running
  turn. A live turn holds its steps one by one — the bounded previews
  `stream/content/block` sends with their stored `index`, and thoughts with the
  index their position gives them — a step whose index a run seeded by a
  mid-turn resync covers settles into that run (`absorbStep`), a delta
  continuing the thought a seeded run ends on grows that run's preview, and
  the turn is folded (`foldWorkRuns`, a thought's preview cut to 600
  characters with `textChars`) before it is stored — so a run summarized
  mid-turn and the steps after it end as one. The rules mirror `shared/src/models/history.ts` in
  `domain/services/work_runs.dart`; the budgets in `HistoryBudget`.
- **Detail on demand.** `ITurnDetailRepository` (`BridgeTurnDetailRepository`,
  a small in-memory LRU) reads `turn/steps` and `turn/step`. A work log asks
  for a summarized run's steps only when it opens, a page at a time (*Show
  more steps*); a cut command or thought opens whole; a changed file's diff is
  gathered by `FileEditsLoader` (its edits found in the runs' steps, each body
  read by index). Anything whole opens on `TurnDetailScreen`, which lays the
  text out lazily — one row per line, long lines cut into 1 000-character rows
  — however large it is. Offline, a run shows what it amounts to and loads once
  the computer is connected; a `-32011` refusal shows "too large", never a
  retry loop.
- **Cheap re-syncs.** `_persistTurns` reads the page's stored messages as
  heads (`getMessageHeadsForTurns`, no contents decoded); an assistant answer
  carries the fingerprint of the wire message it was built from
  (`jsonFingerprint`, `Message.fingerprint`), so an unchanged one is neither
  decoded nor rewritten, and one that only moved is read whole alone. Pruning
  dropped turns reads heads too. Paging backward starts where the page did
  (`TurnList.offset`), because the bridge trims a window to fit 1 MiB. A
  refused newest page (`-32011`) leaves the conversation as it was. A
  conversation is re-read only when something says it changed (the history
  watcher's notification, a reconnect, a resume, opening it) — never on a
  timer.
- **Thoughts in the work log.** A thought is a row among the commands: one
  line — **Thinking** with the shimmer while it is written, else **Thought**
  and its own text flattened — that opens in place as Markdown in a box at most
  240 dp tall, which follows the newest text while it streams until the reader
  scrolls up (`_ThoughtRow` / `_ThoughtBody`). The *show the agent's reasoning*
  setting hides these rows. A thought is never a thread-row preview (only text
  runs are), and it is part of the wire message an answer's fingerprint covers.
- **Cheap thread rows.** A message stores the start of its text beside it
  (`preview_text`, schema v13, backfilled by SQLite's JSON functions);
  `threadPreviewProvider` reads one indexed row per visible thread.

## Patterns worth knowing

- **Streams over `ValueNotifier`.** Managers expose `rxdart` `BehaviorSubject`
  streams (replayed on listen) consumed via Riverpod `StreamProvider`s.
- **Tolerant parsers.** JSON from the bridge is decoded defensively (unknown
  `MessageContent` types round-trip as `UnknownContent`; unknown enum values
  fall back). Newer bridges never break decoding.
- **Graceful degradation.** Thread `rename`/`delete`/`archive`/`unarchive` apply
  locally first, then call the bridge best-effort and swallow "method not found"
  so the app stays usable before the bridge implements a handler.
- **Capability-aware UI.** The compact turn-context shelf (approval and model
  run options) and the "+" media menu are gated by the active agent's
  capabilities; unknown capabilities remain permissive. The shelf starts
  folded beside the visible edit/context indicators; expanding it animates
  those read-only indicators out so the controls can use the full phone-width
  row, and folding restores them.
- **drift migrations** are additive with explicit version bumps; see
  `local_database.dart`.

See [conventions.md](conventions.md) for the coding rules and
[testing.md](testing.md) for how each of these is tested.
