import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { PassThrough } from 'node:stream';
import {
  CodexAdapter,
  codexUsageTokens,
  parseCodexConfigModels,
  parseCodexModelList,
  parseCodexModelWindows,
  parseCodexReasoning,
  parseCodexSkills,
  type SpawnFn,
  type SpawnedAppServer,
  type SpawnedProcess,
} from '../../src/index.js';
import type { AgentStreamEvent } from '@uxnan/shared';
import { codexFileChanges } from '../../src/adapters/codex-tools.js';
import { unifiedDiffBlock } from '../../src/adapters/content-blocks.js';
import { describeUserInputRequest, questionReply } from '../../src/adapters/codex-approval.js';
import type { ApprovalRequestInfo, QuestionRequester } from '../../src/adapters/user-input.js';

// --- a fake `codex app-server` whose stdio we drive from the test ---
//
// The adapter spawns a child and speaks JSON-RPC over its stdio. We expose a
// `spawnAppServer` factory that returns PassThrough streams + a manual
// `close()`/`feed()` interface, so tests can:
//   1. drive the `initialize` handshake
//   2. respond to `thread/start` / `turn/start` / `turn/interrupt`
//   3. push notifications (turn/started, item/*, turn/completed, …)
//   4. push server requests (approvals)
// The adapter ends its app-server whenever no turn is in flight (that is how a
// Codex thread is handed back to the Codex app), so `spawn()` mints a FRESH
// stdio pair per process, exactly like the real CLI. `sent`, the handler list
// and `feed()` follow the CURRENT process, so multi-turn tests read as before.
class FakeAppServer {
  private connections: FakeConnection[] = [];
  /** Handlers are called in install-order; each one may act and pass through. */
  private handlers: Array<(msg: any) => void> = [];
  /** Captures every JSON line written to stdin (across processes), for assertions. */
  readonly sent: unknown[] = [];

  constructor() {
    this.#open();
  }

  /** How many app-server processes the adapter has spawned so far. */
  get spawnCount(): number {
    return this.connections.length;
  }

  get stdin(): PassThrough {
    return this.#current.stdin;
  }

  get stdout(): PassThrough {
    return this.#current.stdout;
  }

  get #current(): FakeConnection {
    return this.connections[this.connections.length - 1]!;
  }

  #open(): void {
    const connection: FakeConnection = {
      stdin: new PassThrough(),
      stdout: new PassThrough(),
      closeCallbacks: [],
    };
    let buffer = '';
    connection.stdin.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf-8');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          this.sent.push(parsed);
          for (const h of this.handlers) h(parsed);
        } catch {
          /* not JSON */
        }
      }
    });
    this.connections.push(connection);
  }

  /** Drive incoming messages (into the current process's stdout). */
  feed(lines: string[]): void {
    for (const line of lines) this.stdout.write(`${line}\n`);
  }

  /** Append a handler. Multiple handlers may be installed; each is called for
   *  every message and may choose to act (or not). The list survives for the
   *  whole test, so a test that needs to respond to approvals after
   *  `driveStartup` can just `handle()` again without clobbering the handshake. */
  handle(handler: (msg: any) => void): void {
    this.handlers.push(handler);
  }

  /** Simulate the current process exiting. */
  close(code: number | null = 0): void {
    const connection = this.#current;
    for (const cb of connection.closeCallbacks) cb(code);
    connection.stdout.end();
  }

  /** Adapter-facing factory: a NEW process (fresh stdio) after each exit. */
  spawn(): SpawnedAppServer {
    if (this.#current.stdout.writableEnded) this.#open();
    const connection = this.#current;
    return {
      stdin: connection.stdin,
      stdout: connection.stdout,
      onClose: (cb) => connection.closeCallbacks.push(cb),
      kill: () => {
        for (const cb of connection.closeCallbacks) cb(0);
        connection.stdout.end();
      },
    };
  }
}

interface FakeConnection {
  stdin: PassThrough;
  stdout: PassThrough;
  closeCallbacks: ((code: number | null) => void)[];
}

function collect(adapter: CodexAdapter): {
  events: AgentStreamEvent[];
  done: Promise<AgentStreamEvent[]>;
  /** Wait until the next terminal event (completed | error | aborted). */
  until: (predicate: (e: AgentStreamEvent) => boolean) => Promise<AgentStreamEvent[]>;
} {
  const events: AgentStreamEvent[] = [];
  const resolvers: Array<{
    predicate: (e: AgentStreamEvent) => boolean;
    resolve: (es: AgentStreamEvent[]) => void;
  }> = [];
  adapter.onEvent((event) => {
    events.push(event);
    for (let i = resolvers.length - 1; i >= 0; i--) {
      if (resolvers[i]!.predicate(event)) {
        resolvers[i]!.resolve(events);
        resolvers.splice(i, 1);
      }
    }
  });
  return {
    events,
    done: new Promise<AgentStreamEvent[]>((resolve) => {
      resolvers.push({
        predicate: (e) => e.type === 'turn_completed' || e.type === 'turn_error',
        resolve,
      });
    }),
    until: (predicate) =>
      new Promise<AgentStreamEvent[]>((resolve) => {
        resolvers.push({ predicate, resolve });
      }),
  };
}

/** All fake servers + adapters created by `setup`; cleaned in an `after` hook
 *  so the test process doesn't hang on open handles (NDJSON streams +
 *  readline interface attached to the fake app-server's stdout). */
/** The Codex thread the fake app-server starts. Every notification and server
 *  request a real app-server sends names the thread it belongs to, and the
 *  adapter routes by it — so do the ones these tests feed. */
const CODEX_THREAD = '019codex-thread-aaaa-bbbb-cccccccccccc';

const allServers: FakeAppServer[] = [];
const allAdapters: CodexAdapter[] = [];

/** Create a new adapter wired to a fresh fake app-server, plus a controller.
 *
 * Installs the JSON-RPC handshake handler synchronously (before any turn is
 * sent) so the adapter's `initialize` → `thread/start` → `turn/start` always
 * has a responder. Tests that need to react to further messages (approvals,
 * `turn/interrupt`, …) add a SECOND handler via `server.handle(...)` — the
 * fake server's handler list is append-only, so the handshake is never
 * clobbered. */
function setup(
  options: {
    onApprovalRequest?: (
      threadId: string,
      info: { toolName: string; input: Record<string, unknown> },
    ) => Promise<'approve' | 'reject' | 'approveSession'>;
    onQuestionRequest?: QuestionRequester;
    defaultModel?: string;
    /** Make every `thread/resume` fail with this message (see the handover tests). */
    resumeError?: string;
    /** Answer each `thread/start` with a thread of its own (`codex-thread-1`,
     *  `codex-thread-2`, …), as a real app-server does — for tests that run
     *  two conversations at once. */
    mintThreads?: boolean;
  } = {},
): { adapter: CodexAdapter; server: FakeAppServer } {
  const server = new FakeAppServer();
  allServers.push(server);
  let turnSeq = 0;
  let threadSeq = 0;
  // Stable, recognizable ids so assertions can match against them.
  const THREAD_ID = CODEX_THREAD;
  server.handle((msg) => {
    if (msg.method === 'initialize') {
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { ok: true } })]);
    } else if (msg.method === 'thread/resume' && options.resumeError) {
      // A real app-server refuses to hand over a thread another client holds,
      // and reports a deleted rollout the same way.
      server.feed([
        JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32600, message: options.resumeError },
        }),
      ]);
    } else if (msg.method === 'thread/start' || msg.method === 'thread/resume') {
      const id =
        options.mintThreads && msg.method === 'thread/start'
          ? `codex-thread-${(threadSeq += 1)}`
          : THREAD_ID;
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { thread: { id } } })]);
    } else if (msg.method === 'turn/start') {
      turnSeq += 1;
      const id = `codex-turn-${turnSeq}`;
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { turn: { id } } })]);
    } else if (msg.method === 'turn/interrupt') {
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { ok: true } })]);
    }
  });
  const adapter = new CodexAdapter({
    binaryPath: 'codex',
    ...(options.defaultModel ? { defaultModel: options.defaultModel } : {}),
    ...(options.onApprovalRequest ? { onApprovalRequest: options.onApprovalRequest } : {}),
    ...(options.onQuestionRequest ? { onQuestionRequest: options.onQuestionRequest } : {}),
    spawnAppServer: () => server.spawn(),
  });
  allAdapters.push(adapter);
  return { adapter, server };
}

