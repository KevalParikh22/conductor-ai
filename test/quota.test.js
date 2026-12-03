import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolateHome } from './helpers.js';

isolateHome(); // load app code only with a throwaway settings folder
const { quotaStatus, headroom, limitsFor, WINDOW_MS } = await import('../src/quota.js');

const now = Date.parse('2026-12-02T12:00:00Z');
const cfg = { providers: {
  kilo: { enabled: true, catalog: 'kilo', limits: [{ per: 'hour', requests: 200 }] },
  custom: { enabled: true, limits: [{ per: '5h', tokens: 1000, scope: 'model' }] },
  off: { enabled: false, limits: [{ per: 'hour', requests: 1 }] },
} };
const entry = (provider, ago, extra = {}) => ({ provider, ts: new Date(now - ago).toISOString(), ...extra });

test('quota counts entries in the window, ignores old and saving entries, and computes reset time', () => {
  const usage = [entry('kilo', 10_000), entry('kilo', 20_000), entry('kilo', 30_000), entry('kilo', 2 * 3600e3), entry('kilo', 1_000, { kind: 'saving' })];
  const q = quotaStatus(cfg, { now, usage });
  assert.deepEqual(q.kilo.limits[0].requests, { limit: 200, used: 3, left: 197 });
  assert.equal(q.kilo.limits[0].resetsInMs, WINDOW_MS.hour - (now - (now - 30_000)));
  assert.equal(q.off, undefined);
});

test('model scope counts the most used model and token totals', () => {
  const usage = [entry('custom', 1000, { model: 'a', tokens: { input: 100, output: 50 } }), entry('custom', 2000, { model: 'a', tokens: { input: 20, output: 30 } }), entry('custom', 3000, { model: 'b', tokens: { input: 800, output: 0 } })];
  assert.deepEqual(quotaStatus(cfg, { now, usage }).custom.limits[0].tokens, { limit: 1000, used: 200, left: 800 });
});

test('reported remaining requests override measured headroom', () => {
  const usage = [entry('kilo', 1000, { rateLimit: { requestsLeft: 5 } })];
  const q = quotaStatus(cfg, { now, usage });
  assert.equal(q.kilo.limits[0].reported.requestsLeft, 5);
  assert.equal(q.kilo.limits[0].requests.left, 5);
  assert.equal(headroom(cfg, 'kilo', { tokens: 0, now, usage }), null);
});

test('headroom blocks exhausted requests and leaves room otherwise', () => {
  const full = Array.from({ length: 200 }, (_, i) => entry('kilo', i * 100));
  assert.match(headroom(cfg, 'kilo', { tokens: 0, now, usage: full }), /quota low/);
  assert.equal(headroom(cfg, 'kilo', { tokens: 0, now, usage: full.slice(0, 10) }), null);
});

test('limitsFor includes provider config limits', () => {
  assert.equal(limitsFor(cfg.providers.kilo).length, 1);
});

test('a reported count past its reset no longer blocks, and a reported token count never breaks a requests-only limit', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const cfg = { providers: { kilo: { enabled: true, catalog: 'kilo' } } };
  const at = (min) => new Date(now - min * 60_000).toISOString();
  // 50 minutes ago the provider said 0 left, resetting a minute later: that reset has passed
  const stale = [{ ts: at(50), provider: 'kilo', kind: 'chat', tokens: { input: 1, output: 1 }, rateLimit: { requestsLeft: 0, resetsInMs: 60_000 } }];
  assert.equal(headroom(cfg, 'kilo', { now, usage: stale }), null);
  assert.equal(quotaStatus(cfg, { now, usage: stale }).kilo.limits[0].reported, undefined);
  // still inside its reset: it blocks, and the reset time is counted from now
  const fresh = [{ ts: at(1), provider: 'kilo', kind: 'chat', rateLimit: { requestsLeft: 0, resetsInMs: 10 * 60_000 } }];
  assert.match(headroom(cfg, 'kilo', { now, usage: fresh }), /quota low: 0 of 200 requests left this hour \(resets in 9m\)/);
  // kilo's limit counts requests only: a reported token count must not throw or block
  const tokensOnly = [{ ts: at(1), provider: 'kilo', kind: 'chat', rateLimit: { tokensLeft: 0 } }];
  assert.equal(headroom(cfg, 'kilo', { tokens: 500, now, usage: tokensOnly }), null);
});
