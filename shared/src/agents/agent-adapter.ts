/**
 * Contract every agent CLI adapter must implement.
 *
 * Source: architecture/02a-system-architecture.md §5.8.2 (adapters/base-adapter).
 */
import type {
  AgentCapabilities,
  AgentCommand,
  AgentCommandInvocation,
  AgentId,
  AgentModel,
} from './agent-capabilities.js';
import type { AgentConfig } from './agent-config.js';
import type { ApprovalDecision } from '../models/approval.js';
import type { AccessMode } from '../models/thread.js';

/** A single streamed event produced by a running agent turn. */
export interface AgentStreamEvent {
  type:
    | 'delta'
    /** A chunk of the agent's reasoning / "thinking" (`data.text`). */
    | 'thinking'
    /** A structured content block — command/diff/tool (`data.content`). */
    | 'block'
    | 'turn_started'
    | 'turn_completed'
    | 'turn_error'
    | 'turn_aborted'
    /**
     * Whether the agent only waits (`data.waiting`): `true` once it finished its
     * reply but left work of its own running, and the turn stays open until that
     * work wakes it — the model is free meanwhile, so a queued message can go to
     * it now ({@link IAgentAdapter.steerTurn}); `false` when it goes on.
     */
    | 'turn_waiting'
    /** The agent reported the concrete model it resolved an alias to (`data.text`). */
    | 'model_resolved';
  threadId: string;
  turnId: string;
  /** Free-form payload depending on `type`. */
  data?: unknown;
}

/**
 * One piece of a user turn, in the order the person wrote it: the prompt text
 * (with each attachment's label, e.g. `[Image 1: a.png]`, where it sat) cut
 * after every image label, and the image right after its label. The text
 * pieces concatenate to `SendTurnOptions.text`.
 */
export type TurnInputPart =
  | { type: 'text'; text: string }
  | {
      type: 'image';
      /** The label it follows in the text, e.g. `[Image 1: a.png]`. */
      label: string;
      /** The image's name, when it has one. */
      name?: string;
      mimeType: string;
      /** The bytes, base64 (no `data:` prefix). */
      base64Data: string;
      /** Absolute path of the copy written into the agent's folder for this turn. */
      path?: string;
    };

export interface SendTurnOptions {
  threadId: string;
  turnId: string;
  /**
   * The prompt the agent receives: the person's text with each attachment's
   * label at its place (`[Image 1: a.png]`, `[File 1: b.pdf]`) and a closing
   * note that maps every label to the file written into the agent's folder.
   */
  text: string;
  /** Model/service identifier (e.g. `provider/model`) for adapters that accept one. */
  service?: string;
  /** Legacy flat reasoning effort / variant (e.g. `high`, `max`, `minimal`). */
  effort?: string;
  /**
   * Chosen per-model run-option values keyed by `AgentModelOption.key` (e.g.
   * `{ reasoning: 'high' }`). Adapters translate these into CLI flags; the
   * legacy `effort` is used as a fallback for the `reasoning` knob.
   */
  options?: Record<string, string | boolean>;
  /**
   * The same prompt as {@link text}, cut into ordered parts with each image
   * right after its label — present only when the turn carries an image and
   * the adapter {@link IAgentAdapter.takesInlineImages | takes inline images}.
   * Such an adapter sends these parts as its CLI's own interleaved input
   * instead of the bare text.
   */
  input?: TurnInputPart[];
  /** Working directory the agent should run in for this turn. */
  cwd?: string;
  /**
   * The access mode this turn runs in (see {@link AccessMode}), always one the
   * adapter declares in `capabilities.accessModes`: the bridge resolves the
   * conversation's mode (or the shared `BridgeSettings.accessMode` for one
   * that has none) with `resolveAccessMode` before the adapter sees it. The adapter maps it onto its CLI's own permission flags
   * on every turn. Absent: the agent offers no mode, and runs as configured.
   */
  accessMode?: AccessMode;
  /**
   * Invoke an advertised agent command (from `agent/commands`) instead of
   * free-form {@link text}. The {@link AgentManager} resolves it before the
   * adapter runs — expanding a custom prompt-template via {@link
   * IAgentAdapter.expandCommand}, or composing the CLI's native `/name args`
   * form — and sets {@link text} to the result, so most adapters need no
   * per-command handling. Absent for an ordinary text turn.
   */
  command?: AgentCommandInvocation;
  /**
   * The MCP servers this run gets, in order: the bridge's own
   * ({@link BRIDGE_MCP_SERVER_NAME}, always) and Uxnan Desktop's
   * ({@link DESKTOP_MCP_SERVER_NAME}, while a desktop is attached through
   * `desktop/attach`). An adapter registers each one for this run only, under
   * its `name`, passing the token only through the environment or the
   * agent's stdin and the conversation's `cwd` in {@link UXNAN_CWD_HEADER}.
   * Absent or empty: the run gets none.
   */
  mcpServers?: AgentMcpServer[];
  /**
   * What the conversation said so far, as the text that goes before this
   * turn's message — for an adapter whose CLI refused to resume the stored
   * native session and is about to run the turn in a fresh one. The bridge
   * builds it from the conversation's own settled turns (the same selection a
   * continuation carries), so the replacement session does not answer as if
   * the conversation had just begun. Resolves `undefined` when there is
   * nothing to carry (a first turn). Only called after the adapter has dropped
   * the session ({@link IAgentAdapter.nativeSessionId} no longer answers it).
   */
  recoverHistory?: () => Promise<string | undefined>;
}

