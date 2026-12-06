// The colours a terminal's find bar marks matches with, taken from the
// terminal's own theme so a match reads the same on a light or a dark scheme:
// the theme's yellow for the match in view, and that yellow faded into the
// background for the others. xterm's decorations take `#RRGGBB` only.

import type { ISearchOptions } from "@xterm/addon-search";

type Decorations = NonNullable<ISearchOptions["decorations"]>;

const FALLBACK_ACCENT = "#d7a018";
const FALLBACK_BACKGROUND = "#1e1e1e";

/** `#rgb` / `#rrggbb` (any case) as `#rrggbb`, or `null` for anything else. */
export function hex6(color: string | undefined): string | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color?.trim() ?? "");
  if (!m) return null;
  const v = m[1]!.toLowerCase();
  return v.length === 3 ? `#${v[0]}${v[0]}${v[1]}${v[1]}${v[2]}${v[2]}` : `#${v}`;
}

/** [a] moved [t] of the way to [b] (both `#rrggbb`). */
export function mixHex(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Decorations for a theme with [yellow] and [background]. */
export function findDecorations(theme: { yellow?: string; background?: string }): Decorations {
  const accent = hex6(theme.yellow) ?? FALLBACK_ACCENT;
  const background = hex6(theme.background) ?? FALLBACK_BACKGROUND;
  return {
    matchBackground: mixHex(background, accent, 0.35),
    matchOverviewRuler: accent,
    activeMatchBackground: accent,
    activeMatchBorder: accent,
    activeMatchColorOverviewRuler: accent,
  };
}
