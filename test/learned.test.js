import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnedScores, headroomShare } from '../src/learned.js';

const now = Date.parse('2026-01-15T12:00:00Z');
const row = (provider, props = {}) => ({ provider, ts: new Date(now - 1000).toISOString(), kind: 'agent', role: 'build', size: 'small', lang: 'js', ok: true, ...props });

test('learned scores choose the most specific level that reaches min', () => {
  const usage = [row('p'), row('p'), row('p'), row('p', { size: 'large' })];
  const scores = learnedScores(['p'], { role: 'build', size: 'small', lang: 'js' }, { now, usage });
  assert.equal(scores.p.level, 'role+size+lang');
  assert.equal(scores.p.n, 3);
  const fallback = learnedScores(['p'], { role: 'build', size: 'small', lang: 'py' }, { now, usage });
  assert.equal(fallback.p.level, 'role+size');
  assert.equal(fallback.p.n, 3);
  const roleOnly = learnedScores(['p'], { role: 'build', size: 'tiny', lang: 'py' }, { now, usage });
  assert.equal(roleOnly.p.level, 'role');
  assert.equal(roleOnly.p.n, 4);
});

test('learned scores omit providers below min and ignore rate-limit failures', () => {
  const usage = [row('p', { ok: false, reason: 'rate limit 429' }), row('p'), row('p'), row('q', { ok: false, rateLimit: { requestsLeft: 0 } })];
  const scores = learnedScores(['p', 'q', 'missing'], { role: 'build', size: 'small', lang: 'js' }, { now, usage, min: 2 });
  assert.equal(scores.p.n, 2);
  assert.equal(scores.p.ok, 2);
  assert.equal(scores.q, undefined);
  assert.equal(scores.missing, undefined);
});

test('learned score uses Wilson confidence so 9/10 outranks 3/3', () => {
  const usage = [...Array.from({ length: 9 }, () => row('nine')), row('nine', { ok: false }), ...Array.from({ length: 3 }, () => row('all'))];
  const scores = learnedScores(['nine', 'all'], { role: 'build', size: 'small', lang: 'js' }, { now, usage });
  assert.ok(scores.nine.score > scores.all.score);
});

test('headroom share reports remaining limit fraction and defaults to one without limits', () => {
  const usage = Array.from({ length: 95 }, () => row('p'));
  const cfg = { providers: { p: { enabled: true, limits: [{ per: 'day', requests: 100 }] }, unlimited: { enabled: true } } };
  assert.equal(headroomShare(cfg, 'p', { now, usage }), 0.05);
  assert.equal(headroomShare(cfg, 'unlimited', { now, usage: [] }), 1);
  assert.equal(headroomShare(cfg, 'unknown', { now, usage: [] }), 1);
});
