# Changelog — @uxnan/shared

All notable changes to the shared contracts package are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/). Versioning: [SemVer](https://semver.org/).

## [Unreleased]

## [0.0.40-alpha.20261230] - 20261230
### Added

- `AgentStreamEvent` type `turn_waiting` (`data.waiting`): an adapter says its
  agent finished its reply and waits for work it left running, and when it goes
  on. Internal to the bridge — no client
  sees it.

## [0.0.39-alpha.20261222] - 20261222
### Added

- **`agent/update { agentId }`** and **`agent/checkForUpdates`**: the bridge
  updates an agent's CLI, or looks for newer ones now. `AgentDescriptor.update`
  (`AgentUpdate`: installed and newest version, whether the bridge can update
  that install, the command to run when it cannot, phase and failure) tells
  every client, on `agent/list` and `stream/agents/updated`. 120 methods.
- `agent-locations.json` may name the file a CLI's installer keeps its version
  in (`versionFile`, used by pi).

## [0.0.38-alpha.20261206] - 20261206
### Added

- `BridgeSettings.accessMode` / `SettingsSetParams.accessMode`: the one setting
  that chooses the access mode new agent work starts in, on every surface (a new
  conversation, a desktop terminal launch, a worker). `DEFAULT_ACCESS_MODE`
  (`approveForMe`), `isAccessMode` and `resolveAccessMode(offered, wanted)` — the
  rule every surface resolves a mode with: the mode itself, else the most
  permissive offered mode that asks more, never more access than chosen.
- **`BridgeSettings.keepAwakeWhileWorking`** (and `SettingsSetParams`): one
  shared setting, owned by the bridge and on by default, for keeping the
  machine awake while agents work — the bridge's own turns and the agents in
  Uxnan Desktop's terminals (architecture/02a §5.8.17).
- **`BridgeSettings.shareLifetimeDays`** (and `SettingsSetParams`) with
  `SHARE_LIFETIME_DAYS` (`[1, 7, 30, null]`), `ShareLifetimeDays`,
  `DEFAULT_SHARE_LIFETIME_DAYS` (30), `isShareLifetimeDays` and
  `shareLifetimeMs`: how long a new shared link lives when its publisher does
  not say (architecture/02a §5.10.4).
- **Sealed push and the push gateway protocol** (`@uxnan/shared/push`, also
  re-exported from the root): `SealedPushPayload` and
  `parseSealedPushPayload` — what a background push carries, sealed for one
  phone with X25519 + HKDF-SHA256 (`info = "uxnan-push-v1"`) + AES-256-GCM
  (architecture/02a §5.9.5) — with its limits and `clipText`; and the
  gateway's `POST /v1/push` contract: `PushGatewayRequest` (incl. `silent`),
  `parsePushGatewayRequest`, `pushSigningMessage`, `PUSH_GATEWAY_HEADERS`,
  the ±5 min clock window, per-key and per-token rate limits, the 3072-character
  cap, `PushGatewayError` codes and `pushGatewayOrigin`. The test vector
  `test/vectors/push-seal-v1.json` pins the bridge's sealer and the phone's
  opener; a WebCrypto opener in the tests proves it independently.
- **`validateRegisterNotificationsParams`** (`registerNotificationsParamsSchema`).

### Changed

- **`RegisterNotificationsParams.pushKey`** (required): the phone's X25519 push
  public key, hex. **`RegisterNotificationsResult.reason?`**
  (`PushOffReason`: `noGateway` | `disabled`) says why the bridge will not
  push in the background. No method or notification was added (116 / 28).

- **Conversations can be closed: `ThreadStatus` is `active | closed |
  archived`** (architecture/02a §5.8.16; `idle`, which nothing ever wrote, is
  gone), with two methods: **`thread/close`** and **`thread/reopen`**
  (`ThreadActionParams { threadId, ageMs? }` → `Thread`). Closing takes a
  conversation out of the open ones every client lists, without deleting or
  stopping anything; reopening brings it back. Each is a dated decision of its
  own — the latest wins, and neither touches an archived conversation. 116 →
  118 methods.
- **`HandshakeReady.bridgeInstanceId`, `HandshakeReady.gap` and
  `HandshakeReady.outboundSeq`**, and **`ResumeState.bridgeInstanceId`**
  (architecture/02a §5.9.2): a phone's catch-up cursor now names the run of the
  bridge it came from. A cursor from another run (the bridge restarted) is not
  replayed and `ready` says `gap: true`; the phone restarts its cursor at
  `outboundSeq` — where the bridge's stream to it stood — and converges by
  revision, instead of waiting forever for a `seq` the new run will not reach.
  A cursor of 0 that names this run is a cursor: everything after it replays.
- **`LocalControlHelloFrame.outboundSeq`**: the same field and rule for the
  desktop's local control channel.
- **`parseResumeState`**: reads `clientHello.resumeState` defensively (a
  non-negative `seq`, a non-empty instance id of at most 128 characters).
- **Reversible turns** (architecture/02a §5.8.7): `Turn.changes?: TurnChanges`
  (`fileCount`, `additions`, `deletions`, `files: TurnChangedFile[]` up to
  `TURN_CHANGES_MAX_FILES`, `undone?`, `overlapped?`) and the methods
  `turn/changes` (`TurnChangesResult`) and `turn/undoChanges`
  (`TurnUndoResult`). New notification `stream/turn/updated`
  (`TurnUpdatedParams`: a turn's `changes` and `usageLimit`, whole).
- **Usage limits** (§5.8.14): `Turn.usageLimit?: TurnUsageLimit` (`agentId`,
  `resetsInMs?`, `continueInMs?` — ages, never timestamps),
  `TurnErrorParams.usageLimit?`, `CONTINUE_AFTER_LIMIT_TEXT`, and the methods
  `turn/scheduleContinue` / `turn/cancelContinue` (`TurnContinueResult`).
  `METHOD_NAMES` 108 → 112; notifications 26 → 27.
- **Review notes**: `ReviewNote`, `formatReviewNotes`, `withReviewNotes`,
  `reviewNoteRange`, `reviewNoteLabel` (`models/review-notes.ts`) — the one text
  every agent gets for notes written on diff lines.
- **`SendTurnOptions.recoverHistory`**: what the conversation said so far, as the
  text that goes before the turn's message, for an adapter whose CLI refused the
  stored native session and starts the turn in a fresh one. The bridge builds it
  from the conversation's settled turns (not a wire message: the in-process
  adapter contract).
- **A GitLab merge-request description is a one-shot prompt too.**
  `ONE_SHOT_PROMPT_OPENERS` gains the desktop's GitLab opener (`Write a GitLab
  merge request description in Markdown`), so a session that drafting leaves
  behind is recognized as Uxnan's own and never listed as a conversation.
- **Shared links** (architecture/02a §5.10.4, 02b §1.2 and §1.6.1).
  `share/create`, `share/list`, `share/update`, `share/revoke` and the
  notification `stream/share/changed` (`StreamNotification.ShareChanged`), with
  `ShareRecord`, `ShareCreateParams`, `ShareUpdateParams`, `ShareRevokeParams`,
  `ShareRevokeResult`, `ShareListResult`, `ShareAvailability` and
  `SHARE_TOOL_NAME` (`src/models/share.ts`). `BridgeSettings.agentSharing` and
  `SettingsSetParams.agentSharing`. **112 methods, 27 notifications.**
- `src/relay/share-protocol.ts`, exported from `@uxnan/shared/relay`: the
  Worker's share routes and their parser, the signed-write message and
  headers, limits, and the seal/open path (`deriveShareKey`,
  `sealSharePayload`, `openSharePayload`, `shareLink`, key encoding) on
  WebCrypto and Compression Streams only, so the bridge and the viewer page in
  the browser run the same code. 9 tests.
- **`ShareCreateParams.expiresInMs`** is `number | null`: `null` keeps the link
  until revoked; absent now means the bridge's `shareLifetimeDays` (it meant
  "never" before).
- **`TurnSendParams.clientTurnId` is also the idempotency key of `turn/send`**:
  the bridge keeps it with the turn, and a retry with the same id answers with
  the turn already made instead of running the prompt twice.

### Removed

- `AgentCapabilities.defaultAccessMode` and `effectiveAccessMode`: an agent no
  longer has a default of its own; the shared `accessMode` setting is the one
  default, resolved per agent with `resolveAccessMode`.

## [0.0.37-alpha.20261031] - 20261031
### Added

- **`AgentSessionSummary.titlePending`** (architecture/02a §5.8.19): the bridge is
  naming an untitled agent session in the background; the title arrives on a later
  `agent/sessions` answer, which clients ask for again.
- **`NativeSessionInfo.model`**: the model a session last ran on, in the form its
  CLI's model flag takes, where the CLI's own record says (OpenCode 2, pi, Grok,
  Zero) — what names a session that has no title.
- **`GenerateTitleOptions.model`**: the conversation's own model, used by an agent
  with no cheaper one to name with (`IAgentAdapter.generateTitle` now documents one
  model rule for every agent).
- **Provider usage: Antigravity and OpenCode.** `UsageProvider` gains
  `antigravity` and `opencode`, and `USAGE_PROVIDERS` lists every provider in
  the order clients show them.
- `ResetCredits.redeemCommand`: set when a provider's resets are spent only
  inside its CLI (Claude Code's `/limit-reset`), so clients say how instead of
  offering to redeem.
- `UsageWindow.model` (the model a window is scoped to) and
  `CreditBalance.scope` (what a narrower balance covers), and the window ids
  and balance `period`s clients localize are documented as a fixed vocabulary.

### Changed

- **Approvals and questions never expire** (architecture/02a §5.8.16, 02b
  1.7.0). `ApprovalResolvedParams.timedOut` / `QuestionResolvedParams.timedOut`
  become `withdrawn` — no person answered: the agent settled the request itself,
  or the run that asked ended. `ApprovalRequestBlock.outcome`
  (`ApprovalOutcome { decision, withdrawn? }`) and `QuestionRequestBlock.outcome`
  (`QuestionOutcome { answers, withdrawn? }`) carry the same record on the
  stored card, so `turn/list` converges a client that missed the notification.
- **`ProviderUsage.credit` is now `credits: CreditBalance[]`**, so a provider
  with several balances (Grok on-demand and prepaid, every OpenCode Console
  budget) reports them all.
- **`UsageSource` is `'cli'` only.** Every provider's limits are now asked of
  its own CLI, so no snapshot comes from a stored token any more.

### Added

- `NotificationPreferences.needsInput?` (absent = on): push when an agent starts
  waiting on the person, once per approval or question.

## [0.0.36-alpha.20261030] - 20261030
### Added

- **Conversations as a catalog** (architecture/02a §5.8.21). `thread/transfer`
  continues a conversation with any agent as a new one
  (`ThreadTransferParams` → `ThreadTransferResult { thread, created, turnId? }`),
  `thread/transferContext` answers the exact context it carries, and
  `thread/search` answers titles and what was said (`ThreadSearchParams` →
  `ThreadSearchResult`: hits with snippets, paged). `thread/start` gains
  `continueFrom` (`ContinueFromParams`); `ForkParams` gains `clientTransferId`.
  `Thread.transfer?: ConversationTransfer` (strategy, source, status
  `pending|sent|delivered|unverifiable`, context summary) and
  `Thread.continuations?: ThreadContinuation[]`. Constants
  `TRANSFER_STRATEGIES`, `TRANSFER_CONTEXT_MAX_BYTES` (64 000),
  `TRANSFER_PIECE_MAX_CHARS` (240), `THREAD_SEARCH_MIN_QUERY_CHARS`,
  `THREAD_SEARCH_MAX_HITS` (50), `THREAD_SEARCH_MAX_MATCHES` (3);
  `BridgeFeatures.conversations`. 105 → 108 methods.

### Removed

- `ForkParams.newBranch` — never read by the bridge.


### Added
- `BridgeInstallKind` (`bundled` | `npm` | `source`) and the optional
  `BridgeHost.install`: how the running bridge was installed, which decides
  who updates it — Uxnan Desktop for the bridge it carries, the bridge itself
  for an npm install (architecture/02a §5.8.18). Additive; older clients ignore it.

<!-- plan 047: attachments in the sentence -->
### Added

- **Attachments sit in the sentence** (`models/inline-attachments.ts`;
  architecture/02a §5.8.12). `ATTACHMENT_MARKER` (U+FFFC) stands for one
  attachment in a message's text, in order — the n-th marker is the n-th
  attachment — with `countAttachmentMarkers`, `splitAtAttachmentMarkers`,
  `stripAttachmentMarkers`, `inlineAttachmentsError` (why a text cannot carry
  N attachments) and `inlineAttachmentsPlainText` (each marker as `[name]`, for
  titles, previews and the clipboard).
- `TurnInputPart` and `SendTurnOptions.input`: a turn's prompt cut into
  ordered parts with each image right after its label, for an adapter whose
  CLI takes images; `IAgentAdapter.takesInlineImages()` declares it.

### Changed

- `TurnSendParams.text` (or `command.args`) carries one marker per entry of
  `attachments`, and `Message.content` keeps them with `Message.attachments`
  in the same order. `TurnAttachment.base64Data` is required, `name` names an
  image too (`MessageAttachment.name` likewise).

### Removed

- `TurnAttachment.path`, `SendTurnOptions.attachments` and
  `IAgentAdapter.handlesAttachments()` — replaced by the marker contract,
  `input` and `takesInlineImages()`.
<!-- /plan 047 -->

## [0.0.35-alpha.20261022] - 20261022
### Added

- **Bounded history** (`models/history.ts`). `WorkRunSegment` (`type: 'work'`:
  `from`/`to` in the stored `segments`, `commands`, `edits`, `tools`,
  `thoughts`, `failed`, `running`, `files`, `last`) and `StepPreview` (a step
  with its command cut to 400 characters, its output to its last 1 200, an
  edit without its body, a tool's input bounded, a thought cut to its first
  600, plus `index` and the full size of each cut field), and the pure
  functions that make them — `summarizeTurn`, `summarizeMessage`,
  `summarizeSegments`, `previewStep`, `previewStepRange`, `isStep`,
  `stepFailed`, `stepRunning`, the guards `isWorkRunSegment` / `isStepPreview`,
  `jsonBytes` / `utf8Length` — and the budgets: `TURN_PAGE_MAX_BYTES` (1 MiB),
  `STEP_PAGE_MAX_BYTES` (256 KiB), `STEP_COMMAND_PREVIEW_CHARS` (400),
  `STEP_OUTPUT_PREVIEW_CHARS` (1 200), `STEP_THINKING_PREVIEW_CHARS` (600).
- **Reasoning as steps where they happened**: `ThinkingSegment`
  (`{ type: 'thinking', text }`), stored in an assistant message's `segments`
  in the order it was thought, and `thinking` joins `StepType` / `STEP_TYPES`
  (a thought between two commands stays in their `work` run;
  `ThinkingStepPreview { type: 'thinking', index, text, textChars? }`).
  `appendThinkingSegment(segments, delta)` is the one placement rule the
  bridge and every client apply to `stream/thinking/delta`: grow the last
  segment when it is a thought, otherwise open one at the end (never before
  an open text run). `isThinkingSegment`. A thought never fails and has no
  status; a client shows it running while it is the last segment of a live
  turn.
- **Two methods**: `turn/steps` (`TurnStepsParams` → `StepPage`) and
  `turn/step` (`TurnStepParams` → `TurnStepResult`, any stored block whole — a
  thought's full text too). 105 methods.
- **`JsonRpcErrorCode.ResponseTooLarge` (`-32011`)**: an answer too large for
  one frame of the smallest channel.
- `TurnList.offset`, `ContentBlockParams.index`.
- **`stream/history/changed`** (`StreamNotification.HistoryChanged`,
  `HistoryChangedParams { threadId, rev }`): the stored turns of a thread
  changed outside a live turn because the bridge merged the agent's own
  transcript; a client showing the conversation re-reads its newest page
  (architecture/02a §5.8.8). 26 notifications.

### Changed

- A page's `Message.segments` folds each run of steps into a `work` segment;
  `stream/content/block` carries a step as its `StepPreview`; `segments` is
  always present on an assistant message.
- `ThinkingDeltaParams` documents where its chunk goes (no `index`: the
  receiver applies `appendThinkingSegment`).

### Removed

- **`Message.blocks`.** `segments` is the one place a step lives.
- **`Message.thinking`.** One reasoning string per message, with no place in
  it, is gone: the reasoning is the message's `thinking` segments.

## [0.0.34-alpha.20261015] - 20261015
### Added

- **`QuestionItem.custom`.** The agent takes an answer the person types
  instead of (or, on a `multiple` question, besides) the options. The typed
  text comes back in `QuestionResponse.answers` like a label; an entry that
  matches no label is that text. A `custom` question may carry no options at
  all. Claude Code's `AskUserQuestion`, Codex's `requestUserInput` (`isOther`)
  and OpenCode's forms (`custom`) all ask for it.

- **Declarative view blocks.** `ViewBlock` and `VIEW_BLOCK_TYPES` (`text`,
  `stats`, `bar-chart`, `line-chart`, `breakdown`, `table`, `list`, `callout`,
  `compare`, `choices`): the content an agent sends instead of raw HTML, drawn
  by the bridge. `parseViewBlocks` validates the `blocks` argument of `view_show`
  and `view_check` — 1 to `VIEW_MAX_BLOCKS` (16) blocks, at most
  `VIEW_MAX_BLOCKS_BYTES` (64 KiB) of JSON — and its errors name the path and
  the rule that failed. Unknown fields are dropped, never rejected
  (`src/views/view-blocks.ts`).
- **`VIEW_PAGE_VARIABLES`**: the variables only the bridge's base stylesheet
  defines, the same on every client — status colors (`--color-background-info`,
  `-success`, `-warning`, `-danger` and `--color-text-info`, `-success`,
  `-warning`, `-danger`), the categorical chart palette `--color-chart-1` to
  `--color-chart-6`, `--color-chart-muted` and `--color-chart-grid` (16 names).
- **`VIEW_THEME_EVENT`** (`'uxnan-theme'`): the window event the view bootstrap
  dispatches each time it applies a host context, `detail: { theme, locale? }`,
  so a canvas chart can redraw.

### Changed

- **`AgentLocation.npmEntry` → `npmEntries`, newest first.** A CLI that renamed
  its npm package or moved its entry keeps resolving: Zero is published as
  `@twigpine/zero` since 0.10.0 (`@gitlawb/zero` before), pi's entry moved to
  `dist/bundle/cli.js`. Each entry is tried under every npm root before the
  next entry, so the newest wins wherever it is installed. pi's managed
  installer (`~/.pi/agent/bin/pi`) is now a native candidate, checked before
  the npm package it leaves behind empty.

- **`VIEW_THEME_VARIABLES` is only what a host sends** — the surface, text,
  border, focus ring, fonts and corners (11 names). The four status variables
  moved to `VIEW_PAGE_VARIABLES`: neither app owns a success, warning or info
  color, so a host no longer maps one to them.


## [0.0.33-alpha.20261008] - 20261008
### Added

- **`AgentModel.isLegacy`.** Marks a model the agent's CLI lists as an older
  one — a previous generation it still offers. Clients fold such models under
  "Older models". Set only from what the CLI reports, never from a list.
- **Agent views.** `ViewContentBlock` (`{ type: 'view', viewId, title,
  height?, bytes }`), the page an agent showed in a chat; `view/read { viewId }`
  → `ViewReadResult { viewId, title, html, bytes }` (103 methods); the bridge's
  MCP server and tool names (`BRIDGE_MCP_SERVER_NAME`, `VIEW_TOOL_NAME`), the
  page limits (`VIEW_MAX_HTML_BYTES`, height range, `clampViewHeight`) and the
  helpers `isViewId`, `isViewToolName`, `viewIdInOutput`. The page ↔ host
  protocol, a subset of the open MCP Apps host protocol plus annotations:
  `VIEW_METHODS`, `VIEW_HOST_METHODS`, `ViewHostContext`,
  `VIEW_THEME_VARIABLES`, `ViewAnnotation`, `isViewAnnotation`,
  `formatViewAnnotations`, `VIEW_CHANNEL`, `VIEW_RECEIVE_FUNCTION`; marks
  (`uxnan/annotations`, `uxnan/mark`, `ViewMark`, `isViewMarkIndex`) and the
  page's forwarded errors and warnings (`uxnan/log`). `VIEW_CHECK_TOOL_NAME` /
  `isViewCheckToolName` for the check tool.

### Changed

- **One list of MCP servers per agent run.** `SendTurnOptions.mcpServers:
  AgentMcpServer[]` (`{ name, url, token }`) replaces `desktopTools`
  (`DesktopTools` is gone): the bridge's own server and, while attached, the
  desktop's. `DESKTOP_CWD_HEADER` is renamed `UXNAN_CWD_HEADER` — both servers
  read the conversation's folder from it. `AgentMcpServer.instructions`
  carries a server's MCP `instructions` for a CLI that only reads a system
  channel of its own.

## [0.0.32-alpha.20261004] - 20261004
### Added

- **`SyncChanges.live`** (`ThreadLiveState { threadId, activeTurnId?,
  awaitingInput? }`): every conversation running or waiting on the user right
  now, whole on every `sync/changes` answer and not revisioned — so a client
  reconnecting with a saved cursor knows which threads are live, including ones
  that did not change since. Optional (absent on an older bridge).
- **`relay/admitHost { hostKey, apiToken?, remember? }`** (`RelayAdmitHostParams`):
  let another of the user's machines — a remote host's own bridge — host on
  this bridge's relay. 102 methods.

## [0.0.31-alpha.20261003] - 20261003
### Added

- **Where the PC listens now.** `BridgeSettings.hosts`: the bridge's live
  `host:port` list (LAN + Tailscale), read-only for clients and kept current as
  the PC changes networks.

## [0.0.30-alpha.20261003] - 20261003
### Added

- **How a phone is connected.** `ConnectionRoute` (`lan` | `tailscale` |
  `relay`) on `ConnectedPhone.route` and `ClientPresence.route` (phones only;
  absent on an older bridge), with `isTailscaleAddress()` and `directRoute()` to
  tell a tailnet address (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`) from the LAN.

