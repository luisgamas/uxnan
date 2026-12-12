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
import ChatFilesCard, { FILES_PREVIEW } from "./ChatFilesCard.svelte";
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

describe("ChatFilesCard", () => {
  /** [n] changed files, `src/file-1.ts`…, one line added to each. */
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ path: `src/file-${i + 1}.ts`, additions: 1, deletions: 0 }));
  const listed = (root: HTMLElement) =>
    [...root.querySelectorAll("button[title]")].map((b) => b.getAttribute("title"));

  it("lists the first few files of many, and all of them on demand", async () => {
    const opened: string[] = [];
    const { screen, user } = mount(ChatFilesCard, {
      props: { files: many(20), additions: 20, deletions: 0, onopen: (p: string) => opened.push(p) },
    });
    expect(FILES_PREVIEW).toBe(3);
    // The summary keeps the whole turn's measure.
    expect(screen.getByText("20 files changed")).toBeTruthy();
    expect(screen.getByText("+20")).toBeTruthy();
    expect(listed(screen.container)).toEqual(["src/file-1.ts", "src/file-2.ts", "src/file-3.ts"]);

    const toggle = screen.getByRole("button", { name: "Show all 20 files" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await user.click(toggle);
    expect(listed(screen.container)).toHaveLength(20);
    await user.click(screen.getByText("src/file-17.ts"));
    expect(opened).toEqual(["src/file-17.ts"]);
    await user.click(screen.getByRole("button", { name: "Show less" }));
    expect(listed(screen.container)).toHaveLength(3);
  });

  it("lists a few files whole, with no toggle", () => {
    const { screen } = mount(ChatFilesCard, {
      props: { files: many(3), additions: 3, deletions: 0, onopen: () => {} },
    });
    expect(listed(screen.container)).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /^Show all/ })).toBeNull();
  });

  it("says how many files the bridge's list left out once it is all shown", async () => {
    const { screen, user } = mount(ChatFilesCard, {
      props: { files: many(5), count: 9, additions: 9, deletions: 0, onopen: () => {} },
    });
    expect(screen.getByText("9 files changed")).toBeTruthy();
    expect(screen.queryByText("and 4 more")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show all 5 files" }));
    expect(screen.getByText("and 4 more")).toBeTruthy();
  });
});

describe("ChatTurnChanges folds a long list", () => {
  it("keeps Review and Undo over the first few files", async () => {
    const files = Array.from({ length: 12 }, (_, i) => ({
      path: `src/m${i}.ts`,
      status: "modified" as const,
      additions: 2,
      deletions: 1,
    }));
    const { screen, user } = mount(ChatTurnChanges, {
      props: { changes: { fileCount: 12, additions: 24, deletions: 12, files }, threadId: "t1", turnId: "u1", folder: "/w" },
    });
    expect(screen.getByRole("button", { name: "Review" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Undo/ })).toBeTruthy();
    expect(screen.getByText("src/m2.ts")).toBeTruthy();
    expect(screen.queryByText("src/m3.ts")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show all 12 files" }));
    expect(screen.getByText("src/m11.ts")).toBeTruthy();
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
