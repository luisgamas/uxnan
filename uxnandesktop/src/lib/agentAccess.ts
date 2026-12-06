// What each CLI's own launch flag is for each of Uxnan's access modes, when
// Uxnan Desktop starts it in a terminal — the surface it drives there is the
// CLI's interactive TUI, `command args…`. A flag that exists only on a CLI's
// one-shot `exec`/print subcommand does not count, however good it is.
//
// The mode itself is not chosen here: it is the shared setting
// (`BridgeSettings.accessMode`, Settings → Agents → *Access for new agents*),
// the same one new conversations start in on every client. This table only
// says what that mode becomes on each CLI's command line. Every launch takes
// it — a person's from the launcher, a resumed session, an agent the control
// surface opens, a worker a coordinator starts — unless the profile's own args
// or environment already pick a mode: then the person decided, and it is left
// alone.
//
// The modes mean what they mean everywhere (shared `AccessMode`):
// - `requestApproval`: every action with a side effect waits for the person.
// - `approveForMe`: the CLI's reviewed automatic tier — a classifier, a
//   reviewer subagent or a sandbox gates what runs. A few CLIs only reach an
//   edits-only tier (file edits run, shell and MCP still prompt): `editsOnly`.
// - `fullAccess`: the CLI's own skip-every-check flag. Only ever on the
//   command line because a person chose Full access.
// - `plan`: it reads and plans, it writes nothing.
//
// Verified 2026-12-06 against the installed CLIs' `--help`: claude 2.1.336,
// codex-cli 0.172.0, grok 1.0.104, agy 1.5.25, opencode 2.4.3, pi 1.7.0,
// zero 0.10.0. The approve-for-me tier of the CLIs not installed here was read
// from each CLI's own reference documentation on 2026-09-21.

import type { AccessMode } from "$shared/models/thread";
import { moreAccessThan } from "$lib/bridge/accessMode";

/** What a mode adds to a CLI: arguments, or environment. */
export type LaunchAddition =
  | { args: readonly string[]; env?: undefined; editsOnly?: boolean }
  | { env: Readonly<Record<string, string>>; args?: undefined; editsOnly?: boolean };

/** What the launch carried, against what was asked:
 *  - `applied`: the mode asked for went on the command line or environment;
 *  - `partial`: a more cautious one did (the CLI has no flag for the mode asked,
 *    or only its edits-only tier — shell and MCP tools still prompt);
 *  - `configured`: the profile's own args or env already pick a mode; left alone;
 *  - `unsupported`: the CLI has no flag for it; launched as configured. */
export type LaunchAccessOutcome = "applied" | "partial" | "configured" | "unsupported";

/** Per command basename (`claude`, `codex`, …): its flag for each mode it has
 *  one for. A mode absent has no launch flag on that CLI's TUI. */
