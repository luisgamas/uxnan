/**
 * Settings → Bridge & mobile → Shared links: the bridge's links with their
 * time left, Copy and Revoke, and the switch that lets agents publish.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

import { dialogFocusSettled, mountWithProviders, until } from "../../test/render";
import { bridge } from "$lib/bridge/client.svelte";
import { shares } from "$lib/bridge/shares.svelte";
import { chat } from "$lib/bridge/chat.svelte";
import type { ShareRecord } from "$shared/models/share";
import ShareSettings from "./ShareSettings.svelte";

vi.mock("$lib/toast", () => ({
  toast: { success: () => undefined, error: () => undefined },
  toastError: () => undefined,
  errorMessage: (e: unknown) => String(e),
}));

const RECORD: ShareRecord = {
  shareId: "a".repeat(32),
  title: "Quarterly plan",
  source: { kind: "view", viewId: "b".repeat(32) },
  kind: "view",
  url: `https://uxnan-relay.me.workers.dev/s/${"a".repeat(32)}#${"k".repeat(43)}`,
  createdAgoMs: 0,
  updatedAgoMs: 0,
  expiresInMs: 3 * 86_400_000,
  revision: 1,
  bytes: 100,
  publishedBy: "agent",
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

beforeEach(() => {
  document.body.style.pointerEvents = "";
  bridge.applyStatus({ state: "connected", bridgeVersion: "0.0.60", instanceId: "i", managed: true });
  shares.supported = true;
  shares.shares = [];
  shares.availability = "ready";
  shares.agentSharing = false;
});

describe("ShareSettings", () => {
  it("lists each link with its kind, time left and who published it", () => {
    shares.shares = [RECORD];
    const { screen } = mountWithProviders(ShareSettings);
    expect(screen.getByText("Shared links")).toBeTruthy();
    expect(screen.getByText("Quarterly plan")).toBeTruthy();
    expect(screen.getByText("Agent view · Expires in 3 days · published by an agent")).toBeTruthy();
  });

  it("says how to get started when there is no link and no relay", () => {
    shares.availability = "no-relay";
    const { screen } = mountWithProviders(ShareSettings);
    expect(screen.getByText(/No shared links/)).toBeTruthy();
    expect(screen.getByText(/Set it up under Remote access first/)).toBeTruthy();
  });

  it("shows the shared default lifetime of a new link and asks the bridge to change it", async () => {
    chat.settings = null;
    const { screen, backend, user } = mountWithProviders(ShareSettings, {
      commands: bridgeCall({ "settings/set": (params) => ({ shareLifetimeDays: params.shareLifetimeDays }) }),
    });
    const group = screen.getByRole("group", { name: "New links work for" });
    expect(group.querySelector('[data-state="on"]')?.textContent).toContain("30 d");
    await user.click(screen.getByRole("radio", { name: "Until revoked" }));
    await until(() => backend.called("bridge_call"));
    expect(backend.lastCallTo("bridge_call")?.args).toEqual({
      method: "settings/set",
      params: { shareLifetimeDays: null },
    });
    chat.settings = null;
  });

  it("asks the bridge to let agents publish", async () => {
    const { screen, backend, user } = mountWithProviders(ShareSettings, {
      commands: bridgeCall({ "settings/set": () => ({}) }),
    });
    await user.click(screen.getByRole("switch", { name: "Let agents publish links" }));
    await until(() => backend.called("bridge_call"));
    expect(backend.lastCallTo("bridge_call")?.args).toEqual({
      method: "settings/set",
      params: { agentSharing: true },
    });
  });

  it("revokes a link after confirming", async () => {
    shares.shares = [RECORD];
    const { screen, backend, user } = mountWithProviders(ShareSettings, {
      commands: bridgeCall({ "share/revoke": () => ({ shareId: RECORD.shareId, deleted: true }) }),
    });
    await user.click(screen.getByRole("button", { name: "Revoke" }));
    await dialogFocusSettled(screen);
    const dialog = screen.getByRole("dialog");
    const confirm = [...dialog.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Revoke")!;
    await user.click(confirm);
    await until(() => backend.called("bridge_call"));
    expect(backend.lastCallTo("bridge_call")?.args).toEqual({
      method: "share/revoke",
      params: { shareId: RECORD.shareId },
    });
    await until(() => screen.queryByText("Quarterly plan") === null);
  });

  it("is hidden while no bridge runs", () => {
    bridge.applyStatus({ state: "off" });
    const { screen } = mountWithProviders(ShareSettings);
    expect(screen.queryByText("Shared links")).toBeNull();
  });
});