## [0.0.29-alpha.20261003] - 20261003
### Changed

- **Access modes are per agent.** `AccessMode` gains `plan` ("plan only");
  `AgentCapabilities.accessModes` (the modes an agent can honor) and
  `defaultAccessMode` replace `planMode`; `ACCESS_MODES` lists every mode and
  `effectiveAccessMode(caps, stored)` is the one rule for which mode a
  conversation runs in (its stored mode when offered, else the agent's
  default).

### Added

- **`blockId` on `ApprovalRequestBlock` and `QuestionRequestBlock`**,
  optional: the request's own id (`approvalId` / `questionId`) as its
  `LiveBlock` id, so a second copy of the same request — the stored one a
  client just reloaded, then the live one — replaces the first in place.

### Added

- **The relay control protocol, `src/relay/protocol.ts`**, exported as the
  dependency-free subpath **`@uxnan/shared/relay`** (and from the root): the
  routes `/v1/host/<routingId>` (bridge), `/v1/connect/<routingId>` (phone),
  `/v1/channel/<routingId>/<channelId>` and `GET /v1/version`; the challenge →
  Ed25519-signed auth (`relaySigningMessage`, binding route, relay host,
  routing id, channel id and nonce) → `ready` exchange; the bridge's `allow`
  (trusted phone keys) and `ticket` (SHA-256 of a one-time pairing ticket, with
  a `ttlMs` age) frames and the relay's `dial`; `RELAY_CLOSE` codes 4001–4011;
  the `ping`/`pong` keepalive; limits and timeouts; strict frame parsers.
  `RELAY_PROTOCOL_VERSION = 1`, `RELAY_WORKER_NAME`, `RELAY_COMPATIBILITY_DATE`.
