/**
 * The push gateway's only upstream: Firebase Cloud Messaging's HTTP v1 API,
 * authorized with the publisher's service account (a Worker secret). One
 * OAuth2 access token is minted from a JWT signed with the account's RSA key
 * and reused until shortly before it expires; one `fetch` sends each message.
 *
 * The message carries the sealed payload as data and nothing the gateway
 * could read: data-only on Android (the app's background handler opens it and
 * shows the notification), and on iOS an alert with fixed generic text plus
 * `mutable-content`, so the app can replace that text with the opened payload.
 */
import {
  PUSH_DATA_KEYS,
  PUSH_GATEWAY_IOS_ALERT,
  PUSH_SEAL_VERSION,
  type PushGatewayRequest,
} from '@uxnan/shared/push';

/** The fields of a Firebase service account JSON the gateway uses. */
export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
}

/** What happened to one message. */
export type FcmOutcome =
  | { kind: 'sent' }
  /** The token is gone (app uninstalled, token rotated, another project's). */
  | { kind: 'unregistered' }
  /** FCM failed or refused for a reason that is not the token's. */
  | { kind: 'failed'; status: number };

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
/** A token is refreshed this long before Google says it expires. */
const TOKEN_MARGIN_MS = 5 * 60_000;
/** Default time a push waits for an offline phone: one day. */
export const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

/** Read the service-account secret, or `null` when it is absent or not one. */
export function parseServiceAccount(raw: string | undefined): ServiceAccount | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const projectId = value['project_id'];
    const clientEmail = value['client_email'];
    const privateKeyPem = value['private_key'];
    if (
      typeof projectId !== 'string' ||
      !/^[a-z0-9-]{4,64}$/.test(projectId) ||
      typeof clientEmail !== 'string' ||
      !clientEmail.includes('@') ||
      typeof privateKeyPem !== 'string' ||
      !privateKeyPem.includes('PRIVATE KEY')
    ) {
      return null;
    }
    return { projectId, clientEmail, privateKeyPem };
  } catch {
    return null;
  }
}

/**
 * The HTTP v1 message for one request, at the gateway's clock [nowMs] (APNs
 * wants an absolute expiry). The sealed bytes ride as data on both platforms;
 * a `silent` request is a background push on iOS, with no alert.
 */
export function fcmMessage(request: PushGatewayRequest, nowMs: number): Record<string, unknown> {
  const ttl = request.ttl ?? DEFAULT_TTL_SECONDS;
  const data = {
    [PUSH_DATA_KEYS.version]: String(PUSH_SEAL_VERSION),
    [PUSH_DATA_KEYS.sealed]: request.ciphertext,
  };
  if (request.platform === 'android') {
    return {
      message: {
        token: request.token,
        data,
        android: {
          // High priority: the background handler must run promptly to show it.
          priority: 'HIGH',
          ttl: `${ttl}s`,
          ...(request.collapseKey ? { collapse_key: request.collapseKey } : {}),
        },
      },
    };
  }
  if (request.silent) {
    return {
      message: {
        token: request.token,
        data,
        apns: {
          headers: {
            'apns-push-type': 'background',
            // Apple requires priority 5 for a background push.
            'apns-priority': '5',
            'apns-expiration': String(ttl === 0 ? 0 : Math.floor(nowMs / 1000) + ttl),
            ...(request.collapseKey ? { 'apns-collapse-id': request.collapseKey } : {}),
          },
          payload: { aps: { 'content-available': 1 } },
        },
      },
    };
  }
  return {
    message: {
      token: request.token,
      data,
      apns: {
        headers: {
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'apns-expiration': String(ttl === 0 ? 0 : Math.floor(nowMs / 1000) + ttl),
          ...(request.collapseKey ? { 'apns-collapse-id': request.collapseKey } : {}),
        },
        payload: {
          aps: {
            alert: { title: PUSH_GATEWAY_IOS_ALERT.title, body: PUSH_GATEWAY_IOS_ALERT.body },
            'mutable-content': 1,
            sound: 'default',
          },
        },
      },
    },
  };
}

