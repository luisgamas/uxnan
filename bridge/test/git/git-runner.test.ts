import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GIT_NETWORK_TIMEOUT_MS,
  gitEnvFor,
  isNetworkGitCommand,
  isReadOnlyGitCommand,
} from '../../src/git/git-runner.js';

test('isReadOnlyGitCommand: reads skip optional locks, writes do not', () => {
  for (const args of [
    ['status', '--porcelain'],
    ['diff', '--numstat', 'HEAD'],
    ['-C', '/repo', 'rev-parse', '--git-common-dir'],
    ['-c', 'core.quotepath=off', 'log', '-n', '1'],
    ['branch', '--format=%(refname:short)'],
    ['branch', '-r', '--format=%(refname:short)'],
    ['branch', '--show-current'],
    ['worktree', 'list', '--porcelain'],
    ['stash', 'list', '--format=%gd %gs'],
    ['check-ignore', '-z', '--stdin'],
  ]) {
    assert.equal(isReadOnlyGitCommand(args), true, args.join(' '));
  }
  for (const args of [
    ['add', '-A'],
    ['commit', '-m', 'x'],
    ['branch', 'feature'],
    ['branch', '-D', 'feature'],
    ['worktree', 'add', '../wt', 'feature'],
    ['stash', 'push', '--include-untracked'],
    ['checkout', 'main'],
    ['push', 'origin', 'main'],
    [],
  ]) {
    assert.equal(isReadOnlyGitCommand(args), false, args.join(' '));
  }
});

test('isNetworkGitCommand picks the commands that reach a remote', () => {
  assert.equal(isNetworkGitCommand(['push', '-u', 'origin', 'main']), true);
  assert.equal(isNetworkGitCommand(['pull']), true);
  assert.equal(isNetworkGitCommand(['-C', '/r', 'fetch', 'origin']), true);
  assert.equal(isNetworkGitCommand(['status']), false);
  assert.ok(GIT_NETWORK_TIMEOUT_MS > 30_000);
});

test('gitEnvFor never prompts and adds GIT_OPTIONAL_LOCKS only to reads', () => {
  const base = { PATH: '/bin', GIT_INDEX_FILE: '/tmp/idx' };
  const read = gitEnvFor(['status', '--porcelain'], base);
  assert.equal(read['GIT_TERMINAL_PROMPT'], '0');
  assert.equal(read['GIT_OPTIONAL_LOCKS'], '0');
  assert.equal(read['GIT_INDEX_FILE'], '/tmp/idx', 'a caller env is kept');
  assert.equal(read['PATH'], '/bin');
  const write = gitEnvFor(['add', '-A'], base);
  assert.equal(write['GIT_TERMINAL_PROMPT'], '0');
  assert.equal(write['GIT_OPTIONAL_LOCKS'], undefined);
});
