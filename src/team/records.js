import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { outcome } from '../outcome.js';

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 32);

export function projectId(root, salt = '') {
  if (!root) return null;
  let remote;
  try { remote = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
  if (!remote) return null;
  remote = remote
    .replace(/^ssh:\/\/(?:[^@]+@)?/i, 'https://')
    .replace(/^git@([^:]+):\/*/i, 'https://$1/')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  return hash(`${salt ?? ''}${remote}`);
}

export function reasonCode(reason) {
  const text = String(reason || '').toLowerCase();
  if (!text || text === 'ok') return 'ok';
  if (/quota|rate.?limit|429/.test(text)) return 'quota';
  if (/timeout|timed out|^idle\b/.test(text)) return 'timeout';
  if (/auth|unauthori[sz]ed|forbidden|api.?key|sign.?in|401|403/.test(text)) return 'auth';
  if (/empty|no output/.test(text)) return 'empty';
  if (/check|verify|syntax|guard|acceptance/.test(text)) return 'checks';
  if (/exit|code \d+/.test(text)) return 'exit';
  return 'other';
}

export function runRecords(summary, { project } = {}) {
  const s = summary || {};
  const id = path.basename(s.runDir || '');
  const gates = {};
  const setGate = (name, status) => { if (status) gates[name] = status; };
  setGate('scope', s.scope ? (s.scope.outside?.length ? (s.scope.allowed ? 'skip' : 'fail') : 'pass') : null);
  setGate('acceptance', s.checks ? (s.checks.failed?.length ? 'fail' : 'pass') : null);
  setGate('repro', s.repro ? (s.repro.waived ? 'skip' : s.repro.ok === true ? 'pass' : s.repro.ok === false ? 'fail' : 'skip') : null);
  setGate('review', s.review ? (s.review.skipped || s.review.pending ? 'skip' : s.review.verdict === 'CHANGES_REQUESTED' ? 'fail' : 'pass') : null);
  const records = [{
    type: 'run', id, project: project ?? null, ts: s.startedAt || null, role: s.role || null, outcome: s.cancelled ? 'cancelled' : outcome(s), task: s.task || null,
    timings: Object.fromEntries(['context', 'base', 'guard', 'verify', 'checks', 'repro', 'isolate', 'review'].filter((k) => s.timings?.[k] != null).map((k) => [k, s.timings[k]])),
    verify: s.verify?.status || null, gates, files_changed: Array.isArray(s.changed) ? s.changed.length : 0,
    attempts: Array.isArray(s.attempts) ? s.attempts.length : 0, escalations: Array.isArray(s.escalated) ? s.escalated.length : 0,
  }];
  for (const [i, a] of (s.attempts || []).entries()) {
    records.push({ type: 'attempt', id: `${id}:${i + 1}`, run: id, provider: a.provider, model: a.model || null, ok: !!a.ok, reason: a.ok ? 'ok' : reasonCode(a.reason || 'other'),
      tokens_in: a.tokens?.input ?? null, tokens_out: a.tokens?.output ?? null, cache_read: a.tokens?.cacheRead ?? null, cache_write: a.tokens?.cacheWrite ?? null,
      cost: a.cost ?? null, seconds: Number(a.seconds) || 0, edit_chars_saved: a.edits?.savedChars ?? null });
  }
  return records;
}

export function savingRecords(usageEntries, { project } = {}) {
  const p = project ?? null;
  return (usageEntries || []).filter((e) => e?.kind === 'saving').map((e) => {
    const tokens = Math.round(Number(e.tokens) || 0);
    return { type: 'saving', id: hash(`${e.ts}${e.source}${tokens}${p}`), ts: e.ts, source: e.source, tokens, project: p };
  });
}
