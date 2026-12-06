/**
 * Review notes: what a person writes about lines of a diff, sent to an agent
 * as part of a chat message.
 *
 * A note names a file, a range of lines on one side of the diff and the lines
 * themselves, plus what the person wrote. However many notes there are, they
 * go to the agent as ONE message, formatted here — one formatter, so every
 * agent gets the same text from every client (architecture/02a §5.8.7,
 * review notes). Nothing is kept: a note lives in the composer until it is sent.
 */

/** Which side of a diff a note's lines are on. */
export type ReviewNoteSide = 'old' | 'new';

/** One note about a range of lines in a diff. */
export interface ReviewNote {
  /** Path of the file, relative to the folder the diff was taken in. */
  path: string;
  /** `new` — lines as the file is now (added or unchanged); `old` — removed lines. */
  side: ReviewNoteSide;
  /** First line of the range, 1-based, on {@link side}'s numbering. */
  startLine: number;
  /** Last line of the range (equal to {@link startLine} for one line). */
  endLine: number;
  /** The lines the note is about, as the file has them (no diff markers). */
  quote: string;
  /** What the person wrote about them. */
  body: string;
}

/** Most lines of a note's quote that reach the agent; longer ones are cut. */
export const REVIEW_NOTE_MAX_QUOTE_LINES = 40;

/** The range a note covers, as people read it: `12` or `12-18`. */
export function reviewNoteRange(note: Pick<ReviewNote, 'startLine' | 'endLine'>): string {
  const start = Math.min(note.startLine, note.endLine);
  const end = Math.max(note.startLine, note.endLine);
  return start === end ? `${start}` : `${start}-${end}`;
}

/** A short label for a note's chip: `src/a.ts:12-18`. */
export function reviewNoteLabel(note: Pick<ReviewNote, 'path' | 'startLine' | 'endLine'>): string {
  return `${note.path}:${reviewNoteRange(note)}`;
}

/**
 * The message text a set of notes becomes, in the order given. Each note shows
 * its file, side and range, the quoted lines in a code fence long enough that
 * no backticks inside them can close it, and what the person wrote. Empty
 * notes (no text) still go: the lines alone say "look here".
 */
export function formatReviewNotes(notes: readonly ReviewNote[]): string {
  if (notes.length === 0) return '';
  const header =
    notes.length === 1
      ? 'Review note on the changes:'
      : `Review notes on the changes (${notes.length}):`;
  const parts = notes.map((note, index) => {
    const side = note.side === 'old' ? 'removed lines' : 'lines';
    const lines = [`${index + 1}. ${note.path}, ${side} ${reviewNoteRange(note)}`];
    const quote = boundedQuote(note.quote);
    if (quote.length > 0) {
      const fence = fenceFor(quote);
      lines.push(fence, quote, fence);
    }
    const body = note.body.trim();
    if (body.length > 0) lines.push(body);
    return lines.join('\n');
  });
  return [header, ...parts].join('\n\n');
}

/** The quote with trailing blank lines dropped, cut to {@link REVIEW_NOTE_MAX_QUOTE_LINES}. */
function boundedQuote(quote: string): string {
  const lines = quote.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (lines.length <= REVIEW_NOTE_MAX_QUOTE_LINES) return lines.join('\n');
  const omitted = lines.length - REVIEW_NOTE_MAX_QUOTE_LINES;
  return [...lines.slice(0, REVIEW_NOTE_MAX_QUOTE_LINES), `… (${omitted} more lines)`].join('\n');
}

/** A backtick fence one longer than the longest run of backticks in [text] (at least 3). */
function fenceFor(text: string): string {
  let longest = 0;
  for (const run of text.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * A message carrying [notes] before the person's own words [message] (which
 * may be empty: the notes alone). What every client sends, so the agent reads
 * the notes the same way whoever wrote them.
 */
export function withReviewNotes(notes: readonly ReviewNote[], message: string): string {
  const formatted = formatReviewNotes(notes);
  if (formatted.length === 0) return message;
  return message.trim().length > 0 ? `${formatted}\n\n${message}` : formatted;
}
