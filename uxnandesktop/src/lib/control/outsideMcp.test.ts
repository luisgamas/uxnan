import { describe, expect, it } from "vitest";
import { outsideMcpConfig, outsideMcpSetups, shellWord, OUTSIDE_SERVER_NAME } from "./outsideMcp";

describe("outside MCP setup", () => {
  it("gives every wired agent one line that runs the stdio server, with no token or port", () => {
    const setups = outsideMcpSetups("/Users/a/.local/bin/uxnan-cli");
    expect(setups.map((s) => s.id)).toEqual([
      "claude",
      "codex",
      "opencode",
      "pi",
      "antigravity",
      "grok",
      "zero",
    ]);
    for (const s of setups) {
      expect(s.command).toContain(`${OUTSIDE_SERVER_NAME} `);
      expect(s.command.endsWith("/Users/a/.local/bin/uxnan-cli mcp")).toBe(true);
      expect(s.command).not.toMatch(/Bearer|127\.0\.0\.1|token/i);
    }
    expect(setups[0].command).toBe(
      "claude mcp add --scope user uxnan -- /Users/a/.local/bin/uxnan-cli mcp",
    );
    // Antigravity's `mcp add` takes the command without `--`; OpenCode's is
    // per project unless told `--global`.
    expect(setups.find((s) => s.id === "antigravity")?.command).toBe(
      "agy mcp add uxnan /Users/a/.local/bin/uxnan-cli mcp",
    );
    expect(setups.find((s) => s.id === "opencode")?.command).toContain("--global");
  });

  it("quotes a path with a space and leaves a plain one alone", () => {
    expect(shellWord("uxnan-cli")).toBe("uxnan-cli");
    expect(shellWord("C:\\Users\\a b\\uxnan-cli.exe")).toBe('"C:\\Users\\a b\\uxnan-cli.exe"');
    expect(outsideMcpSetups("/x y/uxnan-cli")[1].command).toBe('codex mcp add uxnan -- "/x y/uxnan-cli" mcp');
  });

  it("writes the standard mcpServers shape for any other client", () => {
    expect(JSON.parse(outsideMcpConfig("/bin/uxnan-cli"))).toEqual({
      mcpServers: { uxnan: { command: "/bin/uxnan-cli", args: ["mcp"] } },
    });
  });
});
