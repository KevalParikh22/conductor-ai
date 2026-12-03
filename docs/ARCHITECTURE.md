# How it works

```
bin/sanchalak.js        CLI: arg parsing, commands
src/core.js             dispatch(): role → chain → attempts → checks → summary (times each step: timings)
src/plan.js             plan text: tasks, sections, open questions, file lists, durations
src/outcome.js          a run's outcome: done only with proof
src/files.js            worker replies: file blocks, protected paths, report trimming, evidence check
src/summary.js          the run summary the controller reads
src/cooldowns.js        rate-limit cooldowns and per-provider parallel slots
src/providers.js        runCli / runOpenAI / runAnthropic, error classification
src/presets.js          CLI presets, default providers, roles, controllers, settings
src/config.js           layered config (defaults ← global ← project), secrets, readiness
src/git.js              clean-tree checks, stash-on-failure, diffs
src/verify.js           verify command detection and execution
src/mcp.js              MCP stdio tools: sanchalak_run, sanchalak_batch, sanchalak_retry, sanchalak_diff, sanchalak_plan_check, sanchalak_lessons, sanchalak_stats, sanchalak_doctor, sanchalak_import, sanchalak_rules, sanchalak_route, sanchalak_runs, sanchalak_skills, sanchalak_status, sanchalak_verify
src/ui/app.js           local settings pages: Overview, Runs, Batches, Playground, Providers, Roles, Routing rules, Quota, Free models, Skills, Lessons & rules, API keys, Settings, Setup
src/quota.js            provider quota and free-model availability
src/livecatalog.js      validate, refresh and apply the live provider catalog
src/assistant.js        answer project questions and suggest safe CLI steps
src/promptopt.js        trim prompts and task file context
src/learned.js          learned provider success scores and quota headroom
src/selector.js         reorder configured provider chains for a task
src/review.js           independent and swarm review of completed changes
src/swarm.js            group reviewer findings and derive a swarm verdict
src/sandbox.js          sandbox selection and execution for verify commands
src/notify.js           webhook and desktop notifications
src/handover.js         preserve useful edits when an attempt stops part-way
src/replay.js           replay runs with other providers and compare outcomes
src/playground.js       run and compare provider experiments
src/workflows.js        define and run multi-step project workflows
scripts/ci-review.mjs   GitHub Action entry point for pull request reviews
scripts/ci-fix.mjs      GitHub Action entry point for verified CI fixes
src/init.js             per-project setup for each controller
src/prompts/            worker preambles per role
templates/              AGENTS.md, controller block, playbook, plan template, slash commands
```

## A dispatch, step by step

1. **Safety (write roles).** The project must be a git repo with commits, on a non-protected branch, with a clean tree (unless `--allow-dirty`).
2. **Task.** Either a plan section (`### T3…`, cut at the next heading of the same level) or free text. Review roles build a diff against the merge-base with main, including untracked files.
3. **Prompt.** With `settings.promptOptimizer` on (the default), `src/promptopt.js` leaves out what a chat worker doesn't need: the plan's Design notes when the task text already has them, the controller-only and generic blocks of `AGENTS.md`, project-map lines for files whose content is included, and repeated blank lines (never inside file contents). A task that lists files gets a map of only their folders; a short task that lists none gets up to 3 likely files as context. Each run records its prompt size by section in `summary.prompt`.
   - Agents get: worker rules + role instructions + the task. They read `AGENTS.md` and the files themselves.
   - Chat APIs get a system prompt (rules, role and the file-block protocol) plus context: `AGENTS.md`, the plan's Design notes, and the listed files, capped by `maxContextBytes`.
4. **Chain.** Each provider is checked (enabled? installed or key set? cooling down? over its daily budget?) and skipped with a reason if it isn't ready. Plan tasks for write roles are refused while the plan has unanswered `## Open questions`.
5. **Attempt.** On failure, the reason is classified (`quota`, `timeout`, `exit N`, `auth`, `empty output`…). Quota failures set a cooldown. When an attempt stops part-way (for example, on quota, timeout or silence), useful edits are handed to the next attempt with a note; broken or very large edits start fresh. Other write-role failures stash partial work.
6. **Success.** The report is saved, the changed files listed, protected-file edits flagged, and verify run (in the sandbox when enabled). Risky work gets an independent review, or a swarm for security work or when requested. The **evidence check** compares the worker's "Files changed" list with what git shows and warns on claimed-but-unchanged files, unreported changes, or "DONE" with no changes at all. Files already modified before the run are left out of that comparison.
7. **Usage.** Every attempt (failed ones too) is appended to `~/.config/sanchalak/usage.jsonl` with time and, for APIs, tokens and cost.
8. **Summary.** The controller gets a short text block (or JSON with `--json`, or the MCP tool result) and only reads the full report when it needs to.

## Smart selector

`src/selector.js` reorders the role's chain before a run; it never adds or removes providers. A task is **small** when it lists fewer than 3 files and its text is at most 3000 characters (or, for reviews, the diff is at most 40 kB), and **large** otherwise. Small tasks try free API models first, since they cost nothing and get the files in the prompt. Large ones try agents first, which find and edit files themselves instead of an API model rewriting whole files. Paid APIs come after both. A provider whose recent work on that role and task size mostly failed (under 60% passed, last 14 days) goes after the reliable ones, whatever its group: a write worker's attempt counts as passed only when its work also passes Sanchalak's checks (verify, acceptance checks, repro). Providers with three recent non-rate-limit failures go last. Under priority `speed`, measured speed decides before the free-first rule. Then `src/learned.js` adds routing scores when enough recent non-rate-limit outcomes exist: it uses the most specific available history (role, size and language, falling back to role and size, then role), plus remaining quota headroom. Inside each group the better learned score goes first, then the one with more headroom (under 10% goes after its equals), then your order; providers with no history count as average. `settings.learnedRouting: false` keeps your order inside each group; `--chain`, `--provider` or `smartSelect: false` turn the whole selector off.

