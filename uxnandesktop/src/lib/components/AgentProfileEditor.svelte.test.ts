/**
 * What an expanded agent profile says its launches carry for the shared
 * access mode (Settings → Agents → Access for new agents): this CLI's own
 * flag, a more cautious mode when it has no flag for the one chosen, nothing
 * when it has none at all, or nothing because its own args already chose.
 */

import { afterEach, describe, expect, it } from "vitest";

import { mountWithProviders } from "../../test/render";
import AgentProfileEditor from "./AgentProfileEditor.svelte";
import { chat } from "$lib/bridge/chat.svelte";
import type { AgentProfile } from "$lib/types";
import type { AccessMode } from "$shared/models/thread";

function profile(command: string, over: Partial<AgentProfile> = {}): AgentProfile {
  return { id: `a-${command}`, name: command, command, args: [], ...over };
}

function shared(accessMode: AccessMode) {
  chat.settings = {
    home: "/h",
    name: "pc",
    relay: null,
    hosts: [],
    agentSharing: false,
    keepAwakeWhileWorking: true,
    shareLifetimeDays: 30,
    accessMode,
  };
}

async function expanded(agent: AgentProfile) {
  const mounted = mountWithProviders(AgentProfileEditor, {
    props: { agent, onchange: () => {}, onremove: () => {} },
  });
  // The name button is the disclosure (`aria-expanded`), like every editor row.
  await mounted.user.click(mounted.screen.getByRole("button", { expanded: false, name: new RegExp(agent.command) }));
  return mounted;
}

afterEach(() => {
  chat.settings = null;
});

describe("AgentProfileEditor — access when launched", () => {
  it("shows the CLI's own flag for the shared mode (approve for me with no bridge known)", async () => {
    const { screen } = await expanded(profile("claude"));
    expect(screen.getByText("Access when launched")).toBeTruthy();
    expect(screen.getByText("Approve for me, with this CLI's own launch flag.")).toBeTruthy();
    expect(screen.getByText("--permission-mode auto")).toBeTruthy();
  });

  it("follows the shared setting: full access is each CLI's own bypass", async () => {
    shared("fullAccess");
    const { screen } = await expanded(profile("codex"));
    expect(screen.getByText("--dangerously-bypass-approvals-and-sandbox")).toBeTruthy();
  });

  it("says when the CLI starts in a more cautious mode, or only its edits-only tier", async () => {
    shared("fullAccess");
    const vibe = await expanded(profile("vibe"));
    expect(vibe.screen.getByText(/no launch flag for Full access; it starts in Approve for me/)).toBeTruthy();
    expect(vibe.screen.getByText("--agent accept-edits")).toBeTruthy();
  });

  it("says a CLI with no flag starts as configured, and so does a profile that chose", async () => {
    const opencode = await expanded(profile("opencode"));
    expect(opencode.screen.getByText("This CLI has no launch flag for Approve for me; it starts as configured.")).toBeTruthy();
    const planner = await expanded(profile("claude", { args: ["--permission-mode", "plan"] }));
    expect(planner.screen.getByText(/Its own arguments or environment pick a mode/)).toBeTruthy();
  });
});
