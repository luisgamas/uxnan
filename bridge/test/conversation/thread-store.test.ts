import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import {
  RpcError,
  STEP_THINKING_PREVIEW_CHARS,
  isWorkRunSegment,
  type Turn,
  type WorkRunSegment,
} from '@uxnan/shared';
import { DaemonState, ThreadStore } from '../../src/index.js';
import type { ThreadChange } from '../../src/conversation/thread-store.js';
import { rmrf } from '../helpers/fs.js';
import { segmentTypes, stepsOf, thoughtsOf } from '../helpers/steps.js';

/** The thread's sync revision now — what a merge that changed it reports. */
async function revOf(store: ThreadStore, threadId: string): Promise<number | undefined> {
  return (await store.getThread(threadId)).rev;
}

/** A fork as `thread/fork` makes it (the same agent, the history copied). */
async function forkOf(store: ThreadStore, threadId: string, now: number) {
  const source = await store.getThread(threadId);
  const made = await store.transferThread(
    {
      sourceThreadId: threadId,
      strategy: 'fork',
      projectId: source.projectId,
      agentId: source.agentId ?? 'echo',
      createdBy: 'user',
      context: { text: 'ctx', summary: { turns: 0, omittedTurns: 0, bytes: 3, approxTokens: 1 } },
    },
    now,
  );
  return made.thread;
}

function newStore(): { store: ThreadStore; baseDir: string } {
  const baseDir = join(tmpdir(), `uxnan-ts-${randomUUID()}`);
  return { store: new ThreadStore(new DaemonState(baseDir)), baseDir };
}

test('start/list/read threads', async () => {
  const { store, baseDir } = newStore();
  const created = await store.startThread({ projectId: 'proj-1', title: 'Hello' }, 1000);
  assert.equal(created.projectId, 'proj-1');
  assert.equal(created.turnCount, 0);

  const list = await store.listThreads('proj-1');
  assert.equal(list.threads.length, 1);
  assert.equal((await store.listThreads('other')).threads.length, 0);

  const read = await store.getThread(created.id);
  assert.equal(read.id, created.id);
  await rmrf(baseDir);
});

test('a turn read right after a write was asked for sees that write', async () => {
  // The manager announces a hand-off before its write lands, and a client
  // re-reads the turn the moment it hears of it: it must get the new copy.
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const first = await store.startTurn(thread.id, 'first', 2);
  const second = await store.queueTurn(thread.id, 'second', 3);
  void store.handOffTurn(thread.id, first.turnId, second.turnId, 4);
  const read = await store.getTurn(first.turnId);
  assert.equal(read.status, 'completed');
  assert.equal(read.completedAt, 4);
  assert.equal(read.continuedIn, second.turnId);
  const page = await store.listTurns(thread.id, undefined, 10, true);
  assert.equal(page.turns.find((t) => t.id === first.turnId)?.continuedIn, second.turnId);
  await rmrf(baseDir);
});

test('settled waits for every write asked for before it', async () => {
  // A cleanup that removes the store's folder must not race a write still
  // on its way (it landed in a folder that was gone, on Windows CI).
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  void store.appendDelta(thread.id, turnId, 'late', 3);
  void store.completeTurn(thread.id, turnId, undefined, 4);
  await store.settled();
  const turnsDir = join(baseDir, 'threads', thread.id, 'turns');
  assert.deepEqual(
    (await readdir(turnsDir)).filter((name) => name.endsWith('.tmp') || name.endsWith('.journal')),
    [],
  );
  assert.equal((await store.getTurn(turnId)).status, 'completed');
  await rmrf(baseDir);
});

test('turn lifecycle: start, delta, complete', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  await store.appendDelta(thread.id, turnId, 'ans', 3);
  await store.appendDelta(thread.id, turnId, 'wer', 4);
  await store.completeTurn(thread.id, turnId, undefined, 5);

  const turn = await store.getTurn(turnId);
  assert.equal(turn.status, 'completed');
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.equal(assistant?.content, 'answer');
  const user = turn.messages.find((m) => m.role === 'user');
  assert.equal(user?.content, 'ask');
  await rmrf(baseDir);
});

test('a run handed on mid-turn matches the one exchange its agent recorded', async () => {
  // Claude Code records a message taken mid-turn inside the running exchange:
  // one native turn holds the whole run's reply. The bridge split that run in
  // two turns, and reading the native history must not import it again.
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const first = await store.startTurn(thread.id, 'run it', 10);
  await store.appendDelta(thread.id, first.turnId, 'Running it. ', 11);
  const second = await store.queueTurn(thread.id, 'and say BANANA', 12);
  await store.handOffTurn(thread.id, first.turnId, second.turnId, 13);
  await store.appendDelta(thread.id, second.turnId, 'It printed one. BANANA', 14);
  await store.completeTurn(thread.id, second.turnId, undefined, 15);

  const result = await store.reconcileNativeHistory(
    thread.id,
    [
      {
        id: 'native#t0',
        threadId: thread.id,
        status: 'completed',
        createdAt: 10,
        completedAt: 15,
        messages: [
          { id: 'u', turnId: 'native#t0', role: 'user', content: 'run it', createdAt: 10 },
          {
            id: 'a',
            turnId: 'native#t0',
            role: 'assistant',
            content: 'Running it.\n\nIt printed one. BANANA',
            createdAt: 11,
          },
        ],
      },
    ],
    20,
  );
  assert.deepEqual(result, { changed: false, importedTurnIds: [] });
  const turns = (await store.listTurns(thread.id)).turns;
  assert.deepEqual(
    turns.map((t) => [t.id, t.status]),
    [
      [first.turnId, 'completed'],
      [second.turnId, 'completed'],
    ],
  );
  await rmrf(baseDir);
});

test('reconcileNativeHistory links bridge turns and imports only native-only completed turns', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'codex' }, 1);
  const local = await store.startTurn(thread.id, 'from mobile', 10);
  await store.appendDelta(thread.id, local.turnId, 'mobile answer', 11);
  await store.completeTurn(thread.id, local.turnId, undefined, 12);

  const native = (id: string, user: string, assistant: string, at: number): Turn => ({
    id,
    threadId: thread.id,
    status: 'completed',
    createdAt: at,
    completedAt: at + 1,
    messages: [
      { id: `${id}-u`, turnId: id, role: 'user', content: user, createdAt: at },
      {
        id: `${id}-a`,
        turnId: id,
        role: 'assistant',
        content: assistant,
        createdAt: at + 1,
      },
    ],
  });

  const first = await store.reconcileNativeHistory(
    thread.id,
    [
      native('native#t0', 'from mobile', 'mobile answer', 10),
      native('native#t1', 'from desktop', 'desktop answer', 20),
    ],
    30,
  );
  assert.deepEqual(first, {
    changed: true,
    importedTurnIds: ['native#t1'],
    rev: await revOf(store, thread.id),
  });
  const turns = await store.listTurns(thread.id);
  assert.equal(turns.total, 2);
  assert.equal(turns.turns[0]?.id, local.turnId, 'the bridge UUID remains authoritative');
  assert.equal(turns.turns[1]?.id, 'native#t1');

  const again = await store.reconcileNativeHistory(
    thread.id,
    [
      native('native#t0', 'from mobile', 'mobile answer', 10),
      native('native#t1', 'from desktop', 'desktop answer', 20),
    ],
    31,
  );
  assert.deepEqual(again, { changed: false, importedTurnIds: [] });
  assert.equal((await store.listTurns(thread.id)).total, 2);
  await rmrf(baseDir);
});

test('reconcileNativeHistory ignores an in-progress native user-only turn and refreshes an import', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'grok' }, 1);
  const incomplete: Turn = {
    id: 'grok#t0',
    threadId: thread.id,
    status: 'completed',
    createdAt: 10,
    messages: [
      { id: 'grok#m0', turnId: 'grok#t0', role: 'user', content: 'still running', createdAt: 10 },
    ],
  };
  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [incomplete], 11), {
    changed: false,
    importedTurnIds: [],
  });

  const complete: Turn = {
    ...incomplete,
    completedAt: 12,
    messages: [
      ...incomplete.messages,
      {
        id: 'grok#m1',
        turnId: 'grok#t0',
        role: 'assistant',
        content: 'first answer',
        createdAt: 12,
      },
    ],
  };
  assert.equal((await store.reconcileNativeHistory(thread.id, [complete], 13)).changed, true);
  complete.messages[1] = { ...complete.messages[1]!, content: 'final answer' };
  assert.equal((await store.reconcileNativeHistory(thread.id, [complete], 14)).changed, true);
  const assistant = (await store.listTurns(thread.id)).turns[0]?.messages[1];
  assert.equal(assistant?.content, 'final answer');
  await rmrf(baseDir);
});