interface CachedToken {
  account: string;
  token: string;
  expiresAt: number;
}

/** Sends messages for one service account, keeping its access token warm. */
export class FcmClient {
  readonly #account: ServiceAccount;
  readonly #fetch: FetchLike;
  readonly #now: () => number;
  #cached: CachedToken | undefined;
  #key: ReturnType<typeof crypto.subtle.importKey> | undefined;

  constructor(account: ServiceAccount, options: { fetch?: FetchLike; now?: () => number } = {}) {
    this.#account = account;
    this.#fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.#now = options.now ?? Date.now;
  }

  /** Send one request; a stale access token is replaced once. */
  async send(request: PushGatewayRequest): Promise<FcmOutcome> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.#accessToken();
      let res: Response;
      try {
        res = await this.#fetch(
          `https://fcm.googleapis.com/v1/projects/${this.#account.projectId}/messages:send`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify(fcmMessage(request, this.#now())),
          },
        );
      } catch {
        return { kind: 'failed', status: 0 };
      }
      if (res.ok) return { kind: 'sent' };
      if (res.status === 401 && attempt === 0) {
        this.#cached = undefined;
        continue;
      }
      return classifyFailure(res.status, await res.json().catch(() => ({})));
    }
    return { kind: 'failed', status: 401 };
  }

  async #accessToken(): Promise<string> {
    const now = this.#now();
    const cached = this.#cached;
    if (cached && cached.account === this.#account.clientEmail && cached.expiresAt > now) {
      return cached.token;
    }
    const iat = Math.floor(now / 1000);
    const assertion = await this.#jwt({
      iss: this.#account.clientEmail,
      scope: FCM_SCOPE,
      aud: TOKEN_URL,
      iat,
      exp: iat + 3600,
    });
    const res = await this.#fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${assertion}`,
    });
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (!res.ok || typeof body.access_token !== 'string') {
      throw new Error(`Google refused the service account (${res.status})`);
    }
    const lifetime = typeof body.expires_in === 'number' ? body.expires_in * 1000 : 3_600_000;
    this.#cached = {
      account: this.#account.clientEmail,
      token: body.access_token,
      expiresAt: now + Math.max(0, lifetime - TOKEN_MARGIN_MS),
    };
    return body.access_token;
  }

  async #jwt(claims: Record<string, unknown>): Promise<string> {
    this.#key ??= crypto.subtle.importKey(
      'pkcs8',
      pemToDer(this.#account.privateKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const unsigned = `${base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64Url(JSON.stringify(claims))}`;
    const sig = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      await this.#key,
      new TextEncoder().encode(unsigned),
    );
    return `${unsigned}.${base64Url(new Uint8Array(sig))}`;
  }
}

/**
 * A refused message: the token's fault (`UNREGISTERED`, `SENDER_ID_MISMATCH`,
 * or a 400 `INVALID_ARGUMENT` naming the registration token) or anything
 * else — FCM names the reason in `error.details[].errorCode`.
 */
export function classifyFailure(status: number, body: unknown): FcmOutcome {
  const error = (body as { error?: { status?: unknown; message?: unknown; details?: unknown } })
    ?.error;
  const codes = new Set<string>();
  if (typeof error?.status === 'string') codes.add(error.status);
  if (Array.isArray(error?.details)) {
    for (const detail of error.details as { errorCode?: unknown }[]) {
      if (typeof detail?.errorCode === 'string') codes.add(detail.errorCode);
    }
  }
  const message = typeof error?.message === 'string' ? error.message.toLowerCase() : '';
  if (codes.has('UNREGISTERED') || codes.has('SENDER_ID_MISMATCH')) {
    return { kind: 'unregistered' };
  }
  if (status === 400 && codes.has('INVALID_ARGUMENT') && message.includes('registration token')) {
    return { kind: 'unregistered' };
  }
  return { kind: 'failed', status };
}

function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out.buffer;
}

function base64Url(data: string | Uint8Array): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
