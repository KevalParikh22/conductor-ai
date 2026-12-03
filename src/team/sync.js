import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { GLOBAL_DIR } from '../util.js';
import { loadSecrets } from '../config.js';

const DIR = path.join(GLOBAL_DIR, 'team');
const CONFIG = path.join(DIR, 'config.json');
const OUTBOX = path.join(DIR, 'outbox.jsonl');
const TOKEN = 'SANCHALAK_TEAM_TOKEN';
// the CLI loads secrets.env only for commands that read the config, so read it here too (real env vars still win)
const token = (env) => { loadSecrets(); return env[TOKEN] || process.env[TOKEN]; };
const FIELDS = {
  run: ['type', 'id', 'project', 'ts', 'role', 'outcome', 'task', 'timings', 'verify', 'gates', 'files_changed', 'attempts', 'escalations'],
  attempt: ['type', 'id', 'run', 'provider', 'model', 'ok', 'reason', 'tokens_in', 'tokens_out', 'cache_read', 'cache_write', 'cost', 'seconds', 'edit_chars_saved'],
  saving: ['type', 'id', 'ts', 'source', 'tokens', 'project'],
};
const cleanRecord = (record) => Object.fromEntries((FIELDS[record?.type] || []).filter((k) => Object.hasOwn(record || {}, k)).map((k) => [k, record[k]]));

/** Only https, or plain http to this machine (for testing): records never cross a network unencrypted. */
export function safeTeamUrl(url) {
  let u; try { u = new URL(String(url)); } catch { return false; }
  return u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname));
}

export function teamConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG, 'utf8')); } catch { return {}; }
}

export function saveTeamConfig(cfg) {
  fs.mkdirSync(DIR, { recursive: true });
  const clean = { ...cfg };
  delete clean.token; delete clean[TOKEN];
  fs.writeFileSync(CONFIG, JSON.stringify(clean, null, 2) + '\n', { mode: 0o600 });
}

export function teamEnabled(env = process.env) {
  const cfg = teamConfig();
  return Boolean(cfg.url && cfg.device_id && token(env));
}

export function appendOutbox(records) {
  try {
    if (!teamEnabled()) return;
    const list = Array.isArray(records) ? records : [records];
    const lines = list.map(cleanRecord).filter((r) => r.type && r.id).map((r) => JSON.stringify(r));
    if (!lines.length) return;
    fs.mkdirSync(DIR, { recursive: true });
    fs.appendFileSync(OUTBOX, lines.join('\n') + '\n', { mode: 0o600 });
  } catch { /* recording must never break a run */ }
}

export function readOutbox() {
  try { return fs.readFileSync(OUTBOX, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)); } catch { return []; }
}

function request(fetcher, url, body, token) {
  if (fetcher) return fetcher(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return new Promise((resolve, reject) => {
    const parsed = new URL(url), transport = parsed.protocol === 'http:' ? http : https;
    const req = transport.request(parsed, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, timeout: 5000 }, (res) => {
      let data = ''; res.setEncoding('utf8'); res.on('data', (chunk) => data += chunk); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: async () => JSON.parse(data || '{}') }));
    });
    req.on('timeout', () => req.destroy(new Error('request timed out'))); req.on('error', reject); req.end(JSON.stringify(body));
  });
}

export async function syncOutbox({ fetch: fetcher, dryRun = false, now = Date.now, env = process.env } = {}) {
  const cfg = teamConfig(), records = readOutbox();
  if (!cfg.url || !cfg.device_id || !token(env)) return { sent: 0, duplicates: 0, left: records.length };
  if (!safeTeamUrl(cfg.url)) return { sent: 0, duplicates: 0, left: records.length, error: `team server address must be https: ${cfg.url}` };
  if (dryRun) return records.reduce((batches, _, i) => i % 500 ? batches : [...batches, { schema: 1, device_id: cfg.device_id, records: records.slice(i, i + 500) }], []);
  if (cfg.next_try && new Date(cfg.next_try).getTime() > now()) return { sent: 0, duplicates: 0, left: records.length };
  let sent = 0, duplicates = 0, failures = 0, remaining = records.length;
  while (remaining > 0) {
    const raw = (() => { try { return fs.readFileSync(OUTBOX, 'utf8').split(/\r?\n/).filter(Boolean); } catch { return []; } })();
    if (!raw.length) break;
    const lines = raw.slice(0, Math.min(500, remaining)), batch = lines.map((line) => JSON.parse(line));
    let response;
    try { response = await request(fetcher, new URL('/v1/ingest', cfg.url).toString(), { schema: 1, device_id: cfg.device_id, records: batch }, token(env)); }
    catch { response = { status: 503 }; }
    const status = response.status ?? response.statusCode;
    if (status === 401) return { sent, duplicates, left: readOutbox().length, error: 'token rejected: sign in again with sanchalak team login' };
    if (status === 429 || status >= 500) {
      failures = Math.min((cfg.failures || 0) + 1, 7);
      const minutes = Math.min(2 ** (failures - 1), 60);
      cfg.failures = failures; cfg.next_try = new Date(now() + minutes * 60_000).toISOString(); saveTeamConfig(cfg);
      return { sent, duplicates, left: readOutbox().length };
    }
    if (status !== 200) {
      // the server explains refusals (402: the trial or subscription has ended); records stay for the next sync
      let message = ''; try { message = String((await response.json())?.message || '').slice(0, 300); } catch { /* not JSON */ }
      return { sent, duplicates, left: readOutbox().length, error: `team sync failed (${status})${message ? `: ${message}` : ''}` };
    }
    let result = {};
    try { result = response.json ? await response.json() : response.body || {}; } catch { /* empty response counts as accepted */ }
    sent += result.accepted || 0; duplicates += result.duplicates || 0;
    remaining -= lines.length;
    const current = (() => { try { return fs.readFileSync(OUTBOX, 'utf8').split(/\r?\n/).filter(Boolean); } catch { return []; } })();
    const remove = new Map(); for (const line of lines) remove.set(line, (remove.get(line) || 0) + 1);
    const kept = current.filter((line) => { const n = remove.get(line) || 0; if (n) { remove.set(line, n - 1); return false; } return true; });
    if (kept.length) fs.writeFileSync(OUTBOX, kept.join('\n') + '\n', { mode: 0o600 }); else { try { fs.unlinkSync(OUTBOX); } catch { /* already gone */ } }
    cfg.failures = 0; delete cfg.next_try; cfg.last_sync = new Date(now()).toISOString(); saveTeamConfig(cfg);
  }
  return { sent, duplicates, left: readOutbox().length };
}

/** After a command: at most once a minute across CLI processes (the time is kept in the team config), 5 s at most. */
export async function autoSync() {
  if (process.env.CI || process.argv.includes('--json') || !teamEnabled()) return;
  const cfg = teamConfig();
  if (cfg.last_auto && Date.now() - Date.parse(cfg.last_auto) < 60_000) return;
  try { saveTeamConfig({ ...cfg, last_auto: new Date().toISOString() }); } catch { return; }
  try { await Promise.race([syncOutbox(), new Promise((resolve) => { const timer = setTimeout(resolve, 5000); timer.unref?.(); })]); } catch { /* never break a run */ }
}
