import { TreeFragment, type Parser, type Tree } from "@lezer/common";
import { classHighlighter, highlightCode as emitHighlightedCode } from "@lezer/highlight";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { markdown } from "@codemirror/lang-markdown";
import { rust } from "@codemirror/lang-rust";
import { python } from "@codemirror/lang-python";
import { yaml } from "@codemirror/lang-yaml";
import { xml } from "@codemirror/lang-xml";
import { cpp } from "@codemirror/lang-cpp";
import { java } from "@codemirror/lang-java";
import { php } from "@codemirror/lang-php";
import { sql } from "@codemirror/lang-sql";
import { go } from "@codemirror/lang-go";

export interface HighlightRun {
  text: string;
  classes: string;
}

// Fenced code in chat replies and Markdown previews is highlighted with the
// editor's Lezer parsers. Three things keep that off the hot path:
//
//  - each language's parser is built once (`parserFor`), not per block;
//  - a settled block is highlighted once: an LRU bounded by characters keeps
//    its runs, so a turn scrolled back into view, a tab shown again or the
//    same snippet in two places costs a lookup (`highlightMarkdownCode`);
//  - a block still being written by a streaming reply grows at its end, so it
//    is re-parsed incrementally from the previous tree and only the lines from
//    the last complete one onward are re-emitted (`highlightLiveCode`). Its
//    intermediate states never enter the settled cache; once the reply
//    settles the block is highlighted from scratch, exactly once.
//
// Past `MAX_HIGHLIGHT_CHARS` a block is shown plain: colouring a quarter of a
// megabyte of code is never worth a stalled frame.

/** The largest block that is highlighted; anything longer stays plain text. */
export const MAX_HIGHLIGHT_CHARS = 250_000;

/** The settled cache's bounds: entries, and characters of code held. */
const SETTLED_MAX_ENTRIES = 600;
const SETTLED_MAX_CHARS = 4_000_000;

/** How many blocks may be growing at once (one per streaming reply, in practice). */
const LIVE_MAX_ENTRIES = 8;

const parsers = new Map<string, Parser | null>();

function parserFor(lang: string): Parser | null {
  const key = lang.trim().toLowerCase();
  let parser = parsers.get(key);
  if (parser === undefined) {
    parser = buildParser(key);
    parsers.set(key, parser);
  }
  return parser;
}

function buildParser(lang: string): Parser | null {
  switch (lang) {
    case "js":
    case "javascript":
    case "mjs":
    case "cjs":
      return javascript().language.parser;
    case "jsx":
      return javascript({ jsx: true }).language.parser;
    case "ts":
    case "typescript":
      return javascript({ typescript: true }).language.parser;
    case "tsx":
      return javascript({ typescript: true, jsx: true }).language.parser;
    case "json":
    case "jsonc":
      return json().language.parser;
    case "css":
    case "scss":
    case "less":
      return css().language.parser;
    case "html":
    case "htm":
    case "svelte":
    case "vue":
      return html().language.parser;
    case "md":
    case "markdown":
      return markdown().language.parser;
    case "rs":
    case "rust":
      return rust().language.parser;
    case "py":
    case "python":
      return python().language.parser;
    case "yaml":
    case "yml":
      return yaml().language.parser;
    case "xml":
    case "svg":
      return xml().language.parser;
    case "c":
    case "h":
    case "cpp":
    case "c++":
    case "cc":
    case "cxx":
    case "hpp":
      return cpp().language.parser;
    case "java":
      return java().language.parser;
    case "php":
      return php().language.parser;
    case "sql":
      return sql().language.parser;
    case "go":
    case "golang":
      return go().language.parser;
    default:
      return null;
  }
}

/** Where emission stood right after the last line break: how many runs there
 *  were, the text of the last one then (a later run of the same classes grows
 *  it in place), and the offset of the next line. */
interface LineMark {
  runs: number;
  lastText: string;
  offset: number;
}

/** Emit runs for `source[from, source.length)` after `seed`, merging adjacent
 *  runs of the same classes. Returns the runs and the mark of the last line. */