/**
 * Shapes taken from real transcripts. A native log splits one reply across
 * several assistant messages — a text-less one per tool step, and sometimes the
 * prose itself in runs — where the bridge accumulated a single message. These
 * turns were being imported beside the bridge's own copy, so the phone showed
 * the whole exchange (prompt included) twice, permanently.
 */
function nativeTurn(
  threadId: string,
  id: string,
  at: number,
  messages: readonly { role: 'user' | 'assistant'; content: string; blocks?: unknown[] }[],
): Turn {
  return {
    id,
    threadId,
    status: 'completed',
    createdAt: at,
    completedAt: at + 1,
    messages: messages.map((message, index) => ({
      id: `${id}#m${index}`,
      turnId: id,
      role: message.role,
      content: message.content,
      ...(message.blocks !== undefined ? { blocks: message.blocks } : {}),
      createdAt: at + index,
    })),
  };
}

test('reconcileNativeHistory links a tool-using turn split across native messages', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'opencode' }, 1);
  const local = await store.startTurn(thread.id, 'how many folders?', 10);
  await store.appendDelta(thread.id, local.turnId, '24 folders.', 11);
  await store.completeTurn(thread.id, local.turnId, undefined, 12);

  // OpenCode records the tool call as its own assistant message with no prose.
  const native = nativeTurn(thread.id, 'ses_abc#t0', 12, [
    { role: 'user', content: 'how many folders?' },
    { role: 'assistant', content: '', blocks: [{ type: 'command_execution' }] },
    { role: 'assistant', content: '24 folders.' },
  ]);

  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [native], 20), {
    changed: false,
    importedTurnIds: [],
  });
  const turns = await store.listTurns(thread.id);
  assert.equal(turns.total, 1, 'the turn is linked, not imported a second time');
  assert.equal(turns.turns[0]?.id, local.turnId);
  await rmrf(baseDir);
});

test('reconcileNativeHistory links a reply the native log split into several prose runs', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'opencode' }, 1);
  const local = await store.startTurn(thread.id, 'explain this repo', 10);
  await store.appendDelta(thread.id, local.turnId, 'Let me look.', 11);
  await store.appendDelta(thread.id, local.turnId, 'Reading the docs.', 12);
  await store.appendDelta(thread.id, local.turnId, 'Here is the answer.', 13);
  await store.completeTurn(thread.id, local.turnId, undefined, 14);

  const native = nativeTurn(thread.id, 'ses_def#t0', 14, [
    { role: 'user', content: 'explain this repo' },
    { role: 'assistant', content: 'Let me look.', blocks: [{ type: 'read' }] },
    { role: 'assistant', content: '', blocks: [{ type: 'read' }] },
    { role: 'assistant', content: 'Reading the docs.' },
    { role: 'assistant', content: 'Here is the answer.' },
  ]);

  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [native], 20), {
    changed: false,
    importedTurnIds: [],
  });
  assert.equal((await store.listTurns(thread.id)).total, 1);
  await rmrf(baseDir);
});

test('reconcileNativeHistory links a native reply contained in the streamed one, within its window', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'zero' }, 1);
  const local = await store.startTurn(thread.id, 'what is this?', 10);
  await store.appendDelta(thread.id, local.turnId, 'Let me read the README. ', 11);
  await store.appendDelta(thread.id, local.turnId, 'It is a monorepo.', 12);
  await store.completeTurn(thread.id, local.turnId, undefined, 10_000);

  // Zero's transcript keeps the final answer without the preamble it streamed.
  const inWindow = nativeTurn(thread.id, 'zero_1#t0', 9_000, [
    { role: 'user', content: 'what is this?' },
    { role: 'assistant', content: 'It is a monorepo.' },
  ]);
  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [inWindow], 20_000), {
    changed: false,
    importedTurnIds: [],
  });
  assert.equal((await store.listTurns(thread.id)).total, 1);
  await rmrf(baseDir);
});

test('reconcileNativeHistory still imports a contained reply written outside the turn window', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'zero' }, 1);
  const local = await store.startTurn(thread.id, 'what is this?', 10);
  await store.appendDelta(thread.id, local.turnId, 'Let me read the README. ', 11);
  await store.appendDelta(thread.id, local.turnId, 'It is a monorepo.', 12);
  await store.completeTurn(thread.id, local.turnId, undefined, 100);

  // Same prompt and a contained answer, but written long after this turn ended:
  // that is somebody working in the CLI, and it must still reach the phone.
  const later = nativeTurn(thread.id, 'zero_1#t9', 900_000, [
    { role: 'user', content: 'what is this?' },
    { role: 'assistant', content: 'It is a monorepo.' },
  ]);
  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [later], 900_100), {
    changed: true,
    importedTurnIds: ['zero_1#t9'],
    rev: await revOf(store, thread.id),
  });
  assert.equal((await store.listTurns(thread.id)).total, 2);
  await rmrf(baseDir);
});

test('reconcileNativeHistory never imports what the transcript holds of a run the bridge drove', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'opencode' }, 1);
  const local = await store.startTurn(thread.id, 'how many folders?', 10);

  // Read before the turn produced any prose: there is no reply to match yet,
  // but the bridge was running this session then — it is that run, not an
  // exchange written elsewhere.
  const native = nativeTurn(thread.id, 'ses_ghi#t0', 12, [
    { role: 'user', content: 'how many folders?' },
    { role: 'assistant', content: '', blocks: [{ type: 'command_execution' }] },
    { role: 'assistant', content: '24 folders.' },
  ]);
  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [native], 13), {
    changed: false,
    importedTurnIds: [],
  });
  assert.equal((await store.listTurns(thread.id)).total, 1);

  await store.appendDelta(thread.id, local.turnId, '24 folders.', 14);
  await store.completeTurn(thread.id, local.turnId, undefined, 15);

  await store.reconcileNativeHistory(thread.id, [native], 16);
  const turns = await store.listTurns(thread.id);
  assert.equal(turns.total, 1);
  assert.equal(turns.turns[0]?.id, local.turnId, 'the bridge copy is the one kept');
  await rmrf(baseDir);
});

test('reconcileNativeHistory drops rows an older read imported from a run the bridge drove', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  // What an older reader left behind: pieces of one run, each read as its own
  // turn (a transcript's `isMeta` lines taken for prompts) and imported.
  const pieces = [
    nativeTurn(thread.id, 'ses_meta#t1', 20, [
      { role: 'user', content: '[Image: original 2048x1013, displayed at 2000x989.]' },
      { role: 'assistant', content: 'Looking at it.' },
    ]),
    nativeTurn(thread.id, 'ses_meta#t2', 30, [
      { role: 'user', content: 'Base directory for this skill: /skills/x' },
      { role: 'assistant', content: 'Done.' },
    ]),
  ];
  assert.deepEqual((await store.reconcileNativeHistory(thread.id, pieces, 40)).importedTurnIds, [
    'ses_meta#t1',
    'ses_meta#t2',
  ]);
  // ...while the bridge's own record of that run spans them.
  const local = await store.startTurn(thread.id, 'fix the dialog', 10);
  await store.appendDelta(thread.id, local.turnId, 'Looking at it. Done.', 35);
  await store.completeTurn(thread.id, local.turnId, undefined, 36);

  // The fixed reader no longer produces those pieces; the next read heals.
  const whole = nativeTurn(thread.id, 'ses_meta#t0', 10, [
    { role: 'user', content: 'fix the dialog' },
    { role: 'assistant', content: 'Looking at it. Done.' },
  ]);
  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [whole], 50), {
    changed: true,
    importedTurnIds: [],
    rev: await revOf(store, thread.id),
  });
  const turns = await store.listTurns(thread.id);
  assert.deepEqual(
    turns.turns.map((t) => t.id),
    [local.turnId],
  );
  // A second read changes nothing: reconciling is idempotent.
  assert.equal((await store.reconcileNativeHistory(thread.id, [whole], 60)).changed, false);
  await rmrf(baseDir);
});

