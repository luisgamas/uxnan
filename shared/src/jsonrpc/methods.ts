/**
 * Typed registry of all JSON-RPC methods the mobile app can invoke and the
 * bridge must implement.
 *
 * Source: architecture/02b-contracts-and-requirements.md and
 * uxnandesktop/architecture/02e-bridge-integration.md §4.4.
 */
import type {
  AgentSessionHandoffAnswerParams,
  AgentSessionHandoffResult,
  AgentSessionHold,
  AgentSessionHoldParams,
  AgentSessionHoldsResult,
  AgentSessionKey,
  AgentSessionListParams,
  AgentSessionListResult,
} from '../models/agent-session.js';
import type {
  AccessMode,
  QueuePausedReason,
  Thread,
  ThreadList,
  ThreadSearchParams,
  ThreadSearchResult,
  TransferContextSummary,
  TransferStrategy,
  Turn,
  TurnChangedFile,
  TurnChanges,
  TurnList,
  TurnUsageLimit,
} from '../models/thread.js';
import type { StepPage } from '../models/history.js';
import type {
  GitBranchList,
  GitBranchResult,
  GitCommitDetails,
  GitCommitResult,
  GitCommitShowParams,
  GitDiff,
  GitLogParams,
  GitLogResult,
  GitPrResult,
  GitPullResult,
  GitPushResult,
  GitRepoStatus,
  GitWorktreeList,
  GitWorktreeResult,
} from '../models/git.js';
import type {
  ApplyResult,
  BrowseResult,
  Checkpoint,
  CheckpointDiff,
  FileContent,
  ImageContent,
  PatchChange,
  TurnAttachment,
  WorkspaceFileTarget,
  WorkspaceExistsResult,
  WorkspaceListing,
  SearchFilesParams,
  WorkspaceSearchResult,
} from '../models/workspace.js';
import type {
  AuthStatus,
  Project,
  ProjectAddParams,
  ProjectRemoveParams,
  ProjectRemoveResult,
  ProjectRenameParams,
} from '../models/project.js';
import type {
  BridgeSettings,
  SettingsSetParams,
  SyncChanges,
  SyncChangesParams,
} from '../models/sync.js';
import type { ApprovalResponse } from '../models/approval.js';
import type { QuestionResponse } from '../models/question.js';
import type {
  BridgeStatus,
  BridgeUpdate,
  ConnectedPhone,
  DeviceDescribeParams,
  DeviceDescription,
  DeviceRenameParams,
  TrustedDevice,
} from '../models/session.js';
import type { PairingCode, PairingPayload } from '../e2ee/pairing-payload.js';
import type {
  AgentCommand,
  AgentCommandInvocation,
  AgentDescriptor,
  AgentDiagnosis,
  AgentUpdate,
  AgentId,
  AgentModel,
} from '../agents/agent-capabilities.js';
import type {
  ProviderUsage,
  UsageRedeemResetParams,
  UsageStatsParams,
  UsageStatsResult,
  UsageSummary,
  UsageSummaryParams,
} from '../models/usage.js';
import type {
  MetricsExportParams,
  MetricsExportResult,
  MetricsImportParams,
  MetricsImportResult,
  MetricsSnapshot,
} from '../models/metrics.js';
import type { PushPlatform } from '../notifications/push-payload.js';
import type {
  RelayCredentialParams,
  RelayAdmitHostParams,
  RelayRemoveParams,
  RelaySetParams,
  RelaySetupParams,
  RelayStatus,
  RelayUseParams,
} from '../models/relay.js';
import type {
  ShareCreateParams,
  ShareListResult,
  ShareRecord,
  ShareRevokeParams,
  ShareRevokeResult,
  ShareUpdateParams,
} from '../models/share.js';
import type { DesktopAttachParams, DesktopAttachResult } from '../local-control/local-control.js';

// --- Param shapes -----------------------------------------------------------

