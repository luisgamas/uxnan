import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { GrokAdapter, mapGrokModels, type SpawnedAcp } from '../../src/index.js';
import {
  effortOptionId,
  grokQuestions,
  modelContextWindow,
  parseGrokCommands,
  permissionFor,
  permissionLoads,
  permissionMeta,
  promptContextTokens,
} from '../../src/adapters/grok-adapter.js';
import type { AgentStreamEvent, QuestionItem } from '@uxnan/shared';

// A fake `grok agent stdio` process: an ndjson JSON-RPC peer over PassThrough
// streams. The handshake (initialize / session/new / session/set_model /
// session/set_config_option / session/load) is auto-answered; a per-test handler drives
// the prompt turn. `initialize` returns Grok's `_meta.modelState` so the adapter
// can discover models from the handshake.
class FakeAcp {
  readonly stdin = new PassThrough();
  readonly stdout = new PassThrough();
  readonly sent: any[] = [];
  private closeCbs: ((code: number | null) => void)[] = [];
  private handlers: Array<(m: any) => void> = [];
  sessionId = 'grok_sess_1';
  /** `agentCapabilities` the handshake advertises (none by default). */
  agentCapabilities: unknown = undefined;
  /** The `_meta` a `session/new` answer carries (Grok's `modelState`), if any. */
  sessionMeta: unknown = undefined;

  constructor() {
    let buf = '';
    this.stdin.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf-8');
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        let m: any;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        this.sent.push(m);
        for (const h of this.handlers) h(m);
      }
    });
    // Auto-handshake.
    this.handle((m) => {
      if (m.method === 'initialize') {
        this.reply(m.id, {
          protocolVersion: 1,
          authMethods: [],
          ...(this.agentCapabilities ? { agentCapabilities: this.agentCapabilities } : {}),
          _meta: {
            modelState: {
              currentModelId: 'grok-4.5',
              availableModels: [
                {
                  modelId: 'grok-4.5',
                  name: 'Grok 4.5',
                  description: 'frontier',
                  _meta: {
                    totalContextTokens: 500000,
                    supportsReasoningEffort: true,
                    reasoningEfforts: [
                      { id: 'high', value: 'high', label: 'High Effort', default: true },
                      { id: 'low', value: 'low', label: 'Low Effort', default: false },
                    ],
                  },
                },
                {
                  modelId: 'grok-composer-2.5-fast',
                  name: 'Composer 2.5',
                  _meta: { totalContextTokens: 200000 },
                },
              ],
            },
          },
        });
      } else if (m.method === 'session/new')
        this.reply(m.id, {
          sessionId: this.sessionId,
          ...(this.sessionMeta ? { _meta: this.sessionMeta } : {}),
          // As Grok answers: effort is a `thought_level` config option.
          configOptions: [
            { id: 'model', category: 'model', type: 'select', currentValue: 'grok-4.5' },
            {
              id: 'reasoning_effort',
              category: 'thought_level',
              type: 'select',
              currentValue: 'high',
            },
          ],
        });
      else if (m.method === 'session/load') {
        if (this.loadFails)
          this.feed({
            jsonrpc: '2.0',
            id: m.id,
            error: { code: -32602, message: 'Session not found' },
          });
        else this.reply(m.id, {});
      } else if (m.method === 'session/set_config_option') this.reply(m.id, { configOptions: [] });
      else if (m.method === 'session/set_model')
        this.reply(m.id, { _meta: { model: { Ok: m.params?.modelId } } });
      else if (m.method === 'session/set_mode') {
        // As Grok 1.0.104 answers: it validates the id, then says the mode changed.
        if (!this.refuseModes && (m.params?.modeId === 'plan' || m.params?.modeId === 'default')) {
          this.reply(m.id, {});
          this.update({ sessionUpdate: 'current_mode_update', currentModeId: m.params.modeId });
        } else
          this.feed({
            jsonrpc: '2.0',
            id: m.id,
            error: {
              code: -32602,
              message: 'Invalid params',
              data: `unknown mode id: ${m.params?.modeId}`,
            },
          });
      }
    });
  }

  /** Answer `session/load` with an error, as for a session the CLI no longer has. */
  loadFails = false;
  /** Answer `session/set_mode` with an unknown-mode error, as a Grok without plan mode would. */
  refuseModes = false;
  handle(h: (m: any) => void): void {
    this.handlers.push(h);
  }
  feed(obj: unknown): void {
    this.stdout.write(`${JSON.stringify(obj)}\n`);
  }
  reply(id: number | string, result: unknown): void {
    this.feed({ jsonrpc: '2.0', id, result });
  }
  /** Push a `session/update` notification. */
  update(update: unknown): void {
    this.feed({
      jsonrpc: '2.0',
      method: 'session/update',
      params: { sessionId: this.sessionId, update },
    });
  }
  /** Push a `session/request_permission` server request (adapter must reply). */
  requestPermission(id: number, toolCall: unknown, options: unknown): void {
    this.feed({
      jsonrpc: '2.0',
      id,
      method: 'session/request_permission',
      params: { sessionId: this.sessionId, toolCall, options },
    });
  }
  close(code: number | null = 0): void {
    for (const cb of this.closeCbs) cb(code);
    this.stdout.end();
  }
  spawn(): SpawnedAcp {
    return {
      stdin: this.stdin,
      stdout: this.stdout,
      onClose: (cb) => this.closeCbs.push(cb),
      kill: () => this.close(),
    };
  }
}

const servers: FakeAcp[] = [];
const adapters: GrokAdapter[] = [];
after(async () => {
  for (const s of servers) s.close();
  for (const a of adapters) await a.stop();
});