test('reconcileNativeHistory fills a turn the bridge closed before any reply, in its place', async () => {
  // The run ended before the bridge received a word of the reply (a bridge
  // that closed it early, a crash) while the agent went on and answered in its
  // own transcript: the reply belongs in that turn, not in a copy at the end.
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const cut = await store.startTurn(thread.id, 'what happened?', 10_000);
  await store.completeTurn(thread.id, cut.turnId, undefined, 11_700);
  const later = await store.startTurn(thread.id, 'go on', 60_000);
  await store.appendDelta(thread.id, later.turnId, 'Going on.', 60_100);
  await store.completeTurn(thread.id, later.turnId, undefined, 60_200);

  const native = nativeTurn(thread.id, 'ses_cut#t4', 11_730, [
    { role: 'user', content: 'what happened?' },
    { role: 'assistant', content: 'The turn closed early.' },
  ]);
  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [native], 70_000), {
    changed: true,
    importedTurnIds: [],
    rev: await revOf(store, thread.id),
  });
  const turns = (await store.listTurns(thread.id)).turns;
  assert.deepEqual(
    turns.map((t) => t.id),
    [cut.turnId, later.turnId],
    'the reply lands in the turn that asked, which keeps its place',
  );
  assert.equal(
    turns[0]?.messages.find((m) => m.role === 'assistant')?.content,
    'The turn closed early.',
  );
  assert.equal((await store.reconcileNativeHistory(thread.id, [native], 80_000)).changed, false);
  await rmrf(baseDir);
});

test('reconcileNativeHistory folds a copy an older read imported into the empty turn it answers', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const native = nativeTurn(thread.id, 'ses_cut#t4', 11_730, [
    { role: 'user', content: 'what happened?' },
    { role: 'assistant', content: 'The turn closed early.' },
  ]);
  // What an older bridge left behind: the turn it closed empty, and the reply
  // imported as a turn of its own.
  assert.deepEqual(
    (await store.reconcileNativeHistory(thread.id, [native], 5_000)).importedTurnIds,
    ['ses_cut#t4'],
  );
  const cut = await store.startTurn(thread.id, 'what happened?', 10_000);
  await store.completeTurn(thread.id, cut.turnId, undefined, 11_700);

  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [native], 70_000), {
    changed: true,
    importedTurnIds: [],
    rev: await revOf(store, thread.id),
  });
  const turns = (await store.listTurns(thread.id)).turns;
  assert.deepEqual(
    turns.map((t) => t.id),
    [cut.turnId],
  );
  assert.equal(
    turns[0]?.messages.find((m) => m.role === 'assistant')?.content,
    'The turn closed early.',
  );
  assert.equal((await store.reconcileNativeHistory(thread.id, [native], 80_000)).changed, false);
  await rmrf(baseDir);
});

test('reconcileNativeHistory leaves an empty turn alone for an exchange outside its run', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const cut = await store.startTurn(thread.id, 'what happened?', 10_000);
  await store.completeTurn(thread.id, cut.turnId, undefined, 11_700);

  // The same question asked in the CLI long after: an exchange of its own.
  const elsewhere = nativeTurn(thread.id, 'ses_cut#t9', 900_000, [
    { role: 'user', content: 'what happened?' },
    { role: 'assistant', content: 'Nothing.' },
  ]);
  // And a different question inside the run's window is not its reply either
  // (being inside a run the bridge drove, it is not imported on its own).
  const other = nativeTurn(thread.id, 'ses_cut#t5', 11_000, [
    { role: 'user', content: 'something else' },
    { role: 'assistant', content: 'Sure.' },
  ]);
  assert.deepEqual(
    (await store.reconcileNativeHistory(thread.id, [other, elsewhere], 900_100)).importedTurnIds,
    ['ses_cut#t9'],
  );
  const empty = (await store.getTurn(cut.turnId)).messages.find((m) => m.role === 'assistant');
  assert.equal(empty?.content ?? '', '');
  await rmrf(baseDir);
});

/**
 * The oldest layout kept every conversation in one `threads.json`: each delta
 * re-read and rewrote the whole store (93 ms on a real 8.4 MB one). It is
 * converted to the current one on the first start that finds it.
 */
const legacyThread = (id: string, title: string) => ({
  id,
  projectId: 'p',
  title,
  status: 'active',
  createdAt: 1,
  updatedAt: 1,
  turns: [],
});

async function seedLegacy(baseDir: string, threads: unknown[]): Promise<void> {
  await mkdir(baseDir, { recursive: true });
  await writeFile(join(baseDir, 'threads.json'), JSON.stringify(threads), 'utf-8');
}

test('a legacy single-file store migrates to one directory per conversation', async () => {
  const { store, baseDir } = newStore();
  await seedLegacy(baseDir, [legacyThread('t-one', 'First'), legacyThread('t-two', 'Second')]);

  const list = await store.listThreads('p');
  assert.deepEqual(
    list.threads.map((t) => t.id).sort(),
    ['t-one', 't-two'],
    'the history must survive the move',
  );

  const files = (await readdir(join(baseDir, 'threads'))).sort();
  assert.deepEqual(files, ['t-one', 't-two']);
  assert.equal(existsSync(join(baseDir, 'threads', 't-one', 'thread.json')), true);
  assert.equal(
    existsSync(join(baseDir, 'threads.json')),
    false,
    'the legacy file is retired, not left to be re-migrated',
  );
  assert.equal(
    existsSync(join(baseDir, 'threads.json.migrated')),
    true,
    'and kept as a backup rather than deleted — it is the only copy of the history',
  );
  await rmrf(baseDir);
});

test('an interrupted migration keeps the newer per-thread file and never duplicates', async () => {
  const { store, baseDir } = newStore();
  await seedLegacy(baseDir, [
    legacyThread('t-one', 'Stale title'),
    legacyThread('t-two', 'Second'),
  ]);
  // A migration that died after writing one file: that copy is the newer truth.
  await mkdir(join(baseDir, 'threads'), { recursive: true });
  await writeFile(
    join(baseDir, 'threads', 't-one.json'),
    JSON.stringify({ ...legacyThread('t-one', 'Renamed since'), updatedAt: 99 }),
    'utf-8',
  );

  const list = await store.listThreads('p');
  assert.equal(list.threads.length, 2, 'no conversation is imported twice');
  assert.equal(
    list.threads.find((t) => t.id === 't-one')?.title,
    'Renamed since',
    'the per-thread file wins over the legacy copy',
  );
  await rmrf(baseDir);
});

test('a mutation rewrites only the conversation it touched', async () => {
  const { store, baseDir } = newStore();
  const one = await store.startThread({ projectId: 'p', title: 'One' }, 1);
  const two = await store.startThread({ projectId: 'p', title: 'Two' }, 2);

  // Mark the other conversation's file by hand: if the store rewrites it, the
  // marker is gone — which is exactly the cost this layout exists to avoid.
  const otherFile = join(baseDir, 'threads', two.id, 'thread.json');
  const stored = JSON.parse(await readFile(otherFile, 'utf-8')) as Record<string, unknown>;
  await writeFile(otherFile, JSON.stringify({ ...stored, marker: 'untouched' }), 'utf-8');

  const { turnId } = await store.startTurn(one.id, 'ask', 3);
  await store.appendDelta(one.id, turnId, 'answer', 4);
  await store.completeTurn(one.id, turnId, undefined, 5);

  const after = JSON.parse(await readFile(otherFile, 'utf-8')) as Record<string, unknown>;
  assert.equal(after['marker'], 'untouched');
  await rmrf(baseDir);
});

test('deleting a conversation removes its files', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  await store.startTurn(thread.id, 'ask', 2);
  const dir = join(baseDir, 'threads', thread.id);
  assert.equal(existsSync(join(dir, 'thread.json')), true);

  await store.deleteThread(thread.id);
  assert.equal(existsSync(dir), false);
  assert.equal((await store.listThreads('p')).threads.length, 0);
  await rmrf(baseDir);
});

test('a stored conversation survives a fresh store over the same directory', async () => {
  const baseDir = join(tmpdir(), `uxnan-ts-${randomUUID()}`);
  const first = new ThreadStore(new DaemonState(baseDir));
  const thread = await first.startThread({ projectId: 'p', title: 'Kept' }, 1);
  const { turnId } = await first.startTurn(thread.id, 'ask', 2);
  await first.appendDelta(thread.id, turnId, 'answer', 3);
  await first.completeTurn(thread.id, turnId, undefined, 4);

  // The in-memory cache must be a cache, not the only copy.
  const second = new ThreadStore(new DaemonState(baseDir));
  const turns = await second.listTurns(thread.id);
  assert.equal(turns.total, 1);
  assert.equal(turns.turns[0]?.messages.find((m) => m.role === 'assistant')?.content, 'answer');
  await rmrf(baseDir);
});

test('appendThinking grows one thought in segments, before the answer it led to', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  await store.appendThinking(thread.id, turnId, 'Let me ', 3);
  await store.appendThinking(thread.id, turnId, 'think.', 4);
  await store.appendDelta(thread.id, turnId, 'Answer', 5);
  await store.completeTurn(thread.id, turnId, undefined, 6);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.equal(assistant?.content, 'Answer');
  assert.deepEqual(assistant?.segments, [
    { type: 'thinking', text: 'Let me think.' },
    { type: 'text', text: 'Answer' },
  ]);
  await rmrf(baseDir);
});

