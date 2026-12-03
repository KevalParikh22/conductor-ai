import test from 'node:test';
import assert from 'node:assert/strict';
import { thinTaskFiles } from '../src/promptopt.js';

const root = process.cwd();

test('thin tasks select likely files by path and defined names', () => {
  const files = thinTaskFiles(root, 'Improve repoMap project context file symbols');
  assert.ok(files.includes('src/context.js'));
});

test('long tasks receive no inferred files', () => {
  assert.deepEqual(thinTaskFiles(root, 'repoMap project context ' + 'x'.repeat(600)), []);
});

test('suggestions are capped and protected paths are excluded', () => {
  const files = thinTaskFiles(root, 'Improve repoMap project context file symbols documentation', {
    max: 20,
    protectedPaths: ['^src/context\\.js$'],
  });
  assert.ok(files.length <= 3);
  assert.ok(!files.includes('src/context.js'));
  assert.ok(!files.some((file) => file.startsWith('docs/plan/')));
});

test('empty tasks and tasks without two matching words produce no suggestions', () => {
  assert.deepEqual(thinTaskFiles(root, ''), []);
  assert.deepEqual(thinTaskFiles(root, 'improve unrelated behavior'), []);
});
