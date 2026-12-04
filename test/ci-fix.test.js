import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ciConfig } from '../scripts/ci-review.mjs';
import { refuseReason, trimLog, failureText, fixTask, prBody, main } from '../scripts/ci-fix.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ci-fix-'));
const event = (overrides = {}) => ({ workflow_run: { id: 42, name: 'CI', head_branch: 'feature', head_sha: 'abc123', conclusion: 'failure', head_repository: { full_name: 'o/r' }, event: 'push', ...overrides } });

test('trimLog removes timestamps and keeps the last 120 lines', () => {
  const lines = Array.from({ length: 125 }, (_, i) => `2026-01-01T00:00:${String(i).padStart(2, '0')}Z message ${i}`);
  const out = trimLog(lines.join('\n')).split('\n');
  assert.equal(out.length, 120);
  assert.equal(out[0], 'message 5');
  assert.equal(out.at(-1), 'message 124');
});

test('failureText, fixTask, and prBody include the supplied failure context', () => {
  const failure = failureText([{ id: 4, name: 'Tests', conclusion: 'failure' }], { 4: 'bad test' });
  assert.match(failure, /### Tests\nbad test/);
  assert.match(fixTask({ workflow: 'CI', branch: 'feature', failure }), /Fix the failure.*CI.*feature/s);
  assert.match(prBody({ failure, changed: 'src/a.js', notes: 'small fix', verify: 'PASS' }), /src\/a\.js[\s\S]*PASS/);
});

test('main refuses a fork before fetch, exec, or any side effect and writes its summary', async () => {
  const dir = tmp(), eventPath = path.join(dir, 'event.json'), summary = path.join(dir, 'summary.md');
  fs.writeFileSync(eventPath, JSON.stringify(event({ head_repository: { fork: true } })));
  let fetched = false, executed = false;
  assert.equal(await main({ GITHUB_EVENT_PATH: eventPath, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', GITHUB_STEP_SUMMARY: summary }, { fetch: async () => { fetched = true; }, exec: () => { executed = true; } }), 0);
  assert.equal(fetched, false);
  assert.equal(executed, false);
  assert.match(fs.readFileSync(summary, 'utf8'), /fork/);
});

test('main on a passing fix pushes only the fix ref and opens a PR into the failing branch', async () => {
  const dir = tmp(), eventPath = path.join(dir, 'event.json'), summary = path.join(dir, 'summary.md');
  fs.writeFileSync(eventPath, JSON.stringify(event()));
  const gitCalls = [], fetchCalls = [];
  fs.writeFileSync(path.join(dir, 'report.md'), '## RESULT: DONE\n## Notes\n- off-by-one in paginate\n');
  const exec = (cmd, args) => {
    if (cmd === 'git') {
      gitCalls.push(args);
      if (args[0] === 'status') return ' M src/a.js\n?? .sanchalak/runs/x.json\n?? src/new.js\n';
      return '';
    }
    if (args.includes('verify')) return JSON.stringify({ status: 'PASS', cmd: 'npm test', sandbox: 'bwrap' });
    return JSON.stringify({ winner: 'kilo-free', report: 'report.md' });
  };
  const fetch = async (url, options = {}) => {
    fetchCalls.push([url, options]);
    if (url.includes('/pulls?state=open')) return { ok: true, json: async () => [] };
    if (url.includes('/jobs?')) return { ok: true, json: async () => ({ jobs: [{ id: 7, name: 'Tests', conclusion: 'failure' }] }) };
    if (url.endsWith('/actions/jobs/7/logs')) return { ok: true, text: async () => 'error' };
    if (options.method === 'POST') return { ok: true, json: async () => ({ html_url: 'https://github.com/o/r/pull/8' }) };
    throw new Error(`unexpected fetch ${url}`);
  };
  assert.equal(await main({ GITHUB_EVENT_PATH: eventPath, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', GITHUB_WORKSPACE: dir, RUNNER_TEMP: dir, GITHUB_STEP_SUMMARY: summary }, { exec, fetch }), 0);
  const pushes = gitCalls.filter((args) => args[0] === 'push');
  assert.deepEqual(pushes, [['push', 'origin', 'HEAD:refs/heads/sanchalak/ci-fix-42']]);
  const pull = fetchCalls.find(([url, options]) => url.endsWith('/pulls') && options.method === 'POST');
  const body = JSON.parse(pull[1].body);
  assert.equal(body.head, 'sanchalak/ci-fix-42');
  assert.equal(body.base, 'feature');
  assert.match(body.body, /`src\/a\.js`[\s\S]*`src\/new\.js`/);
  assert.ok(!body.body.includes('.sanchalak'), 'run files are never part of the fix');
  assert.match(body.body, /off-by-one in paginate/);
  assert.match(body.body, /`npm test`: PASS \(sandbox: bwrap\)/);
  const add = gitCalls.find((a) => a[0] === 'add');
  assert.ok(add.includes(':(exclude).sanchalak'));
  assert.ok(gitCalls.find((a) => a.includes('commit')).includes('user.name=sanchalak'), 'a commit identity: runners have none');
});

test('main with failing verification pushes nothing and opens no PR', async () => {
  const dir = tmp(), eventPath = path.join(dir, 'event.json');
  fs.writeFileSync(eventPath, JSON.stringify(event()));
  const gitCalls = [], posted = [];
  const exec = (cmd, args) => {
    if (cmd === 'git') { gitCalls.push(args); return args[0] === 'status' ? ' M src/a.js\n' : ''; }
    if (args.includes('verify')) { const e = new Error('exit 1'); e.stdout = JSON.stringify({ status: 'FAIL', cmd: 'npm test' }); throw e; }
    return JSON.stringify({ winner: 'kilo-free' });
  };
  const fetch = async (url, options = {}) => {
    if (url.includes('/pulls?state=open')) return { ok: true, json: async () => [] };
    if (url.includes('/jobs?')) return { ok: true, json: async () => ({ jobs: [{ id: 7, name: 'Tests', conclusion: 'failure' }] }) };
    if (url.endsWith('/actions/jobs/7/logs')) return { ok: true, text: async () => 'error' };
    if (options.method === 'POST') posted.push(url);
    return { ok: true, json: async () => ({}) };
  };
  assert.equal(await main({ GITHUB_EVENT_PATH: eventPath, GITHUB_REPOSITORY: 'o/r', GITHUB_TOKEN: 't', GITHUB_WORKSPACE: dir, RUNNER_TEMP: dir }, { exec, fetch }), 1);
  assert.equal(gitCalls.some((args) => args[0] === 'push'), false);
  assert.deepEqual(posted, []);
});

test('ciConfig fills roles.fix when requested', () => {
  assert.deepEqual(ciConfig({ role: 'fix', providers: 'kilo-free', env: {} }).config.roles.fix, ['kilo-free']);
});

test('refuseReason: a fork, another repository, a scheduled run, a fix branch, an open fix PR, a success', () => {
  assert.match(refuseReason(event({ head_repository: { full_name: 'stranger/r' } }), 'o/r'), /forks are never fixed/);
  assert.match(refuseReason(event({ event: 'schedule' }), 'o/r'), /"schedule" are not fixed/);
  assert.match(refuseReason(event({ head_branch: 'sanchalak/ci-fix-9' }), 'o/r'), /not fixed again/);
  assert.match(refuseReason(event(), 'o/r', [{ number: 5 }]), /already open .*#5/);
  assert.match(refuseReason(event({ conclusion: 'success' }), 'o/r'), /did not fail/);
  assert.equal(refuseReason(event(), 'o/r'), null);
});
