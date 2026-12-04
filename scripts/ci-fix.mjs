// C6: Turn a failed workflow into a narrowly scoped fix PR. Never push to the failing branch.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { ciConfig } from './ci-review.mjs';

const API = 'https://api.github.com';
const FIX_BRANCH = 'sanchalak/ci-fix-';

/**
 * Why not to act on this event (null = go ahead). workflow_run runs with your secrets even when the failed run came
 * from a fork, so the run's code must come from this repository itself.
 */
export function refuseReason(event, repo, openFixPrs = []) {
  const run = event?.workflow_run;
  if (!run) return 'not a workflow_run event';
  if (run.conclusion !== 'failure') return `the run did not fail (${run.conclusion || 'no conclusion'})`;
  if (!repo || run.head_repository?.full_name !== repo) return `the failed run's code is from ${run.head_repository?.full_name || 'an unknown repository'}, not ${repo}: forks are never fixed with your secrets`;
  if (!['push', 'pull_request'].includes(run.event)) return `runs started by "${run.event}" are not fixed`;
  if (String(run.head_branch || '').startsWith(FIX_BRANCH)) return 'this is a Sanchalak fix branch: fixes are not fixed again';
  if (openFixPrs.length) return `a fix pull request is already open for ${run.head_branch} (#${openFixPrs[0].number})`;
  return null;
}

export function trimLog(text) {
  return String(text || '').split(/\r?\n/).map((line) => line.replace(/^\d{4}-\d\d-\d\d[T ][^ ]+\s+/, '')).slice(-120).join('\n');
}

export function failureText(jobs = [], logs = {}) {
  const failed = jobs.filter((job) => job.conclusion === 'failure');
  return failed.map((job) => {
    const log = typeof logs === 'string' ? logs : logs[job.id] || logs[job.name] || '';
    return `### ${job.name}\n${trimLog(log)}`;
  }).join('\n\n') || 'The workflow failed, but no failed job details were available.';
}

export function fixTask({ workflow, branch, failure }) {
  return `Fix the failure in workflow "${workflow}" on branch "${branch}".\n\nFailure details:\n${failure}\n\nMake the smallest targeted code change, then run the project's verification command. Do not change workflow configuration.`;
}

export function prBody({ failure, changed, notes, verify }) {
  return `Sanchalak tried to fix this failed CI run. Review it before merging: a model wrote it, and only your verify command checked it.\n\n### Failure\n${failure}\n\n### Changed files\n${changed || 'No changed files reported.'}\n\n### Verification\n${verify || 'Not run.'}\n\n### Notes\n${notes || 'None.'}\n`;
}

