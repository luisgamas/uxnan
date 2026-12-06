import { createServer, type IncomingMessage, type Server } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  BRIDGE_MCP_SERVER_NAME,
  SHARE_TOOL_NAME,
  UXNAN_CWD_HEADER,
  VIEW_BLOCK_TYPES,
  VIEW_CHECK_TOOL_NAME,
  VIEW_MAX_BLOCKS,
  VIEW_MAX_HEIGHT,
  VIEW_MIN_HEIGHT,
  VIEW_TOOL_NAME,
  type ShareCreateParams,
  type ShareRecord,
} from '@uxnan/shared';
import type { ViewStore } from './view-store.js';
import { describeViewLibraries } from './view-libraries.js';
import { viewCheckReport, viewFindings, type ViewRender, type ViewRenderer } from './view-check.js';

const BODY_LIMIT = 1536 * 1024;
/**
 * How an agent learns it can show a view — the tool's description and the
 * server's `instructions`, the channel every MCP client reads. They say WHEN
 * as a rule, not as an option: measured on 2026-10-08, a description that
 * only allowed a view ("when a chart … communicates better") got none from
 * Claude Code, Codex or OpenCode on an ordinary question about numbers, and
 * the person will never ask for the tool by name.
 */
export const VIEW_TOOL_DESCRIPTION = `Show the person an interactive page inline in this chat — on their desktop and on their phone. Use it, without being asked, whenever your answer compares options, plans, prices or products, or contains numbers to compare, a trend over time, a breakdown or proportion, a ranking, a schedule, a diagram or flow, a UI mockup, or anything you would otherwise put in a Markdown table: show it here instead of the table. The person sees the page, so keep your text to a sentence or two about what it means; do not describe the page or say where it is. A short list or a few sentences read fine as text and need no page. The person will not ask for it by name.

Give a short title (the app shows it above the page) and exactly one of blocks, html or path.

blocks (preferred for charts, numbers, tables, lists and comparisons): the content as data; Uxnan draws it in its own design, the same on every device and theme, so you only choose what to show. A list in reading order, the answer first (field? is optional):
- text {text}: short prose; **bold** and \`code\` only — no Markdown tables or # headings (use table, and a block's title).
- stats {items:[{label, value, detail?, trend?: up|down|flat, tone?}]}: 1-6 headline numbers.
- bar-chart {title?, unit?, items:[{label, value, baseline?, highlight?}], sort?: none|desc|asc, baselineLabel?, valueLabel?, better?: higher|lower}: horizontal bars to compare or rank; highlight the one that matters. For before/after give the old value as baseline, name both with baselineLabel/valueLabel and set better.
- line-chart {title?, unit?, labels:[x labels], series:[{name, values:[number or null, one per label]}]}: a trend over time, 1-6 series.
- breakdown {title?, unit?, items:[{label, value}]}: 2-6 parts of a whole, instead of a pie.
- table {title?, columns:[{label, format?: text|number|percent}], rows:[[one cell per column]], highlightRow?}: exact values.
- list {title?, style?: bullets|numbered|steps|checklist, items:[{title, detail?, status?: done|current|pending|failed}]}: steps, a plan, a schedule.
- callout {tone?: info|success|warning|danger, title?, text}: one important note.
- compare {options:[{title, subtitle?, highlight?, points:[{label, value}]}]}: 2-4 options side by side with the same point labels; highlight the recommended one.
- choices {prompt?, options:[{label, message?}]}: 1-6 follow-ups; a tap puts message (or label) in the person's composer.
tone is neutral, accent, success, warning or danger. Put units in unit, not in every value; keep labels short.

html or path: only for what blocks cannot draw — a diagram, a mockup, a custom interactive view. One self-contained HTML document (path: an HTML file in the working folder, better for long pages you will revise). The page has no network: no CDNs, fetch, remote fonts or images; inline everything (data: URIs are fine). Bundled libraries load with no network: ${describeViewLibraries()} — prefer inline SVG and HTML, which follow the theme by themselves; a canvas library only for thousands of points.
Layout: the page sits in a card under its title, as wide as the chat column (about 700px on a desktop, 340px on a phone), and already has the app's font at 14px, its background, 16px padding, and styled h1-h4, p, table, code, button and input. So do not repeat the title as a heading or banner, do not wrap the page in another card, border or background, use fluid widths and fixed pixel heights for charts, never 100vh, and make it work at 340px.
Colors: always var(--…), so it follows light and dark mode and matches the app; never invent hex colors. --color-background-primary, --color-background-secondary, --color-text-primary, --color-text-secondary, --color-border-primary, --color-ring-primary; status --color-background-info|success|warning|danger (soft fills) with --color-text-info|success|warning|danger (text and icons); data --color-chart-1 to --color-chart-6 (series in that order; 1 is the accent), --color-chart-muted, --color-chart-grid; --font-sans, --font-mono, --border-radius-sm|md|lg.
Charts: one accent (--color-chart-1) on what matters and --color-chart-muted for the rest; text and numbers in the text colors, never in a series color; 1px gridlines in --color-chart-grid; a legend for 2+ series; text at least 11px; no pie or 3D charts. A canvas chart reads its colors with getComputedStyle and redraws on the window event "uxnan-theme", sent when the theme changes.
Design, like the app around it: neutral surfaces separated by 1px hairlines (--color-border-primary), color only on data marks and small status icons; no colored stripe along one edge of a box, no tinted or gradient panels, no shadows, no emoji as icons, no uppercase headings.
Helpers: class num right-aligns tabular numbers; muted is secondary text; tag with data-tone="info|success|warning|danger" is a status pill.
Set height (html or path only) to the expected height in CSS pixels; blocks size themselves. The person can point at elements and send you notes about them; a button can propose a message with window.uxnan.sendMessage(text), which only fills their composer.`;

