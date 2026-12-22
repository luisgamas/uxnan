# Uxnan — Contratos, Requisitos y Paquetes

> **Version:** 1.12.0 | **Fecha:** 2026-12-06 | **Estado:** Sincronizado con codigo ALPHA
>
> **Executive summary (1.12.0):** `BridgeSettings` gains `accessMode` (default
> `approveForMe`): the one setting that chooses the access mode new agent work
> starts in on every surface; `settings/set` accepts it and refuses anything but
> the four modes (`-32602`). `AgentCapabilities.defaultAccessMode` is removed:
> `thread/start` starts a conversation in `resolveAccessMode(accessModes,
> BridgeSettings.accessMode)`, and a stored mode the agent stopped offering runs
> as `resolveAccessMode(accessModes, stored)` — the most permissive offered
> mode that asks more, never more access than chosen (02a §5.8.17). No method
> or notification is added.
>
> **Executive summary (1.11.0):** `BridgeSettings` gains `keepAwakeWhileWorking`
> (default on: keep the machine awake while agents work — the bridge's turns
> and the desktop's terminal agents) and `shareLifetimeDays` (`1 | 7 | 30 |
> null`, default 30: how long a new shared link lives unless its publisher
> says); `settings/set` accepts both (02a §5.8.17). `share/create` without
> `expiresInMs` takes that default, and `expiresInMs: null` asks for a link
> that lives until revoked (02a §5.10.4). No method or notification is added.
>
> **Also in 1.11.0:** `notifications/register` requires `pushKey`
> (the hex X25519 public half of the phone's push key) and is validated with
> `validateRegisterNotificationsParams`; its result gains `reason?:
> PushOffReason` (`noGateway` | `disabled`) when the bridge cannot deliver
> background push. A push's content is now `SealedPushPayload` sealed to that
> key (`shared/src/notifications/push-payload.ts`, construction in `02a`
> §5.9.5), and the push gateway's protocol — `POST /v1/push` signed with the
> bridge's Ed25519 identity, its limits and refusals — is §1.7
> (`@uxnan/shared/push`). No method or notification is added or removed. The threat model's push rows change:
> push services see a token and ciphertext only.
>
> **Also in 1.11.0:** whether a conversation is **open** is the
> bridge's, the same on every device (02a §5.8.16). `ThreadStatus` is now
> `active | closed | archived` (`idle`, never written, is gone). Two methods —
> **`thread/close`** and **`thread/reopen`** (`ThreadActionParams { threadId,
> ageMs? }` → `Thread`) — take a conversation out of / back into the working
> set every client lists, without deleting or stopping anything; each is a
> dated decision of its own (latest wins, an offline one travels with its age),
> and neither touches an archived conversation. A person's message to a closed
> conversation reopens it; `stream/thread/updated` carries every change.
> **118 methods** then, 28 notifications.
>
> **Executive summary (1.10.0):** the E2EE handshake's `ready` gains
> `bridgeInstanceId`, `gap` and `outboundSeq`, and `clientHello.resumeState`
> gains `bridgeInstanceId` (`parseResumeState` in `shared/`): catch-up is scoped
> to one run of the bridge, and a client not resuming its own cursor restarts
> it at `outboundSeq` — the local channel's `hello` carries the same field and
> rule (02a §5.9.2). `TurnSendParams.clientTurnId` is now also the
> idempotency key of `turn/send` — kept with the turn, a retry answers with the
> turn it made (02a §5.8.13). The threat model adds a revoked phone on a direct
> route, strangers on the LAN port and push-service visibility (§5.3).
>
> **Also in 1.10.0:** shared links (`02a` §5.10.4). Four methods —
> `share/create { source: { viewId } | { path, cwd }, title?, expiresInMs? }`,
> `share/list`, `share/update { shareId, title?, expiresInMs?: number | null }`
> and `share/revoke { shareId }` — and the notification `stream/share/changed`
> (the whole `ShareListResult { shares, availability, agentSharing }`).
> `ShareRecord` carries ages (`createdAgoMs`, `updatedAgoMs`, `expiresInMs?`),
> never timestamps, and the full link (`url?`, key in the fragment).
> `BridgeSettings` gains `agentSharing` (default off) and `settings/set` accepts
> it. The relay Worker's share routes and the sealed envelope live in
> `@uxnan/shared/relay` (`share-protocol.ts`, §1.6). **116 methods**, 28
> notifications.
>
> **Also in 1.10.0:** reversible turns and usage limits (02a
> §5.8.7, §5.8.14). Four new methods: **`turn/changes`** (`{ threadId, turnId }
> → TurnChangesResult { diff, files, root, truncated? }`: the diff between the
> snapshots the bridge took before and after the turn), **`turn/undoChanges`**
> (`→ TurnUndoResult { undone, conflicts, changes? }`: puts those files back,
> touching nothing when one changed since — `conflicts` names them; `-32009`
> while an agent works in the same repository), **`turn/scheduleContinue`**
> and **`turn/cancelContinue`** (`→ TurnContinueResult { usageLimit }`: the
> bridge sends `CONTINUE_AFTER_LIMIT_TEXT` once the limit resets). `Turn`
> gains `changes?: TurnChanges` and `usageLimit?: TurnUsageLimit` (ages, never
> timestamps: `resetsInMs?`, `continueInMs?`); `TurnErrorParams` gains
> `usageLimit?`; one new notification, **`stream/turn/updated`**
> (`TurnUpdatedParams { threadId, turnId, changes?, usageLimit? }`, whole
> state). Review notes: `ReviewNote` and `formatReviewNotes` /
> `withReviewNotes` (`shared/src/models/review-notes.ts`), the one text every
> agent receives. **116 methods**, 28 notifications.
>
> **Executive summary (1.9.0):** `UsageProvider` gains `antigravity` and
> `opencode` (`USAGE_PROVIDERS` lists all six); `UsageSource` is `'cli'` only;
> `ProviderUsage.credit` becomes `credits: CreditBalance[]` (with
> `CreditBalance.scope`); `UsageWindow.model` names a model-scoped window; window
> ids and balance periods are a vocabulary clients localize;
> `ResetCredits.redeemCommand` marks resets only the CLI spends (Claude Code's
> `/limit-reset`), which `usage/redeemReset` refuses with that instruction. An
> unknown provider id in `agent/usageStats` is skipped, not refused. No method
> or notification count changes.
>
> **Executive summary (1.8.0):** `AgentSessionSummary` gains `titlePending?` (the
> bridge is naming an untitled agent session; the title arrives on a later
> `agent/sessions` answer) and the adapter-side `NativeSessionInfo` /
> `GenerateTitleOptions` gain `model?` (the model a session ran on, used to
> name it). No method or notification is added.
>
> **Executive summary (1.7.0):** approvals and questions never expire.
> `ApprovalResolvedParams.timedOut` and `QuestionResolvedParams.timedOut` are
> replaced by `withdrawn` (no person answered: the agent settled the request
> itself, or the run that asked ended), and the bridge writes the same record
> over the stored card as `ApprovalRequestBlock.outcome` (`ApprovalOutcome
> { decision, withdrawn? }`) / `QuestionRequestBlock.outcome` (`QuestionOutcome
> { answers, withdrawn? }`), so `turn/list` converges a client that missed the
> notification. `NotificationPreferences` gains `needsInput?` (absent = on): a
> push per approval or question an agent waits on. No method or notification
> count changes: **108 methods**, 26 notifications.
>
> **Executive summary (1.6.0):** a message's attachments sit **inside its
> text**. `turn/send` `text` (or `command.args`) carries one
> `ATTACHMENT_MARKER` (U+FFFC) per entry of `attachments`, in order — the n-th
> marker is the n-th attachment — and the bridge refuses a send whose markers
> do not match one for one, or an attachment without bytes
> (`TurnAttachment.base64Data` is required, `path` is gone, `name` names
> images too). The stored `Message.content` keeps the markers and
> `Message.attachments` keeps the same order, so every client draws each
> attachment where it was written and the agent receives the same
> interleaving (02a §5.8.12). Helpers in `shared/src/models/inline-attachments.ts`.
> The adapter contract trades `SendTurnOptions.attachments` for
> `input?: TurnInputPart[]` and `handlesAttachments()` for
> `takesInlineImages()`. No method or notification count changes: **108
> methods**, 26 notifications.
>
> **Executive summary (1.5.0):** conversations as a catalog (02a §5.8.21).
> Three new methods: **`thread/transfer`** (continue a conversation with any
> agent as a NEW one: `{ sourceThreadId, agentId?, model?, title?, strategy?:
> 'selection'|'reference'|'fork', message?, clientTransferId?, createdBy? } →
> { thread, created, turnId? }`), **`thread/transferContext`** (the exact
> context a continuation carries: `{ text, summary }`) and **`thread/search`**
> (titles and what was said, from the bridge's per-conversation digest:
> `{ query, projectId?, includeArchived?, limit?, cursor? } → { hits, nextCursor?,
> searched, total }`). `thread/start` gains `continueFrom`; `thread/fork` is the
> same continuation with the source's agent (`newBranch` removed — never used).
> `Thread` gains `transfer?: ConversationTransfer` and `continuations?:
> ThreadContinuation[]`; `BridgeFeatures.conversations`. No new error codes.
> **108 methods**, 26 notifications.
>
> **Executive summary (1.4.3):** `BridgeStatus.host` gains the optional
> `install: BridgeInstallKind` (`bundled` | `npm` | `source`): how the running
> bridge was installed, which decides who updates it (02a §5.8.18). Additive;
> method and notification counts are unchanged.
>
> **Executive summary (1.4.2):** reasoning is a step, stored where it
> happened. Each stretch of an agent's reasoning is a **`ThinkingSegment`
> `{ type: 'thinking', text }`** in the assistant message's `segments`, in the
> order it was thought; a message has no reasoning field of its own.
> `thinking` is a `StepType`: a page folds thoughts into the `work` run they sit
> in (a thought between two commands does not split it; the run counts
> `thoughts`), a thought's `StepPreview` is its first 600 characters
> (`STEP_THINKING_PREVIEW_CHARS`) with `textChars`, and `turn/step` gives it
> whole. `stream/thinking/delta` is unchanged on the wire; every receiver
> builds the segment by one rule (`appendThinkingSegment`): a chunk extends
> the last segment when it is a thought, otherwise it opens a new one at the
> end. **105 methods**, 26 notifications.
>
> **Executive summary (1.4.1):** one new notification,
> **`stream/history/changed { threadId, rev }`** (`HistoryChangedParams`): the
> stored turns of a thread changed outside a live turn because the bridge
> merged the agent's own transcript (02a §5.8.8). The bridge watches the
> threads connected clients read with `turn/list` and announces each merge
> that changed something — also one run inside a client's `turn/list` — so a
> client showing the conversation re-reads its newest page instead of polling.
> **105 methods**, 26 notifications.
>
> **Executive summary (1.4.0):** bounded history — no page grows with a
> conversation. `turn/list` and `turn/read` serve each assistant message with
> its prose whole, every run of consecutive steps (`command_execution`, `diff`,
> `tool`) folded into ONE `WorkRunSegment` (`type: 'work'`: stored index range
> `from`/`to`, counts per kind, `failed`, `running`, changed `files`, a
> `StepPreview` of the last step). `turn/list` also fits a byte budget (1 MiB,
> newest turns first, at least one) and reports `offset`. What a page leaves
> out comes on demand: **`turn/steps`** (previews of a range, 256 KiB per
> answer, `next`) and **`turn/step`** (one stored block, whole). A step is addressed by its index in the stored
> `segments`; `stream/content/block` carries it (`index`) and a step's preview
> instead of the block. `Message.blocks` is gone — `segments` is always present
> on an assistant message and is the one place a step lives. A response larger
> than one frame of the smallest channel is answered with the new error
> **`-32011` (`ResponseTooLarge`)**. The budgets are constants in
> `shared/src/models/history.ts`. **105 methods**, 25 notifications.
>
> **Executive summary (1.3.2):** agent views can carry **typed blocks**. The
> bridge's `view_show` and `view_check` accept `blocks` (ten types, validated by
> `parseViewBlocks` in `shared`) in place of `html` or `path`; the bridge draws
> them into a page, so the content block and `view/read` are unchanged. The
> theme contract is split: `VIEW_THEME_VARIABLES` is what a host sends (11
> names), `VIEW_PAGE_VARIABLES` (16 names: status colors and the chart palette)
> is defined by the bridge's base stylesheet alone, and `VIEW_THEME_EVENT`
> (`uxnan-theme`) tells the page when the theme changes. No JSON-RPC method was
> added: still **103 methods**, 25 notifications.
>
> **Executive summary (1.3.1):** `QuestionItem.custom` — the agent also takes an
> answer the person types (returned in `answers` like a label; such a question
> may carry no options). Questions now come from every agent whose CLI can ask
> headless — OpenCode, Claude Code (`AskUserQuestion`), Grok
> (`_x.ai/ask_user_question`) and Codex (`item/tool/requestUserInput`, no longer
> treated as an approval) — and Claude Code's approvals ride its own stream-json
> channel (`--permission-prompt-tool stdio` → `can_use_tool`) instead of a
> `PreToolUse` hook calling `POST /agent-hook/approval`, which is gone. Method
> and notification counts unchanged (**103 methods**, 25 notifications).
>
> **Executive summary (1.3.0):** agent views. `view/read { viewId }` →
> `ViewReadResult { viewId, title, html, bytes }`, the page an agent showed with
> the bridge's own MCP tool `view_show`, already prepared (no-network CSP + view
> bootstrap); and the content block `ViewContentBlock { type: 'view', viewId,
> title, height?, bytes }`, which replaces the finished tool step. The page ↔
> host protocol is `shared/src/views/view-protocol.ts`. `SendTurnOptions`
> carries `mcpServers: AgentMcpServer[]` instead of `desktopTools`, and
> `DESKTOP_CWD_HEADER` is now `UXNAN_CWD_HEADER`. **103 methods**, 25
> notifications.
>
> **Executive summary (1.2.4):** `SyncChanges.live` — `ThreadLiveState[]`, every
> conversation running or waiting on the user right now (`activeTurnId?`,
> `awaitingInput?`), whole on every answer and not revisioned, so a client that
> reconnects with a saved cursor converges on which threads are live. No new
> method.
>
> **Executive summary (1.2.3):** `relay/admitHost { hostKey, apiToken?,
> remember? }` — let another of the user's machines (a remote host's own
> bridge, `uxnandesktop/architecture/02g` §5.18) host on this bridge's relay:
> the Worker is redeployed with that key added. Local control channel only.
> **102 methods**, 25 notifications.
>
> **Executive summary (1.2.2):** `BridgeSettings.hosts` — the bridge's live
> `host:port` list, read-only for clients and kept current as the PC changes
> networks. No new method.
>
> **Executive summary (1.2.1):** `ConnectionRoute = 'lan' | 'tailscale' |
> 'relay'` — how a phone reaches the bridge — on `ConnectedPhone.route` and
> `ClientPresence.route` (phones only; absent on an older bridge), with the
> shared helpers `isTailscaleAddress` / `directRoute`. No new method.
>
> **Executive summary (1.2.0):** the user's own relay (`02a` §5.10). Seven
> methods — `relay/status`, `relay/setup`, `relay/use`, `relay/set`,
> `relay/update`, `relay/rotate`, `relay/remove`, each answering `RelayStatus`
> — and the notification `stream/relay/updated`: **101 methods, 25
> notifications** (§1.2, §1.4). `BridgeSettings` gains `relay`
> (`RelayEndpoint | null`, read-only for clients). The pairing QR moves to
> **v3**: `relay` is `PairingRelay { url, routingId, ticket? }` (§1.5). The
> relay's own control protocol — routes, signed challenge, `allow` / `ticket` /
> `dial`, close codes 4001–4011 — is §1.6 (`@uxnan/shared/relay`). RF-CONN-02
> tries direct addresses before the relay; the threat model gains the relay's
> socket auth, stolen tickets, revocation, the Cloudflare token and abuse
> limits. `DEFAULT_RELAY_URL` is gone.
>
> **Executive summary (1.1.7):** the relay push contracts are gone —
> `PushNotifyRequest`, `PushRegisterRequest`, `PushRegisterResult`,
> `validatePushPayload` / `pushPayloadSchema` — together with the relay's
> `/push/*` endpoints and the phone's `notificationSecret`. Background push is
> sent only by the bridge, straight to FCM; the push token never reaches the
> relay. `notifications/register` is unchanged (`PushPlatform` stays in
> `shared/`).
>
> **Executive summary (1.1.6):** `queue/sendNow` while a turn runs now stops
> that turn and runs the chosen message next, on every agent (it used to be
> refused); shape unchanged. A queued message is delivered when the agent's
> step ends, so `deliveringTurnId` marks only that short hand-over.
>
> **Executive summary (1.1.5):** the queue state gains `deliveringTurnId`
> (`stream/queue/updated`, `QueueStateResult`) and `TurnList` gains
> `queueDeliveringTurnId` (all optional, additive): the queued message the
> running agent is taking at its next pause, still listed and no longer
> editable. `turn/cancel` refuses it; `queue/sendNow` no longer delivers into a
> running turn.
>
> **Executive summary (1.1.4):** a turn a message reached while the agent was
> answering names the turn that carried the run on: `Turn.continuedIn` and
> `turn/completed.continuedIn` (optional, additive). Clients show the
> interrupted answer whole, ending in *Continues below*, and mark the message
> the agent took mid-answer; an older client ignores the field.
>
> **Executive summary (1.1.3):** the unchanged `metrics/*` wire shapes now
> explicitly represent a complete bridge-retained ledger. Export/import includes
> conversation/message/token history as well as connection and Git rows. The LAN
> discovery boundary is explicit: mDNS is an untrusted host hint, not a shared
> contract, secret-delivery path or trust decision. Workspace file reads retain
> their existing response contract while PDF payloads are deterministically
> base64 and independently bounded at 20 MiB; the mobile UI dependency table now
> matches the maintained Markdown, SVG, loading-indicator and PDFium packages in
> the implemented `pubspec.yaml`.
>
> **Regla de mantenimiento (ver `AGENTS.md` → *Spec drift control (non-negotiable)*):**
> este documento es la **fuente de verdad** de los contratos JSON-RPC,
> requisitos no funcionales, paquetes Flutter, y los requisitos funcionales
> por modulo. La **lista definitiva de metodos** vive en
> `../../shared/src/jsonrpc/method-registry.ts` (`METHOD_NAMES`) y la lista
> de notificaciones en `../../shared/src/jsonrpc/notifications.ts`
> (`StreamNotification`). Las dos estan sincronizadas en build-time por una
> asercion de tipos (`_assertNamesAreMethods` / `_assertMethodsAreNames`);
> cualquier drift en TS rompe la build. Esta seccion documenta el contrato,
> no la sintaxis.

> Este documento forma parte de la documentacion tecnica de Uxnan. Ver tambien: [01-product-vision.md](01-product-vision.md) | [02a-system-architecture.md](02a-system-architecture.md) | [02c-implementation-guide.md](02c-implementation-guide.md) | [03-technical-reference.md](03-technical-reference.md)

---

## Tabla de contenidos

1. [Contratos de comunicacion](#1-contratos-de-comunicacion)
   1. [Formato base](#11-formato-base)
   2. [Metodos JSON-RPC completos](#12-metodos-json-rpc-completos)
   3. [Errores JSON-RPC estandar](#13-errores-json-rpc-estandar)
   4. [Notificaciones de streaming (bridge -> phone)](#14-notificaciones-de-streaming-bridge---phone)
   5. [Shapes cross-cutting (seleccion)](#15-shapes-cross-cutting-seleccion)
   6. [Protocolo de control del relay](#16-protocolo-de-control-del-relay)
   7. [Protocolo de la pasarela de push](#17-protocolo-de-la-pasarela-de-push)
2. [Paquetes Flutter recomendados](#2-paquetes-flutter-recomendados)
   1. [Estado y DI](#21-estado-y-di)
   2. [Navegacion](#22-navegacion)
   3. [Red y WebSocket](#23-red-y-websocket)
   4. [Almacenamiento](#24-almacenamiento)
   5. [Criptografia](#25-criptografia)
   6. [UI y componentes visuales](#26-ui-y-componentes-visuales)
   7. [Camara y QR](#27-camara-y-qr)
   8. [Permisos y plataforma](#28-permisos-y-plataforma)
   9. [Notificaciones](#29-notificaciones)
   10. [SSH Terminal](#210-ssh-terminal)
   11. [Utilidades](#211-utilidades)
   12. [Puentes nativos necesarios (plugins personalizados)](#212-puentes-nativos-necesarios-plugins-personalizados)
3. [Requisitos no funcionales](#3-requisitos-no-funcionales)
   1. [Rendimiento](#31-rendimiento)
   2. [Seguridad](#32-seguridad)
   3. [Disponibilidad](#33-disponibilidad)
   4. [Compatibilidad](#34-compatibilidad)
   5. [Internacionalizacion](#35-internacionalizacion)
   6. [Accesibilidad](#36-accesibilidad)
   7. [Privacidad](#37-privacidad)
4. [Requisitos funcionales detallados por modulo](#4-requisitos-funcionales-detallados-por-modulo)
   1. [RF-CONN: Conexion y sesion](#41-rf-conn-conexion-y-sesion)
   2. [RF-PAIR: Pairing y dispositivos](#42-rf-pair-pairing-y-dispositivos)
   3. [RF-THREAD: Threads y conversacion](#43-rf-thread-threads-y-conversacion)
   4. [RF-COMP: Composer](#44-rf-comp-composer)
   5. [RF-GIT: Integracion Git](#45-rf-git-integracion-git)
   6. [RF-WORK: Workspace](#46-rf-work-workspace)
   7. [RF-NOTIF: Notificaciones](#47-rf-notif-notificaciones)
   8. [RF-SSH: Terminal SSH](#48-rf-ssh-terminal-ssh)
   9. [RF-MULTI: Multi-agente y multi-proyecto](#49-rf-multi-multi-agente-y-multi-proyecto)
5. [Seguridad y criptografia](#5-seguridad-y-criptografia)
   1. [Primitivas criptograficas](#51-primitivas-criptograficas)
   2. [Almacenamiento de material criptografico](#52-almacenamiento-de-material-criptografico)
   3. [Threat model](#53-threat-model)
6. [Gestion de estado y persistencia](#6-gestion-de-estado-y-persistencia)
   1. [Niveles de persistencia](#61-niveles-de-persistencia)
   2. [Estrategia de cache de mensajes](#62-estrategia-de-cache-de-mensajes)
   3. [Offline support](#63-offline-support)

---

## 1. Contratos de comunicacion

Toda la comunicacion entre la app movil y el bridge usa **JSON-RPC 2.0** sobre WebSocket, dentro de envelopes E2EE.

### 1.1 Formato base

```json
// Request
{ "jsonrpc": "2.0", "id": "uuid-or-int", "method": "namespace/action", "params": { ... } }

// Response exitosa
{ "jsonrpc": "2.0", "id": "uuid-or-int", "result": { ... } }

// Response con error
{ "jsonrpc": "2.0", "id": "uuid-or-int", "error": { "code": -32000, "message": "...", "data": { ... } } }

// Notificacion (sin id, unidireccional del bridge al movil)
{ "jsonrpc": "2.0", "method": "namespace/event", "params": { ... } }
```

### 1.2 Metodos JSON-RPC completos

> **Lista canonica:** la fuente de verdad en TypeScript es
> `../../shared/src/jsonrpc/method-registry.ts` (`METHOD_NAMES`, 120 entradas).
> El telefono mantiene una copia Dart sincronizada a mano
> (`uxnanmobile/lib/domain/value_objects/...`); el bridge consume el paquete
> compartido directamente y el relay empaqueta solo su subpath
> `@uxnan/shared/relay` (el protocolo de control del relay, §1.6). Los nombres siguen la convencion
> `domain/action` (lowercase) en singular para acciones discretas
> (`git/commit`) y plural para lecturas (`git/branches`).
>
> **Total: 120 metodos request/response** + 28 notificaciones de streaming
> (ver §1.4). El bridge tambien expone el endpoint HTTP local
> `GET /pair/resolve?code=<code>` para manual-code pairing (ver
> `02a` §5.5.3) — fuera del canal JSON-RPC, vive en su `http.Server`.

**Threads y turns (31):**
```
thread/list             -> lista de threads del PC, con filtro opcional. Cada Thread lleva, en vivo y sin persistir, `activeTurnId?` (el turno que corre ahora, igual que `TurnList.activeTurnId`): un cliente recien conectado sabe que conversaciones trabajan sin leer los turnos de cada una
thread/read             -> datos completos de un thread (con el mismo `activeTurnId?` en vivo)
thread/start            -> crear nuevo thread (agentId, model, cwd, opcional). Con `continueFrom: { threadId, strategy?, clientTransferId? }` es la continuacion de esa conversacion en la carpeta y con el agente elegidos (mismo camino que `thread/transfer`; no junto con `agentSessionId`). La carpeta (`cwd`) decide el proyecto y lo registra (`02a` §5.8.17); `projectId` solo da la carpeta cuando falta `cwd`. Guarda `origin { kind: phone|desktop, name }`. Un `title` dado aqui es del usuario (`titleSource: user`). Con `agentSessionId` (requiere `agentId`) continua esa sesion del agente: el hilo la guarda desde el inicio, su primer turno la retoma e importa su historial; si otra conversacion ya la continua, devuelve esa; su `title` es provisional (`titleSource: prompt`) (`02a` §5.8.19)
thread/resume           -> abrir un thread existente: valida que exista y **no cambia nada** (ni estado ni `updatedAt`; abrir un archivado no lo desarchiva)
thread/fork             -> copia con el mismo agente: el historial copiado y su primer mensaje con una seleccion del contexto (su sesion de agente empieza vacia). Params: { threadId, clientTransferId?, createdBy? }. Es `thread/transfer` con estrategia `fork` y el agente del origen (`02a` §5.8.21)
thread/transfer         -> continuar una conversacion con otro agente (o el mismo) como conversacion NUEVA en su carpeta. Params: { sourceThreadId, agentId?, model?, title?, strategy?: selection|reference|fork, message?, clientTransferId? (≤128, idempotencia sobre el mismo origen), createdBy?: user|agent }. Result: { thread, created, turnId? }. El bridge prepara el contexto (seleccion determinista ≤ `TRANSFER_CONTEXT_MAX_BYTES` = 64 000 bytes; el mensaje de la persona nunca se recorta), registra `Thread.transfer` en la nueva y `Thread.continuations` en el origen, y prueba la entrega contra el turno real (`pending → sent → delivered`; `unverifiable` tras un reinicio). Con `message` lo envia al momento. No vuelve a registrar un proyecto quitado. Errores: `-32008` origen inexistente, `-32602` agente/estrategia/clave invalidos (`02a` §5.8.21)
thread/transferContext  -> el contexto exacto que lleva una continuacion: { text, summary: { turns, omittedTurns, bytes, approxTokens } }. `-32008` si la conversacion no continua otra
thread/search           -> buscar en titulos y en lo que se dijo (mensajes de la persona y texto de las respuestas; no pasos). Params: { query (2..256), projectId?, includeArchived?, limit? (≤50), cursor? }. Result: { hits: [{ threadId, titleMatch, matches: [{ turnId, seq?, role, snippet, matchStart, matchLength }] (≤3, mas nuevas primero), matchCount }], nextCursor?, searched, total }. Pliega mayusculas y acentos; todas las palabras en el mismo mensaje; de la mas reciente a la mas antigua; cada respuesta ≤50 conversaciones y ≤250 ms de busqueda. Responde desde `digest.json` por conversacion, nunca leyendo turnos (`02a` §5.8.21)
thread/setModel         -> cambiar el modelo de un thread mid-conversacion. Como `thread/setAccessMode`, es un **ajuste**: se propaga (`rev` nueva) pero no mueve `Thread.updatedAt`, que es cuando la conversacion se movio por ultima vez (turnos, historia, titulo, estado) y por el que toda lista ordena y fecha
thread/rename           -> renombrar thread (devuelve el Thread actualizado; `titleSource: user`). El titulo provisional lo pone el bridge al guardar el primer turno y el generado tras un turno completado (`02a` §5.8.17); los clientes no renombran por su cuenta. Un `source: 'prompt'` nunca pisa un titulo `user` o `agent`. `ageMs?` (ms, 0..1 año): una accion hecha sin conexion y enviada ahora; se aplica solo si nadie renombro a mano despues (`02a` §5.8.17)
thread/setAccessMode    -> persistir el modo de acceso por hilo. Params: { threadId, mode: AccessMode } (requestApproval | approveForMe | fullAccess | plan). Devuelve el Thread actualizado; idempotente. **Rechaza (`-32602`) un modo que el agente del hilo no ofrece** (`AgentCapabilities.accessModes`). El Thread expone `accessMode?` (fuente de verdad) y `agentSessionId?`. `thread/start` guarda el modo del ajuste compartido `BridgeSettings.accessMode` resuelto para el agente (`resolveAccessMode`): ningun cliente lo escribe. **Enforcement:** en cada `turn/send` el bridge resuelve el modo efectivo (`resolveAccessMode(accessModes, thread.accessMode ?? BridgeSettings.accessMode)`: el pedido si el agente lo ofrece; si no, el mas permisivo de los ofrecidos que pregunta mas — nunca mas acceso del elegido —; si no hay, el mas cauto de los que actuan; `plan` nunca por descarte) y solo ese llega al adapter (`SendTurnOptions.accessMode`), que lo mapea a las banderas de su CLI en cada turno. Cada modo significa lo mismo en todos los agentes — requestApproval: toda accion con efecto espera a la persona; approveForMe: trabaja solo dentro del proyecto y lo que sale lo decide el revisor propio del CLI (o pregunta); fullAccess: sin preguntas ni sandbox; plan: lee y planifica, no escribe ni ejecuta. Mapeo verificado por CLI: `bridge/docs/agents.md` → *Access modes*.
thread/archive          -> archivar thread (status -> archived, reversible). Antes de archivar, el bridge cancela el turno en vuelo, vacia la cola y libera el proceso residente que pi/Antigravity mantienen para el hilo (`AgentManager.closeThreadSession`); el id de sesion nativo se conserva, asi que desarchivar y enviar reanuda la misma sesion en un proceso nuevo
thread/unarchive        -> restaurar thread archivado (status -> active)
thread/close            -> cerrar: la persona termino con la conversacion por ahora, en todos los dispositivos (status -> closed). Sale de la lista abierta de todos los clientes (la barra lateral del desktop, la lista del telefono) y queda en el catalogo; no se borra ni se detiene nada (un turno en curso sigue). Devuelve el Thread tal como queda. Nunca toca un archivado (`02a` §5.8.16)
thread/reopen           -> reabrir una conversacion cerrada (status -> active). Lo hace tambien, sin pedirlo, un mensaje de la persona (`turn/send`) a una conversacion cerrada
thread/delete           -> eliminar thread y sus turns (misma liberacion previa que `thread/archive`)
                           Todos aceptan `ageMs?` (`ThreadActionParams`): archivar/desarchivar se aplica solo si nadie cambio el estado despues; cerrar/reabrir es una decision fechada aparte (la mas reciente gana, y nunca pisa un archivado); un borrado anterior a la ultima actividad del hilo se descarta (el hilo queda, y su sesion no se libera)
turn/list               -> turnos de un thread, oldest->newest, **tal como una pagina los sirve** (ver *Historial acotado* en §1.5). Params: { threadId, cursor?, limit?, fromEnd? }. Result: { turns, offset, nextCursor?, total?, activeTurnId?, queuedTurnIds?, queuePaused?, queuePausedReason?, queueDeliveringTurnId? }. La ventana pedida es `[cursor, cursor + limit)` (cursor = offset decimal; `limit` por defecto 20), o con `fromEnd:true` los ultimos `limit` turnos. **Presupuesto en bytes:** de esa ventana se sirven los turnos MAS NUEVOS cuyo JSON resumido cabe en `TURN_PAGE_MAX_BYTES` (1 MiB), siempre al menos el mas nuevo; la pagina termina siempre donde termina la ventana y puede empezar despues de donde empezaba. `offset` es la posicion (0-based) del primer turno servido: los anteriores siguen sin leerse, y un cliente que pagina hacia atras pide la ventana que termina en `offset`. `nextCursor` es la posicion justo despues del ultimo turno servido, presente cuando hay turnos despues; el presupuesto nunca la mueve (recorta el inicio de una ventana, nunca su final). `total` cuenta todos los turnos del hilo. Medido sobre una conversacion real de 46 MB (21 turnos, ~9 800 pasos): la pagina mas nueva paso de 46 MB a 1,0 MB (20 turnos; los 21 resumidos suman 1,1 MB). **`activeTurnId?`**: el turno EN VUELO ahora mismo para el thread (estado vivo de `AgentManager.#activeTurnByThread`), presente solo si hay uno. Es la fuente autoritativa de "¿hay turno corriendo AHORA?" — a diferencia del `status:'streaming'` de un turno guardado, queda ausente tras un restart del bridge (el proceso del agente CLI murio). El telefono lo usa al reconectar/resync para **re-attachear** su vista de streaming (indicador "respondiendo…" + boton Stop) a un turno que dejo de rastrear estando en background, en vez de darlo por terminado. **Semantica de recuperacion (2026-07, resumida desde 2026-10):** al re-attachear, el cliente **re-siembra SIEMPRE** su vista en vivo desde el turno en vuelo que este `turn/list` reporta — su prosa entera y sus rachas de pasos resumidas; los pasos de la racha abierta los pide con `turn/steps` si los muestra (el snapshot del bridge es superconjunto de todo lo ya notificado porque el bridge persiste cada delta/bloque ANTES de notificarlo, asi que reemplazar nunca pierde datos). El replay de catch-up del transporte es una ventana acotada en memoria (500 frames / 10 MiB) y NO alcanza para una ausencia larga: la re-siembra via `turn/list` es el unico camino que recupera lo producido con la app cerrada. Al completarse el turno, el cliente ademas **reconcilia** el mensaje contra el registro autoritativo del bridge con un `turn/read` (best-effort). **Native-session convergence:** before paging, the bridge merges durable completed turns written by another client (the agent's own terminal, another app on the same native session) into its stored history. It is skipped while neither the transcript (its file's path, size and modification time) nor the thread changed since the last merge, so an unchanged 40 MB transcript is not read again on every open; a source that is not one file (OpenCode, read through its server) is merged on every idle read. Bridge-owned rows keep their ids and richer metadata; external user/assistant pairs receive deterministic ids and are never inferred from a partial native turn. **The read also watches the thread** for the client that sent it (15 minutes after its last read, while it stays connected): the bridge checks that transcript every 2 s (OpenCode every 10 s) and announces any merge that changes the stored turns — this one included — with `stream/history/changed { threadId, rev }`, so no client polls `turn/list` to see turns written outside Uxnan (02a §5.8.8).
turn/read               -> un turno, tal como una pagina lo sirve (resumido, mismo shape que en `turn/list`). Params: { turnId }. Result: Turn
turn/steps              -> los pasos guardados en `from`..`to` (inclusive) de la respuesta de un turno, como `StepPreview` — normalmente el rango de un `WorkRunSegment`. Params: { threadId, turnId, from, to } (enteros >= 0, `to >= from`). Result: StepPage { steps: StepPreview[], next? }: a lo sumo `STEP_PAGE_MAX_BYTES` (256 KiB) de previews, siempre al menos un paso; `next` es el `from` con el que pedir el resto cuando el presupuesto corto la respuesta. Lo que en el rango no es un paso se salta; un `to` mas alla del final lee hasta el final. `from` fuera del mensaje → -32008. Sirve igual para un turno en vuelo
turn/step               -> un bloque guardado de la respuesta de un turno, entero (el comando y su salida completos, el diff con su cuerpo, la llamada con su entrada y resultado, un pensamiento `{ type:'thinking', text }` con todo su texto — no hay otro metodo para el razonamiento). Params: { threadId, turnId, index }. Result: { block }. Un indice fuera del mensaje o que apunta a una corrida de texto → -32008
turn/send               -> enviar contenido a un turno activo (texto opcional, attachments, options, approvalResponse, questionResponse, command). `command` ({ name, args? }) invoca un comando anunciado por `agent/commands` en vez de texto libre: el bridge lo resuelve al prompt que corre el agente (plantilla custom expandida, o la forma nativa `/name args`). Cuando hay `command`, `text` es opcional. **Adjuntos en la frase:** el texto (o `command.args`) lleva un `ATTACHMENT_MARKER` (U+FFFC) por adjunto, en orden — el n-esimo marcador es `attachments[n-1]` — y un mensaje solo de adjuntos es solo sus marcadores; si los marcadores no casan uno a uno con `attachments`, o un adjunto no trae bytes, responde `invalidParams` (02a §5.8.12).
turn/attachment         -> los bytes de una imagen o un archivo que un mensaje del usuario lleva (`MessageAttachment.name` es su nombre) (`Message.attachments[].id`, en el orden de los marcadores de `Message.content`). Params: { threadId, attachmentId }. Result: TurnAttachmentData { mimeType, base64Data }. El bridge guarda las imagenes con el turno (`~/.uxnan/attachments/<threadId>/`) y solo sirve un id que nombra un mensaje de ese hilo; un fork las copia y borrar el hilo las borra. Los clientes las piden al mostrarlas y las mantienen en memoria.
turn/changes            -> lo que cambio un turno: el diff entre la instantanea del repositorio que el bridge tomo antes de que corriera y la de cuando termino (`02a` §5.8.7). Params: { threadId, turnId }. Result: TurnChangesResult { diff (unificado, cortado en un archivo pasados 2 MB → truncated), files: TurnChangedFile[] (todos), root }. `-32008` si el turno no cambio archivos (o corrio en modo `plan`, que no toma instantaneas) o sus instantaneas ya no se guardan (`checkpointMaxTurnsPerFolder`, `checkpointTtlDays`)
turn/undoChanges        -> deshacer lo que cambio un turno: cada archivo vuelve a su contenido de antes del turno y uno que el turno creo se borra; nada mas se toca (ni el indice, ni HEAD, ni archivos sin seguimiento ajenos al turno, ni `.git`). Params: { threadId, turnId }. Result: TurnUndoResult { undone, conflicts, changes? }: si alguno de esos archivos cambio despues de terminar el turno no toca nada y `conflicts` los nombra. `-32009` mientras un agente trabaja en el mismo repositorio. Idempotente: deshacer otra vez responde `undone: true`. Todos los clientes lo oyen (`stream/turn/updated`, `changes.undone`)
turn/scheduleContinue   -> "continuar cuando se restablezca": el bridge envia `CONTINUE_AFTER_LIMIT_TEXT` en la conversacion un minuto despues de que se restablezca el limite de uso con el que termino el turno (`02a` §5.8.14). Params: { threadId, turnId }. Result: TurnContinueResult { usageLimit } (con `continueInMs`). El temporizador es del bridge: sobrevive a un reinicio y se descarta si la conversacion siguio (otro turno) o si vence con mas de un dia de retraso. Rechazado (`-32602`) sin limite, sin hora de reinicio conocida o a mas de 8 dias. Reemplaza cualquier otra continuacion de la conversacion
turn/cancelContinue     -> cancela la continuacion que `turn/scheduleContinue` programo. Params: { threadId, turnId }. Result: TurnContinueResult { usageLimit } (sin `continueInMs`)
view/read               -> la pagina de una vista de agente (`ViewContentBlock.viewId`, §5.8.20 de 02a). Params: { viewId } (32 hex). Result: ViewReadResult { viewId, title, html, bytes }: el HTML del agente (≤ 512 KiB, `VIEW_MAX_HTML_BYTES`) con la CSP sin red y el bootstrap de la vista ya insertados por el bridge, listo para renderizarse en un iframe con sandbox (desktop) o un WebView (telefono). Un id desconocido responde un error de recurso no encontrado. Los clientes lo piden solo cuando la vista entra en pantalla y lo guardan en memoria acotada.
turn/cancel             -> cancelar un turno: si esta EN CURSO lo aborta (status `aborted`); si esta ENCOLADO lo saca de la cola sin haber llegado nunca al adapter (status `cancelled`). El turno se conserva en el thread en ambos casos.
queue/resume            -> reanudar el drenado de la cola de un thread tras una pausa (el usuario detuvo un turno, o uno fallo). Arranca el siguiente turno encolado de inmediato. Result: QueueStateResult { queuedTurnIds, paused, pausedReason?, deliveringTurnId? }.
queue/clear             -> descartar todos los turnos encolados del thread (cada uno -> `cancelled`) y levantar la pausa. Mismo Result que `queue/resume`.
queue/sendNow           -> mandar YA un mensaje encolado. Con un turno corriendo DETIENE ese turno (con cualquier agente) y el mensaje corre en cuanto la detencion se confirma, por delante del resto (la cola no se pausa por esa detencion). Con nada corriendo (una cola en pausa) corre como el siguiente turno de inmediato, atravesando la pausa. Rechazado solo para un mensaje que ya se esta entregando (`deliveringTurnId`). Params `{ threadId, turnId }`; mismo Result que `queue/resume`.
```

**Cola de mensajes (follow-ups enviados con un turno en vuelo).** El bridge
solo puede conducir **un turno por thread** — el agente one-shot reanuda su
sesion en cada turno (`claude -p --resume`), asi que un segundo turno
concurrente pondria dos procesos CLI sobre la misma sesion, y los agentes de
proceso residente (pi, Antigravity) leen un turno a la vez de stdin, asi que la
propia CLI encolaria el segundo como el turno siguiente. Por
eso un `turn/send` que llega con un turno en vuelo (o con la cola no vacia, aun
pausada: saltarse los mensajes anteriores romperia su orden) **se encola** en
vez de arrancar. Es tambien lo que hacen las propias CLI cuando escribes
mientras trabajan.

- `TurnSendParams.queue`: `true` encola explicitamente, `false` rechaza con
  `AgentBusy` (`-32009`), **ausente encola igual** (el default seguro; protege
  a un cliente antiguo que no conoce la cola).
- `TurnSendResult`: `{ turnId, queued?, queuePosition? }` — el `turnId` es real
  en todos los casos, solo que con status `queued` hasta que corre.
- `TurnStatus` gana `queued` y `cancelled`. Los finales se distinguen a
  proposito por **que le paso al mensaje**: `aborted` es un turno que **estaba
  corriendo** y se detuvo; `cancelled` uno que **estaba encolado** y se retiro
  antes de empezar (nunca llego al agente).
- `TurnList` gana `queuedTurnIds?`, `queuePaused?`, `queuePausedReason?` y
  `queueDeliveringTurnId?` —
  estado vivo del `AgentManager`, igual que `activeTurnId`, para que el telefono
  re-attachee sus burbujas en espera al reconectar.
- **Pausa:** si el usuario detiene el turno en curso (o este falla) con algo
  encolado, el bridge **retiene** la cola en vez de disparar los follow-ups
  contra un agente que se acaba de detener o romper; espera un `queue/resume`
  (o `queue/clear`) explicito.
- **Tope:** 10 turnos encolados por thread.
- **Congelado al encolar:** modelo, effort, access mode y attachments son los
  que el usuario tenia delante al escribir, no los que esten seleccionados
  cuando el turno finalmente corra.
- **No sobrevive a un reinicio del bridge** (la cola es estado vivo, igual que
  el turno en vuelo que espera). Al arrancar, cualquier turno que quedo
  `queued` en disco se marca `cancelled` — visiblemente no enviado — en vez de
  quedar varado.
- **Deteccion de capacidad (obligatoria para el cliente).** `bridge/status`
  anuncia `features.messageQueue`. Un cliente **no debe** ofrecer encolar si el
  bridge no lo anuncia: en un bridge sin cola, un segundo `turn/send` arranca un
  turno **concurrente** y mata el que corria (OpenCode retira el run anterior;
  los CLI one-shot acaban con dos procesos sobre la misma sesion `--resume`).
  Ausente = asumir que no. Verificado en vivo contra un bridge previo a esta
  funcionalidad.
- **Entrega en pleno turno (2026-08, en la pausa desde 2026-09-29).** Todo
  follow-up enviado mientras el agente trabaja **espera en la cola**, editable
  y cancelable. Donde la CLI del agente tiene un canal de entrada mientras
  trabaja, el primero de la cola se le entrega en su **siguiente pausa** (el
  agente esta dentro de un paso, que al terminar lee el mensaje): mientras
  tanto sigue en `queuedTurnIds` marcado `deliveringTurnId` (ya no se puede
  editar ni cancelar), y cuando el agente lo toma el turno en curso termina
  ahi y el nuevo empieza y lleva el resto de la ejecucion del agente
  (`stream/turn/completed` y luego `stream/turn/started`, como una cola que
  avanzo antes). Se
  anuncia en dos niveles, y el cliente necesita los dos: `features.midTurnDelivery`
  (lo sabe hacer este bridge) y `AgentCapabilities.steering` (lo permite este
  agente). Ausente cualquiera de los dos = el follow-up espera, que es el
  comportamiento de siempre y nunca pierde el mensaje. Detalle de cuando se
  intenta, y de por que se cae de vuelta a la cola, en `02a` §5.8.13.

**Git (20):**
```
git/status              -> estado del repo (files, ahead/behind, diffTotals)
git/diff                -> diff de un path o del workspace completo
git/commit              -> hacer commit con mensaje (title + body + Co-authored-by)
git/push                -> push a remote (a branch that tracks nothing is published with -u), con progreso por fase (stream/git/progress)
git/pull                -> pull desde remote
git/checkout            -> checkout de rama (con auto-stash opcional)
git/createBranch        -> crear nueva rama
git/createWorktree      -> crear worktree (`path` OPCIONAL: sin el, lo ubica el bridge); deja el registro `uxnan-created` en el directorio git del worktree (el mismo que escribe el motor del desktop: el panel izquierdo aparta los worktrees creados fuera de Uxnan)
git/stage               -> stage de archivos o hunks especificos
git/unstage             -> unstage de archivos o hunks especificos
git/discard             -> descartar cambios de archivos o hunks especificos
git/createPr            -> crear Pull Request (smart PR; auto-push del head)
git/undoCommit          -> soft reset del ultimo commit
git/branches            -> lectura: lista de ramas (locales + remotas)
git/switchBranch        -> cambiar de rama (con auto-stash)
git/revert              -> revertir el ultimo commit (git revert, preserva historia)
git/deleteBranch        -> eliminar rama (refusa unmerged salvo force)
git/removeWorktree      -> eliminar worktree (refusa dirty salvo force)
git/worktrees          -> worktrees del repo en { cwd }: { worktrees: [{ path, branch?, isMain, isLocked? }] }. Los worktrees son HERMANOS en disco, asi que el cliente no puede deducir la jerarquia por prefijos de ruta: hay que decirsela. Un bridge anterior responde "metodo desconocido" y el movil deja la lista plana.
git/log                -> historial de commits (paginado por cursor; parents[] para la vista gráfico; refs[] = decoración HEAD/ramas/tags por commit, vía `--decorate=full`)
git/commitShow         -> detalle completo de un commit { sha }: metadata (incl. refs[]), files[] (status + oldPath en renames + additions/deletions por archivo) y diff unificado completo (capado ~400 KB → diffTruncated)
```

**Workspace (11):**
```
workspace/readFile              -> read workspace text as UTF-8/base64; .pdf is always exact base64, bounded at 20 MiB
workspace/readImage             -> read supported workspace images as base64, bounded at 10 MiB
workspace/list                  -> listar archivos del cwd
workspace/searchFiles           -> busqueda fuzzy de archivos en todo el repo (respeta .gitignore; para el "@" del composer)
workspace/resolveFileLink       -> resolve an agent-cited local path into viewer { cwd, path }, including sibling worktrees
workspace/browseDirs            -> navegar sub-carpetas bajo un root configurado (confinado; git-repo aware)
workspace/checkpoint            -> capturar checkpoint del estado actual
workspace/diffCheckpoint        -> diff de un checkpoint (unified)
workspace/applyCheckpoint       -> aplicar un checkpoint (restore verdadero: borra archivos creados despues)
workspace/applyPatch            -> aplicar lista de cambios de patch
workspace/exists                -> probe rapido: existe cwd? es git repo? (para detectar threads huerfanos)
```

**Proyectos (5)** — un registro persistente que todos los clientes reflejan (`02a` §5.8.17):
```
project/list            -> proyectos registrados (Project { id, name, cwd, agentId?, model?, source?, addedAt?, updatedAt?, rev? })
project/resolve         -> el proyecto al que pertenece una carpeta (un worktree -> su repositorio); uno no registrado vuelve sin `source`
project/add             -> registrar la carpeta { cwd, name? } (idempotente). Un telefono solo dentro de las raices de exploracion; el desktop cualquiera (`source: desktop`)
project/remove          -> quitar { projectId } del registro -> { removed }. Las conversaciones NO se tocan
project/rename          -> { projectId, name } (vacio restaura el nombre de la carpeta)
```

**Sincronizacion, ajustes y dispositivos compartidos (5)** (`02a` §5.8.17):
```
sync/changes            -> { since?, storeId? } -> SyncChanges { storeId, rev, reset, settings, projects, removedProjectIds, threads, removedThreadIds, clients, devices }. `devices`: todos los telefonos emparejados, siempre completos. Lo posterior a la revision `since`, o una instantanea completa (`reset: true`) cuando `storeId` difiere o `since` es anterior al horizonte de lapidas. El cliente la llama al (re)conectar, al reanudar y ante un salto de `rev`
settings/get            -> BridgeSettings { home, name, relay, hosts, agentSharing, keepAwakeWhileWorking, shareLifetimeDays, accessMode }. `accessMode`: el modo de acceso en que empieza el trabajo nuevo de un agente en toda superficie — conversacion nueva (resuelto para su agente), agente lanzado en una terminal del desktop (la bandera propia de su CLI), worker de un coordinador —; `approveForMe` por defecto (02a §5.8.17). `agentSharing`: si los agentes pueden publicar enlaces compartidos (`share_publish`, 02a §5.10.4); apagado por defecto. `keepAwakeWhileWorking`: si el equipo se mantiene despierto mientras trabajan los agentes (turnos del bridge y agentes en las terminales del desktop, 02a §5.8.1); encendido por defecto. `shareLifetimeDays`: `1 | 7 | 30 | null` (hasta revocarlo), cuanto vive un enlace nuevo si quien lo publica no lo dice (02a §5.10.4); 30 por defecto. `hosts`: `host:port` donde escucha el bridge ahora (LAN + Tailscale), de solo lectura, se actualiza al cambiar de red (02a §5.8.17). `relay`: `RelayEndpoint { url, routingId, enabled }` o `null` — de solo lectura aqui: cambia por `relay/*`, nunca por `settings/set` (02a §5.8.17, §5.10)
settings/set            -> { home?, name?, agentSharing?, keepAwakeWhileWorking?, shareLifetimeDays?, accessMode?, ageMs? } -> BridgeSettings. `shareLifetimeDays` fuera de `1 | 7 | 30 | null` → `-32602`; `accessMode` fuera de `requestApproval | approveForMe | fullAccess | plan` → `-32602`. `home`: carpeta absoluta existente de donde parte la exploracion (por defecto, la carpeta personal). `name`: como llaman todos los clientes a este PC (por defecto, el nombre de la maquina; vacio lo restaura; 80 caracteres). `ageMs`: un cambio hecho sin conexion; cada ajuste se aplica solo si nadie lo decidio despues
device/describe         -> DeviceDescribeParams { name, nameAgeMs?, model?, platform?, osVersion?, appVersion? } -> DeviceDescription { device, nameAgeMs? }. Solo un telefono, sobre si mismo, al conectarse: su nombre por defecto (el modelo) aplica mientras nadie lo haya nombrado; uno elegido por su dueño (`nameAgeMs`) gana si es la decision mas reciente. La respuesta trae el nombre vigente y hace cuanto se decidio, para que el telefono adopte uno puesto en otro cliente
device/rename           -> { deviceId, name, ageMs? } -> TrustedDevice. Cualquier cliente nombra un telefono; vacio vuelve al nombre del telefono. Gana la decision mas reciente
```

**Agentes (7):**
```
agent/list              -> agentes registrados (IAgentAdapter.agentId, displayName, capabilities, available, update?: AgentUpdate)
agent/update            -> actualiza el CLI de un agente (`02a` §5.8.17). Params { agentId }. Result { update: AgentUpdate { installedVersion, latestVersion?, available, canApply, command?, phase: idle|updating|failed, failure? } }; el desenlace llega por stream/agents/updated. AgentBusy si ese agente trabaja; BridgeError { command? } si solo su gestor de paquetes puede
agent/checkForUpdates   -> busca ahora versiones mas nuevas de los CLIs. Result: el de agent/list
agent/models            -> modelos disponibles del agente activo (AgentModel[] estructurado: id, displayName, description?, version?, isDefault?, options?, contextWindow?, isLatestAlias?, isLegacy?)
agent/commands          -> comandos especiales ("slash") del agente (AgentCommand[]: name, description?, argumentHint?, source: 'acp'|'builtin'|'custom'|'skill', headlessSupported?). Params { agentId, cwd? } (cwd: la carpeta del hilo). El bridge se los **pregunta al agente** en esa carpeta, por la superficie que maneja: Claude (`initialize` por stream-json), Codex (`skills/list` del app-server + `compact` nativo + prompts de `~/.codex/prompts`), OpenCode (su servidor, v1 y v2), pi (`get_commands`), Antigravity (sus skills, `agy -p /skills`), Grok (ACP `available_commands_update`; para una carpeta sin sesión, una sesión corta sin prompt), Zero (sus propias skills, `zero skills list --json`, solo las que su herramienta de skills puede cargar). Invocacion via `turn/send` `command`, nativa salvo los prompts de Codex y las skills de Zero (el bridge los expande a un prompt). Para cualquier agente `deprecated`, devuelve `[]`. Detalle: `bridge/docs/agents.md` → *Agent commands*.
agent/doctor            -> { agents: AgentDiagnosis[] } — por agente: `available`, el comando que se ejecuta y cada ubicacion revisada (tabla compartida `shared/agent-locations.json` + PATH del shell de login)
agent/usageStats        -> limites del plan por proveedor (ProviderUsage[]: ventanas de cuota %, plan/cuenta, saldo, reinicios canjeables). El bridge es el unico lector y todo cliente le pregunta; cada proveedor (Claude Code, Codex, Copilot via `gh`, Grok, Antigravity, OpenCode) se pregunta a su propio CLI, sin leer credenciales. Solo los proveedores solicitados; un id desconocido se omite (02a §5.8.10).
usage/redeemReset       -> canjear un reinicio de limite (Codex; los de Claude Code se usan en el CLI con /limit-reset y aqui se rechazan con esa indicacion). Params: { provider, idempotencyKey, creditId? }. Result: ProviderUsage actualizado.
usage/summary           -> gasto por dia local de la PC, agente y modelo, de las transcripciones de cada CLI. Params: { days: 1..366 }. Result: UsageSummary { days: UsageDay[{ day, buckets: UsageBucket[] }], agents: UsageAgentSource[] }; cada bucket con tokens (input/cachedInput/cacheWrite/output/reasoning), costUsd, estimatedCostUsd, unpricedTokens, responses (02a §5.8.10).
```

**Sesiones de agente (6):** (`02a` §5.8.19)
```
agent/sessions           -> las sesiones de cada agente en una carpeta. Params { cwd, agentId? }. Result { sessions: AgentSessionSummary[{ agentId, sessionId, cwd, title?, titlePending?, updatedAgoMs, threadId?, hold? }], unlisted: AgentId[] }. Cada CLI se lista por su propia superficie; solo sesiones de una persona (o que una conversacion continua), nunca los encargos de un solo uso de Uxnan. La mas reciente primero. Una sesion sin titulo (su CLI no lo guarda) la nombra el bridge en segundo plano: sale con `titlePending: true` y el cliente vuelve a preguntar hasta que llega `title`
agent/holds          -> { holds: AgentSessionHold[] } — las sesiones que una terminal del desktop tiene abiertas ahora (para converger tras perder avisos)
agent/hold           -> (solo canal local) una terminal del desktop tiene abierta la sesion. Params { agentId, sessionId, cwd?, busy? }; idempotente, la ultima llamada gana. Result AgentSessionHold { holder: { kind: terminal, name }, heldAgoMs, busy, threadId? }. Mientras dure, `turn/send` sobre esa sesion → -32010
agent/release        -> (solo canal local) la terminal solto la sesion. Params { agentId, sessionId }
agent/requestHandoff -> pedir una sesion retenida. Params { agentId, sessionId }. Result { outcome: released | busy | declined | unreachable | notHeld }; pregunta solo al desktop que la retiene (20 s)
agent/handoffAnswer  -> (solo canal local) la respuesta del desktop. Params { requestId, outcome: released | busy | declined }
```

**Metricas de perfil (3):**
```
metrics/get             -> `MetricsSnapshot` for the responding PC, derived from the bridge's durable global ledger: conversations, distinct agents/models, messages, Git actions, sessions, connected-time totals, relay/direct split, per-agent totals, member-since and daily activity. The development `echo` agent is never counted, and tokens/cost are `usage/summary`'s, not the ledger's. Thread deletion does not subtract historical rows. The phone renders one snapshot per PC and sums PCs. `void` -> `MetricsSnapshot`.
metrics/export          -> the bridge seals its **complete ledger** (conversation/turn/message + session + Git rows) into an opaque tamper-proof file only that same bridge can verify/decrypt (AES-256-GCM under an OS-keychain secret). An optional passphrase adds scrypt confidentiality. Params `{ passphrase? }` -> `{ blob, filename, passphraseProtected }`.
metrics/import          -> imports a prior export. The bridge rejects foreign/edited files, decrypts and validates them, then inserts or advances ledger rows **by id** (idempotent; version-1 partial backups remain accepted). `imported` is the number of inserted/advanced rows. Params `{ blob, passphrase? }` -> `{ imported, snapshot }`.
```
> **Alcance:** el uso/creditos de proveedores queda **fuera** de metrics/* — se
> leen en vivo via `agent/usageStats` y nunca se persisten. El sellado es
> **same-PC only** por diseno: la infalsificabilidad exige un secreto que el
> usuario no posee (llavero del bridge), asi que otra PC no puede verificarlo.

**Auth (3):**
```
auth/status             -> estado de auth **sanitizado** del agente (no expone tokens; login por existencia de auth file)
auth/login              -> stub (login interactivo se hace en el CLI del agente en la PC, no desde el movil)
auth/logout             -> stub (idem; logout en el CLI)
```

**Notificaciones push (3):**
```
notifications/register          -> registrar token FCM + pushKey (X25519, hex) + preferencias; { registered, reason? }
notifications/update            -> actualizar preferencias de notificacion (Replies/Errors)
notifications/unregister        -> desregistrar el telefono
```

**Control del bridge (9):**
```
bridge/status                    -> snapshot de estado del bridge (incluye relayConnected,
                                    version y `update: BridgeUpdate` — su propia actualizacion,
                                    02a §5.8.18 (ausente = bridge anterior a actualizarse solo);
                                    activeTurns = hilos con un turno en curso, para que un cliente
                                    espere un momento tranquilo antes de reiniciar el bridge;
                                    host { launchedBy: service|desktop|cli, machineName,
                                    install?: bundled|npm|source — 02a §5.8.18 } y
                                    clients[] = quien esta conectado; features.sync)
bridge/generatePairingQr         -> regenera y devuelve el PairingPayload vigente
bridge/pairingCode               -> PairingCode { code, expiresInMs }  el codigo de pairing manual
                                    vigente, con la ventana de pairing abierta (lo que imprime
                                    `uxnan-bridge code`). Solo por el canal de control local: a un
                                    telefono se le rechaza con AuthenticationRequired
bridge/connectedPhones           -> lista de telefonos conectados (cada uno con `route`: lan | tailscale | relay)
bridge/disconnectPhone           -> desconectar un telefono: cierra su conexion viva por cualquier ruta (sigue confiado; se pone al dia al volver)
bridge/trustedDevices            -> lista de dispositivos de confianza
bridge/removeTrustedDevice       -> revocar confianza + drop session + drop push registration
bridge/update                    -> BridgeUpdate  el bridge instala la version publicada y se reinicia
bridge/checkForUpdate            -> BridgeUpdate  el bridge consulta npm ahora mismo, sin esperar el chequeo horario ("Comprobar de nuevo")
                                    en ella (02a §5.8.18): responde con el estado en que entra
                                    (`updating`), luego se detiene. Rechaza con -32009 (AgentBusy,
                                    data.reason 'busy') si hay un turno en curso en cualquier cliente, y
                                    con -32000 (data.reason 'unsupported') si no corre como servicio del
                                    usuario desde una instalacion global de npm
```

**Relay propio del usuario (7)** (`02a` §5.10) — abiertos a todos los clientes
(telefono, desktop, CLI); cada uno responde con el `RelayStatus` tras la accion.
El token de Cloudflare viaja solo en la peticion (dentro del canal E2EE o del
canal local) y nunca vuelve en una respuesta, notificacion ni error:
```
relay/status   -> RelayStatus { endpoint: RelayEndpoint | null, provider?: 'cloudflare'|'custom',
                                state: 'off'|'connecting'|'connected'|'error', lastError?,
                                bundledVersion, deployedVersion?, tokenRemembered,
                                connectedPhones, hostKey }
relay/setup    { provider: 'cloudflare', accountId, apiToken, remember? } -> RelayStatus
               el bridge despliega el Worker en la cuenta del usuario y conecta
relay/use      { url } -> RelayStatus   un relay desplegado a mano (mismo Worker); wss:// (ws:// solo localhost)
relay/set      { enabled, ageMs? } -> RelayStatus   encender/apagar; gana la decision mas reciente
relay/update   { apiToken?, remember? } -> RelayStatus   despliega la version que trae el bridge
relay/rotate   -> RelayStatus   routingId nuevo; el viejo deja de servir
relay/remove   { deleteWorker?, apiToken?, remember? } -> RelayStatus   deja de usarlo; deleteWorker
               quita la clave de este PC del Worker y lo borra si no queda ninguno
relay/admitHost { hostKey, apiToken?, remember? } -> RelayStatus   solo canal local; agrega la
               clave de otra maquina del usuario (el bridge de un host remoto) al Worker
```

**Enlaces compartidos (4)** (`02a` §5.10.4) — abiertos a todos los clientes; el
bridge sella el artefacto (AES-256-GCM, clave HKDF por enlace desde un secreto
del llavero) y sube solo el texto cifrado al Worker del relay del usuario.
Listar y revocar nunca dependen de `agentSharing`. Un fallo del Worker es
-32000 con el texto para la persona; sin relay (o con un Worker anterior) es
-32000 con `data.availability` (`no-relay` | `update-needed`):
```
share/create { source: { viewId } | { path, cwd }, title?, expiresInMs? } -> ShareRecord
             una vista del bridge, o un .html/.htm/.md/.markdown dentro de cwd (<= 10 MiB);
             expiresInMs: una edad, 1 s .. 365 dias; null = hasta revocarlo;
             ausente = BridgeSettings.shareLifetimeDays (30 dias por defecto)
share/list   -> ShareListResult { shares: ShareRecord[], availability: 'ready'|'no-relay'|'update-needed',
                                  agentSharing }
share/update { shareId, title?, expiresInMs?: number | null } -> ShareRecord
             vuelve a publicar el contenido actual de la fuente con el mismo enlace (revision + 1);
             null = sin vencimiento; ausente = conserva el vencimiento
share/revoke { shareId } -> { shareId, deleted }   deleted=false si el Worker ya no lo tenia

ShareRecord { shareId, title, source: { kind:'view', viewId } | { kind:'file', path, cwd },
              kind: 'view'|'html'|'markdown', url?, createdAgoMs, updatedAgoMs, expiresInMs?,
              revision, bytes, publishedBy: 'person'|'agent' }
```

**Herramientas del desktop para agentes del bridge (2)** — solo por el canal de
control local (`02a` §5.8.15); un telefono recibe `-32001`:
```
desktop/attach   { mcpUrl, token } -> { attached }  el MCP del desktop (loopback /mcp) + su token
                                                     para agentes del bridge; lo usan los turnos
                                                     siguientes, se olvida al desconectarse
desktop/detach                     -> { attached }  quitar las herramientas
```

**Metodos eliminados del draft v0.1.0 (no se llegaron a implementar):**
- `initialize` / `initialized` (handshake estilo MCP): el handshake E2EE
  cubre ese rol; el bridge no implementa un canal de inicializacion
  separado.
- `bridge/version`: el endpoint HTTP del bridge y el JSON-RPC
  `bridge/status` exponen la misma informacion.
- `getAuthStatus`: renombrado a `auth/status { agentId }` (per-agente).
- `workspace/file/read` -> `workspace/readFile`.
- `workspace/image/read` -> `workspace/readImage`.
- `workspace/checkpoint/capture` -> `workspace/checkpoint`.
- `workspace/checkpoint/preview` -> eliminado (unificado en
  `diffCheckpoint`).
- `workspace/checkpoint/diff` -> `workspace/diffCheckpoint`.
- `workspace/checkpoint/apply` -> `workspace/applyCheckpoint`.
- `workspace/patch/apply` -> `workspace/applyPatch`.
- `account/read` -> `auth/status`.
- `account/login/start` -> `auth/login` (stub; el login real es en el CLI).
- `account/login/cancel` -> eliminado.
- `account/logout` -> `auth/logout` (stub).
- `project/add` / `project/remove`: el descubrimiento de proyectos
  es **plug-and-play** via `workspace/browseDirs` + `project/resolve`;
  ya no se pre-configuran proyectos. `workspaceRoots` / `browseRoots`
  son la unica configuracion de proyecto (ver
  `bridge/docs/configuration.md`).
- `git/branch/create` -> `git/createBranch`.
- `git/worktree/create` -> `git/createWorktree`.
- `git/worktree/managed/create` -> eliminado: no hace falta un metodo aparte,
  porque **`GitWorktreeParams.path` es opcional**. Sin `path` (con `managed`),
  el bridge ubica el worktree el mismo, con la misma disposicion que el
  desktop: por defecto `<home>/uxnan/worktrees/<repo>/<rama>`, configurable a
  la hermana `<repo>--<rama>` o a una raiz propia (`worktrees` en
  `daemon-config`). El cliente lo descubre con
  `BridgeFeatures.managedWorktrees` en `bridge/status`; si no esta, el bridge
  sigue **exigiendo** `path` y el cliente debe derivarlo el mismo.

  Esto cierra una divergencia real: la ruta se derivaba en cada cliente y las
  derivaciones ya no coincidian — para el mismo repositorio y la misma rama,
  el desktop producia `<repo>--<rama>` y el movil `<repo>-<rama>`, con reglas
  de saneado distintas. La disposicion vive ahora una vez por runtime
  (`bridge/src/git/worktree-location.ts` y
  `uxnandesktop/src-tauri/src/worktreeloc.rs`), gobernada por la misma tabla de
  casos en ambos lados; el detalle de las reglas esta en
  `uxnandesktop/architecture/02c-git-worktrees.md` §2.1.1.
- `git/stacked/publish` -> reemplazado por `git/commit` + `git/push` +
  `git/createPr` con auto-push condicional; el flujo "stacked" ya no
  es un metodo dedicado.
- `thread/turns/list` -> `turn/list`.
- `thread/turn/start` -> unificado en `turn/send` (el adapter crea el
  primer turno si no existe; el contrato es uniforme).
- `desktop/refresh` / `desktop/open` / `desktop/focus`: el bridge no
  expone endpoints de control de la app de escritorio; el desktop
  consume el bridge, no al reves (`desktop/attach` no controla la app: le da
  al bridge el MCP del desktop para sus agentes). Ver
  `../../uxnandesktop/architecture/02e-bridge-integration.md` para el
  sentido de la integracion.

### 1.3 Errores JSON-RPC estandar

> **Lista canonica:** `../../shared/src/jsonrpc/errors.ts` (`JsonRpcErrorCode`
> + `RpcError`). El bridge mapea sus errores de aplicacion a estos codigos
> en `RpcError`; el telefono los decodifica con la misma clase y los traduce
> a un mensaje local. Los codigos Uxnan-especificos ocupan el rango
> `-32000` a `-32099`.

| Codigo | Significado | Cuando se emite |
|---|---|---|
| `-32700` | Parse error | JSON malformado en el envelope |
| `-32600` | Invalid request | Envelope no es un JSON-RPC 2.0 valido |
| `-32601` | Method not found | `method` no esta en `METHOD_NAMES` |
| `-32602` | Invalid params | Parametros no cumplen el schema (Ajv) o tipos incorrectos |
| `-32603` | Internal error | Cualquier excepcion no contemplada abajo |
| `-32000` | Bridge error generico | Fallo del bridge no clasificable |
| `-32001` | Authentication required | Handshake E2EE no completado o `TrustedDevice` revocado |
| `-32002` | Agent not running | El adaptador no esta disponible (CLI no instalado o logged out) |
| `-32003` | Git operation failed | `git` exit != 0, worktree dirty, etc. |
| `-32004` | Workspace access denied | Path-traversal (`..` o absolute) o sensitive file |
| `-32005` | Bridge version incompatible | `protocolVersion` o `PairingPayload.v` no soportado |
| `-32006` | Session expired | Handshake `expiresAt` vencido, o sesion rotada |
| `-32007` | Confirmation required | (Reservado; el flujo de approval usa `approval` content block, no este codigo) |
| `-32008` | Resource not found | `threadId` / `turnId` / `checkpointId` desconocido |
| `-32009` | Agent busy | Ya hay un turno en vuelo en el thread y el llamante pidio NO encolar (`turn/send` con `queue:false`), o la cola del thread esta llena (10). Solo se emite ante un opt-out explicito: el default es encolar. Tambien lo devuelve `bridge/update` (data.reason `busy`) mientras algun cliente tiene un turno en curso: el bridge nunca se reinicia bajo uno |
| `-32010` | Session held | La sesion del agente de la conversacion esta abierta en una terminal del desktop (`agent/hold`); `data` lleva la `AgentSessionHold`. El cliente muestra quien la tiene y puede pedirla (`agent/requestHandoff`) |
| `-32011` | Response too large | La respuesta serializada supera lo que cabe en un frame del canal mas chico (`LOCAL_CONTROL_MAX_FRAME_BYTES`, 32 MiB, menos 1 KiB para el frame que la envuelve). El dispatcher del bridge (`HandlerRouter.dispatch`, por donde responden canal local, LAN y relay) la sustituye por este error: un frame mayor lo descarta el par y eso cierra la conexion. `data` lleva `{ bytes, limit }`. La conexion sigue viva |
| `missing_transport` (en `PairingPayload`) | - | El payload no tiene ni `relay` ni `hosts` (validacion pairing) |

---

### 1.4 Notificaciones de streaming (bridge -> phone)

> **Lista canonica:** `../../shared/src/jsonrpc/notifications.ts`
> (`StreamNotification`, 27 entradas). Son JSON-RPC notifications (sin `id`,
> unidireccionales). El telefono las decodifica via
> `IncomingMessageProcessor` y las proyecta en la timeline via un reducer
> sobre `TurnTimelineSnapshot`. Los parametros exactos viven en `shared/`.

```
stream/turn/started         -> TurnStartedParams  { threadId, turnId }
stream/message/delta        -> MessageDeltaParams { threadId, turnId, messageId, delta }
stream/thinking/delta       -> ThinkingDeltaParams { threadId, turnId, messageId, delta }   (NUEVO 2026-06)
stream/content/block        -> ContentBlockParams { threadId, turnId, messageId, content, index, beforeText? }  (NUEVO 2026-06; beforeText 2026-07; index + vista previa 2026-10)
stream/turn/completed       -> TurnCompletedParams { threadId, turnId, messageId, text, usage?, continuedIn? }  (usage es TurnUsage; continuedIn: el turno donde siguio la ejecucion)
stream/turn/error           -> TurnErrorParams     { threadId, turnId, error: { code, message }, usageLimit? }  (usageLimit 2026-12: el turno termino por el limite de uso del agente)
stream/turn/aborted         -> TurnAbortedParams   { threadId, turnId }
stream/turn/cancelled       -> TurnCancelledParams { threadId, turnId }                     (NUEVO 2026-07)
stream/turn/updated         -> TurnUpdatedParams   { threadId, turnId, changes?, usageLimit? }  (NUEVO 2026-12; estado completo de lo que el bridge midio de un turno terminado: sus cambios medidos o deshechos, su continuacion programada, cancelada o enviada — 02a §5.8.7, §5.8.14)
stream/queue/updated        -> QueueUpdatedParams  { threadId, queuedTurnIds, paused, pausedReason?, deliveringTurnId? }  (NUEVO 2026-07; deliveringTurnId 2026-09-29)
stream/model/resolved       -> ModelResolvedParams { threadId, turnId, model }              (NUEVO 2026-06)
stream/thread/updated       -> ThreadUpdatedParams { thread }                               (NUEVO 2026-09; reemplaza stream/thread/renamed)
stream/thread/deleted       -> ThreadDeletedParams { threadId, rev? }                       (NUEVO 2026-09)
stream/history/changed      -> HistoryChangedParams { threadId, rev }                       (NUEVO 2026-10; el historial guardado del hilo cambio fuera de un turno vivo — el bridge fusiono la transcripcion del propio agente; quien muestra la conversacion relee su pagina mas nueva — 02a §5.8.8)
stream/turn/created         -> TurnCreatedParams   { threadId, turn, clientTurnId? }        (NUEVO 2026-09)
stream/approval/resolved    -> ApprovalResolvedParams { threadId, approvalId, decision, withdrawn? }  (NUEVO 2026-09; withdrawn reemplaza timedOut 2026-10-31)
stream/question/resolved    -> QuestionResolvedParams { threadId, questionId, skipped, answers, withdrawn? }  (NUEVO 2026-09; withdrawn reemplaza timedOut 2026-10-31)
stream/project/updated      -> ProjectUpdatedParams { project }                             (NUEVO 2026-09, §5.8.17)
stream/project/removed      -> ProjectRemovedParams { projectId, rev }                      (NUEVO 2026-09)
stream/settings/updated     -> SettingsUpdatedParams { settings, rev }                      (NUEVO 2026-09)
stream/presence/updated     -> PresenceUpdatedParams { clients }                            (NUEVO 2026-09; en vivo, sin rev; un telefono lleva `route`)
stream/devices/updated      -> DevicesUpdatedParams { devices }                             (NUEVO 2026-09; lista completa al emparejar, describir, renombrar o quitar un telefono)
stream/agents/updated       -> AgentsUpdatedParams  { agents }                              (NUEVO 2026-09; un agente se instalo o desaparecio)
stream/bridge/updated       -> BridgeUpdatedParams  { update: BridgeUpdate }                (NUEVO 2026-09; la actualizacion del propio bridge: se publico una version, empezo o fallo — 02a §5.8.18)
stream/relay/updated        -> RelayUpdatedNotification { status: RelayStatus }             (NUEVO 2026-10; el relay se configuro, conecto, cayo o quito — el estado completo, como lo responderia relay/status — 02a §5.10)
stream/share/changed        -> ShareChangedParams = ShareListResult                         (NUEVO 2026-12; se publico, republico, revoco o vencio un enlace, o cambio si se puede publicar — la lista completa, despues de escribirla en disco — 02a §5.10.4)
stream/agent/held    -> AgentSessionHeldParams { agentId, sessionId, hold? }        (NUEVO 2026-09; una terminal tomo, actualizo o solto una sesion; `hold` ausente = libre — 02a §5.8.19)
stream/agent/handoffRequested -> AgentSessionHandoffRequestedParams { agentId, sessionId, requestId, from } (NUEVO 2026-09; solo al desktop que retiene la sesion; responde con agent/handoffAnswer)
```

**Revisiones (2026-09, `02a` §5.8.17).** `stream/thread/updated` (via
`thread.rev`), `stream/thread/deleted`, `stream/project/*` y
`stream/settings/updated` llevan la revision global del cambio. Un cliente que
recibe una que no es la siguiente a la ultima aplicada perdio algo: llama
`sync/changes { since }`. `Turn.seq` (1..n por hilo) es el orden canonico de la
conversacion; los clientes no ordenan por llegada.

**Varios clientes a la vez (2026-09, `02a` §5.8.16).** Cada notificacion se
difunde a **todos** los clientes conectados — cada telefono emparejado y el
desktop por el canal de control local (`02a` §5.8.15) — asi que cualquiera
puede conducir un hilo y todos convergen al mismo estado. Las cinco
notificaciones de 2026-09 cierran lo que faltaba para eso:

- `stream/thread/updated` lleva el `Thread` **completo** (upsert idempotente) y
  lo emiten `thread/start`, `thread/fork`, `thread/rename`, `thread/setModel`,
  `thread/setAccessMode`, `thread/archive`, `thread/unarchive`,
  `thread/close`, `thread/reopen`, un mensaje que reabre una conversacion
  cerrada y el titulo generado. Un hilo que otro cliente acaba de crear aparece en la lista sin
  recargar. **Reemplaza a `stream/thread/renamed`**, que solo cubria el titulo.
- `stream/thread/deleted` retira el hilo en los demas clientes.
- `stream/turn/created` anuncia un turno de usuario ya guardado (arrancado o
  encolado) **con el mensaje del usuario**, antes de que empiece la respuesta:
  sin esto, un prompt escrito en otro cliente solo se descubria despues de su
  respuesta. `clientTurnId` hace eco de `TurnSendParams.clientTurnId` (el id
  que el emisor dio al mensaje, opaco, ≤ 128 caracteres) para que el emisor
  reconozca su propio mensaje — puede llegar **antes** que la respuesta de
  `turn/send`. El bridge lo guarda con el turno (nunca lo sirve) y es la clave
  de idempotencia de `turn/send`: un reintento con el mismo id en el mismo
  thread responde con el turno ya creado, sin volver a correr el prompt
  (02a §5.8.13). El `turn` viaja resumido, como en
  una pagina (§1.5 *Historial acotado*).
- `stream/approval/resolved` y `stream/question/resolved` retiran la tarjeta en
  todos los clientes cuando alguno responde, o cuando se retira sin respuesta
  de nadie (`withdrawn`: el agente la resolvio solo o termino su ejecucion).
  Nunca vencen por tiempo. `answers` viaja para que un cliente que no
  respondio muestre lo elegido, y el mismo desenlace queda escrito en la card
  guardada (`outcome`) para quien se perdio la notificacion.

**Nombre de la conversacion (2026-08).** Ningun CLI de agente nos da un titulo:
todos dejan esa tarea a su propio cliente (un hilo creado por uxnan vuelve de
`codex thread/list` con `name: null`, una sesion nueva de OpenCode se queda en
`"New session - <fecha>"`, y el `name` de Claude se deriva de la carpeta, no del
contenido). uxnan es el cliente, asi que uxnan los nombra, en dos etapas:

- el mensaje inicial titula al instante (provisional), y
- al terminar el primer turno el agente escribe el bueno — en una llamada
  **aparte, sin session id**, de modo que no entra en el historial del hilo, y
  con el modelo **mas barato** del agente, nunca el de la conversacion.

`Thread.titleSource` (`prompt` | `agent` | `user`) es lo que ordena el conflicto:
un titulo generado sustituye a uno provisional y **nunca** a uno que eligio el
usuario. `stream/thread/updated` hace converger a todos los clientes sin recarga.
`ThreadRenameParams.source` existe por el mismo motivo: ausente significa "lo
renombro el usuario", asi que un cliente que autogenera su titulo provisional
**debe** mandar `'prompt'` o su marcador de posicion quedaria registrado como
decision del usuario.

**Notas sobre la cola de mensajes (2026-07):**
- `stream/turn/cancelled`: un turno **encolado** se retiro antes de correr. No
  hay salida parcial que finalizar (a diferencia de `stream/turn/aborted`): solo
  cambia la burbuja del usuario, que se conserva marcada como cancelada.
- Entrega en pleno turno (2026-08, rehecha 2026-09, en la pausa desde
  2026-09-29): un turno encolado que el agente toma en su siguiente pausa se
  anuncia primero en `stream/queue/updated` con `deliveringTurnId` (sigue en la
  cola, ya sin acciones), y luego sin notificacion propia: El turno en curso
  termina (`stream/turn/completed`, con lo dicho hasta ese momento y
  `continuedIn` = el nuevo; `Turn.continuedIn` lo guarda para cualquier relectura) y el nuevo
  empieza (`stream/turn/started`) y lleva el resto de la ejecucion, asi que la
  respuesta aparece debajo del mensaje que contesta. `turn/send` responde
  `{ turnId, queued: true, queuePosition }` como cualquier mensaje encolado. Solo ocurre en agentes que anuncian
  `AgentCapabilities.steering` y en un bridge con `features.midTurnDelivery`;
  en el resto, un follow-up sigue esperando al final del turno. Detalle: `02a`
  §5.8.13. (`stream/turn/delivered`, el status `delivered` y
  `Turn.deliveredIntoTurnId` se retiraron: dejaban la respuesta por encima del
  mensaje.)
- `stream/queue/updated`: lleva el **estado completo** de la cola, no un delta,
  de modo que un cliente que se perdio una (en background, a mitad de
  reconexion) converge con la siguiente en vez de derivar. Un cliente que ve un
  id que no conoce (encolado desde otro dispositivo) resincroniza el thread
  igual que hace con cualquier turno desconocido.

**Notas sobre los nuevos streams (2026-06):**
- `stream/thinking/delta`: un trozo del razonamiento del agente. No lleva
  indice: todo receptor lo coloca con la MISMA regla con la que el bridge lo
  guarda (2026-10, `appendThinkingSegment` en `shared/src/models/history.ts`)
  — el trozo amplia el ultimo segmento del mensaje del asistente si es un
  pensamiento (`{ type:'thinking', text }`), y si no abre uno nuevo AL FINAL
  de `segments`; nunca se inserta antes de una corrida de texto abierta (a
  diferencia de un bloque `beforeText`: el razonamiento propio del agente es
  secuencial con su prosa). Un delta de texto posterior abre una corrida nueva;
  un bloque posterior cae despues, en el `index` que trae su
  `stream/content/block`, que ya cuenta el pensamiento. El bridge lo notifica
  en orden de llegada con el texto y los bloques de alrededor (desde el
  prefijo sincrono del manejador, como un bloque), asi que aplicar la regla
  reconstruye los `segments` guardados. Un pensamiento no tiene estado: nunca
  falla, y esta "en curso" solo mientras es el ULTIMO segmento de un turno
  vivo — lo deriva cada cliente; nada en el cable lo marca. Los clientes lo
  muestran como un paso dentro del grupo de trabajo, en su sitio.
- `stream/content/block`: el `content` es un `MessageContent` polimorfico
  serializado (`command_execution` para Bash, `diff` para Edit/Write, un
  bloque `tool` clasificado (`kind` + `target`) para el resto, `subagent`
  para un subagente y `compaction` para un límite de
  contexto realmente reportado por el agente). **Un paso (`command_execution`,
  `diff`, `tool`) llega como su `StepPreview`** — acotado igual que en una
  pagina (§1.5 *Historial acotado*) — y cualquier otro bloque tal como se
  guardo. Un pensamiento nunca llega por aqui: llega por
  `stream/thinking/delta`. `index` (2026-10) es su posicion en los `segments` guardados del
  mensaje: la direccion que toman `turn/steps` y `turn/step` y el
  `from`/`to` que reporta un `work`. El bridge la calcula de forma sincrona
  antes de escribir (`ThreadStore.blockIndex`), con las mismas reglas de
  colocacion que la escritura, y no anuncia un bloque que el almacen no
  aceptara (salida tardia tras el fin del turno). Asi los
  comandos/herramientas/diffs del agente se renderizan en vivo y sobreviven a
  un `turn/list` re-sync.
  - `blockId?` on the content (2026-09, additive): the step a block stands for.
    A later block of the **same turn** with the same `blockId` replaces it in
    place — in the bridge's store and in every client's live view — so a step
    shows as it starts (`status: 'running'`, `state.status: 'running'` for a
    subagent) and settles into its result where it stood. When a turn ends the
    bridge settles any step left running (as finished on a completed turn, as
    failed on one that failed or was stopped), and a client treats a running
    step of a turn that is no longer live as settled (`LiveBlock`,
    `shared/src/models/tool.ts`).
  - `beforeText?` (2026-07, aditivo): `true` cuando el bloque proviene de una
    actividad **paralela/en background** (p.ej. la herramienta de un subagente
    Task de Claude Code) que llego mientras el texto principal del asistente
    seguia streameando. El cliente debe insertarlo ANTES de la corrida de
    texto abierta, no despues — anexarlo cortaria la corrida y la frase se
    renderizaria partida a media palabra por una tarjeta de actividad. El
    bridge aplica la misma colocacion al persistir `Message.segments`
    (`thread-store.appendBlock`), de modo que la vista en vivo y el re-sync
    rinden el intercalado identico. Ausente/false = caso secuencial (el
    bloque cae en una frontera real de texto y se anexa en orden de llegada).
  - `assistant_response_boundary` (2026-08, additive): zero-text metadata marking
    the end of one native assistant message inside a turn. Codex supplies
    `commentary` / `final_answer`; Claude and pi supply `unknown` boundaries.
    Clients preserve it in ordered segments, exclude it from copy/previews, and
    may collapse earlier completed responses without discarding their content.
- `Message.segments`: el intercalado ordenado (corridas de texto como
  `{type:'text',text}`, pensamientos como `{type:'thinking',text}` + bloques,
  en el orden de produccion del agente),
  **siempre presente en un mensaje del asistente** (vacio mientras no dijo
  nada) y nunca en otro. Es el UNICO lugar donde vive un paso: `Message.blocks`
  desaparecio del contrato y del cable (2026-10), y el almacen lo guarda una
  sola vez. Las corridas de texto concatenan a `content`. Tal como se GUARDA,
  cada paso es una entrada y su indice es como se lo direcciona; tal como lo
  SIRVE una pagina, cada racha de pasos es un `work` (§1.5). Producido por
  `thread-store.ts` (turnos del bridge) y `session-history.ts` (turnos leidos
  del registro propio del agente, en la misma forma: el razonamiento queda en
  su orden real — bloques `thinking` de Claude Code y pi, items `reasoning` de
  Codex, partes `reasoning` de OpenCode, `agent_thought_chunk` de Grok; Zero
  no guarda razonamiento). Un hilo guardado por un bridge anterior, con un
  `thinking` por mensaje sin posicion, lo recibe como UN pensamiento al
  PRINCIPIO de `segments` en la conversion unica del almacen.
- `stream/model/resolved`: el bridge informa la version concreta a la que
  un alias (ej. `opus` -> `claude-opus-5`) se resolvio para este turno,
  para que el picker del telefono pueda mostrar una fila "Active version"
  en la status sheet.

**El bridge NO emite** (reservadas como follow-up; hoy se gestionan en
otro lado):
- `stream/connection/state`: la reconexion la gestiona el telefono.
- `stream/workspace/updated`: el workspace se refresca bajo demanda con
  `workspace/list`.
- `stream/auth/updated`: el auth se consulta con `auth/status`.

### 1.5 Shapes cross-cutting (seleccion)

> Estas shapes aparecen en multiples metodos y notificaciones. La fuente
> de verdad TS vive en `../../shared/src/models/*.ts` y
> `../../shared/src/agents/agent-capabilities.ts`. La copia Dart vive en
> `uxnanmobile/lib/domain/entities/...` y `value_objects/...`.

**Historial acotado** (`shared/src/models/history.ts`, 2026-10). Una pagina
(`turn/list`, `turn/read`, `stream/turn/created`) sirve cada turno con
`summarizeTurn`: la prosa entera; cada racha de pasos consecutivos como un
`WorkRunSegment`; el resto de bloques (texto, `assistant_response_boundary`,
plan, vista, aprobacion, pregunta, subagente, sistema, compactacion) tal como
se guardo. Un paso es un `command_execution`, un `diff`, un `tool` o un
pensamiento (`thinking`): un pensamiento entre dos comandos no parte su racha.
Una racha termina en cualquier cosa que no sea
un paso — tambien una corrida de texto en blanco o una frontera; un cliente que
muestre como un grupo dos rachas separadas solo por eso puede fusionarlas
(`turn/steps` salta lo que no es un paso en su rango). Presupuestos, exportados
para los clientes: `TURN_PAGE_MAX_BYTES` 1 MiB, `STEP_PAGE_MAX_BYTES` 256 KiB,
`STEP_COMMAND_PREVIEW_CHARS` 400, `STEP_OUTPUT_PREVIEW_CHARS` 1 200,
`STEP_THINKING_PREVIEW_CHARS` 600 (caracteres = unidades UTF-16, el `length` de un
string en JS/Dart). `stepFailed` / `stepRunning` son la unica regla de "fallo"
y "en curso" (estado `error`/`isError`/`state.status: error`/`exitCode != 0`;
`running`/`in_progress`, tambien en `state.status`); un pensamiento no tiene
estado, asi que nunca cuenta en `failed` ni en `running` (en curso = ultimo
segmento de un turno vivo, derivado por el cliente).
```typescript
interface WorkRunSegment {
  type: 'work';
  from: number; to: number;         // indices (inclusive) en los segments GUARDADOS
  commands: number; edits: number; tools: number; thoughts: number;
  failed: number; running: number;   // running nunca cuenta un pensamiento
  files: { filename: string; additions: number; deletions: number }[]; // diffs fusionados por nombre, orden de primer toque
  last: StepPreview;                // el ultimo paso de la racha
}
type StepPreview = CommandStepPreview | DiffStepPreview | ToolStepPreview | ThinkingStepPreview;
// Todos: el bloque guardado con sus campos grandes recortados + `index` (su
// posicion en los segments guardados) + `blockId?`. Los campos no listados
// (`exitCode`, `toolId`, `kind`, `target`, …) pasan tal cual.
interface CommandStepPreview { type: 'command_execution'; index: number;
  command: string; commandChars?: number;   // primeros 400 caracteres; tamano completo si se recorto
  output?: string; outputChars?: number;    // ULTIMOS 1 200 caracteres; idem
  status?: string; exitCode?: number }
interface DiffStepPreview { type: 'diff'; index: number; filename: string;
  additions: number; deletions: number; status?: string;
  diffChars?: number }                      // el cuerpo nunca viaja en una vista previa
interface ToolStepPreview { type: 'tool'; index: number; toolName: string;
  input: Record<string, unknown>; inputChars?: number; // strings a 400, arrays a 20, 4 niveles
  output?: string; outputChars?: number; isError?: boolean; status?: string }
interface ThinkingStepPreview { type: 'thinking'; index: number;
  text: string; textChars?: number }        // primeros 600 caracteres (sin partir un par sustituto); tamano completo si se recorto
interface ThinkingSegment { type: 'thinking'; text: string } // como se GUARDA en segments; entero via turn/step
// Message en una pagina: `segments` resumidos como arriba (no hay campo de
// razonamiento aparte: `Message.thinking`/`thinkingChars` desaparecieron 2026-10).
```

**`PairingPayload` v3** (en el QR / respuesta de `GET /pair/resolve`):
```typescript
interface PairingPayload {
  v: 3;                              // version del formato QR (PAIRING_QR_VERSION)
  relay?: PairingRelay;              // relay propio, solo si esta configurado y habilitado
  hosts?: string[];                  // Direcciones directas: ["192.168.1.42:19850", "100.x.y.z:19850"]
  sessionId: string;
  macDeviceId: string;
  macIdentityPublicKey: string;      // Ed25519 publica del bridge (hex)
  expiresAt: number;                 // Unix timestamp ms, TTL 5 min
  displayName: string;
}
interface PairingRelay {
  url: string;                       // wss://… sin path (^wss?://[^/\s]+$)
  routingId: string;                 // 32 hex en minusculas: la sala del bridge
  ticket?: string;                   // ticket de un solo uso (32 bytes, base64url, 43 chars) mientras
                                     // la ventana de pairing esta abierta; el relay solo conoce su SHA-256
}
// QR encoding: Base64(utf8(JSON)).
// Validacion: al menos uno de `relay` o `hosts` es obligatorio (error `missing_transport`);
// `relay` como string (v2) se rechaza.
```

**LAN discovery is intentionally outside `PairingPayload` and JSON-RPC.** The
bridge advertises `_uxnan._tcp.local` over link-local mDNS with PTR/SRV/TXT/A
records. TXT may contain only `v`, `id`, `port` and `addr`; it MUST NOT contain
the pairing code, identity private key, push token or any credential.
The records are unauthenticated and MUST be treated as host suggestions. The
client MUST require an explicit selection, send the pairing code to only that
selected/typed host, validate the returned `PairingPayload`, and complete the
normal operator-gated E2EE bootstrap before persisting trust. Discovery alone
MUST NOT create, refresh or upgrade a trusted-device record.

**`TurnSendParams`** (parametros de `turn/send`):
```typescript
interface TurnSendParams {
  threadId: string;
  text?: string;                              // un U+FFFC (ATTACHMENT_MARKER) por adjunto, en su sitio; solo-adjuntos = solo marcadores
  attachments?: TurnAttachment[];             // imagenes y archivos inline, en el orden de sus marcadores (base64, mime, name?, width?, height?)
  options?: Record<string, string | boolean>; // per-model run-option knobs (ej. { reasoning: 'high' })
  approvalResponse?: ApprovalResponse;        // control-only: responde a un approval (no crea turno nuevo)
  questionResponse?: QuestionResponse;        // control-only: responde a un `question` del agente (no crea turno nuevo)
  service?: string;                           // override per-turn del modelo
  cwd?: string;                               // override per-turn del cwd
}
```

**`QuestionResponse`** / **`QuestionRequestBlock`** (el `question` tool interactivo):
```typescript
interface QuestionOption { label: string; description?: string }
interface QuestionItem { question: string; header?: string; options: QuestionOption[]; multiple?: boolean; custom?: boolean /* tambien acepta texto escrito */ }
// content block que el bridge emite (stream/content/block) cuando el agente pregunta:
interface QuestionRequestBlock { type: 'question'; questionId: string; questions: QuestionItem[]; blockId?: string /* = questionId */ }
// respuesta del telefono en turn/send: answers[i] = labels elegidas para questions[i]
// (en una pregunta `custom`, una entrada que no es ninguna label es el texto escrito)
interface QuestionResponse { questionId: string; answers: string[][] }
```
Flujo (espejo de approvals, §6.2): el agente usa su tool de preguntar → el
adapter lo enruta por `AgentManager.requestQuestion` → el bridge emite un bloque
`question` → el telefono (y el desktop) muestran una card con opciones (y un campo
de texto si es `custom`) → responde `turn/send { questionResponse }` →
`respondQuestion` resuelve → el adapter contesta en la forma de su CLI y el agente
continua (o se omite para desbloquear si el usuario omite / expira):

- **OpenCode** — tool `question`: 1.x `/question/{id}/reply` (o `/reject`); 2.x un
  **form** (`form.created`; `multiselect` para varias, `custom` para texto)
  contestado con el `value` de cada opcion en `/api/session/:id/form/:id/reply`
  (o `DELETE`).
- **Claude Code** — `AskUserQuestion` como control request `can_use_tool`;
  `control_response` allow con `updatedInput.answers` por texto de pregunta.
- **Grok** — server request `_x.ai/ask_user_question`; `{ outcome: "accepted",
  answers }` o `{ outcome: "skip_interview" }`.
- **Codex** — `item/tool/requestUserInput` (`isOther` → `custom`);
  `{ answers: { <id>: { answers } } }`.
- **Zero, Antigravity, pi** — sus CLIs no exponen la pregunta al cliente headless.

Un adapter puede **retirar** una peticion pendiente (aprobacion o pregunta) con un
`AbortSignal` (`requestApproval`/`requestQuestion(threadId, …, signal)`): se
resuelve sola y cada cliente cierra su card (`stream/approval|question/resolved`).
Codex lo usa con `serverRequest/resolved`; Claude cuando su proceso termina.

**`TurnAttachment`** (adjunto inline en `turn/send`: una imagen o cualquier
archivo, hasta `MAX_ATTACHMENT_BYTES` = 20 MB decodificado cada uno; uno mayor
o uno sin bytes se rechaza con `invalidParams` en vez de enviarse sin el). Esta
en el texto donde lo puso la persona: el n-esimo `ATTACHMENT_MARKER` (U+FFFC)
del texto es el n-esimo adjunto (`shared/src/models/inline-attachments.ts`:
`countAttachmentMarkers`, `splitAtAttachmentMarkers`, `inlineAttachmentsError`,
`inlineAttachmentsPlainText`, `stripAttachmentMarkers`):
```typescript
interface TurnAttachment {
  type?: 'image' | 'file';                    // 'image' por defecto
  name?: string;                              // su nombre (ultimo segmento) — chip y etiqueta del agente; imagenes tambien
  mimeType: string;                           // 'image/png' | 'text/csv' | ...
  base64Data: string;                         // los bytes (obligatorio)
  width?: number;
  height?: number;
}
```

**`ApprovalResponse`** (respuesta del usuario a un `approval` content block):
```typescript
type ApprovalDecision = 'approve' | 'reject' | 'approveSession';
interface ApprovalResponse { approvalId: string; decision: ApprovalDecision; }
```

**Cómo se enruta la respuesta.** El bridge mantiene un `pendingApprovals`
compartido (en `AgentManager`) que el `AgentManager.requestApproval()`
popula y `AgentManager.respondApproval()` resuelve. El transporte
concreto depende del adaptador:

- **Claude Code** — `--permission-prompt-tool stdio`: el CLI pide cada
  herramienta con un control request `can_use_tool` en su stdout
  stream-json y el adapter contesta un `control_response` (allow / deny;
  "permitir en la sesion" devuelve sus `permission_suggestions` como
  `updatedPermissions`) en su stdin. No depende de la LAN ni de un
  endpoint HTTP.
- **Codex** — protocolo JSON-RPC `codex app-server` (un proceso por
  turno; ver 02a §5.8.8):
  elicitaciones `item/commandExecution|fileChange|permissions/
  requestApproval`, `mcpServer/elicitation/request`,
  (+ legacy `applyPatchApproval`, `execCommandApproval`).
  `item/tool/requestUserInput` es una **pregunta**, no una aprobacion
  (ver *QuestionResponse*).
- **Grok / Zero** — ACP `session/request_permission`. Grok ademas pide
  salir de su modo plan con `_x.ai/exit_plan_mode`.
- **Echo (dev)** — el adaptador directamente llama a
  `requestApproval` cuando el texto es `approval-demo` y pausa el
  turno hasta que el usuario responde.

**Sin plazo (2026-10-31).** Una aprobación o una pregunta **espera a una
persona** el tiempo que haga falta: no hay auto-rechazo ni auto-omisión (el
antiguo `APPROVAL_TIMEOUT_MS` de 5 min y su cuenta atrás con teléfono
conectado se eliminaron). Termina cuando alguien responde, cuando el agente la
retira o cuando acaba la ejecución que la pidió (su CLI salió, se detuvo o
falló) — entonces se resuelve con `withdrawn: true`. Ningún CLI conducido vence
la petición por sí mismo (medido con 12 y 30 min, `bridge/docs/agents.md` →
*How long a request can wait*). Al resolverse, el bridge escribe
`outcome` sobre el bloque guardado y luego difunde la notificación:

```typescript
interface ApprovalRequestBlock { /* … */ outcome?: ApprovalOutcome }
interface ApprovalOutcome { decision: ApprovalDecision; withdrawn?: boolean }
interface QuestionRequestBlock { /* … */ outcome?: QuestionOutcome }
interface QuestionOutcome { answers: string[][]; withdrawn?: boolean }
```

Cada petición nueva dispara un push "te necesita" (`NotificationPreferences.needsInput`,
ausente = activado; `data.requestId` la nombra) por la ruta de 02a §5.10.2.

**Salir del modo plan** (Claude `ExitPlanMode`, Grok `_x.ai/exit_plan_mode`): el
plan se muestra como texto del turno; en *Plan only* se rechaza, en *Full
access* / *Approve for me* sigue solo, y en *Request approval* se pide con una
card cuyo texto es "Start implementing this plan" (`ApprovalRequestInfo.action`).


**`AgentModel`** (item de `agent/models`):
```typescript
interface AgentModel {
  id: string;                                 // routing key (alias, provider/model, o id concreto)
  displayName: string;                        // nombre legible para el picker
  description?: string;
  version?: string;                           // version concreta para ids no-alias
  isDefault?: boolean;
  options?: AgentModelOption[];               // per-model run-option knobs
  contextWindow?: number;                     // ventana del modelo cuando el CLI la reporta (p.ej. pi get_available_models)
  isLatestAlias?: boolean;                    // alias movil "(latest)" (Claude fable/opus/sonnet/haiku); ausente en versiones fijas
  isLegacy?: boolean;                         // el CLI lo lista como modelo anterior (Claude: id concreto que ningun alias corre hoy); los clientes lo pliegan en "Modelos anteriores"
}
type AgentModelOption =
  | { key: string; kind: 'enum';   label: string; values: string[]; default?: string }
  | { key: string; kind: 'toggle'; label: string; default?: boolean };
