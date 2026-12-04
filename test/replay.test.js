import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { replaySpec, compareRow, formatCompare, replay } from '../src/replay.js';
import { runsDir } from '../src/runs.js';

function fixture({ task = 'T1', plan = 'docs/plan.md', planText = '### T1: task\n- **role:** build\n', summary = {} } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sanchalak-replay-'));
  fs.mkdirSync(path.dirname(path.join(root, plan)), { recursive: true });
  fs.writeFileSync(path.join(root, plan), planText);
  const dir = path.join(runsDir(root), '20261203-build-T1');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ role: 'build', plan, task, worktree: { base: 'abc123' }, ...summary }));
  return root;
}

test('replay spec reads plan task and starting commit from run folder', () => {
  const root = fixture();
  try { assert.deepEqual(replaySpec(root, '20261203-build-T1'), { role: 'build', plan: 'docs/plan.md', task: 'T1', start: 'abc123', run: '20261203-build-T1' }); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('replay refuses runs without a plan task and missing plan tasks', () => {
  const root = fixture({ summary: { plan: null, task: null } });
  try { assert.throws(() => replaySpec(root, '20261203'), /no plan task to replay/); }
  finally { fs.rmSync(root, { recursive: true, force: true }); }
  const missing = fixture({ planText: '### T2: other\n- **role:** build\n' });
  try { assert.throws(() => replaySpec(missing, '20261203'), /task "T1" not found/); }
  finally { fs.rmSync(missing, { recursive: true, force: true }); }
});

test('comparison rows fill columns and table columns align', () => {
  const row = compareRow('', { role: 'build', attempts: [], changed: [] }, { label: 'original' });
  assert.deepEqual(row, { label: 'original', outcome: 'failed', verify: '-', accept: '-', files: 0, lines: '-', seconds: '-', tokens: '-', cost: '-', branch: '-' });
  const formatted = formatCompare([row, { ...row, label: 'provider', outcome: 'done' }]);
  const lines = formatted.split('\n');
  assert.equal(lines[1].indexOf('failed'), lines[2].indexOf('done'));
});

test('replay dispatches each provider in order with isolated replacement worktrees', async () => {
  const root = fixture();
  const calls = [];
  try {
    const rows = await replay({ root }, '20261203', ['alpha', 'beta'], { dispatch: async (_cfg, opts) => {
      calls.push(opts);
      return { role: opts.role, winner: opts.provider, attempts: [], changed: [], verify: { status: 'PASS' }, worktree: { branch: opts.worktreeId } };
    } });
    assert.deepEqual(rows.map((r) => r.label), ['original', 'alpha', 'beta']);
    assert.deepEqual(calls.map((c) => [c.role, c.planPath, c.taskId, c.provider, c.chain, c.worktree, c.worktreeId, c.replace, c.startAt]), [
      ['build', 'docs/plan.md', 'T1', 'alpha', ['alpha'], true, 'T1-replay-alpha', true, 'abc123'],
      ['build', 'docs/plan.md', 'T1', 'beta', ['beta'], true, 'T1-replay-beta', true, 'abc123'],
    ]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a run that did not record its starting commit is not replayed from today\'s code', async () => {
  const { makeRepo } = await import('./helpers.js');
  const { dir } = makeRepo({ files: { 'docs/plan/p.md': '# Plan\n\n### T1: x\n- **role:** build\n' } });
  const runs = path.join(dir, '.sanchalak', 'runs', '20261203-000000-build-T1');
  fs.mkdirSync(runs, { recursive: true });
  fs.writeFileSync(path.join(runs, 'summary.json'), JSON.stringify({ role: 'build', plan: 'docs/plan/p.md', task: 'T1' }));
  assert.throws(() => replaySpec(dir, '20261203-000000'), /did not record the commit it started from/);
  fs.writeFileSync(path.join(runs, 'summary.json'), JSON.stringify({ role: 'build', plan: 'docs/plan/p.md', task: 'T1', base: { head: 'abc1234' } }));
  assert.equal(replaySpec(dir, '20261203-000000').start, 'abc1234');
});
