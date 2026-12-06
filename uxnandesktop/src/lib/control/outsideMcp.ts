// Wiring an agent Uxnan did not launch to its tools — once.
//
// The app's own MCP route sits on a port and behind a token that both change
// on every start, so a config that names them breaks the next time the app
// starts. What an outside agent is given instead is the stdio server
// `uxnan-cli mcp`: it holds neither, and finds the running app afresh on every
// call (docs/control-api.md → *Calling from outside Uxnan*). These are the
// one-time commands for every wired agent — each one's own `mcp add`, verified
// against that CLI's `--help` — plus the plain `mcpServers` shape for anything
// else. Pure, so the exact text is tested.

/** One agent's one-time setup line. */
export interface OutsideMcpSetup {
  /** Backend agent id (`backendAgentLogo` / `backendAgentName` key on it). */
  id: string;
  /** The command to run once in a shell. */
  command: string;
}

/** The server's name in each agent's config. Not the per-launch `uxnan-browser`
 *  name, so the two never overwrite each other in an agent that has both. */
export const OUTSIDE_SERVER_NAME = "uxnan";

/** Quote a path for a POSIX or PowerShell command line only when it needs it. */
export function shellWord(word: string): string {
  return /^[A-Za-z0-9_./:\\-]+$/.test(word) ? word : `"${word.replace(/"/g, '\\"')}"`;
}

/** The setup line for each wired agent, given how to run `uxnan-cli` (the
 *  shim's absolute path when there is one, so the config does not depend on
 *  the PATH an agent happens to start with). */
export function outsideMcpSetups(cli: string): OutsideMcpSetup[] {
  const exe = shellWord(cli);
  const name = OUTSIDE_SERVER_NAME;
  return [
    { id: "claude", command: `claude mcp add --scope user ${name} -- ${exe} mcp` },
    { id: "codex", command: `codex mcp add ${name} -- ${exe} mcp` },
    { id: "opencode", command: `opencode mcp add --global ${name} -- ${exe} mcp` },
    { id: "pi", command: `pi mcp add ${name} -- ${exe} mcp` },
    { id: "antigravity", command: `agy mcp add ${name} ${exe} mcp` },
    { id: "grok", command: `grok mcp add ${name} -- ${exe} mcp` },
    { id: "zero", command: `zero mcp add ${name} -- ${exe} mcp` },
  ];
}

/** The standard `mcpServers` entry, for any other MCP client. */
export function outsideMcpConfig(cli: string): string {
  return JSON.stringify(
    { mcpServers: { [OUTSIDE_SERVER_NAME]: { command: cli, args: ["mcp"] } } },
    null,
    2,
  );
}
