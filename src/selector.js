// Smart selector: within a role's chain, try the provider that will do this task for the fewest tokens first.
// It never adds or removes providers; it only reorders the chain you configured, and says why in the summary.
//   - small tasks whose files are known (and reviews of small diffs) go to free API models first: they cost
//     nothing and get the files in the prompt;
//   - bigger or open-ended tasks go to agents first: they find and edit files themselves, instead of an API
//     model rewriting whole files blind;
//   - paid API models go after free ones and agents;
//   - a provider whose recent work mostly failed (< 60%, its reply or sanchalak's checks on it) goes after the reliable
//     ones, and one whose last 3 attempts all failed (not counting rate limits, which cooldowns handle) goes last;
//   - under priority speed, the fastest reliable provider goes first, before the free-first rule.
import path from 'node:path';
import { readUsage } from './usage.js';
import { providerKind, providerLocation } from './config.js';
import { learnedScores, headroomShare } from './learned.js';

const LARGE_BODY = 3000; // characters of task text
const LARGE_FILES = 3;
const LARGE_DIFF = 40_000; // bytes

const FILE_LANGUAGES = {
  c: 'c', cc: 'cpp', cpp: 'cpp', cs: 'csharp', css: 'css', go: 'go', h: 'c', hpp: 'cpp', html: 'html', java: 'java',
  js: 'javascript', jsx: 'javascript', kt: 'kotlin', kts: 'kotlin', php: 'php', py: 'python', rb: 'ruby', rs: 'rust',
  scss: 'css', sh: 'shell', sql: 'sql', svelte: 'svelte', swift: 'swift', ts: 'typescript', tsx: 'typescript', vue: 'vue',
};

/** Most common language in the task files; ties follow the first file in the list. */
export function taskLang(files = []) {
  const list = files || [];
  const counts = new Map();
  const langOf = (file) => FILE_LANGUAGES[path.extname(String(file)).slice(1).toLowerCase()] || null;
  for (const file of list) {
    const lang = langOf(file);
    if (lang) counts.set(lang, (counts.get(lang) || 0) + 1);
  }
  let best = null, max = 0;
  for (const file of list) {
    const lang = langOf(file);
    if (lang && counts.get(lang) > max) { best = lang; max = counts.get(lang); }
  }
  return best;
}

/** "small" or "large", with the reason. */
export function taskSize({ role, mode, body = '', files = [], diffBytes = 0 }) {
  if (role === 'review') return diffBytes > LARGE_DIFF ? { size: 'large', why: `${Math.round(diffBytes / 1000)}k diff` } : { size: 'small', why: 'small diff' };
  if (files.length >= LARGE_FILES) return { size: 'large', why: `${files.length} files` };
  if (body.length > LARGE_BODY) return { size: 'large', why: 'long task' };
  if (mode === 'write' && !files.length) return { size: 'large', why: 'files not listed, so it needs exploring' };
  if (role === 'ask' && !files.length) return { size: 'large', why: 'question about the codebase' };
  return { size: 'small', why: files.length ? `${files.length} file${files.length > 1 ? 's' : ''}` : 'short task' };
}

export const isFree = (p) => !!p?.free || (!!p?.baseUrl && providerLocation(p) === 'local-model');

/** Providers whose last 3 recorded attempts (last 24h) all failed for reasons other than rate limits. */
export function unhealthy(names, now = Date.now()) {
  const recent = readUsage(now - 24 * 3600_000);
  const out = new Map();
  for (const n of names) {
    const last = recent.filter((e) => e.provider === n).slice(-3);
    if (last.length === 3 && last.every((e) => !e.ok && e.reason !== 'quota' && !/cooldown|rate/i.test(e.reason || ''))) out.set(n, last.at(-1).reason);
  }
  return out;
}

/**
 * Measured speed per provider for a role: { name: { n, okRate, median } } from successful and failed attempts in the
 * last `days` days (only providers with at least `min` attempts). The median is over successful attempts.
 */
export function speedStats(names, role, { days = 14, min = 3, now = Date.now(), size } = {}) {
  const byRole = readUsage(now - days * 86_400_000).filter((e) => e.kind !== 'saving' && (!role || e.role === role));
  // S1: a provider's speed on small tasks says little about bigger ones: use the same size when there is enough of it
  const sized = size ? byRole.filter((e) => e.size === size) : [];
  const recent = sized.length >= min ? sized : byRole;
  const out = {};
  for (const n of names) {
    const all = recent.filter((e) => e.provider === n && e.reason !== 'quota' && !/cooldown|rate/i.test(e.reason || ''));
    if (all.length < min) continue;
    const secs = all.filter((e) => e.ok && e.seconds != null).map((e) => e.seconds).sort((a, b) => a - b);
    out[n] = { n: all.length, okRate: all.filter((e) => e.ok).length / all.length, median: secs.length ? secs[Math.floor(secs.length / 2)] : null };
  }
  return out;
}

/**
 * A provider's expected seconds for ranking: its measured median when it is reliable (≥ 60% ok), Infinity when it is
 * measured and unreliable, and, with no history yet, the median of the measured ones: a new or newly working provider
 * (a fresh account) counts as average, so it gets tried and its real speed gets measured, instead of always going last.
 */
