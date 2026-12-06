import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REVIEW_NOTE_MAX_QUOTE_LINES,
  formatReviewNotes,
  reviewNoteLabel,
  reviewNoteRange,
  withReviewNotes,
  type ReviewNote,
} from '../src/index.js';

const note = (over: Partial<ReviewNote> = {}): ReviewNote => ({
  path: 'src/a.ts',
  side: 'new',
  startLine: 12,
  endLine: 14,
  quote: 'const a = 1;\nconst b = 2;\nconst c = 3;',
  body: 'Rename these.',
  ...over,
});

test('reviewNoteRange shows one line or an ordered range', () => {
  assert.equal(reviewNoteRange({ startLine: 7, endLine: 7 }), '7');
  assert.equal(reviewNoteRange({ startLine: 3, endLine: 9 }), '3-9');
  assert.equal(reviewNoteRange({ startLine: 9, endLine: 3 }), '3-9');
});

test('reviewNoteLabel is path:range', () => {
  assert.equal(reviewNoteLabel(note()), 'src/a.ts:12-14');
});

test('formatReviewNotes is empty for no notes', () => {
  assert.equal(formatReviewNotes([]), '');
});

test('formatReviewNotes writes one note with its file, range, quote and text', () => {
  assert.equal(
    formatReviewNotes([note()]),
    [
      'Review note on the changes:',
      '',
      '1. src/a.ts, lines 12-14',
      '```',
      'const a = 1;\nconst b = 2;\nconst c = 3;',
      '```',
      'Rename these.',
    ].join('\n'),
  );
});

test('formatReviewNotes numbers several notes in order and names removed lines', () => {
  const text = formatReviewNotes([
    note(),
    note({ path: 'b.md', side: 'old', startLine: 4, endLine: 4, quote: 'gone', body: '' }),
  ]);
  assert.match(text, /^Review notes on the changes \(2\):/);
  assert.match(text, /\n\n1\. src\/a\.ts, lines 12-14\n/);
  assert.match(text, /\n\n2\. b\.md, removed lines 4\n```\ngone\n```$/);
});

test('formatReviewNotes fences a quote that holds backticks with a longer fence', () => {
  const text = formatReviewNotes([note({ quote: 'a ``` b ```` c', body: 'x' })]);
  assert.ok(text.includes('`````\na ``` b ```` c\n`````'));
});

test('formatReviewNotes cuts a long quote and says how much it left out', () => {
  const lines = Array.from({ length: REVIEW_NOTE_MAX_QUOTE_LINES + 5 }, (_, i) => `l${i}`);
  const text = formatReviewNotes([note({ quote: lines.join('\n') })]);
  assert.ok(text.includes(`l${REVIEW_NOTE_MAX_QUOTE_LINES - 1}\n… (5 more lines)`));
  assert.ok(!text.includes(`l${REVIEW_NOTE_MAX_QUOTE_LINES}\n`));
});

test('formatReviewNotes drops trailing blank lines and normalizes line ends', () => {
  const text = formatReviewNotes([note({ quote: 'a\r\nb\r\n\r\n', body: ' ok ' })]);
  assert.ok(text.endsWith('```\na\nb\n```\nok'));
});

test('withReviewNotes puts the notes before the words, or sends them alone', () => {
  const notes = [note()];
  assert.equal(withReviewNotes([], 'hi'), 'hi');
  assert.equal(withReviewNotes(notes, '  '), formatReviewNotes(notes));
  assert.equal(withReviewNotes(notes, 'Please fix.'), `${formatReviewNotes(notes)}\n\nPlease fix.`);
});
