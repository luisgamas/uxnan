/**
 * Declarative description of what an agent CLI adapter supports.
 *
 * Source: architecture/02a-system-architecture.md §5.8.2 (adapters).
 */

import type { BridgeUpdateFailure, BridgeUpdatePhase } from '../models/session.js';
import type { AccessMode } from '../models/thread.js';

export type AgentId =
  | 'codex'
  | 'opencode'
  | 'claude-code'
  /** Antigravity — Google's supported `agy` CLI. */
  | 'antigravity-cli'
  | 'pi-agent'
  /** Zero — open-source Go coding agent, driven over the Agent Client Protocol. */
  | 'zero'
  /** Grok — xAI's coding CLI, driven over the Agent Client Protocol (`grok agent stdio`). */
  | 'grok'
  /** Built-in reference/dev agent that echoes the prompt (no external CLI). */
  | 'echo';

export interface AgentCapabilities {
  /**
   * The access modes this agent can honor, in the order the apps list them —
   * only modes the adapter really enforces on its CLI (a mode it cannot keep,
   * such as asking first on a CLI with no approval channel, is not listed).
   * Empty or absent: the agent has no selectable mode and the apps show no
   * selector; it runs as configured on the bridge. Which of them a
   * conversation runs in is `resolveAccessMode(accessModes, wanted)`.
   */
  accessModes?: AccessMode[];
  /** Agent emits streaming token deltas. */
  streaming: boolean;
  /** Agent supports approval requests (tool gating). */
  approvals: boolean;
  /** Agent supports forking / resuming threads. */
  forking: boolean;
  /** Agent supports image inputs. */
  images: boolean;
  /**
   * Agent reports per-turn token/context usage (`usage` on `turn/completed`),
   * so the phone can show a context meter (at 0 until the first turn). Optional
   * for back-compat; absent/false means the agent reports no usage (e.g.
   * OpenCode) and the meter stays hidden.
   */
  reportsContextUsage?: boolean;
  /**
   * Agent emits a structured `compaction` content block when it actually
   * compacts the conversation context. Optional for backwards compatibility;
   * absent/false means the integration exposes no reliable compaction signal.
   */
  reportsCompaction?: boolean;
  /**
   * Agent runs in autonomous ("YOLO") mode by default — it acts and edits
   * without per-action approval prompts because its headless CLI exposes no
   * pre-tool approval channel. The phone surfaces this so the user knows Pi
   * (and any such agent) will not ask before running tools. Optional; absent/
   * false means the agent either gates tools or is pending approval wiring.
   */
  autonomous?: boolean;
  /**
   * Agent exposes special ("slash") commands the phone can discover via
   * `agent/commands` and invoke through `turn/send` `command`. Optional for
   * back-compat; absent/false means the agent advertises none (the phone shows
   * only its client-side `/` palette). See {@link AgentCommand}.
   */
  commands?: boolean;
  /**
   * Agent can take a follow-up **into the turn already running** instead of
   * making it wait for the next one — what a CLI does when you type while it
   * works and it picks the message up at the next tool boundary. The bridge
   * hands such a turn straight to the adapter (`IAgentAdapter.steerTurn`)
   * rather than holding it; the turn that was answering ends there and the new
   * one carries the rest of the agent's run (architecture/02a §5.8.13).
   *
   * Optional; absent/false means the agent has no input channel mid-turn (a
   * one-shot CLI, or a protocol that serializes prompts per session), and its
   * follow-ups keep waiting for the current turn to end. The phone reads this
   * to tell the user which of the two is about to happen.
   */
  steering?: boolean;
}

/**
 * A registered agent the phone can pick for a thread, returned by `agent/list`.
 */
