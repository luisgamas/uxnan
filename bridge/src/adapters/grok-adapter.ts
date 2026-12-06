/**
 * Grok adapter (real agent) — driven over the **Agent Client Protocol (ACP)**.
 *
 * Grok is xAI's coding CLI (`grok`). Its `grok agent stdio` subcommand speaks
 * JSON-RPC 2.0 over newline-delimited stdio — the same ACP framing as `zero acp`
 * and `codex app-server`, so we reuse that transport (`NdjsonRpc`) and play the
 * ACP *client* (the role an editor like Zed plays): we drive Grok and answer
 * Grok's permission prompts.
 *
 * ## Why `grok agent stdio` (vs `grok -p` headless)
 * `grok -p --output-format streaming-json` is one-directional with no interactive
 * permission responder. `grok agent stdio` is two-way: Grok sends
 * `session/request_permission` and the client replies, so the bridge can gate a
 * tool through the phone's approval card (like Codex/OpenCode/Zero).
 *
 * ## Protocol (verified against a live `grok 0.2.93` handshake)
 *  - `initialize` → `{ agentCapabilities, authMethods, _meta:{ modelState } }`.
 *    `_meta.modelState.availableModels` carries the full per-model info
 *    (`totalContextTokens`, `reasoningEfforts`), so model discovery needs no
 *    extra call or a session.
 *  - `session/new { cwd, mcpServers:[] }` → `{ sessionId, models }`. We advertise
 *    `fs:{readTextFile:false,writeTextFile:false}` so Grok does its own local file
 *    I/O and never asks the client for `fs/*`.
 *  - `session/set_model { sessionId, modelId }` — standard ACP model select
 *    (returns `{_meta:{model:{Ok}}}` + a `model_changed` update).
 *  - `session/set_config_option { sessionId, configId, value }` — Grok offers
 *    reasoning effort as a session config option (`reasoning_effort`, category
 *    `thought_level`: `xhigh`/`high`/`medium`/`low`), so the chosen effort goes
 *    there.
 *  - Permissions are per session and set by the bridge, never left to Grok's
 *    own configuration: `session/new` / `session/load` take `_meta.yoloMode`
 *    (always-approve) and `_meta.autoMode` (Grok's own reviewer), and
 *    `session/set_mode` takes `plan` / `default` (it validates the id and
 *    answers with a `current_mode_update`). See {@link GrokPermission}.
 *  - `session/prompt { prompt:[{type:'text',text}] }` — a REQUEST that resolves
 *    with `{ stopReason }` when the turn ends (our `turn_completed` signal).
 *  - `session/update` notifications: `agent_message_chunk`→delta,
 *    `agent_thought_chunk`→thinking, `tool_call`/`tool_call_update`→block,
 *    `plan`→plan block.
 *  - `session/request_permission { toolCall, options:[{optionId,name,kind}] }` —
 *    routed to the bridge's approval round-trip; we reply the chosen `optionId`
 *    (matched by `kind`: allow_once/allow_always/reject_once).
 *  - `session/cancel` (notification) ← cancelTurn.
 *
 * ## Verification note
 * The handshake, model discovery, the per-turn stream (`tool_call` / `plan`,
 * mapped in `acp-tools.ts`), token usage and the command list were exercised
 * live, and so were the effort (`session/set_config_option`) and the
 * `session/request_permission` round-trip — see bridge/docs/agents.md.
 *
 * See bridge/FOR-DEV.md (agent adapters) and bridge/docs/testing.md.
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import type {
  AgentCapabilities,
  AgentCommand,
  AgentConfig,
  AgentId,
  AgentModel,
  AgentModelOptionValue,
  ApprovalDecision,
  GenerateTitleOptions,
  NativeSessionInfo,
  QuestionItem,
  SendTurnOptions,
} from '@uxnan/shared';
import { DEFAULT_ACCESS_MODE } from '@uxnan/shared';
import { BaseAgentAdapter } from './base-adapter.js';
import { answersByQuestion, type ApprovalRequester, type QuestionRequester } from './user-input.js';
import { listGrokSessions } from './native-sessions.js';
import { acpMcpServers, acpSupportsHttpMcp, type AcpMcpServerHttp } from './acp-mcp.js';
import { buildTitlePrompt, runTitleOneShot, sanitizeTitle } from '../agents/thread-title.js';
import { defaultSpawn, spawnPiped, type SpawnFn } from './spawn.js';
// The generic NDJSON JSON-RPC 2.0 transport (also used by the Codex app-server).
import { CodexAppServerRpc as NdjsonRpc, RpcError } from './codex-app-server.js';
import {
  assistantResponseBoundaryBlock,
  planBlock,
  withBlockId,
  type PlanStepBlock,
} from './content-blocks.js';
import { acpPrompt } from './turn-input.js';
import { reasoningOption, reasoningValue } from './run-options.js';
import {
  acpPlanSteps,
  acpToolBlock,
  acpToolKind,
  acpToolStartBlock,
  type AcpToolCall,
} from './acp-tools.js';

const GROK_CAPABILITIES: AgentCapabilities = {
  // All four modes, each set on the session itself (see {@link GrokPermission}
  // and `#applySessionMode`), measured on grok 1.0.104: *request approval* asks
  // for each gated tool even where the user's own Grok configuration says
  // `auto`; *approve for me* is Grok's reviewer (what it will not allow goes to
  // the person); *full access* is always-approve; *plan only* is Grok's plan
  // mode, which refuses every edit but the plan file.
  accessModes: ['requestApproval', 'approveForMe', 'fullAccess', 'plan'],
  streaming: true,
  // ACP `session/request_permission` gives real per-action approvals.
  approvals: true,
  // `agentCapabilities.loadSession` + `session/load` → resume across turns.
  forking: true,
  // Delivered inline: Grok's ACP advertises `promptCapabilities.image` (since
  // 1.0.104) and takes `image` blocks on `session/prompt`. See `takesInlineImages`.
  images: true,
  // `session/prompt` itself returns only `{ stopReason }`, but the stream's
  // `turn_completed` update carries a full `usage` block — captured from a real
  // run: `{ inputTokens, outputTokens, totalTokens, cachedReadTokens,
  // reasoningTokens }`.
  reportsContextUsage: true,
  // ACP advertises slash commands via `available_commands_update` (captured below).
  commands: true,
};

/** How a run should answer Grok's permission prompts. */
type PermissionPosture = 'interactive' | 'approveSession';