// El telefono IGNORA kinds desconocidos (forward-compatible).
// `default` es el valor con el que corre el turno si nadie elige: el bridge lo
// ENVIA el mismo (AgentManager rellena cada knob sin elegir antes del turno), asi
// que el predeterminado que muestra un selector es el que se usa. Sin `default`,
// el knob queda sin enviar y aplica el propio del agente.
```

**`AgentCapabilities`** (de `agent/list`):
```typescript
interface AgentCapabilities {
  accessModes?: AccessMode[];     // modos que el agente puede cumplir (vacio: sin selector)
  streaming: boolean;
  approvals: boolean;            // emite `approval` content blocks (opt-in)
  forking: boolean;
  images: boolean;               // acepta imagenes (el telefono ofrece adjuntarlas); takesInlineImages() = las recibe como entrada nativa
  reportsContextUsage: boolean;  // emite `usage` en turn/completed
  reportsCompaction?: boolean;   // emite `compaction` solo con señal nativa fiable
}
```

**`TurnUsage`** (en `TurnCompletedParams.usage`):
```typescript
interface TurnUsage {
  tokens: number;            // tokens que la conversacion ocupa ahora
  contextWindow?: number;     // ventana del modelo cuando se conoce (Claude tiers)
}
// Si `contextWindow` esta presente, el telefono muestra %; si no, token count crudo.
```

**`ProviderUsage`** (item de `agent/usageStats`, `shared/src/models/usage.ts`):
```typescript
type UsageProvider = 'codex' | 'claude' | 'copilot' | 'grok' | 'antigravity' | 'opencode';
// USAGE_PROVIDERS: la lista en ese orden (shared). Un id desconocido se omite.
type UsageStatus = 'ok' | 'authRequired' | 'notInstalled' | 'error';

