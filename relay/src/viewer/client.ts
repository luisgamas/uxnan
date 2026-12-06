/**
 * The viewer page's script (bundled by `scripts/build.mjs` into the Worker,
 * served at `SHARE_VIEWER_SCRIPT_PATH`). It reads the share id from the path
 * and the key from the fragment, fetches the sealed body from this Worker,
 * opens it with `openSharePayload` — the same function the bridge's tests
 * prove against what it seals — and hands the page to the sandboxed frame.
 *
 * The key never leaves this page: it is not in any request (a fragment is
 * never sent), the page sends no referrer, and the frame is a different,
 * opaque origin that cannot read this page's URL.
 *
 * The frame speaks the agent-view host protocol to this page, so a shared
 * view behaves as in the app where it can: it gets the reader's light or
 * dark theme, and its links open in a new tab. What only the app can do —
 * put a message in a composer, take notes on the page — is not offered.
 */
import {
  SHARE_FRAME_PATH,
  decodeShareKey,
  isShareId,
  openSharePayload,
  shareContentPath,
} from '@uxnan/shared/relay';

const statusEl = document.getElementById('share-status');
const titleEl = document.getElementById('share-title');
const mainEl = document.getElementById('share-main');

function fail(message: string): void {
  if (titleEl) titleEl.textContent = 'Shared page';
  if (statusEl) statusEl.textContent = message;
  document.documentElement.dataset['shareState'] = 'error';
}

function theme(): 'light' | 'dark' {
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function hostContext(): Record<string, unknown> {
  return {
    theme: theme(),
    styles: { variables: {} },
    displayMode: 'inline',
    platform: 'web',
    locale: navigator.language,
  };
}

function openLink(raw: unknown): void {
  if (typeof raw !== 'string') return;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return;
    window.open(url.href, '_blank', 'noopener,noreferrer');
  } catch {
    // not a URL
  }
}

function mount(html: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.title = titleEl?.textContent ?? 'Shared page';
  frame.src = SHARE_FRAME_PATH;
  const reply = (id: unknown, body: Record<string, unknown>): void => {
    frame.contentWindow?.postMessage({ jsonrpc: '2.0', id, ...body }, '*');
  };
  addEventListener('message', (event) => {
    if (event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object')
      return;
    const data = event.data as Record<string, unknown>;
    if (data['type'] === 'uxnan-share/ready') {
      frame.contentWindow?.postMessage({ type: 'uxnan-share/render', html }, '*');
      document.documentElement.dataset['shareState'] = 'shown';
      return;
    }
    if (data['jsonrpc'] !== '2.0' || typeof data['method'] !== 'string') return;
    const params = (data['params'] ?? {}) as Record<string, unknown>;
    switch (data['method']) {
      case 'ui/initialize':
        reply(data['id'], { result: { hostContext: hostContext() } });
        return;
      case 'ui/open-link':
        openLink(params['url']);
        if (data['id'] !== undefined) reply(data['id'], { result: {} });
        return;
      case 'ui/message':
        reply(data['id'], {
          error: { code: -32601, message: 'Not available on a shared page.' },
        });
        return;
      default:
        // Size reports, logs and notes need no answer here.
        return;
    }
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    frame.contentWindow?.postMessage(
      { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: hostContext() },
      '*',
    );
  });
  mainEl?.replaceChildren(frame);
}

async function main(): Promise<void> {
  const shareId = location.pathname.split('/')[2];
  const key = decodeShareKey(location.hash.slice(1));
  if (!isShareId(shareId)) return fail('This is not a shared page address.');
  if (!key) {
    return fail(
      'This link is incomplete. The part after # is the key that opens the page — ask for the whole link.',
    );
  }
  let response: Response;
  try {
    response = await fetch(shareContentPath(shareId), {
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    return fail('The page could not be loaded. Check the connection and reload.');
  }
  if (response.status === 404) {
    return fail('This shared page is no longer available: it expired or its owner took it down.');
  }
  if (!response.ok) return fail('The page could not be loaded right now. Try again later.');
  const sealed = new Uint8Array(await response.arrayBuffer());
  const started = performance.now();
  let payload: { title: string; html: string };
  try {
    payload = await openSharePayload(key, shareId, sealed);
  } catch {
    return fail("This link's key does not open the page. Check that the whole link was copied.");
  }
  document.documentElement.dataset['decryptMs'] = (performance.now() - started).toFixed(1);
  document.documentElement.dataset['sealedBytes'] = String(sealed.byteLength);
  document.title = payload.title || 'Shared page';
  if (titleEl) titleEl.textContent = payload.title || 'Shared page';
  mount(payload.html);
}

void main();