export interface ListThreadsParams {
  projectId?: string;
}
export interface StartThreadParams {
  projectId: string;
  title?: string;
  /** Agent to drive the thread (defaults to the bridge's configured default). */
  agentId?: AgentId;
  /** Model the agent should use (e.g. `provider/model`). */
  model?: string;
  /** Working directory override; defaults to the project's cwd. */
  cwd?: string;
  /**
   * Continue this existing session of the agent (`agent/sessions`) instead
   * of opening a new one: its turns become the conversation's history and the
   * first turn resumes it. Requires `agentId`. When a conversation already
   * continues the session, that conversation is returned instead of a second one.
   */
  agentSessionId?: string;
  /**
   * Start it as the continuation of another conversation (architecture/02a
   * §5.8.21): the bridge prepares that conversation's context with the
   * strategy asked and its first message carries it to this agent. The same
   * continuation `thread/transfer` makes, from the new-conversation screen —
   * where the folder, agent and model are already chosen. Not with
   * `agentSessionId`.
   */
  continueFrom?: ContinueFromParams;
}
/** What `thread/start { continueFrom }` continues. */
export interface ContinueFromParams {
  threadId: string;
  /** Defaults to `selection`. */
  strategy?: TransferStrategy;
  /** See {@link ThreadTransferParams.clientTransferId}. */
  clientTransferId?: string;
}
/**
 * `thread/fork`: a copy of the conversation with the same agent — its whole
 * history copied, and its first message carrying a `selection` of it, since a
 * fork's agent session starts empty. The same as `thread/transfer` with
 * strategy `fork` and the source's own agent.
 */
export interface ForkParams {
  threadId: string;
  /** See {@link ThreadTransferParams.clientTransferId}. */
  clientTransferId?: string;
}
/**
 * `thread/transfer`: continue a conversation with another agent (or the same
 * one) as a NEW conversation (architecture/02a §5.8.21). The source stays as it
 * is and names the continuation (`Thread.continuations`); the new one names its
 * source (`Thread.transfer`). No agent ever continues another CLI's native
 * session, and no conversation ever changes agent.
 */
export interface ThreadTransferParams {
  sourceThreadId: string;
  /** The agent to continue with; defaults to the source's. */
  agentId?: AgentId;
  /** Its model; defaults to the agent's default (or the source's, same agent). */
  model?: string;
  /** Defaults to the source's title (a fork's gets " (fork)"). */
  title?: string;
  /** Defaults to `selection`. */
  strategy?: TransferStrategy;
  /**
   * A first message to send right away (a brief for the new agent). The
   * context goes with it, and the person's words are never shortened to make
   * room. Absent → the context waits for the first message sent.
   */
  message?: string;
  /**
   * Idempotency key the caller chose (≤128 characters): the same key on the
   * same source returns the continuation already made, and sends no second
   * message.
   */
  clientTransferId?: string;
}
export interface ThreadTransferResult {
  /** The continuation. */
  thread: Thread;
  /** False when [ThreadTransferParams.clientTransferId] found one already made. */
  created: boolean;
  /** The first message's turn, when `message` was sent now. */
  turnId?: string;
}
/** `thread/transferContext`: what a continuation carries over, as its agent reads it. */
export interface ThreadTransferContextResult {
  /** The prepared context, exactly as it goes before the first message. */
  text: string;
  summary: TransferContextSummary;
}
export interface TurnListParams {
  threadId: string;
  cursor?: string;
  limit?: number;
  /**
   * When true, return the newest `limit` turns (the last page) regardless of
   * `cursor`. Lets a client open a long thread at its most recent messages and
   * page backward from there using `total`.
   */
  fromEnd?: boolean;
}
/**
 * `turn/steps`: the previews of the steps stored at `from`..`to` (inclusive)
 * of a turn's assistant message — typically one `WorkRunSegment`'s range.
 * Entries in the range that are not steps are skipped; a `to` past the end
 * reads to the end.
 */
export interface TurnStepsParams {
  threadId: string;
  turnId: string;
  from: number;
  to: number;
}
/**
 * At most `STEP_PAGE_MAX_BYTES` of previews, always at least one step; `next`
 * is the `from` to ask with for the rest when the budget ended it early.
 */
export type TurnStepsResult = StepPage;
/**
 * `turn/step`: one block of a turn's assistant message, whole, by its stored
 * index — a command, an edit, a tool call or a thought (`ThinkingSegment`).
 */
export interface TurnStepParams {
  threadId: string;
  turnId: string;
  index: number;
}
/** The block exactly as stored: the whole command, output, diff, tool call or thought. */
export interface TurnStepResult {
  block: unknown;
}
/** `turn/attachment`: one image or file a user message carries (`Message.attachments`). */
export interface TurnAttachmentParams {
  threadId: string;
  attachmentId: string;
}
/** The image's or file's bytes, as they were sent. */
export interface TurnAttachmentData {
  mimeType: string;
  /** Base64 payload (no `data:` URI prefix). */
  base64Data: string;
}
/** `view/read`: the prepared page of a view an agent showed (`ViewContentBlock`). */
export interface ViewReadParams {
  viewId: string;
}
/** The page, ready to render sandboxed: the agent's HTML with the bridge's
 *  Content-Security-Policy and view bootstrap already injected. */
