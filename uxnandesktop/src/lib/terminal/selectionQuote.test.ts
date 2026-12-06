import { describe, expect, it } from "vitest";
import { quoteTerminalSelection } from "./selectionQuote";

describe("quoteTerminalSelection", () => {
  it("fences the selection as text, trimmed the way a terminal pads it", () => {
    expect(quoteTerminalSelection("\n\n$ npm test   \r\n  ok 3 passed  \n\n")).toBe(
      "```text\n$ npm test\n  ok 3 passed\n```",
    );
  });

  it("uses a fence longer than any backtick run inside", () => {
    expect(quoteTerminalSelection("see ```js\nx\n``` and ````")).toBe(
      "`````text\nsee ```js\nx\n``` and ````\n`````",
    );
  });

  it("gives nothing for a blank selection", () => {
    expect(quoteTerminalSelection("  \n \n")).toBe("");
  });
});