type AccountType = 'subscription' | 'payAsYouGo' | 'free' | 'team' | 'enterprise';

interface UsageWindow {
  id: string;                   // id estable: cada cliente traduce los conocidos (session, weekly, monthly, chat, ...)
  label: string;                // respaldo en ingles para un id desconocido
  model?: string;               // modelo al que se limita la ventana (semanal por modelo de Claude)
  usedPercent: number;          // 0-100 consumido de la ventana
  windowMinutes?: number;       // 300=5h, 10080=7d, 43200=30d
  resetsAt?: number;            // epoch ms
}
interface CreditBalance {
  used: number; limit?: number; currency: string;
  period: string;               // vocabulario fijo que cada cliente traduce: Monthly credits, Credits, On-demand, Prepaid, AI credits, Budget
  scope?: string;               // lo que cubre si es menos que la cuenta (modelos de un presupuesto de OpenCode)
  resetsAt?: number;            // epoch ms
  available?: number;           // saldo restante cuando el proveedor lo da directo (Grok on-demand/prepaid)
}
interface ResetCreditEntry { id?: string; title?: string; expiresAt?: number }  // detalle por-reinicio (id: para usage/redeemReset)
interface ResetCredits {        // "reinicios" que el proveedor otorga (Codex, Claude Code)
  available: number;            // redimibles ahora
  totalEarned?: number;
  nextExpiresAt?: number;       // epoch ms
  entries?: ResetCreditEntry[]; // cada reinicio disponible, el que vence primero primero
  redeemCommand?: string;       // si solo el CLI lo gasta (Claude Code: /limit-reset); ausente = el bridge lo canjea
}

