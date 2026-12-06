// Unified-diff parsing helpers — power hunk-level staging and the side-by-side
// view. Pure functions (no Svelte/DOM), so they're easy to reason about.

/** Image extensions the diff viewer renders visually (before/after) instead of
 *  as a text diff. Kept in sync with the backend `git::image_mime`. */
const IMAGE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "bmp",
  "ico",
  "svg",
  "avif",
  "tif",
  "tiff",
]);

/** Whether `path` is an image the viewer should diff visually (by extension). */
export function isImagePath(path: string): boolean {
  const dot = path.lastIndexOf(".");
  if (dot < 0) return false;
  return IMAGE_EXTENSIONS.has(path.slice(dot + 1).toLowerCase());
}

/** One `@@ … @@` hunk within a file's diff. */
export interface Hunk {
  /** Position in the file's hunk list (0-based). */
  index: number;
  /** The `@@ -a,b +c,d @@` header line. */
  header: string;
  /** Every line of the hunk, header included. */
  lines: string[];
  /** 0-based line offset of the header within the full diff text. */
  startLine: number;
}

/** A file's diff split into its header and hunks. */
export interface ParsedDiff {
  /** Lines before the first hunk (`diff --git`, `index`, `---`, `+++`, …). */
  fileHeader: string[];
  hunks: Hunk[];
}

/** Split a single file's unified diff into its header + hunks. */
export function parseDiff(diff: string): ParsedDiff {
  const lines = diff.split("\n");
  const fileHeader: string[] = [];
  const hunks: Hunk[] = [];
  let cur: Hunk | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("@@")) {
      if (cur) hunks.push(cur);
      cur = { index: hunks.length, header: line, lines: [line], startLine: i };
    } else if (cur) {
      cur.lines.push(line);
    } else {
      fileHeader.push(line);
    }
  }
  if (cur) hunks.push(cur);
  return { fileHeader, hunks };
}

/** Build a minimal, apply-able patch for a single hunk: the file header plus
 *  that hunk, newline-terminated (what `git apply` expects on stdin). */
export function hunkPatch(parsed: ParsedDiff, hunk: Hunk): string {
  const body = [...parsed.fileHeader, ...hunk.lines].join("\n");
  return body.endsWith("\n") ? body : body + "\n";
}

/** The editor change gutter, derived from a file's `git diff HEAD`: which new-file
 *  lines are additions, and which removed lines sit at a given new-file line (for
 *  the "peek the deleted lines" marker — we never show the full diff inline). */
export interface GutterDiff {
  /** 1-based new-file line numbers that are added (light highlight). */
  added: Set<number>;
  /** new-file line number → the consecutive removed lines that were deleted just
   *  before it (rendered on demand when the gutter marker is clicked). */
  removed: Map<number, string[]>;
}

/** Parse a `git diff HEAD -- <file>` into [`GutterDiff`]. Lines are tracked on
 *  the **new** side so they map onto the editor document; a run of deletions is
 *  attached to the new-file line that follows it (clamped to ≥ 1). */
export function parseHeadDiff(diff: string): GutterDiff {
  const added = new Set<number>();
  const removed = new Map<number, string[]>();
  const { hunks } = parseDiff(diff);

  const stash = (line: number, lines: string[]) => {
    if (lines.length === 0) return;
    const key = Math.max(1, line);
    const prev = removed.get(key);
    if (prev) prev.push(...lines);
    else removed.set(key, [...lines]);
  };

  for (const hunk of hunks) {
    const m = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(hunk.header);
    let newLine = m ? Math.max(1, parseInt(m[1], 10)) : 1;
    let pending: string[] = [];
    for (const line of hunk.lines.slice(1)) {
      if (line.startsWith("+")) {
        stash(newLine, pending);
        pending = [];
        added.add(newLine);
        newLine++;
      } else if (line.startsWith("-")) {
        pending.push(line.slice(1));
      } else if (line === "\\ No newline at end of file") {
        // git's no-newline marker — not a real line.
      } else {
        stash(newLine, pending);
        pending = [];
        newLine++; // context line
      }
    }
    stash(newLine - 1, pending); // trailing deletions sit at the hunk's last line
  }
  return { added, removed };
}

/** One visual row of a side-by-side diff. A `del`/`add` shows on one side only
 *  (the other side is a blank filler to keep the two columns aligned). */