export function expectedSeconds(stats, names, fallback = 100) {
  const known = names.map((n) => stats[n]).filter((s) => s && s.okRate >= 0.6 && s.median != null).map((s) => s.median).sort((a, b) => a - b);
  const neutral = known.length ? known[Math.floor((known.length - 1) / 2)] + (known.length % 2 ? 0 : (known[known.length / 2] - known[(known.length - 1) >> 1]) / 2) : fallback;
  return (n) => {
    const s = stats[n];
    if (!s) return neutral;
    if (s.okRate < 0.6) return Infinity;
    return s.median ?? neutral;
  };
}

/**
 * Reorder resolved chain entries ({ name, p, skip }) for this task. Skipped entries keep their place at the end.
 * Returns { chain, note } where note is '' when nothing moved.
 */
export function smartOrder(entries, task) {
  const live = entries.filter((e) => !e.skip);
  const { size, why } = taskSize(task);
  const cheapFirst = size === 'small';
  const speedFirst = task.priority === 'speed';
  const bad = unhealthy(live.map((e) => e.name));
  const group = (e) => {
    const chat = providerKind(e.p) === 'chat';
    if (chat && isFree(e.p)) return cheapFirst ? 0 : 1;
    if (!chat) return cheapFirst ? 1 : 0;
    return 2; // paid or unknown-price API
  };
  // measured on this role (and this task size when there is enough of it): a route whose recent work mostly failed
  // (its reply, or sanchalak's checks on it: verify, acceptance) goes after the reliable ones, whatever its group.
  // Being free doesn't help when the work has to be done again (B2: NVIDIA went first on every small task at 30%).
  const stats = speedStats(live.map((e) => e.name), task.role, { size });
  const unreliable = (e) => (stats[e.name] && stats[e.name].okRate < 0.6 ? 1 : 0);
  // small tasks: within a group, the provider that is fast AND reliable on this role goes first (measured, not
  // assumed); big tasks keep your order, so the strongest agent you chose stays first for real work. Under priority
  // speed, the fastest reliable route goes first for any size, before the free-first rule.
  const speed = cheapFirst || speedFirst ? stats : {};
  const secs = expectedSeconds(speed, live.map((e) => e.name));
  const fast = (e) => ((cheapFirst || speedFirst) && Object.keys(speed).length ? secs(e.name) : Infinity);
  const learned = task.learned === false ? {} : learnedScores(live.map((e) => e.name), { role: task.role, size, lang: task.lang });
  const knownScores = Object.values(learned).map((s) => s.score).sort((a, b) => a - b);
  const neutralScore = knownScores.length ? knownScores[Math.floor((knownScores.length - 1) / 2)] : 0.5;
  const quotaShares = task.learned === false ? {} : Object.fromEntries(live.map((e) => [e.name, headroomShare(task.cfg || {}, e.name)]));
  const learnedKey = (e) => [quotaShares[e.name] < 0.1 ? 1 : 0, -Math.floor((learned[e.name]?.score ?? neutralScore) * 10), -Math.floor((quotaShares[e.name] ?? 1) * 10)];
  const key = (e, i) => (speedFirst
    ? [bad.has(e.name) ? 1 : 0, unreliable(e), fast(e), group(e), ...(task.learned === false ? [] : learnedKey(e)), i]
    : [bad.has(e.name) ? 1 : 0, unreliable(e), group(e), ...(task.learned === false ? [] : learnedKey(e)), fast(e), i]);
  const ranked = live.map((e, i) => ({ e, k: key(e, i) }))
    .sort((a, b) => { for (let j = 0; j < a.k.length; j++) if (a.k[j] !== b.k[j]) return a.k[j] - b.k[j]; return 0; }).map((x) => x.e);
  const chain = [...ranked, ...entries.filter((e) => e.skip)];
  const moved = ranked.some((e, i) => e !== live[i]);
  if (!moved) return { chain: entries, note: '' };
  const parts = [`${size} task (${why}): ${speedFirst ? 'priority speed: fastest reliable first' : cheapFirst ? 'free API models first' : 'agents first'}`];
  const firstScore = ranked[0] && learned[ranked[0].name];
  const learnedDecided = !!(firstScore && ranked[1] && Math.floor((learned[ranked[1].name]?.score ?? neutralScore) * 10) < Math.floor(firstScore.score * 10));
  if (learnedDecided) parts.push(`learned: ${ranked[0].name} ${firstScore.ok}/${firstScore.n} on ${firstScore.level === 'role+size+lang' ? `${size} ${task.lang} ` : firstScore.level === 'role+size' ? `${size} ` : ''}${task.role} tasks`);
  const lowQuota = ranked.filter((e, i) => (quotaShares[e.name] ?? 1) < 0.1 && live.indexOf(e) < i);
  if (lowQuota.length) parts.push(`little quota left: ${lowQuota.map((e) => e.name).join(', ')}`);
  const sped = ranked.filter((e) => fast(e) !== Infinity);
  if (sped.length && ranked[0] && fast(ranked[0]) !== Infinity) parts.push(`${learnedDecided ? 'measured speed' : 'fastest reliable first'}: ${sped.slice(0, 3).map((e) => (speed[e.name] ? `${e.name} ~${Math.round(speed[e.name].median)}s` : `${e.name} (new: no history yet)`)).join(', ')}`);
  const weak = live.filter((e) => unreliable(e) && !bad.has(e.name));
  if (weak.length) parts.push(`after the reliable ones: ${weak.map((e) => `${e.name} (${Math.round(stats[e.name].okRate * 100)}% of recent work passed)`).join(', ')}`);
  if (bad.size) parts.push(`moved last: ${[...bad.keys()].join(', ')} (failed 3 times in a row)`);
  return { chain, note: parts.join('; ') };
}
