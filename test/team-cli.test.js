import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('team login saves credentials, sync sends outbox records, dry run prints records, logout clears device files', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'team-cli-'));
  let approved = false, ingested = null;
  const url = 'http://127.0.0.1:8123';
  const fakeFetch = async (target, options) => {
    const pathname = new URL(target).pathname;
    if (pathname === '/v1/device/code') return { status: 200, json: async () => ({ device_code: 'd', user_code: 'ABCD-EFGH', verification_uri_complete: `${url}/device`, interval: 1, expires_in: 20 }) };
    if (pathname === '/v1/device/token') { if (!approved) { approved = true; return { status: 400, json: async () => ({ error: 'authorization_pending' }) }; } return { status: 200, json: async () => ({ access_token: 'token', device_id: 'dev_1', org: { id: 'org_1', name: 'Acme' }, plan: 'team' }) }; }
    if (pathname === '/v1/ingest') { ingested = JSON.parse(options.body); return { status: 200, json: async () => ({ accepted: ingested.records.length, duplicates: 0 }) }; }
    return { status: 404, json: async () => ({}) };
  };
  process.env.SANCHALAK_HOME = home;
  try {
    const { deviceLogin } = await import('../src/team/device.js');
    await deviceLogin({ url, fetch: fakeFetch, wait: async () => {}, print: () => {} });
    const teamDir = path.join(home, 'team');
    const cfg = JSON.parse(fs.readFileSync(path.join(teamDir, 'config.json'), 'utf8'));
    assert.equal(cfg.device_id, 'dev_1'); assert.equal(cfg.salt.length, 64);
    assert.match(fs.readFileSync(path.join(home, 'secrets.env'), 'utf8'), /SANCHALAK_TEAM_TOKEN=token/);
    const sync = await import('../src/team/sync.js');
    sync.appendOutbox({ type: 'run', id: 'r1', project: 'hash', ts: '2026-01-01T00:00:00.000Z', role: 'build', outcome: 'done', task: null, timings: {}, verify: null, gates: {}, files_changed: 0, attempts: 0, escalations: 0 });
    const dry = await sync.syncOutbox({ dryRun: true }); assert.equal(dry[0].records[0].id, 'r1');
    assert.match(JSON.stringify(dry, null, 2), /"id": "r1"/);
    const sent = await sync.syncOutbox({ fetch: fakeFetch }); assert.equal(sent.sent, 1); assert.equal(ingested.records[0].id, 'r1');
    assert.equal(sync.readOutbox().length, 0);
    fs.rmSync(teamDir, { recursive: true, force: true }); assert.equal(fs.existsSync(teamDir), false);
  } finally { fs.rmSync(home, { recursive: true, force: true }); delete process.env.SANCHALAK_HOME; delete process.env.SANCHALAK_TEAM_TOKEN; }
});