interface ProviderUsage {
  provider: UsageProvider;
  status: UsageStatus;
  source?: 'cli';               // siempre preguntado al CLI del proveedor (ninguna credencial leida)
  account?: { email?: string; organization?: string; plan?: string; accountType?: AccountType };
  windows: UsageWindow[];       // ventanas de cuota (%)
  credits?: CreditBalance[];    // saldos $ / creditos, el mas relevante primero (Codex/Claude/Grok/Antigravity/OpenCode); ausente si no hay
  resetCredits?: ResetCredits;  // reinicios de rate-limit guardados (Codex: canjeables; Claude Code: via /limit-reset)
  updatedAt: number;            // epoch ms
  message?: string;             // hint/error para estados != ok
}
// Postura: cada proveedor responde por su propia cuenta a traves de su CLI
// (claude, codex app-server, gh api, grok agent stdio, agy -p /usage, opencode api):
// el bridge no lee credenciales ni pide permisos del SO — nunca un token, el
// refresh token, cookies ni keys pegadas. Cada proveedor degrada a un `status`;
// uno lento/roto no tumba a los demas.
```

**`UsageSummary`** (resultado de `usage/summary`, `shared/src/models/usage.ts`):
```typescript
interface UsageSpend {
  inputTokens: number; cachedInputTokens: number; cacheWriteTokens: number;
  outputTokens: number;         // incluye el razonamiento
  reasoningTokens: number;
  costUsd: number;              // facturado donde el CLI lo registra; si no, estimado a precio de API
  estimatedCostUsd: number;     // la parte estimada de costUsd
  unpricedTokens: number;       // tokens de modelos sin precio conocido (fuera de costUsd)
  responses: number;
}
interface UsageBucket extends UsageSpend { agentId: string; model: string }
interface UsageDay { day: string /* YYYY-MM-DD local de la PC */; buckets: UsageBucket[] }
interface UsageAgentSource { agentId: string; sessions: number; status: 'ok' | 'unreadable'; message?: string }
interface UsageSummary { days: UsageDay[]; agents: UsageAgentSource[] }
```

**`ApprovalRequestBlock`** (forma de un `approval` content block):
```typescript
interface ApprovalRequestBlock {
  approvalId: string;
  action: string;             // descripcion legible de la accion propuesta
  risk?: 'low' | 'medium' | 'high';
  detail?: string;            // detalle adicional opcional
  blockId?: string;           // = approvalId (LiveBlock): una segunda copia reemplaza a la primera
}
// Viajado como `stream/content/block` (NO como notificacion dedicada), para
// que persista con el turno y sobreviva a un `turn/list` re-sync. El bridge
// guarda el bloque ANTES de notificarlo, asi que un cliente que recarga el
// turno en ese intervalo recibe la copia guardada y despues la viva: el
// `blockId` (el propio id de la solicitud, tambien en `QuestionRequestBlock`)
// hace que la segunda reemplace a la primera en vez de mostrarse dos veces.
// Un bloque guardado antes de llevar `blockId` se identifica igual, por su
// `approvalId` / `questionId`, en desktop y en el telefono.
```

**`MessageContent`** (tipos polimorficos soportados; ver `02a` §6.2):
- `text` (markdown + code blocks)
- `command_execution` (Bash; output truncado a 4 KB)
- `diff` (Edit/Write/MultiEdit/NotebookEdit; +/- counts; unified hunks)
- `tool` (cualquier otra herramienta; output truncado). Since 2026-09 it also
  carries `kind` — `read | search | list | fetch | web_search | mcp | other`,
  what the call did, classified by the bridge for every agent — and `target`,
  what it acted on, ready to show (a path relative to the project, a pattern, a
  URL, a query). Clients render from these and never from an agent's own tool
  names (`shared/src/models/tool.ts` → `ToolContentBlock`)
- `thinking` (un tramo del razonamiento del agente, `ThinkingSegment`, en su
  sitio dentro de `segments`; un paso del grupo de trabajo — 2026-10)
- `assistant_response_boundary` (metadata separating native assistant messages;
  zero text, durable, excluded from copy/previews)
- `image` (inline, base64)
- `approval` (bloque interactivo: Approve / Reject / "always allow this session")
- `plan` (checklist; solo informacional, no bloquea). An agent resends its
  whole list on every change, so a turn may carry several: clients show only
  the latest of a turn
- `subagent` (`{ state: { id, name, status: 'running' | 'completed' | 'error', output? } }`:
  a subagent the agent delegated to — Claude's `Agent`, OpenCode's `task`,
  Codex's collaboration tools, Antigravity's subagents — once it finished, with
  its report; `SubagentContentBlock`)
- `usage` (token usage)
- `view` (`{ viewId, title, height?, bytes }`, since 2026-10): an interactive
  page the agent showed with the bridge's `view_show` tool. It replaces the
  finished tool step in place (same `blockId`); the page itself is fetched with
  `view/read` and rendered sandboxed, and talks to its host through
  `shared/src/views/view-protocol.ts` (`ViewContentBlock`, 02a §5.8.20)

**Agent view tool and theme contract** (not JSON-RPC: the bridge's own MCP tool
and the page ↔ host protocol, 02a §5.8.20):

- `view_show { title, blocks? | html? | path?, height? }` and `view_check { blocks? | html? | path? }`: exactly one of `blocks`, `html`, `path`. `blocks` is an array of 1 to `VIEW_MAX_BLOCKS` (16) typed blocks, at most `VIEW_MAX_BLOCKS_BYTES` (64 KiB) of JSON, validated by `parseViewBlocks` (`shared/src/views/view-blocks.ts`); an invalid one is a tool error that names the path and the rule. `height` applies to `html` and `path` only. The tool step in a thread stores `blockCount` in place of `blocks`, as it stores `htmlBytes` for `html`.
- Theme variables: a host sends `VIEW_THEME_VARIABLES` (11 names: `--color-background-primary|secondary`, `--color-text-primary|secondary`, `--color-border-primary`, `--color-ring-primary`, `--font-sans`, `--font-mono`, `--border-radius-sm|md|lg`). `VIEW_PAGE_VARIABLES` (16 names: `--color-background-{info,success,warning,danger}`, `--color-text-{info,success,warning,danger}`, `--color-chart-1` to `--color-chart-6`, `--color-chart-muted`, `--color-chart-grid`) are never sent: the bridge's base stylesheet (`bridge/src/views/view-base-css.ts`, `<style id="uxnan-base">`) defines them, light and dark, on every client.
- `VIEW_THEME_EVENT` (`uxnan-theme`): a window event the page's bootstrap dispatches each time it applies a host context, with `detail: { theme, locale? }`.

### 1.6 Protocolo de control del relay

> **Fuente de verdad:** `../../shared/src/relay/protocol.ts`, exportado como
> `@uxnan/shared/relay` (sin dependencias: el Worker lo empaqueta). El telefono
> lo replica en `uxnanmobile/lib/infrastructure/transport/relay_protocol.dart`.
> Diseño y comportamiento: `02a` §5.10.1. No es JSON-RPC: son frames JSON de
> texto que el relay intercambia **antes** de convertirse en tuberia ciega.

```typescript
RELAY_PROTOCOL_VERSION = 1            // independiente de SECURE_PROTOCOL_VERSION
// Rutas (routingId / channelId: 32 hex en minusculas)
GET /v1/version                       -> { name: 'uxnan-relay', protocol, version }
WS  /v1/host/<routingId>              // bridge (control)
WS  /v1/connect/<routingId>           // telefono
WS  /v1/channel/<routingId>/<channelId>  // bridge, tuberia de un telefono

