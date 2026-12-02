// V3: one feature set everywhere. Every user-facing action, and where it lives: the CLI, the MCP server (what a
// controller calls), the UI (its API route) and the controller skills/commands. An action missing from a surface
// says why (`{ na: 'reason' }`). test/surfaces.test.js checks this list against the real CLI, MCP tools and UI
// routes, and docs/SURFACES.md is generated from it (node scripts/gen-surfaces.mjs).

export const ACTIONS = [
  // ---- doing work
  { id: 'run', title: 'Hand a task to a worker', cli: 'conductor-ai run <role> "task" (or conductor-ai <role> …)', mcp: 'conductor_ai_run', ui: { na: 'work is handed out by your controller or the terminal; the UI shows the result (Runs)' }, skill: '/conduct-build, /conduct-fix…' },
  { id: 'batch', title: 'Run plan tasks in parallel (--all --merge: the whole plan, by depends, merged)', cli: 'conductor-ai batch --plan f --tasks T1,T2 | --all --merge', mcp: 'conductor_ai_batch', ui: { na: 'started by the controller; each task shows on the Runs page' }, skill: '/conduct-run' },
  { id: 'retry', title: 'Have a worker fix its own task in place', cli: 'conductor-ai retry <task> --note "…"', mcp: 'conductor_ai_retry', ui: { na: 'needs a note about what was wrong: the run page shows the command' } },
  { id: 'route', title: 'Preview who would take a task, and why', cli: 'conductor-ai route "task"', mcp: 'conductor_ai_route', ui: 'POST /api/route-preview' },
  { id: 'plan-check', title: 'Check a plan before handing it out', cli: 'conductor-ai plan check <file>', mcp: 'conductor_ai_plan_check', ui: { na: 'plans are files in your editor; the controller checks them' }, skill: '/conduct-plan' },
  { id: 'verify', title: "Run the project's verify command", cli: 'conductor-ai verify', mcp: 'conductor_ai_verify', ui: { na: 'runs project commands; use the terminal or your controller' } },
  // ---- reviewing results
  { id: 'runs', title: 'Recent runs, and one run in full (checks, attempts, report)', cli: 'conductor-ai runs [show <run>]', mcp: 'conductor_ai_runs', ui: 'GET /api/run' },
  { id: 'import', title: 'Import your answer from a web chat for a waiting run (or a research report)', cli: 'conductor-ai import <run> <file>', mcp: 'conductor_ai_import', ui: 'POST /api/import' },
  { id: 'recheck', title: 'Run verify again for runs that failed it', cli: 'conductor-ai runs recheck [<run>…]', mcp: { na: 'slow, and it rewrites run records: run it yourself, from cron or from the Runs page' }, ui: 'POST /api/recheck' },
  { id: 'diff', title: 'Compact diff to review', cli: 'conductor-ai diff [branch]', mcp: 'conductor_ai_diff', ui: 'GET /api/run' },
  { id: 'stats', title: 'Quality numbers: first-try accept rate, alpha gate, failure causes', cli: 'conductor-ai stats [--failures]', mcp: 'conductor_ai_stats', ui: 'GET /api/stats' },
  { id: 'usage', title: 'Runs, tokens, cost and time per provider', cli: 'conductor-ai usage', mcp: 'conductor_ai_stats', ui: 'GET /api/runs' },
  // ---- the team's memory
  { id: 'lessons', title: 'Lessons: list, add, remove, promote to a rule', cli: 'conductor-ai lessons [add|rm|promote]', mcp: 'conductor_ai_lessons', ui: 'GET /api/lessons' },
  { id: 'rules', title: 'Project rules for every controller and worker', cli: 'conductor-ai rules [new|sync]', mcp: 'conductor_ai_rules', ui: 'GET /api/rules' },
  { id: 'skills', title: 'Skill library: list, turn on/off, edit', cli: 'conductor-ai skills', mcp: 'conductor_ai_skills', ui: 'GET /api/skills' },
  // ---- setup and health
  { id: 'status', title: 'Providers, chains, controller and repo state', cli: 'conductor-ai status', mcp: 'conductor_ai_status', ui: 'GET /api/state', skill: '/conduct-status' },
  { id: 'quota', title: 'See how much of each free limit you have used, when it resets, and a forecast', cli: 'conductor-ai quota', mcp: { na: 'conductor_ai_status gives each provider\'s tightest limit' }, ui: { na: 'the Quota page comes with the redesigned UI (phase 2)' } },
  { id: 'free', title: 'List every free provider: limits, sign-up bonus, data use, how to add it', cli: 'conductor-ai free', mcp: { na: 'a list for people choosing providers, not for a controller' }, ui: { na: 'the Free page comes with the redesigned UI (phase 2)' } },
  { id: 'update', title: 'See whether a newer conductor-ai is out, and install it', cli: 'conductor-ai update [--yes]', mcp: { na: 'installs software on your machine: you run it yourself' }, ui: { na: 'shown with the update banner in the redesigned UI (phase 2)' } },
  { id: 'doctor', title: 'Check installs, keys, live answers and permissions', cli: 'conductor-ai doctor [--live]', mcp: 'conductor_ai_doctor', ui: 'POST /api/test' },
  { id: 'guard', title: "Block the controller's commit while verify fails", cli: 'conductor-ai guard [on|off|status]', mcp: { na: "a controller must not be able to switch off its own guard" }, ui: 'GET /api/guard' },
  { id: 'providers', title: 'Add a provider from the catalog', cli: 'conductor-ai add <id> · conductor-ai providers', mcp: { na: 'needs an API key: never through a model' }, ui: 'POST /api/providers/add' },
  { id: 'accounts', internal: true, title: 'Several signed-in accounts for one CLI (Codex, Claude Code): add, sign in, check, order', cli: 'conductor-ai accounts [add|login|check|rename|rm|order|on|off]', mcp: { na: 'accounts are your own logins: conductor_ai_status shows them, only you change them' }, ui: 'GET /api/accounts' },
  { id: 'keys', title: 'Set or remove API keys', cli: 'conductor-ai keys', mcp: { na: 'secrets never pass through a model' }, ui: 'PUT /api/secrets' },
  { id: 'models', title: "A provider's current models", cli: 'conductor-ai models <provider>', mcp: { na: 'part of setup, not of a task' }, ui: 'POST /api/provider-models' },
  { id: 'local', title: 'Find local model servers', cli: 'conductor-ai local', mcp: { na: 'part of setup, not of a task' }, ui: 'GET /api/local' },
  { id: 'cooldown', title: 'See and clear rate-limit cooldowns', cli: 'conductor-ai cooldown [--clear]', mcp: { na: 'conductor_ai_status shows them; clearing is your call' }, ui: 'POST /api/cooldowns/clear' },
  { id: 'config', title: 'Roles, routing and settings', cli: 'conductor-ai config path · conductor-ai ui', mcp: { na: 'changing routing is your call, not a model\'s' }, ui: 'PUT /api/config' },
  { id: 'controller', title: 'Controllers as data: list, add one like an existing one, check', cli: 'conductor-ai controller [add|check]', mcp: { na: 'adding a controller is setup, not a task' }, ui: 'GET /api/state' },
  { id: 'init', title: 'Set up a project for a controller', cli: 'conductor-ai init', mcp: { na: 'runs once, before the controller can use MCP' }, ui: 'POST /api/init' },
  { id: 'setup', title: 'First-time setup', cli: 'conductor-ai setup', mcp: { na: 'runs before any controller is connected' }, ui: 'GET /api/state' },
  { id: 'worktree', title: 'List or remove task worktrees', cli: 'conductor-ai worktree [rm]', mcp: { na: 'merging and removing branches is your call: the run page shows the commands' }, ui: { na: 'shown as commands on the run page' } },
  { id: 'demo', title: 'See conductor-ai work end to end on a throwaway project', cli: 'conductor-ai demo [--keep]', mcp: { na: 'a first look for a person, not a task for a controller' }, ui: { na: 'runs in the terminal, with a live table; --keep leaves the project to open in conductor-ai ui' } },
  { id: 'eval', title: 'Score conductor-ai on tasks with hidden tests', cli: 'conductor-ai eval [run]', mcp: { na: 'long and spends provider quota: run it yourself' }, ui: { na: 'long-running: use the terminal' } },
];

