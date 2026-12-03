# Configuration

The easiest way is `sanchalak ui`. Everything below is what the UI edits.

## Where config lives

Effective config = **built-in defaults** ← **global** ← **project**. Later layers win.

| Layer | File | Typical use |
|---|---|---|
| Built-in | `src/presets.js` | Sensible defaults |
| Global | `~/.config/sanchalak/config.json` | Your providers and role order for all projects |
| Project | `<repo>/.sanchalak/config.json` | Per-project overrides, e.g. a different controller |
| Secrets | `~/.config/sanchalak/secrets.env`, `<repo>/.sanchalak/.env` | API keys (both gitignored or private) |

Set `SANCHALAK_HOME` to move the global directory. The UI saves **only the differences** from the layer below, so future built-in defaults still reach you.

Merge rules: `providers` and `settings` merge field by field; each role's chain is replaced as a whole.

## Example

```json
{
  "version": 1,
  "controller": "claude-code",
  "roles": {
    "build": ["antigravity-cli", "codex-cli", "opencode"],
    "test": ["opencode", "kilo-free"],
    "docs": ["kilo-free", "openrouter-free", "gemini-api"]
  },
  "providers": {
    "openrouter-free": { "model": "openrouter/free", "fallbackModels": ["google/gemma-4-31b-it:free"] },
    "ollama": { "enabled": true, "model": "qwen3-coder" },
    "my-gateway": { "type": "openai", "enabled": true, "baseUrl": "https://llm.mycorp.dev/v1", "apiKeyEnv": "MYCORP_KEY", "model": "coder-large" }
  },
  "settings": { "verify": "pnpm lint && pnpm test", "cooldownMinutes": 20 }
}
```

## Controller

`claude-code` (default) · `antigravity` · `codex-cli` · `opencode`. (`gemini-cli` was removed; configs that name it switch to `antigravity`.) Change it in the UI (Controller → Apply to this project) or with `sanchalak init --controller <name>`. Applying writes that agent's instruction file, its `/sanchalak-*` commands and an MCP entry.

## Roles

| Role | Mode | Default chain | Good fit |
|---|---|---|---|
| `build` | write | antigravity-cli → codex-cli → opencode | Planned implementation tasks |
| `fix` | write | codex-cli → antigravity-cli → opencode | Small fixes, review follow-ups |
| `test` | write | opencode → kilo-free → openrouter-free → antigravity-cli | Writing tests (free models) |
| `docs` | write | openrouter-free → kilo-free → opencode → gemini-api → antigravity-cli | README, docs, changelogs |
| `review` | read | codex-cli → antigravity-cli → gemini-api → kilo-free | Second-opinion review of a diff |
| `ask` | read | antigravity-cli → gemini-api → kilo-free → openrouter-free | Codebase questions, research |

An empty chain means the controller does that role itself. For one run, `--provider x` tries `x` first, and `--chain a,b` replaces the chain.

## Provider fields

