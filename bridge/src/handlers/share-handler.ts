/**
 * `share/*` — shared links on the user's own relay Worker (architecture/02a
 * §5.10.4). Every client asks the bridge, which owns the capability
 * ({@link ShareService}). Open to paired phones and the desktop alike: these
 * are a person's requests. Listing and revoking never depend on whether
 * agents may publish.
 */
import { RpcError, type ShareUpdateParams } from '@uxnan/shared';
import type { BridgeContext } from '../bridge-context.js';
import type { HandlerRouter } from '../handler-router.js';
import { parseShareSource } from '../shares/share-content.js';
import { asObject, optionalNumber, optionalString, requireString } from './params.js';

export function registerShareHandlers(router: HandlerRouter): void {
  router.register('share/list', (_p, ctx: BridgeContext) => ctx.shares.list());

  router.register('share/create', (p, ctx: BridgeContext) => {
    const params = asObject(p);
    const title = optionalString(p, 'title');
    // `null` keeps the link until revoked; absent takes the shared default
    // lifetime (`BridgeSettings.shareLifetimeDays`).
    const expiresInMs = params['expiresInMs'] === null ? null : optionalNumber(p, 'expiresInMs');
    return ctx.shares.create(
      {
        source: parseShareSource(params['source']),
        ...(title !== undefined ? { title } : {}),
        ...(expiresInMs !== undefined ? { expiresInMs } : {}),
      },
      'person',
    );
  });

  router.register('share/update', (p, ctx: BridgeContext) => {
    const params = asObject(p);
    const title = optionalString(p, 'title');
    const update: ShareUpdateParams = {
      shareId: requireString(p, 'shareId'),
      ...(title !== undefined ? { title } : {}),
    };
    // `null` makes the link permanent; absent keeps its expiry.
    if (params['expiresInMs'] === null) update.expiresInMs = null;
    else if (params['expiresInMs'] !== undefined) {
      const value = params['expiresInMs'];
      if (typeof value !== 'number')
        throw RpcError.invalidParams("'expiresInMs' must be a number or null");
      update.expiresInMs = value;
    }
    return ctx.shares.update(update);
  });

  router.register('share/revoke', (p, ctx: BridgeContext) =>
    ctx.shares.revoke(requireString(p, 'shareId')),
  );
}
