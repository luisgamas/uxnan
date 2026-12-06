/**
 * The cards a settled turn ends with: what it changed (review, undo) and the
 * usage limit it stopped on (continue elsewhere, continue at the reset), and
 * the review notes waiting above the composer.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountWithProviders as mount } from "../../../test/render";
import { chat } from "$lib/bridge/chat.svelte";
import { chatActionUi } from "$lib/bridge/chatActions.svelte";
import ChatTurnChanges from "./ChatTurnChanges.svelte";
import ChatUsageLimit from "./ChatUsageLimit.svelte";
import ChatReviewNotes from "./ChatReviewNotes.svelte";

const changes = {
  fileCount: 2,
  additions: 5,
  deletions: 1,
  files: [
    { path: "src/a.ts", status: "modified" as const, additions: 4, deletions: 1 },
    { path: "src/new.ts", status: "added" as const, additions: 1, deletions: 0 },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
  chatActionUi.transferring = null;
});

describe("ChatTurnChanges", () => {
  it("lists the files with their counts, and undoes after a confirmation", async () => {
    const undo = vi
      .spyOn(chat, "undoTurnChanges")
      .mockResolvedValue({ undone: true, conflicts: [], changes: { ...changes, undone: true } });
    const { screen, user } = mount(ChatTurnChanges, {
      props: { changes, threadId: "t1", turnId: "u1", folder: "/w" },
    });
    expect(screen.getByText("2 files changed")).toBeTruthy();
    expect(screen.getByText("src/a.ts")).toBeTruthy();
    expect(screen.getByText("+5")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Undo/ }));
    await user.click(await screen.findByRole("button", { name: "Undo changes" }));
    expect(undo).toHaveBeenCalledWith("t1", "u1");
  });

  it("says why nothing was undone when a file changed since", async () => {
    vi.spyOn(chat, "undoTurnChanges").mockResolvedValue({ undone: false, conflicts: ["src/a.ts"] });
    const { screen, user } = mount(ChatTurnChanges, {
      props: { changes, threadId: "t1", turnId: "u1", folder: "/w" },
    });
    await user.click(screen.getByRole("button", { name: /Undo/ }));
    await user.click(await screen.findByRole("button", { name: "Undo changes" }));
    expect(await screen.findByText(/Nothing was undone: src\/a.ts changed/)).toBeTruthy();
  });

  it("shows undone changes without actions", () => {
    const { screen } = mount(ChatTurnChanges, {
      props: { changes: { ...changes, undone: true }, threadId: "t1", turnId: "u1", folder: "/w" },
    });
    expect(screen.getByText("Changes undone")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Undo/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
  });
});

describe("ChatUsageLimit", () => {
  it("offers both ways on, and schedules the continuation", async () => {
    const schedule = vi
      .spyOn(chat, "scheduleContinue")
      .mockResolvedValue({ usageLimit: { agentId: "codex", resetsInMs: 1, continueInMs: 2 } });
    const { screen, user } = mount(ChatUsageLimit, {
      props: {
        limit: { agentId: "codex", resetsAt: Date.now() + 2 * 3_600_000 + 30_000 },
        threadId: "t1",
        turnId: "u1",
        latest: true,
      },
    });
    expect(screen.getByText(/reached its usage limit/)).toBeTruthy();
    expect(screen.getByText(/The limit resets in 2h/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Continue when it resets" }));
    expect(schedule).toHaveBeenCalledWith("t1", "u1");
  });

  it("counts down a scheduled continuation and can cancel it", async () => {
    const cancel = vi
      .spyOn(chat, "cancelContinue")
      .mockResolvedValue({ usageLimit: { agentId: "codex" } });
    const { screen, user } = mount(ChatUsageLimit, {
      props: {
        limit: { agentId: "codex", resetsAt: Date.now() + 3_600_000, continueAt: Date.now() + 3_660_000 },
        threadId: "t1",
        turnId: "u1",
        latest: true,
      },
    });
    expect(screen.getByText(/continues by itself in 1h/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Don't continue" }));
    expect(cancel).toHaveBeenCalledWith("t1", "u1");
  });

  it("offers no continuation at an unknown reset, nor on an older turn", () => {
    const unknown = mount(ChatUsageLimit, {
      props: { limit: { agentId: "pi-agent" }, threadId: "t1", turnId: "u1", latest: true },
    });
    expect(unknown.screen.getByText("It did not say when the limit resets.")).toBeTruthy();
    expect(unknown.screen.queryByRole("button", { name: "Continue when it resets" })).toBeNull();
    expect(unknown.screen.getByRole("button", { name: "Continue with another agent" })).toBeTruthy();
    unknown.screen.unmount();
    const older = mount(ChatUsageLimit, {
      props: { limit: { agentId: "pi-agent" }, threadId: "t1", turnId: "u1", latest: false },
    });
    expect(older.screen.queryByRole("button")).toBeNull();
  });
});

describe("ChatReviewNotes", () => {
  const notes = [
    { id: "n1", path: "src/a.ts", side: "new" as const, startLine: 3, endLine: 5, quote: "x", body: "Rename" },
    { id: "n2", path: "b.md", side: "old" as const, startLine: 9, endLine: 9, quote: "y", body: "" },
  ];

  it("shows a chip per note, removes one and sends them", async () => {
    const onremove = vi.fn();
    const onsend = vi.fn();
    const { screen, user } = mount(ChatReviewNotes, { props: { notes, onremove, onsend } });
    expect(screen.getByText("2 review notes for the agent")).toBeTruthy();
    expect(screen.getByText("src/a.ts:3-5")).toBeTruthy();
    expect(screen.getByText("b.md:9")).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "Remove note" })[1]);
    expect(onremove).toHaveBeenCalledWith("n2");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(onsend).toHaveBeenCalled();
  });

  it("draws nothing without notes", () => {
    const { screen } = mount(ChatReviewNotes, { props: { notes: [], onremove: vi.fn(), onsend: vi.fn() } });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
