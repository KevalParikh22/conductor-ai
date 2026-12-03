import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isolateHome } from './helpers.js';

const home = isolateHome();
const { CATALOG } = await import('../src/catalog.js');
const { LIVE_URL, validate, applyLive, refreshLive, loadLive } = await import('../src/livecatalog.js');
const tempFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'live-catalog-')), 'cache.json');

test('existing providers accept safe fields only', () => {
  const catalog = { demo: { baseUrl: 'https://old', apiKeyEnv: 'OLD_KEY', keyUrl: 'https://key' } };
  const valid = validate({ format: 1, providers: { demo: { baseUrl: 'https://new', apiKeyEnv: 'NEW_KEY', keyUrl: 'https://bad', limits: [{ per: 'hour', requests: 10 }] } } }, catalog);
  applyLive(catalog, valid);
  assert.equal(catalog.demo.baseUrl, 'https://old');
  assert.equal(catalog.demo.apiKeyEnv, 'OLD_KEY');
  assert.equal(catalog.demo.keyUrl, 'https://key');
  assert.deepEqual(catalog.demo.limits, [{ per: 'hour', requests: 10 }]);
  assert.deepEqual(applyLive(catalog, valid), { added: [], changed: [] });
});

test('live URL and validation enforce the format, id, and free directory rules', () => {
  assert.equal(LIVE_URL, 'https://raw.githubusercontent.com/KevalParikh22/conductor-ai/main/data/live-catalog.json');
  const catalog = { original: {} };
  for (const data of [null, {}, { format: 0 }, { format: 2 }]) {
    assert.deepEqual(validate(data, catalog).providers, {});
  }
  const result = validate({ format: 1, providers: {
    a: { label: 'Too short', category: 'free', baseUrl: 'https://x', apiKeyEnv: 'A_KEY', about: 'x' },
    'bad$id': { label: 'Bad', category: 'free', baseUrl: 'https://x', apiKeyEnv: 'BAD_KEY', about: 'x' },
  }, freeDirectory: { source: 'source', providers: [{ id: 'p' }] } }, catalog);
  assert.equal(result.providers.a, undefined);
  assert.equal(result.providers['bad$id'], undefined);
  assert.deepEqual(result.freeDirectory, { source: 'source', providers: [{ id: 'p' }] });
  assert.equal(validate({ format: 1, freeDirectory: 'wrong' }, catalog).freeDirectory, undefined);
  assert.equal(validate({ format: 1, freeDirectory: { providers: [null] } }, catalog).freeDirectory, undefined);
});

test('new providers are validated and duplicate keys and unsafe URLs are dropped', () => {
  const builtin = { kilo: { apiKeyEnv: 'KILO_API_KEY' } };
  const entry = (apiKeyEnv, baseUrl = 'https://example.test') => ({ label: 'Example', category: 'free', baseUrl, apiKeyEnv, about: 'Example provider' });
  const v = validate({ format: 1, providers: { good: entry('GOOD_KEY'), duplicate: entry('KILO_API_KEY'), unsafe: entry('BAD_KEY', 'http://example.test'), 'bad id': entry('OTHER_KEY') } }, builtin);
  assert.ok(v.providers.good);
  assert.ok(!v.providers.duplicate && !v.providers.unsafe && !v.providers['bad id']);
  assert.equal(v.dropped.length, 3);
  const catalog = {};
  assert.deepEqual(applyLive(catalog, v).added, ['good']);
  const extended = validate({ format: 1, providers: { extra: { ...entry('EXTRA_KEY'), keyUrl: 'https://key', docsUrl: 'https://docs', model: 'm', type: 'anthropic', apiKeyOptional: true } } }, {});
  assert.deepEqual(extended.providers.extra, { label: 'Example', category: 'free', baseUrl: 'https://example.test', apiKeyEnv: 'EXTRA_KEY', about: 'Example provider', keyUrl: 'https://key', docsUrl: 'https://docs', model: 'm', type: 'anthropic', apiKeyOptional: true });
  const badOptionalUrls = validate({ format: 1, providers: { extra: { ...entry('EXTRA_KEY'), keyUrl: 'http://key', docsUrl: 'http://docs' } } }, {});
  assert.equal(badOptionalUrls.providers.extra.keyUrl, undefined);
  assert.equal(badOptionalUrls.providers.extra.docsUrl, undefined);
});

test('malformed caches and unsupported formats do not mutate catalog', () => {
  const file = tempFile(), catalog = { kilo: { label: 'original' } };
  for (const contents of ['{', JSON.stringify({ data: { format: 2, providers: { new: { label: 'New', category: 'free', baseUrl: 'https://x', apiKeyEnv: 'NEW_KEY', about: 'new' } } } }), JSON.stringify({ data: null })]) {
    fs.writeFileSync(file, contents);
    assert.doesNotThrow(() => loadLive({ file, catalog }));
    assert.deepEqual(catalog, { kilo: { label: 'original' } });
  }
});

test('refresh is daily, forceable, respects opt outs, and preserves last good data on failure', async () => {
  const file = tempFile(), now = Date.parse('2026-12-03T00:00:00Z');
  let calls = 0;
  const fetch = async () => { calls++; return { format: 1, providers: {} }; };
  assert.deepEqual(await refreshLive({ file, now, fetch, env: {} }), { ok: true });
  assert.deepEqual(await refreshLive({ file, now: now + 1000, fetch, env: {} }), { ok: true });
  assert.equal(calls, 1);
  await refreshLive({ file, now: now + 1000, fetch, force: true, env: {} });
  assert.equal(calls, 2);
  assert.deepEqual(await refreshLive({ file, now: now + 2 * 86400e3, fetch, env: { SANCHALAK_NO_LIVE_CATALOG: '1' } }), { ok: false });
  assert.deepEqual(await refreshLive({ file, now: now + 2 * 86400e3, fetch, env: { CI: '1' } }), { ok: false });
  const previous = fs.readFileSync(file, 'utf8');
  const failed = await refreshLive({ file, now: now + 3 * 86400e3, fetch: async () => { throw new Error('offline'); }, env: {} });
  assert.equal(failed.ok, false);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(saved.data, JSON.parse(previous).data);
  assert.equal(saved.checkedAt, now + 3 * 86400e3);
  for (const [index, invalid] of [null, { format: 2, providers: {} }, { format: 0, providers: {} }].entries()) {
    const rejected = await refreshLive({ file, now: now + (4 + index) * 86400e3, fetch: async () => invalid, env: {} });
    assert.equal(rejected.ok, false);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).data, saved.data);
  }
});
