#!/usr/bin/env node
/**
 * uxnan-bridge CLI.
 *
 * Commands (architecture/02a-system-architecture.md §5.8.5):
 *   start            start the daemon
 *   stop             stop the daemon
 *   status           print current status
 *   qr               print the pairing QR in the terminal
 *   install-service  configure autostart on this platform
 *
 * `start` boots the daemon with the live LAN (and optional relay) transport and
 * prints the pairing QR + manual code; `status` asks the running daemon for its
 * own status and `code` for its pairing code; `stop`, `qr` and
 * `install-service`/`uninstall-service` manage the running daemon;
 * `service-status`/`service-start` let Uxnan Desktop run it as the user's
 * service; `config` reads and changes the settings shared with every client;
 * `update` asks the running bridge to update itself and `self-update` is the
 * helper it hands that over to (`self-update.ts`).
 */
import { basename, dirname, resolve as resolvePath } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import {
  ACCESS_MODES,
  DEFAULT_ACCESS_MODE,
  DEFAULT_SHARE_LIFETIME_DAYS,
  agentLocation,
  encodePairingQr,
  isAccessMode,
  isShareLifetimeDays,
  locateAgent,
  type AccessMode,
  type AgentListResult,
  type AgentUpdate,
  type BridgeSettings,
  type BridgeUpdate,
  type RelayStatus,
  type ShareLifetimeDays,
  type ShareRecord,
} from '@uxnan/shared';
import { agentVersionLine } from './agents/agent-updates.js';
import { startBridge } from './bridge.js';
import { parseSecretKey, SealedSecretsError } from './sealed-file-secret-store.js';
import { renderPairingQr } from './qr.js';
import { BRIDGE_VERSION } from './version.js';
import { ensureUpdateStatus, updateNoticeMessage } from './update-check.js';
import { manualUpdateCommand, runSelfUpdateHelper } from './self-update.js';
import { DaemonState, DAEMON_FILES } from './daemon-state.js';
import { LockFile, isProcessAlive } from './lock-file.js';
import {
  currentServiceEnv,
  installService,
  isServiceInstalled,
  isServicePlatformSupported,
  serviceProgram,
  startService,
  uninstallService,
} from './service-installer.js';
import { installKind } from './install-kind.js';
import { BRIDGE_HOST_ENV } from './presence/host-info.js';
import { callRunningBridge, runningBridgePairing } from './local-control-client.js';
import { bridgeStatusReport } from './status-report.js';
import { pairingCodeForCli } from './pairing/cli-pairing-code.js';
import { enrichProcessPath } from './login-path.js';
import { runMcpProxy } from './adapters/mcp-proxy.js';
import { removeGlobalEntry } from './agents/global-mcp-entry.js';
import {
  configuredAccessMode,
  configuredHome,
  configuredName,
  configuredShareLifetime,
  validateHome,
  validateName,
} from './settings/bridge-settings.js';

const USAGE = `uxnan-bridge v${BRIDGE_VERSION}

Usage: uxnan-bridge <command>

Commands:
  start              Start the bridge daemon (LAN/relay transport + pairing)
  status             Print the running bridge's status (JSON; starts nothing)
  qr                 Print the pairing QR code in the terminal
  code               Print the running bridge's manual-pairing code
  stop               Stop the running daemon
  install-service    Run the bridge as your user's service (starts at logon, now too)
  uninstall-service  Remove the service
  service-status     Print whether the service is installed and running (JSON)
  service-start      Start the installed service now
  mcp-proxy          (internal) Uxnan Desktop's tools for Antigravity
  self-update        (internal) Install a new version once the running bridge stops
  config get [key]           Print the shared settings (or one of them)
  config set home <folder>   Set the start folder new projects are explored from
  config set name <name>     Set what every client calls this PC
  config set agentSharing on|off
                             Let agents publish shared links, or stop them
  config set keepAwakeWhileWorking on|off
                             Keep this PC awake while agents work, or let it sleep
  config set shareLifetimeDays 1|7|30|never
                             How long a new shared link lives unless its publisher says
  config set accessMode requestApproval|approveForMe|fullAccess|plan
                             The access mode new agent work starts in, on every surface
  relay status               Print the relay's state (JSON)
  relay setup --account <id> [--remember]
                             Deploy your own relay to your Cloudflare account
                             (asks for an API token; never pass it as an argument)
  relay use <wss-url>        Use a relay you deployed yourself
  relay enable | disable     Serve phones on other networks through the relay, or stop
  relay update [--remember]  Deploy the relay version this bridge ships
  relay rotate               Give this PC a new address on the relay
  relay remove [--delete-worker]
                             Stop using the relay (optionally take it off Cloudflare)
  share list                 Print the shared links and whether this PC can publish (JSON)
  share create --view <id> | --file <path> [--title <title>] [--expires <days>|never]
                             Publish an end-to-end encrypted link and print it
  share update <shareId> [--title <title>] [--expires <days>|never]
                             Republish the source's current content under the same link
  share revoke <shareId>     Take a shared link down
  update             Ask the running bridge to update itself to the published version
  agents             Print the agent CLIs' versions and the updates available
  agents update <id> Ask the running bridge to update one agent's CLI
  version            Print the installed version (no daemon is started)
  help               Show this help
`;

