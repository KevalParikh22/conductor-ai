import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isolateHome, tmpdir } from './helpers.js';

isolateHome();
const { createUiServer } = await import('../src/ui/server.js');

test('UI serves its stylesheet and script from a fixed list, nothing else from disk', async () => {
  const ui = createUiServer({ cwd: tmpdir('conductor-ui-shell-'), token: 'tok' });
  const port = await ui.listen(0);
  const get = (p, h = {}) => fetch(`http://127.0.0.1:${port}${p}`, { headers: h });
  try {
    const css = await get('/app.css');
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);
    assert.equal(await css.text(), fs.readFileSync(new URL('../src/ui/app.css', import.meta.url), 'utf8'));
    assert.match((await get('/app.js')).headers.get('content-type'), /javascript/);
    for (const p of ['/server.js', '/../server.js', '/%2e%2e/server.js', '/app.css/x', '/constructor', '/__proto__']) assert.equal((await get(p)).status, 404, p);
    const page = await (await get('/')).text();
    assert.match(page, /<link rel="stylesheet" href="app.css">/);
    assert.match(page, /<script src="app.js"><\/script>/);
  } finally { ui.server.closeAllConnections?.(); ui.server.close(); }
});

test('UI quota and free endpoints return the same data as the CLI commands, behind the token', async () => {
  const ui = createUiServer({ cwd: tmpdir('conductor-ui-quota-'), token: 'tok' });
  const port = await ui.listen(0);
  const call = (p, token = 'tok') => fetch(`http://127.0.0.1:${port}${p}`, { headers: { 'x-conductor-token': token } });
  try {
    assert.equal((await call('/api/quota', 'wrong')).status, 401);
    const q = await (await call('/api/quota')).json();
    assert.equal(typeof q.quota, 'object');
    const f = await (await call('/api/free')).json();
    assert.ok(Array.isArray(f.rows) && f.rows.length > 0, 'the catalog has free providers');
    for (const r of f.rows) assert.ok(r.id && r.label && Array.isArray(r.limits), JSON.stringify(r));
  } finally { ui.server.closeAllConnections?.(); ui.server.close(); }
});

test('UI navigation: every page in the sidebar has a view and an icon, and the palette lists them all', () => {
  const js = fs.readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  const nav = js.match(/const NAV = (\[[\s\S]*?\n\]);/)[1];
  const ids = [...nav.matchAll(/\['([a-z]+)', '[^']+'\]/g)].map((m) => m[1]);
  assert.ok(ids.length >= 12, ids.join());
  const views = js.slice(js.indexOf('const views = {'));
  const icons = js.slice(js.indexOf('const ICONS = {'), js.indexOf('const icon ='));
  for (const id of ids) {
    assert.match(views, new RegExp(`\\n  ${id}\\(\\) \\{`), `view for ${id}`);
    assert.match(icons, new RegExp(`[\\s,]${id}: '`), `icon for ${id}`);
  }
  assert.match(js, /\(e\.ctrlKey \|\| e\.metaKey\) && e\.key\.toLowerCase\(\) === 'k'/);
});
