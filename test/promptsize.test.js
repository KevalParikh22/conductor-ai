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

test('the optimizer drops repeated and ignored text; off sends the old prompt', async () => {
  const originalFetch = globalThis.fetch;
  const AGENTS = '# AGENTS.md\n\n## 1. Project facts\n- Prices are integer cents.\n\n<!-- sanchalak:rules:start -->\n## 3. How to work\n- generic team rules\n<!-- sanchalak:rules:end -->\n<!-- sanchalak:start -->\n## Sanchalak: controller instructions\n- controller only\n<!-- sanchalak:end -->\n';
  const send = async (optimizer) => {
    let captured;
    globalThis.fetch = async (_url, options) => {
      captured = JSON.parse(options.body);
      return { status: 200, ok: true, headers: new Headers(), text: async () => JSON.stringify({ choices: [{ message: { content: '## RESULT: BLOCKED\n' } }] }) };
    };
    const { dir } = makeRepo({ files: { 'docs/plan/p.md': PLAN, 'AGENTS.md': AGENTS, 'src/add.js': 'export const add = (a, b) => a + b;\n' } });
    const cfg = loadConfig(dir);
    cfg.providers = { ...cfg.providers, 'prompt-test': { type: 'openai', enabled: true, baseUrl: 'http://fake/v1', apiKeyEnv: '', model: 'mock' } };
    cfg.settings = { ...cfg.settings, autoVerify: false, chatRepair: false, contextPack: false, promptOptimizer: optimizer };
    const summary = await dispatch(cfg, { role: 'build', planPath: 'docs/plan/p.md', taskId: 'T1', chain: ['prompt-test'], noVerify: true, worktree: true });
    return { user: captured.messages[1].content, summary };
  };
  try {
    const on = await send(true), off = await send(false);
    const count = (s, t) => s.split(t).length - 1;
    assert.equal(count(on.user, 'add() lives in src/add.js'), 1, 'design notes once');
    assert.equal(count(off.user, 'add() lives in src/add.js'), 2, 'today: twice');
    assert.ok(!on.user.includes('controller only') && !on.user.includes('generic team rules'));
    assert.ok(off.user.includes('controller only') && off.user.includes('generic team rules'));
    for (const must of ['Prices are integer cents.', 'export const add = (a, b) => a + b;', 'add(2, 3) returns 5', '# TASK (role: build)']) assert.ok(on.user.includes(must), must);
    assert.ok(on.summary.prompt.chars < off.summary.prompt.chars);
    for (const s of [on, off]) assert.equal(Object.values(s.summary.prompt.sections).reduce((a, b) => a + b, 0), s.summary.prompt.chars);
  } finally { globalThis.fetch = originalFetch; }
});