/** CLI words that are not actions (the server itself, help, internal hooks). */
export const CLI_INTERNAL = ['ui', 'mcp', 'help', 'hook', 'worktrees', 'evals', 'lesson', 'rule', 'guards', 'skill', 'ls', 'list'];

export const na = (v) => (v && typeof v === 'object' ? v.na : null);

/** The table for docs/SURFACES.md. Internal actions (the experimental account pool) are left out. */
export function surfacesMarkdown() {
  const cell = (v) => (na(v) ? `— *${na(v)}*` : v ? `\`${v}\`` : '').replace(/\|/g, '\\|'); // a | would end the table cell
  const L = ['# Features in every surface', '', 'Generated from `src/surfaces.js` by `node scripts/gen-surfaces.mjs`; a test keeps it in step with the code.',
    'A dash means the action is left out of that surface on purpose, with the reason.', '',
    '| Action | CLI | MCP (controller) | UI (route) |', '|---|---|---|---|'];
  for (const a of ACTIONS.filter((x) => !x.internal)) L.push(`| ${a.title} | ${cell(a.cli)} | ${cell(a.mcp)} | ${cell(a.ui)} |`);
  L.push('', 'Controller skills and commands (`/conduct-…`) call the MCP tools or the CLI; see `templates/commands/`.', '');
  return L.join('\n');
}