export interface ViewReadResult {
  viewId: string;
  title: string;
  html: string;
  /** Size of the agent's HTML, in bytes. */
  bytes: number;
}
export interface TurnSendParams {
  threadId: string;
  /**
   * The message as the person wrote it. Each attachment sits inside it as one
   * `ATTACHMENT_MARKER` (U+FFFC), in order — the n-th marker is
   * `attachments[n - 1]` — so the agent receives which part of the sentence
   * each image or file belongs to (`models/inline-attachments.ts`). An
   * attachment-only message is just its markers. The bridge rejects a turn
   * with nothing to send, and one whose markers do not match `attachments`
   * one for one (counted in `command.args` for a command invocation).
   */
  text?: string;
  service?: string;
  /**
   * Legacy flat reasoning-effort field. Still honored; new clients should send
   * the value under `options` (keyed by the advertised knob, e.g. `reasoning`).
   */
  effort?: string;
  /**
   * Chosen per-model run-option values, keyed by `AgentModelOption.key` (the
   * knobs advertised on the thread's model via `agent/models`). The bridge maps
   * each into the agent CLI's real flag; unknown keys are ignored.
   */
  options?: Record<string, string | boolean>;
  /**
   * The images and files of this message, in the order of their markers in
   * `text`. The bridge keeps them with the message and delivers each to the
   * agent at its place in the sentence (architecture/02a §5.8.12).
   */
  attachments?: TurnAttachment[];
  /**
   * Reply to a pending approval the agent requested (no new turn is created).
   * The bridge routes the decision to the agent adapter. When present, `text`
   * is not required.
   */
  approvalResponse?: ApprovalResponse;
  /**
   * Reply to a pending question the agent asked (no new turn is created). The
   * bridge routes the chosen answers to the agent adapter. When present, `text`
   * is not required.
   */
  questionResponse?: QuestionResponse;
  /**
   * Invoke an advertised agent command (from `agent/commands`) instead of
   * free-form `text`. The bridge resolves `{ name, args }` to the final prompt —
   * expanding a custom prompt-template file, or composing the CLI's native
   * `/name args` form — then runs a normal turn. When present, `text` is not
   * required.
   */
  command?: AgentCommandInvocation;
  /**
   * What to do when a turn is ALREADY in flight on this thread (the CLIs' own
   * "queue a follow-up while it works" behaviour):
   * - `true` — queue it explicitly; it starts when the queue drains to it.
   * - `false` — reject with `AgentBusy` instead of queueing (a client that
   *   wants to handle the busy case itself).
   * - absent — **queue it anyway**. Queueing is the safe default because the
   *   bridge can only drive ONE turn per thread: half the agents run one-shot
   *   per turn (`claude -p --resume`, pi, antigravity) and a second
   *   concurrent turn would put two CLI processes on the same session.
   *
   * Ignored when no turn is in flight — the turn simply starts.
   */
  queue?: boolean;
  /**
   * An id the sending client chose for this message (its optimistic bubble,
   * its outbox entry). The bridge echoes it on the `stream/turn/created` it
   * broadcasts for this turn, so the sender recognizes its own message — which
   * can arrive before this call's reply — and every other client draws it as a
   * new one. It is also the call's idempotency key: the bridge keeps it with
   * the turn (never serving it), and a `turn/send` repeated with the same id on
   * the same thread — a retry after a lost reply — answers with the turn it
   * already made instead of running the prompt again. Opaque to the bridge; at
   * most 128 characters.
   */
  clientTurnId?: string;
}
export interface ThreadSetModelParams {
  threadId: string;
  model: string;
}
/**
 * How long ago, in milliseconds by the client's own clock, the user took an
 * action the client could not send at the time (it was offline) and sends now
 * (architecture/02a §5.8.17). Absent for an action sent as it happens.
 *
 * The bridge dates the action `now - ageMs` and applies it only if nothing
 * decided the same thing later — on another client, while this one was away:
 * the latest decision wins, whoever made it. An age rather than a timestamp,
 * so the phone's clock never has to agree with the PC's. At most a year.
 */
export type ActionAgeMs = number;

/**
 * `thread/archive`, `thread/unarchive`, `thread/close`, `thread/reopen`,
 * `thread/delete`.
 *
 * Closing and reopening ({@link ThreadStatus} `closed` ↔ `active`) are dated
 * decisions of their own: the latest one wins, and neither ever touches an
 * archived conversation nor loses to an archive decided earlier.
 */
