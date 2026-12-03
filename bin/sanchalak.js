#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { loadConfig, findProjectRoot, validateConfig, GLOBAL_CONFIG, GLOBAL_SECRETS, projectConfigPath, readScope, providerPermissions, readOnlyEnforced, readOverrideMissing, optionalNoKey } from '../src/config.js';
import { dispatch, formatSummary, UsageError, clearCooldowns, getCooldowns, chooseChain, extractTask, taskFiles, parseDuration } from '../src/core.js';
import { runBatch, formatBatch, planBatch } from '../src/batch.js';
import { listWorktrees, removeWorktree, readWorktreeMeta } from '../src/worktree.js';
import { listSkills, setSkillOn, newSkill, addSkill, githubSkills, installGithubSkills, removeSkill, syncSkills, globalSkillsDir, projectSkillsDir } from '../src/skills.js';
import { statusReport, statusData } from '../src/status.js';
import { runVerify, detectVerify } from '../src/verify.js';
import { checkPlan, formatPlanCheck, planWarnings } from '../src/plancheck.js';
import { listEvals, checkEvals, runEvals, formatEvals, loadResult } from '../src/evals.js';
import { failureStats, formatFailureStats, qualityStats, formatQualityStats } from '../src/stats.js';
import { readLessons, addLesson, removeLesson, promoteLesson, GUIDANCE, promotable, PROMOTE_AT } from '../src/lessons.js';
import { readRules, newRule, syncControllerFiles, checkControllerFiles, rulesDir, allControllers, controllerErrors } from '../src/controllers.js';
import { runHook, recordVerify, setGuards, switchGuards, guardsOn, allowCommit, readVerifyState, GUARD_SUPPORTED } from '../src/guard.js';
import { readBlock, writeBlock } from '../src/localfiles.js';
import { initProject, setupGlobal } from '../src/init.js';
import { startMcpServer } from '../src/mcp.js';
import { testProvider } from '../src/providers.js';
import { doctorData } from '../src/doctor.js';
import { listFreeModels, listProviderModels } from '../src/models.js';
import { CLI_PRESETS, ROLES, CONTROLLERS, controllerWorker } from '../src/presets.js';
import { VERSION } from '../src/version.js';
import { checkForUpdate, registryLatest, newer, updateNotice } from '../src/update.js';
import { quotaStatus, formatQuota, freeProviders, formatFree, nearLimit } from '../src/quota.js';
import { which, rel, keyValue, untilText, wrapForTerminal, copyToClipboard, migrateGlobalDir, GLOBAL_DIR, readJSON, writeJSON } from '../src/util.js';
import { batchMessage, limitsRunningOut, notify, notifySettings } from '../src/notify.js';
import { usageReport, formatUsage, recordSaving } from '../src/usage.js';
import { listRuns, readRun, formatRuns, runDetail, runGates, formatGates, recheckRuns, formatRecheck } from '../src/runs.js';
import { CATALOG, CATEGORIES, urlFields } from '../src/catalog.js';
import { runAdd, catalogStatus, detect, enableDetected, enableLocal, keyList, interactive, askSecret, confirm, choose } from '../src/setup.js';
import { detectLocal } from '../src/local.js';
import { writeSecrets, writeScope } from '../src/config.js';
import { ROUTE_TEMPLATES, resolveTemplate, addTemplates, starterIds, describeRoute, routeErrors } from '../src/routing.js';
import { compactDiff } from '../src/diffview.js';
import { runProgress, batchProgress } from '../src/progress.js';
import { runDemo } from '../src/demo.js';
import { importAnswer, importResearch, ImportError } from '../src/manual.js';
import { accountsEnabled, accountStatus, addAccount, checkAccount, loginAccount, orderAccounts, providersWithAccounts, removeAccount, renameAccount, setAccountEnabled } from '../src/accounts.js';
import { LIVE_URL, loadLive, refreshLive } from '../src/livecatalog.js';
import { askAssistant } from '../src/assistant.js';
import { deviceLogin } from '../src/team/device.js';
import { teamConfig, teamEnabled, readOutbox, syncOutbox, safeTeamUrl, autoSync } from '../src/team/sync.js';
import { replay, formatCompare } from '../src/replay.js';
import { startPlay, runPlay, listPlays, readPlay, playCompareRows } from '../src/playground.js';
import { listWorkflows, loadWorkflow, saveWorkflow, removeWorkflow, runWorkflow, formatWorkflowRun } from '../src/workflows.js';

const HELP = `sanchalak ${VERSION}: your coding agent (Claude Code, Codex, Antigravity, OpenCode) plans and reviews; cheaper models do the work.

Start
  sanchalak setup                 guided setup: finds your agents and keys, adds a free provider
  sanchalak add <provider>        add one of ${Object.keys(CATALOG).length} chat APIs (see: sanchalak providers)
  sanchalak init                  set up the current project
  sanchalak ui                    settings page
  sanchalak demo                  see it work end to end on a throwaway project (about 2 minutes)
  sanchalak doctor [--live]       check everything
  sanchalak free                  every free provider you can use: limits, bonus, data use
  sanchalak quota                 how much of each free limit you've used, and when it resets
  sanchalak update                is a newer version out? install it

Work
  sanchalak <role> "task"         roles: ${Object.keys(ROLES).join(', ')}
  sanchalak <role> --plan <file> --task T1
  sanchalak batch --plan <file> --tasks T1,T2   parallel, one worktree each
  sanchalak diff [branch]         compact diff to review (lockfiles hidden, whitespace ignored)
  sanchalak runs                  what ran, who did it, verify results
  sanchalak retry <task> --note … the same worker fixes its task in place
  sanchalak skills                your skill library: one set for every controller and worker

All commands and options: sanchalak help all   Ask a question: sanchalak help <question>`;

const HELP_ALL = `sanchalak ${VERSION}: one controller (Claude Code, Codex, Antigravity or OpenCode), many worker LLMs.

Setup
  sanchalak setup [--yes]              guided first-time setup: finds your agents and keys, adds a free provider, tests
  sanchalak providers [--free] [--search x] [--json]   every provider sanchalak can add (${Object.keys(CATALOG).length}), with status
  sanchalak catalog status | refresh   inspect or refresh the live provider catalog
  sanchalak add <provider> [--model m] [--yes] [--project]   add one: key, model, test, role chains
  sanchalak keys [set NAME | rm NAME]  list, set (hidden input or stdin) or remove API keys${accountsEnabled() ? '\n  sanchalak accounts [<provider>] | add|login|check|rename|rm|order|on|off   manage CLI logins' : ''}
  sanchalak team login|status|sync|logout|forget   connect and manage Team
  sanchalak local [--enable]           find local model servers (Ollama, LM Studio, llama.cpp…) and turn them on
  sanchalak init [--controller <c>] [--verify "<cmd>"] [--guards] [--vscode] [--no-mcp] [--share]   add sanchalak to the current project (its files go in .gitignore unless --share)
                                       controllers: ${Object.keys(CONTROLLERS).join(', ')} (or your own: sanchalak controller add)
  sanchalak demo [--keep] [--provider p] [--free]   a throwaway project, 2 tasks handed out in parallel, merged and tested;
                                       --free: free models only, none of your own quota
  sanchalak ui [--port 4545] [--no-open]   settings page
  sanchalak doctor [--live] [--details] [--json]   check installs and keys (--live sends a test prompt)
  sanchalak free [--json]              free providers: limits, sign-up bonus, data use, and the command to add each
  sanchalak quota [--json]             your use of each enabled provider's free limits, reset times and a forecast
  sanchalak update [--yes]             check npm for a newer sanchalak and install it (asks first unless --yes)

Work (normally called by the controller)
  sanchalak run <role> [task text] [options]      (or just: sanchalak <role> ...)
     roles: ${Object.entries(ROLES).map(([r, m]) => `${r}${m.mode === 'read' ? '(ro)' : ''}`).join(' ')}
     --plan <file> --task <id>   take the task from a plan file
     --provider <name>           try this provider first
     --chain a,b,c               use exactly this chain (no smart reordering)
     --note "<feedback>"         extra instructions (use on retries)
     --files a,b                 context files for API (chat) providers
     --base <ref> --focus "..."  review options
     --save <file>               ask: save the answer
     --worktree [--replace]      run in its own checkout on branch sanchalak/<id> and commit there
     --continue                  keep working in the task's existing worktree (same worker by default; add --note)
     --timeout 45m               stop a worker after this and try the next (default: settings.timeoutSec, or 2× the task eta)
     --priority save|balanced    tokens against time (default: settings.priority, balanced). See docs/CONFIGURATION.md
     --review / --no-review      force or skip the independent review (default: only for risky work)
     --no-verify --no-escalate --allow-no-repro --allow-unverified --allow-scope --allow-weak-plan --allow-dirty --allow-open-questions --json
                                 exit 4 = the worker wrote code but no verify command proved it (--allow-unverified accepts it)
  sanchalak batch --plan <file> --tasks T1,T2,T3 [--concurrency 4] [--role r] [--provider p] [--replace] [--json]
  sanchalak batch --plan <file> --all              every worker task in the plan, started as soon as its depends are merged (implies --merge)
     --merge                     merge each task that passed into your branch (one at a time), run verify on the merged
                                 code, and stop at the first conflict or failing verify. Needs a clean checkout
  sanchalak diff [branch | A..B] [--lines 200]   compact diff for review (default: working tree, new files included)
  sanchalak route "task" [--role r] [--files a,b] | --plan f --task T1   which providers would take a task, and why
  sanchalak route --rules | --templates | --add starter|<id,id> | --rm <n> [--global]   list, add or remove routing rules
  sanchalak plan check <file> [--task T1,T2]   is each task ready for a worker? (files, checkable acceptance, verify, size)
  sanchalak stats [--failures] [--days 30]   first-try accept rate and the alpha gate; --failures: why work fails, biggest cause first
  sanchalak rules [list] | new <name> [--paths "src/api/**"] | sync   project rules, written in each controller's own format
  sanchalak guard [status] | on | off | allow   block the controller's git push while the last verify failed; commits stay allowed (Claude Code, Antigravity)
  sanchalak lessons [list] | add "text" [--files a,b] [--role r] | rm <id> | promote <id>   what earlier work taught (in later prompts and routing)
  sanchalak verify                     run the project's verify command
  sanchalak skills [list] | new <name> | add <path> | on|off <name> | rm <name> | sync   one skill library for every controller and worker
  sanchalak retry <task> --note "…" [--provider p]   the task's worker continues in its worktree with your note
  sanchalak replay <run> --provider a,b [--json]       compare providers on the original task
  sanchalak playground "task" --provider a,b [--role build] [--files x,y] [--json]   compare workers on one task
  sanchalak playground list | show <id>                inspect playground runs
  sanchalak workflow list | show <name> | run <name> "task" [--files a,b] [--json]
  sanchalak workflow new <name> --steps build,test[,docs] [--review] [--global] | rm <name> [--global]
  sanchalak worktree [list] | rm <id>|--all [--force]
  sanchalak help <question>            ask about this setup

Inspect
  sanchalak runs [--limit 20] [--json] | runs show <run>
  sanchalak runs recheck [<run>…] [--json]   run verify again for failed runs (all of them when none given), on the code each one
                                       made; their status updates. For cron: 0 * * * * cd <project> && sanchalak runs recheck
  sanchalak usage [--days 7] [--json]  runs, tokens and cost per provider
  sanchalak status [--json]            providers, chains and repo state
  sanchalak models [provider] [--all]  current models of an API provider
  sanchalak cooldown [--clear [name]]  rate-limit cooldowns
  sanchalak config path                config file locations
  sanchalak mcp                        run as an MCP server (stdio)

Experimental (works, may change; not covered by the alpha's promises)
  run/batch --priority speed           races small tasks and gives slow batch tasks a second attempt; spends more tokens
  run --race / --no-race               the 2 fastest free routes together; the first to pass every check wins (settings.race)
  run --samples N                      N attempts on different providers in parallel, keep the best by checks
  run|batch --pair                     after a build or fix passes, a worker from another model family writes tests to break it; failures go back for one fix round
  sanchalak eval [list] | check | run [--tasks a,b] [--provider p | --chain a,b] [--repeat N] [--pass-k K] [--samples N] [--label x] [--compare last|<file>] [--keep] [--lessons <file> | --no-lessons]
  eval run --repeat N                  N independent runs per task, for error bars (95% interval, pass@k, likely real / within noise)
  eval run --samples N                 best of N attempts inside one run (not a repeat)
                                       measure sanchalak on fixed tasks with hidden tests (check = prove the tasks are fair, no LLM)
  sanchalak controller [list] | add <name> --like <existing> | check   controllers as data: add one that reads the same formats
  sanchalak import <run> [file | -]    web chat bridge: your answer from a web chat for a run with --provider manual
                                       (the manual provider is off by default: turn it on in sanchalak ui)
  sanchalak import --research <file> [--save docs/research/x.md]   file a web chat's research report into the project
  Beta agents (off until you turn them on): Copilot CLI, Grok Build, Kiro, Aider, Goose, Kimi

Exit codes: 0 ok · 2 usage/unsafe state · 3 every provider failed (controller takes over) · 4 unverified · 5 waiting for your answer (--provider manual)`;

