import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { projectId, reasonCode, runRecords, savingRecords } from '../src/team/records.js';

const keys = (r) => Object.keys(r).sort();

test('run and attempt records whitelist fields and omit sensitive summary content', () => {
  const summary = {
    runDir: '.sanchalak/runs/20261203-170306-build-T1', startedAt: '2026-12-03T10:00:00.000Z', role: 'build', task: 'T1',
    status: 'task text secret', report: '/private/report.txt', changed: ['/private/a.js'], warnings: ['FAKE_KEY=abc'], stdout: 'private stdout',
    timings: { context: 1, unknown: 'private' }, verify: { status: 'PASS', log: '/private/log' }, scope: { outside: [] },
    checks: { failed: [] }, repro: { ok: true }, review: { skipped: true, report: '/private/review.md' }, escalated: [{}], attempts: [{ provider: 'codex-cli', model: 'm', ok: false,
      reason: 'stdout contains private text', tokens: { input: 10, output: 20, cacheRead: 2, cacheWrite: 3 }, cost: 0.2, seconds: 1.5,
      edits: { savedChars: 40 }, stdout: 'PRIVATE_ATTEMPT' }, { provider: 'claude-cli', ok: false, reason: '', skipped: true }],
  };
  const records = runRecords(summary, { project: 'p' });
  const json = JSON.stringify(records);
  for (const secret of ['task text secret', '/private', 'FAKE_KEY=abc', 'private stdout', 'PRIVATE_ATTEMPT']) assert.equal(json.includes(secret), false);
  assert.equal(records.length, 3);
  assert.deepEqual(keys(records[0]), ['attempts', 'escalations', 'files_changed', 'gates', 'id', 'outcome', 'project', 'role', 'task', 'timings', 'ts', 'type', 'verify'].sort());
  assert.deepEqual(keys(records[1]), ['type', 'id', 'run', 'provider', 'model', 'ok', 'reason', 'tokens_in', 'tokens_out', 'cache_read', 'cache_write', 'cost', 'seconds', 'edit_chars_saved'].sort());
  assert.deepEqual(keys(records[2]), ['type', 'id', 'run', 'provider', 'model', 'ok', 'reason', 'tokens_in', 'tokens_out', 'cache_read', 'cache_write', 'cost', 'seconds', 'edit_chars_saved'].sort());
  assert.deepEqual(records[0].gates, { scope: 'pass', acceptance: 'pass', repro: 'pass', review: 'skip' });
  assert.equal(records[0].files_changed, 1);
  assert.equal(records[0].attempts, 2);
  assert.equal(records[0].escalations, 1);
  assert.deepEqual(records[0].timings, { context: 1 });
  assert.equal(records[1].id, '20261203-170306-build-T1:1');
  assert.equal(records[1].reason, 'other');
  assert.equal(records[2].id, '20261203-170306-build-T1:2');
  assert.equal(records[2].model, null);
  assert.equal(records[2].seconds, 0);
  assert.equal(records[2].reason, 'other');
});

test('runRecords handles cancelled runs, review/scope gates, and omitted project', () => {
  const records = runRecords({
    runDir: '20261203-170306-fix-T2', startedAt: '2026-12-03T10:00:00.000Z', role: 'fix', cancelled: true,
    scope: { outside: ['other.js'], allowed: true }, checks: { failed: ['c1'] }, repro: { waived: true }, review: { verdict: 'CHANGES_REQUESTED' },
  });
  assert.equal(records[0].project, null);
  assert.equal(records[0].outcome, 'cancelled');
  assert.deepEqual(records[0].gates, { scope: 'skip', acceptance: 'fail', repro: 'skip', review: 'fail' });
});

test('projectId normalizes SSH and HTTPS remotes, case, and .git suffix; missing remote is null', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-project-'));
  const nonGitDir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-nongit-'));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(nonGitDir, { recursive: true, force: true });
  });
  assert.equal(projectId(nonGitDir, 'salt'), null);
  assert.equal(projectId(null, 'salt'), null);
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const idFor = (url) => {
    try { execFileSync('git', ['remote', 'remove', 'origin'], { cwd: dir, stdio: 'ignore' }); } catch { /* no origin yet */ }
    execFileSync('git', ['remote', 'add', 'origin', url], { cwd: dir });
    return projectId(dir, 'salt');
  };
  assert.equal(projectId(dir, 'salt'), null);
  const sshId = idFor('git@GitHub.com:Org/Repo.git');
  assert.match(sshId, /^[0-9a-f]{32}$/);
  assert.equal(sshId, idFor('https://github.com/org/repo'));
  assert.equal(sshId, idFor('https://GITHUB.COM/Org/Repo.git'));
  assert.equal(sshId, idFor('ssh://git@github.com/Org/Repo.git'));
  assert.notEqual(sshId, projectId(dir, 'other-salt'));
});

test('reasonCode maps known failures to short contract codes', () => {
  for (const [reason, code] of [
    ['ok', 'ok'], ['quota exceeded', 'quota'], ['429 rate limit', 'quota'],
    ['timed out', 'timeout'], ['idle (no output for 5m)', 'timeout'],
    ['unauthorized', 'auth'], ['needs sign-in', 'auth'],
    ['exit code 2', 'exit'], ['empty response', 'empty'],
    ['verify failed', 'checks'], ['stdout: secret', 'other'], ['', 'ok'],
  ]) assert.equal(reasonCode(reason), code);
});

test('savingRecords filters non-saving entries, omits repo names, and emits only contract fields', () => {
  const entries = [
    { kind: 'chat', ts: 'x', provider: 'private' },
    { kind: 'saving', ts: '2026-12-03T10:00:00Z', source: 'diff', tokens: 12, project: 'secret-repo-name', extra: 'private' },
    { kind: 'saving', ts: '2026-12-03T10:01:00Z', source: 'report', tokens: 3 },
  ];
  const rows = savingRecords(entries, { project: 'hashed-proj' });
  assert.equal(rows.length, 2);
  assert.equal(JSON.stringify(rows).includes('secret-repo-name'), false);
  assert.equal(JSON.stringify(rows).includes('private'), false);
  for (const row of rows) assert.deepEqual(keys(row), ['type', 'id', 'ts', 'source', 'tokens', 'project'].sort());
  assert.equal(rows[0].project, 'hashed-proj');
  assert.equal(rows[0].id, createHash('sha256').update('2026-12-03T10:00:00Zdiff12hashed-proj').digest('hex').slice(0, 32));
  assert.equal(rows[1].project, 'hashed-proj');
  const rowsNull = savingRecords(entries, { project: null });
  assert.equal(rowsNull[0].project, null);
  assert.equal(rowsNull[1].project, null);
});
