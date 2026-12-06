import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AgentCapabilities, AgentId, SendTurnOptions, TurnErrorParams } from '@uxnan/shared';
import { StreamNotification } from '@uxnan/shared';
import {
  AgentManager,
  BaseAgentAdapter,
  DaemonState,
  ThreadStore,
  classifyUsageLimit,
  createLogger,
  looksLikeUsageLimit,
  nextWallClock,
  parseResetFromText,
  readUsageLimitHint,
} from '../../src/index.js';
import { isLimitError, parseClaudeLine } from '../../src/adapters/claude-adapter.js';
import { codexErrorKind, codexLimitHint } from '../../src/adapters/codex-adapter.js';
import { readLimitOfError } from '../../src/adapters/opencode-protocol.js';
import { rmrf } from '../helpers/fs.js';

const NOW = Date.UTC(2026, 11, 5, 12, 0, 0); // 2026-12-05 12:00 UTC

test('the words each wired CLI uses for a limit are read as one', () => {
  for (const text of [
    // Claude Code (a real record)
    "You've hit your monthly spend limit · raise it at … · your 5-hour limit resets 7:10pm (America/Mexico_City)",
    // Codex
    "You've hit your usage limit. Upgrade to Plus to continue using Codex. Try again at Dec 6th, 2026 3:04 PM.",
    // pi
    'insufficient_quota: You exceeded your current quota',
    'GoUsageLimitError: usage limit reached',
    'You have hit your ChatGPT usage limit (plus). Try again in ~45 min.',
    // Antigravity
    'You have exhausted your quota on this model.',
    'RESOURCE_EXHAUSTED',
    // Grok
    "You've hit the rate limit for your plan.",
    'You hit your weekly limit.',
    'You are out of credits or over your spending limit',
    // Grok, seen live (1.0.104)
    'grok prompt failed: Rate limited',
    // Grok's free allowance spent, seen live (1.0.104)
    "grok prompt failed: API error (status 429 Too Many Requests): subscription:free-usage-exhausted: You've used all the included free usage for model grok-4.7 for now. Usage resets over a rolling 24-hour window — tokens (actual/limit): 603910/600000. Upgrade to a Grok subscription for higher limits: https://grok.com/supergrok",
    // pi through Ollama Cloud with no credit, seen live (1.7.0)
    '402: {"message":"Add usage credits or subscribe and save up to 66%: https://ollama.com/plans (ref: 2a1d17e4)","type":"api_error","param":null,"code":null}',
    // pi through OpenRouter, seen live (1.7.0)
    '402: {"message":"This request requires more credits, or fewer max_tokens.","code":402,"metadata":{"limit_source":"openrouter_credits"}}',
    // Zero
    'provider usage limit reached',
    'Rate limited — wait a moment, or switch model with /model',
    'rate limit error: 429 Too Many Requests',
  ]) {
    assert.ok(looksLikeUsageLimit(text), text);
  }
});

test('other failures are not limits', () => {
  for (const text of [
    'agent error',
    'Invalid API key · Please run /login',
    "You've hit the context window limit; start a new conversation",
    'No conversation found with session ID: abc',
    'claude error',
    // Zero, seen live (0.10.0): an auth error is not a limit.
    'zero prompt failed: auth error: your API key is missing or invalid — run `zero setup`',
  ]) {
    assert.equal(looksLikeUsageLimit(text), false, text);
  }
});

test('a duration in the words gives the reset', () => {
  assert.equal(parseResetFromText('Try again in ~45 min.', NOW), NOW + 45 * 60_000);
  assert.equal(parseResetFromText('resets in 2h 30m', NOW), NOW + 150 * 60_000);
  assert.equal(parseResetFromText('retry in 90 seconds', NOW), NOW + 90_000);
  assert.equal(parseResetFromText('try again in a few minutes', NOW), undefined);
});

test('a clock time in a named zone gives the next such moment', () => {
  // 12:00 UTC is 06:00 in Mexico City (UTC-6): 7:10pm there is 01:10 UTC tomorrow.
  const at = parseResetFromText('your 5-hour limit resets 7:10pm (America/Mexico_City)', NOW);
  assert.equal(at, Date.UTC(2026, 11, 6, 1, 10));
  // 5:00am there already passed today (it is 6:00): tomorrow.
  assert.equal(nextWallClock(5, 0, 'America/Mexico_City', NOW), Date.UTC(2026, 11, 6, 11, 0));
});

test('a date and time in the words is read in local time', () => {
  const at = parseResetFromText('Try again at Dec 6th, 2026 3:04 PM.', NOW);
  assert.equal(at, new Date(2026, 11, 6, 15, 4).getTime());
});

test('classifyUsageLimit takes the adapter hint, else the words, and keeps a reset ahead only', () => {
  assert.equal(classifyUsageLimit('agent error', undefined, NOW), undefined);
  assert.deepEqual(classifyUsageLimit('agent error', {}, NOW), {});
  assert.deepEqual(classifyUsageLimit('x', { resetsAt: NOW + 5 }, NOW), { resetsAt: NOW + 5 });
  assert.deepEqual(classifyUsageLimit('Try again in 10 min', {}, NOW), {
    resetsAt: NOW + 600_000,
  });
  assert.deepEqual(classifyUsageLimit('usage limit', { resetsAt: NOW - 1 }, NOW), {});
});

