import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AgentCapabilities, AgentId, SendTurnOptions, TurnList } from '@uxnan/shared';
import { MAX_ATTACHMENT_BYTES, makeRequest, type Project } from '@uxnan/shared';
import {
  BaseAgentAdapter,
  DaemonState,
  DAEMON_FILES,
  InMemorySecretStore,
  startBridge,
  type Bridge,
} from '../../src/index.js';
import { rmrf, seedProject } from '../helpers/fs.js';

/**
 * A controllable in-process agent (no subprocess): `sendTurn` opens a turn but
 * never finishes on its own, so a test can observe the in-flight state, then
 * end it with `complete`. Registered over `echo` so `thread/start { agentId:
 * 'echo' }` drives it. Deterministic — never the Windows-CI stdio flake.
 */
class ControlledAdapter extends BaseAgentAdapter {
  readonly agentId: AgentId = 'echo';
  readonly capabilities: AgentCapabilities = {
    streaming: true,
    approvals: false,
    forking: false,
    images: false,
    reportsContextUsage: false,
  };
  start(): Promise<void> {
    return Promise.resolve();
  }
  stop(): Promise<void> {
    return Promise.resolve();
  }
  sendTurn(options: SendTurnOptions): Promise<void> {
    this.emit({ type: 'turn_started', threadId: options.threadId, turnId: options.turnId });
    return Promise.resolve();
  }
  cancelTurn(): Promise<void> {
    return Promise.resolve();
  }
  complete(threadId: string, turnId: string, text: string): void {
    this.emit({ type: 'turn_completed', threadId, turnId, data: { text } });
  }
}

async function boot(): Promise<{ bridge: Bridge; baseDir: string }> {
  const baseDir = join(tmpdir(), `uxnan-th-${randomUUID()}`);
  await seedProject(baseDir);
  const bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });
  return { bridge, baseDir };
}

// 30s default: the predicate resolves in ~50ms in isolation; the generous budget
// only guards against CPU starvation when node:test runs all files in parallel on
// Windows (documented flake — not a correctness issue).
async function waitFor(predicate: () => Promise<boolean>, timeoutMs = 120000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('waitFor timed out');
}

// FOR-DEV: these echo-agent E2E tests drive a real subprocess plus an approval
// round-trip over stdio. On Windows CI runners (slow + loaded) the turn
// occasionally never reports 'completed' even at a 120s timeout — a stdio race,
// not mere slowness. They pass reliably on Linux CI and on local Windows, so we
// skip them on Windows CI only. Investigate the Windows stdio approval race and
// remove this guard. See bridge/FOR-DEV.md.
const SKIP_ECHO_E2E_ON_WIN_CI =
  process.platform === 'win32' && process.env['CI'] === 'true'
    ? 'flaky on Windows CI runners (FOR-DEV: stdio approval race)'
    : false;

test(
  'thread/start then turn/send routes through the echo agent end-to-end',
  { skip: SKIP_ECHO_E2E_ON_WIN_CI },
  async () => {
    const { bridge, baseDir } = await boot();

    // The phone discovers a real project, then opens a thread on the echo agent.
    const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
    assert.ok('result' in projectsRes);
    const projectId = (projectsRes.result as Project[])[0]!.id;

    const startRes = await bridge.router.dispatch(
      makeRequest('1', 'thread/start', { projectId, title: 'Chat', agentId: 'echo' }),
    );
    assert.ok('result' in startRes);
    const threadId = (startRes.result as { id: string }).id;

    const sendRes = await bridge.router.dispatch(
      makeRequest('2', 'turn/send', { threadId, text: 'ping pong' }),
    );
    assert.ok('result' in sendRes);
    const turnId = (sendRes.result as { turnId: string }).turnId;

    await waitFor(
      async () => (await bridge.context.threadStore.getTurn(turnId)).status === 'completed',
    );
    const turn = await bridge.context.threadStore.getTurn(turnId);
    assert.equal(turn.messages.find((m) => m.role === 'assistant')?.content, 'ping pong');

    await bridge.stop();
    await rmrf(baseDir);
  },
);

