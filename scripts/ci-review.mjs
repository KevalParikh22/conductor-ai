import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { DEFAULT_PROVIDERS } from '../src/presets.js';

export const COMMENT_MARKER = '<!-- sanchalak-ci-review -->';

export function ciConfig({ providers = {}, env = {}, sandbox = 'off', verify = true } = {}) {
  const entries = Array.isArray(providers) ? providers.map((p) => [p.name, p]) : Object.entries(providers);
  const configured = {};
  for (const [name, provider] of entries) {
    const key = provider.apiKeyEnv;
    const enabled = name === 'kilo-free' || !key || Boolean(env[key]);
    configured[name] = { ...provider, enabled };
  }
  if (!configured['kilo-free']) configured['kilo-free'] = { type: 'openai', enabled: true, apiKeyEnv: '', model: '' };
  return { version: 1, providers: configured, settings: { sandbox, verify } };
}

function summaryText(summary) {
  if (typeof summary === 'string') {
    try { return summaryText(JSON.parse(summary)); } catch { return summary; }
  }
  if (summary == null) return 'No review summary was produced.';
  if (Array.isArray(summary.findings)) {
    const heading = summary.verdict ? `## ${summary.verdict}` : '## Findings';
    return [heading, ...summary.findings.map((f) => typeof f === 'string' ? `- ${f}` : `- ${f.severity ? `[${f.severity}] ` : ''}${f.file || ''}${f.line ? `:${f.line}` : ''}${f.file ? ': ' : ''}${f.message || f.title || JSON.stringify(f)}`)].join('\n');
  }
  return typeof summary.summary === 'string' ? summary.summary : JSON.stringify(summary, null, 2);
}

export function prComment({ summary, verify, provider, env = process.env } = {}) {
  let text = summaryText(summary);
  const secrets = Object.values(env).filter((v) => typeof v === 'string' && v.length > 0).sort((a, b) => b.length - a.length);
  for (const secret of secrets) text = text.split(secret).join('[redacted]');
  const findings = text.split('\n').filter((line) => /^\s*(?:[-*+]\s+|\d+[.)]\s+|\[[^]]+])/.test(line));
  const shown = findings.slice(0, 15);
  if (findings.length > 15) shown.push(`- ${findings.length - 15} more finding(s) omitted.`);
  const body = findings.length ? shown.join('\n') : text;
  return `${COMMENT_MARKER}\n## Sanchalak CI review\n\n${body}\n\n${verify === false ? 'Verification was skipped.' : 'Verification completed.'}${provider ? `\n\nProvider: ${provider}` : ''}`;
}

export async function upsertComment({ repo, pr, token, body, fetch: fetchImpl = globalThis.fetch }) {
  const base = `https://api.github.com/repos/${repo}/issues/${pr}/comments`;
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'x-github-api-version': '2022-11-28' };
  const response = await fetchImpl(`${base}?per_page=100`, { headers });
  if (!response.ok) throw new Error(`GitHub comment lookup failed (${response.status})`);
  const comments = await response.json();
  const old = comments.find((comment) => comment.body?.includes(COMMENT_MARKER));
  const result = await fetchImpl(old ? `${base}/${old.id}` : base, {
    method: old ? 'PATCH' : 'POST', headers, body: JSON.stringify({ body }),
  });
  if (!result.ok) throw new Error(`GitHub comment update failed (${result.status})`);
  return result.json();
}

export async function main(env = process.env) {
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const pr = event.pull_request;
  if (!pr?.number || !pr.base?.ref) throw new Error('GitHub event is missing pull request details');
  const workspace = env.GITHUB_WORKSPACE || process.cwd();
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const binary = path.resolve(scriptDir, '../bin/sanchalak.js');
  const home = env.SANCHALAK_HOME || path.join(workspace, '.sanchalak-ci');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify(ciConfig({ providers: DEFAULT_PROVIDERS, env, sandbox: env.SANCHALAK_CI_SANDBOX || 'off', verify: env.SANCHALAK_CI_VERIFY !== 'false' }), null, 2));
  const runEnv = { ...env, SANCHALAK_HOME: home, SANCHALAK_NO_LIVE_CATALOG: '1', SANCHALAK_NO_UPDATE_CHECK: '1' };
  let review;
  let verified = false;
  try {
    review = execFileSync(process.execPath, [binary, 'review', '--base', `origin/${pr.base.ref}`, '--json'], { cwd: workspace, env: runEnv, encoding: 'utf8' });
    if (env.SANCHALAK_CI_VERIFY !== 'false') {
      execFileSync(process.execPath, [binary, 'verify', '--json'], { cwd: workspace, env: runEnv, encoding: 'utf8' });
      verified = true;
    }
  } catch (error) {
    review = error.stdout?.toString() || error.stderr?.toString() || error.message;
  }
  const body = prComment({ summary: review, verify: verified, provider: env.SANCHALAK_CI_PROVIDER, env });
  const writeSummary = () => { if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${body}\n`); };
  if (pr.head?.repo?.fork) { writeSummary(); return 0; }
  try {
    await upsertComment({ repo: env.GITHUB_REPOSITORY, pr: pr.number, token: env.GITHUB_TOKEN, body });
    return 0;
  } catch {
    writeSummary();
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }).catch((error) => { console.error(error.message); process.exitCode = 1; });
}
