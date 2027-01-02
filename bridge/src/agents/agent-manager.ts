/**
 * Orchestrates agent turns: routes `turn/send` to the right adapter, persists the
 * streamed output to the {@link ThreadStore}, and pushes streaming notifications
 * to connected phones.
 *
 * Source: architecture/02a-system-architecture.md §5.2 / §5.8.
 *
 * FOR-DEV: the agent is currently chosen by a single `defaultAgent`; resolve it
 * per project/thread from the project's AgentConfig once project management lands
 * (src/agents/agent-manager.ts).
 */
import {
  DEFAULT_ACCESS_MODE,
  JsonRpcErrorCode,
  RpcError,
  StreamNotification,
  resolveAccessMode,
  inlineAttachmentsPlainText,
  isStep,
  makeNotification,
  previewStep,
  summarizeTurn,
  type AccessMode,
  type AgentMcpServer,
  type ThreadLiveState,
  type AgentCommand,
  type AgentCommandInvocation,
  type AgentDescriptor,
  type AgentUpdate,
  type AgentId,
  type AgentModel,
  type AgentStreamEvent,
  type ApprovalDecision,
  type ApprovalRequestBlock,
  type GenerateTitleOptions,
  type IAgentAdapter,
  type QuestionRequestBlock,
  type NativeSessionInfo,
  type QueuePausedReason,
  type QueueStateResult,
  type TurnAttachment,
  type TurnInputPart,
  type ApprovalResolvedParams,
  type QuestionResolvedParams,
  type TurnCreatedParams,
  type TurnErrorParams,
  type TurnUsageLimit,
  type ContentBlockParams,
} from '@uxnan/shared';
import { rm } from 'node:fs/promises';
import {
  servedUsageLimit,
  type StoredUsageLimit,
  type ThreadStore,
} from '../conversation/thread-store.js';
import { classifyUsageLimit, readUsageLimitHint } from './usage-limit.js';
import type { Logger } from '../logger.js';
import { buildRecoveryContext, withContextBefore } from '../conversation/transfer-context.js';
import {
  attachmentNote,
  interleaveImages,
  labelMarkers,
  prepareAttachments,
  withNote,
  type PreparedAttachments,
} from './attachments.js';
import { REASONING_KEY } from '../adapters/run-options.js';
import type { ApprovalRequestInfo } from '../adapters/user-input.js';
import {
  approvalBlock,
  blockIdOf,
  errorBlock,
  isRunning,
  questionBlock,
  withProjectPaths,
} from '../adapters/content-blocks.js';
import type { QuestionItem } from '@uxnan/shared';
import type { ViewStore } from '../views/view-store.js';
import { convertViewToolBlock } from '../views/convert-view-block.js';

/** Build the `approval` content block for a tool the agent wants to run. */
function approvalContent(approvalId: string, info: ApprovalRequestInfo): ApprovalRequestBlock {
  const { toolName, input } = info;
  const detail = info.action === undefined ? approvalDetail(input) : '';
  const action = info.action ?? (detail ? `Allow ${toolName}: ${detail}` : `Allow ${toolName}`);
  const t = toolName.toLowerCase();
  const risk =
    t === 'bash' || t === 'write' || t === 'edit' || t.includes('delete') ? 'high' : 'medium';
  return approvalBlock(approvalId, action, { risk, ...(detail ? { detail } : {}) });
}

/** Short human description of a tool's input (command / path) for the card. */
function approvalDetail(input: Record<string, unknown>): string {
  if (!input || typeof input !== 'object') return '';
  for (const key of ['command', 'file_path', 'path', 'url', 'pattern']) {
    const value = input[key];
    if (typeof value === 'string' && value.length > 0) {
      return value.length > 200 ? `${value.slice(0, 200)}…` : value;
    }
  }
  return '';
}

/**
 * The access mode a turn runs in on [adapter]: the conversation's own mode —
 * or [shared], the mode new work starts in, for one that has none — resolved
 * to a mode the agent offers (`resolveAccessMode`), so it is never one its
 * adapter cannot honor. Nothing for an agent that offers no mode.
 */
function accessModeFor(
  adapter: IAgentAdapter,
  stored: AccessMode | undefined,
  shared: AccessMode,
): { accessMode?: AccessMode } {
  const mode = resolveAccessMode(adapter.capabilities.accessModes, stored ?? shared);
  return mode !== undefined ? { accessMode: mode } : {};
}

/** Display metadata + availability for a registered adapter, surfaced by `agent/list`. */
export interface AgentMeta {
  displayName: string;
  available: boolean;
  deprecated?: boolean;
  defaultModel?: string;
}

/**
 * A turn ended. Carries ids and the outcome only: its one consumer is
 * background push, which must never see what was said (`push-service.ts`).
 */
export interface TurnEndInfo {
  threadId: string;
  turnId: string;
  status: 'completed' | 'error';
  /** The reply's text (`completed`) or the error's message (`error`), for a sealed push preview. */
  preview?: string;
}

/** An agent started waiting on the person: it asked for an approval or a question. */
export interface InputRequestInfo {
  threadId: string;
  turnId: string;
  /** The `approvalId` / `questionId` — one notification per request. */
  requestId: string;
  kind: 'approval' | 'question';
  /** The approval's action or the (first) question's text, for a sealed push preview. */
  preview?: string;
}

/** A request an agent asked was answered, or withdrawn, on any client. */
export interface InputResolvedInfo {
  threadId: string;
  requestId: string;
}

export interface AgentManagerOptions {
  store: ThreadStore;
  /** Broadcast a JSON-RPC notification to connected phones. */
  notify: (message: unknown) => void;
  now: () => number;
  logger: Logger;
  defaultAgent: AgentId;
  /**
   * The mode new agent work starts in (`BridgeSettings.accessMode`), read when
   * a conversation starts and for a turn whose conversation has no mode of
   * its own. Absent: `DEFAULT_ACCESS_MODE`.
   */
  accessMode?: () => AccessMode;
  mcpServers?: AgentMcpServer[];
  viewStore?: ViewStore;
  /** Optional hook fired when a turn completes or errors (e.g. push notifications). */
  onTurnEnd?: (info: TurnEndInfo) => void;
  /**
   * Optional hook fired once per approval or question an agent asks — the
   * moment it starts waiting on the person (e.g. a "needs you" push).
   */
  onInputRequested?: (info: InputRequestInfo) => void;
  /**
   * Optional hook fired when such a request is settled — answered here or
   * anywhere, or withdrawn (e.g. taking back a "needs you" push).
   */
  onInputResolved?: (info: InputResolvedInfo) => void;
  /**
   * Optional hook fired whenever the number of turns running across all
   * threads changes (e.g. keeping the machine awake while any runs).
   */
  onActiveTurnsChange?: (activeTurns: number) => void;

  /**
   * Snapshots of the turn's repository before it runs and when it ends, so
   * each turn knows what it changed (`TurnCheckpoints`). Absent: turns carry
   * no changes.
   */
  turnCheckpoints?: TurnCheckpointHooks;
}

/** What the manager tells turn checkpoints (see `TurnCheckpoints`). Never throw. */
export interface TurnCheckpointHooks {
  before(
    threadId: string,
    turnId: string,
    cwd: string | undefined,
    accessMode?: AccessMode,
  ): Promise<void>;
  handOff(threadId: string, fromTurnId: string, toTurnId: string): Promise<void>;
  after(threadId: string, turnId: string): Promise<void>;
}

/** An approval an adapter is waiting on, until a person answers it. */
interface PendingApproval {
  threadId: string;
  /** The turn whose message shows the card; its stored block gets the outcome. */
  turnId: string;
  content: ApprovalRequestBlock;
  resolve: (decision: ApprovalDecision) => void;
}

/** A question an adapter is waiting on, until a person answers it. */
interface PendingQuestion {
  threadId: string;
  turnId: string;
  content: QuestionRequestBlock;
  resolve: (answers: string[][]) => void;
}

export interface SendTurnOptions {
  agentId?: AgentId;
  service?: string;
  effort?: string;
  /** Chosen per-model run-option values keyed by `AgentModelOption.key`. */
  options?: Record<string, string | boolean>;
  /** Inline image attachments delivered to the agent for this turn. */
  attachments?: TurnAttachment[];
  cwd?: string;
  /** The thread's persisted access (approval) mode, applied to this turn. */
  accessMode?: AccessMode;
  /**
   * Invoke an advertised agent command instead of free-form text. Resolved here
   * to the final prompt (expanded custom template, or the CLI's native
   * `/name args` form) before the adapter runs; the command form is what's
   * persisted to history. See {@link AgentCommandInvocation}.
   */
  command?: AgentCommandInvocation;
  /**
   * What to do when a turn is already in flight: `true` queue it explicitly,
   * `false` reject with `AgentBusy`, absent queue it anyway. See
   * `TurnSendParams.queue` — queueing is the default because the bridge can only
   * drive one turn per thread.
   */
  queue?: boolean;
  /**
   * The sender's id for this message: echoed on `stream/turn/created` so it
   * can match its own bubble, and kept with the turn so a retry under the same
   * id answers with that turn instead of running the prompt again.
   */
  clientTurnId?: string;
  /**
   * The Uxnan Desktop that sent the turn (its local client id), when one did:
   * the turn runs with that desktop's tools, so a chat in one desktop window
   * drives its own browser and terminals even while another desktop profile is
   * attached. A turn from anywhere else gets the longest-attached desktop's.
   */
  desktopClient?: string;
}

/**
 * What an adapter is handed for a turn's message: the prompt text, its ordered
 * parts when it carries inline images, and the command invocation with its
 * arguments labelled.
 */
interface ResolvedTurnPrompt {
  text: string;
  input?: TurnInputPart[];
  command?: AgentCommandInvocation;
}

/** Outcome of {@link AgentManager.sendTurn} — mirrors `TurnSendResult`. */
export interface SendTurnResult {
  turnId: string;
  /** True when the turn was queued behind an in-flight one instead of starting. */
  queued?: boolean;
  /** 1-based place in the queue when `queued` (1 = runs next). */
  queuePosition?: number;
}

/**
 * A turn waiting for the thread's in-flight turn to end. The user message is
 * already persisted (status `queued`); what lives here is the run context the
 * adapter will need, FROZEN at queue time — the model, effort, access mode and
 * attachments the user had in front of them when they wrote it, not whatever is
 * selected minutes later when it finally runs.
 */
interface QueuedTurn {
  turnId: string;
  assistantMessageId: string;
  /** The prompt text as sent (empty for a command-only / image-only turn). */
  userText: string;
  options: SendTurnOptions;
}

/**
 * How many turns one thread may hold in its queue. A cap keeps a runaway sender
 * from burning through the model's context with messages the agent will read as
 * one long, contradictory instruction list.
 */
const QUEUE_LIMIT = 10;

/** How long a model list is reused to fill a turn's default run options. */
const MODELS_SEEN_TTL_MS = 5 * 60 * 1000;

/**
 * How long streamed prose may wait to be sent as one notification, and how much
 * may accumulate before it is sent regardless.
 *
 * 25 ms sits where the measured burstiness pays off without being felt: on a
 * real recording of 911 deltas it cut 911 notifications to 244 (3.7x), against
 * 2.4x at 10 ms and 5.0x at 40 ms. The window is the worst case a character can
 * wait — well under the ~100 ms at which a person notices a pause, and under
 * the phone's own render coalescing window.
 */
const DELTA_BATCH_WINDOW_MS = 25;
const DELTA_BATCH_MAX_CHARS = 512;

/** One turn's prose waiting to be sent, and the timer that will send it. */
interface PendingText {
  threadId: string;
  messageId: string;
  text: string;
  timer: ReturnType<typeof setTimeout>;
}