/**
 * The permission state a session is put in, per the thread's access mode. Each
 * is set explicitly on the session — `session/new` takes them as `_meta`, and a
 * session Grok already holds takes them on `session/load` — because what Grok
 * would do on its own comes from the user's files (`[ui] permission_mode`, the
 * `defaultMode` of Claude settings), which are not the conversation's choice.
 * Measured on 1.0.104, under a process whose own mode was `auto`:
 *  - `ask`:  `_meta { autoMode: false, yoloMode: false }` on `session/new`
 *    asked for every shell write (the measured `rm -rf` ran unasked before).
 *  - `auto`: `_meta { autoMode: true }`; what Grok's reviewer will not allow
 *    reaches the person as a permission request.
 *  - `full`: `_meta { yoloMode: true }`, always-approve: no request at all.
 * Leaving a state is not symmetric: `autoMode: false` does not leave auto, and
 * neither does `session/set_mode`; toggling always-approve on and then off
 * does, and lands in ask (see {@link GrokAdapter.#applyPermission}).
 */
export type GrokPermission = 'ask' | 'auto' | 'full';

/** The permission fields of `session/new` / `session/load` `_meta`. */
export interface GrokSessionMeta {
  yoloMode?: boolean;
  autoMode?: boolean;
}

export interface GrokAdapterOptions {
  /** Home directory its session store is listed from (tests); the user's by default. */
  homeDir?: string;
  /** Resolved `grok` executable path (found by `locateAgent`, `agents/agent-installs.ts`). */
  binaryPath?: string;
  /** Args prepended before the adapter args (e.g. `[grok.js]` when run via node). */
  prependArgs?: string[];
  /** Default model id when the turn doesn't pick one. */
  defaultModel?: string;
  /**
   * Route an ACP `session/request_permission`, and leaving plan mode
   * (`_x.ai/exit_plan_mode`), to the person; resolves with their
   * {@link ApprovalDecision}. Absent in tests → interactive requests fail safe
   * to reject.
   */
  onApprovalRequest?: ApprovalRequester;
  /**
   * Route Grok's `_x.ai/ask_user_question` to the person; resolves with one
   * array of chosen labels per question, empty when they skipped it. Absent →
   * the question is skipped (`skip_interview`), never an error.
   */
  onQuestionRequest?: QuestionRequester;
  /** Injected `grok agent stdio` spawner (tests). */
  spawnAcp?: () => SpawnedAcp;
}

/** Streams + lifecycle a `spawnAcp` implementation returns. */
export interface SpawnedAcp {
  stdin: Writable;
  stdout: Readable;
  onClose: (cb: (code: number | null) => void) => void;
  kill: () => void;
}

interface ActiveRun {
  bridgeTurnId: string;
  threadId: string;
  sessionId: string;
  /** Accumulated assistant text, for `turn_completed`. */
  full: string;
  /** Tool calls in flight, keyed by ACP `toolCallId` (emit a block at terminal). */
  tools: Map<string, AcpToolCall>;
  /** Tool ids already emitted as a block. */
  emitted: Set<string>;
  /** How this run answers permission prompts (from the thread's access mode). */
  posture: PermissionPosture;
  /** `turn_completed`'s tokens: the context figure only when the prompt result has none (see {@link promptContextTokens}). */
  tokens?: number;
  finished: boolean;
}

/**
 * The context a finished turn leaves, from the `_meta` of its `session/prompt`
 * result: `totalTokens` is the LAST model call of the turn (captured: the result
 * says 22,016 for a turn whose `turn_completed` sums to 43,814 over two calls).
 * Undefined when the result carries none, as on an older Grok.
 */
export function promptContextTokens(meta: unknown): number | undefined {
  if (!isRecord(meta)) return undefined;
  const total = num(meta['totalTokens']);
  return total > 0 ? Math.round(total) : undefined;
}

/**
 * Tokens from Grok's `turn_completed` usage block. Its `totalTokens` is the SUM
 * over every model call of the turn, not the size of the context (it roughly
 * doubles per tool call), so it is only the fallback behind
 * {@link promptContextTokens}. Falls back to `inputTokens + outputTokens` when
 * a build omits `totalTokens`. `cachedReadTokens` is a SUBSET of `inputTokens`
 * (as in Codex's `cached_input_tokens`), so adding it would double-count.
 */
export function grokUsageTokens(usage: unknown): number | undefined {
  if (!isRecord(usage)) return undefined;
  const total = num(usage['totalTokens']);
  if (total > 0) return Math.round(total);
  const sum = num(usage['inputTokens']) + num(usage['outputTokens']);
  return sum > 0 ? Math.round(sum) : undefined;
}

/** One model as reported by Grok's ACP `modelState.availableModels`. */
interface GrokAcpModel {
  modelId?: unknown;
  name?: unknown;
  description?: unknown;
  _meta?: {
    totalContextTokens?: unknown;
    /** The window sizes the model can run at (`[256000, 500000]`); the first is the one it starts at. */
    contextWindows?: unknown;
    supportsReasoningEffort?: unknown;
    reasoningEfforts?: unknown;
  };
}

/** Grok's `modelState` (present on both `initialize._meta` and `session/new`). */
interface GrokModelState {
  currentModelId?: unknown;
  availableModels?: GrokAcpModel[];
}

function defaultSpawnAcp(binaryPath: string, prependArgs: string[], cwd: string): () => SpawnedAcp {
  return () => {
    const child = spawnPiped(binaryPath, [...prependArgs, 'agent', 'stdio'], { cwd });
    return {
      stdin: child.stdin,
      stdout: child.stdout,
      onClose: (cb) => child.on('close', cb),
      kill: () => child.kill(),
    };
  };
}

/** The id Grok gives its reasoning-effort config option (2026-09). */
const GROK_EFFORT_OPTION = 'reasoning_effort';

/** The card's text when the person is asked to leave plan mode (see `_x.ai/exit_plan_mode`). */
const START_IMPLEMENTING = 'Start implementing this plan';

/** The id of the `thought_level` option among a session's `configOptions`, if any. */
export function effortOptionId(configOptions: unknown): string | undefined {
  if (!Array.isArray(configOptions)) return undefined;
  const option = configOptions.find((o) => isRecord(o) && o['category'] === 'thought_level');
  return isRecord(option) && str(option['id']) ? str(option['id']) : undefined;
}

/** How long a folder's command list is reused. */
const COMMANDS_TTL_MS = 60_000;
/** How long a listing waits for a fresh session to announce its commands (≈2.5 s measured). */
const COMMANDS_WAIT_MS = 8_000;
const COMMANDS_POLL_MS = 100;