const LAUNCH_ACCESS: Record<string, Partial<Record<AccessMode, LaunchAddition>>> = {
  // Its `--permission-mode` names every mode; full access is its own flag.
  claude: {
    requestApproval: { args: ["--permission-mode", "default"] },
    // Auto mode: a classifier model reviews actions before they run. A model
    // without it starts in manual — still a launch that works.
    approveForMe: { args: ["--permission-mode", "auto"] },
    fullAccess: { args: ["--dangerously-skip-permissions"] },
    plan: { args: ["--permission-mode", "plan"] },
  },
  // Its TUI takes `--ask-for-approval on-request|never` and a sandbox.
  codex: {
    // Read-only sandbox, asking when it needs more: every edit and command
    // waits for the person.
    requestApproval: { args: ["--sandbox", "read-only", "--ask-for-approval", "on-request"] },
    // "Route approval requests through automatic review using the
    // workspace-write sandbox" — a reviewer subagent, and the sandbox stays.
    approveForMe: { args: ["--approve-for-me"] },
    fullAccess: { args: ["--dangerously-bypass-approvals-and-sandbox"] },
    plan: { args: ["--sandbox", "read-only", "--ask-for-approval", "never"] },
  },
  // `--permission-mode default|acceptEdits|auto|dontAsk|bypassPermissions|plan`.
  grok: {
    requestApproval: { args: ["--permission-mode", "default"] },
    // Its Auto-review: a classifier checks each tool call before it runs.
    approveForMe: { args: ["--permission-mode", "auto"] },
    fullAccess: { args: ["--permission-mode", "bypassPermissions"] },
    plan: { args: ["--permission-mode", "plan"] },
  },
  // `--mode accept-edits|auto|plan` and its skip-all flag. Its default mode
  // has no flag of its own, so asking is left to how it is configured.
  agy: {
    // Commands run in its terminal sandbox; what would leave it is reviewed
    // by a model. An account without auto mode continues in the default one
    // (agy says so) — a launch that works.
    approveForMe: { args: ["--mode", "auto"] },
    fullAccess: { args: ["--dangerously-skip-permissions"] },
    plan: { args: ["--mode", "plan"] },
  },
  // OpenCode 2's TUI: "Auto-approve permissions that are not explicitly
  // denied". Its other modes are its own configuration, not flags.
  opencode: {
    fullAccess: { args: ["--auto"] },
  },
  // The bare `zero` starts its TUI in ask mode; its only other launch flag is
  // skip-all (`--auto`/`--permission-mode` belong to `zero exec`).
  zero: {
    requestApproval: { args: [] },
    fullAccess: { args: ["--skip-permissions-unsafe"] },
  },
  // pi has no approvals: it acts, trusting the project's own files with
  // `--approve` (no trust question), or reads only.
  pi: {
    fullAccess: { args: ["--approve"] },
    plan: { args: ["--tools", "read,grep,find,ls"] },
  },
  // A classifier auto-approves safe actions and blocks risky ones.
  qwen: { approveForMe: { args: ["--approval-mode", "auto"] } },
  // Honors the permission rules, then allows unmatched calls; commands it
  // classifies as dangerous still ask.
  ante: { approveForMe: { args: ["--permission-mode", "auto"] } },
  // In this CLI the names are inverted: `--yolo` is the "ask when needed"
  // tier; its skip-all is `--auto`, which is not verified here.
  kimi: { approveForMe: { args: ["--yolo"] } },
  // Edits run; every other action is judged by a fast model.
  devin: { approveForMe: { args: ["--permission-mode", "smart"] } },
  // No launch flag at all: the mode is an environment variable, and the
  // environment wins over its config file. `smart_approve` is its LLM risk
  // classifier.
  goose: { approveForMe: { env: { GOOSE_MODE: "smart_approve" } } },
  // Edits-only tiers: edits and safe file commands; shell and MCP prompt.
  "command-code": { approveForMe: { args: ["--accept-edits"], editsOnly: true } },
  commandcode: { approveForMe: { args: ["--accept-edits"], editsOnly: true } },
  cmdc: { approveForMe: { args: ["--accept-edits"], editsOnly: true } },
  cmd: { approveForMe: { args: ["--accept-edits"], editsOnly: true } },
  vibe: { approveForMe: { args: ["--agent", "accept-edits"], editsOnly: true } },
  omp: { approveForMe: { args: ["--approval-mode", "write"], editsOnly: true } },
  autohand: { approveForMe: { args: ["--yes"], editsOnly: true } },
  // Deliberately absent (no flag the TUI takes): droid (`--auto` is a
  // `droid exec` flag), kilo, cursor-agent, cn, kiro-cli, crush, rovo, mimo,
  // cline, aider, openclaude, copilot, amp, codebuff, auggie.
};

/** The modes that let an agent act, the most cautious first. */
const ACTING: readonly AccessMode[] = ["requestApproval", "approveForMe", "fullAccess"];

/** The command's basename, lowercase, without a Windows launcher extension:
 *  `/usr/local/bin/claude` and `claude.cmd` both count as `claude`. */
function basename(command: string): string {
  const base = command.trim().split(/[\\/]/).pop()?.toLowerCase() ?? "";
  return base.replace(/\.(exe|cmd|bat|ps1)$/, "");
}

/** The modes `command` has a launch flag for, in the order the apps list them. */
export function launchModes(command: string): AccessMode[] {
  const table = LAUNCH_ACCESS[basename(command)] ?? {};
  return (["requestApproval", "approveForMe", "fullAccess", "plan"] as const).filter((m) => table[m] !== undefined);
}

/** A launch nobody watches (a worker, `unattended: true`) never starts in a
 *  mode that waits for a person: Request approval becomes Approve for me. */
export function unattendedMode(mode: AccessMode): AccessMode {
  return mode === "requestApproval" ? "approveForMe" : mode;
}

/** Flags that pick a permission or approval posture on any CLI — the person
 *  decided, whatever they chose. Matched on the flag alone (`--flag=value`
 *  counts), so a mode, a bypass, an allow-list or a plan mode all count. */