export interface AgentDescriptor {
  agentId: AgentId;
  /** Human-facing label (e.g. "OpenCode"). */
  displayName: string;
  /** Whether the agent's CLI/runtime is resolvable on this PC right now. */
  available: boolean;
  /**
   * The adapter is retained only for legacy installations and MUST NOT be
   * offered for new work. Deprecated agents are also reported unavailable.
   */
  deprecated?: boolean;
  capabilities: AgentCapabilities;
  /** Default model the bridge will use when the phone does not pick one. */
  defaultModel?: string;
  /**
   * The CLI's version and whether a newer one is out ({@link AgentUpdate}).
   * Absent until the bridge has read the version, for an agent that is not
   * installed, and from a bridge older than the field.
   */
  update?: AgentUpdate;
}

/**
 * An agent CLI's own update, owned by the bridge: it reads the installed
 * version, asks where that CLI publishes its releases, and updates it
 * (`agent/update`) the way it was installed. Every client reads it on the
 * agent list (`agent/list`, `stream/agents/updated`); none asks a registry or
 * runs an updater itself.
 */
export interface AgentUpdate {
  installedVersion: string;
  /** The newest version published for this install, once known. */
  latestVersion?: string;
  /** {@link latestVersion} is strictly newer than {@link installedVersion}. */
  available: boolean;
  /** The bridge can update it. False when a package manager owns the install
   *  and must do it: {@link command} is what the person runs. */
  canApply: boolean;
  /** The command that updates it by hand, when {@link canApply} is false. */
  command?: string;
  phase: BridgeUpdatePhase;
  /** Why the last attempt failed, while {@link phase} is `failed`. */
  failure?: BridgeUpdateFailure;
}

/**
 * How the bridge found — or failed to find — one agent's CLI, so a client can
 * say *why* an installed agent shows as unavailable instead of guessing.
 */
export interface AgentDiagnosis {
  agentId: AgentId;
  available: boolean;
  /** The command the bridge runs for it (the executable, then any fixed args). */
  command?: string[];
  /** Every location checked, in order (files, and `PATH:<dir>` for PATH entries). */
  checked: string[];
}

/** One selectable value of an {@link AgentModelOption} of kind `enum`. */
export interface AgentModelOptionValue {
  /** Value sent back in `turn/send` `options` when chosen. */
  value: string;
  /** Human-facing label for this value. */
  label: string;
}

/**
 * A per-model run-option "knob" the phone should let the user set for a turn
 * (e.g. reasoning effort). Declared per {@link AgentModel} because the same
 * agent's models can differ. The phone is a generic renderer: it shows only the
 * knobs the bridge advertises and sends the chosen values back on `turn/send`
 * (keyed by {@link AgentModelOption.key}); the bridge translates them into each
 * CLI's real flag. Consumers MUST ignore an unknown `kind` so adding a knob
 * never breaks an older app.
 */
export interface AgentModelOption {
  /** Stable key echoed back in `turn/send` `options` (e.g. `reasoning`). */
  key: string;
  /** Control kind. Unknown kinds are ignored by the phone (forward-compatible). */
  kind: 'enum' | 'toggle';
  /** Human-facing label for the control. */
  label: string;
  /** For `enum`: the selectable values (omit for `toggle`). */
  values?: AgentModelOptionValue[];
  /** Default value when the agent has one (string for `enum`, boolean for `toggle`). */
  default?: string | boolean;
}

/**
 * A selectable model an agent reports, returned by `agent/models`.
 *
 * `id` is the wire value passed back to the agent for routing — a stable alias
 * for Claude Code (`fable`/`opus`/`sonnet`/`haiku`), a `provider/model` id for
 * OpenCode, or a concrete model id for Codex. `displayName`, `description`, `version` and
 * `isDefault` are presentation hints; consumers must tolerate any of them being
 * absent (older bridges report bare id strings).
 */
