// Workflows: reusable, ordered sequences of worker tasks.
import fs from 'node:fs';
import path from 'node:path';
import { GLOBAL_DIR, timestamp } from './util.js';
import { PROJECT_DIRNAME } from './config.js';
import { outcome } from './outcome.js';

export const WORKFLOW_ROLES = ['build', 'fix', 'test', 'docs']; // roles that change code; review is a flag on a step

export const BUILTIN_WORKFLOWS = [
  { name: 'build-test', description: 'Build it, then add tests for it, with an independent review.', steps: [
    { role: 'build', task: '{{task}}' },
    { role: 'test', task: 'Write tests for this change: {{task}}\nWhat the previous step said:\n{{previous}}', review: true },
  ] },
  { name: 'fix-test', description: 'Fix the bug, then add a regression test that fails without the fix.', steps: [
    { role: 'fix', task: '{{task}}' },
    { role: 'test', task: 'Add a regression test for this fix: {{task}}\nWhat the fix changed:\n{{previous}}' },
  ] },
  { name: 'build-test-docs', description: 'Build it, test it, then update the docs.', steps: [
    { role: 'build', task: '{{task}}' },
    { role: 'test', task: 'Write tests for this change: {{task}}\nWhat the previous step said:\n{{previous}}' },
    { role: 'docs', task: 'Update the docs for this change: {{task}}' },
  ] },
];

const NAME_RE = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const projectWorkflowsDir = (root) => path.join(root, PROJECT_DIRNAME, 'workflows');
export const globalWorkflowsDir = () => path.join(GLOBAL_DIR, 'workflows');
const fileFor = (dir, name) => path.join(dir, `${name}.json`);

export function validateWorkflow(wf) {
  const problems = [];
  if (!wf || typeof wf !== 'object' || Array.isArray(wf)) return ['workflow must be an object'];
  if (typeof wf.name !== 'string' || !NAME_RE.test(wf.name)) problems.push('name must be lowercase letters, digits and dashes');
  if (typeof wf.description !== 'string' || !wf.description.trim()) problems.push('description is required');
  if (!Array.isArray(wf.steps) || wf.steps.length < 1 || wf.steps.length > 8) problems.push('workflow must have 1 to 8 steps');
  for (const [i, step] of (Array.isArray(wf.steps) ? wf.steps : []).entries()) {
    if (!step || typeof step !== 'object' || Array.isArray(step)) { problems.push(`step ${i + 1} must be an object`); continue; }
    if (!WORKFLOW_ROLES.includes(step.role)) problems.push(`step ${i + 1}: role must be ${WORKFLOW_ROLES.join(', ')}`);
    if (step.provider != null && typeof step.provider !== 'string') problems.push(`step ${i + 1} provider must be a name`);
    if (step.files != null && (!Array.isArray(step.files) || step.files.some((f) => typeof f !== 'string'))) problems.push(`step ${i + 1} files must be a list of paths`);
    if (typeof step.task !== 'string' || !step.task.trim()) problems.push(`step ${i + 1} needs a task`);
    if (step.review != null && typeof step.review !== 'boolean') problems.push(`step ${i + 1} review must be a boolean`);
  }
  return problems;
}

function readDir(dir, source) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.filter((n) => n.endsWith('.json')).flatMap((n) => {
    try {
      const wf = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
      return validateWorkflow(wf).length ? [] : [{ ...wf, source }];
    } catch { return []; }
  });
}

export function listWorkflows(root) {
  const byName = new Map(BUILTIN_WORKFLOWS.map((w) => [w.name, { ...w, source: 'built-in' }]));
  for (const wf of readDir(globalWorkflowsDir(), 'global')) byName.set(wf.name, wf);
  for (const wf of readDir(projectWorkflowsDir(root), 'project')) byName.set(wf.name, wf);
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function loadWorkflow(root, name) {
  const wf = listWorkflows(root).find((w) => w.name === name);
  if (!wf) throw new Error(`no workflow "${name}"`);
  const { source, ...data } = wf;
  return data;
}

export function saveWorkflow(root, wf, { scope = 'project' } = {}) {
  const problems = validateWorkflow(wf);
  if (problems.length) throw new Error(`invalid workflow: ${problems.join('; ')}`);
  if (!['project', 'global'].includes(scope)) throw new Error('scope must be project or global');
  const dir = scope === 'project' ? projectWorkflowsDir(root) : globalWorkflowsDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fileFor(dir, wf.name), `${JSON.stringify(wf, null, 2)}\n`);
  return wf;
}

