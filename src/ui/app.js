const TOKEN = new URLSearchParams(location.hash.slice(1)).get('t') || '';
// the open page lives in the address (#t=…&p=roles), so a reload or a shared link opens the same page
function pageFromHash() { const p = new URLSearchParams(location.hash.slice(1)).get('p'); return TABS.some(([k]) => k === p) ? p : 'overview'; }
function go(page) {
  togglePanel(false);
  if (page === tab && !runOpen) return render();
  tab = page;
  const h = new URLSearchParams(location.hash.slice(1)); h.set('p', page); h.delete('run'); runOpen = null; runDet = null;
  history.pushState(null, '', `#${h}`);
  if (page === 'providers') loadAccounts(true);
  if (page === 'playground') { playOpen = null; playDet = null; loadPlayground(); }
  render(); setNav(false);
  scrollTo(0, 0); $('#main').focus({ preventScroll: true }); // a new page starts at its top, and keyboard and screen-reader users land in it
}
addEventListener('popstate', () => { tab = pageFromHash(); const r = new URLSearchParams(location.hash.slice(1)).get('run'); if (r !== runOpen) { runOpen = r; runDet = null; } if (S) render(); });
// small stroke icons (24x24 paths), drawn for this page
const ICONS = {
  overview: 'M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z',
  playground: 'M12 2v10l7 4M4.9 4.9a10 10 0 1 0 14.2 0',
  runs: 'M22 12h-4l-3 8L9 4l-3 8H2', batches: 'M12 2L2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  roles: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  routing: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  server: 'M2 3h20v8H2zM2 13h20v8H2zM6 7h.01M6 17h.01', manual: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  ok: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4L12 14l-3-3', warn: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  bad: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM15 9l-6 6M9 9l6 6', off: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM8 12h8',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01', lock: 'M5 11h14v10H5zM7 11V7a5 5 0 0 1 10 0v4',
  bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  providers: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
  keys: 'M15.5 7.5l3 3M21 2l-9.6 9.6M14 9l7-7M7.5 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z',
  settings: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  setup: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  test: 'M6 4l14 8-14 8z', guide: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01', chev: 'M6 9l6 6 6-6', plus: 'M12 5v14M5 12h14', x: 'M18 6L6 18M6 6l12 12',
  users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  up: 'M12 19V5M5 12l7-7 7 7', down: 'M12 5v14M19 12l-7 7-7-7', agent: 'M4 17l6-6-6-6M12 19h8', cloud: 'M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z',
  chip: 'M5 5h14v14H5zM9 9h6v6H9zM9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  lessons: 'M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  quota: 'M12 14l4-4M3.3 19a10 10 0 1 1 17.4 0M12 14h.01', free: 'M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
  ext: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3', skills: 'M13 2L3 14h9l-1 8 10-12h-9l1-8z', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
};
const icon = (n, t = '') => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"${t ? ` title="${t}"` : ''}><path d="${ICONS[n]}"/></svg>`;
// The sidebar, by group. A new page is one [id, label] line here, an icon in ICONS and a function in views;
// the command palette and the address (#p=<id>) pick it up from this list.
const NAV = [
  ['Work', [['overview', 'Overview'], ['runs', 'Runs'], ['batches', 'Batches'], ['playground', 'Playground']]],
  ['Workers', [['providers', 'Providers'], ['roles', 'Roles'], ['routing', 'Routing rules'], ['quota', 'Quota'], ['free', 'Free models']]],
  ['Knowledge', [['skills', 'Skills'], ['lessons', 'Lessons & rules']]],
  ['Configure', [['keys', 'API keys'], ['settings', 'Settings'], ['setup', 'Setup']]],
];
const TABS = NAV.flatMap(([, items]) => items);
// small counts or labels beside a nav item; a function so it reflects the latest data on each render
const NAV_BADGE = {
  runs: () => { const n = runsData?.runs?.filter((r) => r.state === 'running').length; return n ? [`${n} live`, 'warn'] : null; },
  batches: () => { const n = runsData?.runs?.filter((r) => r.state === 'running' && r.plan).length; return n ? [`${n} live`, 'warn'] : null; },
  quota: () => ['new', ''], free: () => ['new', ''],
};
let S = null, W = null, tab = pageFromHash(), dirty = false, freeModels = null, runsData = null, gOpen = null, gFilter = { q: '', cat: 'all' };
let rPreview = null; // routing preview result
let runOpen = new URLSearchParams(location.hash.slice(1)).get('run'), runDet = null; // the run page (#p=runs&run=<id>)
let ctrlPick = null; // controller picked in Settings but not applied yet (a project action, not part of Save)
let rtLib = null, rtLibKey = '', rtLibOpen = null; // rule library, resolved against the current (unsaved) providers
const ROUTING_GUIDE = 'https://github.com/KevalParikh22/conductor-ai/blob/main/docs/ROUTING.md';
function loadRtLib() {
  const key = JSON.stringify([Object.keys(W.providers).filter((n) => W.providers[n].enabled), (W.routes || []).map((r) => r.from)]);
  if (key === rtLibKey) return; rtLibKey = key;
  api('POST', '/api/route-templates', { providers: W.providers, routes: W.routes || [] }).then((d) => { rtLib = d.templates; if (tab === 'routing') render(); }, () => {});
}
let localInfo = null, localAt = 0; // local model servers, refreshed at most every 30s
function loadLocal() { if (Date.now() - localAt < 30000) return; localAt = Date.now(); api('GET', '/api/local').then((d) => { localInfo = d.local; if (tab === 'providers' || tab === 'setup') render(); }, () => {}); }
let pAll = false, pAdd = false; const pOpen = new Set(); // providers page: show disabled, gallery open, expanded rows
const provModels = {};
let accountsData = null, accountsAt = 0, accountToRemove = null; // CLI accounts, loaded from the global config
function loadAccounts(force = false) {
  if (!force && accountsData && Date.now() - accountsAt < 30_000) return;
  accountsAt = Date.now();
  api('GET', '/api/accounts').then((d) => { accountsData = d; if (tab === 'providers') render(); }, (e) => toast(e.message));
}
const GUIDE = (id) => `https://github.com/KevalParikh22/conductor-ai/blob/main/docs/providers/${id}.md`;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = (x) => JSON.parse(JSON.stringify(x));

try { const t = localStorage.getItem('conductor-theme'); if (t) document.documentElement.dataset.theme = t; } catch {}
const curTheme = () => document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const themeIcon = () => { $('#theme').innerHTML = icon(curTheme() === 'dark' ? 'sun' : 'moon'); };
themeIcon(); bellIcon();
$('#theme').onclick = () => {
  const next = curTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next; themeIcon();
  try { localStorage.setItem('conductor-theme', next); } catch {}
};

// the browser says only "Failed to fetch" when the page can't reach its server: say what that means here
const OFFLINE = 'Can\'t reach sanchalak ui: its server has stopped (the terminal that ran `sanchalak ui` was closed, or it was stopped). Run `sanchalak ui` again and use the new link. Nothing was saved.';
async function api(method, path, body) {
  let r;
  try { r = await fetch(path, { method, headers: { 'content-type': 'application/json', 'x-sanchalak-token': TOKEN }, body: body ? JSON.stringify(body) : undefined }); }
  catch { offline(true); throw new Error(OFFLINE); }
  offline(false);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}
function offline(on) { const b = $('#offline'); if (b) b.hidden = !on; }
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
const scopeText = () => ($('#scope').value === 'global' ? 'global config (all projects)' : 'this project');
function markDirty() { dirty = true; $('#savebar').classList.add('show'); $('#savewhere').textContent = 'Will save to ' + scopeText(); }
// the full path is long and mostly the same prefix: show the folder, keep the path in the tooltip and the copy button
const baseName = (p) => String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
const tilde = (p) => (S?.env?.home && p.startsWith(S.env.home) ? '~' + p.slice(S.env.home.length) : p);
function load(state) {
  S = state; W = clone(S.effective); dirty = false; $('#savebar').classList.remove('show');
  $('#proj').innerHTML = `<b title="${esc(S.root)}">${esc(baseName(S.root))}</b><button class="btn icon ghost copyi" data-copy="${esc(S.root)}" data-copied="Path copied" title="Copy the full path" aria-label="Copy the project path">${icon('copy')}</button>`;
  bellIcon(); render();
}
// leaf paths that differ, for the confirm dialog ("3 changes")
function changedPaths(a, b, pre = '') {
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (obj(a) && obj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => changedPaths(a[k], b[k], pre ? `${pre}.${k}` : k));
  return JSON.stringify(a) === JSON.stringify(b) ? [] : [pre];
}
$('#save').onclick = () => {
  const ch = changedPaths(W, S.effective), g = $('#scope').value === 'global';
  $('#cf-body').innerHTML = `<p>${ch.length ? `<b>${ch.length} change${ch.length === 1 ? '' : 's'}</b>` : 'Your changes'} will be saved to <b>${g ? 'global config' : 'this project'}</b>.</p>
    <p class="note">${g ? 'Applies to every project on this machine, except where a project sets its own value.' : `Applies only to <b>${esc(baseName(S.root))}</b> and overrides global here.`} Change it with <b>Save to</b> at the top.</p>
    ${ch.length ? `<p class="note mono" style="max-height:120px;overflow:auto">${ch.slice(0, 12).map(esc).join('<br>')}${ch.length > 12 ? '<br>…' : ''}</p>` : ''}
    <p class="note mono">${esc(tilde(g ? S.paths.global : S.paths.project))}</p>`;
  $('#cf-save').textContent = g ? 'Save globally' : 'Save to this project';
  $('#confirm').showModal(); $('#cf-save').focus();
};
$('#cf-cancel').onclick = () => $('#confirm').close();
$('#cf-save').onclick = async () => {
  const scope = $('#scope').value; $('#confirm').close();
  try {
    const r = await api('PUT', '/api/config', { scope, effective: W }); load(r);
    if (scope === 'global' && r.shadowed?.length) toast(`Saved globally. This project overrides: ${r.shadowed.join(', ')}`, 7000);
    else toast(scope === 'global' ? 'Saved globally' : 'Saved to this project');
  } catch (e) { toast('Not saved: ' + e.message); }
};
$('#brand').onclick = (e) => { e.preventDefault(); go('overview'); };

// notifications: config notices (retired providers, a removed controller) and the newest CHANGELOG entries
let whatsNew = null;
function bellIcon() { $('#bell').innerHTML = icon('bell') + (S?.notices?.length ? '<span class="bdot" aria-hidden="true"></span>' : ''); $('#bell').title = S?.notices?.length ? `Notifications (${S.notices.length})` : 'Notifications'; }
function renderPanel() {
  const n = S?.notices || [], secs = whatsNew?.sections || [];
  $('#npanel').innerHTML = `${n.length ? `<h3>Needs attention</h3>${n.map((x) => `<div class="notice">${esc(x)}</div>`).join('')}` : ''}
    ${secs.length ? `<h3>What's new</h3>${secs.map((s) => `<div class="ver">${esc(s.heading)}</div><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}` : ''}
    ${!n.length && !secs.length ? `<p class="note">${whatsNew ? 'No notifications yet.' : 'Loading…'}</p>` : ''}`;
}
function togglePanel(open) {
  const p = $('#npanel'); p.hidden = !open; $('#bell').setAttribute('aria-expanded', String(open));
  if (!open) return;
  renderPanel();
  if (!whatsNew) api('GET', '/api/whatsnew').then((d) => { whatsNew = d; renderPanel(); }, () => { whatsNew = { sections: [] }; renderPanel(); });
}
$('#bell').onclick = (e) => { e.stopPropagation(); togglePanel($('#npanel').hidden); };
document.addEventListener('click', (e) => { if (!$('#npanel').hidden && !$('#npanel').contains(e.target)) togglePanel(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#npanel').hidden) { togglePanel(false); $('#bell').focus(); } });
$('#discard').onclick = () => load(S);
$('#scope').onchange = () => { if (dirty) markDirty(); try { localStorage.setItem('conductor-scope', $('#scope').value); } catch {} };

function renderNav() {
  const badge = (k) => { const b = NAV_BADGE[k]?.(); return b ? `<span class="nav-badge ${b[1]}">${esc(b[0])}</span>` : ''; };
  $('#nav').innerHTML = NAV.map(([g, items]) => `<div class="nav-group" role="group" aria-label="${esc(g)}"><div class="nav-label" aria-hidden="true">${esc(g)}</div>
    ${items.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}"${k === tab ? ' aria-current="page"' : ''}>${icon(k)}<span>${esc(l)}</span>${badge(k)}</button>`).join('')}</div>`).join('');
  $('#nav').querySelectorAll('button').forEach((b) => b.onclick = () => go(b.dataset.tab));
}
// narrow windows: the sidebar is a drawer
function setNav(open) { $('.app').classList.toggle('nav-open', open); $('#scrim').hidden = !open; $('#menu').setAttribute('aria-expanded', String(open)); }
$('#menu').onclick = () => setNav(true);
$('#scrim').onclick = () => setNav(false);

// command palette (Ctrl/Cmd+K or /): every page in NAV, plus these actions
const DOCS = 'https://github.com/KevalParikh22/conductor-ai/blob/main/docs/GUIDE.md';
const ACTIONS = [
  ['Switch light / dark theme', 'sun', () => $('#theme').click()],
  ['Show notifications', 'bell', () => togglePanel(true)],
  ['Check failed runs again', 'runs', () => { go('runs'); recheck(); }],
  ['Open the user guide', 'guide', () => open(DOCS, '_blank', 'noopener')],
];
let palSel = 0, palList = [];
function palItems(q) {
  const all = [...NAV.flatMap(([g, items]) => items.map(([k, l]) => ({ label: l, grp: g, icon: k, run: () => go(k) }))),
    ...ACTIONS.map(([l, i, run]) => ({ label: l, grp: 'Action', icon: i, run }))];
  q = q.trim().toLowerCase();
  if (!q) return all;
  const byLabel = all.filter((x) => x.label.toLowerCase().includes(q)); // a group name ("workers") matches only when no label does
  return byLabel.length ? byLabel : all.filter((x) => x.grp.toLowerCase().includes(q));
}
function palRender() {
  palList = palItems($('#pal-q').value); palSel = Math.min(palSel, Math.max(0, palList.length - 1));
  $('#pal-list').innerHTML = palList.length ? palList.map((x, i) => `<li role="option" id="pal-${i}" data-i="${i}" class="${i === palSel ? 'on' : ''}" aria-selected="${i === palSel}">${icon(x.icon)}<span>${esc(x.label)}</span><span class="hint grp">${esc(x.grp)}</span></li>`).join('')
    : '<li class="none">Nothing matches. Try a page name such as "runs" or "keys".</li>';
  $('#pal-q').setAttribute('aria-activedescendant', palList.length ? `pal-${palSel}` : '');
  $('#pal-list .on')?.scrollIntoView({ block: 'nearest' });
}
function palRun(i) { const x = palList[i]; if (!x) return; $('#palette').close(); x.run(); }
function openPalette() { const d = $('#palette'); if (d.open) return; $('#pal-q').value = ''; palSel = 0; palRender(); d.showModal(); $('#pal-q').focus(); }
$('#pal-q').oninput = () => { palSel = 0; palRender(); };
$('#pal-q').onkeydown = (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (palList.length) { palSel = (palSel + (e.key === 'ArrowDown' ? 1 : -1) + palList.length) % palList.length; palRender(); } }
  else if (e.key === 'Enter') { e.preventDefault(); palRun(palSel); }
  else if (e.key === 'Escape') { e.preventDefault(); $('#palette').close(); } // a search field would only clear itself
};
$('#pal-list').onclick = (e) => { const li = e.target.closest('[data-i]'); if (li) palRun(+li.dataset.i); };
$('#palette').onclick = (e) => { if (e.target === $('#palette')) $('#palette').close(); }; // a click on the backdrop
$('#cmdk').onclick = openPalette;
if (/Mac|iPhone|iPad/.test(navigator.platform)) $('#cmdk kbd').textContent = '⌘K';
document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === '/' && !typing && !document.querySelector('dialog[open]')) { e.preventDefault(); openPalette(); }
  else if (e.key === 'Escape' && $('.app').classList.contains('nav-open')) setNav(false);
});
function provStatus(name) { return S.status.providers.find((p) => p.name === name) || { ready: false, reason: 'unknown' }; }
// short status for tight rows; the full reason is in the title
const shortReason = (r) => /not set/.test(r) ? 'no key' : /not installed/.test(r) ? 'not installed' : r.length > 22 ? r.slice(0, 20) + '…' : r;
// three kinds of worker, three icons: a CLI agent, a cloud API, a model served on this machine
const LOC_LABEL = { 'local-agent': 'local agent (CLI)', 'local-model': 'local model', 'cloud-api': 'cloud API', manual: 'you, in a web chat' };
const LOC_ICON = { 'local-agent': 'agent', 'local-model': 'server', 'cloud-api': 'cloud', manual: 'manual' };
const locOf = (n) => provStatus(n).location || (W.providers[n]?.type === 'cli' ? 'local-agent' : 'cloud-api');
const kindIcon = (n) => { const l = locOf(n); return `<span class="kind ${l}" title="${esc(LOC_LABEL[l] || l)}">${icon(LOC_ICON[l] || 'cloud')}</span>`; };
// compact status: an icon and a word or two; the full reason is in the tooltip and in the open row
function statusOf(n) {
  const p = W.providers[n], s = provStatus(n);
  if (!p) return { cls: 'bad', label: 'unknown', why: 'Not in your config' };
  if (!p.enabled) return { cls: '', ic: 'off', label: 'off', why: 'Switched off' };
  if (s.cooling) return { cls: 'warn', label: 'cooling down', why: s.reason };
  if (s.optional) return { cls: 'warn', label: 'add key', why: s.reason };
  if (s.ready) return { cls: 'ok', label: 'ready', why: 'Ready' };
  return { cls: 'bad', label: shortReason(s.reason || 'not ready'), why: s.reason || 'not ready' };
}
const statusTag = (n) => { const x = statusOf(n); return `<span class="st ${x.cls}" title="${esc(x.why)}">${icon(x.ic || x.cls)}${esc(x.label)}</span>`; };
function copyBtn(text) { return `<button class="btn small copy" data-copy="${esc(text)}" title="Copy">${icon('copy')}</button>`; }
function cmd(text) { return `<pre class="cmd">${esc(text)}${copyBtn(text)}</pre>`; }
function bindCopy() { document.querySelectorAll('[data-copy]').forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(b.dataset.copy).then(() => toast(b.dataset.copied || 'Copied'), () => toast('Copy failed')); }); }
// a copy button for a value shown shortened (paths): copies the full value
function copyIcon(text, done = 'Copied', label = 'Copy') { return `<button class="btn icon ghost copyi" data-copy="${esc(text)}" data-copied="${esc(done)}" title="${esc(label)}" aria-label="${esc(label)}">${icon('copy')}</button>`; }

