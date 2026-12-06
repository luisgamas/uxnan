/**
 * Keeps the machine from idle-sleeping while the bridge runs a turn.
 *
 * A turn started from the phone or the desktop chat runs on this machine while
 * nobody touches it, so the OS sees an idle computer and may sleep in the
 * middle of the agent's work. While at least one turn runs the bridge holds a
 * sleep inhibitor, and lets go the moment none does. It owns this for every
 * turn it drives. Whether to hold at all is the shared setting
 * `keepAwakeWhileWorking` (`BridgeSettings`, on by default), followed live
 * ({@link KeepAwake.setEnabled}): turned off mid-turn it lets go at once,
 * turned on mid-turn it holds at once. Uxnan Desktop reads the same setting
 * for the agents in its terminals, which the bridge does not see run.
 *
 * The inhibitor is a helper process the bridge starts and kills, per platform:
 *  - **macOS:** `caffeinate -i -w <bridge pid>` — prevents idle sleep and ends
 *    by itself if the bridge dies;
 *  - **Linux:** `systemd-inhibit --what=idle:sleep … tail --pid=<bridge pid>
 *    -f /dev/null` — an inhibitor lock held by a child that also ends with the
 *    bridge; skipped when `systemd-inhibit` is not installed;
 *  - **Windows:** a PowerShell child that sets `SetThreadExecutionState`
 *    (`ES_CONTINUOUS | ES_SYSTEM_REQUIRED`) on its own thread and waits for the
 *    bridge to exit.
 *
 * Only idle sleep: closing a laptop's lid still sleeps it. As a safety cap a
 * hold is released after {@link KEEP_AWAKE_MAX_HOLD_MS} even if a turn still
 * looks active, so a turn stuck "running" can never keep a machine awake for
 * days; the next turn that starts takes a fresh hold.
 */
import { spawn as nodeSpawn } from 'node:child_process';
import type { Logger } from '../logger.js';

/** The longest one hold lasts before it is released anyway. */
export const KEEP_AWAKE_MAX_HOLD_MS = 2 * 60 * 60 * 1000;

/** The helper command that inhibits sleep on [platform] for as long as it runs. */
export function keepAwakeCommand(
  platform: NodeJS.Platform,
  pid: number,
): { command: string; args: string[] } | undefined {
  switch (platform) {
    case 'darwin':
      return { command: 'caffeinate', args: ['-i', '-w', String(pid)] };
    case 'linux':
      return {
        command: 'systemd-inhibit',
        args: [
          '--what=idle:sleep',
          '--who=Uxnan Bridge',
          '--why=An agent turn is running',
          '--mode=block',
          'tail',
          `--pid=${pid}`,
          '-f',
          '/dev/null',
        ],
      };
    case 'win32':
      return {
        command: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          // ES_CONTINUOUS | ES_SYSTEM_REQUIRED, held by this thread until the
          // process ends: killed on release, or when the bridge exits.
          "$s = Add-Type -Name P -Namespace U -PassThru -MemberDefinition '" +
            '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);' +
            "'; [void]$s::SetThreadExecutionState([uint32]2147483649); " +
            `Wait-Process -Id ${pid}`,
        ],
      };
    default:
      return undefined;
  }
}

/** The part of a child process a hold needs. */
export interface KeepAwakeChild {
  kill(): void;
  once(event: 'exit' | 'error', listener: (arg?: unknown) => void): unknown;
}

/** Starts the helper; injected by tests, which never inhibit a real machine. */
export type KeepAwakeSpawner = (command: string, args: string[]) => KeepAwakeChild;

export interface KeepAwakeOptions {
  logger: Logger;
  /** Off: hold nothing (shared setting `keepAwakeWhileWorking`; see {@link KeepAwake.setEnabled}). */
  enabled: boolean;
  platform?: NodeJS.Platform;
  /** The process whose exit ends a hold the bridge could not release. */
  pid?: number;
  spawn?: KeepAwakeSpawner;
  maxHoldMs?: number;
}

const defaultSpawn: KeepAwakeSpawner = (command, args) =>
  nodeSpawn(command, args, { stdio: 'ignore', windowsHide: true });

/** Holds a sleep inhibitor while turns run ({@link update} with their count). */
export class KeepAwake {
  readonly #options: KeepAwakeOptions;
  readonly #command: { command: string; args: string[] } | undefined;
  #child: KeepAwakeChild | undefined;
  #capTimer: NodeJS.Timeout | undefined;
  /** The cap released the current run of activity; wait for it to end. */
  #capped = false;
  #unavailable = false;
  #enabled: boolean;
  #activeTurns = 0;

  constructor(options: KeepAwakeOptions) {
    this.#options = options;
    this.#enabled = options.enabled;
    this.#command = keepAwakeCommand(
      options.platform ?? process.platform,
      options.pid ?? process.pid,
    );
  }

  /** Whether an inhibitor is held right now. */
  get holding(): boolean {
    return this.#child !== undefined;
  }

  /** Whether it may hold at all (the shared setting). */
  get enabled(): boolean {
    return this.#enabled;
  }

  /** The number of turns running changed: hold while it is above zero. */
  update(activeTurns: number): void {
    this.#activeTurns = activeTurns;
    if (activeTurns > 0) this.#hold();
    else {
      this.#capped = false;
      this.#release();
    }
  }

  /**
   * The setting changed: off lets go at once; on holds at once when a turn
   * is running.
   */
  setEnabled(enabled: boolean): void {
    if (enabled === this.#enabled) return;
    this.#enabled = enabled;
    if (!enabled) this.#release();
    else if (this.#activeTurns > 0) this.#hold();
  }

  /** Release whatever is held (the bridge is stopping). */
  stop(): void {
    this.#release();
  }

  #hold(): void {
    if (!this.#enabled || this.#unavailable || this.#capped) return;
    if (this.#child !== undefined || this.#command === undefined) return;
    let child: KeepAwakeChild;
    try {
      child = (this.#options.spawn ?? defaultSpawn)(this.#command.command, this.#command.args);
    } catch (err) {
      this.#giveUp(err);
      return;
    }
    this.#child = child;
    child.once('error', (err) => {
      // The helper is missing (no `systemd-inhibit`): never try again.
      if (this.#child === child) this.#child = undefined;
      this.#giveUp(err);
    });
    child.once('exit', () => {
      if (this.#child === child) {
        this.#child = undefined;
        clearTimeout(this.#capTimer);
      }
    });
    this.#capTimer = setTimeout(() => {
      this.#options.logger.warn('keep-awake: a turn has run for hours; letting the machine sleep');
      this.#capped = true;
      this.#release();
    }, this.#options.maxHoldMs ?? KEEP_AWAKE_MAX_HOLD_MS);
    this.#capTimer.unref?.();
    this.#options.logger.debug('keep-awake: holding while a turn runs');
  }

  #release(): void {
    clearTimeout(this.#capTimer);
    this.#capTimer = undefined;
    const child = this.#child;
    if (child === undefined) return;
    this.#child = undefined;
    try {
      child.kill();
    } catch {
      /* already gone */
    }
    this.#options.logger.debug('keep-awake: released');
  }

  #giveUp(err: unknown): void {
    this.#unavailable = true;
    clearTimeout(this.#capTimer);
    this.#options.logger.info(
      `keep-awake: unavailable on this machine (${err instanceof Error ? err.message : String(err)})`,
    );
  }
}