/** sanchalak skills [list] | new <name> | add <path> | on|off <name> | rm <name> | sync: one skill library for every controller. */
async function skillsCmd(o) {
  const root = findProjectRoot();
  const [sub = 'list', name] = o._;
  const scope = o.project ? 'project' : 'global';
  const synced = () => { const r = syncSkills(root); const n = (r.added.length + r.updated.length) / 2; console.log(`synced: ${n} active skill${n === 1 ? '' : 's'} → .claude/skills and .agents/skills${r.removed.length ? ` (${r.removed.length / 2} removed)` : ''}`); r.skipped.forEach((s) => console.log(`- not synced: ${s}`)); };
  const need = () => { if (!name) throw new UsageError(`usage: sanchalak skills ${sub} <name>`); };
  switch (sub) {
    case 'list': case 'ls': {
      const all = listSkills(root);
      if (o.json) { console.log(JSON.stringify(all, null, 2)); return 0; }
      if (!all.length) {
        console.log(`No skills yet. Your library: ${globalSkillsDir()} (all projects) and ${rel(root, projectSkillsDir(root))} (this project).`);
        console.log('Make one:   sanchalak skills new php-conventions --description "How PHP is written here" --files "*.php"');
        console.log('Or add one: sanchalak skills add ./path/to/skill-folder   (or a GitHub link: sanchalak skills add https://github.com/<owner>/<repo>)');
        return 0;
      }
      console.log('Skills for this project (✓ on, ○ off). Controllers load them natively; workers get the ones that match their task.\n');
      for (const s of all) {
        const when = Object.entries(s.when).filter(([k]) => ['roles', 'files', 'text'].includes(k)).map(([k, v]) => `${k} ${v}`).join(' · ') || 'every task';
        console.log(`  ${s.on ? '✓' : '○'} ${s.name.padEnd(24)} ${s.scope.padEnd(8)} ${fit(s.description, termWidth() - 50)}`);
        console.log(`    ${''.padEnd(24)} ${''.padEnd(8)} workers: ${when}`);
      }
      console.log('\nSwitch for this project: sanchalak skills off <name> | on <name>   Edit: open the SKILL.md, then sanchalak skills sync');
      return 0;
    }
    case 'new': {
      need();
      const dir = newSkill(root, name, { scope, description: o.description, files: o.files, roles: o.roles, text: o.text });
      console.log(`✓ created ${path.join(dir, 'SKILL.md')} (${scope}). Write the instructions in it, then: sanchalak skills sync`);
      synced(); return 0;
    }
    case 'add': {
      need();
      if (/^https?:\/\//i.test(name)) { // a GitHub link: list what it holds, install one or (with --all) every skill in it
        const found = await githubSkills(name);
        if (!found.skills.length) throw new UsageError(`no SKILL.md folders in ${found.repo}${found.sub ? `/${found.sub}` : ''}`);
        if (found.skills.length > 1 && !o.all) {
          console.log(`${found.repo} has ${found.skills.length} skills:\n`);
          for (const s of found.skills) console.log(`  ${s.name.padEnd(28)} ${fit(s.description, termWidth() - 34)}\n  ${''.padEnd(28)} ${s.path}${s.otherFiles ? ` · ${s.otherFiles} other file${s.otherFiles === 1 ? '' : 's'}` : ''}`);
          console.log(`\nAdd one with its folder link (…/tree/<branch>/<path>), or all of them with --all.`);
          return 0;
        }
        const added = await installGithubSkills(root, name, found.skills.map((s) => s.path), { scope });
        console.log(`✓ added ${added.map((a) => a.name).join(', ')} to the ${scope} library from ${found.repo}`);
        synced(); return 0;
      }
      const r = addSkill(root, name, { scope, name: o.name });
      console.log(`✓ added ${r.name} to the ${scope} library (${r.dir})`);
      synced(); return 0;
    }
    case 'on': case 'off': {
      need();
      if (!listSkills(root).some((s) => s.name === name)) throw new UsageError(`no skill "${name}" (see: sanchalak skills)`);
      setSkillOn(root, name, sub === 'on');
      console.log(`✓ ${name} ${sub} for this project`);
      synced(); return 0;
    }
    case 'rm': case 'remove': {
      need();
      const s = removeSkill(root, name, { scope: o.global ? 'global' : o.project ? 'project' : undefined });
      console.log(`✓ removed ${name} from the ${s.scope} library`);
      return 0;
    }
    case 'sync': synced(); return 0;
    default: throw new UsageError('usage: sanchalak skills [list] | new <name> [--project] [--description …] [--files …] [--roles …] | add <path or GitHub link> [--project] [--all] | on|off <name> | rm <name> | sync');
  }
}

/** sanchalak route --rules | --templates | --add | --rm: manage routing rules (project scope unless --global). */
function routeRules(cfg, o) {
  const scope = o.global ? 'global' : 'project';
  const where = scope === 'global' ? GLOBAL_CONFIG : projectConfigPath(cfg.root);
  if (o.templates) {
    const have = new Set((cfg.routes || []).map((r) => r.from).filter(Boolean));
    console.log('Rule library (★ = in the starter set). Add with: sanchalak route --add <id>   or   --add starter\n');
    for (const t of ROUTE_TEMPLATES) {
      const r = resolveTemplate(t, cfg.providers, { exclude: [controllerWorker(cfg.controller)] });
      console.log(`${t.starter ? '★' : ' '} ${t.id.padEnd(13)} ${t.label}${have.has(t.id) ? '   [added]' : ''}`);
      console.log(`  ${''.padEnd(13)} ${describeRoute(r.route).replace(/ → .*/, '')} → ${r.missing ? `(${r.missing})` : [].concat(r.route.provider).join(', ')}`);
      console.log(`  ${''.padEnd(13)} ${t.why}`);
    }
    console.log('\nGuide: docs/ROUTING.md');
    return 0;
  }
  if (o.add || o.rm) {
    const data = readScope(scope, cfg.root);
    let routes = Array.isArray(data.routes) ? data.routes : scope === 'project' && Array.isArray(cfg.routes) ? [...cfg.routes] : [];
    if (o.rm) {
      const n = Number(o.rm);
      if (!Number.isInteger(n) || n < 1 || n > routes.length) throw new UsageError(`--rm takes a rule number from 1 to ${routes.length} (see sanchalak route --rules${o.global ? ' --global' : ''})`);
      const [gone] = routes.splice(n - 1, 1);
      console.log(`✓ removed rule ${n}: ${describeRoute(gone)}`);
    } else {
      const ids = String(o.add).split(',').map((x) => x.trim()).filter(Boolean).flatMap((x) => (x === 'starter' ? starterIds() : [x]));
      const r = addTemplates(routes, ids, cfg.providers, { exclude: [controllerWorker(cfg.controller)] });
      routes = r.routes;
      for (const id of r.added) console.log(`✓ added ${id}: ${describeRoute(routes.find((x) => x.from === id))}`);
      for (const s of r.skipped) console.log(`- skipped ${s.id}: ${s.why}`);
      if (!r.added.length) return r.skipped.some((s) => s.why === 'no such template') ? (console.log('See the ids with: sanchalak route --templates'), 1) : 0;
    }
    const errors = routeErrors(routes, cfg.providers);
    if (errors.length) throw new UsageError(errors.join('; '));
    writeScope(scope, cfg.root, { ...data, routes });
    console.log(`saved to ${where}. Try one: sanchalak route "fix the login form" --files src/Login.tsx`);
    return 0;
  }
  const routes = cfg.routes || [];
  if (!routes.length) { console.log('No routing rules. The smart selector orders each chain.\nStart with: sanchalak route --add starter   (see the list: sanchalak route --templates)'); return 0; }
  console.log('Routing rules, first match wins:');
  routes.forEach((r, i) => console.log(`  ${String(i + 1).padStart(2)}. ${describeRoute(r)}${r.from ? `   (${r.from})` : ''}`));
  return 0;
}

/** A controller entry, built-in or your own (V6). */
const ctrl = (n) => allControllers(findProjectRoot())[n] || {};

const COMMANDS = ['import', 'update', 'quota', 'free', 'demo', 'controller', 'lessons', 'stats', 'guard', 'rules', 'eval', 'plan', 'skills', 'setup', 'providers', 'add', 'keys', 'accounts', 'team', 'local', 'route', 'diff', 'init', 'ui', 'mcp', 'status', 'doctor', 'verify', 'run', 'models', 'batch', 'worktree', 'runs', 'usage', 'cooldown', 'config', 'retry', 'replay', 'playground', 'workflow', 'help'];

async function notifyLimitAlerts(cfg) {
  // only when a channel is set up: otherwise a limit would be marked "told" without anyone being told
  const ch = notifySettings(cfg);
  if (process.env.CI || (!ch.webhook && !ch.desktop)) return;
  const file = path.join(GLOBAL_DIR, 'state.json');
  const state = readJSON(file, {});
  const result = limitsRunningOut(cfg, { state: state.limitNotifications || {} });
  if (!result.names.length) return;
  state.limitNotifications = result.state;
  writeJSON(file, state);
  await notify(cfg, { event: 'limit', text: `Limits running out: ${result.names.join(', ')}` });
}