/**
 * Commands Grok announces that the bridge does not offer: the access mode is
 * the thread's own (`always-approve` would override it behind its back), and
 * the status line and memory browser are screens of Grok's terminal UI.
 */
const GROK_BRIDGE_OWNED_COMMANDS = new Set(['always-approve', 'statusline', 'memory']);

/**
 * Grok's `availableCommands` (`[{ name, description, input: { hint } | null }]`)
 * as commands. A command that is one of the skills Grok reads (a `SKILL.md`
 * in `~/.agents/skills`, `~/.grok/skills` or the same folders of [cwd]) is
 * labelled a skill; the rest are Grok's own. Both run natively as `/name args`.
 */
export function parseGrokCommands(
  raw: unknown[],
  cwd?: string,
  isSkill: (name: string) => boolean = (name) => grokSkillExists(name, cwd),
): AgentCommand[] {
  const commands: AgentCommand[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const name = str(item['name']);
    if (!name || GROK_BRIDGE_OWNED_COMMANDS.has(name)) continue;
    const description = str(item['description']);
    const hint = isRecord(item['input']) ? str(item['input']['hint']) : '';
    commands.push({
      name,
      source: isSkill(name) ? 'skill' : 'acp',
      headlessSupported: true,
      ...(description ? { description } : {}),
      ...(hint ? { argumentHint: hint } : {}),
    });
  }
  return commands;
}

function grokSkillExists(name: string, cwd?: string): boolean {
  if (!/^[\w.-]+$/.test(name)) return false;
  const roots = [homedir(), ...(cwd ? [cwd] : [])];
  return roots.some((root) =>
    ['.agents', '.grok'].some((dir) => existsSync(join(root, dir, 'skills', name, 'SKILL.md'))),
  );
}

export class GrokAdapter extends BaseAgentAdapter {
  readonly agentId: AgentId = 'grok';
  readonly capabilities = GROK_CAPABILITIES;

  readonly #binaryPath: string;
  readonly #prependArgs: string[];
  readonly #defaultModel: string | undefined;
  readonly #onApprovalRequest: GrokAdapterOptions['onApprovalRequest'];
  readonly #onQuestionRequest: GrokAdapterOptions['onQuestionRequest'];
  readonly #spawnAcp: () => SpawnedAcp;
  /** Ends the running `grok agent stdio` (closing the RPC alone leaves it
   *  alive, and a live child keeps a stopping bridge from exiting). */
  #killAcp: (() => void) | undefined;
  /** One-shot spawner for side errands that must not touch the ACP session. */
  readonly #spawnOneShot: SpawnFn = defaultSpawn;
  /** sessionId → in-flight run, to route session-scoped updates/permissions. */
  readonly #runBySession = new Map<string, ActiveRun>();
  /** turnId → in-flight run, for cancellation. */
  readonly #active = new Map<string, ActiveRun>();
  /** sessionId → last model we set. */
  readonly #modelBySession = new Map<string, string>();
  /** sessionId → last reasoning effort we set. */
  readonly #effortBySession = new Map<string, string>();
  /** sessionId → the permission state this process put the session in (see {@link GrokPermission}). */
  readonly #permissionBySession = new Map<string, GrokPermission>();
  /** sessionId → whether the session is in plan mode, as Grok last said (`current_mode_update`) or we asked. */
  readonly #planBySession = new Map<string, boolean>();
  /** sessionId → the id of its `thought_level` config option (see #applyEffort). */
  readonly #effortOptionBySession = new Map<string, string>();
  /** Each folder's commands, from its sessions' `available_commands_update` (see listCommands). */
  readonly #commandsByCwd = new Map<string, { at: number; commands: AgentCommand[] }>();
  /** sessionId → the folder it runs in, so a command update is filed under it. */
  readonly #cwdBySession = new Map<string, string>();
  /** sessionId → the commands its latest update announced (it can beat `session/new`'s answer). */
  readonly #commandsBySession = new Map<string, AgentCommand[]>();
  /** Grok's current model list: from `initialize`, each `session/new`, and every `_x.ai/models/update`. */
  #modelsCache: AgentModel[] | null = null;
  #rpc: NdjsonRpc | null = null;
  readonly #homeDir: string;
  /** The ACP process advertised HTTP MCP servers (`initialize`) — Uxnan Desktop's tools are offered only then. */
  #mcpHttp = false;
  #init: Promise<NdjsonRpc> | null = null;
  /** Agent-wide folder, home: model catalogs and every other agent-wide work
   *  run here, so a renamed or deleted project folder cannot break them. A
   *  turn carries its own `cwd` and never writes this. */
  #defaultCwd = homedir();

  /**
   * The directory a turn without its own `cwd` runs in — where the bridge must
   * place per-turn attachment files so this CLI can open them (see
   * `agents/attachments.ts`).
   */
  defaultCwd(): string {
    return this.#defaultCwd;
  }

