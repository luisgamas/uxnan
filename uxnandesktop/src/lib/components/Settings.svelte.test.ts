/**
 * Settings → Browser. The per-agent MCP toggles are the browser half of the
 * "one row per agent" language Settings → Hooks uses, and they render from the
 * backend's own catalog (`mcp_info`), so what is tested here is that contract:
 * every agent the backend offers gets a row saying how its launch is wired, plus
 * a switch that writes the agent's id into `mcpDisabledAgents`.
 *
 * Where the hooks list shows the config file it writes, this one shows the flag
 * or environment variable the launch is given — the server is registered per
 * launch and no config file of the user's is touched, so a path here would be a
 * claim about something that does not exist.
 *
 * They used to be a wrapped grid of bare switches inside a single settings row,
 * with no test at all — a shape that could disappear without anything noticing.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { mountWithProviders, until } from '../../test/render';
import { app } from '$lib/state/app.svelte';
import { bridge } from '$lib/bridge/client.svelte';
import { chat } from '$lib/bridge/chat.svelte';
import Settings from './Settings.svelte';

function browserCommands() {
  return {
    mcp_info: () => ({
      endpoint: 'http://127.0.0.1:5599/mcp',
      tokenEnv: 'UXNAN_MCP_TOKEN',
      serverName: 'uxnan-browser',
      cli: '/home/u/.local/bin/uxnan-cli',
      agents: [
        {
          id: 'claude',
          label: 'Claude Code',
          commands: ['claude'],
          via: 'args',
          mechanism: '--mcp-config /data/mcp/claude-5599.json',
          args: ['--mcp-config', '/data/mcp/claude-5599.json'],
        },
        {
          id: 'codex',
          label: 'Codex',
          commands: ['codex'],
          via: 'args',
          mechanism: '-c mcp_servers.uxnan-browser.*',
          args: ['-c', 'mcp_servers.uxnan-browser.url=http://127.0.0.1:5599/mcp'],
        },
      ],
    }),
    save_settings: () => undefined,
  };
}

describe('Settings → Browser', () => {
  beforeEach(() => {
    app.settingsOpen = true;
    app.settingsSection = 'browser';
    app.settings.browser = undefined;
    document.body.style.pointerEvents = '';
  });

  it('lists every agent the backend offers, with how its launch is wired', async () => {
    const { screen } = mountWithProviders(Settings, { commands: browserCommands() });
    // The outside-agent rows render at once; the launch rows once the backend answers.
    await until(() => screen.queryAllByText('--mcp-config /data/mcp/claude-5599.json').length > 0, {
      label: 'agent rows',
    });
    expect(screen.getAllByText('Codex').length).toBeGreaterThan(0);
    // The mechanism is the row's own metadata, not something only the docs know.
    expect(screen.getByText('--mcp-config /data/mcp/claude-5599.json')).toBeInTheDocument();
    expect(screen.getByText('-c mcp_servers.uxnan-browser.*')).toBeInTheDocument();
  });

  it("turns one agent's injection off without touching the others", async () => {
    const { screen, user } = mountWithProviders(Settings, { commands: browserCommands() });
    await until(() => screen.queryAllByRole('switch', { name: /Codex/ }).length > 0, {
      label: 'agent rows',
    });
    // Every agent is on until it is explicitly disabled.
    expect(app.settings.browser?.mcpDisabledAgents ?? []).toEqual([]);
    await user.click(
      screen.getByRole('switch', { name: 'Set up the tools for Codex' }),
    );
    await until(() => (app.settings.browser?.mcpDisabledAgents ?? []).length > 0, {
      label: 'disabled list',
    });
    expect(app.settings.browser?.mcpDisabledAgents).toEqual(['codex']);
  });

  it('offers every agent outside Uxnan a one-time line with no token or port in it', async () => {
    const { screen } = mountWithProviders(Settings, { commands: browserCommands() });
    // Before the backend answers the lines name the bare `uxnan-cli`; then the shim's path.
    await until(() => screen.queryAllByText(/\/home\/u\/\.local\/bin\/uxnan-cli mcp$/).length > 0, {
      label: 'outside rows with the shim path',
    });
    for (const line of [
      'claude mcp add --scope user uxnan -- /home/u/.local/bin/uxnan-cli mcp',
      'codex mcp add uxnan -- /home/u/.local/bin/uxnan-cli mcp',
      'agy mcp add uxnan /home/u/.local/bin/uxnan-cli mcp',
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Copy the setup line for Zero by Gitlawb' })).toBeInTheDocument();
    // Nothing on the page carries the app's endpoint or a bearer token any more.
    expect(document.body.textContent).not.toMatch(/Bearer|127\.0\.0\.1/);
  });
});

describe('Settings → Agents → Keep awake while agents work', () => {
  function bridgeCommands(answer: (params: Record<string, unknown>) => unknown) {
    return {
      detect_agents: () => [],
      save_settings: () => undefined,
      bridge_call: (args: Record<string, unknown>) =>
        args.method === 'settings/set' ? answer((args.params ?? {}) as Record<string, unknown>) : {},
    };
  }

  beforeEach(() => {
    app.settingsOpen = true;
    app.settingsSection = 'agents';
    chat.settings = null;
    document.body.style.pointerEvents = '';
  });

  it('without a bridge: on (the shared default), and says the bridge keeps it', async () => {
    bridge.applyStatus({ state: 'off' });
    const { screen } = mountWithProviders(Settings, { commands: bridgeCommands(() => ({})) });
    const toggle = await screen.findByRole('switch', { name: 'Keep awake while agents work' });
    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
    expect(screen.getAllByText(/The bridge keeps this setting/).length).toBeGreaterThan(0);
  });

  it('with the bridge: asks it to change the shared setting', async () => {
    bridge.applyStatus({ state: 'connected', bridgeVersion: '1', instanceId: 'i', managed: true });
    const { screen, user, backend } = mountWithProviders(Settings, {
      commands: bridgeCommands((params) => ({ ...SETTINGS, ...params })),
    });
    const toggle = await screen.findByRole('switch', { name: 'Keep awake while agents work' });
    expect(toggle).toBeEnabled();
    await user.click(toggle);
    await until(() => backend.called('bridge_call'), { label: 'settings/set' });
    expect(backend.lastCallTo('bridge_call')?.args).toEqual({
      method: 'settings/set',
      params: { keepAwakeWhileWorking: false },
    });
    await until(() => chat.settings?.keepAwakeWhileWorking === false, { label: 'answer applied' });
    chat.settings = null;
  });
});

describe('Settings → Agents → Access for new agents', () => {
  beforeEach(() => {
    app.settingsOpen = true;
    app.settingsSection = 'agents';
    chat.settings = null;
    document.body.style.pointerEvents = '';
  });

  it('without a bridge: approve for me (the shared default), and cannot change', async () => {
    bridge.applyStatus({ state: 'off' });
    const { screen } = mountWithProviders(Settings, {
      commands: { detect_agents: () => [], save_settings: () => undefined, bridge_call: () => ({}) },
    });
    await screen.findByText('Access for new agents');
    const menu = screen.getAllByRole('button', { name: 'Access mode' })[0]!;
    expect(menu.textContent).toContain('Approve for me');
    expect(menu).toBeDisabled();
  });

  it('with the bridge: picking full access asks it to change the one shared setting', async () => {
    bridge.applyStatus({ state: 'connected', bridgeVersion: '1', instanceId: 'i', managed: true });
    const { screen, user, backend } = mountWithProviders(Settings, {
      commands: {
        detect_agents: () => [],
        save_settings: () => undefined,
        bridge_call: (args: Record<string, unknown>) =>
          args.method === 'settings/set' ? { ...SETTINGS, ...(args.params as object) } : {},
      },
    });
    await screen.findByText('Access for new agents');
    // jsdom has no layout: open from the keyboard and query the hidden menu.
    const pill = screen.getAllByRole('button', { name: 'Access mode' })[0]!;
    await until(() => !(pill as HTMLButtonElement).disabled, { label: 'enabled' });
    pill.focus();
    await user.keyboard('{ArrowDown}');
    const rows = await screen.findAllByRole('menuitemradio', { hidden: true }, { timeout: 5000 });
    await user.click(rows.find((r) => r.textContent?.includes('Full access'))!);
    await until(() => backend.called('bridge_call'), { label: 'settings/set' });
    expect(backend.lastCallTo('bridge_call')?.args).toEqual({
      method: 'settings/set',
      params: { accessMode: 'fullAccess' },
    });
    await until(() => chat.sharedAccessMode === 'fullAccess', { label: 'answer applied' });
    chat.settings = null;
  });
});

const SETTINGS = {
  home: '/h',
  name: 'pc',
  relay: null,
  hosts: [],
  agentSharing: false,
  keepAwakeWhileWorking: true,
  shareLifetimeDays: 30,
  accessMode: 'approveForMe',
};
