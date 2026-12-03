// The routing engine: role -> provider chain -> attempt with fallback -> verify -> summary.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROLES, CLI_PRESETS, controllerWorker, BUILD_COMMANDS } from './presets.js';
import { providerReadiness, providerKind, readOnlyEnforced, PROJECT_DIRNAME, providerLocation } from './config.js';
import { runProvider } from './providers.js';
import * as git from './git.js';
import { runVerify } from './verify.js';
import { baseVerify, scopeCheck, newFailures, syntaxErrors, missingContract, failureBrief, runRepro, proveRegression, verifyOnBase, TEST_FILE, unexported } from './gates.js';
import { checkTask, taskAcceptance, acceptancePrompt, readAcceptance, planWarnings, warningsForTask } from './plancheck.js';
import { detectVerify } from './verify.js';
import { repoMap, contextPack } from './context.js';
import { runAcceptanceChecks, checksBrief, parseChecks } from './acceptcheck.js';
import { runSamples } from './samples.js';
import { independentReview, riskReasons, swarmReview, wantsSwarm } from './review.js';
import { lessonsPrompt, demoteByLessons, lessonsFromRun, addLesson, resolveLessons, promotable, readLessons, lessonMatches, GUIDANCE } from './lessons.js';
import { rulesPrompt } from './controllers.js';
import { recordVerify } from './guard.js';
import { autoModel, autoFallbacks, cliFallbacks, modelFamily } from './models.js';
import { smartOrder, taskSize, taskLang, isFree as isFreeProvider } from './selector.js';
import { taskProviders, matchRoute, describeRoute } from './routing.js';
import { compactDiff } from './diffview.js';
import { snapshot as snapshotLocal } from './localfiles.js';
import { skillsForTask } from './skills.js';
import { createWorktree, openWorktree, commitWorktree, removeWorktree, readWorktreeMeta, writeWorktreeMeta } from './worktree.js';
import { writeJSON, timestamp, rel, untilText, run as runCmd, GLOBAL_DIR, readJSON } from './util.js';
import { stepText } from './progress.js';
import { budgetBlock, estimateCost, recordUsage, recordSaving, CHARS_PER_TOKEN } from './usage.js';
import { headroom, nearLimit } from './quota.js';
import { nextStep } from './nextsteps.js';
import { extractTask, extractSection, openQuestions, taskFiles, expandBraces, notesForFiles, parseDuration } from './plan.js';
import { getCooldowns, setCooldown, modelKey, withSlot } from './cooldowns.js';
import { outcome, EXIT_UNVERIFIED, EXIT_WAITING, unverifiedBlocks } from './outcome.js';
import { wantsPair, runPair } from './pair.js';
import { isProtected, trimReport, parseFileBlocks, applyFileBlocks, checkEvidence, writeRefusal } from './files.js';
import { localWindow, estimateTokens } from './local.js';
import { listAccounts, markSignedIn } from './accounts.js';
import { workerAgentsMd, mapWithout, squeeze, thinTaskFiles } from './promptopt.js';
import { isPartWay, prepareHandover } from './handover.js';
import { teamEnabled, appendOutbox, teamConfig } from './team/sync.js';
import { projectId, runRecords } from './team/records.js';
// moved out unchanged (V12); re-exported so every importer of core.js keeps working
export { extractTask, extractSection, openQuestions, taskFiles, expandBraces, notesForFiles, parseDuration } from './plan.js';
export { getCooldowns, setCooldown, clearCooldowns, withSlot } from './cooldowns.js';
export { outcome, EXIT_UNVERIFIED, EXIT_WAITING, unverifiedBlocks } from './outcome.js';
export { isProtected, trimReport, parseFileBlocks, applyFileBlocks, claimedFiles, checkEvidence } from './files.js';
export { formatSummary } from './summary.js';

const PROMPTS = new URL('./prompts/', import.meta.url);
const loadPrompt = (n) => fs.readFileSync(new URL(`${n}.md`, PROMPTS), 'utf8');

export class UsageError extends Error {}

// ---------------- chain resolution ----------------
/**
 * Which providers take this task, in order, and why. Highest precedence first: an explicit chain, a provider
 * given on the command line, the plan task's "provider:" line, a matching route in config, then the smart
 * selector over the role's chain. Returns { chain (resolved entries), how, note }.
 */
export function chooseChain(cfg, role, { provider, chain, section = '', body = '', files = [], diffBytes = 0, priority } = {}) {
  if (chain?.length) return { chain: resolveChain(cfg, role, { chain }), how: 'chain', note: 'chain given' };
  if (provider) return { chain: resolveChain(cfg, role, { provider }), how: 'provider', note: `${provider} first (--provider)` };
  const own = cfg.roles[role] || [];
  const pinned = taskProviders(section);
  if (pinned.length) return { chain: resolveChain(cfg, role, { chain: [...pinned, ...own.filter((n) => !pinned.includes(n))] }), how: 'plan', note: `plan says ${pinned.join(', ')}` };
  const hit = matchRoute(cfg.routes, { role, body: `${body}\n${section}`, files });
  if (hit?.providers.length) return { chain: resolveChain(cfg, role, { chain: [...hit.providers, ...own.filter((n) => !hit.providers.includes(n))] }), how: 'route', note: `route ${hit.index + 1}: ${describeRoute(hit.route)}` };
  const base = resolveChain(cfg, role, {});
  if (cfg.settings?.smartSelect === false) return { chain: base, how: 'role', note: '' };
  const pick = smartOrder(base, { role, mode: ROLES[role]?.mode, body, files, diffBytes, priority: priority || cfg.settings?.priority,
    lang: taskLang(files), cfg, learned: cfg.settings?.learnedRouting !== false });
  return { chain: pick.chain, how: pick.note ? 'selector' : 'role', note: pick.note };
}
/** Commands write workers may run without a permission prompt: the usual build/test tools, the verify command, allowCommands. */
export function buildCommands(settings) {
  const verify = String(settings.verify || '').split(/&&|\|\||;|\|/).map((c) => c.trim()).filter(Boolean);
  return [...new Set([...BUILD_COMMANDS, ...verify, ...(settings.allowCommands || [])])];
}

/**
 * Models to try on one provider, in order: its model (or the best from its live list when blank), then
 * fallbackModels. Free and auto-picked API providers get fallbacks from their live list when none are set.
 * Agents take fallbacks only when their preset can pass a model. Rate-limited models are left out.
 */
export async function modelsToTry(name, p, kind) {
  let first = p.model || '';
  let rest = Array.isArray(p.fallbackModels) ? p.fallbackModels.filter(Boolean) : [];
  if (kind === 'chat' && !first) first = await autoModel(name, p);
  if (kind === 'agent' && !(CLI_PRESETS[p.preset]?.modelArgs?.length || p.modelArgs?.length)) rest = [];
  const all = [...new Set([first, ...rest])];
  const cooling = getCooldowns();
  const left = all.filter((m) => !cooling[modelKey(name, m)]);
  // with no fallbacks of its own, a free or auto-picked API provider looks some up, but only once one is needed
  const preset = CLI_PRESETS[p.preset] || {};
  const auto = kind === 'chat' && !rest.length && p.autoFallback !== false && (!p.model || p.free)
    ? async () => (await autoFallbacks(name, p, { freeOnly: !!p.free, except: first })).filter((m) => !cooling[modelKey(name, m)] && !all.includes(m))
    // V8: an agent CLI that lists its models (agy) tries another model family after a quota hit
    : kind === 'agent' && !rest.length && p.autoFallback !== false && (p.listModels || preset.listModels)
      ? async () => (await cliFallbacks(name, { ...preset, ...p }, { except: first, defaultFamily: p.defaultFamily ?? preset.defaultFamily, run: runCmd }))
        .filter((m) => !cooling[modelKey(name, m)] && !all.includes(m))
      : null;
  return { models: all.length > 1 || auto ? left : all, auto };
}

/**
 * How long one worker may run before it is stopped and the next provider takes over.
 * --timeout wins. Otherwise the provider's own timeoutMin, else settings.timeoutSec; a plan task's eta
 * raises that to eta × timeoutFactor, never lowers it. API calls are capped at apiTimeoutSec.
 */
export function workerTimeout(p, kind, settings, { etaMs = 0, timeoutMs = 0 } = {}) {
  if (kind === 'chat') {
    // free routes now and then hang for minutes: give up on them sooner and let the next model or provider try
    const sec = p.timeoutMin ? p.timeoutMin * 60 : p.free ? settings.freeApiTimeoutSec || 90 : settings.apiTimeoutSec || 300;
    return { timeoutMs: Math.min(timeoutMs || Infinity, sec * 1000) };
  }
  let limit = timeoutMs || (p.timeoutMin ? p.timeoutMin * 60_000 : (settings.timeoutSec || 1200) * 1000);
  if (!timeoutMs && etaMs) limit = Math.max(limit, Math.round(etaMs * (settings.timeoutFactor || 2)));
  // idle limit: the provider's own setting, then the global one, then the agent's default (Codex streams an event for
  // every step, so 10 silent minutes means it is stuck; agents that print only at the end have none)
  const idleMin = p.idleTimeoutMin ?? (settings.idleTimeoutSec ? settings.idleTimeoutSec / 60 : CLI_PRESETS[p.preset]?.idleTimeoutMin ?? 0);
  return { timeoutMs: limit, idleTimeoutMs: Math.round(idleMin * 60_000) };
}

