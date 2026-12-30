import { describe, expect, it } from "vitest";

import { followsEnd, settleScroll } from "./chatScroll";

const shown = { clientHeight: 600, scrollHeight: 3000 };
const hidden = { clientHeight: 0, scrollHeight: 0 };

describe("settleScroll", () => {
  it("opens a following chat at its end once it is shown", () => {
    // Loaded while hidden: nothing to do, and nothing to remember.
    expect(settleScroll(hidden, { following: true, pending: null, lastTop: 0 }, true)).toEqual({
      top: null,
      pending: null,
    });
    // Shown: to the end.
    expect(settleScroll(shown, { following: true, pending: null, lastTop: 0 }, true)).toEqual({
      top: 3000,
      pending: null,
    });
  });

  it("keeps a reader who scrolled up where they are as content grows", () => {
    expect(settleScroll(shown, { following: false, pending: null, lastTop: 900 }, true)).toEqual({
      top: null,
      pending: null,
    });
  });

  it("keeps the reader's place while hidden and puts it back when shown", () => {
    const whileHidden = settleScroll(
      hidden,
      { following: false, pending: null, lastTop: 900 },
      true,
    );
    expect(whileHidden).toEqual({ top: null, pending: 900 });
    expect(
      settleScroll(shown, { following: false, pending: whileHidden.pending, lastTop: 900 }, true),
    ).toEqual({
      top: 900,
      pending: null,
    });
  });

  it("waits for the turns before putting a saved place back", () => {
    expect(settleScroll(shown, { following: false, pending: 1200, lastTop: 0 }, false)).toEqual({
      top: null,
      pending: 1200,
    });
    expect(settleScroll(shown, { following: false, pending: 1200, lastTop: 0 }, true)).toEqual({
      top: 1200,
      pending: null,
    });
  });

  it("does not trade a saved place for the last one while still hidden", () => {
    expect(settleScroll(hidden, { following: false, pending: 1200, lastTop: 0 }, false)).toEqual({
      top: null,
      pending: 1200,
    });
  });
});

describe("followsEnd", () => {
  const at = (scrollTop: number, scrollHeight: number) => ({ clientHeight: 600, scrollHeight, scrollTop });
  const following = { following: true, top: 6080, height: 6680 };
  const away = { following: false, top: 4000, height: 6680 };

  it("keeps following when the engine rounds the offset it was given", () => {
    // Measured in WebKit: put at 2577 of a page still at its estimated height,
    // and the event for it says 2576 once the page is 748 px taller.
    const from = { following: true, top: 2577, height: 3189 };
    expect(followsEnd({ clientHeight: 612, scrollHeight: 3936, scrollTop: 2576 }, from, false)).toBe(true);
  });

  it("keeps following whatever moves the view while the reader does not", () => {
    // A finished turn folds its work and the next one arrives in the same frame.
    expect(followsEnd(at(3000, 4000), following, false)).toBe(true);
    expect(followsEnd(at(5000, 7000), following, false)).toBe(true);
  });

  it("stops following once the reader moves up, also while a reply grows", () => {
    expect(followsEnd(at(5900, 6680), following, true)).toBe(false);
    expect(followsEnd(at(5900, 7000), following, true)).toBe(false);
  });

  it("does not stop for a reader who only rests a hand on it as a reply grows", () => {
    expect(followsEnd(at(6080, 7000), following, true)).toBe(true);
  });

  it("follows again when the reader comes back to the end, and not before", () => {
    expect(followsEnd(at(5000, 6680), away, true)).toBe(false);
    expect(followsEnd(at(6040, 6680), away, true)).toBe(true);
  });

  it("does not follow again on the way up from the end (a jump along the rail)", () => {
    expect(followsEnd(at(6060, 6680), { following: false, top: 6080, height: 6680 }, false)).toBe(false);
  });

  it("follows again when the content shrinks until the reader is at its end", () => {
    expect(followsEnd(at(2400, 3000), away, false)).toBe(true);
  });
});
