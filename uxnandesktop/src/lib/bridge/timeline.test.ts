import { describe, expect, it } from "vitest";
import type { WorkRunSegment } from "$shared/models/history";
import {
  changedFiles,
  compactWork,
  formatElapsed,
  groupParts,
  isActivity,
  lastStepOf,
  plainLine,
  requestIdOf,
  runSize,
  splitAnswer,
  summarizeWork,
  textOf,
  WORK_PINNED_FAILURES,
  WORK_TAIL,
} from "./timeline";

const cmd = (command: string, extra: Record<string, unknown> = {}) => ({
  type: "command_execution",
  command,
  ...extra,
});
const diff = (filename: string, additions = 1, deletions = 0) => ({
  type: "diff",
  filename,
  additions,
  deletions,
});
const text = (t: string) => ({ type: "text", text: t });
/** A settled run as a page serves it (shared/src/models/history.ts). */
const run = (from: number, to: number, extra: Partial<WorkRunSegment> = {}): WorkRunSegment => ({
  type: "work",
  from,
  to,
  commands: to - from + 1,
  edits: 0,
  tools: 0,
  thoughts: 0,
  failed: 0,
  running: 0,
  files: [],
  last: { type: "command_execution", index: to, command: "ls" },
  ...extra,
});

describe("textOf / isActivity", () => {
  it("reads text runs and tells activity from everything else", () => {
    expect(textOf(text("hi"))).toBe("hi");
    expect(textOf({ type: "text" })).toBeNull();
    expect(textOf(null)).toBeNull();
    expect(isActivity(cmd("ls"))).toBe(true);
    expect(isActivity(run(1, 3))).toBe(true);
    expect(isActivity({ type: "thinking", text: "hm" })).toBe(true);
    // A `work` part that is not a run summary is not work.
    expect(isActivity({ type: "work" })).toBe(false);
    // A subagent is its own card, not a step of the work log.
    expect(isActivity({ type: "subagent" })).toBe(false);
    expect(isActivity({ type: "approval" })).toBe(false);
    expect(isActivity("nonsense")).toBe(false);
  });
});

describe("groupParts", () => {
  it("folds consecutive activity into one work item and keeps the order", () => {
    const items = groupParts([
      text("Looking."),
      cmd("ls"),
      diff("a.ts"),
      { type: "approval", approvalId: "x" },
      cmd("npm test"),
      text("Done."),
    ]);
    expect(items.map((i) => i.kind)).toEqual(["text", "work", "block", "work", "text"]);
    expect(items[1]).toMatchObject({ kind: "work", parts: [{ command: "ls" }, { filename: "a.ts" }] });
  });

  it("joins a summarized run and the live steps after it into one group", () => {
    // A window that read the turn mid-way: the page's summary, then the steps
    // streamed since — and a blank text run between them stays invisible.
    const live = { type: "command_execution", index: 5, command: "npm test", status: "running" };
    const items = groupParts([text("Working."), run(1, 3), text(""), live]);
    expect(items.map((i) => i.kind)).toEqual(["text", "work"]);
    expect(items[1]).toEqual({ kind: "work", parts: [run(1, 3), live] });
  });

  it("keeps an answer that closes with a response boundary as the answer", () => {
    const boundary = { type: "assistant_response_boundary", phase: "unknown" };
    const items = groupParts([cmd("cat a.ts"), text("It builds the blocks."), boundary]);
    expect(items.map((i) => i.kind)).toEqual(["work", "text"]);
    expect(splitAnswer(items).answer).toEqual([{ kind: "text", text: "It builds the blocks." }]);
  });

  it("keeps only the latest of a turn's plans, in its place", () => {
    const plan = (done: boolean) => ({
      type: "plan",
      state: { steps: [{ description: "a", status: done ? "completed" : "pending" }] },
    });
    const items = groupParts([plan(false), cmd("ls"), plan(true), text("Done.")]);
    expect(items.map((i) => i.kind)).toEqual(["work", "block", "text"]);
    expect(items[1]).toEqual({ kind: "block", block: plan(true) });
  });

  it("drops blank text and passes unknown shapes through as lone blocks", () => {
    const items = groupParts([text("  \n"), 42, { type: "future-kind" }]);
    expect(items).toEqual([
      { kind: "block", block: 42 },
      { kind: "block", block: { type: "future-kind" } },
    ]);
  });
});