- **Relay models (`src/models/relay.ts`)**: `RelayEndpoint`, `RelayStatus`
  (incl. `hostKey`, the bridge's public identity key a hand-deployed relay must
  list), `RelaySetupParams`, `RelayUseParams`, `RelaySetParams`,
  `RelayCredentialParams`, `RelayRemoveParams`, `RelayUpdatedNotification`.
- **Seven methods — `relay/status`, `relay/setup`, `relay/use`, `relay/set`,
  `relay/update`, `relay/rotate`, `relay/remove`** — and the notification
  **`stream/relay/updated`**. 101 methods, 25 notifications.
- **`BridgeSettings.relay`** (`RelayEndpoint | null`): the bridge's relay as a
  shared setting, so a phone paired on the LAN learns it through
  `sync/changes`. Read-only for clients — it changes through `relay/*`, never
  `settings/set`.

### Changed

- **Pairing QR v3 (`PAIRING_QR_VERSION = 3`).** `PairingPayload.relay` is now an
  object, `PairingRelay { url, routingId, ticket? }`, instead of a bare URL
  string; the optional `ticket` lets a phone that is not on the PC's network
  pair through the relay while the pairing window is open. The schema and
  `validatePairingPayload` reject the old string form, so a v2 QR reads as an
  unsupported version.

### Removed

- **`DEFAULT_RELAY_URL`.** There is no shared relay: each user's bridge deploys
  its own into their Cloudflare account.
- **The relay push contracts:** `PushNotifyRequest`, `PushRegisterRequest`,
  `PushRegisterResult`, `validatePushPayload` and `pushPayloadSchema`. The relay
  no longer carries push — the bridge delivers background push straight to FCM —
  so nothing sends or validates them. `PushPlatform` stays, for
  `notifications/register`.

## [0.0.28-alpha.20260930] - 20260930
### Added

- **`deliveringTurnId` on the queue state** (`QueueUpdatedParams`,
  `QueueStateResult`) and **`TurnList.queueDeliveringTurnId`**, optional: the
  queued message the running agent is taking at its next pause — still listed
  in `queuedTurnIds`, no longer editable nor cancellable.

### Clarified — what `Thread.updatedAt` means

- `Thread.updatedAt` is documented as when the conversation last **moved**
  (turns, history, title, status). A setting — `model`, `accessMode`,
  `agentSessionId` — no longer moves it on the bridge; it still reaches every
  client as a change of its own. Opening a conversation on the phone wrote its
  default access mode and dated the row "now", reordering every
  activity-sorted list.

## [0.0.27-alpha.20260928] - 20260928
### Clarified — how clients write money

- `CreditBalance.currency` now says every client writes an amount the way its
  currency is written (US dollars as `$1,234.56` in every UI language), through
  one formatter per client. Comment-only — no wire shape changed.


## [0.0.26-alpha.20260928] - 20260928
### Added

- **`Turn.continuedIn` and `TurnCompletedParams.continuedIn`.** A turn that
  ended because a message reached the agent mid-answer names the turn its run
  went on in, so a client shows its reply as the answer so far — not a closing
  one — and marks the message that joined the run.

## [0.0.25-alpha.20260928] - 20260928
### Added

- **`bridge/pairingCode`** (no params → `PairingCode { code, expiresInMs }`):
  the running bridge's current manual-pairing code, with its pairing window
  opened — what `uxnan-bridge code` prints. Local control channel only (a phone
  is refused with `AuthenticationRequired`). 94 methods, 24 notifications.

## [0.0.24-alpha.20260928] - 20260928
### Clarified — `UsageWindow.id` can change

- The doc comment no longer calls it stable: ids follow what the provider
  reports (Codex's are named by the window's length) and change with the plan
  or the reader, so clients must tolerate saved picks that no longer match.
  Comment-only — no wire shape, field or validator changed.

## [0.0.23-alpha.20260927] - 20260927
### Added

- **`agent/sessions`** (`{ cwd, agentId? }` → `{ sessions: AgentSessionSummary[], unlisted }`):
  every agent's own sessions in a folder, with the conversation that continues
  each and the terminal that holds it; ages, not dates.
- **`thread/start` + `agentSessionId`**: a conversation that continues one of
  the agent's sessions (one conversation per session).
