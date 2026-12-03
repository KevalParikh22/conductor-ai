import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome, makeRepo } from './helpers.js';

isolateHome();
const { loadConfig } = await import('../src/config.js');
const { dispatch } = await import('../src/core.js');

async function run(handover) {
  const originalFetch = globalThis.fetch;
  const { dir, git } = makeRepo({ files: { 'src/complete.js': 'export const complete = false;\n' } });
  const prompts = [];
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    const prompt = JSON.parse(options.body).messages[1].content;
    prompts.push(prompt);
    calls++;
    if (calls === 1) {
      fs.writeFileSync(path.join(dir, 'src/partial.js'), 'export const partial = true;\n');
      return { status: 429, ok: false, headers: new Headers(), text: async () => 'rate limited' };
    }
    return { status: 200, ok: true, headers: new Headers(), text: async () => JSON.stringify({ choices: [{ message: { content: '<<<FILE src/complete.js\nexport const complete = true;\nFILE>>>\n## RESULT: DONE' } }] }) };
  };
  try {
    const cfg = loadConfig(dir);
    cfg.providers = {
      ...cfg.providers,
      first: { type: 'openai', enabled: true, baseUrl: 'http://fake/v1', apiKeyEnv: '', model: 'mock' },
      second: { type: 'openai', enabled: true, baseUrl: 'http://fake/v1', apiKeyEnv: '', model: 'mock' },
    };
    cfg.settings = { ...cfg.settings, autoVerify: false, chatRepair: false, contextPack: false, handover };
    const summary = await dispatch(cfg, { role: 'build', task: 'Finish the implementation.', chain: ['first', 'second'], noVerify: true });
    return { dir, git, summary, prompts };
  } finally { globalThis.fetch = originalFetch; }
}

test('a good partial edit is handed to the next chat provider', async () => {
  const { dir, git, summary, prompts } = await run(true);
  assert.match(prompts[1], /## Continue from a previous worker/);
  assert.match(prompts[1], /src\/partial\.js/);
  assert.equal(summary.handovers.length, 1);
  assert.deepEqual(summary.handovers[0].files, ['src/partial.js']);
  assert.ok(fs.existsSync(path.join(dir, 'src/partial.js')));
  assert.doesNotMatch(git('stash', 'list'), /sanchalak: failed attempt/);
});

test('handover can be disabled, stashing the partial edit and omitting the note', async () => {
  const { git, summary, prompts } = await run(false);
  assert.doesNotMatch(prompts[1], /## Continue from a previous worker/);
  assert.equal(summary.handovers, undefined);
  assert.match(git('stash', 'list'), /sanchalak: failed attempt/);
  assert.equal(summary.attempts[0].stashed, true);
});