describe("splitAnswer", () => {
  it("lifts the views out of the work into the answer, in order", () => {
    const view = (id: string) => ({ type: "view", viewId: id.repeat(32), title: id });
    const items = groupParts([cmd("ls"), view("a"), text("between"), cmd("pwd"), view("b"), text("done")]);
    const { work, answer } = splitAnswer(items);
    expect(work.some((i) => i.kind === "block")).toBe(false);
    expect(answer.map((i) => (i.kind === "block" ? (i.block as { title: string }).title : i.kind))).toEqual([
      "a",
      "b",
      "text",
    ]);
    // A turn that ends on its view, with no closing text, still shows it.
    expect(splitAnswer(groupParts([cmd("ls"), view("c")])).answer).toHaveLength(1);
  });


  it("keeps the text after the last block as the answer", () => {
    const items = groupParts([text("plan"), cmd("ls"), text("It works."), text("Ship it.")]);
    const { work, answer } = splitAnswer(items);
    expect(work.map((i) => i.kind)).toEqual(["text", "work"]);
    expect(answer).toEqual([{ kind: "text", text: "It works." }, { kind: "text", text: "Ship it." }]);
  });

  it("treats a turn without blocks as all answer, and one ending on a block as all work", () => {
    expect(splitAnswer(groupParts([text("just text")])).work).toEqual([]);
    expect(splitAnswer(groupParts([text("a"), cmd("ls")])).answer).toEqual([]);
  });

  it("answers with the agent's last response when it answered in several", () => {
    const boundary = { type: "assistant_response_boundary", phase: "commentary" };
    // Codex: commentary, then its final answer, each closed by a boundary.
    const items = groupParts([
      text("Looking."),
      boundary,
      text("Still looking."),
      boundary,
      text("Found it."),
      boundary,
    ]);
    const { work, answer } = splitAnswer(items);
    expect(work.map((i) => (i.kind === "text" ? i.text : i.kind))).toEqual(["Looking.", "Still looking."]);
    expect(answer).toEqual([{ kind: "text", text: "Found it.", opens: true }]);
    // One response closed by its boundary is all answer.
    expect(splitAnswer(groupParts([text("Done."), boundary])).work).toEqual([]);
  });

  it("keeps an answer open when a notice closes the turn", () => {
    const notice = { type: "system", kind: "warning", text: "A background task was interrupted." };
    const boundary = { type: "assistant_response_boundary", phase: "unknown" };
    const items = groupParts([cmd("ls"), text("Phase 1 is done."), boundary, notice]);
    const { work, answer } = splitAnswer(items);
    expect(work.map((i) => i.kind)).toEqual(["work"]);
    expect(answer).toEqual([{ kind: "text", text: "Phase 1 is done." }, { kind: "block", block: notice }]);
    // A notice alone after the work is not an answer.
    expect(splitAnswer(groupParts([cmd("ls"), notice])).answer).toEqual([]);
  });
});

describe("summarizeWork", () => {
  it("counts each kind of step, the failed ones and the running ones", () => {
    expect(
      summarizeWork([
        cmd("a"),
        cmd("b", { exitCode: 2 }),
        diff("f"),
        { type: "tool", toolName: "Read", status: "running" },
      ]),
    ).toEqual({ steps: 4, commands: 2, edits: 1, tools: 1, thoughts: 0, failed: 1, running: 1 });
  });

  it("adds a summarized run's counts to the live steps after it", () => {
    const settled = run(0, 369, { commands: 300, edits: 40, tools: 20, thoughts: 10, failed: 3, running: 1 });
    const thought = { type: "thinking", text: "Now the tests." };
    expect(summarizeWork([settled, cmd("npm test", { exitCode: 1 }), thought])).toEqual({
      steps: 372,
      commands: 301,
      edits: 40,
      tools: 20,
      thoughts: 11,
      failed: 4,
      running: 1,
    });
    expect(runSize(settled)).toBe(370);
  });
});

