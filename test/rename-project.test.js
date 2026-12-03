import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome, makeRepo } from './helpers.js';

isolateHome();
const { findProjectRoot } = await import('../src/config.js');
const { lessonsFile, readLessons } = await import('../src/lessons.js');
const { initProject } = await import('../src/init.js');

test('findProjectRoot moves a legacy project directory and keeps the new directory when both exist', () => {
  const { dir } = makeRepo({ files: { '.conductor-ai/config.json': '{"version":1}' } });
  assert.equal(fs.realpathSync.native(findProjectRoot(dir)), fs.realpathSync.native(dir)); // Windows may give a short (RUNNER~1) path
  assert.equal(fs.readFileSync(path.join(dir, '.sanchalak/config.json'), 'utf8'), '{"version":1}');
  assert.ok(!fs.existsSync(path.join(dir, '.conductor-ai')));

  const both = makeRepo({ files: { '.conductor-ai/config.json': 'old', '.sanchalak/config.json': 'new' } });
  findProjectRoot(both.dir);
  assert.equal(fs.readFileSync(path.join(both.dir, '.sanchalak/config.json'), 'utf8'), 'new');
  assert.equal(fs.readFileSync(path.join(both.dir, '.conductor-ai/config.json'), 'utf8'), 'old');
});

test('lessons move from .git/conductor-ai when the new folder is absent', () => {
  const { dir } = makeRepo();
  const old = path.join(dir, '.git/conductor-ai');
  fs.mkdirSync(old);
  fs.writeFileSync(path.join(old, 'lessons.jsonl'), '{"id":"old"}\n');
  assert.equal(lessonsFile(dir), path.join(dir, '.git/sanchalak/lessons.jsonl'));
  assert.deepEqual(readLessons(dir), [{ id: 'old' }]);
  assert.ok(!fs.existsSync(old));
});

test('lessons keep the new folder and leave the legacy folder alone when both exist', () => {
  const { dir } = makeRepo();
  fs.mkdirSync(path.join(dir, '.git/sanchalak'), { recursive: true });
  fs.mkdirSync(path.join(dir, '.git/conductor-ai'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.git/sanchalak/lessons.jsonl'), '{"id":"new"}\n');
  fs.writeFileSync(path.join(dir, '.git/conductor-ai/lessons.jsonl'), '{"id":"old"}\n');
  assert.deepEqual(readLessons(dir), [{ id: 'new' }]);
  assert.equal(fs.readFileSync(path.join(dir, '.git/conductor-ai/lessons.jsonl'), 'utf8'), '{"id":"old"}\n');
});

test('init replaces an old conductor-ai gitignore block with one sanchalak block', () => {
  const { dir } = makeRepo({ files: { '.gitignore': '# >>> conductor-ai local files\n.conductor-ai/\n# <<< conductor-ai\n' } });
  initProject(dir, { mcp: false });
  const text = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8');
  assert.equal((text.match(/^# >>> sanchalak:/gm) || []).length, 1);
  assert.equal((text.match(/^# <<< sanchalak$/gm) || []).length, 1);
  assert.ok(text.includes('.sanchalak/'));
  assert.ok(!text.includes('conductor-ai'));
});

test('a .gitignore holding both an old and a new block ends with exactly one block', () => {
  const both = '# >>> conductor-ai: local files, not committed (conductor-ai init --share keeps them in git)\n.conductor-ai/\n# <<< conductor-ai\n'
    + 'node_modules/\n'
    + '# >>> sanchalak: local files, not committed (sanchalak init --share keeps them in git)\n.sanchalak/\n# <<< sanchalak\n';
  const { dir } = makeRepo({ files: { '.gitignore': both } });
  initProject(dir, { mcp: false });
  const text = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8');
  assert.equal((text.match(/^# >>> sanchalak:/gm) || []).length, 1, text);
  assert.equal((text.match(/^# <<< sanchalak$/gm) || []).length, 1, text);
  assert.ok(text.includes('node_modules/'), 'your own lines stay');
});