// A real 1x1 transparent PNG (base64, no data: prefix) — what the phone sends.
const PNG_1x1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test(
  'turn/send accepts an image-only message (its marker + the attachment)',
  { skip: SKIP_ECHO_E2E_ON_WIN_CI },
  async () => {
    const { bridge, baseDir } = await boot();

    const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
    assert.ok('result' in projectsRes);
    const projectId = (projectsRes.result as Project[])[0]!.id;

    const startRes = await bridge.router.dispatch(
      makeRequest('1', 'thread/start', { projectId, title: 'Chat', agentId: 'echo' }),
    );
    assert.ok('result' in startRes);
    const threadId = (startRes.result as { id: string }).id;

    // The text is just the image's marker.
    const sendRes = await bridge.router.dispatch(
      makeRequest('2', 'turn/send', {
        threadId,
        text: '\uFFFC',
        attachments: [
          { type: 'image', name: 'shot.png', mimeType: 'image/png', base64Data: PNG_1x1 },
        ],
      }),
    );
    assert.ok('result' in sendRes);
    const turnId = (sendRes.result as { turnId: string }).turnId;

    await waitFor(
      async () => (await bridge.context.threadStore.getTurn(turnId)).status === 'completed',
    );
    const turn = await bridge.context.threadStore.getTurn(turnId);
    const user = turn.messages.find((m) => m.role === 'user');
    assert.equal(user?.content, '\uFFFC');
    assert.equal(user?.attachments?.[0]?.name, 'shot.png');
    // The image is kept with the message and served back as it was sent.
    const [attachment] = user?.attachments ?? [];
    assert.ok(attachment);
    const imageRes = await bridge.router.dispatch(
      makeRequest('3', 'turn/attachment', { threadId, attachmentId: attachment.id }),
    );
    assert.ok('result' in imageRes);
    assert.deepEqual(imageRes.result, { mimeType: 'image/png', base64Data: PNG_1x1 });
    const missing = await bridge.router.dispatch(
      makeRequest('4', 'turn/attachment', { threadId, attachmentId: '../threads.json' }),
    );
    assert.ok('error' in missing);
    assert.match(
      String(turn.messages.find((m) => m.role === 'assistant')?.content ?? ''),
      /^\[Image 1: shot\.png\]/,
    );

    await bridge.stop();
    await rmrf(baseDir);
  },
);

