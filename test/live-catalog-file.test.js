import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../src/catalog.js';
import { validate } from '../src/livecatalog.js';
import { generateLiveCatalog } from '../scripts/gen-live-catalog.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'data/live-catalog.json');

test('published catalog validates every built-in provider and includes free directory', () => {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const result = validate(data);
  assert.deepEqual(result.dropped, []);
  assert.deepEqual(Object.keys(result.providers).sort(), Object.keys(CATALOG).sort());
  assert.deepEqual(result.freeDirectory, JSON.parse(fs.readFileSync(path.join(root, 'src/data/free-directory.json'), 'utf8')));
});

test('published catalog matches generator output apart from generated date', () => {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(generateLiveCatalog(data.generated), data);
});
