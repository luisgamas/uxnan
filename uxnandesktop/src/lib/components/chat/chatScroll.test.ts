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

  it("keeps following when the turns take their real height as the chat opens", () => {
    // Measured in WebKit: put at the end of the estimated page (6 680), and the
    // event for it arrives once the page is 10 840 tall.
    expect(followsEnd(at(6080, 10840), { following: true, top: 6080, height: 6680 })).toBe(true);
  });

  it("stops following once the reader moves up, also while a reply grows", () => {
    expect(followsEnd(at(5900, 6680), { following: true, top: 6080, height: 6680 })).toBe(false);
    expect(followsEnd(at(5900, 7000), { following: true, top: 6080, height: 6680 })).toBe(false);
  });

  it("does not take the browser's own move for the reader's when content shrinks", () => {
    expect(followsEnd(at(3000, 4000), { following: true, top: 6080, height: 6680 })).toBe(true);
  });

  it("follows again when the reader comes back to the end, and not before", () => {
    expect(followsEnd(at(5000, 6680), { following: false, top: 4000, height: 6680 })).toBe(false);
    expect(followsEnd(at(6040, 6680), { following: false, top: 5000, height: 6680 })).toBe(true);
  });
});