## Parallel runs (worktrees)

With `--worktree` (or `sanchalak batch`, which always uses it), step 1 changes: instead of checking your branch and tree, Sanchalak creates a git worktree from your last commit on a new branch `sanchalak/<task-id>`. The checkout lives outside the repo, in `~/.config/sanchalak/worktrees/<repo>-<hash>/<id>`, so test runners and file watchers in your project never see it. Ignored dependency folders (`node_modules`, `vendor`, `.venv`, `venv`) are symlinked in, so verify works without a reinstall.

The worker, file-block writes, stash-on-failure and verify all run inside that worktree. On success Sanchalak commits the result on the branch (with `--no-verify`, since Sanchalak's own verify already ran). On total failure the empty worktree is removed. Plan Design notes are copied into the prompt, because the plan file may not be committed yet. The task's own `verify:` line from the plan is used when present, because the other parallel tasks' code is missing from this checkout; run the full verify after merging. Prompt files go to a folder outside the repo, workers get `PWD` set to the worktree (OpenCode reads it), and Sanchalak compares `git status` of your main checkout before and after, warning if anything appeared there.

`sanchalak batch` checks the tasks first (they must exist, must not depend on each other, and shared files trigger a warning), gives task *n* of a role the *n*-th ready provider in that role's chain as its first choice, and runs up to `--concurrency` tasks at once. The controller then reviews and merges each `sanchalak/<id>` branch and removes the worktree with `sanchalak worktree rm`.

Everything for a run lives in `.sanchalak/runs/<timestamp>-<role>-<task>/`: the prompt, each provider's log, the report, `verify.log` and `summary.json`. That folder is gitignored.

## Safety model

| Risk | Mitigation |
|---|---|
| Worker breaks main | Write roles refuse protected branches; worktree runs write only to their own `sanchalak/<id>` branch |
| Parallel workers collide | Each parallel task has its own worktree and branch; the controller merges them one by one |
| Failed worker leaves a mess | Clean-tree requirement + automatic `git stash push -u` per failed attempt |
| Worker rewrites the rules or plan | Agents are told not to; chat output is filtered by path (`AGENTS.md`, `CLAUDE.md`, `docs/plan/`, `.claude/`, `.sanchalak/`, `.git/`, `.env*`, `node_modules/`); changes are flagged in the summary |
| Path traversal from model output | File blocks must resolve inside the repo |
| Worker runs dangerous commands | Every CLI gets permission rules for that run only (agy `--settings` + `--sandbox`, Codex OS sandbox, OpenCode `OPENCODE_CONFIG_CONTENT`, Claude `--disallowedTools`): project-only edits, no push/commit/reset/sudo, no "skip permissions" flags. See [Providers → Permissions](PROVIDERS.md#permissions-what-each-agent-may-do) |
| "Read-only" worker edits files | Enforced by the CLI where it can be (agy, Codex, OpenCode, Claude); a warning when the agent can't be held to read-only (Kimi, custom CLIs); the tree is also hashed before and after, with a warning in the summary |
| Worker reads your API keys | Keys Sanchalak loaded from `secrets.env` / `.sanchalak/.env` are removed from CLI workers' environment, except the one that CLI needs (`passEnv`); agy is also denied Sanchalak's config, secrets, state and usage files and `.env`-type files |
| Fake success | Verify runs independently of the worker's claim, and the controller reviews `git diff` |
| Keys leaking | Keys only in env or `secrets.env` (0600); config stores env var *names* |
| Settings UI abused by other sites | Binds 127.0.0.1 only, Host-header check (anti DNS rebinding), per-launch token required for the API |

With `settings.sandbox` set (`auto`, `bwrap`, `docker` or `podman`; off by default), `src/sandbox.js` runs the verify command, a plan's `repro:` command and acceptance checks with no network, your home folder hidden (tools on your `PATH` and linked dependency folders stay readable) and only the task's folder writable. A named sandbox that isn't installed stops the command rather than running it unsandboxed; the verify result says which sandbox ran it. GitHub Actions review runs do not receive secrets for fork pull requests and write the result to the job summary instead of commenting. The CI fix action refuses fork runs before making network requests, so it cannot use repository secrets or create a fix from fork code.

## Inspiration

Sanchalak borrows proven ideas:

- **PAL MCP server** (formerly Zen MCP): a key-gated provider registry, and `clink`, which runs other CLIs as isolated sub-agents and returns only their final answer.
- **Task Master AI:** assigning models to roles (main / research / fallback) in config.
- **Aider's architect/editor mode:** a strong model plans while a cheaper model edits.
- **claude-code-router:** ordered fallbacks and routing by task type.
- **Claude Squad:** isolating each agent's work (git stash for single runs, worktrees for parallel ones).
- **Bernstein:** parallel agents in git worktrees, cost budgets, and a run view next to the terminal.
- **Ouroboros:** settle ambiguity before any code is written (here: the plan's Open questions gate), and don't take a worker's word for what it did (the evidence check).
- **llm-use:** per-run cost tracking with a breakdown by provider.

What Sanchalak adds: a controller that stays in charge of quality (plan → delegate → verify → review), mixed agent and chat providers in the same chain, rate-limit cooldowns shared across projects, and per-project setup for several controllers.

## Extending

- **New provider type:** add a `run<Type>` function in `providers.js` and wire it into `runProvider`.
- **New role:** add it to `ROLES` and `DEFAULT_ROLES` in `presets.js` and add `src/prompts/<role>.md`.
- **New controller:** add it to `CONTROLLERS` and handle its command format and MCP registration in `init.js`.
