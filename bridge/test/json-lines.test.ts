import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { LineSplitter, onLines, readLines } from '../src/json-lines.js';

/** A stream that yields [chunks] in order, then ends. */
function streamOf(chunks: (string | Buffer)[]): PassThrough {
  const stream = new PassThrough();
  for (const chunk of chunks) stream.write(chunk);
  stream.end();
  return stream;
}

const separators = JSON.stringify({ text: 'a b c' });
const euro = Buffer.from('{"v":"€"}\n', 'utf-8');
const chunks = [
  `${separators}\n`,
  'crlf\r\n',
  euro.subarray(0, 7), // splits the 3-byte "€"
  euro.subarray(7),
  'last without newline',
];
const expected = [separators, 'crlf', '{"v":"€"}', 'last without newline'];

test('onLines splits on \\n only: U+2028/U+2029 stay inside their JSON line', async () => {
  const got: string[] = [];
  const stream = streamOf(chunks);
  onLines(stream, (line) => got.push(line));
  await new Promise((resolve) => stream.on('end', resolve));
  assert.deepEqual(got, expected);
  assert.deepEqual(JSON.parse(got[0]!), { text: 'a b c' });
});

test('readLines yields the same lines as an async iterable', async () => {
  const got: string[] = [];
  for await (const line of readLines(streamOf(chunks))) got.push(line);
  assert.deepEqual(got, expected);
});

test('a closed reader delivers nothing more', async () => {
  const stream = new PassThrough();
  const got: string[] = [];
  const reader = onLines(stream, (line) => got.push(line));
  stream.write('one\n');
  await new Promise((resolve) => setImmediate(resolve));
  reader.close();
  stream.end('two\n');
  await new Promise((resolve) => stream.on('end', resolve));
  assert.deepEqual(got, ['one']);
});

test('LineSplitter joins a line split across many chunks, CRLF included', () => {
  const splitter = new LineSplitter();
  const got: string[] = [];
  for (const piece of ['{"a":', '1', '}\r', '\n{"b"', ':2}\n', 'tail\r']) {
    got.push(...splitter.push(piece));
  }
  assert.deepEqual(got, ['{"a":1}', '{"b":2}']);
  assert.equal(splitter.end(), 'tail');
  assert.equal(splitter.end(), undefined);
});

test('LineSplitter keeps an empty line and an empty input apart', () => {
  const splitter = new LineSplitter();
  assert.deepEqual(splitter.push('\n\nx'), ['', '']);
  assert.deepEqual(splitter.push(''), []);
  assert.equal(splitter.end(), 'x');
});

test('a multi-megabyte line in small chunks reads in linear time', async () => {
  // 4 MiB delivered 4 KiB at a time: rescanning the growing line on every
  // chunk took seconds here; one pass takes milliseconds.
  const line = `{"t":"${'x'.repeat(4 * 1024 * 1024)}"}`;
  const bytes = Buffer.from(`${line}\n`);
  const stream = new PassThrough();
  const got: string[] = [];
  onLines(stream, (l) => got.push(l));
  const started = performance.now();
  for (let i = 0; i < bytes.length; i += 4096) stream.write(bytes.subarray(i, i + 4096));
  stream.end();
  await new Promise((resolve) => stream.on('end', resolve));
  assert.equal(got.length, 1);
  assert.equal(got[0]!.length, line.length);
  assert.ok(performance.now() - started < 2_000, 'a single pass over the input');
});
