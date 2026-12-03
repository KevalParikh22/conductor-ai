import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { projectId, reasonCode, runRecords, savingRecords } from '../src/team/records.js';

const keys = (r) => Object.keys(r).sort();

test('run and attempt records whitelist fields and omit sensitive summary content', () => {
  const summary = {
    runDir: '.sanchalak/runs/20261203-170306-build-T1', startedAt: '2026-12-03T10:00:00.000Z', role: 'build', task: 'T1',
    status: 'task text secret', report: '/private/report.txt', changed: ['/private/a.js'], warnings: ['FAKE_KEY=abc'], stdout: 'private stdout',
    timings: { context: 1, unknown: 'private' }, verify: { status: 'PASS', log: '/private/log' }, scope: { outside: [] },
    checks: { failed: [] }, repro: { ok: true }, review: { skipped: true }, escalated: [{}], attempts: [{ provider: 'codex-cli', model: 'm', ok: false,
      reason: 'stdout contains private text', tokens: { input: 10, output: 20, cacheRead: 2, cacheWrite: 3 }, cost: 0.2, seconds: 1.5,
      edits: { savedChars: 40 }, stdout: 'PRIVATE_ATTEMPT' }],
  };
  const records = runRecords(summary, { project: 'p' });
  const json = JSON.stringify(records);
  for (const secret of ['task text secret', '/private', 'FAKE_KEY=abc', 'private stdout', 'PRIVATE_ATTEMPT']) assert.equal(json.includes(secret), false);
  assert.deepEqual(keys(records[0]), ['attempts', 'escalations', 'files_changed', 'gates', 'id', 'outcome', 'project', 'role', 'task', 'timings', 'ts', 'type', 'verify'].sort());
  assert.deepEqual(keys(records[1]), ['type', 'id', 'run', 'provider', 'model', 'ok', 'reason', 'tokens_in', 'tokens_out', 'cache_read', 'cache_write', 'cost', 'seconds', 'edit_chars_saved'].sort());
  assert.deepEqual(records[0].gates, { scope: 'pass', acceptance: 'pass', repro: 'pass', review: 'skip' });
  assert.equal(records[1].reason, 'other');
});

test('projectId normalizes SSH and HTTPS remotes, case, and .git suffix; missing remote is null', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'team-project-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const idFor = (url) => { execFileSync('git', ['remote', 'remove', 'origin'], { cwd: dir, stdio: 'ignore' }); execFileSync('git', ['remote', 'add', 'origin', url], { cwd: dir }); return projectId(dir, 'salt'); };
  assert.equal(projectId(dir, 'salt'), null);
  assert.equal(idFor('git@GitHub.com:Org/Repo.git'), idFor('https://github.com/org/repo'));
});

test('reasonCode maps known failures to short contract codes', () => {
  for (const [reason, code] of [['ok', 'ok'], ['quota exceeded', 'quota'], ['timed out', 'timeout'], ['unauthorized', 'auth'], ['exit code 2', 'exit'], ['empty response', 'empty'], ['verify failed', 'checks'], ['stdout: secret', 'other'], ['', 'ok']]) assert.equal(reasonCode(reason), code);
});

test('savingRecords filters non-saving entries and emits only contract fields', () => {
  const entries = [{ kind: 'chat', ts: 'x', provider: 'private' }, { kind: 'saving', ts: '2026-12-03T10:00:00Z', source: 'diff', tokens: 12, project: 'p', extra: 'private' },
    { kind: 'saving', ts: '2026-12-03T10:01:00Z', source: 'report', tokens: 3 }];
  const rows = savingRecords(entries, { project: null });
  assert.equal(rows.length, 2);
  for (const row of rows) assert.deepEqual(keys(row), ['type', 'id', 'ts', 'source', 'tokens', 'project'].sort());
  assert.equal(rows[0].project, 'p');
  assert.equal(rows[1].project, null);
});
