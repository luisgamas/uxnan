/**
 * Which agent CLIs are installed, kept true while the bridge runs.
 *
 * Every agent is found with the ONE rule shared with Uxnan Desktop
 * (`@uxnan/shared` → `locateAgent`, table `agent-locations.json`), so the phone,
 * the desktop's chat and the desktop's terminals agree on what is installed.
 *
 * Detection is not a startup-only snapshot any more: an agent installed while
 * the bridge runs is picked up the next time a client asks for the agent list
 * (at most every {@link REFRESH_TTL_MS}), its adapter is created then with the
 * path it was actually found at, and every client hears about it
 * (`stream/agents/updated`). An agent that disappears is reported unavailable.
 * A CLI that *moves or is updated* while the bridge runs — by Uxnan, by its own
 * updater or by hand — gets its adapter rebuilt, so nothing learned from the
 * old version (its models, a server still running it) outlives it, and every
 * client is told, so it asks for the models again.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  agentLocation,
  currentLocateEnvironment,
  expandLocation,
  locateAgent,
  type AgentDiagnosis,
  type AgentId,
  type IAgentAdapter,
  type LocatedAgent,
} from '@uxnan/shared';
import type { AgentManager } from './agent-manager.js';

/** How often an agent list request may re-check the disk. */
export const REFRESH_TTL_MS = 10_000;

export interface InstalledAgentSpec {
  agentId: AgentId;
  displayName: string;
  /** A path the user configured (`agents.<id>.binaryPath`); always wins. */
  configuredPath?: string;
  defaultModel?: string;
  /** Build the adapter for the CLI where it was found. */
  create(located: LocatedAgent): IAgentAdapter;
  /** Run once the CLI is found — at registration, or when it appears later. */
  whenAvailable?(located: LocatedAgent): void;
}

interface Entry {
  spec: InstalledAgentSpec;
  located: LocatedAgent;
  /** Which install the registered adapter was built for ({@link installStamp}). */
  stamp: string;
}

/** Identifies one install of an agent: it changes when the CLI does. */
export type Stamp = (agentId: AgentId, located: LocatedAgent) => string;

export type Locate = (agentId: AgentId, configured?: string) => LocatedAgent;

const defaultLocate: Locate = (agentId, configured) => {
  const location = agentLocation(agentId);
  if (!location) {
    return { binaryPath: configured ?? agentId, prependArgs: [], available: false, checked: [] };
  }
  return locateAgent(location, configured);
};

/** The CLI's own file: the npm entry node runs, or the executable. */
export function installedFile(located: LocatedAgent): string {
  const file = located.prependArgs[0] ?? located.binaryPath;
  try {
    return realpathSync(file);
  } catch {
    return file;
  }
}

/**
 * Which install [located] is, from the disk alone (no CLI is run, so it can be
 * asked often): the file behind its links with its inode, size and time; the
 * version its npm package names (npm restores the same times on every
 * install); and the version file of a CLI whose launcher never changes.
 */
export const installStamp: Stamp = (agentId, located) => {
  const parts = [located.binaryPath, ...located.prependArgs];
  if (!located.available) return parts.join('\0');
  const file = installedFile(located);
  parts.push(file);
  try {
    const stat = statSync(file);
    parts.push(`${stat.ino}:${stat.size}:${stat.mtimeMs}`);
  } catch {
    /* gone since it was located: the next refresh sees that */
  }
  const packageRoot = npmPackageOf(file)?.root;
  if (packageRoot) parts.push(npmVersion(packageRoot) ?? '');
  const versionFile = agentLocation(agentId)?.versionFile;
  const path = versionFile && expandLocation(versionFile, currentLocateEnvironment());
  if (path) {
    try {
      parts.push(readFileSync(path, 'utf-8').trim());
    } catch {
      /* installed another way */
    }
  }
  return parts.join('\0');
};