function setup(
  opts: {
    onApprovalRequest?: (
      threadId: string,
      info: { toolName: string; input: Record<string, unknown>; action?: string },
    ) => Promise<'approve' | 'reject' | 'approveSession'>;
    onQuestionRequest?: (threadId: string, questions: QuestionItem[]) => Promise<string[][]>;
  } = {},
): { adapter: GrokAdapter; server: FakeAcp } {
  const server = new FakeAcp();
  servers.push(server);
  const adapter = new GrokAdapter({
    binaryPath: 'grok',
    spawnAcp: () => server.spawn(),
    ...(opts.onApprovalRequest ? { onApprovalRequest: opts.onApprovalRequest } : {}),
    ...(opts.onQuestionRequest ? { onQuestionRequest: opts.onQuestionRequest } : {}),
  });
  adapters.push(adapter);
  return { adapter, server };
}

function collect(adapter: GrokAdapter): Promise<AgentStreamEvent[]> {
  const events: AgentStreamEvent[] = [];
  return new Promise((resolve) => {
    adapter.onEvent((e) => {
      events.push(e);
      if (e.type === 'turn_completed' || e.type === 'turn_error' || e.type === 'turn_aborted')
        resolve(events);
    });
  });
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

/**
 * Run one turn in which the model makes Grok send `method` (a server request
 * with id 900) with `params`; resolves with the reply the adapter gave it.
 */
async function serverRequestTurn(
  adapter: GrokAdapter,
  server: FakeAcp,
  method: string,
  params: Record<string, unknown>,
  accessMode: 'requestApproval' | 'fullAccess' = 'fullAccess',
): Promise<{ reply: any; events: AgentStreamEvent[] }> {
  const done = collect(adapter);
  const answered = new Promise<any>((resolve) =>
    server.handle((m) => {
      if (m.id === 900 && m.result !== undefined) resolve(m.result);
    }),
  );
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.feed({
      jsonrpc: '2.0',
      id: 900,
      method,
      params: { sessionId: server.sessionId, ...params },
    });
    void answered.then(() => server.reply(m.id, { stopReason: 'end_turn' }));
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go', accessMode });
  const events = await done;
  return { reply: await answered, events };
}

/** Grok's `ask_user_question` params for one single-select question. */
const LANGUAGE_QUESTION = {
  toolCallId: 'call-1',
  questions: [
    {
      question: 'Which language do you prefer?',
      options: [
        { label: 'Python', description: 'Prefer Python' },
        { label: 'Bash', description: 'Prefer Bash' },
      ],
      multiSelect: null,
    },
  ],
  mode: 'default',
};

test('mapGrokModels maps context window, default flag, and reasoning knob', () => {
  const models = mapGrokModels({
    currentModelId: 'grok-4.5',
    availableModels: [
      {
        modelId: 'grok-4.5',
        name: 'Grok 4.5',
        description: 'frontier',
        _meta: {
          totalContextTokens: 500000,
          supportsReasoningEffort: true,
          reasoningEfforts: [
            { id: 'high', value: 'high', label: 'High Effort', default: true },
            { id: 'low', value: 'low', label: 'Low Effort', default: false },
          ],
        },
      },
      {
        modelId: 'grok-composer-2.5-fast',
        name: 'Composer 2.5',
        _meta: { totalContextTokens: 200000 },
      },
    ],
  });
  const byId = Object.fromEntries(models.map((m) => [m.id, m]));
  assert.equal(byId['grok-4.5']?.displayName, 'Grok 4.5');
  assert.equal(byId['grok-4.5']?.contextWindow, 500000);
  assert.equal(byId['grok-4.5']?.isDefault, true);
  // The reasoning knob is advertised with Grok's own labels + default.
  const opt = byId['grok-4.5']?.options?.[0];
  assert.equal(opt?.key, 'reasoning');
  assert.equal(opt?.kind, 'enum');
  assert.deepEqual(opt?.values, [
    { value: 'high', label: 'High Effort' },
    { value: 'low', label: 'Low Effort' },
  ]);
  assert.equal(opt?.default, 'high');
  // A model with no reasoning-effort support advertises no knob.
  assert.equal(byId['grok-composer-2.5-fast']?.options, undefined);
  assert.equal(byId['grok-composer-2.5-fast']?.contextWindow, 200000);
  assert.equal(byId['grok-composer-2.5-fast']?.isDefault, undefined);
});

test('a config-pinned default overrides Grok’s own current model', () => {
  const models = mapGrokModels(
    { currentModelId: 'grok-4.5', availableModels: [{ modelId: 'grok-4.5' }, { modelId: 'x' }] },
    'x',
  );
  const byId = Object.fromEntries(models.map((m) => [m.id, m]));
  assert.equal(byId['x']?.isDefault, true);
  assert.equal(byId['grok-4.5']?.isDefault, undefined);
});

test('GrokAdapter discovers models from the initialize handshake', async () => {
  const { adapter } = setup();
  const models = await adapter.listModels();
  const ids = models.map((m) => m.id).sort();
  assert.deepEqual(ids, ['grok-4.5', 'grok-composer-2.5-fast']);
  assert.equal(models.find((m) => m.id === 'grok-4.5')?.contextWindow, 500000);
});

test('GrokAdapter stop ends the grok process it started, even one only asked for models', async () => {
  // A live child keeps a stopping bridge from exiting, so a restart or a
  // self-update would wait on it forever (seen on a real service).
  const { adapter, server } = setup();
  let killed = 0;
  const spawn = server.spawn.bind(server);
  server.spawn = () => ({ ...spawn(), kill: () => void (killed += 1) });
  await adapter.listModels();
  await adapter.stop();
  assert.equal(killed, 1);
});

test('GrokAdapter hands a session the desktop tools only when Grok takes HTTP MCP servers', async () => {
  const mcpServers = [
    { name: 'uxnan', url: 'http://127.0.0.1:51233/mcp', token: 'b'.repeat(43) },
    { name: 'uxnan-browser', url: 'http://127.0.0.1:51234/mcp', token: 'k'.repeat(43) },
  ];
  for (const http of [true, false]) {
    const { adapter, server } = setup();
    if (http) server.agentCapabilities = { mcpCapabilities: { http: true } };
    server.handle((m) => {
      if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
    });
    const done = collect(adapter);
    await adapter.sendTurn({
      threadId: `mcp-${http}`,
      turnId: 'u1',
      text: 'hi',
      cwd: '/w/a b',
      mcpServers: mcpServers,
    });
    await done;
    const created = server.sent.find((m) => m.method === 'session/new');
    if (http) {
      assert.deepEqual(created.params.mcpServers, [
        {
          type: 'http',
          name: 'uxnan',
          url: mcpServers[0]!.url,
          headers: [
            { name: 'Authorization', value: `Bearer ${mcpServers[0]!.token}` },
            { name: 'x-uxnan-cwd', value: '%2Fw%2Fa%20b' },
          ],
        },
        {
          type: 'http',
          name: 'uxnan-browser',
          url: mcpServers[1]!.url,
          headers: [
            { name: 'Authorization', value: `Bearer ${mcpServers[1]!.token}` },
            { name: 'x-uxnan-cwd', value: '%2Fw%2Fa%20b' },
          ],
        },
      ]);
    } else {
      assert.deepEqual(created.params.mcpServers, []);
    }
  }
});

test('GrokAdapter streams thinking/text/blocks and completes on prompt result', async () => {
  const { adapter, server } = setup();
  const done = collect(adapter);

  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.update({
      sessionUpdate: 'agent_thought_chunk',
      content: { type: 'text', text: 'Thinking…' },
    });
    server.update({
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'Hello ' },
    });
    server.update({
      sessionUpdate: 'agent_message_chunk',
      content: { type: 'text', text: 'world' },
    });
    server.update({
      sessionUpdate: 'tool_call',
      toolCallId: 't1',
      title: 'shell',
      kind: 'execute',
      status: 'in_progress',
      rawInput: { command: 'ls' },
    });
    server.update({
      sessionUpdate: 'tool_call_update',
      toolCallId: 't1',
      status: 'completed',
      content: [{ type: 'content', content: { type: 'text', text: 'a.txt' } }],
    });
    server.reply(m.id, { stopReason: 'end_turn' });
  });

  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi', service: 'grok-4.5' });
  const events = await done;

  const thinking = events.filter((e) => e.type === 'thinking').map((e) => (e.data as any).text);
  assert.deepEqual(thinking, ['Thinking…']);
  const deltas = events.filter((e) => e.type === 'delta').map((e) => (e.data as any).text);
  assert.deepEqual(deltas, ['Hello ', 'world']);
  const blocks = events.filter((e) => e.type === 'block').map((e) => (e.data as any).content);
  // Shown as it starts, then replaced by its result (same id).
  assert.deepEqual(blocks[0], {
    type: 'command_execution',
    command: 'ls',
    status: 'running',
    blockId: 't1',
  });
  assert.deepEqual(blocks[1], {
    type: 'command_execution',
    command: 'ls',
    status: 'completed',
    output: 'a.txt',
    blockId: 't1',
  });
  const completed = events.find((e) => e.type === 'turn_completed');
  assert.equal((completed?.data as any).text, 'Hello world');
  // The model was set for the session via the standard ACP method.
  assert.ok(
    server.sent.some((m) => m.method === 'session/set_model' && m.params.modelId === 'grok-4.5'),
  );
});

