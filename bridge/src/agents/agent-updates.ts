/**
 * The agent CLIs' own updates.
 *
 * The bridge drives these CLIs, so it is the one owner of keeping them current
 * (architecture/02a §5.8.17): it knows which version is installed, asks where
 * that CLI publishes its releases, updates it on request and tells every
 * client through the agent list. No client asks a registry or runs an updater.
 *
 *  - **Installed**: `<cli> --version`, read again only when the install changed
 *    on disk ({@link installStamp}), so an agent that updates itself, or that
 *    the user updates by hand, is noticed too.
 *  - **Newest**: from the source the CLI's own updater follows — its release
 *    feed for a native install, npm for an npm one — never a list kept here.
 *  - **Updating** ({@link updatePlan}): the way it was installed. A global npm
 *    install goes through the npm beside it, into the same prefix; a native one
 *    through the CLI's own update command; one a package manager owns
 *    (Homebrew, WinGet) is the person's to run, and the command is shown.
 *
 * An update is done when the CLI reports a newer version, not when the updater
 * exits cleanly. Only the long-running daemon checks and updates
 * (`StartBridgeOptions.checkAgentUpdates`): never a test or a short command.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  agentLocation,
  isNewerVersion,
  JsonRpcErrorCode,
  RpcError,
  type AgentDescriptor,
  type AgentId,
  type AgentUpdate,
  type BridgeUpdateFailure,
  type LocatedAgent,
} from '@uxnan/shared';
import { agentEnv } from '../adapters/spawn.js';
import { fetchLatestPublishedVersion } from '../update-check.js';
import { isPermissionFailure } from '../self-update.js';
import { installedFile, npmPackageOf, type AgentInstalls } from './agent-installs.js';
import type { AgentManager } from './agent-manager.js';

/** How often a running bridge looks for newer agent CLIs. */
export const AGENT_UPDATE_CHECK_MS = 3 * 60 * 60 * 1000;
/** How often a running bridge looks at the disk for a CLI that changed. */
export const AGENT_INSTALL_CHECK_MS = 60 * 1000;

const VERSION_TIMEOUT_MS = 15_000;
const FETCH_TIMEOUT_MS = 8_000;
/** Some updaters download hundreds of MB. */
const UPDATE_TIMEOUT_MS = 15 * 60 * 1000;
/** Lines of an updater's output kept for a failure. */
const TAIL_LINES = 12;

export interface CommandResult {
  ok: boolean;
  output: string;
}

