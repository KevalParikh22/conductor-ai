import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { CATALOG, CATEGORIES } from './catalog.js';
import { GLOBAL_DIR, envOf, isPlainObject } from './util.js';

export const LIVE_URL = 'https://raw.githubusercontent.com/KevalParikh22/conductor-ai/main/data/live-catalog.json';
export const SAFE_FIELDS = ['free', 'limits', 'trains', 'bonus', 'verified', 'privacy'];
const DAY = 24 * 60 * 60 * 1000;
const periods = new Set(['minute', 'hour', '5h', 'day', 'week', 'month']);

export function validate(data, builtin = CATALOG) {
  const providers = {}, dropped = [];
  let freeDirectory;
  if (!isPlainObject(data) || data.format !== 1) return { providers, freeDirectory, dropped: ['invalid catalog format'] };
  const envs = new Set(Object.values(builtin || {}).map((p) => p?.apiKeyEnv).filter(Boolean));
  for (const [id, source] of Object.entries(isPlainObject(data.providers) ? data.providers : {})) {
    const reject = (reason) => dropped.push(`${id}: ${reason}`);
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id) || !isPlainObject(source)) { reject('invalid id or entry'); continue; }
    const existing = Object.hasOwn(builtin || {}, id);
    if (!existing && (typeof source.label !== 'string' || !Object.hasOwn(CATEGORIES, source.category) || typeof source.baseUrl !== 'string' || typeof source.about !== 'string')) { reject('missing required fields'); continue; }
    if (!existing && (!/^https:\/\//.test(source.baseUrl) || !/^[A-Z][A-Z0-9_]*$/.test(source.apiKeyEnv || '') || envs.has(source.apiKeyEnv))) { reject('invalid baseUrl or apiKeyEnv'); continue; }
    const entry = {};
    for (const field of (existing ? SAFE_FIELDS : [...SAFE_FIELDS, 'label', 'category', 'baseUrl', 'apiKeyEnv', 'about', 'keyUrl', 'docsUrl', 'model', 'type', 'apiKeyOptional'])) {
      const value = source[field];
      if (typeof value === 'string' && value.length > 500) { reject(`${field} too long`); continue; }
      if (!existing && ['keyUrl', 'docsUrl'].includes(field) && value !== undefined && (typeof value !== 'string' || !value.startsWith('https://'))) { reject(`invalid ${field}`); continue; }
      if (!existing && field === 'model' && value !== undefined && typeof value !== 'string') { reject('invalid model'); continue; }
      if (!existing && field === 'type' && value !== undefined && !['openai', 'anthropic'].includes(value)) { reject('invalid type'); continue; }
      if (!existing && field === 'apiKeyOptional' && value !== undefined && typeof value !== 'boolean') { reject('invalid apiKeyOptional'); continue; }
      if (field === 'limits') {
        if (value === undefined) continue;
        if (!Array.isArray(value) || !value.every((l) => isPlainObject(l) && periods.has(l.per) && ['requests', 'tokens'].some((k) => Number.isInteger(l[k]) && l[k] > 0) && ['requests', 'tokens'].every((k) => l[k] === undefined || (Number.isInteger(l[k]) && l[k] > 0)))) { reject('invalid limits'); continue; }
      } else if (field === 'trains' && value !== undefined && ![true, false, 'may'].includes(value)) { reject('invalid trains'); continue; }
      else if (value !== undefined && !['free', 'bonus', 'verified', 'privacy', 'label', 'category', 'baseUrl', 'apiKeyEnv', 'about', 'keyUrl', 'docsUrl', 'model', 'type', 'apiKeyOptional'].includes(field)) continue;
      if (value !== undefined) entry[field] = value;
    }
    if (!existing && entry.apiKeyEnv) envs.add(entry.apiKeyEnv);
    providers[id] = entry;
  }
  if (isPlainObject(data.freeDirectory) && Array.isArray(data.freeDirectory.providers) && data.freeDirectory.providers.every(isPlainObject) && (data.freeDirectory.source === undefined || typeof data.freeDirectory.source === 'string')) freeDirectory = data.freeDirectory;
  return { providers, freeDirectory, dropped };
}

export function applyLive(catalog, validated) {
  const added = [], changed = [];
  for (const [id, values] of Object.entries(validated?.providers || {})) {
    if (!Object.hasOwn(catalog, id)) { catalog[id] = { ...values }; added.push(id); }
    else {
      const updates = Object.fromEntries(SAFE_FIELDS.filter((k) => Object.hasOwn(values, k)).map((k) => [k, values[k]]));
      if (Object.keys(updates).some((k) => JSON.stringify(catalog[id][k]) !== JSON.stringify(updates[k]))) changed.push(id);
      Object.assign(catalog[id], updates);
    }
  }
  return { added, changed };
}

export function fetchLive({ url = LIVE_URL, timeoutMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { accept: 'application/json' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`live catalog answered ${res.statusCode}`)); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; if (Buffer.byteLength(body) > 2_000_000) req.destroy(new Error('answer too large')); });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
}

export async function refreshLive({ now = Date.now(), fetch = fetchLive, file = path.join(GLOBAL_DIR, 'live-catalog.json'), env = process.env, force = false } = {}) {
  if (env.CI || envOf('NO_LIVE_CATALOG', env)) return { ok: false };
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch {}
  if (!force && typeof cache.checkedAt === 'number' && now >= cache.checkedAt && now - cache.checkedAt < DAY) return { ok: true };
  try {
    const data = await fetch();
    if (!isPlainObject(data) || data.format !== 1) throw new Error('invalid catalog format');
    const checkedAt = now;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ checkedAt, fetchedAt: now, data }));
    return { ok: true };
  } catch (error) {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ ...cache, checkedAt: now })); } catch {}
    return { ok: false, error };
  }
}

export function loadLive({ file = path.join(GLOBAL_DIR, 'live-catalog.json'), catalog = CATALOG } = {}) {
  try {
    const cache = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isPlainObject(cache) || typeof cache.data !== 'object' || !cache.data) return null;
    const valid = validate(cache.data, catalog);
    const result = applyLive(catalog, valid);
    return { ...result, fetchedAt: cache.fetchedAt, freeDirectory: valid.freeDirectory };
  } catch { return null; }
}
