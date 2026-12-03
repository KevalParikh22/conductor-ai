// sanchalak team: device sign-in, a run filling the outbox, sync (dry and real) and logout, against a local fake server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolateHome, makeRepo, fakeBins, PLAN } from './helpers.js';

const home = isolateHome();
delete process.env.SANCHALAK_TEAM_TOKEN;
fakeBins({ 'agent-w': `fs.writeFileSync('a.txt', 'SECRET_TASK_OUTPUT'); console.log('## RESULT: DONE\\n## Files changed\\n- a.txt');` });

const { dispatch, clearCooldowns } = await import('../src/core.js');
const { loadConfig } = await import('../src/config.js');
const { deviceLogin } = await import('../src/team/device.js');
const sync = await import('../src/team/sync.js');
const BIN = fileURLToPath(new URL('../bin/sanchalak.js', import.meta.url));
const teamDir = path.join(home, 'team');
const outbox = path.join(teamDir, 'outbox.jsonl');

function project() {
  clearCooldowns();
  const { dir, git } = makeRepo({ files: { 'docs/plan.md': PLAN } });
  fs.mkdirSync(path.join(dir, '.sanchalak'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.sanchalak/config.json'), JSON.stringify({ providers: { 'agent-w': { type: 'cli', enabled: true, bin: 'agent-w', write: ['{prompt}'], read: ['{prompt}'] } }, roles: { build: ['agent-w'] }, settings: { autoVerify: false } }));
  git('add', '-A'); git('commit', '-qm', 'config');
  return loadConfig(dir);
}

// the fake Team server: device flow (pending once, then approved), /v1/me, /v1/ingest, DELETE /v1/devices/me
const ingested = [];
let polls = 0;
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const authed = req.headers.authorization === 'Bearer tok_1';
    if (req.url === '/v1/device/code') return send(200, { device_code: 'dc', user_code: 'ABCD-EFGH', verification_uri: 'http://x/device', interval: 1, expires_in: 60 });
    if (req.url === '/v1/device/token') return ++polls === 1 ? send(400, { error: 'authorization_pending' }) : send(200, { access_token: 'tok_1', device_id: 'dev_1', org: { id: 'org_1', name: 'Acme' }, plan: 'team' });
    if (!authed) return send(401, { error: 'unauthorized' });
    if (req.url === '/v1/me') return send(200, { org: { id: 'org_1', name: 'Acme', plan: 'team', trial_ends: null }, device: { id: 'dev_1', name: 'h' }, user: { email: 'a@b' } });
    if (req.url === '/v1/ingest') { const b = JSON.parse(body); ingested.push(...b.records); return send(200, { accepted: b.records.length, duplicates: 0 }); }
    return send(404, { error: 'not_found' });
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}`;

const cli = (...args) => new Promise((resolve) => execFile(process.execPath, [BIN, ...args], { env: (({ SANCHALAK_TEAM_TOKEN: _, ...rest }) => ({ ...rest, SANCHALAK_HOME: home, CI: '1' }))(process.env) }, (e, stdout, stderr) => resolve({ code: e ? e.code : 0, stdout, stderr })));

test('team: off records nothing; login, a run, dry-run, sync, status and logout', async (t) => {
  t.after(() => server.close());

  await dispatch(project(), { role: 'build', planPath: 'docs/plan.md', taskId: 'T1', worktree: true, chain: ['agent-w'] });
  assert.equal(fs.existsSync(outbox), false, 'team off: no outbox');

  await assert.rejects(deviceLogin({ url: 'http://team.example.com', print: () => {} }), /https/);
  const printed = [];
  await deviceLogin({ url, wait: async () => {}, print: (l) => printed.push(l) });
  assert.match(printed.join('\n'), /ABCD-EFGH/);
  assert.equal(polls, 2, 'kept polling while pending');
  const cfg = JSON.parse(fs.readFileSync(path.join(teamDir, 'config.json'), 'utf8'));
  assert.equal(cfg.device_id, 'dev_1'); assert.match(cfg.salt, /^[0-9a-f]{64}$/);
  assert.equal(JSON.stringify(cfg).includes('tok_1'), false, 'token not in the config');
  assert.match(fs.readFileSync(path.join(home, 'secrets.env'), 'utf8'), /^SANCHALAK_TEAM_TOKEN=tok_1$/m);

  await dispatch(project(), { role: 'build', planPath: 'docs/plan.md', taskId: 'T1', worktree: true, chain: ['agent-w'] });
  const lines = sync.readOutbox();
  assert.deepEqual(lines.map((r) => r.type), ['run', 'attempt']);
  const raw = fs.readFileSync(outbox, 'utf8');
  assert.equal(/SECRET_TASK_OUTPUT|a\.txt|add\(\)/.test(raw), false, 'no output, paths or task text');

  const dry = await cli('team', 'sync', '--dry-run');
  assert.equal(dry.code, 0, dry.stderr);
  assert.equal(JSON.parse(dry.stdout)[0].records[0].type, 'run');
  assert.equal(ingested.length, 0, 'dry run sends nothing');

  const sent = await cli('team', 'sync');
  assert.equal(sent.code, 0, sent.stderr);
  assert.match(sent.stdout, /sent 2/);
  assert.deepEqual(ingested.map((r) => r.type), ['run', 'attempt']);
  assert.equal(sync.readOutbox().length, 0);

  const status = await cli('team', 'status', '--json');
  const st = JSON.parse(status.stdout);
  assert.equal(st.org.name, 'Acme'); assert.equal(st.online, true); assert.ok(st.last_sync);

  const out = await cli('team', 'logout');
  assert.equal(out.code, 0, out.stderr);
  assert.equal(fs.existsSync(teamDir), false);
  assert.equal(/SANCHALAK_TEAM_TOKEN/.test(fs.readFileSync(path.join(home, 'secrets.env'), 'utf8')), false);
});