  /** Grok's sessions in a folder, from its own session store (`native-sessions.ts`). */
  listNativeSessions(cwd: string): Promise<NativeSessionInfo[]> {
    return listGrokSessions(this.#homeDir, cwd);
  }

  constructor(options: GrokAdapterOptions = {}) {
    super();
    this.#binaryPath = options.binaryPath ?? 'grok';
    this.#prependArgs = options.prependArgs ?? [];
    this.#homeDir = options.homeDir ?? homedir();
    this.#defaultModel = options.defaultModel;
    this.#onApprovalRequest = options.onApprovalRequest;
    this.#onQuestionRequest = options.onQuestionRequest;
    this.#spawnAcp =
      options.spawnAcp ?? defaultSpawnAcp(this.#binaryPath, this.#prependArgs, this.#defaultCwd);
  }

  /**
   * List the models this Grok install reports, for `agent/models`. Grok returns
   * them (with context window + reasoning-effort knobs) in the `initialize`
   * handshake's `_meta.modelState`, so we just start the ACP process and read
   * them — no extra CLI call and no session needed. The live process keeps the
   * list current (`_x.ai/models/update`), so it is read on every call rather
   * than cached for the life of the process.
   */
  async listModels(): Promise<AgentModel[]> {
    try {
      await this.#ensureAcp();
    } catch {
      return [];
    }
    return this.#modelsCache ?? [];
  }

  /** Adopt Grok's model list; an empty one keeps the last known list. */
  #adoptModels(state: GrokModelState | undefined): void {
    const models = mapGrokModels(state, this.#defaultModel);
    if (models.length > 0) this.#modelsCache = models;
  }

  /**
   * Grok takes images inline: its ACP advertises `promptCapabilities.image`
   * (since 1.0.104) and each image rides as an `image` block right after its
   * label (`acpPrompt`).
   */
  takesInlineImages(): boolean {
    // FOR-DEV: what Grok does with the block is unmeasured — its free allowance
    // was spent while verifying (an `image` block parses, the model call was
    // refused); see bridge/FOR-DEV.md → agent CLI drift follow-ups.
    return true;
  }

  get defaultModel(): string | undefined {
    return this.#defaultModel;
  }

  start(_config: AgentConfig): Promise<void> {
    return Promise.resolve();
  }

  async stop(): Promise<void> {
    for (const run of this.#active.values()) run.finished = true;
    this.#active.clear();
    this.#runBySession.clear();
    this.#forgetProcessState();
    if (this.#rpc) {
      this.#rpc.close();
      this.#rpc = null;
      this.#init = null;
    }
    this.#killAcp?.();
    this.#killAcp = undefined;
  }

  async sendTurn(request: SendTurnOptions): Promise<void> {
    let options = request;
    const { threadId, turnId } = options;
    const cwd = options.cwd ?? this.#defaultCwd;
    const model = options.service ?? this.#defaultModel;

    let rpc: NdjsonRpc;
    try {
      rpc = await this.#ensureAcp();
    } catch (err) {
      return this.#failTurn(threadId, turnId, `failed to start grok agent: ${errorMessage(err)}`);
    }

    // Resolve the ACP session for this thread (new, or load a persisted one).
    let sessionId: string;
    const resumed = this.nativeSessionId(threadId);
    try {
      sessionId = await this.#ensureSession(
        rpc,
        threadId,
        cwd,
        acpMcpServers(options.mcpServers, cwd, this.#mcpHttp),
        permissionFor(options.accessMode),
      );
    } catch (err) {
      return this.#failTurn(threadId, turnId, `grok session failed: ${errorMessage(err)}`);
    }

    // A stored session Grok would not load was replaced: the new one starts
    // from what the conversation said so far.
    if (resumed !== undefined && sessionId !== resumed) {
      options = await this.withRecoveredHistory(options);
    }
    try {
      await this.#applyPlanMode(rpc, sessionId, options.accessMode === 'plan');
    } catch (err) {
      // Running outside the mode the thread chose would break its promise.
      return this.#failTurn(
        threadId,
        turnId,
        `grok could not switch plan mode: ${errorMessage(err)}`,
      );
    }

    if (model) await this.#applyModel(rpc, sessionId, model);
    const effort = reasoningValue(options);
    if (effort) await this.#applyEffort(rpc, sessionId, effort);

    const run: ActiveRun = {
      bridgeTurnId: turnId,
      threadId,
      sessionId,
      full: '',
      tools: new Map(),
      emitted: new Set(),
      posture: postureFor(options.accessMode),
      finished: false,
    };
    this.#active.set(turnId, run);
    this.#runBySession.set(sessionId, run);
    this.emit({ type: 'turn_started', threadId, turnId });
    // `session/prompt` is a REQUEST that only resolves when the whole turn ends,
    // so we DON'T await it here (that would block sendTurn until completion) —
    // we fire it and finalize the turn on its resolution. Updates + permission
    // prompts arrive via notifications/server-requests meanwhile.
    rpc
      // timeout 0: a turn may run arbitrarily long, so never auto-reject it.
      .request<{ stopReason?: string; _meta?: unknown }>(
        'session/prompt',
        { sessionId, prompt: acpPrompt(options) },
        0,
      )
      .then((result) => this.#completeTurn(run, result?.stopReason ?? 'end_turn', result?._meta))
      .catch((err) => {
        // A rejected prompt (or a dead process) ends the turn as an error, unless
        // it was already finished by a cancel.
        if (!run.finished) this.#finishError(run, `grok prompt failed: ${errorMessage(err)}`);
      });
  }

  /**
   * Name a conversation with a one-shot run. `grok -p` is its documented single-turn form: it prints the reply to stdout
   * and exits, so nothing touches the ACP session this thread runs on.
   *
   * Grok announces no cheap tier (its ACP `initialize` handshake lists the
   * account's models, nothing ranks them), so the model is the conversation's
   * own, else the configured default, else Grok's own (`-m`).
   */
  async generateTitle(options: GenerateTitleOptions): Promise<string | undefined> {
    const prompt = buildTitlePrompt(options.userText, options.assistantText);
    const cwd = options.cwd ?? this.#defaultCwd;
    const model = options.model ?? this.#defaultModel;
    const args = [...(model !== undefined ? ['-m', model] : []), '-p', prompt];
    const raw = await runTitleOneShot(() =>
      this.#spawnOneShot(this.#binaryPath, [...this.#prependArgs, ...args], cwd),
    );
    return raw === undefined ? undefined : sanitizeTitle(raw);
  }

  async cancelTurn(threadId: string, turnId: string): Promise<void> {
    const run = this.#active.get(turnId);
    if (!run) return;
    run.finished = true;
    this.#active.delete(turnId);
    this.#runBySession.delete(run.sessionId);
    if (this.#rpc) this.#rpc.notify('session/cancel', { sessionId: run.sessionId });
    this.emit({ type: 'turn_aborted', threadId, turnId });
  }

  /** Lazy ACP lifecycle: spawn `grok agent stdio` → initialize → return the RPC. */
  #ensureAcp(): Promise<NdjsonRpc> {
    if (this.#init) return this.#init;
    this.#init = (async () => {
      const streams = this.#spawnAcp();
      this.#killAcp = () => streams.kill();
      const rpc = new NdjsonRpc(
        { stdin: streams.stdin, stdout: streams.stdout, onClose: () => this.#handleAcpClose() },
        {
          onNotification: (method, params) => this.#onNotification(method, params),
          onServerRequest: (method, params) => this.#onServerRequest(method, params),
        },
      );
      streams.onClose((code) => rpc.onProcessClose(code));
      try {
        const init = await rpc.request<{ _meta?: { modelState?: GrokModelState } }>('initialize', {
          protocolVersion: 1,
          clientCapabilities: {
            fs: { readTextFile: false, writeTextFile: false },
            terminal: false,
          },
          clientInfo: { name: 'uxnan-bridge', version: '1.0.0' },
        });
        this.#mcpHttp = acpSupportsHttpMcp(init);
        // Grok reports its models in the handshake — kept for `agent/models`.
        this.#adoptModels(init?._meta?.modelState);
      } catch (err) {
        rpc.close();
        streams.kill();
        throw err;
      }
      this.#rpc = rpc;
      return rpc;
    })().catch((err) => {
      this.#init = null;
      throw err;
    });
    return this.#init;
  }

  /**
   * Get (or create/load) the ACP session id for a thread, in the permission
   * state [permission] asks for. A session Grok will not load is replaced by a
   * new one (the caller carries the conversation's history into it).
   */
  async #ensureSession(
    rpc: NdjsonRpc,
    threadId: string,
    cwd: string,
    mcpServers: AcpMcpServerHttp[] = [],
    permission: GrokPermission = 'full',
  ): Promise<string> {
    const known = this.nativeSessionId(threadId);
    if (known) {
      // The same process still holds it (common case); a restarted process needs
      // session/load to re-attach. Try load; fall through to new on failure.
      try {
        const applied = this.#permissionBySession.get(known);
        // What a process starts a loaded session in is Grok's own configuration,
        // so a session this process has not set yet is never taken to be in
        // the state asked for.
        for (const meta of permissionLoads(applied, permission)) {
          await rpc.request('session/load', { sessionId: known, cwd, mcpServers, _meta: meta });
        }
        this.#permissionBySession.set(known, permission);
        this.#cwdBySession.set(known, cwd);
        return known;
      } catch {
        this.refuseNativeSession(threadId);
        this.#modelBySession.delete(known);
        this.#effortBySession.delete(known);
        this.#permissionBySession.delete(known);
        this.#planBySession.delete(known);
      }
    }
    const res = await rpc.request<{
      sessionId: string;
      configOptions?: unknown;
      _meta?: { modelState?: GrokModelState };
    }>('session/new', { cwd, mcpServers, _meta: permissionMeta(permission) });
    this.#adoptModels(res._meta?.modelState);
    this.setNativeSession(threadId, res.sessionId);
    this.#permissionBySession.set(res.sessionId, permission);
    // A new session starts outside plan mode.
    this.#planBySession.set(res.sessionId, false);
    this.#cwdBySession.set(res.sessionId, cwd);
    const effortOption = effortOptionId(res.configOptions);
    if (effortOption) this.#effortOptionBySession.set(res.sessionId, effortOption);
    return res.sessionId;
  }

  /**
   * Put the session in plan mode, or out of it (`session/set_mode` `plan` /
   * `default`: Grok validates the id and answers with a `current_mode_update`).
   * Plan mode holds in every permission state: Grok refuses every edit but its
   * plan file, whatever else is allowed. Asked once per change — and on a
   * session this process has not heard from, since a restarted process does not
   * say which mode it loaded. Never touches the permission state (measured:
   * `default` does not leave auto, and does not enter ask).
   */
  async #applyPlanMode(rpc: NdjsonRpc, sessionId: string, plan: boolean): Promise<void> {
    if (this.#planBySession.get(sessionId) === plan) return;
    await rpc.request('session/set_mode', { sessionId, modeId: plan ? 'plan' : 'default' });
    this.#planBySession.set(sessionId, plan);
  }

  /** Point the session at a model (best-effort; an unknown model keeps Grok's). */
  async #applyModel(rpc: NdjsonRpc, sessionId: string, model: string): Promise<void> {
    if (this.#modelBySession.get(sessionId) === model) return;
    try {
      await rpc.request('session/set_model', { sessionId, modelId: model });
      this.#modelBySession.set(sessionId, model);
    } catch {
      /* model unknown to Grok → keep its active model */
    }
  }

  /**
   * Set the session's reasoning effort (best-effort). Grok offers it as a
   * session config option of category `thought_level` (`reasoning_effort`:
   * `xhigh`/`high`/`medium`/`low`), set with `session/set_config_option` —
   * verified live: the answer carries the option's new value, a
   * `config_option_update` follows, and an unknown value is refused.
   * (`session/set_mode` is the session's mode — `plan` / `default` — not an
   * effort knob.)
   */
  async #applyEffort(rpc: NdjsonRpc, sessionId: string, effort: string): Promise<void> {
    if (this.#effortBySession.get(sessionId) === effort) return;
    const configId = this.#effortOptionBySession.get(sessionId) ?? GROK_EFFORT_OPTION;
    try {
      await rpc.request('session/set_config_option', { sessionId, configId, value: effort });
      this.#effortBySession.set(sessionId, effort);
    } catch {
      /* effort unknown to Grok → keep its active effort */
    }
  }

  /** A new process holds none of what this one was told about its sessions. */
  #forgetProcessState(): void {
    this.#modelBySession.clear();
    this.#effortBySession.clear();
    this.#permissionBySession.clear();
    this.#planBySession.clear();
  }

  #handleAcpClose(): void {
    this.#rpc = null;
    this.#init = null;
    this.#forgetProcessState();
    for (const run of this.#active.values()) {
      if (run.finished) continue;
      run.finished = true;
      this.emit({
        type: 'turn_error',
        threadId: run.threadId,
        turnId: run.bridgeTurnId,
        data: { text: 'grok agent process exited unexpectedly' },
      });
    }
    this.#active.clear();
    this.#runBySession.clear();
  }