/** The command closest to a typo (edit distance ≤ 2), or null. */
function closest(word, options) {
  // edit distance where swapping two neighbouring letters (stauts → status) counts as one edit
  const d = (a, b) => {
    const m = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) m[i][j] = Math.min(m[i][j], m[i - 2][j - 2] + 1);
      }
    }
    return m[a.length][b.length];
  };
  const scored = [...new Set(options)].map((o) => [o, d(word.toLowerCase(), o)]).sort((x, y) => x[1] - y[1]);
  if (!scored.length || scored[0][1] > 2) return null;
  // a tie (runz: run or runs) names both, best first
  return scored.filter(([, n]) => n === scored[0][1]).slice(0, 2).map(([o]) => o).join(' or sanchalak ');
}

// Colour for people at a terminal: ✓ green, ✗ red, ⚠ and WARNING yellow, ○ dim. Off for pipes, NO_COLOR, --no-color
// and TERM=dumb, so logs and controllers reading the output get plain text.
const useColor = () => (!!process.env.FORCE_COLOR && process.env.FORCE_COLOR !== '0')
  || (process.stdout.isTTY && !('NO_COLOR' in process.env) && process.env.TERM !== 'dumb' && !process.argv.includes('--no-color'));
function colorize(s) {
  return s.replace(/✓/g, '\x1b[32m✓\x1b[39m').replace(/✗/g, '\x1b[31m✗\x1b[39m').replace(/⚠/g, '\x1b[33m⚠\x1b[39m')
    .replace(/○/g, '\x1b[2m○\x1b[22m').replace(/^(WARNING:|next:)/gm, (m) => (m === 'next:' ? `\x1b[36m${m}\x1b[39m` : `\x1b[33m${m}\x1b[39m`))
    .replace(/^(={5,}.*={5,})$/gm, '\x1b[1m$1\x1b[22m');
}

const termWidth = () => (process.stdout.isTTY && process.stdout.columns) || 120;
/** Shorten text to max characters at a word boundary, with "…" when cut. */
function fit(text, max) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  if (max < 12 || t.length <= max) return max < 12 ? '' : t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : cut.length).replace(/[\s,;:(—–-]+$/, '')}…`;
}

/** --timeout 45m / 2h / 90 (minutes) → ms, or undefined. */
const priorityOpt = (o) => {
  if (o.priority === undefined) return undefined;
  if (!['save', 'balanced', 'speed'].includes(o.priority)) throw new UsageError(`--priority must be save, balanced or speed (got "${o.priority}")`);
  return o.priority;
};
function timeoutOpt(o) {
  if (o.timeout === undefined) return undefined;
  const ms = parseDuration(o.timeout);
  if (!ms) throw new UsageError(`--timeout: can't read "${o.timeout}" (try 45m, 2h or 1h30m)`);
  return ms;
}

function parseArgs(argv) {
  const opts = { _: [] };
  const flags = new Set(['no-verify', 'allow-dirty', 'json', 'live', 'no-open', 'no-mcp', 'all', 'clear', 'global', 'help', 'version', 'worktree', 'replace', 'force', 'allow-open-questions', 'vscode', 'yes', 'device', 'free', 'project', 'details', 'enable', 'rules', 'templates', 'continue', 'share', 'allow-unverified', 'allow-scope', 'allow-weak-plan', 'keep', 'failures', 'no-escalate', 'allow-no-repro', 'review', 'no-review', 'guards', 'no-lessons', 'race', 'no-race', 'merge', 'pair', 'no-pair', 'dry-run']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') { opts.help = true; continue; }
    if (a === '-v') { opts.version = true; continue; }
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split(/=(.*)/s);
      if (flags.has(k)) opts[k] = inline === undefined ? true : inline !== 'false';
      else { const v = inline ?? argv[++i]; if (v === undefined) throw new UsageError(`--${k} needs a value`); opts[k] = v; }
    } else opts._.push(a);
  }
  return opts;
}