export interface SideRow {
  kind: "context" | "del" | "add" | "hunk";
  /** Left (old) text, or null for a filler / add-only row. */
  left: string | null;
  /** Right (new) text, or null for a filler / del-only row. */
  right: string | null;
}

/** Convert a unified diff into aligned side-by-side rows. Deletions land on the
 *  left, additions on the right, context on both; each hunk header is a marker
 *  row. Pairing is line-by-line (not a full LCS) — good enough and predictable. */
export function toSideRows(diff: string): SideRow[] {
  const parsed = parseDiff(diff);
  const rows: SideRow[] = [];
  for (const hunk of parsed.hunks) {
    rows.push({ kind: "hunk", left: hunk.header, right: hunk.header });
    for (const line of hunk.lines.slice(1)) {
      if (line.startsWith("+")) {
        rows.push({ kind: "add", left: null, right: line.slice(1) });
      } else if (line.startsWith("-")) {
        rows.push({ kind: "del", left: line.slice(1), right: null });
      } else if (line === "\\ No newline at end of file") {
        // Skip git's no-newline marker in the visual view.
      } else {
        const text = line.startsWith(" ") ? line.slice(1) : line;
        rows.push({ kind: "context", left: text, right: text });
      }
    }
  }
  return rows;
}

/** What one line of a unified diff is, for anchoring a review note on it. */
export interface DiffLine {
  kind: "meta" | "hunk" | "context" | "add" | "del";
  /** Which hunk it belongs to (-1 before the first). */
  hunk: number;
  /** Its number in the file before the change (context and removed lines). */
  old?: number;
  /** Its number in the file after the change (context and added lines). */
  new?: number;
  /** Its text, without the diff's `+`/`-`/` ` marker. */
  text: string;
}

/** Every line of a single file's unified diff, numbered on each side. */
export function diffLines(diff: string): DiffLine[] {
  const out: DiffLine[] = [];
  let hunk = -1;
  let oldNo = 0;
  let newNo = 0;
  for (const line of diff.split("\n")) {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (header) {
      hunk += 1;
      oldNo = Number(header[1]);
      newNo = Number(header[2]);
      out.push({ kind: "hunk", hunk, text: line });
    } else if (hunk < 0 || line === "\\ No newline at end of file") {
      out.push({ kind: "meta", hunk, text: line });
    } else if (line.startsWith("+")) {
      out.push({ kind: "add", hunk, new: newNo++, text: line.slice(1) });
    } else if (line.startsWith("-")) {
      out.push({ kind: "del", hunk, old: oldNo++, text: line.slice(1) });
    } else {
      out.push({ kind: "context", hunk, old: oldNo++, new: newNo++, text: line.slice(1) });
    }
  }
  return out;
}

/** Whether a review note can start on this line (a line of code, not a header). */
export function isNoteLine(line: DiffLine | undefined): boolean {
  return line !== undefined && (line.kind === "add" || line.kind === "del" || line.kind === "context");
}

/** The lines a review note covers: one side, a range on it, and the code. */
export interface NoteRange {
  side: "old" | "new";
  startLine: number;
  endLine: number;
  quote: string;
}

/**
 * The note a selection of diff lines [from]..[to] (0-based indexes into
 * [lines], either order) anchors to, or null when it cannot: it must stay
 * inside one hunk — so the same anchor can later be placed back, or posted as
 * an inline comment — and hold at least one line of code. On the file as it
 * is now (`new`) when any selected line is still there, else on the removed
 * lines (`old`); the quote is that side's lines.
 */
export function noteRange(lines: readonly DiffLine[], from: number, to: number): NoteRange | null {
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  const picked = lines.slice(start, end + 1);
  const code = picked.filter(isNoteLine);
  if (code.length === 0) return null;
  if (new Set(code.map((l) => l.hunk)).size > 1) return null;
  const onNew = code.filter((l) => l.new !== undefined);
  const side: "old" | "new" = onNew.length > 0 ? "new" : "old";
  const sideLines = side === "new" ? onNew : code;
  const numbers = sideLines.map((l) => (side === "new" ? l.new! : l.old!));
  return {
    side,
    startLine: Math.min(...numbers),
    endLine: Math.max(...numbers),
    quote: sideLines.map((l) => l.text).join("\n"),
  };
}