- **`agent/holds` / `hold` / `release`** and **`stream/agent/held`**:
  the sessions a desktop terminal has open. **`SessionHeld` (`-32010`)**: a turn
  refused while a terminal holds the conversation's session.
- **`agent/requestHandoff` / `handoffAnswer`** and
  **`stream/agent/handoffRequested`**: ask the holding desktop to let a
  session go. 93 methods, 24 notifications.
- **`IAgentAdapter.listNativeSessions`** (`NativeSessionInfo`), and
  **`ONE_SHOT_PROMPT_OPENERS` / `isOneShotPrompt`**: how Uxnan's own naming and
  commit-message runs open, so the session list leaves them out.
- **`BridgeFeatures.agentSessions`**.

### Changed

- **`IAgentAdapter.nativeSessionId` and `adoptNativeSession` are required.**
  Every adapter continues the native session a conversation stored — after a
  bridge restart, or when a conversation takes over a session started
  elsewhere — instead of the capability being optional and Codex-only.

## [0.0.22-alpha.20260927] - 20260927
### Added — files as attachments

- **`TurnAttachment.type: 'file'`** with **`name`**, and **`MessageAttachment.name`**:
  a message carries any file, not only images. **`MAX_ATTACHMENT_BYTES`**
  (20 MB decoded) bounds each one.

### Added — send a queued message now

- **`queue/sendNow`** (`{ threadId, turnId }` → `QueueStateResult`): one queued
  message goes now — into the running turn when its agent takes input
  mid-turn, else as the next turn at once. 87 methods.

### Added — usage from the CLIs themselves

- **`usage/summary`** (`UsageSummaryParams { days }` → `UsageSummary`): tokens
  and cost per local day, agent and model (`UsageDay`, `UsageBucket`,
  `UsageSpend`, `UsageAgentSource`).
- **`usage/redeemReset`** (`UsageRedeemResetParams`): redeem a rate-limit reset
  (Codex); `ResetCreditEntry.id` names one. 86 methods.

### Changed

- `UsageSource` gains `cli` (asked of the CLI itself); `UsageStatus` loses
  `accessRequired` — no reader opens an OS credential store any more.

### Removed

- **`MetricsAgentDay.tokens`.** The metrics ledger counts activity only; what the
  agents spent is `usage/summary`'s, read from every session each CLI recorded
  rather than only the bridge's turns — one count, not two that disagree.

## [0.0.21-alpha.20260927] - 20260927
### Added — a message keeps its images

- **`Message.attachments`** (`MessageAttachment { id, mimeType, bytes, width?,
  height? }`): the images a user message carries, named on its user message.
- **`turn/attachment`** (`TurnAttachmentParams { threadId, attachmentId }` →
  `TurnAttachmentData { mimeType, base64Data }`): the bytes of one of them.
  84 methods.

## [0.0.20-alpha.20260926] - 20260926
### Added — check for a newer bridge now

- `bridge/checkForUpdate` → `BridgeUpdate` (method 83): the bridge asks the
  registry right away, past its hourly check, and tells every client when it
  learned of a new version.

### Changed

- `Turn` documents its one shape: at most one user message and one assistant
  message whose `segments` carry the reply in order — turns read from an
  agent's transcript included.

## [0.0.19-alpha.20260926] - 20260926
### Added — the bridge updates itself

- `BridgeUpdate` (`version`, `latestVersion`, `available`, `canApply`,
  `unsupportedReason`, `phase: idle | updating | failed`, `targetVersion`,
  `failure { reason: busy | unsupported | permission | install, message,
  command? }`): the bridge's own update, owned by the bridge
  (architecture/02a §5.8.18).
- `bridge/update` (method 82) → `BridgeUpdate`: install the published version
  and restart on it; `-32009` while a turn runs on any client.
- `stream/bridge/updated { update }` (notification 22), broadcast when a newer
  version is found or an update starts or fails.

### Changed

- `BridgeStatus` carries `update?: BridgeUpdate` in place of `latestVersion` /
  `updateAvailable` — one model for knowing and applying an update. Absent
  means a bridge older than updating itself.

## [0.0.18-alpha.20260926] - 20260926
### Changed — a message taken mid-turn is shown where the agent took it

- **Removed** the `delivered` `TurnStatus`, `Turn.deliveredIntoTurnId`,
  `stream/turn/delivered` (`TurnDeliveredParams`) and `TurnSendResult.delivered`.
  A message the agent takes into its running turn now ends that turn and
  carries the rest of the agent's run as its own turn: clients see
  `stream/turn/completed` then `stream/turn/started`, as a queue that drained
  early, and `turn/send` answers `{ turnId }` (architecture/02a §5.8.13).

### Added — every desktop profile is its own local client

- `DESKTOP_LOCAL_CLIENT` and `isDesktopClientId(id)`: Uxnan Desktop connects to
  the local control channel as `desktop-<profile>`, one id per profile, and the
  bridge recognizes `desktop` / `desktop-*` as a desktop (architecture/02a
  §5.8.15).

## [0.0.17-alpha.20260926] - 20260926
### Added — a step shows while it runs

- `LiveBlock`: any structured block may carry a `blockId`; a later block of
  the same turn with the same id replaces it in place, so a step shows as it
  starts (`status: 'running'`) and settles where it stood.
  `ToolContentBlock.status?: 'running'`; `SubagentContentBlock` state status
  `running`.

### Added — what a tool call did, for every agent

- `ToolKind` (`read | search | list | fetch | web_search | mcp | other`,
  `TOOL_KINDS`) and `ToolContentBlock`: a `tool` block now carries `kind` and
  a ready-to-show `target`, classified by the bridge, so a client never
  learns an agent's own tool names. `SubagentContentBlock`: a finished
  subagent with its task, how it ended and its report.

### Added — names every client shares

- `device/describe` (`DeviceDescribeParams`, `DeviceDescription`): a phone,
  after connecting, says what it is called and what it is (model, platform,
  OS and app version). `device/rename` (`DeviceRenameParams`): any client
  names a paired phone. `TrustedDevice` gains `nameSource`, `model`,
  `platform`, `osVersion` and `appVersion`.
- `BridgeSettings.name` (what every client calls the PC) and
  `SettingsSetParams { name?, ageMs? }`.
- `SyncChanges.devices` and `stream/devices/updated` (`DevicesUpdatedParams`):
  every paired phone, whole. 81 methods, 22 notifications.

### Added — actions taken offline, the latest one winning

- `ageMs?` (`ActionAgeMs`) on `ThreadRenameParams`, and `ThreadActionParams
  { threadId, ageMs? }` for `thread/archive`, `thread/unarchive` and
  `thread/delete`: how long ago, by the client's clock, the user took an action
  it could only send now. The bridge applies it only if nothing decided the same
  thing later elsewhere (architecture/02a §5.8.17, 02b §1.2).

### Added — one layer: replica sync, a mirrored project registry, presence

The bridge is the source of truth for everything clients share
(architecture/02a §5.8.17, 02b §1.2/§1.4):

- `sync/changes` (`SyncChangesParams`, `SyncChanges`), `settings/get|set`
  (`BridgeSettings { home }`), `project/add|remove|rename`
  (`ProjectAddParams`, `ProjectRemoveParams`, `ProjectRenameParams`,
  `ProjectRemoveResult`), `agent/doctor` (`AgentDiagnosis`). **79 JSON-RPC
  methods** (was 72).
- `stream/project/updated|removed`, `stream/settings/updated`,
  `stream/presence/updated` (`ClientPresence`), `stream/agents/updated`.
  **21 streaming notifications** (was 16). `ThreadDeletedParams.rev`.
- `Project.source|addedAt|updatedAt|rev`, `Thread.origin|rev`, `Turn.seq`,
  `BridgeStatus.host|clients`, `BridgeFeatures.sync`.
- `agent-locations.json` + `locateAgent` / `agentLocation` /
  `agentLocationTable`: where every agent CLI installs, the one table the bridge
  and Uxnan Desktop resolve from.

### Changed — streaming notifications for several clients at once

Every notification reaches every connected client (phones and the desktop), so
the contract now carries everything a second client needs to converge
(architecture/02a §5.8.16, 02b §1.4). **16 streaming notifications** (was 12):

- `stream/thread/renamed` is **replaced** by `stream/thread/updated`
  (`ThreadUpdatedParams { thread }`): the whole thread, on creation and on every
  metadata change — title, model, access mode, archive state — not just a
  rename. `ThreadRenamedParams` is gone.
- New `stream/thread/deleted` (`ThreadDeletedParams { threadId }`).
- New `stream/turn/created` (`TurnCreatedParams { threadId, turn, clientTurnId? }`):
  a stored user turn with the user's message, before its answer streams.
- New `stream/approval/resolved` (`ApprovalResolvedParams`) and
  `stream/question/resolved` (`QuestionResolvedParams`, with the chosen
  `answers`): a card answered on one client, or timed out, retires everywhere.
- `TurnSendParams.clientTurnId`: the sender's optimistic-bubble id, echoed on
  `stream/turn/created` so it recognizes its own message.

### Added — `desktop/attach` / `desktop/detach`