  /** Route a `session/update` notification to the run + bridge events. */
  #onNotification(method: string, params: unknown): void {
    // The model list changed (same `modelState` shape as the handshake's).
    if (method === '_x.ai/models/update') {
      this.#adoptModels(params as GrokModelState | undefined);
      return;
    }
    // Grok splits its stream across THREE methods, and only the first is ACP's
    // own. Captured off the live wire while the adapter drove a real turn:
    // `session/update` carries the ACP-standard updates, while `turn_completed`
    // — and with it the turn's token usage — arrives on
    // `_x.ai/session_notification`. Accepting only the standard method dropped
    // every usage report on the floor, which is why Grok's context meter and
    // its share of the profile metrics stayed empty.
    if (
      method !== 'session/update' &&
      method !== '_x.ai/session/update' &&
      method !== '_x.ai/session_notification'
    ) {
      return;
    }
    const p = isRecord(params) ? params : {};
    const update = isRecord(p['update']) ? p['update'] : {};
    // Slash-command availability is session-scoped and can arrive before any
    // turn — capture it regardless of an active run (see listCommands).
    if (str(update['sessionUpdate']) === 'available_commands_update') {
      this.#captureCommands(
        str(p['sessionId']),
        update['availableCommands'] ?? update['available_commands'],
      );
      return;
    }
    // The session's mode, from Grok: it enters and leaves plan mode itself too
    // (its own `enter_plan_mode` / `exit_plan_mode`).
    if (str(update['sessionUpdate']) === 'current_mode_update') {
      this.#planBySession.set(str(p['sessionId']), str(update['currentModeId']) === 'plan');
      return;
    }
    const run = this.#runBySession.get(str(p['sessionId']));
    if (!run || run.finished) return;
    switch (str(update['sessionUpdate'])) {
      case 'agent_message_chunk': {
        const text = contentText(update['content']);
        if (text) {
          run.full += text;
          this.emit({
            type: 'delta',
            threadId: run.threadId,
            turnId: run.bridgeTurnId,
            data: { text },
          });
        }
        return;
      }
      case 'turn_completed': {
        const tokens = grokUsageTokens(update['usage']);
        if (tokens !== undefined) run.tokens = tokens;
        return;
      }
      case 'agent_thought_chunk': {
        const text = contentText(update['content']);
        if (text)
          this.emit({
            type: 'thinking',
            threadId: run.threadId,
            turnId: run.bridgeTurnId,
            data: { text },
          });
        return;
      }
      case 'tool_call':
      case 'tool_call_update':
        this.#onToolUpdate(run, update);
        return;
      case 'plan': {
        const steps = acpPlanSteps(update['entries']);
        if (steps.length > 0) this.#emitPlan(run, steps);
        return;
      }
      default:
        // current_mode_update / model_changed: ignore.
        return;
    }
  }

  /** Record an ACP `available_commands_update` payload for `agent/commands`. */
  #captureCommands(sessionId: string, raw: unknown): void {
    if (!Array.isArray(raw)) return;
    const cwd = this.#cwdBySession.get(sessionId);
    const commands = parseGrokCommands(raw, cwd);
    this.#commandsBySession.set(sessionId, commands);
    if (cwd !== undefined) this.#commandsByCwd.set(cwd, { at: Date.now(), commands });
  }

  /**
   * The commands Grok announces for a folder (`available_commands_update`,
   * {@link parseGrokCommands}): its built-ins and the skills it finds there,
   * invoked natively as `/name args` through `session/prompt`. Grok announces
   * them only for a session, so a folder no thread has opened yet gets a
   * short session of its own — `session/new`, no prompt, no tokens: the list
   * arrives about 2.5 s later — which is then closed. Reused per folder for a
   * minute; a thread's own session refreshes it.
   */
  async listCommands(cwd?: string): Promise<AgentCommand[]> {
    const dir = cwd ?? this.#defaultCwd;
    const cached = this.#commandsByCwd.get(dir);
    if (cached && Date.now() - cached.at < COMMANDS_TTL_MS) return cached.commands;
    let rpc: NdjsonRpc;
    try {
      rpc = await this.#ensureAcp();
    } catch {
      return cached?.commands ?? [];
    }
    let sessionId = '';
    try {
      const res = await rpc.request<{ sessionId: string }>('session/new', {
        cwd: dir,
        mcpServers: [],
      });
      sessionId = res.sessionId;
      this.#cwdBySession.set(sessionId, dir);
      const deadline = Date.now() + COMMANDS_WAIT_MS;
      while (!this.#commandsBySession.has(sessionId) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, COMMANDS_POLL_MS));
      }
      const commands = this.#commandsBySession.get(sessionId);
      if (commands) this.#commandsByCwd.set(dir, { at: Date.now(), commands });
      return commands ?? cached?.commands ?? [];
    } catch {
      return cached?.commands ?? [];
    } finally {
      if (sessionId) {
        this.#cwdBySession.delete(sessionId);
        this.#commandsBySession.delete(sessionId);
        rpc.request('session/close', { sessionId }).catch(() => undefined);
      }
    }
  }

  /** Merge a tool_call / tool_call_update; emit a block once it terminates. */
  #onToolUpdate(run: ActiveRun, update: Record<string, unknown>): void {
    const id = str(update['toolCallId']);
    if (!id) return;
    const known = run.tools.get(id);
    const prev = known ?? { toolCallId: id, title: '', kind: '', status: '' };
    const merged: AcpToolCall = {
      toolCallId: id,
      title: str(update['title']) || prev.title,
      kind: acpToolKind(update) || prev.kind,
      status: str(update['status']) || prev.status,
      rawInput: isRecord(update['rawInput']) ? update['rawInput'] : prev.rawInput,
      content: Array.isArray(update['content']) ? (update['content'] as unknown[]) : prev.content,
      rawOutput: update['rawOutput'] !== undefined ? update['rawOutput'] : prev.rawOutput,
    };
    run.tools.set(id, merged);
    const finished = merged.status === 'completed' || merged.status === 'failed';
    // Shown as it starts (its first announcement); its end replaces it in place.
    if (!known && !finished) {
      const started = acpToolStartBlock(merged);
      if (started) {
        this.emit({
          type: 'block',
          threadId: run.threadId,
          turnId: run.bridgeTurnId,
          data: { content: started },
        });
      }
    }
    if (finished && !run.emitted.has(id)) {
      run.emitted.add(id);
      const settled = acpToolBlock(merged);
      const content = settled ? withBlockId(settled, id) : null;
      if (content) {
        this.emit({
          type: 'block',
          threadId: run.threadId,
          turnId: run.bridgeTurnId,
          data: { content },
        });
      }
    }
  }

  #emitPlan(run: ActiveRun, steps: PlanStepBlock[]): void {
    this.emit({
      type: 'block',
      threadId: run.threadId,
      turnId: run.bridgeTurnId,
      data: { content: planBlock(steps) },
    });
  }

  /** Handle a server-initiated request: permission prompts, Grok's questions and plan exits. */
  async #onServerRequest(method: string, params: unknown): Promise<unknown> {
    if (method === 'session/request_permission') {
      return this.#onRequestPermission(isRecord(params) ? params : {});
    }
    if (method === '_x.ai/ask_user_question') {
      return this.#onAskUserQuestion(isRecord(params) ? params : {});
    }
    if (method === '_x.ai/exit_plan_mode') {
      return this.#onExitPlanMode(isRecord(params) ? params : {});
    }
    // fs/read_text_file / fs/write_text_file are never sent (we advertised
    // fs:false), so anything else is unexpected — fail safe.
    throw new RpcError(-32601, `grok: unhandled server request '${method}'`);
  }

  /**
   * Put Grok's `ask_user_question` to the person and answer with their choice.
   * Nobody to ask (no requester, or no turn of ours on the session) is a skip,
   * never an error: the model carries on without the answer.
   */
  async #onAskUserQuestion(p: Record<string, unknown>): Promise<unknown> {
    const run = this.#runBySession.get(str(p['sessionId']));
    const questions = grokQuestions(p['questions']);
    const ask = this.#onQuestionRequest;
    if (!run || !ask || questions.length === 0) return { outcome: 'skip_interview' };
    try {
      const chosen = answersByQuestion(questions, await ask(run.threadId, questions));
      return chosen ? { outcome: 'accepted', answers: chosen } : { outcome: 'skip_interview' };
    } catch {
      return { outcome: 'skip_interview' };
    }
  }

  /**
   * Grok's `exit_plan_mode`: the plan goes into the turn first (as Claude's
   * does), then the person decides whether to start implementing it. Full
   * access leaves plan mode without asking. Never an error: one leaves Grok
   * stuck in plan mode. Grok reads any outcome but `approved` as "the user
   * wants to revise the plan", so a decline is sent as `rejected`.
   */
  async #onExitPlanMode(p: Record<string, unknown>): Promise<unknown> {
    const run = this.#runBySession.get(str(p['sessionId']));
    if (!run) return { outcome: 'rejected' };
    const plan = str(p['planContent']).trim();
    if (plan.length > 0) {
      const text = `${plan}\n\n`;
      run.full += text;
      this.emit({
        type: 'delta',
        threadId: run.threadId,
        turnId: run.bridgeTurnId,
        data: { text },
      });
      this.emit({
        type: 'block',
        threadId: run.threadId,
        turnId: run.bridgeTurnId,
        data: { content: assistantResponseBoundaryBlock() },
      });
    }
    if (run.posture === 'approveSession') return { outcome: 'approved' };
    const ask = this.#onApprovalRequest;
    if (!ask) return { outcome: 'rejected' };
    let decision: ApprovalDecision = 'reject';
    try {
      decision = await ask(run.threadId, {
        toolName: 'ExitPlanMode',
        input: {},
        action: START_IMPLEMENTING,
      });
    } catch {
      decision = 'reject';
    }
    return { outcome: decision === 'reject' ? 'rejected' : 'approved' };
  }

  /** Route an ACP permission prompt to the bridge's approval round-trip. */
  async #onRequestPermission(p: Record<string, unknown>): Promise<unknown> {
    const run = this.#runBySession.get(str(p['sessionId']));
    const options = Array.isArray(p['options']) ? (p['options'] as Record<string, unknown>[]) : [];
    const toolCall = isRecord(p['toolCall']) ? p['toolCall'] : {};
    // A request for no turn of ours is refused: nothing the user set allows it.
    if (!run) return cancelledOutcome();
    // Full access answers every request itself.
    if (run.posture === 'approveSession') {
      return (
        selectOption(options, 'approveSession') ??
        selectOption(options, 'approve') ??
        cancelledOutcome()
      );
    }
    // Interactive, with no one to ask: refuse.
    if (!this.#onApprovalRequest) return selectOption(options, 'reject') ?? cancelledOutcome();
    // Interactive: ask the phone.
    let decision: ApprovalDecision = 'reject';
    try {
      decision = await this.#onApprovalRequest(run.threadId, {
        toolName: str(toolCall['title']) || str(toolCall['kind']) || 'tool',
        input: isRecord(toolCall['rawInput']) ? toolCall['rawInput'] : {},
      });
    } catch {
      decision = 'reject';
    }
    return selectOption(options, decision) ?? cancelledOutcome();
  }

  #completeTurn(run: ActiveRun, stopReason: string, promptMeta?: unknown): void {
    if (run.finished) return;
    run.finished = true;
    this.#active.delete(run.bridgeTurnId);
    this.#runBySession.delete(run.sessionId);
    if (stopReason === 'refusal') {
      this.emit({
        type: 'turn_error',
        threadId: run.threadId,
        turnId: run.bridgeTurnId,
        data: { text: run.full || 'grok refused the request' },
      });
      return;
    }
    if (stopReason === 'cancelled') {
      this.emit({ type: 'turn_aborted', threadId: run.threadId, turnId: run.bridgeTurnId });
      return;
    }
    const contextWindow = this.#currentContextWindow();
    const tokens = promptContextTokens(promptMeta) ?? run.tokens;
    this.emit({
      type: 'turn_completed',
      threadId: run.threadId,
      turnId: run.bridgeTurnId,
      data: {
        text: run.full,
        ...(tokens !== undefined
          ? {
              usage: {
                tokens,
                ...(contextWindow !== undefined ? { contextWindow } : {}),
              },
            }
          : {}),
      },
    });
  }

  /** The context window of the model this session runs on, when known.
   *
   * Grok reports it per model on the ACP handshake, so it is already in the
   * model cache; without it the phone can show a token count but no share of
   * the window. */
  #currentContextWindow(): number | undefined {
    const models = this.#modelsCache ?? [];
    const current = models.find((m) => m.isDefault) ?? models[0];
    return current?.contextWindow;
  }

  #finishError(run: ActiveRun, text: string): void {
    run.finished = true;
    this.#active.delete(run.bridgeTurnId);
    this.#runBySession.delete(run.sessionId);
    this.emit({
      type: 'turn_error',
      threadId: run.threadId,
      turnId: run.bridgeTurnId,
      data: { text },
    });
  }

  #failTurn(threadId: string, turnId: string, text: string): void {
    this.emit({ type: 'turn_error', threadId, turnId, data: { text } });
  }
}

