/**
 * Lines of a stream, split on `\n` only — the one reader for every
 * newline-delimited JSON the bridge consumes (an agent's stdout, a JSON-RPC
 * peer, a transcript on disk).
 *
 * Not `node:readline`: it also ends a line at U+2028 / U+2029, characters
 * `JSON.stringify` leaves unescaped, so a model's text carrying one splits a
 * single JSON line in two and both halves fail to parse (pi's RPC documentation
 * warns about exactly this). A trailing `\r` is dropped, so CRLF input reads the
 * same; a last line without a newline is delivered when the stream ends.
 *
 * Linear in the input: each chunk is scanned once, and the pieces of a line
 * still waiting for its newline are kept apart and joined only when it ends —
 * one multi-megabyte JSON line (a tool result, a diff) arriving in thousands of
 * small chunks would otherwise be re-scanned from its start on every chunk.
 */
import { StringDecoder } from 'node:string_decoder';

/** Stops a {@link onLines} reader: no line is delivered after it. */
export interface LineReader {
  close(): void;
}

/**
 * Turns chunks into complete lines. Feed it with {@link push} and collect what
 * it returns; {@link end} flushes the last line when the input has no final
 * newline. Exported for the readers below and their tests.
 */
export class LineSplitter {
  readonly #decoder = new StringDecoder('utf8');
  /** Pieces of the line in progress, none containing `\n`. */
  #parts: string[] = [];

  /** The lines [chunk] completes, in order (without their `\n` or `\r`). */
  push(chunk: string | Buffer): string[] {
    const text = typeof chunk === 'string' ? chunk : this.#decoder.write(chunk);
    const lines: string[] = [];
    let start = 0;
    let end = text.indexOf('\n');
    while (end >= 0) {
      this.#parts.push(text.slice(start, end));
      lines.push(stripCr(this.#parts.length === 1 ? this.#parts[0]! : this.#parts.join('')));
      this.#parts = [];
      start = end + 1;
      end = text.indexOf('\n', start);
    }
    if (start < text.length) this.#parts.push(text.slice(start));
    return lines;
  }

  /** The unterminated last line, if any; the splitter is then empty. */
  end(): string | undefined {
    const tail = this.#decoder.end();
    if (tail.length > 0) this.#parts.push(tail);
    const rest = this.#parts.join('');
    this.#parts = [];
    return rest.length > 0 ? stripCr(rest) : undefined;
  }
}

function stripCr(line: string): string {
  return line.endsWith('\r') ? line.slice(0, -1) : line;
}

/** Calls [onLine] for each line of [stream] as it arrives. */
export function onLines(stream: NodeJS.ReadableStream, onLine: (line: string) => void): LineReader {
  const splitter = new LineSplitter();
  let closed = false;
  stream.on('data', (chunk: unknown) => {
    for (const line of splitter.push(chunk as string | Buffer)) {
      if (!closed) onLine(line);
    }
  });
  stream.on('end', () => {
    const last = splitter.end();
    if (last !== undefined && !closed) onLine(last);
  });
  return {
    close: () => {
      closed = true;
    },
  };
}

/** The lines of [stream], in order, as an async iterable (see {@link onLines}). */
export async function* readLines(stream: NodeJS.ReadableStream): AsyncGenerator<string> {
  const splitter = new LineSplitter();
  for await (const chunk of stream as AsyncIterable<string | Buffer>) {
    yield* splitter.push(chunk);
  }
  const last = splitter.end();
  if (last !== undefined) yield last;
}
