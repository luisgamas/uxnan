import { describe, expect, it } from "vitest";
import { diffLines, isNoteLine, noteRange } from "./diff";

const DIFF = [
  "diff --git a/a.ts b/a.ts",
  "--- a/a.ts",
  "+++ b/a.ts",
  "@@ -10,3 +10,4 @@",
  " keep",
  "-old",
  "+new one",
  "+new two",
  " tail",
  "@@ -40,2 +41,1 @@",
  "-gone",
  " end",
].join("\n");

describe("diffLines", () => {
  it("numbers each line on its sides and marks headers", () => {
    const lines = diffLines(DIFF);
    expect(lines.slice(0, 4).map((l) => l.kind)).toEqual(["meta", "meta", "meta", "hunk"]);
    expect(lines[4]).toEqual({ kind: "context", hunk: 0, old: 10, new: 10, text: "keep" });
    expect(lines[5]).toEqual({ kind: "del", hunk: 0, old: 11, text: "old" });
    expect(lines[6]).toEqual({ kind: "add", hunk: 0, new: 11, text: "new one" });
    expect(lines[8]).toEqual({ kind: "context", hunk: 0, old: 12, new: 13, text: "tail" });
    expect(lines[10]).toEqual({ kind: "del", hunk: 1, old: 40, text: "gone" });
    expect(isNoteLine(lines[3])).toBe(false);
    expect(isNoteLine(lines[4])).toBe(true);
  });
});

describe("noteRange", () => {
  const lines = diffLines(DIFF);
  it("anchors a selection on the new side, quoting that side", () => {
    expect(noteRange(lines, 8, 5)).toEqual({
      side: "new",
      startLine: 11,
      endLine: 13,
      quote: "new one\nnew two\ntail",
    });
  });
  it("anchors removed lines alone on the old side", () => {
    expect(noteRange(lines, 10, 10)).toEqual({ side: "old", startLine: 40, endLine: 40, quote: "gone" });
  });
  it("refuses a selection across hunks, or with no code", () => {
    expect(noteRange(lines, 6, 11)).toBeNull();
    expect(noteRange(lines, 0, 3)).toBeNull();
  });
});
