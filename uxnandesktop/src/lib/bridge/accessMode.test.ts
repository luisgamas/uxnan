import { describe, expect, it } from "vitest";
import type { AccessMode } from "$shared/models/thread";
import { ACCESS_MODES, DEFAULT_ACCESS_MODE, moreAccessThan, resolveAccessMode } from "./accessMode";

// The same cases as shared/test/access-mode.test.ts: the desktop shows the
// mode the bridge will run.
const EVERY: AccessMode[] = ["requestApproval", "approveForMe", "fullAccess", "plan"];

describe("resolveAccessMode", () => {
  it("mirrors the shared list and default", () => {
    expect(ACCESS_MODES).toEqual(EVERY);
    expect(DEFAULT_ACCESS_MODE).toBe("approveForMe");
  });

  it("keeps a mode the agent offers", () => {
    for (const mode of EVERY) expect(resolveAccessMode(EVERY, mode)).toBe(mode);
  });

  it("falls to the most permissive offered mode that asks more", () => {
    expect(resolveAccessMode(["requestApproval", "approveForMe", "plan"], "fullAccess")).toBe("approveForMe");
    expect(resolveAccessMode(["requestApproval", "fullAccess"], "approveForMe")).toBe("requestApproval");
  });

  it("runs an agent that cannot ask in its most cautious acting mode, never plan by falling back", () => {
    expect(resolveAccessMode(["fullAccess", "plan"], "requestApproval")).toBe("fullAccess");
    expect(resolveAccessMode(["requestApproval", "fullAccess"], "plan")).toBe("requestApproval");
    expect(resolveAccessMode(["plan"], "fullAccess")).toBe("plan");
  });

  it("has no mode for an agent that offers none", () => {
    expect(resolveAccessMode(undefined, "fullAccess")).toBeUndefined();
    expect(resolveAccessMode([], "plan")).toBeUndefined();
  });

  it("orders the modes by how much they let an agent do alone", () => {
    expect(moreAccessThan("fullAccess", "approveForMe")).toBe(true);
    expect(moreAccessThan("approveForMe", "requestApproval")).toBe(true);
    expect(moreAccessThan("requestApproval", "plan")).toBe(true);
    expect(moreAccessThan("plan", "requestApproval")).toBe(false);
  });
});
