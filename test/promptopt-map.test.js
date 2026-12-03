import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolateHome, makeRepo } from './helpers.js';

isolateHome();
const { loadConfig } = await import('../src/config.js');
const { dispatch } = await import('../src/core.js');

const plan = (filesLine = '') => `# Plan: map test\n\n## Tasks\n\n### T1: inspect folders\n- **role:** build\n${filesLine ? `- **files:** ${filesLine}\n` : ''}- **steps:** inspect\n- **acceptance:**\n  - [ ] map is appropriate\n`;

test('optimizer scopes a listed task map to its folders and leaves it full when off', async () => {
  const originalFetch = globalThis.fetch;
  const send = async (optimizer, filesLine) => {
    let captured;
    globalThis.fetch = async (_url, options) => {
      captured = JSON.parse(options.body);
      return { status: 200, ok: true, headers: new Headers(), text: async () => JSON.stringify({ choices: [{ message: { content: '## RESULT: BLOCKED\n' } }] }) };
    };
    const { dir } = makeRepo({ files: {
      'docs/plan/p.md': plan(filesLine),
      'src/a.js': 'export const a = 1;\n',
      'src/keep.js': 'export const keep = 1;\n',
      'lib/keep.js': 'export const libKeep = 1;\n',
      'docs/keep.js': 'export const docsKeep = 1;\n',
    } });
    const cfg = loadConfig(dir);
    cfg.providers = { ...cfg.providers, 'prompt-map-test': { type: 'openai', enabled: true, baseUrl: 'http://fake/v1', apiKeyEnv: '', model: 'mock' } };
    cfg.settings = { ...cfg.settings, autoVerify: false, chatRepair: false, contextPack: false, promptOptimizer: optimizer };
    await dispatch(cfg, { role: 'build', planPath: 'docs/plan/p.md', taskId: 'T1', chain: ['prompt-map-test'], noVerify: true, allowWeakPlan: true });
    return captured.messages[1].content;
  };
  try {
    const on = await send(true, '`src/a.js`');
    const off = await send(false, '`src/a.js`');
    const noFiles = await send(true, '');
    const map = (prompt) => prompt.split('# Project map (files, and the names each code file defines)\n')[1]?.split(/\n(?:# Relevant files|---)/)[0] || '';
    assert.match(map(on), /src\/keep\.js/);
    assert.doesNotMatch(map(on), /src\/a\.js|lib\/keep\.js|docs\/keep\.js/);
    assert.match(map(off), /src\/a\.js/);
    assert.match(map(off), /src\/keep\.js/);
    assert.match(map(off), /lib\/keep\.js/);
    assert.match(map(off), /docs\/keep\.js/);
    assert.match(map(noFiles), /src\/a\.js/);
    assert.match(map(noFiles), /src\/keep\.js/);
    assert.match(map(noFiles), /lib\/keep\.js/);
    assert.match(map(noFiles), /docs\/keep\.js/);
  } finally { globalThis.fetch = originalFetch; }
});
