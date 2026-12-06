/**
 * The Share action on a view or a file: create a link with a lifetime, copy
 * it, revoke it; a missing relay sends the person to Remote access; a view can
 * always be exported as one HTML file.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { mountWithProviders, until } from "../../test/render";
import { bridge } from "$lib/bridge/client.svelte";
import { shares } from "$lib/bridge/shares.svelte";
import type { ShareRecord } from "$shared/models/share";
import SharePopover from "./SharePopover.svelte";

vi.mock("$lib/toast", () => ({
  toast: { success: () => undefined, error: () => undefined },
  toastError: () => undefined,
  errorMessage: (e: unknown) => String(e),
}));
vi.mock("$lib/clipboard", () => ({ clipboardWrite: vi.fn(async () => undefined) }));

const VIEW = "b".repeat(32);
const RECORD: ShareRecord = {
  shareId: "a".repeat(32),
  title: "Plan",
  source: { kind: "view", viewId: VIEW },
  kind: "view",
  url: `https://uxnan-relay.me.workers.dev/s/${"a".repeat(32)}#${"k".repeat(43)}`,
  createdAgoMs: 0,
  updatedAgoMs: 0,
  revision: 1,
  bytes: 100,
  publishedBy: "person",
};

function bridgeCall(answers: Record<string, (params: Record<string, unknown>) => unknown>) {
  return {
    bridge_call: (args: Record<string, unknown>) => {
      const answer = answers[String(args.method)];
      if (!answer) throw new Error(`unexpected bridge call ${String(args.method)}`);
      return answer((args.params ?? {}) as Record<string, unknown>);
    },
  };
}

/** The popover renders into a portal that role queries do not reach in jsdom —
 *  the same access the other popover tests use. */
function popover(): HTMLElement | null {
  return document.querySelector('[data-slot="popover-content"]');
}
function popoverButton(match: RegExp): HTMLElement {
  const found = Array.from(popover()?.querySelectorAll("button") ?? []).find((b) =>
    match.test(b.textContent?.trim() || b.getAttribute("aria-label") || ""),
  );
  if (!found) throw new Error(`no popover button ${String(match)}`);
  return found as HTMLElement;
}
async function openPopover(screen: ReturnType<typeof mountWithProviders>["screen"], user: ReturnType<typeof mountWithProviders>["user"]) {
  await user.click(screen.getByRole("button", { name: "Share" }));
  await until(() => popover() !== null, { label: "the share popover" });
}

beforeEach(() => {
  document.body.style.pointerEvents = "";
  bridge.applyStatus({ state: "connected", bridgeVersion: "0.0.60", instanceId: "i", managed: true });
  shares.supported = true;
  shares.shares = [];
  shares.availability = "ready";
});

describe("SharePopover", () => {
  it("creates a link that lives for the chosen days and copies it", async () => {
    const { clipboardWrite } = await import("$lib/clipboard");
    const { screen, backend, user } = mountWithProviders(SharePopover, {
      props: { store: shares, source: { viewId: VIEW }, title: "Plan" },
      commands: bridgeCall({ "share/create": () => RECORD }),
    });
    await openPopover(screen, user);
    await user.click(popoverButton(/^7 d$/));
    await user.click(popoverButton(/^Create link$/));
    await until(() => backend.called("bridge_call"));
    expect(backend.lastCallTo("bridge_call")?.args).toEqual({
      method: "share/create",
      params: { source: { viewId: VIEW }, title: "Plan", expiresInMs: 7 * 86_400_000 },
    });
    await until(() => vi.mocked(clipboardWrite).mock.calls.length > 0);
    expect(vi.mocked(clipboardWrite)).toHaveBeenCalledWith(RECORD.url);
    await until(() => (popover()?.textContent ?? "").includes(RECORD.url!));
  });

  it("shows the existing link of the same view and revokes it", async () => {
    shares.shares = [RECORD];
    const { screen, backend, user } = mountWithProviders(SharePopover, {
      props: { store: shares, source: { viewId: VIEW } },
      commands: bridgeCall({ "share/revoke": () => ({ shareId: RECORD.shareId, deleted: true }) }),
    });
    await openPopover(screen, user);
    const text = popover()?.textContent ?? "";
    expect(text).toContain(RECORD.url!);
    expect(text).toContain("No expiry");
    expect(() => popoverButton(/^Republish$/)).toThrow();
    await user.click(popoverButton(/^Revoke$/));
    await until(() => backend.called("bridge_call"));
    expect(backend.lastCallTo("bridge_call")?.args).toEqual({
      method: "share/revoke",
      params: { shareId: RECORD.shareId },
    });
  });

  it("sends the person to Remote access when no relay is set up", async () => {
    shares.availability = "no-relay";
    const { screen, user } = mountWithProviders(SharePopover, {
      props: { store: shares, source: { viewId: VIEW }, exportHtml: async () => "<p>x</p>" },
    });
    await openPopover(screen, user);
    expect(popover()?.textContent).toContain("Set it up under Remote access first");
    expect(popoverButton(/^Open Remote access$/)).toBeTruthy();
    expect(() => popoverButton(/^Create link$/)).toThrow();
    // Exporting needs no relay.
    expect(popoverButton(/^Export as HTML file$/)).toBeTruthy();
  });

  it("offers nothing for a bridge too old to share", () => {
    shares.supported = false;
    const { screen } = mountWithProviders(SharePopover, {
      props: { store: shares, source: { viewId: VIEW } },
    });
    expect(screen.queryByRole("button", { name: "Share" })).toBeNull();
  });
});
