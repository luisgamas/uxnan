import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { MAX_RERUNS, POLL_MS, WAIT_MS, decide, waitForChecks } from './land.mjs';

let ids = 0;
/** A check as GitHub lists it: still going without a conclusion. */
function check(name, conclusion = null) {
  const status = conclusion === null ? 'queued' : 'completed';
  return { id: ++ids, name, status, conclusion };
}
const linux = (conclusion) => check('verify / verify (ubuntu-latest)', conclusion);
const mac = (conclusion) => check('verify / verify (macos-15)', conclusion);

/** Runs the wait on a fake clock; `looks` answers each read, the last repeated. */
async function wait(looks, rerun = () => true) {
  let clock = 0;
  let look = 0;
  const reran = [];
  const result = await waitForChecks({
    read: () => {
      const answer = looks[Math.min(look++, looks.length - 1)];
      if (answer instanceof Error) throw answer;
      return answer;
    },
    rerun: (target) => {
      const taken = rerun(target);
      if (taken) reran.push(target.id);
      return taken;
    },
    pause: async (ms) => void (clock += ms),
    now: () => clock,
    log: () => {},
  });
  return { ...result, clock, reran };
}

describe('decide', () => {
  it('merges only once every verify check passed', () => {
    assert.equal(decide([linux('success'), mac('success')]).do, 'merge');
    assert.equal(decide([linux('success'), mac('skipped')]).do, 'merge');
    assert.equal(decide([linux('success'), mac()]).do, 'wait');
  });

  it('never takes "no check yet" for "nothing to verify"', () => {
    assert.equal(decide([]).do, 'wait');
    assert.equal(decide([check('notes', 'success')]).do, 'wait');
  });

  it('leaves the release build on the same commit out of it', () => {
    const build = check('build (macos-15)', 'failure');
    assert.equal(decide([linux('success'), build, check('host-engine')]).do, 'merge');
  });

  it('refuses at once on a check that did not pass', () => {
    for (const conclusion of ['failure', 'timed_out', 'action_required', 'stale']) {
      assert.equal(decide([linux(conclusion), mac()]).do, 'refuse', conclusion);
    }
  });

  it('runs a cancelled check again, and refuses once that is used up', () => {
    const cancelled = mac('cancelled');
    assert.deepEqual(decide([linux('success'), cancelled]), { do: 'rerun', checks: [cancelled] });
    const used = new Map([[cancelled.name, MAX_RERUNS]]);
    assert.equal(decide([linux('success'), cancelled], used).do, 'refuse');
  });
});

describe('waitForChecks', () => {
  it('outlasts a macOS queue longer than the old twenty minutes', async () => {
    const queued = Array.from({ length: 90 }, () => [linux('success'), mac()]);
    const result = await wait([...queued, [linux('success'), mac('success')]]);
    assert.equal(result.merge, true);
    assert.equal(result.clock, 90 * POLL_MS);
  });

  it('is not merged when the checks never end', async () => {
    const result = await wait([[linux('success'), mac()]]);
    assert.equal(result.merge, false);
    assert.match(result.why, /still waiting for verify \/ verify \(macos-15\)/);
    assert.ok(result.clock >= WAIT_MS);
  });

  it('never merges on a read that failed', async () => {
    const down = new Error('HTTP 502');
    assert.equal((await wait([down])).merge, false);
    assert.equal((await wait([down, down, [linux('success')]])).merge, true);
  });

  it('asks again for a re-run GitHub refused while the CI run was going', async () => {
    const cancelled = [linux(), mac('cancelled')];
    let asked = 0;
    const result = await wait(
      [
        cancelled,
        cancelled,
        cancelled,
        [linux('success'), mac()],
        [linux('success'), mac('success')],
      ],
      () => ++asked === 3,
    );
    assert.equal(result.merge, true);
    assert.equal(result.reran.length, 1);
  });

  it('stops after re-running a check that keeps being cancelled', async () => {
    const looks = Array.from({ length: 6 }, () => [linux('success'), mac('cancelled')]);
    const result = await wait(looks);
    assert.equal(result.merge, false);
    assert.equal(result.reran.length, MAX_RERUNS);
  });
});
