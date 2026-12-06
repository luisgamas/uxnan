import { describe, expect, it } from 'vitest';
import {
  belongsElsewhere,
  classifyProjectInput,
  githubCloneDestination,
  itemBranch,
  parseGitHubRepositoryInput,
  parseItemReference,
  rankItemSearch,
} from './input';

describe('project and item input', () => {
  it.each([
    ['owner/repo', 'owner/repo'],
    ['https://github.com/owner/repo', 'owner/repo'],
    ['https://github.com/owner/repo.git', 'owner/repo'],
    ['git@github.com:owner/repo.git', 'owner/repo'],
    ['ssh://git@github.com/owner/repo.git', 'owner/repo'],
  ])('recognizes repository input %s', (input, expected) => {
    expect(parseGitHubRepositoryInput(input)?.fullPath).toBe(expected);
  });

  it.each([
    '',
    'owner',
    'https://example.com/owner/repo',
    'https://github.com/owner/repo/issues/2',
    'owner/repo/extra',
  ])('rejects unsupported repository input %s', (input) => {
    expect(parseGitHubRepositoryInput(input)).toBeNull();
  });

  it('parses scoped numbers and full item URLs on every provider', () => {
    expect(parseItemReference('#42', 'workItem')).toEqual({ kind: 'workItem', number: 42 });
    expect(parseItemReference('42')).toEqual({ kind: null, number: 42 });
    expect(parseItemReference('https://github.com/acme/app/pull/7', 'change')).toEqual({
      kind: 'change',
      number: 7,
      host: 'github.com',
      fullPath: 'acme/app',
    });
    expect(parseItemReference('PR #8')).toEqual({ kind: 'change', number: 8 });
    expect(parseItemReference('MR !8')).toEqual({ kind: 'change', number: 8 });
    expect(parseItemReference('Issue 9')).toEqual({ kind: 'workItem', number: 9 });
    // GitLab's notation: `!n` is a merge request, URLs keep every group level.
    expect(parseItemReference('!12')).toEqual({ kind: 'change', number: 12 });
    expect(
      parseItemReference('https://gitlab.com/group/sub/app/-/merge_requests/12', 'change'),
    ).toEqual({ kind: 'change', number: 12, host: 'gitlab.com', fullPath: 'group/sub/app' });
    expect(parseItemReference('https://git.acme.dev:8443/team/app/-/issues/3')).toEqual({
      kind: 'workItem',
      number: 3,
      host: 'git.acme.dev:8443',
      fullPath: 'team/app',
    });
  });

  it('ranks numeric, hash, bang, and text searches predictably', () => {
    const item = {
      number: 42,
      title: 'Improve project import',
      author: 'developer',
      meta: 'feature/import → main',
      branch: 'feature/import',
    };

    expect(rankItemSearch(item, '42', 'change')).toBe(0);
    expect(rankItemSearch(item, '#42', 'change')).toBe(0);
    expect(rankItemSearch(item, '!42', 'change')).toBe(0);
    expect(rankItemSearch(item, '#', 'change')).toBe(1);
    expect(rankItemSearch(item, '!', 'change')).toBe(1);
    expect(rankItemSearch(item, 'project developer', 'change')).toBe(1);
    expect(rankItemSearch(item, 'missing', 'change')).toBeNull();
  });

  it('rejects the wrong item kind, a non-item URL, and an invalid number', () => {
    expect(parseItemReference('https://github.com/acme/app/issues/7', 'change')).toBeNull();
    expect(parseItemReference('https://gitlab.com/a/b/-/issues/7', 'change')).toBeNull();
    expect(parseItemReference('!7', 'workItem')).toBeNull();
    expect(parseItemReference('https://example.com/acme/app/tree/7')).toBeNull();
    expect(parseItemReference('file:///acme/app/pull/7')).toBeNull();
    expect(parseItemReference('#0', 'workItem')).toBeNull();
  });

  it('tells a pasted URL from another repository apart from this one', () => {
    const here = { host: 'gitlab.com', fullPath: 'group/sub/app' };
    const same = parseItemReference('https://gitlab.com/Group/Sub/App/-/merge_requests/1')!;
    const other = parseItemReference('https://gitlab.com/group/other/-/merge_requests/1')!;
    const elsewhere = parseItemReference('https://github.com/group/sub/pull/1')!;
    expect(belongsElsewhere(same, here)).toBe(false);
    expect(belongsElsewhere(other, here)).toBe(true);
    expect(belongsElsewhere(elsewhere, here)).toBe(true);
    expect(belongsElsewhere(parseItemReference('#4')!, here)).toBe(false);
  });

  it('builds native-looking clone destinations', () => {
    expect(githubCloneDestination('C:\\Code', 'app')).toBe('C:\\Code\\app');
    expect(githubCloneDestination('/srv/code/', 'app')).toBe('/srv/code/app');
  });

  it('derives worktree branches from item identity', () => {
    expect(itemBranch('change', 42, 'Ignored title', 'feature/import')).toBe('feature/import');
    expect(itemBranch('workItem', 17, 'Fix the login!')).toBe('17-fix-the-login');
    expect(itemBranch('workItem', 18, '✨')).toBe('issue-18');
  });

  it.each([
    ['team/sample', 'github'],
    ['https://github.com/team/sample', 'github'],
    ['C:\\Code\\sample', 'local'],
    ['/srv/code/sample', 'local'],
    ['./sample', 'local'],
    ['', 'unknown'],
  ])('classifies project input %s as %s', (input, expected) => {
    expect(classifyProjectInput(input)).toBe(expected);
  });
});