describe("compactWork", () => {
  const steps = (n: number) => Array.from({ length: n }, (_, i) => cmd(`step ${i}`));
  const shownAt = (parts: Parameters<typeof compactWork>[0]) => compactWork(parts).shown.map((s) => s.at);

  it("shows a short group whole", () => {
    const parts = steps(WORK_TAIL);
    expect(compactWork(parts)).toEqual({ shown: parts.map((step, at) => ({ at, step })), hidden: 0 });
  });

  it("keeps the latest steps of a long group, the rest counted as hidden", () => {
    const parts = steps(80);
    expect(shownAt(parts)).toEqual([77, 78, 79]);
    expect(compactWork(parts).hidden).toBe(77);
  });

  it("keeps the latest failures in view after newer steps pushed them out", () => {
    const parts = steps(60);
    for (const at of [5, 20, 40]) parts[at] = cmd(`fail ${at}`, { exitCode: 1 });
    // The oldest failure past the pinned ones is counted, not shown.
    expect(WORK_PINNED_FAILURES).toBe(2);
    expect(shownAt(parts)).toEqual([20, 40, 57, 58, 59]);
    expect(compactWork(parts).hidden).toBe(55);
  });

  it("keeps every step still running, wherever it is", () => {
    const parts: Record<string, unknown>[] = steps(30);
    parts[2] = cmd("npm run dev", { status: "running" });
    parts[12] = { type: "tool", toolName: "Read", status: "in_progress" };
    expect(shownAt(parts)).toEqual([2, 12, 27, 28, 29]);
  });

  it("shows a summarized run as its last step, its other steps hidden", () => {
    const failedRun = run(0, 49, { failed: 1, last: { type: "command_execution", index: 49, command: "make", exitCode: 2 } });
    const parts = [failedRun, ...steps(4)];
    const compact = compactWork(parts);
    expect(compact.shown.map((s) => s.at)).toEqual([0, 2, 3, 4]);
    expect(compact.shown[0].step).toBe(failedRun.last);
    // 54 steps in all, 4 in view.
    expect(compact.hidden).toBe(50);
  });

  it("keeps its height while a live group grows", () => {
    const parts: ReturnType<typeof cmd>[] = [];
    const sizes: number[] = [];
    for (let i = 0; i < 40; i += 1) {
      parts.push(cmd(`step ${i}`));
      sizes.push(compactWork(parts).shown.length);
    }
    expect(Math.max(...sizes)).toBe(WORK_TAIL);
    expect(sizes.slice(WORK_TAIL - 1).every((n) => n === WORK_TAIL)).toBe(true);
  });
});

describe("plainLine", () => {
  it("reads a thought's Markdown as one line of plain text", () => {
    expect(
      plainLine("## Plan\n\n**First**, read `build-target.js` and the [docs](https://x).\n- check _CI_ env\n```js\nconst a = 1;\n```"),
    ).toBe("Plan First, read build-target.js and the docs. check CI env const a = 1;");
    // A name with underscores is not emphasis.
    expect(plainLine("snake_case_name  and\n\n  more")).toBe("snake_case_name and more");
  });
});

describe("lastStepOf", () => {
  it("is a step part itself, or the last step of a summarized run", () => {
    const thought = { type: "thinking", text: "hm" };
    expect(lastStepOf(thought)).toBe(thought);
    expect(lastStepOf(run(1, 4))).toEqual({ type: "command_execution", index: 4, command: "ls" });
    expect(lastStepOf(text("x"))).toBeUndefined();
  });
});

describe("changedFiles", () => {
  it("lists each file once, in first-touched order, with summed line counts", () => {
    expect(
      changedFiles([diff("b.ts", 2, 1), text("x"), diff("a.ts", 5), diff("b.ts", 3, 4), { type: "diff" }]),
    ).toEqual([
      { filename: "b.ts", additions: 5, deletions: 5 },
      { filename: "a.ts", additions: 5, deletions: 0 },
    ]);
  });

  it("takes a summarized run's files as its edits", () => {
    const settled = run(2, 9, {
      edits: 2,
      files: [
        { filename: "b.ts", additions: 4, deletions: 1 },
        { filename: "c.ts", additions: 1, deletions: 0 },
      ],
    });
    expect(changedFiles([diff("a.ts", 1), settled, text("x"), diff("b.ts", 2, 2)])).toEqual([
      { filename: "a.ts", additions: 1, deletions: 0 },
      { filename: "b.ts", additions: 6, deletions: 3 },
      { filename: "c.ts", additions: 1, deletions: 0 },
    ]);
  });
});

describe("requestIdOf", () => {
  it("reads an approval's or a question's id, flat or nested under request", () => {
    expect(requestIdOf({ type: "approval", approvalId: "a1" })).toBe("a1");
    expect(requestIdOf({ type: "question", request: { questionId: "q1" } })).toBe("q1");
    expect(requestIdOf({ type: "approval", questionId: "q1" })).toBe("");
    expect(requestIdOf({ type: "diff" })).toBe("");
    expect(requestIdOf(null)).toBe("");
  });
});

describe("formatElapsed", () => {
  it("formats seconds, minutes and hours, and never goes negative", () => {
    expect(formatElapsed(-5)).toBe("0s");
    expect(formatElapsed(45_400)).toBe("45s");
    expect(formatElapsed(63_000)).toBe("1m 3s");
    expect(formatElapsed(2 * 3_600_000 + 5 * 60_000)).toBe("2h 5m");
  });
});
