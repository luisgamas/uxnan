import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  SHARE_TOOL_NAME,
  UXNAN_CWD_HEADER,
  encodeCwdHeader,
  type ShareCreateParams,
  type ShareRecord,
} from '@uxnan/shared';
import { ViewStore } from '../../src/views/view-store.js';
import { VIEW_BOOTSTRAP } from '../../src/views/view-bootstrap.js';
import { startViewMcpServer, type ShareTool } from '../../src/views/mcp-server.js';

/** A share tool that records what it was asked, behind a switch the test flips. */
function fakeShares(): ShareTool & { on: boolean; calls: ShareCreateParams[] } {
  const tool = {
    on: false,
    calls: [] as ShareCreateParams[],
    allowed: () => tool.on,
    publish: async (params: ShareCreateParams): Promise<ShareRecord> => {
      tool.calls.push(params);
      return {
        shareId: 'a'.repeat(32),
        title: params.title ?? 'T',
        source:
          'viewId' in params.source
            ? { kind: 'view', viewId: params.source.viewId }
            : { kind: 'file', ...params.source },
        kind: 'view',
        url: `https://r.example.dev/s/${'a'.repeat(32)}#${'k'.repeat(43)}`,
        createdAgoMs: 0,
        updatedAgoMs: 0,
        ...(typeof params.expiresInMs === 'number' ? { expiresInMs: params.expiresInMs } : {}),
        revision: 1,
        bytes: 10,
        publishedBy: 'agent',
      };
    },
  };
  return tool;
}

async function withServer(
  run: (
    send: (method: string, params?: unknown) => Promise<any>,
    shares: ReturnType<typeof fakeShares>,
  ) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), 'uxnan-share-mcp-'));
  const shares = fakeShares();
  const server = await startViewMcpServer({
    store: new ViewStore({ directory: root, bootstrap: VIEW_BOOTSTRAP }),
    shares,
  });
  let id = 0;
  const send = async (method: string, params?: unknown): Promise<any> =>
    (
      await fetch(server.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${server.token}`,
          'content-type': 'application/json',
          [UXNAN_CWD_HEADER]: encodeCwdHeader(root),
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, ...(params ? { params } : {}) }),
      })
    ).json();
  try {
    await run(send, shares);
  } finally {
    await server.close();
    await rm(root, { recursive: true, force: true });
  }
}

const names = (list: any): string[] => list.result.tools.map((t: { name: string }) => t.name);

test('share_publish is listed only while the person allows agents to publish', async () => {
  await withServer(async (send, shares) => {
    assert.ok(!names(await send('tools/list')).includes(SHARE_TOOL_NAME));
    shares.on = true;
    const tools = names(await send('tools/list'));
    assert.deepEqual(tools, ['view_show', 'view_check', SHARE_TOOL_NAME]);
  });
});

test('a call while publishing is off is refused, even if the tool was listed earlier', async () => {
  await withServer(async (send, shares) => {
    const result = await send('tools/call', {
      name: SHARE_TOOL_NAME,
      arguments: { title: 'T', viewId: 'b'.repeat(32) },
    });
    assert.equal(result.result.isError, true);
    assert.match(result.result.content[0].text, /not allowed agents/);
    assert.equal(shares.calls.length, 0);
  });
});

test('share_publish shares a view or a file in the working folder and returns the link', async () => {
  await withServer(async (send, shares) => {
    shares.on = true;
    const view = await send('tools/call', {
      name: SHARE_TOOL_NAME,
      arguments: { title: 'Plan', viewId: 'b'.repeat(32), expiresInDays: 7 },
    });
    assert.match(view.result.content[0].text, /https:\/\/r\.example\.dev\/s\//);
    assert.deepEqual(shares.calls[0], {
      source: { viewId: 'b'.repeat(32) },
      title: 'Plan',
      expiresInMs: 7 * 86_400_000,
    });
    await send('tools/call', { name: SHARE_TOOL_NAME, arguments: { title: 'Doc', path: 'a.md' } });
    const file = shares.calls[1]?.source as { path: string; cwd: string };
    assert.equal(file.path, 'a.md');
    assert.ok(file.cwd.includes('uxnan-share-mcp-'));
  });
});

test('share_publish needs exactly one source and a sane expiry', async () => {
  await withServer(async (send, shares) => {
    shares.on = true;
    for (const args of [
      { title: 'T' },
      { title: 'T', viewId: 'b'.repeat(32), path: 'a.md' },
      { title: 'T', viewId: 'b'.repeat(32), expiresInDays: 0 },
      { title: 'T', viewId: 'b'.repeat(32), expiresInDays: 1.5 },
    ]) {
      const result = await send('tools/call', { name: SHARE_TOOL_NAME, arguments: args });
      assert.equal(result.result.isError, true, JSON.stringify(args));
    }
    assert.equal(shares.calls.length, 0);
  });
});
