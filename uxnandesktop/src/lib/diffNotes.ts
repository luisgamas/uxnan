// The review-note gutter of a unified diff (plan 017, phase 0): resting on a
// line of code shows a "+" beside it; pressing it picks that line, and
// dragging down (or up) picks a range — the diff view then asks what the note
// says. Which lines may carry a note, and which range a pick anchors to, is
// `diff.ts`'s rule (`isNoteLine`, `noteRange`): one hunk, lines of code only.

import {
  Decoration,
  EditorView,
  GutterMarker,
  gutter,
  type DecorationSet,
} from "@codemirror/view";
import { StateEffect, StateField, RangeSetBuilder, type Extension } from "@codemirror/state";
import { isNoteLine, type DiffLine } from "./diff";

/** The line (1-based) the pointer rests on, or null. */
const setHover = StateEffect.define<number | null>();
/** The picked lines (1-based, either order), or null. */
export const setNotePick = StateEffect.define<{ from: number; to: number } | null>();

const hoverField = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setHover)) return effect.value;
    return value;
  },
});

const pickField = StateField.define<{ from: number; to: number } | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setNotePick)) return effect.value;
    return value;
  },
});

const pickedLines = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    if (!tr.effects.some((e) => e.is(setNotePick))) return value;
    const pick = tr.state.field(pickField);
    if (!pick) return Decoration.none;
    const builder = new RangeSetBuilder<Decoration>();
    const lo = Math.max(1, Math.min(pick.from, pick.to));
    const hi = Math.min(tr.state.doc.lines, Math.max(pick.from, pick.to));
    for (let n = lo; n <= hi; n++) {
      const line = tr.state.doc.line(n);
      builder.add(line.from, line.from, Decoration.line({ class: "cm-note-picked" }));
    }
    return builder.finish();
  },
  provide: (field) => EditorView.decorations.from(field),
});

class AddNoteMarker extends GutterMarker {
  toDOM(): Node {
    const el = document.createElement("span");
    el.className = "cm-note-add";
    el.textContent = "+";
    el.setAttribute("aria-hidden", "true");
    return el;
  }
}
const ADD = new AddNoteMarker();

/** The 1-based line under a pointer at [clientY]. */
function lineAtY(view: EditorView, clientY: number): number {
  const block = view.lineBlockAtHeight(clientY - view.documentTop);
  return view.state.doc.lineAt(block.from).number;
}

/**
 * The gutter, for a diff whose lines are [lines] (index = line number - 1).
 * [onPick] gets the picked range as 0-based indexes when the pointer is let go.
 */
export function noteGutter(
  lines: () => readonly DiffLine[],
  onPick: (from: number, to: number) => void,
): Extension {
  const hover = (view: EditorView, n: number | null) => {
    if (view.state.field(hoverField) !== n) view.dispatch({ effects: setHover.of(n) });
  };
  return [
    hoverField,
    pickField,
    pickedLines,
    gutter({
      class: "cm-note-gutter",
      lineMarker(view, block) {
        const n = view.state.doc.lineAt(block.from).number;
        return view.state.field(hoverField) === n && isNoteLine(lines()[n - 1]) ? ADD : null;
      },
      lineMarkerChange: (update) =>
        update.transactions.some((tr) => tr.effects.some((e) => e.is(setHover))),
      initialSpacer: () => ADD,
      domEventHandlers: {
        mousemove(view, block) {
          hover(view, view.state.doc.lineAt(block.from).number);
          return false;
        },
        mousedown(view, block, event) {
          const start = view.state.doc.lineAt(block.from).number;
          if (!isNoteLine(lines()[start - 1]) || !(event instanceof MouseEvent)) return false;
          event.preventDefault();
          let end = start;
          view.dispatch({ effects: setNotePick.of({ from: start, to: end }) });
          const move = (e: MouseEvent) => {
            const n = lineAtY(view, e.clientY);
            if (n === end) return;
            end = n;
            view.dispatch({ effects: setNotePick.of({ from: start, to: end }) });
          };
          const up = () => {
            window.removeEventListener("mousemove", move);
            window.removeEventListener("mouseup", up);
            onPick(start - 1, end - 1);
          };
          window.addEventListener("mousemove", move);
          window.addEventListener("mouseup", up);
          return true;
        },
      },
    }),
    EditorView.domEventHandlers({
      mousemove(event, view) {
        hover(view, lineAtY(view, event.clientY));
        return false;
      },
      mouseleave(_event, view) {
        hover(view, null);
        return false;
      },
    }),
    EditorView.theme({
      ".cm-note-gutter": { width: "18px", cursor: "pointer" },
      ".cm-note-add": {
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: "14px",
        height: "14px",
        borderRadius: "4px",
        background: "var(--primary)",
        color: "var(--primary-foreground)",
        fontSize: "11px",
        lineHeight: "1",
        fontWeight: "600",
      },
      ".cm-gutters": { backgroundColor: "transparent", border: "none" },
      ".cm-note-picked": {
        backgroundColor: "color-mix(in srgb, var(--primary) 14%, transparent) !important",
      },
    }),
  ];
}
