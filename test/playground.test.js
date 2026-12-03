import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startPlay, runPlay, readPlay } from '../src/playground.js';

function temp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'sanchalak-play-')); }

test('play.json records queued, running, and done for each provider', async () => {
  const root = temp(), cfg = { root };
  const play = startPlay(root, { task: 'task', providers: ['a', 'b'] });
  const file = path.join(root, '.sanchalak', 'plays', play.id, 'play.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).providers.map((p) => p.state), ['queued', 'queued']);
  await runPlay(cfg, play, { concurrency: 1, dispatch: async (_cfg, opts) => {
    const saved = JSON.parse(fs.readFileSync(file));
    assert.equal(saved.providers.find((p) => p.provider === opts.provider).state, 'running');
    return { winner: opts.provider, attempts: [] };
  }, compactDiff: () => ({ text: 'diff' }) });
  const saved = JSON.parse(fs.readFileSync(file));
  assert.equal(saved.state, 'done');
  assert.deepEqual(saved.providers.map((p) => p.state), ['done', 'done']);
  assert.deepEqual(saved.providers.map((p) => p.diff.text), ['diff', 'diff']);
});

test('runPlay never exceeds concurrency', async () => {
  const root = temp(), play = startPlay(root, { task: 'task', providers: ['a', 'b', 'c', 'd'] });
  let active = 0, peak = 0;
  await runPlay({ root }, play, { concurrency: 2, dispatch: async () => {
    active++; peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active--; return {};
  } });
  assert.equal(peak, 2);
});

test('startPlay refuses one or seven providers', () => {
  const root = temp();
  assert.throws(() => startPlay(root, { task: 'task', providers: ['a'] }), /2 to 6 providers/);
  assert.throws(() => startPlay(root, { task: 'task', providers: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }), /2 to 6 providers/);
});

test('readPlay refuses path traversal', () => {
  assert.equal(readPlay(temp(), '../x'), null);
});
