import { test } from 'node:test';
import assert from 'node:assert/strict';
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
  assert.doesNotMatch(redactText('token sk-abc123xyz'), /sk-abc123xyz/);
});

test('built prompt redacts config and process environment key values', () => {
  process.env.OPENAI_API_KEY = 'env-planted-value';
  const planted = { providers: { p: { type: 'openai', catalog: 'p', model: 'm', apiKey: 'cfg-planted-value', apiKeyEnv: 'OPENAI_API_KEY' } } };
  const { prompt, system } = buildContext({ question: 'What is set?', cfg: planted, root: '/work', guideText: '## Keys\nUse sk-freeTextPlanted123 for examples.' });
  assert.doesNotMatch(`${prompt}\n${system}`, /cfg-planted-value|env-planted-value|sk-freeTextPlanted123/);
  delete process.env.OPENAI_API_KEY;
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
  assert.deepEqual(parseStep('Check this first.\nRUN: sanchalak doctor --live'), { answer: 'Check this first.', step: ['sanchalak', 'doctor', '--live'] });
  for (const reply of ['RUN: sanchalak keys set X', 'RUN: sanchalak doctor; rm -rf /', 'RUN: rm -rf /']) {
    const parsed = parseStep(reply);
    assert.equal(parsed.step, null);
    assert.ok(parsed.refused);
  }
});

test('askAssistant returns provider answer and parsed step from injected runner', async () => {
  const cfg = { providers: {} };
  const provider = { name: 'private', p: { type: 'openai', catalog: 'private' } };
  const result = await askAssistant({ question: 'help', cfg, root: process.cwd(), chain: [provider], run: async () => ({ ok: true, text: 'Try this.\nRUN: sanchalak doctor --live' }) });
  assert.equal(result.answer, 'Try this.');
  assert.deepEqual(result.step, ['sanchalak', 'doctor', '--live']);
  assert.equal(result.provider, 'private');
});
