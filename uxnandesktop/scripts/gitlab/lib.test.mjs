/**
 * The GitLab fixture tooling's own tests: the sanitizer every frozen payload
 * goes through, and the sandbox capture script failing cleanly — writing no
 * fixture — when `glab` is not there. No network and no `glab`: the script is
 * only spawned with a `PATH` that cannot reach one.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { sanitize } from "./lib.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

describe("sanitize", () => {
  it("redacts email-shaped strings and token-shaped strings anywhere in the tree", () => {
    const out = sanitize({
      author: { email: "ana@example.com", note: "reach me at bo@corp.dev please" },
      log: ["PRIVATE-TOKEN: glpat-AbCdEfGhIjKlMnOpQrSt-x end", "oauth2:glpat-AbCdEfGhIjKlMnOpQrSt@gitlab.com"],
    });
    expect(JSON.stringify(out)).not.toMatch(/ana@example\.com|bo@corp\.dev|glpat-/);
    expect(out.author.email).toBe("redacted@example.invalid");
    expect(out.log[0]).toBe("PRIVATE-TOKEN: <token> end");
  });

  it("nulls the keys it is told to and replaces free-text keys wholesale", () => {
    const out = sanitize(
      { avatar_url: "https://secure.gravatar.com/avatar/abc", description: "private words", id: 7 },
      { nullKeys: new Set(["avatar_url"]), redactText: new Set(["description"]) },
    );
    expect(out).toEqual({ avatar_url: null, description: "(redacted)", id: 7 });
  });

  it("keeps shape: numbers, booleans, nulls and arrays pass through", () => {
    const value = { a: [1, true, null, "x"], b: { c: 0 } };
    expect(sanitize(value)).toEqual(value);
  });
});

describe("capture-sandbox.mjs", () => {
  it("exits non-zero naming glab, and freezes nothing, when glab cannot be run", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "uxnan-gl-empty-"));
    const fixtures = path.resolve(HERE, "..", "..", "tests", "fixtures", "gitlab");
    const before = fs.readdirSync(fixtures).sort();
    const mtimes = before.map((f) => fs.statSync(path.join(fixtures, f)).mtimeMs);
    try {
      const run = spawnSync(process.execPath, [path.join(HERE, "capture-sandbox.mjs")], {
        env: { PATH: empty },
        encoding: "utf8",
      });
      expect(run.status).not.toBe(0);
      expect(run.stderr).toMatch(/glab/i);
      expect(fs.readdirSync(fixtures).sort()).toEqual(before);
      expect(before.map((f) => fs.statSync(path.join(fixtures, f)).mtimeMs)).toEqual(mtimes);
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });
});
