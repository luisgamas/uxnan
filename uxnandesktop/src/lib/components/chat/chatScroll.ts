// Where a conversation's timeline should sit, decided each time its size
// changes: when it is shown (a chat tab or workspace is hidden with
// `display: none`, where it has no height and ignores `scrollTop`), when its
// turns arrive, and when content grows (a streamed reply, a late image).
//
// Deciding on size rather than on "the turns changed" is what makes a chat that
// loaded while hidden still open at its end, and a place kept while hidden
// survive being hidden.

/** The scroller's box, as the browser reports it. */
export interface ScrollBox {
  clientHeight: number;
  scrollHeight: number;
}

/** What the view holds on to between two settles. */
export interface ScrollHold {
  /** Whether the reader is at the end and should stay there. */
  following: boolean;
  /** An offset still to be put back once the view can show it. */
  pending: number | null;
  /** The last offset the reader was at while the view was visible. */
  lastTop: number;
}

/** Where to scroll to (`null`: leave it) and what to hold on to next. */
export interface Settled {
  top: number | null;
  pending: number | null;
}

/**
 * Settle [box] given what the view holds: a hidden view keeps the reader's
 * place for later; a visible one puts back a pending place once there is
 * content to hold it, and otherwise keeps a following reader at the end.
 */
export function settleScroll(box: ScrollBox, hold: ScrollHold, hasContent: boolean): Settled {
  if (box.clientHeight === 0) {
    return { top: null, pending: hold.following ? null : (hold.pending ?? hold.lastTop) };
  }
  if (hold.pending !== null) {
    return hasContent ? { top: hold.pending, pending: null } : { top: null, pending: hold.pending };
  }
  return { top: hold.following ? box.scrollHeight : null, pending: null };
}

/** What a scroll event is read against: the last place the view was known at. */
export interface ScrollFrom {
  following: boolean;
  /** The offset then. */
  top: number;
  /** The content's height then. */
  height: number;
}

/** Within this much of the end, the reader is at the end. */
const END_SLACK = 80;

/**
 * Whether the reader still follows the end after a scroll event.
 *
 * Only the reader leaves the end, as on the phone: the offset also moves on its
 * own — turns taking their real height as a chat opens, a finished turn folding
 * its work away, the composer changing size, even the engine rounding the
 * offset it was just given down by a fraction of a pixel — and none of that is
 * a decision to stop following. So an upward move counts while the reader has
 * their hand on the timeline ([reading], see `watchReader`), and not otherwise.
 *
 * Someone reading further up follows again by coming back down to the end, or
 * by the content shrinking until they are at it — not by an upward jump that
 * merely starts there (the rail's).
 */
export function followsEnd(
  box: ScrollBox & { scrollTop: number },
  from: ScrollFrom,
  reading: boolean,
): boolean {
  const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < END_SLACK;
  if (from.following) return atEnd || !reading || box.scrollTop >= from.top;
  return atEnd && (box.scrollTop > from.top || box.scrollHeight < from.height);
}

/** How long after an upward wheel or a key the reader still has their hand on
 *  the timeline: the engine scrolls for it over the next frames. */
const GESTURE_MS = 300;
/** The same after a middle click: on Windows it starts a scroll that follows the
 *  pointer with no button held, whenever the reader moves it. */
const AUTOSCROLL_MS = 3000;

/** Whether the reader is moving the timeline themselves right now. */
export interface Reader {
  readonly active: boolean;
  stop(): void;
}

/**
 * Watch [el] for the reader's own scrolling: the wheel or trackpad moving up, a
 * key pressed in it, a finger on it, the pointer held on it (its scrollbar, a
 * selection dragged past the edge). [onrest] runs once they let go.
 */
export function watchReader(el: HTMLElement, onrest: () => void): Reader {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let held = false;
  const release = () => {
    if (!held) return;
    held = false;
    if (timer === undefined) onrest();
  };
  const touch = (ms = GESTURE_MS) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      if (!held) onrest();
    }, ms);
  };
  const listeners = new AbortController();
  const passive = { passive: true, signal: listeners.signal };
  el.addEventListener("wheel", (e) => e.deltaY < 0 && touch(), passive);
  el.addEventListener("keydown", () => touch(), passive);
  el.addEventListener("touchmove", () => touch(), passive);
  el.addEventListener(
    "pointerdown",
    (e) => {
      if (e.button === 1) touch(AUTOSCROLL_MS);
      else held = true;
    },
    passive,
  );
  window.addEventListener("pointerup", release, passive);
  window.addEventListener("pointercancel", release, passive);
  window.addEventListener("blur", release, passive);
  // An engine that keeps the release of a scrollbar drag to itself: the next
  // move without a button says it happened.
  window.addEventListener("pointermove", (e) => e.buttons === 0 && release(), passive);
  return {
    get active() {
      return held || timer !== undefined;
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
      held = false;
      listeners.abort();
    },
  };
}