test('setUsage records token usage on the assistant message (context meter)', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  await store.appendDelta(thread.id, turnId, 'answer', 3);
  await store.setUsage(thread.id, turnId, { tokens: 1234, contextWindow: 1_000_000 }, 4);
  await store.completeTurn(thread.id, turnId, undefined, 5);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.deepEqual(assistant?.usage, { tokens: 1234, contextWindow: 1_000_000 });
  await rmrf(baseDir);
});

test('appendBlock accumulates structured blocks and surfaces them on the message', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  await store.appendBlock(thread.id, turnId, { type: 'command_execution', command: 'ls' }, 3);
  await store.appendBlock(thread.id, turnId, { type: 'diff', filename: 'a.dart' }, 4);
  await store.completeTurn(thread.id, turnId, undefined, 5);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.deepEqual(stepsOf(assistant), [
    { type: 'command_execution', command: 'ls' },
    { type: 'diff', filename: 'a.dart' },
  ]);
  await rmrf(baseDir);
});

test('segments preserve the interleaved text↔block order for re-sync', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  // The agent narrates, runs a command, then narrates again.
  await store.appendDelta(thread.id, turnId, 'Let me check.', 3);
  await store.appendBlock(thread.id, turnId, { type: 'command_execution', command: 'ls' }, 4);
  await store.appendDelta(thread.id, turnId, 'Done — all good.', 5);
  // turn/completed carries the same concatenated text it streamed.
  await store.completeTurn(thread.id, turnId, 'Let me check.Done — all good.', 6);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  // `content` stays the full merged text…
  assert.equal(assistant?.content, 'Let me check.Done — all good.');
  assert.deepEqual(stepsOf(assistant), [{ type: 'command_execution', command: 'ls' }]);
  // …and `segments` carries the real production order (text, block, text) so the
  // phone can render the work log inline instead of stacking it above the prose.
  assert.deepEqual(assistant?.segments, [
    { type: 'text', text: 'Let me check.' },
    { type: 'command_execution', command: 'ls' },
    { type: 'text', text: 'Done — all good.' },
  ]);
  await rmrf(baseDir);
});

test('a plain-text reply carries its one text run', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  await store.appendDelta(thread.id, turnId, 'Just words.', 3);
  await store.completeTurn(thread.id, turnId, undefined, 4);

  const assistant = (await store.getTurn(turnId)).messages.find((m) => m.role === 'assistant');
  assert.equal(assistant?.content, 'Just words.');
  // An assistant message always carries `segments`, prose-only ones too.
  assert.deepEqual(assistant?.segments, [{ type: 'text', text: 'Just words.' }]);
  await rmrf(baseDir);
});

test('completeTurn with no streamed deltas appends the final text after blocks', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  // A tool ran but the agent streamed no text before the closing reply.
  await store.appendBlock(thread.id, turnId, { type: 'command_execution', command: 'pwd' }, 3);
  await store.completeTurn(thread.id, turnId, 'Here is the answer.', 4);

  const assistant = (await store.getTurn(turnId)).messages.find((m) => m.role === 'assistant');
  assert.deepEqual(assistant?.segments, [
    { type: 'command_execution', command: 'pwd' },
    { type: 'text', text: 'Here is the answer.' },
  ]);
  await rmrf(baseDir);
});

test('listTurns paginates with a cursor', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  for (let i = 0; i < 3; i += 1) {
    await store.startTurn(thread.id, `q${i}`, 10 + i);
  }
  const page1 = await store.listTurns(thread.id, undefined, 2);
  assert.equal(page1.turns.length, 2);
  assert.equal(page1.nextCursor, '2');
  // The total is reported on every page so a client can page from the end.
  assert.equal(page1.total, 3);
  const page2 = await store.listTurns(thread.id, page1.nextCursor, 2);
  assert.equal(page2.turns.length, 1);
  assert.equal(page2.nextCursor, undefined);
  assert.equal(page2.total, 3);
  await rmrf(baseDir);
});

test('listTurns fromEnd returns the newest page', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  for (let i = 0; i < 5; i += 1) {
    await store.startTurn(thread.id, `q${i}`, 10 + i);
  }
  // fromEnd ignores the cursor and returns the last `limit` turns (newest).
  const last = await store.listTurns(thread.id, undefined, 2, true);
  assert.equal(last.turns.length, 2);
  assert.equal(last.total, 5);
  // Newest page → no forward nextCursor (already at the end).
  assert.equal(last.nextCursor, undefined);
  // It's the last 2 turns (q3, q4), not the first.
  assert.deepEqual(
    last.turns.map((t) => t.messages[0]?.content),
    ['q3', 'q4'],
  );
  // The page just before it (older) is reachable via an explicit cursor.
  const older = await store.listTurns(thread.id, '1', 2);
  assert.deepEqual(
    older.turns.map((t) => t.messages[0]?.content),
    ['q1', 'q2'],
  );
  await rmrf(baseDir);
});

test('setAccessMode persists the mode, is idempotent, and surfaces it', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  // Unset by default.
  assert.equal((await store.getThread(thread.id)).accessMode, undefined);

  const updated = await store.setAccessMode(thread.id, 'requestApproval');
  assert.equal(updated.accessMode, 'requestApproval');
  // A setting is not activity: the conversation keeps its time and its place
  // in every activity-sorted list (the phone writes the default mode on
  // first open, which used to reorder the list).
  assert.equal(updated.updatedAt, 1);
  // Surfaced on a fresh read (thread/read path).
  assert.equal((await store.getThread(thread.id)).accessMode, 'requestApproval');

  const changed = await store.setAccessMode(thread.id, 'fullAccess');
  assert.equal(changed.accessMode, 'fullAccess');
  assert.equal(changed.updatedAt, 1);
  // The runtime the AgentManager reads per turn carries the mode (enforcement).
  assert.equal((await store.getThreadRuntime(thread.id)).accessMode, 'fullAccess');
  await rmrf(baseDir);
});

test('rename/archive/unarchive update the thread; delete removes it', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', title: 'Orig' }, 1);

  const renamed = await store.renameThread(thread.id, 'Renamed', 2);
  assert.equal(renamed.title, 'Renamed');
  assert.equal(renamed.updatedAt, 2);

  const archived = await store.archiveThread(thread.id, 3);
  assert.equal(archived.status, 'archived');
  const restored = await store.unarchiveThread(thread.id, 4);
  assert.equal(restored.status, 'active');

  await store.deleteThread(thread.id);
  assert.equal((await store.listThreads('p')).threads.length, 0);
  await rmrf(baseDir);
});

test('an offline rename loses to a later one made elsewhere, and wins over an earlier one', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', title: 'Orig' }, 1);
  // The desktop renames at 50; the phone renamed offline at 30 and sends it at 100.
  await store.renameThread(thread.id, 'Desktop', 50);
  const stale = await store.renameThread(thread.id, 'Phone', 100, 'user', 30);
  assert.equal(stale.title, 'Desktop');
  // A phone rename decided at 70, after the desktop's, wins — dated when it was
  // decided, so the list does not treat it as activity at 100.
  const later = await store.renameThread(thread.id, 'Phone later', 100, 'user', 70);
  assert.equal(later.title, 'Phone later');
  assert.equal(later.updatedAt, 70);
  // A generated title never dates a decision: a user rename queued before it
  // still lands afterwards.
  const other = await store.startThread({ projectId: 'p', title: 'New thread' }, 1);
  await store.renameThread(other.id, 'Draft', 5, 'prompt');
  await store.applyGeneratedTitle(other.id, 'Generated', 40);
  const hand = await store.renameThread(other.id, 'Mine', 100, 'user', 20);
  assert.equal(hand.title, 'Mine');
  await rmrf(baseDir);
});

test('the latest archive or unarchive wins, whichever client sent it last', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  await store.archiveThread(thread.id, 40);
  // Unarchived offline at 20, sent at 90: the archive at 40 is newer.
  assert.equal((await store.unarchiveThread(thread.id, 90, 20)).status, 'archived');
  // Unarchived offline at 60: newer than the archive.
  assert.equal((await store.unarchiveThread(thread.id, 90, 60)).status, 'active');
  await rmrf(baseDir);
});