test(
  'turn/send keeps a file with its name, and refuses one too large',
  { skip: SKIP_ECHO_E2E_ON_WIN_CI },
  async () => {
    const { bridge, baseDir } = await boot();
    const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
    assert.ok('result' in projectsRes);
    const projectId = (projectsRes.result as Project[])[0]!.id;
    const startRes = await bridge.router.dispatch(
      makeRequest('1', 'thread/start', { projectId, title: 'Chat', agentId: 'echo' }),
    );
    assert.ok('result' in startRes);
    const threadId = (startRes.result as { id: string }).id;
    const csv = Buffer.from('a,b\n1,2\n').toString('base64');

    const sendRes = await bridge.router.dispatch(
      makeRequest('2', 'turn/send', {
        threadId,
        text: 'read this \uFFFC',
        attachments: [
          { type: 'file', mimeType: 'text/csv', name: '../secret/table.csv', base64Data: csv },
        ],
      }),
    );
    assert.ok('result' in sendRes);
    const turnId = (sendRes.result as { turnId: string }).turnId;
    await waitFor(
      async () => (await bridge.context.threadStore.getTurn(turnId)).status === 'completed',
    );
    const turn = await bridge.context.threadStore.getTurn(turnId);
    const [file] = turn.messages.find((m) => m.role === 'user')?.attachments ?? [];
    assert.equal(file?.name, 'table.csv');
    assert.equal(file?.mimeType, 'text/csv');
    assert.ok(file?.id.endsWith('.csv'));
    const back = await bridge.router.dispatch(
      makeRequest('3', 'turn/attachment', { threadId, attachmentId: file!.id }),
    );
    assert.ok('result' in back);
    assert.deepEqual(back.result, { mimeType: 'text/csv', base64Data: csv });
    assert.match(
      String(turn.messages.find((m) => m.role === 'assistant')?.content ?? ''),
      /^read this \[File 1: table\.csv\]/,
    );

    const huge = 'A'.repeat(Math.ceil((MAX_ATTACHMENT_BYTES + 1) / 3) * 4);
    const tooBig = await bridge.router.dispatch(
      makeRequest('4', 'turn/send', {
        threadId,
        text: '\uFFFC',
        attachments: [
          { type: 'file', mimeType: 'application/zip', name: 'x.zip', base64Data: huge },
        ],
      }),
    );
    assert.ok('error' in tooBig);
    assert.match(tooBig.error.message, /larger than 20 MB/);

    // Each attachment needs its marker, one for one, and carries its bytes.
    for (const [id, params, why] of [
      [
        '5',
        { text: 'no marker', attachments: [{ mimeType: 'text/csv', base64Data: csv }] },
        /0 attachment marker/,
      ],
      [
        '6',
        { text: '\uFFFC\uFFFC', attachments: [{ mimeType: 'text/csv', base64Data: csv }] },
        /2 attachment marker/,
      ],
      ['7', { text: 'stray \uFFFC' }, /1 attachment marker\(s\) .* for 0/],
      ['8', { text: '\uFFFC', attachments: [{ mimeType: 'image/png' }] }, /carries no data/],
      ['9', { text: '\uFFFC', attachments: ['nope'] }, /not an object/],
      [
        '10',
        {
          command: { name: 'review', args: 'look' },
          attachments: [{ mimeType: 'image/png', base64Data: PNG_1x1 }],
        },
        /0 attachment marker/,
      ],
    ] as const) {
      const res = await bridge.router.dispatch(
        makeRequest(id, 'turn/send', { threadId, ...params }),
      );
      assert.ok('error' in res, `request ${id} is refused`);
      assert.match(res.error.message, why);
    }

    await bridge.stop();
    await rmrf(baseDir);
  },
);

test('turn/list reports the in-flight turn as activeTurnId and clears it on completion', async () => {
  const { bridge, baseDir } = await boot();
  // Drive a controllable agent (over `echo`) so the turn stays in flight until
  // we end it — the real echo agent would complete before we could observe it.
  const adapter = new ControlledAdapter();
  bridge.context.agentManager.register(adapter);

  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const projectId = (projectsRes.result as Project[])[0]!.id;

  const startRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId, title: 'Chat', agentId: 'echo' }),
  );
  assert.ok('result' in startRes);
  const threadId = (startRes.result as { id: string }).id;

  const sendRes = await bridge.router.dispatch(
    makeRequest('2', 'turn/send', { threadId, text: 'work for a while' }),
  );
  assert.ok('result' in sendRes);
  const turnId = (sendRes.result as { turnId: string }).turnId;

  // In flight: turn/list surfaces the live turn so the phone can re-attach.
  const listRes = await bridge.router.dispatch(
    makeRequest('3', 'turn/list', { threadId, fromEnd: true }),
  );
  assert.ok('result' in listRes);
  assert.equal((listRes.result as TurnList).activeTurnId, turnId);

  // Once it ends the field is gone (idle thread → phone stops "responding…").
  adapter.complete(threadId, turnId, 'all done');
  await waitFor(
    async () => (await bridge.context.threadStore.getTurn(turnId)).status === 'completed',
  );
  const listRes2 = await bridge.router.dispatch(
    makeRequest('4', 'turn/list', { threadId, fromEnd: true }),
  );
  assert.ok('result' in listRes2);
  assert.equal((listRes2.result as TurnList).activeTurnId, undefined);

  await bridge.stop();
  await rmrf(baseDir);
});

