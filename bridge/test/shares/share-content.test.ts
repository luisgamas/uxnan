import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShareSource, renderMarkdownPage } from '../../src/shares/share-content.js';
import { httpsOrigin } from '../../src/shares/share-service.js';
import { VIEW_BOOTSTRAP } from '../../src/views/view-bootstrap.js';

test('parseShareSource takes a view id or a file in an absolute folder', () => {
  assert.deepEqual(parseShareSource({ viewId: 'a'.repeat(32) }), {
    kind: 'view',
    viewId: 'a'.repeat(32),
  });
  assert.deepEqual(parseShareSource({ path: 'docs/a.md', cwd: '/tmp/p' }), {
    kind: 'file',
    path: 'docs/a.md',
    cwd: '/tmp/p',
  });
  for (const bad of [
    null,
    [],
    'x',
    { viewId: 'A'.repeat(32) },
    { path: 'a.md' },
    { path: '', cwd: '/x' },
  ]) {
    assert.throws(() => parseShareSource(bad), JSON.stringify(bad));
  }
});

test('renderMarkdownPage draws GitHub-flavored Markdown under the view policy and bootstrap', () => {
  const page = renderMarkdownPage('# Title\n\n- [x] done\n\n`code`', VIEW_BOOTSTRAP);
  assert.ok(page.startsWith('<!doctype html><meta http-equiv="Content-Security-Policy"'));
  assert.match(page, /<h1>Title<\/h1>/);
  assert.match(page, /type="checkbox"/);
  assert.match(page, /<code>code<\/code>/);
  assert.ok(page.includes('window.__uxnanHost'));
});

test('httpsOrigin turns a relay URL into the origin its links use', () => {
  assert.equal(
    httpsOrigin('wss://uxnan-relay.demo.workers.dev'),
    'https://uxnan-relay.demo.workers.dev',
  );
  assert.equal(httpsOrigin('ws://127.0.0.1:8787/'), 'http://127.0.0.1:8787');
});
