import { describe, expect, it } from "vitest";
import {
  ackInbox,
  addStep,
  createRun,
  deriveRunStatus,
  dispatchIdFor,
  headlessJobId,
  isDriven,
  postInbox,
  workerPreamble,
  inboxSeqOf,
  pendingWake,
  stuckReason,
  wakeChannel,
  wakeNote,
  hasCycle,
  isRunTerminal,
  isStepTerminal,
  newStep,
  nextStatusForPending,
  readySteps,
  referencedStepIds,
  resolveTemplate,
  stepsById,
  validateRun,
  type Run,
  type RunStep,
  type StepStatus,
} from "./run";

/** Build a step with an explicit status + deps, defaults filled in. */
function step(id: string, status: StepStatus, dependsOn: string[] = []): RunStep {
  return { ...newStep(id, { dependsOn }), status };
}

/** Assemble a run from ready-made steps. */
function runOf(steps: RunStep[]): Run {
  return { ...createRun("r", "R", 0), steps, seq: steps.length };
}

describe("nextStatusForPending", () => {
  it("promotes a root (no deps) straight to ready", () => {
    const s = step("s1", "pending");
    expect(nextStatusForPending(s, { s1: s })).toBe("ready");
  });

  it("keeps a step pending until every dependency completes (fan-in)", () => {
    const a = step("s1", "completed");
    const b = step("s2", "running");
    const c = step("s3", "pending", ["s1", "s2"]);
    const by = { s1: a, s2: b, s3: c };
    // s2 not done yet → C stays pending.
    expect(nextStatusForPending(c, by)).toBeNull();
    // Both done → C becomes ready.
    b.status = "completed";
    expect(nextStatusForPending(c, by)).toBe("ready");
  });

  it("skips a step whose dependency failed or was skipped", () => {
    const a = step("s1", "failed");
    const c = step("s2", "pending", ["s1"]);
    expect(nextStatusForPending(c, { s1: a, s2: c })).toBe("skipped");
    a.status = "skipped";
    expect(nextStatusForPending(c, { s1: a, s2: c })).toBe("skipped");
  });

  it("only advances pending steps", () => {
    const s = step("s1", "running");
    expect(nextStatusForPending(s, { s1: s })).toBeNull();
  });
});

describe("deriveRunStatus", () => {
  it("is running while any step is non-terminal", () => {
    expect(deriveRunStatus(runOf([step("s1", "completed"), step("s2", "running")]))).toBe(
      "running",
    );
  });

  it("completes when all steps are terminal and none failed", () => {
    expect(deriveRunStatus(runOf([step("s1", "completed"), step("s2", "skipped")]))).toBe(
      "completed",
    );
  });

  it("fails when all steps are terminal and one failed", () => {
    expect(deriveRunStatus(runOf([step("s1", "completed"), step("s2", "failed")]))).toBe(
      "failed",
    );
  });

  it("an empty run derives to completed", () => {
    expect(deriveRunStatus(runOf([]))).toBe("completed");
  });
});

describe("readySteps", () => {
  it("returns only the ready steps", () => {
    const r = runOf([step("s1", "ready"), step("s2", "pending"), step("s3", "ready")]);
    expect(readySteps(r).map((s) => s.id)).toEqual(["s1", "s3"]);
  });
});

describe("hasCycle", () => {
  it("accepts a DAG (A+B → C)", () => {
    const r = runOf([
      step("s1", "pending"),
      step("s2", "pending"),
      step("s3", "pending", ["s1", "s2"]),
    ]);
    expect(hasCycle(r.steps)).toBe(false);
  });

  it("detects a cycle", () => {
    const r = runOf([
      step("s1", "pending", ["s2"]),
      step("s2", "pending", ["s1"]),
    ]);
    expect(hasCycle(r.steps)).toBe(true);
  });

  it("detects a self-loop", () => {
    expect(hasCycle([step("s1", "pending", ["s1"])])).toBe(true);
  });
});

describe("validateRun", () => {
  it("flags an empty run", () => {
    expect(validateRun(runOf([]))).toEqual(["A run needs at least one step."]);
  });

  it("flags a self-dependency, a missing dep, and a cycle", () => {
    const r = runOf([
      step("s1", "pending", ["s1"]), // self
      step("s2", "pending", ["ghost"]), // missing
    ]);
    const errs = validateRun(r);
    expect(errs.some((e) => e.includes("depends on itself"))).toBe(true);
    expect(errs.some((e) => e.includes("missing step"))).toBe(true);
  });

  it("passes a valid chain", () => {
    const r = runOf([step("s1", "pending"), step("s2", "pending", ["s1"])]);
    expect(validateRun(r)).toEqual([]);
  });
});

