import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RpcError, type AgentDescriptor, type AgentId, type LocatedAgent } from '@uxnan/shared';
import { AgentInstalls } from '../../src/agents/agent-installs.js';
import { AgentManager } from '../../src/agents/agent-manager.js';
import {
  agentVersionLine,
  AgentUpdates,
  parseCliVersion,
  updatePlan,
  type CommandResult,
} from '../../src/agents/agent-updates.js';
import { createLogger, DaemonState, EchoAgentAdapter, ThreadStore } from '../../src/index.js';

const native = (binaryPath: string): LocatedAgent => ({
  binaryPath,
  prependArgs: [],
  available: true,
  checked: [],
});
const plan = (agentId: AgentId, file: string, npm = true) =>
  updatePlan(agentId, native(file), file, {
    platform: 'linux',
    nodePath: '/node',
    exists: () => npm,
  });

test('a CLI that manages its own install is updated by its own command', () => {
  for (const [agentId, file, args] of [
    ['claude-code', '/home/u/.local/share/claude/versions/2.1.354', ['update']],
    ['opencode', '/home/u/.opencode/bin/opencode', ['upgrade']],
    ['antigravity-cli', '/home/u/.local/bin/agy', ['update']],
    ['grok', '/home/u/.grok/downloads/grok-1.0.116', ['update']],
    ['pi-agent', '/home/u/.pi/agent/bin/pi', ['update', '--self']],
    ['codex', '/home/u/.codex/bin/codex', ['update']],
    ['zero', '/usr/local/bin/zero', ['update', '--apply']],
  ] as const) {
    assert.deepEqual(plan(agentId, file), { kind: 'run', command: file, args: [...args] }, agentId);
  }
  assert.equal(plan('echo' as AgentId, '/bin/echo'), undefined);
});

test('a global npm install is updated by the npm beside it, into the same prefix', () => {
  const file = '/usr/local/lib/node_modules/@openai/codex/bin/codex.js';
  assert.deepEqual(plan('codex', file), {
    kind: 'run',
    command: '/node',
    args: [
      join('/usr/local/lib/node_modules', 'npm', 'bin', 'npm-cli.js'),
      'install',
      '-g',
      '--prefix',
      '/usr/local',
      '--no-audit',
      '--no-fund',
      '@openai/codex@latest',
    ],
  });
  // No npm there (another package manager's folder): the CLI knows its own way.
  assert.deepEqual(plan('codex', file, false), { kind: 'run', command: file, args: ['update'] });
});

test('what a package manager owns, or npm renamed, is the person’s to run', () => {
  assert.deepEqual(plan('claude-code', '/opt/homebrew/Caskroom/claude-code/2.1/claude'), {
    kind: 'manual',
    command: 'brew upgrade --cask claude-code',
  });
  assert.deepEqual(plan('opencode', '/opt/homebrew/Cellar/opencode/2.6.0/bin/opencode'), {
    kind: 'manual',
    command: 'brew upgrade opencode',
  });
  assert.deepEqual(plan('zero', '/usr/local/lib/node_modules/@gitlawb/zero/bin/zero.js'), {
    kind: 'manual',
    command: 'npm uninstall -g @gitlawb/zero && npm install -g @twigpine/zero',
  });
});

test('the version is read from what each CLI prints', () => {
  assert.equal(parseCliVersion('2.1.354 (Claude Code)'), '2.1.354');
  assert.equal(parseCliVersion('codex-cli 0.172.0'), '0.172.0');
  assert.equal(parseCliVersion('grok 1.0.116 (d45bc0d81417) [stable]'), '1.0.116');
  assert.equal(parseCliVersion('opencode v2.6.6'), '2.6.6');
  assert.equal(parseCliVersion('command not found'), undefined);
});

/** A codex on "disk" whose updater does [onUpdate]. */
function rig(onUpdate: (disk: { version: string }) => CommandResult, latest = '0.179.0') {
  const disk = { version: '0.172.0' };
  const commands: string[] = [];
  let busy = false;
  let changes = 0;
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  const manager = new AgentManager({
    store: new ThreadStore(new DaemonState(join(tmpdir(), 'uxnan-updates-unused'))),
    notify: () => undefined,
    now: () => 0,
    logger: createLogger('test', 'error'),
    defaultAgent: 'codex',
  });
  manager.hasActiveWork = () => busy;
  const installs = new AgentInstalls(manager, {
    locate: () => native('/home/u/bin/codex'),
    stamp: () => disk.version,
  });
  let built = 0;
  installs.register({
    agentId: 'codex',
    displayName: 'Codex',
    create: () => {
      built++;
      return Object.assign(new EchoAgentAdapter(), { agentId: 'codex' as const });
    },
  });
  const updates = new AgentUpdates({
    installs,
    manager,
    onChange: () => changes++,
    npmLatest: () => Promise.resolve(latest),
    fetchText: () => Promise.resolve(undefined),
    run: async (_command, args) => {
      commands.push(args.join(' '));
      if (args[0] === '--version') return { ok: true, output: `codex-cli ${disk.version}` };
      await held;
      return onUpdate(disk);
    },
  });
  return {
    disk,
    manager,
    updates,
    commands,
    release,
    setBusy: (value: boolean) => (busy = value),
    counts: () => ({ built, changes }),
    shown: () => manager.listAgents().find((a) => a.agentId === 'codex')?.update,
  };
}

