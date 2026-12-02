import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { isolateHome, makeRepo } from './helpers.js';

const home = isolateHome();
const { rateLimitFrom } = await import('../src/providers.js');
const { dispatch } = await import('../src/core.js');
const { loadConfig } = await import('../src/config.js');

test('rateLimitFrom reads OpenAI and Anthropic remaining values and reset formats', () => {
  assert.deepEqual(rateLimitFrom({ 'x-ratelimit-remaining-requests': '7', 'x-ratelimit-reset-requests': '1m30s' }), { requestsLeft: 7, resetsInMs: 90000 });
  assert.deepEqual(rateLimitFrom({ 'anthropic-ratelimit-tokens-remaining': '1200' }), { tokensLeft: 1200 });
  assert.equal(rateLimitFrom({}), null);
  assert.equal(rateLimitFrom({ 'x-ratelimit-reset-requests': '500ms' }).resetsInMs, 500);
  assert.equal(rateLimitFrom({ 'x-ratelimit-reset-requests': '12' }).resetsInMs, 12000);
  const iso = new Date(Date.now() + 10_000).toISOString();
  assert.ok(Math.abs(rateLimitFrom({ 'x-ratelimit-reset-requests': iso }).resetsInMs - 10_000) < 1000);
  assert.equal(rateLimitFrom({ 'x-ratelimit-reset-requests': 'garbage' }), null);
});

test('dispatch records rate limit headers in usage', async () => {
  const server = http.createServer((req, res) => {
    req.resume();
    res.writeHead(200, { 'content-type': 'application/json', 'x-ratelimit-remaining-requests': '7' });
    res.end(JSON.stringify({ model: 'm', choices: [{ message: { content: 'answer' } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { dir } = makeRepo();
    const cfg = loadConfig(dir);
    cfg.providers.limited = { type: 'openai', location: 'cloud-api', enabled: true, baseUrl: `http://127.0.0.1:${server.address().port}/v1`, apiKeyEnv: '', model: 'm' };
    const s = await dispatch(cfg, { role: 'ask', task: 'what?', chain: ['limited'] });
    assert.equal(s.winner, 'limited');
    const lines = fs.readFileSync(path.join(home, 'usage.jsonl'), 'utf8').trim().split('\n');
    assert.deepEqual(JSON.parse(lines.at(-1)).rateLimit, { requestsLeft: 7 });
  } finally { server.close(); }
});