/** Wait for the adapter to have emitted `turn_started` (handshake complete). */
async function waitForTurnStarted(
  until: (predicate: (e: AgentStreamEvent) => boolean) => Promise<AgentStreamEvent[]>,
): Promise<void> {
  await until((e) => e.type === 'turn_started');
}

/** Close every fake app-server + stop every adapter so the test file's
 *  process can exit (otherwise the readline interface on the fake stream
 *  keeps the event loop alive). The PassThrough streams + readline
 *  interfaces on the rpc clients don't always release their listeners
 *  cleanly, so we force-exit the process after the cleanup completes. */

// ============================================================================
// Mid-turn delivery (steering) — the app-server's own `turn/steer`.
// Implemented against the published protocol schema (codex-cli 0.146.0):
// `turn/steer { threadId, expectedTurnId, input }`. NOT yet exercised against a
// live Codex turn — the account had 0 credits when this landed.
// ============================================================================

test('steerTurn sends turn/steer with the running turn as the precondition', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  let steered: any;
  server.handle((msg: any) => {
    if (msg.method === 'turn/steer') {
      steered = msg;
      server.feed([
        JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { turnId: 'codex-turn-1' } }),
      ]);
    }
  });

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'first' });
  await waitForTurnStarted(until);
  // `turn/start` must have come back before a steer can name its turn.
  await new Promise((r) => setTimeout(r, 20));

  const taken = await adapter.steerTurn({
    threadId: 't1',
    turnId: 'u2',
    activeTurnId: 'u1',
    text: 'actually, do this instead',
  });

  assert.equal(taken, true);
  assert.equal(steered?.params.expectedTurnId, 'codex-turn-1');
  assert.deepEqual(steered?.params.input, [{ type: 'text', text: 'actually, do this instead' }]);
  // No second turn was opened — this is a message inside the running one.
  const starts = server.sent.filter((m: any) => m.method === 'turn/start');
  assert.equal(starts.length, 1);
});

test('a rejected precondition is reported as not taken, never as an error', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  server.handle((msg: any) => {
    if (msg.method === 'turn/steer') {
      // What the app-server answers when `expectedTurnId` is no longer active.
      server.feed([
        JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32602, message: 'turn is not active' },
        }),
      ]);
    }
  });

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'first' });
  await waitForTurnStarted(until);
  await new Promise((r) => setTimeout(r, 20));

  const taken = await adapter.steerTurn({
    threadId: 't1',
    turnId: 'u2',
    activeTurnId: 'u1',
    text: 'too late',
  });
  // The bridge leaves it queued and runs it next; nothing is lost.
  assert.equal(taken, false);
});

test('steerTurn declines for an unknown turn or a mismatched thread', async () => {
  const { adapter } = setup();
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'first' });
  await waitForTurnStarted(until);
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(
    await adapter.steerTurn({ threadId: 't1', turnId: 'u2', activeTurnId: 'nope', text: 'x' }),
    false,
  );
  assert.equal(
    await adapter.steerTurn({ threadId: 'other', turnId: 'u2', activeTurnId: 'u1', text: 'x' }),
    false,
  );
});

test('CodexAdapter advertises steering', () => {
  const { adapter } = setup();
  assert.equal(adapter.capabilities.steering, true);
});

test.after(async () => {
  for (const a of allAdapters) await a.stop();
  for (const s of allServers) s.close(0);
  // Give the event loop one tick to settle (rpc.close() is sync; stream
  // end() is async), then exit. The tests have all passed by this point —
  // this is purely a "process is still alive because of dangling handles"
  // workaround for the Node test runner.
  setImmediate(() => process.exit(0));
});

// ============================================================================
// Pure parsers / utilities (kept — they are the public surface the history
// fallback in `session-history.ts` also uses).
// ============================================================================

test('parseCodexModelList maps app-server models and skips hidden ones', () => {
  const data = [
    {
      id: 'gpt-5.5',
      model: 'gpt-5.5',
      displayName: 'GPT-5.5',
      description: 'Frontier model.',
      isDefault: true,
      hidden: false,
      supportedReasoningEfforts: [
        { reasoningEffort: 'low', description: 'Fast' },
        { reasoningEffort: 'high', description: 'Deep' },
        { reasoningEffort: 'xhigh', description: 'Extra deep' },
      ],
      defaultReasoningEffort: 'high',
    },
    { id: 'gpt-5.4-mini', displayName: 'GPT-5.4-Mini', description: '', isDefault: false },
    { id: 'secret', displayName: 'Secret', hidden: true },
    { model: 'fallback-id' },
    { displayName: 'no id here' },
  ];
  const models = parseCodexModelList(data);
  assert.deepEqual(
    models.map((m) => m.id),
    ['gpt-5.5', 'gpt-5.4-mini', 'fallback-id'],
  );
  assert.equal(models[0]?.displayName, 'GPT-5.5');
  assert.equal(models[0]?.description, 'Frontier model.');
  assert.equal(models[0]?.isDefault, true);
  assert.equal(models[1]?.description, undefined);
  assert.equal(models[2]?.displayName, 'fallback-id');
  const reasoning = models[0]?.options?.find((o) => o.key === 'reasoning');
  assert.deepEqual(
    reasoning?.values?.map((v) => v.value),
    ['low', 'high', 'xhigh'],
  );
  assert.equal(reasoning?.values?.find((v) => v.value === 'xhigh')?.label, 'Extra high');
  assert.equal(reasoning?.default, 'high');
  assert.equal(models[1]?.options, undefined);
  assert.deepEqual(parseCodexModelList('not an array'), []);
});

test('parseCodexReasoning builds a knob from supportedReasoningEfforts', () => {
  const opts = parseCodexReasoning(
    [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }, { reasoningEffort: 'xhigh' }],
    'high',
  );
  assert.equal(opts[0]?.key, 'reasoning');
  assert.deepEqual(
    opts[0]?.values?.map((v) => v.value),
    ['low', 'high', 'xhigh'],
  );
  assert.equal(opts[0]?.default, 'high');
  assert.deepEqual(parseCodexReasoning(undefined, 'high'), []);
  assert.equal(parseCodexReasoning([{ reasoningEffort: 'low' }], 'bogus')[0]?.default, undefined);
});

test('parseCodexConfigModels reads model + availability table from config.toml', () => {
  const toml = [
    'personality = "pragmatic"',
    'model = "gpt-5.5"',
    'model_reasoning_effort = "low"',
    '[tui.model_availability_nux]',
    '"gpt-5.5" = 1',
    '"gpt-5.4-mini" = 1',
    "[projects.'c:\\users\\agent']",
    'trust_level = "trusted"',
  ].join('\n');
  const models = parseCodexConfigModels(toml);
  assert.deepEqual(models.map((m) => m.id).sort(), ['gpt-5.4-mini', 'gpt-5.5']);
  assert.equal(models.find((m) => m.id === 'gpt-5.5')?.isDefault, true);
  assert.equal(models.find((m) => m.id === 'gpt-5.4-mini')?.isDefault, false);
  assert.deepEqual(parseCodexConfigModels(''), []);
});

test('codexUsageTokens reads the thread total, not this turn alone', () => {
  // Captured from a live `codex app-server` `thread/tokenUsage/updated`. The
  // meter shows the THREAD's context, so `total` wins over `last`; totalTokens
  // is Codex's own sum, so cachedInputTokens must not be added on top.
  assert.equal(
    codexUsageTokens({
      total: {
        totalTokens: 17770,
        inputTokens: 17765,
        cachedInputTokens: 9984,
        cacheWriteInputTokens: 0,
        outputTokens: 5,
        reasoningOutputTokens: 0,
      },
      last: { totalTokens: 120 },
      modelContextWindow: 258400,
    }),
    17770,
  );
  assert.equal(codexUsageTokens({}), undefined);
  assert.equal(codexUsageTokens('nope'), undefined);
  // The old shape was the ROLLOUT file's, never the app-server's: a turn that
  // reports nothing usable must leave the card's context alone.
  assert.equal(codexUsageTokens({ input_tokens: 13334, output_tokens: 15 }), undefined);
});

