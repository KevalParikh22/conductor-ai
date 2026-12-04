// Learned routing scores use recent, verified outcomes and known quota headroom.
import { readUsage } from './usage.js';
import { wilson } from './evalstats.js';
import { WINDOW_MS, quotaStatus, tightest } from './quota.js';

// rate limits, quota and cooldowns say nothing about how well a provider works (same rule as speedStats)
const rateLimited = (e) => e.reason === 'quota' || /rate.?limit|429|quota|cooldown/i.test(e.reason || '');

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

/** Share left (0..1) on the provider's tightest limit, from the quota engine (provider-reported counts win); 1 when none is known. */
export function headroomShare(cfg, name, { now = Date.now(), usage } = {}) {
  const t = tightest(quotaStatus(cfg, { now, ...(usage ? { usage } : {}) })[name]);
  return t && t.limit > 0 ? Math.max(0, Math.min(1, t.left / t.limit)) : 1;
}
