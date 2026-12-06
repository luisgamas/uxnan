/**
 * Shared by the GitLab fixture capture scripts: the sanitizer every frozen
 * payload goes through, and the writer that wraps it in the fixture envelope.
 *
 * A fixture is a claim about what GitLab sends, so what is removed is listed in
 * the envelope itself (`sanitized`) and nothing else is changed.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Where the fixtures live: `uxnandesktop/tests/fixtures/gitlab/`. */
export const OUT_DIR = path.resolve(HERE, "..", "..", "tests", "fixtures", "gitlab");

/** RFC-ish email matcher; commit authors leak addresses through the API. */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** GitLab personal / project / job / runner token shapes (`glpat-…`, `glcbt-…`). */
const TOKEN_RE = /gl[a-z]{2,4}-[A-Za-z0-9_-]{16,}/g;

/**
 * Redact email-shaped strings and anything token-shaped, keep the shape.
 *
 * - `redactText`: keys whose (free-text, other people's) string values are
 *   replaced wholesale, because no mapper reads their content.
 * - `nullKeys`: keys whose value is dropped to `null` (avatar URLs carry a hash
 *   of the account's email address).
 */
export function sanitize(value, { redactText = new Set(), nullKeys = new Set() } = {}) {
  const walk = (v) => {
    if (typeof v === "string") {
      return v.replace(EMAIL_RE, "redacted@example.invalid").replace(TOKEN_RE, "<token>");
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === "object") {
      const out = {};
      for (const [k, inner] of Object.entries(v)) {
        if (nullKeys.has(k) && inner !== null) out[k] = null;
        else if (redactText.has(k) && typeof inner === "string") out[k] = "(redacted)";
        else out[k] = walk(inner);
      }
      return out;
    }
    return v;
  };
  return walk(value);
}

/** Write one fixture envelope under [`OUT_DIR`]. */
export function freeze(name, { capturedWith, capturedFrom, payload, payloadText, sanitized }) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const record = {
    $comment:
      "Frozen capture of a real GitLab response for the adapter's contract tests. " +
      "Regenerate with scripts/gitlab/capture-fixtures.mjs or capture-sandbox.mjs.",
    capturedWith,
    capturedFrom,
    capturedAt: new Date().toISOString().slice(0, 10),
    sanitized,
    ...(payloadText === undefined ? { payload } : { payloadText }),
  };
  fs.writeFileSync(path.join(OUT_DIR, name), `${JSON.stringify(record, null, 2)}\n`, "utf8");
  process.stdout.write(`frozen tests/fixtures/gitlab/${name}\n`);
}
