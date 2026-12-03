import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolateHome, makeRepo, PLAN } from './helpers.js';

isolateHome();
const { loadConfig } = await import('../src/config.js');
const { dispatch } = await import('../src/core.js');
const { summarize } = await import('../src/evals.js');

test('eval promptChars averages recorded first-attempt sizes', () => {
  assert.equal(summarize([{ id: 'a', promptChars: 100 }, { id: 'b', promptChars: 200 }, { id: 'c' }]).promptChars, 150);
});

test('dispatch records prompt sections and preserves the fixed prompt', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (_url, options) => {
    captured = JSON.parse(options.body);
    return { status: 200, ok: true, headers: new Headers(), text: async () => JSON.stringify({ choices: [{ message: { content: '## RESULT: BLOCKED\n' } }] }) };
  };
  try {
    const { dir } = makeRepo({ files: { 'docs/plan/p.md': PLAN, 'src/add.js': 'export const add = (a, b) => a + b;\n' } });
    const cfg = loadConfig(dir);
    cfg.providers = { ...cfg.providers, 'prompt-test': { type: 'openai', enabled: true, baseUrl: 'http://fake/v1', apiKeyEnv: '', model: 'mock' } };
    cfg.settings = { ...cfg.settings, autoVerify: false, chatRepair: false, contextPack: false };
    const summary = await dispatch(cfg, { role: 'build', planPath: 'docs/plan/p.md', taskId: 'T1', chain: ['prompt-test'], noVerify: true });
    assert.ok(summary.prompt);
    assert.equal(Object.values(summary.prompt.sections).reduce((a, b) => a + b, 0), summary.prompt.chars);
    assert.match(captured.messages[0].content, /you have NO tools/i);
    assert.match(captured.messages[1].content, /# TASK \(role: build\)[\s\S]*add function/);
  } finally { globalThis.fetch = originalFetch; }
});