export interface AgentModel {
  /** Value sent back to the agent to select this model (the routing key). */
  id: string;
  /** Human-facing label. Falls back to `id` when the CLI offers nothing better. */
  displayName: string;
  /** One-line description, when the CLI provides one (e.g. Codex). */
  description?: string;
  /**
   * Concrete underlying version when `id` is an alias that resolves to a
   * moving target — e.g. Claude Code's `opus` → `claude-opus-5`. Surfaced so
   * the user can see which exact model an alias currently maps to.
   */
  version?: string;
  /** Whether this is the agent's current default model. */
  isDefault?: boolean;
  /**
   * Per-model run-option knobs (reasoning effort, etc.) the phone may let the
   * user set. Absent/empty when the model has none. The phone renders these
   * generically and sends chosen values on `turn/send` via `options`.
   */
  options?: AgentModelOption[];
  /**
   * Context-window size in tokens, when the CLI reports it (e.g. pi's
   * `get_available_models` `contextWindow`). Lets the adapter emit `usage.contextWindow`
   * per turn so the phone can show context usage as a percentage. Absent when the
   * CLI does not expose it.
   */
  contextWindow?: number;
  /**
   * Marks a moving-target "latest" alias (Claude Code's
   * `fable`/`opus`/`sonnet`/`haiku`, each of which always routes to the newest
   * version of that tier the account can use — see {@link version} for the
   * resolved concrete id). Concrete/pinned models leave this absent.
   * Presentation-only: lets a client offer to hide the aliases and show exact
   * versions only, without hardcoding ids.
   */
  isLatestAlias?: boolean;
  /**
   * The CLI itself lists this model as an older one — a previous generation it
   * still offers, superseded by one of its current models. Clients may fold
   * such models under an "Older models" section. Set only from what the CLI
   * reports (Claude Code: a concrete id no alias runs today), never from a
   * hand-kept list; absent on current models.
   */
  isLegacy?: boolean;
}

/**
 * A special ("slash") command an agent exposes, returned by `agent/commands`.
 *
 * Two kinds are unified under this one shape:
 * - **control** commands the CLI understands in its headless/programmatic mode
 *   (Claude Code's `/compact` sent as the prompt with `--resume`; the commands
 *   ACP agents advertise via `available_commands_update`), and
 * - **custom** user-defined prompt-template commands (`.claude/commands`,
 *   `~/.codex/prompts`, `.opencode/command`) that the bridge
 *   expands itself before running a normal turn.
 *
 * The phone is a generic renderer: it lists the advertised commands in its `/`
 * palette and, when one is picked, echoes it back on `turn/send` under
 * {@link AgentCommandInvocation} — the bridge resolves it to the final prompt
 * text (expanded template) or the CLI's native `/name args` form. Consumers MUST
 * tolerate absent optional fields so a newer bridge advertising a richer command
 * never breaks an older app.
 */
export interface AgentCommand {
  /** Command name WITHOUT the leading slash (e.g. `compact`, `refactor`). */
  name: string;
  /** One-line description for the palette, when the source provides one. */
  description?: string;
  /** Hint for the arguments the command accepts (e.g. `<file> <priority>`). */
  argumentHint?: string;
  /**
   * Where the command comes from: `acp` (advertised by an ACP agent),
   * `builtin` (one of the CLI's own commands, reachable headless), `custom` (a
   * user-defined command or prompt template), or `skill` (an agent skill the
   * CLI invokes by name). A client may group by it; an unknown value is to be
   * shown as `custom`.
   */
  source: 'acp' | 'builtin' | 'custom' | 'skill';
  /**
   * Whether the command actually runs in the agent's headless/programmatic mode.
   * Absent/true means yes; `false` marks a command that only works in the CLI's
   * interactive TUI, which the phone should hide. The bridge only advertises
   * commands it can run, so this is a belt-and-suspenders gate.
   */
  headlessSupported?: boolean;
}

/**
 * A picked {@link AgentCommand} carried on `turn/send` under `command`, instead
 * of free-form `text`. The bridge resolves `{ name, args }` to the final prompt.
 */
export interface AgentCommandInvocation {
  /** The command's {@link AgentCommand.name} (no leading slash). */
  name: string;
  /** Raw argument string the user appended after the command, if any. */
  args?: string;
}
