import fs from 'node:fs';
import path from 'node:path';
import { UsageError } from './core.js';
import { runsDir } from './runs.js';
import { extractTask } from './plan.js';
import { outcome } from './outcome.js';

export function replaySpec(root, runId) {
  if (!runId || /[\\/]/.test(runId)) throw new UsageError('usage: sanchalak replay <run> --provider a,b');
  let dirs = [];
  try { dirs = fs.readdirSync(runsDir(root)); } catch { /* no runs */ }
  const hits = dirs.includes(runId) ? [runId] : dirs.filter((id) => id.startsWith(runId));
  if (hits.length !== 1) throw new UsageError(`no single run matches "${runId}"`);
  const run = hits[0], dir = path.join(runsDir(root), run);
  let summary;
  try { summary = JSON.parse(fs.readFileSync(path.join(dir, 'summary.json'), 'utf8')); } catch { summary = null; }
  if (!summary?.plan || !summary?.task) throw new UsageError(`run "${run}" has no plan task to replay`);
  const planFile = path.resolve(root, summary.plan);
  if (!fs.existsSync(planFile)) throw new UsageError(`plan not found: ${summary.plan}`);
  if (!extractTask(fs.readFileSync(planFile, 'utf8'), summary.task)) throw new UsageError(`task "${summary.task}" not found in ${summary.plan}`);
  return { role: summary.role, plan: summary.plan, task: summary.task, start: summary.worktree?.base || 'HEAD', run };
}

const columns = ['label', 'outcome', 'winner', 'model', 'verify', 'files', 'seconds', 'cost', 'branch'];
export function compareRow(root, summary, { label } = {}) {
  const row = {
    label: label || summary.winner || '-', outcome: outcome(summary) || '-', winner: summary.winner || '-',
    model: summary.model || '-', verify: summary.verify?.status || '-', changed: summary.changed?.length,
    files: summary.changed?.length ?? '-', seconds: summary.attempts?.reduce((n, a) => n + (a.skipped ? 0 : (a.seconds || 0)), 0) ?? '-',
    cost: summary.attempts?.some((a) => a.cost != null) ? `$${summary.attempts.reduce((n, a) => n + (a.cost || 0), 0).toFixed(4)}` : '-',
    branch: summary.worktree?.branch || '-',
  };
  return Object.fromEntries(columns.map((key) => [key, row[key] ?? '-']));
}

export function formatCompare(rows) {
  const widths = columns.map((c) => Math.max(c.length, ...rows.map((r) => String(r[c] ?? '-').length)));
  const lines = [columns.map((c, i) => c.padEnd(widths[i])).join('  '), ...rows.map((r) => columns.map((c, i) => String(r[c] ?? '-').padEnd(widths[i])).join('  '))];
  for (const r of rows) if (r.branch && r.branch !== '-') lines.push(`sanchalak diff ${r.branch}`);
  return lines.join('\n');
}

export async function replay(cfg, runId, providers, { dispatch, onEvent } = {}) {
  const spec = replaySpec(cfg.root, runId);
  if (!Array.isArray(providers) || !providers.length) throw new UsageError('usage: sanchalak replay <run> --provider a,b');
  const original = JSON.parse(fs.readFileSync(path.join(runsDir(cfg.root), spec.run, 'summary.json'), 'utf8'));
  const rows = [compareRow(cfg.root, original, { label: 'original' })];
  for (const provider of providers) {
    const summary = await dispatch(cfg, { role: spec.role, planPath: spec.plan, taskId: spec.task, provider,
      chain: [provider], worktree: true, worktreeId: `${spec.task}-replay-${provider}`, replace: true, startAt: spec.start, onEvent });
    rows.push(compareRow(cfg.root, summary, { label: provider }));
  }
  return rows;
}