// Relay -> cliente
{ t: 'challenge', v: 1, nonce }       // nonce: 32 bytes hex
{ t: 'ready' }
{ t: 'dial', channel }                // solo al host: un telefono espera ese canal

// Cliente -> relay (sig: Ed25519 hex sobre relaySigningMessage)
{ t: 'host-auth', key, sig }          // key en UXNAN_HOST_KEYS; el routingId queda ligado a el
{ t: 'channel-auth', sig }            // verificada con la clave ligada a la sala
{ t: 'phone-auth', key, sig, ticket? }  // key en la lista allow, o ticket vigente (una vez)
{ t: 'allow', keys }                  // host: conjunto completo de claves de telefonos (≤ 64)
{ t: 'ticket', hash, ttlMs }          // host: SHA-256 hex del ticket; ttlMs ≤ 15 min (una edad)

relaySigningMessage = 'uxnan-relay-v1|<host|phone|channel>|<host del relay>|<routingId>|<channelId o ''>|<nonce>'
// Keepalive: texto 'ping' -> 'pong', respondido sin despertar al Durable Object.
// Cierres RELAY_CLOSE: 4001 authFailed · 4002 authTimeout · 4003 notAllowed · 4004 bridgeOffline ·
//   4005 bridgeTimeout · 4006 peerClosed · 4008 badFrame · 4009 replaced · 4010 revoked · 4011 full
// Limites: frame de control ≤ 64 KiB; ≤ 8 telefonos y ≤ 32 sockets por sala; auth y dial: 10 s.
```

Los parsers (`parseRelayClientFrame`, `parseRelayServerFrame`) rechazan
cualquier frame que no sea exactamente uno de estos (tipo desconocido, campos
extra, tipos erroneos).

#### 1.6.1 Rutas de enlaces compartidos (2026-12)

> **Fuente de verdad:** `../../shared/src/relay/share-protocol.ts` (reexportado
> por `@uxnan/shared/relay`). Diseño: `02a` §5.10.4. HTTP, no WebSocket.

```typescript
SHARE_PROTOCOL_VERSION = 1           // sobre sellado y escrituras firmadas
GET  /v1/version                      -> { ..., shares: 1 }   // ausente: Worker anterior
GET  /s/<shareId>                     // pagina del visor, estatica (CSP estricta, sin datos del enlace)
GET  /v1/share-viewer.js | /v1/share-viewer.css | /v1/share-frame   // visor y marco aislado
GET  /v1/shares/<shareId>             -> texto cifrado (application/octet-stream) | 404
POST /v1/shares/<shareId>/challenge   -> { nonce }   // en memoria del objeto, 60 s, ≤ 16 abiertos
PUT  /v1/shares/<shareId>             // cuerpo sellado ≤ SHARE_MAX_SEALED_BYTES (10 MiB + 64 KiB)
DELETE /v1/shares/<shareId>
// Cabeceras de escritura: x-uxnan-key (clave host Ed25519 hex), x-uxnan-nonce, x-uxnan-sig,
//   x-uxnan-expires-in (PUT, opcional: una edad en ms, 1 s .. 365 dias)
shareSigningMessage = 'uxnan-share-v1|<put|delete>|<host del Worker>|<shareId>|<nonce>|<sha256 hex del cuerpo o ''>|<expiresInMs o ''>'
// Sobre sellado: 0x01 | IV (12 bytes) | AES-256-GCM(gzip(JSON { v:1, title, html })), AAD 'uxnan-share-v1|<shareId>'
// Clave del enlace: HKDF-SHA256(secreto maestro del llavero, salt 'uxnan-share-v1', info shareId), 32 bytes
// Enlace: https://<worker>/s/<shareId>#<clave base64url, 43 caracteres>
```

### 1.7 Protocolo de la pasarela de push

> **Fuente de verdad:** `../../shared/src/notifications/push-gateway.ts` y
> `push-payload.ts`, exportados como `@uxnan/shared/push` (sin dependencias:
> el Worker lo empaqueta). El telefono replica el payload y su apertura en
> `sealed_push_payload.dart` y `push_seal_crypto.dart`. Diseño y comportamiento:
> `02a` §5.9.5 (sellado) y §5.10.2 (pasarela). No es JSON-RPC.

```
// Registro (JSON-RPC, por la sesion E2EE):
notifications/register { pushToken, platform: 'ios'|'android', pushKey: <64 hex>, preferences? }
  -> { registered: boolean, reason?: 'noGateway' | 'disabled' }