async function main() {
  // 0.13 and older kept settings in ~/.config/conductor-ai: move them once, here at start-up and never on import
  const moved = migrateGlobalDir();
  if (moved) console.error(`sanchalak: moved your settings from ${moved} to ${GLOBAL_DIR}`);
  liveCatalog = loadLive();
  const argv = process.argv.slice(2).filter((a) => a !== '--no-color');
  let cmd = argv[0] && !argv[0].startsWith('-') ? argv.shift() : 'help';
  const o = parseArgs(argv);
  // never colour machine output: the MCP protocol and --json
  // fit long lines to the terminal (help, tables, status): wrapped at words, continuing under the text column.
  // Only for a terminal (or COLUMNS set); piped output, --json and the MCP protocol stay exactly as they are
  const cols = process.stdout.isTTY ? process.stdout.columns : Number(process.env.COLUMNS) || 0;
  if (cols && cmd !== 'mcp' && cmd !== 'hook' && !o.json) { const log = console.log; console.log = (...a) => log(...a.map((x) => (typeof x === 'string' ? wrapForTerminal(x, cols) : x))); }
  if (useColor() && cmd !== 'mcp' && !o.json) { const log = console.log; console.log = (...a) => log(...a.map((x) => (typeof x === 'string' ? colorize(x) : x))); }
  ranCmd = o.json ? null : cmd;
  if (o.version) { console.log(VERSION); return 0; }
  if (cmd === 'help' && o._.length > 0 && !(o._.length === 1 && o._[0] === 'all') && !o.all && !o.help) {
    const question = o._.join(' ');
    const cfg = loadConfig();
    const chain = chooseChain(cfg, 'ask', { body: question }).chain;
    const result = await askAssistant({ question, cfg, root: cfg.root, chain });
    if (o.json) { console.log(JSON.stringify({ answer: result.answer, step: result.step, provider: result.provider })); return result.provider ? 0 : 1; }
    if (!result.provider) {
      console.error(`No model could answer${result.errors?.length ? `:\n  ${result.errors.join('\n  ')}` : '.'}\nThe assistant uses an API provider from the ask role. Add a free one with: sanchalak setup`);
      return 1;
    }
    if (result.answer) console.log(result.answer);
    console.log(`(answered by ${result.provider || 'no provider'}; your keys were not sent)`);
    if (result.step) {
      const command = `sanchalak ${result.step.join(' ')}`;
      if (interactive()) {
        if (await confirm(`Run "${command}"?`, false)) {
          const child = spawnSync(process.execPath, [process.argv[1], ...result.step], { stdio: 'inherit' });
          return child.status ?? 1;
        }
      } else console.log(`To do it: ${command}`);
    }
    return 0;
  }
  if (o.help || cmd === 'help') { console.log(o._[0] === 'all' || o.all ? HELP_ALL : HELP); return 0; }
  if (ROLES[cmd]) { o._.unshift(cmd); cmd = 'run'; }
  if (cmd === 'retry') {
    // sanchalak retry T3 --note "…": the task's worker continues in its existing worktree with your note
    const id = o._.shift();
    if (!id) throw new UsageError('usage: sanchalak retry <task id> --note "what to fix" [--provider p] [--role fix]');
    if (!o.note) throw new UsageError('retry needs --note "what to fix", so the worker knows what you found');
    const m = readWorktreeMeta(findProjectRoot(), id);
    if (!m && !(o.plan && o.role)) throw new UsageError(`no record of a worktree task "${id}". Use: sanchalak run <role> --plan <file> --task ${id} --continue --note "…"`);
    o._ = [o.role || m.role];
    o.plan ||= m?.plan || undefined; o.task = m?.task || id; o.continue = true; o.worktreeId = id;
    cmd = 'run';
  }

  switch (cmd) {
    case 'update': return update(o);
    case 'team': return teamCommand(o);
    case 'playground': {
      const [sub, ...rest] = o._;
      const root = findProjectRoot();
      if (sub === 'list') {
        const plays = listPlays(root);
        console.log(o.json ? JSON.stringify(plays, null, 2) : plays.length ? plays.map((p) => `${p.id}  ${p.state}  ${p.task}`).join('\n') : 'No playground runs yet.');
        return 0;
      }
      if (sub === 'show') {
        const play = readPlay(root, rest[0]);
        if (!play) throw new UsageError(`no playground run matches "${rest[0] || ''}"`);
        console.log(o.json ? JSON.stringify(play, null, 2) : formatCompare(playCompareRows(root, play)));
        return 0;
      }
      const task = [sub, ...rest].filter(Boolean).join(' ');
      if (!o.id && (!task || !o.provider)) throw new UsageError('usage: sanchalak playground "task" --provider a,b [--role build] [--files x,y] [--json]');
      const cfg = loadConfig();
      const play = o.id ? readPlay(root, String(o.id)) : startPlay(root, { task, role: o.role || 'build', files: String(o.files || '').split(',').filter(Boolean), providers: String(o.provider).split(',').map((x) => x.trim()).filter(Boolean) });
      if (!play) throw new UsageError(`no playground run matches "${o.id || ''}"`);
      await runPlay(cfg, play, { dispatch, concurrency: Number(o.concurrency) || cfg.settings?.playgroundConcurrency || 2,
        compactDiff: (_root, summary) => summary?.worktree?.base && summary?.worktree?.branch
          ? (({ text, chars, fullChars, files }) => ({ files, fullChars, text: chars > 20000 ? `${text.slice(0, 20000)}\n… (diff cut at 20,000 characters; see sanchalak diff ${summary.worktree.branch})` : text }))(compactDiff(_root, { range: `${summary.worktree.base}...${summary.worktree.branch}` })) : null });
      console.log(o.json ? JSON.stringify(play, null, 2) : formatCompare(playCompareRows(root, play)));
      return play.state === 'done' ? 0 : 1;
    }
    case 'workflow': {
      const [sub, name, ...rest] = o._;
      const root = findProjectRoot();
      if (sub === 'list') {
        const workflows = listWorkflows(root);
        console.log(o.json ? JSON.stringify(workflows, null, 2) : workflows.map((w) => `${w.name}  ${w.source}  ${w.description}`).join('\n'));
        return 0;
      }
      if (sub === 'show') {
        if (!name) throw new UsageError('usage: sanchalak workflow show <name>');
        let wf;
        try { wf = loadWorkflow(root, name); } catch (e) { throw new UsageError(e.message); }
        console.log(o.json ? JSON.stringify(wf, null, 2) : `${wf.name}: ${wf.description}\n${wf.steps.map((s, i) => `${i + 1}. ${s.role}${s.review ? ' (review)' : ''}: ${s.task}`).join('\n')}`);
        return 0;
      }
      if (sub === 'new') {
        const wfName = name, stepsOpt = o.steps;
        if (!wfName || !stepsOpt) throw new UsageError('usage: sanchalak workflow new <name> --steps build,test[,docs] [--review] [--global]');
        const roles = String(stepsOpt).split(',').map((x) => x.trim());
        const wf = { name: wfName, description: `${wfName} workflow`, steps: roles.map((role, i) => ({ role, task: '{{task}}', ...(o.review && i === roles.length - 1 ? { review: true } : {}) })) };
        try { saveWorkflow(root, wf, { scope: o.global ? 'global' : 'project' }); } catch (e) { throw new UsageError(e.message); }
        console.log(`saved ${wfName} workflow (${o.global ? 'global' : 'project'})`);
        return 0;
      }
      if (sub === 'rm') {
        if (!name) throw new UsageError('usage: sanchalak workflow rm <name> [--global]');
        try { removeWorkflow(root, name, { ...(o.global ? { scope: 'global' } : {}) }); } catch (e) { throw new UsageError(e.message); }
        console.log(`removed ${name}`);
        return 0;
      }
      if (sub === 'run') {
        const wfName = name, task = rest.join(' ');
        if (!wfName || !task.trim()) throw new UsageError('usage: sanchalak workflow run <name> "<task>" [--files a,b] [--json]');
        let wf;
        try { wf = loadWorkflow(root, wfName); } catch (e) { throw new UsageError(e.message); }
        const cfg = loadConfig();
        const result = await runWorkflow(cfg, wf, { task, files: String(o.files || '').split(',').map((x) => x.trim()).filter(Boolean) }, { dispatch, onEvent: o.json ? undefined : (e) => { if (e.type === 'workflow-step' && e.status === 'running') process.stderr.write(`step ${e.index + 1}: ${e.step.role}…\n`); } });
        console.log(o.json ? JSON.stringify(result, null, 2) : formatWorkflowRun(result));
        return result.steps.every((s) => s.status === 'done') ? 0 : 1;
      }
      throw new UsageError('usage: sanchalak workflow list | show <name> | run <name> "task" | new <name> --steps build,test[,docs] | rm <name>');
    }
    case 'replay': {
      const id = o._[0];
      if (!id || !o.provider) throw new UsageError('usage: sanchalak replay <run> --provider a,b [--json]');
      const cfg = loadConfig();
      const rows = await replay(cfg, id, String(o.provider).split(',').map((x) => x.trim()).filter(Boolean), {
        dispatch, onEvent: o.json ? undefined : (e) => { if (e.type === 'try') process.stderr.write(`trying ${e.provider}…\n`); },
      });
      console.log(o.json ? JSON.stringify(rows, null, 2) : formatCompare(rows));
      return 0;
    }
    case 'quota': {
      const q = quotaStatus(loadConfig());
      console.log(o.json ? JSON.stringify(q, null, 2) : formatQuota(q));
      return 0;
    }
    case 'free': {
      const cfg = loadConfig();
      const rows = freeProviders(cfg, catalogStatus(cfg));
      console.log(o.json ? JSON.stringify(rows, null, 2) : formatFree(rows));
      return 0;
    }
    case 'setup': return setup(o);
    case 'providers': return providers(o);
    case 'catalog': return catalogCommand(o);
    case 'add': {
      const id = o._[0];
      if (!id) throw new UsageError('usage: sanchalak add <provider>   (list them with: sanchalak providers)');
      const e = CATALOG[id];
      const fields = Object.fromEntries((e ? urlFields(e) : []).map((f) => [f, o[f.toLowerCase().replaceAll('_', '-')]]).filter(([, v]) => v));
      const r = await runAdd(findProjectRoot(), id, { model: o.model, baseUrl: o['base-url'], fields, yes: o.yes, scope: o.project ? 'project' : 'global' });
      console.log(`\n✓ ${r.name} added${r.provider.model ? ` (model ${r.provider.model})` : ''}${r.roles.length ? `, now in: ${r.roles.join(', ')}` : ''}.`);
      if (o.yes || !interactive() || await confirm('Test it now (sends a one-word prompt)?')) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conductor-add-'));
        const t = await testProvider(r.name, r.provider, findProjectRoot(), dir);
        fs.rmSync(dir, { recursive: true, force: true });
        console.log(t.ok ? `✓ ${r.name} answered.` : `✗ ${r.name}: ${t.reason}${t.sample ? `: ${t.sample.replace(/\s+/g, ' ').slice(0, 120)}` : ''}\n  See docs/providers/${id}.md → Troubleshooting.`);
        if (!t.ok) return 1;
      }
      return 0;
    }
    case 'keys': return keys(o);
    case 'accounts': return accounts(o);
    case 'local': {
      const root = findProjectRoot();
      const local = await detectLocal();
      if (o.json) { console.log(JSON.stringify(local, null, 2)); return 0; }
      const seen = local.filter((l) => l.running || l.installed);
      if (!seen.length) { console.log('No local model servers found. Easiest start: install Ollama (https://ollama.com/download), then: ollama pull qwen3-coder'); return 0; }
      for (const l of seen) {
        console.log(`${l.running ? '●' : '○'} ${l.label.padEnd(18)} ${l.running ? `running at ${l.baseUrl} · ${l.models.length} model${l.models.length === 1 ? '' : 's'}${l.best ? ` · best for code: ${l.best}` : ''}` : 'installed, not running'}`);
        if (l.next) console.log(`    next: ${l.next}`);
      }
      const ready = local.filter((l) => l.running && l.best);
      if (ready.length && o.enable) console.log(`\n✓ enabled: ${enableLocal(root, local).join(', ') || 'already on'}`);
      else if (ready.length) console.log('\nTurn them on (free, private, in the docs/test/review/ask roles): sanchalak local --enable');
      return 0;
    }
    case 'skills': case 'skill': return skillsCmd(o);
    case 'hook': {
      // called by a controller's hook config with JSON on stdin; never fails loudly: a broken guard must not block work
      let raw = '';
      try { raw = fs.readFileSync(0, 'utf8'); } catch { /* no stdin */ }
      const kind = o._[0] || '';
      let r;
      try { r = runHook(kind, raw.trim() ? JSON.parse(raw) : {}, findProjectRoot(process.env.CLAUDE_PROJECT_DIR || process.cwd())); }
      catch { r = kind === 'agy-pretool' ? { stdout: JSON.stringify({ decision: 'ask' }), stderr: '', code: 0 } : { stdout: '', stderr: '', code: 0 }; }
      if (r.stdout) process.stdout.write(r.stdout + '\n');
      if (r.stderr) process.stderr.write(r.stderr + '\n');
      return r.code;
    }
    case 'guard': case 'guards': {
      const cfg = loadConfig();
      const root = cfg.root, controller = cfg.controller || 'claude-code';
      const sub = o._[0] || 'status';
      if (sub === 'allow') { allowCommit(root); console.log('commits on the current HEAD are allowed once, even though the last verify failed'); return 0; }
      if (sub === 'status') {
        const st = readVerifyState(root);
        console.log(`guards for ${ctrl(controller)?.label || controller}: ${ctrl(controller).hooks ? (guardsOn(root, controller) ? `on (${ctrl(controller).hooks.file})` : 'off (sanchalak guard on)') : 'not available for this controller yet'}`);
        console.log(`last verify: ${st ? `${st.status}${st.cmd ? ` (${st.cmd})` : ''} at ${st.at}` : 'none recorded (sanchalak verify)'}`);
        return 0;
      }
      if (sub !== 'on' && sub !== 'off') throw new UsageError('usage: sanchalak guard [status] | on | off | allow');
      const r = switchGuards(root, controller, sub === 'on');
      if (r.unsupported) { console.log(`Guards are not available for ${ctrl(controller)?.label || controller} yet: only Claude Code and Antigravity, whose hooks were tested. (Codex runs project hooks only in trusted projects after you approve them in /hooks.)`); return 1; }
      console.log(r.changed ? `guards ${sub} (${r.file})${sub === 'on' ? ': a `git commit` by the controller is blocked while the last sanchalak verify failed' : ''}` : `guards already ${sub}`);
      return 0;
    }
    case 'import': {
      // W1: the answer you got from a web chat for a waiting run (--provider manual), or a deep-research report
      const root = findProjectRoot();
      if (o.research) {
        const rel = importResearch(root, typeof o.research === 'string' ? o.research : o._[0], o.save);
        console.log(`saved ${rel}. Use it as context: sanchalak ask "…" --files ${rel}`);
        return 0;
      }
      const [runId, src = '-'] = o._;
      if (!runId) throw new UsageError('usage: sanchalak import <run> [answer file | -]   (or: sanchalak import --research <file> [--save docs/research/x.md])');
      const text = src === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(src), 'utf8');
      const prog = runProgress();
      let s;
      try { s = await importAnswer(loadConfig(), runId, text, { dispatch, onEvent: (e) => prog.step(e) }); } catch (e) { prog.stop(); if (e instanceof ImportError) throw new UsageError(e.message); throw e; }
      prog.stop();
      console.log(formatSummary(s));
      return s.exitCode;
    }
    case 'demo': {
      // a throwaway project, both tasks handed out in parallel with every check, merged and tested: about 2 minutes
      console.log('sanchalak demo: see sanchalak work end to end, without touching your projects.\n');
      const table = batchProgress(['T1', 'T2']);
      const t0 = Date.now();
      const d = await runDemo({ keep: !!o.keep, provider: o.provider, free: !!o.free, say: (m) => console.log(m), onEvent: (e) => table.event(e) });
      table.stop();
      // the batch summary without its "next: review, then merge" lines: the demo merged already
      console.log(`\n${formatBatch(d.batch).split('\n').filter((l, i, all) => !/^next:/.test(l) && !(/^\s/.test(l) && all.slice(0, i).reverse().find((x) => !/^\s/.test(x))?.startsWith('next:'))).join('\n')}`);
      console.log(`\n3. Merged what passed every check: ${d.merged.length ? d.merged.join(', ') : 'nothing'} · the project's tests: ${d.verify.status}${d.verify.output ? ` (${d.verify.output})` : ''}${d.merged.length ? '' : ', but only the starting test ran'}`);
      console.log(`   ${Math.round((Date.now() - t0) / 1000)}s in total.${d.kept ? ` The project is kept: ${d.dir} (open it, or: cd ${d.dir} && sanchalak ui)` : ' The project is removed (--keep to look around).'}`);
      console.log('\nNext, in your own project:  sanchalak init   then plan with your coding agent (/sanchalak-plan in Claude Code).');
      return d.merged.length === 2 && d.verify.status === 'PASS' ? 0 : 3;
    }
    case 'controller': case 'controllers': {
      // V6: controllers are data (src/presets.js CONTROLLERS); your own go in config.controllers
      const root = findProjectRoot();
      const sub = o._[0] || 'list';
      const all = allControllers(root);
      const what = (c) => [c.commands && `${c.commands.as} in ${c.commands.dir}`, c.rules && (c.rules.dir ? `rules in ${c.rules.dir} (${c.rules.format})` : `rules in ${c.rules.block}`),
        c.reviewer && `reviewer ${c.reviewer.file}`, c.mcp && (c.mcp.file ? `MCP ${c.mcp.file}` : `MCP: register with ${c.mcp.register}`), c.hooks ? `guard ${c.hooks.file}` : 'no guard'].filter(Boolean).join(' · ');
      if (sub === 'list') {
        for (const [n, c] of Object.entries(all)) console.log(`${n.padEnd(14)} ${String(c.label).padEnd(18)} reads ${c.file} · ${what(c)}${CONTROLLERS[n] ? (c.community ? '  [community: from its docs, not yet tested with the real tool]' : '') : '  [yours]'}`);
        console.log('\nAdd one that reads the same formats as an existing one: sanchalak controller add <name> --like <existing> [--label "Name"] [--file AGENTS.md] [--project]');
        return 0;
      }
      if (sub === 'add') {
        const name = o._[1], like = o.like;
        if (!name || !like) throw new UsageError('usage: sanchalak controller add <name> --like <existing> [--label "Name"] [--file AGENTS.md] [--project]');
        if (all[name]) throw new UsageError(`"${name}" already exists (sanchalak controller list)`);
        if (!all[like]) throw new UsageError(`no controller "${like}" to copy (sanchalak controller list)`);
        const { worker, docs, ...formats } = all[like];
        const entry = { ...JSON.parse(JSON.stringify(formats)), label: o.label || name, ...(o.file ? { file: o.file } : {}) };
        const errs = controllerErrors(name, entry);
        if (errs.length) throw new UsageError(`not added: ${errs.join('; ')}`);
        const scope = o.project ? 'project' : 'global';
        const cur = readScope(scope, root);
        writeScope(scope, root, { version: 1, ...cur, controllers: { ...(cur.controllers || {}), [name]: entry } });
        console.log(`added controller "${name}" (${scope} config), reading the same formats as ${like}: ${what(entry)}`);
        console.log(`Edit its entry under "controllers" in ${scope === 'global' ? GLOBAL_CONFIG : projectConfigPath(root)} if its folders differ, then: sanchalak controller check && sanchalak init --controller ${name}`);
        console.log('A tool that reads a format sanchalak has no writer for still needs code and a real test (see docs/CONTROLLERS.md).');
        return 0;
      }
      if (sub === 'check') {
        let bad = 0;
        for (const [n, c] of Object.entries(all)) { const e = controllerErrors(n, c); if (e.length) bad++; console.log(`${e.length ? '✗' : '✓'} ${n}${e.length ? `\n    - ${e.join('\n    - ')}` : ''}`); }
        return bad ? 1 : 0;
      }
      throw new UsageError('usage: sanchalak controller [list] | add <name> --like <existing> | check');
    }
    case 'rules': case 'rule': {
      const cfg = loadConfig();
      const root = cfg.root, controller = cfg.controller || 'claude-code';
      const sub = o._[0] || 'list';
      if (sub === 'list') {
        const rs = readRules(root);
        if (!rs.length) { console.log(`No project rules yet. Add one: sanchalak rules new <name> [--paths "src/api/**"]  (stored in ${rel(root, rulesDir(root))}/)`); return 0; }
        for (const r of rs) console.log(`${r.name.padEnd(24)} ${(r.paths.join(', ') || 'all files').padEnd(30)} ${r.description}`);
        console.log(`\n${rs.length} rule(s), written for ${ctrl(controller)?.label || controller} by: sanchalak rules sync. Workers get the ones matching their files.`);
        return 0;
      }
      if (sub === 'new') {
        const f = newRule(root, o._[1] || '', { description: o.description || '', paths: o.paths || '' });
        console.log(`created ${rel(root, f)}: write the rule, then run sanchalak rules sync`); return 0;
      }
      if (sub === 'sync') {
        const lines = syncControllerFiles(root, controller);
        console.log(lines.length ? lines.map(([w, p]) => `  ${w.padEnd(8)} ${p}`).join('\n') : `  up to date for ${ctrl(controller)?.label || controller}`);
        return 0;
      }
      throw new UsageError('usage: sanchalak rules [list] | new <name> [--paths "a/**, *.ts"] [--description "..."] | sync');
    }
    case 'plan': {
      if (o._[0] !== 'check' || !o._[1]) throw new UsageError('usage: sanchalak plan check <plan-file> [--task T1,T2]');
      const cfg = loadConfig();
      const file = o._[1];
      const abs = path.resolve(cfg.root, file);
      if (!fs.existsSync(abs)) throw new UsageError(`plan not found: ${file}`);
      const rows = checkPlan(fs.readFileSync(abs, 'utf8'), { ids: o.task ? String(o.task).split(',').map((x) => x.trim()).filter(Boolean) : undefined, verifyCmd: detectVerify(cfg.root, cfg.settings), maxFiles: cfg.settings.maxTaskFiles || 4 });
      if (!rows.length) throw new UsageError(`no tasks found in ${file} (expected headings like "### T1: title")`);
      const warns = planWarnings(fs.readFileSync(abs, 'utf8'));
      console.log(o.json ? JSON.stringify({ tasks: rows, warnings: warns }, null, 2) : formatPlanCheck(file, rows, warns));
      return rows.some((r) => r.problems.length) ? 1 : 0;
    }
    case 'eval': case 'evals': {
      const sub = o._[0] || 'list';
      const ids = o.tasks ? String(o.tasks).split(',').map((x) => x.trim()).filter(Boolean) : undefined;
      if (sub === 'list') {
        const all = listEvals();
        for (const t of all) console.log(`${t.id.padEnd(24)} ${String(t.role).padEnd(6)} ${String(t.difficulty || '').padEnd(7)} ${t.title}`);
        console.log(`\n${all.length} tasks. sanchalak eval run   runs them all with your routing (uses your providers; one at a time)`);
        return 0;
      }
      if (sub === 'check') {
        const rows = await checkEvals({ ids });
        for (const r of rows) console.log(`${r.problems.length ? '✗' : '✓'} ${r.id}${r.problems.length ? `\n    - ${r.problems.join('\n    - ')}` : ''}`);
        console.log(`\n${rows.filter((r) => !r.problems.length).length}/${rows.length} tasks are fair (fail before, pass with the reference solution).`);
        return rows.some((r) => r.problems.length) ? 1 : 0;
      }
      if (sub !== 'run') throw new UsageError('usage: sanchalak eval [list | check | run]');
      const whole = (name, v) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new UsageError(`--${name} takes a whole number of 1 or more`); return n; };
      const repeat = o.repeat != null ? whole('repeat', o.repeat) : 1;
      const passK = o['pass-k'] != null ? whole('pass-k', o['pass-k']) : repeat;
      if (passK > repeat) throw new UsageError(`--pass-k ${passK} is more than --repeat ${repeat}: pass@k needs at least k runs per task`);
      const rep = await runEvals({
        ids, repeat, passK, samples: o.samples ? Number(o.samples) : undefined, provider: o.provider, chain: o.chain ? String(o.chain).split(',').map((x) => x.trim()).filter(Boolean) : undefined, keep: o.keep, label: o.label || '', lessons: o['no-lessons'] ? 'off' : o.lessons || undefined,
        onEvent: o.json ? undefined : (e) => {
          const m = { start: `starting${e.run ? ` (run ${e.run}/${e.of})` : ''}`, wait: `waiting for ${e.provider} (one task at a time on it)…`, try: `trying ${e.provider}…`, fail: `${e.provider} failed: ${e.reason}`, ok: `${e.provider} finished`, verify: 'running verify…', isolate: 'checking the code alone against the original tests…', escalate: `verify failed: handing ${e.from}'s work to ${e.provider}…`, repair: `${e.provider} sent no files: asking once more…`, scored: `${e.pass ? 'PASS' : 'FAIL'} (sanchalak said: ${e.outcome})` }[e.type];
          if (m) process.stderr.write(`eval [${e.task}]: ${m}\n`);
        },
      });
      const prev = o.compare ? loadResult(o.compare, rep.file) : null;
      console.log(o.json ? JSON.stringify(rep, null, 2) : formatEvals(rep, prev));
      return 0;
    }
    case 'lessons': case 'lesson': {
      const root = findProjectRoot();
      const sub = o._[0] || 'list';
      if (sub === 'list') {
        const all = readLessons(root);
        if (!all.length) { console.log('No lessons yet. sanchalak records them from failed checks and from your --note on retries; add one with: sanchalak lessons add "<text>"'); return 0; }
        for (const l of all.slice().reverse()) console.log(`${l.id}  ${(l.source === 'auto' ? l.kind : l.source).padEnd(16)} ${String(l.provider || '-').padEnd(16)} ×${String(l.count || 1).padEnd(3)} ${l.promoted ? '[rule] ' : (l.count || 1) >= PROMOTE_AT ? '[promote?] ' : ''}${l.resolvedAt ? '[resolved] ' : ''}${l.dirs?.length ? `[${l.dirs.join(',')}] ` : ''}${l.text || GUIDANCE[l.kind] || ''}`.slice(0, 220));
        console.log(`\n${all.length} lesson(s). Matching ones go into later prompts; a provider with 2+ failures on the same kind of work moves to the back, until it passes that work here again ([resolved]). promote <id> makes one a rule in AGENTS.md.`);
        const pr = promotable(all);
        if (pr.length) console.log(`Seen ${PROMOTE_AT}+ times, worth a rule: ${pr.map((l) => `sanchalak lessons promote ${l.id}`).join(' · ')}`);
        return 0;
      }
      if (sub === 'add') {
        const text = o._.slice(1).join(' ').trim();
        if (!text) throw new UsageError('usage: sanchalak lessons add "<text>" [--files a,b] [--role build]');
        const l = addLesson(root, { source: 'manual', text, role: o.role || null, files: o.files ? String(o.files).split(',').map((x) => x.trim()) : [] });
        console.log(`added ${l.id}: ${l.text}`); return 0;
      }
      if (sub === 'rm' || sub === 'remove') { const g = removeLesson(root, o._[1] || ''); if (!g) throw new UsageError(`no lesson "${o._[1] || ''}" (see sanchalak lessons)`); console.log(`removed ${g.id}`); return 0; }
      if (sub === 'promote') { const r = promoteLesson(root, o._[1] || ''); if (!r) throw new UsageError(`no lesson "${o._[1] || ''}" (see sanchalak lessons)`); console.log(`added to AGENTS.md: ${r.bullet}`); return 0; }
      throw new UsageError('usage: sanchalak lessons [list] | add "<text>" | rm <id> | promote <id>');
    }
    case 'stats': {
      if (!o.failures) {
        const q = qualityStats({ root: findProjectRoot(), days: Number(o.days) || 30 });
        console.log(o.json ? JSON.stringify(q, null, 2) : formatQualityStats(q));
        return 0;
      }
      const st = failureStats({ root: findProjectRoot(), days: Number(o.days) || 30 });
      console.log(o.json ? JSON.stringify(st, null, 2) : formatFailureStats(st));
      return 0;
    }
    case 'route': {
      const cfg = loadConfig();
      if (o.rules || o.templates || o.add || o.rm) return routeRules(cfg, o);
      // preview: which providers would take this task, in what order, and why (nothing runs)
      let section = '', role = o.role;
      const files = o.files ? o.files.split(',').map((x) => x.trim()).filter(Boolean) : [];
      if (o.plan && o.task) {
        section = extractTask(fs.readFileSync(path.resolve(cfg.root, o.plan), 'utf8'), o.task);
        if (!section) throw new UsageError(`task "${o.task}" not found in ${o.plan}`);
        role ||= (section.match(/\*\*role:\*\*\s*(\w+)/i) || [])[1];
        files.push(...taskFiles(section));
      }
      role ||= 'build';
      if (!ROLES[role]) throw new UsageError(`unknown role "${role}"`);
      const r = chooseChain(cfg, role, { section, body: o._.join(' '), files, provider: o.provider });
      if (o.json) { console.log(JSON.stringify({ role, how: r.how, note: r.note, chain: r.chain.map((c) => ({ name: c.name, skip: c.skip || null })) }, null, 2)); return 0; }
      console.log(`role ${role} · ${{ chain: 'chain given', provider: '--provider', plan: 'set by the plan', route: 'routing rule', selector: 'smart selector', role: "role's chain" }[r.how]}${r.note ? `: ${r.note}` : ''}`);
      r.chain.forEach((c, i) => console.log(`  ${c.skip ? '-' : String(i + 1) + '.'} ${c.name.padEnd(18)} ${c.skip ? `skipped: ${c.skip}` : 'ready'}`));
      return 0;
    }
    case 'diff': {
      const t = o._[0];
      const d = compactDiff(findProjectRoot(), { ...(t ? { range: t.includes('..') ? t : `HEAD...${t}` } : {}), maxFileLines: Number(o.lines) || 200 });
      if (d.empty) { console.log(t ? `no changes in ${t}` : 'no changes'); return 0; }
      console.log(d.text.trimEnd());
      recordSaving({ source: 'diff', chars: d.fullChars - d.chars, project: path.basename(findProjectRoot()) });
      if (d.fullChars > d.chars) console.log(`\n[compact: ${d.chars.toLocaleString()} of ${d.fullChars.toLocaleString()} characters of the full diff, ~${Math.round((d.fullChars - d.chars) / 4).toLocaleString()} tokens kept out of review (estimate); full: ${t ? `git diff ${t.includes('..') ? t : `HEAD...${t}`}` : 'git diff, plus new files'}]`);
      return 0;
    }
    case 'init': {
      const root = findProjectRoot();
      const controller = o.controller || 'claude-code';
      setupGlobal();
      if (o.verify === true || (o.verify !== undefined && !String(o.verify).trim())) throw new UsageError('usage: sanchalak init --verify "<command>" (e.g. --verify "npm test")');
      const { lines, notes } = initProject(root, { controller, mcp: !o['no-mcp'], vscode: o.vscode || undefined, share: !!o.share, verify: o.verify ? String(o.verify).trim() : undefined });
      if (o.guards) { const g = setGuards(root, controller, true); lines.push(g.unsupported ? `  skipped  guards (not available for ${controller} yet)` : `  ${g.changed ? 'added' : 'kept'}    ${g.file} (guards: commit blocked while verify fails)`); if (!g.unsupported && !o.share) { const b = readBlock(root); if (b.length && !b.includes(g.file)) writeBlock(root, [...b, g.file]); } }
      console.log(`sanchalak init → ${root}  (controller: ${ctrl(controller).label})`);
      lines.forEach((l) => console.log(l));
      notes.forEach((n) => console.log('\n' + n));
      console.log(`\nNext:
  1. Fill in section 1 of AGENTS.md (stack; check the Verify command)
  2. sanchalak ui         choose providers, models and fallback order
  3. sanchalak doctor     check every provider is ready
  4. ${controller === 'claude-code'
    ? 'In Claude Code: /sanchalak-status, then /sanchalak-plan <feature> (approve the "sanchalak" MCP server when Claude asks)'
    : `In ${ctrl(controller).label}: use the conduct-* skills (in .agents/skills), e.g. ask it to run sanchalak-status, then sanchalak-plan <feature>`}`);
      if (!which('sanchalak')) console.log('\nNOTE: "sanchalak" is not on your PATH. Install globally so controllers can call it: npm install -g .');
      return 0;
    }
    case 'ui': {
      const { startUi } = await import('../src/ui/server.js');
      await startUi({ port: Number(o.port || 4545), open: !o['no-open'], cwd: process.cwd() });
      return null; // keep running
    }
    case 'mcp': startMcpServer(); return null;
    case 'status': {
      const cfg = loadConfig();
      if (o.json) console.log(JSON.stringify(statusData(cfg), null, 2)); else console.log(statusReport(cfg));
      const errs = validateConfig(cfg);
      if (errs.length) console.log('\nconfig problems:\n  ' + errs.join('\n  '));
      return 0;
    }
    case 'doctor': return doctor(o);
    case 'verify': {
      const cfg = loadConfig();
      const v = await runVerify(cfg.root, cfg.settings);
      recordVerify(cfg.root, v); // the push guard (sanchalak guard) reads this
      if (o.json) { console.log(JSON.stringify(v)); return v.status === 'FAIL' ? 1 : 0; }
      console.log(`verify: ${v.status}${v.cmd ? ` (${v.cmd})` : ''}${v.note ? `, ${v.note}` : ''}`);
      if (v.tail) console.log(v.tail);
      return v.status === 'FAIL' ? 1 : 0;
    }
    case 'run': {
      const role = o._.shift();
      if (!role) throw new UsageError('usage: sanchalak run <role> [task] [--plan f --task T1]');
      const cfg = loadConfig();
      const errs = validateConfig(cfg);
      if (errs.length) throw new UsageError('config problems:\n  ' + errs.join('\n  '));
      const prog = runProgress();
      const s = await dispatch(cfg, {
        role, task: o._.join(' ') || undefined, planPath: o.plan, taskId: o.task, provider: o.provider,
        chain: o.chain ? o.chain.split(',').map((x) => x.trim()).filter(Boolean) : undefined,
        note: o.note, files: o.files ? o.files.split(',').map((x) => x.trim()) : [], base: o.base, focus: o.focus,
        save: o.save, noVerify: o['no-verify'], allowUnverified: o['allow-unverified'], allowScope: o['allow-scope'], allowWeakPlan: o['allow-weak-plan'], noEscalate: o['no-escalate'], allowNoRepro: o['allow-no-repro'], samples: o.samples ? Number(o.samples) : undefined, race: o.race ? true : o['no-race'] ? false : undefined, priority: priorityOpt(o), review: o.review, noReview: o['no-review'], pair: o.pair ? true : o['no-pair'] ? false : undefined, allowDirty: o['allow-dirty'], worktree: o.worktree, continue: o.continue, worktreeId: o.worktreeId, timeoutMs: timeoutOpt(o), replace: o.replace, allowOpenQuestions: o['allow-open-questions'],
        onEvent: o.json ? undefined : (e) => {
          const m = { worktree: `working in ${e.dir} (branch ${e.branch})`, wait: `waiting for ${e.provider} (one task at a time on it)…`, try: `trying ${e.provider} (${e.kind})…`, skip: `skip ${e.provider}: ${e.reason}`, 'race-won': `${e.provider} passed every check first: stopping the others…`, fail: `${e.provider} failed: ${e.reason}`, ok: `${e.provider} finished`, verify: 'running verify…', repro: 'running the repro…', review: 'independent review by another model family…', isolate: 'verify failed: checking the code alone against the original tests…', base: 'checking the starting commit (verify, cached per commit)…', escalate: `verify failed: handing ${e.from}'s work to ${e.provider}…`, repair: `${e.provider} sent no files: asking once more…` }[e.type];
          // the event line as before; on a terminal also a live status line (spinner, step, time against the limit)
          if (m) prog.line(m, e.sample ? `attempt ${e.sample}` : '');
          prog.step(e);
        },
      });
      prog.stop();
      // W1: put the waiting run's prompt on the clipboard, ready to paste into a web chat
      if (s.waiting && !o.json) { const via = copyToClipboard(fs.readFileSync(path.join(findProjectRoot(), s.waiting.prompt), 'utf8')); if (via) process.stderr.write(`sanchalak: the prompt is on your clipboard (${via})\n`); }
      console.log(o.json ? JSON.stringify(s, null, 2) : formatSummary(s));
      await notifyLimitAlerts(cfg);
      return s.exitCode;
    }
    case 'models': {
      if (o._[0] && o._[0] !== 'openrouter-free') {
        const name = o._[0];
        const cfg = loadConfig();
        const p = cfg.providers[name];
        if (!p || p.type === 'cli') { console.error(`"${name}" is not an API provider. API providers: ${Object.entries(cfg.providers).filter(([, x]) => x.type !== 'cli').map(([k]) => k).join(', ')}`); return 2; }
        const r = await listProviderModels(p, { freeOnly: !o.all });
        if (r.error) { console.error(`${name}: ${r.error}`); return 1; }
        for (const m of r.models) console.log(`${String(m.id).padEnd(55)} ${m.context ? 'ctx ' + String(m.context).padStart(7) : ''}${m.free ? '  free' : ''}`);
        console.log(`\n${r.models.length} models${o.all ? '' : ' marked free (use --all for every model; providers with a free tier mark none)'}. Set one in sanchalak ui → Providers → ${name} → model.`);
        return 0;
      }
      const models = await listFreeModels({ all: o.all });
      if (!models.length) { console.log('no models returned (network?)'); return 1; }
      for (const m of models) console.log(`${m.id.padEnd(55)} ctx ${String(m.context || '?').padStart(7)}  ${m.tools ? 'tools' : ''}`);
      console.log(`\n${models.length} models. Use one in sanchalak ui → Providers → openrouter-free → model.`);
      return 0;
    }
    case 'batch': {
      const cfg = loadConfig();
      const errs = validateConfig(cfg);
      if (errs.length) throw new UsageError('config problems:\n  ' + errs.join('\n  '));
      let tasks = (o.tasks || o._.join(',')).split(',').map((x) => x.trim()).filter(Boolean);
      if (o.all) tasks = planBatch(cfg, { planPath: o.plan, all: true, merge: true, role: o.role, allowOpenQuestions: o['allow-open-questions'], allowWeakPlan: o['allow-weak-plan'] }).items.map((t) => t.id);
      const table = batchProgress(tasks);
      const b = await runBatch(cfg, {
        planPath: o.plan, tasks, role: o.role, provider: o.provider, concurrency: o.concurrency, noVerify: o['no-verify'], allowUnverified: o['allow-unverified'], allowScope: o['allow-scope'], allowWeakPlan: o['allow-weak-plan'], noEscalate: o['no-escalate'], allowNoRepro: o['allow-no-repro'], review: o.review, noReview: o['no-review'], pair: o.pair ? true : o['no-pair'] ? false : undefined, timeoutMs: timeoutOpt(o), replace: o.replace, note: o.note, allowOpenQuestions: o['allow-open-questions'], priority: priorityOpt(o), all: o.all, merge: o.merge,
        onEvent: o.json ? undefined : (e) => table.event(e), // a live table on a terminal, plain lines otherwise
      });
      table.stop();
      console.log(o.json ? JSON.stringify(b, null, 2) : formatBatch(b));
      const used = new Set(b.results.flatMap((r) => r.summary?.attempts?.map((a) => a.provider) || []));
      const nearLimits = [...used].map((name) => nearLimit(cfg, name)?.text).filter(Boolean);
      await notify(cfg, batchMessage(b, nearLimits));
      await notifyLimitAlerts(cfg);
      return b.exitCode;
    }
    case 'worktree': case 'worktrees': {
      const root = findProjectRoot();
      const sub = o._[0] || 'list';
      if (sub === 'list') {
        const items = listWorktrees(root);
        if (!items.length) { console.log('no sanchalak worktrees'); return 0; }
        for (const w of items) console.log(`${w.id.padEnd(14)} ${w.merged ? 'merged      ' : `${w.ahead} commit(s)`}${w.dirty ? ' · uncommitted changes' : ''}  ${w.branch}  ${w.dir}`);
        return 0;
      }
      if (sub === 'rm' || sub === 'remove') {
        const ids = o.all ? listWorktrees(root).map((w) => w.id) : o._.slice(1);
        if (!ids.length) throw new UsageError('usage: sanchalak worktree rm <id> [<id>…] | --all [--force]');
        for (const id of ids) removeWorktree(root, id, { force: o.force }).forEach((l) => console.log(`${id}: ${l}`));
        return 0;
      }
      throw new UsageError('usage: sanchalak worktree [list] | rm <id>|--all [--force]');
    }
    case 'runs': {
      const root = findProjectRoot();
      if (o._[0] === 'show') {
        const r = o._[1] && readRun(root, o._[1]);
        if (!r) throw new UsageError(`usage: sanchalak runs show <run>   (no single run matches "${o._[1] || ''}"; see sanchalak runs)`);
        console.log(o.json ? JSON.stringify(runDetail(root, r.id), null, 2) : `run: ${r.id}${formatSummary(r.summary)}\n\n${formatGates(runGates(r.summary))}`);
        return 0;
      }
      if (o._[0] === 'recheck') {
        // also for cron: exits 1 while any rechecked run still fails
        const rows = await recheckRuns(root, o._.slice(1), loadConfig().settings, { onStart: o.json ? undefined : (id, c) => console.log(`checking ${id}: ${c}`) });
        console.log(o.json ? JSON.stringify(rows, null, 2) : `${rows.length && !o.json ? '\n' : ''}${formatRecheck(rows)}`);
        return rows.some((r) => r.after === 'FAIL') ? 1 : 0;
      }
      const rows = listRuns(root, { limit: Number(o.limit) || 20 });
      console.log(o.json ? JSON.stringify(rows, null, 2) : formatRuns(rows));
      return 0;
    }
    case 'usage': {
      const u = usageReport(Math.max(1, Number(o.days) || 7));
      console.log(o.json ? JSON.stringify(u, null, 2) : formatUsage(u, loadConfig().settings));
      return 0;
    }
    case 'cooldown': {
      if (o.clear) {
        const name = o._[0] || (typeof o.clear === 'string' ? o.clear : undefined);
        if (name) {
          const cd = getCooldowns();
          for (const key of Object.keys(cd)) if (key === name || key.startsWith(`${name}#`)) clearCooldowns(key);
        } else clearCooldowns();
        console.log('cooldowns cleared'); return 0;
      }
      const c = getCooldowns();
      if (!Object.keys(c).length) console.log('no providers cooling down');
      for (const [n, v] of Object.entries(c)) {
        const m = n.match(/^(.*?)#([^@]+)(.*)$/);
        const label = m ? `${m[1]} [${m[2]}]${m[3]}` : n;
        console.log(`${label.padEnd(24)} until ${untilText(v.until)}  (${v.reason})`);
      }
      return 0;
    }
    case 'config': {
      const root = findProjectRoot();
      if (o._[0] === 'show') { console.log(JSON.stringify(o.global ? readScope('global', root) : readScope('project', root), null, 2)); return 0; }
      console.log(`global config:  ${GLOBAL_CONFIG}\nglobal secrets: ${GLOBAL_SECRETS}\nproject config: ${projectConfigPath(root)}`);
      return 0;
    }
    default:
      const guess = closest(cmd, [...COMMANDS, ...Object.keys(ROLES)]);
      throw new UsageError(`unknown command "${cmd}".${guess ? ` Did you mean: sanchalak ${guess}?` : ''} Run: sanchalak help`);
  }
}