test('GrokAdapter applies the chosen reasoning effort through its thought_level config option', async () => {
  const { adapter, server } = setup();
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  await adapter.sendTurn({
    threadId: 't1',
    turnId: 'u1',
    text: 'go',
    options: { reasoning: 'low' },
  });
  await done;
  assert.ok(
    server.sent.some(
      (m) =>
        m.method === 'session/set_config_option' &&
        m.params.configId === 'reasoning_effort' &&
        m.params.value === 'low',
    ),
  );
  // `session/set_mode` is the session's mode (plan / default), never an effort knob.
  assert.equal(
    server.sent.some((m) => m.method === 'session/set_mode'),
    false,
  );
});

test('GrokAdapter routes session/request_permission → approval → reply optionId', async () => {
  const seen: { toolName: string; input: Record<string, unknown> }[] = [];
  const { adapter, server } = setup({
    onApprovalRequest: (_t, info) => {
      seen.push(info);
      return Promise.resolve('approveSession');
    },
  });
  const done = collect(adapter);

  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.requestPermission(
      99,
      { toolCallId: 't1', title: 'shell', kind: 'execute', rawInput: { command: 'rm -rf x' } },
      [
        { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
        { optionId: 'always', name: 'Always', kind: 'allow_always' },
        { optionId: 'deny', name: 'Reject', kind: 'reject_once' },
      ],
    );
  });

  await adapter.sendTurn({
    threadId: 't1',
    turnId: 'u1',
    text: 'go',
    accessMode: 'requestApproval',
  });
  await tick();
  await tick();

  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.toolName, 'shell');
  // approveSession → the allow_always option ("always").
  const reply = server.sent.find((m) => m.id === 99 && m.result?.outcome);
  assert.deepEqual(reply.result.outcome, { outcome: 'selected', optionId: 'always' });

  server.reply(server.sent.find((m) => m.method === 'session/prompt').id, {
    stopReason: 'end_turn',
  });
  await done;
});

