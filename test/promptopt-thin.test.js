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

test('plan field labels never pick files; the task words do', async () => {
  const { makeRepo } = await import('./helpers.js');
  const { dir } = makeRepo({ files: {
    'src/build.js': 'export function buildStatus() {}\n',
    'src/cart.js': 'export function applyDiscount(cart) {}\nexport function cartTotal(cart) {}\n',
  } });
  const section = '### T4: discount rounding\n- **role:** build\n- **status:** todo\n- **steps:** applyDiscount rounds the cart total down\n- **acceptance:**\n  - [ ] cartTotal is in whole cents';
  const files = thinTaskFiles(dir, section);
  assert.deepEqual(files, ['src/cart.js']);
});
