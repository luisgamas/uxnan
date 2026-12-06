/**
 * Bridge-control JSON-RPC handlers (desktop → bridge, and CLI introspection):
 * bridge/status, generatePairingQr, pairingCode, connectedPhones, trustedDevices,
 * removeTrustedDevice, disconnectPhone, update. They run against the live transport and
 * trust store: disconnecting or removing a phone closes its live connection.
 *
 * See uxnandesktop/architecture/02e-bridge-integration.md §4.4.
 */
import { JsonRpcErrorCode, RpcError } from '@uxnan/shared';
import type { BridgeContext } from '../bridge-context.js';
import type { HandlerRouter } from '../handler-router.js';
import { buildBridgeStatus } from '../bridge-status.js';

export function registerBridgeControlHandlers(router: HandlerRouter): void {
  router.register('bridge/status', (_params, ctx: BridgeContext) =>
    buildBridgeStatus({
      version: ctx.version,
      relayConnected: ctx.relayConnected(),
      lanEnabled: ctx.config.lanEnabled,
      activeSessions: ctx.sessions.count,
      startedAt: ctx.startedAt,
      now: ctx.now(),
      localControl: ctx.localControlActive(),
      activeTurns: ctx.agentManager.activeTurnCount(),
      host: ctx.host,
      clients: ctx.presence.list(),
      update: ctx.updater.snapshot(),
    }),
  );

  // Install the published version and restart on it (`self-update.ts`): answers
  // with the state entered, then the bridge stops and its service comes back.
  router.register('bridge/update', (_params, ctx: BridgeContext) => ctx.updater.apply());
  router.register('bridge/checkForUpdate', (_params, ctx: BridgeContext) => ctx.updater.check());

  // The payload of the running process, window armed — the same one `start`
  // prints — so a phone scanning a QR shown by Uxnan Desktop pairs over LAN.
  router.register('bridge/generatePairingQr', (_params, ctx: BridgeContext) =>
    ctx.pairingPayload(),
  );

  // The manual code of the running process, window armed — what `uxnan-bridge
  // code` prints. Only a client on this machine may read it: a phone that
  // could would be handing out enrollment to whoever holds it.
  router.register('bridge/pairingCode', (_params, ctx: BridgeContext, session) => {
    if (!session?.local) {
      throw new RpcError(
        JsonRpcErrorCode.AuthenticationRequired,
        'bridge/pairingCode is only accepted over the local control channel',
      );
    }
    return ctx.pairingCode();
  });

  router.register('bridge/connectedPhones', (_params, ctx: BridgeContext) => ctx.sessions.list());

  router.register('bridge/trustedDevices', (_params, ctx: BridgeContext) => ctx.trustStore.list());

  router.register('bridge/disconnectPhone', (params, ctx: BridgeContext) => {
    const deviceId = requireDeviceId(params);
    ctx.sessions.remove(deviceId);
    // Close its live connection; the outbound log stays so it can catch up if
    // it reconnects (it is still trusted).
    ctx.sessionRegistry.disconnect(deviceId);
    return null;
  });

  router.register('bridge/removeTrustedDevice', async (params, ctx: BridgeContext) => {
    const deviceId = requireDeviceId(params);
    // Revoke trust so the phone can no longer trusted-reconnect, and drop any
    // live session/sink so a currently-connected device is disconnected now.
    // Idempotent: removing an already-absent device is not an error (the phone
    // deletes locally first and calls this best-effort).
    await ctx.trustStore.remove(deviceId);
    ctx.sessions.remove(deviceId);
    // Forget (not just unregister): close its live connection — LAN, Tailscale
    // or relay — and drop the outbound catch-up log too: an untrusted device
    // has nothing left to catch up on.
    ctx.sessionRegistry.forget(deviceId);
    // Prune any push registration owned by this device so a revoked phone stops
    // receiving background push (it otherwise lingered until re-register/overwrite).
    ctx.pushService?.unregisterDevice(deviceId);
    return null;
  });
}

function requireDeviceId(params: unknown): string {
  if (
    params &&
    typeof params === 'object' &&
    'deviceId' in params &&
    typeof (params as { deviceId: unknown }).deviceId === 'string'
  ) {
    return (params as { deviceId: string }).deviceId;
  }
  throw RpcError.invalidParams('expected { deviceId: string }');
}
