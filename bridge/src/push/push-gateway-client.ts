/**
 * The bridge's side of the push gateway (`@uxnan/shared/push`): one signed
 * `POST /v1/push` per sealed push. Only the phone's token and ciphertext leave
 * this PC; the gateway cannot read what it forwards.
 *
 * Each request is signed with the bridge's Ed25519 identity over the route,
 * the gateway's host, a timestamp, a fresh nonce and the body's SHA-256. The
 * timestamp is this machine's clock plus the offset learned from the gateway:
 * when it answers `clockSkew` with its own `now`, the client keeps the
 * difference and signs the retry with it — two clocks never agree, so the
 * bridge never trusts its own alone.
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  PUSH_GATEWAY_HEADERS,
  PUSH_GATEWAY_PUSH_PATH,
  pushGatewayOrigin,
  pushSigningMessage,
  type PushGatewayError,
  type PushGatewayRequest,
} from '@uxnan/shared';
import type { FetchLike } from '../relay/cloudflare.js';

/**
 * The push gateway the published app's pushes go through, run by the app's
 * publisher with the app's Firebase credentials.
 *
 * FOR-HUMAN: the maintainer deploys the gateway once
 * (`relay/docs/push-gateway.md`) and puts its `https://…workers.dev` URL here.
 * Until then it is empty and background push is off with the reason
 * `noGateway` — nothing breaks (bridge/FOR-HUMAN.md → *Push gateway*).
 */
export const DEFAULT_PUSH_GATEWAY_URL = '';

/** What became of one push. */
export type PushDelivery =
  | 'delivered'
  /** The token is gone: the registration should be dropped. */
  | 'unregistered'
  /** Throttled by the gateway; this push is lost, later ones will pass. */
  | 'rateLimited'
  /** The gateway or the push service failed; this push is lost. */
  | 'failed';

/** Sends one sealed push. A seam so the push service can be tested without a gateway. */
export interface PushGatewaySender {
  send(request: PushGatewayRequest): Promise<PushDelivery>;
}

export interface PushGatewaySigner {
  publicKeyHex: string;
  /** Ed25519 signature (hex) of a UTF-8 message, with the bridge identity. */
  sign(message: string): string;
}

export interface PushGatewayClientOptions {
  /** The gateway's base URL (`https://…`; `http://` only on this machine). */
  url: string;
  signer: PushGatewaySigner;
  fetch?: FetchLike;
  /** This machine's clock (tests). */
  now?: () => number;
}

const SEND_TIMEOUT_MS = 15_000;

/** A gateway URL the bridge can post to, or `null` when the value is not one. */
export function resolvePushGatewayUrl(url: string | undefined): string | null {
  const value = (url ?? DEFAULT_PUSH_GATEWAY_URL).trim();
  return value.length === 0 ? null : pushGatewayOrigin(value);
}

export class PushGatewayClient implements PushGatewaySender {
  readonly #origin: string;
  readonly #host: string;
  readonly #signer: PushGatewaySigner;
  readonly #fetch: FetchLike;
  readonly #now: () => number;
  /** Gateway clock minus ours, learned from a `clockSkew` answer. */
  #offsetMs = 0;

  constructor(options: PushGatewayClientOptions) {
    const origin = pushGatewayOrigin(options.url);
    if (!origin) throw new Error('the push gateway URL must be https:// (http:// only locally)');
    this.#origin = origin;
    this.#host = new URL(origin).host;
    this.#signer = options.signer;
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.#now = options.now ?? Date.now;
  }

  /** The gateway this client posts to. */
  get origin(): string {
    return this.#origin;
  }

  async send(request: PushGatewayRequest): Promise<PushDelivery> {
    const body = JSON.stringify(request);
    const bodySha256 = createHash('sha256').update(body).digest('hex');
    for (let attempt = 0; attempt < 2; attempt++) {
      const timestamp = this.#now() + this.#offsetMs;
      const nonce = randomBytes(16).toString('hex');
      const sig = this.#signer.sign(
        pushSigningMessage({
          host: this.#host,
          key: this.#signer.publicKeyHex,
          timestamp,
          nonce,
          bodySha256,
        }),
      );
      let res: Response;
      try {
        res = await this.#fetch(`${this.#origin}${PUSH_GATEWAY_PUSH_PATH}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [PUSH_GATEWAY_HEADERS.key]: this.#signer.publicKeyHex,
            [PUSH_GATEWAY_HEADERS.timestamp]: String(timestamp),
            [PUSH_GATEWAY_HEADERS.nonce]: nonce,
            [PUSH_GATEWAY_HEADERS.sig]: sig,
          },
          body,
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
      } catch {
        return 'failed';
      }
      if (res.ok) return 'delivered';
      const answer = (await res.json().catch(() => ({}))) as Partial<PushGatewayError>;
      if (answer.error === 'clockSkew' && typeof answer.now === 'number' && attempt === 0) {
        this.#offsetMs = answer.now - this.#now();
        continue;
      }
      if (answer.error === 'unregistered' || res.status === 410) return 'unregistered';
      if (answer.error === 'rateLimited' || res.status === 429) return 'rateLimited';
      return 'failed';
    }
    return 'failed';
  }
}