/** Runs a command to its end; never throws. */
export type RunCommand = (
  command: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<CommandResult>;

/** Reads a URL's text; `undefined` when it does not answer. */
export type FetchText = (url: string) => Promise<string | undefined>;

/** How an install is updated: a command the bridge runs, or one a person does. */
export type UpdatePlan =
  | { kind: 'run'; command: string; args: string[] }
  | { kind: 'manual'; command: string };

/** Each CLI's own update command, for an install it manages itself. */
const SELF_UPDATE: Partial<Record<AgentId, readonly string[]>> = {
  'claude-code': ['update'],
  codex: ['update'],
  opencode: ['upgrade'],
  'pi-agent': ['update', '--self'],
  'antigravity-cli': ['update'],
  grok: ['update'],
  zero: ['update', '--apply'],
};

/** The package under the first `npmEntries`: the name a CLI publishes under now. */
function currentPackage(agentId: AgentId): string | undefined {
  const entry = agentLocation(agentId)?.npmEntries?.[0];
  return entry && npmPackageOf(`/node_modules/${entry}`)?.name;
}

/**
 * How the CLI at [located] is updated, from where its own file lives. `undefined`
 * for an agent with no known way. Pure but for [exists].
 */
export function updatePlan(
  agentId: AgentId,
  located: LocatedAgent,
  file: string,
  options: {
    platform?: NodeJS.Platform;
    nodePath?: string;
    exists?: (path: string) => boolean;
  } = {},
): UpdatePlan | undefined {
  const platform = options.platform ?? process.platform;
  const exists = options.exists ?? existsSync;
  const brew = /[\\/](Caskroom|Cellar)[\\/]([^\\/]+)[\\/]/.exec(file);
  if (brew) {
    const cask = brew[1] === 'Caskroom' ? '--cask ' : '';
    return { kind: 'manual', command: `brew upgrade ${cask}${brew[2]}` };
  }
  if (/[\\/]WinGet[\\/]Packages[\\/]Anthropic\.ClaudeCode_/i.test(file)) {
    return { kind: 'manual', command: 'winget upgrade Anthropic.ClaudeCode' };
  }
  const own = SELF_UPDATE[agentId];
  const pkg = npmPackageOf(file);
  // pi's managed install keeps its packages in its own folder and updates them.
  const managed = file.includes(join('.pi', 'agent', 'install'));
  if (pkg && !managed) {
    const current = currentPackage(agentId);
    if (current !== undefined && current !== pkg.name) {
      // Renamed on npm: both packages own the command, so npm refuses the new
      // one until the old is gone. Removing a working CLI is the person's call.
      return {
        kind: 'manual',
        command: `npm uninstall -g ${pkg.name} && npm install -g ${current}`,
      };
    }
    const npmCli = join(pkg.modules, 'npm', 'bin', 'npm-cli.js');
    if (exists(npmCli)) {
      const prefix = platform === 'win32' ? dirname(pkg.modules) : dirname(dirname(pkg.modules));
      return {
        kind: 'run',
        command: options.nodePath ?? process.execPath,
        args: [
          npmCli,
          'install',
          '-g',
          '--prefix',
          prefix,
          '--no-audit',
          '--no-fund',
          `${pkg.name}@latest`,
        ],
      };
    }
  }
  if (!own) return undefined;
  return { kind: 'run', command: located.binaryPath, args: [...located.prependArgs, ...own] };
}

/** The first version number a CLI's `--version` prints. */
export function parseCliVersion(output: string): string | undefined {
  return /\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/.exec(output)?.[0];
}

const defaultRun: RunCommand = (command, args, timeoutMs) =>
  new Promise((resolve) => {
    const child = execFile(
      command,
      [...args],
      {
        cwd: homedir(),
        env: agentEnv({ NO_COLOR: '1' }),
        timeout: timeoutMs,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) =>
        resolve({
          ok: error === null,
          output: [stdout, stderr, error && !stdout && !stderr ? error.message : '']
            .filter((part) => part.length > 0)
            .join('\n'),
        }),
    );
    // Nobody can answer a prompt here: one reads the end of its input at once.
    child.stdin?.end();
  });

const defaultFetchText: FetchText = async (url) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    return response.ok ? await response.text() : undefined;
  } catch {
    return undefined;
  }
};

/** The release channel Claude Code's own updater follows (its settings). */
async function claudeChannel(): Promise<'latest' | 'stable'> {
  try {
    const settings = JSON.parse(
      await readFile(join(homedir(), '.claude', 'settings.json'), 'utf-8'),
    ) as { autoUpdatesChannel?: unknown };
    return settings.autoUpdatesChannel === 'stable' ? 'stable' : 'latest';
  } catch {
    return 'latest';
  }
}

function jsonField(text: string | undefined, field: string): string | undefined {
  try {
    const value = (JSON.parse(text ?? '') as Record<string, unknown>)[field];
    return typeof value === 'string' ? parseCliVersion(value) : undefined;
  } catch {
    return undefined;
  }
}

/** The manifest naming this machine's Antigravity build (its updater's own). */
function antigravityManifest(): string | undefined {
  const os = { darwin: 'darwin', linux: 'linux', win32: 'windows' }[process.platform as string];
  const cpu = { x64: 'amd64', arm64: 'arm64' }[process.arch as string];
  if (!os || !cpu) return undefined;
  return `https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/${os}_${cpu}.json`;
}

export interface AgentUpdatesOptions {
  installs: AgentInstalls;
  manager: AgentManager;
  /** Told after any agent's update state changed; the bridge broadcasts it. */
  onChange: () => void;
  run?: RunCommand;
  fetchText?: FetchText;
  /** The newest version of an npm package (its `latest` tag). */
  npmLatest?: (pkg: string) => Promise<string | undefined>;
  plan?: typeof updatePlan;
}

interface Known {
  /** The install {@link AgentUpdate.installedVersion} was read from. */
  stamp: string;
  update: AgentUpdate;
}

/** The one owner of the agents' update state. */
export class AgentUpdates {
  readonly #o: AgentUpdatesOptions;
  readonly #run: RunCommand;
  readonly #fetchText: FetchText;
  readonly #npmLatest: (pkg: string) => Promise<string | undefined>;
  readonly #plan: typeof updatePlan;
  readonly #known = new Map<AgentId, Known>();
  readonly #running = new Map<AgentId, Promise<void>>();
  #checking: Promise<void> | undefined;

  constructor(options: AgentUpdatesOptions) {
    this.#o = options;
    this.#run = options.run ?? defaultRun;
    this.#fetchText = options.fetchText ?? defaultFetchText;
    this.#npmLatest = options.npmLatest ?? ((pkg) => fetchLatestPublishedVersion(pkg));
    this.#plan = options.plan ?? updatePlan;
  }