/**
 * Best-effort "a newer bridge is available" notice, printed to stderr (so it
 * never corrupts the stdout of commands like `qr`/`code`). TTL-gated via the
 * on-disk cache, bounded by a short fetch timeout, and silent when up to date,
 * offline, or the latest version is unknown.
 */
async function printUpdateNotice(options: { force?: boolean } = {}): Promise<void> {
  // A bridge that came with Uxnan Desktop is updated by the app, never by npm.
  if (installKind(bridgeCliPath(), { platform: process.platform }) === 'bundled') return;
  try {
    // `start` always re-checks: it is the one command a user runs deliberately,
    // and the 24h cache meant a release published inside that window went
    // unannounced for up to a day (reported after 0.0.9 shipped). Short-lived
    // commands keep the cache so they stay fast.
    const status = await ensureUpdateStatus(new DaemonState(), options.force ? { ttlMs: 0 } : {});
    const message = updateNoticeMessage(status);
    if (message) process.stderr.write(`\n${message}\n`);
  } catch {
    // Never let the update check affect the command's outcome.
  }
}

async function cmdQr(): Promise<void> {
  // A running bridge (the service, or one started by hand) prints ITS payload
  // and opens ITS pairing window. Only with none running does this process
  // stand one up to print a payload of its own.
  const live = await runningBridgePairing(new DaemonState());
  const bridge = live ? undefined : await startBridge({ useKeychain: true });
  const payload = live ?? bridge!.generatePairingQr();
  const qr = await renderPairingQr(payload);
  process.stdout.write(`${qr}\n`);
  process.stdout.write('Scan with the Uxnan mobile app.\n');
  if (bridge) {
    process.stdout.write(
      `Or enter this pairing code on the phone: ${bridge.currentPairingCode()}\n`,
    );
  } else {
    process.stdout.write("Or enter the code 'uxnan-bridge code' prints.\n");
  }
  process.stdout.write(`Expires at: ${new Date(payload.expiresAt).toISOString()}\n`);
  process.stdout.write(`Payload: ${encodePairingQr(payload)}\n`);
  await bridge?.stop();
  await printUpdateNotice();
}

/**
 * `uxnan-bridge code`: the manual-pairing code of the RUNNING bridge, asked
 * over its local channel — which also opens that bridge's pairing window.
 * With none answering it comes from the code store every bridge shares, and
 * nothing else is started (`pairing/cli-pairing-code.ts`).
 */
async function cmdCode(): Promise<void> {
  const { code, source } = await pairingCodeForCli(new DaemonState());
  process.stdout.write(`${code}\n`);
  if (source === 'stored') {
    process.stderr.write(
      "No bridge answered on its local channel. A bridge accepts this code when a phone enters it; start one with 'uxnan-bridge start' if none runs.\n",
    );
  }
  await printUpdateNotice();
}

/**
 * `uxnan-bridge status`: the RUNNING bridge's own `bridge/status`, asked over
 * its local channel (`status-report.ts`) — never a second bridge stood up to
 * describe itself. With none running it says so and starts nothing.
 */
async function cmdStatus(): Promise<void> {
  const report = await bridgeStatusReport(new DaemonState(), {
    installedVersion: BRIDGE_VERSION,
  });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

/** The first line of standard input, within [timeoutMs]. */
function readStdinLine(timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffered = '';
    const done = (fn: () => void): void => {
      clearTimeout(timer);
      process.stdin.removeListener('data', onData);
      process.stdin.removeListener('end', onEnd);
      process.stdin.pause();
      fn();
    };
    const onData = (chunk: Buffer | string): void => {
      buffered += chunk.toString();
      const newline = buffered.indexOf('\n');
      if (newline !== -1) done(() => resolve(buffered.slice(0, newline)));
    };
    const onEnd = (): void => done(() => resolve(buffered));
    const timer = setTimeout(
      () => done(() => reject(new Error('nothing arrived on standard input'))),
      timeoutMs,
    );
    process.stdin.on('data', onData);
    process.stdin.once('end', onEnd);
    process.stdin.resume();
  });
}