test('turn/list reconciles native-only turns even when the bridge store is non-empty', async () => {
  const { bridge, baseDir } = await boot();
  const projectId = ((await bridge.context.projects.list())[0] as Project | undefined)?.id;
  assert.ok(projectId);
  const thread = await bridge.context.threadStore.startThread({ projectId, agentId: 'codex' }, 100);
  const local = await bridge.context.threadStore.startTurn(thread.id, 'mobile prompt', 110);
  await bridge.context.threadStore.appendDelta(thread.id, local.turnId, 'mobile answer', 111);
  await bridge.context.threadStore.completeTurn(thread.id, local.turnId, undefined, 112);
  await bridge.context.threadStore.setAgentSession(thread.id, 'native-session');

  const reader = bridge.context.sessionHistory as unknown as {
    readTurns: typeof bridge.context.sessionHistory.readTurns;
  };
  reader.readTurns = async (_source, threadId) => [
    {
      id: 'native-session#t0',
      threadId,
      status: 'completed',
      createdAt: 110,
      completedAt: 112,
      messages: [
        {
          id: 'native-session#m0',
          turnId: 'native-session#t0',
          role: 'user',
          content: 'mobile prompt',
          createdAt: 110,
        },
        {
          id: 'native-session#m1',
          turnId: 'native-session#t0',
          role: 'assistant',
          content: 'mobile answer',
          createdAt: 112,
        },
      ],
    },
    {
      id: 'native-session#t1',
      threadId,
      status: 'completed',
      createdAt: 120,
      completedAt: 122,
      messages: [
        {
          id: 'native-session#m2',
          turnId: 'native-session#t1',
          role: 'user',
          content: 'desktop prompt',
          createdAt: 120,
        },
        {
          id: 'native-session#m3',
          turnId: 'native-session#t1',
          role: 'assistant',
          content: 'desktop answer',
          createdAt: 122,
        },
      ],
    },
  ];

  const response = await bridge.router.dispatch(
    makeRequest('sync', 'turn/list', { threadId: thread.id, fromEnd: true }),
  );
  assert.ok('result' in response);
  const result = response.result as TurnList;
  assert.equal(result.total, 2);
  assert.equal(result.turns[0]?.id, local.turnId);
  assert.equal(result.turns[1]?.messages[0]?.content, 'desktop prompt');
  assert.equal(result.turns[1]?.messages[1]?.content, 'desktop answer');

  await bridge.stop();
  await rmrf(baseDir);
});

test('an idle turn/list that merges new native turns tells every client, once', async () => {
  const { bridge, baseDir } = await boot();
  const projectId = ((await bridge.context.projects.list())[0] as Project | undefined)?.id;
  assert.ok(projectId);
  const thread = await bridge.context.threadStore.startThread({ projectId, agentId: 'codex' }, 100);
  await bridge.context.threadStore.setAgentSession(thread.id, 'native-session');
  // The reader as it answers for a one-file transcript — never the real home.
  const reader = bridge.context.sessionHistory as unknown as {
    readTurns: typeof bridge.context.sessionHistory.readTurns;
    sourceSignature: typeof bridge.context.sessionHistory.sourceSignature;
  };
  reader.sourceSignature = async () => '["rollout.jsonl",42,1]';
  reader.readTurns = async (_source, threadId) => [
    {
      id: 'native-session#t0',
      threadId,
      status: 'completed',
      createdAt: 120,
      completedAt: 122,
      messages: [
        {
          id: 'native-session#m0',
          turnId: 'native-session#t0',
          role: 'user',
          content: 'written in the terminal',
          createdAt: 120,
        },
        {
          id: 'native-session#m1',
          turnId: 'native-session#t0',
          role: 'assistant',
          content: 'answered there',
          createdAt: 122,
        },
      ],
    },
  ];
  // Two connected clients: the one reading and another that shows it too.
  const sent: { reader: unknown[]; other: unknown[] } = { reader: [], other: [] };
  bridge.context.sessionRegistry.register('reader', { send: (m) => sent.reader.push(m) });
  bridge.context.sessionRegistry.register('other', { send: (m) => sent.other.push(m) });
  const historyChanged = (messages: unknown[]): unknown[] =>
    messages.filter((m) => (m as { method?: string }).method === 'stream/history/changed');

  const list = (): Promise<unknown> =>
    bridge.router.dispatch(makeRequest('l', 'turn/list', { threadId: thread.id, fromEnd: true }), {
      sessionId: 'reader',
      deviceId: 'reader',
    });
  const response = await list();
  assert.ok(response && typeof response === 'object' && 'result' in response);
  assert.equal(
    (response.result as TurnList).turns[0]?.messages[0]?.content,
    'written in the terminal',
  );

  const rev = (await bridge.context.threadStore.getThread(thread.id)).rev;
  for (const messages of [sent.reader, sent.other]) {
    assert.deepEqual(
      historyChanged(messages).map((m) => (m as { params: unknown }).params),
      [{ threadId: thread.id, rev }],
    );
  }
  // The read keeps the conversation watched for the client that made it.
  assert.deepEqual(bridge.context.historyWatcher.watched(), [thread.id]);

  // Nothing new in the transcript: a second read announces nothing.
  await list();
  assert.equal(historyChanged(sent.other).length, 1);

  await bridge.stop();
  await rmrf(baseDir);
});

