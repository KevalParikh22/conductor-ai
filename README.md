<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/logo-light.svg">
  <img alt="Sanchalak" src="docs/assets/logo-light.svg" width="460">
</picture>

### Your coding agent plans and reviews. Free and cheap models write the code.

Formerly conductor-ai.

[![CI](https://github.com/KevalParikh22/conductor-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/KevalParikh22/conductor-ai/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/package-json/v/KevalParikh22/conductor-ai?color=4f46e5&label=version)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Dependencies](https://img.shields.io/badge/dependencies-0-4f46e5)](package.json)
[![MCP](https://img.shields.io/badge/MCP-server-818cf8)](docs/ARCHITECTURE.md)
[![License](https://img.shields.io/github/license/KevalParikh22/conductor-ai?color=blue)](LICENSE)
[![Providers](https://img.shields.io/badge/providers-10%20agents%20%C2%B7%2045%20APIs-0ea5e9)](docs/providers/README.md)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-22c55e)](CONTRIBUTING.md)
[![Stars](https://img.shields.io/github/stars/KevalParikh22/conductor-ai?style=flat&color=f59e0b)](https://github.com/KevalParikh22/conductor-ai/stargazers)

[Quick start](#-quick-start) &middot; [How it works](#-how-it-works) &middot; [Routing](docs/ROUTING.md) &middot; [Security](SECURITY.md) &middot; [Providers](docs/providers/README.md) &middot; [**Guide**](docs/GUIDE.md) &middot; [Every feature in CLI, MCP and UI](docs/SURFACES.md) &middot; [Controllers](docs/CONTROLLERS.md) &middot; [Changelog](CHANGELOG.md)

</div>

> [!NOTE]
> **Early and moving fast (v0.11, public alpha), solo-maintained.** The full test suite (300+ tests) runs in CI on Linux, macOS and Windows with Node 20, 22 and 24. Day-to-day use with real agents so far is on **Linux**; macOS and Windows pass the same tests but haven't been tried by hand yet, so reports from either are very welcome. The agents it drives change their CLI flags often; each one is a small preset you can override in config.
>
> **Not affiliated with** Conductor (conductor.build, a Mac app for parallel Claude Code agents) or Conductor OSS (Orkes, workflow orchestration). The only command is `sanchalak`.

Your best agent's quota runs out fast when it types every line, and its strength is judgement: planning, design and catching bugs. **Sanchalak** keeps the agent you work in (Claude Code, Codex CLI, Antigravity CLI or OpenCode) as the controller and quality gate, and hands the typing to Antigravity, Codex, OpenCode, free Kilo / OpenRouter / Groq / Gemini models, Kimi or local models. When one hits its limit, the next one takes over.

```bash
npm install -g sanchalak     # Node 20+; or try it first: npx sanchalak demo (add --free to use only free models)
```

**Measured, not claimed** ([benchmark](docs/BENCHMARK.md)): on five multi-file tasks, three runs each, Claude Code with Sanchalak spent **88% less** Claude quota than Claude alone ($0.09 vs $0.75), finished **13% faster** (131 s vs 150 s) and passed **15/15** hidden tests against 14/15. Codex did the winning work there; with other workers, your numbers will differ.

### 🎯 Why Sanchalak

| | Your agent does everything | With Sanchalak |
|---|---|---|
| **Who types the code** | Your best model, line by line | Antigravity, Codex, OpenCode, free APIs or a local model |
| **What your controller spends tokens on** | Everything | Planning, review and the hard parts |
| **When a quota runs out** | Work stops | The next provider takes over |
| **Checking the work** | You hope it's right | Your tests and lint run after every task; git is compared with the worker's report |
| **Who takes which task** | One model | Your rules: security work to your best agent, docs to a free model |

### ✨ At a glance

- **One controller, many workers.** Claude Code by default; Antigravity CLI, Codex CLI or OpenCode can be the controller too. Workers are picked per role (`build`, `fix`, `test`, `docs`, `review`, `ask`) from an ordered fallback chain.
- **Quota-aware fallback.** A rate-limited model first falls back to the provider's next model (`fallbackModels`); when none is left, the provider cools down (honouring `Retry-After`) and the next one starts on a clean tree. A worker that runs past its time limit (20 min, or 2× a task's `eta`) is stopped with everything it started. If every provider fails, the controller does the task itself.
- **Your Sanchalak assistant.** `sanchalak help <question>` answers questions about your setup with a free model; it may suggest one safe Sanchalak command and runs it only if you approve.
- **Free first, with a quota center.** Default chains lean on Kilo Gateway (no key needed), OpenCode's free models, OpenRouter `:free`, Gemini API and other free tiers, so your paid quota goes to planning and review. `sanchalak quota` tracks used limits, reset times and a forecast; `sanchalak free` lists free models and their limits. Both are in the UI too.
- **Every agent under its own rules.** Each CLI gets permission rules for that run: write roles edit only the project and can't push; read roles can't edit; your API keys stay out of their environment. Your own CLI settings are never touched.
- **The whole plan in one call.** `sanchalak batch --all` starts each task as soon as the tasks it depends on are merged, each in its own git worktree on a different provider, checks it, merges it and runs verify on the merged code. A slow task gets a second attempt on the fastest idle worker. You choose `save`, `balanced` or `speed` (`--priority`).
- **No proof, no "done".** Your tests and lint run after every write task, acceptance criteria like `` `add(2, 3)` returns `5` `` are run as checks, a fix must make its repro pass, and the worker's changed files are compared with what git shows and with the task's scope. Plans are checked before any task is handed out.
- **Usage and budgets.** Every run is logged with time, tokens and known cost; paid APIs stop at a daily budget ($2 by default; change it in `sanchalak ui` → Settings). `sanchalak runs` and the Runs page show who did what.
- **Replay, playground and workflows.** Compare workers on a new task with `sanchalak playground`, replay a finished run with `sanchalak replay`, or save reusable task sequences with `sanchalak workflow`.
- **Learned routing and review swarm.** Each task goes first to the provider with the best record on similar tasks (role, size, language), and among equals to the one with more quota left. Security-related changes get 2–5 reviewers from different model families, and a finding counts only when two of them agree.
- **Sandboxed verify.** When enabled, verify, repro and acceptance commands run in a sandbox; the sandbox is off by default and unavailable on Windows.
- **GitHub Actions.** Optional workflows review pull requests and propose fixes for failed CI runs after verification.
- **Hand-over and live catalog.** A worker that runs out of quota or time part-way hands its edits to the next one, with a note, instead of the next starting over (broken or very large edits still start fresh). The live catalog brings reviewed provider and free-tier updates once a day without an update; it never changes a provider's address or key name.
- **One skill library.** Write a skill once in Sanchalak; every controller (Claude Code, Antigravity, Codex, OpenCode) loads it, and each worker gets the skills that match its task. Switch skills off per project. `sanchalak skills` or the Skills page.
- **Stays out of your git.** `sanchalak init` puts Sanchalak's own files in `.gitignore`. Workers still see them in their worktrees, and edits to them are undone.
- **Works everywhere.** Install once, `sanchalak init` in any repo. CLI and MCP server. Settings page in the browser. Zero dependencies, no telemetry.

### 🧭 How it works

```mermaid
flowchart LR
  you([you]) --> C["Controller<br/>Claude Code, agy, Codex or OpenCode"]
  C -- "plan: small tasks" --> R{{"sanchalak<br/>role chains"}}
  R -- "build / fix" --> A["CLI agents<br/>agy, Codex, OpenCode"]
  R -- "test / docs" --> F["free APIs<br/>Kilo, OpenRouter, Zen"]
  R -- "review / ask" --> V["second opinion<br/>Codex, agy, Gemini API"]
  A --> G["verify gate<br/>your tests + lint"]
  F --> G
  V --> C
  G -- "diff + report" --> C
  R -. "429 or quota: cooldown, next provider" .-> R
```

1. **Plan.** `/sanchalak-plan` first settles open questions (asking you when the code can't answer them), then writes `docs/plan/<feature>.md`: design notes plus small tasks (1–3 files each), each with a role, acceptance criteria and a verify command.
2. **Delegate.** `/sanchalak-run` sends each task to the first ready provider in its role's chain; independent tasks run in parallel worktrees.
3. **Verify.** Sanchalak runs your verify command, checks the worker's claimed changes against git, and reports who did the work, changed files, PASS/FAIL and any mismatch.
4. **Review and commit.** The controller reads the diff, fixes small issues, retries with another provider, or does the task itself after two failures. A second model reviews the branch at the end.

### 🖥️ See it

<table>
<tr>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-overview-dark.png">
  <img alt="Overview: controller, providers ready and the fallback chain for each role" src="docs/assets/ui-overview-light.png">
</picture>
<sub><b>Overview</b>: who does what, and which providers are ready</sub>
</td>
<td align="center" width="50%">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-providers-dark.png">
  <img alt="Providers: each agent with its write and read permissions, model and a Test button" src="docs/assets/ui-providers-light.png">
</picture>
<sub><b>Providers</b>: models, keys and each agent's permissions</sub>
</td>
</tr>
<tr>
<td align="center" colspan="2">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/ui-runs-dark.png">
  <img alt="Runs: recent runs with worker, verify result and evidence warnings, plus usage by provider" src="docs/assets/ui-runs-light.png" width="70%">
</picture>
<br><sub><b>Runs</b>: who did what, verify results, evidence warnings and usage</sub>
</td>
</tr>
</table>

`sanchalak ui` opens this page on `127.0.0.1` (per-launch token, never exposed to the network).

### ⚡ Quick start

```bash
npm install -g sanchalak     # Node 20+ (or the latest from GitHub: npm install -g github:KevalParikh22/conductor-ai)
sanchalak setup                 # guided: finds your agents and keys, adds a free provider, tests
cd my-app && sanchalak init     # rules, commands, MCP entry
sanchalak add groq              # add any of 45 chat APIs: key, model, test, roles
```

Then set it up for the agent you work in (`sanchalak init --controller <name>` writes its rules, skills and MCP entry; [what each one gets](docs/CONTROLLERS.md)):

| Your controller | Set up | Then, in it |
|---|---|---|
| **Claude Code** | `sanchalak init` (or the plugin: `/plugin install sanchalak --marketplace KevalParikh22/conductor-ai`) | `/sanchalak-plan add password reset by email`, then `/sanchalak-run docs/plan/password-reset.md` |
| **Codex CLI** | `sanchalak init --controller codex-cli`, then once: `codex mcp add sanchalak -- sanchalak mcp`; optionally install the [Codex plugin](docs/GUIDE.md#6-controllers) for skills in every project | "Use the sanchalak-plan skill to plan password reset by email", then "use sanchalak-run on docs/plan/password-reset.md" |
| **Antigravity CLI** | `sanchalak init --controller antigravity` (or `agy plugin install "$(npm root -g)/sanchalak"`), then once: `agy mcp add sanchalak sanchalak mcp` | the same `sanchalak-plan` and `sanchalak-run` skills |
| **OpenCode** | `sanchalak init --controller opencode` (the MCP entry goes in `opencode.json`) | the same `sanchalak-plan` and `sanchalak-run` skills |
| **GitHub Copilot CLI** (community) | `sanchalak init --controller copilot-cli` | the `sanchalak-*` skills in `.agents/skills` |
| **Goose** (community) | `sanchalak init --controller goose`, then `goose configure` → Add Extension → Command-line Extension `sanchalak mcp` | ask Goose to use the project instructions in `AGENTS.md` |
| **Kiro** (community) | `sanchalak init --controller kiro` | ask Kiro to use the project instructions in `AGENTS.md` |
| **Another agent** | `sanchalak controller add <name> --like <one above>` | see [Controllers](docs/CONTROLLERS.md) |

<details>
<summary><b>Install the worker agents</b> (at least one)</summary>
<br>

```bash
curl -fsSL https://antigravity.google/cli/install.sh | bash && agy   # sign in with Google once
npm install -g @openai/codex && codex login
curl -fsSL https://opencode.ai/install | bash                          # free models
```

Free API providers need no install: `kilo-free` works without a key; add more with `sanchalak add <name>` (45 chat APIs: [setup guides](docs/providers/README.md)). Full guide: [docs/GUIDE.md](docs/GUIDE.md).

</details>

<details>
<summary><b>Use a different controller</b></summary>
<br>

```bash
sanchalak init --controller antigravity   # GEMINI.md + skills in .agents/skills; then once: agy mcp add sanchalak sanchalak mcp
sanchalak init --controller codex-cli     # AGENTS.md + skills in .agents/skills; then once: codex mcp add sanchalak -- sanchalak mcp
sanchalak init --controller opencode      # AGENTS.md + skills in .agents/skills + opencode.json MCP entry
```

</details>

### 💸 Built to save tokens

- **Smart selector.** Every task tries the cheapest provider that can do it: free API models for small tasks with known files, agents for bigger ones, paid APIs last. Providers that keep failing drop to the end.
- **Compact diffs.** `sanchalak diff` is what the controller reviews: whitespace-only changes, lockfiles and build output are left out, and long files are cut. It prints how much smaller than `git diff` it was, every time.
- **Short reports.** The controller reads only the worker's RESULT block; tool transcripts stay in the run folder.
- **See what it kept out.** Every run's summary, `sanchalak usage` and the Runs page show an estimate of the context kept out of each model (counted from characters, not measured Claude usage).

### 🔀 You decide who does what

- **Per task:** add `- **provider:** codex-cli` to a plan task.
- **By rule:** `"routes": [{ "files": "src/frontend/**", "provider": "grok-cli" }]`, matched on files, task text or role.
- **Ready-made rules:** `sanchalak route --add starter` adds a starter set (security and database work to your strongest agent, docs and small edits to free models). There are 12 rules in the library; see the [routing guide](docs/ROUTING.md).
- **Preview:** `sanchalak route "task" --files a.tsx`, or Roles → Routing in the UI, shows where a task would go before anything runs.
- **Local models:** `sanchalak local` finds Ollama, LM Studio, llama.cpp and others running on your machine and turns them on.

### 🛡️ Every agent runs under its own rules

Sanchalak passes each CLI its permission rules **for that run only**, through the CLI's own sandbox or permission system. No "skip all permissions" flags.

| Agent | Write roles (`build`, `fix`, `test`, `docs`) | Read roles (`review`, `ask`) |
|---|---|---|
| **Antigravity** (`agy`) | `--sandbox`: commands run without network, home folder read-only; build and test commands (`npx tsc`, `npx jest`, your verify command…) run without asking; `.git`, `.env` files and Sanchalak's secrets denied | writes to the project denied |
| **Codex** | OS sandbox `workspace-write`, no network, never asks | OS sandbox `read-only` |
| **OpenCode** | edits inside the project; outside folders denied (shell not OS-sandboxed) | edits, web and mutating shell commands denied |
| **Claude Code** | edits auto-approved; other commands that would ask are refused | edit tools disabled |
| **Copilot CLI** | `--allow-all-tools` with git/sudo denied (deny wins); file tools limited to the project; shell not OS-sandboxed | write tools and shell denied |
| **Aider** | edits in the repo only; no shell, no auto-commits, project `.env` not loaded | `--dry-run` |
| **Grok Build** | kernel sandbox (`strict`): project and temp only, no network for commands on Linux; git/sudo denied | `read-only` sandbox, read tools only |
| **Kiro** | commands in its OS sandbox, network blocked; `.git` writes refused | only read and search tools |
| **Goose** | no permission control: use in a throwaway worktree | tool-less chat mode |
| **Kimi**, custom CLIs | no permission control: use in a throwaway worktree | ⚠ not enforced, runs warn |

For every agent: no `git push`, `commit`, `reset`, `checkout`, `rebase`, `stash`, `clean` or `sudo`; only the API key that CLI needs is passed to it. Sanchalak adds its own guards on top: clean tree and non-protected branch for write roles, failed attempts stashed (never lost), and changes to `AGENTS.md`, plans and controller files reverted. Details and the exact flags: [Providers → Permissions](docs/PROVIDERS.md#permissions-what-each-agent-may-do).

**Is it safe?** Read [SECURITY.md](SECURITY.md): what Sanchalak guards (sandboxes, scrubbed keys, git hooks and config restored after every worker, checked model output), what it can't (tests run code the worker wrote; agents can read what you can read; free routes may log prompts), and a checklist for sensitive projects.

### 🔌 Providers

| | Built in |
|---|---|
| **Local agents** | Antigravity CLI · Codex CLI · OpenCode · Claude Code · any CLI you add. **Beta** (off until you turn them on): GitHub Copilot CLI · Grok Build · Kiro · Aider · Goose · Kimi CLI |
| **Free APIs** | Kilo Gateway and OVHcloud (no key) · OpenRouter `:free` · Gemini API · Groq · Cerebras · Cohere trial · NVIDIA NIM · Hugging Face credits · FreeModel · AgentRouter (runs through the Codex CLI) |
| **Gateways** | OpenRouter · Requesty · Vercel AI Gateway · Hugging Face · Cloudflare Workers AI · Poe · AI/ML API |
| **Model makers** | OpenAI · Claude API · Gemini · xAI · Mistral · DeepSeek · Kimi · Qwen · GLM · MiniMax |
| **Fast hosts** | Groq · Cerebras · SambaNova · Together · Fireworks · DeepInfra · Novita · Nebius · Baseten · and more |
| **Clouds** | Azure OpenAI · Amazon Bedrock · anything else through a LiteLLM proxy |
| **Local models** | Ollama · LM Studio · llama.cpp · vLLM · LocalAI · Jan |

Chat APIs can't run your tests, so Sanchalak applies the files they return (refusing paths outside the repo) and runs verify for them. `sanchalak models <provider>` lists current models; free lists change weekly.

Every one has a setup guide: **[docs/providers](docs/providers/README.md)**. See them all with `sanchalak providers`; add one with `sanchalak add <name>` or the **Add a provider** gallery in `sanchalak ui`. Any other OpenAI-compatible endpoint works too.

**Referral links:** the sign-up links for FreeModel and AgentRouter carry a referral code from Sanchalak's maintainer. Nothing else changes for you; each guide also gives the plain link.

<details>
<summary><b>Commands</b></summary>
<br>

| In your controller | What it does |
|---|---|
| `/sanchalak-status` | Providers ready, missing or cooling down, plus role chains |
| `/sanchalak-plan <feature>` | Writes a plan of delegable tasks |
| `/sanchalak-run <plan>` | Runs the whole plan in waves (parallel where possible), then review |
| `/sanchalak-build <plan> <task> [provider]` | Runs one task |
| `/sanchalak-test <what>` · `/sanchalak-docs <what>` | Tests and docs via free models |
| `/sanchalak-review [--plan f]` | Second-opinion review, triaged by the controller |
| `/sanchalak-ask <question>` | Codebase questions answered by a big-context model |
| `/sanchalak-handoff` | Updates `HANDOFF.md` so any tool can continue |

| CLI | |
|---|---|
| `sanchalak run <role> [task] [--plan f --task T1] [--provider p] [--chain a,b] [--note …] [--files a,b] [--json]` | Delegate with fallback |
| `sanchalak build\|fix\|test\|docs\|review\|ask …` | Shortcuts for `run <role>`; add `--worktree` to run on branch `sanchalak/<id>` |
| `sanchalak batch --plan f --tasks T2,T3 [--concurrency 4]` | Independent tasks in parallel, one worktree each |
| `sanchalak diff [branch]` | Compact diff to review: lockfiles and whitespace left out, new files included |
| `sanchalak route "task" [--files a,b]` · `sanchalak local [--enable]` | Where a task would go and why; find and turn on local models |
| `sanchalak retry <task> --note "…" [--provider p]` | The task's worker continues in its existing worktree with your note, instead of starting over |
| `sanchalak worktree [list]` · `sanchalak worktree rm <id>\|--all [--force]` | See and clean up worktrees |
| `sanchalak setup` · `sanchalak add <provider>` · `sanchalak providers` · `sanchalak keys` | Guided setup; add any of 45 chat APIs; list them; manage keys |
| `sanchalak init [--controller claude-code\|antigravity\|codex-cli\|opencode]` | Set up a project |
| `sanchalak ui` · `sanchalak status` · `sanchalak doctor [--live] [--details]` · `sanchalak verify` | Manage and check |
| `sanchalak runs [show <run>]` · `sanchalak usage [--days 7]` | Run history; runs, tokens and cost per provider |
| `sanchalak models [provider]` · `sanchalak cooldown [--clear]` · `sanchalak mcp` | Model lists, rate-limit state, MCP server |

Exit codes: `0` ok · `2` usage or unsafe repo state · `3` every provider failed (the controller takes over) · `4` code written but not verified (no verify command; `--allow-unverified` accepts it).

</details>

### 📚 Docs

| Page | What it covers |
|---|---|
| [**Guide**](docs/GUIDE.md) | **Start here:** install, global vs project setup, the daily workflow, controllers, skills, CLI and UI side by side, git, editors, cloud, troubleshooting |
| [Controllers](docs/CONTROLLERS.md) | Controller formats, setup and supported capabilities |
| [Surfaces](docs/SURFACES.md) | Features available in the CLI, MCP and UI |
| [Routing](docs/ROUTING.md) | Which worker takes which task: rule library and your own rules |
| [Provider guides](docs/providers/README.md) | One setup page for each of the 45 APIs and 10 agents |
| [Configuration](docs/CONFIGURATION.md) | Roles, providers, settings, config files |
| [Providers](docs/PROVIDERS.md) | Every provider, free tiers, permissions, adding your own |
| [Security](SECURITY.md) | What is protected, known limits, setup for sensitive code |
| [How it works](docs/ARCHITECTURE.md) | Design, safety model, parallel runs, inspirations |

### ⚖️ Honest limits

- Workers are weaker than your controller's model at judgement. That's why plans are detailed, tasks stay small, and every diff passes verify and the controller's review.
- Chat-only API models can't run your tests; prefer CLI agents for `build`, APIs for `docs`, `test` and `ask`.
- OpenCode's shell and agents without a sandbox (Kimi, custom CLIs) are only as contained as their own permission systems allow.
- The verify sandbox is off by default; Windows has no sandbox support.
- Copilot CLI, Goose and Kiro support is community-built from their documentation and has not yet been tested with the tools themselves.
- Cost is only known for API providers with a `price` set; CLI agents on subscriptions are counted in runs and minutes.

### 🤝 Contributing · security · license

- 💬 **Questions and ideas:** [Discussions](https://github.com/KevalParikh22/conductor-ai/discussions).
- 🐛 **Bugs:** [open an issue](https://github.com/KevalParikh22/conductor-ai/issues/new/choose).
- 🧩 **New agent or provider:** use the provider request template, or send a PR (most are one preset in `src/presets.js` or one entry in `src/catalog.js`). See [CONTRIBUTING.md](CONTRIBUTING.md).
- 🔒 **Security problems:** report them privately as described in [SECURITY.md](SECURITY.md).

The core is **MIT licensed**, and stays MIT. Paid team and hosted add-ons may come later under their own licence (FSL); they never take a free feature away. Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md#licensing-of-contributions).

<div align="center">
<br>
<sub>If Sanchalak saves you quota, a ⭐ helps the next person find it.</sub>
</div>
