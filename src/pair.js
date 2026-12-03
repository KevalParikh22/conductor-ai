// --pair: after a build or fix passes its checks, a worker from another model family writes tests that try to break
// it. Real failures go back to the implementer for one round. (FREE_AND_PAID_PLAN.md 2.2; opt-in: it doubles calls.)
import fs from 'node:fs';
import path from 'node:path';
import { modelFamily } from './review.js';
import { TEST_FILE } from './gates.js';

const PAIR_ROLES = ['build', 'fix'];
const LOAD_ERROR = /SyntaxError|Cannot find module|ERR_MODULE_NOT_FOUND|ImportError|ModuleNotFoundError|failed to load|cannot load/i;

/** Is pairing asked for this run? --pair, `**pair:** yes` in the plan task, or settings.pair listing the role. */
export function wantsPair(role, { opts = {}, section = '', settings = {} } = {}) {
  if (!PAIR_ROLES.includes(role) || opts.pair === false) return false;
  if (opts.pair === true) return true;
  if (/\*\*pair:\*\*\s*(yes|true|always)\b/i.test(section)) return true;
  return Array.isArray(settings.pair) && settings.pair.includes(role);
}

/** The first ready route of a chain from another model family than the implementer's, or { skip }. */
export function pickAdversary(cfg, chain = [], implementer, implementerModel = '') {
  const family = modelFamily(implementer || '', cfg.providers?.[implementer] || {}, implementerModel);
  const hit = chain.find((c) => !c.skip && c.p && c.name !== implementer && modelFamily(c.name, c.p) !== family && !modelFamily(c.name, c.p).startsWith('unknown:'));
  return hit || { skip: `no ready test worker from another model family than ${family}` };
}

export function adversaryTask(section, diffText) {
  return [
    '# Try to break this change',
    'Another model implemented the task below, and its checks pass. Write tests that try to break it: edge cases, wrong inputs, and the acceptance criteria taken literally.',
    'Only add or change test files; never change the code under test. Each test must state the behaviour it expects, and follow the project\'s existing test style and runner.',
    '', '## The task', section || '(no task text)',
    '', '## What the implementer changed', '```diff', String(diffText || '(no diff)').slice(0, 20000), '```',
  ].join('\n');
}

/** Files among `files` that the verify output shows failing to load (a broken test, not a found bug). */
export function brokenTestFiles(verifyText, files = []) {
  const lines = String(verifyText || '').split('\n');
  return files.filter((f) => {
    const base = path.basename(f);
    // the error on the file's own line, or on the line right after a "file:line" location (how Node prints a
    // syntax error); never a neighbouring line's error, which may belong to another file
    return lines.some((l, i) => (l.includes(f) || l.includes(base)) && (LOAD_ERROR.test(l) || (/:\d+\s*$/.test(l) && /^\s*(SyntaxError|Error \[ERR_MODULE_NOT_FOUND\]|ImportError|ModuleNotFoundError)/.test(lines[i + 1] || ''))));
  });
}

/** Put a file back to `ref` (or delete it when it didn't exist there). */
function restore(git, dir, ref, file) {
  if (git(dir, ['cat-file', '-e', `${ref}:${file}`]) !== null) git(dir, ['checkout', ref, '--', file]);
  else fs.rmSync(path.join(dir, file), { force: true });
}

/**
 * The whole pairing flow on a finished implementer run. deps: { dispatchOnce, runVerify, resolveChain, compactDiff,
 * git(dir, args) → stdout or null on failure, failureBrief }. → { ...pair result } (also the caller's summary.pair).
 */
