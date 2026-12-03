// The hand-written docs: every relative link resolves, and each doc covers the features it is the place for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const DOCS = ['README.md', 'docs/GUIDE.md', 'docs/ROUTING.md', 'docs/ARCHITECTURE.md'];

test('relative links in the hand-written docs point at files that exist', () => {
  for (const doc of DOCS) {
    const dir = path.dirname(path.join(root, doc));
    for (const [, target] of read(doc).matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const file = decodeURIComponent(target.split('#')[0]);
      if (!file) continue;
      assert.ok(fs.existsSync(path.resolve(dir, file)), `${doc} links to ${target}, which doesn't exist`);
    }
  }
});

test('the architecture notes list every module', () => {
  const arch = read('docs/ARCHITECTURE.md');
  for (const m of ['src/quota.js', 'src/livecatalog.js', 'src/assistant.js', 'src/promptopt.js', 'src/learned.js', 'src/selector.js', 'src/review.js', 'src/swarm.js', 'src/sandbox.js', 'src/notify.js', 'src/handover.js', 'src/replay.js', 'src/playground.js', 'src/workflows.js', 'scripts/ci-review.mjs', 'scripts/ci-fix.mjs']) {
    assert.ok(arch.includes(m), `docs/ARCHITECTURE.md doesn't mention ${m}`);
  }
  for (const [, tool] of read('src/mcp.js').matchAll(/name: '(sanchalak_[a-z_]+)'/g)) assert.ok(arch.includes(tool), `docs/ARCHITECTURE.md doesn't list the MCP tool ${tool}`);
});

test('the README and the guide cover the phase 2 features', () => {
  const readme = read('README.md').toLowerCase();
  for (const w of ['sanchalak help', 'quota', 'playground', 'replay', 'workflow', 'learned', 'swarm', 'sandbox', 'github action', 'hand', 'catalog', 'copilot', 'goose', 'kiro']) assert.ok(readme.includes(w), `README.md doesn't mention "${w}"`);
  const guide = read('docs/GUIDE.md').toLowerCase();
  for (const w of ['sanchalak replay', 'sanchalak playground', 'hand-over', 'swarm', 'learned routing']) assert.ok(guide.includes(w), `docs/GUIDE.md doesn't mention "${w}"`);
  assert.ok(read('docs/ROUTING.md').toLowerCase().includes('learned routing'), 'docs/ROUTING.md doesn\'t mention learned routing');
});
