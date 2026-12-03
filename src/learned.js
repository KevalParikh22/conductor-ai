// Learned routing scores use recent, verified outcomes and known quota headroom.
import { readUsage } from './usage.js';
import { wilson } from './evalstats.js';
import { WINDOW_MS, limitsFor } from './quota.js';

const rateLimited = (e) => e.rateLimit || /rate.?limit|429|quota/i.test(e.reason || '');

/** Recent provider success scores at the most specific context with enough evidence. */
export function learnedScores(names, { role, size, lang } = {}, options = {}) {
  const { now = Date.now(), days = 30, min = 3 } = options;
  const usage = options.usage ?? readUsage(now - days * 86400e3);
  const since = now - days * 86400e3;
  const entries = usage.filter((e) => {
    const ts = Date.parse(e.ts);
    return Number.isFinite(ts) && ts >= since && ts <= now && e.kind !== 'saving' && !rateLimited(e);
  });
  const out = {};
  for (const name of names) {
    const own = entries.filter((e) => e.provider === name);
    const levels = [
      ['role+size+lang', (e) => e.role === role && e.size === size && e.lang === lang],
      ['role+size', (e) => e.role === role && e.size === size],
      ['role', (e) => e.role === role],
    ];
    for (const [level, match] of levels) {
      const rows = own.filter(match);
      if (rows.length < min) continue;
      const ok = rows.filter((e) => e.ok === true).length;
      out[name] = { score: wilson(ok, rows.length).low, ok, n: rows.length, level };
      break;
    }
  }
  return out;
}

/** Fraction of the tightest configured request or token limit still available. */
export function headroomShare(cfg, name, { now = Date.now(), usage = readUsage(now - WINDOW_MS.month - 86400e3) } = {}) {
  const p = cfg?.providers?.[name];
  const limits = p ? limitsFor(p) : [];
  let share = 1;
  let known = false;
  for (const limit of limits) {
    const window = WINDOW_MS[limit.per];
    if (!window) continue;
    const rows = usage.filter((e) => {
      const ts = Date.parse(e.ts);
      return e.provider === name && e.kind !== 'saving' && Number.isFinite(ts) && ts <= now && now - ts < window;
    });
    const usedRequests = rows.length;
    const usedTokens = rows.reduce((sum, e) => sum + (e.tokens?.input || 0) + (e.tokens?.output || 0), 0);
    if (limit.requests > 0) { known = true; share = Math.min(share, Math.max(0, (limit.requests - usedRequests) / limit.requests)); }
    if (limit.tokens > 0) { known = true; share = Math.min(share, Math.max(0, (limit.tokens - usedTokens) / limit.tokens)); }
  }
  return known ? share : 1;
}