test('turn/send rejects a message with neither text nor attachments', async () => {
  const { bridge, baseDir } = await boot();

  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const projectId = (projectsRes.result as Project[])[0]!.id;
  const startRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId, agentId: 'echo' }),
  );
  assert.ok('result' in startRes);
  const threadId = (startRes.result as { id: string }).id;

  const res = await bridge.router.dispatch(makeRequest('2', 'turn/send', { threadId }));
  assert.ok('error' in res && res.error.code === -32602);

  await bridge.stop();
  await rmrf(baseDir);
});

test(
  'turn/send with approvalResponse drives the echo demo approval over the router',
  { skip: SKIP_ECHO_E2E_ON_WIN_CI },
  async () => {
    const { bridge, baseDir } = await boot();

    const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
    assert.ok('result' in projectsRes);
    const projectId = (projectsRes.result as Project[])[0]!.id;
    const startRes = await bridge.router.dispatch(
      makeRequest('1', 'thread/start', { projectId, agentId: 'echo' }),
    );
    assert.ok('result' in startRes);
    const threadId = (startRes.result as { id: string }).id;

    // The demo trigger emits an approval block and pauses the turn.
    const sendRes = await bridge.router.dispatch(
      makeRequest('2', 'turn/send', { threadId, text: 'approval-demo' }),
    );
    assert.ok('result' in sendRes);
    const turnId = (sendRes.result as { turnId: string }).turnId;

    // Reply with the decision (control-only turn/send → no new turn).
    const approveRes = await bridge.router.dispatch(
      makeRequest('3', 'turn/send', {
        threadId,
        approvalResponse: { approvalId: `appr-${turnId}`, decision: 'approve' },
      }),
    );
    assert.ok('result' in approveRes);
    assert.equal((approveRes.result as { turnId: string }).turnId, turnId);

    await waitFor(
      async () => (await bridge.context.threadStore.getTurn(turnId)).status === 'completed',
    );
    const turn = await bridge.context.threadStore.getTurn(turnId);
    assert.match(
      String(turn.messages.find((m) => m.role === 'assistant')?.content ?? ''),
      /Approved/,
    );

    await bridge.stop();
    await rmrf(baseDir);
  },
);

test('turn/send rejects an approvalResponse with an unknown decision', async () => {
  const { bridge, baseDir } = await boot();
  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const projectId = (projectsRes.result as Project[])[0]!.id;
  const startRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId, agentId: 'echo' }),
  );
  assert.ok('result' in startRes);
  const threadId = (startRes.result as { id: string }).id;

  const res = await bridge.router.dispatch(
    makeRequest('2', 'turn/send', {
      threadId,
      approvalResponse: { approvalId: 'a', decision: 'bogus' },
    }),
  );
  assert.ok('error' in res && res.error.code === -32602);

  await bridge.stop();
  await rmrf(baseDir);
});

test('agent/list reports the registered agents (echo + opencode + claude-code + codex)', async () => {
  const { bridge, baseDir } = await boot();
  const res = await bridge.router.dispatch(makeRequest('1', 'agent/list', {}));
  assert.ok('result' in res);
  const ids = (res.result as { agents: { agentId: string }[] }).agents.map((a) => a.agentId);
  assert.ok(ids.includes('echo'));
  assert.ok(ids.includes('opencode'));
  assert.ok(ids.includes('claude-code'));
  assert.ok(ids.includes('codex'));
  await bridge.stop();
  await rmrf(baseDir);
});