/** The npm package a file belongs to: its name, folder and `node_modules`. */
export function npmPackageOf(
  file: string,
): { name: string; root: string; modules: string } | undefined {
  const match = /^(.*[\\/]node_modules)[\\/]((?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(file);
  if (!match) return undefined;
  const [, modules, name] = match as unknown as [string, string, string];
  return { name: name.replace('\\', '/'), root: join(modules, name), modules };
}

function npmVersion(packageRoot: string): string | undefined {
  try {
    const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf-8')) as {
      version?: unknown;
    };
    return typeof manifest.version === 'string' ? manifest.version : undefined;
  } catch {
    return undefined;
  }
}

export class AgentInstalls {
  readonly #manager: AgentManager;
  readonly #locate: Locate;
  readonly #stamp: Stamp;
  readonly #now: () => number;
  readonly #entries = new Map<AgentId, Entry>();
  readonly #listeners = new Set<() => void>();
  #checkedAt = 0;

  constructor(
    manager: AgentManager,
    options: { locate?: Locate; stamp?: Stamp; now?: () => number } = {},
  ) {
    this.#manager = manager;
    this.#locate = options.locate ?? defaultLocate;
    this.#stamp = options.stamp ?? installStamp;
    this.#now = options.now ?? (() => Date.now());
  }

  /** Called after a refresh changed what is installed. Returns an unsubscribe. */
  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Find the agent, build its adapter and register it. Returns the adapter. */
  register(spec: InstalledAgentSpec): IAgentAdapter {
    const located = this.#locate(spec.agentId, spec.configuredPath);
    const adapter = spec.create(located);
    this.#manager.register(adapter, {
      displayName: spec.displayName,
      available: located.available,
      ...(spec.defaultModel !== undefined ? { defaultModel: spec.defaultModel } : {}),
    });
    this.#entries.set(spec.agentId, {
      spec,
      located,
      stamp: this.#stamp(spec.agentId, located),
    });
    this.#checkedAt = this.#now();
    if (located.available) spec.whenAvailable?.(located);
    return adapter;
  }

  /**
   * Re-check every agent (at most every {@link REFRESH_TTL_MS} unless
   * [force]). Returns `true` when any install changed — an agent appeared,
   * disappeared, moved or was updated — after telling the {@link onChange}
   * listeners (which announce it to the clients).
   *
   * The adapter is rebuilt whenever the install differs from the one it was
   * built for ({@link installStamp}), so no adapter keeps spawning a path that
   * is gone or answering with an older version's models.
   *
   * Nothing is swapped while the agent has a turn running
   * ({@link AgentManager.hasActiveWork}): the adapter running that turn keeps
   * serving it, and the entry still holds the install that adapter was built
   * for — it is only written once the rebuild happened — so the next refresh
   * sees the same difference again and retries until the turn is done.
   */
  refresh(force = false): boolean {
    const now = this.#now();
    if (!force && now - this.#checkedAt < REFRESH_TTL_MS) return false;
    this.#checkedAt = now;
    let changed = false;
    for (const entry of this.#entries.values()) {
      const { agentId } = entry.spec;
      const located = this.#locate(agentId, entry.spec.configuredPath);
      if (!located.available) {
        // Gone: there is no adapter to build. A running turn keeps its own
        // process, and every client hears that the agent became unavailable.
        if (!entry.located.available) continue;
        this.#manager.setAvailable(agentId, false);
        entry.located = located;
        entry.stamp = this.#stamp(agentId, located);
        changed = true;
        continue;
      }
      const stamp = this.#stamp(agentId, located);
      if (entry.located.available && stamp === entry.stamp) continue;
      // Installed, moved or updated: built for the CLI as it is now — unless a
      // turn is running on the adapter it would replace, in which case nothing
      // is recorded and the next refresh retries.
      if (this.#manager.hasActiveWork(agentId)) continue;
      this.#manager.register(entry.spec.create(located), {
        displayName: entry.spec.displayName,
        available: true,
        ...(entry.spec.defaultModel !== undefined ? { defaultModel: entry.spec.defaultModel } : {}),
      });
      entry.located = located;
      entry.stamp = stamp;
      changed = true;
      entry.spec.whenAvailable?.(located);
    }
    if (changed) {
      for (const listener of this.#listeners) {
        try {
          listener();
        } catch {
          /* a listener's failure is its own */
        }
      }
    }
    return changed;
  }

  /** Where [agentId] was found, if it is registered. */
  located(agentId: AgentId): LocatedAgent | undefined {
    return this.#entries.get(agentId)?.located;
  }

  /** Every installed agent, with where it was found and which install it is. */
  installed(): { agentId: AgentId; located: LocatedAgent; stamp: string }[] {
    return [...this.#entries.values()]
      .filter((entry) => entry.located.available)
      .map(({ spec, located, stamp }) => ({ agentId: spec.agentId, located, stamp }));
  }

  /** Where each agent was looked for and what was found. */
  diagnose(): AgentDiagnosis[] {
    return [...this.#entries.values()].map(({ spec, located }) => ({
      agentId: spec.agentId,
      available: located.available,
      ...(located.available ? { command: [located.binaryPath, ...located.prependArgs] } : {}),
      checked: located.checked,
    }));
  }
}