export async function runPair(cfg, opts, impl, deps) {
  const { dispatchOnce, runVerify, resolveChain, compactDiff, git, failureBrief } = deps;
  const settings = cfg.settings || {};
  if (!impl?.worktree?.dir) return { skipped: 'pairing needs a worktree (use --worktree, or a batch)' };
  const dir = impl.worktree.dir;
  const adversary = pickAdversary(cfg, resolveChain(cfg, 'test', {}), impl.winner, impl.model);
  if (adversary.skip) return { skipped: adversary.skip };
  const implHead = (git(dir, ['rev-parse', 'HEAD']) || '').trim();
  const diff = compactDiff(dir, { base: impl.worktree.base });
  const section = opts.section || '';
  const result = { adversary: adversary.name, testsAdded: [], reverted: [], dropped: [], failedBefore: 0, fixed: null, rounds: 0 };

  // the adversary: test role, its own provider only, continuing the implementer's worktree; we run verify ourselves
  await dispatchOnce(cfg, { role: 'test', task: adversaryTask(section, diff.text), chain: [adversary.name], provider: undefined,
    worktree: true, continue: true, worktreeId: impl.worktree.id, noVerify: true, planPath: undefined, taskId: undefined, note: undefined, onEvent: opts.onEvent });
  const changed = (git(dir, ['diff', '--name-only', `${implHead}..HEAD`]) || '').split('\n').filter(Boolean)
    .concat((git(dir, ['status', '--porcelain', '--untracked-files=all']) || '').split('\n').filter(Boolean).map((l) => l.slice(3)));
  const touched = [...new Set(changed)];
  // test files only: anything else it changed goes back to the implementer's version
  for (const f of touched) if (!TEST_FILE.test(f)) { restore(git, dir, implHead, f); result.reverted.push(f); }
  result.testsAdded = touched.filter((f) => TEST_FILE.test(f));

  let v = await runVerify(dir, settings);
  if (v.status === 'FAIL') {
    // a new test that can't even load is the adversary's mistake, not the implementer's bug
    result.dropped = brokenTestFiles(`${v.tail || ''}`, result.testsAdded);
    for (const f of result.dropped) restore(git, dir, implHead, f);
    result.testsAdded = result.testsAdded.filter((f) => !result.dropped.includes(f));
    if (result.dropped.length) v = await runVerify(dir, settings);
  }
  if (result.reverted.length || result.dropped.length || touched.length) {
    git(dir, ['add', '-A']);
    git(dir, ['-c', 'user.name=sanchalak', '-c', 'user.email=sanchalak@localhost', 'commit', '-q', '--no-verify', '-m', `sanchalak: pair: tests by ${adversary.name}${result.reverted.length ? ` (non-test edits reverted: ${result.reverted.join(', ')})` : ''}`]);
  }
  if (v.status !== 'FAIL') { result.fixed = true; result.foundNothing = true; return result; }

  // real failures: the implementer gets one round to fix the code
  result.failedBefore = result.testsAdded.filter((f) => String(v.tail || '').includes(path.basename(f))).length || 1;
  const brief = failureBrief ? failureBrief(v.tail || '', dir, v.cmd || '') : String(v.tail || '').slice(-3000);
  const note = `An adversary (${adversary.name}) wrote tests that fail on your code:\n${brief}\nFix the code. Change a test only if it is wrong, and say why in Notes.`;
  const fix = await dispatchOnce(cfg, { ...opts, chain: [impl.winner], provider: undefined, worktree: true, continue: true, worktreeId: impl.worktree.id, note: `${opts.note ? `${opts.note}\n\n` : ''}${note}` });
  result.rounds = 1;
  const after = fix?.verify?.status ? fix.verify : await runVerify(dir, settings);
  result.fixed = after.status === 'PASS';
  if (!result.fixed) result.stillFailing = String(after.tail || '').split('\n').slice(-15).join('\n');
  result.fix = fix ? { winner: fix.winner, runDir: fix.runDir, status: fix.status } : null;
  return result;
}

/** The summary line. */
export function pairLine(p) {
  if (!p) return '';
  if (p.skipped) return `pair:      not paired (${p.skipped})`;
  const extra = [p.reverted.length ? `${p.reverted.length} non-test edit(s) reverted` : '', p.dropped.length ? `${p.dropped.length} broken test file(s) dropped` : ''].filter(Boolean).join('; ');
  const what = p.foundNothing ? 'found nothing' : p.fixed ? `${p.failedBefore} failed; fixed in round ${p.rounds}` : `${p.failedBefore} failed; still failing after round ${p.rounds}`;
  return `pair:      ${p.adversary} wrote ${p.testsAdded.length} test file(s); ${what}${extra ? ` (${extra})` : ''}`;
}