test('parseCodexModelWindows maps slug → context_window from models_cache.json', () => {
  // shape of the real ~/.codex/models_cache.json (verified against codex 0.141)
  const raw = JSON.stringify({
    fetched_at: '2026-06-20T01:09:52Z',
    models: [
      { slug: 'gpt-5.5', display_name: 'GPT-5.5', context_window: 272000 },
      { slug: 'gpt-5.4', context_window: 272000, max_context_window: 1000000 },
      { slug: 'no-window', display_name: 'No Window' },
      { slug: 'zero', context_window: 0 },
    ],
  });
  const windows = parseCodexModelWindows(raw);
  assert.equal(windows.get('gpt-5.5'), 272000);
  assert.equal(windows.get('gpt-5.4'), 272000);
  assert.equal(windows.has('no-window'), false);
  assert.equal(windows.has('zero'), false);
  assert.equal(parseCodexModelWindows('not json').size, 0);
  assert.equal(parseCodexModelWindows('{}').size, 0);
});

test('codexFileChanges extracts changed paths/kinds (adapter reads the content)', () => {
  const changes = codexFileChanges({
    type: 'file_change',
    changes: [
      { path: 'a.dart', kind: 'update' },
      { path: 'b.dart', kind: 'add' },
    ],
  });
  assert.deepEqual(changes, [
    { path: 'a.dart', kind: 'update' },
    { path: 'b.dart', kind: 'add' },
  ]);
});

test('unifiedDiffBlock parses a git diff into hunks + real +/- counts', () => {
  const gitDiff = [
    'diff --git a/file.txt b/file.txt',
    'index e69de29..1234567 100644',
    '--- a/file.txt',
    '+++ b/file.txt',
    '@@ -1,3 +1,4 @@',
    ' line one',
    '-line two',
    '+line two edited',
    '+brand new line',
    ' line three',
    '',
  ].join('\n');
  const block = unifiedDiffBlock('file.txt', gitDiff);
  assert.equal(block['type'], 'diff');
  assert.equal(block['filename'], 'file.txt');
  assert.equal(block['additions'], 2);
  assert.equal(block['deletions'], 1);
  assert.equal(
    block['diff'],
    '@@ -1,3 +1,4 @@\n line one\n-line two\n+line two edited\n+brand new line\n line three',
  );
});

// ============================================================================
// Adapter behavior — driven through a fake app-server.
// ============================================================================

test('CodexAdapter initializes the app-server and runs the thread/turn handshake', async () => {
  const { adapter, server } = setup({ defaultModel: 'gpt-5.4-mini' });
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi', cwd: process.cwd() });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/agentMessage/delta',
      params: { threadId: CODEX_THREAD, delta: 'hello ' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/agentMessage/delta',
      params: { threadId: CODEX_THREAD, delta: 'world' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: { threadId: CODEX_THREAD, item: { type: 'agentMessage', text: 'hello world' } },
    }),
    // Usage arrives on its OWN notification — a live app-server's
    // `turn/completed` carries none, which is why Codex used to show no
    // context at all.
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'thread/tokenUsage/updated',
      params: {
        threadId: CODEX_THREAD,
        turnId: 'codex-turn-1',
        tokenUsage: {
          total: { totalTokens: 12, inputTokens: 10, cachedInputTokens: 4, outputTokens: 2 },
          last: { totalTokens: 12 },
          modelContextWindow: 258400,
        },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { id: 'codex-turn-1', status: 'completed' } },
    }),
  ]);

  const events = await done;
  assert.equal(events[0]?.type, 'turn_started');
  const deltas = events
    .filter((e) => e.type === 'delta')
    .map((e) => (e.data as { text: string }).text);
  assert.deepEqual(deltas, ['hello ', 'world']);
  const completed = events.find((e) => e.type === 'turn_completed');
  assert.equal((completed?.data as { text: string }).text, 'hello world');
  const usage = (completed?.data as { usage?: { tokens: number; contextWindow?: number } }).usage;
  assert.equal(usage?.tokens, 12);
  // The window rides on the same notification, so no model-cache lookup needed.
  assert.equal(usage?.contextWindow, 258400);

  // Handshake — initialize, then thread/start (no resume), then turn/start
  const methods = server.sent.map((m: any) => m.method);
  assert.deepEqual(methods.slice(0, 3), ['initialize', 'thread/start', 'turn/start']);
  const threadStart = server.sent[1] as any;
  assert.equal(threadStart.params.cwd, process.cwd());
  assert.equal(threadStart.params.model, 'gpt-5.4-mini');
  // A person started this from their phone, so Codex classifies it like any
  // other human-started thread (its own clients all set this).
  assert.equal(threadStart.params.threadSource, 'user');
  // No mode given → the shared default, approve for me: Codex's own
  // reviewer inside its workspace sandbox.
  assert.equal(threadStart.params.approvalPolicy, 'on-request');
  assert.equal(threadStart.params.approvalsReviewer, 'auto_review');
  assert.equal(threadStart.params.sandbox, 'workspace-write');
});

test('CodexAdapter keeps two conversations apart: a notification reaches the turn of the thread it names', async () => {
  // One app-server carries every Codex thread. Two chats running at once used
  // to swap answers: each notification went to whichever turn was first in
  // flight, so one chat streamed the other's text, steps and approvals.
  const approvals: string[] = [];
  const { adapter, server } = setup({
    mintThreads: true,
    onApprovalRequest: async (threadId) => {
      approvals.push(threadId);
      return 'approve';
    },
  });
  const { events, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 'chat-a', turnId: 'ua', text: 'first' });
  await until((e) => e.type === 'turn_started' && e.threadId === 'chat-a');
  void adapter.sendTurn({ threadId: 'chat-b', turnId: 'ub', text: 'second' });
  await until((e) => e.type === 'turn_started' && e.threadId === 'chat-b');

  const finished = until((e) => e.type === 'turn_completed' && e.threadId === 'chat-a');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/agentMessage/delta',
      params: { threadId: 'codex-thread-2', turnId: 'codex-turn-2', itemId: 'm-b', delta: 'for b' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/agentMessage/delta',
      params: { threadId: 'codex-thread-1', turnId: 'codex-turn-1', itemId: 'm-a', delta: 'for a' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      id: 91,
      method: 'item/commandExecution/requestApproval',
      params: {
        threadId: 'codex-thread-2',
        turnId: 'codex-turn-2',
        itemId: 'call-b',
        command: 'ls',
        cwd: '/tmp',
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: 'codex-thread-2', turn: { id: 'codex-turn-2', status: 'completed' } },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: 'codex-thread-1', turn: { id: 'codex-turn-1', status: 'completed' } },
    }),
  ]);
  await finished;

  const textOf = (threadId: string) =>
    events
      .filter((e) => e.type === 'delta' && e.threadId === threadId)
      .map((e) => (e.data as { text: string }).text);
  assert.deepEqual(textOf('chat-a'), ['for a']);
  assert.deepEqual(textOf('chat-b'), ['for b']);
  const completed = (threadId: string) =>
    events.find((e) => e.type === 'turn_completed' && e.threadId === threadId);
  assert.equal((completed('chat-a')?.data as { text: string }).text, 'for a');
  assert.equal((completed('chat-b')?.data as { text: string }).text, 'for b');
  assert.equal(completed('chat-a')?.turnId, 'ua');
  assert.equal(completed('chat-b')?.turnId, 'ub');
  assert.deepEqual(approvals, ['chat-b']);
});

test('CodexAdapter ignores a notification for a thread it has no turn on', async () => {
  const { adapter, server } = setup();
  const { events, done } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(
    (p) =>
      new Promise((resolve) => {
        const check = () => (events.some(p) ? resolve(events) : setTimeout(check, 1));
        check();
      }),
  );
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/agentMessage/delta',
      params: { threadId: 'someone-elses-thread', turnId: 'x', itemId: 'm', delta: 'not mine' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { id: 'codex-turn-1', status: 'completed' } },
    }),
  ]);
  const all = await done;
  assert.equal(
    all.some((e) => e.type === 'delta'),
    false,
  );
});