/** One MCP server a bridge-run agent gets (see {@link SendTurnOptions.mcpServers}):
 *  a loopback Streamable HTTP endpoint and its bearer token. */
export interface AgentMcpServer {
  name: string;
  url: string;
  token: string;
  /**
   * What the server tells an agent at MCP `initialize` (`instructions`), for
   * an adapter whose CLI does not read that field and offers a system channel
   * of its own instead (Codex's `developerInstructions`, OpenCode's session
   * instructions). Absent: nothing to pass on.
   */
  instructions?: string;
}

/** Input for {@link IAgentAdapter.generateTitle}. */
export interface GenerateTitleOptions {
  /** The user's opening message. */
  userText: string;
  /** The agent's reply to it, when there is one (trimmed by the caller). */
  assistantText?: string;
  /** Working directory to run the one-shot in (the thread's own). */
  cwd?: string;
  /**
   * The model the conversation runs on, when there is one. Used only by an
   * agent with no cheaper model it can name (see
   * {@link IAgentAdapter.generateTitle}); absent for a native session, which
   * has no model of ours.
   */
  model?: string;
}

/**
 * One of the agent's own sessions in a folder, as its CLI keeps it — the raw
 * material of `agent/sessions` (the bridge turns the time into an age and
 * links the conversation that continues it).
 */
export interface NativeSessionInfo {
  sessionId: string;
  cwd: string;
  /** The CLI's own title for it, else the first thing the person asked. */
  title?: string;
  /** When it last changed, on this PC's clock (epoch ms). */
  updatedAt: number;
  /**
   * The model the session last ran on, in the form its CLI's model flag takes —
   * read from the session's own record where the CLI keeps one (OpenCode 2,
   * pi, Grok, Zero). It names the session when it has no title, on the model it
   * already used.
   */
  model?: string;
  /**
   * Started by a person in the agent's own interface (its terminal UI or
   * app), rather than run headless by a program — the bridge's own runs, or
   * one-shots like naming a conversation. A headless session is listed only
   * when a conversation continues it.
   */
  interactive: boolean;
}

export interface IAgentAdapter {
  readonly agentId: AgentId;
  readonly capabilities: AgentCapabilities;

  /** Start (or attach to) the agent runtime for the given config. */
  start(config: AgentConfig): Promise<void>;

  /** Stop the agent runtime and release resources. */
  stop(): Promise<void>;

  /** Send a user turn; streamed events are delivered via {@link onEvent}. */
  sendTurn(options: SendTurnOptions): Promise<void>;

  /** Cancel an in-flight turn. */
  cancelTurn(threadId: string, turnId: string): Promise<void>;

  /**
   * The agent's own session id for a conversation — the id its CLI resumes
   * (`claude --resume`, Codex `thread/resume`, ACP `session/load`, …) and the
   * one its transcript on disk is named after. `undefined` until the agent
   * has one for the thread.
   */
  nativeSessionId(threadId: string): string | undefined;

  /**
   * Continue a conversation in a native session this process did not open:
   * the id the bridge stored before it restarted, or a session started
   * elsewhere (a terminal) that the conversation now takes over. The next
   * turn resumes it instead of opening a new one, so the agent keeps the
   * context the user can see.
   *
   * Never replaces a session the adapter already holds for the thread, and
   * never takes back an id the CLI already refused to resume for it: that
   * conversation continues in the fresh session that replaced it.
   */
  adoptNativeSession(threadId: string, sessionId: string): void;

  /**
   * The agent's sessions in a folder, most recent first, read the way this
   * CLI exposes them (its app-server, its server, ACP `session/list`, or its
   * own session store — head and tail only, never whole transcripts).
   * Optional: an agent whose CLI cannot list its sessions (Antigravity) omits
   * it, and its sessions are continued only from the terminal they run in.
   */
  listNativeSessions?(cwd: string): Promise<NativeSessionInfo[]>;