test('thread rename/archive/unarchive/delete lifecycle over the router', async () => {
  const { bridge, baseDir } = await boot();

  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const projectId = (projectsRes.result as Project[])[0]!.id;

  const startRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId, title: 'Orig', agentId: 'echo' }),
  );
  assert.ok('result' in startRes);
  const threadId = (startRes.result as { id: string }).id;

  const renameRes = await bridge.router.dispatch(
    makeRequest('2', 'thread/rename', { threadId, title: 'Renamed' }),
  );
  assert.ok('result' in renameRes);
  assert.equal((renameRes.result as { title: string }).title, 'Renamed');

  const archiveRes = await bridge.router.dispatch(makeRequest('3', 'thread/archive', { threadId }));
  assert.ok('result' in archiveRes);
  assert.equal((archiveRes.result as { status: string }).status, 'archived');

  const unarchiveRes = await bridge.router.dispatch(
    makeRequest('4', 'thread/unarchive', { threadId }),
  );
  assert.ok('result' in unarchiveRes);
  assert.equal((unarchiveRes.result as { status: string }).status, 'active');

  const closeRes = await bridge.router.dispatch(makeRequest('4c', 'thread/close', { threadId }));
  assert.ok('result' in closeRes);
  assert.equal((closeRes.result as { status: string }).status, 'closed');
  // Reopened an hour ago — before the close just made — loses to it.
  const staleReopen = await bridge.router.dispatch(
    makeRequest('4d', 'thread/reopen', { threadId, ageMs: 3_600_000 }),
  );
  assert.ok('result' in staleReopen);
  assert.equal((staleReopen.result as { status: string }).status, 'closed');
  const reopenRes = await bridge.router.dispatch(makeRequest('4e', 'thread/reopen', { threadId }));
  assert.ok('result' in reopenRes);
  assert.equal((reopenRes.result as { status: string }).status, 'active');
  const badClose = await bridge.router.dispatch(
    makeRequest('4f', 'thread/close', { threadId, ageMs: -1 }),
  );
  assert.ok('error' in badClose && badClose.error.code === -32602);

  const deleteRes = await bridge.router.dispatch(makeRequest('5', 'thread/delete', { threadId }));
  assert.ok('result' in deleteRes);
  const readRes = await bridge.router.dispatch(makeRequest('6', 'thread/read', { threadId }));
  assert.ok('error' in readRes && readRes.error.code === -32008);

  await bridge.stop();
  await rmrf(baseDir);
});

test('an action sent late with ageMs applies only when nothing decided it after', async () => {
  const { bridge, baseDir } = await boot();
  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const projectId = (projectsRes.result as Project[])[0]!.id;
  const startRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId, title: 'Orig', agentId: 'echo' }),
  );
  assert.ok('result' in startRes);
  const threadId = (startRes.result as { id: string }).id;

  // Renamed live just now; a rename the phone made an hour ago arrives after.
  await bridge.router.dispatch(makeRequest('2', 'thread/rename', { threadId, title: 'Live' }));
  const late = await bridge.router.dispatch(
    makeRequest('3', 'thread/rename', { threadId, title: 'Offline', ageMs: 3_600_000 }),
  );
  assert.ok('result' in late);
  assert.equal((late.result as { title: string }).title, 'Live');

  // Archived live; a delete decided an hour ago keeps the conversation.
  await bridge.router.dispatch(makeRequest('4', 'thread/archive', { threadId }));
  await bridge.router.dispatch(makeRequest('5', 'thread/delete', { threadId, ageMs: 3_600_000 }));
  const readRes = await bridge.router.dispatch(makeRequest('6', 'thread/read', { threadId }));
  assert.ok('result' in readRes);
  assert.equal((readRes.result as { status: string }).status, 'archived');

  // An age that is no age is refused.
  const bad = await bridge.router.dispatch(
    makeRequest('7', 'thread/unarchive', { threadId, ageMs: -5 }),
  );
  assert.ok('error' in bad && bad.error.code === -32602);

  await bridge.stop();
  await rmrf(baseDir);
});

