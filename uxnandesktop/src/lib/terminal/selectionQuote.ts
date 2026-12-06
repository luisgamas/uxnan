// A terminal's selection on its way into a chat message: a fenced block the
// agent reads as quoted output, never as instructions run together with the
// person's own words. Plain text, so every agent gets it the same way.

/**
 * Fence [selection] for a chat message. Lines lose the padding a terminal grid
 * leaves at their end, blank lines around the selection go, and the fence is
 * longer than any backtick run inside it, so quoted Markdown cannot close it.
 * An empty (or all-blank) selection gives `""`.
 */
export function quoteTerminalSelection(selection: string): string {
  const lines = selection.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trimEnd());
  while (lines.length > 0 && lines[0] === "") lines.shift();
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  if (lines.length === 0) return "";
  const body = lines.join("\n");
  let longest = 0;
  for (const run of body.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}text\n${body}\n${fence}`;
}