export function resolveChain(cfg, role, { provider, chain } = {}) {
  let names = chain?.length ? chain : (cfg.roles[role] || []);
  if (provider) names = [provider, ...names.filter((n) => n !== provider)];
  // a chain rebuilt from an earlier run's names lists a provider once per account: expand each provider once
  names = [...new Set(names)];
  const cooldowns = getCooldowns();
  const saved = readJSON(path.join(GLOBAL_DIR, 'state.json'), {}).accounts || {};
  return names.flatMap((name) => {
    const p = cfg.providers[name];
    if (!p) return [{ name, key: name, skip: 'unknown provider' }];
    const r = providerReadiness(name, p);
    const accounts = listAccounts(cfg, name).filter((a) => a.enabled);
    const entries = accounts.length ? accounts : [{ key: name }];
    return entries.map((account) => {
      const key = account.key || name;
      if (!r.ready) return { name, p, account: account.label ? account : undefined, key, skip: r.reason };
      const c = cooldowns[key];
      if (c) return { name, p, account: account.label ? account : undefined, key, skip: `${account.label ? 'account ' : ''}cooling down until ${untilText(c.until)} (${c.reason})` };
      if (account.label && saved[key]?.signedIn === false)
        return { name, p, account, key, skip: `needs sign-in: sanchalak accounts login ${name} ${account.label}` };
      const over = budgetBlock(name, p, cfg.settings);
      if (over) return { name, p, account: account.label ? account : undefined, key, skip: over };
      return { name, p, account: account.label ? account : undefined, key };
    });
  });
}

// never sent to an API model as context, even when asked to
const SECRET_PATHS = [/(^|\/)\.env(\.|$)/i, /(^|\/)auth\.json$/i, /(^|\/)secrets?\.env$/i, /(^|\/)\.npmrc$/i, /(^|\/)id_(rsa|ed25519|ecdsa)/i, /\.(pem|key|p12|pfx)$/i];

function readContextFiles(root, files, budget, extraSecret = []) {
  let out = '', used = 0;
  for (const f of [...new Set(files)]) {
    const abs = path.resolve(root, f);
    if (!abs.startsWith(path.resolve(root) + path.sep)) continue;
    const norm = rel(root, abs);
    // a symlink is judged by where it points: one to ~/.ssh or to secrets.env must not reach an API model
    let real = norm;
    try { real = path.relative(fs.realpathSync(root), fs.realpathSync(abs)).replaceAll('\\', '/'); } catch { /* missing: a new file */ }
    const secret = (p) => SECRET_PATHS.some((re) => re.test(p)) || extraSecret.some((src) => new RegExp(src, 'i').test(p));
    if (!real || /^\.\.(\/|$)/.test(real) || path.isAbsolute(real) || secret(norm) || secret(real)) { out += `\n### ${f}\n(withheld: looks like a secrets file)\n`; continue; }
    let body;
    try { body = fs.readFileSync(abs, 'utf8'); } catch { out += `\n### ${f}\n(does not exist yet: new file)\n`; continue; }
    if (used + body.length > budget) { out += `\n### ${f}\n(omitted: context budget reached)\n`; continue; }
    used += body.length;
    out += `\n### ${f}\n\`\`\`\n${body}\n\`\`\`\n`;
  }
  return out;
}

// ---------------- chat workers (H7) ----------------
const CHAT_JOB = {
  build: 'Implement the task below, and add or update tests for the behaviour you change.',
  fix: 'Fix the bug the task describes with the smallest complete change, and add or adjust a test that would have caught it.',
  test: "Write tests only: do NOT change production code. Use the project's test framework and layout. Your tests must pass on the current code and fail if the behaviour in the acceptance criteria breaks.",
  docs: 'Write or update only the documentation the task asks for. Do not change code.',
};
const CHAT_REPORT = `After the file blocks, end with this report:

## RESULT: DONE | PARTIAL | BLOCKED
## Files changed
- path — one-line summary
## Checks run
- not run (no tool access)
## Notes
- assumptions, open questions, problems you noticed`;
// read roles (review, ask) on a chat API: the role prompts say "open files for context", which a model with no tools
// answers with tool-call JSON instead of a review
const CHAT_READ = 'You are answering through a chat API: you have NO tools. You cannot open files, search or run commands, and nobody will run them for you. Everything you get is in the user message (the diff, and file contents where given). Do not ask to read anything: answer now, in this reply, in the output format above.';
const CHAT_CLOSE = '\n---\nReply now, in this message: a <<<FILE block (whole file) or <<<EDIT block (SEARCH/REPLACE hunks, for an existing file over ~100 lines) for every file the task needs, then the report. You cannot read files or run commands; everything you need is above.\n';
const CHAT_REPAIR = 'Your reply had no <<<FILE blocks, so nothing was applied. You have no tools: you cannot read files, search or run commands, and nobody will do it for you. Everything you need is in my first message. Reply now with the complete <<<FILE blocks for every file the task needs (exact format: a line "<<<FILE path", the whole file, then a line "FILE>>>"), then the report.';
const chatEditRepair = (failed) => `These EDIT blocks were not applied, and nothing in those files changed: ${failed.join('; ')}. Your other files were applied. Each SEARCH must copy the current lines of the file exactly (same spaces and indentation) and match exactly one place: add surrounding lines to make it unique. Reply now with corrected blocks for only those files (<<<EDIT, or the whole file as <<<FILE), then the report.`;

// ---------------- dispatch ----------------
/**
 * Run a role with fallback.
 * opts: role, task, planPath, taskId, provider, chain, note, files, base, focus, save, noVerify, allowUnverified, allowDirty, onEvent,
 *       worktree (run in an isolated checkout on branch sanchalak/<id> and commit there), worktreeId, replace,
 *       continue (keep working in that task's existing worktree: a retry with a note, by the same worker by default)
 */
/**
 * Run a role with fallback, then (H2) when the winner's work fails verify, hand it once to the next provider in the
 * chain with the real error (H3), instead of the same model repairing itself. Every attempt stays in the summary.
 */