/**
 * Map Grok's ACP `modelState` (`{ currentModelId, availableModels }`, present on
 * both the `initialize` handshake and `session/new`) onto {@link AgentModel}[]:
 * carries each model's context window (`totalContextTokens`), a reasoning-effort
 * knob when the model supports it (`reasoningEfforts`), and flags the current
 * default. `preferred` (a config-pinned default) overrides Grok's own default.
 */
export function mapGrokModels(state: GrokModelState | undefined, preferred?: string): AgentModel[] {
  const available = Array.isArray(state?.availableModels) ? state!.availableModels! : [];
  const current = str(state?.currentModelId);
  const out: AgentModel[] = [];
  for (const raw of available) {
    const id = str(raw?.modelId);
    if (!id) continue;
    const displayName = str(raw?.name) || id;
    const description = str(raw?.description);
    const ctx = modelContextWindow(raw?._meta);
    const isDefault = preferred ? id === preferred : id === current;
    const options = raw?._meta?.supportsReasoningEffort
      ? effortOption(raw._meta.reasoningEfforts)
      : undefined;
    out.push({
      id,
      displayName,
      ...(description ? { description } : {}),
      ...(ctx > 0 ? { contextWindow: ctx } : {}),
      ...(isDefault ? { isDefault: true } : {}),
      ...(options ? { options: [options] } : {}),
    });
  }
  return out;
}

