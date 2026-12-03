import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolateHome } from './helpers.js';

const home = isolateHome();
const CLI = fileURLToPath(new URL('../bin/sanchalak.js', import.meta.url));
const bodies = [];
let nextReply = 'The run failed because setup is incomplete.\nRUN: sanchalak keys set X';
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => body += chunk);
  req.on('end', () => {
    bodies.push(JSON.parse(body));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: nextReply } }] }));
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const cfgPlanted = 'cfg-planted-secret-value';
const envPlanted = 'planted-secret-value';
fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({
  providers: { helper: { type: 'openai', enabled: true, baseUrl: `http://127.0.0.1:${port}/v1`, apiKeyEnv: 'OPENAI_API_KEY', apiKey: cfgPlanted, model: 'test' } },
  roles: { ask: ['helper'] },
}));
fs.writeFileSync(path.join(home, 'secrets.env'), `OPENAI_API_KEY=${envPlanted}\n`);
const cli = (...args) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [CLI, ...args], {
    env: { ...process.env, SANCHALAK_HOME: home, NO_COLOR: '1' },
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  child.on('error', reject);
  child.on('close', (status) => resolve({ status, stdout, stderr }));
});

test('help without a question keeps both help texts', async () => {
  const normal = await cli('help');
  const all = await cli('help', 'all');
  assert.equal(normal.status, 0);
  assert.equal(all.status, 0);
  assert.equal(bodies.length, 0);
  assert.match(normal.stdout, /All commands and options: sanchalak help all/);
  assert.match(normal.stdout, /sanchalak help <question>/);
  assert.match(all.stdout, /Experimental \(works, may change/);
  assert.match(all.stdout, /sanchalak help <question>/);
});

test('help question redacts secrets from the request and never offers an unsafe RUN step', async () => {
  bodies.length = 0;
  nextReply = 'The run failed because setup is incomplete.\nRUN: sanchalak keys set X';
  const result = await cli('help', 'why', 'did', 'my', 'last', 'run', 'fail');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(bodies.length, 1);
  const sent = JSON.stringify(bodies[0]);
  assert.ok(!sent.includes(cfgPlanted));
  assert.ok(!sent.includes(envPlanted));
  assert.match(result.stdout, /The run failed because setup is incomplete\./);
  assert.match(result.stdout, /\(answered by helper; your keys were not sent\)/);
  assert.ok(!result.stdout.includes('sanchalak keys set X'));
  assert.ok(!result.stdout.includes('To do it:'));
});

test('help question prints To do it for a safe RUN step when not on a terminal', async () => {
  bodies.length = 0;
  nextReply = 'Check your setup.\nRUN: sanchalak doctor --live';
  const result = await cli('help', 'why', 'is', 'setup', 'failing');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Check your setup\./);
  assert.match(result.stdout, /\(answered by helper; your keys were not sent\)/);
  assert.match(result.stdout, /To do it: sanchalak doctor --live/);
});

test('help question --json returns answer, step and provider without offering to run', async () => {
  bodies.length = 0;
  nextReply = 'The run failed because setup is incomplete.\nRUN: sanchalak keys set X';
  const unsafe = await cli('help', 'what', '--json');
  assert.equal(unsafe.status, 0, unsafe.stderr);
  assert.deepEqual(JSON.parse(unsafe.stdout), { answer: 'The run failed because setup is incomplete.', step: null, provider: 'helper' });
  assert.ok(!unsafe.stdout.includes('To do it:'));

  nextReply = 'Check your setup.\nRUN: sanchalak doctor --live';
  const safe = await cli('help', 'what', '--json');
  assert.equal(safe.status, 0, safe.stderr);
  assert.deepEqual(JSON.parse(safe.stdout), { answer: 'Check your setup.', step: ['doctor', '--live'], provider: 'helper' });
  assert.ok(!safe.stdout.includes('To do it:'));
});

test.after(() => new Promise((resolve) => server.close(resolve)));