export interface ThreadActionParams {
  threadId: string;
  /** See {@link ActionAgeMs}. A superseded delete keeps the conversation. */
  ageMs?: ActionAgeMs;
}

export interface ThreadRenameParams {
  threadId: string;
  /** See {@link ActionAgeMs}. */
  ageMs?: ActionAgeMs;
  /** New, non-empty title for the thread. */
  title: string;
  /**
   * Who is naming it. **Absent means the user did** — the safe default, since
   * `thread/rename` is the hand-rename call and a name the user chose is final.
   *
   * A client that auto-names a new thread from its opening message MUST send
   * `'prompt'`; otherwise its throwaway title is recorded as the user's choice
   * and the real generated title is refused later. `'agent'` is not accepted
   * here — the bridge writes those itself when it generates one.
   */
  source?: 'prompt' | 'user';
}
export interface ThreadSetAccessModeParams {
  threadId: string;
  /** The per-thread access (approval) mode to persist. */
  mode: AccessMode;
}
/** `turn/changes`, `turn/undoChanges`, `turn/scheduleContinue`, `turn/cancelContinue`: one turn. */
export interface TurnRefParams {
  threadId: string;
  turnId: string;
}

/**
 * `turn/changes`: what one turn changed, between the snapshot taken before it
 * ran and the one taken when it ended — every file, whole (not bounded like
 * `Turn.changes.files`), and the unified diff of them all.
 */
export interface TurnChangesResult {
  /** Unified diff (`git diff`), paths relative to the repository's top level. */
  diff: string;
  files: TurnChangedFile[];
  /** The repository's top-level folder the paths are relative to. */
  root: string;
  /** The diff was cut at a file boundary to stay under 2 MB; `files` still lists every file. */
  truncated?: boolean;
}

/**
 * `turn/undoChanges`: the files the turn changed are put back as they were
 * before it — only those, and only if none of them changed again since the
 * turn ended. When one did, nothing is touched and `conflicts` names them.
 */
export interface TurnUndoResult {
  /** The files were put back. */
  undone: boolean;
  /** Files changed again since the turn ended (nothing was undone). */
  conflicts: string[];
  /** The turn's changes as they stand now (`undone: true` after an undo). */
  changes?: TurnChanges;
}

/** `turn/scheduleContinue` / `turn/cancelContinue`: the turn's limit as it stands now. */
export interface TurnContinueResult {
  usageLimit: TurnUsageLimit;
}

export interface TurnSendResult {
  turnId: string;
  /**
   * True when the turn was QUEUED behind an in-flight one instead of starting
   * now. The `turnId` is real either way (the turn is stored, and `turn/cancel`
   * takes it off the queue); it just has status `queued` until it runs.
   */
  queued?: boolean;
  /** 1-based place in the queue when `queued` is true (1 = runs next). */
  queuePosition?: number;
}

export interface QueueStateResult {
  /** Queued turn ids in drain order. */
  queuedTurnIds: string[];
  /** True while draining is held after a stop/failure. */
  paused: boolean;
  /** Why it is held; absent when it is not paused. */
  pausedReason?: QueuePausedReason;
  /**
   * The queued turn the running agent is taking now: it went to the agent at a
   * pause and is placed in the conversation once the agent reads it (Claude
   * Code) or the step it is in ends (the others). Still listed in
   * `queuedTurnIds` until then, but no longer editable nor cancellable.
   * Absent when no delivery is under way.
   */
  deliveringTurnId?: string;
}

export interface GitCommitParams {
  cwd: string;
  message: string;
  /**
   * Repository-relative paths to stage before committing. When omitted or
   * empty the whole working tree is staged (`git add -A`), preserving the
   * previous behaviour. Any co-author trailer is already part of `message`.
   */
  paths?: string[];
}

export interface GitPathsParams {
  cwd: string;
  /** Repository-relative paths to act on. */
  paths: string[];
}

export interface GitDiffParams {
  cwd: string;
  /** When set, returns the diff for this single file (handles untracked). */
  path?: string;
}

export interface GitPrParams {
  cwd: string;
  title: string;
  body?: string;
  /** Base branch for the PR (defaults to the host's default branch). */
  base?: string;
  /**
   * Head branch the PR is opened from (defaults to the current branch). The
   * bridge pushes it to the remote before opening the PR.
   */
  head?: string;
}
export interface GitPushParams {
  cwd: string;
  remote: string;
  branch: string;
}
export interface GitPullParams {
  cwd: string;
  remote?: string;
  branch?: string;
}
export interface GitCheckoutParams {
  cwd: string;
  branch: string;
}

