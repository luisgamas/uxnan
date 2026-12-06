import { describe, expect, it } from "vitest";
import { findDecorations, hex6, mixHex } from "./findDecorations";

describe("terminal find decorations", () => {
  it("reads only the colours xterm decorations accept", () => {
    expect(hex6("#ABC")).toBe("#aabbcc");
    expect(hex6(" #1e1E1e ")).toBe("#1e1e1e");
    expect(hex6("rgb(1, 2, 3)")).toBeNull();
    expect(hex6(undefined)).toBeNull();
  });

  it("mixes two colours", () => {
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mixHex("#102030", "#102030", 0.35)).toBe("#102030");
  });

  it("marks the match in view with the theme's yellow and fades it for the rest", () => {
    const d = findDecorations({ yellow: "#ffcc00", background: "#000000" });
    expect(d.activeMatchBackground).toBe("#ffcc00");
    expect(d.matchBackground).toBe(mixHex("#000000", "#ffcc00", 0.35));
    expect(findDecorations({ yellow: "var(--x)" }).activeMatchBackground).toBe("#d7a018");
  });
});