test('closing and reopening a conversation is a dated decision of its own', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const closed = await store.closeThread(thread.id, 40);
  assert.equal(closed.status, 'closed');
  // Not activity: the lists keep their order.
  assert.equal(closed.updatedAt, 1);
  // Reopened offline at 20, sent later: the close at 40 is newer.
  assert.equal((await store.reopenThread(thread.id, 20)).status, 'closed');
  // Reopened at 60 (a desktop tab opened after the close): open again.
  assert.equal((await store.reopenThread(thread.id, 60)).status, 'active');
  // Archived outranks closed, both ways, whatever the dates say.
  await store.archiveThread(thread.id, 70);
  assert.equal((await store.closeThread(thread.id, 80)).status, 'archived');
  assert.equal((await store.reopenThread(thread.id, 90)).status, 'archived');
  // And a close never makes an unarchive lose: restoring brings it back open.
  assert.equal((await store.unarchiveThread(thread.id, 100)).status, 'active');
  await assert.rejects(store.closeThread('nope', 1), RpcError);
  await assert.rejects(store.reopenThread('nope', 1), RpcError);
  await rmrf(baseDir);
});

test('a person writing to a closed conversation reopens it', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  await store.closeThread(thread.id, 10);
  const before = await revOf(store, thread.id);
  await store.startTurn(thread.id, 'one more thing', 20);
  const after = await store.getThread(thread.id);
  assert.equal(after.status, 'active');
  assert.ok((after.rev ?? 0) > (before ?? 0));
  // That message was a decision at 20: a close decided before it loses.
  assert.equal((await store.closeThread(thread.id, 15)).status, 'active');
  // An archived conversation stays archived.
  await store.archiveThread(thread.id, 30);
  await store.startTurn(thread.id, 'still archived', 40);
  assert.equal((await store.getThread(thread.id)).status, 'archived');
  await rmrf(baseDir);
});

test('conversations stored before closing existed close once when idle, dated weakest', async () => {
  const baseDir = join(tmpdir(), `uxnan-ts-${randomUUID()}`);
  const day = 24 * 60 * 60 * 1000;
  const now = 10 * day;
  const seed = new ThreadStore(new DaemonState(baseDir));
  const idle = await seed.startThread({ projectId: 'p', title: 'Idle' }, 1 * day);
  const recent = await seed.startThread({ projectId: 'p', title: 'Recent' }, 1 * day);
  await seed.startTurn(recent.id, 'today', now - 60_000);
  const archived = await seed.startThread({ projectId: 'p', title: 'Archived' }, 1 * day);
  await seed.archiveThread(archived.id, 2 * day);
  const decided = await seed.startThread({ projectId: 'p', title: 'Decided' }, 2 * day);
  await seed.settled();
  // As an older bridge stored them: no decision on whether they are open.
  for (const id of [idle.id, recent.id, archived.id]) {
    const file = join(baseDir, 'threads', id, 'thread.json');
    const index = JSON.parse(await readFile(file, 'utf8')) as { decidedAt?: { open?: number } };
    delete index.decidedAt?.open;
    await writeFile(file, JSON.stringify(index));
  }
  const store = new ThreadStore(new DaemonState(baseDir));
  assert.equal(await store.closeIdleUndecidedThreads(now, day), 1);
  assert.equal((await store.getThread(idle.id)).status, 'closed');
  assert.equal((await store.getThread(recent.id)).status, 'active');
  assert.equal((await store.getThread(archived.id)).status, 'archived');
  // Started by this bridge: a person decided it is open, so it is left alone.
  assert.equal((await store.getThread(decided.id)).status, 'active');
  // Once: nothing is undecided any more.
  assert.equal(await store.closeIdleUndecidedThreads(now + 5 * day, day), 0);
  assert.equal((await store.getThread(recent.id)).status, 'active');
  // Dated at its creation: a desktop tab opened any time after wins.
  assert.equal((await store.reopenThread(idle.id, 1 * day + 1)).status, 'active');
  await rmrf(baseDir);
});

test('an offline delete never removes work done after it was decided', async () => {
  const { store, baseDir } = newStore();
  const kept = await store.startThread({ projectId: 'p' }, 1);
  await store.startTurn(kept.id, 'more work on the desktop', 50);
  assert.equal(await store.deleteThread(kept.id, 30), false);
  assert.equal((await store.listThreads('p')).threads.length, 1);
  // Decided after the last activity: it goes.
  assert.equal(await store.deleteThread(kept.id, 60), true);
  assert.equal((await store.listThreads('p')).threads.length, 0);
  await rmrf(baseDir);
});

test('rename/archive/unarchive/delete reject unknown ids', async () => {
  const { store, baseDir } = newStore();
  await assert.rejects(store.renameThread('nope', 'x', 1), RpcError);
  await assert.rejects(store.archiveThread('nope', 1), RpcError);
  await assert.rejects(store.unarchiveThread('nope', 1), RpcError);
  await assert.rejects(store.deleteThread('nope'), RpcError);
  await rmrf(baseDir);
});

test('delete preserves mutable history if its final metrics projection fails', async () => {
  const baseDir = join(tmpdir(), `uxnan-ts-${randomUUID()}`);
  let rejectWrites = false;
  const store = new ThreadStore(new DaemonState(baseDir), {
    mergeConversationHistory: async () => {
      if (rejectWrites) throw new Error('ledger unavailable');
      return 0;
    },
  });
  const thread = await store.startThread({ projectId: 'p' }, 1);
  rejectWrites = true;

  await assert.rejects(store.deleteThread(thread.id), /ledger unavailable/);
  assert.equal((await store.getThread(thread.id)).id, thread.id);
  await rmrf(baseDir);
});

test('agent session id: persisted, idempotent, surfaced via getHistorySource', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread(
    { projectId: 'p', agentId: 'claude-code', cwd: 'C:/x' },
    1,
  );

  // Unset initially.
  let src = await store.getHistorySource(thread.id);
  assert.equal(src.agentId, 'claude-code');
  assert.equal(src.cwd, 'C:/x');
  assert.equal(src.agentSessionId, undefined);

  await store.setAgentSession(thread.id, 'sess-abc');
  src = await store.getHistorySource(thread.id);
  assert.equal(src.agentSessionId, 'sess-abc');
  // It is also surfaced on the wire Thread (thread/read) so the phone can show
  // "resume from the CLI".
  assert.equal((await store.getThread(thread.id)).agentSessionId, 'sess-abc');

  // Bookkeeping, not activity: the conversation keeps its time.
  const before = (await store.getThread(thread.id)).updatedAt;
  await store.setAgentSession(thread.id, 'sess-abc');
  assert.equal((await store.getThread(thread.id)).updatedAt, before);

  // Unknown thread is a silent no-op (no throw).
  await store.setAgentSession('nope', 'x');
  await rmrf(baseDir);
});

test('fork copies a thread; unknown ids reject', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', title: 'Orig' }, 1);
  await store.startTurn(thread.id, 'q', 2);
  const fork = await forkOf(store, thread.id, 3);
  assert.notEqual(fork.id, thread.id);
  assert.equal(fork.turnCount, 1);

  await assert.rejects(store.getThread('nope'), RpcError);
  await assert.rejects(store.getTurn('nope'), RpcError);
  await rmrf(baseDir);
});

test('appendBlock beforeText slots the block before the open text run', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  // main text mid-run when a parallel (subagent) block lands
  await store.appendDelta(thread.id, turnId, 'y si re', 3);
  await store.appendBlock(thread.id, turnId, { type: 'tool', name: 'Read' }, 4, true);
  await store.appendDelta(thread.id, turnId, 'porta tokens', 5);
  // a sequential block (text run closed) keeps plain arrival order
  await store.appendBlock(thread.id, turnId, { type: 'tool', name: 'Bash' }, 6);
  await store.completeTurn(thread.id, turnId, undefined, 7);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  // the run was never severed: block first, then one whole text run, then the
  // sequential block after it
  assert.deepEqual(assistant?.segments, [
    { type: 'tool', name: 'Read' },
    { type: 'text', text: 'y si reporta tokens' },
    { type: 'tool', name: 'Bash' },
  ]);
  assert.equal(assistant?.content, 'y si reporta tokens');
  // the steps keep their arrival order
  assert.deepEqual(stepsOf(assistant), [
    { type: 'tool', name: 'Read' },
    { type: 'tool', name: 'Bash' },
  ]);
  await rmrf(baseDir);
});

test('appendBlock beforeText with no open text run appends normally', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  await store.appendBlock(thread.id, turnId, { type: 'tool', name: 'Read' }, 3, true);
  await store.appendDelta(thread.id, turnId, 'after', 4);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.deepEqual(assistant?.segments, [
    { type: 'tool', name: 'Read' },
    { type: 'text', text: 'after' },
  ]);
  await rmrf(baseDir);
});

