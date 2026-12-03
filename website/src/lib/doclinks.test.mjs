import assert from 'node:assert/strict';
import test from 'node:test';
import doclinks from './doclinks.mjs';

function rewrite(source, url) {
  const tree = { type: 'root', children: [{ type: 'link', url }] };
  doclinks({ base: '/conductor-ai' })(tree, { history: [source] });
  return tree.children[0].url;
}

test('rewrites case-insensitive links within docs and keeps anchors', () => {
  assert.equal(rewrite('/repo/docs/GUIDE.md', 'GUIDE.md#setup'), '/conductor-ai/docs/guide/#setup');
});

test('resolves parent-relative links within docs', () => {
  assert.equal(rewrite('/repo/docs/providers/groq.md', '../PROVIDERS.md'), '/conductor-ai/docs/providers/');
});

test('sends markdown files outside docs to the phase2 GitHub branch', () => {
  assert.equal(rewrite('/repo/docs/GUIDE.md', '../README.md'), 'https://github.com/KevalParikh22/conductor-ai/blob/phase2/README.md');
});

test('external links stay; other repository files go to GitHub (blob for files, tree for folders)', () => {
  assert.equal(rewrite('/repo/docs/GUIDE.md', 'https://example.com'), 'https://example.com');
  assert.equal(rewrite('/repo/docs/GUIDE.md', 'ci/sanchalak-fix.yml'), 'https://github.com/KevalParikh22/conductor-ai/blob/phase2/docs/ci/sanchalak-fix.yml');
  assert.equal(rewrite('/repo/docs/BENCHMARK.md', '../bench/b2/'), 'https://github.com/KevalParikh22/conductor-ai/tree/phase2/bench/b2');
});