describe("resolveTemplate", () => {
  it("substitutes output / summary / title references", () => {
    const s1 = { ...step("s1", "completed"), title: "Analyze", output: "full out", summary: "short" };
    const by = { s1 };
    const r = resolveTemplate(
      "Prev said: {{steps.s1.output}} / {{ steps.s1.summary }} / {{steps.s1.title}}",
      by,
    );
    expect(r.text).toBe("Prev said: full out / short / Analyze");
    expect(r.missing).toEqual([]);
  });

  it("falls back summary→output when no summary was captured", () => {
    const s1 = { ...step("s1", "completed"), output: "the output" };
    const r = resolveTemplate("{{steps.s1.summary}}", { s1 });
    expect(r.text).toBe("the output");
  });

  it("substitutes an empty string and records missing refs", () => {
    const s1 = step("s1", "running"); // no output yet
    const r = resolveTemplate("A={{steps.s1.output}} B={{steps.ghost.output}}", { s1 });
    expect(r.text).toBe("A= B=");
    expect(r.missing).toEqual(["s1.output", "ghost.output"]);
  });
});

describe("referencedStepIds", () => {
  it("returns deduped ids in first-seen order", () => {
    expect(
      referencedStepIds("{{steps.s2.output}} {{steps.s1.summary}} {{steps.s2.title}}"),
    ).toEqual(["s2", "s1"]);
  });
});

describe("addStep", () => {
  it("mints sequential s<n> ids and bumps seq without reuse", () => {
    let run = createRun("r", "R", 0);
    const a = addStep(run, { title: "A" });
    expect(a.stepId).toBe("s1");
    const b = addStep(a.run, { title: "B", dependsOn: ["s1"] });
    expect(b.stepId).toBe("s2");
    // Removing s1 then adding again must not reuse "s1".
    const pruned: Run = { ...b.run, steps: b.run.steps.filter((s) => s.id !== "s1") };
    const c = addStep(pruned, { title: "C" });
    expect(c.stepId).toBe("s3");
    expect(c.run.seq).toBe(3);
  });

  it("defaults maxAttempts to 2 for a retry step, 1 otherwise", () => {
    expect(newStep("s1", {}).maxAttempts).toBe(1);
    expect(newStep("s2", { onFailure: "retry" }).maxAttempts).toBe(2);
  });
});

describe("terminal helpers", () => {
  it("classifies terminal step + run statuses", () => {
    expect(isStepTerminal("completed")).toBe(true);
    expect(isStepTerminal("running")).toBe(false);
    expect(isRunTerminal("cancelled")).toBe(true);
    expect(isRunTerminal("paused")).toBe(false);
  });
});

describe("stepsById", () => {
  it("indexes steps by id", () => {
    const r = runOf([step("s1", "ready"), step("s2", "pending")]);
    expect(Object.keys(stepsById(r))).toEqual(["s1", "s2"]);
  });
});

describe("driven runs", () => {
  it("tells a coordinator-driven run from a person's", () => {
    const r = runOf([]);
    expect(isDriven(r)).toBe(false);
    expect(isDriven({ ...r, driven: { coordinator: "t1" } })).toBe(true);
  });

  it("mints a dispatch id per attempt", () => {
    const s = { ...step("s3", "running"), attempts: 2 };
    expect(dispatchIdFor(s)).toBe("s3.2");
  });

  it("names a headless run by its dispatch, so a cancel cannot hit the retry", () => {
    // The name a cancel searches for. Keyed by the attempt: cancelling the
    // first attempt must not end the second one, which is a different process.
    expect(headlessJobId("r1", "s3", "s3.1")).toBe("r1:s3:s3.1");
    expect(headlessJobId("r1", "s3", "s3.2")).not.toBe(headlessJobId("r1", "s3", "s3.1"));
    // A step dispatched before dispatch ids existed still gets a stable name.
    expect(headlessJobId("r1", "s3")).toBe("r1:s3:1");
  });

  it("posts inbox messages FIFO with monotonic delivery ids and drops acked ones", () => {
    let r = runOf([]);
    r = postInbox(r, { type: "worker_done", stepId: "s1", dispatchId: "s1.1", text: "ok" }, 10);
    r = postInbox(r, { type: "question", stepId: "s2", text: "which db?" }, 11);
    expect(r.inbox?.map((m) => m.deliveryId)).toEqual(["m1", "m2"]);
    expect(r.inbox?.[0]).toMatchObject({ type: "worker_done", at: 10, dispatchId: "s1.1" });
    r = ackInbox(r, ["m1", "nope"]);
    expect(r.inbox?.map((m) => m.deliveryId)).toEqual(["m2"]);
    // The counter never rewinds: a later message cannot reuse an acked id.
    r = postInbox(r, { type: "status", stepId: "s2", text: "…" }, 12);
    expect(r.inbox?.map((m) => m.deliveryId)).toEqual(["m2", "m3"]);
  });

  it("writes a worker preamble that names the dispatch, both doors and the task", () => {
    const text = workerPreamble(
      { runId: "run-1", taskId: "s2", dispatchId: "s2.1", title: "Parser" },
      "Implement the parser.",
    );
    expect(text).toContain('task s2 ("Parser"), dispatch s2.1');
    expect(text).toContain("orchestration_report_result");
    expect(text).toContain("uxnan-cli rpc orchestration/reportResult");
    expect(text).toContain('dispatchId "s2.1"');
    expect(text).toContain("question_ask");
    expect(text.endsWith("Task:\nImplement the parser.")).toBe(true);
  });
});

