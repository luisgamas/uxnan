import { beforeEach, describe, expect, it } from 'vitest';
import type { AgentDescriptor } from '$shared/agents/agent-capabilities';
import { pickerUpdate, takeUntold } from './agentUpdates';

const agent = (latestVersion: string, extra: object = {}, available = true): AgentDescriptor =>
  ({
    agentId: 'codex',
    displayName: 'Codex',
    available,
    capabilities: {},
    update: {
      installedVersion: '1.0.0',
      latestVersion,
      available: latestVersion !== '1.0.0',
      canApply: true,
      phase: 'idle',
      ...extra,
    },
  }) as unknown as AgentDescriptor;

const names = (agents: AgentDescriptor[]) => agents.map((a) => a.agentId);

describe('agent updates', () => {
  beforeEach(() => localStorage.clear());

  it('tells of each new version once', () => {
    expect(names(takeUntold([agent('1.0.0')]))).toEqual([]);
    expect(names(takeUntold([agent('1.1.0')]))).toEqual(['codex']);
    expect(names(takeUntold([agent('1.1.0')]))).toEqual([]);
    expect(names(takeUntold([agent('1.2.0')]))).toEqual(['codex']);
  });

  it('says nothing of an agent that is gone or being updated', () => {
    expect(takeUntold([agent('1.1.0', {}, false)])).toEqual([]);
    expect(takeUntold([agent('1.1.0', { phase: 'updating' })])).toEqual([]);
  });

  it('offers the new version in the picker, or says it is on its way', () => {
    expect(pickerUpdate(agent('1.1.0'))).toEqual({ newVersion: '1.1.0' });
    expect(pickerUpdate(agent('1.1.0', { phase: 'updating' }))).toEqual({ updating: true });
    expect(pickerUpdate(agent('1.0.0'))).toEqual({});
    expect(pickerUpdate(undefined)).toEqual({});
  });
});
