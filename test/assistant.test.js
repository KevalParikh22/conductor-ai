import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isolateHome } from './helpers.js';

isolateHome();
const { redactConfig, redactText, guideSections, buildContext, pickRoute, parseStep, askAssistant } = await import('../src/assistant.js');
const { CATALOG } = await import('../src/catalog.js');

test('redacts sensitive config fields and key shaped free text while retaining provider and model names', () => {
  const cfg = { providers: { local: { apiKey: 'cfg-secret-value', model: 'model-a', type: 'openai', headers: { Authorization: 'header-secret' }, env: { OPENAI_API_KEY: 'env-secret' } } } };
  const safe = JSON.stringify(redactConfig(cfg));
  assert.doesNotMatch(safe, /cfg-secret-value|header-secret|env-secret/);
  assert.match(safe, /local/);
  assert.match(safe, /model-a/);
  assert.doesNotMatch(redactText('token sk-abc123xyz ghp_abcd123 xoxb-secret ' + 'a'.repeat(32)), /sk-abc123xyz|ghp_abcd123|xoxb-secret|a{32}/);
  assert.equal(redactConfig({ apiKeyEnv: 'OPENAI_API_KEY', keyUrl: 'https://keys.example' }).apiKeyEnv, 'OPENAI_API_KEY');
});

test('built prompt redacts config and process environment key values', () => {
  process.env.OPENAI_API_KEY = 'env-planted-value';
  const planted = { providers: { p: { type: 'openai', catalog: 'p', model: 'm', apiKey: 'cfg-planted-value', apiKeyEnv: 'OPENAI_API_KEY' } } };
  const { prompt, system } = buildContext({ question: 'What is set?', cfg: planted, root: '/work', guideText: '## Keys\nUse sk-freeTextPlanted123 for examples.' });
  assert.doesNotMatch(`${prompt}\n${system}`, /cfg-planted-value|env-planted-value|sk-freeTextPlanted123/);
  delete process.env.OPENAI_API_KEY;
});

test('buildContext caps the prompt and trims guide sections first', () => {
  const { prompt } = buildContext({ question: 'guide', cfg: { providers: {} }, root: '/work', guideText: `## guide\n${'guide '.repeat(5_000)}` });
  assert.equal(prompt.length, 24_000);
  assert.match(prompt, /Status:/);
  assert.match(prompt, /Relevant guide sections:/);
});

test('guideSections selects at most three sections by shared lowercase words of three or more letters', () => {
  const text = '## One\nmodel setup\n## Two\nmodel setup model\n## Three\nmodel setup\n## Four\nmodel setup';
  assert.equal(guideSections('model setup', text).split(/^## /m).length - 1, 3);
  assert.match(guideSections('model setup', text), /^## Two/m);
});

test('pickRoute prefers a provider that does not train and never picks a CLI', () => {
  CATALOG.private = { trains: false };
  const cli = { name: 'cli', p: { type: 'cli', catalog: 'private' } };
  const first = { name: 'first', p: { type: 'openai', catalog: 'first' } };
  const privateRoute = { name: 'private', p: { type: 'openai', catalog: 'private' } };
  assert.equal(pickRoute({ providers: {} }, [cli, first, privateRoute]), privateRoute);
  assert.equal(pickRoute({}, [cli, first]), first);
  delete CATALOG.private;
});

test('parseStep accepts safe doctor and refuses key changes and shell syntax', () => {
  assert.deepEqual(parseStep('Check this first.\nRUN: sanchalak doctor --live'), { answer: 'Check this first.', step: ['doctor', '--live'] });
  assert.deepEqual(parseStep('RUN: sanchalak quota --wide').step, ['quota', '--wide']);
  for (const reply of ['RUN: sanchalak keys set X', 'RUN: sanchalak doctor; rm -rf /', 'RUN: rm -rf /', 'RUN: sanchalak status\nRUN: sanchalak doctor', 'RUN: sanchalak doctor $(id)']) {
    const parsed = parseStep(reply);
    assert.equal(parsed.step, null);
    assert.ok(parsed.refused);
  }
});

test('askAssistant returns provider answer and parsed step from injected runner', async () => {
  const cfg = { providers: {} };
  const provider = { name: 'private', p: { type: 'openai', catalog: 'private' } };
  let runDir;
  const result = await askAssistant({ question: 'help', cfg, root: process.cwd(), chain: [provider], run: async (_name, _p, opts) => { runDir = opts.runDir; return { ok: true, text: 'Try this.\nRUN: sanchalak doctor --live' }; } });
  assert.equal(result.answer, 'Try this.');
  assert.deepEqual(result.step, ['doctor', '--live']);
  assert.equal(result.provider, 'private');
  assert.equal(fs.existsSync(runDir), false);
});

test('a failing route passes the question on, and its error text is never the answer', async () => {
  const cfg = { providers: {} };
  const chain = [{ name: 'broken', p: { type: 'openai' } }, { name: 'good', p: { type: 'openai' } }];
  const result = await askAssistant({ question: 'help', cfg, root: process.cwd(), chain, run: async (name) => (name === 'broken' ? { ok: false, reason: 'auth (401)', text: 'No cookie auth credentials found' } : { ok: true, text: 'Run doctor.' }) });
  assert.equal(result.answer, 'Run doctor.');
  assert.equal(result.provider, 'good');
  assert.deepEqual(result.errors, ['broken: auth (401)']);
  const none = await askAssistant({ question: 'help', cfg, root: process.cwd(), chain: chain.slice(0, 1), run: async () => ({ ok: false, reason: 'auth (401)', text: 'No cookie auth credentials found' }) });
  assert.equal(none.provider, null);
  assert.equal(none.answer, '');
});
