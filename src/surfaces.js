// V3: one feature set everywhere. Every user-facing action, and where it lives: the CLI, the MCP server (what a
// controller calls), the UI (its API route) and the controller skills/commands. An action missing from a surface
// says why (`{ na: 'reason' }`). test/surfaces.test.js checks this list against the real CLI, MCP tools and UI
// routes, and docs/SURFACES.md is generated from it (node scripts/gen-surfaces.mjs).

export const ACTIONS = [
  // ---- doing work
  { id: 'run', title: 'Hand a task to a worker', cli: 'sanchalak run <role> "task" (or sanchalak <role> …)', mcp: 'sanchalak_run', ui: { na: 'work is handed out by your controller or the terminal; the UI shows the result (Runs)' }, skill: '/sanchalak-build, /sanchalak-fix…' },
  { id: 'batch', title: 'Run plan tasks in parallel (--all --merge: the whole plan, by depends, merged)', cli: 'sanchalak batch --plan f --tasks T1,T2 | --all --merge', mcp: 'sanchalak_batch', ui: { na: 'started by the controller; the Batches page shows each task live' }, skill: '/sanchalak-run' },
  { id: 'retry', title: 'Have a worker fix its own task in place', cli: 'sanchalak retry <task> --note "…"', mcp: 'sanchalak_retry', ui: { na: 'needs a note about what was wrong: the run page shows the command' } },
  { id: 'replay', title: 'Run a finished task again on other workers and compare', cli: 'sanchalak replay <run> --provider a,b', mcp: { na: 'runs several workers one after another: start it yourself' }, ui: { na: 'replays a finished run: the Playground page tries a new task' } },
  { id: 'playground', title: 'Try one task on several workers and compare', cli: 'sanchalak playground "task" --provider a,b', mcp: { na: 'starts several worker runs: use the terminal' }, ui: 'POST /api/playground' },
  { id: 'workflow', title: 'Save and run reusable sequences of worker tasks', cli: 'sanchalak workflow list | show | run | new | rm', mcp: { na: 'workflows are local command-line sequences; run them in the terminal' }, ui: { na: 'workflows run workers and worktrees; use the terminal' } },
  { id: 'route', title: 'Preview who would take a task, and why', cli: 'sanchalak route "task"', mcp: 'sanchalak_route', ui: 'POST /api/route-preview' },
  { id: 'plan-check', title: 'Check a plan before handing it out', cli: 'sanchalak plan check <file>', mcp: 'sanchalak_plan_check', ui: { na: 'plans are files in your editor; the controller checks them' }, skill: '/sanchalak-plan' },
  { id: 'verify', title: "Run the project's verify command", cli: 'sanchalak verify', mcp: 'sanchalak_verify', ui: { na: 'runs project commands; use the terminal or your controller' } },
  // ---- reviewing results
  { id: 'runs', title: 'Recent runs, and one run in full (checks, attempts, report)', cli: 'sanchalak runs [show <run>]', mcp: 'sanchalak_runs', ui: 'GET /api/run' },
  { id: 'import', title: 'Import your answer from a web chat for a waiting run (or a research report)', cli: 'sanchalak import <run> <file>', mcp: 'sanchalak_import', ui: 'POST /api/import' },
  { id: 'recheck', title: 'Run verify again for runs that failed it', cli: 'sanchalak runs recheck [<run>…]', mcp: { na: 'slow, and it rewrites run records: run it yourself, from cron or from the Runs page' }, ui: 'POST /api/recheck' },
  { id: 'diff', title: 'Compact diff to review', cli: 'sanchalak diff [branch]', mcp: 'sanchalak_diff', ui: 'GET /api/run' },
  { id: 'stats', title: 'Quality numbers: first-try accept rate, alpha gate, failure causes', cli: 'sanchalak stats [--failures]', mcp: 'sanchalak_stats', ui: 'GET /api/stats' },
  { id: 'usage', title: 'Runs, tokens, cost and time per provider', cli: 'sanchalak usage', mcp: 'sanchalak_stats', ui: 'GET /api/runs' },
  // ---- the team's memory
  { id: 'lessons', title: 'Lessons: list, add, remove, promote to a rule', cli: 'sanchalak lessons [add|rm|promote]', mcp: 'sanchalak_lessons', ui: 'GET /api/lessons' },
  { id: 'team', title: 'Connect and sync a Sanchalak Team device', cli: 'sanchalak team login|status|sync|logout|forget', mcp: { na: 'Team device management is command-line only' }, ui: { na: 'Team is managed from the command line' } },
  { id: 'rules', title: 'Project rules for every controller and worker', cli: 'sanchalak rules [new|sync]', mcp: 'sanchalak_rules', ui: 'GET /api/rules' },
  { id: 'skills', title: 'Skill library: list, turn on/off, edit', cli: 'sanchalak skills', mcp: 'sanchalak_skills', ui: 'GET /api/skills' },
  // ---- setup and health
  { id: 'status', title: 'Providers, chains, controller and repo state', cli: 'sanchalak status', mcp: 'sanchalak_status', ui: 'GET /api/state', skill: '/sanchalak-status' },
  { id: 'quota', title: 'See how much of each free limit you have used, when it resets, and a forecast', cli: 'sanchalak quota', mcp: { na: 'sanchalak_status gives each provider\'s tightest limit' }, ui: 'GET /api/quota' },
  { id: 'free', title: 'List every free provider: limits, sign-up bonus, data use, how to add it', cli: 'sanchalak free', mcp: { na: 'a list for people choosing providers, not for a controller' }, ui: 'GET /api/free' },
  { id: 'update', title: 'See whether a newer Sanchalak is out, and install it', cli: 'sanchalak update [--yes]', mcp: { na: 'installs software on your machine: you run it yourself' }, ui: { na: 'shown with the update banner in the redesigned UI (phase 2)' } },
  { id: 'doctor', title: 'Check installs, keys, live answers and permissions', cli: 'sanchalak doctor [--live]', mcp: 'sanchalak_doctor', ui: 'POST /api/test' },
  { id: 'guard', title: "Block the controller's commit while verify fails", cli: 'sanchalak guard [on|off|status]', mcp: { na: "a controller must not be able to switch off its own guard" }, ui: 'GET /api/guard' },
  { id: 'providers', title: 'Add a provider from the catalog', cli: 'sanchalak add <id> · sanchalak providers', mcp: { na: 'needs an API key: never through a model' }, ui: 'POST /api/providers/add' },
  { id: 'catalog', title: 'Inspect or refresh the live provider catalog', cli: 'sanchalak catalog [status|refresh]', mcp: { na: 'catalog refresh is a machine-level network action' }, ui: { na: 'the catalog is loaded automatically by the CLI' } },
  { id: 'accounts', internal: true, title: 'Several signed-in accounts for one CLI (Codex, Claude Code): add, sign in, check, order', cli: 'sanchalak accounts [add|login|check|rename|rm|order|on|off]', mcp: { na: 'accounts are your own logins: sanchalak_status shows them, only you change them' }, ui: 'GET /api/accounts' },
  { id: 'keys', title: 'Set or remove API keys', cli: 'sanchalak keys', mcp: { na: 'secrets never pass through a model' }, ui: 'PUT /api/secrets' },
  { id: 'models', title: "A provider's current models", cli: 'sanchalak models <provider>', mcp: { na: 'part of setup, not of a task' }, ui: 'POST /api/provider-models' },
  { id: 'local', title: 'Find local model servers', cli: 'sanchalak local', mcp: { na: 'part of setup, not of a task' }, ui: 'GET /api/local' },
  { id: 'cooldown', title: 'See and clear rate-limit cooldowns', cli: 'sanchalak cooldown [--clear]', mcp: { na: 'sanchalak_status shows them; clearing is your call' }, ui: 'POST /api/cooldowns/clear' },
  { id: 'config', title: 'Roles, routing and settings', cli: 'sanchalak config path · sanchalak ui', mcp: { na: 'changing routing is your call, not a model\'s' }, ui: 'PUT /api/config' },
  { id: 'controller', title: 'Controllers as data: list, add one like an existing one, check', cli: 'sanchalak controller [add|check]', mcp: { na: 'adding a controller is setup, not a task' }, ui: 'GET /api/state' },
  { id: 'init', title: 'Set up a project for a controller', cli: 'sanchalak init', mcp: { na: 'runs once, before the controller can use MCP' }, ui: 'POST /api/init' },
  { id: 'setup', title: 'First-time setup', cli: 'sanchalak setup', mcp: { na: 'runs before any controller is connected' }, ui: 'GET /api/state' },
  { id: 'worktree', title: 'List or remove task worktrees', cli: 'sanchalak worktree [rm]', mcp: { na: 'merging and removing branches is your call: the run page shows the commands' }, ui: { na: 'shown as commands on the run page' } },
  { id: 'demo', title: 'See Sanchalak work end to end on a throwaway project', cli: 'sanchalak demo [--keep]', mcp: { na: 'a first look for a person, not a task for a controller' }, ui: { na: 'runs in the terminal, with a live table; --keep leaves the project to open in sanchalak ui' } },
  { id: 'eval', title: 'Score Sanchalak on tasks with hidden tests', cli: 'sanchalak eval [run]', mcp: { na: 'long and spends provider quota: run it yourself' }, ui: { na: 'long-running: use the terminal' } },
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
  L.push('', 'Controller skills and commands (`/sanchalak-…`) call the MCP tools or the CLI; see `templates/commands/`.', '');
  return L.join('\n');
}