test('CodexAdapter preserves commentary and final assistant items with boundaries', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'do it' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/agentMessage/delta',
      params: { threadId: CODEX_THREAD, itemId: 'msg-1', delta: 'I am checking.' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: {
        threadId: CODEX_THREAD,
        item: {
          id: 'msg-1',
          type: 'agentMessage',
          phase: 'commentary',
          text: 'I am checking.',
        },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/agentMessage/delta',
      params: { threadId: CODEX_THREAD, itemId: 'msg-2', delta: 'Everything is done.' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: {
        threadId: CODEX_THREAD,
        item: {
          id: 'msg-2',
          type: 'agentMessage',
          phase: 'final_answer',
          text: 'Everything is done.',
        },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);

  const events = await done;
  assert.deepEqual(
    events.filter((event) => event.type === 'delta').map((event) => (event.data as any).text),
    ['I am checking.', 'Everything is done.'],
  );
  assert.deepEqual(
    events.filter((event) => event.type === 'block').map((event) => (event.data as any).content),
    [
      { type: 'assistant_response_boundary', phase: 'commentary', itemId: 'msg-1' },
      { type: 'assistant_response_boundary', phase: 'final_answer', itemId: 'msg-2' },
    ],
  );
  assert.equal(
    (events.find((event) => event.type === 'turn_completed')?.data as { text: string }).text,
    'I am checking.Everything is done.',
  );
});

test('CodexAdapter routes reasoning-summaryTextDelta to thinking events', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/reasoning/summaryTextDelta',
      params: { threadId: CODEX_THREAD, delta: 'thinking it ' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/reasoning/summaryTextDelta',
      params: { threadId: CODEX_THREAD, delta: 'through' },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);

  const events = await done;
  const thinking = events
    .filter((e) => e.type === 'thinking')
    .map((e) => (e.data as { text: string }).text);
  assert.deepEqual(thinking, ['thinking it ', 'through']);
});

test('CodexAdapter maps a commandExecution item to a command_execution block', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: {
        threadId: CODEX_THREAD,
        item: {
          type: 'commandExecution',
          command: 'ls',
          aggregatedOutput: 'a\nb',
          exitCode: 0,
          status: 'completed',
        },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);

  const events = await done;
  const block = events.find((e) => e.type === 'block')?.data as
    | { content: Record<string, unknown> }
    | undefined;
  assert.equal(block?.content['type'], 'command_execution');
  assert.equal(block?.content['command'], 'ls');
  assert.equal(block?.content['status'], 'completed');
  assert.equal(block?.content['output'], 'a\nb');
});

test('CodexAdapter maps contextCompaction to a compaction block', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: { threadId: CODEX_THREAD, item: { type: 'contextCompaction' } },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);

  const events = await done;
  const block = events.find((event) => event.type === 'block')?.data as
    | { content: Record<string, unknown> }
    | undefined;
  assert.deepEqual(block?.content, { type: 'compaction', reason: 'unknown' });
});

test('CodexAdapter maps a fileChange item to a diff block (uses the inline diff when present)', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi', cwd: process.cwd() });
  await waitForTurnStarted(until);
  // The path is relative to the thread's cwd; use a path inside cwd so the
  // relative-name round-trip is short and predictable.
  const filePath = process.cwd() + '/tmp-cwd-hello.txt';
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: {
        threadId: CODEX_THREAD,
        item: {
          type: 'fileChange',
          changes: [
            {
              path: filePath,
              kind: 'update',
              diff: '@@ -1,2 +1,2 @@\n-hi\n+hello\n',
            },
          ],
        },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);

  const events = await done;
  const block = events.find((e) => e.type === 'block')?.data as
    | { content: Record<string, unknown> }
    | undefined;
  assert.equal(block?.content['type'], 'diff');
  assert.equal(block?.content['filename'], 'tmp-cwd-hello.txt');
  assert.ok(String(block?.content['diff']).includes('+hello'));
});

test('CodexAdapter persists the native session id from thread/start', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 'bridge-t1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  // Wait a tick for the adapter to receive the turn/completed
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(adapter.nativeSessionId('bridge-t1'), '019codex-thread-aaaa-bbbb-cccccccccccc');
});

// ============================================================================
// Thread handover — Codex allows ONE writer per thread and holds it for as long
// as the thread is loaded in a process, so the bridge ends its app-server as
// soon as no turn is in flight and re-attaches with `thread/resume` on the next
// one. Without that, the phone's conversation cannot be opened in Codex Desktop
// or `codex resume` at all ("already has an active writer").
// ============================================================================

test('CodexAdapter releases the app-server when the turn ends and resumes the same thread on the next one', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  const first = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(until);
  assert.equal(server.spawnCount, 1);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await first.done;
  // The turn is over → the process is gone, so no thread is held any more.
  assert.equal(server.stdout.writableEnded, true);

  // Second turn — a fresh process, re-attached to the SAME Codex thread.
  const second = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u2', text: 'two' });
  await waitForTurnStarted(second.until);
  assert.equal(server.spawnCount, 2);
  // One `thread/start` in total (the first turn); the second turn resumed.
  assert.equal(server.sent.filter((m: any) => m.method === 'thread/start').length, 1);
  const resume = server.sent.filter((m: any) => m.method === 'thread/resume').pop() as any;
  assert.equal(resume.params.threadId, '019codex-thread-aaaa-bbbb-cccccccccccc');
  const turnStart = server.sent.filter((m: any) => m.method === 'turn/start').pop() as any;
  assert.equal(turnStart.params.threadId, '019codex-thread-aaaa-bbbb-cccccccccccc');

  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await second.done;
});

test('CodexAdapter says who holds the conversation when another Codex client owns the thread', async () => {
  const { adapter, server } = setup({
    resumeError: 'thread 019codex-thread-aaaa-bbbb-cccccccccccc already has an active writer',
  });
  const first = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(first.until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await first.done;

  // The Codex app opened the conversation while the phone was idle, so the
  // app-server rejects the bridge's `thread/resume` (see `resumeError` above).
  const second = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u2', text: 'two' });
  const events = await second.until((e) => e.type === 'turn_error');
  const error = events.find((e) => e.type === 'turn_error');
  const text = (error?.data as { text: string }).text;
  assert.match(text, /open in another Codex client/i);
  // No turn was started against a thread we do not own.
  assert.equal(server.sent.filter((m: any) => m.method === 'turn/start').length, 1);
});

test('CodexAdapter starts a fresh Codex thread when the rollout is gone', async () => {
  // The session was deleted from another Codex client between turns.
  const { adapter, server } = setup({ resumeError: 'no rollout found for thread id …' });
  const first = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(first.until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await first.done;

  const second = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u2', text: 'two' });
  await waitForTurnStarted(second.until);
  // The conversation continues in a new Codex thread rather than dead-ending.
  assert.equal(server.sent.filter((m: any) => m.method === 'thread/start').length, 2);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await second.done;
});

test('CodexAdapter starts the replacement thread from what the conversation said so far', async () => {
  const { adapter, server } = setup({ resumeError: 'no rollout found for thread id …' });
  const first = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(first.until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await first.done;

  const second = collect(adapter);
  void adapter.sendTurn({
    threadId: 't1',
    turnId: 'u2',
    text: 'two',
    recoverHistory: () => Promise.resolve('[history]'),
  });
  await waitForTurnStarted(second.until);
  const turn = server.sent.filter((m: any) => m.method === 'turn/start').pop() as any;
  assert.equal(turn.params.input[0].text, '[history]\n\ntwo');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await second.done;
});

test('CodexAdapter releases the app-server after a catastrophic app-server error', async () => {
  const { adapter, server } = setup();
  const run = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(run.until);
  // Register the waiter BEFORE feeding: the fake server delivers a line
  // synchronously, so a waiter added afterwards would never see the event.
  const errored = run.until((e) => e.type === 'turn_error');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'error',
      params: { threadId: CODEX_THREAD, message: 'context window exceeded' },
    }),
  ]);
  const events = await errored;
  assert.equal(
    (events.find((e) => e.type === 'turn_error')?.data as { text: string }).text,
    'context window exceeded',
  );
  // The turn is over for the bridge, so the thread must not stay held here.
  assert.equal(server.stdout.writableEnded, true);
});

