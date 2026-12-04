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
    assert.equal((await call('POST', '/api/playground', { task: 'x', providers: ['codex-cli', 'claude-cli'] }, 'bad')).status, 401);
    assert.equal((await call('GET', '/api/playground/some-id', undefined, 'bad')).status, 401);
    assert.equal((await call('GET', '/api/playground')).status, 200);
    for (const body of [
      { task: '', providers: ['codex-cli', 'claude-cli'] },
      { task: '   ', providers: ['codex-cli', 'claude-cli'] },
      { task: 'task', providers: ['codex-cli'] },
      { task: 'task', providers: ['unknown', 'codex-cli'] },
      { task: 'task', providers: ['codex-cli', 'claude-cli', 'antigravity-cli', 'opencode', 'kimi-cli', 'grok-cli', 'kiro-cli'] },
    ]) {
      assert.equal((await call('POST', '/api/playground', body)).status, 400);
    }
    const created = await (await call('POST', '/api/playground', { task: 'compare this', providers: ['codex-cli', 'claude-cli'], role: 'build', files: ['src/a.js'] })).json();
    assert.ok(created.id);
    assert.equal(fs.existsSync(path.join(dir, '.sanchalak', 'plays', created.id, 'play.json')), true);
    assert.equal(spawned.length, 1);
    assert.deepEqual(spawned[0][1].slice(1), ['playground', '--id', created.id], 'only the play id on the command line: the task is read from its file');
    assert.equal((await call('POST', '/api/playground', { task: '--allow-dirty', providers: ['codex-cli', 'claude-cli'], role: 'review' })).status, 400, 'roles other than build, fix, test, docs are refused');
    const list = await (await call('GET', '/api/playground')).json();
    assert.ok(list.plays.some((p) => p.id === created.id));
    const detail = await (await call('GET', `/api/playground/${created.id}`)).json();
    assert.equal(detail.id, created.id);
    assert.equal(detail.task, 'compare this');
    assert.equal((await call('GET', '/api/playground/no-such-play')).status, 404);
  } finally { ui.server.closeAllConnections?.(); ui.server.close(); }
});
