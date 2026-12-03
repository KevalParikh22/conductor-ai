import { execFile as nodeExecFile } from 'node:child_process';
import { limitsFor, WINDOW_MS } from './quota.js';

const envValue = (env, ...names) => names.map((n) => env?.[n]).find(Boolean);

export function notifySettings(cfg, env = process.env) {
  const setting = cfg?.settings?.notify;
  const webhook = (typeof setting === 'object' && setting.webhook) || envValue(env, 'SANCHALAK_WEBHOOK', 'CONDUCTOR_AI_WEBHOOK');
  const desktop = setting === true || (typeof setting === 'object' && setting.desktop) || envValue(env, 'SANCHALAK_NOTIFY', 'CONDUCTOR_AI_NOTIFY') === '1';
  return { webhook, desktop: !!desktop };
}

export function batchMessage(batch, nearLimits = []) {
  const text = `Batch complete: ${batch.ok} done, ${batch.failed} failed, ${batch.partial} partial${nearLimits.length ? `. Limits running out: ${nearLimits.map((x) => typeof x === 'string' ? x : x.provider || x.name).join(', ')}` : ''}.`;
  return { text, event: 'batch', done: batch.ok, failed: batch.failed, partial: batch.partial };
}

export async function sendWebhook(url, body, { timeoutMs = 5000, request } = {}) {
  const parsed = new URL(url);
  const loopback = ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) throw new Error('unsafe webhook URL');
  if (!request) throw new Error('webhook request transport required');
  return request(url, body, { timeoutMs });
}

export async function sendDesktop(title, text, { platform = process.platform, exec = nodeExecFile } = {}) {
  const call = (file, args) => new Promise((resolve, reject) => exec(file, args, (err, stdout, stderr) => err ? reject(err) : resolve({ stdout, stderr })));
  if (platform === 'darwin') return call('osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', title, text]);
  if (platform === 'win32') return call('powershell', ['-NoProfile', '-Command', '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($args[0]).Show([Windows.UI.Notifications.ToastNotification]::new([Windows.Data.Xml.Dom.XmlDocument]::new()))', title, text]);
  if (platform === 'linux') return call('notify-send', [title, text]);
  return undefined;
}

export function limitsRunningOut(cfg, { now = Date.now(), state = {} } = {}) {
  const today = new Date(now); today.setHours(0, 0, 0, 0);
  const out = [];
  for (const [provider, p] of Object.entries(cfg?.providers || {})) {
    if (!p.enabled) continue;
    const forecast = p.forecast?.runsOutInMs;
    const limits = limitsFor(p);
    const duration = Math.min(...limits.map((l) => WINDOW_MS[l.per] || Infinity));
    const untilMidnight = today.getTime() + 86400000 - now;
    if (forecast != null && forecast <= untilMidnight && forecast <= duration && state[provider] !== today.toISOString().slice(0, 10)) {
      out.push(provider);
      state[provider] = today.toISOString().slice(0, 10);
    }
  }
  return out;
}

export async function notify(cfg, message, { env = process.env, exec, request } = {}) {
  try {
    if (env?.CI === '1') return;
    const settings = notifySettings(cfg, env);
    const jobs = [];
    if (settings.webhook) {
      const body = { event: message.event, done: message.done, failed: message.failed, partial: message.partial };
      jobs.push(sendWebhook(settings.webhook, body, { request }));
    }
    if (settings.desktop) jobs.push(sendDesktop('Sanchalak', message.text, { exec }));
    await Promise.allSettled(jobs);
  } catch { /* notifications never affect a run */ }
}