export function removeWorkflow(root, name, { scope } = {}) {
  if (BUILTIN_WORKFLOWS.some((w) => w.name === name)) throw new Error(`"${name}" is built in and cannot be removed`);
  if (scope && !['project', 'global'].includes(scope)) throw new Error('scope must be project or global');
  const dirs = scope ? [scope === 'project' ? projectWorkflowsDir(root) : globalWorkflowsDir()] : [projectWorkflowsDir(root), globalWorkflowsDir()];
  for (const dir of dirs) { const file = fileFor(dir, name); if (fs.existsSync(file)) { fs.rmSync(file); return { name, source: dir === projectWorkflowsDir(root) ? 'project' : 'global' }; } }
  throw new Error(`no workflow "${name}"`);
}

export function fillTemplate(text, vars) {
  return String(text).replace(/\{\{(task|files|previous)\}\}/g, (_, key) => String(vars[key] ?? ''));
}

function notesFromReport(report) {
  const match = String(report).match(/^## Notes\s*\r?\n([\s\S]*?)(?=^##\s|\s*$)/m);
  return match?.[1]?.trim() || '';
}

export async function runWorkflow(cfg, wf, { task, files = [] } = {}, { dispatch, onEvent } = {}) {
  const problems = validateWorkflow(wf);
  if (problems.length) throw new Error(`invalid workflow: ${problems.join('; ')}`);
  if (typeof dispatch !== 'function') throw new Error('dispatch is required');
  const steps = [];
  // a worktree of this run's own: running the same workflow again never collides with an earlier run
  let previous = '', branch;
  const worktreeId = `wf-${wf.name}-${timestamp()}`;
  for (let i = 0; i < wf.steps.length; i++) {
    const step = wf.steps[i];
    const stepTask = fillTemplate(step.task, { task, files: files.join(', '), previous });
    onEvent?.({ type: 'workflow-step', index: i, status: 'running', step });
    try {
      const summary = await dispatch(cfg, {
        role: step.role, task: stepTask, files: step.files || files,
        ...(step.provider ? { provider: step.provider } : {}),
        worktree: i === 0,
        worktreeId,
        continue: i > 0,
        review: step.review === true,
      });
      // done means the run's checks passed, not just that a worker answered
      const status = summary && outcome(summary) === 'done' ? 'done' : 'failed';
      const record = { ...step, task: stepTask, status, outcome: summary ? outcome(summary) : null, summary };
      steps.push(record);
      branch ||= summary?.worktree?.branch || summary?.branch;
      if (status === 'failed') {
        for (let j = i + 1; j < wf.steps.length; j++) steps.push({ ...wf.steps[j], status: 'skipped' });
        break;
      }
      let report = '';
      try { if (summary?.report) report = fs.readFileSync(path.resolve(cfg.root, summary.report), 'utf8'); } catch { /* report may have been removed */ }
      previous = notesFromReport(report);
      onEvent?.({ type: 'workflow-step', index: i, status, step, summary });
    } catch (error) {
      steps.push({ ...step, task: stepTask, status: 'failed', error: error.message });
      for (let j = i + 1; j < wf.steps.length; j++) steps.push({ ...wf.steps[j], status: 'skipped' });
      break;
    }
  }
  return { workflow: wf.name, task, steps, branch };
}

/** The run as a table: one row per step, then the branch to review and merge. */
export function formatWorkflowRun(result) {
  const rows = result.steps.map((st, i) => {
    const sm = st.summary || {};
    const tried = (sm.attempts || []).filter((a) => !a.skipped);
    return [String(i + 1), `${st.role}${st.review ? '+review' : ''}`, sm.winner || '-', st.status === 'skipped' ? 'skipped' : (st.outcome || st.status), sm.verify?.status || '-',
      sm.changed ? String(sm.changed.length) : '-', tried.length ? `${Math.round(tried.reduce((n, a) => n + (a.seconds || 0), 0))}s` : '-'];
  });
  const head = ['step', 'role', 'provider', 'outcome', 'verify', 'files', 'time'];
  const w = head.map((h, c) => Math.max(h.length, ...rows.map((r) => r[c].length)));
  const line = (r) => r.map((x, c) => x.padEnd(w[c])).join('  ').trimEnd();
  const out = [`workflow ${result.workflow}: ${result.task}`, line(head), ...rows.map(line)];
  if (result.branch) out.push('', `review it with: sanchalak diff ${result.branch}`, `then: git merge --no-ff ${result.branch}`);
  return out.join('\n');
}