test('GrokAdapter sends what its own reviewer escalates to the phone under approveForMe', async () => {
  const asked: string[] = [];
  const { adapter, server } = setup({
    onApprovalRequest: (_t, info) => {
      asked.push(info.toolName);
      return Promise.resolve('reject');
    },
  });
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.requestPermission(7, { toolCallId: 't', title: 'exec', kind: 'execute' }, [
      { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
      { optionId: 'deny', name: 'Reject', kind: 'reject_once' },
    ]);
    setTimeout(() => server.reply(m.id, { stopReason: 'end_turn' }), 10);
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go', accessMode: 'approveForMe' });
  await done;
  assert.deepEqual(asked, ['exec']);
  const reply = server.sent.find((m) => m.id === 7 && m.result?.outcome);
  assert.deepEqual(reply.result.outcome, { outcome: 'selected', optionId: 'deny' });
});

test('GrokAdapter auto-approves without the phone under fullAccess', async () => {
  let called = 0;
  const { adapter, server } = setup({
    onApprovalRequest: () => {
      called += 1;
      return Promise.resolve('reject');
    },
  });
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.requestPermission(7, { toolCallId: 't', title: 'exec', kind: 'execute' }, [
      { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
    ]);
    setTimeout(() => server.reply(m.id, { stopReason: 'end_turn' }), 10);
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go', accessMode: 'fullAccess' });
  await done;
  assert.equal(called, 0); // phone never consulted
  const reply = server.sent.find((m) => m.id === 7 && m.result?.outcome);
  assert.deepEqual(reply.result.outcome, { outcome: 'selected', optionId: 'allow' });
});

test('GrokAdapter emits a plan block from a plan update', async () => {
  const { adapter, server } = setup();
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.update({
      sessionUpdate: 'plan',
      entries: [
        { content: 'Step A', priority: 'high', status: 'completed' },
        { content: 'Step B', priority: 'medium', status: 'in_progress' },
      ],
    });
    server.reply(m.id, { stopReason: 'end_turn' });
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'plan it' });
  const events = await done;
  const plan = events
    .filter((e) => e.type === 'block')
    .map((e) => (e.data as any).content)
    .find((c) => c.type === 'plan');
  assert.deepEqual(plan.state.steps, [
    { description: 'Step A', status: 'completed' },
    { description: 'Step B', status: 'in_progress' },
  ]);
});

test('GrokAdapter reuses the session id across turns and cancels', async () => {
  const { adapter, server } = setup();
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  const first = collect(adapter);
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'one' });
  await first;

  const newCalls = server.sent.filter((m) => m.method === 'session/new').length;
  const second = collect(adapter);
  await adapter.sendTurn({ threadId: 't1', turnId: 'u2', text: 'two' });
  await second;
  // session/new is called once (turn 2 reuses via session/load).
  assert.equal(newCalls, 1);
  assert.equal(adapter.nativeSessionId('t1'), 'grok_sess_1');
});

// After a restart (or when a conversation takes over a terminal's session)
// the bridge hands the stored id back: the first turn re-attaches it with
// `session/load` instead of opening a new session.
test('GrokAdapter loads an adopted session instead of opening a new one', async () => {
  const { adapter, server } = setup();
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  adapter.adoptNativeSession('t1', 'stored_sess');
  const done = collect(adapter);
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go on' });
  await done;
  const load = server.sent.find((m) => m.method === 'session/load');
  assert.equal(load?.params.sessionId, 'stored_sess');
  assert.equal(
    server.sent.some((m) => m.method === 'session/new'),
    false,
  );
  const prompt = server.sent.find((m) => m.method === 'session/prompt');
  assert.equal(prompt?.params.sessionId, 'stored_sess');
  assert.equal(adapter.nativeSessionId('t1'), 'stored_sess');
});

test('GrokAdapter opens a fresh session when the adopted one cannot be loaded', async () => {
  const { adapter, server } = setup();
  server.loadFails = true;
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  adapter.adoptNativeSession('t1', 'gone_sess');
  const events = collect(adapter);
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'still there?' });
  const done = await events;
  assert.equal(
    done.some((e) => e.type === 'turn_error'),
    false,
  );
  assert.equal(adapter.nativeSessionId('t1'), 'grok_sess_1');
});

test('GrokAdapter starts the replacement session from what the thread said so far', async () => {
  const { adapter, server } = setup();
  server.loadFails = true;
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  adapter.adoptNativeSession('t1', 'gone_sess');
  const events = collect(adapter);
  await adapter.sendTurn({
    threadId: 't1',
    turnId: 'u1',
    text: 'still there?',
    recoverHistory: () => Promise.resolve('[history]'),
  });
  await events;
  const prompt = server.sent.find((m) => m.method === 'session/prompt');
  assert.equal(prompt?.params.prompt[0].text, '[history]\n\nstill there?');
});

test('GrokAdapter cancelTurn sends session/cancel and emits turn_aborted', async () => {
  const { adapter, server } = setup();
  const events: AgentStreamEvent[] = [];
  adapter.onEvent((e) => events.push(e));
  // Never resolve the prompt so the turn stays in-flight.
  server.handle((m) => void m);
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hang' });
  await tick();
  await adapter.cancelTurn('t1', 'u1');
  await tick();
  assert.ok(server.sent.some((m) => m.method === 'session/cancel'));
  assert.ok(events.some((e) => e.type === 'turn_aborted'));
});

