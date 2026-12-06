/**
 * A conversation closed while its bridge could not hear it: kept, dated, and
 * replaced by a newer decision on the same conversation — never lost.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_DECISION_AGE_MS,
  decisionAge,
  forgetDecision,
  pendingDecisions,
  recordDecision,
} from './chatDecisions';

beforeEach(() => localStorage.clear());

describe('chat decisions', () => {
  it('keeps a close per machine, oldest first, until the bridge has it', () => {
    recordDecision('local', { threadId: 'b', kind: 'close', at: 20 });
    recordDecision('local', { threadId: 'a', kind: 'close', at: 10 });
    recordDecision('ssh:h1', { threadId: 'c', kind: 'close', at: 5 });
    expect(pendingDecisions('local').map((d) => d.threadId)).toEqual(['a', 'b']);
    expect(pendingDecisions('ssh:h1').map((d) => d.threadId)).toEqual(['c']);
    forgetDecision('local', 'a');
    expect(pendingDecisions('local').map((d) => d.threadId)).toEqual(['b']);
    forgetDecision('local', 'b');
    forgetDecision('ssh:h1', 'c');
    expect(localStorage.getItem('uxnan.chat.decisions')).toBeNull();
  });

  it('lets a newer decision on the same conversation replace the older one', () => {
    recordDecision('local', { threadId: 'a', kind: 'close', at: 10 });
    recordDecision('local', { threadId: 'a', kind: 'close', at: 30 });
    expect(pendingDecisions('local')).toEqual([{ threadId: 'a', kind: 'close', at: 30 }]);
  });

  it('ignores what it cannot read', () => {
    localStorage.setItem('uxnan.chat.decisions', '{"local":[{"threadId":1},{"threadId":"x","kind":"close","at":2}]}');
    expect(pendingDecisions('local')).toEqual([{ threadId: 'x', kind: 'close', at: 2 }]);
    localStorage.setItem('uxnan.chat.decisions', 'not json');
    expect(pendingDecisions('local')).toEqual([]);
  });

  it('sends an age the bridge accepts: never negative, at most a year', () => {
    expect(decisionAge(100, 150)).toBe(50);
    expect(decisionAge(200, 150)).toBe(0);
    expect(decisionAge(0, MAX_DECISION_AGE_MS * 3)).toBe(MAX_DECISION_AGE_MS);
  });
});
