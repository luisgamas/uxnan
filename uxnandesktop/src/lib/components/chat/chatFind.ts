// Find in a chat: what the person can read in the timeline — their messages
// and the agent's prose — searched as rendered, so the count is exactly what
// gets marked. While the bar is open the timeline renders every loaded turn
// (the window would otherwise hold the newest few), and the regions marked
// `data-chat-find` are walked: the message bubbles and the answer text, not
// the timeline's own chrome ("Worked for 1m", timestamps, file cards).
//
// Matches are marked with the CSS Custom Highlight API: ranges over the text
// that is already there, so finding never re-renders or rewrites a message.
// A webview without it still counts and scrolls to each match.
//
// FOR-DEV: history the bridge has not sent yet is not searched — needs a
// thread filter on the bridge's `thread/search` returning older turn ids, so
// the bar can page them in (uxnandesktop/FOR-DEV.md → *Find, jump to bottom
// and send-to-chat*).

/** The options the chat's find bar offers. */
export interface ChatFindOptions {
  caseSensitive: boolean;
  wholeWord: boolean;
  regexp: boolean;
}

/** The regions of a timeline that are searched. */
export const FIND_REGION = "[data-chat-find]";

/** How many matches are kept; past it the count reads "1000+". */
export const MAX_CHAT_MATCHES = 1000;

/** The highlight names `app.css` styles (`::highlight(...)`). */
const MATCH = "chat-find";
const ACTIVE = "chat-find-active";

/** A global regular expression for [query], or `null` when there is nothing
 *  to look for (empty, or an expression that is not finished yet). */
export function findPattern(query: string, options: ChatFindOptions): RegExp | null {
  if (!query) return null;
  let source = options.regexp ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (options.wholeWord) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
  try {
    return new RegExp(source, `gu${options.caseSensitive ? "" : "i"}`);
  } catch {
    return null;
  }
}

/**
 * Every match of [pattern] in the regions under [root], in document order,
 * as ranges over its text nodes. A match may span nodes (a bold word inside a
 * sentence); it never spans two regions. At most [limit].
 */
export function findInElement(root: ParentNode, pattern: RegExp, limit = MAX_CHAT_MATCHES): Range[] {
  const ranges: Range[] = [];
  const regions = root.querySelectorAll(FIND_REGION);
  for (const region of regions) {
    // A region inside another is searched with the outer one.
    if (region.parentElement?.closest(FIND_REGION)) continue;
    const nodes: Text[] = [];
    const starts: number[] = [];
    let text = "";
    const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const t = node as Text;
      if (!t.data) continue;
      nodes.push(t);
      starts.push(text.length);
      text += t.data;
    }
    if (!text) continue;
    pattern.lastIndex = 0;
    for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
      // An expression that can match nothing ("a*") steps over the empty ones.
      if (m[0].length === 0) {
        pattern.lastIndex += 1;
        continue;
      }
      const range = document.createRange();
      const [startNode, startOffset] = locate(nodes, starts, m.index);
      const [endNode, endOffset] = locate(nodes, starts, m.index + m[0].length, true);
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      ranges.push(range);
      if (ranges.length >= limit) return ranges;
    }
  }
  return ranges;
}

/** The first of [ranges] (in document order) that ends below [top] — where a
 *  new search starts, so it begins with what the reader is looking at, not at
 *  the top of the conversation. Found by bisection: a few layout reads, never
 *  one per match. The last one when every match is above. */
export function firstBelow(ranges: Range[], top: number): number {
  let lo = 0;
  let hi = ranges.length - 1;
  if (hi < 0) return -1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ranges[mid]!.getBoundingClientRect().bottom >= top) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The text node and offset of [index] in the joined text. An end position at
 *  a node boundary stays in the earlier node. */
function locate(nodes: Text[], starts: number[], index: number, end = false): [Text, number] {
  let lo = 0;
  let hi = nodes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const start = starts[mid]!;
    if (start < index || (!end && start === index)) lo = mid;
    else hi = mid - 1;
  }
  return [nodes[lo]!, index - starts[lo]!];
}

/** Which view's matches are marked: highlight names are document-wide, so the
 *  find bar used last owns them. */
let owner: object | null = null;

function highlightsSupported(): boolean {
  return typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";
}

/** Mark [ranges] for [view], the one at [active] as the current match. */
export function markMatches(view: object, ranges: Range[], active: number): void {
  if (!highlightsSupported()) return;
  owner = view;
  CSS.highlights.set(MATCH, new Highlight(...ranges.filter((_, i) => i !== active)));
  const current = ranges[active];
  if (current) CSS.highlights.set(ACTIVE, new Highlight(current));
  else CSS.highlights.delete(ACTIVE);
}

/** Take [view]'s marks away (if they are still its). */
export function clearMatches(view: object): void {
  if (!highlightsSupported() || owner !== view) return;
  owner = null;
  CSS.highlights.delete(MATCH);
  CSS.highlights.delete(ACTIVE);
}