// Payload sellado (texto plano, solo lo lee el telefono):
SealedPushPayload { v: 1, id: <32 hex>, kind: 'turnCompleted'|'turnError'|'approval'|'question'|'resolved',
                    threadId, turnId?, requestId?, title?, agent?, project?, preview? }
// sellado = 0x01 | ephPublic(32) | nonce(12) | AES-256-GCM(json, aad = 0x01 | ephPublic) | tag(16), base64
// clave = HKDF-SHA256(X25519(eph, pushKey), salt = ephPublic || pushKey, info 'uxnan-push-v1', 32)
// FCM data: { v: '1', c: <sellado> }   (PUSH_DATA_KEYS)

// Pasarela (Worker 'uxnan-push-gateway', protocolo 1):
GET  /v1/version -> { name: 'uxnan-push-gateway', protocol: 1, version, configured }
POST /v1/push    { platform, token, ciphertext (≤ 3072), collapseKey? ([A-Za-z0-9_.:-]{1,64}), ttl? (s, ≤ 28 dias),
                   silent? (sin nada que mostrar: push de fondo en iOS) }
// Cabeceras: x-uxnan-key, x-uxnan-timestamp (ms), x-uxnan-nonce (32 hex), x-uxnan-sig
pushSigningMessage = 'uxnan-push-v1|POST|/v1/push|<host>|<key>|<timestamp>|<nonce>|<sha256 hex del cuerpo>'
// 200 { delivered: true } | 400 badRequest | 401 badSignature | 401 clockSkew { now } | 409 replayed
// | 413 tooLarge | 429 rateLimited { retryAfterMs } | 410 unregistered | 503 notConfigured | 502 upstream
// Limites: ±5 min de reloj, cuerpo ≤ 8 KiB, 60 pushes/min por clave de bridge, 30/min por token
```

---

## 2. Paquetes Flutter recomendados

Todos los paquetes listados son compatibles con Android e iOS. Se priorizan los de mayor mantenimiento activo, mayor numero de stars y mejor score en pub.dev.

### 2.1 Estado y DI

| Paquete | Version min. | Rol | Notas |
|---|---|---|---|
| `riverpod` / `flutter_riverpod` | ^3.0.0 | State management | **Riverpod 3.x** (decisión 2026-06-05). Sin riverpod_generator — providers manuales con la API `Notifier`/`NotifierProvider`/`AsyncNotifierProvider` para control explicito del ciclo de vida. Los ejemplos de estos documentos que muestran `StateNotifierProvider` (API 2.x) se adaptan a la API 3.x. |

### 2.2 Navegacion

| Paquete | Version min. | Rol |
|---|---|---|
| `go_router` | ^14.0.0 | Navegacion declarativa, deep links, redirect guards |

### 2.3 Red y WebSocket

| Paquete | Version min. | Rol |
|---|---|---|
| `web_socket_channel` | ^3.0.0 | WebSocket client (Android + iOS, puro Dart) |
| `dio` | ^5.4.0 | HTTP client (p.ej. `GET /pair/resolve` del bridge, chequeo de actualizaciones) |
| `connectivity_plus` | ^6.0.0 | Deteccion de cambios de conectividad de red |

### 2.4 Almacenamiento

| Paquete | Version min. | Rol |
|---|---|---|
| `drift` | ^2.18.0 | ORM SQLite, type-safe, Android + iOS |
| `drift_flutter` | ^0.1.0 | Adapter de drift para Flutter |
| `flutter_secure_storage` | ^9.2.0 | Keychain (iOS) / EncryptedSharedPreferences (Android) |
| `shared_preferences` | ^2.3.0 | Preferencias no-sensibles (flags, configuracion UI) |
| `path_provider` | ^2.1.0 | Directorios de app en disco |

### 2.5 Criptografia

| Paquete | Version min. | Rol |
|---|---|---|
| `pointycastle` | ^3.9.0 | AES-256-GCM, HKDF, SHA-256 — puro Dart |
| `cryptography` | ^2.9.0 | X25519, Ed25519, HKDF — con fallback nativo |
| `cryptography_flutter` | ^2.3.4 | Aceleracion nativa de cryptography en iOS y Android |

La combinacion `cryptography` + `cryptography_flutter` usa:
- iOS: CryptoKit (Swift) para X25519 y Ed25519
- Android: Android Keystore / JCE

La aceleracion nativa se activa de forma **automatica**, sin llamar a
`FlutterCryptography.enable()`: desde `cryptography_flutter` 2.2.0 el plugin
declara `dartPluginClass: FlutterCryptography`, por lo que Flutter lo registra
como `Cryptography.instance` durante `WidgetsFlutterBinding.ensureInitialized()`
en `main()`. `FlutterCryptography.enable()` quedo deprecado y es redundante con
ese auto-registro, asi que no se invoca. En plataformas sin soporte nativo
(p. ej. la Dart VM en tests) se usa el fallback puro-Dart de forma transparente;
el formato wire de AES-256-GCM (nonce de 12 bytes + tag GCM de 16 bytes) no
cambia, por lo que interopera byte a byte con el bridge.

### 2.6 UI y componentes visuales

| Paquete | Version min. | Rol |
|---|---|---|
| `flutter_markdown_plus` | ^1.0.0 | Maintained Markdown renderer for messages and workspace documents |
| `flutter_highlight` | ^0.7.0 | Syntax highlighting for source and fenced code blocks |
| `flutter_svg` | ^2.0.10 | SVG logos and full workspace SVG previews |
| `pdfrx` | ^2.4.7 | Native Android/iOS PDF preview backed by PDFium |
| `material_loading_indicator` | ^1.0.0 | Material 3 loading indicators |

### 2.7 Camara y QR

| Paquete | Version min. | Rol |
|---|---|---|
| `mobile_scanner` | ^5.1.0 | QR scanner — Android: CameraX/MLKit; iOS: AVFoundation/Apple Vision |

### 2.8 Permisos y plataforma

| Paquete | Version min. | Rol |
|---|---|---|
| `permission_handler` | ^11.3.0 | Permisos unificados (camara, notificaciones, microfono) |
| `image_picker` | ^1.1.0 | Seleccion de imagen de galeria/camara |
| `file_picker` | ^8.0.0 | Seleccion de archivos genericos |

### 2.9 Notificaciones

| Paquete | Version min. | Rol |
|---|---|---|
| `firebase_core` | ^3.6.0 | Core de Firebase |
| `firebase_messaging` | ^15.1.0 | FCM (Android) + APNs via FCM (iOS) |
| `flutter_local_notifications` | ^17.2.0 | Notificaciones locales, badges, foreground notifications |

### 2.10 SSH Terminal

| Paquete | Version min. | Rol |
|---|---|---|
| `dartssh2` | ^2.9.0 | Cliente SSH puro Dart, Android + iOS |
| `xterm` | ^4.2.0 | Emulador de terminal para la UI del SSH |

### 2.11 Utilidades

| Paquete | Version min. | Rol |
|---|---|---|
| `uuid` | ^4.4.0 | Generacion de UUIDs |
| `equatable` | ^2.0.5 | Comparacion estructural de objetos de dominio |
| `freezed` | ^2.5.0 | Clases inmutables con code generation |
| `freezed_annotation` | ^2.4.0 | Anotaciones de freezed |
| `json_annotation` | ^4.9.0 | Serializacion JSON |
| `json_serializable` | ^6.8.0 | Generador de codigo JSON |
| `intl` | ^0.19.0 | Internacionalizacion y formateo de fechas |
| `collection` | ^1.18.0 | Colecciones utiles (DeepCollectionEquality, etc.) |
| `async` | ^2.11.0 | StreamController, StreamSink helpers |
| `rxdart` | ^0.28.0 | Streams reactivos (debounce, distinctUnique) |
| `vibration` | ^2.0.0 | Haptic feedback en Android e iOS |
| `logger` | ^2.4.0 | Logging estructurado |

### 2.12 Puentes nativos necesarios (plugins personalizados)

| Plugin | Plataforma | Motivo |
|---|---|---|
| `uxnan_local_network` | iOS | Trigger del popup de permiso de red local (NSLocalNetworkUsageDescription) — API privada de iOS que requiere un socket probe |
| `uxnan_local_network` | Android | No necesario: Android no requiere permiso explicito para LAN WebSocket |
| `uxnan_secure_handshake` | iOS | Si se requiere usar Security framework directamente para Ed25519 sin overhead |
| `uxnan_secure_handshake` | Android | Si se requiere usar Android Keystore directamente |

---

## 3. Requisitos no funcionales

### 3.1 Rendimiento

| Requisito | Valor objetivo |
|---|---|
| Tiempo de arranque de la app (cold start) | < 2 segundos |
| Tiempo de establecimiento de conexion E2EE (LAN) | < 500 ms |
| Tiempo de establecimiento de conexion E2EE (relay WAN) | < 2 segundos |
| Latencia de mensaje en conversacion (LAN) | < 50 ms |
| Latencia de mensaje en conversacion (relay WAN) | < 200 ms |
| Renderizado de timeline con 100 mensajes | < 16 ms por frame |
| Tiempo de render inicial de markdown (500 chars) | < 8 ms |
| Tamano maximo de mensaje WebSocket | 1 MB |

### 3.2 Seguridad

| Requisito | Especificacion |
|---|---|
| Cifrado de transporte | AES-256-GCM con clave derivada via X25519 + HKDF-SHA256 |
| Autenticacion | Ed25519 bilateral en el handshake |
| Almacenamiento de claves | Keychain en iOS, EncryptedSharedPreferences + Keystore en Android |
| Expiracion de QR | 5 minutos (`MAX_PAIRING_AGE_MS`) |
| Tolerancia de clock skew | 60 segundos (90 para trusted reconnect) |
| Tamano maximo del buffer de outbound | 500 mensajes / 10 MB |
| El relay no accede al contenido | Garantizado: solo retransmite envelopes cifrados opacos |
| Sanitizacion de tokens | El bridge nunca expone API keys o tokens al movil |

### 3.3 Disponibilidad

| Requisito | Especificacion |
|---|---|
| Reconexion automatica | Si, con backoff exponencial (1s, 2s, 4s, 8s, 16s, max 60s) |
| Reconexion sin perdida de mensajes | Si, mediante buffer de outbound + seq counter |
| Funcionamiento sin relay (LAN directa) | Si, topologia 1 |
| Funcionamiento sin conexion (offline) | Parcial: lectura de historial local cacheado; sin envio |
| Persistencia local del historial | Si, en SQLite via drift |

### 3.4 Compatibilidad

| Requisito | Especificacion |
|---|---|
| Android minimo | API 24 (Android 7.0) |
| iOS minimo | iOS 15.0 |
| Arquitecturas Android | arm64-v8a, armeabi-v7a, x86_64 |
| Arquitecturas iOS | arm64 (device), x86_64 (simulator) |
| Flutter minimo | 3.22.0 (Dart 3.4+) |

### 3.5 Internacionalizacion

- La app debe soportar como minimo Espanol e Ingles en el lanzamiento inicial.
- Usar `flutter_localizations` + `intl` con archivos `.arb`.
- Todas las cadenas visibles deben estar externalizadas.

### 3.6 Accesibilidad

- Cumplimiento de WCAG 2.1 nivel AA.
- Etiquetas semanticas en todos los widgets interactivos.
- Soporte de tamanos de texto del sistema (Dynamic Type en iOS, Font Scale en Android).
- Contraste de colores minimo 4.5:1 en texto normal.

### 3.7 Privacidad

- Ningun dato del usuario (codigo, conversaciones, proyectos) pasa en claro por servidores de Uxnan. El unico servicio del publicador, la pasarela de push (02a §5.10.2), recibe un token push y un payload sellado para el telefono que no puede abrir.
- El relay es del propio usuario (un Worker en su cuenta de Cloudflare, desplegado por su bridge). Solo ve las claves publicas del bridge y de los telefonos, cuando se conectan y el tamano de los frames cifrados; nunca el contenido, tokens push ni el texto de una notificacion (el push va por la pasarela, no por el relay). Guarda solo la clave del host, las claves de los telefonos de confianza y el SHA-256 de un ticket abierto.
- Declaracion de privacidad en la app explica el flujo de datos.
- No hay analytics, telemetria ni tracking de comportamiento por defecto.

---

## 4. Requisitos funcionales detallados por modulo

### 4.1 RF-CONN: Conexion y sesion

| ID | Requisito |
|---|---|
| RF-CONN-01 | La app debe mantener como maximo una conexion activa al mismo tiempo |
| RF-CONN-02 | La app debe seleccionar automaticamente el canal: primero cada direccion directa (`hosts`: LAN y Tailscale), despues el relay propio del PC si esta configurado y habilitado |
| RF-CONN-03 | La app debe ejecutar el handshake E2EE antes de enviar cualquier payload JSON-RPC |
| RF-CONN-04 | La app debe reconectarse automaticamente con backoff exponencial al perder conexion |
| RF-CONN-05 | La app debe recuperar mensajes perdidos durante reconexion mediante el buffer de outbound del bridge |
| RF-CONN-06 | El usuario debe poder ver el estado de conexion en tiempo real (indicador en AppBar) |
| RF-CONN-07 | El usuario debe poder forzar una reconexion manual |
| RF-CONN-08 | La app debe detectar cuando el bridge tiene una version incompatible y mostrar prompt de actualizacion |
| RF-CONN-09 | Las requests pendientes deben tener timeout de 30 segundos y retornar error tipado |
| RF-CONN-10 | La desconexion debe retornar todas las continuations pendientes con error |

### 4.2 RF-PAIR: Pairing y dispositivos

| ID | Requisito |
|---|---|
| RF-PAIR-01 | La app debe soportar pairing por QR code con validacion de payload |
| RF-PAIR-02 | La app debe soportar pairing por codigo manual corto (6-8 caracteres) |
| RF-PAIR-03 | El QR tiene un TTL de 5 minutos y debe ser rechazado si esta expirado |
| RF-PAIR-04 | El usuario puede registrar multiples Macs de confianza |
| RF-PAIR-05 | El usuario puede cambiar entre Macs de confianza desde la pantalla de dispositivos |
| RF-PAIR-06 | El usuario puede eliminar un dispositivo de confianza |
| RF-PAIR-07 | La trusted reconnect no requiere reescanear el QR |
| RF-PAIR-08 | La identidad del telefono (Ed25519) debe generarse una sola vez y persistirse de forma segura |

### 4.3 RF-THREAD: Threads y conversacion

| ID | Requisito |
|---|---|
| RF-THREAD-01 | El usuario puede ver la lista de todos los threads, agrupados por proyecto |
| RF-THREAD-02 | El usuario puede buscar threads por nombre o contenido |
| RF-THREAD-03 | El usuario puede iniciar un nuevo thread en cualquier proyecto configurado |
| RF-THREAD-04 | El usuario puede continuar un thread existente |
| RF-THREAD-05 | El usuario puede hacer fork de un thread en un nuevo branch/worktree |
| RF-THREAD-06 | El historial de mensajes se pagina (20 turnos por pagina, carga al scrollear arriba) |
| RF-THREAD-07 | El estado de streaming se refleja en tiempo real en la timeline |
| RF-THREAD-08 | Los mensajes en streaming se muestran de forma incremental (delta rendering) |
| RF-THREAD-09 | Los mensajes duplicados (replay del bridge) deben ser deduplicados silenciosamente |
| RF-THREAD-10 | El estado de la conversacion persiste localmente para acceso offline |
| RF-THREAD-11 | Un thread nuevo conserva el título del bridge; si sigue siendo placeholder al primer prompt, el móvil deriva y sincroniza un título breve sin sobrescribir títulos manuales ni renombrarlo en prompts posteriores |
| RF-THREAD-12 | Una compactación de contexto confirmada por el protocolo del agente se persiste como bloque estructurado y se marca en la timeline; el sistema no infiere compactaciones desde texto, errores o variaciones de tokens |
| RF-THREAD-13 | Multiple native assistant messages inside one turn are preserved in order; terminal reconciliation is additive, and completed earlier responses may collapse without deleting or rewriting them |
| RF-THREAD-14 | While the active conversation is connected, Mobile must show completed turns written by another supported client when the bridge announces them (`stream/history/changed`) — without polling — persist both user and assistant messages, and deduplicate Mobile-authored turns by turn id. External token streaming is not required. |

### 4.4 RF-COMP: Composer

| ID | Requisito |
|---|---|
| RF-COMP-01 | El composer soporta texto multilinea |
| RF-COMP-02 | El composer soporta adjuntos de imagen (galeria — seleccion multiple, hasta 10 por mensaje — y camara), previsualizados dentro del propio composer con un ✕ por imagen |
| RF-COMP-03 | El composer soporta autocompletado de archivos del workspace (filtrado por nombre parcial) |
| RF-COMP-04 | El composer soporta menciones (@archivo, @proyecto) |
| RF-COMP-05 | El composer soporta slash commands (/fork, /new, /status) |
| RF-COMP-06 | El draft se persiste automaticamente por thread |
| RF-COMP-07 | Si no hay conexion, el send se encola y se ejecuta al reconectar |
| RF-COMP-08 | El usuario puede seleccionar el tier de servicio y el esfuerzo de razonamiento |

### 4.5 RF-GIT: Integracion Git

| ID | Requisito |
|---|---|
| RF-GIT-01 | El usuario puede ver el estado del repo (branch, ahead/behind, archivos modificados) |
| RF-GIT-02 | El usuario puede ver el diff completo del workspace |
| RF-GIT-03 | El usuario puede hacer commit con mensaje personalizado |
| RF-GIT-04 | El usuario puede hacer push a remote |
| RF-GIT-05 | El usuario puede hacer pull desde remote |
| RF-GIT-06 | El usuario puede hacer checkout a otra rama |
| RF-GIT-07 | El usuario puede crear una nueva rama |
| RF-GIT-08 | El usuario puede crear un worktree |
| RF-GIT-09 | El usuario puede ejecutar stacked publish (commit + push + PR) |
| RF-GIT-10 | El usuario puede revertir cambios aplicados por el asistente |
| RF-GIT-11 | Los errores Git se presentan como mensajes de producto, no como salida cruda de Git |
| RF-GIT-12 | Las acciones largas muestran progreso por fase |

### 4.6 RF-WORK: Workspace

| ID | Requisito |
|---|---|
| RF-WORK-01 | El usuario puede leer archivos del workspace en la PC |
| RF-WORK-02 | El usuario puede ver imagenes generadas por el agente |
| RF-WORK-03 | El usuario puede capturar checkpoints del estado del workspace |
| RF-WORK-04 | El usuario puede ver el diff de un checkpoint |
| RF-WORK-05 | El usuario puede aplicar un checkpoint (restore) |
| RF-WORK-06 | An agent-cited local file path must be tappable in the conversation and open in the existing viewer; relative paths resolve from the conversation cwd, while absolute or parent-relative paths may select another worktree after bridge-side canonicalization and sensitive-path validation |

### 4.7 RF-NOTIF: Notificaciones

| ID | Requisito |
|---|---|
| RF-NOTIF-01 | La app recibe push notifications cuando un turno del agente se completa |
| RF-NOTIF-02 | El push navigates directamente al thread correspondiente |
| RF-NOTIF-03 | Las notificaciones duplicadas deben ser deduplicadas: el bridge envia un solo push por fin de turno (el relay no tiene push) y el telefono muestra cada push sellado una sola vez |
| RF-NOTIF-04 | El usuario puede activar/desactivar notificaciones por thread |
| RF-NOTIF-05 | Las notificaciones locales se muestran cuando la app esta en foreground |

### 4.8 RF-SSH: Terminal SSH

| ID | Requisito |
|---|---|
| RF-SSH-01 | El usuario puede conectarse a la PC via SSH |
| RF-SSH-02 | El usuario puede gestionar multiples perfiles SSH (host, user, port, key) |
| RF-SSH-03 | Las claves privadas SSH se almacenan en SecureStore |
| RF-SSH-04 | La terminal emula un terminal ANSI completo (VT100/xterm compatible) |
| RF-SSH-05 | La terminal soporta copy/paste de texto |

### 4.9 RF-MULTI: Multi-agente y multi-proyecto

| ID | Requisito |
|---|---|
| RF-MULTI-01 | El usuario puede configurar multiples proyectos en la misma PC |
| RF-MULTI-02 | Cada proyecto puede usar un agente diferente (Codex, OpenCode, etc.) |
| RF-MULTI-03 | El usuario puede navegar entre proyectos desde el sidebar |
| RF-MULTI-04 | Cada proyecto tiene su propio cwd y configuracion de agente |
| RF-MULTI-05 | El bridge puede ejecutar multiples agentes en paralelo |

---

## 5. Seguridad y criptografia

### 5.1 Primitivas criptograficas

| Primitiva | Uso | Implementacion |
|---|---|---|
| **Ed25519** | Identidad persistente del bridge y del telefono; firma del transcript | `cryptography` + `cryptography_flutter` (nativo iOS/Android) |
| **X25519** | Intercambio de claves efimero para derivacion de sesion | `cryptography` + `cryptography_flutter` |
| **HKDF-SHA256** | Derivacion de clave simetrica desde shared secret X25519 | `cryptography` |
| **AES-256-GCM** | Cifrado autenticado de todos los envelopes | `pointycastle` / `cryptography` |
| **SHA-256** | Fingerprinting de mensajes para deduplicacion | `crypto` (dart:crypto) |

### 5.2 Almacenamiento de material criptografico

| Material | Donde se almacena |
|---|---|
| `phoneIdentityPrivateKey` | `flutter_secure_storage` (Keychain/Keystore) — nunca en SQLite |
| `phoneIdentityPublicKey` | `flutter_secure_storage` |
| `phoneDeviceId` | `flutter_secure_storage` |
| `derivedKey` (sesion actual) | Solo en memoria (`SecureSession`), se deriva en cada handshake |
| `macIdentityPublicKey` (por device) | SQLite cifrado (drift) + `flutter_secure_storage` como backup |
| Claves privadas SSH | `flutter_secure_storage` |

### 5.3 Threat model

| Amenaza | Mitigacion |
|---|---|
| Relay malicioso intercepta mensajes | Los envelopes son E2EE opacos — relay nunca ve plaintext |
| Sockets no autenticados en el relay (cualquiera abre una ruta y se hace pasar por el bridge o por un telefono) | Cada socket responde un challenge con una firma Ed25519 ligada a ruta, host del relay, `routingId`, canal y nonce (no reutilizable). El host debe estar en `UXNAN_HOST_KEYS` y el `routingId` queda ligado al primer host; un telefono debe estar en la lista `allow` del bridge o traer un ticket. Antes (relay Node) bastaban los headers `x-role`/`x-session-id` |
| Ticket de pairing robado (foto del QR) | De un solo uso (el relay lo borra al aceptarlo), vence con la ventana (≤ 15 min; el bridge usa 5), el relay solo guarda su SHA-256, y el `qr_bootstrap` igual exige la ventana abierta en el bridge y completa el handshake E2EE contra la identidad del bridge del QR |
| Telefono revocado sigue conectado por el relay | `bridge/removeTrustedDevice` reenvia `allow` y el relay cierra su canal vivo en el acto (`revoked`, 4010) |
| Telefono revocado sigue conectado por LAN/Tailscale | `bridge/removeTrustedDevice` cierra la conexion viva del telefono en el bridge (`SessionRegistry.forget`), por cualquier ruta, ademas de revocar su confianza; `bridge/disconnectPhone` cierra y conserva la confianza |
| Extranos en el puerto LAN (frames enormes, sockets sin handshake) | Antes del handshake: frames ≤ 64 KiB, 15 s para completarlo, ≤ 16 sockets sin autenticar; despues, frames ≤ 100 MiB y un socket con > 64 MiB sin enviar se cierra (02a §5.9.3) |
| Contenido visible para los servicios de push | Un push va sellado para la clave de push del telefono (X25519 + HKDF-SHA256 + AES-256-GCM, 02a §5.9.5): la pasarela, FCM y APNs ven un token y texto cifrado; en iOS el texto visible es generico |
| Push falsificado o repetido hacia el telefono | Solo quien sabe la clave publica de push del telefono (que viaja solo por E2EE) puede sellar uno que abra; lo que no abre se descarta en silencio, y cada push se muestra una vez (el telefono recuerda sus ultimos 64 ids) |
| Abuso de la pasarela de push | Peticiones firmadas con la identidad Ed25519 del bridge, ventana de reloj de ±5 min, nonce de un solo uso, ≤ 60 pushes/min por bridge y ≤ 30/min por token, sellado ≤ 3 KB; un token muerto se rechaza 30 dias. En el plan gratuito, superar una cuota hace fallar pushes, nunca cobra |
| Token de Cloudflare filtrado | Se usa para la llamada y se descarta; solo con `remember` se guarda en el llavero del sistema. Nunca en archivos, logs (`apiToken` redactado), respuestas, notificaciones ni errores |
| Abuso del relay (inundacion de sockets) | Limites por sala (≤ 32 sockets, ≤ 8 telefonos, frames de control ≤ 64 KiB, 10 s para autenticar); en el plan gratuito superar una cuota hace fallar operaciones, nunca cobra |
| QR escaneado por tercero | TTL de 5 minutos; el QR solo es valido una vez (first-connect wins) |
| MITM en handshake | Firma Ed25519 bilateral; el transcript incluye claves efimeras de ambas partes |
| Replay de mensajes | `seq` monotonico por lado (mensajes con seq <= lastApplied son rechazados) **y** `sessionId`/`seq`/direccion ligados como AAD de AES-GCM: alterar `seq` rompe el tag en vez de pasar un chequeo no autenticado. `lastApplied` solo avanza tras un descifrado exitoso |
| Reflexion de un frame a su propio emisor | La AAD liga un byte de direccion (`0x01` telefono->bridge, `0x02` bridge->telefono); la clave de sesion es compartida por ambos sentidos, asi que sin esto un envelope capturado podia reinyectarse como trafico entrante legitimo |
| Version de protocolo incompatible | `SECURE_PROTOCOL_VERSION` se valida en `clientHello`/`serverHello` y ambos lados rechazan el desajuste; sin eso el gap se manifestaba como "conectado pero nada funciona" (cada frame falla su tag en silencio) |
| Token push exfiltrado | El token se queda en el bridge (`~/.uxnan/push-state.json`) y solo sale dentro de una peticion firmada a la pasarela de push; el relay nunca lo recibe. Con el token solo se puede despertar al telefono con algo que descarta: el contenido necesita su clave de push |
| App comprometida extrae claves | Las claves estan en Keychain/Keystore — no accesibles por codigo fuera de la app |
| Clock manipulation | Tolerancia explicita de 60/90 segundos; expiracion de QR en Unix ms |

---

## 6. Gestion de estado y persistencia

### 6.1 Niveles de persistencia

```
Nivel 1: Memoria (duracion: sesion de la app)
├── SecureSession (clave derivada, seq counters)
├── TurnTimelineSnapshot (estado actual de la timeline)
├── ComposerState (draft en edicion)
└── ConnectionPhase, RecoveryState