/**
 * The window a model runs at on this surface: `totalContextTokens`, which
 * Grok reports as the size in force (measured: `256000` next to
 * `contextWindows: [256000, 500000]`). The larger size is a choice only the
 * TUI offers (`/context-window`); ACP has no option for it (`session/set_config_option`
 * refuses it, a prompt starting with `/` is plain text to the model), so
 * the list is read only for a build that reports no `totalContextTokens`.
 */
export function modelContextWindow(meta: GrokAcpModel['_meta']): number {
  const total = num(meta?.totalContextTokens);
  if (total > 0) return total;
  const sizes = Array.isArray(meta?.contextWindows) ? meta.contextWindows : [];
  return num(sizes[0]);
}

/**
 * Build the reasoning-effort knob from Grok's `reasoningEfforts`
 * (`[{ id, value, label, default }]`). Returns undefined when none parse, so a
 * model with no effort levels advertises no knob.
 */
function effortOption(raw: unknown): ReturnType<typeof reasoningOption> | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const values: AgentModelOptionValue[] = [];
  let defaultValue: string | undefined;
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const value = str(entry['value']) || str(entry['id']);
    if (!value) continue;
    const label = str(entry['label']) || value;
    values.push({ value, label });
    if (entry['default'] === true) defaultValue = value;
  }
  if (values.length === 0) return undefined;
  return reasoningOption(values, defaultValue);
}

