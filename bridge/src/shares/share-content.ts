/**
 * What a shared link shows: the artifact turned into one self-contained HTML
 * document (architecture/02a §5.10.4).
 *
 * - An agent view is shared as the page the bridge prepared for it — the
 *   same page the desktop and the phone render, with its no-network policy,
 *   base stylesheet and bootstrap.
 * - An HTML file is shared as written.
 * - A Markdown file is rendered to HTML here (GitHub-flavored Markdown) and
 *   dressed as a view page, so it reads like the app and follows the reader's
 *   light or dark theme.
 *
 * Files are read only inside the folder they are named in (the workspace's
 * path guard), and only these two kinds: nothing else becomes a link.
 */
import { readFile, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute } from 'node:path';
import { marked } from 'marked';
import {
  JsonRpcErrorCode,
  RpcError,
  SHARE_MAX_ARTIFACT_BYTES,
  isViewId,
  type ShareContentKind,
  type ShareSource,
  type ShareSourceParams,
} from '@uxnan/shared';
import { resolveWithinRoot } from '../workspace/path-guard.js';
import { prepareViewHtml } from '../views/view-store.js';

/** What the bridge reads views from. */
export interface ShareViewSource {
  read(viewId: string): Promise<{ title: string; html: string } | undefined>;
}

export interface ShareContent {
  source: ShareSource;
  kind: ShareContentKind;
  /** The title to use when the caller gives none. */
  defaultTitle: string;
  html: string;
  /** UTF-8 bytes of {@link html}. */
  bytes: number;
}

const HTML_EXTENSIONS = new Set(['.html', '.htm']);
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown']);

/** The source a client named, checked; throws `InvalidParams` otherwise. */
export function parseShareSource(value: unknown): ShareSource {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw RpcError.invalidParams('source must be { viewId } or { path, cwd }');
  }
  const source = value as Record<string, unknown>;
  if (source['viewId'] !== undefined) {
    if (!isViewId(source['viewId']) || source['path'] !== undefined) {
      throw RpcError.invalidParams('source.viewId must be a view id (32 hex characters)');
    }
    return { kind: 'view', viewId: source['viewId'] };
  }
  const path = source['path'];
  const cwd = source['cwd'];
  if (
    typeof path !== 'string' ||
    typeof cwd !== 'string' ||
    path.length === 0 ||
    path.length > 4096 ||
    cwd.length > 4096 ||
    !isAbsolute(cwd)
  ) {
    throw RpcError.invalidParams('source must be { viewId } or { path, cwd } with an absolute cwd');
  }
  return { kind: 'file', path, cwd };
}

/** Read [source] and turn it into the page its link shows. */
export async function readShareContent(
  source: ShareSource | ShareSourceParams,
  views: ShareViewSource,
  bootstrap: string,
): Promise<ShareContent> {
  const parsed = 'kind' in source ? source : parseShareSource(source);
  if (parsed.kind === 'view') {
    const view = await views.read(parsed.viewId);
    if (!view) {
      throw new RpcError(
        JsonRpcErrorCode.ResourceNotFound,
        'That view is no longer stored on this PC.',
      );
    }
    return finish(parsed, 'view', view.title, view.html);
  }
  const extension = extname(parsed.path).toLowerCase();
  const kind: ShareContentKind | undefined = HTML_EXTENSIONS.has(extension)
    ? 'html'
    : MARKDOWN_EXTENSIONS.has(extension)
      ? 'markdown'
      : undefined;
  if (!kind)
    throw RpcError.invalidParams('Only HTML (.html) and Markdown (.md) files can be shared.');
  const file = resolveWithinRoot(parsed.cwd, parsed.path);
  let size: number;
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    size = info.size;
  } catch {
    throw new RpcError(JsonRpcErrorCode.ResourceNotFound, `No such file: ${parsed.path}`);
  }
  if (size > SHARE_MAX_ARTIFACT_BYTES) throw tooLarge(size);
  const text = await readFile(file, 'utf8');
  if (text.includes('\u0000')) throw RpcError.invalidParams('That file is not text.');
  if (kind === 'html') return finish(parsed, kind, htmlTitle(text) ?? basename(parsed.path), text);
  return finish(
    parsed,
    kind,
    markdownTitle(text) ?? basename(parsed.path),
    renderMarkdownPage(text, bootstrap),
  );
}

/** A Markdown document as a standalone page in the agent views' design. */
export function renderMarkdownPage(markdown: string, bootstrap: string): string {
  const body = marked.parse(markdown, { gfm: true, async: false });
  return prepareViewHtml(
    `<style>${MARKDOWN_CSS}</style><main class="uxnan-md">${body}</main>`,
    bootstrap,
  );
}

function finish(
  source: ShareSource,
  kind: ShareContentKind,
  defaultTitle: string,
  html: string,
): ShareContent {
  const bytes = Buffer.byteLength(html, 'utf8');
  if (bytes > SHARE_MAX_ARTIFACT_BYTES) throw tooLarge(bytes);
  return { source, kind, defaultTitle, html, bytes };
}

function tooLarge(bytes: number): RpcError {
  const mib = (n: number): string => `${(n / (1024 * 1024)).toFixed(1)} MiB`;
  return RpcError.invalidParams(
    `That page is ${mib(bytes)}; a shared link holds at most ${mib(SHARE_MAX_ARTIFACT_BYTES)}.`,
  );
}

function htmlTitle(html: string): string | undefined {
  const match = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(html);
  const title = match?.[1]?.replace(/\s+/g, ' ').trim();
  return title ? decodeEntities(title) : undefined;
}

function markdownTitle(markdown: string): string | undefined {
  const match = /^#\s+(.+?)\s*#*\s*$/m.exec(markdown);
  return match?.[1]?.trim() || undefined;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Reading layout for a Markdown page; colors come from the view variables. */
const MARKDOWN_CSS = `.uxnan-md{max-width:760px;margin:0 auto;line-height:1.6;font-size:15px}
.uxnan-md img{max-width:100%;height:auto}
.uxnan-md pre{overflow:auto;padding:12px;border-radius:var(--border-radius-md,8px);background:var(--color-background-secondary)}
.uxnan-md :not(pre)>code{padding:1px 4px;border-radius:4px;background:var(--color-background-secondary)}
.uxnan-md table{border-collapse:collapse;display:block;overflow:auto}
.uxnan-md th,.uxnan-md td{border:1px solid var(--color-border-primary);padding:6px 10px}
.uxnan-md blockquote{margin:0;padding-left:12px;border-left:3px solid var(--color-border-primary);color:var(--color-text-secondary)}
.uxnan-md hr{border:0;border-top:1px solid var(--color-border-primary)}
.uxnan-md li:has(>input[type=checkbox]){list-style:none;margin-left:-1.2em}`;
