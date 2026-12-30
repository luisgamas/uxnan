/**
 * OpenCode adapter — drives `opencode serve`, OpenCode 1 and OpenCode 2 alike.
 *
 * ## Why a server
 *
 * `opencode run` is one-shot and non-interactive: it runs tools on its own and
 * reports them only after they ran, so the bridge could never gate a sensitive
 * action. `opencode serve` is a long-lived local server whose event stream
 * surfaces permission requests the bridge routes to the phone's approval card
 * (the same flow Codex's `app-server` uses), plus questions, the plan, the
 * turn's end and per-step token usage.
 *
 * ## One adapter, two protocols
 *
 * OpenCode 2 kept the command and replaced everything on the wire. The adapter
 * does not see that: it speaks the neutral contract of `opencode-protocol.ts`
 * (sessions, turns, {@link OpenCodeEvent}s, normalized history, models), and
 * `opencode-v1.ts` / `opencode-v2.ts` each translate one protocol into it. The
 * version is read from the binary when a server is started
 * (`opencode-version.ts`). What lives here is only what a turn is: which
 * session runs which bridge turn, the reply accumulated for `turn_completed`,
 * the plan merged into one card, the usage, and the approval and question
 * round-trips.
 *
 * ## Process model
 *
 * One server **per working directory**, spawned lazily. Sessions persist in
 * OpenCode's store, so each thread reuses its `ses_…` id across turns and
 * across a server restart (`nativeSessionId` also feeds the `turn/list` history
 * fallback). Approvals go through the bridge's shared `requestApproval`
 * round-trip via the injected `onApprovalRequest` callback.
 *
 * See bridge/docs/agents.md (Drive surface) and bridge/docs/testing.md.
 */
import type {
  AgentCapabilities,
  AgentCommand,
  AgentConfig,
  AgentId,
  AgentModel,
  ApprovalDecision,
  AgentMcpServer,
  GenerateTitleOptions,
  NativeSessionInfo,
  SendTurnOptions,
} from '@uxnan/shared';
import { UXNAN_CWD_HEADER, encodeCwdHeader } from '@uxnan/shared';
import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import type { ApprovalRequester, QuestionRequester } from './user-input.js';
import { BaseAgentAdapter } from './base-adapter.js';
import { MAX_LISTED, cleanTitle } from './native-sessions.js';
import { buildTitlePrompt, runTitleOneShot, sanitizeTitle } from '../agents/thread-title.js';
import { mergePlanSteps, opencodeToolBlock, opencodeToolStartBlock } from './opencode-tools.js';
import {
  assistantResponseBoundaryBlock,
  compactionBlock,
  planBlock,
  withBlockId,
  type PlanStepBlock,
} from './content-blocks.js';
import { effortValues, reasoningOption, reasoningValue } from './run-options.js';
import { defaultSpawn, type SpawnFn } from './spawn.js';
import {
  agentFor,
  permissionPolicyFor,
  splitOpenCodeModel,
  type IOpenCodeServer,
  type OpenCodeCommand,
  type OpenCodeEvent,
  type OpenCodeHistoryMessage,
  type OpenCodeModel,
  type OpenCodeProtocolVersion,
  type PermissionReply,
} from './opencode-protocol.js';
import {
  createOpenCodeServer,
  detectOpenCodeMajor,
  openCodeRunArgs,
  protocolFor,
} from './opencode-version.js';

// Re-exported for backwards-compatible imports (these types now live in spawn.ts).
export type { SpawnFn, SpawnedProcess } from './spawn.js';

const OPENCODE_CAPABILITIES: AgentCapabilities = {
  accessModes: ['requestApproval', 'approveForMe', 'fullAccess', 'plan'],
  streaming: true,
  // The server surfaces a permission request before a gated tool runs, so the
  // bridge can request the user's approval (unlike the old one-shot `run`).
  approvals: true,
  forking: true,
  images: true,
  // Both versions report per-step token counts, surfaced as `usage.tokens`.
  reportsContextUsage: true,
  reportsCompaction: true,
  commands: true,
  // A message sent to a busy session is folded into the running work and the
  // turn still closes once — V1 by another `prompt_async` (verified on
  // 1.18.11), V2 by `delivery: "steer"` (verified on 2.0.16).
  steering: true,
};

/** Map the user's approval decision onto OpenCode's `once|always|reject` reply. */
export function decisionToPermissionReply(decision: ApprovalDecision): PermissionReply {
  if (decision === 'approveSession') return 'always';
  if (decision === 'reject') return 'reject';
  return 'once';
}

export interface OpenCodeAdapterOptions {
  /** Executable to spawn (found by `locateAgent`, `agents/agent-installs.ts`). */
  binaryPath?: string;
  /** Default model (`provider/model`) when the thread/turn doesn't pick one. */
  defaultModel?: string;
  /** Spawns the short-lived runs (`--version`, `models`, titles); injected in tests. */
  spawnFn?: SpawnFn;
  /**
   * Surfaces a permission request to the bridge so the phone can decide.
   * Returns the user's {@link ApprovalDecision} whenever they answer (there is
   * no clock), or `reject` once withdrawn. Absent → the request is rejected
   * (fail-safe).
   */
  onApprovalRequest?: ApprovalRequester;
  /**
   * Surfaces a question (the agent's `question` tool) to the bridge so the phone
   * can answer it. Returns one array of chosen option labels per question (or
   * `[]` to skip, which dismisses it so the turn unblocks). Absent → dismissed.
   */
  onQuestionRequest?: QuestionRequester;
  /**
   * Injected server factory (tests). Given a cwd, returns an {@link IOpenCodeServer}.
   * The default reads the installed version and starts the matching server.
   */
  serverFactory?: (cwd: string) => IOpenCodeServer;
  /** Override {@link WAKE_GRACE_MS} (tests). */
  wakeGraceMs?: number;
}