/**
 * The permission state a thread's access mode asks of its session. Plan mode
 * asks like request approval.
 *
 * FOR-DEV: not re-driven live after the shared `accessMode` setting landed
 * (Grok's free tier was rate limited) — bridge/FOR-DEV.md → *Access modes —
 * follow-ups*.
 */
export function permissionFor(accessMode: SendTurnOptions['accessMode']): GrokPermission {
  const mode = accessMode ?? DEFAULT_ACCESS_MODE;
  if (mode === 'requestApproval' || mode === 'plan') return 'ask';
  return mode === 'approveForMe' ? 'auto' : 'full';
}

/** `session/new`'s `_meta` for a session that starts in [permission]. */
export function permissionMeta(permission: GrokPermission): GrokSessionMeta {
  if (permission === 'full') return { yoloMode: true };
  if (permission === 'auto') return { autoMode: true };
  // Both explicit: unset, Grok falls back to the user's own configuration.
  return { autoMode: false, yoloMode: false };
}

/**
 * The `session/load` `_meta` sequence that takes a session Grok holds from the
 * state this process last put it in ([applied]; `undefined` when it has not
 * touched it, so its state is whatever Grok's configuration started it in) to
 * [permission]. Entering is one load; leaving auto is not (see
 * {@link GrokPermission}), so ask is always reached through always-approve and
 * back, while auto and full are one load from anywhere. Measured on grok
 * 1.0.104, each hop: ask → auto, ask → full, auto, full or an unknown start →
 * ask — under a process whose own mode was `auto` too — and, on 2026-12-06,
 * full → auto as ONE load: after `{ yoloMode: true }`, a single `{ autoMode:
 * true }` and the next shell write outside the folder was asked for, as in a
 * session that was only ever in auto.
 */
export function permissionLoads(
  applied: GrokPermission | undefined,
  permission: GrokPermission,
): GrokSessionMeta[] {
  if (applied === permission) return [];
  const reset: GrokSessionMeta[] = [{ yoloMode: true }, { yoloMode: false, autoMode: false }];
  if (permission === 'full') return [{ yoloMode: true }];
  if (permission === 'ask') return reset;
  return [{ autoMode: true }];
}

/** Map the thread's access mode to how this run answers permission prompts. */
function postureFor(accessMode: SendTurnOptions['accessMode']): PermissionPosture {
  // Only full access answers for itself: request approval, approve for me
  // (what Grok's reviewer will not allow) and plan send each request to the person.
  return permissionFor(accessMode) === 'full' ? 'approveSession' : 'interactive';
}

/**
 * Pick the ACP permission option matching a decision, by option `kind`:
 * approve→allow_once, approveSession→allow_always, reject→reject_once. Returns
 * the `{ outcome: { outcome:'selected', optionId } }` reply, or undefined when no
 * matching option was offered.
 */
function selectOption(
  options: Record<string, unknown>[],
  decision: ApprovalDecision,
): { outcome: { outcome: string; optionId: string } } | undefined {
  const wanted =
    decision === 'approveSession'
      ? ['allow_always', 'allow_once']
      : decision === 'reject'
        ? ['reject_once', 'reject_always']
        : ['allow_once', 'allow_always'];
  for (const kind of wanted) {
    const match = options.find((o) => str(o['kind']) === kind && str(o['optionId']));
    if (match) return { outcome: { outcome: 'selected', optionId: str(match['optionId']) } };
  }
  return undefined;
}

/**
 * Grok's `questions` (`[{ question, options:[{label, description}], multiSelect }]`)
 * as the bridge's questions. A question with no option to pick is left out:
 * nothing could answer it. Grok offers no free text, so none is `custom`.
 */
export function grokQuestions(raw: unknown): QuestionItem[] {
  if (!Array.isArray(raw)) return [];
  const questions: QuestionItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const question = str(entry['question']);
    if (question.length === 0) continue;
    const options = (Array.isArray(entry['options']) ? entry['options'] : [])
      .filter(isRecord)
      .map((option) => {
        const description = str(option['description']);
        return {
          label: str(option['label']),
          ...(description.length > 0 ? { description } : {}),
        };
      })
      .filter((option) => option.label.length > 0);
    if (options.length === 0) continue;
    questions.push({ question, options, multiple: entry['multiSelect'] === true });
  }
  return questions;
}

function cancelledOutcome(): { outcome: { outcome: string } } {
  return { outcome: { outcome: 'cancelled' } };
}

/** Extract the text of an ACP `ContentBlock` (only `text` blocks carry text). */
function contentText(content: unknown): string {
  if (!isRecord(content)) return '';
  return str(content['type']) === 'text' ? str(content['text']) : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * Best human-facing text for a failed ACP request. For an {@link RpcError} the
 * generic JSON-RPC `message` is often unhelpful ("Internal error"); Grok carries
 * the real reason (e.g. a 402 `API error … Grok Build usage balance exhausted`) in
 * the error's `data.message`, so we surface that when present. This is what the
 * phone shows on the errored turn, so the user learns *why* the turn failed.
 */
function errorMessage(err: unknown): string {
  if (err instanceof RpcError) {
    const data = err.data;
    if (isRecord(data) && typeof data['message'] === 'string' && data['message'].length > 0) {
      return data['message'];
    }
    return err.message;
  }
  return err instanceof Error ? err.message : String(err);
}
