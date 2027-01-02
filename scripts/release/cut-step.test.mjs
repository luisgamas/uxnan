/**
 * Runs the tagging step of `release.yml` itself, with `git`, `npm`, `node` and
 * `sleep` stood in for. It is bash inside YAML, and its unhappy path — npm never
 * serving the shared that was just tagged — went wrong twice on real releases.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const WORKFLOW = fileURLToPath(new URL('../../.github/workflows/release.yml', import.meta.url));

/** The `run: |` script of the step called [name]. */
function stepScript(name) {
  const lines = readFileSync(WORKFLOW, 'utf8').split(/\r?\n/);
  const step = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  const run = lines.findIndex((line, index) => index > step && line.trim() === 'run: |');
  assert.ok(step >= 0 && run > step, `step not found: ${name}`);
  const indent = lines[run].indexOf('run:') + 2;
  const body = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== '' && line.search(/\S/) < indent) break;
    body.push(line.slice(indent));
  }
  return body.join('\n');
}

/** Cuts shared, bridge and desktop while npm answers [served] for shared. */
function cut(served) {
  const dir = mkdtempSync(join(tmpdir(), 'uxnan-cut-'));
  try {
    const stub = (name, body) => {
      writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
      chmodSync(join(dir, name), 0o755);
    };
    stub('git', '[ "$1" = push ] && echo "$3" >> pushed; [ "$1" = rev-list ] && echo 1; exit 0');
    stub('npm', `echo ${served}`);
    stub('node', 'exit 0');
    stub('sleep', 'exit 0');
    const planned = (id, waitFor = null) => ({
      id,
      version: '0.0.2',
      tag: `${id}-v0.0.2`,
      waitFor,
    });
    const cuts = [planned('shared', '@uxnan/shared'), planned('bridge'), planned('desktop')];
    writeFileSync(join(dir, 'plan.json'), JSON.stringify({ channel: 'stable', cuts }));
    execFileSync('bash', ['-c', stepScript('Cut each component, in order')], {
      cwd: dir,
      stdio: 'pipe',
      env: {
        PATH: `${dir}${delimiter}${process.env.PATH}`,
        DRY_RUN: 'false',
        HAS_APP: 'true',
        GITHUB_OUTPUT: join(dir, 'output'),
        GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      },
    });
    assert.equal(existsSync(join(dir, '.npm-never-served')), false);
    return {
      pushed: readFileSync(join(dir, 'pushed'), 'utf8').trim().split('\n'),
      output: readFileSync(join(dir, 'output'), 'utf8').trim().split('\n'),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The step only ever runs on ubuntu.
describe('the tagging step', { skip: process.platform === 'win32' }, () => {
  it('tags every component once npm serves the shared it cut', () => {
    const { pushed, output } = cut('0.0.2');
    assert.deepEqual(pushed, ['shared-v0.0.2', 'bridge-v0.0.2', 'desktop-v0.0.2']);
    assert.deepEqual(output, ['bumps=1']);
  });

  it('tags nothing after a shared npm never served, and still reports the bump', () => {
    const { pushed, output } = cut('0.0.1');
    assert.deepEqual(pushed, ['shared-v0.0.2']);
    assert.deepEqual(output, ['bumps=1', 'npm_failed=@uxnan/shared@0.0.2']);
  });
});