/**
 * How long a turn held for background commands waits, once the last one has
 * ended, for OpenCode to wake the model. Measured on 2.0.19: the wake-up's
 * execution starts the moment the shell exits, so this only bounds one that
 * never comes — then the turn completes with what it has.
 */
const WAKE_GRACE_MS = 30_000;

/** Events that mean a model step ran in the session (see `#promptOnlySessions`). */
const MODEL_OUTPUT: ReadonlySet<OpenCodeEvent['kind']> = new Set([
  'text',
  'reasoning',
  'tool_started',
  'tool',
  'usage',
  'plan',
  'permission',
  'question',
]);

/** How long a folder's command list is reused before the server is asked again. */
const COMMANDS_TTL_MS = 60_000;

/** The environment variable OpenCode reads its extra, merged-over config from. */
const OPENCODE_CONFIG_ENV = 'OPENCODE_CONFIG_CONTENT';

/**
 * The run's MCP servers for the `opencode serve` of one folder, merged over
 * the user's config (`OPENCODE_CONFIG_CONTENT`). Each token is read by
 * OpenCode from an indexed environment reference, and every server gets the
 * conversation folder in `x-uxnan-cwd`. A changed list restarts an idle server.
 * Verified against opencode 2.0.16: the server connects once the folder loads
 * and sends both headers. Empty without MCP servers.
 */
export function openCodeMcpEnv(
  servers: AgentMcpServer[] | undefined,
  cwd: string,
): Record<string, string> {
  if (!servers?.length) return {};
  const tokens: Record<string, string> = {};
  const config = {
    mcp: Object.fromEntries(
      servers.map((server, index) => {
        const tokenKey = `UXNAN_MCP_TOKEN_${index}`;
        tokens[tokenKey] = server.token;
        return [
          server.name,
          {
            type: 'remote',
            url: server.url,
            headers: {
              Authorization: `Bearer {env:${tokenKey}}`,
              [UXNAN_CWD_HEADER]: encodeCwdHeader(cwd),
            },
          },
        ];
      }),
    ),
  };
  return { [OPENCODE_CONFIG_ENV]: JSON.stringify(config), ...tokens };
}

/** What a folder's server was started with, to tell when it must restart. */
function toolsFingerprint(servers: AgentMcpServer[] | undefined): string {
  if (!servers?.length) return '';
  return createHash('sha256')
    .update(JSON.stringify(servers.map((s) => [s.name, s.url, s.token])))
    .digest('hex')
    .slice(0, 16);
}

/** An in-flight turn's mutable state, keyed by the OpenCode session id. */
interface ActiveRun {
  threadId: string;
  turnId: string;
  sessionId: string;
  cwd: string;
  model?: string;
  /** Accumulated assistant text, for `turn_completed`. */
  full: string;
  /** Plan steps, merged into one card at the turn's end. */
  planSteps: PlanStepBlock[];
  /** Latest reported context-occupying token count. */
  tokens?: number;
  /** True once completed/errored/aborted, so a late event is ignored. */
  finished: boolean;
  /** Mid-turn messages being handed to the server right now. */
  steering: number;
  /**
   * The session went idle while a mid-turn message was still being handed
   * over. The run's end waits for that answer: a server that accepts a
   * message after going idle runs it as another run (verified on OpenCode
   * 2.0.16: accepted after `idle`, then its own reply and a second `idle`),
   * and that reply is this turn's.
   */
  idleDuringSteer: boolean;
  /** Background commands this run started that have not ended yet. */
  liveShells: Set<string>;
  /**
   * The session went idle with background commands still running. OpenCode
   * wakes the model when they end — a new execution on the same session, with
   * no prompt — and that reply is this turn's, so the run stays open for it.
   */
  held: boolean;
  /** Armed once a held run's last command ends; see {@link WAKE_GRACE_MS}. */
  wakeTimer?: ReturnType<typeof setTimeout>;
}

export class OpenCodeAdapter extends BaseAgentAdapter {
  readonly agentId: AgentId = 'opencode';
  readonly capabilities = OPENCODE_CAPABILITIES;