export interface GitSwitchBranchParams {
  cwd: string;
  /** The branch to switch to. */
  target: string;
  /**
   * When true the working-tree changes follow you to the target; when false
   * they stay on the current branch (stashed, restored on return).
   */
  carryChanges: boolean;
}
export interface GitBranchParams {
  cwd: string;
  name: string;
}
export interface GitWorktreeParams {
  cwd: string;
  branch: string;
  /**
   * Absolute directory for the new worktree. **Optional**: omit it (with
   * {@link managed}) and the bridge resolves the location itself, from its
   * `worktrees` config — by default the managed root
   * `<home>/uxnan/worktrees/<repo>/<branch>`, the same layout the desktop uses,
   * so both apps group one repository's checkouts in one place.
   *
   * A bridge that does not advertise `features.managedWorktrees` still
   * **requires** this, so a client that wants to work against an older bridge
   * has to keep deriving a path as its fallback.
   */
  path?: string;
  /**
   * Let the bridge own the location (the default when {@link path} is absent).
   * A managed worktree is recorded in the bridge's registry, so the ones uxnan
   * created can be told from the ones that were already there.
   */
  managed?: boolean;
}
export interface GitRevertParams {
  cwd: string;
  /** Commit-ish to revert (e.g. `HEAD`, a sha). Creates a new revert commit. */
  commit: string;
}
export interface GitDeleteBranchParams {
  cwd: string;
  branch: string;
  /**
   * When false, git refuses to delete a branch not fully merged (`-d`); true
   * forces it (`-D`). The phone should retry with `force: true` only after an
   * explicit user confirmation.
   */
  force: boolean;
}
export interface GitRemoveWorktreeParams {
  cwd: string;
  /** The worktree's path to remove. */
  path: string;
  /**
   * When false, git refuses to remove a worktree with uncommitted/untracked
   * changes; true forces it. Confirm with the user before forcing.
   */
  force: boolean;
}
export interface WorkspaceExistsParams {
  /** Absolute directory to probe (a thread's `cwd`). */
  cwd: string;
}

export interface BrowseDirsParams {
  /** Which configured root to browse (defaults to the first when omitted). */
  rootId?: string;
  /** Path relative to the root (`''` or omitted = the root itself). */
  path?: string;
}

export interface CheckpointParams {
  cwd: string;
  threadId?: string;
  label?: string;
}
export interface PatchParams {
  cwd: string;
  changes: PatchChange[];
}

export interface AgentListResult {
  agents: AgentDescriptor[];
}

export interface AgentModelsParams {
  agentId: AgentId;
}
export interface AgentModelsResult {
  /** Models the agent can use, with presentation metadata, as reported by its CLI. */
  models: AgentModel[];
}

export interface AgentCommandsParams {
  agentId: AgentId;
  /**
   * Thread/project directory, so project-scoped custom commands (e.g.
   * `<cwd>/.claude/commands`, `<cwd>/.opencode/command`) are discovered alongside
   * the user-level ones. Omitted → only user-level commands are returned.
   */
  cwd?: string;
}
export interface AgentCommandsResult {
  /** Special ("slash") commands the agent exposes, discovered from its CLI/disk. */
  commands: AgentCommand[];
}

/** What the phone wants to be notified about (background push). */
export interface NotificationPreferences {
  /** Push when an agent turn completes. */
  turnCompleted: boolean;
  /** Push when an agent turn errors. */
  turnError: boolean;
  /**
   * Push when an agent starts waiting on the person — an approval or a
   * question it asked. One push per request. Absent (an older phone) reads as
   * on: an agent that is blocked on you is worth knowing about.
   */
  needsInput?: boolean;
}

export interface RegisterNotificationsParams {
  /** The phone's FCM registration token (FCM delivers to iOS through APNs). */
  pushToken: string;
  platform: PushPlatform;
  /**
   * The public half of the phone's X25519 push key, lowercase hex. The bridge
   * seals every background push to it (architecture/02a §5.9.5); the private
   * half never leaves the phone's secure storage. It travels only inside the
   * E2EE session, never through a push service.
   */
  pushKey: string;
  preferences?: NotificationPreferences;
}

/** Why a registered phone will get no background push from this bridge. */
export type PushOffReason =
  /** No push gateway configured (`pushGatewayUrl`). */
  | 'noGateway'
  /** The bridge's `pushEnabled` switch is off. */
  | 'disabled';

