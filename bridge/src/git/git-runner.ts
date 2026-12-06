/**
 * Runs git locally via `child_process.execFile` (no shell → no command
 * injection). Arguments are passed as an array; user-provided values are
 * validated by the handlers (see `requireSafe`).
 *
 * Source: architecture/02a-system-architecture.md §5.8.6.
 */
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';

const DEFAULT_TIMEOUT_MS = 30_000;
/**
 * How long a command that talks to a remote (push, pull, fetch, `gh`) may run.
 * Longer than a local command — a large push is legitimately slow — but still
 * bounded, so a remote that stops answering can never hold a request forever.
 */
export const GIT_NETWORK_TIMEOUT_MS = 180_000;
const MAX_BUFFER = 16 * 1024 * 1024;

/** git subcommands that reach a remote. */
const NETWORK_COMMANDS = new Set(['push', 'pull', 'fetch', 'clone', 'ls-remote']);

/** git subcommands that only read the repository. */
const READ_ONLY_COMMANDS = new Set([
  'status',
  'diff',
  'show',
  'log',
  'rev-parse',
  'rev-list',
  'symbolic-ref',
  'check-ignore',
  'ls-files',
  'ls-tree',
  'cat-file',
  'for-each-ref',
  'merge-base',
  'describe',
  'blame',
]);

/** The subcommand of a git argument list, past any leading global options. */
function subcommandOf(args: readonly string[]): { name: string; rest: readonly string[] } {
  let i = 0;
  while (i < args.length && args[i]!.startsWith('-')) {
    // `-C <dir>` and `-c <key=value>` take a value; every other global flag does not.
    i += args[i] === '-C' || args[i] === '-c' ? 2 : 1;
  }
  return { name: args[i] ?? '', rest: args.slice(i + 1) };
}

/**
 * Whether a git command only reads. Such a command runs with
 * `GIT_OPTIONAL_LOCKS=0`, so the bridge's background reads (a status refresh,
 * a diff for the phone) never take `index.lock` behind the user's back and make
 * their own `git commit` in a terminal fail with "another git process seems to
 * be running".
 */
export function isReadOnlyGitCommand(args: readonly string[]): boolean {
  const { name, rest } = subcommandOf(args);
  if (READ_ONLY_COMMANDS.has(name)) return true;
  const positional = rest.filter((arg) => !arg.startsWith('-'));
  switch (name) {
    case 'branch':
      // Listing (`--format`, `-r`, `--show-current`) names no branch to create.
      return positional.length === 0 && !rest.some((arg) => /^-[dDmMcC]$/.test(arg));
    case 'worktree':
    case 'stash':
      return rest[0] === 'list';
    default:
      return false;
  }
}

/** Whether a git command reaches a remote (and so gets the network timeout). */
export function isNetworkGitCommand(args: readonly string[]): boolean {
  return NETWORK_COMMANDS.has(subcommandOf(args).name);
}

/**
 * The environment every bridge git command runs with. Nothing the bridge runs
 * is interactive: `GIT_TERMINAL_PROMPT=0` makes a remote that wants a password
 * fail at once instead of waiting on a prompt nobody can answer, and read-only
 * commands skip optional locks (see {@link isReadOnlyGitCommand}).
 */
export function gitEnvFor(
  args: readonly string[],
  base: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  return {
    ...base,
    GIT_TERMINAL_PROMPT: '0',
    ...(isReadOnlyGitCommand(args) ? { GIT_OPTIONAL_LOCKS: '0' } : {}),
  };
}

export class GitCommandError extends Error {
  readonly stderr: string;
  readonly code: number | null;

  constructor(message: string, stderr: string, code: number | null) {
    super(message);
    this.name = 'GitCommandError';
    this.stderr = stderr;
    this.code = code;
  }
}

export interface RunGitResult {
  stdout: string;
  stderr: string;
}

export function runGit(
  cwd: string,
  args: string[],
  options: { timeoutMs?: number; env?: NodeJS.ProcessEnv; input?: string } = {},
): Promise<RunGitResult> {
  return runFile('git', cwd, args, {
    ...options,
    env: gitEnvFor(args, options.env),
    timeoutMs:
      options.timeoutMs ??
      (isNetworkGitCommand(args) ? GIT_NETWORK_TIMEOUT_MS : DEFAULT_TIMEOUT_MS),
  });
}

/**
 * Runs the GitHub CLI (`gh`) the same safe way as git (no shell). Used for PR
 * creation; surfaces a {@link GitCommandError} when `gh` is missing or fails
 * (e.g. not authenticated), so the caller can show an actionable message.
 * Never interactive (`GH_PROMPT_DISABLED`), and bounded by the network timeout.
 */
export function runGh(
  cwd: string,
  args: string[],
  options: { timeoutMs?: number; env?: NodeJS.ProcessEnv } = {},
): Promise<RunGitResult> {
  return runFile('gh', cwd, args, {
    ...options,
    env: { ...(options.env ?? process.env), GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
    timeoutMs: options.timeoutMs ?? GIT_NETWORK_TIMEOUT_MS,
  });
}

function runFile(
  file: string,
  cwd: string,
  args: string[],
  options: { timeoutMs?: number; env?: NodeJS.ProcessEnv; input?: string } = {},
): Promise<RunGitResult> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      {
        cwd,
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        maxBuffer: MAX_BUFFER,
        windowsHide: true,
        ...(options.env ? { env: options.env } : {}),
      },
      (error, stdout, stderr) => {
        if (error) {
          const rawCode = (error as NodeJS.ErrnoException).code;
          const code = typeof rawCode === 'number' ? rawCode : null;
          const detail = sanitizePaths(stderr || stdout || error.message, cwd);
          reject(new GitCommandError(`${file} ${args[0] ?? ''} failed`, detail, code));
          return;
        }
        resolve({ stdout, stderr });
      },
    );
    // Feed `input` over stdin (e.g. `git check-ignore --stdin`). Guard the write
    // so a closed pipe (process already exited) can't crash the daemon.
    if (options.input !== undefined && child.stdin) {
      child.stdin.on('error', () => {});
      child.stdin.end(options.input);
    }
  });
}

/** Strip the project cwd and the user's home directory from text sent to the phone. */
export function sanitizePaths(text: string, cwd: string): string {
  let out = text;
  if (cwd) out = out.split(cwd).join('.');
  const home = homedir();
  if (home) out = out.split(home).join('~');
  return out.trim();
}