export const VIEW_CHECK_DESCRIPTION = `See a page before you show it: the same blocks, html or path you would give view_show (no title). Returns what would go wrong — what its no-network policy blocks, fixed colors that ignore the theme, heights that keep growing — and, when the person's desktop is connected, a screenshot of how it renders, its console errors and its height. Use it for any html page beyond a simple one, at width 360 too (a phone), fix what it reports, then call view_show. Nothing is shown to the person.`;

export const VIEW_SERVER_INSTRUCTIONS = `You are talking to a person through Uxnan, which shows your replies in a chat on their desktop and their phone. Uxnan can show interactive pages inside that chat with the view_show tool. Whenever your answer compares options, plans, prices or products, or contains numbers to compare, a trend, a breakdown, a ranking, a schedule, a diagram or a mockup — anything you would otherwise write as a Markdown table, a list of figures or ASCII art — show it with view_show instead, and keep the surrounding text short. Do this on your own: the person does not know the tool exists and will not ask for it by name. Send charts, figures, tables, lists and comparisons as blocks, which Uxnan draws in its own design; write HTML only for diagrams, mockups and custom views, styled with the host's theme variables (see the tool's description), and check those first with view_check, which shows you how they render.`;

/** `blocks` as both tools declare it. Each item's fields are in the tool's
 *  description and checked by `parseViewBlocks` on the call: a full schema
 *  per block type needs `oneOf`, which several agent CLIs drop or reject. */
const BLOCKS_SCHEMA = {
  type: 'array',
  minItems: 1,
  maxItems: VIEW_MAX_BLOCKS,
  description: 'The content as blocks Uxnan draws (see the tool description), in reading order.',
  items: {
    type: 'object',
    properties: { type: { type: 'string', enum: [...VIEW_BLOCK_TYPES] } },
    required: ['type'],
  },
} as const;

export const SHARE_TOOL_DESCRIPTION = `Publish a page as a link anyone can open in a browser, end-to-end encrypted on the person's own Cloudflare relay. Use it ONLY when the person asks you to share, publish or send a link to something — never on your own initiative. Give exactly one of viewId (a view you showed: the id in the uxnan-view:<id> marker of view_show's answer) or path (an .html or .md file in the working folder, at most 10 MiB), and a short title. expiresInDays makes the link stop working after that many days; leave it out to use the lifetime the person chose for new links in Uxnan (30 days unless they changed it). Anyone with the link can read the page, so never publish secrets, credentials or anything the person did not ask to share. The answer carries the link; give it to the person as it is. If this tool says publishing is not allowed, do not try again or work around it.`;