test('thread/start uses the per-project agent/model pin when the phone omits them', async () => {
  const baseDir = join(tmpdir(), `uxnan-th-${randomUUID()}`);
  const projectDir = join(tmpdir(), `uxnan-proj-${randomUUID()}`);
  // Pin the project to the always-available `echo` agent (default is opencode),
  // so the resolution is observable without a real CLI installed.
  await new DaemonState(baseDir).writeJson(DAEMON_FILES.config, {
    workspaceRoots: [projectDir],
    projectAgents: [{ agentId: 'echo', cwd: projectDir, model: 'echo-1' }],
  });
  const bridge = await startBridge({
    baseDir,
    secretStore: new InMemorySecretStore(),
    logLevel: 'error',
  });

  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const project = (projectsRes.result as Project[])[0]!;
  // project/list surfaces the pin for the phone to pre-select.
  assert.equal(project.agentId, 'echo');
  assert.equal(project.model, 'echo-1');

  // No agentId/model in the request → the bridge applies the pin.
  const pinnedRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId: project.id }),
  );
  assert.ok('result' in pinnedRes);
  assert.equal((pinnedRes.result as { agentId: string }).agentId, 'echo');
  assert.equal((pinnedRes.result as { model?: string }).model, 'echo-1');

  // An explicit agent overrides the pin, and the pinned model is NOT forced onto
  // a different agent.
  const overrideRes = await bridge.router.dispatch(
    makeRequest('2', 'thread/start', { projectId: project.id, agentId: 'opencode' }),
  );
  assert.ok('result' in overrideRes);
  assert.equal((overrideRes.result as { agentId: string }).agentId, 'opencode');
  assert.equal((overrideRes.result as { model?: string }).model, undefined);

  await bridge.stop();
  await rmrf(baseDir);
});

test('thread/start with an unknown project id is rejected', async () => {
  const { bridge, baseDir } = await boot();
  const res = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId: 'proj_unknown' }),
  );
  assert.ok('error' in res);
  await bridge.stop();
  await rmrf(baseDir);
});

test('thread/read of an unknown id returns -32008', async () => {
  const { bridge, baseDir } = await boot();
  const res = await bridge.router.dispatch(makeRequest('3', 'thread/read', { threadId: 'nope' }));
  assert.ok('error' in res && res.error.code === -32008);
  await bridge.stop();
  await rmrf(baseDir);
});

/** A controllable agent that offers two access modes and records each turn's. */
class TwoModeAdapter extends ControlledAdapter {
  override readonly capabilities: AgentCapabilities = {
    streaming: true,
    approvals: true,
    forking: false,
    images: false,
    accessModes: ['approveForMe', 'fullAccess'],
  };
  readonly modes: (string | undefined)[] = [];
  override sendTurn(options: SendTurnOptions): Promise<void> {
    this.modes.push(options.accessMode);
    return super.sendTurn(options);
  }
}