test('CodexAdapter keeps a turn going through a dropped stream Codex retries', async () => {
  const { adapter, server } = setup();
  const run = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(run.until);
  // As the app-server reports it (captured 2026-09-25): a reconnect it retries…
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'error',
      params: {
        threadId: CODEX_THREAD,
        error: {
          message: 'Reconnecting... 2/5',
          additionalDetails: 'stream disconnected before completion',
        },
        willRetry: true,
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  const events = await run.done;
  // …does not end the turn: it completes, with no error and no interrupt.
  assert.equal(
    events.some((e) => e.type === 'turn_error'),
    false,
  );
  assert.ok(events.some((e) => e.type === 'turn_completed'));
  assert.equal(
    server.sent.some((m: any) => m.method === 'turn/interrupt'),
    false,
  );
});

test('CodexAdapter reads the message of an error it will not retry', async () => {
  const { adapter, server } = setup();
  const run = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(run.until);
  const errored = run.until((e) => e.type === 'turn_error');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'error',
      params: {
        threadId: CODEX_THREAD,
        error: { message: 'usage limit reached' },
        willRetry: false,
      },
    }),
  ]);
  const events = await errored;
  assert.equal(
    (events.find((e) => e.type === 'turn_error')?.data as { text: string }).text,
    'usage limit reached',
  );
});

// The session list reads Codex's own `thread/list` for the folder: named like
// Codex shows it, and a thread this bridge started (its `originator`) told
// from a person's.
test('CodexAdapter lists the folder’s threads from its app-server', async () => {
  const { adapter, server } = setup();
  server.handle((msg) => {
    if (msg.method !== 'thread/list') return;
    server.feed([
      JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        result: {
          data: [
            {
              id: 't-cli',
              cwd: '/p',
              name: 'Fix the login',
              originator: 'codex_cli_rs',
              updatedAt: 1_000,
            },
            { id: 't-preview', cwd: '/p', name: null, preview: 'why is it slow?', createdAt: 900 },
            {
              id: 't-bridge',
              cwd: '/p',
              preview: 'go on',
              originator: 'uxnan-bridge',
              updatedAt: 800,
            },
            { id: 't-else', cwd: '/elsewhere', name: 'x', updatedAt: 700 },
          ],
        },
      }),
    ]);
  });
  const sessions = await adapter.listNativeSessions('/p');
  const request = server.sent.find((m: any) => m.method === 'thread/list') as any;
  assert.deepEqual(request.params, { cwd: '/p', limit: 30, sortKey: 'updated_at' });
  assert.deepEqual(sessions, [
    {
      sessionId: 't-cli',
      cwd: '/p',
      title: 'Fix the login',
      updatedAt: 1_000_000,
      interactive: true,
    },
    {
      sessionId: 't-preview',
      cwd: '/p',
      title: 'why is it slow?',
      updatedAt: 900_000,
      interactive: true,
    },
    { sessionId: 't-bridge', cwd: '/p', title: 'go on', updatedAt: 800_000, interactive: false },
  ]);
});

test('CodexAdapter resumes a thread adopted after a bridge restart instead of starting a new one', async () => {
  const { adapter, server } = setup();
  // A fresh process (empty map) is handed the id the bridge persisted before.
  adapter.adoptNativeSession('t1', '019codex-thread-aaaa-bbbb-cccccccccccc');
  assert.equal(adapter.nativeSessionId('t1'), '019codex-thread-aaaa-bbbb-cccccccccccc');

  const first = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(first.until);
  assert.equal(server.sent.filter((m: any) => m.method === 'thread/start').length, 0);
  const resume = server.sent.filter((m: any) => m.method === 'thread/resume').pop() as any;
  assert.equal(resume.params.threadId, '019codex-thread-aaaa-bbbb-cccccccccccc');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await first.done;
});

test('CodexAdapter mirrors the conversation name onto the Codex thread', async () => {
  const { adapter, server } = setup();
  const first = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await waitForTurnStarted(first.until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await first.done;

  server.handle((msg: any) => {
    if (msg.method === 'thread/name/set') {
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: {} })]);
    }
  });
  await adapter.setNativeTitle('t1', 'Fix the pairing timeout');
  const named = server.sent.filter((m: any) => m.method === 'thread/name/set').pop() as any;
  assert.equal(named.params.threadId, '019codex-thread-aaaa-bbbb-cccccccccccc');
  assert.equal(named.params.name, 'Fix the pairing timeout');
  // Naming must not leave the thread held (it runs between turns).
  assert.equal(server.stdout.writableEnded, true);
});

test('CodexAdapter re-applies the thread access mode on every resume', async () => {
  const { adapter, server } = setup();
  const first = collect(adapter);
  void adapter.sendTurn({
    threadId: 't1',
    turnId: 'u1',
    text: 'one',
    accessMode: 'requestApproval',
  });
  await waitForTurnStarted(first.until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await first.done;

  const second = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u2', text: 'two', accessMode: 'fullAccess' });
  await waitForTurnStarted(second.until);
  const resume = server.sent.filter((m: any) => m.method === 'thread/resume').pop() as any;
  // `fullAccess` → danger-full-access, applied from this turn on (verified live
  // against codex-cli 0.147.0: the rollout's `turn_context` carries the new pair).
  assert.equal(resume.params.approvalPolicy, 'never');
  assert.equal(resume.params.sandbox, 'danger-full-access');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await second.done;
});

test('CodexAdapter surfaces a failed turn as turn_error', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: {
        threadId: CODEX_THREAD,
        turn: { status: 'failed', error: { message: 'no credits' } },
      },
    }),
  ]);

  const events = await done;
  const err = events.find((e) => e.type === 'turn_error');
  assert.equal((err?.data as { text: string }).text, 'no credits');
});

test('CodexAdapter cancelTurn sends turn/interrupt and emits turn_aborted', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  // The adapter has captured the codex threadId; `turn/start` has been sent
  // (the test's setup handler auto-replies) and the turnId is recorded on the
  // run, so cancelTurn should issue `turn/interrupt` and then turn_aborted.
  void adapter.cancelTurn('t1', 'u1');
  const events = await until((e) => e.type === 'turn_aborted');
  const aborted = events.find((e) => e.type === 'turn_aborted');
  assert.ok(aborted);
  const interrupt = server.sent.find((m: any) => m.method === 'turn/interrupt') as any;
  assert.ok(interrupt, 'adapter should have sent turn/interrupt');
  assert.equal(interrupt.params.threadId, '019codex-thread-aaaa-bbbb-cccccccccccc');
  assert.equal(interrupt.params.turnId, 'codex-turn-1');
});

test('CodexAdapter routes commandExecution requestApproval to the bridge and replies with accept', async () => {
  let approvalCall:
    | { threadId: string; toolName: string; input: Record<string, unknown> }
    | undefined;
  const { adapter, server } = setup({
    onApprovalRequest: async (threadId, info) => {
      approvalCall = { threadId, toolName: info.toolName, input: info.input };
      return 'approve';
    },
  });
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  // The app-server requests approval
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      id: 77,
      method: 'item/commandExecution/requestApproval',
      // The v2 shape (codex-cli 0.157.1 schema): the command is one string.
      params: {
        threadId: CODEX_THREAD,
        turnId: 'codex-turn-1',
        itemId: 'call-1',
        command: 'ls -la',
        cwd: 'C:/tmp',
      },
    }),
  ]);

  // Wait for the adapter to send the reply
  await new Promise<void>((resolve) => {
    const handler = (msg: any) => {
      if (msg.id === 77) {
        // The reply to our server request
        // A v2 request takes a v2 decision; `approved` is ignored and Codex
        // asks again.
        assert.equal(msg.result?.decision, 'accept');
        resolve();
      }
    };
    server.handle(handler);
  });
  assert.equal(approvalCall?.toolName, 'codex.command');
  assert.equal(approvalCall?.input.command, 'ls -la');

  // Wrap up the turn
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await done;
});