function emit(
  source: string,
  tree: Tree,
  from: number,
  seed: HighlightRun[],
  seedMark: LineMark,
): { runs: HighlightRun[]; mark: LineMark } {
  const runs = seed;
  let mark = seedMark;
  const push = (text: string, classes: string) => {
    if (!text) return;
    const previous = runs.at(-1);
    if (previous?.classes === classes) previous.text += text;
    else runs.push({ text, classes });
  };
  let offset = from;
  emitHighlightedCode(
    source,
    tree,
    classHighlighter,
    (text, classes) => {
      push(text, classes);
      offset += text.length;
    },
    () => {
      push("\n", "");
      offset += 1;
      mark = { runs: runs.length, lastText: runs[runs.length - 1]!.text, offset };
    },
    from,
    source.length,
  );
  return { runs, mark };
}

const START: LineMark = { runs: 0, lastText: "", offset: 0 };

function plain(source: string): HighlightRun[] {
  return source ? [{ text: source, classes: "" }] : [];
}

const settled = new Map<string, HighlightRun[]>();
let settledChars = 0;

/** Produce safe text/class runs for a fenced block. Unknown languages remain
 * verbatim plain text; supported languages reuse the editor's installed Lezer
 * parsers and stable tok-* class vocabulary. The result is cached (see the top
 * of this file) and must be treated as read-only. */
export function highlightMarkdownCode(source: string, lang: string | null): HighlightRun[] {
  const parser = lang ? parserFor(lang) : null;
  if (!parser || !source || source.length > MAX_HIGHLIGHT_CHARS) return plain(source);
  const key = `${lang!.trim().toLowerCase()}\u0000${source}`;
  const hit = settled.get(key);
  if (hit) {
    // Most recently used goes last; the oldest is evicted first.
    settled.delete(key);
    settled.set(key, hit);
    return hit;
  }
  const { runs } = emit(source, parser.parse(source), 0, [], START);
  settled.set(key, runs);
  settledChars += key.length;
  for (const oldest of settled.keys()) {
    if (settled.size <= SETTLED_MAX_ENTRIES && settledChars <= SETTLED_MAX_CHARS) break;
    settled.delete(oldest);
    settledChars -= oldest.length;
  }
  return runs;
}

/** A block being written, as far as it was highlighted. */
interface LiveBlock {
  lang: string;
  source: string;
  tree: Tree;
  runs: HighlightRun[];
  mark: LineMark;
}

const live: LiveBlock[] = [];

/**
 * Highlight a block that a streaming reply is still writing. When `source`
 * extends a block highlighted a moment ago, the parse reuses that tree for
 * everything before the new text and only the lines from the previous last
 * line onward are emitted again — so each update costs the new text, not the
 * whole block. Anything else is highlighted whole. The runs equal
 * {@link highlightMarkdownCode}'s for the same source, up to how the parser's
 * error recovery read a construct that was still open earlier.
 */
export function highlightLiveCode(source: string, lang: string | null): HighlightRun[] {
  const parser = lang ? parserFor(lang) : null;
  if (!parser || !source || source.length > MAX_HIGHLIGHT_CHARS) return plain(source);
  const key = lang!.trim().toLowerCase();
  let best = -1;
  for (let i = 0; i < live.length; i += 1) {
    const entry = live[i]!;
    if (entry.lang !== key || !source.startsWith(entry.source)) continue;
    if (best < 0 || entry.source.length > live[best]!.source.length) best = i;
  }
  let next: LiveBlock;
  if (best >= 0) {
    const previous = live[best]!;
    live.splice(best, 1);
    if (previous.source.length === source.length) {
      next = previous;
    } else {
      const fragments = TreeFragment.applyChanges(TreeFragment.addTree(previous.tree), [
        { fromA: previous.source.length, toA: previous.source.length, fromB: previous.source.length, toB: source.length },
      ]);
      const tree = parser.parse(source, fragments);
      const { mark } = previous;
      const seed = previous.runs.slice(0, mark.runs);
      if (mark.runs > 0) seed[mark.runs - 1] = { classes: seed[mark.runs - 1]!.classes, text: mark.lastText };
      const emitted = emit(source, tree, mark.offset, seed, mark);
      next = { lang: key, source, tree, runs: emitted.runs, mark: emitted.mark };
    }
  } else {
    const tree = parser.parse(source);
    const emitted = emit(source, tree, 0, [], START);
    next = { lang: key, source, tree, runs: emitted.runs, mark: emitted.mark };
  }
  live.push(next);
  if (live.length > LIVE_MAX_ENTRIES) live.shift();
  // Read-only, like the settled runs: the next update seeds from a copy of the
  // last line's run and never touches the ones before it.
  return next.runs;
}