test('completeTurn extends the trailing run when the final text has an unstreamed tail', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  await store.appendDelta(thread.id, turnId, 'first ', 3);
  await store.appendBlock(thread.id, turnId, { type: 'tool', name: 'Bash' }, 4);
  await store.appendDelta(thread.id, turnId, 'second', 5);
  // the completion text carries a tail the deltas never streamed: the
  // interleave must survive, with the tail folded onto the trailing run
  await store.completeTurn(thread.id, turnId, 'first second and tail', 6);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.deepEqual(assistant?.segments, [
    { type: 'text', text: 'first ' },
    { type: 'tool', name: 'Bash' },
    { type: 'text', text: 'second and tail' },
  ]);
  assert.equal(assistant?.content, 'first second and tail');
  await rmrf(baseDir);
});

test('completeTurn never erases streamed responses when terminal text diverges', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  await store.appendDelta(thread.id, turnId, 'Progress update.', 3);
  await store.appendBlock(
    thread.id,
    turnId,
    { type: 'assistant_response_boundary', phase: 'commentary' },
    4,
  );
  // A misbehaving adapter supplies only its last response at completion.
  await store.completeTurn(thread.id, turnId, 'Final answer.', 5);

  const assistant = (await store.getTurn(turnId)).messages.find((m) => m.role === 'assistant');
  assert.equal(assistant?.content, 'Progress update.Final answer.');
  assert.deepEqual(assistant?.segments, [
    { type: 'text', text: 'Progress update.' },
    { type: 'assistant_response_boundary', phase: 'commentary' },
    { type: 'assistant_response_boundary', phase: 'final_answer' },
    { type: 'text', text: 'Final answer.' },
  ]);
  await rmrf(baseDir);
});

// --- a turn that has ended stays ended ---
//
// Every adapter except Antigravity ends a turn on a protocol event while its CLI
// keeps running, so late output is reachable for all of them (Claude Code
// demonstrably produces it, when the model leaves background work running and
// the CLI later wakes it). Without these guards that output silently rewrote a
// reply the user had already read.

test('output arriving after a turn ended is ignored, not appended', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  await store.appendDelta(thread.id, turnId, 'the answer', 3);
  await store.completeTurn(thread.id, turnId, undefined, 4);

  await store.appendDelta(thread.id, turnId, ' AND MORE', 5);
  await store.appendThinking(thread.id, turnId, 'late thought', 6);
  await store.appendBlock(thread.id, turnId, { type: 'tool', toolName: 'Bash' }, 7);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.equal(assistant?.content, 'the answer');
  assert.deepEqual(thoughtsOf(assistant), []);
  assert.equal(stepsOf(assistant).length, 0);
  await rmrf(baseDir);
});

test('a second completion cannot overwrite the reply the user already read', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  await store.completeTurn(thread.id, turnId, 'the real answer', 3);

  await store.completeTurn(thread.id, turnId, 'a later, different answer', 9);

  const turn = await store.getTurn(turnId);
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.equal(assistant?.content, 'the real answer');
  assert.equal(turn.completedAt, 3, 'the original end time stands');
  await rmrf(baseDir);
});

test('an aborted turn does not accept late output either', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  await store.appendDelta(thread.id, turnId, 'partial', 3);
  await store.abortTurn(thread.id, turnId, 4);

  // The user stopped this turn; a CLI that keeps writing must not undo that.
  await store.appendDelta(thread.id, turnId, ' more', 5);
  await store.completeTurn(thread.id, turnId, 'finished anyway', 6);

  const turn = await store.getTurn(turnId);
  assert.equal(turn.status, 'aborted');
  const assistant = turn.messages.find((m) => m.role === 'assistant');
  assert.equal(assistant?.content, 'partial');
  await rmrf(baseDir);
});

test('a settled step replaces the running one in place, in blocks and segments', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);

  const running = { type: 'command_execution', command: 'ls', status: 'running', blockId: 'c1' };
  await store.appendBlock(thread.id, turnId, running, 3);
  await store.appendDelta(thread.id, turnId, 'Listing done.', 4);
  const done = { ...running, status: 'completed', output: 'a.txt' };
  await store.appendBlock(thread.id, turnId, done, 5);
  await store.completeTurn(thread.id, turnId, undefined, 6);

  const assistant = (await store.getTurn(turnId)).messages.find((m) => m.role === 'assistant');
  assert.deepEqual(stepsOf(assistant), [done]);
  assert.deepEqual(assistant?.segments, [done, { type: 'text', text: 'Listing done.' }]);
  await rmrf(baseDir);
});

test('a turn that ends settles the steps its agent left running', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const completed = await store.startTurn(thread.id, 'one', 2);
  await store.appendBlock(
    thread.id,
    completed.turnId,
    { type: 'tool', toolName: 'Read', status: 'running', blockId: 't1', isError: false },
    3,
  );
  await store.completeTurn(thread.id, completed.turnId, undefined, 4);
  const stopped = await store.startTurn(thread.id, 'two', 5);
  await store.appendBlock(
    thread.id,
    stopped.turnId,
    { type: 'subagent', blockId: 's1', state: { id: 's1', name: 'Audit', status: 'running' } },
    6,
  );
  await store.abortTurn(thread.id, stopped.turnId, 7);

  const blocksOf = async (turnId: string) =>
    stepsOf((await store.getTurn(turnId)).messages.find((m) => m.role === 'assistant'));
  assert.deepEqual(await blocksOf(completed.turnId), [
    { type: 'tool', toolName: 'Read', blockId: 't1', isError: false },
  ]);
  assert.deepEqual(await blocksOf(stopped.turnId), [
    { type: 'subagent', blockId: 's1', state: { id: 's1', name: 'Audit', status: 'error' } },
  ]);
  await rmrf(baseDir);
});

test('imported rows load in the one shape; a wake-up row goes', async () => {
  const { store, baseDir } = newStore();
  await mkdir(join(baseDir, 'threads'), { recursive: true });
  const msg = (id: string, role: 'user' | 'assistant', text: string, extra = {}) => ({
    id,
    turnId: 'x',
    role,
    text,
    createdAt: 1,
    ...extra,
  });
  await writeFile(
    join(baseDir, 'threads', 'th.json'),
    JSON.stringify({
      id: 'th',
      projectId: 'p',
      title: 'T',
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
      turns: [
        {
          id: 's#t0',
          threadId: 'th',
          seq: 1,
          status: 'completed',
          createdAt: 1,
          nativeHistoryTurnId: 's#t0',
          messages: [
            msg('m0', 'user', 'go'),
            msg('m1', 'assistant', ''),
            msg('m2', 'assistant', 'Looking.'),
            msg('m3', 'assistant', '', { blocks: [{ type: 'command_execution', command: 'ls' }] }),
            msg('m4', 'assistant', 'Done.'),
          ],
        },
        {
          id: 's#t1',
          threadId: 'th',
          seq: 2,
          status: 'completed',
          createdAt: 2,
          nativeHistoryTurnId: 's#t1',
          messages: [
            msg('m5', 'user', '<task-notification>\n<task-id>a</task-id>'),
            msg('m6', 'assistant', 'Both finished.'),
          ],
        },
      ],
    }),
    'utf-8',
  );
  const { turns } = await store.listTurns('th');
  assert.equal(turns.length, 1, 'the wake-up row is gone');
  assert.deepEqual(
    turns[0]!.messages.map((m) => m.role),
    ['user', 'assistant'],
  );
  const reply = turns[0]!.messages[1]!;
  assert.equal(reply.content, 'Looking.Done.');
  assert.deepEqual(
    (reply.segments ?? []).map((s) => (s as { type: string }).type),
    // As a page serves it: the step folded into its run.
    ['text', 'work', 'assistant_response_boundary', 'text'],
  );
  await rmrf(baseDir);
});

