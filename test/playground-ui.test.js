import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolateHome, tmpdir } from './helpers.js';

isolateHome();
const { createUiServer } = await import('../src/ui/server.js');

test('playground UI routes require the token and create readable plays', async () => {
  const dir = tmpdir('conductor-ui-playground-');
  const spawned = [];
  const ui = createUiServer({ cwd: dir, token: 'tok', spawnFn: (...args) => { spawned.push(args); return { unref() {} }; } });
  const port = await ui.listen(0);
  const call = (method, route, body, token = 'tok') => fetch(`http://127.0.0.1:${port}${route}`, { method, headers: { 'content-type': 'application/json', 'x-sanchalak-token': token }, body: body === undefined ? undefined : JSON.stringify(body) });
  try {
    assert.equal((await call('GET', '/api/playground', undefined, 'bad')).status, 401);
    assert.equal((await call('GET', '/api/playground')).status, 200);
    for (const body of [{ task: '', providers: ['codex-cli', 'claude-code'] }, { task: 'task', providers: ['codex-cli'] }, { task: 'task', providers: ['unknown', 'codex-cli'] }]) {
      assert.equal((await call('POST', '/api/playground', body)).status, 400);
    }
    const created = await (await call('POST', '/api/playground', { task: 'compare this', providers: ['codex-cli', 'claude-code'], role: 'build', files: ['src/a.js'] })).json();
    assert.ok(created.id);
    assert.equal(fs.existsSync(path.join(dir, '.sanchalak', 'plays', created.id, 'play.json')), true);
    assert.equal(spawned.length, 1);
    assert.ok(spawned[0][1].includes('--id') && spawned[0][1].includes(created.id));
    const detail = await (await call('GET', `/api/playground/${created.id}`)).json();
    assert.equal(detail.id, created.id);
    assert.equal(detail.task, 'compare this');
    assert.equal((await call('GET', '/api/playground/no-such-play')).status, 404);
  } finally { ui.server.closeAllConnections?.(); ui.server.close(); }
});
