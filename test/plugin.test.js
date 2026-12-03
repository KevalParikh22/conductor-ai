// The Claude Code / Antigravity plugin in this repo stays in sync with the command templates and the package.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome } from './helpers.js';
import { fileURLToPath } from 'node:url';

isolateHome();
const { commandSkills } = await import('../src/init.js');
const root = fileURLToPath(new URL('..', import.meta.url));
const json = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));

test('plugin skills match the command templates (run: node scripts/gen-plugin.mjs)', () => {
  const want = commandSkills({ plugin: true });
  assert.deepEqual(fs.readdirSync(path.join(root, 'skills')).sort(), want.map((s) => s.name));
  for (const s of want) assert.equal(fs.readFileSync(path.join(root, 'skills', s.name, 'SKILL.md'), 'utf8'), s.content, s.name);
  for (const s of want) {
    const head = s.content.split('---')[1];
    for (const line of head.split('\n').filter(Boolean)) {
      const v = line.replace(/^[\w-]+: /, '');
      assert.ok(/^(true|false|[\w-]+)$/.test(v) || (() => { try { return typeof JSON.parse(v) === 'string'; } catch { return false; } })(), `${s.name}: "${line}" must be valid YAML (quoted when it has brackets)`);
    }
  }
});

test('manifests: names, version from package.json, both MCP files run sanchalak mcp, files are packaged', () => {
  const pkg = json('package.json');
  for (const f of ['.claude-plugin/plugin.json', '.antigravity-plugin/plugin.json']) {
    const m = json(f);
    assert.equal(m.name, 'sanchalak', f);
    assert.equal(m.version, pkg.version, `${f} version (run: node scripts/gen-plugin.mjs)`);
  }
  assert.ok(fs.existsSync(path.join(root, json('.claude-plugin/plugin.json').icon)));
  assert.ok(fs.existsSync(path.join(root, json('.antigravity-plugin/plugin.json').logo)));
  const mk = json('.claude-plugin/marketplace.json');
  assert.deepEqual(mk.plugins.map((p) => [p.name, p.source]), [['sanchalak', './']]);
  for (const f of ['.mcp.json', 'mcp_config.json']) assert.deepEqual(json(f).mcpServers['sanchalak'], { command: 'sanchalak', args: ['mcp'] }, f);
  const claudeHook = json('hooks/hooks.json').hooks.SessionStart[0].hooks[0].command;
  assert.equal(json('hooks.json')['conductor-check'].SessionStart[0].command, claudeHook, 'Claude and Antigravity hooks run the same check');
  for (const f of ['skills', 'hooks', 'hooks.json', '.claude-plugin', '.antigravity-plugin', '.mcp.json', 'mcp_config.json', 'assets']) assert.ok(pkg.files.includes(f), `package.json files includes ${f}`);
});

test('Codex manifest matches Claude plugin identity', () => {
  const codex = json('plugin.json');
  const claude = json('.claude-plugin/plugin.json');
  assert.deepEqual(
    [codex.name, codex.version, codex.description],
    [claude.name, claude.version, claude.description],
  );
});

test('every skill has name and description front matter', () => {
  for (const dir of fs.readdirSync(path.join(root, 'skills'))) {
    const content = fs.readFileSync(path.join(root, 'skills', dir, 'SKILL.md'), 'utf8');
    const match = content.match(/^---\n([\s\S]*?)\n---/);
    assert.ok(match, `${dir}: missing front matter`);
    assert.match(match[1], /^name: .+$/m, `${dir}: missing name`);
    assert.match(match[1], /^description: .+$/m, `${dir}: missing description`);
  }
});

test('the Codex marketplace offers this repository as the sanchalak plugin', () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const m = JSON.parse(fs.readFileSync(path.join(root, '.agents/plugins/marketplace.json'), 'utf8'));
  const entry = m.plugins.find((p) => p.name === 'sanchalak');
  assert.deepEqual(entry.source, { source: 'local', path: './' });
  assert.equal(entry.policy.installation, 'AVAILABLE');
  assert.ok(entry.category);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  assert.equal(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
});
