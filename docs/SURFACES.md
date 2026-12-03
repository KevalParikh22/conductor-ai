# Features in every surface

Generated from `src/surfaces.js` by `node scripts/gen-surfaces.mjs`; a test keeps it in step with the code.
A dash means the action is left out of that surface on purpose, with the reason.

| Action | CLI | MCP (controller) | UI (route) |
|---|---|---|---|
| Hand a task to a worker | `sanchalak run <role> "task" (or sanchalak <role> …)` | `sanchalak_run` | — *work is handed out by your controller or the terminal; the UI shows the result (Runs)* |
| Run plan tasks in parallel (--all --merge: the whole plan, by depends, merged) | `sanchalak batch --plan f --tasks T1,T2 \| --all --merge` | `sanchalak_batch` | — *started by the controller; the Batches page shows each task live* |
| Have a worker fix its own task in place | `sanchalak retry <task> --note "…"` | `sanchalak_retry` | — *needs a note about what was wrong: the run page shows the command* |
| Run a finished task again on other workers and compare | `sanchalak replay <run> --provider a,b` | — *runs several workers one after another: start it yourself* | — *replays a finished run: the Playground page tries a new task* |
| Try one task on several workers and compare | `sanchalak playground "task" --provider a,b` | — *starts several worker runs: use the terminal* | `POST /api/playground` |
| Save and run reusable sequences of worker tasks | `sanchalak workflow list \| show \| run \| new \| rm` | — *workflows are local command-line sequences; run them in the terminal* | — *workflows run workers and worktrees; use the terminal* |
| Preview who would take a task, and why | `sanchalak route "task"` | `sanchalak_route` | `POST /api/route-preview` |
| Check a plan before handing it out | `sanchalak plan check <file>` | `sanchalak_plan_check` | — *plans are files in your editor; the controller checks them* |
| Run the project's verify command | `sanchalak verify` | `sanchalak_verify` | — *runs project commands; use the terminal or your controller* |
| Recent runs, and one run in full (checks, attempts, report) | `sanchalak runs [show <run>]` | `sanchalak_runs` | `GET /api/run` |
| Import your answer from a web chat for a waiting run (or a research report) | `sanchalak import <run> <file>` | `sanchalak_import` | `POST /api/import` |
| Run verify again for runs that failed it | `sanchalak runs recheck [<run>…]` | — *slow, and it rewrites run records: run it yourself, from cron or from the Runs page* | `POST /api/recheck` |
| Compact diff to review | `sanchalak diff [branch]` | `sanchalak_diff` | `GET /api/run` |
| Quality numbers: first-try accept rate, alpha gate, failure causes | `sanchalak stats [--failures]` | `sanchalak_stats` | `GET /api/stats` |
| Runs, tokens, cost and time per provider | `sanchalak usage` | `sanchalak_stats` | `GET /api/runs` |
| Lessons: list, add, remove, promote to a rule | `sanchalak lessons [add\|rm\|promote]` | `sanchalak_lessons` | `GET /api/lessons` |
| Connect and sync a Sanchalak Team device | `sanchalak team login\|status\|sync\|logout\|forget` | — *Team device management is command-line only* | — *Team is managed from the command line* |
| Project rules for every controller and worker | `sanchalak rules [new\|sync]` | `sanchalak_rules` | `GET /api/rules` |
| Skill library: list, turn on/off, edit | `sanchalak skills` | `sanchalak_skills` | `GET /api/skills` |
| Providers, chains, controller and repo state | `sanchalak status` | `sanchalak_status` | `GET /api/state` |
| See how much of each free limit you have used, when it resets, and a forecast | `sanchalak quota` | — *sanchalak_status gives each provider's tightest limit* | `GET /api/quota` |
| List every free provider: limits, sign-up bonus, data use, how to add it | `sanchalak free` | — *a list for people choosing providers, not for a controller* | `GET /api/free` |
| See whether a newer Sanchalak is out, and install it | `sanchalak update [--yes]` | — *installs software on your machine: you run it yourself* | — *shown with the update banner in the redesigned UI (phase 2)* |
| Check installs, keys, live answers and permissions | `sanchalak doctor [--live]` | `sanchalak_doctor` | `POST /api/test` |
| Block the controller's commit while verify fails | `sanchalak guard [on\|off\|status]` | — *a controller must not be able to switch off its own guard* | `GET /api/guard` |
| Add a provider from the catalog | `sanchalak add <id> · sanchalak providers` | — *needs an API key: never through a model* | `POST /api/providers/add` |
| Inspect or refresh the live provider catalog | `sanchalak catalog [status\|refresh]` | — *catalog refresh is a machine-level network action* | — *the catalog is loaded automatically by the CLI* |
| Set or remove API keys | `sanchalak keys` | — *secrets never pass through a model* | `PUT /api/secrets` |
| A provider's current models | `sanchalak models <provider>` | — *part of setup, not of a task* | `POST /api/provider-models` |
| Find local model servers | `sanchalak local` | — *part of setup, not of a task* | `GET /api/local` |
| See and clear rate-limit cooldowns | `sanchalak cooldown [--clear]` | — *sanchalak_status shows them; clearing is your call* | `POST /api/cooldowns/clear` |
| Roles, routing and settings | `sanchalak config path · sanchalak ui` | — *changing routing is your call, not a model's* | `PUT /api/config` |
| Controllers as data: list, add one like an existing one, check | `sanchalak controller [add\|check]` | — *adding a controller is setup, not a task* | `GET /api/state` |
| Set up a project for a controller | `sanchalak init` | — *runs once, before the controller can use MCP* | `POST /api/init` |
| First-time setup | `sanchalak setup` | — *runs before any controller is connected* | `GET /api/state` |
| List or remove task worktrees | `sanchalak worktree [rm]` | — *merging and removing branches is your call: the run page shows the commands* | — *shown as commands on the run page* |
| See Sanchalak work end to end on a throwaway project | `sanchalak demo [--keep]` | — *a first look for a person, not a task for a controller* | — *runs in the terminal, with a live table; --keep leaves the project to open in sanchalak ui* |
| Score Sanchalak on tasks with hidden tests | `sanchalak eval [run]` | — *long and spends provider quota: run it yourself* | — *long-running: use the terminal* |

Controller skills and commands (`/sanchalak-…`) call the MCP tools or the CLI; see `templates/commands/`.