test('GrokAdapter surfaces the CLI error detail (not just "Internal error") on a failed prompt', async () => {
  const { adapter, server } = setup();
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    // Grok wraps the real reason in the JSON-RPC error's `data.message` — the
    // top-level `message` is a generic "Internal error".
    server.feed({
      jsonrpc: '2.0',
      id: m.id,
      error: {
        code: -32603,
        message: 'Internal error',
        data: {
          message: 'API error (status 402 Payment Required): Grok Build usage balance exhausted',
          http_status: 402,
        },
      },
    });
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go' });
  const events = await done;
  const err = events.find((e) => e.type === 'turn_error');
  assert.ok(err, 'a turn_error was emitted');
  const text = (err!.data as { text: string }).text;
  // The useful detail is surfaced, not swallowed by the generic JSON-RPC message.
  assert.match(text, /usage balance exhausted/);
  assert.doesNotMatch(text, /Internal error/);
});

test('listCommands opens a short session for a new folder and reads what it announces', async () => {
  const { adapter, server } = setup();
  server.handle((m) => {
    if (m.method === 'session/new') {
      // Grok announces a session's commands right after creating it.
      setTimeout(
        () =>
          server.update({
            sessionUpdate: 'available_commands_update',
            availableCommands: [
              { name: 'compact', description: 'Compress history', input: { hint: 'what to keep' } },
              { name: 'always-approve', description: 'Toggle', input: { hint: 'on|off' } },
              { name: 'review', description: 'Review the branch', input: null },
            ],
          }),
        5,
      );
    } else if (m.method === 'session/close') server.reply(m.id, {});
  });
  const commands = await adapter.listCommands('/work/app');
  assert.deepEqual(
    commands.map((c) => [c.name, c.argumentHint]),
    [
      ['compact', 'what to keep'],
      ['review', undefined],
    ],
  );
  // The listing's own session is closed, and the folder's list is reused.
  await tick();
  assert.ok(server.sent.some((m) => m.method === 'session/close'));
  const opened = server.sent.filter((m) => m.method === 'session/new').length;
  await adapter.listCommands('/work/app');
  assert.equal(server.sent.filter((m) => m.method === 'session/new').length, opened);
});

test('parseGrokCommands labels skills and leaves out what the bridge owns', () => {
  const commands = parseGrokCommands(
    [
      { name: 'figma', description: 'Import Figma', input: null },
      { name: 'statusline', description: 'Configure', input: null },
      { name: 'goal', description: 'Set a goal', input: { hint: '<objective>' } },
      { description: 'no name' },
    ],
    '/work/app',
    (name) => name === 'figma',
  );
  assert.deepEqual(commands, [
    { name: 'figma', source: 'skill', headlessSupported: true, description: 'Import Figma' },
    {
      name: 'goal',
      source: 'acp',
      headlessSupported: true,
      description: 'Set a goal',
      argumentHint: '<objective>',
    },
  ]);
});

test('effortOptionId finds the thought_level option a session announces', () => {
  assert.equal(
    effortOptionId([
      { id: 'model', category: 'model' },
      { id: 'reasoning_effort', category: 'thought_level' },
    ]),
    'reasoning_effort',
  );
  assert.equal(effortOptionId([{ id: 'mode', category: 'mode' }]), undefined);
  assert.equal(effortOptionId(undefined), undefined);
});

test('a permission request for no turn of ours is refused, never approved', async () => {
  const { adapter, server } = setup({ onApprovalRequest: () => Promise.resolve('approve') });
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.feed({
      jsonrpc: '2.0',
      id: 42,
      method: 'session/request_permission',
      params: {
        sessionId: 'someone-else',
        toolCall: { toolCallId: 't', title: 'rm -rf build', kind: 'execute' },
        options: [{ optionId: 'allow', name: 'Allow', kind: 'allow_once' }],
      },
    });
    setTimeout(() => server.reply(m.id, { stopReason: 'end_turn' }), 10);
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go', accessMode: 'fullAccess' });
  await done;
  const reply = server.sent.find((m) => m.id === 42 && m.result?.outcome);
  assert.deepEqual(reply.result.outcome, { outcome: 'cancelled' });
});

test('every access mode maps to the permission state Grok is put in', () => {
  assert.equal(permissionFor('requestApproval'), 'ask');
  assert.equal(permissionFor('plan'), 'ask');
  assert.equal(permissionFor('approveForMe'), 'auto');
  assert.equal(permissionFor('fullAccess'), 'full');
  // A caller that names no mode gets the shared default, approve for me.
  assert.equal(permissionFor(undefined), 'auto');
  // Asking is explicit: left unset, Grok would apply the user's own configuration.
  assert.deepEqual(permissionMeta('ask'), { autoMode: false, yoloMode: false });
  assert.deepEqual(permissionMeta('auto'), { autoMode: true });
  assert.deepEqual(permissionMeta('full'), { yoloMode: true });
});