test('CodexAdapter routes fileChange requestApproval to the bridge and replies with acceptForSession on approveSession', async () => {
  const { adapter, server } = setup({
    onApprovalRequest: async () => 'approveSession',
  });
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      id: 88,
      method: 'item/fileChange/requestApproval',
      params: {
        threadId: CODEX_THREAD,
        turnId: 'codex-turn-1',
        itemId: 'patch-1',
        reason: 'write outside the workspace',
      },
    }),
  ]);

  await new Promise<void>((resolve) => {
    const handler = (msg: any) => {
      if (msg.id === 88) {
        assert.equal(msg.result?.decision, 'acceptForSession');
        resolve();
      }
    };
    server.handle(handler);
  });
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await done;
});

test('CodexAdapter replies denied to a requestApproval when the bridge rejects', async () => {
  const { adapter, server } = setup({ onApprovalRequest: async () => 'reject' });
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      id: 99,
      method: 'applyPatchApproval',
      params: { conversationId: CODEX_THREAD, callId: 'p', fileChanges: {} },
    }),
  ]);

  await new Promise<void>((resolve) => {
    const handler = (msg: any) => {
      if (msg.id === 99) {
        assert.equal(msg.result?.decision, 'denied');
        resolve();
      }
    };
    server.handle(handler);
  });
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await done;
});

test('CodexAdapter auto-denies unknown server requests (so the app-server does not hang)', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);

  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      id: 55,
      method: 'account/chatgptAuthTokens/refresh',
      params: { reason: 'expired' },
    }),
  ]);

  // The adapter replies with an error so the app-server doesn't block.
  await new Promise<void>((resolve) => {
    const handler = (msg: any) => {
      if (msg.id === 55) {
        assert.ok(msg.error);
        assert.match(String(msg.error.message), /unhandled server request/);
        resolve();
      }
    };
    server.handle(handler);
  });
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await done;
});

test('every access mode reaches thread/start and every turn/start with its policy, reviewer and sandbox', async () => {
  const cases = [
    {
      accessMode: 'requestApproval' as const,
      approvalPolicy: 'untrusted',
      approvalsReviewer: 'user',
      sandbox: 'workspace-write',
      sandboxPolicy: 'workspaceWrite',
    },
    {
      accessMode: 'approveForMe' as const,
      approvalPolicy: 'on-request',
      approvalsReviewer: 'auto_review',
      sandbox: 'workspace-write',
      sandboxPolicy: 'workspaceWrite',
    },
    {
      accessMode: 'fullAccess' as const,
      approvalPolicy: 'never',
      approvalsReviewer: 'user',
      sandbox: 'danger-full-access',
      sandboxPolicy: 'dangerFullAccess',
    },
    {
      accessMode: 'plan' as const,
      approvalPolicy: 'never',
      approvalsReviewer: 'user',
      sandbox: 'read-only',
      sandboxPolicy: 'readOnly',
    },
  ];
  for (const c of cases) {
    const { adapter, server } = setup();
    const { done, until } = collect(adapter);
    void adapter.sendTurn({ threadId: 't', turnId: 'u', text: 'hi', accessMode: c.accessMode });
    await waitForTurnStarted(until);
    const threadStart = server.sent.find((m: any) => m.method === 'thread/start') as any;
    assert.equal(threadStart?.params.approvalPolicy, c.approvalPolicy, c.accessMode);
    assert.equal(threadStart?.params.approvalsReviewer, c.approvalsReviewer, c.accessMode);
    assert.equal(threadStart?.params.sandbox, c.sandbox, c.accessMode);
    // Sent again on the turn itself, so an app-server still holding the
    // thread from an earlier turn cannot keep the old mode.
    const turnStart = server.sent.find((m: any) => m.method === 'turn/start') as any;
    assert.equal(turnStart?.params.approvalPolicy, c.approvalPolicy, c.accessMode);
    assert.equal(turnStart?.params.approvalsReviewer, c.approvalsReviewer, c.accessMode);
    assert.deepEqual(turnStart?.params.sandboxPolicy, { type: c.sandboxPolicy }, c.accessMode);
    server.feed([
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'turn/completed',
        params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
      }),
    ]);
    await done;
  }
});

test('CodexAdapter emits turn_error when the app-server process dies mid-turn', async () => {
  const { adapter, server } = setup();
  const { done, until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.close(1); // process dies
  const events = await done;
  const err = events.find((e) => e.type === 'turn_error');
  assert.match(String((err?.data as { text: string }).text), /app-server process exited/);
});

test('CodexAdapter maps reasoning effort to the turn/start effort field', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi', effort: 'high' });
  await waitForTurnStarted(until);
  // Find the turn/start
  const turnStart = server.sent.find((m: any) => m.method === 'turn/start') as any;
  assert.equal(turnStart.params.effort, 'high');
  // Wrap up
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await new Promise((r) => setImmediate(r));
});

test('CodexAdapter omits the effort field when no effort is set', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  const turnStart = server.sent.find((m: any) => m.method === 'turn/start') as any;
  assert.equal(turnStart.params.effort, undefined);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await new Promise((r) => setImmediate(r));
});

test('CodexAdapter maps the reasoning knob (options) to the turn/start effort field', async () => {
  const { adapter, server } = setup();
  const { until } = collect(adapter);
  void adapter.sendTurn({
    threadId: 't1',
    turnId: 'u1',
    text: 'hi',
    options: { reasoning: 'low' },
  });
  await waitForTurnStarted(until);
  const turnStart = server.sent.find((m: any) => m.method === 'turn/start') as any;
  assert.equal(turnStart.params.effort, 'low');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await new Promise((r) => setImmediate(r));
});

test('CodexAdapter names a conversation on the cheapest model, at the lowest effort', async () => {
  // `generateTitle` never touches the app-server: it is a one-shot `codex exec`
  // whose final message lands in the `-o` file.
  let captured: string[] = [];
  const adapter = new CodexAdapter({
    binaryPath: 'codex',
    spawnFn: ((_command: string, args: string[]) => {
      captured = args;
      const stdout = new PassThrough();
      const emitter = new EventEmitter();
      stdout.on('end', () => emitter.emit('close', 0));
      // The real CLI writes the title to the file it was pointed at.
      void writeFile(args[args.indexOf('-o') + 1]!, 'Fix the model list\n', 'utf8').then(() =>
        stdout.end(),
      );
      return {
        stdout,
        stderr: new PassThrough(),
        on: (event: string, listener: (...a: unknown[]) => void) => emitter.on(event, listener),
        kill: () => emitter.emit('close', 0),
      } as unknown as SpawnedProcess;
    }) as unknown as SpawnFn,
  });

  assert.equal(
    await adapter.generateTitle({ userText: 'hi', assistantText: 'ok', cwd: process.cwd() }),
    'Fix the model list',
  );
  // The cheap model, never the thread's own.
  assert.equal(captured[captured.indexOf('-m') + 1], 'gpt-5.6-luna');
  // Pinned explicitly: Luna's own default effort is `medium`, and reasoning
  // tokens are what would make the cheap model cost more than the mini tier.
  assert.equal(captured[captured.indexOf('-c') + 1], 'model_reasoning_effort=low');
  // Ephemeral + read-only: naming must not write a session or touch the repo.
  assert.equal(captured.includes('--ephemeral'), true);
  assert.equal(captured[captured.indexOf('-s') + 1], 'read-only');
});

// ============================================================================
// Commands: Codex's own compaction, its skills (`skills/list`), custom prompts.
// Shapes verified against codex-cli 0.156.1 (`skills/list` → `{ data: [{ cwd,
// skills }] }`; a skill runs as a `{ type:'skill', name, path }` input item;
// `thread/compact/start` answers `{}` and runs as a turn of its own).
// ============================================================================

const PROBE_SKILL = {
  name: 'probe',
  description: 'A long description written for the model to read',
  shortDescription: 'Probe the project',
  path: '/repo/.agents/skills/probe/SKILL.md',
  scope: 'repo',
  enabled: true,
};

