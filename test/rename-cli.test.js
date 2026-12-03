// B4: branches from before the rename, the worker's commit identity, and the old conductor-ai command.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolateHome, makeRepo } from './helpers.js';

isolateHome();
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { listWorktrees, removeWorktree, readWorktreeMeta, writeWorktreeMeta, commitWorktree, worktreesDir } = await import('../src/worktree.js');
const { failedStashCount } = await import('../src/git.js');
const { VERSION } = await import('../src/version.js');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rename-cli-'));

test('listWorktrees lists a worktree on branch conductor-ai/T1 and removeWorktree removes it', () => {
  const { dir, git } = makeRepo();
  const worktrees = worktreesDir(dir);
  fs.mkdirSync(worktrees, { recursive: true });
  git('worktree', 'add', '-q', '-b', 'conductor-ai/T1', path.join(worktrees, 'T1'), 'HEAD');
  git('worktree', 'add', '-q', '-b', 'conductor/T2', path.join(worktrees, 'T2'), 'HEAD');

  const items = listWorktrees(dir);
  assert.deepEqual(items.map((w) => [w.id, w.branch]).sort(), [['T1', 'conductor-ai/T1'], ['T2', 'conductor/T2']]);

  removeWorktree(dir, 'T1');
  assert.ok(!fs.existsSync(path.join(worktrees, 'T1')));
  assert.equal(git('branch', '--list', 'conductor-ai/T1').trim(), '');
  removeWorktree(dir, 'conductor/T2');
  assert.ok(!fs.existsSync(path.join(worktrees, 'T2')));
  assert.equal(git('branch', '--list', 'conductor/T2').trim(), '');
});

test('readWorktreeMeta accepts the new and the legacy branch prefixes', () => {
  const { dir } = makeRepo();
  writeWorktreeMeta(dir, 'T3', { role: 'build' });
  for (const id of ['T3', 'sanchalak/T3', 'conductor-ai/T3', 'conductor/T3']) {
    assert.equal(readWorktreeMeta(dir, id).role, 'build', id);
  }
});

test('a worker commit falls back to sanchalak@localhost when no git identity is configured', () => {
  const { dir, git } = makeRepo({ branch: null });
  git('config', '--unset', 'user.name');
  git('config', '--unset', 'user.email');
  git('config', 'user.useConfigOnly', 'true'); // macOS git otherwise guesses an identity from the hostname
  const saved = { ...process.env };
  process.env.GIT_CONFIG_GLOBAL = path.join(temp(), 'gitconfig');
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  try {
    fs.writeFileSync(path.join(dir, 'work.txt'), 'x');
    commitWorktree(dir, 'work');
  } finally {
    if (saved.GIT_CONFIG_GLOBAL === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = saved.GIT_CONFIG_GLOBAL;
    if (saved.GIT_CONFIG_NOSYSTEM === undefined) delete process.env.GIT_CONFIG_NOSYSTEM;
    else process.env.GIT_CONFIG_NOSYSTEM = saved.GIT_CONFIG_NOSYSTEM;
  }
  assert.equal(git('log', '-1', '--format=%an <%ae>').trim(), 'sanchalak <sanchalak@localhost>');
});

test('failedStashCount counts stashes made under the new and the old names', () => {
  const { dir, git } = makeRepo({ branch: null });
  for (const name of ['sanchalak', 'conductor-ai', 'conductor', 'other']) {
    const file = path.join(dir, `${name}.txt`);
    fs.writeFileSync(file, name);
    git('stash', 'push', '-u', '-q', '-m', `${name}: failed attempt by agent T1`);
  }
  assert.equal(failedStashCount(dir), 3);
});

const envFor = (home) => Object.fromEntries(Object.entries({ ...process.env, SANCHALAK_HOME: home, CONDUCTOR_HOME: undefined, NODE_TEST_CONTEXT: undefined }).filter(([, v]) => v !== undefined));
const shim = (args, home, input) => spawnSync(process.execPath, [path.join(root, 'bin/conductor-ai.js'), ...args], { cwd: root, env: envFor(home), encoding: 'utf8', input, timeout: 30_000 });

test('node bin/conductor-ai.js --version prints the version and the rename notice', () => {
  const home = temp();
  fs.writeFileSync(path.join(home, 'state.json'), JSON.stringify({ cooldowns: { p: { until: 1 } } }));
  const r = shim(['--version'], home);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), VERSION);
  assert.match(r.stderr, /conductor-ai is now sanchalak/);
  const state = JSON.parse(fs.readFileSync(path.join(home, 'state.json'), 'utf8'));
  assert.ok(state.conductorAiNotice, 'the date is stored in GLOBAL_DIR/state.json');
  assert.deepEqual(state.cooldowns, { p: { until: 1 } }, 'other state is kept');
  assert.doesNotMatch(shim(['--version'], home).stderr, /conductor-ai is now sanchalak/, 'once a day');
});

test('the notice is not printed for mcp or --json', () => {
  const mcp = shim(['mcp'], temp(), '');
  assert.equal(mcp.status, 0, mcp.stderr);
  assert.doesNotMatch(mcp.stderr, /conductor-ai is now sanchalak/);
  const json = shim(['--json', '--version'], temp());
  assert.equal(json.status, 0, json.stderr);
  assert.equal(json.stdout.trim(), VERSION);
  assert.doesNotMatch(json.stderr, /conductor-ai is now sanchalak/);
});

test('package.json bin has both sanchalak and conductor-ai', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.bin.sanchalak, 'bin/sanchalak.js');
  assert.equal(pkg.bin['conductor-ai'], 'bin/conductor-ai.js');
});
