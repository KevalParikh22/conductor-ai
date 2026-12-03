import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { isolateHome, tmpdir } from './helpers.js';

const home = isolateHome();
const { taskLang } = await import('../src/selector.js');
const { loadConfig } = await import('../src/config.js');
const { dispatch } = await import('../src/core.js');

test('taskLang picks the most common language and keeps the first language on ties', () => {
  assert.equal(taskLang(['a.py', 'b.ts', 'c.py', 'd.ts']), 'python');
  assert.equal(taskLang(['a.ts', 'b.py']), 'typescript');
  assert.equal(taskLang(['README.md', 'a.rs', 'b.go']), 'rust');
});

test('taskLang recognizes TSX and returns null with no recognized files', () => {
  assert.equal(taskLang(['src/App.tsx']), 'typescript');
  assert.equal(taskLang(['src/App.TSX']), 'typescript');
  assert.equal(taskLang([]), null);
  assert.equal(taskLang(), null);
  assert.equal(taskLang(['README.md']), null);
  assert.equal(taskLang(['go']), null);
});

test('dispatch records task language in usage for an isolated home', async (t) => {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: 'Answer: yes' } }] })); });
  });
  try { await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); }
  catch (error) { if (error.code === 'EPERM') { t.skip('sandbox does not permit a local fake provider server'); return; } throw error; }
  const cfg = loadConfig(tmpdir());
  cfg.providers['mock-api'] = { type: 'openai', location: 'cloud-api', enabled: true, baseUrl: `http://127.0.0.1:${server.address().port}/v1`, apiKeyEnv: '', model: 'mock' };
  try {
    const result = await dispatch(cfg, { role: 'ask', task: 'explain this', files: ['src/App.tsx'], chain: ['mock-api'] });
    assert.equal(result.winner, 'mock-api');
    const entries = fs.readFileSync(path.join(home, 'usage.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(entries.at(-1).lang, 'typescript');

    const noLangResult = await dispatch(cfg, { role: 'ask', task: 'explain this', files: ['README.md'], chain: ['mock-api'] });
    assert.equal(noLangResult.winner, 'mock-api');
    const updatedEntries = fs.readFileSync(path.join(home, 'usage.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
    assert.equal('lang' in updatedEntries.at(-1), false);
  } finally { server.close(); }
});
