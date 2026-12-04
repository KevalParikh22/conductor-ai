import test from 'node:test';
import assert from 'node:assert/strict';
import { batchMessage, limitsRunningOut, notify, notifySettings, sendDesktop, sendWebhook } from '../src/notify.js';

test('notification settings use setting or supported environment opt-in', () => {
  assert.equal(notifySettings({ settings: {} }, {}).webhook, undefined);
  assert.equal(notifySettings({ settings: {} }, { SANCHALAK_NOTIFY_WEBHOOK: 'https://hook.test' }).webhook, 'https://hook.test');
  assert.equal(notifySettings({ settings: {} }, { CONDUCTOR_AI_NOTIFY_WEBHOOK: 'https://legacy.test' }).webhook, 'https://legacy.test');
  assert.equal(notifySettings({ settings: { notify: true } }, {}).desktop, false);
  assert.equal(notifySettings({ settings: { notify: { desktop: true } } }, {}).desktop, true);
});

test('batch message uses runBatch fields, plan basename, and near-limit strings', () => {
  const message = batchMessage({ plan: 'docs/plans/phase2.md', ok: 2, failed: 1, partial: 3, results: [{ task: 'private task details' }] }, ['alpha soon', 'beta soon']);
  assert.deepEqual({ event: message.event, done: message.done, failed: message.failed, partial: message.partial }, { event: 'batch', done: 2, failed: 1, partial: 3 });
  assert.match(message.text, /phase2\.md/);
  assert.match(message.text, /alpha soon, beta soon/);
  assert.doesNotMatch(message.text, /private task details/);
});

test('webhook permits HTTPS and loopback HTTP only, and injectable request receives body', async () => {
  await assert.rejects(sendWebhook('http://example.com', {}, { request: async () => {} }), /unsafe webhook URL/);
  let seen;
  await sendWebhook('http://127.0.0.1:8080/hook', { event: 'batch' }, { request: async (...args) => { seen = args; } });
  assert.equal(seen[0], 'http://127.0.0.1:8080/hook');
});

test('injected webhook transport receives timeout and exact JSON body', async () => {
  let call;
  await sendWebhook('https://hook.test', { text: 'ok' }, { request: async (...args) => { call = args; } });
  assert.deepEqual(call, ['https://hook.test', { text: 'ok' }, { timeoutMs: 5000 }]);
});

test('desktop passes text as one execFile argument on each supported platform', async () => {
  for (const platform of ['darwin', 'linux', 'win32']) {
    let args;
    await sendDesktop('Title', 'one complete text argument', { platform, exec: (file, a, cb) => { args = a; cb(null, '', ''); } });
    assert.equal(args.at(-1), 'one complete text argument');
    if (platform === 'win32') {
      assert.ok(args[2].includes('ToastText02'));
      assert.ok(!args[2].includes('one complete text argument'));
      assert.equal(args.at(-2), 'Title');
    }
  }
});

test('CI suppresses all notifications and transport errors do not escape', async () => {
  let calls = 0;
  const cfg = { settings: { notify: { webhook: 'https://hook.test' } }, providers: {} };
  await notify(cfg, { text: 'x', event: 'batch' }, { env: { CI: 'true' }, request: async () => calls++ });
  assert.equal(calls, 0);
  await assert.doesNotReject(notify(cfg, { text: 'x', event: 'batch' }, { env: {}, request: async () => { throw Error('offline'); } }));
});

test('webhook has exactly the allowed fields and does not leak task details', async () => {
  let body;
  await notify({ settings: { notify: { webhook: 'https://hook.test' } } }, { text: 'Batch report', event: 'batch', done: 2, failed: 1, partial: 0, task: 'secret' }, { env: {}, request: async (_url, b) => { body = b; } });
  assert.deepEqual(body, { text: 'Batch report', event: 'batch', done: 2, failed: 1, partial: 0 });
});

test('limitsRunningOut reports enabled provider once per local day without mutating state', () => {
  const now = new Date(2026, 0, 2, 10).getTime();
  const cfg = { providers: { p: { enabled: true, limits: [{ per: 'day', requests: 50 }] }, off: { enabled: false, limits: [{ per: 'day', requests: 50 }] } } };
  const state = { notified: {} };
  const usage = Array.from({ length: 1000 }, (_, i) => ({ provider: 'p', kind: 'request', ts: new Date(now - i).toISOString() }));
  const first = limitsRunningOut(cfg, { now, state, usage });
  assert.deepEqual(first.names, ['p']);
  assert.deepEqual(first.state.notified, { p: '2026-01-02' });
  assert.deepEqual(state, { notified: {} });
  assert.deepEqual(limitsRunningOut(cfg, { now, state: first.state, usage }).names, []);
});