  /**
   * Name a conversation from its opening exchange — a handful of words, no
   * punctuation, in the language the user wrote in.
   *
   * **This is a side errand, not a turn.** Implementations run a fresh one-shot
   * with **no session id**, so nothing lands in the thread's history, no
   * streaming event is emitted, and the agent's own context is untouched.
   *
   * The model follows one rule for every agent: the agent's *cheapest* model
   * when its CLI can name one — naming is a trivial task and should never spend
   * the expensive model's quota — else the conversation's own model
   * (`GenerateTitleOptions.model`), else the agent's default.
   *
   * Optional — an adapter that cannot do it cheaply simply omits it, and the
   * thread keeps the provisional title derived from the opening message.
   *
   * Returns the bare title, or `undefined` when the agent produced nothing
   * usable. **Never throws for an ordinary failure** (no credit, CLI missing,
   * a timeout): titling is cosmetic and must not disturb a working thread.
   */
  generateTitle?(options: GenerateTitleOptions): Promise<string | undefined>;

  /**
   * Hand a follow-up to the agent **inside the turn already running** — what a
   * CLI does when you type while it works and it picks the message up at the
   * next tool boundary. Implemented only by adapters whose CLI has an input
   * channel mid-turn; those advertise `AgentCapabilities.steering`.
   *
   * `activeTurnId` is the bridge turn currently in flight on the thread, so the
   * adapter can address the right run (and refuse if it has already moved on).
   * `turnId` is the queued turn the text came from — it does NOT start a run of
   * its own: the bridge makes it the turn that carries the rest of this run,
   * and keeps naming the run by `activeTurnId` in every call to the adapter.
   *
   * Returns **true only when the agent actually took the message**. Return
   * `false` (don't throw) for an ordinary "too late / not applicable" — the
   * turn ended between the check and the call, the protocol rejected the
   * hand-off. The bridge then leaves the turn queued and it runs normally next,
   * so a refusal costs the user nothing but a wait. Throwing is for a broken
   * transport, and is handled the same way.
   */
  steerTurn?(options: SendTurnOptions & { activeTurnId: string }): Promise<boolean>;

  /**
   * Reply to a pending approval the agent emitted (as an `approval` content
   * block) for {@link threadId}. Optional: adapters that never request approval
   * (or that run non-interactively) don't implement it. Implementations should
   * be a no-op when there is no pending approval for `approvalId`.
   */
  respondApproval?(threadId: string, approvalId: string, decision: ApprovalDecision): Promise<void>;

  /** Subscribe to streaming events. Returns an unsubscribe function. */
  onEvent(listener: (event: AgentStreamEvent) => void): () => void;

  /**
   * True when this adapter hands `SendTurnOptions.input` to its CLI — the
   * images as the protocol's own image input, each right after its label —
   * so the model sees the pictures where the person put them. The bridge then
   * says so in the prompt's attachment note (the image was sent with the
   * message; its file is there for file work) instead of asking the agent to
   * open each file to see it.
   *
   * Default (unset/false): the agent receives the text alone, and opens each
   * labelled file with its own tools. Every attachment is written into the
   * agent's folder either way (architecture/02a §5.8.12).
   */
  takesInlineImages?(): boolean;

  /**
   * The directory this adapter runs a turn in when the turn carries no `cwd`
   * of its own. Optional; adapters that cannot report one leave it unset.
   *
   * It is the agent-wide folder — the user's home — chosen when the adapter is
   * built and never moved by a turn (a turn's folder only ever rides on that
   * turn), so agent-wide work such as a model catalog keeps working when a
   * project folder is renamed or deleted. The bridge needs it to place
   * per-turn files — image attachments in particular — **inside** the directory
   * the CLI is actually sandboxed to: every supported agent refuses to open a
   * path outside its workspace, so a file written anywhere else is unreachable
   * no matter how it is referenced.
   */
  defaultCwd?(): string | undefined;

  /** List the models this agent's CLI reports as available (optional). */
  listModels?(): Promise<AgentModel[]>;

  /**
   * List the special ("slash") commands this agent exposes — control commands
   * reachable headless plus user-defined prompt-template commands scanned from
   * disk (optional; adapters with none simply don't implement it). `cwd` is the
   * thread/project directory so project-scoped custom commands (`<cwd>/.claude/
   * commands`, `<cwd>/.opencode/command`, …) are discovered alongside user-level
   * ones. Discovery only; invocation flows through {@link sendTurn} with {@link
   * SendTurnOptions.command}.
   */
  listCommands?(cwd?: string): Promise<AgentCommand[]>;

  /**
   * Resolve a custom prompt-template command to the final prompt text (reads the
   * template file from `cwd`/user config, substitutes arguments). Implemented
   * only by adapters whose commands are prompt templates the bridge expands
   * itself (Codex/OpenCode); adapters whose commands run natively (Claude
   * Code, ACP agents) leave it unset and receive the composed `/name args` form
   * as {@link SendTurnOptions.text}. Throw if `name` is not a known custom command.
   */
  expandCommand?(name: string, args?: string, cwd?: string): Promise<string>;
}
