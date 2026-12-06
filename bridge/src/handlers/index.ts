/**
 * Registers all JSON-RPC handlers on a router.
 *
 * Git, workspace (and a turn's changes), thread/turn, a turn's usage limit, conversations (continue, search), project, replica sync and shared settings,
 * agent, account (auth/status), usage (`agent/usageStats`), notifications,
 * Uxnan Desktop's tools (`desktop/*`, local channel only), the user's relay
 * (`relay/*`), shared links (`share/*`) and bridge-control.
 */
import type { HandlerRouter } from '../handler-router.js';
import { registerGitHandlers } from './git-handler.js';
import { registerWorkspaceHandlers } from './workspace-handler.js';
import { registerThreadHandlers } from './thread-context-handler.js';
import { registerConversationHandlers } from './conversation-handler.js';
import { registerProjectHandlers } from './project-handler.js';
import { registerSyncHandlers } from './sync-handler.js';
import { registerAgentHandlers } from './agent-handler.js';
import { registerAgentSessionHandlers } from './agent-session-handler.js';
import { registerAccountHandlers } from './account-handler.js';
import { registerUsageHandlers } from './usage-handler.js';
import { registerMetricsHandlers } from './metrics-handler.js';
import { registerNotificationHandlers } from './notifications-handler.js';
import { registerDesktopHandlers } from './desktop-handler.js';
import { registerBridgeControlHandlers } from './bridge-control-handler.js';
import { registerRelayHandlers } from './relay-handler.js';
import { registerViewHandlers } from './view-handler.js';
import { registerShareHandlers } from './share-handler.js';
import { registerTurnLimitHandlers } from './turn-limit-handler.js';

export function registerAllHandlers(router: HandlerRouter): void {
  registerThreadHandlers(router);
  registerConversationHandlers(router);
  registerGitHandlers(router);
  registerWorkspaceHandlers(router);
  registerProjectHandlers(router);
  registerSyncHandlers(router);
  registerAgentHandlers(router);
  registerAgentSessionHandlers(router);
  registerAccountHandlers(router);
  registerUsageHandlers(router);
  registerMetricsHandlers(router);
  registerNotificationHandlers(router);
  registerDesktopHandlers(router);
  registerRelayHandlers(router);
  registerViewHandlers(router);
  registerShareHandlers(router);
  registerTurnLimitHandlers(router);
  // Real implementations last so they win over any earlier stub of the same name.
  registerBridgeControlHandlers(router);
}
