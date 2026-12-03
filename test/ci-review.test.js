import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ciConfig, prComment, upsertComment, main, COMMENT_MARKER } from '../scripts/ci-review.mjs';

test('CI config keeps keyless kilo-free available and disables providers without their key', () => {
  const config = ciConfig({
    providers: { 'kilo-free': { type: 'openai', enabled: false }, paid: { type: 'openai', enabled: true, apiKeyEnv: 'PAID_KEY' } },
    env: {}, sandbox: 'off', verify: true,
  });
  assert.equal(config.providers['kilo-free'].enabled, true);
  assert.equal(config.providers.paid.enabled, false);
  assert.equal(config.settings.verify, true);
});

test('PR comment caps displayed findings and redacts environment values', () => {
  const secret = 'sensitive-value-9384';
  const summary = { findings: Array.from({ length: 20 }, (_, i) => ({ severity: 'low', file: `file${i}.js`, line: i + 1, message: i === 0 ? `contains ${secret}` : `finding ${i}` })) };
  const body = prComment({ summary, verify: true, env: { SECRET: secret } });
  assert.ok(body.startsWith(COMMENT_MARKER));
  assert.match(body, /5 more finding\(s\) omitted/);
  assert.doesNotMatch(body, /file15\.js/);
  assert.doesNotMatch(body, new RegExp(secret));
});

test('upsertComment patches an existing marker and posts if none exists', async () => {
  const calls = [];
  const fakeFetch = async (url, options = {}) => {
    calls.push({ url, options });
    if (url.endsWith('?per_page=100')) return { ok: true, json: async () => calls.length === 1 ? [{ id: 7, body: `${COMMENT_MARKER}\nold` }] : [] };
    return { ok: true, json: async () => ({ id: 7 }) };
  };
  await upsertComment({ repo: 'owner/repo', pr: 3, token: 'token', body: 'updated', fetch: fakeFetch });
  assert.equal(calls[1].options.method, 'PATCH');
  assert.equal(calls[1].url, 'https://api.github.com/repos/owner/repo/issues/3/comments/7');
  calls.length = 0;
  await upsertComment({ repo: 'owner/repo', pr: 3, token: 'token', body: 'new', fetch: async (url, options = {}) => {
    calls.push({ url, options });
    return url.endsWith('?per_page=100') ? { ok: true, json: async () => [] } : { ok: true, json: async () => ({ id: 8 }) };
  } });
  assert.equal(calls[1].options.method, 'POST');
});

test('fork event writes step summary without calling GitHub', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-review-'));
  const eventPath = path.join(dir, 'event.json'), summaryPath = path.join(dir, 'summary.md');
  fs.writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 5, base: { ref: 'main' }, head: { repo: { fork: true } } } }));
  let fetchCalled = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { fetchCalled = true; throw new Error('unexpected network call'); };
  let code;
  try { code = await main({ GITHUB_EVENT_PATH: eventPath, GITHUB_WORKSPACE: dir, GITHUB_STEP_SUMMARY: summaryPath }); }
  finally { globalThis.fetch = originalFetch; }
  assert.equal(code, 0);
  assert.equal(fetchCalled, false);
  assert.match(fs.readFileSync(summaryPath, 'utf8'), new RegExp(COMMENT_MARKER));
});