const MODE_FLAGS = new Set([
  "--permission-mode",
  "--approval-mode",
  "--approve-for-me",
  "-a",
  "--ask-for-approval",
  "-s",
  "--sandbox",
  "--auto",
  "--auto-approve",
  "--yolo",
  "-y",
  "--yes",
  "--yes-always",
  "--always-approve",
  "--unrestricted",
  "--restricted",
  "--accept-edits",
  "--allow",
  "--deny",
  "--allowedTools",
  "--allowed-tools",
  "--disallowedTools",
  "--disallowed-tools",
  "--trust-all-tools",
  "--trust-tools",
  "--permission",
  "--skip-permissions-unsafe",
  "--dangerously-skip-permissions",
  "--allow-dangerously-skip-permissions",
  "--dangerously-bypass-approvals-and-sandbox",
  "--dangerously-allow-all",
  "--full-auto",
  "--plan",
  "--readonly",
  "--ask",
  "--use-spec",
  "--approve",
  "--no-approve",
  "--tools",
  "--no-tools",
]);

/** Flag families matched by prefix: `--allow-all`, `--allow-all-tools`,
 *  `--allow-tool=…`, `--allow-tools`. */
const MODE_FLAG_PREFIXES = ["--allow-all", "--allow-tool"];

/** Flags that mean a mode on some CLIs and something else on others: `--mode`
 *  is a permission mode for two CLIs and a transport for another; `--agent`
 *  picks the approval agent on one CLI and an agent profile elsewhere;
 *  `--force`/`-f` is a bypass on one CLI. */
const MODE_FLAGS_BY_COMMAND: Record<string, readonly string[]> = {
  agy: ["--mode"],
  "cursor-agent": ["--mode", "--force", "-f"],
  agent: ["--mode", "--force", "-f"],
  vibe: ["--agent"],
};

/** Whether the profile's own args already pick a permission mode — then the
 *  launch is left alone: the person decided. `command` (its basename is
 *  enough) resolves the flags whose meaning depends on the CLI. */
export function picksPermissionMode(args: readonly string[], command = ""): boolean {
  const perCommand = MODE_FLAGS_BY_COMMAND[basename(command)] ?? [];
  return args.some((a) => {
    const flag = a.trim().split("=")[0];
    if (MODE_FLAGS.has(flag) || perCommand.includes(flag)) return true;
    return flag.startsWith("--") && MODE_FLAG_PREFIXES.some((p) => flag.startsWith(p));
  });
}

/** Environment variables that pick a permission mode on the CLIs that read
 *  one from the environment. */
const MODE_ENV = new Set([
  "GOOSE_MODE",
  "COPILOT_ALLOW_ALL",
  "DEVIN_PERMISSION_MODE",
  "MIMOCODE_DANGEROUSLY_SKIP_PERMISSIONS",
  "AIDER_YES_ALWAYS",
  "CLINE_COMMAND_PERMISSIONS",
  "QWEN_SANDBOX",
]);

/** Whether the profile's own environment already picks a permission mode.
 *  Takes the profile's `{ key, value }` rows or a plain record. */
export function picksPermissionModeEnv(
  env: readonly { key: string; value: string }[] | Readonly<Record<string, string>> | undefined,
): boolean {
  if (!env) return false;
  const keys = Array.isArray(env)
    ? (env as readonly { key: string }[]).map((e) => e.key)
    : Object.keys(env as Record<string, string>);
  return keys.some((k) => MODE_ENV.has(k.trim()));
}

/** What one launch of a profile adds for `mode`, and what the receipt says.
 *  The mode carried is `mode` when the CLI has a flag for it, else the most
 *  permissive one it has that asks more — never more access than chosen — else
 *  nothing (`unsupported`: launched as configured). Pure. */
export function planLaunchAccess(
  profile: { command: string; args: readonly string[]; env?: readonly { key: string; value: string }[] },
  mode: AccessMode,
): {
  mode?: AccessMode;
  extraArgs?: readonly string[];
  extraEnv?: Readonly<Record<string, string>>;
  outcome: LaunchAccessOutcome;
} {
  if (picksPermissionMode(profile.args, profile.command) || picksPermissionModeEnv(profile.env)) {
    return { outcome: "configured" };
  }
  const table = LAUNCH_ACCESS[basename(profile.command)] ?? {};
  let carried: AccessMode | undefined = table[mode] ? mode : undefined;
  if (!carried && mode !== "plan") {
    carried = [...ACTING].reverse().find((m) => table[m] !== undefined && moreAccessThan(mode, m));
  }
  if (!carried) return { outcome: "unsupported" };
  const addition = table[carried]!;
  const outcome: LaunchAccessOutcome = carried === mode && !addition.editsOnly ? "applied" : "partial";
  const extra = addition.args ? { extraArgs: addition.args } : { extraEnv: addition.env };
  return { mode: carried, ...extra, outcome };
}
