/**
 * Push-notification JSON-RPC handlers. The phone registers its FCM token and
 * the public half of its X25519 push key, so the bridge can seal background
 * pushes that only that phone can open and hand them to the push gateway
 * (architecture/02a §5.10.2, src/push/push-service.ts).
 *
 * Without a push gateway (or with `pushEnabled` off) registration still
 * succeeds and is kept, and the answer says why nothing will be delivered.
 */
import {
  RpcError,
  validateRegisterNotificationsParams,
  type NotificationPreferences,
  type RegisterNotificationsResult,
} from '@uxnan/shared';
import type { BridgeContext } from '../bridge-context.js';
import type { HandlerRouter, RequestSession } from '../handler-router.js';
import { asObject, optionalBoolean } from './params.js';

export function registerNotificationHandlers(router: HandlerRouter): void {
  router.register(
    'notifications/register',
    async (p, ctx: BridgeContext, session): Promise<RegisterNotificationsResult> => {
      const checked = validateRegisterNotificationsParams(p);
      if (!checked.valid) {
        const detail = checked.errors.map((e) => `${e.path} ${e.message}`).join('; ');
        throw RpcError.invalidParams(`invalid notifications/register params: ${detail}`);
      }
      if (!ctx.pushService) return { registered: false, reason: 'noGateway' };
      const sessionId = sessionIdFor(ctx, session);
      if (!sessionId) {
        ctx.logger.warn('push register without a known session — ignored');
        return { registered: false, reason: 'noGateway' };
      }
      const { pushToken, platform, pushKey } = checked.data;
      const preferences = readPreferences(p);
      return ctx.pushService.register({
        sessionId,
        ...(session?.deviceId !== undefined ? { deviceId: session.deviceId } : {}),
        pushToken,
        platform,
        pushKey,
        ...(preferences ? { preferences } : {}),
      });
    },
  );

  router.register('notifications/update', (p, ctx: BridgeContext, session) => {
    const preferences = readPreferences(p);
    const sessionId = sessionIdFor(ctx, session);
    if (ctx.pushService && preferences && sessionId) {
      ctx.pushService.updatePreferences(sessionId, preferences);
    }
    return null;
  });

  router.register('notifications/unregister', (_p, ctx: BridgeContext, session) => {
    const sessionId = sessionIdFor(ctx, session);
    if (sessionId) ctx.pushService?.unregister(sessionId);
    return null;
  });
}

/**
 * Resolve which phone session a `notifications/*` call targets: the request's own
 * session (set by the secure transport when several phones are concurrent), falling
 * back to the most-recently established session for single-phone setups / paths
 * that don't carry per-request identity.
 */
function sessionIdFor(ctx: BridgeContext, session?: RequestSession): string | undefined {
  return session?.sessionId ?? ctx.pushService?.activeSessionId;
}

function readPreferences(params: unknown): NotificationPreferences | undefined {
  const prefs = asObject(params)['preferences'];
  if (prefs === undefined || prefs === null) return undefined;
  return {
    turnCompleted: optionalBoolean(prefs, 'turnCompleted') ?? true,
    turnError: optionalBoolean(prefs, 'turnError') ?? true,
    needsInput: optionalBoolean(prefs, 'needsInput') ?? true,
  };
}
