/**
 * Telling the reader's own scrolling from everything else that moves a chat:
 * what decides whether a chat keeps to its end (`followsEnd`).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { watchReader, type Reader } from "./chatScroll";

describe("watchReader", () => {
  let el: HTMLElement;
  let reader: Reader;
  const onrest = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    onrest.mockClear();
    el = document.createElement("div");
    document.body.append(el);
    reader = watchReader(el, onrest);
  });

  afterEach(() => {
    reader.stop();
    el.remove();
    vi.useRealTimers();
  });

  const pointer = (type: string, init: MouseEventInit = {}) => new MouseEvent(type, { bubbles: true, ...init });

  it("counts the wheel moving up, until a moment after the last turn of it", () => {
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: -4 }));
    vi.advanceTimersByTime(200);
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: -4 }));
    vi.advanceTimersByTime(200);
    expect(reader.active).toBe(true);
    expect(onrest).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(reader.active).toBe(false);
    expect(onrest).toHaveBeenCalledTimes(1);
  });

  it("does not count the wheel moving down: that never leaves the end", () => {
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: 40 }));
    expect(reader.active).toBe(false);
  });

  it("counts a key and a finger", () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "PageUp" }));
    expect(reader.active).toBe(true);
    vi.advanceTimersByTime(400);
    el.dispatchEvent(new Event("touchmove"));
    expect(reader.active).toBe(true);
  });

  it("counts the pointer for as long as it is held, wherever it is let go", () => {
    el.dispatchEvent(pointer("pointerdown", { button: 0 }));
    vi.advanceTimersByTime(10_000);
    expect(reader.active).toBe(true);
    window.dispatchEvent(pointer("pointerup"));
    expect(reader.active).toBe(false);
    expect(onrest).toHaveBeenCalledTimes(1);
  });

  it("notices a release the engine kept to itself", () => {
    el.dispatchEvent(pointer("pointerdown", { button: 0 }));
    window.dispatchEvent(pointer("pointermove", { buttons: 1 }));
    expect(reader.active).toBe(true);
    window.dispatchEvent(pointer("pointermove", { buttons: 0 }));
    expect(reader.active).toBe(false);
  });

  it("gives a middle click time to become a scroll, and never holds on to it", () => {
    el.dispatchEvent(pointer("pointerdown", { button: 1 }));
    window.dispatchEvent(pointer("pointerup"));
    vi.advanceTimersByTime(1000);
    expect(reader.active).toBe(true);
    vi.advanceTimersByTime(2500);
    expect(reader.active).toBe(false);
  });

  it("says nothing once stopped", () => {
    el.dispatchEvent(new WheelEvent("wheel", { deltaY: -4 }));
    reader.stop();
    vi.advanceTimersByTime(1000);
    expect(onrest).not.toHaveBeenCalled();
  });
});
