import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRepo } from './helpers.js';
import { isPartWay, brokenEdits, prepareHandover, changedFiles } from '../src/handover.js';

test('part-way stops: quota, rate limits, timeouts, going silent; not wrong answers, auth or cooldowns', () => {
  for (const r of ['quota (cooldown 30m)', 'rate limited', 'HTTP 429', 'timeout after 600s', 'timed out', 'went silent (idle 300s)', 'stalled']) assert.ok(isPartWay(r), r);
  for (const r of ['auth (401)', 'empty output', 'no RESULT line', 'every model is cooling down', '', undefined]) assert.ok(!isPartWay(r), String(r));
});

test('a clean partial edit is handed on with the provider, reason, files, a capped diff and the last lines', () => {
  const { dir } = makeRepo({ files: { 'src/a.js': 'export const a = 1;\n' } });
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'export const a = 2;\n');
  fs.writeFileSync(path.join(dir, 'src/b.js'), 'export const b = 3;\n');
  const output = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n');
  const h = prepareHandover({ work: dir, provider: 'codex-cli', reason: 'quota (cooldown 30m)', output });
  assert.equal(h.ok, true, h.why);
  assert.deepEqual(h.files.sort(), ['src/a.js', 'src/b.js']);
  assert.match(h.note, /^## Continue from a previous worker\ncodex-cli stopped part-way \(quota \(cooldown 30m\)\)/);
  assert.match(h.note, /Changed files: .*src\/a\.js/);
  assert.match(h.note, /\+export const a = 2;/);
  assert.match(h.note, /line 39/);
  assert.ok(!h.note.includes('line 19\n'), 'only the last 20 lines');
});

test('broken or oversized edits are not handed on, and say why', () => {
  const { dir } = makeRepo({ files: { 'src/a.js': 'export const a = 1;\n', 'data.json': '{}\n' } });
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'export const a = (;\n');
  assert.match(prepareHandover({ work: dir, provider: 'p', reason: 'quota' }).why, /src\/a\.js has a syntax error/);
  fs.writeFileSync(path.join(dir, 'src/a.js'), 'export const a = 1;\n');
  fs.writeFileSync(path.join(dir, 'data.json'), '{ "a": ');
  assert.match(prepareHandover({ work: dir, provider: 'p', reason: 'quota' }).why, /data\.json is not valid JSON/);
  fs.writeFileSync(path.join(dir, 'data.json'), '{}\n');
  fs.writeFileSync(path.join(dir, 'notes.md'), 'a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> other\n');
  assert.match(prepareHandover({ work: dir, provider: 'p', reason: 'quota' }).why, /notes\.md has a conflict marker/);
  fs.writeFileSync(path.join(dir, 'notes.md'), 'x\n'.repeat(30000));
  assert.match(prepareHandover({ work: dir, provider: 'p', reason: 'quota', maxBytes: 1000 }).why, /too large to continue/);
});

test('nothing changed: nothing to hand over', () => {
  const { dir } = makeRepo();
  assert.deepEqual(changedFiles(dir), []);
  assert.deepEqual(prepareHandover({ work: dir, provider: 'p', reason: 'quota' }), { ok: false, why: 'nothing to hand over' });
  assert.deepEqual(brokenEdits(dir, ['missing.js']), []);
});