export interface RegisterNotificationsResult {
  /**
   * Whether the bridge kept the registration AND can deliver background push
   * through a push gateway. `false` comes with a {@link reason}; the
   * registration is kept either way, so push starts once that is fixed.
   */
  registered: boolean;
  reason?: PushOffReason;
}
export interface UpdateNotificationsParams {
  preferences: NotificationPreferences;
}

/**
 * Maps each method name to its `params` and `result` types. Use with
 * {@link JsonRpcMethodName} for end-to-end type-safety on both peers.
 */
export interface JsonRpcMethodRegistry {
  // Threads & turns
  'thread/list': { params: ListThreadsParams; result: ThreadList };
  'thread/read': { params: { threadId: string }; result: Thread };
  'thread/start': { params: StartThreadParams; result: Thread };
  'thread/resume': { params: { threadId: string }; result: void };
  'thread/fork': { params: ForkParams; result: Thread };
  'thread/transfer': { params: ThreadTransferParams; result: ThreadTransferResult };
  'thread/transferContext': { params: { threadId: string }; result: ThreadTransferContextResult };
  /** Titles and what was said, answered from the bridge's digests (§5.8.21). */
  'thread/search': { params: ThreadSearchParams; result: ThreadSearchResult };
  'thread/setModel': { params: ThreadSetModelParams; result: void };
  'thread/rename': { params: ThreadRenameParams; result: Thread };
  'thread/setAccessMode': { params: ThreadSetAccessModeParams; result: Thread };
  'thread/archive': { params: ThreadActionParams; result: Thread };
  'thread/unarchive': { params: ThreadActionParams; result: Thread };
  /**
   * Takes a conversation out of the working set every client lists, without
   * deleting or stopping anything (`ThreadStatus` `closed`). Answers with the
   * thread as it stands — still `active` when a later reopen won.
   */
  'thread/close': { params: ThreadActionParams; result: Thread };
  /** Puts a closed conversation back in the working set (`active`). */
  'thread/reopen': { params: ThreadActionParams; result: Thread };
  'thread/delete': { params: ThreadActionParams; result: void };
  'turn/list': { params: TurnListParams; result: TurnList };
  /** One turn, as a page serves it (`summarizeTurn`). */
  'turn/read': { params: { turnId: string }; result: Turn };
  /** Previews of a run of steps, within `STEP_PAGE_MAX_BYTES`. */
  'turn/steps': { params: TurnStepsParams; result: TurnStepsResult };
  /** One stored block, whole. */
  'turn/step': { params: TurnStepParams; result: TurnStepResult };
  'turn/send': { params: TurnSendParams; result: TurnSendResult };
  // Stops a RUNNING turn, or takes a QUEUED one off the queue (→ `cancelled`).
  'turn/cancel': { params: { threadId: string; turnId: string }; result: void };
  /** The bytes of an image or file a user message carries (`Message.attachments`). */
  'turn/attachment': { params: TurnAttachmentParams; result: TurnAttachmentData };
  /** The diff of what one turn changed (its before/after snapshots). */
  'turn/changes': { params: TurnRefParams; result: TurnChangesResult };
  /** Puts back what one turn changed, refusing when a file changed since. */
  'turn/undoChanges': { params: TurnRefParams; result: TurnUndoResult };
  /** Sends "continue" on the conversation once the turn's usage limit resets. */
  'turn/scheduleContinue': { params: TurnRefParams; result: TurnContinueResult };
  /** Cancels a continuation `turn/scheduleContinue` set. */
  'turn/cancelContinue': { params: TurnRefParams; result: TurnContinueResult };
  'view/read': { params: ViewReadParams; result: ViewReadResult };
  // Message queue (follow-ups sent while a turn is in flight)
  /** Resumes draining after a stop/failure held the queue. */
  'queue/resume': { params: { threadId: string }; result: QueueStateResult };
  /** Drops every queued turn (each → `cancelled`) and clears the paused state. */
  'queue/clear': { params: { threadId: string }; result: QueueStateResult };
  /**
   * Sends one queued message now: into the running turn when its agent takes
   * input mid-turn (`capabilities.steering`), else — nothing running — as the
   * next turn at once, through a pause. Refused while a turn runs whose agent
   * cannot take it, or the agent waits on the person's answer.
   */
  'queue/sendNow': { params: { threadId: string; turnId: string }; result: QueueStateResult };

