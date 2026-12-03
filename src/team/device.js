import { randomBytes } from 'node:crypto';
import os from 'node:os';
import { VERSION } from '../version.js';
import { writeSecrets } from '../config.js';
import { safeTeamUrl, saveTeamConfig } from './sync.js';

export async function deviceLogin({ url, fetch: fetcher = fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms)), print = console.log } = {}) {
  if (!safeTeamUrl(url)) throw new Error('team server address must be https (or localhost for testing)');
  const base = url.replace(/\/+$/, '');
  const request = async (path, body) => fetcher(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const start = await request('/v1/device/code', { client: 'sanchalak-cli', version: VERSION, name: os.hostname().slice(0, 100) });
  const code = await start.json();
  if (start.status !== 200) throw new Error(`device login failed: ${start.status}`);
  print(`Code: ${code.user_code}\nOpen: ${code.verification_uri_complete || code.verification_uri}`);
  let interval = Math.max(1, Number(code.interval) || 5), elapsed = 0;
  while (elapsed < (Number(code.expires_in) || 900)) {
    await wait(interval * 1000); elapsed += interval;
    const response = await request('/v1/device/token', { device_code: code.device_code });
    const data = await response.json();
    if (response.status === 200) {
      writeSecrets({ SANCHALAK_TEAM_TOKEN: data.access_token });
      saveTeamConfig({ url: base, device_id: data.device_id, org: data.org, plan: data.plan, salt: randomBytes(32).toString('hex') });
      return data;
    }
    if (data.error === 'authorization_pending') continue;
    if (data.error === 'slow_down') { interval += 5; continue; }
    if (data.error === 'expired_token' || data.error === 'access_denied') throw new Error(data.error);
    throw new Error(`device login failed: ${data.error || response.status}`);
  }
  throw new Error('expired_token');
}