/** What the MCP server needs to offer {@link SHARE_TOOL_NAME}. */
export interface ShareTool {
  /** Whether the person allows agents to publish — checked on every list and call. */
  allowed(): boolean;
  publish(params: ShareCreateParams): Promise<ShareRecord>;
}

export interface ViewMcpHandle {
  url: string;
  token: string;
  close(): Promise<void>;
}
export async function startViewMcpServer(options: {
  store: ViewStore;
  /** Draws a page for `view_check`; absent or answering undefined: source checks only. */
  renderer?: ViewRenderer;
  /** Shared links: `share_publish` is listed only while it allows agents. */
  shares?: ShareTool;
}): Promise<ViewMcpHandle> {
  const token = randomBytes(32).toString('base64url');
  const server = createServer((req, res) => {
    void handle(req, res, token, options.store, options.renderer, options.shares);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('View MCP server did not bind to a TCP port');
  return { url: `http://127.0.0.1:${address.port}/mcp`, token, close: () => closeServer(server) };
}

async function handle(
  req: IncomingMessage,
  res: import('node:http').ServerResponse,
  token: string,
  store: ViewStore,
  renderer?: ViewRenderer,
  shares?: ShareTool,
): Promise<void> {
  if (req.method === 'GET' || req.method === 'DELETE') {
    res.writeHead(405, { Allow: 'POST' }).end();
    return;
  }
  if (req.method !== 'POST' || req.url !== '/mcp') {
    res.writeHead(404).end();
    return;
  }
  if (!authMatches(req.headers.authorization, token)) {
    res.writeHead(401).end();
    return;
  }
  let body: unknown;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    json(res, 400, { jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null });
    return;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    json(res, 400, rpcError(null, -32600, 'Invalid Request'));
    return;
  }
  const msg = body as Record<string, unknown>;
  const id = msg.id;
  const method = msg.method;
  if (typeof method !== 'string') {
    json(res, 400, rpcError(id, -32600, 'Invalid Request'));
    return;
  }
  if (method === 'notifications/initialized') {
    res.writeHead(202).end();
    return;
  }
  try {
    let result: unknown;
    switch (method) {
      case 'initialize': {
        const protocol = (msg.params as { protocolVersion?: unknown } | undefined)?.protocolVersion;
        result = {
          protocolVersion: typeof protocol === 'string' ? protocol : '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: BRIDGE_MCP_SERVER_NAME, version: '1.0.0' },
          instructions: VIEW_SERVER_INSTRUCTIONS,
        };
        break;
      }
      case 'ping':
        result = {};
        break;
      case 'tools/list':
        result = {
          tools: [
            {
              name: VIEW_TOOL_NAME,
              description: VIEW_TOOL_DESCRIPTION,
              inputSchema: {
                type: 'object',
                properties: {
                  title: {
                    type: 'string',
                    description: 'Short title shown above the inline page.',
                  },
                  blocks: BLOCKS_SCHEMA,
                  html: {
                    type: 'string',
                    description:
                      'Only for what blocks cannot draw: one self-contained HTML document.',
                  },
                  path: {
                    type: 'string',
                    description: 'HTML file path relative to the conversation working folder.',
                  },
                  height: {
                    type: 'integer',
                    minimum: VIEW_MIN_HEIGHT,
                    maximum: VIEW_MAX_HEIGHT,
                    description: 'html or path only: expected inline height in CSS pixels.',
                  },
                },
                // Exactly one of blocks/html/path is checked when the tool is called:
                // `oneOf`/`not` are keywords several agent CLIs drop or reject
                // when they translate an MCP schema for their model.
                required: ['title'],
              },
            },
            {
              name: VIEW_CHECK_TOOL_NAME,
              description: VIEW_CHECK_DESCRIPTION,
              inputSchema: {
                type: 'object',
                properties: {
                  blocks: BLOCKS_SCHEMA,
                  html: {
                    type: 'string',
                    description: 'The self-contained HTML document to check.',
                  },
                  path: {
                    type: 'string',
                    description: 'HTML file path relative to the conversation working folder.',
                  },
                  width: {
                    type: 'integer',
                    minimum: 240,
                    maximum: 1600,
                    description: 'Width to render at, CSS pixels (default 720).',
                  },
                },
              },
            },
            // Offered only while the person allows agents to publish; the call
            // checks again, since a list can be older than the setting.
            ...(shares?.allowed() ? [SHARE_TOOL] : []),
          ],
        };
        break;
      case 'tools/call':
        result = await callTool(msg.params, req, store, renderer, shares);
        break;
      default:
        json(res, 200, rpcError(id, -32601, `Method not found: ${method}`));
        return;
    }
    if (id === undefined) {
      res.writeHead(202).end();
      return;
    }
    json(res, 200, { jsonrpc: '2.0', id, result });
  } catch (error) {
    if (id === undefined) {
      res.writeHead(202).end();
      return;
    }
    json(res, 200, {
      jsonrpc: '2.0',
      id,
      result: {
        isError: true,
        content: [
          { type: 'text', text: error instanceof Error ? error.message : 'View creation failed.' },
        ],
      },
    });
  }
}

const SHARE_TOOL = {
  name: SHARE_TOOL_NAME,
  description: SHARE_TOOL_DESCRIPTION,
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short title the page shows.' },
      viewId: {
        type: 'string',
        description: 'The id of a view you showed (32 hex characters, from uxnan-view:<id>).',
      },
      path: {
        type: 'string',
        description: '.html or .md file path relative to the conversation working folder.',
      },
      expiresInDays: {
        type: 'integer',
        minimum: 1,
        maximum: 365,
        description:
          "Days until the link stops working; leave out for the person's default lifetime.",
      },
    },
    required: ['title'],
  },
} as const;