test('leaving auto goes through always-approve; entering is one load', () => {
  const reset = [{ yoloMode: true }, { yoloMode: false, autoMode: false }];
  assert.deepEqual(permissionLoads('ask', 'ask'), []);
  assert.deepEqual(permissionLoads('auto', 'ask'), reset);
  assert.deepEqual(permissionLoads('full', 'ask'), reset);
  // A session this process has not set is never taken to be asking already.
  assert.deepEqual(permissionLoads(undefined, 'ask'), reset);
  assert.deepEqual(permissionLoads('ask', 'full'), [{ yoloMode: true }]);
  assert.deepEqual(permissionLoads('ask', 'auto'), [{ autoMode: true }]);
  assert.deepEqual(permissionLoads('full', 'auto'), [...reset, { autoMode: true }]);
  assert.deepEqual(permissionLoads(undefined, 'auto'), [...reset, { autoMode: true }]);
  assert.deepEqual(permissionLoads('auto', 'auto'), []);
});

/** The `_meta` of each `session/new` / `session/load` the adapter sent, in order. */
const sessionMetas = (server: FakeAcp): Array<[string, unknown]> =>
  server.sent
    .filter((m) => m.method === 'session/new' || m.method === 'session/load')
    .map((m) => [m.method, m.params._meta]);

async function runTurn(
  adapter: GrokAdapter,
  server: FakeAcp,
  turnId: string,
  accessMode: 'requestApproval' | 'approveForMe' | 'fullAccess' | 'plan',
): Promise<void> {
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  const done = collect(adapter);
  await adapter.sendTurn({ threadId: 't1', turnId, text: 'go', accessMode });
  await done;
}

test('a thread that asks first starts its session asking, whatever Grok is configured to do', async () => {
  const { adapter, server } = setup();
  await runTurn(adapter, server, 'u1', 'requestApproval');
  assert.deepEqual(sessionMetas(server), [['session/new', { autoMode: false, yoloMode: false }]]);
  await runTurn(adapter, server, 'u2', 'requestApproval');
  // The same state again: nothing to say to Grok.
  assert.equal(sessionMetas(server).length, 1);
});

test('a conversation changing access mode changes its session, in the order Grok needs', async () => {
  const { adapter, server } = setup();
  await runTurn(adapter, server, 'u1', 'approveForMe');
  await runTurn(adapter, server, 'u2', 'requestApproval');
  await runTurn(adapter, server, 'u3', 'fullAccess');
  await runTurn(adapter, server, 'u4', 'approveForMe');
  const metas = sessionMetas(server);
  assert.deepEqual(metas, [
    ['session/new', { autoMode: true }],
    // auto → ask: through always-approve and back
    ['session/load', { yoloMode: true }],
    ['session/load', { yoloMode: false, autoMode: false }],
    // ask → full
    ['session/load', { yoloMode: true }],
    // full → auto: back to ask first, then auto
    ['session/load', { yoloMode: true }],
    ['session/load', { yoloMode: false, autoMode: false }],
    ['session/load', { autoMode: true }],
  ]);
});

test('a session a new process loads is put in the state asked, not assumed to be in it', async () => {
  const { adapter, server } = setup();
  adapter.adoptNativeSession('t1', 'stored_sess');
  await runTurn(adapter, server, 'u1', 'requestApproval');
  assert.deepEqual(sessionMetas(server), [
    ['session/load', { yoloMode: true }],
    ['session/load', { yoloMode: false, autoMode: false }],
  ]);
});

test('plan only puts the session in Grok plan mode, and leaving it takes it out', async () => {
  const { adapter, server } = setup();
  const modes = () =>
    server.sent.filter((m) => m.method === 'session/set_mode').map((m) => m.params.modeId);
  await runTurn(adapter, server, 'u1', 'plan');
  assert.deepEqual(modes(), ['plan']);
  // Plan mode asks like request approval: shell commands still go to the person.
  assert.deepEqual(sessionMetas(server)[0], ['session/new', { autoMode: false, yoloMode: false }]);
  await runTurn(adapter, server, 'u2', 'plan');
  assert.deepEqual(modes(), ['plan']);
  await runTurn(adapter, server, 'u3', 'requestApproval');
  assert.deepEqual(modes(), ['plan', 'default']);
});

test('a session Grok took out of plan mode itself is put back for a plan thread', async () => {
  const { adapter, server } = setup();
  await runTurn(adapter, server, 'u1', 'plan');
  // Grok's own exit_plan_mode, once the person approved it.
  server.update({ sessionUpdate: 'current_mode_update', currentModeId: 'default' });
  await tick();
  await runTurn(adapter, server, 'u2', 'plan');
  assert.deepEqual(
    server.sent.filter((m) => m.method === 'session/set_mode').map((m) => m.params.modeId),
    ['plan', 'plan'],
  );
});

test('a mode Grok refuses fails the turn instead of running outside it', async () => {
  const { adapter, server } = setup();
  server.refuseModes = true;
  const done = collect(adapter);
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go', accessMode: 'plan' });
  const events = await done;
  const error = events.find((e) => e.type === 'turn_error');
  assert.match((error?.data as { text: string }).text, /could not switch plan mode/);
  assert.equal(
    server.sent.some((m) => m.method === 'session/prompt'),
    false,
  );
});

test('Grok takes images inline, each right after its label', async () => {
  const { adapter, server } = setup();
  assert.equal(adapter.takesInlineImages(), true);
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  const done = collect(adapter);
  await adapter.sendTurn({
    threadId: 't1',
    turnId: 'u1',
    text: 'look [Image 1: a.png] please',
    input: [
      { type: 'text', text: 'look [Image 1: a.png]' },
      { type: 'image', label: 'Image 1', mimeType: 'image/png', base64Data: 'AAAA' },
      { type: 'text', text: ' please' },
    ],
    accessMode: 'fullAccess',
  });
  await done;
  const prompt = server.sent.find((m) => m.method === 'session/prompt');
  assert.deepEqual(prompt?.params.prompt, [
    { type: 'text', text: 'look [Image 1: a.png]' },
    { type: 'image', mimeType: 'image/png', data: 'AAAA' },
    { type: 'text', text: ' please' },
  ]);
});

