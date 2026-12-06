import { describe, expect, it } from "vitest";
import { findInElement, findPattern, firstBelow } from "./chatFind";

const plain = { caseSensitive: false, wholeWord: false, regexp: false };

function timeline(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
}

describe("find in chat", () => {
  it("builds the expression the options ask for", () => {
    expect(findPattern("", plain)).toBeNull();
    expect(findPattern("a.b", plain)!.test("axb")).toBe(false);
    expect(findPattern("a.b", { ...plain, regexp: true })!.test("axb")).toBe(true);
    expect(findPattern("(unclosed", { ...plain, regexp: true })).toBeNull();
    expect("Test test".match(findPattern("test", plain)!)).toHaveLength(2);
    expect("Test test".match(findPattern("test", { ...plain, caseSensitive: true })!)).toHaveLength(1);
    expect("cat category".match(findPattern("cat", { ...plain, wholeWord: true })!)).toHaveLength(1);
  });

  it("finds only in the searched regions, across inline markup, in order", () => {
    const root = timeline(`
      <div data-chat-find>Fix the build</div>
      <p>Worked for 1m — build</p>
      <div data-chat-find><p>The <strong>bui</strong>ld passes; build again.</p></div>
    `);
    const ranges = findInElement(root, findPattern("build", plain)!);
    expect(ranges.map((r) => r.toString())).toEqual(["build", "build", "build"]);
    // The second match spans the bold run and the text after it.
    expect(ranges[1]!.startContainer).not.toBe(ranges[1]!.endContainer);
  });

  it("stops at the limit and steps over empty matches", () => {
    const root = timeline(`<div data-chat-find>aaa bbb aaa</div>`);
    expect(findInElement(root, findPattern("a*", { ...plain, regexp: true })!)).toHaveLength(2);
    expect(findInElement(root, findPattern("a", plain)!, 4)).toHaveLength(4);
  });
});

describe("where a search starts", () => {
  it("is the first match that ends below the top of the view", () => {
    const at = (bottom: number) => ({ getBoundingClientRect: () => ({ bottom }) }) as unknown as Range;
    const ranges = [at(10), at(50), at(120), at(400)];
    expect(firstBelow(ranges, 0)).toBe(0);
    expect(firstBelow(ranges, 100)).toBe(2);
    expect(firstBelow(ranges, 1000)).toBe(3);
    expect(firstBelow([], 0)).toBe(-1);
  });
});

describe("marking matches", () => {
  it("marks every match and the current one apart, and clears only its own", async () => {
    const { clearMatches, markMatches } = await import("./chatFind");
    const registry = new Map<string, { ranges: Range[] }>();
    const g = globalThis as unknown as Record<string, unknown>;
    const hadHighlight = "Highlight" in g;
    g.Highlight = class {
      ranges: Range[];
      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    };
    Object.defineProperty(CSS, "highlights", { value: registry, configurable: true });
    try {
      const root = timeline(`<div data-chat-find>one two one</div>`);
      const ranges = findInElement(root, findPattern("one", plain)!);
      const view = {};
      markMatches(view, ranges, 1);
      expect(registry.get("chat-find")?.ranges).toEqual([ranges[0]]);
      expect(registry.get("chat-find-active")?.ranges).toEqual([ranges[1]]);
      clearMatches({});
      expect(registry.size).toBe(2);
      clearMatches(view);
      expect(registry.size).toBe(0);
    } finally {
      delete (CSS as unknown as Record<string, unknown>).highlights;
      if (!hadHighlight) delete g.Highlight;
    }
  });
});
