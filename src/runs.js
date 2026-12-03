// Run history: every dispatch leaves .sanchalak/runs/<stamp>-<role>[-task]/summary.json in the project.
// `sanchalak runs` and the UI's Runs page read them back.
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_DIRNAME } from './config.js';
import { readJSON } from './util.js';
import { outcome } from './core.js';
import { fixLines } from './nextsteps.js';
import { runGates, gatesPass, formatGates } from './rungates.js';
import { compactDiff } from './diffview.js';
import { runVerify } from './verify.js';
import { failureLines } from './gates.js';
import { isAncestor, branch as currentBranch } from './git.js';
import { withCommitCheckout, commitExists } from './worktree.js';

export const runsDir = (root) => path.join(root, PROJECT_DIRNAME, 'runs');

// A run with no summary.json is still going, unless nothing in its folder has changed for a long time:
// then its process was killed or crashed, and it is shown as stopped instead of running forever.
// A live run rewrites live.json at each step and its worker's .live.log as it prints.
export const STALE_MS = 2 * 60 * 60 * 1000;
function unfinishedState(dir, limitMs = 0, now = Date.now()) {
  let last = 0;
  try { last = fs.statSync(dir).mtimeMs; for (const f of fs.readdirSync(dir)) last = Math.max(last, fs.statSync(path.join(dir, f)).mtimeMs); } catch { /* gone: treat as stopped */ }
  return now - last > Math.max(STALE_MS, 2 * limitMs) ? { state: 'stopped', lastActivity: last ? new Date(last).toISOString() : null } : { state: 'running' };
}

