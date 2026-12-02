import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isolateHome, makeRepo, fakeBins } from './helpers.js';

isolateHome();
fakeBins({
  kiloFake: `console.log('## RESULT: DONE\\n## Files changed\\n- (none)\\n## Notes\\n- kilo');`,
  other: `console.log('## RESULT: DONE\\n## Files changed\\n- (none)\\n## Notes\\n- other');`,
});

const { dispatch, clearCooldowns } = await import('../src/core.js');
const { USAGE_FILE } = await import('../src/usage.js');

function quotaUsage() {
  fs.writeFileSync(USAGE_FILE(), Array.from({ length: 200 }, (_, i) => JSON.stringify({
    ts: new Date(Date.now() - i * 1000).toISOString(), provider: 'kiloFake', kind: 'agent', ok: true,
  })).join('\n') + '\n');
}

test('skips an exhausted provider when another route remains', async () => {
  clearCooldowns();
  quotaUsage();
  const { dir } = makeRepo();
  const { loadConfig } = await import('../src/config.js');
  const cfg = loadConfig(dir);
  cfg.providers.kiloFake = { type: 'cli', enabled: true, bin: 'kiloFake', catalog: 'kilo', write: ['x'], read: ['x'] };
  cfg.providers.other = { type: 'cli', enabled: true, bin: 'other', write: ['x'], read: ['x'] };
  const s = await dispatch(cfg, { role: 'build', task: 'do it', chain: ['kiloFake', 'other'], noVerify: true });
  assert.equal(s.winner, 'other');
  assert.match(s.attempts[0].reason, /quota low/);
  assert.equal(s.attempts[0].skipped, true);
});

test('runs the last provider even when its quota is exhausted', async () => {
  clearCooldowns();
  quotaUsage();
  const { dir } = makeRepo();
  const { loadConfig } = await import('../src/config.js');
  const cfg = loadConfig(dir);
  cfg.providers.kiloFake = { type: 'cli', enabled: true, bin: 'kiloFake', catalog: 'kilo', write: ['x'], read: ['x'] };
  const s = await dispatch(cfg, { role: 'build', task: 'do it', chain: ['kiloFake'], noVerify: true });
  assert.equal(s.winner, 'kiloFake');
  assert.ok(!s.attempts[0].skipped);
});

test('runs an exhausted provider when every route after it is skipped anyway', async () => {
  clearCooldowns();
  quotaUsage();
  const { dir } = makeRepo();
  const { loadConfig } = await import('../src/config.js');
  const cfg = loadConfig(dir);
  cfg.providers.kiloFake = { type: 'cli', enabled: true, bin: 'kiloFake', catalog: 'kilo', write: ['x'], read: ['x'] };
  // a route that can't run (its CLI isn't installed) is skipped, so kiloFake is the last one that would run
  const s = await dispatch(cfg, { role: 'build', task: 'do it', chain: ['kiloFake', 'no-such-provider'], noVerify: true });
  assert.equal(s.winner, 'kiloFake');
  assert.ok(!s.attempts.find((a) => a.provider === 'kiloFake').skipped);
});
