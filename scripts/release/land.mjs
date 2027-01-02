#!/usr/bin/env node
/**
 * `node scripts/release/land.mjs <pr>` — waits until the bump pull request may
 * merge. Exits 0 once every `verify` check on it passed, 1 when it must stay
 * open, saying why. It never merges: the workflow does, as the release app.
 *
 * Only `verify`, never every check on the commit: the release build reports onto
 * the same SHA (the tag points at it), and its macOS leg may fail on purpose.
 *
 * It waits as long as GitHub's queue takes. Twenty minutes were not enough when
 * no macOS runner was free (bridge 0.0.60 + desktop 0.0.96), and giving up green
 * left the pull request open with nothing saying so. A check GitHub cancelled —
 * it gives up on a job no runner takes — proved nothing, so it is run again
 * rather than counted as passed.
 *
 * Reads and re-runs with `GH_TOKEN` = the job's own token (`checks: read`,
 * `actions: write`): the app's expires after an hour, before a slow queue does.
 */

import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

/** How long to wait for the checks, and how often to look. */
export const WAIT_MS = 4 * 60 * 60 * 1000;
export const POLL_MS = 60 * 1000;
/** How many times one check is run again after GitHub cancelled it. */
export const MAX_RERUNS = 2;

const PASSED = new Set(['success', 'skipped', 'neutral']);

/**
 * What the checks say, as GitHub lists them (`{ id, name, status, conclusion }`,
 * the latest run of each). `wait` also when there is none: every bump touches
 * files a CI workflow verifies, so none yet means not started, never "nothing to
 * verify". `rerun` names the cancelled ones to run again; `reruns` counts, by
 * name, how often each was.
 *
 * @returns {{ do: 'merge' | 'wait' | 'rerun' | 'refuse', checks: object[] }}
 */
export function decide(checkRuns, reruns = new Map()) {
  const verify = checkRuns.filter((check) => check.name.startsWith('verify'));
  const ended = verify.filter((check) => check.status === 'completed');
  const cancelled = ended.filter((check) => check.conclusion === 'cancelled');
  const again = cancelled.filter((check) => (reruns.get(check.name) ?? 0) < MAX_RERUNS);

  const refused = ended.filter((check) => !PASSED.has(check.conclusion) && !again.includes(check));
  if (refused.length > 0) return { do: 'refuse', checks: refused };
  if (again.length > 0) return { do: 'rerun', checks: again };
  const pending = verify.filter((check) => check.status !== 'completed');
  if (verify.length === 0 || pending.length > 0) return { do: 'wait', checks: pending };
  return { do: 'merge', checks: verify };
}

const named = (checks) => checks.map((check) => `${check.name} (${check.conclusion})`).join(', ');

/**
 * Looks until the checks settle. `read` lists them, `rerun` starts one again and
 * returns whether GitHub took it: it refuses while the rest of that CI run is
 * still going, so the next look asks again. A read that fails is looked at again
 * too, and is never taken for an answer.
 */
export async function waitForChecks({
  read,
  rerun,
  pause = sleep,
  now = Date.now,
  log = console.log,
}) {
  const until = now() + WAIT_MS;
  const reruns = new Map();
  let last = 'no verify check has started';
  while (now() < until) {
    try {
      const next = decide(await read(), reruns);
      if (next.do === 'merge') {
        return { merge: true, why: `${next.checks.length} verify check(s) passed` };
      }
      if (next.do === 'refuse') return { merge: false, why: `not passed: ${named(next.checks)}` };
      if (next.do === 'rerun') {
        last = `cancelled by GitHub: ${next.checks.map((check) => check.name).join(', ')}`;
        for (const check of next.checks) {
          if (!(await rerun(check))) continue;
          reruns.set(check.name, (reruns.get(check.name) ?? 0) + 1);
          log(`${check.name} was cancelled: running it again`);
        }
      } else if (next.checks.length > 0) {
        last = `still waiting for ${next.checks.map((check) => check.name).join(', ')}`;
        log(last);
      }
    } catch (error) {
      last = `could not read the checks: ${error.message.split('\n')[0]}`;
      log(last);
    }
    await pause(POLL_MS);
  }
  return { merge: false, why: `gave up after ${WAIT_MS / 3_600_000} hours: ${last}` };
}

function gh(...args) {
  return execFileSync('gh', ['api', ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function main() {
  const pr = process.argv[2];
  const repo = process.env.GITHUB_REPOSITORY;
  if (!/^\d+$/.test(pr ?? '') || !repo) {
    console.error('usage: GITHUB_REPOSITORY=owner/repo land.mjs <pull request number>');
    process.exit(2);
  }
  const { merge, why } = await waitForChecks({
    read: () => {
      const { head } = JSON.parse(gh(`repos/${repo}/pulls/${pr}`));
      const pages = gh(
        `repos/${repo}/commits/${head.sha}/check-runs?per_page=100`,
        '--paginate',
        '--slurp',
      );
      return JSON.parse(pages).flatMap((page) => page.check_runs);
    },
    // A check run made by Actions has its job's id.
    rerun: (check) => {
      try {
        gh('--method', 'POST', `repos/${repo}/actions/jobs/${check.id}/rerun`);
        return true;
      } catch {
        return false;
      }
    },
  });
  if (merge) {
    console.log(`::notice::#${pr}: ${why} — merging.`);
    return;
  }
  console.log(
    `::error::#${pr} stays open — ${why}. The release already shipped from its tag; only main is behind. Once its verify checks pass, re-run this job or merge it by hand.`,
  );
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