test('a message an older bridge took mid-turn gets its reply back', async () => {
  // Stored the old way: the message as a turn with no reply, the reply in the
  // turn before it. The transcript says where the message came in.
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const first = await store.startTurn(thread.id, 'build it', 10);
  await store.appendDelta(thread.id, first.turnId, 'Built. ', 11);
  await store.appendBlock(
    thread.id,
    first.turnId,
    { type: 'command_execution', command: 'make' },
    12,
  );
  await store.appendDelta(thread.id, first.turnId, 'Now the colors.', 13);
  const second = await store.queueTurn(thread.id, 'use blue', 14);
  await store.completeTurn(thread.id, first.turnId, undefined, 15);
  await store.beginQueuedTurn(thread.id, second.turnId, 16);
  await store.completeTurn(thread.id, second.turnId, undefined, 17);
  const native = (id: string, user: string, reply: string, at: number): Turn => ({
    id,
    threadId: thread.id,
    status: 'completed',
    createdAt: at,
    completedAt: at + 1,
    messages: [
      { id: `${id}u`, turnId: id, role: 'user', content: user, createdAt: at },
      { id: `${id}a`, turnId: id, role: 'assistant', content: reply, createdAt: at + 1 },
    ],
  });
  await store.reconcileNativeHistory(
    thread.id,
    [native('s#t0', 'build it', 'Built.', 10), native('s#t1', 'use blue', 'Now the colors.', 14)],
    20,
  );
  const { turns } = await store.listTurns(thread.id);
  assert.equal(turns.length, 2, 'nothing imported twice');
  const reply = (i: number) => turns[i]!.messages.find((m) => m.role === 'assistant')!;
  assert.equal(reply(0).content, 'Built. ');
  assert.equal(reply(1).content, 'Now the colors.');
  assert.deepEqual(
    (reply(0).segments ?? []).map((s) => (s as { type: string }).type),
    ['text', 'work'],
  );
  await rmrf(baseDir);
});

test('a position is never handed out twice, even after its turn was dropped', async () => {
  // A client still holding the dropped turn would mix it with the new one.
  const { store, baseDir } = newStore();
  await mkdir(join(baseDir, 'threads'), { recursive: true });
  const turn = (id: string, seq: number, user: string) => ({
    id,
    threadId: 'th',
    seq,
    status: 'completed',
    createdAt: seq,
    nativeHistoryTurnId: id,
    messages: [
      { id: `${id}u`, turnId: id, role: 'user', text: user, createdAt: seq },
      { id: `${id}a`, turnId: id, role: 'assistant', text: 'ok', createdAt: seq },
    ],
  });
  await writeFile(
    join(baseDir, 'threads', 'th.json'),
    JSON.stringify({
      id: 'th',
      projectId: 'p',
      title: 'T',
      status: 'active',
      createdAt: 1,
      updatedAt: 1,
      turns: [turn('s#t0', 1, 'go'), turn('s#t1', 2, '<task-notification>')],
    }),
    'utf-8',
  );
  assert.equal((await store.listTurns('th')).total, 1, 'the wake-up row is dropped');
  const next = await store.startTurn('th', 'next', 10);
  assert.equal((await store.getTurn(next.turnId)).seq, 3);
  await rmrf(baseDir);
});

// A fork is a conversation of its own: resuming the original's native session
// would write both conversations into one transcript.
test('a fork never continues the original native session', async () => {
  const baseDir = join(tmpdir(), `uxnan-fork-session-${randomUUID()}`);
  const store = new ThreadStore(new DaemonState(baseDir));
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  await store.setAgentSession(thread.id, 'native-1');
  const fork = await forkOf(store, thread.id, 3);
  assert.equal((await store.getHistorySource(fork.id)).agentSessionId, undefined);
  assert.equal((await store.getHistorySource(thread.id)).agentSessionId, 'native-1');
  await rmrf(baseDir);
});

test('a user message keeps its images: served back, carried by a fork, gone with the thread', async () => {
  const { store, baseDir } = newStore();
  try {
    const thread = await store.startThread({ projectId: 'p' }, 1);
    const png = Buffer.from('not really a png').toString('base64');
    const { turnId } = await store.startTurn(thread.id, 'look at this \uFFFC', 2, [
      {
        type: 'image',
        name: 'shot.png',
        mimeType: 'image/png',
        base64Data: png,
        width: 4,
        height: 3,
      },
    ]);

    const [user] = (await store.getTurn(turnId)).messages;
    // The text keeps its marker; the image keeps its name, beside it.
    assert.equal(user?.content, 'look at this \uFFFC');
    assert.deepEqual(user?.attachments, [
      {
        id: `${turnId}-0.png`,
        mimeType: 'image/png',
        bytes: 16,
        name: 'shot.png',
        width: 4,
        height: 3,
      },
    ]);
    assert.deepEqual(await store.readAttachment(thread.id, `${turnId}-0.png`), {
      mimeType: 'image/png',
      base64Data: png,
    });
    // Only an id a message of this thread names is served — never a path.
    await assert.rejects(store.readAttachment(thread.id, '../threads/x.json'), RpcError);

    const fork = await forkOf(store, thread.id, 3);
    assert.equal((await store.readAttachment(fork.id, `${turnId}-0.png`)).base64Data, png);

    await store.deleteThread(thread.id);
    assert.equal(existsSync(join(baseDir, 'attachments', thread.id)), false);
    assert.equal(existsSync(join(baseDir, 'attachments', fork.id)), true);
  } finally {
    await rmrf(baseDir);
  }
});

test('reconcileNativeHistory does not import again an exchange a reader renumbered', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const exchange = (id: string) =>
    nativeTurn(thread.id, id, 500, [
      { role: 'user', content: 'wrap it up' },
      { role: 'assistant', content: 'Done.' },
    ]);
  assert.deepEqual(
    (await store.reconcileNativeHistory(thread.id, [exchange('ses#t13')], 600)).importedTurnIds,
    ['ses#t13'],
  );
  // A newer reader numbers the same exchange #t3: the row takes that id, and
  // nothing is imported next to it.
  assert.deepEqual(await store.reconcileNativeHistory(thread.id, [exchange('ses#t3')], 700), {
    changed: true,
    importedTurnIds: [],
    rev: await revOf(store, thread.id),
  });
  assert.deepEqual(
    (await store.listTurns(thread.id)).turns.map((t) => t.id),
    ['ses#t3'],
  );
  assert.equal(
    (await store.reconcileNativeHistory(thread.id, [exchange('ses#t3')], 800)).changed,
    false,
  );
  await rmrf(baseDir);
});

test('reconcileNativeHistory drops a copy an older reader imported under a stale id', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const exchange = (id: string) =>
    nativeTurn(thread.id, id, 500, [
      { role: 'user', content: 'wrap it up' },
      { role: 'assistant', content: 'Done.' },
    ]);
  // Two rows of one exchange, as two readers left them.
  await store.reconcileNativeHistory(thread.id, [exchange('ses#t13'), exchange('ses#t3')], 600);
  assert.equal((await store.listTurns(thread.id)).total, 2);

  const healed = await store.reconcileNativeHistory(thread.id, [exchange('ses#t3')], 700);
  assert.equal(healed.changed, true);
  assert.deepEqual(
    (await store.listTurns(thread.id)).turns.map((t) => t.id),
    ['ses#t3'],
  );
  await rmrf(baseDir);
});

test('reconcileNativeHistory keeps two real, identical exchanges', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  const exchange = (id: string, at: number) =>
    nativeTurn(thread.id, id, at, [
      { role: 'user', content: 'continue' },
      { role: 'assistant', content: 'Done.' },
    ]);
  const both = [exchange('ses#t0', 500), exchange('ses#t1', 900)];
  await store.reconcileNativeHistory(thread.id, both, 1000);
  await store.reconcileNativeHistory(thread.id, both, 1100);
  assert.equal((await store.listTurns(thread.id)).total, 2);
  await rmrf(baseDir);
});

test('reconcileNativeHistory drops an early, partial import of an exchange it now holds whole', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p', agentId: 'claude-code' }, 1);
  // Imported while the agent was still answering, under an older reader's id...
  await store.reconcileNativeHistory(
    thread.id,
    [
      nativeTurn(thread.id, 'ses#t13', 500, [
        { role: 'user', content: 'wrap it up' },
        { role: 'assistant', content: 'Checking the' },
      ]),
    ],
    600,
  );
  // ...then the whole exchange, under today's id.
  const whole = nativeTurn(thread.id, 'ses#t3', 500, [
    { role: 'user', content: 'wrap it up' },
    { role: 'assistant', content: 'Checking the release. Done.' },
  ]);
  await store.reconcileNativeHistory(thread.id, [whole], 700);
  await store.reconcileNativeHistory(thread.id, [whole], 800);
  const turns = (await store.listTurns(thread.id)).turns;
  assert.equal(turns.length, 1);
  assert.match(String(turns[0]?.messages.find((m) => m.role === 'assistant')?.content), /Done\./);
  await rmrf(baseDir);
});

test('a setting reaches every client without counting as activity', async () => {
  // `updatedAt` is when the conversation last MOVED — every list sorts and
  // dates rows by it. Opening a conversation on the phone writes the default
  // access mode, and that alone used to date the row "now" and move it to the
  // top of every activity-sorted list.
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  await store.startTurn(thread.id, 'hello', 2);
  const changes: ThreadChange[] = [];
  store.onChange((c) => changes.push(c));

  await store.setAccessMode(thread.id, 'fullAccess');
  await store.setModel(thread.id, 'provider/model');
  await store.setAgentSession(thread.id, 'native-1');

  const after = await store.getThread(thread.id);
  assert.equal(after.updatedAt, 2);
  assert.equal(after.accessMode, 'fullAccess');
  assert.equal(after.model, 'provider/model');
  // Every one still reached the clients, as a change of its own.
  assert.equal(changes.length, 3);
  await rmrf(baseDir);
});

