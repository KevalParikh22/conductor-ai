import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { swarmReview, wantsSwarm } from '../src/review.js';

function repo() {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-review-'));
  return { work, base: 'base' };
}

function dependencies(work, models, outputs) {
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-run-'));
  const providers = Object.fromEntries(models.map(([name, model]) => [name, { type: 'openai', model }]));
  return {
    cfg: { providers, settings: { reviewers: models.map(([name]) => name) }, roles: {} },
    resolveChain: (_cfg, _role, { chain }) => chain.map((name) => ({ name, p: providers[name] })),
    runProvider: async (name) => outputs[name], loadPrompt: () => '', timeoutMs: 1000, quotaRe: /quota/i, runDir,
    compactDiff: () => ({ empty: false, text: 'diff --git a/src/auth/session.js b/src/auth/session.js\n+changed' }),
    changedRanges: () => ({ 'src/auth/session.js': [[1, 1]] }),
  };
}

const answer = (line, verdict = 'APPROVE') => ({ ok: true, text: `## Findings\n1. [severity: medium] [confidence: high] \`src/auth/session.js:${line}\`: session validation issue\n## VERDICT: ${verdict}`, log: '' });

test('security paths and explicit swarm directive select swarm mode', () => {
  assert.equal(wantsSwarm({ changed: ['src/auth/session.js'] }), true);
  assert.equal(wantsSwarm({ changed: ['src/ordinary.js'], section: '- **review:** swarm' }), true);
  assert.equal(wantsSwarm({ changed: ['src/ordinary.js'], section: '- **review:** yes' }), false);
  assert.equal(wantsSwarm({ changed: [] }), false);
});

test('three reviewer families agree on the same finding and apply the verdict rule', async () => {
  const { work, base } = repo();
  const models = [['one', 'claude-sonnet'], ['two', 'gemini-pro'], ['three', 'qwen-coder']];
  const deps = dependencies(work, models, { one: answer(1, 'CHANGES_REQUESTED'), two: answer(1), three: answer(50) });
  const review = await swarmReview({ work, base, worker: 'worker', workerModel: 'gpt-5', section: '', reasons: ['security'], deps });
  assert.equal(review.swarm, true);
  assert.equal(review.reviewers.length, 3);
  assert.equal(review.findings.length, 1);
  assert.equal(review.single.length, 0);
  assert.equal(review.verdict, 'APPROVE');
  assert.equal(review.dropped, 1);
});

test('a failed reviewer does not prevent agreement from the two successful reviewers', async () => {
  const { work, base } = repo();
  const models = [['one', 'claude-sonnet'], ['two', 'gemini-pro'], ['three', 'qwen-coder']];
  const deps = dependencies(work, models, { one: answer(1), two: answer(1, 'CHANGES_REQUESTED'), three: { ok: false, log: 'failed' } });
  const review = await swarmReview({ work, base, worker: 'worker', workerModel: 'gpt-5', section: '', reasons: ['security'], deps });
  assert.equal(review.reviewers.length, 2);
  assert.equal(review.findings.length, 1);
  assert.equal(review.verdict, 'CHANGES_REQUESTED');
});

test('one reviewer family available: the ordinary single review', async () => {
  const { work, base } = repo();
  const models = [['one', 'claude-sonnet']];
  const deps = dependencies(work, models, { one: answer(1) });
  const review = await swarmReview({ work, base, worker: 'worker', workerModel: 'gpt-5', section: '', reasons: ['security'], deps });
  assert.equal(review.reviewer, 'one');
  assert.equal(review.swarm, undefined);
});

test('two families are enough for a swarm; settings.reviewSwarm caps how many review', async () => {
  const { work, base } = repo();
  const two = dependencies(work, [['one', 'claude-sonnet'], ['two', 'gemini-pro']], { one: answer(1), two: answer(2) });
  const r2 = await swarmReview({ work, base, worker: 'worker', workerModel: 'gpt-5', section: '', reasons: ['security'], deps: two });
  assert.equal(r2.swarm, true);
  assert.equal(r2.findings.length, 1, 'lines 1 and 2 agree');
  assert.match(fs.readFileSync(r2.report, 'utf8'), /## Agreed findings \(1\)[\s\S]*## Raised by one reviewer only \(0\)[\s\S]*## Reviewers/);
  const models = [['one', 'claude-sonnet'], ['two', 'gemini-pro'], ['three', 'qwen-coder']];
  const capped = dependencies(work, models, { one: answer(1), two: answer(1), three: answer(1) });
  capped.cfg.settings.reviewSwarm = 2;
  const r3 = await swarmReview({ work, base, worker: 'worker', workerModel: 'gpt-5', section: '', reasons: ['security'], deps: capped });
  assert.equal(r3.reviewers.length, 2);
});

test('when only one reviewer answers, the result is an ordinary single review', async () => {
  const { work, base } = repo();
  const models = [['one', 'claude-sonnet'], ['two', 'gemini-pro'], ['three', 'qwen-coder']];
  const deps = dependencies(work, models, { one: answer(1), two: { ok: false, log: 'x' }, three: { ok: false, log: 'x' } });
  const review = await swarmReview({ work, base, worker: 'worker', workerModel: 'gpt-5', section: '', reasons: ['security'], deps });
  assert.equal(review.swarm, undefined);
  assert.equal(review.reviewer, 'one');
  assert.ok(fs.existsSync(review.report));
});
