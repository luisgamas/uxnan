import { describe, expect, it } from "vitest";
import { MAX_HIGHLIGHT_CHARS, highlightLiveCode, highlightMarkdownCode } from "./markdownHighlight";

const TS = Array.from(
  { length: 60 },
  (_, i) => `export function f${i}(x: number): string { /* step */ return \`v\${x + ${i}}\`; } // ${i}\n`,
).join("");

const PY = Array.from({ length: 40 }, (_, i) => `def f${i}(x):\n    return "v" + str(x + ${i})  # ${i}\n`).join("");

describe("highlightMarkdownCode", () => {
  it("marks supported language tokens while preserving all source text", () => {
    const source = 'const answer: number = 42;\nconsole.log("ok");';
    const runs = highlightMarkdownCode(source, "ts");
    expect(runs.map((run) => run.text).join("")).toBe(source);
    expect(runs.some((run) => run.classes.includes("tok-keyword"))).toBe(true);
    expect(runs.some((run) => run.classes.includes("tok-number"))).toBe(true);
  });

  it("keeps unknown languages as one plain verbatim run", () => {
    expect(highlightMarkdownCode("raw <&>", "unknown")).toEqual([
      { text: "raw <&>", classes: "" },
    ]);
  });

  it("highlights a settled block once and serves it again from the cache", () => {
    const first = highlightMarkdownCode(TS, "ts");
    expect(highlightMarkdownCode(TS, "TS ")).toBe(first);
  });

  it("leaves a block past the limit plain", () => {
    const huge = "let a = 1;\n".repeat(Math.ceil(MAX_HIGHLIGHT_CHARS / 11) + 1);
    expect(highlightMarkdownCode(huge, "ts")).toEqual([{ text: huge, classes: "" }]);
    expect(highlightLiveCode(huge, "ts")).toEqual([{ text: huge, classes: "" }]);
  });
});

describe("highlightLiveCode", () => {
  // A block a reply is writing grows a little at a time; at every step the
  // incremental result must be what a highlight from scratch gives.
  it.each([
    ["ts", TS, 17],
    ["ts", TS, 61],
    ["python", PY, 13],
  ])("matches a full highlight at every step of a growing %s block (steps of %#)", (lang, code, step) => {
    for (let n = step; n < code.length + step; n += step) {
      const source = code.slice(0, n);
      const runs = highlightLiveCode(source, lang);
      expect(runs.map((r) => r.text).join("")).toBe(source);
      expect(runs).toEqual(highlightMarkdownCode(source, lang));
    }
  });

  it("starts over for text that does not extend what it saw", () => {
    highlightLiveCode("const a = 1;\nconst b", "ts");
    const other = "let z = 'x';\n";
    expect(highlightLiveCode(other, "ts")).toEqual(highlightMarkdownCode(other, "ts"));
  });

  it("returns the same runs when nothing was added", () => {
    const source = "fn main() {\n    let x = 1;\n";
    const once = highlightLiveCode(source, "rust");
    expect(highlightLiveCode(source, "rust")).toEqual(once);
  });

  it("keeps unknown languages plain", () => {
    expect(highlightLiveCode("raw", null)).toEqual([{ text: "raw", classes: "" }]);
  });
});