  /** How many CLIs are being updated right now. */
  get running(): number {
    return this.#running.size;
  }

  /**
   * Look at every installed agent: its version if the install changed, and the
   * newest one published. One look at a time; a caller meanwhile shares it.
   */
  check(): Promise<void> {
    this.#checking ??= (async () => {
      this.#o.installs.refresh(true);
      const before = this.#fingerprint();
      await Promise.all(
        this.#o.installs.installed().map(async ({ agentId, located, stamp }) => {
          if (this.#running.has(agentId)) return;
          const installed = await this.#installedVersion(agentId, located, stamp);
          if (installed === undefined) return;
          const latest = await this.#latestVersion(agentId, located, installed);
          if (this.#running.has(agentId)) return;
          this.#record(agentId, located, stamp, installed, latest);
        }),
      );
      if (this.#fingerprint() !== before) this.#o.onChange();
    })().finally(() => {
      this.#checking = undefined;
    });
    return this.#checking;
  }

  /** Read again the version of every CLI whose install changed on disk. */
  async rescan(): Promise<void> {
    const before = this.#fingerprint();
    await Promise.all(
      this.#o.installs.installed().map(async ({ agentId, located, stamp }) => {
        const known = this.#known.get(agentId);
        if (this.#running.has(agentId) || known?.stamp === stamp) return;
        const installed = await this.#installedVersion(agentId, located, stamp);
        if (installed === undefined || this.#running.has(agentId)) return;
        this.#record(agentId, located, stamp, installed, known?.update.latestVersion);
      }),
    );
    if (this.#fingerprint() !== before) this.#o.onChange();
  }

  /**
   * `agent/update`: update [agentId]'s CLI. Answers as soon as it started; the
   * outcome is told through {@link AgentUpdatesOptions.onChange}.
   */
  apply(agentId: AgentId): AgentUpdate {
    const install = this.#o.installs.installed().find((i) => i.agentId === agentId);
    const known = this.#known.get(agentId);
    if (!install || !known) {
      throw new RpcError(
        JsonRpcErrorCode.AgentNotRunning,
        `The installed version of '${agentId}' is not known.`,
        { reason: 'unsupported' },
      );
    }
    // Nothing newer: another client was faster, or it updated itself.
    if (this.#running.has(agentId) || !known.update.available) return known.update;
    const plan = this.#plan(agentId, install.located, installedFile(install.located));
    if (plan?.kind !== 'run') {
      throw new RpcError(
        JsonRpcErrorCode.BridgeError,
        'This agent was installed by a package manager, which has to update it.',
        { reason: 'unsupported', ...(plan ? { command: plan.command } : {}) },
      );
    }
    if (this.#o.manager.hasActiveWork(agentId)) {
      throw new RpcError(
        JsonRpcErrorCode.AgentBusy,
        'This agent is working; update it once its turn ends.',
        { reason: 'busy' },
      );
    }
    const { failure: _previous, ...rest } = known.update;
    const update: AgentUpdate = { ...rest, phase: 'updating' };
    this.#set(agentId, { stamp: known.stamp, update });
    this.#running.set(
      agentId,
      this.#update(agentId, plan, update.installedVersion).finally(() => {
        this.#running.delete(agentId);
        this.#o.onChange();
      }),
    );
    this.#o.onChange();
    return update;
  }

  /** Resolves when no update is running (tests). */
  async settled(): Promise<void> {
    await Promise.all(this.#running.values());
  }

  async #update(
    agentId: AgentId,
    plan: Extract<UpdatePlan, { kind: 'run' }>,
    from: string,
  ): Promise<void> {
    const result = await this.#run(plan.command, plan.args, UPDATE_TIMEOUT_MS);
    // Rebuilds the adapter for the new install, so its models are the new ones.
    this.#o.installs.refresh(true);
    const install = this.#o.installs.installed().find((i) => i.agentId === agentId);
    const installed =
      install && parseCliVersion((await this.#runCli(install.located, ['--version'])).output);
    const latest = this.#known.get(agentId)?.update.latestVersion;
    if (install && installed !== undefined) {
      // Told by the version it now reports: an updater can exit cleanly having
      // done nothing, or complain after it did its job.
      const done = isNewerVersion(installed, from) || (result.ok && installed === latest);
      this.#record(
        agentId,
        install.located,
        install.stamp,
        installed,
        latest,
        done ? undefined : failureOf(result, plan),
      );
      return;
    }
    const known = this.#known.get(agentId);
    if (!known) return;
    this.#set(agentId, {
      ...known,
      update: { ...known.update, phase: 'failed', failure: failureOf(result, plan) },
    });
  }

  #record(
    agentId: AgentId,
    located: LocatedAgent,
    stamp: string,
    installedVersion: string,
    latestVersion: string | undefined,
    failure?: BridgeUpdateFailure,
  ): void {
    const plan = this.#plan(agentId, located, installedFile(located));
    const previous = this.#known.get(agentId)?.update;
    // A failure stands until the CLI is another version, or is tried again.
    const kept =
      failure ??
      (previous?.phase === 'failed' && previous.installedVersion === installedVersion
        ? previous.failure
        : undefined);
    this.#set(agentId, {
      stamp,
      update: {
        installedVersion,
        ...(latestVersion !== undefined ? { latestVersion } : {}),
        available: isNewerVersion(latestVersion, installedVersion),
        canApply: plan?.kind === 'run',
        ...(plan?.kind === 'manual' ? { command: plan.command } : {}),
        phase: kept ? 'failed' : 'idle',
        ...(kept ? { failure: kept } : {}),
      },
    });
  }

  #set(agentId: AgentId, known: Known): void {
    this.#known.set(agentId, known);
    this.#o.manager.setUpdate(agentId, known.update);
  }

  #fingerprint(): string {
    return JSON.stringify([...this.#known].map(([id, { update }]) => [id, update]).sort());
  }

  #runCli(located: LocatedAgent, args: string[]): Promise<CommandResult> {
    return this.#run(located.binaryPath, [...located.prependArgs, ...args], VERSION_TIMEOUT_MS);
  }

  async #installedVersion(
    agentId: AgentId,
    located: LocatedAgent,
    stamp: string,
  ): Promise<string | undefined> {
    const known = this.#known.get(agentId);
    if (known?.stamp === stamp) return known.update.installedVersion;
    return parseCliVersion((await this.#runCli(located, ['--version'])).output);
  }

  /** The newest version published for this install; the last known one when
   *  its source does not answer. */
  async #latestVersion(
    agentId: AgentId,
    located: LocatedAgent,
    installed: string,
  ): Promise<string | undefined> {
    const found = await this.#askLatest(agentId, located, installed).catch(() => undefined);
    return found ?? this.#known.get(agentId)?.update.latestVersion;
  }

  async #askLatest(
    agentId: AgentId,
    located: LocatedAgent,
    installed: string,
  ): Promise<string | undefined> {
    switch (agentId) {
      case 'claude-code': {
        const channel = await claudeChannel();
        const text = await this.#fetchText(
          `https://downloads.claude.ai/claude-code-releases/${channel}`,
        );
        return parseCliVersion(text ?? '');
      }
      case 'opencode':
        // Each major is its own package, and neither updates to the other.
        return this.#npmLatest(/^[01]\./.test(installed) ? 'opencode-ai' : '@opencode/cli');
      case 'antigravity-cli': {
        const url = antigravityManifest();
        return url ? jsonField(await this.#fetchText(url), 'version') : undefined;
      }
      case 'grok':
        return jsonField(
          (await this.#runCli(located, ['update', '--check', '--json'])).output,
          'latestVersion',
        );
      default: {
        const pkg = currentPackage(agentId);
        return pkg ? this.#npmLatest(pkg) : undefined;
      }
    }
  }
}

function failureOf(
  result: CommandResult,
  plan: Extract<UpdatePlan, { kind: 'run' }>,
): BridgeUpdateFailure {
  const lines = result.output
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
    .split(/\r?\n|\r/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const tail = lines.slice(-TAIL_LINES).join('\n');
  const command = [plan.command, ...plan.args]
    .map((part) => (/[\s"']/.test(part) ? JSON.stringify(part) : part))
    .join(' ');
  if (isPermissionFailure(lines)) {
    return { reason: 'permission', message: 'Its folder could not be written.', command };
  }
  return {
    reason: 'install',
    message: tail || 'The updater finished, but the version did not change.',
    command,
  };
}

/** One agent's version as `uxnan-bridge agents` prints it. */
export function agentVersionLine({ agentId, update }: AgentDescriptor): string {
  const id = agentId.padEnd(16);
  if (!update) return `${id} unknown version`;
  if (!update.available) return `${id} ${update.installedVersion}`;
  const how = update.canApply ? `uxnan-bridge agents update ${agentId}` : (update.command ?? '');
  return `${id} ${update.installedVersion} -> ${update.latestVersion ?? ''}  (${how})`;
}
