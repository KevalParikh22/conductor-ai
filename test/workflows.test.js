import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sanchalak-workflows-'));
process.env.SANCHALAK_HOME = path.join(temp, 'global');
const { BUILTIN_WORKFLOWS, validateWorkflow, listWorkflows, loadWorkflow, saveWorkflow, removeWorkflow, fillTemplate, runWorkflow } = await import('../src/workflows.js');
const root = path.join(temp, 'project');
fs.mkdirSync(root, { recursive: true });
const wf = (name, task = '{{task}}') => ({ name, description: `${name} workflow`, steps: [{ role: 'build', task }, { role: 'test', task: 'review {{previous}}', review: true }, { role: 'test', task: 'check' }] });

test('fills task, files, and previous template variables', () => {
  assert.equal(fillTemplate('{{task}}: {{files}} / {{previous}}', { task: 'ship', files: 'a.js, b.js', previous: 'done' }), 'ship: a.js, b.js / done');
  assert.equal(fillTemplate('{{task}}/{{files}}/{{previous}}', {}), '//');
});

test('runs ordered steps on one worktree and passes review mode', async () => {
  const calls = [], events = [];
  const report = path.join(root, 'report.md');
  fs.writeFileSync(report, '## RESULT: DONE\n## Notes\n- preserved context\n## Other\nignored');
  const result = await runWorkflow({ root }, wf('chain'), { task: 'add feature', files: ['src/a.js'] }, {
    onEvent: (e) => events.push(e),
    dispatch: async (_cfg, opts) => {
      calls.push(opts);
      return { winner: 'codex-cli', status: '## RESULT: DONE', report: 'report.md', worktree: { branch: 'sanchalak/chain' } };
    },
  });
  assert.equal(calls[0].worktree, true);
  assert.equal(calls[0].continue, false);
  assert.equal(calls[1].worktree, false);
  assert.equal(calls[1].continue, true);
  assert.equal(calls[1].worktreeId, calls[0].worktreeId);
  assert.equal(calls[1].review, true);
  assert.equal(calls[1].task, 'review - preserved context');
  assert.deepEqual(result.steps.map((s) => s.status), ['done', 'done', 'done']);
  assert.equal(result.branch, 'sanchalak/chain');
  assert.equal(events.length, 6);
});

test('a failed step stops the workflow and skips remaining steps', async () => {
  let calls = 0;
  const result = await runWorkflow({ root }, wf('stop'), { task: 'do it' }, {
    dispatch: async () => (++calls === 2 ? { winner: null } : { winner: 'codex-cli', status: '## RESULT: DONE' }),
  });
  assert.equal(calls, 2);
  assert.deepEqual(result.steps.map((s) => s.status), ['done', 'failed', 'skipped']);
});

test('project workflows override global workflows, which override built-ins', () => {
  const builtin = BUILTIN_WORKFLOWS[0];
  const globalVersion = { ...builtin, description: 'global copy' };
  const projectVersion = { ...builtin, description: 'project copy' };
  saveWorkflow(root, globalVersion, { scope: 'global' });
  assert.equal(listWorkflows(root).find((x) => x.name === builtin.name).description, 'global copy');
  saveWorkflow(root, projectVersion, { scope: 'project' });
  assert.equal(listWorkflows(root).find((x) => x.name === builtin.name).description, 'project copy');
  assert.deepEqual(loadWorkflow(root, builtin.name), projectVersion);
});

test('validates role, step-count boundaries, and workflow name', () => {
  assert.match(validateWorkflow({ ...wf('bad-role'), steps: [{ role: 'nope', task: 'x' }] }).join(' '), /role must be build, fix, test, docs/);
  assert.match(validateWorkflow({ ...wf('zero'), steps: [] }).join(' '), /1 to 8/);
  assert.match(validateWorkflow({ ...wf('many'), steps: Array(9).fill({ role: 'build', task: 'x' }) }).join(' '), /1 to 8/);
  assert.match(validateWorkflow(wf('Bad_Name')).join(' '), /name/);
  assert.deepEqual(validateWorkflow(wf('valid')), []);
});

test('save refuses invalid workflows and built-ins cannot be removed', () => {
  assert.throws(() => saveWorkflow(root, wf('../bad')), /invalid workflow/);
  assert.throws(() => removeWorkflow(root, BUILTIN_WORKFLOWS[0].name), /built in/);
});

test('load and remove saved workflow', () => {
  saveWorkflow(root, wf('temporary'));
  assert.equal(loadWorkflow(root, 'temporary').name, 'temporary');
  assert.equal(removeWorkflow(root, 'temporary').source, 'project');
  assert.throws(() => loadWorkflow(root, 'temporary'), /no workflow/);
});

test('each run gets its own worktree, steps pass their provider and files, and the built-ins are the planned ones', async () => {
  const ids = [];
  const flow = { name: 'twice', description: 'x', steps: [{ role: 'build', task: '{{task}}', provider: 'kilo-free', files: ['src/x.js'] }] };
  for (let i = 0; i < 2; i++) {
    await runWorkflow({ root }, flow, { task: 't', files: ['src/a.js'] }, { dispatch: async (_c, o) => { ids.push(o); return { winner: 'kilo-free', status: '## RESULT: DONE' }; } });
    await new Promise((r) => setTimeout(r, 1100));
  }
  assert.notEqual(ids[0].worktreeId, ids[1].worktreeId);
  assert.match(ids[0].worktreeId, /^wf-twice-/);
  assert.equal(ids[0].provider, 'kilo-free');
  assert.deepEqual(ids[0].files, ['src/x.js']);
  assert.deepEqual(BUILTIN_WORKFLOWS.map((w) => w.name), ['build-test', 'fix-test', 'build-test-docs']);
  for (const w of BUILTIN_WORKFLOWS) assert.deepEqual(validateWorkflow(w), [], w.name);
});

test('a step whose checks failed is not done, even though a worker answered', async () => {
  const result = await runWorkflow({ root }, { name: 'checks', description: 'x', steps: [{ role: 'build', task: 'a' }, { role: 'test', task: 'b' }] }, { task: 't' }, {
    dispatch: async () => ({ winner: 'codex-cli', status: '## RESULT: DONE', verify: { status: 'FAIL' } }),
  });
  assert.deepEqual(result.steps.map((x) => x.status), ['failed', 'skipped']);
  assert.equal(result.steps[0].outcome, 'verify-failed');
});