async function doctor(o) {
  const cfg = loadConfig();
  const { results, errs, ctrlIssues, problems } = await doctorData(cfg, { live: o.live });
  if (o.json) { console.log(JSON.stringify({ version: VERSION, node: process.version, project: cfg.root, notices: cfg.notices, providers: results, configErrors: errs, controllerFiles: ctrlIssues, problems }, null, 2)); return problems ? 1 : 0; }
  console.log(`sanchalak ${VERSION} · node ${process.version} · ${os.platform()}`);
  console.log(`project: ${cfg.root}\n`);
  for (const n of cfg.notices || []) console.log(`! ${n}`);
  for (const r of results) {
    const beta = CLI_PRESETS[cfg.providers[r.name]?.preset]?.beta ? ' (beta)' : '';
    console.log(`${r.optional ? '○' : r.cooling ? '~' : r.ok ? '✓' : '✗'} ${(r.name + beta).padEnd(16)} ${r.optional || r.cooling ? r.status : r.ok && !o.live ? 'ready (use --live to test a real call)' : r.status}${r.sample ? `: ${r.sample}` : ''}`);
    if (r.next) console.log(`    next: ${r.next}`);
    if (r.permissions && o.details) {
      console.log(`    write: ${r.permissions.write || 'unknown (custom CLI): check its own permission settings'}`);
      console.log(`    read:  ${r.permissions.read || 'unknown'}${r.readOnlyEnforced ? '' : '  ⚠ read-only NOT enforced'}`);
      const missing = readOverrideMissing(cfg.providers[r.name] || {});
      if (missing.length) console.log(`           your "read" override drops ${missing.join(' ')}: put it back, or set timeoutMin / model instead of overriding the args`);
    }
  }
  errs.forEach((e) => console.log(`✗ config: ${e}`));
  // Q8: the files the controller reads (rules, skills, MCP configs, Codex trust)
  if (ctrlIssues.length) {
    console.log(`\ncontroller files (${ctrl(cfg.controller || 'claude-code')?.label || cfg.controller}):`);
    for (const c of ctrlIssues) console.log(`${c.level === 'error' ? '✗' : '!'} ${c.file}: ${c.problem}\n    fix: ${c.fix}`);
  }
  if (!o.details && results.some((r) => r.permissions)) console.log('\nWhat each agent may do: sanchalak doctor --details');
  const weak = results.filter((r) => r.permissions && !r.readOnlyEnforced).map((r) => r.name);
  if (weak.length) console.log(`⚠ read-only not enforced for: ${weak.join(', ')}`);
  console.log(problems ? `\n${problems} problem(s). Disabled providers are ignored; toggle them in sanchalak ui.` : '\nAll enabled providers look good.');
  return 0;
}

