import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'team-sync-'));
process.env.SANCHALAK_HOME = home;
delete process.env.SANCHALAK_TEAM_TOKEN;
const sync = await import('../src/team/sync.js');
const { writeSecrets } = await import('../src/config.js');
const cfg = (extra = {}) => ({ url: 'http://127.0.0.1:7777', device_id: 'dev_test', org: { id: 'org_test', name: 'Test' }, plan: 'team', salt: 'salt', ...extra });
const run = (id) => ({ type: 'run', id, project: 'a'.repeat(32), ts: '2026-12-03T00:00:00Z', role: 'build', outcome: 'done', task: 'T1', timings: {}, verify: 'PASS', gates: {}, files_changed: 1, attempts: 1, escalations: 0 });
let seen = [], answer;
const fakeFetch = async (url, options) => {
  const json = JSON.parse(options.body); seen.push({ url: new URL(url).pathname, auth: options.headers.authorization, json });
  const result = answer ? answer(json) : { status: 200, body: { accepted: json.records.length, duplicates: 0 } };
  return { status: result.status, json: async () => result.body || {} };
};
function enabled() { sync.saveTeamConfig(cfg()); writeSecrets({ SANCHALAK_TEAM_TOKEN: 'never-store-this-in-team-files' }); }
function clearOutbox() { try { fs.unlinkSync(path.join(home, 'team', 'outbox.jsonl')); } catch { /* empty */ } }

test('records are appended only when enabled and only contract fields are stored', () => {
  clearOutbox();
  sync.saveTeamConfig({});
  sync.appendOutbox({ ...run('disabled'), secret: 'private' });
  assert.deepEqual(sync.readOutbox(), []);
  enabled();
  sync.appendOutbox({ ...run('enabled'), secret: 'private' });
  assert.deepEqual(sync.readOutbox(), [run('enabled')]);
  const files = fs.readFileSync(path.join(home, 'team', 'outbox.jsonl'), 'utf8') + fs.readFileSync(path.join(home, 'team', 'config.json'), 'utf8');
  assert.ok(!files.includes('never-store-this-in-team-files'));
  assert.ok(!files.includes('private'));
});

test('sync sends batches of at most 500, empties outbox, and a duplicate sync is harmless', async () => {
  clearOutbox(); enabled(); seen = [];
  sync.appendOutbox(Array.from({ length: 501 }, (_, i) => run(`batch-${i}`)));
  let result = await sync.syncOutbox({ fetch: fakeFetch });
  assert.equal(result.sent, 501); assert.equal(result.left, 0);
  assert.deepEqual(seen.map((x) => x.json.records.length), [500, 1]);
  answer = (body) => ({ status: 200, body: { accepted: 0, duplicates: body.records.length } });
  sync.appendOutbox([run('duplicate')]);
  result = await sync.syncOutbox({ fetch: fakeFetch });
  assert.equal(result.duplicates, 1); assert.equal(result.left, 0);
  assert.equal(seen.at(-1).url, '/v1/ingest'); assert.equal(seen.at(-1).auth, 'Bearer never-store-this-in-team-files');
  answer = null;
});

test('429 backs off and keeps records; 401 keeps them and returns the exact error', async () => {
  clearOutbox(); enabled(); sync.appendOutbox([run('retry')]);
  answer = () => ({ status: 429 });
  const now = Date.parse('2026-12-03T00:00:00Z');
  let result = await sync.syncOutbox({ now: () => now, fetch: fakeFetch });
  assert.equal(result.left, 1);
  assert.equal(sync.teamConfig().next_try, new Date(now + 60_000).toISOString());
  answer = () => ({ status: 401 });
  result = await sync.syncOutbox({ now: () => now + 60_001, fetch: fakeFetch });
  assert.equal(result.left, 1);
  assert.equal(result.error, 'token rejected: sign in again with sanchalak team login');
  answer = null;
});

test('--dry-run returns contract JSON without sending', async () => {
  clearOutbox(); enabled(); sync.appendOutbox([run('dry')]); seen = [];
  const result = await sync.syncOutbox({ dryRun: true });
  assert.deepEqual(result, [{ schema: 1, device_id: 'dev_test', records: [run('dry')] }]);
  assert.equal(seen.length, 0);
});

test('lines appended during a sync are kept', async () => {
  clearOutbox(); enabled(); sync.appendOutbox([run('initial')]);
  let added = false;
  const fetcher = async (url, options) => {
    const body = JSON.parse(options.body);
    if (!added) { added = true; sync.appendOutbox([run('during')]); }
    return { status: 200, json: async () => ({ accepted: body.records.length, duplicates: 0 }) };
  };
  const result = await sync.syncOutbox({ fetch: fetcher });
  assert.equal(result.sent, 1);
  assert.deepEqual(sync.readOutbox(), [run('during')]);
});

test('only https or a local http address is accepted for the team server', () => {
  assert.equal(sync.safeTeamUrl('https://team.example.com'), true);
  assert.equal(sync.safeTeamUrl('http://127.0.0.1:8080'), true);
  assert.equal(sync.safeTeamUrl('http://localhost'), true);
  assert.equal(sync.safeTeamUrl('http://team.example.com'), false);
  assert.equal(sync.safeTeamUrl('not a url'), false);
});

test('a refused sync (402) shows the server message and keeps the records', async () => {
  clearOutbox(); enabled(); sync.appendOutbox([run('unpaid')]);
  answer = () => ({ status: 402, body: { error: 'payment_required', message: 'The trial has ended: subscribe at /billing' } });
  const result = await sync.syncOutbox({ fetch: fakeFetch });
  assert.equal(result.left, 1);
  assert.equal(result.error, 'team sync failed (402): The trial has ended: subscribe at /billing');
  answer = null;
});