export class AgentManager {
  readonly #adapters = new Map<AgentId, IAgentAdapter>();
  readonly #meta = new Map<AgentId, AgentMeta>();
  readonly #updates = new Map<AgentId, AgentUpdate>();
  /** The last model list each agent gave, for {@link AgentManager.#withDefaults}. */
  readonly #modelsSeen = new Map<AgentId, { models: AgentModel[]; at: number }>();
  readonly #started = new Set<AgentId>();
  readonly #assistantByTurn = new Map<string, string>();
  /** The folder each thread's agent last ran in, to show block paths from it. */
  readonly #cwdByThread = new Map<string, string>();
  /** threadId → agent driving it, so we can read its native session id on completion. */
  readonly #agentByThread = new Map<string, AgentId>();
  /** threadId → in-flight turn id, so an approval reply can name the turn it answers. */
  readonly #activeTurnByThread = new Map<string, string>();
  /** `turn/send`s being accepted, by thread and `clientTurnId` ({@link sendTurn}). */
  readonly #sending = new Map<string, Promise<SendTurnResult>>();
  /**
   * threadId → turns waiting for the in-flight one, in run order. LIVE state:
   * it is not rebuilt after a bridge restart, which is why `queued` turns left
   * on disk are cancelled at startup (see `ThreadStore.cancelOrphanedQueuedTurns`)
   * rather than stranded.
   */
  readonly #queueByThread = new Map<string, QueuedTurn[]>();
  /**
   * threadId → why draining is held. Set when a turn is stopped by the user or
   * fails WHILE something is queued: firing the follow-ups at an agent the user
   * just stopped (or that just broke) is the one outcome nobody wants, so the
   * queue waits for an explicit `resumeQueue`/`clearQueue`.
   */
  readonly #queuePausedByThread = new Map<string, QueuePausedReason>();
  /** run id → temp attachment dir to remove once the run ends (best-effort). */
  readonly #attachmentDirByTurn = new Map<string, string>();
  /**
   * A message the agent takes into its running turn (steering) becomes a turn
   * of its own inside the same agent run (`#handOff`): what the agent says from
   * then on answers it, so it is shown under it. The adapter keeps naming the
   * run by the id it started with; this maps that run id to the turn now
   * showing its output, and {@link #runOfTurn} back. A run never steered has
   * no entry — its id is its turn's.
   */
  readonly #turnOfRun = new Map<string, string>();
  readonly #runOfTurn = new Map<string, string>();
  /** run id → the turn each of its steps (`blockId`) was first shown in, so a
   *  step that settles after a hand-off updates its row where it started
   *  instead of appearing again under the new message. */
  readonly #stepsOfRun = new Map<string, Map<string, string>>();
  /** turnId → the prose streamed so far while it runs: the text a turn ended
   *  by a hand-off reports, known without waiting on the store. */
  readonly #textOfTurn = new Map<string, string>();
  /**
   * threadId → the approvals and questions its agent is waiting on right now,
   * whoever raised them (the Claude hook, Codex, an adapter's own block). While
   * one is open a follow-up is not handed into the run: the turn holding the
   * card must stay the running one, or no client would still offer to answer
   * it and the agent would wait forever. The follow-up queues instead.
   */
  readonly #awaitingInput = new Map<string, Set<string>>();
  /**
   * A mid-turn delivery in flight per thread. The run's own end waits for it
   * (see {@link #onEvent}): an agent that ACCEPTS the message just as its run
   * finishes answers it inside that run, so the hand-off has to land before
   * the end is booked — otherwise the message is queued as never taken and
   * the agent runs it a second time.
   */
  readonly #steerInFlight = new Map<string, Promise<unknown>>();
  /**
   * The steps (by `blockId`) the agent of each run is inside right now: a
   * command, a tool, a subagent that started, has not settled, and that the
   * agent waits for. A queued message goes to the agent once the last one
   * settles (see {@link #deliverAtPause}) — never while one runs, so it stays
   * editable however long a step takes. Work that goes on without the agent is
   * not here: what a subagent runs inside itself (the step that launched it
   * holds the agent for as long as it waits), and a step still running when the
   * agent goes on writing or ends its reply ({@link #leaveStepsBehind}).
   */
  readonly #runningStepsOfRun = new Map<string, Set<string>>();
  /**
   * Runs whose agent finished its reply and waits for work it left running
   * (`turn_waiting`): it is inside no step and may not enter one for hours, so
   * a queued message goes to it at once instead of waiting for a step to end.
   */
  readonly #waitingRuns = new Set<string>();
  /** Deliveries waiting for a run's running steps to settle (or its end). */
  readonly #stepWaiters = new Map<string, Array<() => void>>();
  /** The queued turn being handed to the running agent now, per thread. */
  readonly #deliveringByThread = new Map<string, string>();
  /**
   * Threads where a step ended while a delivery was still being placed (its
   * hand-off persisting): a pause that delivery did not use. Taken as soon as
   * it is placed ({@link #retryMissedPause}) — otherwise the next queued
   * message waited for a later step end, or the end of the run.
   */
  readonly #missedPause = new Set<string>();
  /**
   * A queued turn the person sent NOW while the agent worked (`queue/sendNow`):
   * the running turn is being stopped for it, and when it stops this message
   * runs next instead of the queue pausing.
   */
  readonly #sendNextAfterStop = new Map<string, string>();
  /** approvalId → a pending approval an adapter asked for ({@link requestApproval});
   * one map, so a single `respondApproval` call resolves any of them. The
   * resolver takes the user's `ApprovalDecision`; the adapter translates that
   * into the wire shape its protocol expects. Nothing here runs on a clock: an
   * entry leaves only when a person answers, the agent withdraws the request,
   * or the run that asked ends ({@link #forgetRun}). */
  readonly #pendingApprovals = new Map<string, PendingApproval>();
  #approvalSeq = 0;
  /** questionId → a pending question (the agent's ask-the-user tool); resolves
   * with the chosen answers per question, or `[]` when skipped or withdrawn.
   * Same life as {@link #pendingApprovals}. */
  readonly #pendingQuestions = new Map<string, PendingQuestion>();
  #questionSeq = 0;
  readonly #options: AgentManagerOptions;

  constructor(options: AgentManagerOptions) {
    this.#options = options;
    this.#mcpServers = options.mcpServers ?? [];
    this.#viewStore = options.viewStore;
  }

