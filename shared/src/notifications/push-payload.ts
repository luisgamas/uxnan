/**
 * What a background push carries to the phone, sealed so that only the phone
 * can read it (architecture/02a §5.9.5, §5.10.2).
 *
 * At `notifications/register` the phone hands its bridge, over the E2EE
 * session, its FCM/APNs token and the public half of an X25519 **push key**
 * whose private half never leaves the phone's secure storage. For each event
 * the bridge seals a {@link SealedPushPayload} to that key — a fresh X25519 key
 * pair per push, HKDF-SHA256, AES-256-GCM, the primitives of the E2EE session
 * and nothing else — and sends only the sealed bytes through the push gateway.
 * The gateway, FCM, APNs and Cloudflare carry ciphertext and a token; the
 * phone opens it in its background handler and shows the notification itself.
 *
 * Wire form of the sealed bytes (base64, standard alphabet, padded):
 *
 *   version (1) | ephemeral X25519 public key (32) | nonce (12) | ciphertext | GCM tag (16)
 *
 *   shared = X25519(ephemeralPrivate, phonePushPublic)   (all-zero → refuse)
 *   key    = HKDF-SHA256(ikm = shared, salt = ephemeralPublic || phonePushPublic,
 *                        info = "uxnan-push-v1", length = 32)
 *   aad    = version || ephemeralPublic
 *   plaintext = UTF-8 JSON of a SealedPushPayload
 *
 * Runtime-agnostic (no Node built-ins, no Ajv) so the push gateway Worker can
 * bundle it. The phone mirrors it in Dart (`sealed_push.dart`).
 */

/** Push platform of a phone's FCM/APNs registration (`notifications/register`). */
export type PushPlatform = 'ios' | 'android';

/** Version byte that opens every sealed push. */
export const PUSH_SEAL_VERSION = 1;

/** HKDF `info` of a sealed push's key — distinct from the session's `uxnan-e2ee-v1`. */
export const PUSH_SEAL_INFO = 'uxnan-push-v1';

/** Bytes of an X25519 push key (public or private). */
export const PUSH_KEY_BYTES = 32;

/** Nonce bytes of the AES-256-GCM seal. */
export const PUSH_SEAL_NONCE_BYTES = 12;

/** GCM tag bytes. */
export const PUSH_SEAL_TAG_BYTES = 16;

/** Bytes a seal adds around the plaintext: version, ephemeral key, nonce, tag. */
export const PUSH_SEAL_OVERHEAD_BYTES =
  1 + PUSH_KEY_BYTES + PUSH_SEAL_NONCE_BYTES + PUSH_SEAL_TAG_BYTES;

/**
 * Longest sealed push, as the base64 text the gateway receives. FCM caps a
 * data message at 4 KiB; this leaves room for the token and the field names.
 */
export const PUSH_MAX_SEALED_CHARS = 3072;

/** Longest plaintext (UTF-8 bytes of the JSON) that seals within {@link PUSH_MAX_SEALED_CHARS}. */
export const PUSH_MAX_PLAINTEXT_BYTES =
  Math.floor((PUSH_MAX_SEALED_CHARS / 4) * 3) - PUSH_SEAL_OVERHEAD_BYTES;

/** Longest preview a payload carries, in characters (the bridge trims it). */
export const PUSH_PREVIEW_MAX_CHARS = 240;

/** Longest label (thread title, agent, project) a payload carries, in characters. */
export const PUSH_LABEL_MAX_CHARS = 80;

/** The keys of the FCM data map a sealed push travels in. */
export const PUSH_DATA_KEYS = {
  /** The seal version, as a decimal string. */
  version: 'v',
  /** The sealed bytes, base64. */
  sealed: 'c',
} as const;

/**
 * What a push is about:
 * - `turnCompleted` / `turnError` — a turn ended;
 * - `approval` / `question` — an agent is waiting on the person (one per request);
 * - `resolved` — that request was answered or withdrawn anywhere: the phone
 *   takes its notification back and shows nothing.
 */
export type PushEventKind = 'turnCompleted' | 'turnError' | 'approval' | 'question' | 'resolved';

const PUSH_EVENT_KINDS: readonly PushEventKind[] = [
  'turnCompleted',
  'turnError',
  'approval',
  'question',
  'resolved',
];

/** The plaintext of a sealed push. Only the phone ever reads it. */
export interface SealedPushPayload {
  v: 1;
  /** Random id (32 lowercase hex): the phone shows a given push once. */
  id: string;
  kind: PushEventKind;
  threadId: string;
  /** The turn it is about (absent on `resolved`). */
  turnId?: string;
  /** The approval or question id (`approval`, `question`, `resolved`). */
  requestId?: string;
  /** The conversation's title. */
  title?: string;
  /** The agent's display name. */
  agent?: string;
  /** The project's name. */
  project?: string;
  /**
   * A short preview: the reply's opening, the error, the approval's action or
   * the question. At most {@link PUSH_PREVIEW_MAX_CHARS} characters.
   */
  preview?: string;
}

/** Whether `value` is an X25519 public key as lowercase hex (64 characters). */
export function isPushPublicKeyHex(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

/** Whether `value` is a push event kind. */
export function isPushEventKind(value: unknown): value is PushEventKind {
  return typeof value === 'string' && (PUSH_EVENT_KINDS as readonly string[]).includes(value);
}

/**
 * Read an opened payload, or `null` when it is not a {@link SealedPushPayload}
 * this version understands. Unknown fields are dropped; labels and the preview
 * are cut to their limits.
 */
export function parseSealedPushPayload(value: unknown): SealedPushPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (v['v'] !== 1) return null;
  if (typeof v['id'] !== 'string' || !/^[0-9a-f]{32}$/.test(v['id'])) return null;
  if (!isPushEventKind(v['kind'])) return null;
  if (typeof v['threadId'] !== 'string' || v['threadId'].length === 0) return null;
  const kind = v['kind'];
  const turnId = optionalText(v['turnId']);
  const requestId = optionalText(v['requestId']);
  if (turnId === null || requestId === null) return null;
  const needsRequest = kind === 'approval' || kind === 'question' || kind === 'resolved';
  if (needsRequest && requestId === undefined) return null;
  if (kind !== 'resolved' && turnId === undefined) return null;
  const out: SealedPushPayload = { v: 1, id: v['id'], kind, threadId: v['threadId'] };
  if (turnId !== undefined) out.turnId = turnId;
  if (requestId !== undefined) out.requestId = requestId;
  for (const [field, max] of [
    ['title', PUSH_LABEL_MAX_CHARS],
    ['agent', PUSH_LABEL_MAX_CHARS],
    ['project', PUSH_LABEL_MAX_CHARS],
    ['preview', PUSH_PREVIEW_MAX_CHARS],
  ] as const) {
    const text = optionalText(v[field]);
    if (text === null) return null;
    if (text !== undefined) out[field] = clipText(text, max);
  }
  return out;
}

/**
 * Cut `text` to at most `max` characters (code points, so a surrogate pair is
 * never split), ending with `…` when it was longer.
 */
export function clipText(text: string, max: number): string {
  const points = Array.from(text);
  if (points.length <= max) return text;
  return `${points.slice(0, Math.max(0, max - 1)).join('')}…`;
}

/** `undefined` when absent or empty, `null` when present but not a string. */
function optionalText(value: unknown): string | undefined | null {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return null;
  return value.length === 0 ? undefined : value;
}
