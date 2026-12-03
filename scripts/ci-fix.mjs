// C6: Turn a failed workflow into a narrowly scoped fix PR. Never push to the failing branch.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { ciConfig } from './ci-review.mjs';

const API = 'https://api.github.com';
const FIX_BRANCH = 'sanchalak/ci-fix-';

export function refuseReason(event, repo, openFixPrs = []) {
  const run = event?.workflow_run;
  if (!run) return 'not a workflow_run event';
  if (run.head_repository?.fork || repo?.fork) return 'fork workflow runs are refused';
  if (String(run.head_branch || '').startsWith(FIX_BRANCH)) return 'CI fix branches are refused';
  if (run.conclusion !== 'failure') return 'workflow did not fail';
  if (openFixPrs.length) return 'an open CI fix pull request already exists';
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
  return `Automated fix for a failed workflow.\n\n### Failure\n${failure}\n\n### Changed files\n${changed || 'No changed files reported.'}\n\n### Verification\n${verify || 'Not run.'}\n\n### Notes\n${notes || 'None.'}\n`;
}

async function main(env = process.env, { exec = execFileSync, fetch: f = globalThis.fetch } = {}) {
  const summary = (text) => { if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${text}\n`); };
  let event;
  try { event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8')); }
  catch (e) { summary(`CI fix skipped: ${e.message}`); return 1; }
  const run = event.workflow_run;
  const repoName = env.GITHUB_REPOSITORY || run?.repository?.full_name;
  const token = env.GITHUB_TOKEN;
  const headers = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' };
  let open = [];
  if (run && !run.head_repository?.fork && !String(run.head_branch || '').startsWith(FIX_BRANCH) && run.conclusion === 'failure' && repoName && token) {
    const res = await f(`${API}/repos/${repoName}/pulls?state=open&per_page=100`, { headers });
    if (!res.ok) { summary(`CI fix skipped: listing pull requests failed (${res.status})`); return 1; }
    open = (await res.json()).filter((pr) => pr.head?.ref?.startsWith(FIX_BRANCH));
  }
  const reason = refuseReason(event, run?.repository, open);
  if (reason) { summary(`CI fix skipped: ${reason}`); return 0; }
  if (!repoName || !token) { summary('CI fix skipped: repository or GITHUB_TOKEN is missing'); return 1; }
  try {
    const jobsRes = await f(`${API}/repos/${repoName}/actions/runs/${run.id}/jobs?per_page=100`, { headers });
    if (!jobsRes.ok) throw new Error(`listing jobs failed (${jobsRes.status})`);
    const jobs = (await jobsRes.json()).jobs || [];
    const logs = {};
    for (const job of jobs.filter((item) => item.conclusion === 'failure')) {
      const logRes = await f(`${API}/repos/${repoName}/actions/jobs/${job.id}/logs`, { headers });
      if (logRes.ok) logs[job.id] = trimLog(await logRes.text());
    }
    const failure = failureText(jobs, logs);
    const work = env.GITHUB_WORKSPACE || process.cwd();
    const branch = `${FIX_BRANCH}${run.id}`;
    const bin = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'sanchalak.js');
    const runner = env.RUNNER_TEMP || work;
    const home = path.join(runner, `sanchalak-ci-fix-${run.id}`);
    fs.mkdirSync(home, { recursive: true });
    const { config } = ciConfig({ providers: env.INPUT_PROVIDERS || 'kilo-free', env, sandbox: env.INPUT_SANDBOX || 'auto', verify: env.INPUT_VERIFY || '', role: 'fix' });
    fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify(config, null, 2));
    const runEnv = { ...env, SANCHALAK_HOME: home, SANCHALAK_NO_LIVE_CATALOG: '1', SANCHALAK_NO_UPDATE_CHECK: '1', NO_COLOR: '1' };
    const git = (args) => exec('git', args, { cwd: work, env: runEnv, encoding: 'utf8' });
    const cli = (args) => exec(process.execPath, [bin, ...args], { cwd: work, env: runEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    git(['fetch', 'origin', run.head_sha]);
    git(['checkout', '-B', branch, run.head_sha]);
    cli(['fix', fixTask({ workflow: run.name, branch: run.head_branch, failure })]);
    const verify = String(cli(['verify']) || '').trim();
    const changed = String(git(['diff', '--name-only'])).trim();
    if (!changed) { summary('CI fix finished without changes; no pull request was opened.'); return 0; }
    git(['add', '--', '.']);
    git(['commit', '-m', `fix: resolve ${run.name} CI failure`]);
    git(['push', 'origin', `HEAD:refs/heads/${branch}`]);
    const created = await f(`${API}/repos/${repoName}/pulls`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ title: `fix: resolve ${run.name} CI failure`, head: branch, base: run.head_branch, body: prBody({ failure, changed, notes: '', verify }) }) });
    if (!created.ok) throw new Error(`creating pull request failed (${created.status})`);
    summary(`CI fix pull request opened: ${(await created.json()).html_url}`);
    return 0;
  } catch (e) { summary(`CI fix failed: ${e.message}`); return 1; }
}

export { main };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(`sanchalak: ${e.message}`); process.exitCode = 1; });
}
