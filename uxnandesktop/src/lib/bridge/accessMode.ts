// The access mode an agent runs in — the same rule the bridge applies before a
// turn (`resolveAccessMode` in shared/), kept here because the desktop takes
// only types from shared/. Used for a conversation (its stored mode, or the
// shared setting) and for a terminal launch (the shared setting, over the
// modes a CLI has a launch flag for).
import type { AccessMode } from "$shared/models/thread";

/** `DEFAULT_ACCESS_MODE`: what `BridgeSettings.accessMode` is until a person
 *  picks another, and what a desktop with no bridge known follows. */
export const DEFAULT_ACCESS_MODE: AccessMode = "approveForMe";

/** Every mode, in the order the apps list them (`ACCESS_MODES`). */
export const ACCESS_MODES: readonly AccessMode[] = ["requestApproval", "approveForMe", "fullAccess", "plan"];

/** The modes that let an agent act, from the one that asks most to the one that asks least. */
const LADDER: readonly AccessMode[] = ["requestApproval", "approveForMe", "fullAccess"];

/**
 * The mode an agent offering `offered` runs in when `wanted` is asked for:
 * `wanted` when offered; else the most permissive offered mode that asks more
 * (never more access than chosen); else its most cautious acting mode; `plan`
 * only when asked for or when it is all the agent has. Undefined when the
 * agent offers no mode.
 */
export function resolveAccessMode(
  offered: readonly AccessMode[] | undefined,
  wanted: AccessMode,
): AccessMode | undefined {
  if (offered === undefined || offered.length === 0) return undefined;
  if (offered.includes(wanted)) return wanted;
  const acting = LADDER.filter((mode) => offered.includes(mode));
  if (acting.length === 0) return offered[0];
  const rank = LADDER.indexOf(wanted);
  if (rank < 0) return acting[0];
  const cautious = acting.filter((mode) => LADDER.indexOf(mode) < rank);
  return cautious.length > 0 ? cautious[cautious.length - 1] : acting[0];
}

/** Whether `a` lets an agent do more on its own than `b` (`plan` least of all). */
export function moreAccessThan(a: AccessMode, b: AccessMode): boolean {
  return LADDER.indexOf(a) > LADDER.indexOf(b);
}