async function main(env = process.env, { exec = execFileSync, fetch: f = globalThis.fetch } = {}) {
  const summary = (text) => { if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${text}\n`); console.log(text); };
  let event;
  try { event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); }
  catch (e) { summary(`CI fix skipped: no event (${e.message})`); return 1; }
  const run = event.workflow_run;
  const repo = env.GITHUB_REPOSITORY;
  // everything that can be checked without the network first: a fork is refused before any request is made
  const early = refuseReason(event, repo, []);
  if (early) { summary(`CI fix skipped: ${early}`); return 0; }
  const token = env.INPUT_GITHUB_TOKEN || env.GITHUB_TOKEN;
  if (!token) { summary('CI fix skipped: no GITHUB_TOKEN'); return 1; }
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
  const api = async (url, opts = {}) => {
    const res = await f(`${API}${url}`, { ...opts, headers: { ...headers, ...(opts.body ? { 'content-type': 'application/json' } : {}) } });
    if (!res.ok) throw new Error(`${opts.method || 'GET'} ${url} answered ${res.status}`);
    return res;
  };
  try {
    const owner = repo.split('/')[0];
    const open = await (await api(`/repos/${repo}/pulls?state=open&base=${encodeURIComponent(run.head_branch)}&per_page=100`)).json();
    const reason = refuseReason(event, repo, open.filter((pr) => pr.head?.ref?.startsWith(FIX_BRANCH) && (!pr.head?.repo || pr.head.repo.full_name === repo || pr.head.label?.startsWith(`${owner}:`))));
    if (reason) { summary(`CI fix skipped: ${reason}`); return 0; }
    const jobs = ((await (await api(`/repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`)).json()).jobs || []).filter((j) => j.conclusion === 'failure');
    const logs = {};
    for (const job of jobs) { try { logs[job.id] = await (await api(`/repos/${repo}/actions/jobs/${job.id}/logs`)).text(); } catch { /* a missing log: the job and step names still go in */ } }
    const failure = failureText(jobs, logs);
    const work = env.GITHUB_WORKSPACE || process.cwd();
    const branch = `${FIX_BRANCH}${run.id}`;
    const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'sanchalak.js');
    const home = path.join(env.RUNNER_TEMP || os.tmpdir(), `sanchalak-ci-fix-${run.id}`);
    fs.mkdirSync(home, { recursive: true });
    const { config } = ciConfig({ providers: env.INPUT_PROVIDERS || 'kilo-free', env, sandbox: env.INPUT_SANDBOX || 'auto', verify: env.INPUT_VERIFY || '', role: 'fix' });
    if (!config.roles.fix.length) { summary('CI fix skipped: no provider can run (none keyless, and no key set)'); return 1; }
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify(config, null, 2));
    const runEnv = { ...env, SANCHALAK_HOME: home, SANCHALAK_NO_LIVE_CATALOG: '1', SANCHALAK_NO_UPDATE_CHECK: '1', NO_COLOR: '1' };
    const git = (args) => String(exec('git', args, { cwd: work, env: runEnv, encoding: 'utf8' }) ?? '');
    const json = (args) => {
      try { return JSON.parse(exec(process.execPath, [bin, ...args, '--json'], { cwd: work, env: runEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })); }
      catch (e) { try { return JSON.parse(String(e.stdout || '')); } catch { return { error: String(e.stderr || e.message || e).trim().split('\n').pop() }; } }
    };
    git(['checkout', '-B', branch, run.head_sha]);
    // Sanchalak's own run files (.sanchalak/) must never end up in the fix commit
    try { fs.appendFileSync(path.join(work, '.git', 'info', 'exclude'), '\n.sanchalak/\n'); } catch { /* not a plain .git folder: the add below still skips it */ }
    const fix = json(['run', 'fix', fixTask({ workflow: run.name, branch: run.head_branch, failure })]);
    const changed = git(['status', '--porcelain', '--untracked-files=all']).split('\n').filter(Boolean).map((l) => l.slice(3)).filter((p) => !p.startsWith('.sanchalak/'));
    if (!changed.length) { summary(`CI fix: no change was made${fix.error ? ` (${fix.error})` : ''}; no pull request.`); return 0; }
    const verify = json(['verify']);
    if (verify.status !== 'PASS') { summary(`CI fix: the change does not pass verify (${verify.status || verify.error || 'no result'}${verify.cmd ? `, ${verify.cmd}` : ''}); nothing pushed, no pull request.`); return 1; }
    git(['add', '-A', '--', '.', ':(exclude).sanchalak']);
    git(['-c', 'user.name=sanchalak', '-c', 'user.email=sanchalak@users.noreply.github.com', 'commit', '-q', '-m', `sanchalak: fix CI failure in ${run.name} (run ${run.id})`]);
    git(['push', 'origin', `HEAD:refs/heads/${branch}`]); // the new branch only, never --force, never an existing branch
    let notes = '';
    try { notes = (fs.readFileSync(path.resolve(work, fix.report), 'utf8').match(/^#+\s*Notes\b[^\n]*\n([\s\S]*?)(?=^#+\s|$(?![\s\S]))/m) || [])[1]?.trim().slice(0, 3000) || ''; } catch { /* no report */ }
    const pr = await (await api(`/repos/${repo}/pulls`, { method: 'POST', body: JSON.stringify({ title: `Fix CI failure in ${run.name} on ${run.head_branch}`, head: branch, base: run.head_branch,
      body: prBody({ failure, changed: changed.map((c) => `- \`${c}\``).join('\n'), notes, verify: `\`${verify.cmd || 'verify'}\`: ${verify.status}${verify.sandbox && verify.sandbox !== 'none' ? ` (sandbox: ${verify.sandbox})` : ''}` }) }) })).json();
    summary(`CI fix: pull request opened: ${pr.html_url}`);
    return 0;
  } catch (e) { summary(`CI fix failed: ${e.message}`); return 1; }
}

export { main };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`sanchalak: ${e.message}`); process.exitCode = 1; });
}
