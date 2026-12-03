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

test('fewer than three reviewer families preserves the single-review result shape', async () => {
  const { work, base } = repo();
  const models = [['one', 'claude-sonnet']];
  const deps = dependencies(work, models, { one: answer(1) });
  const review = await swarmReview({ work, base, worker: 'worker', workerModel: 'gpt-5', section: '', reasons: ['security'], deps });
  assert.equal(review.reviewer, 'one');
  assert.equal(review.swarm, undefined);
});
