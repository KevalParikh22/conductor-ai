import { CATALOG } from './catalog.js';
import { readUsage } from './usage.js';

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