async function cmdStart(): Promise<void> {
  const state = new DaemonState();
  await state.ensureDir();
  const lock = new LockFile(state.pathFor(DAEMON_FILES.lock));
  const asService = process.argv.includes('--service');
  if (asService) process.env[BRIDGE_HOST_ENV] = 'service';
  if (!(await lock.acquire())) {
    const held = await lock.read();
    process.stderr.write(
      `uxnan-bridge is already running${held ? ` (pid ${held.pid})` : ''}. Run 'uxnan-bridge stop' first.\n`,
    );
    // The service manager restarts a service that fails; a bridge already
    // running (started by hand) is not a failure, and restarting against it
    // would only loop. Exit cleanly and let that one serve.
    process.exitCode = asService ? 0 : 1;
    return;
  }

  // A service or a GUI launch gets a minimal PATH: take the user's own first,
  // so installed agents (and `node` for their launchers) are found.
  await enrichProcessPath().catch(() => undefined);
  // On a remote host the engine that runs the bridge hands it the key its
  // secrets are sealed with (Uxnan Desktop keeps it), on standard input.
  let secretKey: Buffer | undefined;
  if (process.argv.includes('--secret-key-stdin')) {
    try {
      secretKey = parseSecretKey(await readStdinLine(10_000));
    } catch (err) {
      process.stderr.write(`No usable secret key on standard input: ${errText(err)}\n`);
      await lock.release();
      process.exitCode = 1;
      return;
    }
  }
  let bridge: Awaited<ReturnType<typeof startBridge>>;
  try {
    bridge = await startBridge({
      useKeychain: true,
      ...(secretKey ? { secretKey } : {}),
      manageGlobalEntries: true,
      recordChildProcesses: true,
      keepAwake: true,
      checkAgentUpdates: true,
    });
  } catch (err) {
    if (err instanceof SealedSecretsError) {
      // Never a fresh identity in its place: that would unpair every phone.
      process.stderr.write(`The bridge's secrets did not open: ${err.message}\n`);
      await lock.release();
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  // Always: with the LAN off it listens on 127.0.0.1 only, for pairing from
  // this machine, and is published nowhere.
  try {
    const { port } = await bridge.startLan();
    process.stdout.write(
      bridge.context.config.lanEnabled
        ? `LAN server listening on port ${port}.\n`
        : `Local endpoint on 127.0.0.1:${port} (the LAN is off).\n`,
    );
  } catch (err) {
    process.stderr.write(`Failed to start the bridge's HTTP endpoint: ${errText(err)}\n`);
  }

  if (bridge.context.config.localControlEnabled) {
    try {
      const { port } = await bridge.startLocalControl();
      process.stdout.write(`Local control channel for Uxnan Desktop on 127.0.0.1:${port}.\n`);
    } catch (err) {
      process.stderr.write(`Failed to start the local control channel: ${errText(err)}\n`);
    }
  }

  // A service's output lands in a log file, and a pairing QR or code is a
  // credential while its window is open: the service prints neither, and
  // pairing goes through `uxnan-bridge qr` or Uxnan Desktop, which ask it.
  const payload = asService ? bridge.pairingInfo() : bridge.generatePairingQr();
  if (asService) {
    process.stdout.write(
      "Running as your user's service. Pair a phone with 'uxnan-bridge qr' or from Uxnan Desktop.\n",
    );
  } else {
    const qr = await renderPairingQr(payload);
    process.stdout.write(`${qr}\nScan with the Uxnan mobile app.\n`);
    // Manual-code pairing: this RUNNING daemon serves `GET /pair/resolve`, so
    // its own in-memory code is the one the phone must enter.
    process.stdout.write(
      `Or enter this pairing code on the phone: ${bridge.currentPairingCode()}\n`,
    );
  }
  if (payload.hosts && payload.hosts.length > 0) {
    process.stdout.write(`Direct addresses (LAN/Tailscale): ${payload.hosts.join(', ')}\n`);
  }
  await bridge.startRelay();
  const relay = bridge.context.relay().status();
  process.stdout.write(
    relay.endpoint?.enabled
      ? `Relay: ${relay.endpoint.url} (phones on other networks connect through it).\n`
      : "No relay: phones connect on the LAN or Tailscale. Set one up with 'uxnan-bridge relay setup'.\n",
  );

  await printUpdateNotice({ force: true });
  if (!asService) process.stdout.write('Press Ctrl+C to stop.\n');
  await new Promise<void>((resolve) => {
    const shutdown = (): void => {
      void Promise.allSettled([bridge.stop(), lock.release()]).then(() => resolve());
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  });
}

async function cmdStop(): Promise<void> {
  const state = new DaemonState();
  const lock = new LockFile(state.pathFor(DAEMON_FILES.lock));
  const held = await lock.read();
  if (!held || !isProcessAlive(held.pid)) {
    process.stdout.write('uxnan-bridge is not running.\n');
    await lock.release(held?.pid);
    return;
  }
  try {
    process.kill(held.pid, 'SIGTERM');
    process.stdout.write(`Sent stop signal to uxnan-bridge (pid ${held.pid}).\n`);
  } catch (err) {
    process.stderr.write(`Failed to stop pid ${held.pid}: ${errText(err)}\n`);
    process.exitCode = 1;
  }
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function bridgeCliPath(): string {
  return fileURLToPath(import.meta.url);
}

async function cmdInstallService(): Promise<void> {
  if (!isServicePlatformSupported(process.platform)) {
    process.stderr.write(`Autostart is not supported on '${process.platform}'.\n`);
    process.exitCode = 1;
    return;
  }
  const plan = await installService(currentServiceEnv(bridgeCliPath()));
  process.stdout.write(`${plan.note}\n`);
}

async function cmdUninstallService(): Promise<void> {
  if (!isServicePlatformSupported(process.platform)) {
    process.stderr.write(`Autostart is not supported on '${process.platform}'.\n`);
    process.exitCode = 1;
    return;
  }
  const plan = await uninstallService(currentServiceEnv(bridgeCliPath()));
  process.stdout.write(`${plan.uninstallNote}\n`);
  // The `uxnan-browser` entry the service kept in Antigravity's config goes
  // with it.
  await enrichProcessPath().catch(() => undefined);
  for (const agent of ['antigravity-cli'] as const) {
    const location = agentLocation(agent);
    const located = location ? locateAgent(location) : undefined;
    if (located?.available && (await removeGlobalEntry(agent, located))) {
      process.stdout.write(`Removed the uxnan-browser entry from ${agent}.\n`);
    }
  }
}

async function cmdServiceStatus(): Promise<void> {
  const supported = isServicePlatformSupported(process.platform);
  const installed = supported
    ? await isServiceInstalled(currentServiceEnv(bridgeCliPath()))
    : false;
  const program =
    supported && installed
      ? await serviceProgram(currentServiceEnv(bridgeCliPath())).catch(() => undefined)
      : undefined;
  const held = await new LockFile(new DaemonState().pathFor(DAEMON_FILES.lock)).read();
  const running = held !== null && held !== undefined && isProcessAlive(held.pid);
  process.stdout.write(
    `${JSON.stringify({
      supported,
      installed,
      running,
      ...(running ? { pid: held.pid } : {}),
      ...(program ? { program } : {}),
    })}\n`,
  );
}

/**
 * `uxnan-bridge update`: ask the RUNNING bridge to update itself
 * (`bridge/update`) — the same request Uxnan Desktop and the phone make, so a
 * terminal is one more client of the one owner, never a second installer.
 */
async function cmdUpdate(): Promise<void> {
  const state = new DaemonState();
  let live: { result: unknown } | undefined;
  try {
    live = await callRunningBridge(state, 'bridge/update', undefined);
  } catch (err) {
    process.stderr.write(`The bridge did not update: ${errText(err)}\n`);
    process.exitCode = 1;
    return;
  }
  if (!live) {
    process.stderr.write(
      `No bridge is running. Update the installed one with: ${manualUpdateCommand()}\n`,
    );
    process.exitCode = 1;
    return;
  }
  const update = live.result as BridgeUpdate;
  if (update.phase === 'updating') {
    process.stdout.write(
      `Updating the bridge to ${update.targetVersion ?? update.latestVersion ?? 'the latest version'}; it restarts in a moment.\n`,
    );
  } else {
    process.stdout.write(`The bridge is up to date (${update.version}).\n`);
  }
}

/** How long to wait for one agent's update: a large CLI on a slow uplink. */
const AGENT_UPDATE_WAIT_MS = 10 * 60_000;

/**
 * `uxnan-bridge agents [update <id>]`: the agent CLIs' versions, and updating
 * one — asked of the RUNNING bridge, like both apps do.
 */
async function cmdAgents(args: string[]): Promise<void> {
  const [action, agentId] = args;
  if (action !== undefined && (action !== 'update' || !agentId)) {
    throw new Error('usage: uxnan-bridge agents [update <id>]');
  }
  const state = new DaemonState();
  const ask = async <T>(method: string, params?: unknown): Promise<T> => {
    const live = await callRunningBridge(state, method, params, { timeoutMs: 60_000 });
    if (!live) throw new Error("the bridge is not running; start it first ('uxnan-bridge start')");
    return live.result as T;
  };
  if (action === undefined) {
    const { agents } = await ask<AgentListResult>('agent/checkForUpdates');
    for (const agent of agents) {
      if (agent.available && agent.update) process.stdout.write(`${agentVersionLine(agent)}\n`);
    }
    return;
  }
  const { update } = await ask<{ update: AgentUpdate }>('agent/update', { agentId });
  if (update.phase === 'updating') process.stdout.write(`Updating ${agentId}…\n`);
  const deadline = Date.now() + AGENT_UPDATE_WAIT_MS;
  while (Date.now() < deadline) {
    const { agents } = await ask<AgentListResult>('agent/list');
    const agent = agents.find((a) => a.agentId === agentId);
    if (agent?.update?.phase === 'updating') {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      continue;
    }
    if (agent?.update?.failure) throw new Error(agent.update.failure.message);
    if (agent) process.stdout.write(`${agentVersionLine(agent)}\n`);
    return;
  }
  throw new Error(`${agentId} is still updating; see 'uxnan-bridge agents'`);
}

/**
 * The helper a running bridge starts for `bridge/update`: `--pid` is the bridge
 * it replaces, `--to` the version to install. It installs once that bridge has
 * exited, leaves the outcome for the next one and starts the service again.
 */
async function cmdSelfUpdate(args: string[]): Promise<void> {
  const flag = (name: string): string | undefined => {
    const at = args.indexOf(name);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const pid = Number(flag('--pid'));
  const to = flag('--to');
  if (!Number.isInteger(pid) || pid <= 0 || !to) {
    process.stderr.write('usage: uxnan-bridge self-update --pid <pid> --to <version>\n');
    process.exitCode = 1;
    return;
  }
  const state = new DaemonState();
  await state.ensureDir();
  const cliPath = bridgeCliPath();
  const env = currentServiceEnv(cliPath);
  const result = await runSelfUpdateHelper({
    pid,
    to,
    from: BRIDGE_VERSION,
    cliPath,
    resultPath: state.pathFor(DAEMON_FILES.updateResult),
    platform: process.platform,
    startService: () => startService(env),
    releaseLock: () => new LockFile(state.pathFor(DAEMON_FILES.lock)).release(process.pid),
    writeResult: (_path, value) => state.writeJson(DAEMON_FILES.updateResult, value),
  });
  process.exitCode = result.ok ? 0 : 1;
}

async function cmdServiceStart(): Promise<void> {
  if (!isServicePlatformSupported(process.platform)) {
    process.stderr.write(`Services are not supported on '${process.platform}'.\n`);
    process.exitCode = 1;
    return;
  }
  const env = currentServiceEnv(bridgeCliPath());
  if (!(await isServiceInstalled(env))) {
    process.stderr.write(
      "The bridge service is not installed. Run 'uxnan-bridge install-service'.\n",
    );
    process.exitCode = 1;
    return;
  }
  await startService(env);
  process.stdout.write('Started the bridge service.\n');
}

/**
 * `config get [key]` / `config set <key> <value>` for the shared settings
 * (home, name, agentSharing, keepAwakeWhileWorking, shareLifetimeDays,
 * accessMode). A running bridge is changed through its local channel, so every
 * client hears it at once; with none running, the config file is written and
 * the next start uses it.
 */
async function cmdConfig(args: string[]): Promise<void> {
  const [action, key, ...rest] = args;
  const value = rest.join(' ');
  const state = new DaemonState();
  if (action === 'get') {
    const live = await callRunningBridge(state, 'settings/get', undefined).catch(() => undefined);
    const config = await state.readConfig();
    const settings = (live?.result as BridgeSettings | undefined) ?? {
      home: configuredHome(config),
      name: configuredName(config),
      relay: config.relay ?? null,
      hosts: [],
      agentSharing: config.agentSharing === true,
      keepAwakeWhileWorking: config.keepAwakeWhileWorking !== false,
      shareLifetimeDays: configuredShareLifetime(config),
      accessMode: configuredAccessMode(config),
    };
    if (key === undefined) process.stdout.write(`${JSON.stringify(settings, null, 2)}\n`);
    else if (key === 'home' || key === 'name') process.stdout.write(`${settings[key]}\n`);
    else if (key === 'agentSharing' || key === 'keepAwakeWhileWorking')
      process.stdout.write(`${settings[key] ? 'on' : 'off'}\n`);
    else if (key === 'shareLifetimeDays')
      process.stdout.write(`${settings.shareLifetimeDays ?? 'never'}\n`);
    else if (key === 'accessMode') process.stdout.write(`${settings.accessMode}\n`);
    else throw new Error(`unknown setting: ${key}`);
    return;
  }
  if (action === 'set' && key === 'keepAwakeWhileWorking' && (value === 'on' || value === 'off')) {
    const keepAwakeWhileWorking = value === 'on';
    const label = (on: boolean): string =>
      on ? 'This PC stays awake while agents work' : 'This PC may sleep while agents work';
    const live = await callRunningBridge(state, 'settings/set', { keepAwakeWhileWorking });
    if (live) {
      process.stdout.write(`${label((live.result as BridgeSettings).keepAwakeWhileWorking)}\n`);
      return;
    }
    await state.writeConfig({ ...(await state.readConfig()), keepAwakeWhileWorking });
    process.stdout.write(`${label(keepAwakeWhileWorking)} (from the next start)\n`);
    return;
  }
  if (action === 'set' && key === 'shareLifetimeDays') {
    const shareLifetimeDays = value === 'never' ? null : Number(value);
    if (!isShareLifetimeDays(shareLifetimeDays)) {
      throw new Error('shareLifetimeDays takes 1, 7, 30 or never');
    }
    const label = (days: ShareLifetimeDays): string =>
      `New shared links last ${days === null ? 'until revoked' : `${days} day(s)`}`;
    const live = await callRunningBridge(state, 'settings/set', { shareLifetimeDays });
    if (live) {
      process.stdout.write(`${label((live.result as BridgeSettings).shareLifetimeDays)}\n`);
      return;
    }
    const { shareLifetimeDays: _previous, ...config } = await state.readConfig();
    // The default is kept by leaving the key out.
    await state.writeConfig(
      shareLifetimeDays === DEFAULT_SHARE_LIFETIME_DAYS ? config : { ...config, shareLifetimeDays },
    );
    process.stdout.write(`${label(shareLifetimeDays)} (from the next start)\n`);
    return;
  }
  if (action === 'set' && key === 'accessMode') {
    if (!isAccessMode(value)) {
      throw new Error(`accessMode takes ${ACCESS_MODES.join(', ')}`);
    }
    const label = (mode: AccessMode): string => `New agent work starts in ${mode}`;
    const live = await callRunningBridge(state, 'settings/set', { accessMode: value });
    if (live) {
      process.stdout.write(`${label((live.result as BridgeSettings).accessMode)}\n`);
      return;
    }
    const { accessMode: _previous, ...config } = await state.readConfig();
    // The default is kept by leaving the key out.
    await state.writeConfig(
      value === DEFAULT_ACCESS_MODE ? config : { ...config, accessMode: value },
    );
    process.stdout.write(`${label(value)} (from the next start)\n`);
    return;
  }
  if (action === 'set' && key === 'agentSharing' && (value === 'on' || value === 'off')) {
    const agentSharing = value === 'on';
    const label = (on: boolean): string => `Agents ${on ? 'may' : 'may not'} publish shared links`;
    const live = await callRunningBridge(state, 'settings/set', { agentSharing });
    if (live) {
      process.stdout.write(`${label((live.result as BridgeSettings).agentSharing)}\n`);
      return;
    }
    const config = await state.readConfig();
    const { agentSharing: _previous, ...rest } = config;
    // Off is the default: nothing is kept in the config for it.
    await state.writeConfig(agentSharing ? { ...rest, agentSharing } : rest);
    process.stdout.write(`${label(agentSharing)} (from the next start)\n`);
    return;
  }
  if (action === 'set' && (key === 'home' || key === 'name') && rest.length > 0) {
    const label = key === 'home' ? 'Start folder' : 'PC name';
    const live = await callRunningBridge(state, 'settings/set', { [key]: value });
    if (live) {
      process.stdout.write(`${label}: ${(live.result as BridgeSettings)[key]}\n`);
      return;
    }
    const config = await state.readConfig();
    if (key === 'home') {
      const home = await validateHome(value).catch(() => {
        throw new Error(`not a folder: ${value}`);
      });
      await state.writeConfig({ ...config, home });
      process.stdout.write(`${label}: ${home} (used from the next start)\n`);
    } else {
      const name = validateName(value);
      await state.writeConfig({ ...config, name: name.length > 0 ? name : undefined });
      process.stdout.write(`${label}: ${configuredName({ name })} (used from the next start)\n`);
    }
    return;
  }
  throw new Error(
    'usage: uxnan-bridge config get [home|name|agentSharing|keepAwakeWhileWorking|' +
      'shareLifetimeDays|accessMode] | config set home <folder> | config set name <name> | ' +
      'config set agentSharing|keepAwakeWhileWorking on|off | ' +
      'config set shareLifetimeDays 1|7|30|never | ' +
      'config set accessMode requestApproval|approveForMe|fullAccess|plan',
  );
}

/** How long a relay action may take: a fresh deploy waits for workers.dev. */
const RELAY_CALL_TIMEOUT_MS = 120_000;

async function cmdRelay(args: string[]): Promise<void> {
  const [action, ...rest] = args;
  const flag = (name: string): boolean => rest.includes(name);
  const option = (name: string): string | undefined => {
    const at = rest.indexOf(name);
    return at >= 0 ? rest[at + 1] : undefined;
  };
  const state = new DaemonState();
  const call = async (method: string, params?: unknown): Promise<RelayStatus> => {
    const live = await callRunningBridge(state, method, params, {
      timeoutMs: RELAY_CALL_TIMEOUT_MS,
    });
    if (!live) {
      throw new Error("the bridge is not running; start it first ('uxnan-bridge start')");
    }
    return live.result as RelayStatus;
  };
  const print = (status: RelayStatus): void => {
    process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  };
  // A token is asked for when the action needs one and none is remembered.
  const tokenIfNeeded = async (): Promise<string | undefined> => {
    const status = await call('relay/status');
    return status.tokenRemembered ? undefined : readSecret('Cloudflare API token: ');
  };
  switch (action) {
    case 'status':
      return print(await call('relay/status'));
    case 'setup': {
      const accountId = option('--account') ?? (await readLine('Cloudflare account id: '));
      const apiToken = await readSecret('Cloudflare API token: ');
      process.stdout.write('Deploying your relay…\n');
      return print(
        await call('relay/setup', {
          provider: 'cloudflare',
          accountId,
          apiToken,
          remember: flag('--remember'),
        }),
      );
    }
    case 'use': {
      const url = rest[0];
      if (!url) break;
      return print(await call('relay/use', { url }));
    }
    case 'enable':
    case 'disable':
      return print(await call('relay/set', { enabled: action === 'enable' }));
    case 'update': {
      const apiToken = await tokenIfNeeded();
      return print(
        await call('relay/update', {
          ...(apiToken ? { apiToken } : {}),
          ...(flag('--remember') ? { remember: true } : {}),
        }),
      );
    }
    case 'rotate':
      return print(await call('relay/rotate'));
    case 'remove': {
      const deleteWorker = flag('--delete-worker');
      const apiToken = deleteWorker ? await tokenIfNeeded() : undefined;
      return print(await call('relay/remove', { deleteWorker, ...(apiToken ? { apiToken } : {}) }));
    }
    default:
      break;
  }
  throw new Error(
    'usage: uxnan-bridge relay status | setup --account <id> [--remember] | use <wss-url> | ' +
      'enable | disable | update [--remember] | rotate | remove [--delete-worker]',
  );
}

/** How long a share action may take: a 10 MiB upload on a slow uplink. */
const SHARE_CALL_TIMEOUT_MS = 150_000;

/**
 * `share …` — asks the running bridge, which owns shared links. Prints the
 * link (key included) to this terminal only: it is the user's own command,
 * never the service's log.
 */
async function cmdShare(args: string[]): Promise<void> {
  const [action, ...rest] = args;
  const option = (name: string): string | undefined => {
    const at = rest.indexOf(name);
    return at >= 0 ? rest[at + 1] : undefined;
  };
  const state = new DaemonState();
  const call = async (method: string, params?: unknown): Promise<unknown> => {
    const live = await callRunningBridge(state, method, params, {
      timeoutMs: SHARE_CALL_TIMEOUT_MS,
    });
    if (!live) {
      throw new Error("the bridge is not running; start it first ('uxnan-bridge start')");
    }
    return live.result;
  };
  const printLink = (share: ShareRecord): void => {
    process.stdout.write(`${share.url ?? '(this PC can no longer rebuild the link)'}\n`);
    process.stderr.write(
      `"${share.title}" — anyone with this link can open it ${
        share.expiresInMs === undefined
          ? 'until you revoke it'
          : `for ${Math.round(share.expiresInMs / 86_400_000)} day(s)`
      } (uxnan-bridge share revoke ${share.shareId}).\n`,
    );
  };
  const title = option('--title');
  const expires = option('--expires');
  switch (action) {
    case 'list':
      process.stdout.write(`${JSON.stringify(await call('share/list'), null, 2)}\n`);
      return;
    case 'create': {
      const viewId = option('--view');
      const file = option('--file');
      if ((viewId === undefined) === (file === undefined)) break;
      const source = viewId
        ? { viewId }
        : { cwd: dirname(resolvePath(file!)), path: basename(resolvePath(file!)) };
      const expiresInMs = parseExpiry(expires);
      printLink(
        (await call('share/create', {
          source,
          ...(title !== undefined ? { title } : {}),
          // Not given: the bridge's default lifetime (`shareLifetimeDays`).
          ...(expiresInMs !== undefined ? { expiresInMs } : {}),
        })) as ShareRecord,
      );
      return;
    }
    case 'update': {
      const shareId = rest[0];
      if (!shareId || shareId.startsWith('--')) break;
      const expiresInMs = parseExpiry(expires);
      printLink(
        (await call('share/update', {
          shareId,
          ...(title !== undefined ? { title } : {}),
          ...(expiresInMs !== undefined ? { expiresInMs } : {}),
        })) as ShareRecord,
      );
      return;
    }
    case 'revoke': {
      const shareId = rest[0];
      if (!shareId) break;
      const result = (await call('share/revoke', { shareId })) as { deleted: boolean };
      process.stdout.write(
        result.deleted
          ? 'Revoked: the link no longer opens.\n'
          : 'Removed (it had already expired).\n',
      );
      return;
    }
    default:
      break;
  }
  throw new Error(
    'usage: uxnan-bridge share list | create --view <id> | --file <path> [--title <title>] ' +
      '[--expires <days>|never] | update <shareId> [--title <title>] [--expires <days>|never] | ' +
      'revoke <shareId>',
  );
}

/** `--expires <days>|never`: ms, `null` for never, `undefined` when not given. */
function parseExpiry(value: string | undefined): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === 'never') return null;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    throw new Error('--expires takes a whole number of days from 1 to 365, or never');
  }
  return days * 86_400_000;
}

/** One line from the terminal. */
async function readLine(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await rl.question(prompt)).trim();
  } finally {
    rl.close();
  }
}

