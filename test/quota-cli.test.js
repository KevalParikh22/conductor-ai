// Quota center (phase 2, Q4): conductor-ai quota, conductor-ai free, and each provider's tightest limit in status.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolateHome } from './helpers.js';

const home = isolateHome();
const CLI = fileURLToPath(new URL('../bin/conductor-ai.js', import.meta.url));
const { loadConfig } = await import('../src/config.js');
const { statusData } = await import('../src/status.js');
const { formatQuota, freeProviders, formatFree, tightest, inWords } = await import('../src/quota.js');
const { catalogStatus } = await import('../src/setup.js');

// 3 kilo-free calls in the last hour, one reporting what kilo says is left
const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
fs.writeFileSync(path.join(home, 'usage.jsonl'), [
  { ts: ago(5), provider: 'kilo-free', kind: 'chat', ok: true, tokens: { input: 10, output: 5 } },
  { ts: ago(20), provider: 'kilo-free', kind: 'chat', ok: true, tokens: { input: 10, output: 5 } },
  { ts: ago(40), provider: 'kilo-free', kind: 'chat', ok: true },
  { ts: ago(1), kind: 'saving', source: 'diff', tokens: 400 },
].map((e) => JSON.stringify(e)).join('\n') + '\n');
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { env: { ...process.env, CONDUCTOR_HOME: home, CI: '1' }, encoding: 'utf8' });

test('conductor-ai quota shows used / limit, what is left and when it resets; --json parses', () => {
  const json = cli('quota', '--json');
  assert.equal(json.status, 0, json.stderr);
  const q = JSON.parse(json.stdout);
  assert.deepEqual(q['kilo-free'].limits[0].requests, { limit: 200, used: 3, left: 197 });
  const text = cli('quota').stdout;
  assert.match(text, /kilo-free/);
  assert.match(text, /per hour\s+3 \/ 200 requests\s+197 left, resets in \d+m/);
});

test('conductor-ai free lists free providers with limits, bonus, data use and the command to add them', () => {
  const r = cli('free');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /freemodel\s+key needed\s+1M tokens a month/);
  assert.match(r.stdout, /conductor-ai add freemodel/);
  assert.match(r.stdout, /bonus: \$50 credit on sign-up/);
  assert.match(r.stdout, /mistral[\s\S]*uses prompts for training/);
  assert.match(r.stdout, /e\.g\. 30 requests a minute/, 'a sentence is not cut at "e.g."');
  const rows = JSON.parse(cli('free', '--json').stdout);
  assert.ok(rows.findIndex((x) => x.enabled) < rows.findIndex((x) => !x.added), 'enabled routes first');
  const catalogRows = rows.filter((x) => x.category !== 'directory');
  assert.equal(catalogRows.at(-1).category, 'local', 'local servers last among catalog providers; hand-checked directory entries follow them');
});

test('status carries each provider\'s tightest limit, or null without limits', () => {
  const s = statusData(loadConfig());
  const kilo = s.providers.find((p) => p.name === 'kilo-free');
  assert.deepEqual({ ...kilo.quota, resetsInMs: undefined }, { per: 'hour', unit: 'requests', left: 197, limit: 200, resetsInMs: undefined });
  assert.ok(kilo.quota.resetsInMs > 0);
  const noLimits = s.providers.find((p) => p.type === 'cli');
  assert.equal(noLimits.quota, null);
});

test('views: tightest picks the limit closest to running out; empty and wording cases', () => {
  const q = { limits: [{ per: 'month', requests: { limit: 1000, used: 100, left: 900 } }, { per: 'minute', requests: { limit: 20, used: 19, left: 1 }, resetsInMs: 30_000 }] };
  assert.deepEqual(tightest(q), { per: 'minute', unit: 'requests', left: 1, limit: 20, resetsInMs: 30_000 });
  assert.equal(tightest({ limits: [] }), null);
  assert.match(formatQuota({}), /conductor-ai free/);
  assert.equal(inWords(30_000), '1m');
  assert.equal(inWords(3 * 3600e3), '3h');
  assert.equal(inWords(3 * 86400e3), '3 days');
  const rows = freeProviders(loadConfig(), catalogStatus(loadConfig()));
  assert.match(formatFree(rows), /200 requests an hour \(without a key\)/);
});

test('free also lists hand-checked providers that are not in the catalog yet, once', () => {
  const rows = freeProviders(loadConfig(), catalogStatus(loadConfig()), { providers: [
    { id: 'acme', name: 'Acme AI', signupUrl: 'https://acme.example/signup', free: '100 requests a day' },
    { id: 'groq', name: 'Groq again', signupUrl: 'https://console.groq.com', free: 'already in the catalog' },
  ] });
  const text = formatFree(rows);
  assert.match(text, /More free providers \(not in conductor-ai yet: sign up on their site\)\n  Acme AI\s+100 requests a day  https:\/\/acme\.example\/signup/);
  assert.doesNotMatch(text, /Groq again/);
  assert.equal(rows.filter((r) => r.id === 'groq').length, 1);
  assert.equal(rows.at(-1).id, 'acme', 'after everything conductor-ai can already use');
});