async function callTool(
  params: unknown,
  req: IncomingMessage,
  store: ViewStore,
  renderer?: ViewRenderer,
  shares?: ShareTool,
): Promise<unknown> {
  if (!params || typeof params !== 'object')
    throw new Error(
      'Invalid tool parameters. Provide title and exactly one of blocks, html or path.',
    );
  const p = params as Record<string, unknown>;
  if (p.name === VIEW_CHECK_TOOL_NAME) return checkView(p.arguments, req, store, renderer);
  if (p.name === SHARE_TOOL_NAME) return publishShare(p.arguments, req, shares);
  if (p.name !== VIEW_TOOL_NAME) throw new Error(`Unknown tool: ${String(p.name)}`);
  const a = p.arguments;
  if (!a || typeof a !== 'object')
    throw new Error('Provide title and exactly one of blocks, html or path.');
  const arg = a as Record<string, unknown>;
  if (
    typeof arg.title !== 'string' ||
    (arg.html !== undefined && typeof arg.html !== 'string') ||
    (arg.path !== undefined && typeof arg.path !== 'string') ||
    (arg.height !== undefined && (!Number.isInteger(arg.height) || typeof arg.height !== 'number'))
  )
    throw new Error(
      'Invalid arguments: title must be text, html/path must be text, and height must be an integer.',
    );
  const cwd = requestCwd(req);
  const { viewId, meta } = await store.create({
    title: arg.title,
    ...(arg.html !== undefined ? { html: arg.html } : {}),
    ...(arg.path !== undefined ? { path: arg.path } : {}),
    ...(arg.blocks !== undefined ? { blocks: arg.blocks } : {}),
    ...(arg.height !== undefined ? { height: arg.height as number } : {}),
    ...(cwd ? { cwd } : {}),
  });
  return {
    content: [
      {
        type: 'text',
        text: `Shown to the person inline in the chat as "${meta.title}" — on the desktop and on the phone. They see it now: reply with only what it does not already say, in a sentence or two; do not repeat its figures or say where it is. uxnan-view:${viewId}`,
      },
    ],
  };
}
/** `share_publish`: a view or a file in the conversation's folder, as a link. */
async function publishShare(
  args: unknown,
  req: IncomingMessage,
  shares: ShareTool | undefined,
): Promise<unknown> {
  if (!shares?.allowed()) {
    throw new Error(
      'The person has not allowed agents to publish shared links on this PC. Do not try again: tell them they can share it themselves, or allow agents to publish in Uxnan settings.',
    );
  }
  const arg = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  const days = arg.expiresInDays;
  if (
    typeof arg.title !== 'string' ||
    (arg.viewId !== undefined && typeof arg.viewId !== 'string') ||
    (arg.path !== undefined && typeof arg.path !== 'string') ||
    (days !== undefined &&
      (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 365))
  )
    throw new Error(
      'Invalid arguments: title must be text, viewId/path text, and expiresInDays a whole number from 1 to 365.',
    );
  if ((arg.viewId === undefined) === (arg.path === undefined))
    throw new Error('Provide exactly one of viewId or path.');
  let source: ShareCreateParams['source'];
  if (arg.viewId !== undefined) source = { viewId: arg.viewId as string };
  else {
    const cwd = requestCwd(req);
    if (!cwd)
      throw new Error('A working folder is required to share a file; share a view instead.');
    source = { path: arg.path as string, cwd };
  }
  const share = await shares.publish({
    source,
    title: arg.title,
    ...(days !== undefined ? { expiresInMs: (days as number) * 24 * 60 * 60_000 } : {}),
  });
  const until =
    share.expiresInMs === undefined
      ? 'until the person revokes it'
      : `for ${Math.round(share.expiresInMs / (24 * 60 * 60_000))} day(s), or until the person revokes it`;
  return {
    content: [
      {
        type: 'text',
        text: `Published "${share.title}": ${share.url ?? '(see Shared links in Uxnan)'}\nAnyone with this link can open it ${until}. The person also finds it, and can revoke it, under Shared links in Uxnan.`,
      },
    ],
  };
}

