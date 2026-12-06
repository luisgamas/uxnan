/**
 * Usage limits: telling a turn that failed because the agent's plan or
 * provider ran out of quota from any other failure, and when the quota
 * comes back.
 *
 * One classifier for every agent. An adapter whose CLI names a limit in a
 * structured field says so on its `turn_error` (`data.usageLimit`, with the
 * reset when the CLI gives one): Claude Code (an assistant message's
 * `error: "rate_limit"` / `"billing_error"`, `rate_limit_event`), Codex
 * (`codexErrorInfo`), OpenCode 2 (`provider.*-limit` / `provider.quota`
 * error types). The others say it only in words, which this module reads —
 * pi, Antigravity, Grok and Zero — and so does it for a structured limit with
 * no reset of its own (the reset is often only in the message's text).
 *
 * Source: architecture/02a-system-architecture.md §5.8.14 (usage limits);
 * which agent says what is in `bridge/docs/agents.md` → *Usage limits*.
 *
 * FOR-DEV: Claude Code's, Grok's and pi's limits are confirmed from real
 * failures; Codex's, OpenCode 2's, Antigravity's and Zero's come from each
 * CLI's own code. Confirm each against a real limit on its driven surface (bridge/FOR-DEV.md → *Turn
 * checkpoints and usage limits — follow-ups*).
 */

/** What an adapter knows about a limit from its CLI's structured fields. */
export interface UsageLimitHint {
  /** When the limit resets (epoch ms, this machine's clock), when the CLI said. */
  resetsAt?: number;
}

/** A turn error read as a usage limit. */
export interface UsageLimitReading {
  /** When the limit resets (epoch ms), when known. */
  resetsAt?: number;
}

/** The `usageLimit` an adapter put on its `turn_error` data, if any. */
export function readUsageLimitHint(data: unknown): UsageLimitHint | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const hint = (data as { usageLimit?: unknown }).usageLimit;
  if (!hint || typeof hint !== 'object') return undefined;
  const resetsAt = (hint as { resetsAt?: unknown }).resetsAt;
  return typeof resetsAt === 'number' && Number.isFinite(resetsAt) && resetsAt > 0
    ? { resetsAt }
    : {};
}

/**
 * The words the wired CLIs use when a plan or provider limit ends a turn,
 * read from each CLI's own messages (bridge/docs/agents.md → *Usage limits*).
 * Matched case-insensitively against the whole error text.
 */
const LIMIT_PATTERNS: readonly RegExp[] = [
  // Claude Code, Codex, Grok, Zero: "You've hit your usage limit", "hit your
  // weekly limit", "hit the rate limit for your plan", "monthly spend limit".
  /\b(?:usage|rate|weekly|daily|monthly|5-hour|five-hour|session|spend(?:ing)?|credit|free usage|plan)\s+limit\b/i,
  /\bhit (?:your|the) (?!context)[\w\s-]{0,40}limit\b/i,
  /\blimit (?:reached|exceeded)\b/i,
  // pi, Zero, provider errors: `insufficient_quota`, `rate_limit_exceeded`,
  // "quota exceeded", `GoUsageLimitError`, `FreeUsageLimitError`.
  /\binsufficient_quota\b|\brate_limit(?:_exceeded|_error)?\b|\bquota exceeded\b/i,
  /UsageLimit(?:Error|Exceeded|Reached)/i,
  // Antigravity: "You have exhausted your quota", `RESOURCE_EXHAUSTED`.
  /\bexhausted (?:your|the) quota\b|\bRESOURCE_EXHAUSTED\b|\bQUOTA_EXHAUSTED\b/i,
  // Zero: "Rate limited — wait a moment"; Grok: "grok prompt failed: Rate
  // limited" (seen live, 1.0.104); Grok: "out of credits".
  /\brate[- ]limited\b|\bout of credits\b/i,
  // pi through OpenRouter (seen live, 1.7.0): "402: {…This request requires
  // more credits…, "limit_source":"openrouter_credits"}"; other providers'
  // "insufficient credits / balance".
  /\brequires more credits\b|\binsufficient (?:credits|balance|funds)\b|\blimit_source\b/i,
  // Grok's free allowance, seen live (1.0.104): "API error (status 429 Too Many
  // Requests): subscription:free-usage-exhausted: You've used all the included
  // free usage for model … for now. Usage resets over a rolling 24-hour window".
  /\bfree[- ]usage[- ]exhausted\b|\bused all the included free usage\b/i,
  // pi through Ollama Cloud, seen live (1.7.0): `402: {"message":"Add usage
  // credits or subscribe and save up to 66%: …","type":"api_error"}`.
  /\badd usage credits\b/i,
];