/** Answer `skills/list` (and `thread/compact/start`) on the fake app-server. */
function withSkills(server: FakeAppServer, skills: unknown[]): { lists: () => number } {
  let lists = 0;
  server.handle((msg) => {
    if (msg.method === 'skills/list') {
      lists += 1;
      server.feed([
        JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          result: { data: [{ cwd: msg.params.cwds[0], skills, errors: [] }] },
        }),
      ]);
    } else if (msg.method === 'thread/compact/start') {
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: {} })]);
    }
  });
  return { lists: () => lists };
}

/** Run [fn] with an empty home, so no real `~/.codex/prompts` leaks in. */
async function withHome<T>(files: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const { mkdtemp, mkdir, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join, dirname } = await import('node:path');
  const home = await mkdtemp(join(tmpdir(), 'uxnan-codex-home-'));
  for (const [rel, body] of Object.entries(files)) {
    await mkdir(dirname(join(home, rel)), { recursive: true });
    await writeFile(join(home, rel), body, 'utf8');
  }
  // `os.homedir()` reads HOME on POSIX and USERPROFILE on Windows.
  const keys = ['HOME', 'USERPROFILE'] as const;
  const previous = keys.map((k) => process.env[k]);
  for (const k of keys) process.env[k] = home;
  try {
    return await fn();
  } finally {
    keys.forEach((k, i) => {
      if (previous[i] === undefined) delete process.env[k];
      else process.env[k] = previous[i];
    });
    await rm(home, { recursive: true, force: true });
  }
}

test('parseCodexSkills keeps enabled skills, by their short description', () => {
  assert.deepEqual(
    parseCodexSkills({
      data: [
        {
          cwd: '/repo',
          skills: [
            PROBE_SKILL,
            { ...PROBE_SKILL, name: 'off', enabled: false },
            {
              name: 'styled',
              description: 'Long',
              interface: { shortDescription: 'From the interface' },
              path: '/s/SKILL.md',
            },
            { name: 'plain', description: 'Only this', path: '/p/SKILL.md' },
            { name: 'no-path', description: 'x' },
          ],
        },
        { cwd: '/other', skills: [PROBE_SKILL] },
      ],
    }),
    [
      { name: 'probe', path: PROBE_SKILL.path, description: 'Probe the project' },
      { name: 'styled', path: '/s/SKILL.md', description: 'From the interface' },
      { name: 'plain', path: '/p/SKILL.md', description: 'Only this' },
    ],
  );
  assert.equal(parseCodexSkills({ nope: true }), undefined);
});

test('CodexAdapter lists compact, its skills and custom prompts — a prompt keeps its name', async () => {
  const { adapter, server } = setup();
  const counter = withSkills(server, [PROBE_SKILL, { ...PROBE_SKILL, name: 'review' }]);
  const commands = await withHome(
    { '.codex/prompts/review.md': '---\ndescription: My review\n---\nReview $ARGUMENTS' },
    () => adapter.listCommands('/repo'),
  );
  assert.deepEqual(
    commands.map((c) => [c.name, c.source, c.description ?? '']),
    [
      ['compact', 'builtin', 'Summarize the conversation to free up context'],
      ['probe', 'skill', 'Probe the project'],
      ['review', 'custom', 'My review'],
    ],
  );
  // Asked in that folder, then reused for it.
  const ask = server.sent.find((m: any) => m.method === 'skills/list') as any;
  assert.deepEqual(ask.params, { cwds: ['/repo'] });
  await withHome({}, () => adapter.listCommands('/repo'));
  assert.equal(counter.lists(), 1);
});

test('CodexAdapter runs a skill as a skill input item, the arguments as its text', async () => {
  const { adapter, server } = setup();
  withSkills(server, [PROBE_SKILL]);
  const { until } = collect(adapter);
  await withHome({}, async () => {
    assert.equal(await adapter.expandCommand('probe', 'the API'), '/probe the API');
    void adapter.sendTurn({
      threadId: 't1',
      turnId: 'u1',
      text: '/probe the API\n\n[image: a.png]',
      cwd: '/repo',
      command: { name: 'probe', args: 'the API' },
    });
    await waitForTurnStarted(until);
    await new Promise((r) => setTimeout(r, 20));
  });
  const turnStart = server.sent.find((m: any) => m.method === 'turn/start') as any;
  assert.deepEqual(turnStart.params.input, [
    { type: 'text', text: 'the API\n\n[image: a.png]' },
    { type: 'skill', name: 'probe', path: PROBE_SKILL.path },
  ]);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await new Promise((r) => setImmediate(r));
});

test('CodexAdapter expands a custom prompt and sends it as plain text', async () => {
  const { adapter, server } = setup();
  withSkills(server, [PROBE_SKILL]);
  const { until } = collect(adapter);
  await withHome({ '.codex/prompts/probe.md': 'Prompt body: $ARGUMENTS' }, async () => {
    const text = await adapter.expandCommand('probe', 'x');
    assert.equal(text, 'Prompt body: x');
    void adapter.sendTurn({
      threadId: 't1',
      turnId: 'u1',
      text,
      cwd: '/repo',
      command: { name: 'probe', args: 'x' },
    });
    await waitForTurnStarted(until);
    await new Promise((r) => setTimeout(r, 20));
  });
  const turnStart = server.sent.find((m: any) => m.method === 'turn/start') as any;
  assert.deepEqual(turnStart.params.input, [{ type: 'text', text: 'Prompt body: x' }]);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  await new Promise((r) => setImmediate(r));
});

test('CodexAdapter compacts natively, as a turn of its own', async () => {
  const { adapter, server } = setup();
  withSkills(server, []);
  const { done, until } = collect(adapter);
  await withHome({}, async () => {
    void adapter.sendTurn({
      threadId: 't1',
      turnId: 'u1',
      text: '/compact',
      command: { name: 'compact' },
    });
    await waitForTurnStarted(until);
    await new Promise((r) => setTimeout(r, 20));
  });
  const compact = server.sent.find((m: any) => m.method === 'thread/compact/start') as any;
  assert.deepEqual(compact.params, { threadId: '019codex-thread-aaaa-bbbb-cccccccccccc' });
  assert.equal(
    server.sent.some((m: any) => m.method === 'turn/start'),
    false,
  );
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/started',
      params: { threadId: CODEX_THREAD, turn: { id: 'compact-1' } },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: { threadId: CODEX_THREAD, item: { type: 'contextCompaction' } },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  const events = await done;
  assert.ok(events.some((e) => e.type === 'block'));
  assert.equal(events.at(-1)?.type, 'turn_completed');
});

// ============================================================================
// Questions (`item/tool/requestUserInput`), stdin approvals, model paging and
// generated images — against the schema of codex-cli 0.162.1.
// ============================================================================

const CODEX_QUESTIONS = [
  {
    id: 'stack',
    header: 'Stack',
    question: 'Which stack?',
    isOther: true,
    isSecret: false,
    options: [
      { label: 'Rust', description: 'Fast' },
      { label: 'Go', description: '' },
    ],
  },
  {
    id: 'name',
    header: 'Name',
    question: 'Your name?',
    isOther: false,
    isSecret: true,
    options: null,
  },
];

test('describeUserInputRequest maps Codex questions and leaves out the ones it cannot answer', () => {
  const pending = describeUserInputRequest({
    threadId: CODEX_THREAD,
    turnId: 'codex-turn-1',
    itemId: 'q-1',
    isBlocking: true,
    questions: [
      ...CODEX_QUESTIONS,
      { header: 'No text', id: 'no-text', question: 42, isOther: false, options: null },
      { header: 'No id', question: 'Which one?', isOther: false, options: null },
    ],
  });
  assert.deepEqual(pending.ids, ['stack', 'name']);
  assert.deepEqual(pending.questions, [
    {
      question: 'Which stack?',
      header: 'Stack',
      options: [{ label: 'Rust', description: 'Fast' }, { label: 'Go' }],
      custom: true,
    },
    // No choices at all: the person can only answer in their own words.
    { question: 'Your name?', header: 'Name', options: [], custom: true },
  ]);
});

