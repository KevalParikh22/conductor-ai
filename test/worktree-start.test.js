import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome, makeRepo, fakeBins } from './helpers.js';

isolateHome();
fakeBins({ 'agent-start': `fs.mkdirSync('src',{recursive:true}); fs.writeFileSync('src/result.js','done'); console.log('## RESULT: DONE\\n## Files changed\\n- src/result.js\\n');` });

const { loadConfig } = await import('../src/config.js');
const { dispatch } = await import('../src/core.js');
const { createWorktree, removeWorktree } = await import('../src/worktree.js');

test('createWorktree starts from the requested commit and defaults to HEAD', () => {
  const { dir, git } = makeRepo({ files: { 'value.txt': 'old' } });
  const old = git('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(dir, 'value.txt'), 'new');
  git('add', 'value.txt'); git('commit', '-qm', 'new value');
  const current = git('rev-parse', 'HEAD').trim();

  const fromOld = createWorktree(dir, 'old-start', { start: old, links: [] });
  assert.equal(fromOld.base, old);
  assert.equal(fs.readFileSync(path.join(fromOld.dir, 'value.txt'), 'utf8'), 'old');
  const fromHead = createWorktree(dir, 'head-start', { links: [] });
  assert.equal(fromHead.base, current);
  assert.equal(fs.readFileSync(path.join(fromHead.dir, 'value.txt'), 'utf8'), 'new');
  removeWorktree(dir, 'old-start', { force: true });
  removeWorktree(dir, 'head-start', { force: true });
});

test('dispatch starts its worktree at startAt and records that base', async () => {
  const { dir, git } = makeRepo({ files: { 'value.txt': 'old', 'docs/plan/p.md': '# Plan\n\n### T1: task\n- **role:** build\n- **files:** `src/result.js`\n' } });
  const startAt = git('rev-parse', 'HEAD').trim();
  fs.writeFileSync(path.join(dir, 'value.txt'), 'new');
  git('add', 'value.txt'); git('commit', '-qm', 'new value');
  const current = git('rev-parse', 'HEAD').trim();
  assert.notEqual(startAt, current);
  const cfg = loadConfig(dir);
  cfg.providers = { ...cfg.providers, 'agent-start': { type: 'cli', enabled: true, bin: 'agent-start', write: ['{promptFile}'] } };
  cfg.roles = { ...cfg.roles, build: ['agent-start'] };
  cfg.settings = { ...cfg.settings, planGate: false };
  const summary = await dispatch(cfg, { role: 'build', planPath: 'docs/plan/p.md', taskId: 'T1', worktree: true, startAt, chain: ['agent-start'] });
  assert.equal(summary.worktree.base, startAt.slice(0, 7));
  assert.equal(fs.readFileSync(path.join(summary.worktree.dir, 'value.txt'), 'utf8'), 'old');
  assert.equal(fs.readFileSync(path.join(summary.worktree.dir, 'src/result.js'), 'utf8'), 'done');
  removeWorktree(dir, 'T1', { force: true });
});

test('a start that is not a commit, or looks like an option, is refused before git sees it', async () => {
  const { makeRepo } = await import('./helpers.js');
  const { createWorktree } = await import('../src/worktree.js');
  const { dir } = makeRepo();
  assert.throws(() => createWorktree(dir, 'bad-1', { start: '--orphan' }), /"--orphan" is not a commit/);
  assert.throws(() => createWorktree(dir, 'bad-2', { start: 'nope' }), /"nope" is not a commit/);
});