  readonly #binaryPath: string;
  readonly #defaultModel: string | undefined;
  readonly #spawn: SpawnFn;
  readonly #wakeGraceMs: number;
  readonly #onApprovalRequest: OpenCodeAdapterOptions['onApprovalRequest'];
  readonly #onQuestionRequest: OpenCodeAdapterOptions['onQuestionRequest'];
  readonly #serverFactory: OpenCodeAdapterOptions['serverFactory'];
  /** cwd → the server for that project directory (created, maybe not started yet). */
  readonly #serverByCwd = new Map<string, Promise<IOpenCodeServer>>();
  /** cwd → the MCP servers the next turn there wants (see `sendTurn`). */
  readonly #wantedTools = new Map<string, AgentMcpServer[] | undefined>();
  /** cwd → fingerprint of the MCP servers its server was started with. */
  readonly #toolsByCwd = new Map<string, string>();
  /** OpenCode session id → in-flight run, to route session-scoped events. */
  readonly #runBySession = new Map<string, ActiveRun>();
  /**
   * Sessions being stopped (`cancelTurn`), each with who waits for it to go
   * quiet. Until OpenCode reports the session idle, whatever it still sends
   * belongs to the run that was stopped — a tool it cut short, its abort — and
   * is dropped, so none of it lands on the next turn started on that session.
   */
  readonly #quieting = new Map<string, () => void>();
  /** Sessions the server is known to hold: opened here, or confirmed with it
   *  before this process first resumed them. */
  readonly #confirmedSessions = new Set<string>();
  /**
   * Sessions opened here that no model step has run in yet: all they hold is
   * the prompt just sent. OpenCode compacts such a session automatically when
   * the model's window cannot hold its own prompt and tools (measured on
   * 2.0.16 with a 36,864-token model: a compaction before the first step of a
   * brand-new session) — that rewrites the prompt, it compacts no earlier
   * context, so it gets no marker. A session leaves this set on its first
   * model output; one resumed from an earlier turn or process is never in it.
   */
  readonly #promptOnlySessions = new Set<string>();
  /**
   * The permission policy each session runs under, as this process last set
   * it. A session asks under the rules it was created with until they are
   * replaced, so a turn whose access mode differs — or whose session this
   * process did not create, and so cannot vouch for — sets them first.
   */
  readonly #policyBySession = new Map<string, string>();
  /** turnId → in-flight run, for cancellation. */
  readonly #active = new Map<string, ActiveRun>();
  /** cwd → the server's commands there, briefly reused (see `listCommands`). */
  readonly #commandsByCwd = new Map<string, { at: number; commands: OpenCodeCommand[] }>();
  /** model id → context-window tokens. */
  readonly #contextWindowByModel = new Map<string, number>();
  /** The context-window load in flight, or settled with at least one window. */
  #windowsLoad: Promise<void> | undefined;
  /** Agent-wide folder, home: model catalogs and every other agent-wide work
   *  run here, so a renamed or deleted project folder cannot break them. A
   *  turn carries its own `cwd` and never writes this. */
  #defaultCwd = homedir();
  /** When set (`UXNAN_OPENCODE_DEBUG=1`), log the turn/event flow to stderr. */
  readonly #debug: boolean;

  constructor(options: OpenCodeAdapterOptions = {}) {
    super();
    this.#binaryPath = options.binaryPath ?? 'opencode';
    this.#defaultModel = options.defaultModel;
    this.#spawn = options.spawnFn ?? defaultSpawn;
    this.#onApprovalRequest = options.onApprovalRequest;
    this.#onQuestionRequest = options.onQuestionRequest;
    this.#serverFactory = options.serverFactory;
    this.#wakeGraceMs = options.wakeGraceMs ?? WAKE_GRACE_MS;
    const flag = process.env['UXNAN_OPENCODE_DEBUG'];
    this.#debug = flag === '1' || flag === 'true';
  }

  /**
   * The directory a turn without its own `cwd` runs in — where the bridge must
   * place per-turn attachment files so this CLI can open them (see
   * `agents/attachments.ts`).
   */
  defaultCwd(): string {
    return this.#defaultCwd;
  }

  /**
   * OpenCode takes images inline on both protocols: 2.x as prompt `files`
   * each tied by a `mention` to its label in the text, 1.x as `file` parts
   * between the text parts (`turn-input.ts`).
   */
  takesInlineImages(): boolean {
    return true;
  }

  /**
   * A persisted session's messages, normalized, through the server's own history
   * API. It also sees turns written by OpenCode's desktop app or another CLI,
   * since every client shares OpenCode's session store.
   */
  async readSessionMessages(sessionId: string, cwd?: string): Promise<OpenCodeHistoryMessage[]> {
    const server = await this.#serverFor(cwd ?? this.#defaultCwd);
    return server.messages(sessionId);
  }

  #log(message: string): void {
    if (this.#debug) process.stderr.write(`[opencode] ${message}\n`);
  }

  get defaultModel(): string | undefined {
    return this.#defaultModel;
  }

  start(_config: AgentConfig): Promise<void> {
    // Nothing to warm here: the context windows load with a turn's own server
    // (`sendTurn`), so no server starts for a folder no turn runs in.
    return Promise.resolve();
  }