  // Git
  'git/status': { params: { cwd: string }; result: GitRepoStatus };
  'git/diff': { params: GitDiffParams; result: GitDiff };
  'git/commit': { params: GitCommitParams; result: GitCommitResult };
  'git/push': { params: GitPushParams; result: GitPushResult };
  'git/pull': { params: GitPullParams; result: GitPullResult };
  'git/checkout': { params: GitCheckoutParams; result: void };
  'git/createBranch': { params: GitBranchParams; result: GitBranchResult };
  'git/createWorktree': { params: GitWorktreeParams; result: GitWorktreeResult };
  'git/stage': { params: GitPathsParams; result: void };
  'git/unstage': { params: GitPathsParams; result: void };
  'git/discard': { params: GitPathsParams; result: void };
  'git/createPr': { params: GitPrParams; result: GitPrResult };
  'git/undoCommit': { params: { cwd: string }; result: void };
  'git/branches': { params: { cwd: string }; result: GitBranchList };
  'git/switchBranch': { params: GitSwitchBranchParams; result: void };
  'git/revert': { params: GitRevertParams; result: void };
  'git/deleteBranch': { params: GitDeleteBranchParams; result: void };
  'git/removeWorktree': { params: GitRemoveWorktreeParams; result: void };
  /** Which directories are worktrees of the repository at `cwd`. */
  'git/worktrees': { params: { cwd: string }; result: GitWorktreeList };
  'git/log': { params: GitLogParams; result: GitLogResult };
  'git/commitShow': { params: GitCommitShowParams; result: GitCommitDetails };

  // Workspace
  'workspace/readFile': { params: { cwd: string; path: string }; result: FileContent };
  'workspace/readImage': { params: { cwd: string; path: string }; result: ImageContent };
  'workspace/list': { params: { cwd: string }; result: WorkspaceListing };
  'workspace/searchFiles': { params: SearchFilesParams; result: WorkspaceSearchResult };
  'workspace/resolveFileLink': {
    params: { cwd: string; href: string };
    result: WorkspaceFileTarget;
  };
  'workspace/browseDirs': { params: BrowseDirsParams; result: BrowseResult };
  'workspace/checkpoint': { params: CheckpointParams; result: Checkpoint };
  'workspace/diffCheckpoint': { params: { id: string }; result: CheckpointDiff };
  'workspace/applyCheckpoint': { params: { id: string }; result: void };
  'workspace/applyPatch': { params: PatchParams; result: ApplyResult };
  'workspace/exists': { params: WorkspaceExistsParams; result: WorkspaceExistsResult };

  // Projects
  'project/list': { params: void; result: Project[] };
  'project/resolve': { params: { cwd: string }; result: Project };
  'project/add': { params: ProjectAddParams; result: Project };
  'project/remove': { params: ProjectRemoveParams; result: ProjectRemoveResult };
  'project/rename': { params: ProjectRenameParams; result: Project };

  // Replica sync and shared settings (architecture/02a §5.8.17)
  'sync/changes': { params: SyncChangesParams; result: SyncChanges };
  'settings/get': { params: void; result: BridgeSettings };
  'settings/set': { params: SettingsSetParams; result: BridgeSettings };
  // Paired phones' names (architecture/02a §5.8.17)
  'device/describe': { params: DeviceDescribeParams; result: DeviceDescription };
  'device/rename': { params: DeviceRenameParams; result: TrustedDevice };

  // Agents
  'agent/list': { params: void; result: AgentListResult };
  'agent/models': { params: AgentModelsParams; result: AgentModelsResult };
  // Special ("slash") commands the agent exposes (discovery; invoked via turn/send)
  'agent/commands': { params: AgentCommandsParams; result: AgentCommandsResult };
  // Usage statistics (per-provider quota / credit / local token tally)
  'agent/usageStats': { params: UsageStatsParams; result: UsageStatsResult };
  /** Redeem a rate-limit reset (Codex); answers the provider's fresh usage. */
  'usage/redeemReset': { params: UsageRedeemResetParams; result: ProviderUsage };
  /** Tokens and cost the agent CLIs on this PC spent, by day, agent and model. */
  'usage/summary': { params: UsageSummaryParams; result: UsageSummary };
  // Agent sessions (§5.8.19): every agent's sessions in a folder, and which
  // ones a desktop terminal holds. hold/release/handoffAnswer: local channel only.
  'agent/sessions': { params: AgentSessionListParams; result: AgentSessionListResult };
  'agent/holds': { params: void; result: AgentSessionHoldsResult };
  'agent/hold': { params: AgentSessionHoldParams; result: AgentSessionHold };
  'agent/release': { params: AgentSessionKey; result: void };
  'agent/requestHandoff': { params: AgentSessionKey; result: AgentSessionHandoffResult };
  'agent/handoffAnswer': { params: AgentSessionHandoffAnswerParams; result: void };
  // Where the bridge looked for each agent's CLI and what it found
  'agent/doctor': { params: void; result: { agents: AgentDiagnosis[] } };
  /**
   * Update one agent's CLI to its newest version. Answers with the state it
   * entered (`updating`); the outcome arrives with `stream/agents/updated`.
   * Refused (`AgentBusy`) while the agent has a turn running, and for an
   * install only its package manager can update (`data.command`).
   */
  'agent/update': { params: { agentId: AgentId }; result: { update: AgentUpdate } };
  /** Look for newer agent CLIs now, past the periodic check. */
  'agent/checkForUpdates': { params: void; result: AgentListResult };