let lessonsData = null, rulesData = null, statsData = null, guardData = null; // V3: same actions as the CLI and MCP
// Skills page: the library, which skill's editor is open, unsaved edits, and a delete waiting for its confirm
let skillsData = null, skNew = false, skOpen = null, skRm = null; const skDraft = {};
let skGh = null; // the From GitHub panel: { url, busy: 'find'|'install'|null, found, pick: Set of skill paths, scope }
function loadSkills() { api('GET', '/api/skills').then((d) => { skillsData = d; if (tab === 'skills') render(); }, (e) => { toast(e.message); skillsData = { skills: [], dirs: { global: '', project: '' } }; if (tab === 'skills') render(); }); }
const syncNote = (r) => { if (!r) return ''; const n = r.added.length + r.updated.length + r.removed.length; return n ? ` · agents' copies: ${r.added.length} added, ${r.updated.length} updated, ${r.removed.length} removed` : ''; };
async function skillsCall(path, body, done) { try { skillsData = await api('POST', path, body); render(); toast(done + syncNote(skillsData.sync), 4000); return true; } catch (e) { toast(e.message, 5000); return false; } }
function loadLessons() { Promise.all([api('GET', '/api/lessons'), api('GET', '/api/rules')]).then(([l, r]) => { lessonsData = l; rulesData = r; if (tab === 'lessons') render(); }, (e) => toast(e.message)); }
function loadOverviewExtras() { Promise.all([api('GET', '/api/stats'), api('GET', '/api/guard')]).then(([st, g]) => { statsData = st; guardData = g; if (tab === 'overview') render(); }, () => { statsData = statsData || {}; guardData = guardData || {}; }); }
let runsAt = 0;
const RUN_PAGES = ['runs', 'overview', 'batches'];
// a background refresh redraws only when the data changed, so nothing on the page moves while you read it
function loadRuns() { runsAt = Date.now(); api('GET', '/api/runs').then((d) => { const same = JSON.stringify(d) === JSON.stringify(runsData); runsData = d; if (!same && RUN_PAGES.includes(tab) && !runOpen) render(); }, (e) => toast(e.message)); }
// keep the Runs page current while it is open (runs started from the terminal show up on their own):
// every 2s while a run is going, so its step stays current; every 5s otherwise; at once when you come back to the tab
const runsShown = () => RUN_PAGES.includes(tab) && !runOpen && document.visibilityState === 'visible';
// the open run page too: every 2s while it runs, every 5s after (a recheck from the terminal or cron changes it)
let runAt = 0;
const runShown = () => tab === 'runs' && runOpen && document.visibilityState === 'visible';
setInterval(() => {
  if (runsShown() && (runsData?.runs?.some((r) => r.state === 'running') || Date.now() - runsAt >= 5000)) loadRuns();
  if (runShown() && runDet && (runDet.state === 'running' || Date.now() - runAt >= 5000)) fetchRun(runOpen, { quiet: true });
}, 2000);
document.addEventListener('visibilitychange', () => { if (runsShown()) loadRuns(); if (runShown()) fetchRun(runOpen, { quiet: true }); });
let recheckBusy = null; // which runs are being checked again: [] = every failed one
async function recheck(ids = []) {
  recheckBusy = ids; render();
  try {
    const { rows } = await api('POST', '/api/recheck', { ids });
    const pass = rows.filter((r) => r.after === 'PASS').length, fail = rows.filter((r) => r.after === 'FAIL').length, skip = rows.filter((r) => r.skipped).length;
    toast(rows.length ? `Verify run again: ${pass} pass, ${fail} still fail${skip ? `, ${skip} skipped (${rows.find((r) => r.skipped).skipped})` : ''}` : 'No run with a failed verify to check again', 6000);
  } catch (e) { toast(e.message); }
  recheckBusy = null;
  if (runOpen) { runDet = null; fetchRun(runOpen); }
  loadRuns();
}
const elapsed = (iso) => { const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// a running step's timer: ticks every second in place, so the page itself only redraws when the run's data changes
const ticker = (iso) => `<span data-since="${esc(iso)}">${elapsed(iso)}</span>`;
setInterval(() => document.querySelectorAll('[data-since]').forEach((el) => { el.textContent = elapsed(el.dataset.since); }), 1000);
function openRun(id) {
  runOpen = id; runDet = null;
  const h = new URLSearchParams(location.hash.slice(1)); if (id) { h.set('run', id); h.set('p', 'runs'); tab = 'runs'; } else h.delete('run');
  history.pushState(null, '', `#${h}`);
  render();
}
let runFetching = null;
// quiet: a background refresh. It redraws only when something changed, and a failed one leaves the page as it is.
function fetchRun(id, { quiet = false } = {}) {
  if (runFetching === id) return;
  runFetching = id; runAt = Date.now();
  api('GET', `/api/run?id=${encodeURIComponent(id)}`).then((d) => {
    runFetching = null;
    if (runOpen !== id || (quiet && JSON.stringify(d) === JSON.stringify(runDet))) return;
    runDet = d; if (tab === 'runs') render();
  }, (e) => { runFetching = null; if (quiet) return; toast(e.message); runOpen = null; render(); });
}
function overviewExtras() {
  if (!statsData || !guardData) { loadOverviewExtras(); return ''; }
  const q = statsData.quality, g = guardData;
  const quality = q ? `<div class="card stat"><div class="l" title="Done with one worker, no hand-off or retry (sanchalak stats)">Accepted first try (${q.days} days)</div><div class="n">${q.writeTasks ? `${q.firstTryRate}%` : '–'}</div><div class="note">${q.writeTasks ? `${q.firstTry} of ${q.writeTasks} write tasks · alpha gate: ${esc(q.gate)}` : 'no write tasks yet'}</div></div>` : '';
  const guard = g.controller ? `<div class="card stat"><div class="l" title="sanchalak guard">Push guard</div><div class="n" style="font-size:16px">${!g.supported ? 'not available' : g.on ? 'on' : 'off'}</div><div class="note">${g.supported ? `blocks the controller's git push while the last verify failed (commits are fine) · last verify: ${g.lastVerify ? esc(g.lastVerify.status) : 'none'}` : 'only Claude Code and Antigravity'}</div>${g.supported ? `<button class="btn small" id="guard-toggle" style="margin-top:6px">${g.on ? 'Turn off' : 'Turn on'}</button>` : ''}</div>` : '';
  // failure causes (this project's runs, then worker attempts everywhere) and the weekly first-try trend
  const f = statsData.failures || {};
  const causes = (f.causes || []).slice(0, 4), kinds = (f.attempts || []).slice(0, 3);
  const why = causes.length || kinds.length ? `<div class="card"><h2>Why work failed (${f.days} days)</h2>
    ${causes.length ? `<table><tr><th>Runs not done</th><th>How many</th></tr>${causes.map((c) => `<tr><td>${esc(c.cause)}</td><td>${c.count}</td></tr>`).join('')}</table>` : '<p class="note">Every run in this project ended done.</p>'}
    ${kinds.length ? `<p class="note" style="margin-top:8px">Failed worker attempts (all projects): ${kinds.map((k) => `${esc(k.kind)} <b>${k.count}</b>`).join(' · ')}. Details: <span class="mono">sanchalak stats --failures</span></p>` : ''}</div>` : '';
  const tr = statsData.trend || [];
  const trend = tr.some((w) => w.writeTasks) ? `<div class="card"><h2>Accepted first try, by week</h2><div class="trend">${tr.map((w) => `<div class="tw" title="${esc(`week of ${w.week}: ${w.writeTasks ? `${w.firstTry} of ${w.writeTasks} write tasks` : 'no write tasks'}`)}">
      <div class="tbar"><span style="height:${w.rate ?? 0}%" class="${w.rate == null ? '' : w.rate >= 70 ? 'ok' : 'low'}"></span></div><b>${w.rate == null ? '–' : `${w.rate}%`}</b><span class="note">${esc(w.week.slice(5))}</span></div>`).join('')}</div>
    <p class="note">The alpha gate is 70% or more over at least 10 write tasks. Hover a week for its numbers.</p></div>` : '';
  return `${quality || guard ? `<div class="grid">${quality}${guard}</div>` : ''}${why}${trend}`;
}
// Quota and Free models: the same data as `sanchalak quota` and `sanchalak free`
let quotaData = null, freeData = null;
function loadQuota() { Promise.all([api('GET', '/api/quota'), api('GET', '/api/free')]).then(([q, f]) => { quotaData = q.quota; freeData = f.rows; if (tab === 'quota' || tab === 'free') render(); }, (e) => { quotaData ||= {}; freeData ||= []; toast(e.message); if (tab === 'quota' || tab === 'free') render(); }); }
const human = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : String(n));
const inWords = (ms) => { if (!(ms > 0)) return 'now'; const m = Math.ceil(ms / 60000); if (m < 60) return `${m}m`; const h = Math.round(m / 60); return h < 48 ? `${h}h` : `${Math.round(h / 24)} days`; };
const PER = { minute: 'per minute', hour: 'per hour', '5h': 'per 5 hours', day: 'per day', week: 'per week', month: 'per month' };
const TRAINS = { true: ['bad', 'trains on prompts'], may: ['warn', 'may train on prompts'], false: ['ok', 'no training on prompts'] };
const trainsPill = (t) => { const [c, l] = TRAINS[String(t)] || ['', 'data use unknown']; return `<span class="pill ${c}">${l}</span>`; };
const limitText = (l) => `${l.requests ? `${human(l.requests)} requests` : `${human(l.tokens)} tokens`} ${PER[l.per] || `per ${l.per}`}${l.when ? ` (${l.when})` : ''}`;
// a run's result as a pill, the same on Runs, Overview and Batches
const result = (r) => ({
  running: `<span class="pill warn">running</span>${r.step ? `<div class="note">${esc(r.step)} · ${ticker(r.since)}${r.limitMs ? ` of ${Math.round(r.limitMs / 60000)} min` : ''}</div>` : ''}`,
  done: r.validated === false ? '<span class="pill warn" title="A required check did not pass">not validated</span>' : '<span class="pill ok" title="Every required check passed">done</span>',
  partial: `<span class="pill warn" title="${esc(r.status || 'the worker did only part of the task')}">partial</span>`,
  'verify-failed': '<span class="pill bad" title="The worker finished, but verify fails">verify failed</span>',
  'out-of-scope': `<span class="pill warn" title="${esc('Changed files the task does not list: ' + (r.outside || []).join(', '))}">out of scope</span>`,
  unverified: '<span class="pill warn" title="The worker wrote code, but no verify ran, so nothing proves it works. Set a verify command (sanchalak init --verify)">unverified</span>',
  waiting: '<span class="pill warn" title="Waiting for your answer from a web chat: open the run to copy the prompt and paste the answer">waiting for you</span>',
  stopped: `<span class="pill" title="${esc(`No result: the run was killed or crashed${r.lastActivity ? `; last activity ${new Date(r.lastActivity).toLocaleString()}` : ''}`)}">stopped</span>`,
  answered: '<span class="pill" title="Your answer was imported as a new run">answered</span>',
}[r.state] || '<span class="pill bad">failed</span>');
const GATE_PILL = { pass: 'ok', fail: 'bad', missing: 'bad', waived: 'warn', off: 'warn', skipped: '', unknown: 'warn', waiting: 'warn' };
function runPage() {
  const back = '<button class="btn small" id="run-back">← All runs</button>';
  if (!runDet) { fetchRun(runOpen); return `<div class="head">${back}<h1>Run</h1></div><div class="skel-grid" aria-busy="true"><div class="skel b"></div><div class="skel b"></div><div class="skel b"></div></div><div class="skel t" style="margin-top:16px"></div>`; }
  const d = runDet;
  if (d.state === 'stopped') return `<div class="head">${back}<h1>${esc(d.role)}${d.task ? ` · ${esc(d.task)}` : ''}</h1>
    <p class="sub"><span class="mono">${esc(d.id)}</span> · <span class="pill">stopped</span>${d.startedAt ? ` · started ${esc(new Date(d.startedAt).toLocaleString())}` : ''}</p></div>
    <div class="card"><h2>This run never finished</h2><p>It left no result, and nothing in its folder has changed since ${esc(d.lastActivity ? new Date(d.lastActivity).toLocaleString() : 'it started')}, so its process was killed or crashed${d.step ? ` while on <b>${esc(d.step)}</b>` : ''}.</p>
      <p class="note">Nothing was merged. Run the task again if you still need it${d.task ? `: <span class="mono">sanchalak ${esc(d.role)} --plan ${esc(d.plan || 'docs/plan/<f>.md')} --task ${esc(d.task)}</span>` : ''}. Its folder is <span class="mono">.sanchalak/runs/${esc(d.id)}</span>.</p></div>
    ${(d.output || []).map((o) => `<div class="card"><h2>${esc(o.worker)}: last output</h2><pre class="cmd live-out" style="max-height:480px">${esc(o.text || '(nothing printed)')}</pre></div>`).join('')}`;
  if (d.state === 'running') return `<div class="head">${back}<h1>${esc(d.role)}${d.task ? ` · ${esc(d.task)}` : ''}</h1>
    <p class="sub"><span class="mono">${esc(d.id)}</span> · <span class="pill warn">running</span>${d.startedAt ? ` · started ${esc(new Date(d.startedAt).toLocaleString())}` : ''}</p></div>
    <div class="card"><h2>Now</h2><p><b>${esc(d.step || 'working')}</b> · ${ticker(d.since || d.startedAt)}${d.limitMs ? ` <span class="note">of ${Math.round(d.limitMs / 60000)} min</span>` : ''}</p>
      <p class="note">This page follows the run. The checks, attempts, report and diff appear here when it finishes.</p></div>
    ${(d.output || []).map((o) => `<div class="card"><h2>${esc(o.worker)}: output so far <span class="note">(updated ${ticker(o.at)} ago)</span></h2>
      <pre class="cmd live-out" style="max-height:480px">${esc(o.text || '(nothing printed yet)')}</pre></div>`).join('')
      || `<p class="note">${/is working/.test(d.step || '') ? 'This worker prints nothing until it finishes (API providers answer in one reply), or hasn\'t printed anything yet.' : ''}</p>`}`;
  const det = (title, body, open = false) => body ? `<details class="card" ${open ? 'open' : ''}><summary><b>${title}</b></summary><pre class="cmd" style="max-height:480px">${esc(body)}</pre></details>` : '';
  const next = d.branch && !d.merged ? [`sanchalak diff ${d.branch}`, `git merge --no-ff ${d.branch}`, `sanchalak worktree rm ${d.worktreeId}`, `sanchalak worktree rm ${d.worktreeId} --force`] : [];
  return `<div class="head">${back}<h1>${esc(d.role)}${d.task ? ` · ${esc(d.task)}` : ''}</h1>
    <p class="sub"><span class="mono">${esc(d.id)}</span>${d.plan ? ` · plan <span class="mono">${esc(d.plan)}</span>` : ''} · ${d.validated ? '<span class="pill ok">validated: every required check passed</span>' : '<span class="pill bad">not validated</span>'} · result <b>${esc(d.state)}</b></p></div>
    <div class="card"><div class="row"><h2 style="margin:0">Checks</h2><span class="spacer"></span>${d.canRecheck ? `<button class="btn small" id="run-recheck" ${recheckBusy ? 'disabled' : ''} title="Check out this run's commit again and run its verify command (sanchalak runs recheck ${esc(d.id)})">${recheckBusy ? 'Running verify…' : '↻ Run verify again'}</button>` : ''}</div>
      <p class="note">A run counts as done only when every required check passes (or was waived on purpose). Info rows don't decide it.</p>
      <table><tr><th>Check</th><th>Result</th><th>Evidence</th></tr>${d.gates.map((g) => `<tr><td>${esc(g.label)}${g.required ? '' : ' <span class="note">(info)</span>'}</td>
        <td><span class="pill ${GATE_PILL[g.status] ?? ''}">${esc(g.status)}</span></td>
        <td>${esc(g.evidence || '')}${g.seconds != null ? ` <span class="note">(${g.seconds}s)</span>` : ''}${g.log && d.logs[g.id] ? `<details><summary class="note">log: <span class="mono">${esc(g.log)}</span></summary><pre class="cmd">${esc(d.logs[g.id])}</pre></details>` : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h2>Attempts</h2><table><tr><th>Worker</th><th>Result</th><th>Time</th><th>Tokens in / out</th><th>What to do</th></tr>${d.attempts.map((a) => `<tr>
      <td><b>${esc(a.provider)}</b>${a.model ? `<div class="note mono">${esc(a.model)}</div>` : ''}</td>
      <td>${a.ok ? '<span class="pill ok">ok</span>' : a.reason === 'cancelled' ? '<span class="pill" title="Another attempt passed first, so this one was stopped">stopped</span><div class="note">another attempt won</div>' :`<span class="pill ${a.skipped ? '' : /^waiting/.test(a.reason) ? 'warn' : 'bad'}">${esc(a.skipped ? 'skipped' : /^waiting/.test(a.reason) ? 'waiting' : 'failed')}</span><div class="note">${esc(a.reason)}</div>`}</td>
      <td>${a.seconds != null ? `${a.seconds}s` : ''}</td><td>${a.tokens ? `${(a.tokens.input || 0).toLocaleString()} / ${(a.tokens.output || 0).toLocaleString()}` : '–'}</td>
      <td class="note">${esc(a.next || '')}</td></tr>`).join('')}</table>
      ${d.warnings.length ? d.warnings.map((w) => `<div class="note">⚠ ${esc(w)}</div>`).join('') : ''}</div>
    ${d.waiting && !d.waiting.importedAs ? `<div class="card"><h2>Waiting for your answer</h2><p class="note">Paste this prompt (${d.waiting.chars} characters) into any web chat (DeepSeek, Kimi, Qwen, Gemini, ChatGPT…), then paste its whole answer below. sanchalak applies and checks it like any worker's; it never opens the chat itself.</p>
      <div class="row"><button class="btn small" id="mw-copy">${icon('copy')} Copy prompt</button><span class="note mono">${esc(d.waiting.prompt)}</span></div>
      <textarea id="mw-answer" rows="10" style="width:100%;margin-top:8px;font-family:var(--mono);font-size:12.5px" placeholder="Paste the chat's answer here"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn primary" id="mw-import">Import the answer</button><span class="note">Same as <span class="mono">sanchalak import ${esc(d.id)} answer.md</span></span></div></div>` : d.waiting?.importedAs ? `<div class="card"><h2>Answered</h2><p class="note">Your answer was imported as <a href="#" data-run="${esc(d.waiting.importedAs)}">run ${esc(d.waiting.importedAs)}</a>.</p></div>` : ''}
    ${d.merged ? `<div class="card"><h2>Merged</h2><p class="note">Merged into <span class="mono">${esc(d.mergedInto || 'the current branch')}</span>: nothing left to merge or remove.</p></div>` : ''}
    ${next.length ? `<div class="card"><h2>Next</h2><p class="note">Review the diff, then merge it, or discard the branch. Run these in the project.</p>${cmd(next[0])}${cmd(next[1])}${cmd(next[2])}<p class="note">Discard instead:</p>${cmd(next[3])}</div>` : ''}
    ${d.changed.length ? `<div class="card"><h2>Files changed</h2><div class="mono">${d.changed.map(esc).join('<br>')}</div></div>` : ''}
    ${det('Report', d.report, true)}${det('Diff', d.diff)}`;
}

const GCATS = [['all', 'All'], ['free', 'Free'], ['aggregator', 'Gateways'], ['frontier', 'Model makers'], ['fast', 'Fast hosts'], ['cloud', 'Cloud'], ['local', 'Local']];
const gMatch = (c) => (gFilter.cat === 'all' || c.category === gFilter.cat || (gFilter.cat === 'free' && !!c.free))
  && (!gFilter.q || `${c.id} ${c.label} ${c.about} ${c.free || ''}`.toLowerCase().includes(gFilter.q.toLowerCase()));
function gallery() {
  const card = (c) => `<div class="gcard" data-gid="${esc(c.id)}" ${gMatch(c) ? '' : 'hidden'}>
      <div class="prov-head"><b>${esc(c.label)}</b>${c.enabled ? '<span class="pill ok">on</span>' : c.added ? '<span class="pill">off</span>' : ''}<span class="spacer"></span>
        <a class="note" href="${GUIDE(c.id)}" target="_blank" rel="noopener">guide</a></div>
      <p class="note">${esc(c.about)}</p>
      ${c.free ? `<p class="note"><b>Free:</b> ${esc(c.free.replace(/^Free:\s*/i, ''))}</p>` : ''}
      ${c.privacy ? `<p class="note warn">${esc(c.privacy)}</p>` : ''}
      <div class="row" style="margin-top:auto;padding-top:4px">${c.enabled ? '<span class="note">On: see Your providers.</span>' : `<button class="btn small" data-gadd="${esc(c.id)}">${c.added ? 'Enable' : 'Add'}</button>`}</div>
    </div>`;
  // added first, then what runs on this machine, then everything else: one heading each instead of one long grid
  const secs = [['added', 'Added', 'already in your config', (c) => c.added],
    ['local', 'Local models', 'run on this machine; nothing leaves it', (c) => !c.added && c.category === 'local'],
    ['catalog', 'Catalog', 'cloud APIs, gateways and model makers', (c) => !c.added && c.category !== 'local']];
  const open = gOpen && S.catalog.find((c) => c.id === gOpen);
  return `<div class="card"><h2>Add a provider <span class="note">${S.catalog.length} available, ${S.catalog.filter((c) => c.free).length} with a free tier</span></h2>
    <div class="row" style="gap:10px;flex-wrap:wrap"><input type="search" id="g-q" placeholder="Search: groq, coding, free…" value="${esc(gFilter.q)}" style="max-width:280px" aria-label="Search providers">
      <div class="chips">${GCATS.map(([k, l]) => `<button class="chip ${gFilter.cat === k ? 'on' : ''}" data-gcat="${k}" aria-pressed="${gFilter.cat === k}">${l}</button>`).join('')}</div><span class="note" id="g-count">${S.catalog.filter(gMatch).length} shown</span></div>
    ${secs.map(([k, l, d, f]) => { const list = S.catalog.filter(f); return list.length ? `<div class="galsec" data-gsec="${k}" ${list.some(gMatch) ? '' : 'hidden'}><h3 class="sec">${l} <span class="note">${d}</span></h3><div class="gal">${list.map(card).join('')}</div></div>` : ''; }).join('')}
    <p class="note" id="g-none" style="margin-top:12px" ${S.catalog.some(gMatch) ? 'hidden' : ''}>Nothing matches. Any OpenAI-compatible endpoint works: add it as a custom provider below.</p>
    <details class="more" style="margin-top:16px"><summary>${icon('plus')} Custom provider (any OpenAI-compatible endpoint or another CLI agent)</summary>
      <div class="fields"><div><label class="f" for="np-name">Name</label><input type="text" id="np-name" placeholder="e.g. company-gateway"></div>
      <div><label class="f" for="np-type">Type</label><select id="np-type"><option value="openai">OpenAI-compatible API</option><option value="anthropic">Anthropic API</option><option value="cli">CLI agent</option></select></div>
      <div><label class="f" for="np-base">Base URL / CLI preset</label><input type="text" id="np-base" placeholder="https://api.example.com/v1  or  codex, grok, aider…"></div>
      <div><label class="f" for="np-key">API key env var</label><input type="text" id="np-key" placeholder="EXAMPLE_API_KEY"></div>
      <div><label class="f" for="np-model">Model</label><input type="text" id="np-model"></div></div>
      <div class="row" style="margin-top:10px"><button class="btn" id="np-add">Add</button></div></details></div>
    ${open ? addDialog(open) : ''}`;
}
// the add form opens in a dialog, so the card grid never reflows around it
function addDialog(c) {
  return `<dialog id="g-dlg" class="wide" aria-labelledby="g-dlg-t"><div class="dlg-b">
      <div class="prov-head"><h2 id="g-dlg-t" style="margin:0">${c.added ? 'Enable' : 'Add'} ${esc(c.label)}</h2><span class="spacer"></span><a class="note" href="${GUIDE(c.id)}" target="_blank" rel="noopener">guide</a></div>
      <p class="note">${esc(c.about)}</p>
      ${c.free ? `<p class="note"><b>Free:</b> ${esc(c.free.replace(/^Free:\s*/i, ''))}</p>` : ''}
      ${c.privacy ? `<p class="note" style="color:var(--warn)">${esc(c.privacy)}</p>` : ''}
      <div class="fields" style="grid-template-columns:1fr">
        ${c.apiKeyEnv && !c.keySet ? `<div><label class="f" for="g-key">${esc(c.apiKeyEnv)}${c.apiKeyOptional ? ' (optional: higher limits)' : ''} · <a href="${esc(c.keyUrl)}" target="_blank" rel="noopener">get a key</a>${c.referral ? ` <span class="note" title="This sign-up link carries a referral code from sanchalak's maintainer. Signing up without it works the same.">(referral · <a href="${esc(c.referral)}" target="_blank" rel="noopener">plain link</a>)</span>` : ''}</label><input type="text" class="secret" autocomplete="off" spellcheck="false" autocapitalize="off" data-1p-ignore data-lpignore="true" data-bwignore="true" data-form-type="other" id="g-key" placeholder="${c.apiKeyOptional ? 'optional: paste key' : 'paste key'}"></div>` : `<div class="note">${c.apiKeyEnv ? `${esc(c.apiKeyEnv)} is set.` : 'No key needed.'}</div>`}
        ${c.fields.map((f) => `<div><label class="f">${esc(f.replaceAll('_', ' ').toLowerCase())}</label><input type="text" data-gfield="${esc(f)}"></div>`).join('')}
      </div>
      <p class="note" style="margin-top:12px">Saved to ${$('#scope')?.value === 'project' ? 'this project' : 'global config'} and added to the docs, test, review and ask roles. The key goes to the secrets file, not the config.</p></div>
    <div class="dlg-f"><button class="btn" data-gclose>Cancel</button><button class="btn primary" data-gsave="${esc(c.id)}">Add and enable</button></div></dialog>`;
}
// local model servers found on this machine: one line each, with Enable when there is a chat model
function localBanner() {
  loadLocal();
  const seen = (localInfo || []).filter((l) => l.running || l.installed);
  if (!seen.length) return '';
  return `<h3 class="sec">Local models on this machine</h3><div class="card"><p class="note" style="margin:0">Free and private: nothing leaves this machine.</p>
    ${seen.map((l) => { const name = Object.entries(W.providers).find(([, p]) => p.catalog === l.id)?.[0] || l.id; const p = W.providers[name]; const on = p?.enabled && l.models.includes(p.model);
      return `<div class="row" style="margin-top:10px"><span class="kind local-model">${icon('server')}</span><b>${esc(l.label)}</b>
        <span class="note">${l.running ? `${l.models.length} model${l.models.length === 1 ? '' : 's'}${l.best ? ` · best for code: <span class="mono">${esc(l.best)}</span>` : ''}` : 'installed, not running'}</span><span class="spacer"></span>
        ${on ? `<span class="pill ok">on · ${esc(p.model)}</span>` : l.running && l.best ? `<button class="btn small primary" data-local="${esc(l.id)}|${esc(l.best)}">Enable</button>` : ''}</div>
        ${l.next ? `<div class="note" style="margin-left:38px">${esc(l.next.split(': ')[0])}: ${cmd(l.next.split(': ').slice(1).join(': '))}</div>` : ''}`; }).join('')}</div>`;
}

function applyGalleryFilter() {
  document.querySelectorAll('[data-gid]').forEach((el) => { el.hidden = !gMatch(S.catalog.find((c) => c.id === el.dataset.gid)); });
  document.querySelectorAll('[data-gsec]').forEach((el) => { el.hidden = !el.querySelector('.gcard:not([hidden])'); });
  document.querySelectorAll('[data-gcat]').forEach((b) => { b.classList.toggle('on', b.dataset.gcat === gFilter.cat); b.setAttribute('aria-pressed', String(b.dataset.gcat === gFilter.cat)); });
  const none = $('#g-none'); if (none) none.hidden = S.catalog.some(gMatch);
  const n = $('#g-count'); if (n) n.textContent = `${S.catalog.filter(gMatch).length} shown`;
}

// a small people icon on CLIs that can hold several logins; the count shows once there is more than one
function accountsBadge(n) {
  if (!accountsData) loadAccounts(); // the count needs the list, even while the row is closed
  const k = (accountsData?.providers?.[n] || []).length;
  const tip = `Supports several accounts: add them under Accounts, and sanchalak switches to the next one when one runs out${k > 1 ? ` (${k} accounts now)` : ''}`;
  return `<span class="pill" style="gap:3px;padding:1px 6px" title="${esc(tip)}" aria-label="${esc(tip)}">${icon('users')}${k > 1 ? k : ''}</span>`;
}
function accountPill(a) {
  const [cls, text] = { ready: ['ok', 'ready'], cooling: ['warn', `cooling down until ${new Date(a.until).toLocaleString()}`],
    'needs-sign-in': ['bad', 'needs sign-in'], disabled: ['', 'off'], unchecked: ['warn', 'not checked'] }[a.state] || ['', a.state];
  return `<span class="pill ${cls}" title="${esc(a.reason || '')}">${esc(text)}</span>`;
}
function accountsBlock(n) {
  const rows = accountsData?.providers?.[n];
  if (!rows) { loadAccounts(); return `<div class="card" style="margin-top:12px;padding:12px"><h3>Accounts</h3><p class="note">Loading accounts…</p></div>`; }
  return `<div class="card" style="margin-top:12px;padding:12px"><h3>Accounts</h3>
    <p class="note">Accounts share this CLI: when one runs out of quota the next in order takes over. <b>default</b> is your normal login.</p>
    ${rows.length ? `<table><tr><th>Label</th><th>State</th><th></th></tr>${rows.map((a, i) => {
      return `<tr><td><b>${esc(a.label)}</b>${a.label === 'default' ? ' <span class="note">normal login</span>' : ''}</td>
        <td>${accountPill(a)}${a.state === 'cooling' && a.reason ? `<div class="note">${esc(a.reason)}</div>` : ''}</td>
        <td style="text-align:right;white-space:nowrap"><label class="switch" style="display:inline-block;vertical-align:middle;margin-right:6px" title="${a.enabled ? 'On' : 'Off'}"><input type="checkbox" data-account-on="${esc(n)}|${esc(a.label)}" ${a.enabled ? 'checked' : ''} aria-label="Enable ${esc(a.label)}"><span></span></label>
          <button class="btn icon ghost small" data-account-mv="${esc(n)}|${i}|-1" ${i ? '' : 'disabled'} aria-label="Move up">${icon('up')}</button>
          <button class="btn icon ghost small" data-account-mv="${esc(n)}|${i}|1" ${i < rows.length - 1 ? '' : 'disabled'} aria-label="Move down">${icon('down')}</button>
          ${a.label !== 'default' && (a.state === 'unchecked' || a.state === 'needs-sign-in') ? `<button class="btn small primary" data-account-signin="${esc(n)}|${esc(a.label)}">Sign in</button>` : ''}
          <button class="btn small" data-account-check="${esc(n)}|${esc(a.label)}">Check</button>
          <button class="btn small ghost" data-account-rename="${esc(n)}|${esc(a.label)}" ${a.label === 'default' ? 'disabled' : ''}>Rename</button>
          <button class="btn small ghost" data-account-rm="${esc(n)}|${esc(a.label)}" ${a.label === 'default' ? 'disabled' : ''}>Remove</button></td></tr>`;
    }).join('')}</table>` : '<p class="note">No accounts yet: runs use your normal login.</p>'}
    <div class="row" style="margin-top:10px"><input type="text" id="account-label-${esc(n)}" placeholder="Account label" style="max-width:220px"><button class="btn small" data-account-add="${esc(n)}">${icon('plus')} Add account</button></div></div>`;
}

// Overview: what needs doing, most urgent first, each with the button that fixes it. [level, html, action html]
function issues() {
  const st = S.status, runs = runsData?.runs || [], out = [];
  const act = (label, page) => `<button class="btn small" data-goto="${page}">${label}</button>`;
  const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`;
  if (S.errors.length) out.push(['bad', `Config problems: ${S.errors.map(esc).join('; ')}`, act('Open settings', 'settings')]);
  if (!S.inRepo) out.push(['warn', 'This folder isn\'t a git repository, so roles that edit files (build, fix, test, docs) can\'t run here.', '']);
  else if (!S.hasProjectConfig) out.push(['warn', 'This project isn\'t set up yet: no AGENTS.md rules, controller commands or plan template.', act('Set up', 'settings')]);
  if (!st.verify) out.push(['warn', 'No verify command, so nothing proves a worker\'s code works.', act('Set one', 'settings')]);
  const down = st.providers.filter((p) => p.enabled && !p.ready && !p.optional);
  if (down.length) out.push(['warn', `${many(down.length, 'enabled worker')} not ready: ${down.map((p) => `<b>${esc(p.name)}</b> (${esc(shortReason(p.reason || ''))})`).join(', ')}.`, act('Fix in Providers', 'providers')]);
  const opt = st.providers.filter((p) => p.enabled && p.optional && !p.ready);
  if (opt.length) out.push(['info', `${many(opt.length, 'optional worker')} would start working with a key: ${opt.map((p) => esc(p.name)).join(', ')}.`, act('Add a key', 'keys')]);
  for (const r of runs.filter((x) => x.state === 'waiting').slice(0, 3)) out.push(['warn', `<b>${esc(r.task || r.role)}</b> is waiting for an answer you paste from a web chat.`, `<button class="btn small" data-run="${esc(r.id)}">Open</button>`]);
  const failed = runs.filter((r) => r.verify === 'FAIL').length;
  if (failed) out.push(['bad', `${many(failed, 'recent run')} failed verify.`, act('Review runs', 'runs')]);
  for (const [n, c] of Object.entries(S.cooldowns)) out.push(['info', `<b>${esc(n)}</b> is rate-limited until ${esc(new Date(c.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}${c.reason ? ` (${esc(c.reason)})` : ''}; its role chains skip it until then.`, `<button class="btn small" data-clear="${esc(n)}">Clear</button>`]);
  if (st.repo?.dirty && W.settings.requireCleanTree) out.push(['info', 'Uncommitted changes: roles that edit files need a clean tree, so commit or stash first.', '']);
  return out;
}
const ago = (iso) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const QUICK = [
  ['Ask about the code (read-only)', 'sanchalak ask "Where is login handled?"'],
  ['Run one plan task', 'sanchalak build --plan docs/plan/<f>.md --task T1'],
  ['Run tasks in parallel', 'sanchalak batch --plan docs/plan/<f>.md --tasks T1,T2'],
  ['Review a worker\'s branch', 'sanchalak diff sanchalak/<id>'],
];
// First-run guide (shown on Overview until something has run): the same checks as `sanchalak setup`
function firstRun() {
  const agents = Object.values(S.presets).filter((v) => v.installed).length, keys = S.secrets.filter((x) => x.set).length;
  const ready = S.status.providers.filter((p) => p.enabled && p.ready).length;
  loadLocal(); const local = (localInfo || []).filter((l) => l.running);
  const step = (done, title, text, action = '') => `<li class="${done ? 'done' : ''}"><div class="row"><b>${title}</b>${done ? `<span class="st ok">${icon('ok')}done</span>` : ''}</div><div class="note">${text}</div>${action}</li>`;
  return `<div class="card"><span class="eyebrow">Get started</span><h2 style="margin-top:4px">Your first run in four steps</h2>
    <p class="note">Nothing has run in this project yet. ${ready ? `${ready} worker${ready === 1 ? ' is' : 's are'} already ready, so you can go straight to step 4.` : 'Set up at least one worker, then try a run.'}</p>
    <ol class="steps">
      ${step(agents > 0, 'Coding agents', agents ? `${agents} found on this machine. They edit files and run tests themselves.` : 'None found. Optional: free API models work without one.', '<a href="#" data-goto="setup">See which agents you can add</a>')}
      ${step(keys > 0, 'API keys', keys ? `${keys} key${keys === 1 ? '' : 's'} saved.` : 'kilo-free works without a key. A free key from OpenRouter, Groq or Gemini adds more capacity.', '<a href="#" data-goto="free">Free models you can add</a>')}
      ${step(local.length > 0, 'Local models (optional)', local.length ? `${local.map((l) => esc(l.label)).join(', ')} running.` : 'Run models on your own machine with Ollama: free and private.', local.length ? '' : '<a href="https://ollama.com/download" target="_blank" rel="noopener">Get Ollama</a>')}
      ${step(false, 'A test run', 'Ask a worker a question about this project. It only reads; nothing changes. Or watch a full parallel run on a throwaway project with <span class="mono">sanchalak demo</span>.', cmd('sanchalak ask "What does this project do?"'))}
    </ol></div>`;
}
// the next step for a task, as a command to copy: merge what passed, send what didn't back to its worker
function fixIt(r) {
  const btn = (c, label) => `<button class="btn small ghost" data-copy="${esc(c)}" data-copied="Copied: ${esc(c)}" title="${esc(c)}">${icon('copy')}${label}</button>`;
  if (r.state === 'done' && r.validated !== false && r.branch) return btn(`git merge --no-ff ${r.branch}`, 'Merge');
  if (r.task && ['verify-failed', 'partial', 'out-of-scope', 'unverified', 'failed'].includes(r.state)) return btn(`sanchalak retry ${r.task} --note "…"`, 'Retry');
  return '';
}
// Batches: runs that came from a plan, grouped by plan file, latest run per task (runs are newest first)
function planBoards(runs) {
  const by = new Map();
  for (const r of runs) {
    if (!r.plan) continue;
    if (!by.has(r.plan)) by.set(r.plan, { plan: r.plan, at: r.startedAt, tasks: new Map() });
    const p = by.get(r.plan), k = r.task || r.id, t = p.tasks.get(k);
    if (t) t.tries++; else p.tasks.set(k, { ...r, tries: 1 });
    if (r.startedAt && (!p.at || r.startedAt > p.at)) p.at = r.startedAt;
  }
  const good = (t) => t.state === 'done' && t.validated !== false;
  return [...by.values()].map((p) => {
    const tasks = [...p.tasks.values()].sort((a, b) => String(a.task).localeCompare(String(b.task), undefined, { numeric: true }));
    const n = (f) => tasks.filter(f).length;
    const counts = [[n((t) => t.state === 'running'), 'running', 'warn'], [n(good), 'done', 'ok'], [n((t) => t.state !== 'running' && t.state !== 'answered' && !good(t)), 'to check', 'bad']].filter(([c]) => c);
    return { ...p, tasks, counts };
  }).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}
const views = {
  playground() {
    if (playOpen) {
      const back = '<button class="btn small" id="pg-back">← All playgrounds</button>';
      if (!playDet || playDet.id !== playOpen) return `<div class="head">${back}<h1>Playground</h1></div><div class="skel t" aria-busy="true"></div>`;
      const p = playDet;
      return `<div class="head">${back}<h1>${esc(p.task)}</h1><p class="sub"><span class="mono">${esc(p.id)}</span> · role <b>${esc(p.role)}</b> · <span class="pill ${p.state === 'done' ? 'ok' : p.state === 'failed' ? 'bad' : 'warn'}">${esc(p.state)}</span></p></div>
        <div class="card"><h2>Providers</h2><table><tr><th>Provider</th><th>State</th><th>Outcome</th><th>Verify</th><th>Files</th><th>Time</th><th>Cost</th><th>Branch</th><th>Details</th></tr>${p.providers.map((x) => { const s = x.summary || {}; const tried = (s.attempts || []).filter((a) => !a.skipped); const secs = tried.reduce((n, a) => n + (a.seconds || 0), 0); const cost = tried.reduce((n, a) => n + (a.cost || 0), 0); return `<tr><td><b>${esc(x.provider)}</b></td><td><span class="pill ${x.state === 'done' ? 'ok' : x.state === 'failed' ? 'bad' : 'warn'}">${esc(x.state)}</span></td><td>${esc(s.outcome || '–')}</td><td>${esc(s.verify?.status || '–')}</td><td>${esc(s.changed?.length ?? '–')}</td><td>${secs ? `${Math.round(secs)}s` : '–'}</td><td>${cost ? `$${cost.toFixed(4)}` : '–'}</td><td class="mono">${esc(s.worktree?.branch || '–')}</td><td>${x.error ? `<span class="note">${esc(x.error)}</span>` : x.diff?.text ? `<details><summary class="note">diff (${esc(typeof x.diff.files === 'number' ? x.diff.files : x.diff.files?.length || 0)} files)</summary><pre class="cmd">${esc(x.diff.text)}</pre></details>` : '<span class="note">–</span>'}</td></tr>`; }).join('')}</table>${p.state === 'done' || p.state === 'failed' ? '<p class="note">Merge a result you like with <span class="mono">git merge --no-ff &lt;branch&gt;</span>, as for any run.</p>' : '<p class="note">Still running: this page refreshes every few seconds.</p>'}</div>`;
    }
    const head = '<div class="head"><h1>Playground</h1><p class="sub">Run one task with several providers and compare the results.</p></div>';
    if (!playgroundData) { loadPlayground(); return `${head}<div class="skel t" aria-busy="true"></div>`; }
    const plays = playgroundData.plays || [];
    return `${head}<div class="card"><h2>Start a comparison</h2><label class="f">Task <textarea id="pg-task" rows="3"></textarea></label><div class="row"><label class="f" style="flex:1">Providers (comma separated) <input id="pg-providers" value="${esc(Object.keys(W.providers).filter((n) => W.providers[n].enabled).slice(0, 2).join(','))}"></label><label class="f">Role <input id="pg-role" value="build"></label></div><label class="f">Files (comma separated) <input id="pg-files"></label><div class="row" style="margin-top:10px"><button class="btn primary" id="pg-start">Start playground</button></div></div><div class="card"><h2>Recent playgrounds</h2>${plays.length ? `<table><tr><th>Task</th><th>Providers</th><th>State</th><th>ID</th><th></th></tr>${plays.map((p) => `<tr><td>${esc(p.task)}</td><td>${esc(p.providers.map((x) => x.provider).join(', '))}</td><td><span class="pill ${p.state === 'done' ? 'ok' : p.state === 'failed' ? 'bad' : 'warn'}">${esc(p.state)}</span></td><td class="mono">${esc(p.id)}</td><td style="text-align:right"><button class="btn small" data-play="${esc(p.id)}">Open</button></td></tr>`).join('')}</table>` : '<p class="note">No playground runs yet.</p>'}</div>`;
  },
  quota() {
    const head = '<div class="head"><h1>Quota</h1><p class="sub">How much of each enabled provider\'s free limits you have used, and when they reset. Same as <span class="mono">sanchalak quota</span>.</p></div>';
    if (!quotaData) { loadQuota(); return head + '<div class="skel t" aria-busy="true"></div>'; }
    const names = Object.keys(quotaData);
    if (!names.length) return `${head}<div class="card empty">${icon('quota')}<h2>No free limits to track yet</h2><p>None of your enabled providers has known free limits. Add a free provider and its use shows up here.</p><p><button class="btn primary" data-goto="free">${icon('free')} See free models</button></p></div>`;
    const row = (l, unit) => {
      const u = l[unit]; if (!u) return '';
      const left = unit === 'requests' ? (l.reported?.requestsLeft ?? u.left) : (l.reported?.tokensLeft ?? u.left);
      const share = u.limit ? Math.min(100, Math.round((1 - left / u.limit) * 100)) : 0;
      return `<tr><td>${esc(PER[l.per] || l.per)}${l.scope === 'model' ? ' <span class="pill">per model</span>' : ''}${l.when ? `<div class="note">${esc(l.when)}</div>` : ''}</td>
        <td class="num nowrap">${human(u.used)} / ${human(u.limit)} <span class="note">${unit}</span></td>
        <td><div class="meter" role="img" aria-label="${share}% used"><span class="${share >= 90 ? 'bad' : share >= 70 ? 'warn' : ''}" style="width:${share}%"></span></div></td>
        <td class="num">${human(left)}${l.reported ? ' <span class="pill info" title="Reported by the provider in its rate-limit headers">reported</span>' : ''}</td>
        <td>${l.resetsInMs ? `in ${inWords(l.resetsInMs)}` : '<span class="note">nothing used</span>'}</td></tr>`;
    };
    return `${head}${names.map((n) => { const s = quotaData[n]; return `<div class="card"><div class="row" style="margin-bottom:12px"><h2 style="margin:0">${esc(n)}</h2>${trainsPill(s.trains)}${s.bonus ? `<span class="pill info">bonus: ${esc(s.bonus)}</span>` : ''}<span class="spacer"></span>${s.forecast ? `<span class="note">at your pace this runs out in about <b>${inWords(s.forecast.runsOutInMs)}</b></span>` : ''}</div>
      <table><tr><th>Window</th><th class="num">Used</th><th>Share used</th><th class="num">Left</th><th>Resets</th></tr>${s.limits.map((l) => row(l, 'requests') + row(l, 'tokens')).join('')}</table></div>`; }).join('')}
      <p class="note">Counts are what sanchalak sent from this machine; a provider's own count wins when it reports one. Set your account's real limits with <span class="mono">limits</span> on a provider in the config.</p>`;
  },
  free() {
    const head = '<div class="head"><h1>Free models</h1><p class="sub">Every free route sanchalak can use, the ones you can add in one command, and free providers checked by hand. Same as <span class="mono">sanchalak free</span>.</p></div>';
    if (!freeData) { loadQuota(); return head + '<div class="skel t" aria-busy="true"></div>'; }
    const groups = [
      ['In use', freeData.filter((r) => r.enabled && r.category !== 'local')],
      ['Ready to add', freeData.filter((r) => !r.enabled && r.add && r.category !== 'local')],
      ['Run on this machine', freeData.filter((r) => r.category === 'local')],
      ['More free providers (sign up first)', freeData.filter((r) => r.category === 'directory')],
    ].filter(([, rows]) => rows.length);
    if (!groups.length) return `${head}<div class="card empty">${icon('free')}<h2>No free providers found</h2><p>The catalog didn't load. Run <span class="mono">sanchalak free</span> in a terminal to see the error.</p></div>`;
    const keyPill = (k) => `<span class="pill ${k === 'set' || k === 'not needed' ? 'ok' : k === 'needed' ? 'warn' : ''}">key: ${esc(k)}</span>`;
    return head + groups.map(([g, rows]) => `<h3 class="sec">${esc(g)} <span class="note">${rows.length}</span></h3><div class="card" style="padding:0;overflow:hidden"><table>
      <tr><th>Provider</th><th>Free limits</th><th>Data use</th><th></th></tr>
      ${rows.map((r) => `<tr><td><b>${esc(r.label)}</b> <span class="note mono">${esc(r.id)}</span><div class="row" style="margin-top:4px;gap:6px">${r.category === 'directory' ? '' : keyPill(r.key)}${r.bonus ? `<span class="pill info">${esc(r.bonus)}</span>` : ''}</div></td>
        <td>${r.limits.length ? r.limits.map((l) => `<div>${esc(limitText(l))}</div>`).join('') : `<span class="note">${esc(r.free || 'not published')}</span>`}</td>
        <td>${r.category === 'directory' ? '<span class="note">check their terms</span>' : trainsPill(r.trains)}</td>
        <td style="text-align:right">${r.add ? copyIcon(r.add, 'Command copied: run it in a terminal', `Copy: ${r.add}`) : r.signup ? `<a class="btn small" href="${esc(r.signup)}" target="_blank" rel="noopener">${icon('ext')} Sign up</a>` : ''}</td></tr>`).join('')}
      </table></div>`).join('');
  },
  skills() {
    const head = `<div class="head"><h1>Skills</h1><span class="spacer"></span><button class="btn" id="sk-gh-open">${icon('ext')} From GitHub</button><button class="btn primary" id="sk-new-open">${icon('plus')} New skill</button>
      <p class="sub">One skill library for your controller and every worker. Skills that are on are copied into <span class="mono">.claude/skills</span> and <span class="mono">.agents/skills</span> for agents, and API workers get the text of the ones that match their task.</p></div>`;
    if (!skillsData) { loadSkills(); return head + '<div class="skel t" aria-busy="true"></div>'; }
    const SCOPE = { builtin: ['built in', 'Ships with Sanchalak. Switch it off, or add a skill with the same name to override it.'], global: ['your library', 'All your projects'], project: ['this project', 'Only this project'] };
    const when = (w) => {
      const c = [w.roles && `roles <span class="mono">${esc(w.roles)}</span>`, w.files && `files <span class="mono">${esc(w.files)}</span>`, w.text && `task text <span class="mono">/${esc(w.text)}/</span>`].filter(Boolean);
      return c.length ? `Tasks matching ${c.join(' and ')}` : 'Every task';
    };
    const form = skNew ? `<div class="card"><h2>New skill</h2>
      <div class="fields">
        <div><label class="f" for="sk-name">Name</label><input id="sk-name" placeholder="php-conventions" autocomplete="off" spellcheck="false"></div>
        <div><label class="f" for="sk-scope">Save to</label><select id="sk-scope"><option value="global">Your library (all projects)</option><option value="project">This project only</option></select></div>
        <div style="grid-column:1/-1"><label class="f" for="sk-desc">What it covers and when to use it</label><input id="sk-desc" placeholder="Our PHP conventions: PSR-12, typed properties, no static helpers"></div>
        <div><label class="f" for="sk-roles">Only for roles <span class="note">(optional)</span></label><input id="sk-roles" placeholder="build, fix"></div>
        <div><label class="f" for="sk-files">Only for files <span class="note">(optional)</span></label><input id="sk-files" placeholder="**/*.php"></div>
        <div><label class="f" for="sk-text">Only when the task says <span class="note">(optional regex)</span></label><input id="sk-text" placeholder="migration|schema"></div>
      </div>
      <p class="note">Leave all three "only" fields empty to give it to every task. You write the instructions next.</p>
      <div class="row"><button class="btn primary" id="sk-create">Create and edit</button><button class="btn ghost" id="sk-new-cancel">Cancel</button></div></div>` : '';
    const have = new Set(skillsData.skills.filter((x) => x.scope !== 'builtin').map((x) => x.name));
    const gh = !skGh ? '' : `<div class="card"><h2>Install skills from GitHub</h2>
      <p class="note" style="margin-top:-4px">Paste a repository, or a link to one folder in it. Sanchalak downloads a copy, lists the skills it holds, and adds the ones you pick.</p>
      <div class="row"><input id="sk-gh-url" type="text" inputmode="url" placeholder="https://github.com/anthropics/skills" value="${esc(skGh.url)}" style="flex:1;min-width:220px" aria-label="GitHub link" spellcheck="false" autocomplete="off">
        <button class="btn" id="sk-gh-find" ${skGh.busy ? 'disabled' : ''}>${skGh.busy === 'find' ? 'Looking…' : 'Find skills'}</button><button class="btn ghost" id="sk-gh-cancel">Cancel</button></div>
      ${skGh.found ? (skGh.found.skills.length ? `<p class="note" style="margin:12px 0 6px">${skGh.found.skills.length} skill${skGh.found.skills.length === 1 ? '' : 's'} in <b>${esc(skGh.found.repo)}</b>${skGh.found.sub ? ` / <span class="mono">${esc(skGh.found.sub)}</span>` : ''}. Pick the ones to add:</p>
        <div class="ghlist">${skGh.found.skills.map((x) => `<label class="ghrow ${x.validName ? '' : 'bad'}"><input type="checkbox" data-skgh="${esc(x.path)}" ${skGh.pick.has(x.path) ? 'checked' : ''} ${x.validName ? '' : 'disabled'}>
          <span><b>${esc(x.name)}</b>${have.has(x.name) ? ' <span class="pill warn" title="Installing replaces your copy">replaces yours</span>' : ''}${x.license ? ` <span class="pill">${esc(x.license.length > 40 ? x.license.slice(0, 38) + '…' : x.license)}</span>` : ''}
            <span class="note ghdesc" title="${esc(x.description)}">${esc(x.description || 'No description')}</span>
            <span class="note mono" style="display:block">${esc(x.path || '(repository root)')}${x.otherFiles ? ` · ${x.otherFiles} other file${x.otherFiles === 1 ? '' : 's'}` : ''}${x.validName ? '' : ' · name not allowed (lowercase letters, digits and dashes)'}</span></span></label>`).join('')}</div>
        <div class="callout" style="margin:12px 0">${icon('warn')}<div>A skill tells your agents what to do, and any scripts in its folder can run on this machine when an agent uses it. Only add skills you have read, from people you trust, and check each one's licence.</div></div>
        <div class="row"><label class="f" for="sk-gh-scope" style="margin:0">Add to</label><select id="sk-gh-scope" style="max-width:260px"><option value="global" ${skGh.scope === 'project' ? '' : 'selected'}>Your library (all projects)</option><option value="project" ${skGh.scope === 'project' ? 'selected' : ''}>This project only</option></select>
          <button class="btn primary" id="sk-gh-install" ${skGh.pick.size && !skGh.busy ? '' : 'disabled'}>${skGh.busy === 'install' ? 'Installing…' : `Install ${skGh.pick.size || ''} skill${skGh.pick.size === 1 ? '' : 's'}`}</button>
          ${skGh.found.skills.length > 1 ? `<button class="btn ghost small" id="sk-gh-all">${skGh.pick.size === skGh.found.skills.filter((x) => x.validName).length ? 'Select none' : 'Select all'}</button>` : ''}</div>`
        : `<p class="note" style="margin-top:12px">No <span class="mono">SKILL.md</span> folders in ${esc(skGh.found.repo)}${skGh.found.sub ? ` / ${esc(skGh.found.sub)}` : ''}.</p>`) : ''}</div>`;
    const list = skillsData.skills;
    const row = (s) => { const [scope, scopeWhy] = SCOPE[s.scope] || [s.scope, '']; const open = skOpen === s.name;
      return `<div class="skill ${s.on ? '' : 'off'}">
        <div class="skill-main">
          <label class="switch" title="${s.on ? 'On' : 'Off'} for this project"><input type="checkbox" data-skon="${esc(s.name)}" ${s.on ? 'checked' : ''} aria-label="Use ${esc(s.name)} in this project"><span></span></label>
          <div class="skill-txt"><div class="row" style="gap:8px"><b>${esc(s.name)}</b><span class="pill" title="${esc(scopeWhy)}">${scope}</span>${s.overrides ? '<span class="pill info" title="A skill with the same name exists in a wider library; this one wins">overrides</span>' : ''}</div>
            <div class="note">${esc(s.description || 'No description')}</div>
            <div class="note">${when(s.when)}</div></div>
          <button class="btn small ghost" data-skedit="${esc(s.name)}" aria-expanded="${open}">${s.scope === 'builtin' ? 'View' : 'Edit'}</button>
        </div>
        ${open ? `<div class="skill-edit">
          <textarea id="sk-text-${esc(s.name)}" rows="16" spellcheck="false" ${s.scope === 'builtin' ? 'readonly' : ''} aria-label="SKILL.md of ${esc(s.name)}">${esc(skDraft[s.name] ?? s.text)}</textarea>
          <div class="row">${s.scope === 'builtin' ? `<span class="note">Built in, so read-only. To change it, create a skill named <span class="mono">${esc(s.name)}</span> in your library: yours overrides this one.</span>`
            : `<button class="btn primary small" data-sksave="${esc(s.name)}">Save</button><span class="note mono">${esc(tilde(s.file))}</span><span class="spacer"></span>
               ${skRm === s.name ? `<span class="note">Delete this skill's folder?</span><button class="btn small danger" data-skrm="${esc(s.name)}|${esc(s.scope)}">Delete</button><button class="btn small ghost" id="sk-rm-cancel">Keep</button>` : `<button class="btn small ghost" data-skrmask="${esc(s.name)}">Delete…</button>`}`}</div></div>` : ''}
      </div>`; };
    const on = list.filter((s) => s.on).length;
    return `${head}${gh}${form}
      <div class="card"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">Library</h2><span class="note">${on} of ${list.length} on in this project</span><span class="spacer"></span>
        <button class="btn small" id="sk-sync" title="Copy the skills that are on into .claude/skills and .agents/skills, and remove copies of ones that are off">↻ Sync to agents</button></div>
        ${list.length ? list.map(row).join('') : `<div class="empty">${icon('skills')}<h2>No skills yet</h2><p class="note">A skill is a SKILL.md with instructions your workers follow: conventions, steps, examples. Create one, or add a folder with <span class="mono">sanchalak skills add &lt;folder&gt;</span>.</p></div>`}</div>
      <p class="note">Libraries: yours in <span class="mono">${esc(tilde(skillsData.dirs.global))}</span>, this project's in <span class="mono">${esc(tilde(skillsData.dirs.project))}</span>. The same from the terminal: <span class="mono">sanchalak skills</span>.</p>`;
  },
  lessons() {
    if (!lessonsData || !rulesData) { loadLessons(); return '<div class="head"><h1>Lessons &amp; rules</h1></div><div class="skel-grid" aria-busy="true"><div class="skel b"></div><div class="skel b"></div><div class="skel b"></div></div><div class="skel t" style="margin-top:16px"></div>'; }
    const ls = lessonsData.lessons;
    const kind = (l) => l.source === 'auto' ? l.kind : l.source;
    return `<div class="head"><h1>Lessons &amp; rules</h1><p class="sub">What earlier work here taught and the project's rules, the same as <span class="mono">sanchalak lessons</span> and <span class="mono">sanchalak rules</span>.</p></div>
    <div class="card"><h2>Add a lesson</h2><div class="row"><input id="ls-text" placeholder="e.g. Use the existing date helpers in src/lib" style="flex:1"><input id="ls-files" placeholder="files or folders (optional)" style="width:220px"><button class="btn primary" id="ls-add">${icon('plus')} Add</button></div>
      <p class="note">Matching lessons go into later workers' prompts. A provider with 2+ unresolved failures on one kind of work moves to the back until it passes that work here again.</p></div>
    <div class="card"><h2>Lessons</h2>${ls.length ? `<table><tr><th>Lesson</th><th>Kind</th><th>Provider</th><th>Seen</th><th></th></tr>${ls.map((l) => `<tr>
        <td>${esc(l.text)}${l.dirs?.length && l.dirs[0] !== '.' ? `<div class="note mono">${l.dirs.map(esc).join(', ')}</div>` : ''}</td>
        <td><span class="pill">${esc(kind(l))}</span>${l.promoted ? ' <span class="pill ok">rule</span>' : ''}${l.resolvedAt ? ' <span class="pill" title="The provider passed this kind of work here later">resolved</span>' : ''}</td>
        <td>${esc(l.provider || '–')}</td><td>×${l.count || 1}</td>
        <td class="row" style="gap:4px">${!l.promoted ? `<button class="btn small ${l.promote ? 'primary' : ''}" data-lspromote="${esc(l.id)}" title="Add it to AGENTS.md as a rule for every controller and worker">${l.promote ? 'Promote (seen 3+×)' : 'Promote'}</button>` : ''}<button class="btn small ghost" data-lsrm="${esc(l.id)}">Remove</button></td></tr>`).join('')}</table>` : '<p class="note">No lessons yet. sanchalak records them from failed checks and from your notes on retries.</p>'}</div>
    <div class="card"><h2>Rules</h2>${rulesData.rules.length ? `<table><tr><th>Rule</th><th>Covers</th><th>Files</th></tr>${rulesData.rules.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.description)}</td><td class="mono">${r.paths.length ? r.paths.map(esc).join(', ') : 'all files'}</td></tr>`).join('')}</table>` : '<p class="note">No project rules yet.</p>'}
      <p class="note">Rules live in <span class="mono">${esc(rulesData.dir)}</span>. New rule: ${cmd('sanchalak rules new <name>')} Every controller gets them in its own format (<span class="mono">sanchalak rules sync</span>).</p></div>`;
  },
  runs() {
    if (runOpen) return runPage();
    if (!runsData) { loadRuns(); return '<div class="head"><h1>Runs</h1></div><div class="skel-grid" aria-busy="true"><div class="skel b"></div><div class="skel b"></div><div class="skel b"></div></div><div class="skel t" style="margin-top:16px"></div>'; }
    const { runs, usage, budget } = runsData;
    const money = (n) => (n == null ? '–' : n ? `$${n.toFixed(n < 0.01 ? 4 : 2)}` : '$0');
    const verify = (v, again) => !v ? '–' : `<span class="pill ${v === 'PASS' ? 'ok' : v === 'FAIL' ? 'bad' : ''}" ${again ? `title="${esc(`Run again ${new Date(again).toLocaleString()}`)}"` : ''}>${esc(v)}${again ? ' ↻' : ''}</span>`;
    const failed = runs.filter((r) => r.verify === 'FAIL' && r.branch).length; // only runs kept as a commit can be checked again
    return `<div class="head"><h1>Runs</h1><p class="sub">Work handed out in this project, newest first, refreshed every few seconds (<span class="mono">sanchalak runs</span> in the terminal).</p></div>
    <div class="grid">
      <div class="card stat"><div class="l">Runs (last ${usage.days} days, all projects)</div><div class="n">${usage.rows.reduce((t, r) => t + r.runs, 0)}</div></div>
      <div class="card stat"><div class="l" title="Estimated from characters (about 4 per token) kept out of each model's context. Not measured Claude usage.">Context kept out (estimate)</div><div class="n">${usage.savings?.total ? `~${usage.savings.total.toLocaleString()}` : '<span class="note" style="font-size:16px">none yet</span>'}</div><div class="note">${usage.savings?.total ? `controller ~${usage.savings.controller.toLocaleString()} · workers ~${usage.savings.workers.toLocaleString()}${usage.savings.freeRuns ? ` · ${usage.savings.freeRuns} task${usage.savings.freeRuns === 1 ? '' : 's'} moved to free models` : ''}` : 'compact diffs, trimmed reports and free-model picks'}</div></div>
      <div class="card stat"><div class="l">Known API cost today</div><div class="n">${money(usage.today)}</div><div class="note">${budget ? `daily budget ${money(budget)}` : 'no daily budget (Settings)'}</div></div>
    </div>
    <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Recent runs</h2><span class="spacer"></span>${failed || recheckBusy ? `<button class="btn small" id="runs-recheck" ${recheckBusy ? 'disabled' : ''} title="For each run whose verify failed: check out the code it made and run its verify again (sanchalak runs recheck). Use it after fixing something outside the code, like a missing package.">${recheckBusy ? 'Running verify again… (this can take a while)' : `↻ Recheck failed runs (${failed})`}</button>` : ''}</div>${runs.length ? `<table><tr><th>When</th><th>Role · task</th><th>Result</th><th>Worker</th><th>Verify</th><th>Files</th><th>Time</th></tr>
      ${runs.map((r) => `<tr><td class="mono nowrap">${r.state === 'running' && !r.startedAt ? esc(r.id) : `<a href="#" data-run="${esc(r.id)}" title="Checks, attempts, report and diff">${esc(r.startedAt ? new Date(r.startedAt).toLocaleString() : r.id)}</a>`}</td>
        <td><b>${esc(r.role)}</b>${r.task ? ` · ${esc(r.task)}` : ''}${r.branch ? `<div class="note mono">${esc(r.branch)}</div>` : ''}</td>
        <td>${result(r)}</td>
        <td>${esc(r.winner || '–')}${r.why ? `<div class="note">${esc(r.why)}</div>` : ''}${r.attempts?.length > 1 ? `<div class="note">${r.attempts.map((a) => a.ok ? `${esc(a.provider)} ✓` : `<span title="${esc(a.reason + (a.next ? ' — next: ' + a.next : ''))}">${esc(a.provider)} ✗</span>`).join(' → ')}</div>` : ''}</td>
        <td>${verify(r.verify, r.rechecked)}</td><td>${r.changed ?? '–'}</td><td>${r.seconds != null ? `${r.seconds}s` : ''}</td></tr>
        ${r.warnings?.length || r.fixes?.length ? `<tr><td></td><td colspan="6">${(r.warnings || []).map((w) => `<div class="note">⚠ ${esc(w)}</div>`).join('')}${(r.fixes || []).map((f) => `<div class="note"><b>Fix:</b> ${esc(f)}</div>`).join('')}</td></tr>` : ''}`).join('')}
      </table>` : '<p class="note">No runs yet. They appear here when your controller hands out work (<span class="mono">sanchalak run …</span>).</p>'}</div>
    <div class="card"><h2>Usage by provider</h2><p class="note">Last ${usage.days} days, all projects. CLI agents run on your subscriptions, so they show runs and time; API providers also show tokens and, when a price is set, cost.</p>
      ${usage.rows.length ? `<table><tr><th>Provider</th><th>Runs</th><th>Succeeded</th><th>Tokens in / out</th><th>Cost</th><th>Time</th></tr>
      ${usage.rows.map((u) => `<tr><td>${esc(u.provider)}</td><td>${u.runs}</td><td>${u.ok}</td><td>${u.input || u.output ? `${u.input.toLocaleString()} / ${u.output.toLocaleString()}` : '–'}</td><td>${u.subscription ? '<span class="note">subscription</span>' : u.cost ? money(u.cost) : u.costKnown ? '$0' : '? (no price)'}</td><td>${Math.round(u.seconds / 60)} min</td></tr>`).join('')}</table>` : '<p class="note">Nothing recorded yet.</p>'}</div>`;
  },
  overview() {
    const st = S.status, runs = runsData?.runs || [];
    if (!runsData) loadRuns();
    const ready = st.providers.filter((p) => p.enabled && p.ready).length;
    const needed = st.providers.filter((p) => p.enabled && !p.optional).length;
    const ctl = esc(S.controllers[W.controller]?.label || W.controller);
    const today = runs.filter((r) => r.startedAt && new Date(r.startedAt).toDateString() === new Date().toDateString());
    const todayDone = today.filter((r) => r.state === 'done' && r.validated !== false).length;
    const live = runs.filter((r) => r.state === 'running');
    const list = issues();
    const strip = list.length
      ? `<div class="card issues" role="status"><h2>Needs your attention</h2>${list.map(([lvl, text, action]) => `<div class="issue ${lvl}">${icon(lvl === 'info' ? 'info' : lvl)}<div>${text}</div>${action}</div>`).join('')}</div>`
      : `<div class="issue ok solo" role="status">${icon('ok')}<div><b>All set.</b> ${ready} worker${ready === 1 ? '' : 's'} ready, verify is <span class="mono">${esc(st.verify)}</span>.</div></div>`;
    const runRow = (r) => `<tr><td class="nowrap">${r.state === 'running' && !r.startedAt ? esc(r.id) : `<a href="#" data-run="${esc(r.id)}">${esc(r.task || r.role)}</a>`}<div class="note">${esc(r.role)}${r.startedAt ? ` · ${esc(ago(r.startedAt))}` : ''}</div></td><td>${result(r)}</td><td>${esc(r.winner || (r.state === 'running' ? '' : '–'))}</td></tr>`;
    const recent = runs.filter((r) => r.state !== 'running').slice(0, 5);
    const main = !runsData ? '<div class="skel t"></div>' : runs.length ? `
      ${live.length ? `<div class="card"><h2>Running now</h2><table>${live.map(runRow).join('')}</table></div>` : ''}
      <div class="card"><div class="row" style="margin-bottom:8px"><h2 style="margin:0">Recent runs</h2><span class="spacer"></span><button class="btn small ghost" data-goto="runs">All runs →</button></div>
        ${recent.length ? `<table><tr><th>Task</th><th>Result</th><th>Worker</th></tr>${recent.map(runRow).join('')}</table>` : '<p class="note">Nothing finished yet.</p>'}</div>`
      : firstRun();
    return `<div class="head"><h1>Overview</h1><p class="sub">Is everything ready, what's running, and what to do next in <b title="${esc(S.root)}">${esc(baseName(S.root))}</b>.</p></div>
    ${strip}
    <div class="grid">
      <div class="card stat"><div class="l">Controller</div><div class="n" style="font-size:20px">${ctl}</div><div class="note">plans, reviews and commits · <a href="#" data-goto="settings">change</a></div></div>
      <div class="card stat"><div class="l">Workers ready</div><div class="n">${ready}<span class="note" style="font-size:14px"> of ${needed}${needed !== st.providers.filter((p) => p.enabled).length ? ' + optional' : ''}</span></div><div class="note"><a href="#" data-goto="providers">providers</a> · <a href="#" data-goto="quota">quota left</a></div></div>
      <div class="card stat"><div class="l">Runs today</div><div class="n">${runsData ? today.length : '–'}</div><div class="note">${today.length ? `${todayDone} done and checked${live.length ? ` · ${live.length} running` : ''}` : live.length ? `${live.length} running` : 'none yet today'}</div></div>
      <div class="card stat"><div class="l">Branch</div><div class="n mono" style="font-size:16px">${st.repo ? esc(st.repo.branch) : 'no git'}</div><div class="note">${st.repo ? `${st.repo.dirty ? 'uncommitted changes' : 'clean'} · verify <span class="mono">${esc(st.verify || 'none')}</span>` : 'write roles need git'}</div></div>
    </div>
    <div class="dash"><div class="dash-main">${main}</div>
      <div class="dash-side">
        <div class="card"><h2>Quick actions</h2><p class="note" style="margin-top:-4px">Your controller usually runs these for you; copy one to run it yourself.</p>
          ${QUICK.map(([what, c]) => `<div class="qa"><span>${what}</span>${cmd(c)}</div>`).join('')}</div>
        <div class="card"><div class="row" style="margin-bottom:6px"><h2 style="margin:0">Who does what</h2><span class="spacer"></span><button class="btn small ghost" data-goto="roles">Change →</button></div>
          ${Object.entries(W.roles).map(([r, chain]) => `<div class="who"><b>${esc(S.roles[r]?.label || r)}</b><div class="chainline">${chain.map((n, i) => `${i ? '<span class="arrow">→</span>' : ''}<span class="pill"><span class="dot ${provStatus(n).ready && W.providers[n]?.enabled ? 'ok' : provStatus(n).optional ? 'opt' : ''}" title="${esc(provStatus(n).reason || '')}"></span>${esc(n)}</span>`).join('') || `<span class="note">${ctl} does it</span>`}</div></div>`).join('')}</div>
      </div></div>
    ${overviewExtras()}`;
  },
  batches() {
    if (!runsData) { loadRuns(); return '<div class="head"><h1>Batches</h1></div><div class="skel-grid" aria-busy="true"><div class="skel b"></div><div class="skel b"></div><div class="skel b"></div></div>'; }
    const plans = planBoards(runsData.runs);
    const head = `<div class="head"><h1>Batches</h1><p class="sub">Plan tasks handed out with <span class="mono">sanchalak batch</span> or <span class="mono">--plan … --task</span>, one card per task (its latest run), grouped by plan. Updates live while a batch runs.</p></div>`;
    if (!plans.length) return `${head}<div class="card empty">${icon('batches')}<h2>No plan tasks run yet</h2>
      <p class="note">Write a plan in <span class="mono">docs/plan/</span> with small tasks (files, acceptance, verify), then hand several out at once. Each runs in its own worktree.</p>
      ${cmd('sanchalak batch --plan docs/plan/<f>.md --tasks T1,T2')}</div>`;
    const card = (r) => `<div class="tcard ${r.state === 'running' ? 'live' : ''}">
      <div class="row"><b class="mono">${esc(r.task || '–')}</b><span class="note">${esc(r.role)}</span><span class="spacer"></span>${result(r)}</div>
      <div class="note">${r.state === 'running' ? '' : `${esc(r.winner || 'no worker')}${r.seconds ? ` · ${r.seconds}s` : ''}${r.tries > 1 ? ` · ${r.tries} runs` : ''}`}</div>
      <div class="row tc-foot">${r.state === 'running' && !r.startedAt ? '' : `<a href="#" data-run="${esc(r.id)}">Details</a>`}<span class="spacer"></span>${fixIt(r)}</div></div>`;
    return `${head}${plans.map((p) => `<div class="card"><div class="row" style="margin-bottom:10px"><h2 style="margin:0" class="mono">${esc(p.plan)}</h2><span class="spacer"></span>${p.counts.map(([n, l, c]) => `<span class="pill ${c}">${n} ${l}</span>`).join(' ')}</div>
      <div class="note" style="margin:-6px 0 10px">last activity ${esc(ago(p.at))}</div>
      <div class="board">${p.tasks.map(card).join('')}</div></div>`).join('')}
      <p class="note">Only runs from the last 50 in this project are shown. A task that never ran doesn't appear here.</p>`;
  },
  roles() {
    const names = Object.keys(W.providers), nRules = (W.routes || []).length;
    return `<div class="head"><h1>Roles</h1><p class="sub">Each role tries its providers top to bottom, moving on when one is rate-limited, fails or isn't installed; if all fail, the controller does the task.</p></div>
    <div class="callout">${icon('info')}<div>Reorder with ↑ ↓, remove with ×, add from the menu under each role, then <b>Save</b>.
      ${nRules ? `${nRules} routing rule${nRules === 1 ? '' : 's'} can put another provider first for matching tasks:` : 'To send one kind of task (SQL, docs, security) to a particular provider first, use'} <a href="#" data-goto="routing">Routing rules</a>.</div></div>
    <div class="roles">${Object.entries(W.roles).map(([r, chain]) => `<div class="card"><div class="row"><h2 style="margin:0">${esc(S.roles[r]?.label || r)}</h2>${S.roles[r]?.mode === 'read' ? '<span class="pill">read-only</span>' : '<span class="pill warn">edits files</span>'}</div>
      <div class="note">${esc(S.roles[r]?.description || '')}</div>
      <div class="chain">${chain.map((n, i) => `<div class="link"><span class="idx">${i + 1}</span><span class="nm">${kindIcon(n)}<b>${esc(n)}</b>${statusTag(n)}</span>
        <span class="row" style="gap:2px"><button class="btn icon ghost small" data-mv="${r}|${i}|-1" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(n)} up">${icon('up')}</button><button class="btn icon ghost small" data-mv="${r}|${i}|1" ${i === chain.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(n)} down">${icon('down')}</button><button class="btn icon ghost small" data-rm="${r}|${i}" aria-label="Remove ${esc(n)}">${icon('x')}</button></span></div>`).join('') || '<div class="note">No providers: the controller does this role itself.</div>'}</div>
      <select data-addsel="${r}" style="max-width:240px" aria-label="Add a provider to ${esc(S.roles[r]?.label || r)}"><option value="">+ add provider…</option>${names.filter((n) => !chain.includes(n)).map((n) => `<option>${esc(n)}</option>`).join('')}</select></div>`).join('')}</div>`;
  },
  routing() {
    const routes = W.routes || [];
    loadRtLib();
    const roleOpts = (sel = '') => `<option value="">any role</option>${Object.keys(S.roles).map((r) => `<option value="${r}" ${sel === r ? 'selected' : ''}>${esc(S.roles[r].label)}</option>`).join('')}`;
    const when = (r) => [r.role && `<span class="pill">${esc(S.roles[r.role]?.label || r.role)}</span>`, r.files && `files <span class="mono">${esc([].concat(r.files).join(', '))}</span>`, r.text && `text <span class="mono">/${esc(r.text)}/</span>`].filter(Boolean).join(' + ');
    return `<div class="head"><h1>Routing rules</h1><span class="spacer"></span><a class="btn small ghost" href="${ROUTING_GUIDE}" target="_blank" rel="noopener">${icon('guide')} Routing guide</a>
      <p class="sub">Advanced: send tasks that match a file pattern, task text or role to the providers you pick, ahead of the role's own chain.</p></div>
    <div class="card"><h2>How it works</h2><div class="explain" style="margin-top:0"><ol>
        <li>A rule matches a task by its <b>files</b> (a glob like <span class="mono">*.sql</span>), its <b>text</b> (a regex like <span class="mono">login|payment</span>) or its <b>role</b>. Every condition you fill in must hold.</li>
        <li>When a task matches, the rule's providers run <b>first</b>. The role's chain stays behind them, so a rate limit or failure still falls back.</li>
        <li>Rules are checked top to bottom and the <b>first match wins</b>: keep risky rules (security, database) at the top. A plan task's <span class="mono">provider:</span> line beats every rule; tasks no rule matches go to the smart selector.</li>
        <li>Global rules and this project's rules both apply, this project's first.</li>
      </ol><span class="note">Not sure where to start? Add the starter set from the rule library below, then try a task in Preview.</span></div></div>
    <div class="card"><h2>Your rules</h2>
      ${routes.length ? `<table><tr><th>#</th><th>When</th><th>Goes to</th><th></th></tr>${routes.map((r, i) => `<tr><td class="note">${i + 1}</td><td>${when(r) || 'any task'}${r.from ? ` <span class="note">· ${esc(r.from)}</span>` : ''}</td><td><b>${esc([].concat(r.provider).join(', '))}</b></td><td style="text-align:right;white-space:nowrap"><button class="btn icon ghost small" data-rtmv="${i}|-1" ${i ? '' : 'disabled'} aria-label="Move up">${icon('up')}</button><button class="btn icon ghost small" data-rtrm="${i}" aria-label="Remove">${icon('x')}</button></td></tr>`).join('')}</table>` : '<p class="note">No rules yet. Without them the smart selector orders each chain.</p>'}
      <details class="more" id="rt-libd" style="margin-top:14px" ${(rtLibOpen ?? !routes.length) ? 'open' : ''}><summary>${icon('list')} Rule library: ${rtLib ? rtLib.length : ''} ready-made rules</summary>
        ${rtLib ? `<div class="row" style="margin-bottom:8px"><button class="btn small primary" id="rt-starter" ${rtLib.filter((t) => t.starter && !t.added && !t.missing).length ? '' : 'disabled'}>${icon('plus')} Add starter set</button><span class="note">★ rules: security, database, infrastructure, small edits, docs. Providers are filled in from the ones you have on.</span></div>
        <div class="lib">${rtLib.map((t) => `<div class="item"><div class="row"><b>${t.starter ? '★ ' : ''}${esc(t.label)}</b><span class="spacer"></span>
          ${t.added ? '<span class="pill ok">added</span>' : t.missing ? `<span class="note">${esc(t.missing)}</span>` : `<button class="btn small" data-rtlib="${esc(t.id)}">${icon('plus')} Add</button>`}
          <button class="btn small ghost" data-rtedit="${esc(t.id)}" title="Copy into the form below to change it first">Customize</button></div>
          <span class="note">${esc(t.why)}</span>
          <span class="note">${when(t.route) || 'any task'} → <b>${esc([].concat(t.route.provider).join(', ') || t.want)}</b></span></div>`).join('')}</div>` : '<p class="note">Loading…</p>'}
      </details></div>
    <div class="card"><h2>Write your own rule</h2>
      <div class="fields" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin-top:0"><div><label class="f" for="rt-role">Role</label><select id="rt-role">${roleOpts()}</select></div>
        <div><label class="f" for="rt-files">Files (glob)</label><input type="text" id="rt-files" placeholder="src/frontend/**"></div>
        <div><label class="f" for="rt-text">Task text (regex)</label><input type="text" id="rt-text" placeholder="migration|schema"></div>
        <div><label class="f" for="rt-prov">Provider</label><select id="rt-prov">${Object.keys(W.providers).filter((n) => W.providers[n].enabled).map((n) => `<option>${esc(n)}</option>`).join('')}</select></div></div>
      <div class="row" style="margin-top:12px"><button class="btn small" id="rt-add">${icon('plus')} Add rule</button><span class="note">Fill in at least one condition. <b>Files</b>: comma-separated globs, <span class="mono">**</span> spans folders and <span class="mono">*.sql</span> matches in any folder. <b>Task text</b>: a regex on the task description, case ignored. The new rule goes to the bottom; move it up with ↑. Save to keep it.</span></div></div>
    <div class="card"><h2>${icon('test')} Preview: which providers would take a task?</h2>
        <div class="fields" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin-top:0"><div><label class="f" for="pv-role">Role</label><select id="pv-role">${Object.keys(S.roles).map((r) => `<option value="${r}" ${rPreview?.input?.role === r ? 'selected' : ''}>${esc(S.roles[r].label)}</option>`).join('')}</select></div>
          <div style="grid-column:span 2"><label class="f" for="pv-task">Task</label><input type="text" id="pv-task" placeholder="e.g. add a date picker to the booking form" value="${esc(rPreview?.input?.task || '')}"></div>
          <div><label class="f" for="pv-files">Files</label><input type="text" id="pv-files" placeholder="src/frontend/Booking.tsx" value="${esc(rPreview?.input?.files || '')}"></div></div>
        <div class="row" style="margin-top:10px"><button class="btn small" id="pv-go">Preview</button>${rPreview ? `<span class="note">${esc({ plan: 'set by the plan', route: 'routing rule', selector: 'smart selector', role: "role's chain" }[rPreview.how] || rPreview.how)}${rPreview.note ? `: ${esc(rPreview.note)}` : ''}</span>` : ''}</div>
        ${rPreview ? `<div class="chainline" style="margin-top:10px">${rPreview.chain.map((c, i) => `${i ? '<span class="arrow">→</span>' : ''}<span class="pill" title="${esc(c.skip || 'ready')}"><span class="dot ${c.skip ? '' : 'ok'}"></span>${esc(c.name)}</span>`).join('')}</div>` : ''}</div>`;
  },
  providers() {
    const field = (n, k, label, ph = '', list = '') => `<div><label class="f">${label}</label><input type="text" data-pf="${esc(n)}|${k}" value="${esc([].concat(W.providers[n][k] ?? '').join(', '))}" placeholder="${esc(ph)}" ${list ? `list="${list}"` : ''}></div>`;
    const permNote = (p) => { const m = { ...(S.presets[p.preset]?.permissions || {}), ...(p.permissions || {}) };
      if (!m.write) return '<div class="note">Permissions: custom CLI, check its own settings.</div>';
      return `<div class="note"><b>Write roles:</b> ${esc(m.write)}<br><b>Read roles:</b> ${esc(m.read)}${m.readOnlyEnforced ? '' : ' <span class="pill bad">read-only not enforced</span>'}</div>`; };
    const all = Object.keys(W.providers), on = all.filter((n) => W.providers[n].enabled);
    const order = (n) => ({ 'local-agent': 0, 'cloud-api': 1, 'local-model': 2 }[provStatus(n).location] ?? 1);
    const shown = (pAll ? all : on).sort((x, y) => order(x) - order(y));
    const row = (n) => { const p = W.providers[n], builtin = S.builtinProviders.includes(n), open = pOpen.has(n), x = statusOf(n);
      return `<div class="prow ${open ? 'open' : ''}"><div class="prow-main">
        <label class="switch" title="${p.enabled ? 'On' : 'Off'}"><input type="checkbox" data-en="${esc(n)}" ${p.enabled ? 'checked' : ''} aria-label="Enable ${esc(n)}"><span></span></label>
        <div class="prow-name">${kindIcon(n)}<b>${esc(n)}</b>${S.presets[p.preset]?.beta ? '<span class="pill" title="Newer agent: works, less tested. Off until you turn it on.">beta</span>' : p.type === 'manual' ? '<span class="pill" title="The web chat bridge: you paste the prompt into a web chat yourself">experimental</span>' : ''}${p.type === 'cli' && S.accountKinds?.includes(p.preset) ? accountsBadge(n) : ''}${statusTag(n)}${p.model ? `<span class="prow-model">${esc(p.model)}</span>` : ''}</div>
        <div class="row" style="gap:4px"><button class="btn small ghost" data-test="${esc(n)}" title="Send a one-word test prompt">${icon('test')} Test</button><button class="btn icon ghost small" data-popen="${esc(n)}" aria-label="Details" aria-expanded="${open}">${icon('chev').replace('class="i"', 'class="i chev"')}</button></div>
      </div><div class="prow-body" ${open ? '' : 'hidden'}>
        <div class="why"><span class="st ${x.cls}">${icon(x.ic || x.cls)}${esc(x.label)}</span> <span class="note">${esc(LOC_LABEL[locOf(n)] || '')}${x.why !== 'Ready' && x.why !== x.label ? ` · ${esc(x.why)}` : ''}</span>${x.label === 'add key' ? ` · <a href="#" data-goto="keys">add key</a>` : ''}</div>
        ${p.notes ? `<div class="note">${esc(p.notes)}</div>` : ''}
        ${p.type === 'cli' ? permNote(p) : ''}
        <div class="fields">${field(n, 'model', 'Model', p.type === 'cli' ? 'CLI default' : 'picked automatically', n.startsWith('openrouter') ? 'dl-or' : p.preset === 'opencode' ? 'dl-oc' : provModels[n] ? `dl-m-${n}` : '')}
          ${p.type !== 'cli' || S.presets[p.preset]?.takesModel ? field(n, 'fallbackModels', 'Fallback models', p.type !== 'cli' && (p.free || !p.model) ? 'found automatically' : 'comma-separated', n.startsWith('openrouter') ? 'dl-or' : p.preset === 'opencode' ? 'dl-oc' : provModels[n] ? `dl-m-${n}` : '') : ''}
          ${field(n, 'timeoutMin', 'Time limit (minutes)', p.type === 'cli' ? `default ${Math.round((W.settings.timeoutSec || 1200) / 60)}` : `default ${Math.round((W.settings.apiTimeoutSec || 300) / 60)}`)}
          ${p.type !== 'cli' ? field(n, 'baseUrl', 'Base URL') + field(n, 'apiKeyEnv', 'API key env var', 'none for local') : ''}</div>
        <div class="note" style="margin-top:8px">When a model is rate-limited (or, for APIs, stalls), the next fallback model runs on the same provider before the chain moves on. A worker that runs past its time limit is stopped and the next provider takes over.</div>
        ${provModels[n] ? `<datalist id="dl-m-${esc(n)}">${provModels[n].map((m) => `<option value="${esc(m.id)}">${m.free ? 'free' : ''}</option>`).join('')}</datalist>` : ''}
        <div class="row" style="margin-top:10px">${p.type !== 'cli' ? `<button class="btn small" data-lm="${esc(n)}">${icon('list')} ${provModels[n] ? `${provModels[n].length} models loaded` : 'Load models'}</button>` : ''}${n.startsWith('openrouter') ? `<button class="btn small" id="loadfree">${freeModels ? `${freeModels.length} free models loaded` : 'Load free models'}</button>` : ''}${p.catalog ? `<a class="btn small" href="${GUIDE(p.catalog)}" target="_blank" rel="noopener">${icon('guide')} Guide</a>` : ''}${builtin ? '' : `<button class="btn small" data-del="${esc(n)}">Remove</button>`}</div>
        ${p.type === 'cli' && S.accountKinds?.includes(p.preset) ? accountsBlock(n) : ''}
      </div><div class="note" id="test-${esc(n)}" style="padding:0 18px"></div></div>`; };
    return `<div class="head"><h1>Providers</h1><span class="spacer"></span>
        <button class="btn ${pAdd ? '' : 'primary'}" id="padd">${icon(pAdd ? 'x' : 'plus')} ${pAdd ? 'Close' : 'Add provider'}</button>
        <p class="sub">The workers sanchalak can hand tasks to: switch them on or off, and open a row for its model, endpoint and permissions.</p></div>
      <datalist id="dl-oc">${['opencode/big-pickle', 'opencode/glm-5.3-flash-free', 'opencode/deepseek-v4.1-flash-free', 'opencode/nemotron-3-ultra-free', 'opencode/mimo-v2.6-flash-free'].map((m) => `<option value="${m}">`).join('')}</datalist>
      <datalist id="dl-or"><option value="openrouter/free">${(freeModels || []).map((m) => `<option value="${esc(m.id)}">${m.tools ? 'tools · ' : ''}${m.context || ''}</option>`).join('')}</datalist>
      ${pAdd ? gallery() : ''}
      <div class="row" style="margin:6px 0 10px"><h3 class="sec" style="margin:0">Your providers</h3><span class="spacer"></span>
        <span class="note" style="display:inline-flex;gap:12px;flex-wrap:wrap">${['local-agent', 'cloud-api', 'local-model'].map((l) => `<span class="row" style="gap:6px"><span class="kind ${l}">${icon(LOC_ICON[l])}</span>${LOC_LABEL[l]}</span>`).join('')}</span>
        <div class="seg"><button data-pall="0" class="${pAll ? '' : 'on'}">Enabled (${on.length})</button><button data-pall="1" class="${pAll ? 'on' : ''}">All (${all.length})</button></div></div>
      <div class="plist">${shown.map(row).join('') || '<p class="note" style="padding:14px">Nothing enabled yet. Use <b>Add provider</b>, or show all.</p>'}</div>
      ${localBanner()}`;
  },
  keys() {
    const keys = S.secrets.filter((k) => k.set || k.usedBy.some((n) => W.providers[n]?.enabled));
    return `<div class="head"><h1>API keys</h1><p class="sub">Keys for the cloud API providers you use; agents and local models don't need one.</p></div>
    <div class="callout">${icon('lock')}<ul>
      <li>Saved in <span class="pathbox" title="${esc(S.paths.secrets)}">${esc(tilde(S.paths.secrets))}${copyIcon(S.paths.secrets, 'Path copied', 'Copy the full path')}</span>, a file only you can read (chmod 600). Never in config files or git.</li>
      <li>A real environment variable with the same name wins over the file.</li>
      <li>The list shows keys that are set, or used by a provider you have on.</li></ul></div>
    <div class="card"><table><tr><th>Variable</th><th>Status</th><th>Used by</th><th style="width:38%">Set / replace</th></tr>
    ${keys.map((k) => `<tr><td class="mono">${esc(k.name)}</td><td>${k.set ? `<span class="pill ok">set ${esc(k.hint)}</span> <span class="note">${esc(k.source)}</span>` : '<span class="pill" title="Optional: only the providers that use this key need it">not set</span>'}</td><td class="note">${esc(k.usedBy.join(', ') || '-')}</td>
      <td><div class="row" style="flex-wrap:nowrap"><input type="text" class="secret" autocomplete="off" spellcheck="false" autocapitalize="off" data-1p-ignore data-lpignore="true" data-bwignore="true" data-form-type="other" data-key="${esc(k.name)}" placeholder="paste key" aria-label="${esc(k.name)}"><button class="btn small" data-savekey="${esc(k.name)}">Save</button>${k.source === 'secrets file' ? `<button class="btn small" data-delkey="${esc(k.name)}">Remove</button>` : ''}</div></td></tr>`).join('')}
    </table></div>
    <p class="note">Need a key? Each provider's guide links to where you get one: <b>Providers → Add provider</b> (filter <b>Free</b>), or <span class="mono">sanchalak providers --free</span>. kilo-free and OVHcloud work without one.</p>`;
  },
  settings() {
    // shown in the unit people think in (minutes, KB); saved in the unit the config uses (seconds, bytes)
    const st = W.settings;
    const row = (label, ctl, help, id = '') => `<div class="setrow"><div><label class="lbl" ${id ? `for="${id}"` : ''}>${label}</label>${help ? `<div class="note">${help}</div>` : ''}</div><div>${ctl}</div></div>`;
    const num = (k, factor = 1, inc = 1) => `<div class="num"><button type="button" data-step="-1" tabindex="-1" aria-hidden="true">−</button><input type="number" id="s-${k}" min="0" step="any" data-set="${k}" data-factor="${factor}" data-inc="${inc}" value="${esc(st[k] == null ? '' : Math.round((st[k] / factor) * 100) / 100)}"><button type="button" data-step="1" tabindex="-1" aria-hidden="true">+</button></div>`;
    const chk = (k, l, h) => `<label class="chk"><input type="checkbox" data-setb="${k}" ${st[k] ? 'checked' : ''}><span>${l}${h ? `<span class="note" style="display:block">${h}</span>` : ''}</span></label>`;
    return `<div class="head"><h1>Settings</h1><p class="sub">How runs behave and what keeps your code safe; the defaults suit most projects.</p></div>
    <div class="setsearch"><input type="search" id="set-q" placeholder="Find a setting" aria-label="Find a setting"></div>
    <div class="card"><h2>Controller</h2><p class="note" style="margin-top:-4px">The agent that plans, delegates, reviews and commits. Applying writes its instruction file, <span class="mono">/conduct-*</span> commands and MCP entry into this project, keeping your own content.</p>
      ${(() => { const cur = S.effective.controller, pick = ctrlPick || cur, lbl = (k) => esc(S.controllers[k]?.label || k); return `
      <div class="ctrl">${Object.entries(S.controllers).map(([k, c]) => `<label class="${pick === k ? 'sel' : ''}"><input type="radio" name="ctrl" value="${k}" ${pick === k ? 'checked' : ''}><b>${esc(c.label)}</b><div class="note">${esc(c.file)}${k === cur ? ' · current' : ''}</div></label>`).join('')}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="apply-ctrl" ${S.inRepo && pick !== cur ? '' : 'disabled'}>${pick !== cur ? `Switch this project to ${lbl(pick)}` : `${lbl(cur)} is this project's controller`}</button>`; })()}<label class="chk note"><input type="checkbox" id="ctrl-mcp" checked> also register the MCP server</label>${S.inRepo ? '' : '<span class="note">Open the UI inside a git project to apply.</span>'}</div>
      <pre class="cmd" id="init-out" style="display:none"></pre></div>
    <div class="card setgrp"><h2>Basics</h2><div class="setlist">
      ${row('Time limit per attempt (minutes)', num('timeoutSec', 60), "A worker past this is stopped and the next one tried. A plan task's <span class=\"mono\">eta:</span> line can raise it.", 's-timeoutSec')}
      ${row('Daily budget for paid APIs ($)', num('dailyBudgetUSD', 1, 0.5), '0 = no cap. Counts API providers with a price set; free routes and subscription agents never count.', 's-dailyBudgetUSD')}
      ${row('Verify command', `<input type="text" id="s-verify" data-sets="verify" value="${esc(st.verify)}" placeholder="auto-detected">`, `Must pass before a task counts as done. Empty: the AGENTS.md Verify line, then npm/composer/pytest/cargo/go.${!st.verify && S.status.verify ? ` Detected now: <span class="mono">${esc(S.status.verify)}</span>` : ''}`, 's-verify')}
      ${row('Protected branches', `<input type="text" id="s-pb" data-setl="protectedBranches" value="${esc((st.protectedBranches || []).join(', '))}">`, 'Workers never write on these. Comma-separated.', 's-pb')}
    </div><div class="chks">
      ${chk('autoVerify', 'Run verify automatically after each write task')}</div></div>
    <details class="card adv setgrp" id="set-adv"><summary><b>Advanced</b> <span class="note">cooldowns, size limits, protected files, run selection</span></summary><div class="setlist">
      ${row('Cooldown after a rate limit (minutes)', num('cooldownMinutes', 1, 5), "A rate-limited provider is skipped this long, or for the provider's Retry-After.", 's-cooldownMinutes')}
      ${row('Max review diff (KB)', num('maxDiffBytes', 1000, 10), 'Larger diffs are cut before review.', 's-maxDiffBytes')}
      ${row('Max file context for API models (KB)', num('maxContextBytes', 1000, 10), 'File content sent to chat-only providers.', 's-maxContextBytes')}
      ${row('Protected paths', `<input type="text" id="s-pp" data-setl="protectedPaths" value="${esc((st.protectedPaths || []).join(', '))}" placeholder="^app/etc/env\\.php$">`, 'Regexes for files workers must never change. Comma-separated.', 's-pp')}
    </div><div class="chks">
      ${chk('requireCleanTree', 'Require a clean git tree before write roles (so a failed attempt can be stashed safely)')}
      ${chk('smartSelect', 'Smart selector: try the cheapest capable provider first (free API models for small tasks, agents for big ones)')}</div></div></div></details>
    <div class="card"><h2>${icon('lock')} Your data</h2><ul style="margin:0;padding-left:20px;line-height:1.7">
      <li>Everything stays on this machine: your config, API keys and run logs.</li>
      <li>sanchalak has no telemetry and no account.</li>
      <li>Prompts go only to the providers you enable. Free routes may log prompts, so keep secrets out of tasks you send them.</li></ul>
      <p class="note" style="margin-bottom:0"><a href="https://github.com/KevalParikh22/conductor-ai/blob/main/SECURITY.md" target="_blank" rel="noopener">Security policy (SECURITY.md)</a></p></div>`;
  },
  setup() {
    const p = S.presets, sec = Object.fromEntries(S.secrets.map((x) => [x.name, x.set]));
    // red only for what sanchalak needs (git, Node); optional things (an agent you don't use, a project not set up yet) stay neutral
    const pill = (ok, yes, no, level = 'bad') => ok ? `<span class="pill ok">${yes}</span>` : `<span class="pill ${level}">${no}</span>`;
    const found = Object.values(p).filter((v) => v.installed);
    const freeKeys = ['OPENROUTER_API_KEY', 'OPENCODE_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'CEREBRAS_API_KEY'].filter((n) => sec[n]).length;
    const step = (c, what) => `<div class="cmdrow"><div>${what}</div>${cmd(c)}</div>`;
    const agentCard = ([k, v]) => { const label = esc(v.label.replace(/ \(as a worker\)$/, '')), alt = /\(or: /.test(v.install) ? v.install.split(/\(or: /)[1].replace(/\)$/, '') : '';
      return `<div class="agent"><div class="row"><b>${label}</b>${v.beta ? '<span class="pill" title="Newer agent: works, less tested">beta</span>' : ''}<span class="spacer"></span>${v.installed ? `<span class="st ok">${icon('ok')}installed</span>` : '<span class="st">not installed</span>'}</div>
        ${k === S.controllerPreset ? '<span class="note">Your controller, so off as a worker (it would spend the quota sanchalak saves).</span>' : ''}
        ${v.installed ? '' : `<span class="note">Install</span>${cmd(v.install.split(/\s+\(or: /)[0])}${alt ? `<span class="note">or: <span class="mono">${esc(alt)}</span></span>` : ''}`}
        ${v.login ? `<span class="note">Sign in</span>${cmd(v.login.split(/\s+\(/)[0])}${/\s\(/.test(v.login) ? `<span class="note">${esc(v.login.slice(v.login.search(/\s\(/)).trim().replace(/^\(|\)$/g, ''))}</span>` : ''}` : ''}</div>`; };
    return `<div class="head"><h1>Setup</h1><p class="sub">What this machine has, what to run next, and how to connect your coding agents and editors (<a href="https://github.com/KevalParikh22/conductor-ai/blob/main/docs/GUIDE.md" target="_blank" rel="noopener">full guide</a>).</p></div>
    <div class="card"><h2>This system</h2><table><tr><th>Check</th><th>Status</th><th>How to fix</th></tr>
      <tr><td>Node.js 20+</td><td>${pill(+S.env.node.slice(1).split('.')[0] >= 20, esc(S.env.node), esc(S.env.node) + ' (too old)')}</td><td class="note">${+S.env.node.slice(1).split('.')[0] >= 20 ? '' : 'Install Node 20 or newer (e.g. <span class="mono">nvm install 22</span>)'}</td></tr>
      <tr><td>git</td><td>${pill(S.env.git, 'installed', 'missing')}</td><td class="note">Needed for worktrees, checks and rollback</td></tr>
      <tr><td>sanchalak ${esc(S.version)}</td><td>${pill(S.env.conductorOnPath, 'on PATH', 'not on PATH')}</td><td class="note">${S.env.conductorOnPath ? '' : 'Add <span class="mono">$(npm prefix -g)/bin</span> to PATH'}</td></tr>
      <tr><td>This project</td><td>${pill(S.hasProjectConfig, 'set up', 'not set up yet', '')}</td><td class="mono">${S.hasProjectConfig ? '' : 'sanchalak init'}</td></tr>
      <tr><td>Coding agents</td><td>${found.length ? `<span class="pill ok">${found.length} found</span>` : '<span class="pill">none found</span>'}</td><td class="note">${found.length ? found.map((v) => esc(v.label.replace(/ \(as a worker\)$/, ''))).join(', ') : 'Optional: free API providers work without one'}</td></tr>
      <tr><td>Local models</td><td>${(() => { loadLocal(); const run = (localInfo || []).filter((l) => l.running); return !localInfo ? '<span class="pill">checking…</span>' : run.length ? `<span class="pill ok">${run.map((l) => esc(l.label)).join(', ')}</span>` : '<span class="pill">none running</span>'; })()}</td><td class="note">${(localInfo || []).find((l) => l.next)?.next ? esc((localInfo || []).find((l) => l.next).next) : 'Optional: <a href="https://ollama.com/download" target="_blank" rel="noopener">Ollama</a>, then <span class="mono">ollama pull qwen3-coder</span>'}</td></tr>
      <tr><td>Free API keys</td><td>${freeKeys ? `<span class="pill ok">${freeKeys} set</span>` : '<span class="pill">none yet</span>'}</td><td class="note">kilo-free works without a key</td></tr>
    </table></div>
    <div class="card"><h2>What to do next</h2>
      ${step('sanchalak setup', '<b>Once per machine.</b> Finds your agents and keys, adds a free provider and tests it.')}
      ${step('cd my-project\nsanchalak init', '<b>In each project.</b> Writes AGENTS.md, your controller\'s commands and its MCP entry, and detects the Verify command. Pick another controller with <span class="mono">--controller</span>.')}
      ${step('sanchalak demo', '<b>See it work</b> on a throwaway project: two tasks handed out in parallel, merged and tested (about 2 minutes).')}
      ${step('sanchalak doctor --live', '<b>Check everything.</b> <span class="mono">--live</span> sends one tiny prompt to each enabled provider.')}
      ${step('sanchalak ui', '<b>Open this page</b> again later.')}
      <p class="note" style="margin-bottom:0">Update with <span class="mono">npm install -g sanchalak</span>; remove with <span class="mono">npm uninstall -g sanchalak</span>. Settings and keys stay in <span class="mono">${esc(tilde(S.paths.global.replace(/[^/\\]+$/, '')))}</span>.</p></div>
    <div class="card"><h2>Coding agents</h2><p class="note" style="margin-top:-4px">${found.length} of ${Object.keys(p).length} installed. Agents edit files and run tests themselves, each under its own permission rules. After installing one, run <span class="mono">sanchalak setup</span> or switch it on in <a href="#" data-goto="providers">Providers</a>.</p>
      <div class="agents">${Object.entries(p).map(agentCard).join('')}</div></div>
    <div class="card"><h2>MCP and editors</h2><p class="note" style="margin-top:-4px">sanchalak's MCP server lets your controller call <span class="mono">sanchalak_run</span> and the other tools directly. <span class="mono">sanchalak init</span> registers it for the controller you chose (Claude Code, OpenCode); the server command is:</p>
      ${cmd('sanchalak mcp')}
      <div class="cmdrow"><div><b>Codex</b> <span class="note">reads MCP servers from its own config: register once for all projects</span></div>${cmd('codex mcp add sanchalak -- sanchalak mcp')}</div>
      <div class="cmdrow"><div><b>Antigravity</b> <span class="note">the same, with agy</span></div>${cmd('agy mcp add sanchalak sanchalak mcp')}</div>
      <div class="cmdrow"><div><b>VS Code</b> <span class="note">writes <span class="mono">.vscode/mcp.json</span> (also done when the project already has a .vscode folder)</span></div>${cmd('sanchalak init --vscode')}</div></div>`;
  },
};

let playgroundData = null, playgroundLoading = false, playOpen = null, playDet = null;
function loadPlayground() {
  if (playgroundLoading) return;
  playgroundLoading = true;
  api('GET', '/api/playground').then((d) => { playgroundData = d; }, (e) => { playgroundData = { plays: [] }; toast(e.message); }).finally(() => { playgroundLoading = false; if (tab === 'playground') render(); });
}
function openPlay(id) {
  playOpen = id; playDet = null; render();
  if (!id) { loadPlayground(); return; }
  api('GET', `/api/playground/${encodeURIComponent(id)}`).then((d) => {
    if (playOpen !== id) return;
    playDet = d; if (tab === 'playground') render();
    // a play takes minutes: keep checking while this page shows it
    if (d.state !== 'done' && d.state !== 'failed') setTimeout(() => { if (playOpen === id && tab === 'playground') refreshPlay(id); }, 3000);
  }, (e) => { toast(e.message); playOpen = null; render(); });
}
function refreshPlay(id) {
  api('GET', `/api/playground/${encodeURIComponent(id)}`).then((d) => {
    if (playOpen !== id) return;
    playDet = d; if (tab === 'playground') render();
    if (d.state !== 'done' && d.state !== 'failed') setTimeout(() => { if (playOpen === id && tab === 'playground') refreshPlay(id); }, 3000);
  }, () => {});
}
function render() {
  renderNav();
  // a redraw (a live refresh) keeps the sections you opened open
  const page = `${tab}|${runOpen || ''}`, same = page === render.page; render.page = page; // only within the same page
  const was = new Map(same ? [...document.querySelectorAll('#main details > summary')].map((x) => [x.textContent, x.parentElement.open]) : []);
  $('#main').innerHTML = views[tab]();
  if (was.size) document.querySelectorAll('#main details > summary').forEach((x) => { if (was.has(x.textContent)) x.parentElement.open = was.get(x.textContent); });
  // live output follows its end, unless you scrolled up in it to read
  document.querySelectorAll('#main .live-out').forEach((el, i) => { const k = `${page}|${i}`, w = render.tail?.[k]; el.scrollTop = w === undefined || w.atEnd ? el.scrollHeight : w.top;
    el.onscroll = () => { (render.tail ||= {})[k] = { atEnd: el.scrollTop + el.clientHeight >= el.scrollHeight - 8, top: el.scrollTop }; }; });
  bindCopy(); bind();
}

function bind() {
  const pg = $('#pg-start'); if (pg) pg.onclick = async () => { try { const r = await api('POST', '/api/playground', { task: $('#pg-task').value, providers: $('#pg-providers').value, role: $('#pg-role').value, files: $('#pg-files').value.split(',').map((x) => x.trim()).filter(Boolean) }); playgroundData = await api('GET', '/api/playground'); openPlay(r.id); toast('Playground started'); } catch (e) { toast(e.message); } };
  document.querySelectorAll('[data-play]').forEach((b) => b.onclick = () => openPlay(b.dataset.play));
  const pgb = $('#pg-back'); if (pgb) pgb.onclick = () => openPlay(null);
  const la = $('#ls-add'); if (la) la.onclick = async () => { try { lessonsData = await api('POST', '/api/lessons/add', { text: $('#ls-text').value.trim(), files: $('#ls-files').value.split(',').map((x) => x.trim()).filter(Boolean) }); render(); toast('Lesson added'); } catch (e) { toast(e.message); } };
  document.querySelectorAll('[data-lsrm]').forEach((b) => b.onclick = async () => { try { lessonsData = await api('POST', '/api/lessons/remove', { id: b.dataset.lsrm }); render(); toast('Removed'); } catch (e) { toast(e.message); } });
  document.querySelectorAll('[data-lspromote]').forEach((b) => b.onclick = async () => { try { const r = await api('POST', '/api/lessons/promote', { id: b.dataset.lspromote }); lessonsData = r; render(); toast(`Added to AGENTS.md: ${r.bullet}`); } catch (e) { toast(e.message); } });
  const gt = $('#guard-toggle'); if (gt) gt.onclick = async () => { try { guardData = await api('POST', '/api/guard', { on: !guardData.on }); render(); toast(`Push guard ${guardData.on ? 'on' : 'off'}`); } catch (e) { toast(e.message); } };
  document.querySelectorAll('[data-run]').forEach((a) => a.onclick = (e) => { e.preventDefault(); openRun(a.dataset.run); });
  const rb = $('#run-back'); if (rb) rb.onclick = () => { openRun(null); loadRuns(); };
  const rr = $('#runs-recheck'); if (rr) rr.onclick = () => recheck();
  const r1 = $('#run-recheck'); if (r1) r1.onclick = () => recheck([runDet.id]);
  const mc = $('#mw-copy'); if (mc) mc.onclick = () => navigator.clipboard?.writeText(runDet?.waiting?.promptText || '').then(() => toast('Prompt copied: paste it into the web chat'), () => toast('Copy failed: open the prompt file'));
  const mi = $('#mw-import'); if (mi) mi.onclick = async () => {
    const text = $('#mw-answer').value.trim();
    if (!text) { toast('Paste the answer first'); return; }
    mi.disabled = true; mi.textContent = 'Checking the answer…';
    try { const r = await api('POST', '/api/import', { run: runDet.id, text }); toast(`Imported as run ${r.run}: ${r.outcome || 'done'}`); openRun(r.run); } catch (e) { toast(e.message); mi.disabled = false; mi.textContent = 'Import the answer'; }
  };
  const sq = $('#set-q'); if (sq) sq.oninput = () => { // Settings search: hide rows that don't match, open Advanced when it holds a match
    const q = sq.value.trim().toLowerCase();
    document.querySelectorAll('#main .setrow, #main .chks > label').forEach((r) => { r.hidden = !!q && !r.textContent.toLowerCase().includes(q); });
    document.querySelectorAll('#main .setgrp').forEach((g) => { g.hidden = !!q && ![...g.querySelectorAll('.setrow, .chks > label')].some((r) => !r.hidden); });
    if (q) $('#set-adv').open = !$('#set-adv').hidden;
  };
  // Skills
  const gho = $('#sk-gh-open'); if (gho) gho.onclick = () => { skGh = skGh || { url: '', busy: null, found: null, pick: new Set(), scope: 'global' }; skNew = false; render(); $('#sk-gh-url').focus(); };
  const ghc = $('#sk-gh-cancel'); if (ghc) ghc.onclick = () => { skGh = null; render(); };
  const ghu = $('#sk-gh-url'); if (ghu) { ghu.oninput = () => { skGh.url = ghu.value; }; ghu.onkeydown = (e) => { if (e.key === 'Enter') $('#sk-gh-find').click(); }; }
  const ghs = $('#sk-gh-scope'); if (ghs) ghs.onchange = () => { skGh.scope = ghs.value; };
  const ghf = $('#sk-gh-find'); if (ghf) ghf.onclick = async () => {
    const url = skGh.url.trim(); if (!/^https:\/\/(www\.)?github\.com\/[^/]+\/[^/]+/i.test(url)) { toast('Paste a GitHub link, like https://github.com/anthropics/skills'); ghu.focus(); return; }
    skGh.busy = 'find'; skGh.found = null; render();
    try { const f = await api('POST', '/api/skills/github', { url }); skGh.found = f; skGh.pick = new Set(f.skills.filter((x) => x.validName).length === 1 ? f.skills.filter((x) => x.validName).map((x) => x.path) : []); }
    catch (e) { toast(e.message, 6000); }
    skGh.busy = null; render();
  };
  document.querySelectorAll('[data-skgh]').forEach((c) => c.onchange = () => { if (c.checked) skGh.pick.add(c.dataset.skgh); else skGh.pick.delete(c.dataset.skgh); render(); });
  const gha = $('#sk-gh-all'); if (gha) gha.onclick = () => { const ok = skGh.found.skills.filter((x) => x.validName).map((x) => x.path); skGh.pick = new Set(skGh.pick.size === ok.length ? [] : ok); render(); };
  const ghi = $('#sk-gh-install'); if (ghi) ghi.onclick = async () => {
    skGh.busy = 'install'; render();
    try { const r = await api('POST', '/api/skills/github/install', { url: skGh.url.trim(), paths: [...skGh.pick], scope: skGh.scope }); skillsData = r; skGh = null; render(); toast(`Installed ${r.added.join(', ')}`, 5000); }
    catch (e) { skGh.busy = null; render(); toast(e.message, 6000); }
  };
  const sko = $('#sk-new-open'); if (sko) sko.onclick = () => { skNew = true; skGh = null; render(); $('#sk-name').focus(); };
  const skc = $('#sk-new-cancel'); if (skc) skc.onclick = () => { skNew = false; render(); };
  const skn = $('#sk-create'); if (skn) skn.onclick = async () => {
    const name = $('#sk-name').value.trim(), v = (id) => $(id).value.trim();
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) { toast('Use lowercase letters, digits and dashes for the name (e.g. php-conventions)'); $('#sk-name').focus(); return; }
    const text = v('#sk-text'); if (text) { try { new RegExp(text); } catch { toast('"Only when the task says" is not a valid regex'); return; } }
    const ok = await skillsCall('/api/skills/new', { name, scope: $('#sk-scope').value, description: v('#sk-desc'), roles: v('#sk-roles'), files: v('#sk-files'), text }, `Created ${name}`);
    if (ok) { skNew = false; skOpen = name; render(); document.getElementById(`sk-text-${name}`)?.focus(); }
  };
  document.querySelectorAll('[data-skon]').forEach((c) => c.onchange = () => skillsCall('/api/skills/toggle', { name: c.dataset.skon, on: c.checked }, `${c.dataset.skon} ${c.checked ? 'on' : 'off'} for this project`));
  document.querySelectorAll('[data-skedit]').forEach((b) => b.onclick = () => { skOpen = skOpen === b.dataset.skedit ? null : b.dataset.skedit; skRm = null; render(); });
  document.querySelectorAll('textarea[id^="sk-text-"]').forEach((t) => t.oninput = () => { skDraft[t.id.slice(8)] = t.value; });
  document.querySelectorAll('[data-sksave]').forEach((b) => b.onclick = async () => { const n = b.dataset.sksave; if (await skillsCall('/api/skills/save', { name: n, text: skDraft[n] ?? $(`#sk-text-${n}`).value }, `Saved ${n}`)) delete skDraft[n]; });
  document.querySelectorAll('[data-skrmask]').forEach((b) => b.onclick = () => { skRm = b.dataset.skrmask; render(); });
  const skx = $('#sk-rm-cancel'); if (skx) skx.onclick = () => { skRm = null; render(); };
  document.querySelectorAll('[data-skrm]').forEach((b) => b.onclick = async () => { const [name, scope] = b.dataset.skrm.split('|'); if (await skillsCall('/api/skills/remove', { name, scope }, `Deleted ${name}`)) { skRm = null; skOpen = null; delete skDraft[name]; render(); } });
  const sks = $('#sk-sync'); if (sks) sks.onclick = () => skillsCall('/api/skills/sync', {}, 'Synced');
  document.querySelectorAll('[data-goto]').forEach((b) => b.onclick = (e) => { e.preventDefault(); go(b.dataset.goto); }); // links too: "#" would drop the token
  document.querySelectorAll('[data-clear]').forEach((b) => b.onclick = async () => { load(await api('POST', '/api/cooldowns/clear', { name: b.dataset.clear })); toast('Cooldown cleared'); });
  document.querySelectorAll('[data-mv]').forEach((b) => b.onclick = () => { const [r, i, d] = b.dataset.mv.split('|'); const c = W.roles[r]; const j = +i + +d; [c[i], c[j]] = [c[j], c[i]]; markDirty(); render(); });
  document.querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { const [r, i] = b.dataset.rm.split('|'); W.roles[r].splice(+i, 1); markDirty(); render(); });
  document.querySelectorAll('[data-addsel]').forEach((s) => s.onchange = () => { if (s.value) { W.roles[s.dataset.addsel].push(s.value); markDirty(); render(); } });
  document.querySelectorAll('[data-en]').forEach((c) => c.onchange = () => { W.providers[c.dataset.en].enabled = c.checked; markDirty(); render(); });
  document.querySelectorAll('[data-pf]').forEach((i) => i.oninput = () => {
    const [n, k] = i.dataset.pf.split('|'), v = i.value.trim(), pr = W.providers[n];
    if (k === 'fallbackModels') { const l = v.split(',').map((x) => x.trim()).filter(Boolean); if (l.length) pr[k] = l; else delete pr[k]; }
    else if (k === 'timeoutMin') { if (Number(v) > 0) pr[k] = Number(v); else delete pr[k]; }
    else pr[k] = v;
    markDirty(); });
  document.querySelectorAll('[data-test]').forEach((b) => b.onclick = async () => {
    const n = b.dataset.test, out = document.getElementById('test-' + n);
    out.style.paddingBottom = '10px';
    b.disabled = true; out.textContent = 'Testing… (CLI agents can take a minute)';
    try { const r = await api('POST', '/api/test', { name: n, provider: W.providers[n] }); out.innerHTML = r.ok ? '<span class="pill ok">✓ responded</span>' : `<span class="pill bad">✗ ${esc(r.reason)}</span> ${esc(r.sample)}`; }
    catch (e) { out.textContent = '✗ ' + e.message; } finally { b.disabled = false; }
  });
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { const n = b.dataset.del; delete W.providers[n]; for (const c of Object.values(W.roles)) { const i = c.indexOf(n); if (i >= 0) c.splice(i, 1); } markDirty(); render(); });
  const ra = $('#rt-add'); if (ra) ra.onclick = () => {
    const r = { role: $('#rt-role').value, files: $('#rt-files').value.trim(), text: $('#rt-text').value.trim(), provider: $('#rt-prov').value };
    if (!r.role && !r.files && !r.text) return toast('Fill in a role, files or text to match on');
    if (!r.provider) return toast('Enable a provider first');
    if (r.text) { try { new RegExp(r.text); } catch { return toast('Task text is not a valid regex'); } }
    for (const k of ['role', 'files', 'text']) if (!r[k]) delete r[k];
    (W.routes ||= []).push(r); markDirty(); render(); toast('Rule added. Save to keep it');
  };
  const addLib = async (ids) => {
    try { const d = await api('POST', '/api/route-templates', { providers: W.providers, routes: W.routes || [], add: ids });
      W.routes = d.routes; markDirty(); rtLibKey = ''; render();
      toast(d.added.length ? `Added ${d.added.length} rule${d.added.length > 1 ? 's' : ''}. Save to keep ${d.added.length > 1 ? 'them' : 'it'}` : d.skipped.map((x) => `${x.id}: ${x.why}`).join('; ') || 'Nothing to add');
    } catch (e) { toast(e.message); } };
  const ld = $('#rt-libd'); if (ld) ld.ontoggle = () => { rtLibOpen = ld.open; };
  const rs = $('#rt-starter'); if (rs) rs.onclick = () => addLib(rtLib.filter((t) => t.starter).map((t) => t.id));
  document.querySelectorAll('[data-rtlib]').forEach((b) => b.onclick = () => addLib([b.dataset.rtlib]));
  document.querySelectorAll('[data-rtedit]').forEach((b) => b.onclick = () => {
    const r = rtLib.find((t) => t.id === b.dataset.rtedit).route;
    $('#rt-role').value = r.role || ''; $('#rt-files').value = [].concat(r.files || []).join(', '); $('#rt-text').value = r.text || '';
    const p = [].concat(r.provider)[0]; if (p) $('#rt-prov').value = p;
    $('#rt-files').scrollIntoView({ block: 'center' }); toast('Copied into the form: change it, then Add rule');
  });
  document.querySelectorAll('[data-rtrm]').forEach((b) => b.onclick = () => { W.routes.splice(+b.dataset.rtrm, 1); markDirty(); render(); });
  document.querySelectorAll('[data-rtmv]').forEach((b) => b.onclick = () => { const [i, d] = b.dataset.rtmv.split('|').map(Number); const a = W.routes; [a[i], a[i + d]] = [a[i + d], a[i]]; markDirty(); render(); });
  document.querySelectorAll('[data-local]').forEach((b) => b.onclick = async () => {
    if (dirty) return toast('Save or discard your other changes first');
    const [id, model] = b.dataset.local.split('|');
    b.disabled = true;
    try { const r = await api('POST', '/api/providers/add', { id, model, scope: $('#scope').value }); load(r); localAt = 0; loadLocal(); toast(`${r.added.name} on with ${r.added.model}`); } catch (e) { toast(e.message); b.disabled = false; }
  });
  const pv = $('#pv-go'); if (pv) pv.onclick = async () => {
    const input = { role: $('#pv-role').value, task: $('#pv-task').value, files: $('#pv-files').value };
    try { rPreview = { ...(await api('POST', '/api/route-preview', { ...input, routes: W.routes || [], roles: W.roles })), input }; render(); } catch (e) { toast(e.message); }
  };
  document.querySelectorAll('[data-popen]').forEach((b) => b.onclick = () => { const n = b.dataset.popen; pOpen.has(n) ? pOpen.delete(n) : pOpen.add(n); render(); });
  // account changes are global and take effect at once, so their result replaces this provider's rows
  const accountApply = (r, msg) => { (accountsData ||= { providers: {} }).providers[r.provider] = r.accounts; render(); toast(msg); };
  // signing in happens in the user's terminal, inside the CLI's own flow: the UI only hands over the command
  document.querySelectorAll('[data-account-signin]').forEach((b) => b.onclick = () => {
    const [provider, label] = b.dataset.accountSignin.split('|');
    $('#as-title').textContent = `Sign in to ${label}`;
    $('#as-command').innerHTML = cmd(`sanchalak accounts login ${provider} ${label}`);
    const agy = W.providers[provider]?.preset === 'antigravity';
    $('#as-hint').hidden = !agy;
    if (agy) $('#as-hint').textContent = 'agy opens its own screen: type /login, sign in with this account\'s Google account in your browser, then /quit.';
    bindCopy();
    $('#as-check').disabled = false;
    $('#as-check').onclick = async () => {
      $('#as-check').disabled = true;
      try {
        const r = await api('POST', '/api/accounts/check', { provider, label });
        const ok = r.accounts.find((a) => a.label === label)?.state === 'ready';
        accountApply(r, ok ? `${label} is signed in` : `${label} is not signed in yet: run the command, then check again`);
        if (ok) $('#account-signin').close();
      } catch (e) { toast(e.message); }
      $('#as-check').disabled = false;
    };
    $('#account-signin').showModal();
  });
  $('#as-close').onclick = () => $('#account-signin').close();
  document.querySelectorAll('[data-account-add]').forEach((b) => b.onclick = async () => {
    const n = b.dataset.accountAdd, label = document.getElementById('account-label-' + n)?.value.trim();
    if (!label) return toast('Enter a label first');
    try { accountApply(await api('POST', '/api/accounts/add', { provider: n, label }), `Account ${label} added`); } catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-account-rename]').forEach((b) => b.onclick = async () => {
    const [n, label] = b.dataset.accountRename.split('|'), to = prompt(`Rename ${label} to`, label);
    if (!to || to === label) return;
    try { accountApply(await api('POST', '/api/accounts/rename', { provider: n, from: label, to }), `Renamed to ${to}`); } catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-account-rm]').forEach((b) => b.onclick = () => {
    const [provider, label] = b.dataset.accountRm.split('|');
    accountToRemove = { provider, label };
    $('#ar-body').innerHTML = `<p>Removing <b>${esc(label)}</b> deletes its folder and its login. You would need to sign in again to use it.</p>`;
    $('#account-remove').showModal();
  });
  $('#ar-cancel').onclick = () => { accountToRemove = null; $('#account-remove').close(); };
  $('#ar-remove').onclick = async () => {
    if (!accountToRemove) return;
    const { provider, label } = accountToRemove;
    try { const r = await api('POST', '/api/accounts/remove', { provider, label, confirm: true }); accountToRemove = null; $('#account-remove').close(); accountApply(r, `Account ${label} removed`); } catch (e) { toast(e.message); }
  };
  document.querySelectorAll('[data-account-check]').forEach((b) => b.onclick = async () => {
    const [provider, label] = b.dataset.accountCheck.split('|'); b.disabled = true;
    try { accountApply(await api('POST', '/api/accounts/check', { provider, label }), `${label} checked`); } catch (e) { toast(e.message); b.disabled = false; }
  });
  document.querySelectorAll('[data-account-on]').forEach((c) => c.onchange = async () => {
    const [provider, label] = c.dataset.accountOn.split('|'); c.disabled = true;
    try { accountApply(await api('POST', '/api/accounts/toggle', { provider, label, enabled: c.checked }), `${label} ${c.checked ? 'on' : 'off'}`); } catch (e) { toast(e.message); c.disabled = false; }
  });
  document.querySelectorAll('[data-account-mv]').forEach((b) => b.onclick = async () => {
    const [provider, i, d] = b.dataset.accountMv.split('|'), labels = (accountsData.providers[provider] || []).map((a) => a.label), j = +i + +d;
    [labels[+i], labels[j]] = [labels[j], labels[+i]];
    try { accountApply(await api('POST', '/api/accounts/order', { provider, labels }), 'Order updated'); } catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-pall]').forEach((b) => b.onclick = () => { pAll = b.dataset.pall === '1'; render(); });
  const pa = $('#padd'); if (pa) pa.onclick = () => { pAdd = !pAdd; gOpen = null; render(); if (pAdd) $('#g-q')?.focus(); };
  // the search and the category chip combine; neither resets the other
  const gq = $('#g-q'); if (gq) gq.oninput = () => { gFilter.q = gq.value; applyGalleryFilter(); };
  document.querySelectorAll('[data-gcat]').forEach((b) => b.onclick = () => { gFilter.cat = b.dataset.gcat; applyGalleryFilter(); });
  document.querySelectorAll('[data-gadd]').forEach((b) => b.onclick = () => { gOpen = b.dataset.gadd; render(); });
  const gd = $('#g-dlg');
  if (gd) {
    if (!gd.open) gd.showModal();
    (gd.querySelector('#g-key') || gd.querySelector('[data-gfield]') || gd.querySelector('[data-gsave]')).focus();
    // Esc or Cancel; a re-render also removes the dialog, and then there is nothing to close
    gd.onclose = () => { if (gOpen && gd.isConnected) { gOpen = null; render(); } };
  }
  document.querySelectorAll('[data-gclose]').forEach((b) => b.onclick = () => { gOpen = null; render(); });
  document.querySelectorAll('[data-gsave]').forEach((b) => b.onclick = async () => {
    if (dirty) return toast('Save or discard your other changes first');
    const fields = {}; document.querySelectorAll('[data-gfield]').forEach((i) => { fields[i.dataset.gfield] = i.value.trim(); });
    b.disabled = true; b.textContent = 'Adding…';
    try {
      const r = await api('POST', '/api/providers/add', { id: b.dataset.gsave, key: $('#g-key')?.value.trim() || undefined, fields, scope: $('#scope').value });
      gOpen = null; load(r);
      toast(`${r.added.name} added${r.added.model ? ` (${r.added.model})` : ''}. ${r.added.warning || 'Use Test on its card.'}`);
    } catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Add and enable'; }
  });
  document.querySelectorAll('[data-lm]').forEach((b) => b.onclick = async () => {
    b.disabled = true; b.textContent = 'Loading…';
    try { const r = await api('POST', '/api/provider-models', { name: b.dataset.lm }); if (r.error) toast(r.error); else { provModels[b.dataset.lm] = r.models; toast(`${r.models.length} models`); } } catch (e) { toast(e.message); }
    render();
  });
  const lf = $('#loadfree'); if (lf) lf.onclick = async () => { lf.disabled = true; lf.textContent = 'Loading…'; try { freeModels = (await api('GET', '/api/models')).models; toast(`${freeModels.length} free models`); } catch (e) { toast(e.message); } render(); };
  const add = $('#np-add'); if (add) add.onclick = () => {
    const name = $('#np-name').value.trim(), type = $('#np-type').value, base = $('#np-base').value.trim();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return toast('Name: lowercase letters, digits and dashes');
    if (W.providers[name]) return toast('That name exists');
    W.providers[name] = type === 'cli' ? { type, preset: base || 'opencode', enabled: true, model: $('#np-model').value.trim() }
      : { type, enabled: true, baseUrl: base, apiKeyEnv: $('#np-key').value.trim(), model: $('#np-model').value.trim() };
    markDirty(); render(); toast('Added. Put it in a role chain, then Save');
  };
  document.querySelectorAll('[data-savekey]').forEach((b) => b.onclick = async () => {
    const k = b.dataset.savekey, v = document.querySelector(`[data-key="${k}"]`).value.trim(); if (!v) return toast('Paste a key first');
    try { load(await api('PUT', '/api/secrets', { updates: { [k]: v } })); toast(`${k} saved`); } catch (e) { toast(e.message); }
  });
  document.querySelectorAll('[data-delkey]').forEach((b) => b.onclick = async () => { try { load(await api('PUT', '/api/secrets', { updates: { [b.dataset.delkey]: null } })); toast('Removed'); } catch (e) { toast(e.message); } });
  document.querySelectorAll('input[name=ctrl]').forEach((r) => r.onchange = () => { ctrlPick = r.value; render(); });
  const ap = $('#apply-ctrl'); if (ap) ap.onclick = async () => {
    ap.disabled = true;
    try {
      const r = await api('POST', '/api/init', { controller: ctrlPick || S.effective.controller, mcp: $('#ctrl-mcp').checked });
      const out = r.lines.join('\n') + (r.notes.length ? '\n\n' + r.notes.join('\n') : '');
      S = r.state; W.controller = S.effective.controller; ctrlPick = null; render();
      const pre = $('#init-out'); pre.style.display = 'block'; pre.textContent = out; toast('Project updated');
    } catch (e) { toast(e.message); ap.disabled = false; }
  };
  document.querySelectorAll('[data-step]').forEach((b) => b.onclick = () => {
    const i = b.parentElement.querySelector('input'), v = Number(i.value || 0) + Number(b.dataset.step) * Number(i.dataset.inc || 1);
    i.value = Math.max(0, Math.round(v * 100) / 100); i.dispatchEvent(new Event('input'));
  });
  document.querySelectorAll('[data-set]').forEach((i) => i.oninput = () => { const f = Number(i.dataset.factor || 1); W.settings[i.dataset.set] = f === 1 ? Number(i.value) : Math.round(Number(i.value) * f); markDirty(); });
  document.querySelectorAll('[data-sets]').forEach((i) => i.oninput = () => { W.settings[i.dataset.sets] = i.value; markDirty(); });
  document.querySelectorAll('[data-setl]').forEach((i) => i.oninput = () => { W.settings[i.dataset.setl] = i.value.split(',').map((x) => x.trim()).filter(Boolean); markDirty(); });
  document.querySelectorAll('[data-setb]').forEach((i) => i.onchange = () => { W.settings[i.dataset.setb] = i.checked; markDirty(); });
}

(async () => {
  try { const sc = localStorage.getItem('conductor-scope'); if (sc) $('#scope').value = sc; } catch {}
  if (!TOKEN) { $('#main').innerHTML = '<div class="err">Missing access token. Open the full URL printed by <span class="mono">sanchalak ui</span>.</div>'; return; }
  try { const st = await api('GET', '/api/state'); if (!st.hasProjectConfig && !localStorage.getItem('conductor-scope')) $('#scope').value = 'global'; load(st); }
  catch (e) { $('#main').innerHTML = `<div class="err">${esc(e.message)}</div>`; }
})();
window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
