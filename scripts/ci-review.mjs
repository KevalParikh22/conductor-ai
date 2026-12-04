// C6: Sanchalak on pull requests (action.yml runs this). Reviews the PR's diff with your chosen providers, runs the
// project's verify command, and keeps one comment on the PR up to date. Never pushes. On a fork's PR GitHub gives no
// secrets and a read-only token: only keyless providers run, and the result goes to the job summary instead.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { CATALOG, BUILTIN_ALIASES, providerFromCatalog } from '../src/catalog.js';
import { parseFindings } from '../src/review.js';

export const COMMENT_MARKER = '<!-- sanchalak-review -->';
const MAX_FINDINGS = 15;

/** A provider entry for a catalog id or built-in alias; enabled only when it needs no key or its key is in env. */
function providerFor(name, env) {
  const alias = BUILTIN_ALIASES[name];
  const p = alias ? providerFromCatalog(alias[0], alias[1]) : CATALOG[name] ? providerFromCatalog(name) : null;
  if (!p) return null;
  const keyless = !p.apiKeyEnv || p.apiKeyOptional;
  return { ...p, enabled: keyless || !!env[p.apiKeyEnv] };
}

/** The CI config: the providers asked for (unknown names reported), the review chain, sandbox and verify. */
export function ciConfig({ providers = 'kilo-free', env = {}, sandbox = 'auto', verify = '', role = 'review' } = {}) {
  const names = String(providers).split(',').map((s) => s.trim()).filter(Boolean);
  // a review only reads; a fix runs your verify inside the run, so a worker whose fix fails gets the failure back
  const out = { providers: {}, roles: { [role]: [] }, settings: { sandbox, autoVerify: role !== 'review' } };
  const unknown = [], noKey = [];
  for (const name of names) {
    const p = providerFor(name, env);
    if (!p) { unknown.push(name); continue; }
    out.providers[name] = p;
    if (p.enabled) out.roles[role].push(name); else noKey.push(`${name} (set ${p.apiKeyEnv})`);
  }
  if (verify && verify !== 'false' && verify !== 'true') out.settings.verify = verify;
  return { config: out, unknown, noKey };
}

/** The verdict word from a summary's status line ("## VERDICT: CHANGES_REQUESTED" → CHANGES_REQUESTED). */
export const verdictOf = (status) => (String(status || '').match(/VERDICT:\s*\**\s*(APPROVE|CHANGES_REQUESTED)/i) || [])[1]?.toUpperCase() || null;

/** The PR comment: marker, verdict, findings (at most 15), verify, who reviewed. No env, keys or the full report. */
export function prComment({ verdict, findings = [], provider, verify, error, notes = [] }) {
  const L = [COMMENT_MARKER, '## Sanchalak review', ''];
  if (error) L.push(`Review did not finish: ${String(error).split('\n')[0].slice(0, 300)}`, '');
  else L.push(`**${verdict === 'CHANGES_REQUESTED' ? 'Changes requested' : verdict === 'APPROVE' ? 'Approved' : 'No verdict'}**${provider ? ` (reviewed by ${provider})` : ''}`, '');
  if (findings.length) {
    L.push(`### Findings (${findings.length})`);
    for (const f of findings.slice(0, MAX_FINDINGS)) L.push(`- **${f.severity || 'unknown'}** \`${f.file || '?'}${f.line ? `:${f.line}` : ''}\`: ${String(f.text || '').split('\n')[0].replace(/^`?[\w./@-]+:\d+(?:-\d+)?`?:?\s*/, '').slice(0, 300)}`);
    if (findings.length > MAX_FINDINGS) L.push(`- …and ${findings.length - MAX_FINDINGS} more`);
    L.push('');
  } else if (!error) L.push('No findings.', '');
  if (verify) L.push(`**Verify:** ${verify.status}${verify.cmd ? ` (\`${verify.cmd}\`)` : ''}${verify.sandbox && verify.sandbox !== 'none' ? `, sandbox: ${verify.sandbox}` : ', not sandboxed'}`, '');
  for (const n of notes) L.push(`> ${n}`);
  L.push('', '_Advisory: a model reviewed this diff. Check the findings before acting on them._');
  return L.join('\n') + '\n';
}

/** Edit the PR's marker comment, or post one. */
export async function upsertComment({ repo, pr, token, body, fetch: f = globalThis.fetch }) {
  const base = `https://api.github.com/repos/${repo}/issues/${pr}/comments`;
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'x-github-api-version': '2022-11-28' };
  // shortcut: reads the first 100 comments only; on a PR with more, an older marker comment may be missed (a second one is posted)
  const list = await f(`${base}?per_page=100`, { headers });
  if (!list.ok) throw new Error(`listing comments failed (${list.status})`);
  const old = (await list.json()).find((c) => typeof c.body === 'string' && c.body.startsWith(COMMENT_MARKER));
  const res = await f(old ? `https://api.github.com/repos/${repo}/issues/comments/${old.id}` : base, { method: old ? 'PATCH' : 'POST', headers, body: JSON.stringify({ body }) });
  if (!res.ok) throw new Error(`${old ? 'updating' : 'posting'} the comment failed (${res.status})`);
  return old ? 'updated' : 'posted';
}

