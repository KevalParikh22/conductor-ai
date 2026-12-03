import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { which } from '../src/util.js';
import { tmpdir } from './helpers.js';

const { runVerify } = await import('../src/verify.js');
const { runRepro } = await import('../src/gates.js');
const hasBwrap = process.platform === 'linux' && !!which('bwrap');

test('verify reports none when sandbox is off and cannot read a planted HOME file with bwrap', { skip: !hasBwrap }, async () => {
  const home = tmpdir('sandbox-home-');
  fs.writeFileSync(path.join(home, 'planted'), 'secret');
  const dir = tmpdir('sandbox-repo-');
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'sandbox-check', scripts: { test: "node -e \"require('fs').readFileSync(process.env.HOME + '/planted')\"" } }));
  const previousHome = process.env.HOME;
  process.env.HOME = home;
  try {
    const off = await runVerify(dir, { verify: 'npm test', sandbox: 'off' });
    assert.equal(off.status, 'PASS');
    assert.equal(off.sandbox, 'none');
    const isolated = await runVerify(dir, { verify: 'npm test', sandbox: 'bwrap' });
    assert.equal(isolated.status, 'FAIL');
    assert.equal(isolated.sandbox, 'bwrap');
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
  }
});

test('repro with bwrap cannot reach the network', { skip: !hasBwrap }, async () => {
  const dir = tmpdir('sandbox-repro-');
  const r = await runRepro(dir, "node -e \"const s=require('net').connect(80,'1.1.1.1');s.setTimeout(1500,()=>process.exit(2));s.on('connect',()=>process.exit(0));s.on('error',()=>process.exit(1))\"", undefined, 5000, { sandbox: 'bwrap' });
  assert.equal(r.status, 'FAIL');
  assert.equal(r.sandbox, 'bwrap');
});

test('missing docker returns a failed verify and never runs the command', { skip: !!which('docker') }, async () => {
  const dir = tmpdir('sandbox-repo-');
  const r = await runVerify(dir, { verify: 'touch should-not-run', sandbox: 'docker' });
  assert.equal(r.status, 'FAIL');
  assert.equal(r.sandbox, 'none');
  assert.match(r.tail, /sandbox "docker" is not installed: the command was not run/);
  assert.equal(fs.existsSync(path.join(dir, 'should-not-run')), false);
});