/** A secret from the terminal, without echoing it (piped stdin works too). */
async function readSecret(prompt: string): Promise<string> {
  const input = process.stdin;
  if (!input.isTTY) return readLine(prompt);
  process.stderr.write(prompt);
  input.setRawMode(true);
  input.resume();
  input.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    let value = '';
    const done = (fn: () => void): void => {
      input.setRawMode(false);
      input.pause();
      input.off('data', onData);
      process.stderr.write('\n');
      fn();
    };
    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done(() => resolve(value.trim()));
        if (ch === '\u0003') return done(() => reject(new Error('cancelled')));
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    input.on('data', onData);
  });
}

async function main(): Promise<number> {
  const command = process.argv[2] ?? 'help';
  switch (command) {
    case 'qr':
      await cmdQr();
      return 0;
    case 'code':
      await cmdCode();
      return 0;
    case 'status':
      await cmdStatus();
      return 0;
    case 'start':
      await cmdStart();
      return 0;
    case 'stop':
      await cmdStop();
      return 0;
    case 'install-service':
      await cmdInstallService();
      return 0;
    case 'uninstall-service':
      await cmdUninstallService();
      return 0;
    case 'service-status':
      await cmdServiceStatus();
      return 0;
    case 'service-start':
      await cmdServiceStart();
      return 0;
    case 'config':
      await cmdConfig(process.argv.slice(3));
      return 0;
    case 'relay':
      await cmdRelay(process.argv.slice(3));
      return 0;
    case 'share':
      await cmdShare(process.argv.slice(3));
      return 0;
    case 'update':
      await cmdUpdate();
      return 0;
    case 'agents':
      await cmdAgents(process.argv.slice(3));
      return 0;
    case 'self-update':
      await cmdSelfUpdate(process.argv.slice(3));
      return 0;
    case 'mcp-proxy':
      // Started by Zero / Antigravity as their `uxnan-browser` MCP server.
      // stdout is the protocol: nothing else may be written to it.
      await runMcpProxy({ input: process.stdin, output: process.stdout, version: BRIDGE_VERSION });
      return 0;
    case 'version':
    case '--version':
    case '-v':
      // Just the version, nothing else on stdout: Uxnan Desktop reads it to
      // tell which bridge is installed without starting one.
      process.stdout.write(`${BRIDGE_VERSION}\n`);
      return 0;
    case 'help':
    case '--help':
    case '-h':
      process.stdout.write(USAGE);
      return 0;
    default:
      process.stderr.write(`Unknown command: ${command}\n\n${USAGE}`);
      return 1;
  }
}

main().then(
  (code) => {
    // A command that failed has already set its own exit code; keep it.
    if (!process.exitCode) process.exitCode = code;
  },
  (err: unknown) => {
    process.stderr.write(
      `uxnan-bridge error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exitCode = 1;
  },
);