  // Metrics (bridge-owned, survivable profile stats + tamper-proof backup)
  'metrics/get': { params: void; result: MetricsSnapshot };
  'metrics/export': { params: MetricsExportParams; result: MetricsExportResult };
  'metrics/import': { params: MetricsImportParams; result: MetricsImportResult };

  // Auth (sanitized — never carries tokens/keys; see AuthStatus)
  'auth/status': { params: { agentId: AgentId }; result: AuthStatus };
  'auth/login': { params: { provider: string }; result: void };
  'auth/logout': { params: void; result: void };

  // Notifications (push)
  'notifications/register': {
    params: RegisterNotificationsParams;
    result: RegisterNotificationsResult;
  };
  'notifications/update': { params: UpdateNotificationsParams; result: void };
  'notifications/unregister': { params: void; result: void };

  // Bridge control (desktop → bridge)
  'bridge/status': { params: void; result: BridgeStatus };
  'bridge/generatePairingQr': { params: void; result: PairingPayload };
  // The current manual-pairing code, window armed — what `uxnan-bridge code`
  // prints. Local control channel only: a phone is refused.
  'bridge/pairingCode': { params: void; result: PairingCode };
  'bridge/connectedPhones': { params: void; result: ConnectedPhone[] };
  'bridge/disconnectPhone': { params: { deviceId: string }; result: void };
  'bridge/trustedDevices': { params: void; result: TrustedDevice[] };
  'bridge/removeTrustedDevice': { params: { deviceId: string }; result: void };
  // Update the bridge to the published version: it answers with the state it
  // entered (`updating`), then stops, installs and restarts on the new version.
  'bridge/update': { params: void; result: BridgeUpdate };
  /**
   * Ask the registry for the newest bridge right now, past the hourly check —
   * a person pressing "Check again". Answers with the bridge's update state,
   * and tells every client (`stream/bridge/updated`) when it learned of a new
   * version.
   */
  'bridge/checkForUpdate': { params: void; result: BridgeUpdate };

  // The user's own relay. The bridge owns it: it deploys the Worker into the
  // user's Cloudflare account, keeps it connected and reports it; every client
  // asks it. Each answers with the status as it stands after the action.
  'relay/status': { params: void; result: RelayStatus };
  'relay/setup': { params: RelaySetupParams; result: RelayStatus };
  'relay/use': { params: RelayUseParams; result: RelayStatus };
  'relay/set': { params: RelaySetParams; result: RelayStatus };
  'relay/update': { params: RelayCredentialParams; result: RelayStatus };
  // New routing id: the old one stops working; paired phones learn the new one
  // through the shared settings.
  'relay/rotate': { params: void; result: RelayStatus };
  'relay/remove': { params: RelayRemoveParams; result: RelayStatus };
  // Let another of the user's machines (a host's own bridge) on this relay.
  // Local control channel only.
  'relay/admitHost': { params: RelayAdmitHostParams; result: RelayStatus };

  // Shared links on the user's own relay Worker (architecture/02a §5.10.4).
  // The bridge seals and uploads; every client asks it. Listing and revoking
  // always work, whatever `agentSharing` says.
  'share/create': { params: ShareCreateParams; result: ShareRecord };
  'share/list': { params: void; result: ShareListResult };
  // Republish the source's current content under the same link.
  'share/update': { params: ShareUpdateParams; result: ShareRecord };
  'share/revoke': { params: ShareRevokeParams; result: ShareRevokeResult };

  // Desktop tools for bridge-run agents (local control channel only)
  'desktop/attach': { params: DesktopAttachParams; result: DesktopAttachResult };
  'desktop/detach': { params: void; result: DesktopAttachResult };
}

export type JsonRpcMethodName = keyof JsonRpcMethodRegistry;

export type MethodParams<M extends JsonRpcMethodName> = JsonRpcMethodRegistry[M]['params'];
export type MethodResult<M extends JsonRpcMethodName> = JsonRpcMethodRegistry[M]['result'];
