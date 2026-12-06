/**
 * The bridge's side of the share routes on its relay Worker
 * (`@uxnan/shared/relay` → share protocol): ask the share's Durable Object for
 * a one-time challenge, then send the signed write. Only sealed bytes and the
 * signature leave this PC; the key that opens them never does.
 */
import { createHash } from 'node:crypto';
import {
  SHARE_HEADERS,
  shareChallengePath,
  shareContentPath,
  shareSigningMessage,
  type ShareWriteOp,
} from '@uxnan/shared';
import type { FetchLike } from '../relay/cloudflare.js';

export interface ShareSigner {
  publicKeyHex: string;
  /** Ed25519 signature (hex) of a UTF-8 message, with the bridge identity. */
  sign(message: string): string;
}

/** A failure talking to the Worker, phrased for the person who sees it. */
export class ShareWorkerError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ShareWorkerError';
    this.status = status;
  }
}

/** How long one upload may take (10 MiB on a slow uplink). */
const WRITE_TIMEOUT_MS = 120_000;
const CHALLENGE_TIMEOUT_MS = 15_000;

export interface ShareWriteTarget {
  /** `https://…` origin of the Worker (no path). */
  origin: string;
  shareId: string;
  signer: ShareSigner;
  fetch?: FetchLike;
}

/** Publish (or replace) the sealed body of a share; resolves its revision on the Worker. */
export async function putShare(
  target: ShareWriteTarget,
  body: Uint8Array,
  expiresInMs?: number,
): Promise<{ revision: number }> {
  const res = await signedWrite(target, 'put', body, expiresInMs);
  const answer = (await res.json().catch(() => ({}))) as { revision?: unknown };
  return { revision: typeof answer.revision === 'number' ? answer.revision : 0 };
}

/**
 * Delete a share; `false` when the Worker no longer had it — or no longer
 * serves shared links at all (deleted, or replaced by an older one).
 */
export async function deleteShare(target: ShareWriteTarget): Promise<boolean> {
  try {
    await signedWrite(target, 'delete', undefined, undefined);
    return true;
  } catch (err) {
    if (err instanceof ShareWorkerError && (err.status === 404 || err.status === 426)) {
      return false;
    }
    throw err;
  }
}

/**
 * One signed write. A challenge can be lost when the Durable Object is
 * restarted between the two requests; one fresh attempt covers that.
 */
async function signedWrite(
  target: ShareWriteTarget,
  op: ShareWriteOp,
  body: Uint8Array | undefined,
  expiresInMs: number | undefined,
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const nonce = await challenge(target);
    const host = new URL(target.origin).host;
    const message = shareSigningMessage({
      op,
      host,
      shareId: target.shareId,
      nonce,
      bodySha256: body ? createHash('sha256').update(body).digest('hex') : '',
      ...(expiresInMs !== undefined ? { expiresInMs } : {}),
    });
    const res = await send(target, `${target.origin}${shareContentPath(target.shareId)}`, {
      method: op === 'put' ? 'PUT' : 'DELETE',
      headers: {
        [SHARE_HEADERS.key]: target.signer.publicKeyHex,
        [SHARE_HEADERS.nonce]: nonce,
        [SHARE_HEADERS.sig]: target.signer.sign(message),
        ...(expiresInMs !== undefined ? { [SHARE_HEADERS.expiresIn]: String(expiresInMs) } : {}),
        ...(body ? { 'content-type': 'application/octet-stream' } : {}),
      },
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
    if (res.ok) return res;
    if (res.status === 401 && attempt === 0) continue;
    throw await failure(res);
  }
}

async function challenge(target: ShareWriteTarget): Promise<string> {
  const res = await send(target, `${target.origin}${shareChallengePath(target.shareId)}`, {
    method: 'POST',
    signal: AbortSignal.timeout(CHALLENGE_TIMEOUT_MS),
  });
  // A Worker from before shared links has no share routes at all.
  if (res.status === 404) {
    throw new ShareWorkerError(
      'Your relay Worker predates shared links. Update the relay, then share again.',
      426,
    );
  }
  if (!res.ok) throw await failure(res);
  const nonce = ((await res.json().catch(() => ({}))) as { nonce?: unknown }).nonce;
  if (typeof nonce !== 'string' || !/^[0-9a-f]{64}$/.test(nonce)) {
    throw new ShareWorkerError('The relay Worker answered with something unexpected.', 502);
  }
  return nonce;
}

async function send(target: ShareWriteTarget, url: string, init: RequestInit): Promise<Response> {
  const doFetch = target.fetch ?? ((u, o) => fetch(u, o));
  try {
    return await doFetch(url, init);
  } catch {
    throw new ShareWorkerError(
      'Could not reach your relay Worker. Check the connection and try again.',
      0,
    );
  }
}

async function failure(res: Response): Promise<ShareWorkerError> {
  const detail = ((await res.json().catch(() => ({}))) as { error?: unknown }).error;
  if (res.status === 404)
    return new ShareWorkerError('The relay Worker does not have that link.', 404);
  if (res.status === 403) {
    return new ShareWorkerError(
      typeof detail === 'string' && detail.includes('another bridge')
        ? 'That link was published by another PC.'
        : 'Your relay Worker does not list this PC as a host. Update the relay from this PC.',
      403,
    );
  }
  if (res.status === 413) {
    return new ShareWorkerError('That page is too large for a shared link.', 413);
  }
  return new ShareWorkerError(
    typeof detail === 'string' && detail.length > 0 && detail.length < 200
      ? `Your relay Worker refused it: ${detail}.`
      : `Your relay Worker answered with an error (${res.status}).`,
    res.status,
  );
}