test('readUsageLimitHint reads only a well-formed usageLimit', () => {
  assert.equal(readUsageLimitHint({ text: 'x' }), undefined);
  assert.equal(readUsageLimitHint(undefined), undefined);
  assert.deepEqual(readUsageLimitHint({ usageLimit: {} }), {});
  assert.deepEqual(readUsageLimitHint({ usageLimit: { resetsAt: 5 } }), { resetsAt: 5 });
  assert.deepEqual(readUsageLimitHint({ usageLimit: { resetsAt: 'soon' } }), {});
});

test('Claude Code: a rate_limit_event and an assistant API error are parsed', () => {
  const event = parseClaudeLine(
    JSON.stringify({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'rejected', resetsAt: 1_800_000_000, rateLimitType: 'five_hour' },
    }),
  );
  assert.deepEqual(event?.rateLimit, { status: 'rejected', resetsAt: 1_800_000_000_000 });
  const message = parseClaudeLine(
    JSON.stringify({
      type: 'assistant',
      error: 'rate_limit',
      isApiErrorMessage: true,
      message: { content: [{ type: 'text', text: "You've hit your limit" }] },
    }),
  );
  assert.equal(message?.apiError, 'rate_limit');
  assert.ok(isLimitError('rate_limit'));
  assert.ok(isLimitError('billing_error'));
  assert.equal(isLimitError('authentication_failed'), false);
  assert.equal(isLimitError(undefined), false);
});

test('Codex: codexErrorInfo names a limit as a string or a one-key object', () => {
  assert.equal(codexErrorKind({ codexErrorInfo: 'usageLimitExceeded' }), 'usageLimitExceeded');
  assert.equal(
    codexErrorKind({ codexErrorInfo: { httpConnectionFailed: {} } }),
    'httpConnectionFailed',
  );
  assert.deepEqual(codexLimitHint({ codexErrorInfo: 'usageLimitExceeded' }), { usageLimit: {} });
  assert.deepEqual(codexLimitHint({ codexErrorInfo: { rateLimitExceeded: {} } }), {
    usageLimit: {},
  });
  assert.deepEqual(codexLimitHint({ codexErrorInfo: 'contextWindowExceeded' }), {});
  assert.deepEqual(codexLimitHint({}), {});
});

test('OpenCode 2: a provider limit type is a limit, retryAfterMs its reset', () => {
  assert.deepEqual(readLimitOfError({ type: 'provider.quota' }, NOW), {});
  assert.deepEqual(readLimitOfError({ type: 'provider.rate-limit', retryAfterMs: 5000 }, NOW), {
    resetsAt: NOW + 5000,
  });
  assert.equal(readLimitOfError({ type: 'compaction.unavailable' }, NOW), undefined);
  assert.equal(readLimitOfError('boom', NOW), undefined);
});

const CAPS: AgentCapabilities = {
  streaming: true,
  approvals: false,
  forking: false,
  images: false,
  reportsContextUsage: false,
};

class FailingAdapter extends BaseAgentAdapter {
  readonly agentId: AgentId = 'echo';
  readonly capabilities = CAPS;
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
  fail(threadId: string, turnId: string, data: unknown): void {
    this.emit({ type: 'turn_error', threadId, turnId, data });
  }
}

async function waitFor(predicate: () => Promise<boolean> | boolean): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < 10_000) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('waitFor timed out');
}

test('a turn that fails on a limit carries it, as an age, on the turn and its error', async () => {
  const base = join(tmpdir(), `uxnan-limit-${randomUUID()}`);
  let now = NOW;
  const store = new ThreadStore(new DaemonState(base), undefined, undefined, { now: () => now });
  const notes: { method: string; params?: unknown }[] = [];
  const manager = new AgentManager({
    store,
    notify: (m) => notes.push(m as { method: string; params?: unknown }),
    now: () => now,
    logger: createLogger('test', 'error'),
    defaultAgent: 'echo',
  });
  const adapter = new FailingAdapter();
  manager.register(adapter);
  const thread = await store.startThread({ projectId: 'p' }, 1);
  const { turnId } = await manager.sendTurn(thread.id, 'go');
  adapter.fail(thread.id, turnId, {
    text: "You've hit your limit",
    usageLimit: { resetsAt: NOW + 3_600_000 },
  });
  await waitFor(() => notes.some((n) => n.method === StreamNotification.TurnError));
  const error = notes.find((n) => n.method === StreamNotification.TurnError)!
    .params as TurnErrorParams;
  assert.deepEqual(error.usageLimit, { agentId: 'echo', resetsInMs: 3_600_000 });
  // Served later, the age is measured then.
  now = NOW + 600_000;
  const turn = await store.getTurn(turnId);
  assert.deepEqual(turn.usageLimit, { agentId: 'echo', resetsInMs: 3_000_000 });

  // A failure that is not a limit carries none.
  const second = await manager.sendTurn(thread.id, 'again');
  adapter.fail(thread.id, second.turnId, { text: 'Invalid API key' });
  await waitFor(async () => (await store.getTurn(second.turnId)).status === 'error');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await store.getTurn(second.turnId)).usageLimit, undefined);
  await rmrf(base);
});