  register(adapter: IAgentAdapter, meta?: Partial<AgentMeta>): void {
    // The adapter it replaces (the CLI appeared or moved) lets go of what it
    // still holds — idle resident processes, a server per folder — instead of
    // leaving them running with nothing to drive them. Never while it serves a
    // turn: `AgentInstalls` only replaces an adapter with no active work.
    const previous = this.#adapters.get(adapter.agentId);
    if (previous && previous !== adapter) void previous.stop().catch(() => undefined);
    this.#adapters.set(adapter.agentId, adapter);
    // An adapter registered in place of another (the CLI appeared or moved) has
    // not run yet: the id's started marker belongs to the one it replaces, so
    // this instance gets its own `start` on its first turn.
    this.#started.delete(adapter.agentId);
    this.#meta.set(adapter.agentId, {
      displayName: meta?.displayName ?? adapter.agentId,
      available: meta?.deprecated === true ? false : (meta?.available ?? true),
      ...(meta?.deprecated === true ? { deprecated: true } : {}),
      ...(meta?.defaultModel !== undefined ? { defaultModel: meta.defaultModel } : {}),
    });
    adapter.onEvent((event) => {
      void this.#onEvent(event);
    });
  }

  hasAdapter(agentId: AgentId): boolean {
    return this.#adapters.has(agentId);
  }

  /** Record that an agent's CLI appeared or disappeared (`AgentInstalls`). */
  setAvailable(agentId: AgentId, available: boolean): void {
    const meta = this.#meta.get(agentId);
    if (meta && meta.deprecated !== true) meta.available = available;
  }

  /** What `AgentUpdates` knows of an agent's CLI, shown on the agent list. */
  setUpdate(agentId: AgentId, update: AgentUpdate | undefined): void {
    if (update) this.#updates.set(agentId, update);
    else this.#updates.delete(agentId);
  }

  /** Whether a turn of [agentId] is running right now, on any thread. */
  hasActiveWork(agentId: AgentId): boolean {
    for (const threadId of this.#activeTurnByThread.keys()) {
      if (this.#agentByThread.get(threadId) === agentId) return true;
    }
    return false;
  }

  /** Whether the agent's binary resolved (its CLI is installed/usable). */
  isAvailable(agentId: AgentId): boolean {
    return this.#meta.get(agentId)?.available ?? false;
  }

  /** Whether this adapter is retained only for legacy inspection. */
  isDeprecated(agentId: AgentId): boolean {
    return this.#meta.get(agentId)?.deprecated === true;
  }

  /** Registered agents the phone can pick, with capabilities + availability. */
  listAgents(): AgentDescriptor[] {
    return [...this.#adapters.values()].map((adapter) => {
      const meta = this.#meta.get(adapter.agentId);
      const update = this.#updates.get(adapter.agentId);
      return {
        agentId: adapter.agentId,
        displayName: meta?.displayName ?? adapter.agentId,
        available: meta?.deprecated === true ? false : (meta?.available ?? true),
        capabilities: adapter.capabilities,
        ...(meta?.deprecated === true ? { deprecated: true } : {}),
        ...(meta?.defaultModel !== undefined ? { defaultModel: meta.defaultModel } : {}),
        ...(update && meta?.available !== false ? { update } : {}),
      };
    });
  }

  /**
   * The access modes an agent offers (`capabilities.accessModes`); empty for
   * an agent that offers none or is not registered.
   */
  accessModesOf(agentId: AgentId): AccessMode[] {
    return [...(this.#adapters.get(agentId)?.capabilities.accessModes ?? [])];
  }

  /**
   * The mode a new conversation with this agent starts in: the shared
   * `accessMode` setting, resolved to one the agent offers. Undefined for an
   * agent that offers none.
   */
  startingAccessModeOf(agentId: AgentId): AccessMode | undefined {
    const adapter = this.#adapters.get(agentId);
    return adapter
      ? resolveAccessMode(adapter.capabilities.accessModes, this.#sharedAccessMode())
      : undefined;
  }

  /** The shared mode new agent work starts in. */
  #sharedAccessMode(): AccessMode {
    return this.#options.accessMode?.() ?? DEFAULT_ACCESS_MODE;
  }

  /** The bridge's configured default agent. */
  get defaultAgent(): AgentId {
    return this.#options.defaultAgent;
  }

  /** Models the given agent's CLI reports (empty if it can't enumerate them). */
  async getModels(agentId: AgentId): Promise<AgentModel[]> {
    if (this.#meta.get(agentId)?.deprecated === true) return [];
    const adapter = this.#adapters.get(agentId);
    if (!adapter?.listModels) return [];
    try {
      const models = await adapter.listModels();
      if (models.length > 0) this.#modelsSeen.set(agentId, { models, at: this.#options.now() });
      return models;
    } catch {
      return [];
    }
  }

  /**
   * The turn's run options with every knob nobody picked set to the default
   * the model advertises — so the level a picker shows as the default is the
   * one the turn runs at, whatever the CLI's own configuration would choose.
   * A knob with no advertised default stays unset: the agent's own applies.
   */
  async #withDefaults(agentId: AgentId, options: SendTurnOptions): Promise<SendTurnOptions> {
    const seen = this.#modelsSeen.get(agentId);
    const fresh = seen && this.#options.now() - seen.at < MODELS_SEEN_TTL_MS;
    const models = fresh ? seen.models : await this.getModels(agentId);
    const model =
      (options.service !== undefined ? modelFor(models, options.service) : undefined) ??
      (options.service === undefined ? models.find((m) => m.isDefault) : undefined);
    const chosen = { ...(options.options ?? {}) };
    let filled = false;
    for (const option of model?.options ?? []) {
      if (option.default === undefined || chosen[option.key] !== undefined) continue;
      // The legacy flat `effort` is a choice too.
      if (option.key === REASONING_KEY && options.effort) continue;
      chosen[option.key] = option.default;
      filled = true;
    }
    return filled ? { ...options, options: chosen } : options;
  }

  /**
   * Special ("slash") commands the given agent exposes — control commands it can
   * run headless plus custom prompt-template commands scanned from `cwd`/user
   * config (empty when the agent advertises none). Never throws: discovery is
   * best-effort so a failing scan degrades to no commands, not a broken palette.
   */
  async getCommands(agentId: AgentId, cwd?: string): Promise<AgentCommand[]> {
    if (this.#meta.get(agentId)?.deprecated === true) return [];
    const adapter = this.#adapters.get(agentId);
    if (!adapter?.listCommands) return [];
    try {
      return await adapter.listCommands(cwd);
    } catch {
      return [];
    }
  }

  /**
   * Every available agent's own sessions in a folder, each read through its
   * CLI (`IAgentAdapter.listNativeSessions`), all at once and each bounded by
   * {@link SESSION_LIST_TIMEOUT_MS} so one slow CLI never holds the others.
   * An agent whose CLI cannot list its sessions is named in `unlisted`; one
   * that fails to answer simply lists nothing.
   */
  async listAgentSessions(
    cwd: string,
    only?: AgentId,
  ): Promise<{
    lists: { agentId: AgentId; sessions: NativeSessionInfo[] }[];
    unlisted: AgentId[];
  }> {
    const unlisted: AgentId[] = [];
    const pending: Promise<{ agentId: AgentId; sessions: NativeSessionInfo[] }>[] = [];
    for (const adapter of this.#adapters.values()) {
      const { agentId } = adapter;
      if (only !== undefined && agentId !== only) continue;
      if (agentId === 'echo' || !this.isAvailable(agentId) || this.isDeprecated(agentId)) continue;
      if (!adapter.listNativeSessions) {
        unlisted.push(agentId);
        continue;
      }
      const list = adapter.listNativeSessions(cwd);
      pending.push(
        withTimeout(list, SESSION_LIST_TIMEOUT_MS)
          .then((sessions) => ({ agentId, sessions: sessions ?? [] }))
          .catch((err: unknown) => {
            this.#options.logger.warn(
              `listing ${agentId} sessions failed: ${err instanceof Error ? err.message : String(err)}`,
            );
            return { agentId, sessions: [] };
          }),
      );
    }
    return { lists: await Promise.all(pending), unlisted };
  }

  /**
   * Name one of an agent's own sessions from its opening exchange — the same
   * errand as naming a conversation (`IAgentAdapter.generateTitle`, one layer),
   * for a session that has no title of its own. `undefined` when the agent
   * cannot, is not installed, or produced nothing usable.
   */
  async generateSessionTitle(
    agentId: AgentId,
    options: GenerateTitleOptions,
  ): Promise<string | undefined> {
    const adapter = this.#adapters.get(agentId);
    if (!adapter?.generateTitle || !this.isAvailable(agentId)) return undefined;
    return adapter.generateTitle(options);
  }

  /**
   * Resolve an {@link AgentCommandInvocation} to the prompt text the agent runs:
   * a custom prompt-template command is expanded by the adapter; a native
   * control command becomes the CLI's `/name args` form (Claude Code / ACP
   * agents interpret it directly). Falls back to the native form when expansion
   * is unavailable or fails, so a command never hard-fails a turn.
   */
  async #resolveCommandText(
    adapter: IAgentAdapter,
    command: AgentCommandInvocation,
    cwd?: string,
  ): Promise<string> {
    const args = command.args?.trim();
    if (adapter.expandCommand) {
      try {
        return await adapter.expandCommand(command.name, args || undefined, cwd);
      } catch (err) {
        this.#options.logger.warn(
          `command expansion failed for '${command.name}': ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return args && args.length > 0 ? `/${command.name} ${args}` : `/${command.name}`;
  }

  /** The `/name args` form of a command, shown in history instead of its expansion. */
  #commandDisplay(command: AgentCommandInvocation): string {
    const args = command.args?.trim();
    return args && args.length > 0 ? `/${command.name} ${args}` : `/${command.name}`;
  }

  /**
   * Start a turn: persist the user message, drive the adapter, return the turn
   * id — **or queue it** when the thread already has a turn in flight (or a
   * non-empty queue). Queueing is what the agent CLIs do when you type a
   * follow-up while they work, and here it is also the only safe answer: the
   * bridge drives one turn per thread: the one-shot agent resumes its own
   * session per turn (`claude -p --resume`), the resident-process agents (pi,
   * antigravity) read one turn at a time from stdin, and the server-backed ones
   * serialize prompts per session — so a concurrent second turn would either put
   * two CLI processes on one session or write into a turn already running.
   */
  async sendTurn(
    threadId: string,
    userText: string,
    options: SendTurnOptions = {},
  ): Promise<SendTurnResult> {
    const { clientTurnId } = options;
    if (clientTurnId === undefined) return this.#sendTurnOnce(threadId, userText, options);
    // Idempotent per `clientTurnId`: a client whose reply was lost (a dropped
    // socket, an app closed mid-send) sends the same message again with the
    // same id, and gets the turn it already made — never a second run of the
    // prompt. One in flight is shared; one already stored is answered from
    // the store, which keeps the id with the turn across restarts.
    const key = `${threadId}\u0000${clientTurnId}`;
    const inFlight = this.#sending.get(key);
    if (inFlight) return inFlight;
    const accepted = await this.#options.store.acceptedTurn(threadId, clientTurnId);
    if (accepted) return this.#acceptedResult(threadId, accepted);
    const again = this.#sending.get(key);
    if (again) return again;
    const sending = this.#sendTurnOnce(threadId, userText, options).finally(() =>
      this.#sending.delete(key),
    );
    this.#sending.set(key, sending);
    return sending;
  }

  /** What a repeated `turn/send` is told: the turn as it stands now. */
  #acceptedResult(threadId: string, accepted: { turnId: string; status: string }): SendTurnResult {
    if (accepted.status !== 'queued') return { turnId: accepted.turnId };
    const position = this.#queue(threadId).findIndex((q) => q.turnId === accepted.turnId);
    return position < 0
      ? { turnId: accepted.turnId, queued: true }
      : { turnId: accepted.turnId, queued: true, queuePosition: position + 1 };
  }

  async #sendTurnOnce(
    threadId: string,
    userText: string,
    options: SendTurnOptions,
  ): Promise<SendTurnResult> {
    const agentId = options.agentId ?? this.#options.defaultAgent;
    if (this.#meta.get(agentId)?.deprecated === true) {
      throw new RpcError(
        JsonRpcErrorCode.AgentNotRunning,
        `agent '${agentId}' is deprecated and cannot run new turns`,
      );
    }
    const adapter = this.#adapters.get(agentId);
    if (!adapter) {
      throw new RpcError(
        JsonRpcErrorCode.AgentNotRunning,
        `no adapter registered for agent '${agentId}'`,
      );
    }
    // Its files are being replaced: a CLI started now could be half of each.
    if (this.#updates.get(agentId)?.phase === 'updating') {
      throw new RpcError(
        JsonRpcErrorCode.AgentBusy,
        `${this.#meta.get(agentId)?.displayName ?? agentId} is being updated; send it again in a moment.`,
        { reason: 'updating' },
      );
    }

    options = await this.#withDefaults(agentId, options);
    const attachments = options.attachments ?? [];
    // A command invocation carries no free-form text: show the command (`/name
    // args`), not its expansion, in history — the expanded prompt can be large.
    const commandDisplay = options.command ? this.#commandDisplay(options.command) : undefined;
    // Persist a faithful user message (no temp paths): the command form or the
    // original text. Its images are kept with it (`Message.attachments`), so an
    // image-only message is its images, not a placeholder sentence.
    const persistText = commandDisplay ?? userText;

    // A queue that is merely PAUSED still queues: draining is held, so starting
    // this turn now would run it ahead of messages the user sent earlier.
    const queue = this.#queue(threadId);
    if (this.#activeTurnByThread.has(threadId) || queue.length > 0) {
      return this.#enqueueTurn(threadId, agentId, persistText, userText, options);
    }

    const started = await this.#options.store.startTurn(
      threadId,
      persistText,
      this.#options.now(),
      attachments,
      options.clientTurnId,
    );
    await this.#announceTurn(threadId, started.turnId, options.clientTurnId);
    await this.#runTurn(threadId, agentId, adapter, {
      turnId: started.turnId,
      assistantMessageId: started.assistantMessageId,
      userText,
      options,
    });
    return { turnId: started.turnId };
  }

  /**
   * Tell every client a user turn now exists — with the user's message — before
   * anything about its answer is sent. This is what lets a client show a
   * message another client typed, in its place, instead of discovering the
   * prompt only after the reply (architecture/02a §5.8.16). Best-effort: a
   * failure to read the turn back must not fail the send.
   */
  async #announceTurn(threadId: string, turnId: string, clientTurnId?: string): Promise<void> {
    try {
      // As a page serves it: one shape for a turn wherever a client gets it.
      const turn = summarizeTurn(await this.#options.store.getTurn(turnId));
      this.#options.notify(
        makeNotification(StreamNotification.TurnCreated, {
          threadId,
          turn,
          ...(clientTurnId !== undefined ? { clientTurnId } : {}),
        } satisfies TurnCreatedParams),
      );
    } catch (err) {
      this.#options.logger.warn(`could not announce turn ${turnId}: ${String(err)}`);
    }
  }

  #openInput(threadId: string, id: string): void {
    let open = this.#awaitingInput.get(threadId);
    if (!open) this.#awaitingInput.set(threadId, (open = new Set()));
    open.add(id);
  }

  #closeInput(threadId: string, id: string): void {
    const open = this.#awaitingInput.get(threadId);
    open?.delete(id);
    if (open?.size === 0) this.#awaitingInput.delete(threadId);
  }

  /**
   * A pending approval ends: the adapter gets [decision] at once, the stored
   * card is written over with its outcome (so a client that missed the
   * notification converges from `turn/list`), and then every client retires
   * its card. [withdrawn] — no person answered (the agent settled it itself,
   * or the run that asked ended).
   */
  async #settleApproval(
    approvalId: string,
    decision: ApprovalDecision,
    withdrawn: boolean,
  ): Promise<void> {
    const pending = this.#pendingApprovals.get(approvalId);
    if (!pending) return;
    this.#pendingApprovals.delete(approvalId);
    this.#closeInput(pending.threadId, approvalId);
    pending.resolve(decision);
    const outcome = { decision, ...(withdrawn ? { withdrawn: true } : {}) };
    await this.#storeOutcome(pending.threadId, pending.turnId, { ...pending.content, outcome });
    this.#announceApproval(pending.threadId, approvalId, decision, withdrawn);
  }

  /** Every client retires its card for [approvalId]. */
  #announceApproval(
    threadId: string,
    approvalId: string,
    decision: ApprovalDecision,
    withdrawn = false,
  ): void {
    this.#closeInput(threadId, approvalId);
    this.#options.notify(
      makeNotification(StreamNotification.ApprovalResolved, {
        threadId,
        approvalId,
        decision,
        ...(withdrawn ? { withdrawn: true } : {}),
      } satisfies ApprovalResolvedParams),
    );
    this.#options.onInputResolved?.({ threadId, requestId: approvalId });
  }

  /** A pending question ends — same steps as {@link #settleApproval}. */
  async #settleQuestion(
    questionId: string,
    answers: string[][],
    withdrawn: boolean,
  ): Promise<void> {
    const pending = this.#pendingQuestions.get(questionId);
    if (!pending) return;
    this.#pendingQuestions.delete(questionId);
    this.#closeInput(pending.threadId, questionId);
    pending.resolve(answers);
    const outcome = { answers, ...(withdrawn ? { withdrawn: true } : {}) };
    await this.#storeOutcome(pending.threadId, pending.turnId, { ...pending.content, outcome });
    this.#options.notify(
      makeNotification(StreamNotification.QuestionResolved, {
        threadId: pending.threadId,
        questionId,
        skipped: answers.every((chosen) => chosen.length === 0),
        answers,
        ...(withdrawn ? { withdrawn: true } : {}),
      } satisfies QuestionResolvedParams),
    );
    this.#options.onInputResolved?.({ threadId: pending.threadId, requestId: questionId });
  }

  /** Writes a settled request card over its pending form in the stored turn.
   *  Best-effort: the live notification still goes out if the write fails. */
  async #storeOutcome(threadId: string, turnId: string, settled: unknown): Promise<void> {
    try {
      await this.#options.store.settleStep(threadId, turnId, settled, this.#options.now());
    } catch (err) {
      this.#options.logger.warn(`could not store a request's outcome: ${String(err)}`);
    }
  }

  /** The run on [threadId] ended: nothing waits on its requests any more.
   *  Each is withdrawn — its adapter is released and every client retires it. */
  async #withdrawRequests(threadId: string): Promise<void> {
    const approvals = [...this.#pendingApprovals]
      .filter(([, p]) => p.threadId === threadId)
      .map(([id]) => this.#settleApproval(id, 'reject', true));
    const questions = [...this.#pendingQuestions]
      .filter(([, p]) => p.threadId === threadId)
      .map(([id]) => this.#settleQuestion(id, [], true));
    await Promise.all([...approvals, ...questions]);
  }

  /** Persists a turn as `queued` and parks it behind the in-flight one. */
  async #enqueueTurn(
    threadId: string,
    agentId: AgentId,
    persistText: string,
    userText: string,
    options: SendTurnOptions,
  ): Promise<SendTurnResult> {
    if (options.queue === false) {
      throw new RpcError(
        JsonRpcErrorCode.AgentBusy,
        'a turn is already in flight on this thread; retry without `queue: false` to queue it',
      );
    }
    const queue = this.#queue(threadId);
    if (queue.length >= QUEUE_LIMIT) {
      throw new RpcError(
        JsonRpcErrorCode.AgentBusy,
        `the thread's message queue is full (${QUEUE_LIMIT})`,
      );
    }
    const queued = await this.#options.store.queueTurn(
      threadId,
      persistText,
      this.#options.now(),
      options.attachments ?? [],
      options.clientTurnId,
    );
    await this.#announceTurn(threadId, queued.turnId, options.clientTurnId);
    // The agent is recorded now so a `turn/cancel` for this queued turn — and any
    // later cancel on the thread — reaches the right adapter even if it is the
    // first thing this thread ever ran.
    this.#agentByThread.set(threadId, agentId);
    const entry: QueuedTurn = {
      turnId: queued.turnId,
      assistantMessageId: queued.assistantMessageId,
      userText,
      options: { ...options, agentId },
    };

    // Every message sent while the agent works waits here, where the person
    // can still edit, cancel or send it now. An agent that takes input
    // mid-turn gets it when the step it is in ends ({@link #deliverAtPause});
    // any other, when its turn ends.
    queue.push(entry);
    this.#notifyQueue(threadId);
    // The turn it was queued behind may have ended while this message was
    // being stored and offered to it — its end found the queue empty. Nothing
    // else would ever start it. And an agent waiting for work it left running
    // ends no step this message could go in at: it goes now.
    const activeTurnId = this.#activeTurnByThread.get(threadId);
    if (activeTurnId === undefined) void this.#drainQueue(threadId);
    else if (this.#waitingRuns.has(this.#runOfTurn.get(activeTurnId) ?? activeTurnId)) {
      void this.#deliverAtPause(threadId);
    }
    return { turnId: queued.turnId, queued: true, queuePosition: queue.length };
  }

  /**
   * Hand the first queued message to the running agent at a pause, the way a
   * CLI takes what you type while it works: when the step the agent was in (a
   * command, a tool, a subagent) ends and none is left running, it reads the
   * message before it goes on. Until that moment the message is an ordinary
   * queued one — editable, cancellable, sendable now — however long the step
   * takes, even if it hangs. An agent that finished its reply and waits for
   * work it left running is at a pause too ({@link #waitingRuns}). From the
   * hand-off until the agent takes it, it
   * stays in the queue marked as being delivered, no longer cancellable; then
   * it is placed where it was taken and the run goes on under it
   * ({@link #handOff}).
   *
   * Only ever the FIRST queued message, one at a time, so the order holds; and
   * never while the queue is paused (the person stopped the agent, or it
   * broke), the agent waits on an answer, the thread runs another agent, or a
   * message sent now is stopping the run. A message that meets no step end
   * before the turn ends (the agent was only writing) runs as the next turn.
   * Any refusal or failure leaves it queued, so it is never lost.
   */
  async #deliverAtPause(threadId: string): Promise<void> {
    if (this.#deliveringByThread.has(threadId) || this.#steerInFlight.has(threadId)) {
      this.#missedPause.add(threadId);
      return;
    }
    if (this.#queuePausedByThread.has(threadId) || this.#awaitingInput.has(threadId)) return;
    if (this.#sendNextAfterStop.has(threadId)) return;
    const activeTurnId = this.#activeTurnByThread.get(threadId);
    if (activeTurnId === undefined) return;
    const runId = this.#runOfTurn.get(activeTurnId) ?? activeTurnId;
    if (this.#insideStep(runId)) return;
    const entry = this.#queueByThread.get(threadId)?.[0];
    if (!entry) return;
    const agentId = entry.options.agentId ?? this.#options.defaultAgent;
    if (agentId !== this.#agentByThread.get(threadId)) return;
    const adapter = this.#adapters.get(agentId);
    if (!adapter || adapter.capabilities.steering !== true || !adapter.steerTurn) return;
    this.#deliveringByThread.set(threadId, entry.turnId);
    this.#notifyQueue(threadId);
    try {
      await this.#steer(threadId, adapter, entry);
    } finally {
      if (this.#deliveringByThread.get(threadId) === entry.turnId) {
        this.#deliveringByThread.delete(threadId);
        this.#notifyQueue(threadId);
      }
      this.#retryMissedPause(threadId);
    }
  }

  /** Takes a pause that came while a delivery was in flight, once none is. */
  #retryMissedPause(threadId: string): void {
    if (this.#deliveringByThread.has(threadId) || this.#steerInFlight.has(threadId)) return;
    if (this.#missedPause.delete(threadId)) void this.#deliverAtPause(threadId);
  }

  /** Records whether step [stepId] of run [runId] is running, waking a
   *  delivery waiting on the run once none is. */
  #trackStep(runId: string, stepId: string, running: boolean): void {
    let steps = this.#runningStepsOfRun.get(runId);
    if (running) {
      if (!steps) this.#runningStepsOfRun.set(runId, (steps = new Set()));
      steps.add(stepId);
      return;
    }
    steps?.delete(stepId);
    if ((steps?.size ?? 0) === 0) this.#wakeStepWaiters(runId);
  }

  /** The agent of run [runId] writes again, or finished its reply: it waits for
   *  none of the steps still running (Codex goes on beside a command it left
   *  running). */
  #leaveStepsBehind(runId: string): void {
    if (this.#runningStepsOfRun.delete(runId)) this.#wakeStepWaiters(runId);
  }

  /** Whether the agent itself is inside a step of run [runId]. */
  #insideStep(runId: string): boolean {
    return (this.#runningStepsOfRun.get(runId)?.size ?? 0) > 0;
  }

  #wakeStepWaiters(runId: string): void {
    const waiters = this.#stepWaiters.get(runId);
    this.#stepWaiters.delete(runId);
    for (const wake of waiters ?? []) wake();
  }

  /** Resolves once run [runId] is inside no step — or its end arrived. */
  #stepsSettled(runId: string): Promise<void> {
    if (!this.#insideStep(runId)) return Promise.resolve();
    return new Promise((resolve) => {
      const waiters = this.#stepWaiters.get(runId) ?? [];
      waiters.push(resolve);
      this.#stepWaiters.set(runId, waiters);
    });
  }

  /**
   * Hands [entry] to the running turn — the part {@link #tryDeliverMidTurn}
   * and {@link sendQueuedNow} share. Returns whether the agent took it; any
   * refusal leaves the caller to keep it queued.
   */
  async #steer(threadId: string, adapter: IAgentAdapter, entry: QueuedTurn): Promise<boolean> {
    const attempt = this.#attemptSteer(threadId, adapter, entry);
    this.#steerInFlight.set(threadId, attempt);
    try {
      return await attempt;
    } finally {
      if (this.#steerInFlight.get(threadId) === attempt) this.#steerInFlight.delete(threadId);
      this.#retryMissedPause(threadId);
    }
  }

  async #attemptSteer(
    threadId: string,
    adapter: IAgentAdapter,
    entry: QueuedTurn,
  ): Promise<boolean> {
    if (adapter.capabilities.steering !== true || !adapter.steerTurn) return false;
    if (this.#awaitingInput.has(threadId)) return false;
    const activeTurnId = this.#activeTurnByThread.get(threadId);
    if (!activeTurnId) return false;
    // The adapter knows the run by the id it started with, which a previous
    // hand-off may have moved to a later turn.
    const runId = this.#runOfTurn.get(activeTurnId) ?? activeTurnId;

    // The turn's own text still needs the command/attachment resolution a
    // normal turn gets, so a steered `/command` or image behaves identically.
    let prompt: ResolvedTurnPrompt;
    try {
      prompt = await this.#resolveTurnText(adapter, entry, runId);
    } catch (err) {
      this.#options.logger.warn(`could not prepare a mid-turn message: ${String(err)}`);
      return false;
    }

    let taken = false;
    try {
      const { attachments: _attachments, ...steered } = entry.options;
      taken = await adapter.steerTurn({
        ...steered,
        threadId,
        turnId: entry.turnId,
        activeTurnId: runId,
        text: prompt.text,
        ...(prompt.input !== undefined ? { input: prompt.input } : {}),
        ...(prompt.command !== undefined ? { command: prompt.command } : {}),
      });
    } catch (err) {
      // A broken transport is not the user's problem: fall back to queueing.
      this.#options.logger.warn(`mid-turn delivery failed, queueing instead: ${String(err)}`);
      return false;
    }
    if (!taken) return false;
    // The agent reads it when the step it is in ends: that is where it goes.
    await this.#stepsSettled(runId);

    // `steerTurn` is async, so the run may have ended while it ran. Then there
    // is no run left to carry the answer: queue it, so it runs as a turn of its
    // own rather than waiting on output that will never come.
    if (this.#activeTurnByThread.get(threadId) !== activeTurnId) {
      this.#options.logger.warn('the running turn ended during a mid-turn delivery; queueing it');
      return false;
    }
    const queue = this.#queueByThread.get(threadId);
    const index = queue?.indexOf(entry) ?? -1;
    if (queue && index >= 0) queue.splice(index, 1);
    if (this.#deliveringByThread.get(threadId) === entry.turnId) {
      this.#deliveringByThread.delete(threadId);
    }
    this.#waitingRuns.delete(runId); // it answers this message now
    await this.#handOff(threadId, runId, entry);
    this.#notifyQueue(threadId);
    return true;
  }

  /**
   * The agent took [entry]'s message into run [runId]: the turn that was
   * answering ends here, with everything said so far, and [entry] carries the
   * rest of the run — its prose, its steps, its end and its usage. To every
   * client this is exactly a queue that drained early: `turn/completed` for the
   * one, `turn/started` for the other, in that order, before any of the new
   * turn's output. So the message shows where the agent took it, and what it
   * said after, under it — on the phone, the desktop and a re-read alike.
   */
  #handOff(threadId: string, runId: string, entry: QueuedTurn): Promise<void> {
    const from = this.#turnOfRun.get(runId) ?? runId;
    const to = entry.turnId;
    const now = this.#options.now();
    this.#flushText(from);
    const text = this.#textOfTurn.get(from) ?? '';
    const messageId = this.#assistantByTurn.get(from) ?? '';
    // Switched synchronously, with nothing awaited before the notifications:
    // any event the run emits from here on is the new turn's, and its store
    // writes queue behind the hand-off's.
    this.#turnOfRun.set(runId, to);
    this.#runOfTurn.delete(from);
    this.#runOfTurn.set(to, runId);
    this.#markActive(threadId, to);
    this.#assistantByTurn.delete(from);
    this.#assistantByTurn.set(to, entry.assistantMessageId);
    this.#textOfTurn.delete(from);
    const persisted = this.#options.store.handOffTurn(threadId, from, to, now);
    // What the earlier turn changed ends here; the later one starts from it.
    void this.#options.turnCheckpoints?.handOff(threadId, from, to);
    this.#options.notify(
      makeNotification(StreamNotification.TurnCompleted, {
        threadId,
        turnId: from,
        messageId,
        text,
        continuedIn: to,
      }),
    );
    this.#options.notify(
      makeNotification(StreamNotification.TurnStarted, { threadId, turnId: to }),
    );
    return persisted;
  }

  /**
   * Hands an already-persisted turn to its adapter and marks it in-flight.
   * Shared by a turn that starts immediately and one promoted off the queue, so
   * both go through the identical command/attachment/adapter path.
   */
  async #runTurn(
    threadId: string,
    agentId: AgentId,
    adapter: IAgentAdapter,
    turn: QueuedTurn,
  ): Promise<void> {
    const { turnId, assistantMessageId, options } = turn;
    this.#assistantByTurn.set(turnId, assistantMessageId);
    this.#agentByThread.set(threadId, agentId);
    const cwd = options.cwd ?? adapter.defaultCwd?.();
    if (cwd !== undefined) this.#cwdByThread.set(threadId, cwd);
    this.#markActive(threadId, turnId);

    if (!this.#started.has(agentId)) {
      // Agent-wide, never a turn's: the adapter's own folder comes with it, and
      // a turn's `cwd` travels on the turn below, not into `start`.
      await adapter.start({ agentId });
      this.#started.add(agentId);
    }
    // The folder as it is before the agent touches it — before this turn's
    // attachments are written into it, too. Taken before the turn is
    // dispatched, never beside it (an early write would escape Undo); a turn
    // in a mode that cannot write takes none.
    const access = accessModeFor(adapter, options.accessMode, this.#sharedAccessMode());
    await this.#options.turnCheckpoints?.before(threadId, turnId, cwd, access.accessMode);

    const resolved = await this.#resolveTurnText(adapter, turn, turnId);
    // A conversation that continues another (architecture/02a §5.8.21): the
    // first turn to run carries the context the bridge prepared — before the
    // person's words, which are never shortened for it — and the store marks
    // it `sent` with this turn, then `delivered` once the agent answers.
    const carried = await this.#options.store.claimTransferContext(threadId, turnId);
    const prompt = carried !== undefined ? withContextBefore(carried, resolved) : resolved;
    await this.#restoreAgentSession(threadId, agentId, adapter);

    await adapter.sendTurn({
      threadId,
      turnId,
      text: prompt.text,
      ...(prompt.input !== undefined ? { input: prompt.input } : {}),
      ...(options.service !== undefined ? { service: options.service } : {}),
      ...(options.effort !== undefined ? { effort: options.effort } : {}),
      ...(options.options !== undefined ? { options: options.options } : {}),
      ...(options.cwd !== undefined ? { cwd: options.cwd } : {}),
      ...access,
      ...(prompt.command !== undefined ? { command: prompt.command } : {}),
      mcpServers: this.#mcpServersFor(options.desktopClient),
      recoverHistory: () => this.#recoverHistory(threadId, agentId),
    });
  }

  /**
   * The conversation's own history as the text a replacement agent session
   * starts from: an adapter calls this (through `SendTurnOptions.recoverHistory`)
   * once its CLI has refused the native session stored for the thread. Built
   * by the owner of the history, from the settled turns, the way a
   * continuation's context is — so what a CLI that lost its session answers
   * from is what the person sees on screen. `undefined` for a conversation
   * with nothing settled yet.
   */
  async #recoverHistory(threadId: string, agentId: AgentId): Promise<string | undefined> {
    const turns = await this.#options.store.digestTurns(threadId);
    if (turns.length === 0) return undefined;
    const thread = await this.#options.store.getThread(threadId);
    const agentName = this.listAgents().find((agent) => agent.agentId === agentId)?.displayName;
    return buildRecoveryContext({
      threadId,
      title: thread.title,
      ...(agentName !== undefined ? { agentName } : {}),
      ...(thread.cwd !== undefined ? { cwd: thread.cwd } : {}),
      turns,
    }).text;
  }

  /**
   * The prompt the agent actually receives for a turn: a command invocation
   * resolved to its real prompt, with every attachment labelled where the
   * person put it and a note mapping each label to the file written into the
   * CLI's workspace — plus, for an adapter that takes images itself, the same
   * prompt cut into ordered parts with each image right after its label
   * (`SendTurnOptions.input`, `agents/attachments.ts`).
   *
   * Shared by a turn that runs on its own and one steered into a running turn,
   * so a `/command` or an image behaves identically either way.
   *
   * `attachmentOwnerTurnId` is the turn whose completion cleans the temp dir
   * up. For a steered message that is the RUNNING turn, not the delivered one:
   * a delivered turn never reaches the completion path that sweeps the dir, so
   * keying it there would leak the files.
   */
  async #resolveTurnText(
    adapter: IAgentAdapter,
    turn: QueuedTurn,
    attachmentOwnerTurnId: string,
  ): Promise<ResolvedTurnPrompt> {
    const { turnId, userText, options } = turn;
    const attachments = options.attachments ?? [];

    // The files MUST land in the directory the CLI actually runs in — every
    // supported agent refuses to read outside its workspace (verified: Claude
    // answers "the read was blocked by a permission prompt" for a path in the
    // OS temp dir) — so a turn without its own `cwd` falls back to the
    // adapter's, never to a directory the agent cannot reach. Best-effort: a
    // file that cannot be written is still labelled, never aborts the turn.
    let prepared: PreparedAttachments = { items: [] };
    if (attachments.length > 0) {
      try {
        const attachmentCwd = options.cwd ?? adapter.defaultCwd?.();
        prepared = await prepareAttachments(attachments, turnId, {
          ...(attachmentCwd !== undefined ? { cwd: attachmentCwd } : {}),
          inlineImages: adapter.takesInlineImages?.() === true,
        });
        if (prepared.dir) this.#attachmentDirByTurn.set(attachmentOwnerTurnId, prepared.dir);
      } catch (err) {
        this.#options.logger.warn(`attachment materialization failed: ${String(err)}`);
      }
    }

    // Each marker becomes its label before anything else reads the text — in
    // a command's arguments too, so an expanded template or a CLI's own
    // `/name args` carries the labels where the person wrote them.
    const command: AgentCommandInvocation | undefined = options.command
      ? {
          ...options.command,
          ...(options.command.args !== undefined
            ? { args: labelMarkers(options.command.args, prepared) }
            : {}),
        }
      : undefined;
    const message = command
      ? await this.#resolveCommandText(adapter, command, options.cwd)
      : labelMarkers(userText, prepared);
    const note = attachmentNote(prepared);
    const input = interleaveImages(message, note, prepared);
    return {
      text: withNote(message, note),
      ...(input !== undefined ? { input } : {}),
      ...(command !== undefined ? { command } : {}),
    };
  }

  /**
   * Give the thread a real name once its first turn has an answer.
   *
   * No agent CLI does this for us — every one of them leaves titling to its
   * client (a thread uxnan creates comes back from Codex with `name: null`), so
   * uxnan names its own conversations, exactly as their desktop clients do.
   *
   * Runs after a completed turn while the title is still the provisional one
   * the bridge took from the opening message, at most `MAX_TITLE_ATTEMPTS`
   * times (`ThreadStore.claimTitleGeneration`) — so a first turn that failed,
   * was stopped or had a follow-up queued behind it still gets a real name on a
   * later turn. `applyGeneratedTitle` refuses to overwrite a name the user
   * chose, so a rename made while the turn was running always wins; the store
   * announces the new name itself.
   *
   * Entirely best-effort. A failure here must never touch the conversation, so
   * everything is swallowed and the thread simply keeps its provisional name.
   */
  async #nameThread(threadId: string, turnId: string, assistantText: string): Promise<void> {
    try {
      const agentId = this.#agentByThread.get(threadId) ?? this.#options.defaultAgent;
      const adapter = this.#adapters.get(agentId);
      if (!adapter?.generateTitle) return;

      const userText = await this.#userText(turnId);
      if (!userText) return;
      // Counts the attempt; declines once the name is final or tries ran out.
      if (!(await this.#options.store.claimTitleGeneration(threadId))) return;
      const thread = await this.#options.store.getThread(threadId);

      const title = await adapter.generateTitle({
        userText,
        ...(assistantText ? { assistantText } : {}),
        ...(thread.cwd !== undefined ? { cwd: thread.cwd } : {}),
        ...(thread.model !== undefined ? { model: thread.model } : {}),
      });
      if (!title) return;

      const updated = await this.#options.store.applyGeneratedTitle(
        threadId,
        title,
        this.#options.now(),
      );
      // `undefined` means the store declined — the user renamed it meanwhile,
      // or the name was already this. Either way there is nothing to mirror.
      if (!updated) return;
      // Then mirror the name onto the agent's own session when its CLI keeps
      // one, so the same conversation is recognizable in that agent's client
      // rather than untitled (Codex today). After the notification, never
      // before it: this can spawn a process, and the phone should not wait for
      // that to see the new name. Optional adapter capability, read through a
      // structural type, and never fatal.
      const nameable = adapter as unknown as {
        setNativeTitle?(threadId: string, title: string): Promise<void>;
      };
      if (nameable.setNativeTitle) {
        try {
          await nameable.setNativeTitle(threadId, updated.title);
        } catch (err) {
          this.#options.logger.warn(
            `could not mirror the name of thread ${threadId} onto ${agentId}: ${String(err)}`,
          );
        }
      }
    } catch (err) {
      this.#options.logger.warn(`could not name thread ${threadId}: ${String(err)}`);
    }
  }

  /** The user's message on [turnId], for summarizing — each attachment as `[name]`. */
  async #userText(turnId: string): Promise<string | undefined> {
    try {
      const turn = await this.#options.store.getTurn(turnId);
      const message = turn.messages.find((m) => m.role === 'user');
      const content = message?.content;
      if (typeof content !== 'string') return undefined;
      const text = inlineAttachmentsPlainText(
        content,
        (message?.attachments ?? []).map((a) => a.name),
      );
      return text.trim().length > 0 ? text : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Ask the person whether an agent tool may run. Emits an `approval` content
   * block on the thread's in-flight turn and resolves once
   * {@link respondApproval} arrives — however long that takes. There is no
   * clock: the request stays pending, on every client and across reconnects,
   * until a person answers it, the agent withdraws it ([signal]), or the run
   * that asked ends.
   *
   * The return type is the full {@link ApprovalDecision}: each adapter
   * translates it into the wire shape its protocol expects (a stream-json
   * `control_response`, an app-server decision, an ACP option, …). A common
   * pending map + common resolver keeps the reply path
   * (`turn/send { approvalResponse }`) uniform for every agent.
   *
   * [signal] withdraws the request — the agent settled it itself, or the turn
   * that asked is gone: it resolves `reject` and every client retires its card.
   */
  async requestApproval(
    threadId: string,
    info: ApprovalRequestInfo,
    signal?: AbortSignal,
  ): Promise<ApprovalDecision> {
    const turnId = this.#activeTurnByThread.get(threadId);
    if (!turnId || signal?.aborted) return 'reject'; // nothing to attach the approval to
    const approvalId = `appr-${turnId}-${(this.#approvalSeq += 1)}`;
    const content = approvalContent(approvalId, info);
    const decision = new Promise<ApprovalDecision>((resolve) => {
      this.#pendingApprovals.set(approvalId, { threadId, turnId, content, resolve });
    });
    await this.#showRequest(threadId, turnId, approvalId, content);
    this.#withdrawOnAbort(signal, () => void this.#settleApproval(approvalId, 'reject', true));
    this.#options.onInputRequested?.({
      threadId,
      turnId,
      requestId: approvalId,
      kind: 'approval',
      preview: content.action,
    });
    return decision;
  }

  /** Puts a request card on the turn: opened, stored, then told to every client. */
  async #showRequest(
    threadId: string,
    turnId: string,
    requestId: string,
    content: ApprovalRequestBlock | QuestionRequestBlock,
  ): Promise<void> {
    this.#openInput(threadId, requestId);
    const messageId = this.#assistantByTurn.get(turnId) ?? '';
    const index = this.#options.store.blockIndex(threadId, turnId, content);
    try {
      await this.#options.store.appendBlock(threadId, turnId, content, this.#options.now());
    } catch {
      /* best-effort persistence */
    }
    this.#notifyBlock({ threadId, turnId, messageId, content, index });
  }

  /** Runs [withdraw] once if [signal] aborts (also when it already has). */
  #withdrawOnAbort(signal: AbortSignal | undefined, withdraw: () => void): void {
    if (!signal) return;
    if (signal.aborted) withdraw();
    else signal.addEventListener('abort', withdraw, { once: true });
  }

  /**
   * Route a user's approval decision. Resolves a pending approval an adapter
   * asked for with the user's {@link ApprovalDecision}; the adapter that
   * started the request translates that into its protocol's wire shape.
   * Otherwise, when no such approval is pending, forwards to the
   * agent adapter's `respondApproval` (e.g. the Echo demo) — no new turn is
   * created. Returns the in-flight turn id (or `''`) so the `turn/send` reply
   * still carries a `turnId`.
   */
  async respondApproval(
    threadId: string,
    approvalId: string,
    decision: ApprovalDecision,
  ): Promise<{ turnId: string }> {
    // Capture the in-flight turn id UP FRONT: resolving the approval can drive
    // the turn straight to completion (the Echo demo does), which clears
    // `#activeTurnByThread` before we return — so read it while it is still set
    // and report that regardless of when the completion event lands.
    const turnId = this.#activeTurnByThread.get(threadId) ?? '';
    if (this.#pendingApprovals.has(approvalId)) {
      await this.#settleApproval(approvalId, decision, false);
      return { turnId };
    }
    const agentId = this.#agentByThread.get(threadId);
    const adapter = agentId ? this.#adapters.get(agentId) : undefined;
    if (!adapter) {
      throw new RpcError(
        JsonRpcErrorCode.AgentNotRunning,
        `no active agent for thread '${threadId}'`,
      );
    }
    if (!adapter.respondApproval) {
      throw new RpcError(
        JsonRpcErrorCode.InvalidParams,
        `agent '${agentId}' does not support approvals`,
      );
    }
    await adapter.respondApproval(threadId, approvalId, decision);
    this.#announceApproval(threadId, approvalId, decision);
    return { turnId };
  }

  /**
   * Ask the person to answer the agent's multiple-choice {@link QuestionItem}s.
   * Emits a `question` content block on the thread's in-flight turn and
   * resolves once {@link respondQuestion} arrives with the chosen answers —
   * with no clock, like {@link requestApproval} — or with `[]` when the agent
   * withdraws it ([signal]) or the run that asked ends. The caller translates
   * the returned answers into its CLI's reply shape.
   */
  async requestQuestion(
    threadId: string,
    questions: QuestionItem[],
    signal?: AbortSignal,
  ): Promise<string[][]> {
    const turnId = this.#activeTurnByThread.get(threadId);
    if (!turnId || signal?.aborted) return []; // nothing to attach the question to
    const questionId = `qst-${turnId}-${(this.#questionSeq += 1)}`;
    const content = questionBlock(questionId, questions);
    const answers = new Promise<string[][]>((resolve) => {
      this.#pendingQuestions.set(questionId, { threadId, turnId, content, resolve });
    });
    await this.#showRequest(threadId, turnId, questionId, content);
    this.#withdrawOnAbort(signal, () => void this.#settleQuestion(questionId, [], true));
    this.#options.onInputRequested?.({
      threadId,
      turnId,
      requestId: questionId,
      kind: 'question',
      ...(questions[0]?.question ? { preview: questions[0].question } : {}),
    });
    return answers;
  }

  /**
   * Route a user's answer to a pending question (resolves the `requestQuestion`
   * promise). No new turn is created. Returns the in-flight turn id (or `''`) so
   * the `turn/send` reply still carries a `turnId`.
   */
  async respondQuestion(
    threadId: string,
    questionId: string,
    answers: string[][],
  ): Promise<{ turnId: string }> {
    const turnId = this.#activeTurnByThread.get(threadId) ?? '';
    await this.#settleQuestion(questionId, answers, false);
    return { turnId };
  }

  /**
   * The turn currently in-flight for [threadId] (an agent is actively producing
   * it in THIS bridge process), or `undefined` when the thread is idle. Reflects
   * LIVE state: set on `sendTurn`, cleared on turn completion/error/abort, and
   * never persisted — so after a bridge restart it is `undefined` even though a
   * turn's stored `status` may still read `streaming`. Authoritative for "is a
   * turn running now?"; the phone re-attaches its streaming view to it on
   * resync (surfaced via `turn/list` → `activeTurnId`).
   */
  /** How many threads have a turn in flight right now, on any client's behalf.
   *  Lets a client pick a quiet moment for disruptive work (restarting the
   *  bridge to update it) instead of cutting a running turn. */
  activeTurnCount(): number {
    return this.#activeTurnByThread.size;
  }

  /** [turnId] is now the turn running on [threadId]. */
  #markActive(threadId: string, turnId: string): void {
    const before = this.#activeTurnByThread.size;
    this.#activeTurnByThread.set(threadId, turnId);
    if (this.#activeTurnByThread.size !== before) {
      this.#options.onActiveTurnsChange?.(this.#activeTurnByThread.size);
    }
  }

  /** No turn runs on [threadId] any more. */
  #markIdle(threadId: string): void {
    if (this.#activeTurnByThread.delete(threadId)) {
      this.#options.onActiveTurnsChange?.(this.#activeTurnByThread.size);
    }
  }

  activeTurnId(threadId: string): string | undefined {
    return this.#activeTurnByThread.get(threadId);
  }

  /** Every thread with a turn in flight or a request open, as `sync/changes`
   *  carries it (`SyncChanges.live`). */
  liveStates(): ThreadLiveState[] {
    const ids = new Set([...this.#activeTurnByThread.keys(), ...this.#awaitingInput.keys()]);
    return [...ids].map((threadId) => {
      const activeTurnId = this.#activeTurnByThread.get(threadId);
      const awaiting = this.#awaitingInput.get(threadId);
      return {
        threadId,
        ...(activeTurnId !== undefined ? { activeTurnId } : {}),
        ...(awaiting && awaiting.size > 0 ? { awaitingInput: [...awaiting] } : {}),
      };
    });
  }

  /** Uxnan Desktop's MCP server entry per local client that attached it
   *  (`desktop/attach`), in attachment order. More
   *  than one desktop profile may be connected at once (the installed app and a
   *  development build); each keeps its own, and none takes another's. Turns
   *  started from now on carry them; one already running keeps what it started
   *  with. */
  readonly #desktopServers = new Map<string, AgentMcpServer>();
  readonly #mcpServers: AgentMcpServer[];
  readonly #viewStore: ViewStore | undefined;

  setDesktopMcpServer(server: AgentMcpServer, clientId: string): void {
    this.#desktopServers.set(clientId, server);
  }

  /** Forget a desktop's tools — asked by that desktop, or because it went away
   *  (its token is not good any more). Other desktops' tools stay. */
  clearDesktopMcpServer(clientId: string): void {
    this.#desktopServers.delete(clientId);
  }

  /** The desktop server attached longest, if any — what a phone's turn gets. */
  desktopMcpServer(): AgentMcpServer | undefined {
    return this.#desktopServers.values().next().value;
  }

  get desktopMcpServerAttached(): boolean {
    return this.#desktopServers.size > 0;
  }

  /** The tools a turn runs with: the sending desktop's, else the one attached
   *  longest (a phone's turn, or a desktop that attached none). */
  #mcpServersFor(clientId: string | undefined): AgentMcpServer[] {
    const own = clientId !== undefined ? this.#desktopServers.get(clientId) : undefined;
    const desktopServer = own ?? this.#desktopServers.values().next().value;
    return desktopServer ? [...this.#mcpServers, desktopServer] : [...this.#mcpServers];
  }

  async cancelTurn(threadId: string, turnId: string, agentId?: AgentId): Promise<void> {
    // A QUEUED turn never reached an adapter, so cancelling it is purely local:
    // drop it from the queue and mark it `cancelled` (kept in the thread, so the
    // user's message stays visible with its mark). Checked first — routing it to
    // an adapter would be a no-op that leaves the turn queued forever.
    if (this.#deliveringByThread.get(threadId) === turnId) {
      throw new RpcError(
        JsonRpcErrorCode.AgentBusy,
        'the agent is already taking this message; it can no longer be taken back',
      );
    }
    if (await this.#cancelQueuedTurn(threadId, turnId)) return;
    // Only the turn running now can be stopped. A turn that already ended —
    // one that handed its run on to a later message — shares its run id with
    // the turn running now: cancelling it by that id would stop the new one.
    const active = this.#activeTurnByThread.get(threadId);
    if (active !== undefined && active !== turnId) return;
    // Whatever this turn had produced is already persisted; send it before the
    // cancel so the phone's live view is not left missing its last words.
    this.#flushText(turnId);
    // Resolve the thread's OWN agent (as respondApproval/respondQuestion do), not
    // the default: a cancel for a thread running on a non-default agent must reach
    // that agent's adapter, otherwise the wrong adapter no-ops and the turn keeps
    // running. Explicit agentId wins; then the per-thread agent; then the default.
    const resolved = agentId ?? this.#agentByThread.get(threadId) ?? this.#options.defaultAgent;
    const adapter = this.#adapters.get(resolved);
    if (adapter) {
      await adapter.cancelTurn(threadId, this.#runOfTurn.get(turnId) ?? turnId);
    }
  }

  /**
   * Let go of everything the bridge holds for a thread that is being archived or
   * deleted: cancel its running turn, drop its queue, and tell every adapter to
   * tear down the resident process it may keep for the thread (pi, Antigravity
   * — `closeSession`, an optional adapter capability read structurally).
   * Best-effort throughout: the thread's own removal must
   * not fail because a process was already gone.
   *
   * Every adapter is asked, not just the thread's current one: a thread that
   * switched agents may still have the previous agent's process alive.
   */
  async closeThreadSession(threadId: string): Promise<void> {
    const activeTurnId = this.#activeTurnByThread.get(threadId);
    if (activeTurnId) {
      try {
        await this.cancelTurn(threadId, activeTurnId);
      } catch {
        /* best-effort */
      }
    }
    // What was waiting will never run now: settle each as cancelled, as a
    // cancel would, instead of leaving it `queued` until the next restart.
    for (const entry of [...(this.#queueByThread.get(threadId) ?? [])]) {
      try {
        await this.#cancelQueuedTurn(threadId, entry.turnId);
      } catch {
        /* best-effort */
      }
    }
    this.#queueByThread.delete(threadId);
    this.#queuePausedByThread.delete(threadId);
    this.#markIdle(threadId);

    for (const adapter of this.#adapters.values()) {
      const closable = adapter as unknown as {
        closeSession?(threadId: string): Promise<void>;
      };
      if (!closable.closeSession) continue;
      try {
        await closable.closeSession(threadId);
      } catch (err) {
        this.#options.logger.warn(
          `close session failed for '${adapter.agentId}': ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    this.#agentByThread.delete(threadId);
    this.#cwdByThread.delete(threadId);
  }

  /**
   * A desktop terminal took the thread's agent session (`agent/hold`):
   * let go of the process this bridge keeps for it (pi and Antigravity keep
   * one resident per thread), so the terminal is the only writer. Nothing is
   * cancelled — a turn in flight finishes (the desktop only hands a session to
   * a terminal between turns) — and the next turn here, once the terminal lets
   * go, resumes the session as usual.
   */
  async releaseThreadProcess(threadId: string): Promise<void> {
    if (this.#activeTurnByThread.has(threadId)) return;
    for (const adapter of this.#adapters.values()) {
      const closable = adapter as unknown as { closeSession?(threadId: string): Promise<void> };
      if (!closable.closeSession) continue;
      try {
        await closable.closeSession(threadId);
      } catch (err) {
        this.#options.logger.warn(
          `release session failed for '${adapter.agentId}': ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  /**
   * Removes [turnId] from [threadId]'s queue if it is there. Returns whether it
   * was (so {@link cancelTurn} knows not to bother an adapter with it).
   */
  async #cancelQueuedTurn(threadId: string, turnId: string): Promise<boolean> {
    const queue = this.#queueByThread.get(threadId);
    const index = queue?.findIndex((entry) => entry.turnId === turnId) ?? -1;
    if (!queue || index < 0) return false;
    queue.splice(index, 1);
    await this.#options.store.cancelQueuedTurn(threadId, turnId, this.#options.now());
    this.#options.notify(makeNotification(StreamNotification.TurnCancelled, { threadId, turnId }));
    // Dropping the last queued turn also lifts a pause: there is nothing left to
    // hold, and leaving the flag set would show a "queue paused" banner over an
    // empty queue.
    if (queue.length === 0) this.#queuePausedByThread.delete(threadId);
    this.#notifyQueue(threadId);
    return true;
  }

  /** The thread's live queue state, as `turn/list` and `queue/*` report it. */
  queueState(threadId: string): QueueStateResult {
    const paused = this.#queuePausedByThread.get(threadId);
    const delivering = this.#deliveringByThread.get(threadId);
    return {
      queuedTurnIds: (this.#queueByThread.get(threadId) ?? []).map((entry) => entry.turnId),
      paused: paused !== undefined,
      ...(paused !== undefined ? { pausedReason: paused } : {}),
      ...(delivering !== undefined ? { deliveringTurnId: delivering } : {}),
    };
  }

  /**
   * The person asked for one queued message to go NOW (`queue/sendNow`).
   * With nothing running — a paused queue — it runs as the next turn at once,
   * ahead of the rest and through the pause (asking for it is the decision the
   * pause waits for). While the agent works it STOPS the running turn — the
   * one thing that reaches an agent stuck in a step, on every agent — and this
   * message runs as soon as the stop lands, ahead of the rest; what the agent
   * had done stays in the turn it stopped. The rest of the queue keeps its
   * order. A message the agent is already taking cannot be sent again.
   */
  async sendQueuedNow(threadId: string, turnId: string): Promise<QueueStateResult> {
    const queue = this.#queueByThread.get(threadId);
    const index = queue?.findIndex((entry) => entry.turnId === turnId) ?? -1;
    if (!queue || index < 0) {
      throw new RpcError(JsonRpcErrorCode.InvalidParams, 'that message is no longer queued');
    }
    if (this.#deliveringByThread.get(threadId) === turnId) {
      throw new RpcError(JsonRpcErrorCode.AgentBusy, 'the agent is already taking this message');
    }
    const entry = queue[index]!;
    const active = this.#activeTurnByThread.get(threadId);
    if (active !== undefined) {
      queue.splice(index, 1);
      queue.unshift(entry);
      this.#sendNextAfterStop.set(threadId, turnId);
      this.#notifyQueue(threadId);
      try {
        await this.cancelTurn(threadId, active);
      } catch (err) {
        this.#sendNextAfterStop.delete(threadId);
        throw err;
      }
      return this.queueState(threadId);
    }
    queue.splice(index, 1);
    queue.unshift(entry);
    this.#queuePausedByThread.delete(threadId);
    this.#notifyQueue(threadId);
    await this.#drainQueue(threadId);
    return this.queueState(threadId);
  }

  /** Lifts a pause and drains the queue (no-op when it was not paused). */
  async resumeQueue(threadId: string): Promise<QueueStateResult> {
    this.#queuePausedByThread.delete(threadId);
    this.#notifyQueue(threadId);
    await this.#drainQueue(threadId);
    return this.queueState(threadId);
  }

  /** Drops every queued turn (each → `cancelled`) and clears the paused state. */
  async clearQueue(threadId: string): Promise<QueueStateResult> {
    const queue = this.#queueByThread.get(threadId) ?? [];
    const dropped = queue.splice(0, queue.length);
    this.#queuePausedByThread.delete(threadId);
    const now = this.#options.now();
    for (const entry of dropped) {
      try {
        await this.#options.store.cancelQueuedTurn(threadId, entry.turnId, now);
        this.#options.notify(
          makeNotification(StreamNotification.TurnCancelled, {
            threadId,
            turnId: entry.turnId,
          }),
        );
      } catch (err) {
        this.#options.logger.warn(`could not mark a queued turn cancelled: ${String(err)}`);
      }
    }
    this.#notifyQueue(threadId);
    return this.queueState(threadId);
  }

  /** The thread's queue, created on first use. */
  #queue(threadId: string): QueuedTurn[] {
    const existing = this.#queueByThread.get(threadId);
    if (existing) return existing;
    const created: QueuedTurn[] = [];
    this.#queueByThread.set(threadId, created);
    return created;
  }

  /** Broadcasts the thread's whole queue state (idempotent for the client). */
  #notifyQueue(threadId: string): void {
    const state = this.queueState(threadId);
    this.#options.notify(
      makeNotification(StreamNotification.QueueUpdated, {
        threadId,
        queuedTurnIds: state.queuedTurnIds,
        paused: state.paused,
        ...(state.pausedReason !== undefined ? { pausedReason: state.pausedReason } : {}),
        ...(state.deliveringTurnId !== undefined
          ? { deliveringTurnId: state.deliveringTurnId }
          : {}),
      }),
    );
  }

  /**
   * Holds the queue after a turn was stopped or failed. Only meaningful while
   * something is queued — pausing an empty queue would surface a "paused" banner
   * with nothing behind it.
   */
  /**
   * After the running turn stopped or failed: run the message the person sent
   * now ({@link sendQueuedNow}), already first in the queue — otherwise hold
   * the queue for an explicit resume.
   */
  #holdOrSendNext(threadId: string, reason: QueuePausedReason): void {
    const next = this.#sendNextAfterStop.get(threadId);
    this.#sendNextAfterStop.delete(threadId);
    if (next !== undefined && this.#queueByThread.get(threadId)?.[0]?.turnId === next) {
      this.#queuePausedByThread.delete(threadId);
      this.#notifyQueue(threadId);
      void this.#drainQueue(threadId);
      return;
    }
    this.#pauseQueue(threadId, reason);
  }

  #pauseQueue(threadId: string, reason: QueuePausedReason): void {
    if ((this.#queueByThread.get(threadId)?.length ?? 0) === 0) return;
    this.#queuePausedByThread.set(threadId, reason);
    this.#notifyQueue(threadId);
  }

  /**
   * Starts the next queued turn, if the thread is idle and not paused. Failures
   * are contained: the turn that could not start is failed and the queue pauses,
   * rather than the whole queue silently stalling with no visible reason.
   */
  async #drainQueue(threadId: string): Promise<void> {
    if (this.#queuePausedByThread.has(threadId)) return;
    if (this.#activeTurnByThread.has(threadId)) return;
    const queue = this.#queueByThread.get(threadId);
    const next = queue?.shift();
    if (!next) return;

    const agentId = next.options.agentId ?? this.#options.defaultAgent;
    const adapter = this.#adapters.get(agentId);
    const now = this.#options.now();
    try {
      if (!adapter) {
        throw new RpcError(
          JsonRpcErrorCode.AgentNotRunning,
          `no adapter registered for agent '${agentId}'`,
        );
      }
      await this.#options.store.beginQueuedTurn(threadId, next.turnId, now);
      this.#notifyQueue(threadId);
      await this.#runTurn(threadId, agentId, adapter, next);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.#options.logger.warn(`queued turn ${next.turnId} could not start: ${message}`);
      this.#markIdle(threadId);
      this.#assistantByTurn.delete(next.turnId);
      try {
        await this.#options.store.failTurn(threadId, next.turnId, now);
      } catch {
        /* best-effort: the notification below is what the phone acts on */
      }
      this.#options.notify(
        makeNotification(StreamNotification.TurnError, {
          threadId,
          turnId: next.turnId,
          error: { code: JsonRpcErrorCode.BridgeError, message },
        }),
      );
      this.#pauseQueue(threadId, 'turnError');
    }
  }

  /**
   * Stop every adapter — not only those that ran a turn: listing models or
   * commands, naming a thread, or a resident session also start a CLI process,
   * and one left alive keeps the stopping bridge from exiting (so a restart or
   * a self-update waits on it forever). Each adapter's `stop` is cheap when it
   * holds nothing.
   */
  async stopAll(): Promise<void> {
    for (const turnId of [...this.#pendingText.keys()]) this.#flushText(turnId);
    for (const adapter of this.#adapters.values()) {
      await adapter.stop().catch(() => undefined);
    }
    this.#started.clear();
  }

  /**
   * Text deltas waiting to be sent as one notification, per turn.
   *
   * Agents emit prose in bursts, not at a steady rate: measured on a real
   * OpenCode turn, 60% of deltas arrived within 5 ms of the previous one (911
   * deltas, gaps p10 1.4 ms / p50 3.0 ms / p90 27.7 ms). Sending each one
   * separately paid a JSON serialization, an AES-GCM seal and a WebSocket frame
   * per handful of characters — and the phone paid the mirror of that to open
   * them. Coalescing over a 25 ms window cut it to a third of the
   * notifications on that same recording, for a delay nobody can perceive.
   */
  readonly #pendingText = new Map<string, PendingText>();

  /**
   * Tells every client a block landed (`stream/content/block`), a step as its
   * preview — bounded as a page bounds it — at the index the store gave it.
   * A block the store will not take (its turn is not streaming here: late
   * output after the end) is not announced, so the live view never shows what
   * a re-read would not.
   */
  #notifyBlock(block: Omit<ContentBlockParams, 'index'> & { index: number | undefined }): void {
    const { index, content } = block;
    if (index === undefined) return;
    this.#options.notify(
      makeNotification(StreamNotification.ContentBlock, {
        ...block,
        index,
        content: isStep(content) ? previewStep(content, index) : content,
      } satisfies ContentBlockParams),
    );
  }

  /**
   * Sends whatever text is buffered for [turnId] right now.
   *
   * Called before EVERY non-delta event (see `#onEvent`) because order is the
   * whole contract here: a block carries `beforeText` so the phone can place it
   * against the open text run, and a turn's completion must not overtake the
   * prose that preceded it. Flushing from one place at the top of the handler is
   * what makes it impossible for a new event type to forget.
   */
  #flushText(turnId: string): void {
    const pending = this.#pendingText.get(turnId);
    if (pending === undefined) return;
    this.#pendingText.delete(turnId);
    clearTimeout(pending.timer);
    this.#options.notify(
      makeNotification(StreamNotification.MessageDelta, {
        threadId: pending.threadId,
        turnId,
        messageId: pending.messageId,
        delta: pending.text,
      }),
    );
  }

  /** Buffers one streamed delta, sending the batch when it is full or due. */
  #bufferText(threadId: string, turnId: string, messageId: string, delta: string): void {
    if (delta.length === 0) return;
    const pending = this.#pendingText.get(turnId);
    if (pending === undefined) {
      const timer = setTimeout(() => this.#flushText(turnId), DELTA_BATCH_WINDOW_MS);
      // Never let a pending batch hold the process open on shutdown.
      timer.unref?.();
      this.#pendingText.set(turnId, { threadId, messageId, text: delta, timer });
    } else {
      pending.text += delta;
    }
    if ((this.#pendingText.get(turnId)?.text.length ?? 0) >= DELTA_BATCH_MAX_CHARS) {
      this.#flushText(turnId);
    }
  }

  async #onEvent(event: AgentStreamEvent): Promise<void> {
    const { threadId } = event;
    // A run's end waits for a mid-turn delivery still being offered to it: if
    // the agent took the message, the run now carries that later turn.
    const steering = this.#steerInFlight.get(threadId);
    const ending =
      event.type === 'turn_completed' ||
      event.type === 'turn_error' ||
      event.type === 'turn_aborted';
    // An ending run is inside no step any more: a delivery waiting for its step
    // to settle takes its place now, before the end is booked.
    if (ending) {
      this.#runningStepsOfRun.delete(event.turnId);
      this.#wakeStepWaiters(event.turnId);
    }
    if (steering && ending) {
      await steering.catch(() => undefined);
    }
    // Adapters name the run; after a hand-off its output is a later turn's.
    const runId = event.turnId;
    const turnId = this.#turnOfRun.get(runId) ?? runId;
    const messageId = this.#assistantByTurn.get(turnId) ?? '';
    const now = this.#options.now();
    // An ended turn takes no more output. The store already refuses it; told to
    // the clients all the same, it showed as text growing in an answer that was
    // over, gone again at the next reload.
    if (!ending && event.type !== 'turn_started' && !this.#assistantByTurn.has(turnId)) return;
    // Anything that is not more prose closes the open batch first, so the
    // stream the phone sees is in the order the agent produced it.
    if (event.type !== 'delta') this.#flushText(turnId);
    try {
      switch (event.type) {
        case 'turn_started':
          this.#options.notify(
            makeNotification(StreamNotification.TurnStarted, { threadId, turnId }),
          );
          break;
        case 'model_resolved': {
          const model = readText(event.data);
          if (model) {
            this.#options.notify(
              makeNotification(StreamNotification.ModelResolved, { threadId, turnId, model }),
            );
          }
          break;
        }
        case 'turn_waiting':
          if (!(event.data as { waiting: boolean }).waiting) {
            this.#waitingRuns.delete(runId);
            break;
          }
          this.#waitingRuns.add(runId);
          this.#leaveStepsBehind(runId);
          await this.#deliverAtPause(threadId);
          break;
        case 'delta': {
          const delta = readText(event.data);
          this.#leaveStepsBehind(runId);
          // Buffered BEFORE the store write, and both are synchronous up to
          // here: adapters emit events without awaiting the handler
          // (`void this.#onEvent`), so only the synchronous prefix of each
          // handler is guaranteed to run in arrival order. Buffering there is
          // what keeps a terminal event that lands mid-write from flushing an
          // empty buffer and overtaking the prose that preceded it. The store
          // still receives this delta before `completeTurn` — that call is
          // enqueued on the same mutex, from a handler that started later.
          this.#bufferText(threadId, turnId, messageId, delta);
          this.#textOfTurn.set(turnId, (this.#textOfTurn.get(turnId) ?? '') + delta);
          // Persisted per delta, exactly as before: the batching is about how
          // OFTEN the phone is told, never about when this becomes durable.
          await this.#options.store.appendDelta(threadId, turnId, delta, now);
          break;
        }
        case 'thinking': {
          const delta = readText(event.data);
          this.#leaveStepsBehind(runId);
          // A chunk grows a thought in `segments` where it stands, and every
          // client places it by the same rule (`appendThinkingSegment`) — so
          // it is told in arrival order, from the handler's synchronous
          // prefix, exactly like a block below: announced after the await, a
          // block or a prose batch arriving meanwhile overtook it and the
          // client built its thought after them. Persistence follows at once.
          this.#options.notify(
            makeNotification(StreamNotification.ThinkingDelta, {
              threadId,
              turnId,
              messageId,
              delta,
            }),
          );
          await this.#options.store.appendThinking(threadId, turnId, delta, now);
          break;
        }
        case 'block': {
          const rawContent = convertViewToolBlock(readContent(event.data), this.#viewStore);
          const content = withProjectPaths(rawContent, this.#cwdByThread.get(threadId));
          // A step that started before a hand-off settles where it was shown,
          // quietly: that turn has ended for every client, and a second row
          // under the new message would repeat it.
          const stepId = content !== undefined ? blockIdOf(content) : undefined;
          if (stepId !== undefined) {
            if (!readSubagent(event.data)) {
              const running = isRunning(content);
              this.#trackStep(runId, stepId, running);
              // A step ended: a message waiting in the queue can go now.
              if (!running) void this.#deliverAtPause(threadId);
            }
            let steps = this.#stepsOfRun.get(runId);
            if (!steps) this.#stepsOfRun.set(runId, (steps = new Map()));
            const shownIn = steps.get(stepId);
            if (shownIn !== undefined && shownIn !== turnId) {
              await this.#options.store.settleStep(threadId, shownIn, content, now);
              break;
            }
            steps.set(stepId, turnId);
          }
          const input = pendingInputId(content);
          if (input !== undefined) this.#openInput(threadId, input);
          if (content !== undefined) {
            // A block flagged `beforeText` came from a parallel/background
            // activity while the main text was still streaming: the store slots
            // it before the open text run (never severing it), and the flag
            // rides on the notification so the phone's live buffer applies the
            // identical placement — live view and re-sync render the same order.
            const beforeText = readBeforeText(event.data);
            // Notified from the handler's SYNCHRONOUS prefix, before the store
            // write is awaited — which is the only part of a handler guaranteed
            // to run in arrival order, since adapters emit without awaiting
            // (`void this.#onEvent`). Announcing after the await let a delta
            // that arrived during it overtake the block: the phone was told
            // "Son 24." before the command whose output that sentence
            // describes, and the work log read out of order. CI caught it as
            // `[delta, delta, block]`.
            //
            // Persistence still follows immediately, and is what a re-sync
            // reads. Telling the phone before the disk agrees is the same
            // trade the streamed prose above already makes: when it becomes
            // durable is a separate question from when the phone is told.
            //
            // Where the block will stand (its index) is asked of the store
            // synchronously too, right before the write it describes is queued.
            const index = this.#options.store.blockIndex(threadId, turnId, content, beforeText);
            this.#notifyBlock({
              threadId,
              turnId,
              messageId,
              content,
              index,
              ...(beforeText ? { beforeText } : {}),
            });
            await this.#options.store.appendBlock(threadId, turnId, content, now, beforeText);
          }
          break;
        }
        case 'turn_completed': {
          // The final text an adapter reports covers its whole run; after a
          // hand-off part of that run is an earlier turn's answer, so the
          // streamed text (all of it this turn's) is the one to keep.
          const provided = runId === turnId ? readOptionalText(event.data) : undefined;
          // A turn ends once. An adapter whose CLI outlives its own end-of-turn
          // event can emit a second completion for the same turn (Claude Code
          // does, when the model leaves background work running and the CLI
          // wakes it again later); acting on it would notify the phone twice and
          // — worse — drain the message queue a second time, starting a queued
          // follow-up against a CLI that is still running.
          const alreadyEnded = await this.#hasEnded(threadId, turnId);
          if (alreadyEnded) break;
          // Clear the in-flight marker BEFORE persisting the terminal status.
          // `store.completeTurn` flips the turn's status to `completed` INSIDE
          // its mutation — observable via `getTurn` before the promise even
          // resolves — and `turn/list` derives `activeTurnId` from this map.
          // Clearing it first guarantees no observer (a racing `turn/list`, the
          // phone's "responding…" indicator) ever sees a turn reported as
          // `completed` yet still active; the two flip together.
          this.#markIdle(threadId);
          // Usage first: recorded while the turn is still open it rides the
          // turn's journal, and the end then writes the turn's file once.
          const usage = readUsage(event.data);
          if (usage) await this.#options.store.setUsage(threadId, turnId, usage, now);
          await this.#options.store.completeTurn(threadId, turnId, provided, now);
          const text = await this.#assistantText(turnId, provided);
          this.#options.notify(
            makeNotification(StreamNotification.TurnCompleted, {
              threadId,
              turnId,
              messageId,
              text,
              ...(usage !== undefined ? { usage } : {}),
            }),
          );
          this.#assistantByTurn.delete(turnId);
          this.#forgetRun(runId, turnId, threadId);
          void this.#cleanupAttachments(runId);
          await this.#persistAgentSession(threadId);
          this.#options.onTurnEnd?.({
            threadId,
            turnId,
            status: 'completed',
            ...(text ? { preview: text } : {}),
          });
          // What the turn changed is measured before anything else can run in
          // its folder — the next queued turn included.
          await this.#options.turnCheckpoints?.after(threadId, turnId);
          // Now there is an answer to summarize, so the thread can stop living
          // with the opening message as its name. Deliberately NOT awaited: it
          // spawns a CLI, and the queue must drain the instant the turn ends.
          void this.#nameThread(threadId, turnId, text);
          // The turn ended cleanly — this is the moment a queued follow-up runs.
          // A message sent now while this run was ending is already first in line.
          this.#sendNextAfterStop.delete(threadId);
          await this.#drainQueue(threadId);
          break;
        }
        case 'turn_error': {
          const message = readOptionalText(event.data) ?? 'agent error';
          // Clear the in-flight marker before persisting the terminal status
          // (same race as turn_completed — the status is observable via
          // `getTurn` before `failTurn` resolves).
          this.#markIdle(threadId);
          // Persist the reason as an error content block in the turn's history so
          // a `turn/list` re-sync (e.g. after a bridge restart) still shows *why*
          // the turn failed. NOT broadcast as a `stream/content/block` — the phone
          // renders the failure live from the `turn/error` notification below, so
          // notifying here too would double the banner. Best-effort.
          try {
            await this.#options.store.appendBlock(threadId, turnId, errorBlock(message), now);
          } catch {
            /* best-effort persistence */
          }
          await this.#options.store.failTurn(threadId, turnId, now);
          // A plan or provider limit, read once for every agent: the turn
          // carries it, and every client shows what can be done about it.
          const usageLimit = await this.#recordUsageLimit(threadId, turnId, message, event.data);
          this.#options.notify(
            makeNotification(StreamNotification.TurnError, {
              threadId,
              turnId,
              error: { code: JsonRpcErrorCode.BridgeError, message },
              ...(usageLimit !== undefined ? { usageLimit } : {}),
            } satisfies TurnErrorParams),
          );
          this.#assistantByTurn.delete(turnId);
          this.#forgetRun(runId, turnId, threadId);
          void this.#cleanupAttachments(runId);
          await this.#persistAgentSession(threadId);
          this.#options.onTurnEnd?.({ threadId, turnId, status: 'error', preview: message });
          await this.#options.turnCheckpoints?.after(threadId, turnId);
          // The agent broke (auth, balance, a dead CLI). Hold the queue instead
          // of feeding follow-ups to something that just failed — unless the
          // person stopped it to send a message now (some agents report a
          // stop as an error): that one runs.
          this.#holdOrSendNext(threadId, 'turnError');
          break;
        }
        case 'turn_aborted':
          // Clear the in-flight marker before persisting the terminal status
          // (same race as turn_completed).
          this.#markIdle(threadId);
          await this.#options.store.abortTurn(threadId, turnId, now);
          this.#options.notify(
            makeNotification(StreamNotification.TurnAborted, { threadId, turnId }),
          );
          this.#assistantByTurn.delete(turnId);
          this.#forgetRun(runId, turnId, threadId);
          void this.#cleanupAttachments(runId);
          // A stopped turn still opened (or continued) the agent's session: keep
          // it, or the next message would start the conversation over.
          await this.#persistAgentSession(threadId);
          // A stopped turn may have changed files before it stopped.
          await this.#options.turnCheckpoints?.after(threadId, turnId);
          // The user stopped this turn. They stopped it for a reason, so the
          // follow-ups they queued earlier wait for an explicit resume —
          // unless they stopped it to send one now: that one runs.
          this.#holdOrSendNext(threadId, 'turnAborted');
          break;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.#options.logger.warn(`agent event handling failed: ${message}`);
      // A non-terminal event failing is survivable — the turn keeps streaming
      // and the next event can still finish it. A TERMINAL one failing is not:
      // nothing else will ever move this turn out of `streaming`, so the phone
      // would sit on "responding…" until the app is killed. Persistence is
      // already retried where it is flaky (`DaemonState.writeJson`); this is the
      // last resort when it fails anyway — surface it instead of hanging.
      if (
        event.type === 'turn_completed' ||
        event.type === 'turn_error' ||
        event.type === 'turn_aborted'
      ) {
        this.#markIdle(threadId);
        this.#assistantByTurn.delete(turnId);
        this.#forgetRun(runId, turnId, threadId);
        void this.#options.turnCheckpoints?.after(threadId, turnId);
        try {
          await this.#options.store.failTurn(threadId, turnId, now);
          this.#options.notify(
            makeNotification(StreamNotification.TurnError, {
              threadId,
              turnId,
              error: {
                code: JsonRpcErrorCode.BridgeError,
                message: `the turn ended but could not be finalized: ${message}`,
              },
            }),
          );
        } catch (failErr) {
          this.#options.logger.error(
            `could not fail a turn whose terminal event threw: ${
              failErr instanceof Error ? failErr.message : String(failErr)
            }`,
          );
        }
        // However this turn ended, it ended badly — hold the queue rather than
        // starting the next turn on top of a thread we could not finalize.
        this.#pauseQueue(threadId, 'turnError');
      }
    }
  }

  /**
   * When [message] (with the adapter's structured hint in [data]) says the
   * agent hit a usage limit, keep it on the turn and answer it as clients get
   * it. Best-effort: a turn that fails is failed whether or not this lands.
   */
  async #recordUsageLimit(
    threadId: string,
    turnId: string,
    message: string,
    data: unknown,
  ): Promise<TurnUsageLimit | undefined> {
    const now = this.#options.now();
    const reading = classifyUsageLimit(message, readUsageLimitHint(data), now);
    if (!reading) return undefined;
    const limit: StoredUsageLimit = {
      agentId: this.#agentByThread.get(threadId) ?? this.#options.defaultAgent,
      ...(reading.resetsAt !== undefined ? { resetsAt: reading.resetsAt } : {}),
    };
    try {
      await this.#options.store.updateTurnMeta(threadId, turnId, (meta) => ({
        ...meta,
        usageLimit: limit,
      }));
    } catch (err) {
      this.#options.logger.warn(`could not record turn ${turnId}'s usage limit: ${String(err)}`);
    }
    return servedUsageLimit(limit, now);
  }

  /** A run ended: drop what linked it to the turns it answered, and whatever
   *  it was still asking (nothing waits on a run that is over). */
  #forgetRun(runId: string, turnId: string, threadId: string): void {
    void this.#withdrawRequests(threadId);
    this.#awaitingInput.delete(threadId);
    this.#turnOfRun.delete(runId);
    this.#runOfTurn.delete(turnId);
    this.#stepsOfRun.delete(runId);
    this.#runningStepsOfRun.delete(runId);
    this.#waitingRuns.delete(runId);
    this.#wakeStepWaiters(runId);
    this.#textOfTurn.delete(turnId);
  }

  /**
   * Remove a run's temp attachment directory once the run ends. Best-effort:
   * the agent has already read the files by completion, and a failure to delete
   * (e.g. the dir vanished) is non-fatal.
   */
  async #cleanupAttachments(turnId: string): Promise<void> {
    const dir = this.#attachmentDirByTurn.get(turnId);
    if (!dir) return;
    this.#attachmentDirByTurn.delete(turnId);
    try {
      await rm(dir, { recursive: true, force: true });
    } catch {
      /* best-effort */
    }
  }

  /**
   * Persist the agent's native session id for a thread so the on-disk history
   * fallback can locate its session log after a restart. Best-effort + idempotent.
   */
  async #persistAgentSession(threadId: string): Promise<void> {
    const agentId = this.#agentByThread.get(threadId);
    if (!agentId) return;
    const sessionId = this.#adapters.get(agentId)?.nativeSessionId(threadId);
    if (!sessionId) return;
    try {
      await this.#options.store.setAgentSession(threadId, sessionId);
    } catch (err) {
      this.#options.logger.warn(
        `persist agent session failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * The mirror of {@link AgentManager.#persistAgentSession}: hand the persisted
   * native session id back to the adapter before a turn runs, so a conversation
   * continues in the SAME agent session after the bridge restarts instead of
   * silently starting a new one (the phone would keep its history — read off
   * the agent's own transcript — while the agent had lost the context).
   *
   * Every adapter adopts (`IAgentAdapter.adoptNativeSession`); one that
   * already holds a session for the thread keeps it. The id is only offered
   * when the stored session belongs to the SAME agent — a thread switched to
   * another agent must not inherit the previous one's id.
   */
  async #restoreAgentSession(
    threadId: string,
    agentId: AgentId,
    adapter: IAgentAdapter,
  ): Promise<void> {
    if (adapter.nativeSessionId(threadId)) return; // already live in this process
    try {
      const source = await this.#options.store.getHistorySource(threadId);
      if (!source.agentSessionId || source.agentId !== agentId) return;
      adapter.adoptNativeSession(threadId, source.agentSessionId);
    } catch (err) {
      // Best-effort: without it the turn simply starts a new agent session.
      this.#options.logger.warn(
        `restore agent session failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Whether the store already considers this turn ended, used to ignore a
   * duplicate terminal event from an adapter whose CLI outlived its own
   * end-of-turn signal.
   *
   * Reads the store rather than the in-flight map: the map is also cleared by a
   * cancel and by a restart sweep, and "did this turn already end" is a question
   * only the persisted status can answer. A turn the store cannot find is
   * treated as not ended, so an unknown id still follows the normal path and
   * fails there with its own error.
   */
  async #hasEnded(threadId: string, turnId: string): Promise<boolean> {
    try {
      const turn = await this.#options.store.getTurn(turnId);
      return (
        turn.threadId === threadId &&
        (turn.status === 'completed' ||
          turn.status === 'error' ||
          turn.status === 'aborted' ||
          turn.status === 'cancelled')
      );
    } catch {
      return false;
    }
  }

  async #assistantText(turnId: string, provided: string | undefined): Promise<string> {
    if (provided !== undefined) return provided;
    try {
      const turn = await this.#options.store.getTurn(turnId);
      const assistant = turn.messages.find((m) => m.role === 'assistant');
      return typeof assistant?.content === 'string' ? assistant.content : '';
    } catch {
      return '';
    }
  }
}