async function setup(o) {
  const ask = interactive() && !o.yes;
  console.log('Global setup:');
  setupGlobal().forEach((l) => console.log(l));
  const root = findProjectRoot();
  const nodeOk = Number(process.versions.node.split('.')[0]) >= 20;
  console.log(`\nThis machine: node ${process.version} ${nodeOk ? '✓' : '✗ (20+ needed)'} · git ${which('git') ? '✓' : '✗ (needed)'} · sanchalak on PATH ${which('sanchalak') ? '✓' : '✗ (add "$(npm prefix -g)/bin" to PATH)'}`);

  const found = detect(loadConfig(root));
  const installed = found.agents.filter((a) => a.installed);
  console.log(`\nAgents installed: ${installed.length ? installed.map((a) => a.label).join(', ') : 'none (optional: free API providers work without one)'}`);
  console.log(`API keys found:   ${found.keys.length ? found.keys.map((k) => `${k.label} (${k.env})`).join(', ') : 'none yet'}`);
  const own = installed.find((a) => a.controller && !a.enabled);
  if (own) console.log(`                  ${own.name} stays off: it is your controller, and work sent to it would spend the quota sanchalak saves (turn it on in sanchalak ui only as a last resort)`);
  const beta = installed.filter((a) => a.beta && !a.enabled && !a.controller);
  if (beta.length) console.log(`                  beta, left off: ${beta.map((a) => a.name).join(', ')} (newer agents: turn one on in sanchalak ui → Providers)`);
  const off = [...installed.filter((a) => !a.enabled && !a.controller && !a.beta), ...found.keys.filter((k) => !k.enabled)];
  if (off.length && (!ask || await confirm(`Enable ${off.map((x) => x.name).join(', ')}?`))) console.log(`✓ enabled: ${enableDetected(root, found).join(', ')}`);

  const local = await detectLocal();
  for (const l of local.filter((x) => x.running || x.installed)) {
    console.log(`Local model:      ${l.label}${l.running ? ` running (${l.models.length} model${l.models.length === 1 ? '' : 's'})` : ' installed, not running'}${l.next ? `: ${l.next}` : ''}`);
  }
  if (local.some((l) => l.running && l.best) && (!ask || await confirm('Use the local models (free, private)?'))) console.log(`✓ enabled: ${enableLocal(root, local).join(', ') || 'already on'}`);

  console.log('\nkilo-free is ready now: free models, no key needed.');
  if (ask && await confirm('Add another free provider (more models, higher limits)?', false)) {
    const free = catalogStatus(loadConfig(root)).filter((c) => c.free && !c.enabled && c.category !== 'local');
    const pick = await choose(free, (c) => `${c.label.padEnd(22)} ${c.free}`, null);
    if (pick) { const r = await runAdd(root, pick.id, {}); console.log(`✓ ${r.name} added.`); }
  }
  if (ask && await confirm('Test the enabled providers now (one-word prompt each)?')) await doctor({ live: true });
  console.log(`\nNext:
  cd my-project && sanchalak init       set up a project (CLAUDE.md / AGENTS.md, commands, MCP)
  sanchalak providers                   ${Object.keys(CATALOG).length} providers you can add with: sanchalak add <name>
  sanchalak ui                          settings page`);
  return 0;
}

