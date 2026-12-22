/**
 * Runtime list of valid JSON-RPC method names, kept in lock-step with the
 * compile-time {@link JsonRpcMethodRegistry} via the assertion below.
 */
import type { JsonRpcMethodName } from './methods.js';

export const METHOD_NAMES = [
  // Threads & turns
  'thread/list',
  'thread/read',
  'thread/start',
  'thread/resume',
  'thread/fork',
  'thread/transfer',
  'thread/transferContext',
  'thread/search',
  'thread/setModel',
  'thread/rename',
  'thread/setAccessMode',
  'thread/archive',
  'thread/unarchive',
  'thread/close',
  'thread/reopen',
  'thread/delete',
  'turn/list',
  'turn/read',
  'turn/steps',
  'turn/step',
  'turn/send',
  'turn/cancel',
  'turn/attachment',
  'turn/changes',
  'turn/undoChanges',
  'turn/scheduleContinue',
  'turn/cancelContinue',
  // Agent views
  'view/read',
  // Message queue
  'queue/resume',
  'queue/clear',
  'queue/sendNow',
  // Git
  'git/status',
  'git/diff',
  'git/commit',
  'git/push',
  'git/pull',
  'git/checkout',
  'git/createBranch',
  'git/createWorktree',
  'git/stage',
  'git/unstage',
  'git/discard',
  'git/createPr',
  'git/undoCommit',
  'git/branches',
  'git/switchBranch',
  'git/revert',
  'git/deleteBranch',
  'git/removeWorktree',
  'git/worktrees',
  'git/log',
  'git/commitShow',
  // Workspace
  'workspace/readFile',
  'workspace/readImage',
  'workspace/list',
  'workspace/searchFiles',
  'workspace/resolveFileLink',
  'workspace/browseDirs',
  'workspace/checkpoint',
  'workspace/diffCheckpoint',
  'workspace/applyCheckpoint',
  'workspace/applyPatch',
  'workspace/exists',
  // Projects
  'project/list',
  'project/resolve',
  'project/add',
  'project/remove',
  'project/rename',
  // Replica sync and shared settings
  'sync/changes',
  'settings/get',
  'settings/set',
  'device/describe',
  'device/rename',
  // Agents
  'agent/list',
  'agent/models',
  'agent/commands',
  'agent/usageStats',
  'usage/redeemReset',
  'usage/summary',
  // Agent sessions
  'agent/sessions',
  'agent/holds',
  'agent/hold',
  'agent/release',
  'agent/requestHandoff',
  'agent/handoffAnswer',
  'agent/doctor',
  'agent/update',
  'agent/checkForUpdates',
  // Metrics (bridge-owned, survivable profile stats + tamper-proof backup)
  'metrics/get',
  'metrics/export',
  'metrics/import',
  // Auth
  'auth/status',
  'auth/login',
  'auth/logout',
  // Notifications (push)
  'notifications/register',
  'notifications/update',
  'notifications/unregister',
  // Bridge control
  'bridge/status',
  'bridge/generatePairingQr',
  'bridge/pairingCode',
  'bridge/connectedPhones',
  'bridge/disconnectPhone',
  'bridge/trustedDevices',
  'bridge/removeTrustedDevice',
  'bridge/update',
  'bridge/checkForUpdate',
  // The user's own relay (the bridge deploys and drives it)
  'relay/status',
  'relay/setup',
  'relay/use',
  'relay/set',
  'relay/update',
  'relay/rotate',
  'relay/remove',
  'relay/admitHost',
  // Shared links (end-to-end encrypted, on the user's own relay Worker)
  'share/create',
  'share/list',
  'share/update',
  'share/revoke',
  // Desktop tools for bridge-run agents (local control channel only)
  'desktop/attach',
  'desktop/detach',
] as const;

/**
 * Compile-time guarantee that {@link METHOD_NAMES} and {@link JsonRpcMethodName}
 * describe exactly the same set of methods. If they drift, this fails to build.
 */
type _NamesAreMethods = (typeof METHOD_NAMES)[number] extends JsonRpcMethodName ? true : never;
type _MethodsAreNames = JsonRpcMethodName extends (typeof METHOD_NAMES)[number] ? true : never;
const _assertNamesAreMethods: _NamesAreMethods = true;
const _assertMethodsAreNames: _MethodsAreNames = true;
void _assertNamesAreMethods;
void _assertMethodsAreNames;

const METHOD_NAME_SET: ReadonlySet<string> = new Set(METHOD_NAMES);

export function isKnownMethod(method: string): method is JsonRpcMethodName {
  return METHOD_NAME_SET.has(method);
}
