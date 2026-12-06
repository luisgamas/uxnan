/**
 * Shared links (`share/*`, architecture/02a §5.10.4): an artifact — an agent
 * view, an HTML file or a Markdown file — published as a link anyone can open
 * in a browser, end-to-end encrypted, on the user's own relay Worker.
 *
 * The bridge owns the capability: it reads the artifact, seals it with a key
 * only the link carries (`relay/share-protocol.ts`), uploads the ciphertext and
 * keeps the record. The desktop, the phone and the CLI ask it; an agent can
 * publish only through the bridge's MCP tool ({@link SHARE_TOOL_NAME}), and
 * only while the person allows it (`BridgeSettings.agentSharing`).
 *
 * Anyone with the full link can read the artifact: the key is in its fragment.
 * The Worker never receives the key, so neither it nor Cloudflare can.
 */

/** The MCP tool an agent calls to publish a share (offered only when allowed). */
export const SHARE_TOOL_NAME = 'share_publish';

/** The most shares a bridge keeps at once; revoke some to publish more. */
export const SHARE_MAX_RECORDS = 500;

/** The longest share title, in characters (longer ones are cut). */
export const SHARE_MAX_TITLE_LENGTH = 120;

/** Lifetimes a new link may have, in days; `null` = until revoked. */
export const SHARE_LIFETIME_DAYS = [1, 7, 30, null] as const;

/** One of {@link SHARE_LIFETIME_DAYS}. */
export type ShareLifetimeDays = (typeof SHARE_LIFETIME_DAYS)[number];

/** What `BridgeSettings.shareLifetimeDays` is until someone changes it. */
export const DEFAULT_SHARE_LIFETIME_DAYS: ShareLifetimeDays = 30;

/** Whether [value] is one of {@link SHARE_LIFETIME_DAYS}. */
export function isShareLifetimeDays(value: unknown): value is ShareLifetimeDays {
  return (SHARE_LIFETIME_DAYS as readonly unknown[]).includes(value);
}

/** A lifetime in days as the `expiresInMs` a publish carries (`null`: never). */
export function shareLifetimeMs(days: ShareLifetimeDays): number | null {
  return days === null ? null : days * 86_400_000;
}

/** What a share was made from, as `share/create` names it. */
export type ShareSourceParams =
  /** An agent view the bridge stored (`view/read`). */
  | { viewId: string }
  /** An `.html`/`.htm` or `.md`/`.markdown` file inside [cwd]. */
  | { path: string; cwd: string };

/** What a share was made from, as the bridge records it. */
export type ShareSource =
  | { kind: 'view'; viewId: string }
  | { kind: 'file'; path: string; cwd: string };

/** How the artifact was turned into the page the link shows. */
export type ShareContentKind = 'view' | 'html' | 'markdown';

/** Who published it: a person on a client, or an agent through the MCP tool. */
export type SharePublisher = 'person' | 'agent';

/**
 * One shared link, as every client sees it. Times are ages (`…AgoMs`,
 * `expiresInMs`), never timestamps: clocks on two devices never agree.
 */
export interface ShareRecord {
  /** 32 lowercase hex characters. */
  shareId: string;
  title: string;
  source: ShareSource;
  kind: ShareContentKind;
  /**
   * The full link, key included — treat it like the artifact itself. Absent
   * when this PC can no longer rebuild it (the system keyring lost the share
   * master secret): the link still opens for whoever has it, and revoking it
   * still works.
   */
  url?: string;
  createdAgoMs: number;
  /** Since the last publish (`share/update` republishes under the same link). */
  updatedAgoMs: number;
  /** Absent: it never expires. */
  expiresInMs?: number;
  /** 1 on create, +1 on every republish. */
  revision: number;
  /** Size of the published HTML, in bytes (before sealing). */
  bytes: number;
  publishedBy: SharePublisher;
}

/**
 * Whether this bridge can publish right now:
 * - `ready`: its relay Worker serves shares;
 * - `no-relay`: no relay is set up — sharing uses the same Worker
 *   (`relay/setup`), so that is the one setup step;
 * - `update-needed`: the Worker in the account predates shares; `relay/update`
 *   deploys the one this bridge ships.
 */
export type ShareAvailability = 'ready' | 'no-relay' | 'update-needed';

export interface ShareCreateParams {
  source: ShareSourceParams;
  /** Defaults to the view's title or the file's name. */
  title?: string;
  /**
   * Delete the share this long after publishing (an age, ms; 1 second to 365
   * days); `null` keeps it until revoked. Absent: the bridge's default
   * lifetime (`BridgeSettings.shareLifetimeDays`).
   */
  expiresInMs?: number | null;
}

export interface ShareUpdateParams {
  shareId: string;
  /** A new title; absent keeps the current one. */
  title?: string;
  /**
   * A new lifetime counted from now; `null` makes it permanent; absent keeps
   * the current expiry.
   */
  expiresInMs?: number | null;
}

export interface ShareRevokeParams {
  shareId: string;
}

export interface ShareRevokeResult {
  shareId: string;
  /** `false` when the Worker no longer had it (expired, or already deleted). */
  deleted: boolean;
}

export interface ShareListResult {
  /** Newest first. */
  shares: ShareRecord[];
  availability: ShareAvailability;
  /** Whether agents may publish (`BridgeSettings.agentSharing`). */
  agentSharing: boolean;
}

/**
 * `stream/share/changed`: the whole list as `share/list` would answer now,
 * sent by the share store after the change is on disk.
 */
export type ShareChangedParams = ShareListResult;