async function accounts(o) {
  if (!accountsEnabled()) throw new UsageError('sanchalak accounts is not available');
  const [sub, provider, ...args] = o._;
  const cfg = loadConfig();
  const listing = (name) => {
    const providers = name ? [name] : providersWithAccounts(cfg);
    const rows = providers.flatMap((n) => accountStatus(cfg, n).map((a) => ({ provider: n, ...a })));
    if (o.json) { console.log(JSON.stringify(rows, null, 2)); return; }
    if (!rows.length) { console.log(name ? `no accounts for ${name}` : 'no CLI accounts'); return; }
    for (const a of rows) {
      const state = a.state === 'disabled' ? 'off' : a.state === 'unchecked' ? 'not checked' : a.state === 'needs-sign-in' ? 'needs sign-in' : a.state === 'cooling' ? `cooling down until ${untilText(a.until)}` : 'ready';
      console.log(`${a.provider.padEnd(16)} ${a.label.padEnd(16)} ${state}${a.reason && a.state !== 'needs-sign-in' ? ` (${a.reason})` : ''}`);
    }
  };
  if (!sub || sub === 'list' || sub === 'ls' || (sub !== 'add' && sub !== 'login' && sub !== 'check' && sub !== 'rename' && sub !== 'rm' && sub !== 'order' && sub !== 'on' && sub !== 'off')) {
    listing(sub || undefined);
    return 0;
  }
  if (sub === 'add') {
    const [name, label] = [provider, args[0]];
    if (!name || !label) throw new UsageError('usage: sanchalak accounts add <provider> <label>');
    const first = providersWithAccounts(cfg).length === 0;
    addAccount(name, label);
    console.log(`✓ added ${name} ${label}`);
    // shown once: no vendor explicitly allows rotating accounts past usage limits (docs/PROVIDERS.md has the details)
    if (first) {
      console.log(`Next: sanchalak accounts login ${name} ${label}   (signs in with ${name}'s own login; sanchalak never sees the token)`);
      console.log('Note: sanchalak moves to your next account when one runs out. Use only your own accounts, and check each vendor\'s terms on usage limits first:');
      console.log('  OpenAI  https://openai.com/policies/terms-of-use/');
      console.log('  Anthropic  https://www.anthropic.com/legal/consumer-terms · https://code.claude.com/docs/en/legal-and-compliance');
      if (cfg.providers?.[name]?.preset === 'antigravity') console.log('  Google  https://policies.google.com/terms · https://antigravity.google/terms');
    } else console.log(`Next: sanchalak accounts login ${name} ${label}`);
    return 0;
  }
  if (sub === 'login') {
    if (!provider || !args[0]) throw new UsageError('usage: sanchalak accounts login <provider> <label> [--device]');
    const r = await loginAccount(cfg, provider, args[0], { device: o.device });
    console.log(r.signedIn ? `ready: ${provider} ${args[0]}` : `needs sign-in: ${provider} ${args[0]}${r.reason ? ` (${r.reason})` : ''}`);
    return r.signedIn ? 0 : 1;
  }
  if (sub === 'check') {
    if (!provider) throw new UsageError('usage: sanchalak accounts check <provider> [<label>]');
    const targets = args[0] ? [args[0]] : accountStatus(cfg, provider).map((a) => a.label);
    for (const label of targets) {
      const r = await checkAccount(cfg, provider, label);
      console.log(`${provider} ${label}: ${r.signedIn ? 'ready' : 'needs sign-in'}${r.reason ? ` (${r.reason})` : ''}`);
    }
    return 0;
  }
  if (sub === 'rename') {
    if (!provider || !args[0] || !args[1]) throw new UsageError('usage: sanchalak accounts rename <provider> <from> <to>');
    renameAccount(provider, args[0], args[1]); console.log(`✓ renamed ${provider} ${args[0]} to ${args[1]}`); return 0;
  }
  if (sub === 'rm') {
    if (!provider || !args[0]) throw new UsageError('usage: sanchalak accounts rm <provider> <label> [--yes]');
    if (!o.yes && !await confirm(`Delete ${provider} ${args[0]}? The folder and its login will be deleted.`, false)) { console.log('cancelled'); return 0; }
    removeAccount(provider, args[0]); console.log(`✓ removed ${provider} ${args[0]}`); return 0;
  }
  if (sub === 'order') {
    if (!provider || !args[0]) throw new UsageError('usage: sanchalak accounts order <provider> <label,label,…>');
    orderAccounts(provider, args[0].split(',').map((x) => x.trim())); console.log(`✓ reordered ${provider}`); return 0;
  }
  if (sub === 'on' || sub === 'off') {
    if (!provider || !args[0]) throw new UsageError(`usage: sanchalak accounts ${sub} <provider> <label>`);
    setAccountEnabled(provider, args[0], sub === 'on'); console.log(`✓ ${provider} ${args[0]} ${sub}`); return 0;
  }
  return 0;
}