export async function dispatch(cfg, opts) {
  // H1: several attempts in parallel, the best one kept (write roles; --samples or settings.samples)
  let n = Number(opts.samples ?? cfg.settings?.samples ?? 1);
  const write = ROLES[opts.role]?.mode === 'write' && !opts.continue;
  let section = '';
  if (write && opts.planPath && opts.taskId) {
    const abs = path.resolve(cfg.root, opts.planPath);
    if (!fs.existsSync(abs)) throw new UsageError(`plan not found: ${opts.planPath}`);
    section = extractTask(fs.readFileSync(abs, 'utf8'), opts.taskId);
  }
  const files = [...(opts.files || []), ...taskFiles(section)];
  // V9 race (opt-in): --race, or settings.race for small tasks: the fastest free routes start together, the first to
  // pass every check wins and the others stop. It saves waiting, not tokens (two attempts run).
  // S0: priority 'speed' races small tasks unless told not to; 'save' and 'balanced' race only when asked
  const priority = opts.priority || cfg.settings?.priority || 'balanced';
  const race = write && n <= 1 && (opts.race === true || (opts.race !== false && priority !== 'save' && (cfg.settings?.race === true || priority === 'speed')
    && taskSize({ role: opts.role, mode: 'write', body: section || opts.task || '', files }).size === 'small'));
  if (race) n = Math.max(2, Number(cfg.settings?.raceWidth) || 2);
  if (n > 1 && write) {
    const w = await runSamples(cfg, opts, n, { dispatchOnce, chooseChain, section, body: opts.task || '', files, UsageError, race, controllerWorker: controllerWorker(cfg.controller) });
    writeJSON(path.join(cfg.root, w.runDir, 'summary.json'), w);
    recordTeamRun(cfg.root, w);
    return w;
  }
  const s0 = await dispatchOnce(cfg, opts);
  const s = await escalateIfNeeded(cfg, opts, s0);
  // --pair: an adversary from another family tries to break work that passed its checks (src/pair.js)
  if (wantsPair(opts.role, { opts, section, settings: cfg.settings || {} }) && outcome(s) === 'done') {
    const runGit = (dir, args) => { try { return execFileSync('git', ['-c', 'core.fsmonitor=false', ...args], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
    s.pair = await runPair(cfg, { ...opts, section }, s, { dispatchOnce, runVerify, resolveChain, compactDiff, git: runGit, failureBrief });
    if (s.runDir) writeJSON(path.join(cfg.root, s.runDir, 'summary.json'), s);
  }
  recordLessons(cfg, opts, s);
  if (s.runDir && fs.existsSync(path.join(cfg.root, s.runDir, 'summary.json'))) recordTeamRun(cfg.root, s);
  return s;
}

function recordTeamRun(root, summary) {
  try { if (teamEnabled()) appendOutbox(runRecords(summary, { project: projectId(root, teamConfig().salt) })); } catch { /* team recording must never break a run */ }
}

/** Q7: keep what this run taught (diagnosed failures, the controller's --note) for later work in the same area. */
function recordLessons(cfg, opts, s) {
  if (cfg.settings?.lessons === false || !ROLES[opts.role] || ROLES[opts.role].mode !== 'write') return;
  try {
    let section = '';
    if (opts.planPath && opts.taskId) section = extractTask(fs.readFileSync(path.resolve(cfg.root, opts.planPath), 'utf8'), opts.taskId);
    const files = [...(opts.files || []), ...taskFiles(section)];
    if (opts.note) addLesson(cfg.root, { source: 'note', role: opts.role, files, text: opts.note.replace(/\s+/g, ' ').trim().slice(0, 300) });
    for (const l of lessonsFromRun(s, { files })) addLesson(cfg.root, l);
    // V1: the winner did this kind of work right here: its earlier failures in this area stop demoting it
    if (s.winner && outcome(s) === 'done') { const n = resolveLessons(cfg.root, { provider: s.winner, role: opts.role, files }); if (n) s.lessonsResolved = n; }
    // V1: a lesson that keeps coming back is worth a permanent rule (the user decides)
    const promo = promotable(readLessons(cfg.root)).filter((l) => lessonMatches(l, { role: opts.role, files }));
    if (promo.length) s.promotable = promo.slice(0, 3).map((l) => ({ id: l.id, count: l.count, text: l.text || GUIDANCE[l.kind] || l.kind }));
  } catch { /* lessons are a help, never a reason for a run to fail */ }
}

async function escalateIfNeeded(cfg, opts, first) {
  let s = first;
  const rounds = cfg.settings?.escalateRounds ?? 1;
  for (let round = 1; round <= rounds && shouldEscalate(s, opts, cfg.settings || {}); round++) {
    // another account of the winner's own CLI is the same model: escalate to a different provider
    const rest = (s.chain || []).slice((s.chain || []).indexOf(s.winner) + 1).filter((n) => n !== s.winner);
    if (!rest.length) break;
    const prev = s;
    const note = `${opts.note ? `${opts.note}\n\n` : ''}A previous worker (${prev.winner}) did this task, and its changes are already in your working copy. They fail these checks:\n${prev.fixBrief}\nKeep what is right, fix what fails, and stay inside the task.`;
    (opts.onEvent || (() => {}))({ type: 'escalate', provider: rest[0], from: prev.winner });
    const next = await dispatchOnce(cfg, {
      ...opts, chain: rest, provider: undefined, note,
      inheritedBase: prev.base, // the starting commit's check, not the half-changed tree's
      inheritedRepro: prev.repro?.before,
      ...(prev.worktree ? { continue: true, worktreeId: prev.worktree.id } : { allowDirty: true, inherited: true }),
    });
    next.attempts = [...prev.attempts, ...next.attempts];
    next.escalated = [...(prev.escalated || []), { from: prev.winner, verify: prev.verify.status, checksFailed: prev.checks?.failed?.length || 0, check: prev.checks?.failed?.[0] || null, run: prev.runDir }];
    if (!next.winner) { // nobody could take it over: the earlier result stands, with the attempts made
      prev.attempts = next.attempts; prev.escalated = next.escalated; prev.warnings.push(`handing the failed work to ${rest.join(', ')} did not work: ${next.attempts.slice(-rest.length).map((a) => `${a.provider}(${a.reason})`).join(', ')}`);
      writeJSON(path.join(cfg.root, prev.runDir, 'summary.json'), prev);
      s = prev; break;
    }
    s = next;
  }
  return s;
}

/** Verify failed on new failures (not only ones the starting commit already had), and handing off is allowed. */
function shouldEscalate(s, opts, settings) {
  if (s.mode !== 'write' || !s.winner || !s.fixBrief) return false;
  if (settings.escalate === false || opts.noEscalate) return false;
  if (s.checks?.failed?.length) return true; // the spec itself fails: always worth handing on
  if (s.repro?.ok === false && !s.repro.waived) return true;
  if (s.verify?.status !== 'FAIL') return false;
  if (s.verify.baseFailed && !s.verify.newFailures?.length) return false;
  return true;
}

/**
 * For the usage log: did the winner's work fail sanchalak's checks? → {} when it passed (or wasn't checked), else
 * { ok: false, reason }. Failures the starting commit already had don't count against the worker.
 */
export function workFailure(s) {
  if (s.checks?.failed?.length) return { ok: false, reason: 'acceptance check failed' };
  if (s.repro?.ok === false && !s.repro.waived) return { ok: false, reason: 'repro failed' };
  if (s.verify?.status === 'FAIL' && !(s.verify.baseFailed && !s.verify.newFailures?.length)) return { ok: false, reason: 'verify failed' };
  return {};
}

async function dispatchOnce(cfg, opts) {
  const { root, settings } = cfg;
  const role = opts.role;
  const meta = ROLES[role];
  if (!meta) throw new UsageError(`unknown role "${role}". Roles: ${Object.keys(ROLES).join(', ')}`);
  const saveRefused = opts.save && writeRefusal(root, opts.save, settings.protectedPaths || []);
  if (saveRefused) throw new UsageError(`--save ${opts.save}: ${saveRefused}. Save inside the repository, outside sanchalak's protected files`);
  const mode = meta.mode;
  const onEvent = opts.onEvent || (() => {});
  let live = () => {}; // set once the run folder exists: the UI's Runs page reads its live.json
  const emit = (e) => { live(e); onEvent(e); };
  const inRepo = git.isRepo(root);
  const useWorktree = !!(opts.worktree || opts.continue);
  const wtId = opts.worktreeId || opts.taskId;
  let prior = null;
  if (opts.continue) {
    if (!wtId) throw new UsageError('--continue needs the task id (--task T3) of the worktree to continue');
    prior = readWorktreeMeta(root, wtId);
    // the same worker fixes its own work unless another one is named
    if (!opts.provider && !opts.chain?.length && prior?.winner && cfg.providers[prior.winner]) opts = { ...opts, provider: prior.winner };
  }
  { const mp = cfg.providers[opts.provider];
    // the web bridge is experimental and off by default: asking for it should not quietly hand the task to another worker
    if (mp?.type === 'manual' && !mp.enabled) throw new UsageError(`"${opts.provider}" (the web chat bridge, experimental) is off: turn it on in sanchalak ui → Providers, then run this again`); }
  if (useWorktree && mode !== 'write') throw new UsageError(`--worktree is for write roles (build, fix, test, docs); ${role} is read-only and can already run in parallel`);
  const preWarnings = [];

  // ---- safety
  if (mode === 'write' && useWorktree) {
    // the worker gets its own checkout on its own branch, so the current branch and tree state don't matter
    if (!inRepo) throw new UsageError('--worktree needs a git repo');
    if (!git.hasCommits(root)) throw new UsageError('the repo has no commits yet: make an initial commit first');
    if (git.isDirty(root)) preWarnings.push('your working tree has uncommitted changes; the worktree starts from the last commit and does not include them');
  } else if (mode === 'write') {
    if (!inRepo) throw new UsageError('write roles need a git repo, so failed attempts can be stashed and diffs reviewed (run: git init && git commit --allow-empty -m init)');
    if (!git.hasCommits(root)) throw new UsageError('the repo has no commits yet: make an initial commit first');
    const b = git.branch(root);
    if ((settings.protectedBranches || []).includes(b)) throw new UsageError(`on protected branch "${b}". Create a branch first: git switch -c feat/<name>`);
    if (settings.requireCleanTree && git.isDirty(root) && !opts.allowDirty) {
      throw new UsageError('working tree is dirty. Commit or stash first (or pass --allow-dirty, which turns off stash-on-failure)');
    }
  }

  // ---- task body
  let body = '', planText = '', section = '', planGate = null;
  let diffBytes = 0, reviewSaved = 0; // full review diff size (for the selector) and what compacting it saved
  if (opts.planPath) {
    const planAbs = path.resolve(root, opts.planPath);
    if (!fs.existsSync(planAbs)) throw new UsageError(`plan not found: ${opts.planPath}`);
    planText = fs.readFileSync(planAbs, 'utf8').replace(/\r\n?/g, '\n');
  }
  if (role === 'review') {
    if (!inRepo) throw new UsageError('review needs a git repo');
    const base = opts.base || git.defaultBase(root);
    // compact: whitespace-only changes, lockfiles and build output left out (listed), 2 lines of context
    const cd = compactDiff(root, { base, maxFileLines: 400 });
    if (cd.empty) throw new UsageError(`nothing to review: no changes vs ${base}`);
    let diff = cd.text;
    diffBytes = cd.fullChars;
    reviewSaved = Math.max(0, cd.fullChars - cd.chars);
    const max = settings.maxDiffBytes || 100000;
    if (diff.length > max) diff = diff.slice(0, max) + `\n... [diff truncated at ${max} bytes: open the changed files directly for the rest]\n`;
    body = (opts.planPath ? `Plan file: ${opts.planPath}\n` : '') + (opts.focus ? `Extra focus: ${opts.focus}\n` : '') +
      (opts.task ? `Context from the orchestrator: ${opts.task}\n` : '') + `\n# DIFF (vs ${base})\n\`\`\`diff\n${diff}\n\`\`\`\n`;
  } else if (opts.taskId) {
    if (!planText) throw new UsageError('--task needs --plan');
    section = extractTask(planText, opts.taskId);
    if (!section) throw new UsageError(`task "${opts.taskId}" not found in ${opts.planPath} (expected a heading like "### ${opts.taskId}: title")`);
    const open = mode === 'write' ? openQuestions(planText) : [];
    if (open.length && !opts.allowOpenQuestions) {
      throw new UsageError(`${opts.planPath} still has ${open.length} open question(s): ${open.map((q) => `"${q}"`).join('; ')}. ` +
        'Answer them in the plan (mark "- [x] question → answer") before handing out tasks, or pass --allow-open-questions');
    }
    // Q1: a task a worker can't do well (no files, nothing checkable, no verify, too big) goes back to the controller
    // Q11: rules in the plan that contradict each other for this task's functions (a warning: the task still runs)
    if (mode === 'write') for (const w of warningsForTask(planWarnings(planText), section)) preWarnings.push(`plan: ${w.message}`);
    if (mode === 'write') planGate = settings.planGate === false ? { status: 'off' } : opts.allowWeakPlan ? { status: 'waived' } : { status: 'pass' };
    if (mode === 'write' && settings.planGate !== false && !opts.allowWeakPlan) {
      const problems = checkTask(section, { verifyCmd: detectVerify(root, settings), maxFiles: settings.maxTaskFiles || 4 });
      if (problems.length) throw new UsageError(`${opts.taskId} isn't ready to hand to a worker:\n  - ${problems.join('\n  - ')}\nFix the task in ${opts.planPath} (sanchalak plan check ${opts.planPath}), or pass --allow-weak-plan`);
    }
    const notes = useWorktree ? extractSection(planText, 'Design notes') : '';
    body = useWorktree
      ? `Plan: ${opts.planPath} (its Design notes are copied below; the file itself may not exist in your checkout)\nYour task id: ${opts.taskId}\n\n## Design notes\n${notes || '(none)'}\n\n${section}\n`
      : `Plan file: ${opts.planPath} (read its Design notes)\nYour task id: ${opts.taskId}\n\n${section}\n`;
    if (opts.task) body += `\nAdditional instructions: ${opts.task}\n`;
  } else if (opts.task) {
    body = opts.task + '\n' + (opts.planPath ? `\nRelated plan file: ${opts.planPath}\n` : '');
  } else {
    throw new UsageError(role === 'ask' ? 'ask needs a question' : `${role} needs a task: --plan <file> --task <id>, or a task description`);
  }
  // Q4: a fix starts from the bug. With a repro command, sanchalak runs it before and after; without one, the worker
  // writes a test that fails on the original code, and sanchalak checks that it really does
  const reproCmd = mode === 'write' ? ((section.match(/\*\*repro:\*\*\s*`([^`]+)`/i) || [])[1] || '').trim() : '';
  const wantsRegression = role === 'fix' && !reproCmd && settings.requireRepro !== false;
  if (reproCmd) body += `\n## Reproduce\nsanchalak runs \`${reproCmd}\`. It fails now (that is the bug) and must pass after your fix.\n`;
  else if (wantsRegression) body += '\n## Regression test first\nWrite a test that fails because of this bug, then fix the code so it passes. sanchalak runs your new test against the ORIGINAL code: it must fail there, or it proves nothing.\n';
  if (opts.note) body += `\n## Orchestrator note (important)\n${opts.note}\n`;
  let continueNote = '';
  let handoverNote = '';

  // skills from the library that match this task: listed for agents (they open what they need), inlined for API models
  // Q7: what earlier work in this area taught (the controller's notes, diagnosed failures)
  const lessons = mode === 'write' && cfg.settings?.lessons !== false ? lessonsPrompt(root, { role, files: [...(opts.files || []), ...taskFiles(section)] }, { max: settings.lessonsInPrompt ?? 5 }) : { text: '', ids: [] };
  if (lessons.text) body += lessons.text;
  // Q8: the project's rules (.sanchalak/rules) that apply to this task's files
  const rules = mode === 'write' ? rulesPrompt(root, [...(opts.files || []), ...taskFiles(section)]) : '';
  if (rules) body += rules;
  const lessonIds = lessons.ids;
  const skillTask = { role, files: [...(opts.files || []), ...taskFiles(section)], body };
  const skillsAgent = skillsForTask(root, skillTask), skillsChat = skillsForTask(root, skillTask, { inline: true });
  let agentPrompt = `${loadPrompt('_worker')}\n${loadPrompt(meta.prompt)}\n---\n# TASK (role: ${role})\n${body}${skillsAgent.text ? `\n${skillsAgent.text}` : ''}`;
  // H5: the criteria again at the very end, with how to answer them
  const criteria = mode === 'write' ? taskAcceptance(section) : [];
  const recite = acceptancePrompt(criteria);
  // H7: chat models (no tools) get their own instructions: everything inlined, no "read the files" steps, answer now.
  // Fixed text only, so providers can cache it (H8); the task goes in the user message.
  const chatSystem = mode === 'write'
    ? `${loadPrompt('_chat_worker')}\n## Your job\n${CHAT_JOB[role] || CHAT_JOB.build}\n\n${loadPrompt('_chat_write')}\n\n${CHAT_REPORT}`
    : `${loadPrompt('_worker')}\n${loadPrompt(meta.prompt)}\n\n${CHAT_READ}`;
  let work = root; // where the worker runs: the repo, or its own worktree
  // V12: seconds spent in each step of this run (context, base, guard, verify, checks, repro, isolate, review)
  const timings = {};
  const timed = (k, fn) => {
    const t0 = Date.now();
    const done = () => { timings[k] = Math.round(((timings[k] || 0) + (Date.now() - t0) / 1000) * 10) / 10; };
    const r = fn();
    if (r && typeof r.then === 'function') return r.finally(done);
    done(); return r;
  };
  // Q2: facts gathered once per run (task files, callers, verify, architecture), in the form each kind of worker uses
  const packs = {};
  const packFor = (kind, small = false) => {
    if (settings.contextPack === false) return '';
    const k = small ? `${kind}-small` : kind;
    if (packs[k] === undefined) {
      packs[k] = timed('context', () => contextPack(work, { files: [...(opts.files || []), ...taskFiles(section)].flatMap(expandBraces), verifyCmd: detectVerify(work, verifySettings), kind, budget: small ? 1500 : settings.contextPackBytes || 4000 }));
    }
    return packs[k];
  };
  // E3: a short task that names no files gets up to 3 likely ones as context (never as allowed files); found once per run
  let likely;
  const likelyFiles = () => (likely ??= mode === 'write' && settings.promptOptimizer !== false && ![...(opts.files || []), ...taskFiles(section)].length
    ? thinTaskFiles(work, section || body, { protectedPaths: settings.protectedPaths || [] }) : []);
  // V13: small = a local model's prompt: no project map, a shorter AGENTS.md and context pack, fewer file bytes
  const chatContext = ({ small = false } = {}) => {
    let ctx = '';
    const sections = { agents: 0, notes: 0, map: 0, files: 0, pack: 0 };
    const optimize = settings.promptOptimizer !== false;
    const listedFiles = [...(opts.files || []), ...taskFiles(section)];
    const thinFiles = likelyFiles();
    // squeezed part by part (so section sizes add up), never the file contents: a file may hold its own ``` fences
    const sq = (t) => (optimize ? squeeze(t) : t);
    const agents = path.join(work, 'AGENTS.md');
    if (fs.existsSync(agents)) {
      const text = fs.readFileSync(agents, 'utf8').slice(0, small ? 6000 : 20000);
      const cleaned = optimize ? workerAgentsMd(text) : text;
      if (cleaned) { const part = sq(`# AGENTS.md (project rules, authoritative)\n${cleaned}\n`); ctx += part; sections.agents += part.length; }
    }
    const notes = planText && extractSection(planText, 'Design notes');
    if (notes && (!optimize || !body.includes(notes))) { const part = sq(`\n# Design notes from ${opts.planPath}\n${notes}\n`); ctx += part; sections.notes += part.length; }
    if (mode === 'write' && inRepo && !small) {
      const near = optimize ? [...new Set(listedFiles.flatMap(expandBraces).map((f) => f.replace(/^\.\//, '').split('/')[0]).filter((d) => d && !d.includes('.')))] : [];
      let map = timed('context', () => repoMap(work, near.length
        ? { budget: Math.min(1500, settings.repoMapBytes || 6000), near }
        : { budget: settings.repoMapBytes || 6000 }));
      if (optimize) map = mapWithout(map, listedFiles.flatMap(expandBraces));
      if (map) { const part = sq(`\n# Project map (files, and the names each code file defines)\n${map}\n`); ctx += part; sections.map += part.length; }
    }
    const files = [...listedFiles, ...thinFiles];
    if (files.length) { const part = `\n# Relevant files (current content)\n${readContextFiles(work, files, small ? Math.min(settings.maxContextBytes || 60000, 20000) : settings.maxContextBytes || 60000, settings.protectedPaths || [])}`; ctx += part; sections.files += part.length; }
    if (mode === 'write') { const part = sq(packFor('chat', small)); ctx += part; sections.pack += part.length; }
    return { text: ctx, sections };
  };

  // ---- run dir
  const runsDir = path.join(root, PROJECT_DIRNAME, 'runs');
  fs.mkdirSync(runsDir, { recursive: true });
  if (!fs.existsSync(path.join(runsDir, '.gitignore'))) fs.writeFileSync(path.join(runsDir, '.gitignore'), '*\n');
  const stamp = timestamp();
  // a run folder of its own, even for runs started in the same second on the same task (parallel samples, a race,
  // two terminals): mkdir without `recursive` fails if the folder exists, so the next free suffix is taken
  const runBase = path.join(runsDir, `${stamp}-${role}${opts.taskId ? '-' + opts.taskId.replace(/[^\w.-]/g, '') : ''}`);
  let runDir = runBase;
  for (let n = 2; ; n++) {
    try { fs.mkdirSync(runDir); break; } catch (e) { if (e.code !== 'EEXIST') throw e; runDir = `${runBase}-${n}`; }
  }
  fs.writeFileSync(path.join(runDir, 'task.md'), body);
  // what the run is doing now, for the Runs page while summary.json doesn't exist yet (it's written at the end)
  const liveFile = path.join(runDir, 'live.json'), liveStart = new Date().toISOString();
  live = (e) => { const step = stepText(e); if (step) try { writeJSON(liveFile, { role, task: opts.taskId || null, plan: opts.planPath || null, startedAt: liveStart, step, since: new Date().toISOString(), limitMs: e.type === 'try' ? e.limitMs || 0 : 0 }); } catch { /* the page shows "running" */ } };
  live({ type: 'start' });

  const summary = {
    role, mode, startedAt: new Date().toISOString(), task: opts.taskId || null, plan: opts.planPath || null, attempts: [], winner: null, model: null,
    report: null, status: null, changed: [], applied: [], rejected: [], warnings: [...preWarnings], verify: null, runDir: rel(root, runDir), exitCode: 3,
    ...(planGate ? { planGate } : {}),
    timings, // V12: filled in as the run goes (seconds per step); workers' own time is in attempts[].seconds
  };
  let ioDir = runDir; // where CLI workers get their prompt/output files
  let wtBase = ''; // the commit a worktree started from
  let mainBefore = null;
  if (useWorktree) {
    let wt;
    try { wt = opts.continue ? openWorktree(root, wtId) : createWorktree(root, wtId || `${role}-${stamp}`, { replace: opts.replace, start: opts.startAt || 'HEAD' }); } catch (e) { throw new UsageError(e.message); }
    if (!wt.continued) writeWorktreeMeta(root, wt.id, { role, plan: opts.planPath || null, task: opts.taskId || null });
    work = wt.dir;
    wtBase = wt.base;
    // keep the prompt file out of the main repo: agents that see its path may start working there instead
    ioDir = path.join(path.dirname(wt.dir), '.io', `${wt.id}-${stamp}`);
    fs.mkdirSync(ioDir, { recursive: true });
    mainBefore = new Set(git.status(root).split('\n').filter(Boolean));
    summary.worktree = { id: wt.id, branch: wt.branch, dir: wt.dir, base: wt.base.slice(0, 7), commit: null, linked: wt.linked, ...(wt.continued ? { continued: true } : {}) };
    if (wt.continued) {
      const done = git.diffStatVs(wt.dir, wt.base);
      continueNote = `\n## You are continuing this task\nThis checkout already holds the earlier work on it (branch ${wt.branch}). Do not start over: review what is there, keep what is right and fix what the orchestrator note asks.\n${done ? `Changed so far (vs ${wt.base.slice(0, 7)}):\n\`\`\`\n${done}\n\`\`\`\n` : ''}`;
      body += continueNote;
      agentPrompt += continueNote;
    }
    emit({ type: 'worktree', dir: wt.dir, branch: wt.branch });
  }
  const quotaRe = new RegExp(settings.quotaPattern, 'i');
  const etaMs = parseDuration((section.match(/\*\*eta:\*\*\s*([^\n]+)/i) || [])[1]);
  const limitFor = (p, kind) => workerTimeout(p, kind, settings, { etaMs, timeoutMs: opts.timeoutMs });
  const runSize = taskSize({ role, mode, body: section || body, files: [...(opts.files || []), ...taskFiles(section)] }).size; // S1: speed stats per size
  const picked = chooseChain(cfg, role, { provider: opts.provider, chain: opts.chain, section, body, files: [...(opts.files || []), ...taskFiles(section)], diffBytes, priority: opts.priority });
  // Q7: a provider that failed this kind of work here twice goes to the back (never when the chain was given explicitly)
  if (mode === 'write' && !['chain', 'provider'].includes(picked.how) && cfg.settings?.lessons !== false) {
    const d = demoteByLessons(root, picked.chain.map((c) => c.name), { role, files: [...(opts.files || []), ...taskFiles(section)], after: settings.demoteAfter ?? 2 });
    // a provider with accounts has one entry per account: keep all of them, in their order
    if (d.demoted.length) { picked.chain = [...new Set(d.chain)].flatMap((n) => picked.chain.filter((c) => c.name === n)); summary.lessonsDemoted = d.demoted; }
  }
  const chain = picked.chain;
  summary.chain = chain.filter((c) => !c.skip).map((c) => c.name);
  if (lessonIds.length) summary.lessons = lessonIds;
  if (picked.how === 'selector' && picked.note) summary.selector = picked.note;
  if (skillsAgent.names.length) summary.skills = skillsAgent.names;
  if (picked.how === 'plan' || picked.how === 'route') summary.route = picked.note;
  // H4: verify the starting commit first (cached per commit), so failures that were already there aren't blamed on
  // the worker. Before preDirty: anything the check itself leaves behind (build output) isn't credited to the worker.
  const verifyOn = mode === 'write' && inRepo && settings.autoVerify !== false && !opts.noVerify;
  const taskVerifyCmd = useWorktree ? (section.match(/\*\*verify:\*\*\s*`([^`]+)`/i) || [])[1]?.trim() : '';
  const verifySettings = taskVerifyCmd && !taskVerifyCmd.includes('<') ? { ...settings, verify: taskVerifyCmd } : settings;
  if (opts.inheritedBase) summary.base = opts.inheritedBase;
  else if (verifyOn && settings.checkBase !== false && !opts.continue && !opts.inherited) {
    emit({ type: 'base' });
    const b = await timed('base', () => baseVerify(root, work, verifySettings, path.join(runDir, 'base-verify.log')));
    if (b) {
      summary.base = { status: b.status, cmd: b.cmd, head: b.head, cached: !!b.cached, log: b.log ? rel(root, b.log) : null, failures: (b.failures || []).slice(0, 50) };
      if (b.status === 'FAIL') {
        summary.warnings.push(`verify already fails on the starting commit ${b.head} (${b.cmd}), before any worker change. Those failures are not this worker's; see ${summary.base.log}`);
        const note = `\n## Note: the project's checks already fail before your change\n\`${b.cmd}\` fails on the starting commit. Failing lines:\n\`\`\`\n${(b.failures || []).slice(0, 15).join('\n') || '(see the log)'}\n\`\`\`\nDon't fix failures unrelated to your task, and don't add new ones. In your report, say which failures were already there.\n`;
        body += note; agentPrompt += note;
      }
    }
  }
  // Q4: the repro must fail before any change, or the bug isn't reproduced and a worker can't prove a fix
  if (reproCmd) {
    if (opts.inheritedRepro) summary.repro = { cmd: reproCmd, before: opts.inheritedRepro };
    else if (!opts.continue && !opts.inherited) {
      emit({ type: 'repro' });
      const b = await timed('repro', () => runRepro(work, reproCmd, path.join(runDir, 'repro-before.log'), 300_000, settings));
      summary.repro = { cmd: reproCmd, before: b.status };
      if (b.status === 'PASS' && !opts.allowNoRepro) {
        if (useWorktree && !summary.worktree?.continued) { removeWorktree(root, summary.worktree.id, { force: true }); }
        throw new UsageError(`the repro for ${opts.taskId} already passes before any change (\`${reproCmd}\`), so it doesn't reproduce the bug. Fix the repro command in ${opts.planPath}, or pass --allow-no-repro`);
      }
    }
  }
  // files already modified before the run (allowed with --allow-dirty): can't be credited to the worker
  // (a hand-off from a previous worker in this run inherits its changes: they count as this task's work)
  const preDirty = mode === 'write' && inRepo && !opts.inherited ? new Set(git.changedFiles(work)) : new Set();
  let winnerText = '', lastPromptChars = 0, pendingUsage = null;
  // hooks and .git/config can run programs: snapshot them so whatever a worker writes there is undone
  const control = inRepo ? git.snapshotControl(work) : null;
  // sanchalak's git-ignored files (AGENTS.md, plans, skills): git can't see a worker's edits there, so keep a copy
  const restoreLocal = snapshotLocal(root, work);
  const headBefore = inRepo ? git.head(work) : '';
  const hooksRel = inRepo ? git.repoHooksPath(work) : null;
  const protectedExtra = [...(settings.protectedPaths || []), ...(hooksRel ? [`^${hooksRel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`] : [])];

  providers: for (let ci = 0; ci < chain.length; ci++) {
    const c = chain[ci];
    if (opts.signal?.aborted) { summary.cancelled = true; break; } // V9: another attempt in the race already passed
    if (c.skip) { summary.attempts.push({ provider: c.name, ...(c.account ? { account: c.account.label } : {}), ok: false, reason: c.skip, skipped: true, next: nextStep(c.skip, { name: c.name, p: c.p, account: c.account?.label }) }); emit({ type: 'skip', provider: c.name, reason: c.skip }); continue; }
    const kind = providerKind(c.p);
    if (mode === 'read' && kind === 'agent' && !readOnlyEnforced(c.p)) {
      summary.warnings.push(`${c.name} cannot be held to read-only (only the prompt asks it not to edit). Check git status after this run`);
    }
    // chat APIs, and agents whose read mode has no tools (goose), get the project context inlined
    const inline = kind === 'chat' || (mode === 'read' && CLI_PRESETS[c.p.preset]?.readInlineContext);
    // a per-provider addition (settings: providers.<name>.promptExtra), e.g. extra guidance a small model needs
    const extra = c.p.promptExtra ? `\n## Note for this model\n${c.p.promptExtra}\n` : '';
    // V13: a model on this machine gets the small prompt (settings.localPromptProfile: false keeps the full one)
    const local = kind === 'chat' && providerLocation(c.p) === 'local-model';
    // the context (same for every attempt and repair turn) comes first, so it can be cached as a prefix (H8)
    const context = inline ? chatContext({ small: local && settings.localPromptProfile !== false }) : { text: '', sections: {} };
    const stable = context.text;
    const thinFiles = likelyFiles();
    const likelyList = thinFiles.length ? `\nLikely relevant files (not listed in the task):\n${thinFiles.map((f) => `- ${f}`).join('\n')}\n` : '';
    const promptFor = () => {
      const chatBody = `${body.replace('(read its Design notes)', '(its Design notes are included above)')}${handoverNote}`;
      const attemptAgentPrompt = `${agentPrompt}${handoverNote}`;
      const userPrompt = inline
        ? `${stable}\n---\n# TASK (role: ${role})\n${chatBody}${skillsChat.text ? `\n${skillsChat.text}` : ''}${extra}${recite}${mode === 'write' ? CHAT_CLOSE : ''}`
        : attemptAgentPrompt + likelyList + (mode === 'write' ? packFor('agent') : '') + extra + recite;
      return { chatBody, userPrompt };
    };
    let { chatBody, userPrompt } = promptFor();
    // never skip the last route that would actually run: a provider's own "out of quota" answer beats none
    if (chain.slice(ci + 1).some((x) => !x.skip)) {
      const reason = headroom(cfg, c.name, { tokens: Math.round(userPrompt.length / CHARS_PER_TOKEN) });
      if (reason) {
        summary.attempts.push({ provider: c.name, ...(c.account ? { account: c.account.label } : {}), ok: false, reason, skipped: true,
          next: nextStep(reason, { name: c.name, p: c.p, account: c.account?.label }) });
        emit({ type: 'skip', provider: c.name, reason });
        continue providers;
      }
    }
    // the provider's model, then its fallback models: a model that is rate-limited is skipped until its cooldown ends
    let { models, auto } = await modelsToTry(c.key || c.name, c.p, kind);
    let timeouts = 0;
    const resets = []; // V8: quota reset times seen on this provider's models in this run
    // families whose quota ran out in this run ('' = the CLI's default model, so its default family)
    const quotaFams = new Set();
    const famOf = (m) => modelFamily(m) || c.p.defaultFamily || CLI_PRESETS[c.p.preset]?.defaultFamily || '';
    // its own model is cooling down, but it can list others (agy: another model family may still have quota)
    if (!models.length && auto && !getCooldowns()[c.key || c.name]) { models = await auto(); auto = null; }
    if (!models.length) {
      const reason = 'every model is cooling down';
      summary.attempts.push({ provider: c.name, ok: false, reason, skipped: true }); emit({ type: 'skip', provider: c.name, reason });
      continue;
    }
    // two accounts of one provider each keep their own log (codex-cli.work2.log), so a quota hit stays readable
    const logStem = c.account && c.account.label !== 'default' ? `${c.name}.${c.account.label}` : c.name;
    modelsLoop: for (let mi = 0; mi < models.length; mi++) {
      const model = models[mi];
      for (let retry = false; ; retry = true) {
        if (mi > 0 || retry) ({ chatBody, userPrompt } = promptFor());
        if (opts.signal?.aborted) { summary.cancelled = true; break providers; }
        emit({ type: 'try', provider: c.name, kind, model: mi ? model : undefined, limitMs: limitFor(c.p, kind).timeoutMs });
        const before = inRepo ? git.stateHash(work) : null;
        const t0 = Date.now();
        lastPromptChars = userPrompt.length;
        if (!summary.prompt) {
          const sections = Object.fromEntries(['system', 'agents', 'notes', 'map', 'files', 'pack', 'task', 'skills', 'other'].map((k) => [k, 0]));
          sections.system = inline ? chatSystem.length : 0;
          for (const k of ['agents', 'notes', 'map', 'files', 'pack']) sections[k] = context.sections[k] || 0;
          if (inline) {
            const taskPart = `\n---\n# TASK (role: ${role})\n${chatBody}`;
            sections.task = taskPart.length;
            sections.skills = skillsChat.text ? `\n${skillsChat.text}`.length : 0;
            sections.other = userPrompt.length - stable.length - taskPart.length - sections.skills;
          } else {
            const systemPart = `${loadPrompt('_worker')}\n${loadPrompt(meta.prompt)}\n---\n`;
            const taskPart = `# TASK (role: ${role})\n${body}`;
            sections.system = systemPart.length;
            sections.task = taskPart.length;
            sections.skills = skillsAgent.text ? `\n${skillsAgent.text}`.length : 0;
            sections.pack = packFor('agent').length;
            sections.other = userPrompt.length - sections.system - sections.task - sections.skills - sections.pack;
          }
          const chars = inline ? chatSystem.length + userPrompt.length : userPrompt.length;
          summary.prompt = { chars, estTokens: Math.round(chars / CHARS_PER_TOKEN), sections };
        }
        const p = model === (c.p.model || '') ? c.p : { ...c.p, model };
        // V13: a local server cuts a prompt longer than its window without an error: check it fits before sending
        const promptTokens = estimateTokens(`${chatSystem}\n${userPrompt}`);
        const win = local && p.model && settings.localContextCheck !== false ? await localWindow(p) : null;
        const tooBig = win && promptTokens + (p.maxTokens || 2048) > win.window;
        // one call at a time per local server (it shares one machine); a provider's own maxParallel wins
        // a CLI worker's output as it arrives, for the running run's page (src/runs.js runDetail)
        const logBase = `${logStem}${mi ? `.${mi + 1}` : ''}${retry ? '.retry' : ''}`;
        const liveLog = path.join(runDir, `${logBase}.live.log`);
        const slotKey = local ? `local:${(() => { try { return new URL(c.p.baseUrl).host; } catch { return c.name; } })()}` : (c.key || c.name);
        let res = kind === 'chat' && !p.model
          ? { ok: false, text: '', reason: 'no model set, and its model list could not be fetched', log: '' }
          : tooBig ? { ok: false, text: '', reason: `context too small: the prompt needs ~${promptTokens + (p.maxTokens || 2048)} tokens with the answer, ${p.model} runs with ${win.window} (${win.server})`, log: '' }
          : await withSlot(slotKey, c.p.maxParallel ?? CLI_PRESETS[c.p.preset]?.maxParallel ?? (local ? 1 : undefined), () => runProvider(c.name, p, { mode, prompt: userPrompt, stableChars: stable.length, system: chatSystem, cwd: work, runDir: ioDir, quotaRe, account: c.account,
            allowCommands: buildCommands(settings), ...limitFor(c.p, kind), signal: opts.signal, manualAnswer: opts.manualAnswer, liveLog }), () => emit({ type: 'wait', provider: c.name }));
        if (p !== c.p && p.model && !res.model) res.model = p.model;
        // V13: the server counted far fewer prompt tokens than were sent: it cut the prompt (any server, window known or not)
        if (local && res.ok && res.tokens?.input && res.tokens.input < promptTokens * 0.5) {
          summary.warnings.push(`${c.name} (${p.model}) saw only ${res.tokens.input} prompt tokens of about ${promptTokens}: the local server cut the prompt, so the answer may ignore the task's files. Raise the model's context (OLLAMA_CONTEXT_LENGTH, or num_ctx)`);
        }
        const tampered = control ? git.restoreControl(control) : [];
        const putBack = restoreLocal();
        if (putBack.length) summary.warnings.push(`${c.name} changed sanchalak's own files, which workers must not edit. sanchalak put them back: ${putBack.join(', ')}`);
        if (tampered.length) summary.warnings.push(`${c.name} changed git hooks or config, which can run programs. sanchalak put them back: ${tampered.join(', ')}`);
        if (headBefore && git.head(work) !== headBefore) summary.warnings.push(`${c.name} made git commits itself (HEAD moved from ${headBefore.slice(0, 8)}). Check them with git log before merging`);
        fs.writeFileSync(path.join(runDir, `${logBase}.log`), res.log || '');
        fs.rmSync(liveLog, { force: true }); // the full log above replaces it

        if (res.ok && kind === 'chat' && mode === 'write') {
          let { applied, rejected, edits } = applyFileBlocks(work, parseFileBlocks(res.text), protectedExtra);
          // H7: a reply without file blocks, or with an EDIT whose SEARCH didn't match, gets one repair turn
          const failedEdits = rejected.filter((r) => /\((SEARCH \d|EDIT )/.test(r));
          if ((!parseFileBlocks(res.text).length || failedEdits.length) && settings.chatRepair !== false && c.p.type !== 'manual') {
            emit({ type: 'repair', provider: c.name });
            const again = await runProvider(c.name, p, { mode, prompt: userPrompt, stableChars: stable.length, system: chatSystem, cwd: work, runDir: ioDir, quotaRe, ...limitFor(c.p, kind), signal: opts.signal,
              history: [{ role: 'assistant', content: res.text.slice(0, 8000) }, { role: 'user', content: failedEdits.length ? chatEditRepair(failedEdits) : CHAT_REPAIR }] });
            const sum = (a, b) => (a || b ? Object.fromEntries([...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].map((k) => [k, (a?.[k] || 0) + (b?.[k] || 0)])) : undefined);
            res = { ...(again.ok ? again : { ...res, text: res.text }), tokens: sum(res.tokens, again.tokens), log: `${res.log}\n\n==== repair turn ====\n${again.log || ''}`, repaired: true };
            fs.writeFileSync(path.join(runDir, `${logBase}.log`), res.log || '');
            if (again.ok) {
              const r2 = applyFileBlocks(work, parseFileBlocks(again.text), protectedExtra);
              applied = [...new Set([...applied, ...r2.applied])];
              rejected = [...rejected.filter((r) => !r2.applied.some((a) => r.startsWith(`${a} (`))), ...r2.rejected];
              edits = [...edits, ...r2.edits];
            }
          }
          summary.rejected.push(...rejected);
          if (edits.length) res.edits = edits;
          if (!applied.length) res = { ...res, ok: false, reason: failedEdits.length && rejected.length ? `edit not applied: ${rejected[0]}` : rejected.length ? 'only protected/outside files returned' : 'no file blocks in reply' };
          else summary.applied = applied;
        }
        // H6: the edit guard. Broken syntax, or a function/class the task names that still doesn't exist anywhere,
        // rejects the attempt before verify (its edits are stashed and the next provider or model runs)
        let guard = null;
        if (res.ok && mode === 'write' && inRepo) {
          const edited = git.changedFiles(work).filter((f) => !preDirty.has(f));
          const syntax = settings.syntaxCheck === false ? [] : timed('guard', () => syntaxErrors(work, edited));
          const missing = settings.contractCheck === false || !section ? [] : missingContract(work, section);
          // the export check: names the acceptance checks call, or the plan says to export, need a NAMED export (JS/TS)
          const noExport = settings.contractCheck === false || !section || !['build', 'fix'].includes(role) ? []
            : unexported(work, `${notesForFiles(extractSection(planText, 'Design notes'), taskFiles(section).flatMap(expandBraces))}\n${section}`, taskFiles(section).flatMap(expandBraces), parseChecks(criteria).map((x) => x.expr)).filter((n) => !missing.includes(n));
          if (syntax.length || missing.length || noExport.length) {
            guard = { syntax, missing, unexported: noExport };
            res = { ...res, ok: false, reason: syntax.length ? `syntax error in ${syntax.map((x) => x.file).join(', ')}`
              : missing.length ? `missing from the code: ${missing.join(', ')} (the task names ${missing.length > 1 ? 'them' : 'it'})`
                : `not exported by name: ${noExport.join(', ')} (the task needs \`export\` under exactly that name)` };
            summary.warnings.push(`${c.name}: ${syntax.length ? syntax.map((x) => `${x.file}: ${x.error}`).join('; ')
              : missing.length ? `the task names ${missing.join(', ')}, but the code doesn't define ${missing.length > 1 ? 'them' : 'it'}`
                : `${noExport.join(', ')} ${noExport.length > 1 ? 'are' : 'is'} not exported under that name (an \`export default\` or an unexported function doesn't count)`}`);
          }
        }
        const attempt = { provider: c.name, kind, ok: res.ok, reason: res.ok ? 'ok' : res.reason, seconds: Math.round((Date.now() - t0) / 100) / 10 };
        if (retry) attempt.retryOf = 'idle';
        if (c.account) attempt.account = c.account.label;
        if (p.model) attempt.model = p.model;
        if (res.repaired) attempt.repaired = true;
        if (res.edits) attempt.edits = { files: res.edits.length, hunks: res.edits.reduce((t, e) => t + e.hunks, 0), savedChars: res.edits.reduce((t, e) => t + e.savedChars, 0) };
        if (guard) attempt.guard = guard;
        if (res.tokens) { attempt.tokens = res.tokens; attempt.cost = estimateCost(c.p, res.tokens); }
        if (res.denied?.length) attempt.denied = res.denied;
        if (res.ok && res.warnings?.length) summary.warnings.push(...res.warnings);
        // W1: the prompt is ready for you to paste into a web chat; the run waits for `sanchalak import`
        if (res.waiting) {
          fs.copyFileSync(res.promptFile, path.join(runDir, 'prompt.md'));
          const keep = ['role', 'task', 'planPath', 'taskId', 'files', 'note', 'base', 'focus', 'save', 'worktree', 'worktreeId', 'noVerify', 'allowUnverified', 'allowScope', 'allowWeakPlan', 'allowNoRepro', 'allowDirty', 'allowOpenQuestions', 'noReview', 'review', 'timeoutMs', 'priority'];
          writeJSON(path.join(runDir, 'request.json'), Object.fromEntries(keep.filter((k) => opts[k] !== undefined).map((k) => [k, opts[k]])));
          summary.waiting = { provider: c.name, prompt: rel(root, path.join(runDir, 'prompt.md')), chars: fs.statSync(res.promptFile).size };
          attempt.next = nextStep(attempt.reason, { name: c.name, run: path.basename(runDir), prompt: summary.waiting.prompt });
          summary.attempts.push(attempt);
          emit({ type: 'waiting', provider: c.name, prompt: summary.waiting.prompt });
          break providers;
        }
        // W1: you chose a web chat; if it can't go (the prompt is too long), stop here rather than spend an agent's quota
        if (c.p.type === 'manual' && !res.ok) {
          attempt.next = nextStep(attempt.reason, { name: c.name });
          summary.attempts.push(attempt);
          emit({ type: 'fail', provider: c.name, reason: attempt.reason });
          break providers;
        }
        // a call stopped because another attempt won the race says nothing about this provider's speed or reliability
        if (res.reason !== 'cancelled' && c.p.type !== 'manual') {
          const lang = taskLang([...(opts.files || []), ...taskFiles(section)]);
          const entry = { provider: c.name, account: c.account?.label, model: res.model || p.model || null, kind: kind === 'agent' ? 'agent' : 'chat', role, size: runSize, ...(lang ? { lang } : {}), project: path.basename(root),
            ok: res.ok, reason: attempt.reason, seconds: attempt.seconds, tokens: res.tokens || null, cost: attempt.cost ?? null,
            ...(res.rateLimit ? { rateLimit: res.rateLimit } : {}) };
          // a write worker's reply is only a success once its work passes the checks: recorded after them (below)
          if (res.ok && mode === 'write') pendingUsage = entry; else recordUsage(entry);
        }
        const changedDuringRead = mode === 'read' && inRepo && before !== git.stateHash(work);
        if (changedDuringRead) summary.warnings.push(`${c.name} changed files during a read-only run. Check git status.`);

        if (res.ok) {
          summary.attempts.push(attempt);
          summary.winner = c.name; summary.account = c.account?.label; summary.model = res.model || p.model || '(default)';
          winnerText = res.text;
          emit({ type: 'ok', provider: c.name });
          break providers;
        }
        const quota = res.reason === 'quota';
        if (res.reason === 'needs sign-in' && c.account) {
          markSignedIn(c.key, false);
          attempt.next = nextStep(attempt.reason, { name: c.name, account: c.account.label });
          summary.attempts.push(attempt);
          emit({ type: 'fail', provider: c.name, reason: attempt.reason });
          continue providers;
        }
        // a CLI worker that went silent gets one immediate restart with the same provider, model and account
        const idleRestart = kind === 'agent' && !retry && String(res.reason || '').startsWith('idle') && !opts.signal?.aborted;
        // another model can help when this one is rate-limited, or (for APIs) when it stalled or answered nothing
        const timedOut = /^timeout/.test(res.reason || '');
        if (timedOut) timeouts++;
        // a free route that hung twice is cooled down, so the next call (the next task, a review) doesn't wait on it again
        if (timedOut && timeouts === 2 && kind === 'chat' && settings.hangCooldownMin !== 0) setCooldown(c.key || c.name, settings.hangCooldownMin ?? 15, 'timed out twice');
        // one more model after a timeout; a second timeout means the provider itself is hanging, so move on
        // V8: two models whose quotas reset at the same moment share one quota (the account's): stop trying models
        // …but only once no family is left untried: agy's Claude and GPT-OSS models share one quota and reset together,
        // while its Gemini models have their own (found 2026-11-14: sanchalak called the account empty, Gemini had 93%)
        if (quota) quotaFams.add(famOf(model));
        if (quota && mi === models.length - 1 && auto) { models = [...models, ...(await auto())]; auto = null; }
        const untried = models.slice(mi + 1).some((m) => !quotaFams.has(famOf(m)));
        const accountWide = quota && res.retryAfterSec > 0 && resets.some((r) => Math.abs(r - res.retryAfterSec) <= 120) && !untried;
        if (quota && res.retryAfterSec > 0) resets.push(res.retryAfterSec);
        const modelProblem = !accountWide && (quota || (kind === 'chat' && /^(timeout|empty output|server 5|model not available)/.test(res.reason || '') && timeouts < 2));
        if (modelProblem && mi === models.length - 1 && auto) { models = [...models, ...(await auto())]; auto = null; }
        const nextModel = models[mi + 1];
        const tryNext = nextModel !== undefined && modelProblem;
        if (quota) {
          const mins = res.retryAfterSec ? Math.max(1, Math.ceil(res.retryAfterSec / 60)) : (settings.cooldownMinutes || 30);
          if (models.length > 1 || mi) setCooldown(modelKey(c.key || c.name, p.model), mins, 'rate limited');
          // the provider itself cools down only when it has no other model left to try
          if (!tryNext) setCooldown(c.key || c.name, mins, accountWide ? 'quota used up for the whole account' : 'rate limited');
          attempt.reason += ` (cooldown ${mins}m)`;
        }
        attempt.next = nextStep(attempt.reason, { name: c.name, p: c.p, log: rel(root, path.join(runDir, `${logBase}.log`)) });
        if (mode === 'write' && (useWorktree || !opts.allowDirty) && git.isDirty(work)) {
          if (!idleRestart && isPartWay(attempt.reason) && settings.handover !== false) {
            const handover = prepareHandover({ work, base: useWorktree ? wtBase : headBefore, provider: c.name, reason: attempt.reason, output: res.text });
            if (handover.ok) {
              attempt.handedOver = true;
              handoverNote = `\n\n${handover.note}\n`;
              summary.handovers ||= [];
              summary.handovers.push({ provider: c.name, files: handover.files, reason: attempt.reason });
            } else {
              summary.warnings.push(`not handed over: ${handover.why}`);
            }
          }
          if (!attempt.handedOver && git.stashPush(work, `sanchalak: failed attempt by ${c.name} ${opts.taskId || role} ${timestamp()}`)) {
            attempt.stashed = true;
            handoverNote = '';
          }
        }
        summary.attempts.push(attempt);
        if (idleRestart) {
          summary.warnings.push(`${c.name} went silent; restarted it once`);
          emit({ type: 'fail', provider: c.name, reason: `${attempt.reason}, restarting once` });
          continue;
        }
        emit({ type: 'fail', provider: c.name, reason: attempt.reason + (tryNext ? `, trying model ${nextModel}` : '') });
        if (!tryNext) break modelsLoop;
        break;
      }
    }
  }

  if (useWorktree) {
    fs.rmSync(ioDir, { recursive: true, force: true });
    const leaked = git.status(root).split('\n').filter((l) => l && !mainBefore.has(l)).map((l) => l.slice(3));
    if (leaked.length) {
      summary.leaked = leaked;
      summary.warnings.push(`files appeared in your MAIN checkout during this run (from this worker, or another one running at the same time): ${leaked.join(', ')}. Inspect them with git status before merging`);
    }
  }
  // V9: the race was won by another attempt while this one worked: stop here, no checks (its worktree is removed by the race)
  if (opts.signal?.aborted) {
    summary.cancelled = true;
    writeJSON(path.join(runDir, 'summary.json'), summary);
    return summary;
  }
  if (!summary.winner) {
    if (summary.waiting) summary.exitCode = EXIT_WAITING;
    // a fresh worktree with nothing in it goes; a continued one keeps the earlier work
    if (useWorktree && !summary.worktree.continued) { removeWorktree(root, summary.worktree.id, { force: true }); summary.worktree.removed = true; }
    writeJSON(path.join(runDir, 'summary.json'), summary);
    return summary;
  }
  summary.quotaWarning = nearLimit(cfg, summary.winner);

  // the controller reads report.md: keep it to the worker's structured answer; the full output stays in the run folder
  const reportPath = path.join(runDir, 'report.md');
  const report = trimReport(winnerText, settings.maxReportBytes || 8000);
  fs.writeFileSync(reportPath, report);
  if (report !== winnerText) fs.writeFileSync(path.join(runDir, 'report.full.md'), winnerText);
  // estimated tokens kept out of a model's context by this run
  const proj = path.basename(root);
  const saved = { report: recordSaving({ source: 'report', chars: winnerText.length - report.length, project: proj }), 'review-diff': recordSaving({ source: 'review-diff', chars: reviewSaved, project: proj }), 'edit-blocks': recordSaving({ source: 'edit-blocks', chars: summary.attempts.at(-1)?.edits?.savedChars || 0, project: proj }) };
  const win = summary.attempts.at(-1);
  if (summary.selector && win && isFreeProvider(cfg.providers[win.provider]) && !isFreeProvider(cfg.providers[(cfg.roles[role] || []).find((n) => providerReadiness(n, cfg.providers[n] || {}).ready)] || {})) {
    saved['free-model'] = recordSaving({ source: 'free-model', tokens: (win.tokens?.input || 0) + (win.tokens?.output || 0) || Math.round((lastPromptChars + winnerText.length) / 4), project: proj });
  }
  const savedTotal = Object.values(saved).reduce((t, n) => t + n, 0);
  if (savedTotal) summary.tokensSaved = { tokens: savedTotal, ...Object.fromEntries(Object.entries(saved).filter(([, n]) => n)) };
  summary.report = rel(root, reportPath);
  summary.status = (winnerText.match(/^#*\s*(RESULT|VERDICT):.*$/m) || [null])[0];
  summary.exitCode = 0;

  if (mode === 'write') {
    summary.changed = git.changedFiles(work);
    const touched = summary.changed.filter((f) => isProtected(f, protectedExtra));
    if (touched.length) summary.warnings.push(`worker modified protected files: ${touched.join(', ')}`);
    if (summary.attempts.at(-1)?.kind === 'agent') { // chat replies are applied from their file blocks, so they can't misreport
      const ev = checkEvidence(winnerText, summary.changed, summary.status, preDirty, [work, root]);
      summary.evidence = { claimed: ev.claimed, notChanged: ev.notChanged, notReported: ev.notReported };
      summary.warnings.push(...ev.warnings);
    }
    if (criteria.length) {
      summary.acceptance = readAcceptance(winnerText, criteria);
      if (settings.requireAcceptance === false) summary.acceptance.waived = true;
    }
    // Q5: files the worker changed that the task doesn't list
    const listed = taskFiles(section).flatMap(expandBraces);
    const sc = scopeCheck(summary.changed.filter((f) => !preDirty.has(f)), listed, { allow: settings.scopeAllow || [] });
    if (sc) summary.scope = { listed, outside: sc.outside, ...(sc.outside.length && (opts.allowScope || settings.allowScope) ? { allowed: true } : {}) };
    if (settings.autoVerify !== false && !opts.noVerify) {
      emit({ type: 'verify' });
      // in a worktree, other parallel tasks' work is missing, so the task's own verify line from the plan is preferred
      summary.verify = await timed('verify', () => runVerify(work, verifySettings, path.join(runDir, 'verify.log')));
      if (verifySettings !== settings) summary.verify.scope = 'task';
      if (!useWorktree) recordVerify(root, summary.verify); // the push guard follows the main checkout's latest verify
      if (summary.verify.status === 'FAIL' && summary.base?.status === 'FAIL') {
        summary.verify.baseFailed = true;
        let after = ''; try { after = fs.readFileSync(summary.verify.log, 'utf8'); } catch { /* no log */ }
        summary.verify.newFailures = newFailures(summary.base.failures, after).slice(0, 10);
      }
      if (summary.verify.status === 'FAIL') {
        // H3: what failed and where, written for whoever fixes it (the next worker, or the controller's --note)
        let log = ''; try { log = fs.readFileSync(summary.verify.log, 'utf8'); } catch { /* none */ }
        summary.verify.brief = failureBrief(log, fs.realpathSync(work), summary.verify.cmd);
      }
      if (summary.verify.log) summary.verify.log = rel(root, summary.verify.log);
      // H11: run the acceptance criteria themselves (`expr` returns `value`), JavaScript tasks for now
      if (criteria.length && ['build', 'fix'].includes(role) && settings.runAcceptance !== false && taskFiles(section).some((f) => /\.(m?js|cjs)$/.test(f))) {
        emit({ type: 'checks' });
        summary.checks = await timed('checks', () => runAcceptanceChecks(work, criteria, taskFiles(section).flatMap(expandBraces), { dir: runDir, settings }));
        if (summary.checks && !summary.checks.total) summary.checks = null;
      }
      let reproBrief = '';
      if (reproCmd) {
        emit({ type: 'repro' });
        const a = await timed('repro', () => runRepro(work, reproCmd, path.join(runDir, 'repro-after.log'), 300_000, settings));
        summary.repro = { ...(summary.repro || { cmd: reproCmd }), after: a.status, ok: a.status === 'PASS' };
        if (a.status !== 'PASS') reproBrief = `The bug still reproduces: \`${reproCmd}\` still fails. Its output ends with:\n${a.tail}`;
      } else if (wantsRegression) {
        const tests = summary.changed.filter((f) => !preDirty.has(f) && TEST_FILE.test(f));
        if (!tests.length) { summary.repro = { kind: 'test', ok: false, why: 'no regression test added' }; reproBrief = 'Add a regression test: one that fails on the original code because of this bug, and passes with your fix.'; }
        else {
          emit({ type: 'repro' });
          const p = await timed('repro', () => proveRegression(root, work, useWorktree ? wtBase : headBefore, tests, verifySettings, path.join(runDir, 'repro-proof.log')));
          summary.repro = { kind: 'test', tests, proof: p.status, ok: p.status === 'proved' ? true : p.status === 'not-proved' ? false : null, ...(p.why ? { why: p.why } : {}) };
          if (p.status === 'not-proved') reproBrief = `Your new or changed tests (${tests.join(', ')}) also pass on the original, buggy code, so they don't prove the fix. Make a test fail without the fix and pass with it.`;
        }
      }
      if (summary.repro && settings.requireRepro === false) summary.repro.waived = true;
      // False alarms: correct code, but a test the worker wrote is wrong. When verify fails and every acceptance
      // check passes, run the ORIGINAL tests against only the worker's code changes. If they pass, the failures come
      // from the worker's own tests: say so, so the next worker fixes the test instead of breaking the code.
      let verifyBrief = summary.verify.status === 'FAIL' ? summary.verify.brief : '';
      // only with acceptance checks that all pass: without them, "the old tests pass" can be trivially true for wrong code
      if (verifyBrief && settings.suspectTests !== false && summary.checks?.total > 0 && !summary.checks.failed.length && !(summary.verify.baseFailed && !summary.verify.newFailures?.length)) {
        const mine = summary.changed.filter((f) => !preDirty.has(f));
        const tests = mine.filter((f) => TEST_FILE.test(f)), code = mine.filter((f) => !TEST_FILE.test(f));
        if (tests.length && code.length) {
          emit({ type: 'isolate' });
          const r = await timed('isolate', () => verifyOnBase(root, work, useWorktree ? wtBase : headBefore, code, verifySettings, path.join(runDir, 'code-only-verify.log')));
          if (r.status === 'PASS') {
            summary.verify.suspectTests = tests;
            const n = summary.checks?.total;
            verifyBrief = `Your code changes pass every test that existed before and all ${n} acceptance checks. Only tests you added or changed fail (${tests.join(', ')}):\n` +
              `${summary.verify.brief.split('\n').slice(1, -1).join('\n')}\n` +
              'These tests are probably wrong: compare each expected value with the task, its acceptance criteria and the design notes, and fix the test. Change the code only if a failing test shows a real requirement the code misses.';
          }
        }
      }
      summary.fixBrief = [verifyBrief, checksBrief(summary.checks), reproBrief].filter(Boolean).join('\n\n');
    } else {
      // skipped on purpose: the outcome is still "unverified", but it doesn't fail the run
      summary.verify = { status: 'SKIPPED', cmd: '', chosen: true, note: opts.noVerify ? 'skipped with --no-verify' : 'autoVerify is off in settings' };
    }
    // Q6: risky work that passed every check gets a second opinion from another model family (advisory)
    if (settings.autoReview !== false && !opts.noReview && outcome(summary) === 'done') {
      const base = useWorktree ? wtBase : headBefore;
      let lines = 0;
      try { lines = [...execFileSync('git', ['diff', '--numstat', base], { cwd: work }).toString().matchAll(/^(\d+)\t(\d+)\t/gm)].reduce((t, m) => t + Number(m[1]) + Number(m[2]), 0); } catch { /* none */ }
      const reasons = riskReasons({ changed: summary.changed, lines, section, settings, forced: opts.review });
      const prio = opts.priority || settings.priority || 'balanced';
      if (reasons.length && prio === 'speed' && !opts.review && runSize === 'small') {
        // S4: under priority speed, a small task that passed every check skips the (advisory) review
        summary.review = { skipped: 'priority speed: a small task that passed every check', reasons };
      } else if (reasons.length) {
        const review = async () => {
          emit({ type: 'review' });
          const reviewFn = wantsSwarm({ changed: summary.changed, section }) ? swarmReview : independentReview;
          summary.review = await timed('review', () => reviewFn({ work, base, worker: summary.winner, workerModel: summary.model, section, reasons,
            deps: { cfg, resolveChain, runProvider, loadPrompt, quotaRe, runDir, timeoutMs: (settings.reviewTimeoutSec || 600) * 1000 } }));
          if (summary.review?.report) summary.review.report = rel(root, summary.review.report);
        };
        if (opts.deferReview) {
          // S4: a batch runs the review after the worker's slot is free (it needs this worktree until then); the
          // summary is written again when it reports
          summary.review = { pending: true, reasons };
          Object.defineProperty(summary, 'reviewLater', { enumerable: false, value: async () => {
            try { await review(); } catch (e) { summary.review = { skipped: `the review failed: ${e.message}`, reasons }; }
            writeJSON(path.join(runDir, 'summary.json'), summary);
            return summary.review;
          } });
        } else await review();
      }
    }
    if (useWorktree) {
      const v = summary.verify ? `verify ${summary.verify.status}` : 'not verified';
      writeWorktreeMeta(root, summary.worktree.id, { winner: summary.winner, model: summary.model });
      summary.worktree.commit = commitWorktree(work, `sanchalak: ${opts.taskId || role}${summary.worktree.continued ? ' (continued)' : ''} by ${summary.winner} (${v})\n\n${(summary.status || '').replace(/^#+\s*/, '')}`);
    }
  }
  if (opts.save) {
    // the text is model output: it gets the same path checks as a chat model's file blocks (checked again here: a
    // worker could have made the path a symlink during the run)
    const why = writeRefusal(root, opts.save, settings.protectedPaths || []);
    if (why) summary.warnings.push(`--save ${opts.save} refused (${why}); the answer is in ${summary.runDir}`);
    else {
      const dest = path.resolve(root, opts.save);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, winnerText);
      summary.saved = rel(root, dest);
    }
  }
  if (pendingUsage) recordUsage({ ...pendingUsage, ...workFailure(summary) });
  summary.outcome = outcome(summary);
  if (unverifiedBlocks(summary, { allowUnverified: opts.allowUnverified || settings.allowUnverified })) summary.exitCode = EXIT_UNVERIFIED;
  writeJSON(path.join(runDir, 'summary.json'), summary);
  return summary;
}