test('the context window is the size Grok reports in force, the first listed otherwise', () => {
  assert.equal(
    modelContextWindow({ totalContextTokens: 256000, contextWindows: [256000, 500000] }),
    256000,
  );
  assert.equal(modelContextWindow({ contextWindows: [256000, 500000] }), 256000);
  assert.equal(modelContextWindow({}), 0);
  assert.equal(modelContextWindow(undefined), 0);
});

const PLAN = {
  toolCallId: 'plan-1',
  planContent: '# Plan\n\n1. Print hi',
};

test('GrokAdapter lists the models Grok updates while the process runs', async () => {
  const { adapter, server } = setup();
  assert.deepEqual(
    (await adapter.listModels()).map((m) => m.id),
    ['grok-4.5', 'grok-composer-2.5-fast'],
  );
  server.feed({
    jsonrpc: '2.0',
    method: '_x.ai/models/update',
    params: {
      currentModelId: 'grok-4.7',
      availableModels: [
        {
          modelId: 'grok-4.7',
          name: 'Grok 4.7',
          _meta: {
            totalContextTokens: 256000,
            supportsReasoningEffort: true,
            reasoningEfforts: [{ id: 'high', value: 'high', label: 'High', default: true }],
          },
        },
      ],
    },
  });
  await tick();
  const models = await adapter.listModels();
  assert.deepEqual(
    models.map((m) => m.id),
    ['grok-4.7'],
  );
  assert.equal(models[0]?.isDefault, true);
  assert.equal(models[0]?.contextWindow, 256000);
});

test('GrokAdapter takes the model list from each new session’s answer', async () => {
  const { adapter, server } = setup();
  server.sessionMeta = {
    modelState: {
      currentModelId: 'grok-4.7',
      availableModels: [{ modelId: 'grok-4.7', name: 'Grok 4.7' }],
    },
  };
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method === 'session/prompt') server.reply(m.id, { stopReason: 'end_turn' });
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'hi' });
  await done;
  assert.deepEqual(
    (await adapter.listModels()).map((m) => m.id),
    ['grok-4.7'],
  );
});

test('GrokAdapter reports the context of the last model call, once per turn', async () => {
  const { adapter, server } = setup();
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    // Captured: the turn's usage sums both model calls; the result carries the last one.
    server.feed({
      jsonrpc: '2.0',
      method: '_x.ai/session_notification',
      params: {
        sessionId: server.sessionId,
        update: {
          sessionUpdate: 'turn_completed',
          stop_reason: 'end_turn',
          usage: { inputTokens: 39816, outputTokens: 116, totalTokens: 39932, modelCalls: 2 },
        },
      },
    });
    server.reply(m.id, {
      stopReason: 'end_turn',
      _meta: { totalTokens: 20063, inputTokens: 20032, outputTokens: 22 },
    });
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go', service: 'grok-4.5' });
  const completed = (await done).filter((e) => e.type === 'turn_completed');
  assert.equal(completed.length, 1);
  assert.equal((completed[0]?.data as any).usage.tokens, 20063);
});

test('GrokAdapter falls back to the turn usage when the prompt result has none', async () => {
  const { adapter, server } = setup();
  const done = collect(adapter);
  server.handle((m) => {
    if (m.method !== 'session/prompt') return;
    server.feed({
      jsonrpc: '2.0',
      method: '_x.ai/session_notification',
      params: {
        sessionId: server.sessionId,
        update: {
          sessionUpdate: 'turn_completed',
          usage: { inputTokens: 39816, outputTokens: 116, totalTokens: 39932 },
        },
      },
    });
    server.reply(m.id, { stopReason: 'end_turn' });
  });
  await adapter.sendTurn({ threadId: 't1', turnId: 'u1', text: 'go', service: 'grok-4.5' });
  const completed = (await done).find((e) => e.type === 'turn_completed');
  assert.equal((completed?.data as any).usage.tokens, 39932);
});

test('GrokAdapter puts ask_user_question to the person and answers with their choice', async () => {
  const asked: { threadId: string; questions: QuestionItem[] }[] = [];
  const { adapter, server } = setup({
    onQuestionRequest: (threadId, questions) => {
      asked.push({ threadId, questions });
      return Promise.resolve([['Python']]);
    },
  });
  const { reply } = await serverRequestTurn(
    adapter,
    server,
    '_x.ai/ask_user_question',
    LANGUAGE_QUESTION,
  );
  assert.deepEqual(reply, {
    outcome: 'accepted',
    answers: { 'Which language do you prefer?': 'Python' },
  });
  assert.deepEqual(asked, [
    {
      threadId: 't1',
      questions: [
        {
          question: 'Which language do you prefer?',
          options: [
            { label: 'Python', description: 'Prefer Python' },
            { label: 'Bash', description: 'Prefer Bash' },
          ],
          multiple: false,
        },
      ],
    },
  ]);
});

test('GrokAdapter joins the labels of a multi-select answer', async () => {
  const { adapter, server } = setup({
    onQuestionRequest: () => Promise.resolve([['Python', 'Bash']]),
  });
  const multi = {
    ...LANGUAGE_QUESTION,
    questions: [{ ...LANGUAGE_QUESTION.questions[0], multiSelect: true }],
  };
  const { reply } = await serverRequestTurn(adapter, server, '_x.ai/ask_user_question', multi);
  assert.deepEqual(reply, {
    outcome: 'accepted',
    answers: { 'Which language do you prefer?': 'Python, Bash' },
  });
});

