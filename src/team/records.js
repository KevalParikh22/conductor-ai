import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { outcome } from '../outcome.js';

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 32);

export function projectId(root, salt) {
  let remote;
  try { remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
  if (!remote) return null;
  remote = remote.replace(/^git@([^:]+):/i, 'https://$1/').replace(/\.git$/i, '').toLowerCase();
  return hash(`${salt}${remote}`);
}

export function reasonCode(reason) {
  const text = String(reason || '').toLowerCase();
  if (!text || text === 'ok') return 'ok';
  if (/quota|rate.?limit|429/.test(text)) return 'quota';
  if (/timeout|timed out/.test(text)) return 'timeout';
  if (/auth|unauthori[sz]ed|forbidden|api.?key/.test(text)) return 'auth';
  if (/empty|no output/.test(text)) return 'empty';
  if (/check|verify|syntax|guard|acceptance/.test(text)) return 'checks';
  if (/exit|code \d+/.test(text)) return 'exit';
  return 'other';
}

export function runRecords(summary, { project } = {}) {
  const id = path.basename(summary.runDir || '');
  const gates = {};
  const setGate = (name, status) => { if (status) gates[name] = status; };
  setGate('scope', summary.scope ? (summary.scope.outside?.length ? 'fail' : 'pass') : null);
  setGate('acceptance', summary.checks ? (summary.checks.failed?.length ? 'fail' : 'pass') : null);
  setGate('repro', summary.repro ? (summary.repro.waived ? 'skip' : summary.repro.ok ? 'pass' : 'fail') : null);
  setGate('review', summary.review ? (summary.review.skipped ? 'skip' : 'pass') : null);
  const records = [{
    type: 'run', id, project, ts: summary.startedAt, role: summary.role, outcome: outcome(summary), task: summary.task || null,
    timings: Object.fromEntries(['context', 'base', 'guard', 'verify', 'checks', 'repro', 'isolate', 'review'].filter((k) => summary.timings?.[k] != null).map((k) => [k, summary.timings[k]])),
    verify: summary.verify?.status || null, gates, files_changed: Array.isArray(summary.changed) ? summary.changed.length : 0,
    attempts: Array.isArray(summary.attempts) ? summary.attempts.length : 0, escalations: Array.isArray(summary.escalated) ? summary.escalated.length : 0,
  }];
  for (const [i, a] of (summary.attempts || []).entries()) {
    records.push({ type: 'attempt', id: `${id}:${i + 1}`, run: id, provider: a.provider, model: a.model || null, ok: !!a.ok, reason: reasonCode(a.reason),
      tokens_in: a.tokens?.input ?? null, tokens_out: a.tokens?.output ?? null, cache_read: a.tokens?.cacheRead ?? null, cache_write: a.tokens?.cacheWrite ?? null,
      cost: a.cost ?? null, seconds: Number(a.seconds) || 0, edit_chars_saved: a.edits?.savedChars ?? null });
  }
  return records;
}

export function savingRecords(usageEntries, { project } = {}) {
  return (usageEntries || []).filter((e) => e.kind === 'saving').map((e) => {
    const p = e.project ?? project ?? null;
    return { type: 'saving', id: hash(`${e.ts}${e.source}${e.tokens}${p}`), ts: e.ts, source: e.source, tokens: e.tokens, project: p };
  });
}