/** The id of an approval or question a block asks the user for, if it is one
 *  still open (a settled card carries its `outcome`). */
function pendingInputId(content: unknown): string | undefined {
  if (!content || typeof content !== 'object') return undefined;
  const block = content as {
    type?: unknown;
    approvalId?: unknown;
    questionId?: unknown;
    outcome?: unknown;
  };
  if (block.outcome !== undefined) return undefined;
  if (block.type === 'approval' && typeof block.approvalId === 'string') return block.approvalId;
  if (block.type === 'question' && typeof block.questionId === 'string') return block.questionId;
  return undefined;
}

function readText(data: unknown): string {
  if (data && typeof data === 'object' && 'text' in data) {
    const text = (data as { text: unknown }).text;
    if (typeof text === 'string') return text;
  }
  return '';
}

/** Extract a structured `content` block (MessageContent JSON) from a block event. */
function readContent(data: unknown): unknown {
  if (data && typeof data === 'object' && 'content' in data) {
    return (data as { content: unknown }).content;
  }
  return undefined;
}

/**
 * Extract a block event's `beforeText` marker: `true` when the adapter emitted
 * the block while the assistant's main text was still streaming (a parallel/
 * background activity), so it must be ordered before the open text run.
 */
function readBeforeText(data: unknown): boolean {
  return (
    data !== null &&
    typeof data === 'object' &&
    'beforeText' in data &&
    (data as { beforeText: unknown }).beforeText === true
  );
}

