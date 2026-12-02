// E4: the update notice checks npm at most once a day, and never in CI, a non-terminal, or when the user opted out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { isolateHome, tmpdir } from './helpers.js';

isolateHome();
const { newer, checkForUpdate, updateNotice } = await import('../src/update.js');

const DAY = 24 * 60 * 60 * 1000;
const counter = (value) => { const f = async () => { f.calls++; if (value instanceof Error) throw value; return value; }; f.calls = 0; return f; };

test('newer compares major.minor.patch and refuses what it cannot read', () => {
  assert.equal(newer('0.14.1', '0.14.0'), true);
  assert.equal(newer('0.14.0', '0.14.0'), false);
  assert.equal(newer('1.0.0', '0.99.9'), true);
  assert.equal(newer('0.13.9', '0.14.0'), false);
  assert.equal(newer('0.15.0-beta.1', '0.14.0'), true);
  assert.equal(newer('x', '0.1.0'), false);
  assert.equal(newer(undefined, '0.1.0'), false);
});

test('checks at most once a day, and reports a newer version', async () => {
  const file = path.join(tmpdir('upd-'), 'update.json');
  const fetchLatest = counter('0.15.0');
  const opts = { current: '0.14.0', fetchLatest, file, env: {}, isTTY: true };
  const now = 1_800_000_000_000;
  assert.deepEqual(await checkForUpdate({ ...opts, now }), { latest: '0.15.0', current: '0.14.0', newer: true });
  assert.deepEqual(await checkForUpdate({ ...opts, now: now + DAY - 1 }), { latest: '0.15.0', current: '0.14.0', newer: true }, 'from the cache');
  assert.equal(fetchLatest.calls, 1);
  await checkForUpdate({ ...opts, now: now + DAY + 1 });
  assert.equal(fetchLatest.calls, 2, 'a day later it asks again');
  assert.match(updateNotice({ latest: '0.15.0', current: '0.14.0', newer: true }), /conductor-ai 0\.15\.0 is out \(you have 0\.14\.0\)/);
  assert.equal(updateNotice({ latest: '0.14.0', current: '0.14.0', newer: false }), '');
  assert.equal(updateNotice(null), '');
});

test('never asks in CI, a non-terminal, or when the user opted out', async () => {
  for (const [env, isTTY] of [[{ CI: 'true' }, true], [{ NO_UPDATE_NOTIFIER: '1' }, true], [{ CONDUCTOR_AI_NO_UPDATE_CHECK: '1' }, true], [{}, false]]) {
    const fetchLatest = counter('9.9.9');
    assert.equal(await checkForUpdate({ fetchLatest, file: path.join(tmpdir('upd-'), 'u.json'), env, isTTY }), null);
    assert.equal(fetchLatest.calls, 0, JSON.stringify({ env, isTTY }));
  }
});

test('a failed check is silent and waits a day before trying again', async () => {
  const file = path.join(tmpdir('upd-'), 'update.json');
  const fetchLatest = counter(new Error('offline'));
  const opts = { current: '0.14.0', fetchLatest, file, env: {}, isTTY: true };
  const now = 1_800_000_000_000;
  assert.equal(await checkForUpdate({ ...opts, now }), null);
  assert.equal(await checkForUpdate({ ...opts, now: now + 60_000 }), null);
  assert.equal(fetchLatest.calls, 1, 'not again within the day');
});