/** One row per run, newest first. A run without summary.json is still going (or was killed). */
export function listRuns(root, { limit = 20 } = {}) {
  let dirs = [];
  try { dirs = fs.readdirSync(runsDir(root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
  dirs.sort().reverse();
  return dirs.slice(0, limit).map((id) => {
    const s = readJSON(path.join(runsDir(root), id, 'summary.json'), null);
    if (!s) {
      const l = readJSON(path.join(runsDir(root), id, 'live.json'), null); // written at each step while it runs
      return { id, ...unfinishedState(path.join(runsDir(root), id), l?.limitMs), unfinished: true, role: l?.role || id.split('-')[2] || '?', task: l?.task || null, plan: l?.plan || null, startedAt: l?.startedAt || null, step: l?.step || null, since: l?.since || null, limitMs: l?.limitMs || 0 };
    }
    const tried = s.attempts.filter((a) => !a.skipped);
    const known = s.attempts.filter((a) => a.cost != null);
    return {
      id,
      state: s.outcome || outcome(s), // done | partial | out-of-scope | unverified | verify-failed | failed
      startedAt: s.startedAt || null,
      role: s.role, task: s.task, plan: s.plan,
      winner: s.winner, model: s.model,
      status: s.status ? s.status.replace(/^#+\s*/, '') : null,
      verify: s.verify?.status || null,
      rechecked: s.verify?.rechecked?.at || null,
      changed: s.changed?.length || 0,
      warnings: s.warnings || [],
      fixes: s.importedAs ? [] : fixLines(s.attempts || [], { won: !!s.winner }), // an answered manual run has nothing left to do
      validated: gatesPass(runGates(s)),
      outside: s.scope?.outside || [],
      base: s.base?.status || null,
      acceptance: s.acceptance ? { met: s.acceptance.met, total: s.acceptance.total, answered: s.acceptance.answered } : null,
      baseFailed: !!s.verify?.baseFailed,
      attempts: tried.map((a) => ({ provider: a.provider, model: a.model, ok: a.ok, reason: a.reason, next: a.next, seconds: a.seconds, edits: a.edits || null })),
      seconds: Math.round(tried.reduce((t, a) => t + (a.seconds || 0), 0)),
      cost: known.length ? known.reduce((t, a) => t + a.cost, 0) : null,
      branch: s.worktree?.commit ? s.worktree.branch : null,
      why: s.route || s.selector || null, // why this worker went first
      tokensSaved: s.tokensSaved?.tokens || 0,
      mode: s.mode || null,
      handedOn: (s.escalated || []).length,
      continued: !!s.worktree?.continued,
      tokens: s.attempts.reduce((t, a) => t + (a.tokens?.input || 0) + (a.tokens?.output || 0), 0),
      report: s.report,
    };
  });
}

/** Full summary.json of one run (id, or a unique prefix of it). */
export function readRun(root, id) {
  if (!id || /[\\/]/.test(id)) return null;
  let dirs = [];
  try { dirs = fs.readdirSync(runsDir(root)); } catch { /* none */ }
  const hit = dirs.includes(id) ? [id] : dirs.filter((d) => d.startsWith(id)); // an exact id wins over its -2 sibling
  if (hit.length !== 1) return null;
  const s = readJSON(path.join(runsDir(root), hit[0], 'summary.json'), null);
  return s && { id: hit[0], summary: s };
}

export function formatRuns(rows) {
  if (!rows.length) return 'No runs yet in this project.';
  const L = [`${'run'.padEnd(30)}${'result'.padEnd(10)}${'worker'.padEnd(18)}${'verify'.padEnd(8)}${'files'.padStart(6)}${'time'.padStart(7)}  notes`];
  for (const r of rows) {
    if (r.state === 'running') { L.push(`${r.id.padEnd(30)}running…${r.step ? `  ${r.step}` : ''}`); continue; }
    if (r.state === 'stopped') { L.push(`${r.id.padEnd(30)}■ stopped  no result: the run was killed or crashed${r.step ? ` during "${r.step}"` : ''}`); continue; }
    const notes = [r.branch && `branch ${r.branch}`, r.warnings.length && `${r.warnings.length} warning(s)`, r.attempts.at(-1)?.edits && `${r.attempts.at(-1).edits.hunks} edit hunk(s)`, r.cost && `$${r.cost.toFixed(4)}`].filter(Boolean).join(' · ');
    L.push(`${r.id.slice(0, 29).padEnd(30)}${({ done: '✓ done', partial: '⚠ partial', unverified: '? unverif', 'out-of-scope': '⚠ scope', 'verify-failed': '✗ verify', waiting: '… waiting', answered: '↳ answer' }[r.state] || '✗ failed').padEnd(10)}${(r.winner || '-').padEnd(18)}${((r.verify || '-') + (r.rechecked ? ' ↻' : '')).padEnd(8)}${String(r.changed).padStart(6)}${`${r.seconds}s`.padStart(7)}  ${notes}`);
    for (const f of r.fixes || []) L.push(`${''.padEnd(30)}fix: ${f}`);
  }
  L.push('', `${rows.some((r) => r.rechecked) ? '↻ verify was run again later (sanchalak runs recheck)\n' : ''}Details: sanchalak runs show <run>`);
  return L.join('\n');
}

const tail = (root, rel, max) => {
  if (!rel) return null;
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null; // never outside the project
  try { const t = fs.readFileSync(abs, 'utf8'); return t.length > max ? `…\n${t.slice(-max)}` : t; } catch { return null; }
};

/**
 * What CLI workers have printed so far (<provider>.live.log, deleted once the worker ends and its full log is saved),
 * newest first, as plain text: colour codes dropped, a line redrawn with \r (spinners, progress) shows its last state.
 */
export function liveOutput(dir, max = 8000) {
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.live.log')); } catch { return []; }
  return files.map((f) => {
    const abs = path.join(dir, f);
    let st, text = '';
    try {
      st = fs.statSync(abs);
      const fd = fs.openSync(abs, 'r'), n = Math.min(st.size, max * 2), buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, st.size - n); fs.closeSync(fd);
      text = buf.toString('utf8');
    } catch { return null; }
    text = text.replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b\][^\x07]*\x07/g, '').split('\n').map((l) => l.split('\r').filter(Boolean).pop() || '').join('\n');
    return { worker: f.replace(/\.live\.log$/, ''), at: st.mtime.toISOString(), text: (st.size > max * 2 || text.length > max ? '…\n' : '') + text.slice(-max) };
  }).filter(Boolean).sort((a, b) => b.at.localeCompare(a.at));
}

/** Everything the run page shows: outcome, the checklist, attempts with next steps, report, logs, and the diff of a kept branch. */
export function runDetail(root, id) {
  const r = readRun(root, id);
  if (!r) {
    // still going: no summary.json until the end, only the step it is on (live.json)
    // (a run killed before its first step has only task.md)
    const dir = id && !/[\\/]/.test(id) ? path.join(runsDir(root), id) : null;
    if (!dir || !fs.existsSync(dir)) return null;
    const l = readJSON(path.join(dir, 'live.json'), {});
    return { id, ...unfinishedState(dir, l.limitMs), unfinished: true, role: l.role || id.split('-')[2] || '?', task: l.task || null, plan: l.plan || null, startedAt: l.startedAt || null, step: l.step || null, since: l.since || null, limitMs: l.limitMs || 0, output: liveOutput(dir) };
  }
  const s = r.summary;
  const gates = runGates(s);
  let diff = null;
  const wt = s.worktree;
  if (wt?.commit && wt.branch && wt.base) {
    try { const d = compactDiff(root, { range: `${wt.base}...${wt.branch}`, maxFileLines: 200 }); diff = d.empty ? '' : d.text; } catch { diff = null; }
  }
  // a batch --merge (or your own merge) already took it: nothing left to merge or remove
  const merged = !!(wt?.commit && isAncestor(root, wt.commit));
  return {
    id: r.id, role: s.role, task: s.task, plan: s.plan, startedAt: s.startedAt, mode: s.mode || null,
    state: outcome(s), validated: gatesPass(gates), gates,
    winner: s.winner, model: s.model, status: s.status, changed: s.changed || [], warnings: s.warnings || [],
    attempts: (s.attempts || []).map((a) => ({ provider: a.provider, model: a.model, ok: a.ok, reason: a.reason, next: a.next || '', seconds: a.seconds, tokens: a.tokens || null, skipped: !!a.skipped, edits: a.edits || null })),
    fixes: fixLines(s.attempts || [], { won: !!s.winner }),
    // a batch --merge (or your own merge) already took it: nothing left to merge or remove
    merged, mergedInto: merged ? currentBranch(root) : null,
    branch: wt?.commit ? wt.branch : null, worktreeId: wt?.id || null, canRecheck: !!(wt?.commit && s.verify?.cmd),
    report: tail(root, s.report, 20_000),
    waiting: s.waiting ? { ...s.waiting, importedAs: s.importedAs || null, promptText: s.importedAs ? null : tail(root, s.waiting.prompt, 400_000) } : null,
    logs: Object.fromEntries(gates.filter((g) => g.log).map((g) => [g.id, tail(root, g.log, 6_000)])),
    diff,
  };
}

/**
 * Run a finished run's verify again on the commit it made, and save the new result as the run's verify (the first
 * result stays in verify.rechecked.first). For a run that failed for a reason outside its code: a missing package,
 * a service that was down, a test that was already broken and is fixed now.
 * Which runs: the given ids, or every run whose verify failed and whose commit is still in the repo.
 * → [{ id, before, after, cmd, failures, log } | { id, skipped }]
 */
export async function recheckRuns(root, ids, settings = {}, { onStart = () => {} } = {}) {
  let targets = ids;
  if (!targets?.length) {
    try { targets = fs.readdirSync(runsDir(root)).sort(); } catch { targets = []; }
    targets = targets.filter((id) => readJSON(path.join(runsDir(root), id, 'summary.json'), null)?.verify?.status === 'FAIL');
  }
  const out = [];
  for (const want of targets) {
    const r = readRun(root, want);
    if (!r) { out.push({ id: want, skipped: fs.existsSync(path.join(runsDir(root), path.basename(want))) ? 'it has no result yet (still running, or stopped)' : 'no single run matches' }); continue; }
    const s = r.summary, v = s.verify, commit = s.worktree?.commit;
    if (!v?.cmd) { out.push({ id: r.id, skipped: 'it had no verify command' }); continue; }
    // only a worktree run kept its code as a commit; a run in the main checkout has nothing fixed to check again
    if (!commit) { out.push({ id: r.id, skipped: 'its code was not kept as a commit (not a --worktree run)' }); continue; }
    if (!commitExists(root, commit)) { out.push({ id: r.id, skipped: `its commit ${commit} is no longer in this repo` }); continue; }
    onStart(r.id, v.cmd);
    const log = path.join(runsDir(root), r.id, 'recheck.log');
    const res = await withCommitCheckout(root, commit, (dir) => runVerify(dir, { ...settings, verify: v.cmd }, log));
    const at = new Date().toISOString();
    s.verify = { status: res.status, cmd: v.cmd, log: path.relative(root, log).split(path.sep).join('/'), tail: res.tail,
      rechecked: { at, commit, first: v.rechecked?.first || { status: v.status, log: v.log || null, at: s.startedAt || null } } };
    fs.writeFileSync(path.join(runsDir(root), r.id, 'summary.json'), JSON.stringify(s, null, 2));
    out.push({ id: r.id, before: v.status, after: res.status, cmd: v.cmd, log: s.verify.log, failures: res.status === 'FAIL' ? failureLines(fs.readFileSync(log, 'utf8'), { normalize: false }).slice(0, 8) : [] });
  }
  return out;
}

export function formatRecheck(rows) {
  if (!rows.length) return 'No run with a failed verify to check again.';
  const L = [];
  for (const r of rows) {
    if (r.skipped) { L.push(`- ${r.id}: skipped, ${r.skipped}`); continue; }
    L.push(`${r.after === 'PASS' ? '✓' : '✗'} ${r.id}: verify ${r.before} → ${r.after}  (${r.cmd})`);
    for (const f of r.failures) L.push(`    ${f}`);
    if (r.after === 'FAIL') L.push(`    log: ${r.log}`);
  }
  const fixed = rows.filter((r) => r.before === 'FAIL' && r.after === 'PASS').length, still = rows.filter((r) => r.after === 'FAIL').length;
  L.push('', `${fixed} now pass, ${still} still fail${rows.some((r) => r.skipped) ? `, ${rows.filter((r) => r.skipped).length} skipped` : ''}.`);
  return L.join('\n');
}

export { formatGates, runGates };
