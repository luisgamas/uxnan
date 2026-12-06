#!/usr/bin/env node
/**
 * Capture real GitLab REST responses and freeze them as sanitized fixtures.
 *
 * The GitLab adapter (`src-tauri/src/source/gitlab.rs`) reads everything
 * through `glab api --hostname <host> <endpoint>`, which prints the REST
 * response body verbatim. This script requests the **same endpoints** from a
 * public project on gitlab.com — unauthenticated, read-only, over HTTPS — and
 * freezes what came back under `tests/fixtures/gitlab/`, so the adapter's
 * contract tests (`src-tauri/src/source/gitlab/fixture_tests.rs`) feed the
 * production mappers what GitLab actually sends.
 *
 * Some endpoints answer only to a signed-in account even on a public project
 * (notes, discussions, labels, members, job logs). Those fixtures are written
 * by hand from the API documentation, carry `"modeled": true` and are NOT
 * produced or overwritten by this script.
 *
 * **Read-only by construction:** only `GET` requests, never a token.
 *
 * Usage (from `uxnandesktop/`):
 *
 *   node scripts/gitlab/capture-fixtures.mjs
 *   node scripts/gitlab/capture-fixtures.mjs --project group/sub/repo --mr 5042 \
 *     --pipeline 3158620995 --issues-project group/repo
 *
 * Re-running refreshes the captures; review the diff before committing it — a
 * changed fixture is a changed claim about what GitLab sends.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(HERE, "..", "..", "tests", "fixtures", "gitlab");
const HOST = "gitlab.com";

function parseArgs(argv) {
  const opts = {
    project: "gitlab-org/editor-extensions/gitlab-lsp",
    mr: "5042",
    pipeline: "3158620995",
    // The pipelines project has its issue tracker off; issues come from one
    // that has it on.
    issuesProject: "gitlab-org/cli",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (key in opts && argv[i + 1]) {
      opts[key] = argv[i + 1];
      i += 1;
    }
  }
  return opts;
}

/** RFC-ish email matcher; commit authors leak addresses through the API. */
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Free-text bodies authored by other people: replaced, because no mapper
 *  reads their content and a fixture must not republish them. */
const REDACTED_TEXT_KEYS = new Set(["description"]);

/** Redact email-shaped strings, anything token-shaped and free-text bodies;
 *  keep the shape. */
function sanitize(value) {
  if (typeof value === "string") {
    return value
      .replace(EMAIL_RE, "redacted@example.invalid")
      .replace(/gl[a-z]{2,4}-[A-Za-z0-9_-]{16,}/g, "<token>")
      // The captured project's own tool names are not the adapter's concern.
      .replace(/\bbun\b/g, "runner");
  }
  if (Array.isArray(value)) return value.map(sanitize);
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = REDACTED_TEXT_KEYS.has(k) && typeof v === "string" ? "(redacted)" : sanitize(v);
    }
    return out;
  }
  return value;
}

async function get(endpoint) {
  const url = `https://${HOST}/api/v4/${endpoint}`;
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`);
  return res.json();
}

/** Keys kept from each (very large) job object — the ones the adapter reads,
 *  plus enough to recognize the job. */
const JOB_KEYS = [
  "id",
  "name",
  "stage",
  "status",
  "allow_failure",
  "failure_reason",
  "web_url",
  "created_at",
  "started_at",
  "finished_at",
];

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));

function freeze(name, { endpoint, payload, from, trimmed }) {
  const record = {
    $comment:
      "Frozen capture of a real GitLab REST response (the body `glab api` prints) " +
      "for the adapter's contract tests. Regenerate with scripts/gitlab/capture-fixtures.mjs.",
    capturedWith: `glab api --hostname ${HOST} ${endpoint}`,
    capturedFrom: from,
    capturedAt: new Date().toISOString().slice(0, 10),
    sanitized: [
      "description bodies replaced with (redacted)",
      "email-shaped strings redacted",
      "token-shaped strings redacted",
      ...(trimmed ? [trimmed] : []),
    ],
    payload: sanitize(payload),
  };
  fs.writeFileSync(path.join(OUT_DIR, name), `${JSON.stringify(record, null, 2)}\n`, "utf8");
  process.stdout.write(`frozen tests/fixtures/gitlab/${name}\n`);
}

async function main() {
  const { project, mr, pipeline, issuesProject } = parseArgs(process.argv.slice(2));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const id = encodeURIComponent(project);
  const p = `projects/${id}`;
  const capture = async (name, endpoint, { from = project, keep } = {}) => {
    let payload = await get(endpoint);
    let trimmed;
    if (keep) {
      // Job names are the captured project's own wording (the tools it runs);
      // the adapter reads only status and stage, so they are renumbered.
      payload = payload.map((row, i) => ({ ...pick(row, keep), name: `job-${i + 1}` }));
      trimmed =
        `each row trimmed to the keys the adapter reads: ${keep.join(", ")}; ` +
        "job names renumbered (job-1, job-2, …)";
    }
    freeze(name, { endpoint, payload, from, trimmed });
    return payload;
  };
  const jobs = { keep: JOB_KEYS };

  await capture("project.json", p);
  const list = await capture(
    "mr-list.json",
    `${p}/merge_requests?state=all&per_page=5&order_by=updated_at`,
  );
  const detail = await capture(`mr-view-${mr}.json`, `${p}/merge_requests/${mr}`);
  await capture(`mr-diffs-${mr}.json`, `${p}/merge_requests/${mr}/diffs?per_page=100&page=1`);
  await capture(`mr-approvals-${mr}.json`, `${p}/merge_requests/${mr}/approvals`);
  const opened = list.find((m) => m.state === "opened") ?? list[0];
  await capture(
    "mr-for-branch.json",
    `${p}/merge_requests?source_branch=${encodeURIComponent(opened.source_branch)}&state=opened&per_page=1`,
  );
  if (detail.source_project_id !== detail.target_project_id) {
    await capture("mr-source-project.json", `projects/${detail.source_project_id}`);
  }
  await capture("pipeline-list.json", `${p}/pipelines?per_page=5`);
  await capture(`pipeline-jobs-${pipeline}.json`, `${p}/pipelines/${pipeline}/jobs?per_page=100`, jobs);
  if (detail.head_pipeline?.id) {
    // A merge request from a fork runs its pipeline in the fork's project.
    const owner = detail.head_pipeline.project_id ?? detail.project_id;
    await capture(
      `mr-head-pipeline-jobs-${mr}.json`,
      `projects/${owner}/pipelines/${detail.head_pipeline.id}/jobs?per_page=100`,
      jobs,
    );
  }
  const ip = `projects/${encodeURIComponent(issuesProject)}`;
  const issues = await capture("issue-list.json", `${ip}/issues?state=all&per_page=5`, {
    from: issuesProject,
  });
  if (issues[0]) {
    await capture("issue-view.json", `${ip}/issues/${issues[0].iid}`, { from: issuesProject });
  }
}

main().catch((e) => {
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
});