/** The conversation's folder, from the request's `x-uxnan-cwd` header. */
function requestCwd(req: IncomingMessage): string | undefined {
  const value = req.headers[UXNAN_CWD_HEADER];
  if (typeof value !== 'string') return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    throw new Error(
      'The conversation working folder header was invalid; provide html instead of path.',
    );
  }
}

/** `view_check`: the page prepared as `view_show` would, its source checked,
 *  and — when a desktop can draw it — rendered. Nothing is stored or shown. */
async function checkView(
  args: unknown,
  req: IncomingMessage,
  store: ViewStore,
  renderer?: ViewRenderer,
): Promise<unknown> {
  const arg = (args && typeof args === 'object' ? args : {}) as Record<string, unknown>;
  if (
    (arg.html !== undefined && typeof arg.html !== 'string') ||
    (arg.path !== undefined && typeof arg.path !== 'string') ||
    (arg.width !== undefined && !Number.isInteger(arg.width))
  )
    throw new Error('Invalid arguments: html/path must be text and width an integer.');
  const cwd = requestCwd(req);
  const prepared = await store.prepare({
    ...(arg.html !== undefined ? { html: arg.html as string } : {}),
    ...(arg.path !== undefined ? { path: arg.path as string } : {}),
    ...(arg.blocks !== undefined ? { blocks: arg.blocks } : {}),
    ...(cwd ? { cwd } : {}),
  });
  const width = Math.min(1600, Math.max(240, (arg.width as number | undefined) ?? 720));
  let render: ViewRender | undefined;
  let renderError: string | undefined;
  try {
    render = renderer ? await renderer(prepared.html, width) : undefined;
  } catch (error) {
    renderError = error instanceof Error ? error.message : String(error);
  }
  return viewCheckReport(viewFindings(prepared.source), render, renderError);
}

function authMatches(value: string | undefined, token: string): boolean {
  const prefix = 'Bearer ';
  if (!value?.startsWith(prefix)) return false;
  const supplied = Buffer.from(value.slice(prefix.length));
  const expected = Buffer.from(token);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
async function readBody(req: IncomingMessage): Promise<string> {
  let length = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const b = Buffer.from(chunk);
    length += b.length;
    if (length > BODY_LIMIT) throw new Error('Request body too large');
    chunks.push(b);
  }
  return Buffer.concat(chunks).toString('utf8');
}
function json(res: import('node:http').ServerResponse, status: number, value: unknown): void {
  res
    .writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    .end(JSON.stringify(value));
}
function rpcError(id: unknown, code: number, message: string): unknown {
  return { jsonrpc: '2.0', error: { code, message }, id: id ?? null };
}
function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}
