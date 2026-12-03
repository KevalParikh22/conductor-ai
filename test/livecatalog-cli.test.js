import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const cli = path.resolve('bin/sanchalak.js');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'live-catalog-cli-'));
const cache = path.join(home, 'live-catalog.json');
const now = Date.now();
fs.writeFileSync(cache, JSON.stringify({ checkedAt: now, fetchedAt: now, data: { format: 1, providers: {
  'live-demo': { label: 'Live Demo', category: 'free', baseUrl: 'https://example.test/v1', apiKeyEnv: 'LIVE_DEMO_KEY', about: 'A live catalog test provider' },
} } }));
const run = async (...args) => {
  process.env.SANCHALAK_HOME = home;
  process.env.SANCHALAK_NO_LIVE_CATALOG = '1';
  process.env.SANCHALAK_NO_UPDATE_CHECK = '1';
  process.env.CI = '1';
  process.argv = [process.execPath, cli, ...args];
  const lines = [], log = console.log;
  console.log = (...values) => lines.push(values.join(' '));
  try {
    await import(`${pathToFileURL(cli).href}?case=${Math.random()}`); // Windows needs a file:// URL, not D:\…
    await new Promise((resolve) => setImmediate(resolve));
    return lines.join('\n');
  } finally { console.log = log; }
};

test('catalog status and providers use the isolated live cache without fetching', async () => {
  const status = await run('catalog', 'status');
  assert.match(status, /live-demo/);
  assert.match(status, /raw\.githubusercontent\.com/);
  assert.match(await run('providers'), /live-demo[\s\S]*Live Demo/);
});

test('catalog status works with no cache and opt out prevents fetches', async () => {
  fs.rmSync(cache);
  assert.match(await run('catalog', 'status'), /built-in catalog only/i);
  assert.equal(fs.existsSync(cache), false);
});
