// E4: tell the user when a newer conductor-ai is on npm. At most one registry request a day, never in CI or when output
// isn't a terminal, and never when the user opted out. A failed check is silent and waits a day before trying again.
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { GLOBAL_DIR } from './util.js';
import { VERSION } from './version.js';

const DAY = 24 * 60 * 60 * 1000;
const parse = (v) => { const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v || '')); return m ? m.slice(1).map(Number) : null; };

/** True when semver `a` is newer than `b` (major.minor.patch; pre-release tags ignored; unparsable → false). */
export function newer(a, b) {
  const x = parse(a), y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The latest version on npm. Sends only the request itself. */
export function registryLatest({ timeoutMs = 1500 } = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get('https://registry.npmjs.org/conductor-ai/latest', { headers: { accept: 'application/json' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`registry answered ${res.statusCode}`)); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { body += d; if (body.length > 1_000_000) req.destroy(new Error('answer too large')); });
      res.on('end', () => { try { const v = JSON.parse(body).version; return parse(v) ? resolve(v) : reject(new Error('no version')); } catch (e) { reject(e); } });
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });
}

/** { latest, current, newer }, or null when the check is off or failed. */
export async function checkForUpdate({ now = Date.now(), current = VERSION, fetchLatest = registryLatest, file = path.join(GLOBAL_DIR, 'update.json'), env = process.env, isTTY = process.stdout.isTTY } = {}) {
  if (env.CI || env.NO_UPDATE_NOTIFIER || env.CONDUCTOR_AI_NO_UPDATE_CHECK || !isTTY) return null;
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* first check */ }
  const result = (latest) => (latest ? { latest, current, newer: newer(latest, current) } : null);
  if (typeof cache.checkedAt === 'number' && now - cache.checkedAt < DAY && now >= cache.checkedAt) return result(cache.latest);
  let latest = null, ok = true;
  try { latest = await fetchLatest(); } catch { ok = false; }
  const save = { checkedAt: now, latest: ok ? latest : (cache.latest ?? null) };
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(save)); } catch { /* a read-only home only means checking again next time */ }
  return ok ? result(latest) : null;
}

/** The one-line notice, or '' when there is nothing newer. */
export const updateNotice = (u) => (u?.newer ? `conductor-ai ${u.latest} is out (you have ${u.current}): npm install -g conductor-ai@latest · conductor-ai update` : '');
