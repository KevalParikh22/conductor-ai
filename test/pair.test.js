import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { isolateHome, makeRepo } from './helpers.js';

isolateHome();
const { wantsPair, pickAdversary, adversaryTask, brokenTestFiles, runPair, pairLine } = await import('../src/pair.js');

const git = (dir, args) => { try { return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
const commitAll = (dir, msg) => { git(dir, ['add', '-A']); git(dir, ['commit', '-q', '-m', msg]); };
const cfg = { settings: {}, providers: { codex: { type: 'cli', preset: 'codex' }, kilo: { type: 'openai', model: 'anthropic/claude-sonnet' } } };
const chain = [{ name: 'codex', p: cfg.providers.codex }, { name: 'kilo', p: cfg.providers.kilo }];

test('wantsPair: --pair, the plan field, settings.pair per role; never for test or docs', () => {
  assert.equal(wantsPair('build', { opts: { pair: true } }), true);
  assert.equal(wantsPair('fix', { section: '- **pair:** yes' }), true);
  assert.equal(wantsPair('build', { settings: { pair: ['build'] } }), true);
  assert.equal(wantsPair('fix', { settings: { pair: ['build'] } }), false);
  assert.equal(wantsPair('build', { opts: { pair: false }, section: '**pair:** yes' }), false);
  assert.equal(wantsPair('docs', { opts: { pair: true } }), false);
  assert.equal(wantsPair('test', { opts: { pair: true } }), false);
  assert.equal(wantsPair('build', {}), false);
});

test('the adversary comes from another model family, or pairing is skipped with a reason', () => {
  assert.equal(pickAdversary(cfg, chain, 'codex').name, 'kilo');
  assert.match(pickAdversary(cfg, [chain[0]], 'codex').skip, /another model family/);
  assert.match(adversaryTask('add slugify', '+export const slugify'), /Only add or change test files[\s\S]*add slugify[\s\S]*\+export const slugify/);
});

test('a test file that fails to load is broken, not a found bug', () => {
  assert.deepEqual(brokenTestFiles('test/edge.test.js:3\nSyntaxError: Unexpected token', ['test/edge.test.js', 'test/ok.test.js']), ['test/edge.test.js']);
  assert.deepEqual(brokenTestFiles('Error [ERR_MODULE_NOT_FOUND]: Cannot find module x imported from test/x.test.js', ['test/x.test.js']), ['test/x.test.js']);
  assert.deepEqual(brokenTestFiles('AssertionError: expected 2 got 3 at test/edge.test.js:4', ['test/edge.test.js']), []);
});

function setup() {
  const { dir } = makeRepo({ files: { 'src/a.js': 'export const a = 1;\n' } });
  commitAll(dir, 'impl');
  const impl = { winner: 'codex', model: '', worktree: { id: 'T1', dir, base: 'HEAD~1' } };
  return { dir, impl };
}
const deps = (dir, { adversary, fixer, verifies }) => {
  const calls = [];
  let v = 0;
  return {
    calls,
    dispatchOnce: async (_cfg, o) => { calls.push(o); if (o.role === 'test') adversary(dir); else fixer?.(dir); commitAll(dir, `step ${calls.length}`); return o.role === 'test' ? { winner: 'kilo' } : { winner: 'codex', verify: verifies[v++] }; },
    runVerify: async () => verifies[v++],
    resolveChain: () => chain,
    compactDiff: () => ({ text: '+export const a = 1;' }),
    git,
  };
};

test('the adversary finds nothing: its tests stay and nobody is asked to fix anything', async () => {
  const { dir, impl } = setup();
  const d = deps(dir, { adversary: (w) => fs.writeFileSync(path.join(w, 'test/edge.test.js'), 'ok'), verifies: [{ status: 'PASS' }] });
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  const p = await runPair(cfg, { role: 'build' }, impl, d);
  assert.equal(p.foundNothing, true);
  assert.deepEqual(p.testsAdded, ['test/edge.test.js']);
  assert.equal(d.calls.length, 1, 'only the adversary ran');
  assert.equal(d.calls[0].role, 'test');
  assert.deepEqual(d.calls[0].chain, ['kilo']);
  assert.equal(d.calls[0].continue, true);
  assert.match(pairLine(p), /kilo wrote 1 test file\(s\); found nothing/);
});

test('real failures go back to the implementer once; non-test edits by the adversary are reverted', async () => {
  const { dir, impl } = setup();
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  const d = deps(dir, {
    adversary: (w) => { fs.writeFileSync(path.join(w, 'test/edge.test.js'), 'fails'); fs.writeFileSync(path.join(w, 'src/a.js'), 'export const a = 999;\n'); },
    fixer: (w) => fs.writeFileSync(path.join(w, 'src/a.js'), 'export const a = 2;\n'),
    verifies: [{ status: 'FAIL', tail: 'AssertionError at test/edge.test.js:1' }, { status: 'PASS' }],
  });
  const p = await runPair(cfg, { role: 'build', note: 'orig' }, impl, d);
  assert.deepEqual(p.reverted, ['src/a.js']);
  assert.equal(fs.readFileSync(path.join(dir, 'src/a.js'), 'utf8'), 'export const a = 2;\n', 'the implementer fixed it; the adversary\'s edit was undone first');
  assert.equal(p.fixed, true);
  assert.equal(p.rounds, 1);
  assert.deepEqual(d.calls[1].chain, ['codex']);
  assert.match(d.calls[1].note, /^orig\n\nAn adversary \(kilo\) wrote tests that fail/);
  assert.match(pairLine(p), /1 failed; fixed in round 1 \(1 non-test edit\(s\) reverted\)/);
});

test('still failing after the round is reported; a broken test file is dropped, not blamed', async () => {
  const { dir, impl } = setup();
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  const d = deps(dir, {
    adversary: (w) => { fs.writeFileSync(path.join(w, 'test/broken.test.js'), '(('); fs.writeFileSync(path.join(w, 'test/real.test.js'), 'x'); },
    verifies: [{ status: 'FAIL', tail: 'test/broken.test.js:1\nSyntaxError: Unexpected end\nAssertionError in test/real.test.js' }, { status: 'FAIL', tail: 'AssertionError in test/real.test.js' }, { status: 'FAIL', tail: 'AssertionError in test/real.test.js' }],
  });
  const p = await runPair(cfg, { role: 'fix' }, impl, d);
  assert.deepEqual(p.dropped, ['test/broken.test.js']);
  assert.ok(!fs.existsSync(path.join(dir, 'test/broken.test.js')));
  assert.equal(p.fixed, false);
  assert.match(pairLine(p), /still failing after round 1 \(1 broken test file\(s\) dropped\)/);
});

test('without a worktree, pairing is skipped and says why', async () => {
  const p = await runPair(cfg, { role: 'build' }, { winner: 'codex' }, deps('/nowhere', { adversary: () => {}, verifies: [] }));
  assert.match(p.skipped, /needs a worktree/);
});
