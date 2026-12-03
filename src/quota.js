import { CATALOG } from './catalog.js';
import fs from 'node:fs';
import { readUsage } from './usage.js';
import { loadLive } from './livecatalog.js';

/** Free providers checked by hand that aren't in the catalog yet (src/data/free-directory.json). */
export function freeDirectory() {
  const live = loadLive()?.freeDirectory;
  if (live) return live;
  try { return JSON.parse(fs.readFileSync(new URL('./data/free-directory.json', import.meta.url), 'utf8')); } catch { return { providers: [] }; }
}

export const WINDOW_MS = { minute: 60e3, hour: 3600e3, '5h': 5 * 3600e3, day: 86400e3, week: 7 * 86400e3, month: 30 * 86400e3 };

/** A provider's own `limits` in the config replace the catalog's (your account's real limits win over the defaults). */
export function limitsFor(p) {
  return p.limits || CATALOG[p.catalog]?.limits || [];
}

export function quotaStatus(cfg, { now = Date.now(), usage = readUsage(now - WINDOW_MS.month - 86400e3) } = {}) {
  const result = {};
  for (const [name, p] of Object.entries(cfg.providers || {})) {
    if (!p.enabled) continue;
    const limits = limitsFor(p);
    if (!limits.length) continue;
    const entries = usage.filter((e) => e.provider === name && e.kind !== 'saving' && Date.parse(e.ts) <= now);
    const rows = limits.map((limit) => {
      const window = WINDOW_MS[limit.per];
      let counted = entries.filter((e) => now - Date.parse(e.ts) < window);
      if (limit.scope === 'model' && counted.length) {
        const counts = new Map();
        for (const e of counted) counts.set(e.model, (counts.get(e.model) || 0) + 1);
        const model = [...counts].sort((a, b) => b[1] - a[1])[0][0];
        counted = counted.filter((e) => e.model === model);
      }
      const newest = counted.filter((e) => e.rateLimit).sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))[0];
      // a provider's own count wins, until the reset it named has passed: after that it says nothing about now
      const resetAt = newest?.rateLimit.resetsInMs != null ? Date.parse(newest.ts) + newest.rateLimit.resetsInMs : Infinity;
      const reported = newest && resetAt > now
        ? { ...newest.rateLimit, ...(Number.isFinite(resetAt) ? { resetsInMs: resetAt - now } : {}), at: newest.ts } : undefined;
      const requestsUsed = counted.length;
      const tokensUsed = counted.reduce((sum, e) => sum + (e.tokens?.input || 0) + (e.tokens?.output || 0), 0);
      const out = { per: limit.per, scope: limit.scope || 'provider', when: limit.when };
      if (limit.requests != null) out.requests = { limit: limit.requests, used: requestsUsed, left: Math.max(0, (reported?.requestsLeft ?? limit.requests - requestsUsed)) };
      if (limit.tokens != null) out.tokens = { limit: limit.tokens, used: tokensUsed, left: Math.max(0, (reported?.tokensLeft ?? limit.tokens - tokensUsed)) };
      out.resetsInMs = reported?.resetsInMs ?? (counted.length ? Math.max(0, window - (now - Math.min(...counted.map((e) => Date.parse(e.ts))))) : 0);
      if (reported) out.reported = reported;
      return out;
    });
    const largest = limits.reduce((a, b) => WINDOW_MS[b.per] > WINDOW_MS[a.per] ? b : a);
    const window = WINDOW_MS[largest.per];
    const recent = entries.filter((e) => now - Date.parse(e.ts) < 7 * 86400e3);
    const usePerHour = (largest.tokens != null
      ? recent.reduce((sum, e) => sum + (e.tokens?.input || 0) + (e.tokens?.output || 0), 0)
      : recent.length) / 7 / 24;
    const row = rows[limits.indexOf(largest)];
    const left = largest.tokens != null ? row.tokens.left : row.requests.left;
    const forecast = usePerHour > 0 ? { runsOutInMs: left / usePerHour * 3600e3, basis: '7 days' } : undefined;
    result[name] = { limits: rows, trains: CATALOG[p.catalog]?.trains, bonus: CATALOG[p.catalog]?.bonus, ...(forecast ? { forecast } : {}) };
  }
  return result;
}