Uxnan Desktop's tools for the agents the bridge runs (architecture/02a
§5.8.15, 02b §1.2): `DesktopAttachParams { mcpUrl, token }`,
`DesktopAttachResult`, `SendTurnOptions.desktopTools` (`DesktopTools`), the
`DESKTOP_CWD_HEADER` (`x-uxnan-cwd`) and `DESKTOP_MCP_SERVER_NAME`
(`uxnan-browser`) constants, `encodeCwdHeader` (the folder travels
percent-encoded, so any path is a valid header value), and the
`isLoopbackMcpUrl` / `isDesktopToken` validators. **72 JSON-RPC methods** (was 70).

### Added — `Thread.activeTurnId`

Live, never persisted: the turn running on the thread right now, which the
bridge sets on `thread/list` and `thread/read` responses (the same value as
`TurnList.activeTurnId`), so a client that just connected shows which
conversations are working without reading each one's turns (architecture/02b
§1.2).

### Added — `BridgeStatus.activeTurns`

Threads with a turn in flight, whichever client started it (optional; absent
on an older bridge). A client waits for a quiet moment with it before anything
that restarts the bridge.

### Added — local control channel contract

`local-control/local-control.ts` defines how a client on the same machine as
the bridge (Uxnan Desktop) reaches it without E2EE pairing (architecture/02a
§5.8.15): `LOCAL_CONTROL_FILE` (`local-control.json`, the discovery record
`LocalControlDiscovery` — port, token, pid, version, `instanceId`),
`LOCAL_CONTROL_PATH` (`/control`), the frame union `LocalControlFrame`
(`hello` with `replayed`/`gap`, then `message` frames whose notifications carry
`seq`), `LOCAL_CONTROL_MAX_FRAME_BYTES`, and the `isValidLocalClientId` /
`localReceiverId` helpers. `BridgeFeatures.localControl` says the listener is up
right now. No JSON-RPC method is added: the channel serves the existing ones.

## [0.0.16-alpha.20260919] - 20260919
### Added — `UsageStatus.accessRequired`

`ProviderUsage.status` gains `accessRequired`: the CLI's token exists in the OS
credential store but the OS has not yet authorized the reader to open it. It is
distinct from `authRequired` because the user's action is different — grant a
one-time OS permission from the desktop's Providers panel, not sign in again —
and because a phone can only point at the PC for it. Introduced for Claude Code
on macOS, which keeps its OAuth token in the login Keychain rather than in
`~/.claude/.credentials.json`. Additive; readers that never touch an OS store
never emit it.

## [0.0.15-alpha.20260813] - 20260813
### Fixed — the README badge undercounted the methods

`69 methods` on the badge against `70 JSON-RPC methods` in the prose two lines
below it, with `METHOD_NAMES` holding 70. The bridge's README carried the same
stale badge. Both now say 70.

### Changed — `git/createWorktree` can let the bridge place the worktree

`GitWorktreeParams.path` is now **optional**. Omitted (with `managed`), the
bridge resolves the location itself, under the same managed layout the desktop
uses: `<home>/uxnan/worktrees/<repo>/<branch>` by default, configurable to the
old `<repo>--<branch>` sibling or to a root of the user's own.

This closes a real divergence rather than adding an option. The path used to be
derived by every client, and the two derivations had drifted: for one repository
and one branch, the desktop produced `<repo>--<branch>` and the phone
`<repo>-<branch>`, with different sanitizing rules — so the same project's
checkouts ended up split across two folder schemes depending on which app made
them.

`BridgeFeatures.managedWorktrees` says whether a bridge can do this. It is
additive, like every other flag there: absent means the bridge still requires
`path`, and a client that supports older bridges keeps deriving one as its
fallback.

## [0.0.14-alpha.20260810] - 2026-08-10

### Added — `git/worktrees`

Which directories are worktrees of the repository at a `cwd`:
`{ worktrees: [{ path, branch?, isMain, isLocked? }] }`, main worktree first.

It exists because a repository's worktrees are **siblings on disk** — a
checkout of `repo` at `../repo-feature` is a peer directory with no path
relationship to its main worktree — so a client cannot infer the hierarchy and
has to be told. Any client that guessed from path prefixes was guessing.

`METHOD_NAMES` is now **70** entries.

### Removed

- Removed the standalone Gemini CLI from the shared `AgentId` and
  `UsageProvider` contracts. Gemini-family model ids supplied by active agents
  remain ordinary model data.

## [0.0.13-alpha.20260804] - 2026-08-04

### Added — a conversation gets a real name, not its opening words

- Added `Thread.titleSource` (`prompt` | `agent` | `user`) and the
  `stream/thread/renamed` notification, bringing the streaming set to **11**.
  A generated title may replace a provisional one; **nothing** replaces a name
  the user chose.
- Added `ThreadRenameParams.source`. Absent means the user renamed it — the safe
  default, since `thread/rename` is the hand-rename call. A client that
  auto-names a new thread from its opening message must send `'prompt'`, or its
  throwaway title is recorded as the user's choice.
- Added the optional `IAgentAdapter.generateTitle`. It is a **side errand, not a
  turn**: implementations run a one-shot with no session id, so nothing lands in
  the thread's history, and they use the agent's *cheapest* model — naming is
  not work for the model the conversation runs on.
### Added — mid-turn delivery of a queued follow-up ("steering")

- Added `AgentCapabilities.steering`: the agent can take a follow-up **into the
  turn already running**, the way a CLI picks up what you type while it works
  instead of making it wait for the next turn.
- Added the `delivered` `TurnStatus` and `Turn.deliveredIntoTurnId`. A queued
  turn handed to a running one is terminal and *successful* — deliberately not
  `cancelled`, which means the user dropped it. The user's message stays in the
  thread with no assistant message of its own; the reply belongs to the turn it
  was folded into.
- Added the `stream/turn/delivered` notification (`{ threadId, turnId,
  intoTurnId }`), bringing the streaming set to **11**. A client flips the
  bubble out of its queued state in place and stops offering to edit or cancel
  it, because the agent already has it.
- Added `BridgeFeatures.midTurnDelivery` so a client asks whether the bridge can
  do this rather than inferring it from a version, matching how `messageQueue`
  is already gated.
- Added the optional `IAgentAdapter.steerTurn(options & { activeTurnId })`.
  Returning `false` means "not taken" and is an ordinary outcome, not an error:
  the bridge leaves the turn queued and it runs next, so a refusal costs the
  user a wait and nothing else.

## [0.0.12-alpha.20260803] - 2026-08-03

### Added — workspace file-link target contract

- Added `workspace/resolveFileLink { cwd, href }` and
  `WorkspaceFileTarget { cwd, path }`, allowing a client to open an agent-cited
  file through the existing workspace viewer even when the resolved file lives
  in a different worktree from the conversation.

### Added — assistant response boundaries

- Added the durable `AssistantResponseBoundaryBlock` metadata contract. It
  separates multiple native assistant messages produced inside one turn while
  leaving their prose as ordinary ordered text segments.

### Added — explicit compaction and agent-deprecation contracts

- Added the durable `CompactionContentBlock` (`type: 'compaction'`) with an
  optional normalized reason and before/after token counts. Adapters carry it
  through the existing `stream/content/block` path, so no parallel streaming
  protocol is needed.
- Added optional `AgentCapabilities.reportsCompaction` so clients can distinguish
  a real protocol signal from agents where compaction is opaque.
- Added optional `AgentDescriptor.deprecated`. A deprecated adapter remains
  identifiable to legacy consumers but must not be offered for new work.
- Marked the retained `gemini-cli` agent id and `gemini` usage provider as
  deprecated contract values; Antigravity is the active successor.

## [0.0.11-alpha.20260729] - 2026-07-29

### Added — a thread message queue (follow-ups sent while a turn is in flight)

The agent CLIs all let you type a follow-up while they work and hold it for the
current turn to end. The contract now describes the same thing for the phone,
with the queue owned by the bridge (it must survive the app being backgrounded
or killed — the whole point is to send and pocket the phone).

- **`TurnStatus`** gains `queued` and `cancelled`. `cancelled` is deliberately
  distinct from `aborted`: `aborted` is a turn that was *running* and got
  stopped, `cancelled` is one that was *queued* and removed before it ever
  started. A queued turn that is cancelled is kept in the thread, not deleted,
  so the user's message stays visible and marked rather than vanishing.
- **`TurnSendParams.queue`** — `true` queues explicitly behind an in-flight turn,
  `false` rejects with the new `AgentBusy` error instead, and **absent queues
  anyway**. Queueing is the safe default: the bridge can only drive one turn per
  thread (half the agents run one-shot per turn, so a second concurrent turn
  would put two CLI processes on the same session), and until now a second
  `turn/send` silently clobbered the in-flight one.
- **`TurnSendResult`** gains `queued` and `queuePosition` (1-based).
- **`TurnList`** gains `queuedTurnIds`, `queuePaused` and `queuePausedReason` —
  live bridge state a client re-attaches to on resync, exactly like
  `activeTurnId`.
- **`queue/resume`** and **`queue/clear`** (+ `QueueStateResult`) — after the
  user stops a turn or one fails, the bridge holds the queue instead of firing
  the follow-ups at a stopped or broken agent; these resume or drop it.
- **`stream/turn/cancelled`** and **`stream/queue/updated`** notifications. The
  latter carries the whole queue state rather than a delta, so a client that
  missed one converges on the next instead of drifting.
- **`JsonRpcErrorCode.AgentBusy`** (`-32009`).
- **`BridgeStatus.features`** (`BridgeFeatures`, first entry `messageQueue`) —
  additive capability advertisement so a newer client offers a feature only
  where it works, instead of inferring it from the version string. Absent means
  "assume none". This is not cosmetic for the queue: a client that offers to
  queue against a bridge that cannot makes it start a second **concurrent** turn,
  which corrupts the agent session (two CLI processes on one `--resume`, or
  OpenCode retiring the running turn) — observed live against a bridge from
  before this change.