Nivel 2: flutter_secure_storage (Keychain / Keystore — durabilidad maxima)
├── PhoneIdentityPrivateKey
├── PhoneIdentityPublicKey
├── PhoneDeviceId
├── TrustedDevice.macIdentityPublicKey (por device)
└── SshPrivateKeys

Nivel 3: SQLite / drift (durabilidad estandar, restaurable)
├── threads
├── messages (historial cacheado)
├── turns (historial cacheado)
├── projects
├── trusted_devices (metadata no-criptografica)
└── composer_drafts

Nivel 4: shared_preferences (preferencias de usuario)
├── onboardingCompleted: bool
├── selectedTheme: String
├── notificationPreferences: JSON
└── lastConnectedMacId: String
```

### 6.2 Estrategia de cache de mensajes

```dart
// MessageRepository mantiene una cache por thread:
// - Cuando el usuario abre un thread, carga los ultimos 50 mensajes de SQLite
// - Al scrollear hacia arriba, carga lotes de 20 en direccion al pasado
// - Los mensajes entrantes en streaming se anaden en memoria y se persisten al completar el turno
// - Al cerrar la app, el estado de la timeline se descarta de memoria
// - Al reabrirla, se recarga desde SQLite

class MessageCachePolicy {
  static const initialLoad = 50;    // mensajes al abrir thread
  static const paginationSize = 20; // mensajes por pagina de historial
  static const maxInMemory = 200;   // maximo en memoria antes de purgar extremo viejo
}
```

### 6.3 Offline support

```
Escenario: usuario abre la app sin conexion
├── SQLite tiene historial previo -> se muestra correctamente
├── ConnectionPhase -> disconnected
├── SyncManager.scheduleBackgroundSync() en loop con backoff
├── ComposerWidget: boton de envio muestra "Se enviara al conectar"
├── Al reconectar -> flush de mensajes encolados + sync del historial
└── Timeline se actualiza con mensajes nuevos desde el bridge
```
