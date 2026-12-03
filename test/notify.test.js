import test from 'node:test';
import assert from 'node:assert/strict';
import { batchMessage, limitsRunningOut, notify, notifySettings, sendDesktop, sendWebhook } from '../src/notify.js';

test('notifications require a setting or environment opt-in', async () => {
  let calls = 0;
  await notify({ settings: {}, providers: {} }, { text: 'x', event: 'batch' }, { env: {}, request: async () => calls++ });
  assert.equal(calls, 0);
  assert.equal(notifySettings({ settings: {} }, { SANCHALAK_WEBHOOK: 'https://hook.test' }).webhook, 'https://hook.test');
});

test('batch webhook message includes counts and text without task details', () => {
  const message = batchMessage({ ok: 2, failed: 1, partial: 0, results: [{ task: 'secret task text' }] });
  assert.deepEqual({ event: message.event, done: message.done, failed: message.failed, partial: message.partial }, { event: 'batch', done: 2, failed: 1, partial: 0 });
  assert.doesNotMatch(message.text, /secret task text/);
});

test('webhook refuses public HTTP and accepts loopback HTTP', async () => {
  await assert.rejects(sendWebhook('http://example.com', {}, { request: async () => {} }), /unsafe webhook URL/);
  let seen;
  await sendWebhook('http://127.0.0.1:8080/hook', { event: 'batch' }, { request: async (...args) => { seen = args; } });
  assert.equal(seen[0], 'http://127.0.0.1:8080/hook');
});

test('desktop passes the complete notification text as an argument', async () => {
  for (const platform of ['darwin', 'linux', 'win32']) {
    let args;
    await sendDesktop('Title', 'one complete text argument', { platform, exec: (file, a, cb) => { args = a; cb(null, '', ''); } });
    assert.ok(args.includes('one complete text argument'));
  }
});

test('CI suppresses notifications and transport errors do not escape', async () => {
  let calls = 0;
  const cfg = { settings: { notify: { webhook: 'https://hook.test' } }, providers: {} };
  await notify(cfg, { text: 'x', event: 'batch' }, { env: { CI: '1' }, request: async () => calls++ });
  assert.equal(calls, 0);
  await assert.doesNotReject(notify(cfg, { text: 'x', event: 'batch' }, { env: {}, request: async () => { throw Error('offline'); } }));
});

test('limitsRunningOut reports a qualifying provider once per day', () => {
  const now = new Date(2026, 0, 2, 10).getTime();
  const cfg = { providers: { p: { enabled: true, limits: [{ per: 'day', requests: 50 }], forecast: { runsOutInMs: 1000 } } } };
  const state = {};
  assert.deepEqual(limitsRunningOut(cfg, { now, state }), ['p']);
  assert.deepEqual(limitsRunningOut(cfg, { now, state }), []);
});