  async stop(): Promise<void> {
    for (const run of this.#active.values()) run.finished = true;
    this.#active.clear();
    this.#runBySession.clear();
    const servers = [...this.#serverByCwd.values()];
    this.#serverByCwd.clear();
    for (const pending of servers) {
      try {
        await (await pending).close();
      } catch {
        /* best-effort */
      }
    }
  }

  async sendTurn(request: SendTurnOptions): Promise<void> {
    let options = request;
    const { threadId, turnId } = options;
    const cwd = options.cwd ?? this.#defaultCwd;
    const model = options.service ?? this.#defaultModel;
    const modelRef = model !== undefined ? splitOpenCodeModel(model) : undefined;
    const variant = reasoningValue(options);
    void this.loadContextWindows(cwd);

    // A folder's server carries the MCP servers it was started with; when
    // they changed (attached, detached, a new token) and nothing runs there,
    // restart it — sessions are OpenCode's own, so the thread keeps its history.
    await this.#refreshServerTools(cwd, options.mcpServers);

    let server: IOpenCodeServer;
    try {
      server = await this.#ensureServer(cwd);
    } catch (err) {
      this.emit({
        type: 'turn_error',
        threadId,
        turnId,
        data: { text: `failed to start opencode serve: ${errorMessage(err)}` },
      });
      return;
    }

    let sessionId = this.nativeSessionId(threadId);
    if (sessionId && !this.#confirmedSessions.has(sessionId)) {
      // A session this process did not open (the bridge restarted, or the
      // conversation took over a terminal's): ask the server before resuming
      // it, so a deleted one opens a fresh session instead of failing the turn.
      const known = await server.hasSession(sessionId).catch(() => true);
      if (known) {
        this.#confirmedSessions.add(sessionId);
      } else {
        this.refuseNativeSession(threadId);
        sessionId = undefined;
      }
    }
    const policy = permissionPolicyFor(options.accessMode);
    const policyKey = JSON.stringify(policy);
    if (sessionId && this.#policyBySession.get(sessionId) !== policyKey) {
      // The conversation's access mode is the one it has now, not the one its
      // session was created under — in both directions: a session made to ask
      // that is now in full access must stop asking, and one made to allow
      // that is now set to ask must ask again.
      try {
        await server.setPermission(sessionId, policy);
        this.#policyBySession.set(sessionId, policyKey);
      } catch (err) {
        this.emit({
          type: 'turn_error',
          threadId,
          turnId,
          data: { text: `could not apply the access mode to OpenCode: ${errorMessage(err)}` },
        });
        return;
      }
    }
    if (!sessionId) {
      // A session the server no longer knew (found above, or by the failed
      // prompt before this turn) is replaced by one that starts from what the
      // conversation said so far.
      if (this.sessionWasRefused(threadId)) options = await this.withRecoveredHistory(options);
      try {
        sessionId = await server.createSession({
          title: threadId,
          permission: policy,
          ...(modelRef ? { model: modelRef } : {}),
          ...(variant ? { variant } : {}),
        });
        this.setNativeSession(threadId, sessionId);
        this.#confirmedSessions.add(sessionId);
        this.#promptOnlySessions.add(sessionId);
        this.#policyBySession.set(sessionId, policyKey);
      } catch (err) {
        this.emit({
          type: 'turn_error',
          threadId,
          turnId,
          data: { text: `opencode session create failed: ${errorMessage(err)}` },
        });
        return;
      }
    }

    // A prior run on this session that never saw its end (it lost its events to
    // a race) is retired, so a stale entry can't linger; this turn supersedes it.
    const stale = this.#runBySession.get(sessionId);
    if (stale && !stale.finished) {
      stale.finished = true;
      this.#active.delete(stale.turnId);
    }

    const run: ActiveRun = {
      threadId,
      turnId,
      sessionId,
      cwd,
      ...(typeof model === 'string' ? { model } : {}),
      full: '',
      planSteps: [],
      finished: false,
      steering: 0,
      idleDuringSteer: false,
      liveShells: new Set(),
      held: false,
    };
    this.#active.set(turnId, run);
    this.#runBySession.set(sessionId, run);
    this.emit({ type: 'turn_started', threadId, turnId });
    this.#log(
      `turn ${turnId} session=${sessionId} v${server.protocol} model=${model ?? '(default)'} ` +
        `accessMode=${options.accessMode ?? '(default)'} hasApprovalCb=${!!this.#onApprovalRequest}`,
    );

    try {
      // The run's servers' instructions: OpenCode reads them from neither the
      // servers nor anywhere else the bridge controls but the prompt itself.
      const system = (options.mcpServers ?? [])
        .map((server) => server.instructions?.trim())
        .filter((value): value is string => !!value)
        .join('\n\n');
      if (options.command) {
        // The server runs its own commands and skills: it expands the template
        // (or loads the skill) itself, and the turn streams like a prompt.
        const { name } = options.command;
        const known = (await this.#commandsFor(cwd).catch(() => [])).find((c) => c.name === name);
        await server.runCommand(sessionId, {
          ...(system ? { system } : {}),
          name,
          // The labelled arguments and, after them, the attachment note the
          // manager closed the prompt with (`/name args` + note).
          args: commandArgs(options.text, options.command),
          skill: known?.skill ?? false,
          agent: agentFor(options.accessMode),
          ...(modelRef ? { model: modelRef } : {}),
          ...(variant ? { variant } : {}),
        });
        this.#log(`turn ${turnId} command /${name} accepted`);
      } else {
        await server.prompt(sessionId, {
          text: options.text,
          ...(options.input !== undefined ? { input: options.input } : {}),
          ...(system ? { system } : {}),
          agent: agentFor(options.accessMode),
          ...(modelRef ? { model: modelRef } : {}),
          ...(variant ? { variant } : {}),
        });
        this.#log(`turn ${turnId} prompt accepted`);
      }
    } catch (err) {
      this.#active.delete(turnId);
      this.#runBySession.delete(sessionId);
      run.finished = true;
      // Drop the stored session so the next turn recreates it (a restarted
      // server may no longer know this id).
      this.refuseNativeSession(threadId);
      this.emit({
        type: 'turn_error',
        threadId,
        turnId,
        data: { text: `opencode prompt failed: ${errorMessage(err)}` },
      });
    }
  }

  /**
   * Name a conversation with a one-shot `opencode run`, deliberately not the
   * session a turn uses: a throwaway run, so the conversation's own history is
   * untouched. OpenCode routes through many providers and announces no cheap
   * tier, so the model is the conversation's own (`provider/model`), else the
   * configured default, else OpenCode's own (`--model`).
   */
  async generateTitle(options: GenerateTitleOptions): Promise<string | undefined> {
    const prompt = buildTitlePrompt(options.userText, options.assistantText);
    const cwd = options.cwd ?? this.#defaultCwd;
    const protocol = await this.#protocol(cwd);
    const raw = await runTitleOneShot(() =>
      this.#spawn(
        this.#binaryPath,
        openCodeRunArgs(protocol, prompt, options.model ?? this.#defaultModel, randomUUID()),
        cwd,
        // OpenCode takes its project from `$PWD`, not from the process's working
        // directory: without this the run's session lands in the bridge's own
        // folder (measured against opencode 2.2.0).
        // FOR-DEV: OpenCode 1 still leaves an untitled session behind (no
        // `--title` verified there) — see FOR-DEV.md → *OpenCode 1's naming run*.
        { env: { PWD: cwd } },
      ),
    );
    return raw === undefined ? undefined : sanitizeTitle(raw);
  }

  /**
   * Hand a follow-up to the turn `activeTurnId` is already running. The server
   * folds it into the same run and the turn still ends once, so no new
   * {@link ActiveRun} is created: events route by session, and a second run
   * would retire the first as stale and split the reply in two.
   *
   * Returns false for every ordinary "too late": the turn is unknown, already
   * finished, or its server is gone.
   */
  async steerTurn(options: SendTurnOptions & { activeTurnId: string }): Promise<boolean> {
    const run = this.#active.get(options.activeTurnId);
    if (!run || run.finished) return false;
    if (run.threadId !== options.threadId) return false;
    // Counted from the first moment: an idle that lands while the server is
    // being looked up is as much "during the hand-over" as one mid-request.
    run.steering += 1;
    let accepted = false;
    try {
      const server = await this.#existingServer(run.cwd);
      if (!server) throw new Error('its server is gone');
      // The running turn's model stays in force — this is a message inside it.
      await server.steer(run.sessionId, {
        text: options.text,
        ...(options.input !== undefined ? { input: options.input } : {}),
      });
      accepted = true;
    } catch (err) {
      this.#log(`turn ${run.turnId} mid-turn message refused: ${errorMessage(err)}`);
    } finally {
      run.steering -= 1;
    }
    if (run.idleDuringSteer && run.steering === 0 && !run.finished) {
      run.idleDuringSteer = false;
      // Taken after the session went idle: the server runs it now, and the
      // idle that follows ends the turn. Refused: the idle already seen does —
      // unless it left background commands running, which hold it.
      if (!accepted) {
        if (run.liveShells.size > 0) this.#hold(run, true);
        else this.#complete(run);
      }
    }
    return accepted;
  }

  async cancelTurn(threadId: string, turnId: string): Promise<void> {
    const run = this.#active.get(turnId);
    if (!run) return;
    run.finished = true;
    this.#active.delete(turnId);
    this.#runBySession.delete(run.sessionId);
    const server = await this.#existingServer(run.cwd);
    if (server) {
      const quiet = this.#untilQuiet(run.sessionId);
      try {
        await server.interrupt(run.sessionId);
        await quiet;
      } catch {
        /* process may have died — the close handler surfaces it */
      } finally {
        this.#quieting.delete(run.sessionId);
      }
    }
    this.emit({ type: 'turn_aborted', threadId, turnId });
  }

  /**
   * Resolves once [sessionId]'s stopped run ended — or after [timeoutMs],
   * so a server that never says so cannot hold the stop. A message sent right
   * after the stop starts on a session that is really done with the old run.
   */
  #untilQuiet(sessionId: string, timeoutMs = 5000): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(done, timeoutMs);
      timer.unref?.();
      const self = this;
      function done(): void {
        clearTimeout(timer);
        if (self.#quieting.get(sessionId) === done) self.#quieting.delete(sessionId);
        resolve();
      }
      this.#quieting.set(sessionId, done);
    });
  }

