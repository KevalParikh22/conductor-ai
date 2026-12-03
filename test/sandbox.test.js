import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sandboxKind, linkedTargets, sandboxArgv, runSandboxed } from '../src/sandbox.js';
import { tmpdir } from './helpers.js';
import { which } from '../src/util.js';

test('sandbox argv supports bwrap, docker and podman with workspace before read-only binds', () => {
  const cwd = tmpdir('sandbox-argv-');
  for (const kind of ['bwrap', 'docker', 'podman']) {
    const { file, args } = sandboxArgv(kind, { line: 'echo ok', cwd, ro: ['/opt/shared'], env: { TOKEN: 'secret' }, image: 'example:image' });
    assert.equal(file, kind);
    const workspace = kind === 'bwrap' ? args.indexOf(cwd) : args.indexOf(`${cwd}:/workspace:rw`);
    const readonly = args.findIndex((arg) => arg === '/opt/shared' || arg === '/opt/shared:/opt/shared:ro');
    assert.ok(workspace < readonly);
    assert.ok(!args.includes('secret'));
    if (kind !== 'bwrap') assert.ok(!args.join(' ').includes('secret'));
  }
  const { args: bw } = sandboxArgv('bwrap', { line: 'true', cwd, ro: ['/opt/shared'] });
  assert.ok(bw.indexOf('--bind') < bw.indexOf('/opt/shared'));
  const { args: dc } = sandboxArgv('docker', { line: 'true', cwd, ro: ['/opt/shared'] });
  assert.ok(dc.indexOf(`${cwd}:/workspace:rw`) < dc.indexOf('/opt/shared:/opt/shared:ro'));
});

test('auto selects bwrap first on Linux', () => {
  assert.deepEqual(sandboxKind({}, { which: (name) => name === 'bwrap' ? '/bwrap' : null }), { kind: 'bwrap' });
});

test('missing named sandbox reports an error without running a process', async () => {
  const cwd = tmpdir('sandbox-missing-');
  const marker = path.join(cwd, 'should-not-exist');
  const result = await runSandboxed(`touch ${marker}`, { cwd, settings: { sandbox: 'missing' } });
  assert.equal(result.code, null);
  assert.match(result.error, /sandbox not available/);
  assert.equal(fs.existsSync(marker), false);
});

test('linkedTargets returns external DEFAULT_LINKS symlink targets', () => {
  const cwd = tmpdir('sandbox-links-');
  const outside = tmpdir('sandbox-target-');
  fs.symlinkSync(outside, path.join(cwd, 'node_modules'));
  assert.deepEqual(linkedTargets(cwd), [fs.realpathSync(outside)]);
});

test('real bwrap isolates home, writes, node, and network', async (t) => {
  if (process.platform !== 'linux' || !which('bwrap')) return t.skip('bwrap unavailable');
  const cwd = tmpdir('sandbox-real-');
  const home = tmpdir('sandbox-home-');
  fs.writeFileSync(path.join(home, 'secret'), 'private');
  const env = { ...process.env, HOME: home };
  const run = (line) => runSandboxed(line, { cwd, env, settings: { sandbox: 'bwrap' } });
  const unreadable = await run('test ! -r "$HOME/secret"');
  assert.equal(unreadable.code, 0, unreadable.stderr);
  const outside = await run(`touch ${path.join(os.tmpdir(), 'sandbox-outside-test')}`);
  assert.notEqual(outside.code, 0);
  const inside = await run('touch inside && test -f inside');
  assert.equal(inside.code, 0, inside.stderr);
  const node = await run('node -e "process.exit(0)"');
  assert.equal(node.code, 0, node.stderr);
  const network = await run('node -e "const s=require(\'net\').connect(80,\'1.1.1.1\');s.setTimeout(1500,()=>process.exit(2));s.on(\'connect\',()=>process.exit(0));s.on(\'error\',()=>process.exit(1))"');
  assert.notEqual(network.code, 0);
});
