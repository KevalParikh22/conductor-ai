import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quotaStatus, headroom, limitsFor, WINDOW_MS } from '../src/quota.js';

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
