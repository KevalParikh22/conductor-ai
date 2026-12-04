import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir } from './helpers.js';

test('workflow CLI creates, lists, shows, protects built-ins, and rejects unknown runs', () => {
  const dir = tmpdir('sanchalak-workflow-cli-repo-');
  fs.mkdirSync(path.join(dir, '.sanchalak'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.sanchalak/config.json'), '{}');
  const home = tmpdir('sanchalak-workflow-cli-home-');
  const bin = path.resolve('bin/sanchalak.js');
  const run = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: dir, env: { ...process.env, SANCHALAK_HOME: home }, encoding: 'utf8' });

  let r = run('workflow', 'new', 'my-flow', '--steps', 'build,test', '--review');
  assert.equal(r.status, 0, r.stderr);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, '.sanchalak/workflows/my-flow.json'), 'utf8'));
  assert.deepEqual(saved.steps, [{ role: 'build', task: '{{task}}' }, { role: 'test', task: '{{task}}', review: true }]);

  r = run('workflow', 'list');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /my-flow/);
  assert.match(r.stdout, /build-test/);

  r = run('workflow', 'show', 'build-test');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /build/);
  assert.match(r.stdout, /test/);

  r = run('workflow', 'rm', 'build-test');
  assert.equal(r.status, 2, "refusing to remove a built-in is a usage error");
  assert.match(r.stderr, /built in/);

  r = run('workflow', 'run', 'missing', 'task');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no workflow/);
});