/**
 * Extract a block event's `subagent` marker: `true` when a subagent took the
 * step inside itself. It is shown like any other, but the agent is not in it.
 */
function readSubagent(data: unknown): boolean {
  return (
    data !== null &&
    typeof data === 'object' &&
    'subagent' in data &&
    (data as { subagent: unknown }).subagent === true
  );
}

function readOptionalText(data: unknown): string | undefined {
  if (data && typeof data === 'object' && 'text' in data) {
    const text = (data as { text: unknown }).text;
    if (typeof text === 'string') return text;
  }
  return undefined;
}

/**
 * The entry of `models` a thread on `id` runs: the one with that id, else the
 * alias that runs that model today (its `version`) — a thread pinned to
 * `claude-opus-5-5` gets the knobs of `opus`, which Claude Code lists that
 * model under. The desktop (`modelFor` in `$lib/models`) and the phone
 * (`modelFor` in `agent_model.dart`) apply the same rule.
 */
export function modelFor(models: readonly AgentModel[], id: string): AgentModel | undefined {
  return models.find((m) => m.id === id) ?? models.find((m) => m.version === id);
}

/** Extract `{ tokens, contextWindow? }` from a turn_completed event's data. */
function readUsage(data: unknown): { tokens: number; contextWindow?: number } | undefined {
  if (!data || typeof data !== 'object' || !('usage' in data)) return undefined;
  const usage = (data as { usage: unknown }).usage;
  if (!usage || typeof usage !== 'object') return undefined;
  const tokens = (usage as { tokens?: unknown }).tokens;
  if (typeof tokens !== 'number') return undefined;
  const window = (usage as { contextWindow?: unknown }).contextWindow;
  return {
    tokens,
    ...(typeof window === 'number' ? { contextWindow: window } : {}),
  };
}

/** How long one agent's CLI may take to list its sessions. */
export const SESSION_LIST_TIMEOUT_MS = 10_000;

/** [promise]'s value, or `undefined` once [ms] have passed. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