  /** The protocol the installed OpenCode speaks (read from the binary). */
  async #protocol(cwd: string): Promise<OpenCodeProtocolVersion> {
    return protocolFor(await detectOpenCodeMajor(this.#spawn, this.#binaryPath, cwd));
  }

  /** Closes a folder's idle server when the MCP servers it holds are not
   *  the ones wanted now, so the next start carries the right ones. */
  async #refreshServerTools(cwd: string, servers: AgentMcpServer[] | undefined): Promise<void> {
    const wanted = toolsFingerprint(servers);
    this.#wantedTools.set(cwd, servers);
    if (!this.#serverByCwd.has(cwd)) return;
    if ((this.#toolsByCwd.get(cwd) ?? '') === wanted) return;
    const busy = [...this.#active.values()].some((run) => run.cwd === cwd && !run.finished);
    if (busy) return;
    const server = await this.#existingServer(cwd);
    this.#serverByCwd.delete(cwd);
    this.#toolsByCwd.delete(cwd);
    await server?.close().catch(() => undefined);
  }

  /** The server for a cwd, created (and subscribed to) on first use, not started. */
  #serverFor(cwd: string): Promise<IOpenCodeServer> {
    let pending = this.#serverByCwd.get(cwd);
    if (!pending) {
      const servers = this.#wantedTools.get(cwd);
      this.#toolsByCwd.set(cwd, toolsFingerprint(servers));
      pending = (async () => {
        const env = openCodeMcpEnv(servers, cwd);
        const server = this.#serverFactory
          ? this.#serverFactory(cwd)
          : createOpenCodeServer(await this.#protocol(cwd), {
              binaryPath: this.#binaryPath,
              cwd,
              spawnFn: this.#spawn,
              ...(Object.keys(env).length > 0 ? { env } : {}),
            });
        server.onEvent((event) => this.#onServerEvent(event, server));
        server.onClose(() => this.#handleServerClose(cwd, pending!));
        this.#log(`server for ${cwd} speaks OpenCode v${server.protocol}`);
        return server;
      })();
      this.#serverByCwd.set(cwd, pending);
      pending.catch(() => {
        if (this.#serverByCwd.get(cwd) === pending) this.#serverByCwd.delete(cwd);
      });
    }
    return pending;
  }

  /** The server for a cwd, started. A failed start forgets it, so the next try respawns. */
  async #ensureServer(cwd: string): Promise<IOpenCodeServer> {
    const pending = this.#serverFor(cwd);
    const server = await pending;
    try {
      await server.start();
    } catch (err) {
      if (this.#serverByCwd.get(cwd) === pending) this.#serverByCwd.delete(cwd);
      throw err;
    }
    return server;
  }

  /** The server already serving a cwd, if any. */
  async #existingServer(cwd: string): Promise<IOpenCodeServer | undefined> {
    const pending = this.#serverByCwd.get(cwd);
    if (!pending) return undefined;
    try {
      return await pending;
    } catch {
      return undefined;
    }
  }

  /** A server process died: fail its in-flight turns; keep sessions (persisted). */
  #handleServerClose(cwd: string, pending: Promise<IOpenCodeServer>): void {
    if (this.#serverByCwd.get(cwd) === pending) this.#serverByCwd.delete(cwd);
    for (const run of [...this.#runBySession.values()]) {
      if (run.cwd !== cwd || run.finished) continue;
      run.finished = true;
      this.#active.delete(run.turnId);
      this.#runBySession.delete(run.sessionId);
      this.emit({
        type: 'turn_error',
        threadId: run.threadId,
        turnId: run.turnId,
        data: { text: 'opencode serve process exited unexpectedly' },
      });
    }
  }

  /** Route one neutral event to the run on its session and emit bridge events. */
  #onServerEvent(event: OpenCodeEvent, server: IOpenCodeServer): void {
    if (this.#debug && event.kind !== 'text' && event.kind !== 'reasoning') {
      this.#log(`event ${event.kind} session=${event.sessionId ?? '-'}`);
    }
    if (event.sessionId && MODEL_OUTPUT.has(event.kind)) {
      this.#promptOnlySessions.delete(event.sessionId);
    }
    // A session being stopped: its last events are the stopped run's — drop
    // them, and let the stop finish once the session is idle.
    const quieting = event.sessionId ? this.#quieting.get(event.sessionId) : undefined;
    if (quieting) {
      // The run's own end: `idle` on OpenCode 1, `interrupted` (or a failure)
      // on OpenCode 2 — nothing of the stopped run comes after it.
      if (event.kind === 'idle' || event.kind === 'interrupted' || event.kind === 'error') {
        quieting();
      }
      return;
    }
    switch (event.kind) {
      case 'permission':
        return this.#onPermission(event, server);
      case 'question':
        return this.#onQuestion(event, server);
      case 'error': {
        const run = event.sessionId
          ? this.#runBySession.get(event.sessionId)
          : this.#anyActiveRun();
        if (run && !run.finished) {
          const text = event.windowTooSmall
            ? this.#windowTooSmallText(run, event.message)
            : event.message;
          this.#finish(run, {
            type: 'turn_error',
            text,
            ...(event.usageLimit !== undefined ? { usageLimit: event.usageLimit } : {}),
          });
        }
        return;
      }
      default:
        break;
    }
    const run = this.#runBySession.get(event.sessionId);
    if (!run || run.finished) return;
    if (run.held && MODEL_OUTPUT.has(event.kind)) {
      // The wake-up has begun: a reply of its own, set apart from the one
      // before it, and its own `idle` decides whether the turn is over.
      this.#hold(run, false);
      if (run.wakeTimer !== undefined) clearTimeout(run.wakeTimer);
      delete run.wakeTimer;
      this.emit({
        type: 'block',
        threadId: run.threadId,
        turnId: run.turnId,
        data: { content: assistantResponseBoundaryBlock() },
      });
    }
    switch (event.kind) {
      case 'shell_started':
        run.liveShells.add(event.shellId);
        return;
      case 'shell_ended':
        run.liveShells.delete(event.shellId);
        if (run.held && run.liveShells.size === 0 && run.wakeTimer === undefined) {
          run.wakeTimer = setTimeout(() => {
            delete run.wakeTimer;
            if (run.held && !run.finished) this.#complete(run);
          }, this.#wakeGraceMs);
        }
        return;
      case 'text':
        run.full += event.delta;
        this.emit({
          type: 'delta',
          threadId: run.threadId,
          turnId: run.turnId,
          data: { text: event.delta },
        });
        return;
      case 'reasoning':
        this.emit({
          type: 'thinking',
          threadId: run.threadId,
          turnId: run.turnId,
          data: { text: event.delta },
        });
        return;
      case 'tool_started': {
        // Shown as it starts; its end (`tool`) replaces it in place.
        const started = opencodeToolStartBlock(event.name, event.id, event.input);
        if (started) {
          this.emit({
            type: 'block',
            threadId: run.threadId,
            turnId: run.turnId,
            data: { content: started },
          });
        }
        return;
      }
      case 'tool':
        this.emit({
          type: 'block',
          threadId: run.threadId,
          turnId: run.turnId,
          data: {
            content: withBlockId(
              opencodeToolBlock(event.name, event.id, event.input, event.output, event.error),
              event.id,
            ),
          },
        });
        return;
      case 'usage':
        run.tokens = event.tokens;
        return;
      case 'plan':
        run.planSteps = mergePlanSteps(run.planSteps, event.steps);
        return;
      case 'compacted':
        if (this.#promptOnlySessions.has(run.sessionId)) {
          this.#log(`turn ${run.turnId} compaction before any step: no earlier context, no marker`);
          return;
        }
        this.emit({
          type: 'block',
          threadId: run.threadId,
          turnId: run.turnId,
          data: { content: compactionBlock() },
        });
        return;
      case 'idle':
        if (run.steering > 0) {
          run.idleDuringSteer = true;
          return;
        }
        if (run.liveShells.size > 0) {
          // The model ended its step but left commands running; OpenCode will
          // wake it when they end. Completing now would close the turn on the
          // "I'll report back", and the report would land nowhere.
          this.#log(
            `turn ${run.turnId} idle with ${run.liveShells.size} background command(s): held`,
          );
          this.#hold(run, true);
          return;
        }
        return this.#complete(run);
      case 'interrupted':
        // Stopped from somewhere else (another client); a cancel from the phone
        // already finished the run before asking the server to stop.
        this.#finish(run, { type: 'turn_aborted' });
        return;
    }
  }

  /**
   * Why OpenCode stopped when its automatic compaction found nothing to
   * compact, in words the user can act on: nothing the bridge or a retry can
   * change — the model is too small for what OpenCode always sends.
   */
  #windowTooSmallText(run: ActiveRun, message: string): string {
    const window = run.model !== undefined ? this.#contextWindowByModel.get(run.model) : undefined;
    const size = window !== undefined ? ` (${window.toLocaleString('en-US')} tokens)` : '';
    const model = run.model ?? 'the selected model';
    return (
      `OpenCode stopped: ${message}. The context window of ${model}${size} is too small ` +
      `for OpenCode's own prompt and tools, so its automatic compaction had nothing left ` +
      `to shrink. Choose a model with a larger context window.`
    );
  }

  /** Hold [run] for the background commands it left running, or take it up
   *  again. The model is free while held: a message can go in. */
  #hold(run: ActiveRun, waiting: boolean): void {
    run.held = waiting;
    this.emit({
      type: 'turn_waiting',
      threadId: run.threadId,
      turnId: run.turnId,
      data: { waiting },
    });
  }