test('GrokAdapter skips a question nobody answers, never failing it', async () => {
  const declined = setup({ onQuestionRequest: () => Promise.resolve([[]]) });
  const skipped = await serverRequestTurn(
    declined.adapter,
    declined.server,
    '_x.ai/ask_user_question',
    LANGUAGE_QUESTION,
  );
  assert.deepEqual(skipped.reply, { outcome: 'skip_interview' });

  const unasked = setup();
  const noRequester = await serverRequestTurn(
    unasked.adapter,
    unasked.server,
    '_x.ai/ask_user_question',
    LANGUAGE_QUESTION,
  );
  assert.deepEqual(noRequester.reply, { outcome: 'skip_interview' });

  const failing = setup({ onQuestionRequest: () => Promise.reject(new Error('phone offline')) });
  const failed = await serverRequestTurn(
    failing.adapter,
    failing.server,
    '_x.ai/ask_user_question',
    LANGUAGE_QUESTION,
  );
  assert.deepEqual(failed.reply, { outcome: 'skip_interview' });
});

test('a question for no turn of ours is skipped', async () => {
  const { adapter, server } = setup({
    onQuestionRequest: () => Promise.resolve([['Python']]),
  });
  await adapter.listModels();
  server.feed({
    jsonrpc: '2.0',
    id: 901,
    method: '_x.ai/ask_user_question',
    params: { ...LANGUAGE_QUESTION, sessionId: 'someone-else' },
  });
  await tick();
  await tick();
  assert.deepEqual(server.sent.find((m) => m.id === 901)?.result, { outcome: 'skip_interview' });
});

test('GrokAdapter leaves plan mode on full access, with the plan in the turn, without asking', async () => {
  let asked = 0;
  const { adapter, server } = setup({
    onApprovalRequest: () => {
      asked += 1;
      return Promise.resolve('approve');
    },
  });
  const { reply, events } = await serverRequestTurn(
    adapter,
    server,
    '_x.ai/exit_plan_mode',
    PLAN,
    'fullAccess',
  );
  assert.deepEqual(reply, { outcome: 'approved' });
  assert.equal(asked, 0);
  const deltas = events.filter((e) => e.type === 'delta').map((e) => (e.data as any).text);
  assert.equal(deltas.join(''), '# Plan\n\n1. Print hi\n\n');
  const completed = events.find((e) => e.type === 'turn_completed');
  assert.equal((completed?.data as any).text, '# Plan\n\n1. Print hi\n\n');
});

test('GrokAdapter asks before leaving plan mode: approve starts, reject keeps planning', async () => {
  const seen: { toolName: string; input: Record<string, unknown>; action?: string }[] = [];
  const approving = setup({
    onApprovalRequest: (_t, info) => {
      seen.push(info);
      return Promise.resolve('approve');
    },
  });
  const approved = await serverRequestTurn(
    approving.adapter,
    approving.server,
    '_x.ai/exit_plan_mode',
    PLAN,
    'requestApproval',
  );
  assert.deepEqual(approved.reply, { outcome: 'approved' });
  assert.deepEqual(seen, [
    { toolName: 'ExitPlanMode', input: {}, action: 'Start implementing this plan' },
  ]);

  const rejecting = setup({ onApprovalRequest: () => Promise.resolve('reject') });
  const rejected = await serverRequestTurn(
    rejecting.adapter,
    rejecting.server,
    '_x.ai/exit_plan_mode',
    PLAN,
    'requestApproval',
  );
  assert.deepEqual(rejected.reply, { outcome: 'rejected' });
});

test('an exit from plan mode with nobody to ask, or no turn of ours, is rejected, not an error', async () => {
  const unasked = setup();
  const noRequester = await serverRequestTurn(
    unasked.adapter,
    unasked.server,
    '_x.ai/exit_plan_mode',
    PLAN,
    'requestApproval',
  );
  assert.deepEqual(noRequester.reply, { outcome: 'rejected' });

  const { adapter, server } = setup({ onApprovalRequest: () => Promise.resolve('approve') });
  await adapter.listModels();
  server.feed({
    jsonrpc: '2.0',
    id: 902,
    method: '_x.ai/exit_plan_mode',
    params: { ...PLAN, sessionId: 'someone-else' },
  });
  await tick();
  await tick();
  assert.deepEqual(server.sent.find((m) => m.id === 902)?.result, { outcome: 'rejected' });
});

test('promptContextTokens reads a positive total from the prompt result', () => {
  assert.equal(promptContextTokens({ totalTokens: 20063, inputTokens: 20032 }), 20063);
  assert.equal(promptContextTokens({ totalTokens: 0 }), undefined);
  assert.equal(promptContextTokens(undefined), undefined);
  assert.equal(promptContextTokens('20063'), undefined);
});

test('grokQuestions maps Grok options and leaves out a question nothing can answer', () => {
  assert.deepEqual(
    grokQuestions([
      {
        question: 'Pick',
        options: [{ label: 'A', description: 'first' }, { label: 'B' }],
        multiSelect: true,
      },
      { question: 'No options', options: [], multiSelect: null },
      { options: [{ label: 'C' }] },
    ]),
    [
      {
        question: 'Pick',
        options: [{ label: 'A', description: 'first' }, { label: 'B' }],
        multiple: true,
      },
    ],
  );
  assert.deepEqual(grokQuestions(undefined), []);
});
