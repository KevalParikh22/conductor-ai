import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { isolateHome } from './helpers.js';
import { batchMessage, notify } from '../src/notify.js';

isolateHome();

async function server() {
  const bodies = [];
  const app = http.createServer((req, res) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (part) => { body += part; });
    req.on('end', () => { bodies.push(JSON.parse(body)); res.writeHead(204).end(); });
  });
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  return { app, bodies, url: `http://127.0.0.1:${app.address().port}/hook` };
}

test('a configured webhook receives one batch notification', async (t) => {
  const hook = await server();
  t.after(() => hook.app.close());
  const cfg = { settings: { notify: { webhook: hook.url } } };
  await notify(cfg, batchMessage({ plan: 'plan.md', ok: 1, failed: 0, partial: 0 }), { env: {} });
  assert.equal(hook.bodies.length, 1);
  assert.equal(hook.bodies[0].event, 'batch');
});

test('without a webhook setting no request is sent', async (t) => {
  const hook = await server();
  t.after(() => hook.app.close());
  await notify({ settings: {} }, batchMessage({ plan: 'plan.md', ok: 1, failed: 0, partial: 0 }), { env: {} });
  assert.deepEqual(hook.bodies, []);
});