  /** The turn ended: flush the plan and complete with its reply and usage. */
  #complete(run: ActiveRun): void {
    this.#log(
      `turn ${run.turnId} completing (textLen=${run.full.length} tokens=${run.tokens ?? '-'} ` +
        `plan=${run.planSteps.length})`,
    );
    if (run.planSteps.length > 0) {
      this.emit({
        type: 'block',
        threadId: run.threadId,
        turnId: run.turnId,
        data: { content: planBlock(run.planSteps) },
      });
    }
    const contextWindow =
      run.model !== undefined ? this.#contextWindowByModel.get(run.model) : undefined;
    const usage =
      run.tokens !== undefined
        ? { tokens: run.tokens, ...(contextWindow !== undefined ? { contextWindow } : {}) }
        : undefined;
    this.#finish(run, { type: 'turn_completed', text: run.full, usage });
  }

  /** End a run once, dropping it from the active maps. */
  #finish(
    run: ActiveRun,
    end:
      | {
          type: 'turn_completed';
          text: string;
          usage: { tokens: number; contextWindow?: number } | undefined;
        }
      | { type: 'turn_error'; text: string; usageLimit?: { resetsAt?: number } }
      | { type: 'turn_aborted' },
  ): void {
    run.finished = true;
    if (run.wakeTimer !== undefined) clearTimeout(run.wakeTimer);
    delete run.wakeTimer;
    this.#active.delete(run.turnId);
    this.#runBySession.delete(run.sessionId);
    const base = { threadId: run.threadId, turnId: run.turnId };
    if (end.type === 'turn_completed') {
      this.emit({
        type: 'turn_completed',
        ...base,
        data: { text: end.text, ...(end.usage !== undefined ? { usage: end.usage } : {}) },
      });
    } else if (end.type === 'turn_error') {
      this.emit({
        type: 'turn_error',
        ...base,
        data: {
          text: end.text,
          ...(end.usageLimit !== undefined ? { usageLimit: end.usageLimit } : {}),
        },
      });
    } else {
      this.emit({ type: 'turn_aborted', ...base });
    }
  }

  /**
   * Route a permission request through the bridge's approval round-trip. With no
   * run or no callback it is rejected at once, so the agent never waits forever.
   */
  #onPermission(
    event: Extract<OpenCodeEvent, { kind: 'permission' }>,
    server: IOpenCodeServer,
  ): void {
    const run = this.#runBySession.get(event.sessionId);
    this.#log(
      `permission ${event.requestId} kind=${event.toolName} run=${!!run} cb=${!!this.#onApprovalRequest}`,
    );
    const reply = (value: PermissionReply): Promise<void> =>
      server.replyPermission(event.sessionId, event.requestId, value).catch(() => undefined);
    if (!run || !this.#onApprovalRequest) {
      void reply('reject');
      return;
    }
    const ask = this.#onApprovalRequest;
    void (async () => {
      let value: PermissionReply = 'reject';
      try {
        value = decisionToPermissionReply(
          await ask(run.threadId, { toolName: event.toolName, input: event.input }),
        );
      } catch {
        value = 'reject';
      }
      this.#log(`permission ${event.requestId} → reply=${value}`);
      await reply(value);
    })();
  }

  /**
   * Route a question through the bridge's question round-trip. With no run, no
   * callback, nothing to answer with, or no answer, it is dismissed so the turn
   * goes on instead of hanging on a question nobody can see. A reply the server
   * refuses is dismissed the same way, so the turn never waits on it.
   */
  #onQuestion(event: Extract<OpenCodeEvent, { kind: 'question' }>, server: IOpenCodeServer): void {
    const run = this.#runBySession.get(event.sessionId);
    this.#log(
      `question ${event.requestId} run=${!!run} cb=${!!this.#onQuestionRequest} ` +
        `questions=${event.questions.length}`,
    );
    const answer = async (answers: string[][]): Promise<void> => {
      try {
        await server.answerQuestion(event.sessionId, event.requestId, answers);
      } catch (err) {
        this.#log(`question ${event.requestId} reply refused: ${errorMessage(err)}`);
        if (!answers.some((a) => a.length > 0)) return;
        this.#log(`question ${event.requestId} dismissed`);
        await server.answerQuestion(event.sessionId, event.requestId, []).catch(() => undefined);
      }
    };
    const usable = event.questions.some((q) => q.options.length > 0 || q.custom === true);
    if (!run || !this.#onQuestionRequest || !usable) {
      void answer([]);
      return;
    }
    const ask = this.#onQuestionRequest;
    void (async () => {
      let answers: string[][] = [];
      try {
        answers = await ask(run.threadId, event.questions);
      } catch {
        answers = [];
      }
      this.#log(`question ${event.requestId} → ${JSON.stringify(answers)}`);
      await answer(answers);
    })();
  }

  /** First in-flight run (for an error the server did not attribute). */
  #anyActiveRun(): ActiveRun | undefined {
    for (const run of this.#runBySession.values()) if (!run.finished) return run;
    return undefined;
  }

  /** The models OpenCode offers in [cwd], remembering each one's context window. */
  async #models(cwd: string = this.#defaultCwd): Promise<OpenCodeModel[]> {
    const server = await this.#serverFor(cwd);
    const models = await server.models();
    for (const m of models) {
      if (m.contextWindow !== undefined) this.#contextWindowByModel.set(m.id, m.contextWindow);
    }
    return models;
  }

  /**
   * Populate the per-model context-window cache. Best-effort: until it succeeds
   * usage stays count-only. It is retried on a later turn when a load brings no
   * window at all — OpenCode 1's first `opencode models` on a fresh install
   * prints nothing while it downloads its catalog, and settling on that empty
   * answer would leave the phone without a context percentage for the session.
   * One load at a time, so turns never pile up catalog reads. A turn loads it
   * from its own folder's server ([cwd]), the one it already runs on.
   */
  loadContextWindows(cwd: string = this.#defaultCwd): Promise<void> {
    if (this.#windowsLoad) return this.#windowsLoad;
    const load: Promise<void> = this.#models(cwd)
      .then((models) => models.some((m) => m.contextWindow !== undefined))
      .catch(() => false)
      .then((found) => {
        if (!found && this.#windowsLoad === load) this.#windowsLoad = undefined;
      });
    this.#windowsLoad = load;
    return load;
  }

  async listModels(): Promise<AgentModel[]> {
    const def = this.#defaultModel;
    try {
      const models = await this.#models();
      return models.map(
        (m) =>
          ({
            id: m.id,
            displayName: m.displayName ?? m.id,
            isDefault: def === m.id,
            ...(m.isLegacy ? { isLegacy: true } : {}),
            // Its reasoning variants, sent as the turn's `variant`; no default is
            // named, so an untouched turn runs at the provider's own.
            ...(m.variants ? { options: [reasoningOption(effortValues(m.variants))] } : {}),
          }) satisfies AgentModel,
      );
    } catch {
      return [];
    }
  }

  /**
   * What OpenCode offers in [cwd], as its server lists it: its own commands
   * (`init`, `review`), the ones from the config (`command` key) and the
   * command folders (project and user, singular or plural) and its skills —
   * V1 at `GET /command`, V2 at `GET /api/command` plus `GET /api/skill`.
   * The server runs a picked one itself (see `sendTurn`), so there is no
   * {@link expandCommand}. Starts the folder's server if none runs yet (the
   * turn that follows reuses it); reused per folder for a minute; a server
   * that cannot say yields no commands.
   */
  async listCommands(cwd?: string): Promise<AgentCommand[]> {
    try {
      const commands = await this.#commandsFor(cwd ?? this.#defaultCwd);
      return commands.map(
        (c): AgentCommand => ({
          name: c.name,
          ...(c.description ? { description: c.description } : {}),
          source: c.skill ? 'skill' : 'custom',
          headlessSupported: true,
        }),
      );
    } catch {
      return [];
    }
  }

  /**
   * OpenCode's sessions in a folder, from its server — the store OpenCode's
   * own clients share, so a session started in its terminal UI is there. A
   * session this bridge opened is titled with the conversation's id (see
   * `sendTurn`), which is what tells it from a person's.
   */
  async listNativeSessions(cwd: string): Promise<NativeSessionInfo[]> {
    const server = await this.#ensureServer(cwd);
    const sessions = await server.listSessions(cwd, MAX_LISTED);
    return sessions.map((s) => {
      const bridgeOwned = s.title !== undefined && UUID.test(s.title);
      // A session OpenCode never named carries no title (2.x) or its own
      // placeholder (1.x: `New session - <time>`): untitled, so the bridge names it.
      const placeholder = s.title !== undefined && PLACEHOLDER_TITLE.test(s.title.trim());
      const title = bridgeOwned || placeholder ? undefined : cleanTitle(s.title);
      return {
        sessionId: s.id,
        cwd,
        ...(title !== undefined ? { title } : {}),
        ...(s.model !== undefined ? { model: s.model } : {}),
        updatedAt: s.updated ?? 0,
        interactive: !bridgeOwned,
      };
    });
  }

  /** A folder's commands, from the cache or its server. */
  async #commandsFor(cwd: string): Promise<OpenCodeCommand[]> {
    const cached = this.#commandsByCwd.get(cwd);
    if (cached && Date.now() - cached.at < COMMANDS_TTL_MS) return cached.commands;
    const server = await this.#ensureServer(cwd);
    const commands = await server.commands();
    if (commands.length > 0) this.#commandsByCwd.set(cwd, { at: Date.now(), commands });
    return commands;
  }
}

/** The title OpenCode 1 gives a session nobody named. */
const PLACEHOLDER_TITLE = /^(?:New|Child) session - \d{4}-\d{2}-\d{2}T[\d:.]+Z?$/i;

/** A conversation id, as the bridge titles the OpenCode sessions it opens. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The arguments a command turn hands OpenCode's server: what follows `/name`
 * in the prompt the manager composed — the labelled arguments and any
 * attachment note after them — or the arguments alone when the prompt is not
 * in that form.
 */
export function commandArgs(text: string, command: { name: string; args?: string }): string {
  const display = `/${command.name}`;
  if (
    text.startsWith(display) &&
    (text.length === display.length || /\s/.test(text[display.length] ?? ''))
  ) {
    return text.slice(display.length).trim();
  }
  return command.args?.trim() ?? '';
}