### Added — `IAgentAdapter.handlesAttachments()` (optional)

- Declares that an adapter delivers `SendTurnOptions.attachments` to its CLI
  itself, so the bridge must not materialize them to files nor append a path
  note. Default (unset) keeps the CLI-agnostic file-path delivery.
- An adapter opts in when its protocol carries images natively **and** its file
  tools cannot open one — Zero's ACP advertises `promptCapabilities.image` while
  its `read_file` is line-oriented text.

### Added — `IAgentAdapter.defaultCwd()` (optional)

- Reports the directory an adapter runs a turn in when the turn carries no `cwd`
  of its own (its configured `AgentConfig.cwd`, else the daemon's process
  directory). Optional, so an adapter that cannot report one is unaffected.
- The bridge needs it to place per-turn files — image attachments in particular
  — inside the directory the CLI is actually sandboxed to: every supported agent
  refuses to open a path outside its workspace, so a file written anywhere else
  is unreachable no matter how it is referenced. See `bridge/CHANGELOG.md` and
  `architecture/02a` §5.8.12.

## [0.0.10-alpha.20260724] - 2026-07-24

### Clarified — `AgentModel` doc comments name the current Claude alias set

- `id` and `isLatestAlias` (`agents/agent-capabilities.ts`) documented Claude
  Code's aliases as `opus`/`sonnet`/`haiku`; the CLI also accepts `fable`, which
  the bridge now advertises. Comment-only — no wire shape, field or validator
  changed. The resolved-version example was refreshed to `claude-opus-5`.

## [0.0.9-alpha.20260721] - 2026-07-21

### Clarified — `metrics/*` backups contain the complete durable ledger

- The unchanged `MetricsSnapshot`/export/import wire shapes now explicitly
  define conversations, messages, reported tokens, sessions and Git actions as
  bridge-retained history. `MetricsImportResult.imported` counts every inserted
  or advanced ledger row, not only session/Git rows. This is a semantic
  clarification; method names and JSON shapes are unchanged.

## [0.0.8-alpha.20260720] - 2026-07-20

### Changed — `SECURE_PROTOCOL_VERSION` bumped to `2` (breaking wire change)
- The secure transport now binds `sessionId`/`seq`/direction as AES-GCM AAD on
  every envelope (see the `bridge` and `uxnanmobile` CHANGELOGs), so frames from
  v1 and v2 peers are mutually undecryptable. The version is bumped so both sides
  can reject the gap **during the handshake** — the last point they can still
  read each other — instead of connecting and then silently dropping every frame.
  Its doc comment now states the rule that was previously implicit: bump this
  whenever the *encrypted-frame* format changes, not only the handshake JSON.

### Added — `ENVELOPE_DIRECTION_PHONE_TO_BRIDGE` / `ENVELOPE_DIRECTION_BRIDGE_TO_PHONE`
- The AAD direction bytes (`0x01` / `0x02`) now live here, next to
  `HKDF_INFO_TAG`, as the single source of truth for a cross-language wire
  contract. `bridge/src/transport/secure-channel.ts` re-exports them and the
  mobile `ProtocolConstants` mirrors them, so neither side carries its own magic
  numbers.

## [0.0.7-alpha.20260719] - 2026-07-19

### Added — `antigravity-cli` agent id
- Added `antigravity-cli` to the `AgentId` union (`agents/agent-capabilities.ts`)
  — Google's Antigravity CLI (`agy`), the successor to the deprecated standalone
  Gemini CLI (its models are the Gemini family). Consumed by the bridge (a new
  real adapter) and the mobile app (a new `AgentId.antigravity` value + visuals).
  No validator change: `AgentId` is a type-only union with no runtime enum schema.