export function headroom(cfg, name, { tokens = 0, now, usage } = {}) {
  const status = quotaStatus(cfg, { ...(now === undefined ? {} : { now }), ...(usage === undefined ? {} : { usage }) })[name];
  if (!status) return null;
  for (const limit of status.limits) {
    // only the units this limit counts: a reported token count says nothing about a requests-only limit
    const requestsLeft = limit.requests ? (limit.reported?.requestsLeft ?? limit.requests.left) : null;
    const tokensLeft = limit.tokens ? (limit.reported?.tokensLeft ?? limit.tokens.left) : null;
    const resets = `resets in ${Math.max(1, Math.ceil(limit.resetsInMs / 60000))}m`;
    if (requestsLeft != null && requestsLeft < 1) return `quota low: 0 of ${limit.requests.limit} requests left this ${limit.per} (${resets})`;
    if (tokensLeft != null && tokensLeft < Math.max(1, tokens)) return `quota low: ${tokensLeft} of ${limit.tokens.limit} tokens left this ${limit.per} (${resets})`;
  }
  return null;
}

// ---- views: sanchalak quota, sanchalak free, and the quota field in status (Q4)

const UNIT = { requests: 'requests', tokens: 'tokens' };
const human = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : String(n));
/** "34m", "5h", "2 days": how long until a reset or until a limit runs out. */
export function inWords(ms) {
  if (!(ms > 0)) return 'now';
  const m = Math.ceil(ms / 60000);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)} days`;
}
const perText = (per) => (per === 'month' ? 'month (about 30 days)' : per);
const TRAINS = { true: 'uses prompts for training', may: 'may use prompts for training', false: 'says it does not train on prompts' };
export const trainsText = (t) => (t === undefined ? 'data use: unknown' : TRAINS[String(t)]);

/** The limit closest to running out, for status: { per, unit, left, limit, resetsInMs }, or null. */
export function tightest(q) {
  let best = null;
  for (const l of q?.limits || []) {
    for (const unit of ['requests', 'tokens']) {
      if (!l[unit]) continue;
      const left = unit === 'requests' ? (l.reported?.requestsLeft ?? l.requests.left) : (l.reported?.tokensLeft ?? l.tokens.left);
      const share = left / l[unit].limit;
      if (!best || share < best.share) best = { share, per: l.per, unit, left, limit: l[unit].limit, resetsInMs: l.resetsInMs };
    }
  }
  if (!best) return null;
  const { share, ...out } = best;
  return out;
}

/** A concise warning when a provider is close to its limit or its recent pace will exhaust it today. */
export function nearLimit(cfg, name, { now = Date.now(), usage = readUsage(now - WINDOW_MS.month - 86400e3) } = {}) {
  const q = quotaStatus(cfg, { now, usage })[name];
  const limit = tightest(q);
  if (!limit) return null;
  if (limit.left / limit.limit < 0.2) {
    return { text: `${name}: ${human(limit.left)} of ${human(limit.limit)} ${UNIT[limit.unit]} left this ${limit.per} (resets in ${inWords(limit.resetsInMs)})` };
  }
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0); // your local midnight: "runs out today" means your day
  if (q.forecast && q.forecast.runsOutInMs < midnight.getTime() - now) {
    return { text: `${name}: at your pace this runs out in about ${inWords(q.forecast.runsOutInMs)}` };
  }
  return null;
}

/** Text for `sanchalak quota`. */
export function formatQuota(q) {
  const names = Object.keys(q);
  if (!names.length) return 'No enabled provider has known free limits yet. See the free ones you can add: sanchalak free';
  const L = [];
  for (const name of names) {
    const s = q[name];
    L.push(`${name}   ${trainsText(s.trains)}${s.bonus ? ` · bonus: ${s.bonus}` : ''}`);
    for (const l of s.limits) {
      for (const unit of ['requests', 'tokens']) {
        if (!l[unit]) continue;
        const left = unit === 'requests' ? (l.reported?.requestsLeft ?? l[unit].left) : (l.reported?.tokensLeft ?? l[unit].left);
        L.push(`  per ${perText(l.per).padEnd(22)} ${`${human(l[unit].used)} / ${human(l[unit].limit)} ${UNIT[unit]}`.padEnd(24)} ${human(left)} left${l.resetsInMs ? `, resets in ${inWords(l.resetsInMs)}` : ''}${l.reported ? ' (reported by the provider)' : ''}${l.scope === 'model' ? ' · per model' : ''}${l.when ? ` · ${l.when}` : ''}`);
      }
    }
    if (s.forecast) L.push(`  at your pace (last 7 days) this runs out in about ${inWords(s.forecast.runsOutInMs)}`);
  }
  L.push('', 'Counts are what sanchalak sent from this machine; a provider\'s own count wins when it reports one. Your limits: "limits" on a provider in the config.');
  return L.join('\n');
}

/** Every free route you could use: { id, name, label, category, added, enabled, key, limits, free, bonus, trains, add }. */
export function freeProviders(cfg, catalogRows, directory = freeDirectory()) {
  const rows = catalogRows.filter((c) => c.category === 'free' || c.category === 'local' || c.free || CATALOG[c.id]?.bonus).map((c) => {
    const e = CATALOG[c.id];
    return { id: c.id, name: c.name, label: c.label, category: c.category, added: c.added, enabled: c.enabled,
      key: !c.apiKeyEnv || c.apiKeyOptional ? 'not needed' : c.keySet ? 'set' : 'needed',
      limits: e.limits || [], free: c.free || '', bonus: e.bonus || null, trains: e.trains, add: c.added ? null : `sanchalak add ${c.id}` };
  });
  const rank = (r) => (r.category === 'local' ? 3 : r.enabled ? 0 : r.added ? 1 : 2);
  rows.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  // checked by hand, not addable yet: shown after everything sanchalak can already use
  const known = new Set(Object.keys(CATALOG));
  for (const d of directory?.providers || []) {
    if (!d?.id || known.has(d.id)) continue;
    rows.push({ id: d.id, name: d.id, label: d.name || d.id, category: 'directory', added: false, enabled: false, key: 'sign up',
      limits: [], free: d.free || '', bonus: null, trains: undefined, add: null, signup: d.signupUrl || d.url || null });
  }
  return rows;
}

const limitShort = (l) => `${l.requests ? `${human(l.requests)} requests` : `${human(l.tokens)} tokens`} ${l.per === '5h' ? 'per 5 hours' : l.per === 'hour' ? 'an hour' : `a ${l.per}`}${l.when ? ` (${l.when})` : ''}`;
/** Text for `sanchalak free`. */
export function formatFree(rows) {
  const L = [];
  const dir = rows.filter((r) => r.category === 'directory');
  for (const r of rows.filter((x) => x.category !== 'directory')) {
    const state = r.enabled ? '✓ on ' : r.added ? '· off' : '     ';
    // the first sentence, but not cut at an abbreviation such as "e.g."
    const what = r.limits.length ? r.limits.map(limitShort).join(', ') : (r.free.split(/(?<=\w{3}\.)\s/)[0] || '');
    L.push(`  ${state} ${(r.added ? r.name : r.id).padEnd(16)} key ${r.key.padEnd(10)} ${what}`);
    const extra = [r.bonus && `bonus: ${r.bonus}`, r.trains !== undefined && trainsText(r.trains), r.add].filter(Boolean);
    if (extra.length) L.push(`         ${''.padEnd(16)} ${extra.join(' · ')}`);
  }
  if (dir.length) {
    L.push('', 'More free providers (not in sanchalak yet: sign up on their site)');
    for (const r of dir) L.push(`  ${r.label.padEnd(22)} ${r.free}${r.signup ? `  ${r.signup}` : ''}`);
    L.push(`  ${freeDirectory().source || 'Checked on each provider\'s own page'}`);
  }
  L.push('', 'Limits and bonuses come from each provider\'s own pages (checked dates in docs/providers/). Your use against them: sanchalak quota');
  return L.join('\n');
}