/** Exit code: 0 unless fail-on asks for more. */
export function exitCode(failOn, { verdict, verify }) {
  const on = String(failOn || '').split(',').map((s) => s.trim());
  if (on.includes('changes') && verdict === 'CHANGES_REQUESTED') return 1;
  if (on.includes('verify') && verify?.status === 'FAIL') return 1;
  return 0;
}

export async function main(env = process.env, { exec = execFileSync, fetch: f = globalThis.fetch } = {}) {
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const pr = event.pull_request;
  if (!pr?.number || !pr.base?.ref) { console.error('sanchalak: this action runs on pull_request events'); return 1; }
  const fork = !!pr.head?.repo?.fork;
  const work = env.GITHUB_WORKSPACE || process.cwd();
  const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'sanchalak.js');
  // settings live outside the repository, in the runner's temp folder, and are gone with the runner
  const home = path.join(env.RUNNER_TEMP || fs.mkdtempSync(path.join(os.tmpdir(), 'sanchalak-ci-')), 'sanchalak-home');
  fs.mkdirSync(home, { recursive: true });
  const { config, unknown, noKey } = ciConfig({ providers: env.INPUT_PROVIDERS || 'kilo-free', env, sandbox: env.INPUT_SANDBOX || 'auto', verify: env.INPUT_VERIFY || '' });
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify(config, null, 2));
  const notes = [];
  if (unknown.length) notes.push(`Unknown providers ignored: ${unknown.join(', ')}.`);
  if (noKey.length) notes.push(`Not used (no key${fork ? ': a fork\'s PR gets no secrets' : ''}): ${noKey.join(', ')}.`);
  const runEnv = { ...env, SANCHALAK_HOME: home, SANCHALAK_NO_LIVE_CATALOG: '1', SANCHALAK_NO_UPDATE_CHECK: '1', NO_COLOR: '1' };
  const json = (args) => {
    try { return JSON.parse(exec(process.execPath, [bin, ...args, '--json'], { cwd: work, env: runEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })); }
    catch (e) { try { return JSON.parse(String(e.stdout || '')); } catch { return { error: String(e.stderr || e.message || e).trim() } } }
  };
  let verdict = null, findings = [], provider = null, error = null;
  if (!config.roles.review.length) error = 'no provider could run (none keyless, and no key set)';
  else {
    const s = json(['review', '--base', `origin/${pr.base.ref}`]);
    if (s.error || !s.winner) error = s.error || 'every provider failed';
    else {
      verdict = verdictOf(s.status);
      provider = s.winner;
      if (!verdict) error = `${s.winner}'s answer had no review in it (no VERDICT line); try another provider`;
      try { findings = parseFindings(fs.readFileSync(path.resolve(work, s.report), 'utf8')); } catch { /* no report: no findings */ }
    }
  }
  const verify = env.INPUT_VERIFY === 'false' ? null : json(['verify']);
  const body = prComment({ verdict, findings, provider, verify: verify && !verify.error ? verify : verify ? { status: 'ERROR', cmd: '' } : null, error, notes });
  const summary = () => { if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, body); };
  if (fork) summary();
  else {
    try { console.log(`sanchalak: comment ${await upsertComment({ repo: env.GITHUB_REPOSITORY, pr: pr.number, token: env.INPUT_GITHUB_TOKEN || env.GITHUB_TOKEN, body, fetch: f })}`); }
    catch (e) { console.error(`sanchalak: ${e.message}; the result is in the job summary`); summary(); }
  }
  return exitCode(env.INPUT_FAIL_ON, { verdict, verify });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`sanchalak: ${e.message}`); process.exitCode = 1; });
}