### Added — `ContentBlockParams.beforeText` (ordering hint for parallel-activity blocks)
- **`stream/content/block` gains an optional `beforeText?: boolean`**
  (`src/jsonrpc/notifications.ts`). `true` marks a block produced by a
  **parallel/background** activity (e.g. a Claude Code subagent's tool run) that
  arrived while the assistant's main text was still streaming: the client must
  insert it BEFORE the currently-open text run instead of appending it, so the
  run is never severed (appending rendered sentences split mid-word by a Work-log
  card). Additive and backward-compatible: absent/false keeps today's sequential
  append. The bridge applies the identical placement when persisting
  `Message.segments`, so the live view and a `turn/list` re-sync render the same
  interleave. Spec: `architecture/02b` §1.4.

### Docs
- Sync the JSON-RPC method-count badges, the AGENTS.md agent roster (add Grok), the npm publish status and the PR-template test count with the code.

## [0.0.6-alpha.20260716] - 2026-07-16

### Added — profile metrics (`metrics/*`) contract
- **Three new JSON-RPC methods** (`src/jsonrpc/methods.ts` + `METHOD_NAMES`, now
  **66 entries**) that make the mobile profile metrics durable by moving ownership
  to the bridge (they were phone-local and lost on an app uninstall):
  - **`metrics/get`** — `void` → `MetricsSnapshot`: the requesting PC's aggregated
    stats (conversations, distinct agents/models, messages, git actions, sessions,
    total/longest connected time, relay-vs-direct split, per-agent breakdown,
    member-since, and per-day activity buckets for the heatmap). The bridge is the
    source of truth; the phone renders one snapshot per PC and sums across PCs.
  - **`metrics/export`** — `{ passphrase? }` → `{ blob, filename, passphraseProtected }`:
    the bridge seals its metrics event log into an opaque, **tamper-proof** file
    that only the SAME bridge can later verify + decrypt (so users can't fabricate
    or edit their stats). Optional passphrase adds a second confidentiality layer.
  - **`metrics/import`** — `{ blob, passphrase? }` → `{ imported, snapshot }`: feed a
    previously exported file back; the bridge rejects a foreign/edited file, then
    merges its events **by id** (idempotent).
- **New models** (`src/models/metrics.ts`, exported from the package root):
  `MetricsSnapshot`, `MetricsAgentUsage`, `MetricsActivityDay`, `MetricsTransport`,
  and the `metrics/export`|`import` param/result shapes. `MetricsActivityDay.day`
  is **UTC midnight of the calendar date** (timezone-stable, so the phone's
  heatmap maps it to the right cell in any timezone).
- **`MetricsSnapshot.byAgentDay`** (`MetricsDayBreakdown` + `MetricsAgentDay`):
  per-day activity split per agent (UTC-midnight day keys) — conversations,
  messages and **tokens processed** each day — for the unified agent-activity
  view (per-agent totals all-time, or a single day when a heatmap cell is
  picked). Tokens are throughput (sum of each turn's reported usage), not billed
  cost — caching/pricing differ; `agent/usageStats` stays the source for money;
  0 for agents that don't report usage (e.g. Zero).
- Provider usage/credits are deliberately **excluded** — those stay live-read via
  `agent/usageStats`, never persisted.

### Added — agent commands (`agent/commands`) contract
- **New JSON-RPC method `agent/commands`** (`src/jsonrpc/methods.ts` +
  `METHOD_NAMES`, now **63 entries**): discover an agent's special ("slash")
  commands. Params `{ agentId, cwd? }` → `{ commands: AgentCommand[] }` (`cwd`
  scopes discovery so a project's own custom commands are included).
- **New models** (`src/agents/agent-capabilities.ts`): `AgentCommand =
  { name, description?, argumentHint?, source: 'acp'|'builtin'|'custom',
  headlessSupported? }` and `AgentCommandInvocation = { name, args? }`.
- **`turn/send` gains `command?: AgentCommandInvocation`** — invoke a discovered
  command instead of free-form `text`; the bridge resolves it to the prompt the
  agent runs (an expanded custom template, or the CLI's native `/name args`
  form). `text` is optional when `command` is present.
- **`AgentCapabilities` gains `commands?: boolean`.** The adapter contract
  (`src/agents/agent-adapter.ts`) gains optional `listCommands?(cwd?)` and
  `expandCommand?(name, args?, cwd?)`, and `SendTurnOptions` gains `command?`.

### Added — richer `agent/usageStats` fields (account type, reset credits, $ balance)

- `ProviderUsage.account` gains **`accountType`**
  (`AccountType = 'subscription' | 'payAsYouGo' | 'free' | 'team' | 'enterprise'`),
  derived per provider so a client can identify the account beyond its plan name.
- `ProviderUsage` gains **`resetCredits`** (`{ available, totalEarned?,
  nextExpiresAt?, entries?: { title?, expiresAt? }[] }`) — a provider's redeemable
  rate-limit "resets" (Codex), with per-credit detail (which one, when each expires).
- `CreditBalance` gains **`available`** — a remaining $ balance the provider reports
  directly (e.g. Grok on-demand / prepaid).
- All additive: older payloads deserialize unchanged. Contract mirrored in
  `architecture/02b`; desktop reader implemented, bridge/mobile consume in Phase 6.

## [0.0.5-alpha.20260711] - 2026-07-11

### Changed — Grok usage provider

- Extended the `agent/usageStats` `UsageProvider` union with `grok` for the
  desktop's Grok CLI billing reader and future bridge/mobile consumers.

### Added — `grok` in the `AgentId` union
- **`AgentId`** (`src/agents/agent-capabilities.ts`) gains **`'grok'`** — xAI's
  coding CLI, driven by the bridge over the Agent Client Protocol (`grok agent
  stdio`). Additive change; no other contract shape changes (the per-agent config,
  capabilities, model and auth contracts are already keyed generically by
  `AgentId`). Consumers that don't recognize the id degrade gracefully (the mobile
  app maps unknown wire ids to `custom`).

### Added — `agent/usageStats` method + provider-usage models
- **New JSON-RPC method `agent/usageStats`** (`src/jsonrpc/methods.ts` +
  `METHOD_NAMES`, now **62 entries**): read AI-provider usage statistics —
  quota/rate windows (percent consumed + reset), plan/account, and credit
  balance — for the providers the caller activated. Params
  `{ providers: UsageProvider[] }` → `{ usage: ProviderUsage[] }`.
- **Usage models** (`src/models/usage.ts`, exported from the package root):
  `UsageProvider` (`codex`/`claude`/`copilot`/`gemini`/`grok`), `UsageStatus`
  (`ok`/`authRequired`/`notInstalled`/`error`), `UsageSource` (`token`),
  `UsageWindow`, `CreditBalance`, `ProviderUsage`, and the
  `UsageStatsParams`/`UsageStatsResult` request/response shapes.
- **Posture:** the contract reads usage only from the CLI's own stored token
  (→ the provider's official usage API) — never browser cookies or pasted API
  keys. Access is per-runtime by design: the desktop reads these files natively
  in Rust today; the bridge will read them in TS for the phone (Phase 6). See
  `architecture/02a` §5.8.10 and `02b` (`ProviderUsage` contract). The bridge
  and mobile handlers are owed follow-ups (their `FOR-DEV.md`).

## [0.0.4-alpha.20260703] - 2026-07-03

### Changed — npm releases publish to the `latest` dist-tag
- `release-npm.yml` now publishes to **`latest`** (was `alpha`) and pins
  `@uxnan/shared` for bridge/relay via `dist-tags.latest`, so `npm install`
  resolves the newest release. `alpha`/`beta` are opt-in, added manually. A
  one-time manual `npm dist-tag add` is needed to move the already-published
  packages' `latest` forward — see `VERSIONS.md`.

### Added — version-compare util + `BridgeStatus` update fields
- **`compareVersions(a, b)` / `isNewerVersion(candidate, current)`**
  (`src/version/compare.ts`): dependency-free SemVer 2.0.0 precedence
  comparison (date-stamped `-alpha.YYYYMMDD` prereleases ordered numerically,
  `+build` metadata ignored, unparseable inputs sort lowest). Lets the bridge
  decide "is the published version newer than mine?" without a `semver`
  dependency. Exported from the package root; 7 new tests (`test/version.test.ts`).
- **`BridgeStatus.latestVersion?: string` + `BridgeStatus.updateAvailable?: boolean`**
  (`src/models/session.ts`): the bridge's own background npm update check reports
  the latest published version and whether it is strictly newer than the running
  one, so the phone can surface a "bridge update available" hint **without
  querying npm itself**. Backward-compatible optional fields (absent when the
  check hasn't run or is offline). Reflected in `architecture/02b`
  (`BridgeStatus` contract + `bridge/status` result).

## [0.0.3-alpha.20260702] - 2026-07-02

### Added — `AgentModel.isLatestAlias` (flags moving-target "latest" aliases)
- **`AgentModel.isLatestAlias?: boolean`** (`src/agents/agent-capabilities.ts`):
  a presentation-only flag marking a moving-target "latest" alias — Claude
  Code's `opus`/`sonnet`/`haiku`, each of which always routes to the newest
  version of its tier (the resolved concrete id is on `version`). Concrete /
  pinned models leave it absent. Lets a client (the mobile app) offer to hide
  the aliases and show only exact pinned versions **without hardcoding ids**.
  Backward-compatible optional field; consumers tolerate it being absent.
  Reflected in `architecture/02b` (`AgentModel` contract + the `agent/models`
  field list).

## [0.0.2-alpha.20260628] - 2026-06-28

### Added — `workspace/searchFiles` (repo-wide fuzzy file search)
- **New JSON-RPC method `workspace/searchFiles`** (`SearchFilesParams` →
  `WorkspaceSearchResult` with `WorkspaceMatch[]` + `truncated`) — a fuzzy file
  search across the whole repository that honors `.gitignore` (and excludes
  `.git` + sensitive files, like `workspace/list`). Backs the mobile composer's
  `@`-mention picker; reusable for a future file-browser search. Added to
  `methods.ts`, `models/workspace.ts` and `METHOD_NAMES` (now **61**). See
  `architecture/02a` (workspace §) and `02b` (method list).

## [0.0.1-alpha.20260627] - 2026-06-27

### Added
- **`Message.segments?`** (`models/thread.ts`): the `turn/list` assistant
  message now carries its text runs and structured blocks **in the order the
  agent produced them** (each entry a serialized `MessageContent`; text runs as
  `{ type:'text', text }`). When present, a client renders from this so the work
  log sits inline with the response instead of all activity collapsing above one
  merged paragraph — fixing recovered conversations after a reconnect. `content`
  (the full concatenated text) and `blocks` are retained for older clients and
  for re-sync reconciliation (the segment text runs concatenate to `content`;
  the non-text segments are exactly `blocks`). Wire-additive and emitted only
  when a structured block is present; older clients ignore it and fall back to
  `content` + `blocks`. Produced by the bridge (`thread-store.ts`), consumed by
  mobile (`turn/list` resync + live re-attach).
- **`WorkspaceEntry.ignored?`** (`models/workspace.ts`): optional boolean on
  `workspace/list` entries marking the ones git ignores (a `.gitignore` /
  exclude match), computed by the bridge per-listing via `git check-ignore`.
  Lets the mobile file browser *dim* ignored entries (muted + italic) apart from
  tracked/untracked files. Deliberately **not** a `GitFileStatus` — ignored
  entries never appear in `git/status`, so the flag rides on the listing.
  Backwards-compatible (new optional field, no method change); consumed by the
  bridge (`workspace/list`) and mobile (file browser). Mirrors the desktop ADE's
  own file-tree dimming (its `FsEntry.ignored`, a desktop-local type).
- **`TurnList.activeTurnId?`** (`models/thread.ts`): the `turn/list` result now
  carries the turn currently in-flight for the thread (the bridge's live
  AgentManager state), when one exists. Distinct from a stored turn's
  `streaming` status — which can dangle after a bridge restart — so the phone
  uses it to re-attach its streaming view to a turn it stopped tracking while
  backgrounded (instead of treating the turn as ended). Wire-additive; older
  clients ignore it. Consumed by bridge (`turn/list` handler) and mobile
  (resync re-attach).

### Changed
- **`git/log` pagination is now an opaque offset cursor** (`models/git.ts`):
  `GitLogParams.cursor` / `GitLogResult.nextCursor` are documented as an opaque
  token (an offset over a topologically-ordered log) instead of a commit SHA —
  the bridge switched off the `<cursor>^` scheme that dropped commits across
  merge boundaries. Wire shape is unchanged (still a `string`).

### Added
- **`WorkspaceEntry.mtime`** (`models/workspace.ts`): optional last-modified
  time as epoch milliseconds on `workspace/list` entries (files only; absent for
  directories / unreadable entries), so the mobile file browser can show a
  "modified" timestamp on each file. The bridge fills it from the same `stat` it
  already runs for `size`. Backwards-compatible — a new optional field, no method
  added, no wire break.
- **Git commit refs + a `git/commitShow` method** (`models/git.ts`,
  `jsonrpc/methods.ts`, `jsonrpc/method-registry.ts`): `GitCommit.refs?:
  GitRef[]` carries the per-commit decoration (HEAD / local branch / remote
  branch / tag) for the history graph; a new `GitRef`/`GitRefType` model backs
  it. New `git/commitShow { cwd, sha } → GitCommitDetails` returns a commit's
  metadata (incl. `refs`), the `GitCommitFile[]` it touched (status, `oldPath`
  on renames, per-file additions/deletions, `binary`), and the full unified
  `diff` (with `diffTruncated` when capped).
- **`SendTurnOptions.accessMode`** (`agents/agent-adapter.ts`): the per-thread
  access mode is now carried into each turn so adapters can map it to their
  permission posture (Claude wired; others ignore it for now).
- **Agent session id + per-thread access mode on the wire** (`models/thread.ts`,
  `jsonrpc/methods.ts`, `jsonrpc/method-registry.ts`): `Thread.agentSessionId?`
  (the agent CLI's native session id, for "resume from the CLI"), a new
  `AccessMode` union (`requestApproval | approveForMe | fullAccess`) +
  `Thread.accessMode?`, and a `thread/setAccessMode { threadId, mode }` method
  (returns the updated `Thread`) so the per-thread approval mode persists
  server-side.
- **`turn/list` newest-first pagination** (`jsonrpc/methods.ts`,
  `models/thread.ts`): `TurnListParams.fromEnd?: boolean` (return the newest
  `limit` turns) and `TurnList.total?: number` (full turn count). Lets a client
  open a long thread at its most recent messages and page backward by computing
  offsets, instead of pulling the whole thread. Backward-compatible (both
  optional; an older client/bridge ignores them).
- **Git revert + safe branch/worktree deletion + cwd probe** (`jsonrpc/methods.ts`,
  `jsonrpc/method-registry.ts`, `models/workspace.ts`): `git/revert`
  (`GitRevertParams`), `git/deleteBranch` (`GitDeleteBranchParams`, `force`),
  `git/removeWorktree` (`GitRemoveWorktreeParams`, `force`) and `workspace/exists`
  (`WorkspaceExistsParams` → `WorkspaceExistsResult { exists, isGitRepo? }`).
  Deletion is fail-safe by default (git refuses an unmerged branch / dirty
  worktree unless `force`); the probe lets the phone detect a thread whose `cwd`
  vanished.
- **Interactive approval contracts** (`models/approval.ts`, `jsonrpc/methods.ts`,
  `agents/agent-adapter.ts`): `ApprovalDecision`
  (`approve | reject | approveSession`), `ApprovalResponse`
  (`{ approvalId, decision }`) and `ApprovalRequestBlock` (the `approval`
  content-block payload the phone renders). `TurnSendParams.approvalResponse?`
  lets the phone answer a pending approval on `turn/send` (no new turn), and
  `IAgentAdapter.respondApproval?(threadId, approvalId, decision)` routes the
  decision to the agent adapter. The request side reuses the existing
  `stream/content/block` channel (an `approval` block) — no new notification.
- **Turn image attachments** (`models/workspace.ts`, `jsonrpc/methods.ts`,
  `agents/agent-adapter.ts`): a new tolerant `TurnAttachment`
  (`{ type?, mimeType, base64Data?, path?, width?, height? }`) plus
  `TurnSendParams.attachments?` and `SendTurnOptions.attachments?` so the phone
  can ride inline images on `turn/send`. `TurnSendParams.text` is now **optional**
  (an image-only message is valid); the bridge rejects only a turn with neither
  text nor attachments. Unblocks the mobile "Attach" composer end-to-end.
- **`AgentCapabilities.reportsContextUsage`** (`agents/agent-capabilities.ts`):
  optional per-agent flag for whether the agent reports per-turn token/context
  usage (`usage` on `turn/completed`), so the phone can show a context meter at
  0 before the first turn. Optional/back-compat (absent = false). Set by the
  Claude and Codex adapters; OpenCode leaves it false.
- **Per-model run-option knobs** (`agents/agent-capabilities.ts`,
  `jsonrpc/methods.ts`, `agents/agent-adapter.ts`): a new `AgentModelOption`
  (`{ key, kind: 'enum'|'toggle', label, values?, default? }`) plus an optional
  `AgentModel.options` so `agent/models` can advertise the run-option knobs a
  model supports (today: a `reasoning` effort enum). `TurnSendParams.options`
  and `SendTurnOptions.options` (`Record<string, string|boolean>`) carry the
  user's chosen values back on `turn/send`; the bridge maps them to each CLI's
  flag. The legacy flat `effort` still works as a fallback for `reasoning`.
  Consumers must ignore unknown `kind`s (forward-compatible). Phase 2 of the
  per-model run-options seam.
- **Per-project agent/model pin fields** (`agents/agent-config.ts`,
  `models/project.ts`): `AgentConfig` gains an optional `model` (a project's
  pinned default model, alongside the existing `agentId`/`cwd`), and `Project`
  gains an optional `model` next to `agentId`. The bridge fills these from its
  `projectAgents` config so `project/list` advertises a project's pinned
  agent/model and `thread/start` can default to them when the phone omits them.
- **Thread lifecycle methods** (`jsonrpc/methods.ts`, `jsonrpc/method-registry.ts`):
  `thread/rename` (`ThreadRenameParams { threadId, title }` → `Thread`),
  `thread/archive` / `thread/unarchive` (`{ threadId }` → `Thread`) and
  `thread/delete` (`{ threadId }` → `void`). The mobile app already called these
  best-effort; they are now part of the contract so the bridge can implement them
  and the changes survive a reinstall or a second device.
- **Token usage on `turn/completed`** (`jsonrpc/notifications.ts`): new
  `TurnUsage { tokens, contextWindow? }` and optional `usage` on
  `TurnCompletedParams`, so the bridge can report a turn's context consumption
  (and the model's window when known) for the phone's context indicator.
- **`stream/model/resolved` notification** (`jsonrpc/notifications.ts`):
  `StreamNotification.ModelResolved` + `ModelResolvedParams { threadId, turnId,
  model }`. Carries the concrete model an agent resolved an alias to for a turn
  (e.g. `opus` → `claude-opus-4-8`), and a `'model_resolved'` `AgentStreamEvent`
  kind for adapters to emit it.

### Changed
- **`auth/status` is now per-agent** (`jsonrpc/methods.ts`): its params changed
  from `void` to `{ agentId }`, matching the spec's per-agent `getAuthStatus`
  (the phone queries the active project's agent). The `AuthStatus` result is
  unchanged and remains sanitized — it never carries tokens/keys.
- **`agent/models` now returns structured models** (`jsonrpc/methods.ts`,
  `agents/agent-capabilities.ts`): `AgentModelsResult.models` changed from
  `string[]` to **`AgentModel[]`** (`{ id, displayName, description?, version?,
  isDefault? }`). `id` is the routing key (Claude alias, `provider/model`, or a
  Codex model id); the rest are presentation hints. The adapter contract
  `IAgentAdapter.listModels?()` returns `AgentModel[]` accordingly. Lets the
  phone show readable names, the default model, and an alias's resolved version.
- **Pairing payload transports** (`e2ee/pairing-payload.ts` + Ajv schema): `relay`
  is now **optional** and a new optional **`hosts: string[]`** carries the bridge's
  direct `host:port` addresses (LAN + Tailscale `100.x`). Validation requires **at
  least one** transport (`relay` or `hosts`) and adds the `missing_transport` error.
  Enables LAN/Tailscale-direct pairing with no hosted relay. The mobile parser must
  tolerate a missing `relay` and prefer `hosts` (try direct → relay).

### Added
- **Plug-and-play directory browsing contracts** (`models/workspace.ts`):
  `BrowseRoot`, `BrowseDirEntry`, `BrowseResult`, and the `workspace/browseDirs`
  method (`{ rootId?, path? }` → `BrowseResult`) added to the method registry +
  `METHOD_NAMES`. Lets the phone navigate sub-directories under a configured base
  root, see which are git repos, and pick any directory as a thread's cwd. Additive
  — existing consumers are unaffected (the mobile Dart side adds it when it builds
  the browser UI).
- Streaming notification contracts (`StreamNotification` + param types:
  turn started/delta/completed/error/aborted) in `jsonrpc/notifications.ts`.
- `'echo'` added to `AgentId` (built-in reference/dev agent).
- **Per-thread agent/project contracts**: `Thread.agentId|model|cwd`
  (`models/thread.ts`), `StartThreadParams.agentId|model|cwd` and
  `SendTurnOptions.cwd` so a thread is pinned to an agent/model/working directory.
- **Agent discovery contracts**: `AgentDescriptor` (`agents/agent-capabilities.ts`)
  plus methods `agent/list` (`AgentListResult`) and `agent/models`
  (`AgentModelsParams` → `AgentModelsResult`); `IAgentAdapter.listModels?()`
  (optional) for runtime model discovery.
- **Project resolution contracts**: methods `project/list` (`Project[]`) and
  `project/resolve` (`{ cwd } → Project`).
- **`thread/setModel`** method (`ThreadSetModelParams`) to repoint a thread's model
  mid-conversation.
- **Push registration contracts**: methods `notifications/register`
  (`RegisterNotificationsParams`), `notifications/update`
  (`UpdateNotificationsParams`) and `notifications/unregister`.

### Changed
- **Pairing QR encoding is now Base64 of the UTF-8 JSON** (was plain JSON), to
  match the mobile `PairingPayload.fromQrString` (`base64.decode` → `jsonDecode`,
  spec 02a §5.5.4). `encodePairingQr` / `parsePairingQr` updated accordingly.

### Added
- Initial `@uxnan/shared` contracts package (TypeScript, ESM, Node ≥18).
- JSON-RPC 2.0 envelope types and constructors (`makeRequest`, `makeNotification`,
  `makeResponse`, `makeErrorResponse`) plus type guards.
- JSON-RPC error codes (`JsonRpcErrorCode`) including Uxnan-specific codes
  (-32000..-32008) and the `RpcError` class.
- Typed method registry (`JsonRpcMethodRegistry`, `MethodParams`, `MethodResult`)
  and a runtime method list (`METHOD_NAMES`, `isKnownMethod`) kept in lock-step
  via a compile-time assertion.
- E2EE types: handshake messages (`clientHello`/`serverHello`/`clientAuth`/`ready`),
  the canonical transcript builder (`buildHandshakeTranscript`), the encrypted
  `SecureEnvelope`, and the v2 `PairingPayload` with validation/parse helpers.
- Protocol constants mirroring the mobile `protocol_constants.dart`.
- Domain models: thread/turn/message, git, workspace, project/auth, session/trust.
- Agent contracts: `IAgentAdapter`, `AgentCapabilities`, `AgentConfig`.
- Push payloads and runtime validators (Ajv) for requests, responses, E2EE
  envelopes, pairing payloads and push payloads.

### Notes
- JSON Schemas are authored as typed TS objects under `src/validators/json-schema/`
  (rather than standalone `.json` files as sketched in the architecture) so they
  are bundled, type-checked, and free of ESM import-attribute friction.
- The pairing QR string uses compact JSON; the exact encoding must be verified
  against the mobile `PairingPayload.fromQrString` before real pairing.