test('questionReply files each answer under its Codex id and leaves skipped questions out', () => {
  const pending = describeUserInputRequest({ questions: CODEX_QUESTIONS });
  assert.deepEqual(questionReply(pending, [['Rust'], ['Ada']]), {
    answers: { stack: { answers: ['Rust'] }, name: { answers: ['Ada'] } },
  });
  assert.deepEqual(questionReply(pending, [[], ['']]), { answers: {} });
  assert.deepEqual(questionReply(pending, []), { answers: {} });
});

/** Start a turn, send Codex a `requestUserInput`, and resolve with the reply it gets. */
async function userInputReply(
  options: Parameters<typeof setup>[0],
  questions: unknown[],
): Promise<{ result?: unknown; error?: unknown }> {
  const { adapter, server } = setup(options);
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  const reply = new Promise<{ result?: unknown; error?: unknown }>((resolve) => {
    server.handle((msg) => {
      if (msg.id === 55) resolve(msg);
    });
  });
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      id: 55,
      method: 'item/tool/requestUserInput',
      params: {
        threadId: CODEX_THREAD,
        turnId: 'codex-turn-1',
        itemId: 'q-1',
        isBlocking: true,
        questions,
      },
    }),
  ]);
  return reply;
}

test('CodexAdapter puts requestUserInput questions to the person and answers each by its Codex id', async () => {
  let asked: { threadId: string; questions: unknown } | undefined;
  const reply = await userInputReply(
    {
      onQuestionRequest: async (threadId, questions) => {
        asked = { threadId, questions };
        return [['Rust'], ['typed by hand']];
      },
    },
    CODEX_QUESTIONS,
  );
  assert.deepEqual(reply.result, {
    answers: { stack: { answers: ['Rust'] }, name: { answers: ['typed by hand'] } },
  });
  assert.equal(asked?.threadId, 't1');
  assert.deepEqual(asked?.questions, [
    {
      question: 'Which stack?',
      header: 'Stack',
      options: [{ label: 'Rust', description: 'Fast' }, { label: 'Go' }],
      custom: true,
    },
    { question: 'Your name?', header: 'Name', options: [], custom: true },
  ]);
});

test('CodexAdapter withdraws the card of a request Codex settled itself (serverRequest/resolved)', async () => {
  let withdrawn = false;
  const { adapter, server } = setup({
    onQuestionRequest: (_threadId, _questions, signal) =>
      new Promise((resolve) => {
        signal?.addEventListener('abort', () => {
          withdrawn = true;
          resolve([]);
        });
      }),
  });
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  const reply = new Promise<{ result?: unknown }>((resolve) => {
    server.handle((msg) => {
      if (msg.id === 77) resolve(msg);
    });
  });
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      id: 77,
      method: 'item/tool/requestUserInput',
      params: {
        threadId: CODEX_THREAD,
        turnId: 'codex-turn-1',
        itemId: 'q-2',
        questions: CODEX_QUESTIONS,
      },
    }),
  ]);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(withdrawn, false, 'the person is still being asked');
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'serverRequest/resolved',
      params: { threadId: CODEX_THREAD, requestId: 77 },
    }),
  ]);
  assert.deepEqual((await reply).result, { answers: {} });
  assert.equal(withdrawn, true);
});

test('CodexAdapter answers a requestUserInput the person skipped with no answers', async () => {
  const reply = await userInputReply({ onQuestionRequest: async () => [[], []] }, CODEX_QUESTIONS);
  assert.deepEqual(reply.result, { answers: {} });
});

test('CodexAdapter answers a requestUserInput with no answers when no question callback is wired', async () => {
  const reply = await userInputReply({}, CODEX_QUESTIONS);
  assert.deepEqual(reply.result, { answers: {} });
});

test('CodexAdapter names a stdin write as a write to a running command, and shows no input text', async () => {
  let seen: ApprovalRequestInfo | undefined;
  const { adapter, server } = setup({
    onApprovalRequest: async (_threadId, info) => {
      seen = info;
      return 'approve';
    },
  });
  const { until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  const reply = new Promise<any>((resolve) => {
    server.handle((msg) => {
      if (msg.id === 66) resolve(msg);
    });
  });
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      id: 66,
      method: 'item/commandExecution/requestApproval',
      params: {
        threadId: CODEX_THREAD,
        turnId: 'codex-turn-1',
        itemId: 'call-stdin',
        kind: 'writeStdin',
        // What is typed can be a password: it must not reach the card.
        command: 'hunter2',
        cwd: 'C:/tmp',
      },
    }),
  ]);
  assert.equal((await reply).result?.decision, 'accept');
  assert.equal(seen?.toolName, 'codex.writeStdin');
  assert.equal(seen?.action, "Codex wants to write to a running command's input");
  assert.deepEqual(seen?.input, {});
});

test('CodexAdapter lists every page of model/list until the cursor runs out', async () => {
  const server = new FakeAppServer();
  allServers.push(server);
  const requested: unknown[] = [];
  server.handle((msg) => {
    if (msg.method === 'initialize') {
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result: { ok: true } })]);
    } else if (msg.method === 'model/list') {
      requested.push(msg.params);
      const onFirstPage = msg.params.cursor === null;
      const result = onFirstPage
        ? { data: [{ id: 'gpt-6-luna', displayName: 'GPT-6 Luna' }], nextCursor: 'page-2' }
        : {
            data: [
              { id: 'gpt-5.6-terra', displayName: 'GPT-5.6 Terra' },
              { id: 'gpt-5.6-luna', displayName: 'GPT-5.6 Luna' },
            ],
            nextCursor: null,
          };
      server.feed([JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })]);
    }
  });
  const adapter = new CodexAdapter({ binaryPath: 'codex', spawnAppServer: () => server.spawn() });
  allAdapters.push(adapter);
  const models = await adapter.listModels();
  assert.deepEqual(
    models.map((m) => m.id),
    ['gpt-6-luna', 'gpt-5.6-terra', 'gpt-5.6-luna'],
  );
  assert.deepEqual(requested, [
    { cursor: null, limit: 50, includeHidden: false },
    { cursor: 'page-2', limit: 50, includeHidden: false },
  ]);
});

test('CodexAdapter shows a generated image as a row naming its saved file, and a failed one with its failure', async () => {
  const { adapter, server } = setup({});
  const { done, until } = collect(adapter);
  void adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await waitForTurnStarted(until);
  server.feed([
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: {
        threadId: CODEX_THREAD,
        item: {
          type: 'imageGeneration',
          id: 'img-1',
          status: 'completed',
          // The base64 image: it must not be shown.
          result: 'iVBORw0KGgo=',
          savedPath: '/tmp/out/img-1.png',
          failure: null,
        },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: {
        threadId: CODEX_THREAD,
        item: {
          type: 'imageGeneration',
          id: 'img-2',
          status: 'failed',
          result: '',
          savedPath: null,
          failure: { type: 'usageLimitExceeded', limitId: 'images' },
        },
      },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'item/completed',
      params: { threadId: CODEX_THREAD, item: { type: 'sleep', id: 'sleep-1', durationMs: 500 } },
    }),
    JSON.stringify({
      jsonrpc: '2.0',
      method: 'turn/completed',
      params: { threadId: CODEX_THREAD, turn: { status: 'completed' } },
    }),
  ]);
  const events = await done;
  const tools = events
    .filter((event) => event.type === 'block')
    .map((event) => (event.data as any).content)
    .filter((content) => content.type === 'tool');
  assert.equal(tools.length, 2, 'the sleep item shows nothing');
  assert.equal(tools[0].toolName, 'generate_image');
  assert.equal(tools[0].toolId, 'img-1');
  assert.deepEqual(tools[0].input, { path: '/tmp/out/img-1.png' });
  assert.equal(tools[0].output, undefined);
  assert.equal(tools[0].isError, false);
  assert.equal(tools[1].toolId, 'img-2');
  assert.deepEqual(tools[1].input, {});
  assert.equal(tools[1].output, 'image generation failed (usageLimitExceeded)');
  assert.equal(tools[1].isError, true);
});
