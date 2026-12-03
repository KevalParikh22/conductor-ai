import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome, tmpdir } from './helpers.js';

isolateHome();
const { initProject } = await import('../src/init.js');
const { CONTROLLERS } = await import('../src/presets.js');
const { controllerErrors } = await import('../src/controllers.js');

function project() {
  const dir = tmpdir('controller-pack-');
  fs.mkdirSync(path.join(dir, '.sanchalak/rules'), { recursive: true });
  return dir;
}

function rule(dir, paths) {
  fs.writeFileSync(path.join(dir, '.sanchalak/rules/example.md'), `---\ndescription: Example\npaths: [${paths.map((p) => JSON.stringify(p)).join(', ')}]\n---\n\nFollow the example rule.\n`);
}

test('Kiro init writes path matched and always-on steering rules, MCP config, and AGENTS instructions', () => {
  const dir = project();
  rule(dir, ['src/**/*.js']);
  initProject(dir, { controller: 'kiro' });
  const one = fs.readFileSync(path.join(dir, '.kiro/steering/sanchalak-example.md'), 'utf8');
  assert.match(one, /inclusion: fileMatch/);
  assert.match(one, /fileMatchPattern: "src\/\*\*\/\*\.js"/);
  const mcp = JSON.parse(fs.readFileSync(path.join(dir, '.kiro/settings/mcp.json'), 'utf8'));
  assert.ok(mcp.mcpServers.sanchalak);
  assert.match(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), /controller instructions \(Kiro only\)/);

  rule(dir, ['src/**/*.js', 'test/**/*.js']);
  initProject(dir, { controller: 'kiro' });
  const many = fs.readFileSync(path.join(dir, '.kiro/steering/sanchalak-example.md'), 'utf8');
  assert.match(many, /inclusion: always/);
  assert.match(many, /Applies to: src\/\*\*\/\*\.js, test\/\*\*\/\*\.js/);
});

test('Copilot CLI and Goose controller packs write their expected files and Goose returns its setup note', () => {
  const copilot = project();
  initProject(copilot, { controller: 'copilot-cli' });
  assert.ok(fs.existsSync(path.join(copilot, '.mcp.json')));
  assert.ok(fs.existsSync(path.join(copilot, '.agents/skills/sanchalak-run/SKILL.md')));

  const goose = project();
  const result = initProject(goose, { controller: 'goose' });
  assert.ok(fs.existsSync(path.join(goose, 'AGENTS.md')));
  assert.ok(result.notes.some((note) => /Goose/.test(note)));
});

test('all three built-in controller definitions pass controller checks', () => {
  for (const name of ['copilot-cli', 'goose', 'kiro']) assert.deepEqual(controllerErrors(name, CONTROLLERS[name]), [], name);
});
