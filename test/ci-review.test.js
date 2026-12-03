import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ciConfig, prComment, upsertComment, exitCode, verdictOf, main, COMMENT_MARKER } from '../scripts/ci-review.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ci-review-'));

test('ciConfig: keyless providers run, keyed ones only with their key, unknown names are reported', () => {
  const a = ciConfig({ providers: 'kilo-free, openrouter-free, nope', env: {} });
  assert.deepEqual(a.config.roles.review, ['kilo-free']);
  assert.equal(a.config.providers['openrouter-free'].enabled, false);
  assert.deepEqual(a.unknown, ['nope']);
  assert.match(a.noKey[0], /openrouter-free \(set OPENROUTER_API_KEY\)/);
  const b = ciConfig({ providers: 'openrouter-free,kilo-free', env: { OPENROUTER_API_KEY: 'sk-x' } });
  assert.deepEqual(b.config.roles.review, ['openrouter-free', 'kilo-free']);
  assert.ok(!JSON.stringify(b.config).includes('sk-x'), 'keys stay in env, never in the config');
  assert.equal(b.config.settings.sandbox, 'auto');
});

test('prComment: marker, verdict, at most 15 findings, the verify line, advisory', () => {
  const findings = Array.from({ length: 20 }, (_, i) => ({ severity: 'medium', file: 'src/a.js', line: i + 1, text: '`src/a.js:1`: off by one' }));
  const body = prComment({ verdict: 'CHANGES_REQUESTED', findings, provider: 'kilo-free', verify: { status: 'FAIL', cmd: 'npm test', sandbox: 'bwrap' } });
  assert.ok(body.startsWith(COMMENT_MARKER));
  assert.match(body, /\*\*Changes requested\*\* \(reviewed by kilo-free\)/);
  assert.equal((body.match(/^- \*\*medium\*\*/gm) || []).length, 15);
  assert.match(body, /…and 5 more/);
  assert.match(body, /- \*\*medium\*\* `src\/a\.js:1`: off by one/);
  assert.match(body, /\*\*Verify:\*\* FAIL \(`npm test`\), sandbox: bwrap/);
  assert.match(body, /_Advisory/);
  assert.match(prComment({ error: 'every provider failed' }), /Review did not finish: every provider failed/);
});

test('upsertComment edits the marker comment, else posts one', async () => {
  const calls = [];
  const fake = (existing) => async (url, opts = {}) => {
    calls.push([opts.method || 'GET', url]);
    if (!opts.method) return { ok: true, json: async () => existing };
    return { ok: true, json: async () => ({}) };
  };
  assert.equal(await upsertComment({ repo: 'o/r', pr: 7, token: 't', body: 'x', fetch: fake([{ id: 1, body: 'hi' }, { id: 42, body: `${COMMENT_MARKER}\nold` }]) }), 'updated');
  assert.deepEqual(calls.at(-1), ['PATCH', 'https://api.github.com/repos/o/r/issues/comments/42']);
  assert.equal(await upsertComment({ repo: 'o/r', pr: 7, token: 't', body: 'x', fetch: fake([]) }), 'posted');
  assert.deepEqual(calls.at(-1), ['POST', 'https://api.github.com/repos/o/r/issues/7/comments']);
});

test('verdict and exit code', () => {
  assert.equal(verdictOf('## VERDICT: **CHANGES_REQUESTED**'), 'CHANGES_REQUESTED');
  assert.equal(exitCode('', { verdict: 'CHANGES_REQUESTED', verify: { status: 'FAIL' } }), 0);
  assert.equal(exitCode('changes', { verdict: 'CHANGES_REQUESTED' }), 1);
  assert.equal(exitCode('verify', { verdict: 'APPROVE', verify: { status: 'FAIL' } }), 1);
});

test('main on a fork PR writes the job summary and never calls GitHub; settings go to RUNNER_TEMP, not the repo', async () => {
  const work = tmp(), runner = tmp(), summary = path.join(tmp(), 'summary.md'), event = path.join(tmp(), 'event.json');
  fs.writeFileSync(event, JSON.stringify({ pull_request: { number: 3, base: { ref: 'main' }, head: { repo: { fork: true } } } }));
  const report = path.join(work, 'report.md');
  fs.writeFileSync(report, '## Findings\n1. [severity: high] [confidence: high] `src/a.js:3`: null deref\n## VERDICT: CHANGES_REQUESTED\n');
  const exec = (_node, args) => (args.includes('review')
    ? JSON.stringify({ winner: 'kilo-free', status: '## VERDICT: CHANGES_REQUESTED', report: 'report.md' })
    : JSON.stringify({ status: 'PASS', cmd: 'npm test', sandbox: 'bwrap' }));
  let fetched = false;
  const code = await main({ GITHUB_EVENT_PATH: event, GITHUB_WORKSPACE: work, RUNNER_TEMP: runner, GITHUB_STEP_SUMMARY: summary, INPUT_FAIL_ON: 'changes' }, { exec, fetch: async () => { fetched = true; } });
  assert.equal(fetched, false);
  assert.equal(code, 1, 'fail-on changes');
  const text = fs.readFileSync(summary, 'utf8');
  assert.match(text, /`src\/a\.js:3`: null deref/);
  assert.match(text, /\*\*Verify:\*\* PASS/);
  assert.ok(fs.existsSync(path.join(runner, 'sanchalak-home', 'config.json')));
  assert.deepEqual(fs.readdirSync(work), ['report.md'], 'nothing written into the repository');
});

test('a finding that cites a line range reads cleanly', () => {
  const body = prComment({ verdict: 'APPROVE', findings: [{ severity: 'low', file: 'a.js', line: 94, text: '`a.js:94-95`: leak' }] });
  assert.match(body, /`a\.js:94`: leak/);
});