test('a newer version is offered on the agent list, and the version is read once per install', async () => {
  const r = rig(() => ({ ok: true, output: '' }));
  assert.equal(r.shown(), undefined, 'nothing is claimed before it is known');
  await r.updates.check();
  assert.deepEqual(r.shown(), {
    installedVersion: '0.172.0',
    latestVersion: '0.179.0',
    available: true,
    canApply: true,
    phase: 'idle',
  });
  assert.equal(r.counts().changes, 1);
  await r.updates.check();
  assert.equal(r.counts().changes, 1, 'nothing new, nothing told');
  assert.deepEqual(r.commands, ['--version']);

  // Updated outside Uxnan: noticed from the disk.
  r.disk.version = '0.179.0';
  await r.updates.check();
  assert.equal(r.shown()?.available, false);
  assert.equal(r.shown()?.installedVersion, '0.179.0');
});

test('an update runs once, holds new turns, and ends on the version the CLI reports', async () => {
  const r = rig((disk) => {
    disk.version = '0.179.0';
    return { ok: true, output: 'updated' };
  });
  await r.updates.check();
  assert.equal(r.updates.apply('codex').phase, 'updating');
  assert.equal(r.updates.apply('codex').phase, 'updating', 'asked twice, run once');
  assert.equal(r.updates.running, 1);
  await assert.rejects(
    r.manager.sendTurn('t', 'hi', { agentId: 'codex' }),
    /Codex is being updated/,
  );
  r.release();
  await r.updates.settled();
  assert.equal(r.updates.running, 0);
  assert.deepEqual(r.shown(), {
    installedVersion: '0.179.0',
    latestVersion: '0.179.0',
    available: false,
    canApply: true,
    phase: 'idle',
  });
  assert.equal(r.counts().built, 2, 'a fresh adapter: its models are the new version’s');
  assert.equal(r.commands.filter((c) => c === 'update').length, 1);
});

test('an updater that changes nothing is a failure, and says what it printed', async () => {
  const r = rig(() => ({ ok: true, output: '\u001b[31mblocked by policy\u001b[0m\n' }));
  await r.updates.check();
  r.updates.apply('codex');
  r.release();
  await r.updates.settled();
  assert.equal(r.shown()?.phase, 'failed');
  assert.deepEqual(r.shown()?.failure, {
    reason: 'install',
    message: 'blocked by policy',
    command: '/home/u/bin/codex update',
  });
  await r.updates.check();
  assert.equal(r.shown()?.phase, 'failed', 'a later look does not hide it');

  const denied = rig(() => ({ ok: false, output: 'npm error code EACCES' }));
  await denied.updates.check();
  denied.updates.apply('codex');
  denied.release();
  await denied.updates.settled();
  assert.equal(denied.shown()?.failure?.reason, 'permission');
});

test('an agent with a turn running, or never read, is not updated', async () => {
  const r = rig(() => ({ ok: true, output: '' }));
  assert.throws(() => r.updates.apply('codex'), RpcError);
  await r.updates.check();
  r.setBusy(true);
  assert.throws(() => r.updates.apply('codex'), /working/);
  assert.equal(r.commands.includes('update'), false);
});

test('the command line says what each agent is and how to update it', () => {
  const line = (update?: object) =>
    agentVersionLine({ agentId: 'codex', update } as unknown as AgentDescriptor);
  const base = { installedVersion: '1.0.0', phase: 'idle', canApply: true };
  assert.equal(line({ ...base, available: false }), 'codex            1.0.0');
  assert.equal(
    line({ ...base, available: true, latestVersion: '1.1.0' }),
    'codex            1.0.0 -> 1.1.0  (uxnan-bridge agents update codex)',
  );
  assert.match(
    line({ ...base, available: true, latestVersion: '1.1.0', canApply: false, command: 'brew x' }),
    /\(brew x\)$/,
  );
  assert.match(line(), /unknown version$/);
});

test('an agent already on the newest version is left alone', async () => {
  const r = rig(() => ({ ok: true, output: '' }), '0.172.0');
  await r.updates.check();
  assert.equal(r.shown()?.available, false);
  assert.equal(r.updates.apply('codex').phase, 'idle');
  assert.equal(r.commands.includes('update'), false);
});
