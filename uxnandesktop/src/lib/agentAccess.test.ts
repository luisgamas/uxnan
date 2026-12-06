import { describe, expect, it } from "vitest";
import {
  launchModes,
  picksPermissionMode,
  picksPermissionModeEnv,
  planLaunchAccess,
  unattendedMode,
} from "./agentAccess";

const bare = (command: string) => ({ command, args: [] as string[] });

describe("launch access", () => {
  it("gives every wired CLI its own flag for full access", () => {
    expect(planLaunchAccess(bare("claude"), "fullAccess").extraArgs).toEqual(["--dangerously-skip-permissions"]);
    expect(planLaunchAccess(bare("codex"), "fullAccess").extraArgs).toEqual([
      "--dangerously-bypass-approvals-and-sandbox",
    ]);
    expect(planLaunchAccess(bare("grok"), "fullAccess").extraArgs).toEqual(["--permission-mode", "bypassPermissions"]);
    expect(planLaunchAccess(bare("agy"), "fullAccess").extraArgs).toEqual(["--dangerously-skip-permissions"]);
    expect(planLaunchAccess(bare("opencode"), "fullAccess").extraArgs).toEqual(["--auto"]);
    expect(planLaunchAccess(bare("zero"), "fullAccess").extraArgs).toEqual(["--skip-permissions-unsafe"]);
    expect(planLaunchAccess(bare("pi"), "fullAccess").extraArgs).toEqual(["--approve"]);
    for (const cmd of ["claude", "codex", "grok", "agy", "opencode", "zero", "pi"]) {
      expect(planLaunchAccess(bare(cmd), "fullAccess").outcome).toBe("applied");
    }
  });

  it("maps the other modes to each CLI's own flag", () => {
    expect(planLaunchAccess(bare("claude"), "requestApproval").extraArgs).toEqual(["--permission-mode", "default"]);
    expect(planLaunchAccess(bare("claude"), "approveForMe").extraArgs).toEqual(["--permission-mode", "auto"]);
    expect(planLaunchAccess(bare("claude"), "plan").extraArgs).toEqual(["--permission-mode", "plan"]);
    expect(planLaunchAccess(bare("codex"), "requestApproval").extraArgs).toEqual([
      "--sandbox",
      "read-only",
      "--ask-for-approval",
      "on-request",
    ]);
    expect(planLaunchAccess(bare("codex"), "approveForMe").extraArgs).toEqual(["--approve-for-me"]);
    expect(planLaunchAccess(bare("grok"), "plan").extraArgs).toEqual(["--permission-mode", "plan"]);
    expect(planLaunchAccess(bare("agy"), "approveForMe").extraArgs).toEqual(["--mode", "auto"]);
    expect(planLaunchAccess(bare("pi"), "plan").extraArgs).toEqual(["--tools", "read,grep,find,ls"]);
    // Zero's TUI starts asking: nothing to add, and that is the mode.
    expect(planLaunchAccess(bare("zero"), "requestApproval")).toEqual({
      mode: "requestApproval",
      extraArgs: [],
      outcome: "applied",
    });
    expect(planLaunchAccess(bare("goose"), "approveForMe")).toEqual({
      mode: "approveForMe",
      extraEnv: { GOOSE_MODE: "smart_approve" },
      outcome: "applied",
    });
  });

  it("matches the command by basename, case and launcher extension aside", () => {
    expect(planLaunchAccess(bare("/usr/local/bin/claude"), "approveForMe").extraArgs).toEqual([
      "--permission-mode",
      "auto",
    ]);
    expect(planLaunchAccess(bare("C:\\Users\\me\\AppData\\Roaming\\npm\\codex.cmd"), "approveForMe").extraArgs).toEqual([
      "--approve-for-me",
    ]);
    expect(planLaunchAccess(bare("  Claude "), "plan").mode).toBe("plan");
    expect(launchModes("qwen.exe")).toEqual(["approveForMe"]);
  });

  it("never carries more access than chosen: a missing flag falls to one that asks more", () => {
    // Zero has no approve-for-me flag on its TUI: it starts asking.
    expect(planLaunchAccess(bare("zero"), "approveForMe")).toEqual({
      mode: "requestApproval",
      extraArgs: [],
      outcome: "partial",
    });
    // Full access on a CLI whose most is its edits-only tier.
    expect(planLaunchAccess(bare("vibe"), "fullAccess")).toEqual({
      mode: "approveForMe",
      extraArgs: ["--agent", "accept-edits"],
      outcome: "partial",
    });
    // Its edits-only tier is said, even when it is the mode asked for.
    expect(planLaunchAccess(bare("omp"), "approveForMe").outcome).toBe("partial");
    // Nothing that cautious: launched as configured.
    expect(planLaunchAccess(bare("opencode"), "approveForMe")).toEqual({ outcome: "unsupported" });
    expect(planLaunchAccess(bare("pi"), "approveForMe")).toEqual({ outcome: "unsupported" });
    // Plan is never reached by falling back, nor left for a mode that acts.
    expect(planLaunchAccess(bare("opencode"), "plan")).toEqual({ outcome: "unsupported" });
    expect(planLaunchAccess(bare("droid"), "fullAccess")).toEqual({ outcome: "unsupported" });
  });

  it("leaves a profile that already picks a mode alone", () => {
    expect(planLaunchAccess({ command: "claude", args: ["--permission-mode", "plan"] }, "fullAccess")).toEqual({
      outcome: "configured",
    });
    expect(
      planLaunchAccess({ command: "goose", args: [], env: [{ key: "GOOSE_MODE", value: "approve" }] }, "approveForMe"),
    ).toEqual({ outcome: "configured" });
  });

  it("raises only the mode that waits for a person when nobody watches", () => {
    expect(unattendedMode("requestApproval")).toBe("approveForMe");
    expect(unattendedMode("approveForMe")).toBe("approveForMe");
    expect(unattendedMode("fullAccess")).toBe("fullAccess");
    expect(unattendedMode("plan")).toBe("plan");
  });

  it("lists the modes each wired CLI has a launch flag for", () => {
    expect(launchModes("claude")).toEqual(["requestApproval", "approveForMe", "fullAccess", "plan"]);
    expect(launchModes("opencode")).toEqual(["fullAccess"]);
    expect(launchModes("pi")).toEqual(["fullAccess", "plan"]);
    expect(launchModes("aider")).toEqual([]);
  });

  it("leaves a launch alone when the person's own args already chose", () => {
    expect(picksPermissionMode(["--permission-mode", "plan"])).toBe(true);
    expect(picksPermissionMode(["--permission-mode=acceptEdits"])).toBe(true);
    expect(picksPermissionMode(["--dangerously-skip-permissions"])).toBe(true);
    expect(picksPermissionMode(["--approve-for-me"])).toBe(true);
    expect(picksPermissionMode(["--approval-mode", "yolo"])).toBe(true);
    expect(picksPermissionMode(["-a", "never"])).toBe(true);
    expect(picksPermissionMode(["-s", "workspace-write"])).toBe(true);
    expect(picksPermissionMode(["--auto"])).toBe(true);
    expect(picksPermissionMode(["--auto", "low"])).toBe(true);
    expect(picksPermissionMode(["--yolo"])).toBe(true);
    expect(picksPermissionMode(["-y"])).toBe(true);
    expect(picksPermissionMode(["--yes-always"])).toBe(true);
    expect(picksPermissionMode(["--accept-edits"])).toBe(true);
    expect(picksPermissionMode(["--allow-all-tools"])).toBe(true);
    expect(picksPermissionMode(["--allow-tool=shell"])).toBe(true);
    expect(picksPermissionMode(["--allowedTools", "Bash"])).toBe(true);
    expect(picksPermissionMode(["--trust-tools=read,grep"])).toBe(true);
    expect(picksPermissionMode(["--skip-permissions-unsafe"])).toBe(true);
    expect(picksPermissionMode(["--plan"])).toBe(true);
    expect(picksPermissionMode(["--readonly"])).toBe(true);
    expect(picksPermissionMode(["--use-spec"])).toBe(true);
    expect(picksPermissionMode(["--approve"])).toBe(true);
    expect(picksPermissionMode(["--tools", "read,grep"])).toBe(true);
    expect(picksPermissionMode(["--model", "o3"])).toBe(false);
    expect(picksPermissionMode(["--allow-escalation"])).toBe(false);
    expect(picksPermissionMode([])).toBe(false);
  });

  it("reads the flags whose meaning depends on the CLI only for that CLI", () => {
    // `--mode` is a permission mode on two CLIs and a transport on another.
    expect(picksPermissionMode(["--mode", "plan"], "agy")).toBe(true);
    expect(picksPermissionMode(["--mode", "ask"], "cursor-agent")).toBe(true);
    expect(picksPermissionMode(["--mode", "acp"], "autohand")).toBe(false);
    expect(picksPermissionMode(["--mode", "plan"])).toBe(false);
    // `--agent` is the approval agent on one CLI, an agent profile elsewhere.
    expect(picksPermissionMode(["--agent", "plan"], "vibe")).toBe(true);
    expect(picksPermissionMode(["--agent", "build"], "opencode")).toBe(false);
    // `--force`/`-f` is a bypass on one CLI only.
    expect(picksPermissionMode(["-f"], "/opt/bin/cursor-agent")).toBe(true);
    expect(picksPermissionMode(["--force"], "agent")).toBe(true);
    expect(picksPermissionMode(["-f", "prompt.md"], "droid")).toBe(false);
  });

  it("reads a mode from the profile's environment too", () => {
    expect(picksPermissionModeEnv([{ key: "GOOSE_MODE", value: "approve" }])).toBe(true);
    expect(picksPermissionModeEnv([{ key: " DEVIN_PERMISSION_MODE ", value: "normal" }])).toBe(true);
    expect(picksPermissionModeEnv({ COPILOT_ALLOW_ALL: "1" })).toBe(true);
    expect(picksPermissionModeEnv({ QWEN_SANDBOX: "1" })).toBe(true);
    expect(picksPermissionModeEnv([{ key: "ANTHROPIC_MODEL", value: "x" }])).toBe(false);
    expect(picksPermissionModeEnv({})).toBe(false);
    expect(picksPermissionModeEnv(undefined)).toBe(false);
  });

});
