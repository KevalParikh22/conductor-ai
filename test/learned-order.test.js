import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome } from './helpers.js';

const home = isolateHome();
const { smartOrder } = await import('../src/selector.js');
const now = Date.now();
const row = (provider, ok = true, extra = {}) => ({ ts: new Date(now - 1000).toISOString(), provider, kind: 'chat', role: 'build', size: 'small', lang: 'javascript', ok, reason: ok ? 'ok' : 'verify failed', ...extra });
const usage = (rows) => fs.writeFileSync(path.join(home, 'usage.jsonl'), `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`);
const api = (name) => ({ name, p: { type: 'openai', enabled: true, baseUrl: 'https://api.example/v1', free: true } });
const task = { role: 'build', mode: 'write', body: 'x', files: ['src/a.js'], lang: 'javascript' };

test('learned record orders free APIs for a matching build task and explains the decision', () => {
  usage([...Array.from({ length: 3 }, () => row('better')), ...Array.from({ length: 3 }, (_, i) => row('worse', i === 0))]);
  const result = smartOrder([api('worse'), api('better')], { ...task, cfg: { providers: {} } });
  assert.deepEqual(result.chain.map((e) => e.name), ['better', 'worse']);
  assert.match(result.note, /learned: better 3\/3 on small javascript build tasks/);
});

test('learnedRouting false preserves the configured order when all old keys tie', () => {
  usage([...Array.from({ length: 3 }, () => row('later')), ...Array.from({ length: 3 }, () => row('first'))]);
  const result = smartOrder([api('first'), api('later')], { ...task, cfg: { providers: {} }, learned: false });
  assert.deepEqual(result.chain.map((e) => e.name), ['first', 'later']);
});

test('five percent quota headroom ranks after an otherwise equal provider', () => {
  usage([]);
  const cfg = { providers: { low: { enabled: true, limits: [{ per: 'day', requests: 100 }] }, ample: { enabled: true } } };
  const rows = Array.from({ length: 95 }, () => row('low'));
  usage(rows);
  const result = smartOrder([api('low'), api('ample')], { ...task, cfg });
  assert.deepEqual(result.chain.map((e) => e.name), ['ample', 'low']);
  assert.match(result.note, /little quota left: low/);
});

test('providers without learned history remain neutral in the order', () => {
  usage([...Array.from({ length: 3 }, () => row('known', true))]);
  const result = smartOrder([api('fresh'), api('known')], { ...task, cfg: { providers: {} } });
  assert.deepEqual(result.chain.map((e) => e.name), ['fresh', 'known']);
});