function providers(o) {
  const rows = catalogStatus(loadConfig()).filter((c) => (!o.free || c.free) && (!o.search || `${c.id} ${c.label} ${c.about}`.toLowerCase().includes(String(o.search).toLowerCase())));
  if (o.json) { console.log(JSON.stringify(rows, null, 2)); return 0; }
  for (const [cat, label] of Object.entries(CATEGORIES)) {
    const list = rows.filter((c) => c.category === cat);
    if (!list.length) continue;
    console.log(`\n${label}`);
    for (const c of list) {
      const state = c.enabled ? '✓ on ' : c.added ? '· off' : '     ';
      const key = c.apiKeyEnv && !c.apiKeyOptional ? (c.keySet ? 'key ✓' : 'key needed') : 'no key';
      console.log(`  ${state} ${c.id.padEnd(16)} ${c.label.padEnd(26)} ${key.padEnd(11)} ${c.free ? fit(c.free, termWidth() - 64) : ''}`);
    }
  }
  console.log(`\nAdd one: sanchalak add <name>   Guides: docs/providers/<name>.md`);
  return 0;
}

async function catalogCommand(o) {
  const [sub = 'status'] = o._;
  if (!['status', 'refresh'].includes(sub)) throw new UsageError('usage: sanchalak catalog status | refresh');
  if (sub === 'refresh') {
    const result = await refreshLive({ force: true });
    if (!result.ok) { console.error(result.error?.message || 'live catalog refresh failed'); return 1; }
    liveCatalog = loadLive();
  }
  if (!liveCatalog) { console.log('Using the built-in catalog only.'); return 0; }
  console.log(`Source: ${LIVE_URL}`);
  console.log(`Fetched when: ${liveCatalog.fetchedAt ? new Date(liveCatalog.fetchedAt).toISOString() : 'unknown'}`);
  console.log(`Added ids: ${liveCatalog.added.join(', ') || 'none'}`);
  console.log(`Changed ids: ${liveCatalog.changed.join(', ') || 'none'}`);
  return 0;
}

async function keys(o) {
  const [sub, name] = o._;
  if (sub === 'set' || sub === 'rm') {
    if (!name || !/^[A-Z_][A-Z0-9_]*$/.test(name)) throw new UsageError(`usage: sanchalak keys ${sub} NAME   (an env var name, e.g. GROQ_API_KEY)`);
    if (sub === 'rm') { writeSecrets({ [name]: null }); console.log(`removed ${name} from ${GLOBAL_SECRETS}`); return 0; }
    let value = '';
    if (process.stdin.isTTY) value = await askSecret(`${name} (hidden): `);
    else { for await (const c of process.stdin) value += c; value = value.trim(); }
    if (!value) throw new UsageError('no value given; nothing changed');
    writeSecrets({ [name]: value });
    console.log(`saved ${name} to ${GLOBAL_SECRETS} (mode 600)`);
    return 0;
  }
  const list = keyList(loadConfig());
  if (o.json) { console.log(JSON.stringify(list, null, 2)); return 0; }
  for (const k of list) console.log(`${k.set ? '✓' : k.placeholder ? '!' : ' '} ${k.name.padEnd(22)} ${k.set ? k.source : k.placeholder ? 'placeholder value, not a real key' : 'not set'}${k.usedBy.length ? `  · ${k.usedBy.join(', ')}` : ''}`);
  console.log(`\nSet one: sanchalak keys set NAME   (hidden input, or pipe it: printenv X | sanchalak keys set NAME)`);
  return 0;
}

async function teamCommand(o) {
  const [sub] = o._;
  const dir = path.join(GLOBAL_DIR, 'team');
  const cfg = teamConfig();
  if (sub === 'login') { await deviceLogin({ url: o.url || process.env.SANCHALAK_TEAM_URL || cfg.url }); console.log('Signed in to Sanchalak Team.'); return 0; }
  if (sub === 'status') {
    let me = null;
    if (teamEnabled() && safeTeamUrl(cfg.url)) try { const r = await fetch(new URL('/v1/me', cfg.url), { headers: { authorization: `Bearer ${process.env.SANCHALAK_TEAM_TOKEN}` } }); if (r.ok) me = await r.json(); } catch {}
    const status = { org: me?.org || cfg.org || null, plan: me?.org?.plan || cfg.plan || null, last_sync: cfg.last_sync || null, outbox_size: readOutbox().length, online: !!me };
    console.log(o.json ? JSON.stringify(status, null, 2) : `Org: ${status.org?.name || 'none'}\nPlan: ${status.plan || 'none'}\nLast sync: ${status.last_sync || 'never'}\nOutbox: ${status.outbox_size}\nOnline: ${status.online ? 'yes' : 'no'}`); return 0;
  }
  if (sub === 'sync') {
    if (!teamEnabled()) { console.log('Team is off: sign in with sanchalak team login'); return 1; }
    const result = await syncOutbox({ dryRun: !!o['dry-run'] });
    if (Array.isArray(result)) { console.log(JSON.stringify(result, null, 2)); return 0; }
    if (o.json) console.log(JSON.stringify(result));
    else console.log(result.error ? `sync stopped: ${result.error} (${result.left} waiting)` : `sent ${result.sent}, ${result.duplicates} already there, ${result.left} waiting`);
    return result.error ? 1 : 0;
  }
  if (sub === 'forget') {
    // keep the token if the server didn't delete: otherwise the records could never be removed
    if (!teamEnabled() || !safeTeamUrl(cfg.url)) throw new UsageError('not signed in to a Team server: nothing to forget');
    const r = await fetch(new URL('/v1/devices/me', cfg.url), { method: 'DELETE', headers: { authorization: `Bearer ${process.env.SANCHALAK_TEAM_TOKEN}` } });
    if (!r.ok) throw new Error(`the server did not forget this device (${r.status}); nothing removed here`);
  } else if (sub !== 'logout') throw new UsageError('usage: sanchalak team login [--url <url>] | status | sync [--dry-run] | logout | forget');
  writeSecrets({ SANCHALAK_TEAM_TOKEN: null });
  for (const file of ['config.json', 'outbox.jsonl']) try { fs.unlinkSync(path.join(dir, file)); } catch {}
  try { fs.rmdirSync(dir); } catch {}
  console.log(sub === 'forget' ? 'Device forgotten.' : 'Signed out of Sanchalak Team.'); return 0;
}

async function update(o) {
  let latest = null;
  try { latest = await registryLatest(); } catch (e) { console.log(`sanchalak ${VERSION} (could not reach npm to check: ${e.message})`); return 0; }
  if (!newer(latest, VERSION)) { console.log(`sanchalak ${VERSION} is the latest version.`); return 0; }
  const command = 'npm install -g sanchalak@latest';
  console.log(`sanchalak ${latest} is out (you have ${VERSION}). What changed: https://github.com/KevalParikh22/conductor-ai/blob/main/CHANGELOG.md`);
  if (!o.yes && !(interactive() && await confirm('Install it now?', false))) { console.log(`Install it with: ${command}`); return 0; }
  const r = spawnSync('npm', ['install', '-g', 'sanchalak@latest'], { stdio: 'inherit', shell: process.platform === 'win32' }); // npm is npm.cmd there
  return r.status ?? 1;
}

// E4: after a command, one line on stderr when a newer version is out (at most one npm check a day; off in CI, pipes,
// and with NO_UPDATE_NOTIFIER or SANCHALAK_NO_UPDATE_CHECK). Never for the MCP server, the UI or --json output.
let ranCmd = null;
let liveCatalog = null;
const NO_NOTICE = new Set(['mcp', 'ui', 'hook', 'help', 'update']);
main().then(async (code) => {
  if (code !== null) process.exitCode = code;
  if (!ranCmd || NO_NOTICE.has(ranCmd)) return;
  const line = updateNotice(await checkForUpdate().catch(() => null));
  if (line) process.stderr.write(useColor() ? `\x1b[2m${line}\x1b[0m\n` : `${line}\n`);
  await autoSync();
  if (ranCmd !== 'mcp' && ranCmd !== 'hook' && !process.argv.includes('--json')) await refreshLive();
}).catch((e) => { console.error(`sanchalak: ${e.message}`); process.exitCode = e instanceof UsageError ? 2 : 1; });
