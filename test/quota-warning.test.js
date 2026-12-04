import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolateHome } from './helpers.js';

isolateHome();
const { nearLimit } = await import('../src/quota.js');
const { formatSummary } = await import('../src/summary.js');

const now = Date.parse('2026-12-02T20:00:00Z');
const cfg = (providers) => ({ providers });
const entries = (provider, count, ago, tokens = 0) => Array.from({ length: count }, (_, i) => ({
  provider, ts: new Date(now - ago - i).toISOString(), kind: 'chat', tokens: { input: tokens, output: 0 },
}));

test('warns when 15% of an hourly request limit remains', () => {
  const usage = entries('kilo', 170, 1000);
  assert.deepEqual(nearLimit(cfg({ kilo: { enabled: true, limits: [{ per: 'hour', requests: 200 }] } }), 'kilo', { now, usage }), {
    text: 'kilo: 30 of 200 requests left this hour (resets in 1h)',
  });
});

test('does not warn when 50% of the limit remains and pace will not exhaust it today', () => {
  const usage = entries('kilo', 100, 1000);
  assert.equal(nearLimit(cfg({ kilo: { enabled: true, limits: [{ per: 'hour', requests: 200 }] } }), 'kilo', { now, usage }), null);
});

test('warns when the recent pace forecasts exhaustion before midnight', () => {
  const usage = entries('kilo', 10000, 2 * 3600e3);
  const warning = nearLimit(cfg({ kilo: { enabled: true, limits: [{ per: 'hour', requests: 200 }] } }), 'kilo', { now, usage });
  assert.match(warning.text, /^kilo: at your pace this runs out in about /);
});

test('does not warn for a provider with no limits', () => {
  assert.equal(nearLimit(cfg({ custom: { enabled: true } }), 'custom', { now, usage: [] }), null);
});

test('summary prints the quota warning immediately after the status line', () => {
  const output = formatSummary({ role: 'build', attempts: [], winner: 'kilo', report: 'report.md', status: 'done', quotaWarning: { text: 'kilo: 30 of 200 requests left this hour (resets in 1h)' }, warnings: [], rejected: [], applied: [], changed: [], mode: 'read' });
  assert.match(output, /status:    done\nquota:     kilo: 30 of 200 requests left this hour \(resets in 1h\)/);
});
