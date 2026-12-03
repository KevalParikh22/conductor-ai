import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../src/catalog.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
}

export function generateLiveCatalog(generated = new Date().toISOString().slice(0, 10)) {
  const freeDirectory = JSON.parse(fs.readFileSync(path.join(root, 'src/data/free-directory.json'), 'utf8'));
  return sortKeys({ format: 1, generated, providers: CATALOG, freeDirectory });
}

const data = generateLiveCatalog();
fs.mkdirSync(path.join(root, 'data'), { recursive: true });
fs.writeFileSync(path.join(root, 'data/live-catalog.json'), `${JSON.stringify(data, null, 2)}\n`);