| Field | Applies to | Meaning |
|---|---|---|
| `type` | all | `cli`, `openai` (any OpenAI-compatible API) or `anthropic` |
| `enabled` | all | Disabled providers are skipped |
| `model` | all | Model id. Empty = the CLI's default |
| `preset` | cli | `antigravity`, `codex`, `opencode`, `kimi`, `claude` |
| `bin`, `write`, `read`, `modelArgs`, `stdin` | cli | Override the preset's command line (see PROVIDERS.md) |
| `env` | cli | Extra environment variables for that CLI |
| `baseUrl` | api | e.g. `https://openrouter.ai/api/v1` (Sanchalak adds `/chat/completions`) |
| `apiKeyEnv` | api | Name of the env var holding the key; empty for local servers |
| `apiKeyOptional` | api | `true` = send the key if set, but run without one too (e.g. `kilo-free`) |
| `headers`, `maxTokens`, `temperature` | api | Optional request tuning |
| `promptCache` | anthropic | `false` = no `cache_control` breakpoints. By default the system prompt and the project context are marked for Anthropic's prompt cache once they reach ~1,024 tokens, so retries and repair turns read them at a tenth of the price; a gateway that answers 400 to `cache_control` is retried once without it, and not sent it again in that process. Cache reads and writes show in `sanchalak runs <id>` |
| `fallbackModels` | api, cli | Models to try on this provider, in order, when `model` is rate-limited (APIs also switch when a model stalls or answers nothing). The limited model cools down alone; the provider is skipped only when every model is. Agents need a preset that takes a model (OpenCode, Codex, Claude, Kimi, Aider…). Free and auto-picked API providers find fallbacks from their live model list when this is unset; so does Antigravity (from `agy models`, another model family first, since agy's families have separate quotas) |
| `autoFallback` | api, agy | `false` = don't look up fallback models automatically |
| `location` | api | `local-model` or `cloud-api`: overrides the guess from the address (e.g. a remote server reached through localhost). Local models get the smaller prompt, the window check and one call at a time per server |
| `maxParallel` | api, cli | Most calls to this provider at once, from one Sanchalak process; the rest wait their turn. Antigravity defaults to 1 (its quota belongs to the account). Batch also starts at most this many tasks on it |
| `timeoutMin` | all | Time limit for this provider, in minutes, instead of `timeoutSec` (or `apiTimeoutSec` for APIs) |
| `idleTimeoutMin` | cli | Stop this agent when it prints nothing for this long (`0` = never). Default: 10 for Codex (it prints an event for every step), off for the others (some print only at the end) |
| `price` | api | `{ "input": 0.3, "output": 2.5 }`: dollars per 1M tokens, used for cost and budgets. Without it, cost is shown as unknown |
| `free` | api | `true` = costs nothing (set on Kilo, OpenRouter free and local models). Remove it if you switch that provider to a paid model |
| `dailyBudgetUSD` | api | Daily cap for this provider alone (needs `price`) |
| `notes` | all | Shown in the UI |

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `timeoutSec` | 1200 | Max seconds per agent attempt. The worker and everything it started are stopped, the attempt is stashed and the next provider runs. `--timeout 45m` on `run` or `batch` overrides it |
| `allowCommands` | `[]` | Extra commands write workers may run without a permission prompt (Antigravity), on top of the usual build and test tools and your verify command, e.g. `["npx expo export"]` |
| `timeoutFactor` | 2 | A plan task with `- **eta:** 1h` may run eta × this (here 2h) before it is stopped; an eta never lowers the limit |
| `idleTimeoutSec` | 0 | Stop every agent that prints nothing for this long. 0 = each agent's own default (Codex 10 minutes, the others none) |
| `freeApiTimeoutSec` | 90 | Free API providers give up after this. Free routes sometimes hang; after a timeout one more model is tried on that provider, then the chain moves on |
| `apiTimeoutSec` | 300 | API (chat) providers give up after this and the next provider runs; a stalled free route shouldn't hold the chain for the agent timeout |
| `cooldownMinutes` | 30 | How long a rate-limited provider is skipped (or its `Retry-After`) |
| `protectedBranches` | `["main","master"]` | Write roles refuse to run on these |
| `protectedPaths` | `[]` | Extra regexes (repo-relative paths) workers may never write, e.g. `"^app/etc/env\\.php$"`. Built in: AGENTS/CLAUDE/GEMINI/HANDOFF.md, plans, `.claude/`, `.gemini/`, `.agents/`, `.sanchalak/`, `.git/`, `.env*`, `auth.json`, `node_modules/` |
| `requireCleanTree` | true | Write roles need a clean tree (enables stash-on-failure) |
| `verify` | `""` | Verify command. Empty = `AGENTS.md` Verify line, then auto-detect |
| `autoVerify` | true | Run verify after each write task |
| `planGate` | true | Refuse plan tasks a worker can't do well: no `files:`, vague or missing acceptance, no verify command, too many files (`sanchalak plan check`; `--allow-weak-plan` overrides) |
| `maxTaskFiles` | 4 | Most files (besides tests) one task may list |
| `requireAcceptance` | true | A DONE task must answer every acceptance criterion with evidence; otherwise the outcome is `partial` |
| `syntaxCheck` | true | Reject a worker's attempt when a changed file has a syntax error (JS, JSON, PHP, Python) |
| `contractCheck` | true | Reject it when a function or class the task names in a code span isn't defined anywhere afterwards |
| `chatRepair` | true | Give a chat model's reply one repair turn when it has no file blocks or an EDIT whose SEARCH did not match |
| `repoMapBytes` | 6000 | Size of the project map chat models get |
| `localPromptProfile` | true | Models on this machine get a smaller prompt: no project map, a shorter AGENTS.md and context pack, at most 20 KB of files |
| `localContextCheck` | true | Ask a local server (Ollama, LM Studio) for the window the model runs with, and don't send a prompt that won't fit: a local server cuts it without an error |
| `race` | false | **Experimental.** Race mode for small write tasks: the 2 fastest routes with no per-token price start together, the first to pass every check wins, the other is stopped. Saves waiting, not tokens. `--race` / `--no-race` per run |
| `raceWidth` | 2 | How many attempts a race starts |
| `priority` | `balanced` | Tokens against time, for every run and batch: `save`, `balanced` or `speed` (**experimental**; see **Priority** below). `--priority` per run |
| `hedgeAfterSec` | 45 | In a batch, a task running at least this long, and past 1.5× the median time of the tasks already finished, may get a second attempt (hedging). Only under `balanced` and `speed` |
| `hedgeMax` | 3 | Most attempts at one task, the original included |
| `hedgeFaster` | 1.5 | After the first hedge, another starts only on a route expected to be this many times faster than every route already trying (by its measured median for tasks of this size) |
| `markDone` | true | After `batch --merge`/`--all`, set `status: done` on merged tasks in the plan and commit it |
| `hedge` | true | `false` turns batch hedging off whatever the priority |
| `maxParallelPerProvider` | 2 (3 under `speed`) | Most tasks of one batch wave started on the same provider (a provider's own `maxParallel` wins) |
| `hangCooldownMin` | 15 | A free route that times out twice in one run cools down this long (0 = off) |
| `contextPack` | true | Give workers the task files, where their code is used elsewhere, the verify command and the matching architecture notes before they start |
| `contextPackBytes` | 4000 | Most characters of that pack |
| `lessons` | true | Keep what earlier work taught (diagnosed failures, your `--note`s) for later prompts and provider order (`sanchalak lessons`) |
| `lessonsInPrompt` | 5 | Most lessons added to one worker's prompt |
| `demoteAfter` | 2 | Unresolved failures of one provider on one kind of work (same role and folder, last 30 days) before it moves to the back |
| `demoteAfter` | 2 | Failures on the same kind of work in the same area before a provider moves to the back |
| `autoReview` | true | Risky work that passes every check gets an advisory review from a different model family |
| `reviewLines` | 150 | Changed lines above which work counts as risky (0 = size never triggers a review) |
| `reviewers` | [] | Providers to ask for that review, in order (default: the review role's chain, then any ready provider) |
| `suspectTests` | true | When verify fails but every acceptance check passes, check the code alone against the original tests; if it passes, blame the worker's own tests, not the code |
| `samples` | 1 | Attempts per write task, run in parallel on different providers; the best by checks is kept (`--samples N`) |
| `requireRepro` | true | A `fix` task without `repro:` must add a regression test that fails on the original code |
| `runAcceptance` | true | Run acceptance lines written as `` `expr` returns `value` `` / `throws Error` as checks after a build or fix task (JavaScript) |
| `escalate` | true | When a worker's code fails verify, hand it once to the next provider in the chain with a brief of what failed |
| `escalateRounds` | 1 | How many such hand-offs per task |
| `checkBase` | true | Run verify on the starting commit before a write task (cached per commit), so failures that were already there aren't blamed on the worker |
| `scopeAllow` | [] | Globs workers may change without the task listing them (lockfiles and test snapshots are always allowed) |
| `allowScope` | false | Accept changes outside a task's `files:`. Off: the outcome is `out-of-scope` |
| `allowUnverified` | false | Accept code no verify command checked. Off: such a run ends `unverified` with exit 4 (batch: exit 3) |
| `smartSelect` | true | Reorder each role's chain for the task: free API models first for small tasks with listed files, agents first for larger or open-ended ones, paid APIs last. A provider whose recent work on that role mostly failed (under 60% passed: its reply, or Sanchalak's checks on its work) goes after the reliable ones, and one that failed 3 times in a row goes to the end. Under priority `speed`, the fastest reliable provider goes first, before the free-first rule. Off when you pass `--chain` or `--provider` |
| `maxReportBytes` | 8000 | `report.md` (what the controller reads) keeps only the worker's RESULT block, up to this size; the full output is saved as `report.full.md` |
| `maxDiffBytes` | 100000 | Review diffs above this are truncated (they are compacted first: see `sanchalak diff`) |
| `maxContextBytes` | 60000 | File content sent to chat-only (API) providers |
| `quotaPattern` | (regex) | Output that counts as a rate-limit error for CLIs |
| `dailyBudgetUSD` | 2 | Daily cap on known API spend across all providers, in $. 0 = no cap. Providers over budget are skipped like cooled-down ones; free ones never count |

## Skills

Your skill library lives in `~/.config/sanchalak/skills/` (all projects) and `.sanchalak/skills/` (one project). A project switches skills off in its `.sanchalak/config.json`:
```json
{ "skills": { "off": ["php-conventions"] } }
```
Manage them with `sanchalak skills` or the Skills page in `sanchalak ui`. See [the guide](GUIDE.md#7-skills-one-library-for-every-controller-and-worker).

## Routing: which provider takes which task

Pin one plan task by adding a line under it:
```markdown
### T3: Booking date picker
- **role:** build
- **provider:** codex-cli
```
Or set rules once, in `routes` (global or per project). The first matching rule puts its providers first; the role's chain stays behind them as fallback:
```json
{ "routes": [
  { "files": "src/frontend/**", "provider": "grok-cli" },
  { "files": ["*.sql", "migrations/**"], "provider": "codex-cli" },
  { "text": "translate|copy|wording", "role": "docs", "provider": "kilo-free" }
] }
```
A rule matches when everything it names holds: `role`, `files` (globs; `**` spans folders, a bare `*.sql` matches anywhere) against the task's listed files, and `text` (a case-insensitive regex) against the task. Highest precedence first: `--chain`, `--provider`, the plan's `provider:` line, routes, then the smart selector. `sanchalak batch` keeps routed tasks on their provider instead of spreading them.

Check where a task would go without running it:
```bash
sanchalak route "add a date picker" --files src/frontend/Booking.tsx
```
```bash
sanchalak route --plan docs/plan/booking.md --task T3
```
For a ready-made set, run `sanchalak route --add starter` (or pick from the 12 library rules with `sanchalak route --templates`). The [routing guide](ROUTING.md) explains every rule. In `sanchalak ui` → Roles → Routing you can add rules from the library, write your own and preview a task. Each run's summary shows a `route:` line, and the Runs page shows why each worker went first.

## Time limits and model fallback

A worker that runs too long is stopped, with every process it started, and the next provider takes over. The limit is `timeoutSec` (20 minutes), or the provider's `timeoutMin`. Big tasks can say how long they should take:
```markdown
### T4: Migrate the order history screen
- **role:** build
- **eta:** 1h
```
That task may run 2 hours (`timeoutFactor`) before Sanchalak stops it. `--timeout 3h` sets the limit for one command. Antigravity also gets the limit as its own `--print-timeout`.

When a model hits its rate limit, the same provider tries its next model before the chain moves on:
```json
"nvidia-nim": { "model": "qwen/qwen3-coder-480b-a35b-instruct", "fallbackModels": ["moonshotai/kimi-k2-instruct"] },
"opencode":   { "model": "opencode/big-pickle", "fallbackModels": ["opencode/glm-5.3-flash-free"] }
```
Pick model ids from `sanchalak models <provider>`. Only the limited model cools down. Free API providers (Kilo, OpenRouter free) and providers whose model is picked automatically find fallbacks from their own model list. The run summary shows each model tried, e.g. `nvidia-nim[qwen3-coder](quota) → nvidia-nim[kimi-k2](ok)`.

## Local models

Ollama, LM Studio, llama.cpp, vLLM, LocalAI, Jan and a LiteLLM proxy are found on their default ports:
```bash
sanchalak local
```
It lists what's running, its models and the best one for coding (models under 7B are skipped: too small for coding tasks), or what to do next: start the server, or pull a first model (`ollama pull qwen3-coder`) when it only has embedding models. `sanchalak local --enable` turns the running ones on with that model. `sanchalak setup` and Providers in `sanchalak ui` offer the same. Local models are free and private, so the smart selector treats them like free API models.

## Saving tokens

Your controller's context is the expensive part, so Sanchalak keeps what it reads small:

- **Smart selector** (`smartSelect`). Each run's summary shows a `selector:` line when it reorders a chain, e.g. `small task (1 file): free API models first`.
- **Compact diffs.** `sanchalak diff` (working tree, new files included), `sanchalak diff sanchalak/T3` (a parallel task's branch) or `sanchalak diff A..B`. Whitespace-only changes, lockfiles, build output and source maps are listed but not shown, with 2 lines of context and long files cut (`--lines`). It prints how much of the full diff it showed. Review workers get the same compact diff.
- **Trimmed reports.** `report.md` starts at the worker's `## RESULT` line, so tool transcripts printed before it never reach the controller.
- **The `/sanchalak-*` commands** tell the controller to read only the summary, `report.md` and `sanchalak diff`.
- **What it adds up to.** Each run's summary has a `context:` line, `sanchalak diff` prints how much it kept out, and `sanchalak usage` and the Runs page total them. These are estimates of context kept out of each model (about 4 characters per token), not measured Claude usage:
  - **Controller tokens:** diff and report text kept out of Claude's context.
  - **Worker tokens:** compacted review diffs.
  - **Free-model picks:** tokens spent on a free model where the role's first choice wasn't free.

## Usage and budgets

Every attempt is logged to `~/.config/sanchalak/usage.jsonl`: provider, model, role, project, result, time and, for API providers, tokens. Cost is known when the provider reports tokens and has a `price` (or is `free`). CLI agents run on your subscriptions, so they're counted in runs and minutes, not dollars.

```bash
sanchalak usage --days 7
```

**Pairing** (`settings.pair`, off by default): a list of roles (`["build", "fix"]`) whose tasks get an adversary from another model family after they pass their checks; `--pair` and `**pair:** yes` in a plan task do the same for one run or task. It needs a worktree (batches always have one).

**Sandbox** (`settings.sandbox`, `"off"` by default; `SANCHALAK_SANDBOX` overrides it): `"auto"` picks the best one installed (Linux: `bwrap`, then Podman, then Docker), or name one: `"bwrap"`, `"docker"`, `"podman"`. Verify, a plan's `repro:` command and acceptance checks then run with no network, your home folder hidden and only the task's folder writable; tools on your `PATH` under your home stay readable, and so do dependency folders linked into worktrees (`node_modules`, `.venv`…). Docker and Podman use `settings.sandboxImage` (default `node:22-bookworm`) and mount the task folder at the same path. A named sandbox that isn't installed stops the command; `"auto"` with none installed runs it unsandboxed and the run says so. The run summary's verify line shows `(sandbox: bwrap)`.

**Notifications** (`settings.notify`, off by default): `{ "desktop": true, "webhook": "https://hooks.example.com/…" }`. A message goes out when a batch ends, and once a day per provider when one of its limits will run out before midnight. The webhook gets JSON `{ text, event, done, failed, partial }` (no task text, files or keys); `SANCHALAK_NOTIFY_WEBHOOK` overrides the setting. Desktop uses `notify-send` (Linux), `osascript` (macOS) or a PowerShell toast (Windows). Nothing is sent in CI.

Set `settings.dailyBudgetUSD` (or the field on one provider) to stop paid APIs for the rest of the day once the cap is reached; the chain then moves on to free providers and CLI agents. The UI's Runs page shows today's spend against the budget.

## Run history

Each run leaves `.sanchalak/runs/<time>-<role>[-task]/` in the project: the task, every provider's log, the winning report and `summary.json`. `sanchalak runs` lists them (newest first, with result, worker, verify and warnings), `sanchalak runs show <run>` prints one in full, and the UI's Runs page shows the same list, refreshing every few seconds.

`sanchalak runs recheck [<run>…]` runs verify again for runs whose verify failed (every one, when you name none). It checks out the commit each run made in a throwaway folder, with the same shared folders (`.venv`, `node_modules`…), and runs that run's own verify command. The result replaces the run's verify, so the list and the run page show it, marked ↻, and the first result is kept in `summary.json` (`verify.rechecked.first`). Use it when a run failed for a reason outside its code, such as a package that wasn't installed yet. Only runs started with `--worktree` (and batch runs) kept their code as a commit, so only those can be checked again. It exits 1 while any run still fails, so it can run from cron and you can tell from the exit code:

```bash
0 * * * * cd /path/to/project && sanchalak runs recheck >> .sanchalak/recheck.log 2>&1
```

## Cooldown state

Shared across projects in `~/.config/sanchalak/state.json`. See it with `sanchalak cooldown` and clear it with `sanchalak cooldown --clear [name]` (or from the UI Overview).

## Priority: tokens or time

> `save` and `balanced` are stable. `speed` is **experimental** in the alpha: it works, but how it spends tokens may change.

Speed costs tokens: a second attempt at the same task finishes sooner, but both attempts spend. Pick what you are short of.

| | `save` | `balanced` (default) | `speed` |
|---|---|---|---|
| Hedging (a second attempt at a slow batch task) | never | only on free API routes and local models | on any route without a per-token price, including agents on your subscriptions |
| Race (two attempts at a small task from the start) | off (`--race` still works) | when you ask (`--race`, `settings.race`) | on for small tasks (`--no-race` turns it off) |
| Tasks per provider in a batch wave | 2 | 2 | 3 |
| Independent review (advisory) in a batch | after the worker's slot is free; that task's merge waits for it | same as save | small tasks that passed every check skip it; merges don't wait |
| Extra tokens | none | free routes only: costs you nothing, may use their daily limits | up to about 2× on the hedged or raced tasks; subscription agents spend their own quota |

**Guidance**
- Hedging and racing need at least two fast, reliable routes. With one free model, `speed` has nothing to hedge onto; the run is the same as `balanced`. Add a second route first (`sanchalak add <provider>`, `sanchalak providers --free`).
- Pay-per-token routes (a `price` in the provider's config) never take a hedge or a race, under any priority: Sanchalak won't spend money to save time without you choosing that route yourself.
- The controller's own CLI never takes a hedge: it is what you are trying to save.
- Hedging starts only after at least one task in the batch has finished, so there is a median to compare against. A batch of tasks that all take about as long never hedges.
- The first hedge goes to the idle route expected to be fastest for a task this size. If that route turns out slow too and a clearly faster one frees up later, it gets another attempt (up to `hedgeMax`).
- The losers of a hedge are stopped and their worktrees removed; the batch line shows `hedged: … won`.

```bash
sanchalak batch --plan docs/plan/x.md --tasks T1,T2,T3,T4 --priority speed
```

To make it the default, set `"settings": { "priority": "save" }` in `.sanchalak/config.json` (this project) or the global config (`sanchalak config` shows where).
