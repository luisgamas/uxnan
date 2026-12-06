#!/usr/bin/env node
/**
 * Capture real GitLab responses from the **sandbox project** — the endpoints
 * that answer only to a signed-in account (notes, discussions, labels, members,
 * job traces, resource events, the sign-in status) — and freeze them as
 * sanitized fixtures for the adapter's contract tests
 * (`src-tauri/src/source/gitlab/fixture_tests.rs`).
 *
 * The endpoints are the ones the adapter requests, through the same CLI:
 * `glab api --hostname gitlab.com <endpoint>`. `glab` owns the credentials; this
 * script never reads, passes or prints a token.
 *
 * **Read-only by construction** and **scoped to one project:** every request is
 * a `GET` under `projects/luisgamas%2Fuxnan-gitlab-sandbox` (plus
 * `glab auth status`), and the script refuses anything else.
 *
 * Which merge request / job each fixture comes from is the sandbox's own seed
 * data (see `docs/gitlab-sandbox-runbook.md` → *Seed data*): the showcase merge
 * request (`--mr`, default 1) carries comments, inline discussions (one
 * resolved), an approval and a ready toggle; the merged one (`--merged-mr`,
 * default 2) carries the close / reopen / merge events.
 *
 * Usage (from `uxnandesktop/`):
 *
 *   node scripts/gitlab/capture-sandbox.mjs
 *   node scripts/gitlab/capture-sandbox.mjs --mr 1 --merged-mr 2 --draft-mr 9
 *
 * Re-running refreshes the captures; review the diff before committing it — a
 * changed fixture is a changed claim about what GitLab sends.
 */

import { execFileSync } from "node:child_process";

import { freeze, sanitize } from "./lib.mjs";

const HOST = "gitlab.com";
const SANDBOX = "luisgamas/uxnan-gitlab-sandbox";
const PROJECT = `projects/${encodeURIComponent(SANDBOX)}`;

/** Avatar URLs hash the account's email address. */
const NULL_KEYS = new Set(["avatar_url"]);
/** Other people's free text: none of it is read by a mapper. */
const SANITIZE = { nullKeys: NULL_KEYS };

function parseArgs(argv) {
  const opts = { mr: "1", mergedMr: "2", draftMr: "", job: "", pipeline: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (key in opts && argv[i + 1]) {
      opts[key] = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

/** `glab api` for one endpoint under the sandbox project; text out. */
function glabGet(suffix) {
  if (suffix !== "" && !suffix.startsWith("/")) {
    throw new Error(`a sandbox endpoint suffix starts with '/': ${suffix}`);
  }
  const endpoint = `${PROJECT}${suffix}`;
  return {
    endpoint,
    text: execFileSync("glab", ["api", "--hostname", HOST, "--method", "GET", endpoint], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  };
}

function capture(name, suffix, { trim, note } = {}) {
  const { endpoint, text } = glabGet(suffix);
  let payload = JSON.parse(text);
  if (trim) payload = trim(payload);
  freeze(name, {
    capturedWith: `glab api --hostname ${HOST} ${endpoint}`,
    capturedFrom: SANDBOX,
    payload: sanitize(payload, SANITIZE),
    sanitized: [
      "avatar URLs dropped (they hash the account's email address)",
      "email-shaped strings redacted",
      "token-shaped strings redacted",
      ...(note ? [note] : []),
    ],
  });
  return payload;
}

function captureText(name, suffix) {
  const { endpoint, text } = glabGet(suffix);
  freeze(name, {
    capturedWith: `glab api --hostname ${HOST} ${endpoint}`,
    capturedFrom: SANDBOX,
    payloadText: sanitize(text, SANITIZE),
    sanitized: ["email-shaped strings redacted", "token-shaped strings redacted"],
  });
  return text;
}

function main() {
  const { mr, mergedMr, draftMr, job, pipeline } = parseArgs(process.argv.slice(2));

  capture("mr-notes.json", `/merge_requests/${mr}/notes?sort=asc&order_by=created_at&per_page=100`);
  capture("mr-discussions.json", `/merge_requests/${mr}/discussions?per_page=100`);
  capture("mr-approvals-sandbox.json", `/merge_requests/${mr}/approvals`);
  capture("mr-view-sandbox.json", `/merge_requests/${mr}`);
  capture("mr-merged-notes.json", `/merge_requests/${mergedMr}/notes?sort=asc&order_by=created_at&per_page=100`);
  capture("mr-state-events.json", `/merge_requests/${mergedMr}/resource_state_events?per_page=100`);
  capture("mr-label-events.json", `/merge_requests/${mr}/resource_label_events?per_page=100`);
  if (draftMr) capture("mr-view-draft.json", `/merge_requests/${draftMr}`);
  capture("labels.json", "/labels?per_page=100");
  capture("members.json", "/members/all?per_page=100");

  // The jobs of one pipeline of the sandbox's CI file; the failed one is the
  // job whose log the adapter shows first.
  const id =
    pipeline ||
    String(JSON.parse(glabGet("/pipelines?per_page=1&ref=main").text)[0]?.id ?? "");
  if (id) {
    const jobs = JSON.parse(glabGet(`/pipelines/${id}/jobs?per_page=100`).text);
    const failed = jobs.find((j) => j.status === "failed");
    const passed =
      jobs.find((j) => j.status === "success" && j.name === "hello") ??
      jobs.find((j) => j.status === "success");
    if (failed || job) captureText("job-trace.json", `/jobs/${job || failed.id}/trace`);
    if (passed) captureText("job-trace-passed.json", `/jobs/${passed.id}/trace`);
  }

  // The sign-in status, as `glab` prints it for the adapter. The login is the
  // sandbox owner's public username; nothing secret is in this output.
  const status = execFileSync("glab", ["auth", "status", "--all", "--output", "json"], {
    encoding: "utf8",
  });
  freeze("auth-status-signed-in.json", {
    capturedWith: "glab auth status --all --output json",
    capturedFrom: HOST,
    payloadText: JSON.stringify(sanitize(JSON.parse(status), SANITIZE)),
    sanitized: ["email-shaped strings redacted", "token-shaped strings redacted"],
  });
}

try {
  main();
} catch (e) {
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
}
