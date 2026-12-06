/**
 * Deploys the push gateway into the PUBLISHER's Cloudflare account through the
 * REST API — no CLI. Run once by whoever publishes the app (or by a
 * self-builder with their own Firebase project), never by a user's bridge:
 *
 *   CLOUDFLARE_API_TOKEN=… npm run deploy:push-gateway -w uxnan-relay -- \
 *     --account <account id> --service-account <firebase-service-account.json>
 *
 * It uploads the bundle with its one Durable Object class, stores the Firebase
 * service account as the Worker secret `FCM_SERVICE_ACCOUNT`, enables
 * `workers.dev` and waits for `/v1/version` to answer. The token and the
 * service account are used for the calls and never printed, logged or
 * written anywhere; error text is Cloudflare's own, with the token cut out.
 */
import {
  PUSH_GATEWAY_COMPATIBILITY_DATE,
  PUSH_GATEWAY_VERSION_PATH,
  PUSH_GATEWAY_WORKER_NAME,
  type PushGatewayVersion,
} from '@uxnan/shared/push';
import { parseServiceAccount } from '../push-gateway/fcm.js';

const API = 'https://api.cloudflare.com/client/v4';
const MODULE_NAME = 'uxnan-push-gateway.js';
const LIMITS_BINDING = 'LIMITS';
const LIMITS_CLASS = 'PushLimiter';
const SECRET_NAME = 'FCM_SERVICE_ACCOUNT';
/** The Durable Object migration that creates {@link LIMITS_CLASS}. */
const MIGRATION_TAG = 'v1';

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface GatewayDeployTarget {
  /** 32 lowercase hex. */
  accountId: string;
  /** A token from the "Edit Cloudflare Workers" template. */
  apiToken: string;
  fetch?: FetchLike;
}

export interface GatewayDeployOptions {
  /** The built Worker (`dist/push-gateway/uxnan-push-gateway.js`). */
  bundle: string;
  /** The Firebase service account JSON; absent keeps the secret already set. */
  serviceAccountJson?: string;
  /** How long to wait for the new route to answer (default 60 s). */
  waitMs?: number;
  /** Delay between version probes (default 2 s). */
  pollMs?: number;
}

export interface GatewayDeployResult {
  /** `https://uxnan-push-gateway.<subdomain>.workers.dev` — the bridge's `pushGatewayUrl`. */
  url: string;
  /** Whether the deployed Worker reports holding usable credentials. */
  configured: boolean;
}

/** A deploy failure, phrased for the person running it. */
export class GatewayDeployError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GatewayDeployError';
  }
}

export async function deployPushGateway(
  target: GatewayDeployTarget,
  options: GatewayDeployOptions,
): Promise<GatewayDeployResult> {
  if (!/^[0-9a-f]{32}$/.test(target.accountId)) {
    throw new GatewayDeployError('The Cloudflare account id should be 32 hexadecimal characters.');
  }
  if (
    options.serviceAccountJson !== undefined &&
    !parseServiceAccount(options.serviceAccountJson)
  ) {
    throw new GatewayDeployError(
      'That file is not a Firebase service account (project_id, client_email and private_key are needed).',
    );
  }
  const subdomain = (await call<{ subdomain?: string }>(target, '/workers/subdomain'))?.subdomain;
  if (!subdomain) {
    throw new GatewayDeployError(
      'This account has no workers.dev subdomain yet. Open Workers & Pages once to choose one.',
    );
  }
  const scripts = await call<{ id?: string; migration_tag?: string }[]>(target, '/workers/scripts');
  const deployed = Array.isArray(scripts)
    ? scripts.find((s) => s.id === PUSH_GATEWAY_WORKER_NAME)
    : undefined;
  const metadata = {
    main_module: MODULE_NAME,
    compatibility_date: PUSH_GATEWAY_COMPATIBILITY_DATE,
    bindings: [
      { type: 'durable_object_namespace', name: LIMITS_BINDING, class_name: LIMITS_CLASS },
    ],
    // A redeploy must not drop the service account set earlier.
    keep_bindings: ['secret_text'],
    ...(deployed?.migration_tag === MIGRATION_TAG
      ? {}
      : { migrations: { new_tag: MIGRATION_TAG, new_sqlite_classes: [LIMITS_CLASS] } }),
  };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append(
    MODULE_NAME,
    new Blob([options.bundle], { type: 'application/javascript+module' }),
    MODULE_NAME,
  );
  await call(target, `/workers/scripts/${PUSH_GATEWAY_WORKER_NAME}`, { method: 'PUT', body: form });
  if (options.serviceAccountJson !== undefined) {
    await call(target, `/workers/scripts/${PUSH_GATEWAY_WORKER_NAME}/secrets`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: SECRET_NAME,
        text: options.serviceAccountJson,
        type: 'secret_text',
      }),
    });
  }
  await call(target, `/workers/scripts/${PUSH_GATEWAY_WORKER_NAME}/subdomain`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled: true, previews_enabled: false }),
  });
  const url = `https://${PUSH_GATEWAY_WORKER_NAME}.${subdomain}.workers.dev`;
  const version = await waitForVersion(target, url, options.waitMs ?? 60_000, options.pollMs);
  return { url, configured: version.configured };
}

/** Probe `/v1/version` until the new route answers as the gateway. */
async function waitForVersion(
  target: GatewayDeployTarget,
  url: string,
  waitMs: number,
  pollMs = 2_000,
): Promise<PushGatewayVersion> {
  const doFetch = target.fetch ?? ((u, init) => fetch(u, init));
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      const res = await doFetch(`${url}${PUSH_GATEWAY_VERSION_PATH}`);
      const body = (await res.json().catch(() => ({}))) as Partial<PushGatewayVersion>;
      if (res.ok && body.name === PUSH_GATEWAY_WORKER_NAME) return body as PushGatewayVersion;
    } catch {
      // A new workers.dev route takes a few seconds to resolve.
    }
    if (Date.now() >= deadline) {
      throw new GatewayDeployError(
        `The gateway was uploaded but ${url} did not answer yet. Try its ${PUSH_GATEWAY_VERSION_PATH} in a minute.`,
      );
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

async function call<T = unknown>(
  target: GatewayDeployTarget,
  path: string,
  init: RequestInit = {},
): Promise<T | undefined> {
  const doFetch = target.fetch ?? ((u, options) => fetch(u, options));
  let res: Response;
  try {
    res = await doFetch(`${API}/accounts/${target.accountId}${path}`, {
      ...init,
      headers: {
        ...((init.headers as Record<string, string>) ?? {}),
        authorization: `Bearer ${target.apiToken}`,
      },
    });
  } catch {
    throw new GatewayDeployError('Could not reach Cloudflare. Check the connection and try again.');
  }
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    result?: T;
    errors?: { message?: string }[];
  };
  if (res.ok && body.success !== false) return body.result;
  const detail = (body.errors ?? [])
    .map((e) => e.message)
    .filter((m): m is string => typeof m === 'string' && m.length > 0)
    .join('; ');
  const message =
    res.status === 401 || res.status === 403
      ? 'Cloudflare refused the API token. Create one with the "Edit Cloudflare Workers" template for this account.'
      : detail.length > 0
        ? `Cloudflare said: ${detail}`
        : `Cloudflare answered with an error (${res.status}).`;
  throw new GatewayDeployError(message.split(target.apiToken).join('[token]'));
}