/** Whether [text] says a usage or rate limit ended the turn. */
export function looksLikeUsageLimit(text: string): boolean {
  return LIMIT_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * A turn error as a usage limit, or undefined when it is some other failure.
 * A structured [hint] from the adapter decides it is one; otherwise the text
 * must say so. The reset is the hint's, else the one the text names.
 */
export function classifyUsageLimit(
  text: string,
  hint: UsageLimitHint | undefined,
  now: number,
): UsageLimitReading | undefined {
  if (!hint && !looksLikeUsageLimit(text)) return undefined;
  const resetsAt = hint?.resetsAt ?? parseResetFromText(text, now);
  return resetsAt !== undefined && resetsAt > now ? { resetsAt } : {};
}

const UNIT_MS: Record<string, number> = {
  s: 1_000,
  sec: 1_000,
  secs: 1_000,
  second: 1_000,
  seconds: 1_000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * When the limit resets, read from an error's words (epoch ms), or undefined.
 * Understands the forms the wired CLIs write:
 * - a duration — "try again in ~45 min", "resets in 2h 30m";
 * - a clock time, optionally in a named time zone — "resets 7:10pm
 *   (America/Mexico_City)", "try again at 3:04 PM";
 * - a date and time — "Try again at Dec 5th, 2026 3:04 PM" (local time).
 * A clock time already past today means tomorrow.
 */
export function parseResetFromText(text: string, now: number): number | undefined {
  const duration =
    /\b(?:try again|retry|resets?|available again)\s+in\s+(?:about\s+|~\s*)?((?:\d+(?:\.\d+)?\s*[a-z]+[\s,]*(?:and\s+)?)+)/i.exec(
      text,
    );
  if (duration) {
    let total = 0;
    for (const part of duration[1]!.matchAll(/(\d+(?:\.\d+)?)\s*([a-z]+)/gi)) {
      const unit = UNIT_MS[part[2]!.toLowerCase()];
      if (unit === undefined) break;
      total += Number(part[1]) * unit;
    }
    if (total > 0) return now + Math.round(total);
  }

  const dated =
    /\b(?:try again|resets?)\s+(?:at|on)\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?:\s+at)?\s+(\d{1,2}):(\d{2})\s*([ap]\.?m\.?)/i.exec(
      text,
    );
  if (dated) {
    const month = MONTHS.indexOf(dated[1]!.toLowerCase());
    if (month >= 0) {
      const hour = to24(Number(dated[4]), dated[6]!);
      const at = new Date(Number(dated[3]), month, Number(dated[2]), hour, Number(dated[5]));
      if (!Number.isNaN(at.getTime())) return at.getTime();
    }
  }

  const clock =
    /\b(?:try again|resets?)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)(?:\s*\(([A-Za-z_]+(?:\/[A-Za-z_+-]+)*)\))?/i.exec(
      text,
    );
  if (clock) {
    const hour = to24(Number(clock[1]), clock[3]!);
    const minute = clock[2] !== undefined ? Number(clock[2]) : 0;
    return nextWallClock(hour, minute, clock[4], now);
  }
  return undefined;
}

function to24(hour: number, meridiem: string): number {
  const pm = meridiem.toLowerCase().startsWith('p');
  const h = hour % 12;
  return pm ? h + 12 : h;
}

/**
 * The next moment after [now] when the clock reads [hour]:[minute] in
 * [timeZone] (an IANA name), or in this machine's zone when absent or unknown.
 */
export function nextWallClock(
  hour: number,
  minute: number,
  timeZone: string | undefined,
  now: number,
): number | undefined {
  const zone = timeZone !== undefined && isTimeZone(timeZone) ? timeZone : undefined;
  for (let dayOffset = 0; dayOffset <= 1; dayOffset += 1) {
    const day = new Date(now + dayOffset * 86_400_000);
    const { year, month, date } = zone ? zonedDate(day, zone) : localDate(day);
    const candidate = zone
      ? zonedWallTimeToEpoch(year, month, date, hour, minute, zone)
      : new Date(year, month, date, hour, minute).getTime();
    if (candidate > now) return candidate;
  }
  return undefined;
}

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

function localDate(at: Date): { year: number; month: number; date: number } {
  return { year: at.getFullYear(), month: at.getMonth(), date: at.getDate() };
}

function zonedParts(at: Date, timeZone: string): Record<string, number> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const out: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return out;
}

function zonedDate(at: Date, timeZone: string): { year: number; month: number; date: number } {
  const p = zonedParts(at, timeZone);
  return { year: p['year']!, month: p['month']! - 1, date: p['day']! };
}

/** The epoch ms at which [timeZone]'s clock shows the given wall time. */
function zonedWallTimeToEpoch(
  year: number,
  month: number,
  date: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const asUtc = Date.UTC(year, month, date, hour, minute);
  // The zone's offset at that moment, measured twice so a DST edge settles.
  let guess = asUtc;
  for (let i = 0; i < 2; i += 1) {
    const p = zonedParts(new Date(guess), timeZone);
    const shown = Date.UTC(p['year']!, p['month']! - 1, p['day']!, p['hour']!, p['minute']!);
    guess = asUtc - (shown - guess);
  }
  return guess;
}