test('blockIndex names where a block will stand, before it is written', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  const told: number[] = [];
  // Each asked synchronously right before its write is queued, none awaited —
  // the way the manager streams.
  const block = (content: unknown, beforeText = false): Promise<void> => {
    told.push(store.blockIndex(thread.id, turnId, content, beforeText)!);
    return store.appendBlock(thread.id, turnId, content, 3, beforeText);
  };
  const writes = [
    block({ type: 'command_execution', blockId: 'a', command: 'ls', status: 'running' }),
    store.appendDelta(thread.id, turnId, 'Open ', 4),
    block({ type: 'tool', blockId: 'b', toolName: 'Read' }, true),
    store.appendDelta(thread.id, turnId, 'run.', 5),
    block({ type: 'command_execution', blockId: 'a', command: 'ls', status: 'completed' }),
    block({ type: 'plan', steps: [] }),
    block({ type: 'diff', filename: 'x', diff: '', additions: 0, deletions: 0 }, true),
    store.appendDelta(thread.id, turnId, '', 6),
    store.appendDelta(thread.id, turnId, 'End.', 7),
    block({ type: 'tool', blockId: 'c', toolName: 'Grep' }, true),
  ];
  await Promise.all(writes);
  const segments = (await store.readReply(thread.id, turnId)).segments!;
  assert.deepEqual(
    told.map((i) => (segments[i] as { type: string }).type),
    ['command_execution', 'tool', 'command_execution', 'plan', 'diff', 'tool'],
  );
  assert.deepEqual(told, [0, 1, 0, 3, 4, 5]);
  await store.completeTurn(thread.id, turnId, undefined, 8);
  assert.equal(
    store.blockIndex(thread.id, turnId, { type: 'tool' }),
    undefined,
    'an ended turn takes no more blocks',
  );
  await rmrf(baseDir);
});

test('a page folds thoughts into their runs; readReply and the stored turn keep them whole', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  const thinking = 'r'.repeat(STEP_THINKING_PREVIEW_CHARS * 3);
  await store.appendThinking(thread.id, turnId, thinking, 3);
  await store.appendBlock(thread.id, turnId, { type: 'command_execution', command: 'ls' }, 4);
  await store.appendThinking(thread.id, turnId, 'then', 5);
  await store.appendDelta(thread.id, turnId, 'Done.', 6);
  await store.completeTurn(thread.id, turnId, undefined, 7);

  const page = (await store.listTurns(thread.id)).turns[0]!.messages[1]!;
  assert.deepEqual(segmentTypes(page), ['work', 'text']);
  const run = page.segments![0] as WorkRunSegment;
  assert.ok(isWorkRunSegment(run));
  assert.deepEqual([run.from, run.to, run.commands, run.thoughts], [0, 2, 1, 2]);
  assert.deepEqual(run.last, { type: 'thinking', index: 2, text: 'then' });
  assert.equal('thinking' in page, false);
  const reply = await store.readReply(thread.id, turnId);
  assert.deepEqual(thoughtsOf(reply), [thinking, 'then']);
  assert.deepEqual(thoughtsOf((await store.getTurn(turnId)).messages[1]), [thinking, 'then']);
  await assert.rejects(
    store.readReply(thread.id, 'missing'),
    (err: RpcError) => err.code === -32008,
  );
  await rmrf(baseDir);
});

test('blockIndex counts thoughts; a beforeText block after a thought is appended', async () => {
  const { store, baseDir } = newStore();
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'ask', 2);
  const told: number[] = [];
  const block = (content: unknown, beforeText = false): Promise<void> => {
    told.push(store.blockIndex(thread.id, turnId, content, beforeText)!);
    return store.appendBlock(thread.id, turnId, content, 3, beforeText);
  };
  // None awaited, the way the manager streams.
  const writes = [
    store.appendThinking(thread.id, turnId, 'plan ', 3),
    store.appendThinking(thread.id, turnId, 'it', 3),
    block({ type: 'command_execution', blockId: 'a', command: 'ls', status: 'running' }),
    store.appendDelta(thread.id, turnId, 'Open ', 4),
    store.appendThinking(thread.id, turnId, 'hm', 4),
    // No open text run to slot before: it lands after the thought.
    block({ type: 'tool', blockId: 'b', toolName: 'Read' }, true),
    store.appendDelta(thread.id, turnId, 'run.', 5),
    block({ type: 'tool', blockId: 'c', toolName: 'Grep' }, true),
    block({ type: 'command_execution', blockId: 'a', command: 'ls', status: 'completed' }),
  ];
  await Promise.all(writes);
  const reply = await store.readReply(thread.id, turnId);
  assert.deepEqual(segmentTypes(reply), [
    'thinking',
    'command_execution',
    'text',
    'thinking',
    'tool',
    'tool',
    'text',
  ]);
  assert.deepEqual(told, [1, 4, 5, 1]);
  assert.deepEqual(thoughtsOf(reply), ['plan it', 'hm']);
  await store.completeTurn(thread.id, turnId, undefined, 8);
  await rmrf(baseDir);
});

test('a turn meta change is kept on disk, served on the turn and announced once', async () => {
  const base = join(tmpdir(), `uxnan-meta-${randomUUID()}`);
  const store = new ThreadStore(new DaemonState(base), undefined, undefined, { now: () => 5000 });
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'hi', 2);
  await store.completeTurn(thread.id, turnId, 'ok', 3);
  const announced: ThreadChange[] = [];
  store.onChange((change) => announced.push(change));
  const revBefore = await revOf(store, thread.id);

  const changes = {
    fileCount: 1,
    additions: 2,
    deletions: 0,
    files: [{ path: 'a.ts', status: 'modified' as const, additions: 2, deletions: 0 }],
  };
  await store.updateTurnMeta(thread.id, turnId, (meta) => ({
    ...meta,
    checkpoints: { before: 'b', after: 'a' },
    changes,
    usageLimit: { agentId: 'codex', resetsAt: 65_000 },
  }));
  const turnChanges = announced.filter((c) => c.type === 'turn');
  assert.equal(turnChanges.length, 1);
  assert.deepEqual(turnChanges[0], {
    type: 'turn',
    threadId: thread.id,
    turnId,
    changes,
    usageLimit: { agentId: 'codex', resetsInMs: 60_000 },
  });
  assert.ok(((await revOf(store, thread.id)) ?? 0) > (revBefore ?? 0));

  // The same state again changes nothing and tells no one.
  await store.updateTurnMeta(thread.id, turnId, (meta) => meta);
  assert.equal(announced.filter((c) => c.type === 'turn').length, 1);

  // A fresh store (a restart) reads it back; the private snapshot ids stay private.
  const reopened = new ThreadStore(new DaemonState(base), undefined, undefined, {
    now: () => 25_000,
  });
  const turn = await reopened.getTurn(turnId);
  assert.deepEqual(turn.changes, changes);
  assert.deepEqual(turn.usageLimit, { agentId: 'codex', resetsInMs: 40_000 });
  assert.equal((turn as unknown as Record<string, unknown>)['checkpoints'], undefined);
  assert.deepEqual((await reopened.turnMeta(thread.id, turnId)).checkpoints, {
    before: 'b',
    after: 'a',
  });
  const page = await reopened.listTurns(thread.id);
  assert.deepEqual(page.turns[0]?.changes, changes);
  assert.equal(await reopened.lastTurnId(thread.id), turnId);
  await rmrf(base);
});

test('a usage limit past its reset is served as zero, never negative', async () => {
  const base = join(tmpdir(), `uxnan-meta-${randomUUID()}`);
  const store = new ThreadStore(new DaemonState(base), undefined, undefined, { now: () => 9000 });
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await store.startTurn(thread.id, 'hi', 2);
  await store.updateTurnMeta(thread.id, turnId, (meta) => ({
    ...meta,
    usageLimit: { agentId: 'pi-agent', resetsAt: 1000, continueAt: 2000 },
  }));
  assert.deepEqual((await store.getTurn(turnId)).usageLimit, {
    agentId: 'pi-agent',
    resetsInMs: 0,
    continueInMs: 0,
  });
  assert.equal((await store.scheduledContinuations()).length, 1);
  await rmrf(base);
});
