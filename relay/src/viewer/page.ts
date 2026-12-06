/**
 * The static pages the Worker serves for a shared link. None of them carries
 * anything about a share: the page at `/s/<shareId>` is the same for every
 * link, and its script (`client.ts`) fetches the sealed body and opens it in
 * the browser with the key from the link's fragment.
 *
 * Two documents, two policies:
 * - the viewer page runs only the Worker's own script and stylesheet, may
 *   fetch only from this Worker and may frame only {@link SHARE_FRAME_PATH};
 * - the frame is where the artifact is drawn: sandboxed (`allow-scripts`
 *   only, so its origin is opaque — it cannot reach the viewer page, its URL
 *   or its key) and under the same no-network policy agent views get
 *   everywhere else: inline scripts and styles, `data:`/`blob:` media, no
 *   fetch, no frames, no forms.
 */
import {
  SHARE_FRAME_PATH,
  SHARE_VIEWER_SCRIPT_PATH,
  SHARE_VIEWER_STYLE_PATH,
} from '@uxnan/shared/relay';

/** Headers every share page carries. */
const COMMON_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
} as const;

const VIEWER_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  `frame-src 'self'`,
  "img-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** The policy an artifact runs under — the agent views' no-network policy. */
export const SHARE_FRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
  'sandbox allow-scripts',
].join('; ');

const VIEWER_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>Shared page</title>
<link rel="stylesheet" href="${SHARE_VIEWER_STYLE_PATH}">
<script src="${SHARE_VIEWER_SCRIPT_PATH}" defer></script>
</head>
<body>
<header class="bar">
<span class="title" id="share-title">Opening…</span>
<span class="note" title="This page was encrypted before it was uploaded. The key is the part of the link after #, which your browser never sends to the server.">End-to-end encrypted</span>
</header>
<main id="share-main"><p class="status" id="share-status" role="status">Decrypting…</p></main>
</body>
</html>
`;

const VIEWER_CSS = `:root{color-scheme:light dark;--bg:#ffffff;--fg:#171717;--muted:#5f5e5a;--line:#e5e4df;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
@media (prefers-color-scheme:dark){:root{--bg:#171717;--fg:#f0efec;--muted:#a9a8a1;--line:#2f2f2d}}
*{box-sizing:border-box}
html,body{height:100%;margin:0;background:var(--bg);color:var(--fg)}
body{display:flex;flex-direction:column}
.bar{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 16px;border-bottom:1px solid var(--line);font-size:14px}
.title{flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.note{flex:none;color:var(--muted);font-size:12px}
main{flex:1;display:flex;min-height:0}
iframe{flex:1;width:100%;border:0;background:var(--bg)}
.status{margin:auto;max-width:28rem;padding:24px;text-align:center;color:var(--muted);font-size:14px;line-height:1.5}
@media (max-width:420px){.note{display:none}}
`;

/**
 * The sandboxed frame: it waits for the artifact from the viewer page, writes
 * it in place of itself (the document keeps this response's policy), and —
 * when the artifact is not an agent view, which handles its own links — turns
 * link clicks into requests to the viewer page, which opens them in a new tab.
 */
const FRAME_HTML = `<!doctype html><meta charset="utf-8"><script>
addEventListener('message', function render(e) {
  if (e.source !== parent || !e.data || e.data.type !== 'uxnan-share/render' || typeof e.data.html !== 'string') return;
  removeEventListener('message', render);
  document.open();
  document.write(e.data.html);
  document.close();
  if (window.uxnan) return;
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest && ev.target.closest('a[href]');
    if (!a || (a.getAttribute('href') || '').charAt(0) === '#') return;
    ev.preventDefault();
    parent.postMessage({ jsonrpc: '2.0', method: 'ui/open-link', params: { url: a.href } }, '*');
  }, true);
});
parent.postMessage({ type: 'uxnan-share/ready' }, '*');
</script>`;

export function viewerPage(): Response {
  return new Response(VIEWER_HTML, {
    headers: {
      ...COMMON_HEADERS,
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': VIEWER_CSP,
      'x-frame-options': 'DENY',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}

export function viewerStyle(): Response {
  return new Response(VIEWER_CSS, {
    headers: { ...COMMON_HEADERS, 'content-type': 'text/css; charset=utf-8' },
  });
}

export function viewerScript(source: string): Response {
  return new Response(source, {
    headers: { ...COMMON_HEADERS, 'content-type': 'text/javascript; charset=utf-8' },
  });
}

export function framePage(): Response {
  return new Response(FRAME_HTML, {
    headers: {
      ...COMMON_HEADERS,
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': SHARE_FRAME_CSP,
    },
  });
}

/** Whether a path is one of the viewer's static resources. */
export function viewerResource(pathname: string): 'script' | 'style' | 'frame' | undefined {
  if (pathname === SHARE_VIEWER_SCRIPT_PATH) return 'script';
  if (pathname === SHARE_VIEWER_STYLE_PATH) return 'style';
  if (pathname === SHARE_FRAME_PATH) return 'frame';
  return undefined;
}
