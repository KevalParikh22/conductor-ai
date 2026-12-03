import { execFile as nodeExecFile } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { envOf } from './util.js';
import { quotaStatus } from './quota.js';

export function notifySettings(cfg, env = process.env) {
  const setting = cfg?.settings?.notify;
  return {
    webhook: (typeof setting === 'object' && setting.webhook) || envOf('NOTIFY_WEBHOOK', env),
    desktop: typeof setting === 'object' && setting.desktop === true,
  };
}

export function batchMessage(batch, nearLimits = []) {
  const plan = path.basename(batch.plan || '');
  const text = `Batch ${plan} complete: ${batch.ok} done, ${batch.failed} failed, ${batch.partial} partial${nearLimits.length ? `. Limits running out: ${nearLimits.join(', ')}` : ''}.`;
  return { text, event: 'batch', done: batch.ok, failed: batch.failed, partial: batch.partial };
}

export async function sendWebhook(url, body, { timeoutMs = 5000, request } = {}) {
  const parsed = new URL(url);
  const loopback = ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) throw new Error('unsafe webhook URL');
  if (request) return request(url, body, { timeoutMs });
  const transport = parsed.protocol === 'https:' ? https : http;
  const payload = JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = transport.request(parsed, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }, timeout: timeoutMs }, (res) => {
      res.resume();
      if (res.statusCode >= 200 && res.statusCode < 300) resolve(res);
      else reject(new Error(`webhook returned HTTP ${res.statusCode}`));
    });
    req.on('timeout', () => req.destroy(new Error('webhook request timed out')));
    req.on('error', reject);
    req.end(payload);
  });
}

export async function sendDesktop(title, text, { platform = process.platform, exec = nodeExecFile } = {}) {
  const call = (file, args) => new Promise((resolve, reject) => exec(file, args, (err, stdout, stderr) => err ? reject(err) : resolve({ stdout, stderr })));
  if (platform === 'darwin') return call('osascript', ['-e', 'on run argv', '-e', 'display notification (item 2 of argv) with title (item 1 of argv)', '-e', 'end run', title, text]);
  if (platform === 'win32') return call('powershell', ['-NoProfile', '-Command', '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; $template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); $nodes = $template.GetElementsByTagName("text"); $nodes.Item(0).AppendChild($template.CreateTextNode($args[0])) > $null; $nodes.Item(1).AppendChild($template.CreateTextNode($args[1])) > $null; [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("Sanchalak").Show([Windows.UI.Notifications.ToastNotification]::new($template)', title, text]);
  if (platform === 'linux') return call('notify-send', [title, text]);
  return undefined;
}

export function limitsRunningOut(cfg, { now = Date.now(), state = {}, usage } = {}) {
  const day = new Date(now);
  const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const status = quotaStatus(cfg, { now, usage });
  const names = Object.keys(cfg?.providers || {}).filter((name) => {
    if (cfg.providers[name].enabled === false || state.notified?.[name] === date) return false;
    const runsOut = status[name]?.forecast?.runsOutInMs;
    return runsOut != null && now + runsOut < midnight;
  });
  const notified = { ...(state.notified || {}) };
  for (const name of names) notified[name] = date;
  return { names, state: { ...state, notified } };
}

export async function notify(cfg, message, { env = process.env, exec, request } = {}) {
  try {
    if (env?.CI) return;
    const settings = notifySettings(cfg, env);
    const jobs = [];
    if (settings.webhook) {
      const body = { text: message.text, event: message.event, done: message.done, failed: message.failed, partial: message.partial };
      jobs.push(sendWebhook(settings.webhook, body, { request }));
    }
    if (settings.desktop) jobs.push(sendDesktop('Sanchalak', message.text, { exec }));
    await Promise.allSettled(jobs);
  } catch { /* notifications never affect a run */ }
}
