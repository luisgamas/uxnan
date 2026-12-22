// What the app says about the agent CLIs' own versions. The bridge owns all of
// it — it reads the versions, looks for newer ones and updates them
// (`AgentDescriptor.update`, architecture/02a §5.8.17); this only words it,
// asks for the update, and says once that there is one.

import type { AgentDescriptor } from '$shared/agents/agent-capabilities';
import { app } from '$lib/state/app.svelte';
import { isLocalTarget } from '$lib/target';
import { toastError } from '$lib/toast';
import type { ChatStore } from './chat.svelte';

/** The part of a picker's agent that offers its update. */
export function pickerUpdate(
  agent: AgentDescriptor | undefined,
): { newVersion?: string; updating?: boolean } {
  const update = agent?.available ? agent.update : undefined;
  if (update?.phase === 'updating') return { updating: true };
  return update?.available && update.latestVersion ? { newVersion: update.latestVersion } : {};
}

/** Update [agentId] where [chat] runs it, or — when only its package manager
 *  can — show the command to run (Settings → Updates; this machine's agents). */
export async function requestAgentUpdate(chat: ChatStore, agentId: string): Promise<void> {
  if (chat.agent(agentId)?.update?.canApply === false && isLocalTarget(chat.target)) {
    app.openSettings('updates');
    return;
  }
  try {
    await chat.updateAgent(agentId);
  } catch (err) {
    toastError(err);
  }
}

const KEY = 'uxnan.agentUpdates.told';

function readTold(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/**
 * The agents with a version the person has not been told about yet, marked as
 * told: each new version is announced once, across restarts.
 */
export function takeUntold(agents: readonly AgentDescriptor[]): AgentDescriptor[] {
  const told = readTold();
  const fresh = agents.filter(
    ({ agentId, available, update }) =>
      available &&
      update?.available === true &&
      update.phase === 'idle' &&
      told[agentId] !== update.latestVersion,
  );
  if (fresh.length === 0) return [];
  for (const { agentId, update } of fresh) told[agentId] = update!.latestVersion!;
  try {
    localStorage.setItem(KEY, JSON.stringify(told));
  } catch {
    /* told again next time */
  }
  return fresh;
}
