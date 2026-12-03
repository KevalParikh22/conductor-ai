import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const utilUrl = new URL('../src/util.js', import.meta.url).href;
const isolated = (env) => {
  const clean = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== undefined)); delete clean.NODE_TEST_CONTEXT;
  const output = path.join(temp(), 'result.json');
  const script = `import fs from 'node:fs'; const u = await import(${JSON.stringify(utilUrl)}); fs.writeFileSync(process.argv[1], JSON.stringify({ dir: u.GLOBAL_DIR, fallback: u.envOf('EXPERIMENTAL', { CONDUCTOR_AI_EXPERIMENTAL: 'accounts' }), winner: u.envOf('EXPERIMENTAL', { SANCHALAK_EXPERIMENTAL: 'new', CONDUCTOR_AI_EXPERIMENTAL: 'old' }) }));`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', script, output], { cwd: root, env: clean, encoding: 'utf8' });
  return { ...run, stdout: fs.existsSync(output) ? fs.readFileSync(output, 'utf8') : run.stdout };
};
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rename-global-'));

test('SANCHALAK_HOME wins over CONDUCTOR_HOME, which wins over the config default', () => {
  const home = temp();
  const base = { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config') };
  delete base.SANCHALAK_HOME;
  delete base.CONDUCTOR_HOME;
  const legacy = isolated({ ...base, CONDUCTOR_HOME: '/x' }), preferred = isolated({ ...base, CONDUCTOR_HOME: '/x', SANCHALAK_HOME: '/y' });
  assert.equal(legacy.status, 0, legacy.stderr);
  assert.equal(preferred.status, 0, preferred.stderr);
  assert.equal(JSON.parse(legacy.stdout).dir, '/x');
  assert.equal(JSON.parse(preferred.stdout).dir, '/y');
  assert.equal(JSON.parse(isolated(base).stdout).dir, path.join(home, '.config', 'sanchalak'));
});

test('envOf reads legacy values and gives SANCHALAK values precedence', () => {
  const result = JSON.parse(isolated(process.env).stdout);
  assert.equal(result.fallback, 'accounts');
  assert.equal(result.winner, 'new');
});

test('experimental accounts and update opt-out read the legacy environment names', async () => {
  const { accountsEnabled } = await import('../src/accounts.js');
  const { checkForUpdate } = await import('../src/update.js');
  assert.equal(accountsEnabled({ CONDUCTOR_AI_EXPERIMENTAL: 'accounts' }), true);
  assert.equal(accountsEnabled({ SANCHALAK_EXPERIMENTAL: 'other', CONDUCTOR_AI_EXPERIMENTAL: 'accounts' }), false);
  let calls = 0;
  assert.equal(await checkForUpdate({ env: { CONDUCTOR_AI_NO_UPDATE_CHECK: '1' }, isTTY: true, fetchLatest: async () => { calls++; return '9.9.9'; } }), null);
  assert.equal(calls, 0);
});

// The folder move runs only when the CLI starts (migrateGlobalDir), never on import: a test or a library user that
// loads src/util.js must not move a real ~/.config/conductor-ai (this happened once during the rename).
const OURS = JSON.stringify({ version: 1, providers: {} });
const move = async (configRoot, env = {}) => {
  const { migrateGlobalDir } = await import('../src/util.js');
  return migrateGlobalDir({ env, configRoot, target: path.join(configRoot, 'sanchalak') });
};

test('importing util.js never moves a settings folder', () => {
  const home = temp(), config = path.join(home, '.config'), old = path.join(config, 'conductor-ai');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'config.json'), OURS);
  const result = isolated({ ...process.env, HOME: home, XDG_CONFIG_HOME: config, SANCHALAK_HOME: undefined, CONDUCTOR_HOME: undefined });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(old, 'config.json')), true, 'still where it was');
  assert.equal(fs.existsSync(path.join(config, 'sanchalak')), false);
});

