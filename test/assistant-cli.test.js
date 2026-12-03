import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolateHome } from './helpers.js';

const home = isolateHome();
const CLI = fileURLToPath(new URL('../bin/sanchalak.js', import.meta.url));
let server, port;
const bodies = [];
server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => body += chunk);
  req.on('end', () => {
    bodies.push(JSON.parse(body));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: 'The run failed because setup is incomplete.\nRUN: sanchalak keys set X' } }] }));
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
port = server.address().port;
const planted = 'planted-secret-value';
fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({
  providers: { helper: { type: 'openai', enabled: true, baseUrl: `http://127.0.0.1:${port}/v1`, apiKeyEnv: 'OPENAI_API_KEY', model: 'test' } },
  roles: { ask: ['helper'] },
}));
fs.writeFileSync(path.join(home, 'secrets.env'), `OPENAI_API_KEY=${planted}\n`);
const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, SANCHALAK_HOME: home, NO_COLOR: '1' } });

test('help without a question keeps both help texts', () => {
  const normal = cli('help');
  const all = cli('help', 'all');
  assert.equal(normal.status, 0);
  assert.equal(all.status, 0);
  assert.match(normal.stdout, /All commands and options: sanchalak help all/);
  assert.match(all.stdout, /Experimental \(works, may change/);
});

test('help question redacts secrets from the request and never offers an unsafe RUN step', () => {
  const result = cli('help', 'why', 'did', 'my', 'last', 'run', 'fail');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(bodies.length, 1);
  assert.ok(!JSON.stringify(bodies[0]).includes(planted));
  assert.match(result.stdout, /The run failed because setup is incomplete\./);
  assert.match(result.stdout, /\(answered by helper; your keys were not sent\)/);
  assert.ok(!result.stdout.includes('sanchalak keys set X'));
});

test('help question --json returns answer, step and provider without offering to run', () => {
  const result = cli('help', 'what', '--json');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { answer: 'The run failed because setup is incomplete.', step: null, provider: 'helper' });
  assert.ok(!result.stdout.includes('To do it:'));
});

test.after(() => new Promise((resolve) => server.close(resolve)));