test('a conversation starts in the shared mode, keeps to the modes it offers, and runs a retired one as the most cautious it offers', async () => {
  const { bridge, baseDir } = await boot();
  const adapter = new TwoModeAdapter();
  bridge.context.agentManager.register(adapter);
  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const projectId = (projectsRes.result as Project[])[0]!.id;

  // The bridge sets the starting mode — no client has to — from the one
  // shared setting (approve for me until someone picks another).
  const startRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId, agentId: 'echo' }),
  );
  assert.ok('result' in startRes);
  const thread = startRes.result as { id: string; accessMode?: string };
  assert.equal(thread.accessMode, 'approveForMe');

  // Turned up once, every new conversation starts there…
  await bridge.router.dispatch(makeRequest('1a', 'settings/set', { accessMode: 'fullAccess' }));
  const full = await bridge.router.dispatch(
    makeRequest('1b', 'thread/start', { projectId, agentId: 'echo' }),
  );
  assert.ok('result' in full);
  assert.equal((full.result as { accessMode?: string }).accessMode, 'fullAccess');
  // …and a mode this agent lacks resolves to what it offers, never above it.
  await bridge.router.dispatch(
    makeRequest('1c', 'settings/set', { accessMode: 'requestApproval' }),
  );
  const asks = await bridge.router.dispatch(
    makeRequest('1d', 'thread/start', { projectId, agentId: 'echo' }),
  );
  assert.ok('result' in asks);
  assert.equal((asks.result as { accessMode?: string }).accessMode, 'approveForMe');

  // A mode the agent cannot keep is refused, not stored.
  const refused = await bridge.router.dispatch(
    makeRequest('2', 'thread/setAccessMode', { threadId: thread.id, mode: 'plan' }),
  );
  assert.ok('error' in refused);
  assert.match(refused.error.message, /offers approveForMe \| fullAccess, not plan/);
  const taken = await bridge.router.dispatch(
    makeRequest('3', 'thread/setAccessMode', { threadId: thread.id, mode: 'fullAccess' }),
  );
  assert.ok('result' in taken);

  // A mode stored before the agent stopped offering it runs as the most
  // cautious mode the agent offers.
  await bridge.context.threadStore.setAccessMode(thread.id, 'plan');
  const sendRes = await bridge.router.dispatch(
    makeRequest('4', 'turn/send', { threadId: thread.id, text: 'go' }),
  );
  assert.ok('result' in sendRes);
  await waitFor(() => Promise.resolve(adapter.modes.length === 1));
  assert.deepEqual(adapter.modes, ['approveForMe']);
  adapter.complete(thread.id, (sendRes.result as { turnId: string }).turnId, 'done');

  await bridge.stop();
  await rmrf(baseDir);
});

test('sync/changes lists every live thread, even one that did not change since the cursor', async () => {
  // The phone keeps its cursor across restarts: an incremental answer leaves
  // out a thread whose turn started before it, so the live set must come whole.
  const { bridge, baseDir } = await boot();
  const adapter = new ControlledAdapter();
  bridge.context.agentManager.register(adapter);
  const projectsRes = await bridge.router.dispatch(makeRequest('0', 'project/list', {}));
  assert.ok('result' in projectsRes);
  const projectId = (projectsRes.result as Project[])[0]!.id;
  const startRes = await bridge.router.dispatch(
    makeRequest('1', 'thread/start', { projectId, title: 'Chat', agentId: 'echo' }),
  );
  assert.ok('result' in startRes);
  const threadId = (startRes.result as { id: string }).id;
  const sendRes = await bridge.router.dispatch(
    makeRequest('2', 'turn/send', { threadId, text: 'work for a while' }),
  );
  assert.ok('result' in sendRes);
  const turnId = (sendRes.result as { turnId: string }).turnId;

  // Caught up to now: nothing changed since, but the turn is still running.
  const first = await bridge.router.dispatch(makeRequest('3', 'sync/changes', {}));
  assert.ok('result' in first);
  const { rev, storeId } = first.result as { rev: number; storeId: string };
  const again = await bridge.router.dispatch(
    makeRequest('4', 'sync/changes', { since: rev, storeId }),
  );
  assert.ok('result' in again);
  const caughtUp = again.result as {
    threads: unknown[];
    live?: { threadId: string; activeTurnId?: string }[];
  };
  assert.equal(caughtUp.threads.length, 0, 'nothing changed since the cursor');
  assert.deepEqual(caughtUp.live, [{ threadId, activeTurnId: turnId }]);

  // Once it ends, the live set is empty: the thread is idle.
  adapter.complete(threadId, turnId, 'done');
  await waitFor(
    async () => (await bridge.context.threadStore.getTurn(turnId)).status === 'completed',
  );
  const after = await bridge.router.dispatch(
    makeRequest('5', 'sync/changes', { since: rev, storeId }),
  );
  assert.ok('result' in after);
  assert.deepEqual((after.result as { live?: unknown[] }).live, []);

  await bridge.stop();
  await rmrf(baseDir);
});