test('migrateGlobalDir moves ~/.config/conductor-ai once, else the older conductor folder', async () => {
  const a = path.join(temp(), '.config');
  fs.mkdirSync(path.join(a, 'conductor-ai'), { recursive: true }); fs.writeFileSync(path.join(a, 'conductor-ai', 'config.json'), OURS);
  assert.equal(await move(a), path.join(a, 'conductor-ai'));
  assert.equal(fs.readFileSync(path.join(a, 'sanchalak', 'config.json'), 'utf8'), OURS);
  assert.equal(fs.existsSync(path.join(a, 'conductor-ai')), false);
  assert.equal(await move(a), null, 'only once');
  const b = path.join(temp(), '.config');
  fs.mkdirSync(path.join(b, 'conductor'), { recursive: true }); fs.writeFileSync(path.join(b, 'conductor', 'secrets.env'), 'X=1\n');
  assert.equal(await move(b), path.join(b, 'conductor'));
  assert.equal(fs.readFileSync(path.join(b, 'sanchalak', 'secrets.env'), 'utf8'), 'X=1\n');
});

test('migrateGlobalDir leaves everything alone with an explicit home, an existing target, or a folder that is not ours', async () => {
  const c = path.join(temp(), '.config');
  fs.mkdirSync(path.join(c, 'conductor-ai'), { recursive: true }); fs.writeFileSync(path.join(c, 'conductor-ai', 'config.json'), OURS);
  assert.equal(await move(c, { CONDUCTOR_HOME: '/x' }), null);
  assert.equal(await move(c, { SANCHALAK_HOME: '/y' }), null);
  fs.mkdirSync(path.join(c, 'sanchalak'), { recursive: true }); fs.writeFileSync(path.join(c, 'sanchalak', 'config.json'), 'new');
  assert.equal(await move(c), null);
  assert.equal(fs.readFileSync(path.join(c, 'sanchalak', 'config.json'), 'utf8'), 'new');
  assert.equal(fs.existsSync(path.join(c, 'conductor-ai', 'config.json')), true);
  const d = path.join(temp(), '.config');
  fs.mkdirSync(path.join(d, 'conductor'), { recursive: true }); fs.writeFileSync(path.join(d, 'conductor', 'config.json'), '{"server":"other tool"}');
  assert.equal(await move(d), null, 'another tool\'s folder');
});

test('rewrites conductor-ai gitignore, HTML comment and skills markers', async () => {
  const { legacyMarkers } = await import('../src/util.js');
  const old = '# >>> conductor-ai: local files\nlocal\n# <<< conductor-ai\n<!-- conductor-ai: start -->\n# >>> conductor-ai skills\n# <<< conductor-ai skills\n';
  assert.equal(legacyMarkers(old), '# >>> sanchalak: local files\nlocal\n# <<< sanchalak\n<!-- sanchalak: start -->\n# >>> sanchalak skills\n# <<< sanchalak skills\n');
});

test('migrateGlobalDir repairs task worktrees so their repositories still find them', async () => {
  const { execFileSync } = await import('node:child_process');
  const { makeRepo } = await import('./helpers.js');
  const { dir, git } = makeRepo({ branch: null });
  git('commit', '-q', '--allow-empty', '-m', 'base');
  const config = path.join(temp(), '.config'), old = path.join(config, 'conductor-ai');
  fs.mkdirSync(path.join(old, 'worktrees', 'repo-1'), { recursive: true });
  fs.writeFileSync(path.join(old, 'config.json'), OURS);
  git('worktree', 'add', '-q', '-b', 'sanchalak/T1', path.join(old, 'worktrees', 'repo-1', 'T1'));
  await move(config);
  const moved = path.join(config, 'sanchalak', 'worktrees', 'repo-1', 'T1');
  assert.equal(execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: moved, encoding: 'utf8' }).trim(), 'sanchalak/T1');
  // git spells Windows paths its own way (C:/…, short names): check it finds every worktree instead of comparing paths
  assert.doesNotMatch(git('worktree', 'list', '--porcelain'), /^prunable/m, 'the repository still finds the worktree');
});
