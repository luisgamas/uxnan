/**
 * A turn that ended on a usage limit: "continue when it resets"
 * (`turn/scheduleContinue`) and taking that back (`turn/cancelContinue`). The
 * bridge holds the timer ({@link LimitContinuations}), so the continuation is
 * sent with every app closed and survives a bridge restart.
 *
 * Source: architecture/02a-system-architecture.md §5.8.14 (usage limits).
 */
import type { BridgeContext } from '../bridge-context.js';
import type { HandlerRouter } from '../handler-router.js';
import { requireString } from './params.js';

export function registerTurnLimitHandlers(router: HandlerRouter): void {
  router.register('turn/scheduleContinue', (p, ctx: BridgeContext) =>
    ctx.limitContinuations.schedule(requireString(p, 'threadId'), requireString(p, 'turnId')),
  );
  router.register('turn/cancelContinue', (p, ctx: BridgeContext) =>
    ctx.limitContinuations.cancel(requireString(p, 'threadId'), requireString(p, 'turnId')),
  );
}