describe("telling the coordinator", () => {
  /** A running driven run with `n` messages posted. */
  function driven(spec: Run["driven"], n: number): Run {
    let r: Run = { ...runOf([]), status: "running", driven: spec, inbox: [], inboxSeq: 0 };
    for (let i = 1; i <= n; i++) r = postInbox(r, { type: "worker_done", stepId: `s${i}`, text: `out ${i}` }, i);
    return r;
  }

  it("reads an inbox position from a delivery id", () => {
    expect(inboxSeqOf("m12")).toBe(12);
    expect(inboxSeqOf("x1")).toBe(0);
  });

  it("knows where a run's notes go", () => {
    expect(wakeChannel(driven({ coordinator: "t1" }, 0))).toBe("terminal");
    expect(wakeChannel(driven({ coordinatorChat: "th" }, 0))).toBe("chat");
    expect(wakeChannel(driven({}, 0))).toBe("none");
  });

  it("is due once per batch: new messages, nothing outstanding, someone to tell", () => {
    expect(pendingWake(driven({ coordinator: "t" }, 0))).toBeNull();
    expect(pendingWake(driven({ coordinator: "t" }, 2))?.map((m) => m.deliveryId)).toEqual(["m1", "m2"]);
    // Nobody to tell, or not running.
    expect(pendingWake(driven({}, 2))).toBeNull();
    expect(pendingWake({ ...driven({ coordinator: "t" }, 2), status: "completed" })).toBeNull();
    // A note went out for m1..m2 and is unread: m3 waits for the read.
    expect(pendingWake(driven({ coordinator: "t", wokeSeq: 2 }, 3))).toBeNull();
    // Read up to m2: only m3 is news.
    expect(pendingWake(driven({ coordinator: "t", wokeSeq: 2, readSeq: 2 }, 3))?.map((m) => m.deliveryId)).toEqual(["m3"]);
    // Read everything, nothing new.
    expect(pendingWake(driven({ coordinator: "t", readSeq: 3 }, 3))).toBeNull();
  });

  it("writes a one-line note with kinds and ids, never a worker's words", () => {
    let r = driven({ coordinator: "t" }, 2);
    r = postInbox(r, { type: "question", stepId: "s4", text: "drop the table?" }, 5);
    const note = wakeNote(r, r.inbox ?? []);
    expect(note).toBe(
      '[Uxnan] Run "R" (r) has 3 new inbox messages: worker_done s1, s2; question s4. Read them with inbox_check (run "r") or `uxnan-cli inbox check --run r`, and acknowledge what you handle.',
    );
    expect(note).not.toContain("drop the table");
    expect(note).not.toContain("\n");
    expect(wakeNote(r, [r.inbox![0]])).toContain("1 new inbox message: worker_done s1.");
  });

  it("calls a worker stuck after a minute at an approval or ten quiet minutes, never at rest", () => {
    const base = { waitingAfterMs: 60_000, quietAfterMs: 600_000, lastProgressAt: 0 };
    expect(stuckReason({ ...base, status: "waiting", waitingSince: 0, now: 59_999 })).toBeNull();
    expect(stuckReason({ ...base, status: "waiting", waitingSince: 0, now: 60_000 })).toBe("waiting");
    expect(stuckReason({ ...base, status: "waiting", waitingSince: undefined, now: 1e9 })).toBeNull();
    expect(stuckReason({ ...base, status: "working", waitingSince: undefined, now: 599_999 })).toBeNull();
    expect(stuckReason({ ...base, status: "working", waitingSince: undefined, now: 600_000 })).toBe("quiet");
    expect(stuckReason({ ...base, status: "blocked", waitingSince: undefined, now: 600_000 })).toBe("quiet");
    expect(stuckReason({ ...base, status: "done", waitingSince: undefined, now: 1e9 })).toBeNull();
    expect(stuckReason({ ...base, status: undefined, waitingSince: undefined, now: 1e9 })).toBeNull();
  });
});
