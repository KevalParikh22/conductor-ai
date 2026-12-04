import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome, makeRepo, fakeBins, tmpdir } from './helpers.js';

isolateHome();
fakeBins({
  'agent-cont': `let p='';process.stdin.on('data',d=>p+=d).on('end',()=>{fs.writeFileSync(process.env.AGENT_PROMPT_LOG,p);fs.writeFileSync('src/complete.js','export const complete = true;\\n');fs.writeFileSync(args[args.indexOf('-o')+1],'## RESULT: DONE\\n## Files changed\\n- src/complete.js\\n## Checks run\\n- none\\n## Notes\\n- done\\n');});`,
});
const { loadConfig } = await import('../src/config.js');
const { dispatch, clearCooldowns } = await import('../src/core.js');
const { formatSummary } = await import('../src/summary.js');
const { worktreesDir } = await import('../src/worktree.js');

async function run(handover, { partialCode = 'export const partial = true;\n', status = 429, bodyText = 'rate limited' } = {}) {
  clearCooldowns();
  const originalFetch = globalThis.fetch;
  const { dir, git } = makeRepo({ files: { 'src/complete.js': 'export const complete = false;\n' } });
  const prompts = [];
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    const prompt = JSON.parse(options.body).messages[1].content;
    prompts.push(prompt);
    calls++;
    if (calls === 1) {
      fs.writeFileSync(path.join(dir, 'src/partial.js'), partialCode);
      return { status, ok: false, headers: new Headers(), text: async () => bodyText };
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
  assert.match(prompts[1], /Finish the implementation\.[\s\S]*## Continue from a previous worker/);
  assert.match(prompts[1], /src\/partial\.js/);
  assert.equal(summary.attempts[0].handedOver, true);
  assert.equal(summary.handovers.length, 1);
  assert.deepEqual(summary.handovers[0].files, ['src/partial.js']);
  assert.match(formatSummary(summary), /^handed over: first stopped part-way \(.*\); the next attempt continued from its 1 changed file\(s\): src\/partial\.js$/m);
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

test('broken partial edit is not handed over: stashed with a warning and omitted from next prompt', async () => {
  const { dir, git, summary, prompts } = await run(true, { partialCode: 'export const broken = (;\n' });
  assert.doesNotMatch(prompts[1], /## Continue from a previous worker/);
  assert.equal(summary.handovers, undefined);
  assert.equal(summary.attempts[0].handedOver, undefined);
  assert.equal(summary.attempts[0].stashed, true);
  assert.match(git('stash', 'list'), /sanchalak: failed attempt/);
  assert.ok(summary.warnings.some((w) => w === 'not handed over: src/partial.js has a syntax error'));
  assert.ok(!fs.existsSync(path.join(dir, 'src/partial.js')));
});

test('non-part-way failure stashes without a not-handed-over warning', async () => {
  const { git, summary, prompts } = await run(true, { status: 401, bodyText: 'unauthorized' });
  assert.doesNotMatch(prompts[1], /## Continue from a previous worker/);
  assert.equal(summary.handovers, undefined);
  assert.equal(summary.attempts[0].stashed, true);
  assert.match(git('stash', 'list'), /sanchalak: failed attempt/);
  assert.ok(!summary.warnings.some((w) => w.startsWith('not handed over:')));
});

test('agent continuation in a worktree receives the handover note after the task body', async () => {
  clearCooldowns();
  const originalFetch = globalThis.fetch;
  const { dir } = makeRepo({ files: { 'src/complete.js': 'export const complete = false;\n' } });
  const promptLog = path.join(tmpdir('handover-agent-'), 'prompt.txt');
  process.env.AGENT_PROMPT_LOG = promptLog;
  const wtDir = path.join(worktreesDir(dir), 'wt-handover');
  globalThis.fetch = async () => {
    fs.writeFileSync(path.join(wtDir, 'src/partial.js'), 'export const partial = true;\n');
    return { status: 429, ok: false, headers: new Headers(), text: async () => 'rate limited' };
  };
  try {
    const cfg = loadConfig(dir);
    cfg.providers = {
      ...cfg.providers,
      first: { type: 'openai', enabled: true, baseUrl: 'http://fake/v1', apiKeyEnv: '', model: 'mock' },
      'agent-cont': { type: 'cli', preset: 'codex', enabled: true, bin: 'agent-cont' },
    };
    cfg.settings = { ...cfg.settings, autoVerify: false, chatRepair: false, contextPack: false };
    const summary = await dispatch(cfg, { role: 'build', task: 'Finish the implementation.', chain: ['first', 'agent-cont'], worktree: true, worktreeId: 'wt-handover', noVerify: true });
    assert.equal(summary.winner, 'agent-cont');
    assert.equal(summary.handovers.length, 1);
    const agentPrompt = fs.readFileSync(promptLog, 'utf8');
    assert.match(agentPrompt, /Finish the implementation\.[\s\S]*## Continue from a previous worker[\s\S]*src\/partial\.js/);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.AGENT_PROMPT_LOG;
  }
});
