# Sanchalak guide

Everything you need to use Sanchalak, in the order you'll need it.

**Reference pages** for the details:
- [Configuration](CONFIGURATION.md): every setting and field.
- [Routing](ROUTING.md): who takes which task.
- [Providers](PROVIDERS.md) and the [provider guides](providers/README.md).
- [Security](../SECURITY.md).
- [How it works](ARCHITECTURE.md).

**Contents:**
1. [What Sanchalak is](#1-what-sanchalak-is)
2. [Global or project: what lives where](#2-global-or-project-what-lives-where)
3. [Install (once per machine)](#3-install-once-per-machine)
4. [Set up a project (once per project)](#4-set-up-a-project-once-per-project)
5. [Daily workflow](#5-daily-workflow)
6. [Controllers](#6-controllers)
7. [Skills: one library for every controller and worker](#7-skills-one-library-for-every-controller-and-worker)
8. [CLI and UI side by side](#8-cli-and-ui-side-by-side)
9. [Sanchalak's files and git](#9-sanchalaks-files-and-git)
10. [Limits, time limits and fallback](#10-limits-time-limits-and-fallback)
11. [tmux and editors](#11-tmux-and-editors)
12. [Cloud, CI and servers](#12-cloud-ci-and-servers)
13. [Update and uninstall](#13-update-and-uninstall)
14. [Troubleshooting](#14-troubleshooting)

---

## 1. What Sanchalak is

One **controller** (Claude Code by default; or Antigravity, Codex or OpenCode) plans and reviews. **Workers** (other agents, free or cheap API models, local models) do the typing. Sanchalak sits between them: it picks the worker, falls back when one hits a limit, sandboxes it, runs your tests and checks the worker's claims against git.

You use Sanchalak in three ways, and they all do the same things:

| Way | For |
|---|---|
| **Your controller**: `/sanchalak-plan`, `/sanchalak-run` (commands or skills) | Normal work: you talk to Claude (or Gemini, Codex…) and it uses Sanchalak |
| **The CLI**: `sanchalak …` | Setup, checks, and running tasks yourself |
| **The UI**: `sanchalak ui` | The same setup and history in the browser |

The controller reaches Sanchalak through its **MCP server** (`sanchalak mcp`). Its tools:
- `sanchalak_run`, `sanchalak_batch`, `sanchalak_retry`: run tasks.
- `sanchalak_diff`, `sanchalak_runs`: review what ran.
- `sanchalak_plan_check`, `sanchalak_route`, `sanchalak_skills`, `sanchalak_status`: check a plan and see how work will be handled.
- `sanchalak_verify`: run your checks.
- `sanchalak_stats`, `sanchalak_doctor`, `sanchalak_rules`, `sanchalak_lessons`: quality numbers, health, project rules and lessons.

Each tool also takes an optional `project` path. Every action and where it lives (CLI, MCP, UI): [SURFACES.md](SURFACES.md).

Run reports are also **MCP resources**: `sanchalak://runs/latest` and `sanchalak://runs/<id>` (listed newest first) hold a run's summary, the checklist that decides "done", and the worker's report, so a controller can open one like a file instead of calling a tool.

---

## 2. Global or project: what lives where

Sanchalak reads **built-in defaults → your global settings → the project's settings**. The project wins.

| Where | Path | Holds |
|---|---|---|
| **Global** (all projects) | `~/.config/sanchalak/` | `config.json`: providers, roles, settings. `secrets.env`: API keys, mode 600. `skills/`: your skill library. Also run usage, cooldowns, task worktrees |
| **Project** | `<project>/.sanchalak/` | `config.json`: controller, project overrides (roles, routing rules, verify, skills switched off). `skills/`: project-only skills. `runs/`: history |
| **Project rules** | `AGENTS.md` (+ `CLAUDE.md` / `GEMINI.md`) | Stack, conventions and the **Verify** command. Every worker reads it |

**What to put where:**
- **Set once globally:**
  - providers and their models;
  - API keys (always global, never in a project);
  - your skill library;
  - time limits and budgets.
- **Set per project:**
  - the controller;
  - the Verify command;
  - routing rules (`sanchalak route --add starter` saves to the project);
  - role tweaks for that codebase;
  - which skills are off.

**In the UI**, the **Save to** selector at the top picks where a change goes: Global (all projects) or This project.

---

## 3. Install (once per machine)

**Needs:**
- Node.js 20+ and git.
- Linux or macOS (on Windows, use WSL).
- A controller (Claude Code, Antigravity CLI, Codex CLI or OpenCode).
- At least one worker. `kilo-free` works with no install and no key.

```bash
curl -fsSL https://raw.githubusercontent.com/KevalParikh22/conductor-ai/main/scripts/install.sh | bash
```
That one line checks Node, installs Sanchalak and runs `sanchalak setup`. You can also install with `npm install -g github:KevalParikh22/conductor-ai`, then run:
```bash
sanchalak setup
```
Setup does the following:
- Finds the agents and API keys you already have and turns them on.
- **Never turns on your controller as a worker** (that would spend the quota Sanchalak saves).
- Skips local models that are too small to code (under 7B).
- Offers a free provider.

`sanchalak setup --yes` does the same without questions.

**Workers (install the ones you'll use):**

| Worker | Install | Sign in |
|---|---|---|
| Antigravity CLI (`agy`) | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | run `agy` once (Google) |
| Codex CLI | `npm install -g @openai/codex` | `codex login` |
| OpenCode (free models) | `curl -fsSL https://opencode.ai/install \| bash` | `opencode auth login` if your model needs it |
| Copilot, Kiro, Grok, Aider, Goose, Kimi | listed by `sanchalak doctor` and in the UI's Setup page | |
| Local models | Ollama / LM Studio running, then `sanchalak local --enable` | |

**API providers (optional):** `sanchalak providers --free` lists 45. `sanchalak add groq` then asks for the key (hidden input), lets you pick a model, tests it and adds it to the roles. To manage keys: `sanchalak keys`, or the UI's **API keys** page.

**Plugin (recommended for Claude Code and Antigravity):** it brings the `sanchalak-*` skills, Sanchalak's MCP tools and a startup check, in one install per machine. You still need the CLI installed, since the plugin calls it.

| Tool | Install |
|---|---|
| Claude Code | `/plugin marketplace add KevalParikh22/conductor-ai`, then `/plugin install sanchalak@sanchalak`. On Claude Code 2.1.275 or later, one step: `/plugin install sanchalak --marketplace KevalParikh22/conductor-ai` |
| Antigravity | `agy plugin install "$(npm root -g)/sanchalak"` (or the path of a clone) |

Notes:
- In Claude Code, plugin skills are namespaced: `/sanchalak:sanchalak-plan`. The project's own `/sanchalak-plan` from `sanchalak init` works too.
- With the plugin, Antigravity needs no `agy mcp add` step.
- The startup check tells you when the CLI is missing or the project isn't set up.

**Check:** `sanchalak doctor --live` sends one tiny prompt to each enabled provider.

**Free providers and quota:** `sanchalak free` lists every free provider with its limits, sign-up bonus, whether it may use your prompts for training, and the command to add it. `sanchalak quota` shows how much of each enabled provider's free limits you have used, when each resets and, at your recent pace, when it runs out. A provider's own "remaining" count (from its rate-limit headers) wins over Sanchalak's count. When a route is out, routing skips it before it fails (never the last one in the chain). Set `"limits"` on a provider in the config to use your account's real limits instead of the defaults.

**Updates:** when a newer version is on npm, Sanchalak prints one line after a command (it asks npm at most once a day, never in CI or when output isn't a terminal). `sanchalak update` checks and installs it. Turn the notice off with `SANCHALAK_NO_UPDATE_CHECK=1` or `NO_UPDATE_NOTIFIER=1`.
- ✓ ready.
- ○ optional (add a key to use it).
- ✗ needs a fix, and the line says how.

---

## 4. Set up a project (once per project)

The sequence:

| # | Command | What it does |
|---|---|---|
| 1 | `git init` + one commit (if new) | Write roles need git. Workers never write on `main`/`master`, so work on a branch |
| 2 | `sanchalak init` (or `--controller antigravity`, `codex-cli`, `opencode`) | Writes the rules file, the controller's commands or skills, the MCP entry, the plan template, and **adds Sanchalak's files to `.gitignore`** (section 9). Detects your Verify command. Syncs your skills |
| 3 | Check `AGENTS.md` | The **Verify** line was detected (e.g. `npm run test`, `vendor/bin/phpunit`); correct it if needed. Fill in section 1: stack, folders, conventions |
| 4 | `sanchalak route --add starter` | Routing starter set: security and database work to your strongest agent; docs and small edits to free models |
| 5 | Register MCP if your controller needs it | Antigravity: `agy mcp add sanchalak sanchalak mcp`. Codex: `codex mcp add sanchalak -- sanchalak mcp`. Once per machine; init tells you when it's missing |
| 6 | `sanchalak doctor --live` | Everything ready? |
| 7 | `git add .gitignore && git commit -m "sanchalak: ignore local files"` | Sanchalak's own files stay out of git; only `.gitignore` changes |

Running `sanchalak init` again is safe: it refreshes Sanchalak's files and never overwrites yours.

---

## 5. Daily workflow

In your controller, inside the project:

| Step | In your controller | What to do |
|---|---|---|
| 1. Plan | `/sanchalak-plan add password reset` | Answer the plan's **open questions**. Keep tasks small (1–3 files) with files, acceptance and a verify line. Add `- **eta:** 1h` to big tasks |
| 2. Run | `/sanchalak-run docs/plan/password-reset.md` | Independent tasks run **in parallel**, each in its own worktree on branch `sanchalak/<id>`, spread across workers |
| 3. Review | `sanchalak diff sanchalak/T3` | The compact diff: lockfiles and whitespace left out. Check verify passed |
| 4a. Good | `git merge --no-ff sanchalak/T3`, then `sanchalak worktree rm T3` | |
| 4b. Close but wrong | `sanchalak retry T3 --note "what to fix"` | **The same worker fixes its own work** in place, on the same branch |
| 4c. Wrong | `sanchalak worktree rm T3 --force`, then rerun with `--provider <other>` | |
| 5. End of day | `/sanchalak-handoff` | Updates `HANDOFF.md` so any controller can continue tomorrow |

**From the terminal instead:**
- `sanchalak build --plan docs/plan/x.md --task T1 --worktree`
- `sanchalak batch --plan docs/plan/x.md --tasks T1,T2,T3`
- `sanchalak review`

### Compare and repeat work

Use `sanchalak replay <run> --provider a,b` to rerun a finished plan task on other providers from the same starting commit and compare outcomes. Use `sanchalak playground "task" --provider a,b` to try a new task on 2–6 providers and compare their results. The UI's **Playground** page supports new comparisons; replay is CLI-only. For saved sequences of worker steps, see the Workflows paragraph below.

**What makes the biggest difference, in order:**
1. A correct Verify command.
2. Small tasks with files listed.
3. Accurate project facts in AGENTS.md.
4. Retrying with a note instead of rewriting the work yourself.
5. Routing rules.

**Free web chats, by hand.** DeepSeek, Kimi, Qwen, Gemini or ChatGPT in the browser (deep-research modes too) can do a task, with you carrying it there and back. Sanchalak never opens the chat, never holds cookies and never logs into an account.
1. `sanchalak build --plan docs/plan/x.md --task T3 --provider manual` writes the whole prompt (task, design notes, files, the reply format) to the run folder, copies it to the clipboard when it can, and waits (exit 5).
2. Paste it into the chat, and save the chat's whole answer to a file.
3. `sanchalak import <run> answer.md` (or `-` to paste on stdin) runs the answer through every check, like any worker's: file blocks applied (protected files refused), verify, acceptance checks, scope. The run page in `sanchalak ui` does the same with Copy prompt and a paste box.
- A deep-research report: `sanchalak import --research report.md` saves it in `docs/research/`, for `ask --files` and your controller.
- A chat with a smaller limit: add your own provider (e.g. `"deepseek-web": { "type": "manual", "enabled": true, "maxPromptChars": 60000 }`). A prompt over the limit isn't written, and the run stops there instead of spending another worker's quota.

---

**Workflows: the same steps every time.** A workflow is a saved sequence of worker steps that run one after another in one worktree, each continuing from the last, and stopping at the first step whose checks fail:
```bash
sanchalak workflow run build-test "add a slugify helper" --files src/slug.js
```
Built in: `build-test` (build, then tests with an independent review), `fix-test` (fix, then a regression test) and `build-test-docs`. Make your own with `sanchalak workflow new my-flow --steps build,test,docs --review` (saved in `.sanchalak/workflows/`, or your global settings with `--global`), or write the JSON: each step has a `role` (`build`, `fix`, `test`, `docs`), a `task` that can use `{{task}}`, `{{files}}` and `{{previous}}` (the previous step's notes), and optionally `provider`, `files` and `review: true`. The run ends with the branch to review and merge.

## 6. Controllers

| Controller | Commands | Sanchalak's MCP tools | One-time step |
|---|---|---|---|
| **Claude Code** | `/sanchalak-*` in `.claude/commands` (or the plugin's skills) | from `.mcp.json` or the plugin | Approve the "Sanchalak" server when Claude asks, or install the plugin |
| **Antigravity** (Gemini) | `sanchalak-*` skills in `.agents/skills` (or the plugin's skills) | only from agy's own config or a plugin | Install the plugin (section 3), or `agy mcp add sanchalak sanchalak mcp` |
| **Codex** | `sanchalak-*` skills in `.agents/skills` | only from `~/.codex/config.toml` | `codex mcp add sanchalak -- sanchalak mcp` |
| **OpenCode** | `sanchalak-*` skills in `.agents/skills` | from `opencode.json` | none |
| **GitHub Copilot CLI** (community) | `sanchalak-*` skills in `.agents/skills` | from `.mcp.json` | none |
| **Goose** (community) | none (it reads `AGENTS.md`) | only from Goose's own config | `goose configure`, Add Extension, Command-line Extension `sanchalak mcp` |
| **Kiro** (community) | none (project rules become `.kiro/steering/` files) | from `.kiro/settings/mcp.json` | none |

**Community controllers** (Copilot CLI, Goose, Kiro) are built from each tool's documentation and not yet tested against the tool itself: `sanchalak controller list` marks them. They all read `AGENTS.md`, so Sanchalak's instructions and project rules reach them; reviewer subagents and push guards come once their formats are confirmed.

**Codex plugin:** `codex plugin marketplace add KevalParikh22/conductor-ai`, then install **sanchalak** from Codex's plugin directory to get the `sanchalak-*` skills in every project.

**To switch a project's controller:**
- CLI: `sanchalak init --controller <name>`.
- UI: **Settings → Controller → "Switch this project to …"**.

Workers read `AGENTS.md` whatever the controller.

---

## 7. Skills: one library for every controller and worker

A skill is a folder with a `SKILL.md`: a name, a description, and instructions. It's the format Claude Code, Antigravity, Codex and OpenCode all read. You keep **one library in Sanchalak**, and Sanchalak delivers it everywhere:
- **Controllers:** the active skills are copied into `.claude/skills/` and `.agents/skills/`, so each tool loads them natively, on demand.
- **Workers:** each task gets only the skills that match it. Agents get the skill's name, description and path, and open what they need. API models get the text, up to about 6,000 characters.

**Where skills live:**
- `~/.config/sanchalak/skills/<name>/`: **every project** (the universal set).
- `.sanchalak/skills/<name>/`: **this project only**. Wins over a global skill with the same name.

**Thinning out per project:** every global skill is on by default. Switch off the ones a project doesn't need; the choice is saved in that project's `.sanchalak/config.json` → `skills.off`.

**When a skill reaches workers:** optional `metadata` in the frontmatter, matched like routing rules. A skill without metadata goes to every task.
```markdown
---
name: php-conventions
description: How PHP modules, plugins and DI are written in this codebase
metadata:
  files: "*.php, app/code/**"
  roles: build, fix, test
---

# PHP conventions
…
```

| Task | CLI | UI (Skills page) |
|---|---|---|
| See the library and what's on here | `sanchalak skills` | the **Library** list, with a switch per skill |
| Create | `sanchalak skills new php-conventions --description "…" --files "*.php" [--project]` | **New skill**, then write the instructions in the editor that opens |
| Install from GitHub | `sanchalak skills add https://github.com/<owner>/<repo> [--all] [--project]` | **From GitHub**: paste the link, **Find skills**, tick the ones you want, **Install** |
| Add a skill folder on your machine | `sanchalak skills add ./path/to/skill [--project]` | copy the folder into a library folder (shown at the bottom of the page), reload, then **Sync to agents** |
| Switch off/on for this project | `sanchalak skills off <name>` / `on <name>` | the switch |
| Edit | edit its `SKILL.md`, then `sanchalak skills sync` | **Edit** → **Save** (syncs). Built-in skills open read-only under **View** |
| Remove from the library | `sanchalak skills rm <name>` | **Edit** → **Delete…** → **Delete** |
| Copy into the controller folders now | `sanchalak skills sync` | **Sync to agents** |

**Skills from GitHub:** paste a repository link (it lists every skill in it) or a link to one folder in it (`…/tree/<branch>/<folder>`, which picks that skill). Sanchalak downloads a shallow copy to a temporary folder, copies the skills you pick into your library (with their own files, without the repository's git history) and deletes the download. From the terminal, a link to one skill installs it; a repository with several lists them, and `--all` installs every one. For example, Anthropic's collection: [anthropics/skills](https://github.com/anthropics/skills). To update a skill, install it again: your copy is replaced. Only public `https://github.com` repositories work. Read a skill's `SKILL.md` and any scripts in its folder before installing it (it tells your agents what to do, and its scripts can run on your machine), and check its licence.

**Notes:**
- Changes from the CLI or the UI sync straight away, and `sanchalak init` syncs too.
- Sanchalak only replaces or removes skill folders it created. A skill you put in `.claude/skills/` yourself is left alone.
- Each run's summary has a `skills:` line naming the skills the worker got.

---

## 8. CLI and UI side by side

| Task | CLI | UI |
|---|---|---|
| Overview: controller, ready providers, role chains | `sanchalak status` | **Overview** |
| Check providers | `sanchalak doctor [--live]` | **Providers** → Test |
| Add a provider | `sanchalak add <name>` | **Providers → Add provider** |
| API keys | `sanchalak keys [set NAME]` | **API keys** |
| Local models | `sanchalak local [--enable]` | **Providers** → Local models panel |
| Role chains (fallback order) | edit `roles` in config | **Roles** |
| Routing rules | `sanchalak route --templates / --add / --rules / --rm` | **Roles → Routing** |
| Preview where a task goes | `sanchalak route "task" --files a.ts` | **Roles → Routing → Preview** |
| Skills | `sanchalak skills …` | **Skills** |
| Quota | `sanchalak quota` | **Quota** |
| Free models | `sanchalak free` | **Free models** |
| Compare new tasks across workers | `sanchalak playground "task" --provider a,b` | **Playground** |
| Controller | `sanchalak init --controller <name>` | **Settings → Controller** |
| Settings (limits, budget, verify) | config file | **Settings** |
| Run history and usage | `sanchalak runs`, `sanchalak usage` | **Runs** |
| Machine checks and install help | `sanchalak setup` | **Setup** |

---

## 9. Sanchalak's files and git

`sanchalak init` keeps Sanchalak's files **out of git** by adding a marked block to `.gitignore`, creating the file if needed:
```
# >>> sanchalak: local files, not committed (sanchalak init --share keeps them in git)
.sanchalak/
docs/plan/
.claude/commands/sanchalak-*
.agents/skills/sanchalak-*/
AGENTS.md
…
# <<< sanchalak
```
**What goes in the block:**
- Sanchalak's folders (`.sanchalak/`, plans, its own commands and skills).
- The files **it created** (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `HANDOFF.md`, `docs/architecture.md`, MCP configs). A file you already had before `init` is never added.
- If something was already committed, `init` prints the `git rm --cached` line to stop tracking it.
- Synced copies of your skills are hidden through `.git/info/exclude`, which is local to your clone and never committed. So adding or switching a skill doesn't change `.gitignore`.

**Workers still see these files.** Sanchalak copies them into each task's worktree. Because git can't see changes to ignored files, Sanchalak keeps its own copy during a run and **puts back** any it finds a worker changed, with a warning.

**To share Sanchalak's files with your team** (commit `AGENTS.md`, plans and skills): `sanchalak init --share` removes the block.

---

## 10. Limits, time limits and fallback

- **Rate limits.** A rate-limited model first falls back to the provider's next model (`fallbackModels`). Then the provider cools down and the next provider in the chain runs. Free API providers find fallback models themselves.
- **Time limits.**
  - A worker is stopped at 20 minutes, or 2× a task's `eta:`, or the `--timeout` you give. Everything it started is stopped too, and the next provider runs.
  - Free API routes give up after 90 seconds, since they sometimes hang.
- **If every worker fails:** exit code 3. The controller does the task itself.
- **Hand-over after a partial stop.** If a worker stops part-way because of quota, rate limit, timeout or silence, Sanchalak can pass its valid, reasonably sized edits and a short continuation note to the next worker. The next worker continues in the same working copy. This is controlled by `settings.handover` and can be turned off; see [Configuration](CONFIGURATION.md#time-limits-and-model-fallback).
- **Quota warning and notifications.** A run summary can warn when its winning provider is close to a known limit; `sanchalak quota` shows usage, reset times and forecasts. Desktop and webhook notifications can report batch completion and providers forecast to run out before midnight; see [Notifications](CONFIGURATION.md).
- **Measure it: `sanchalak eval`.** A suite of fixed tasks (bug fixes, features, test-writing) with hidden tests the worker never sees. `sanchalak eval run` runs them with your routing (or `--provider` / `--chain`), scores each against the hidden tests, and compares Sanchalak's verdict with reality: the key number is **"done" but wrong**. `--compare last` shows the change since the previous run. `--repeat N` runs each task N independent times and adds 95% intervals, pass@k and a "likely real" / "within noise" verdict to the compare (`--samples N` is best-of-N inside one run, not a repeat); test-writing tasks also get a mutation score. See [evals/README.md](../evals/README.md). `sanchalak eval check` proves every task is fair without any LLM. `sanchalak stats --failures` lists why work failed, biggest cause first.
- **Guards (opt-in):** `sanchalak guard on` makes your controller's `git push` fail while the last `sanchalak verify` failed (Claude Code and Antigravity); committing stays allowed, since a commit is local and easy to fix. Fix and `sanchalak verify` again, or `sanchalak guard allow` once. Claude Code also reminds you on Stop of task branches waiting for review.
- **Workers start with the facts:** before a write task, Sanchalak gives the worker its files, where that code is used elsewhere (so callers keep working), the verify command and the matching `docs/architecture.md` sections. A provider can also get its own note via `promptExtra` in its settings.
- **Project rules, one source for every controller:** `sanchalak rules new api-errors --paths "src/api/**"` creates `.sanchalak/rules/api-errors.md`; `sanchalak rules sync` (and `init`) writes it in each controller's own format, and workers get the rules for their files. `init` also adds a `sanchalak-reviewer` subagent you can ask to review a worker's diff in a fresh context. `sanchalak doctor` checks these files.
- **Lessons:** what failed before in this project (and every `--note` you write) goes into later workers' prompts for the same area, and a provider that keeps failing a kind of work moves to the back. `sanchalak lessons` lists them; `promote` turns one into a rule in AGENTS.md. When that provider later passes the same kind of work here, its earlier failures are marked resolved and stop moving it back (the guidance stays). A lesson seen 3 times is offered as a rule in the run summary (`promote?:`); promoting stays your call.
- **Risky work gets a second opinion:** big changes, security-related files, or `review: yes` in the plan are reviewed by a model from a different family than the worker's. Security-related changes and `review: swarm` in the plan use a review swarm (2–5 reviewers from distinct model families, 3 by default) in parallel. A finding counts as agreed when two reviewers identify the same file within three lines; agreed high or critical findings, or changes requested by at least half of successful reviewers, make the swarm verdict `CHANGES_REQUESTED`. Findings outside changed lines are dropped. Reviews advise the controller and never override passing checks.
- **An adversary, when you want one (`--pair`):** after a build or fix passes its checks, a worker from another model family writes tests that try to break it (edge cases, wrong inputs, the acceptance criteria taken literally). It may only add test files; anything else it changes is put back. A new test that fails to load is dropped; real failures go back to the implementer for one fix round, and if they still fail the task is partial. Turn it on with `--pair` on `run` (with `--worktree`) or `batch`, `**pair:** yes` on a plan task, or `settings.pair: ["build", "fix"]`. It at least doubles the worker calls.
- **Learned routing:** recent verified outcomes and quota headroom can reorder providers within the selector's existing groups, after your routing rules and plan pins. It never adds providers. Set `settings.learnedRouting: false` to turn it off.
- **Wrong tests are recognised:** if verify fails but every acceptance check passes and the code alone passes the original tests, Sanchalak says the worker's own test is the problem, and the hand-off asks for the test to be fixed, not the code.
- **Best of several attempts (`--samples N`):** the task runs on N providers in parallel, each through every check; Sanchalak keeps the best by results (done, then checks met, then smallest diff) and removes the rest. Off by default.
- **Fixes start from the bug:** a fix task's `repro:` command must fail before the worker and pass after. Without one, the worker's new test must fail on the original code (Sanchalak checks it in a temporary checkout), or the fix is partial.
- **Acceptance criteria are run:** a line like `` `add(2, 3)` returns `5` `` or `` `parse('x')` throws SyntaxError `` is turned into a check Sanchalak runs itself after the worker (JavaScript for now). A failure makes the task partial, whatever the worker claimed.
- **Failed work is handed on, with the error:** if verify fails, Sanchalak writes a short brief (failing tests, error, file:line) and gives the work once to the next provider in the chain, which fixes it in place. The brief is also in the summary (`why:`) for your `--note`.
- **Edits are guarded:** a worker's changed files are syntax-checked, any function or class the task names in `code` must exist afterwards, and in JavaScript/TypeScript the ones the acceptance checks call must be exported by that name; otherwise the attempt is rejected and the next provider runs. Chat models (no tools) get a project map and, if they answer without files, one repair turn.
- **Plans are checked before work starts:** `sanchalak plan check <plan>` (also run automatically, and the MCP tool `sanchalak_plan_check`). A write task needs `files:`, acceptance criteria a check can confirm, a verify command and at most 4 files besides tests; otherwise Sanchalak refuses it and says what is missing. `--allow-weak-plan` overrides.
- **Acceptance is answered, not assumed:** the task's criteria are repeated at the end of the worker's prompt, and the worker must answer each one with evidence in an `## Acceptance` section. A DONE that leaves any unanswered or unmet is **partial**.
- **Checks before and after a task:**
  - **The starting commit is checked first.** Sanchalak runs verify on the commit the worker starts from (once per commit). If it already fails, the worker is told, and the result says which failure lines are new.
  - **Scope:** when a task lists `files:`, changing other files (beyond their tests, lockfiles and snapshots) makes the outcome **out of scope**, with the files listed. `--allow-scope` accepts it.
- **No proof, no "done":** code a worker wrote counts as done only when the verify command ran and passed. Without a verify command the outcome is **unverified** and the exit code is 4. Set one with `sanchalak init --verify "<cmd>"` (or the Verify line in AGENTS.md). `--no-verify` and `--allow-unverified` accept unverified work on purpose.
- **If the controller runs out:** run `/sanchalak-handoff` while you still can. Then open another agent and say: *"Read HANDOFF.md and act as the controller described in .sanchalak/ORCHESTRATOR.md."*

Details: [Configuration](CONFIGURATION.md#time-limits-and-model-fallback).

---

## 11. tmux and editors

**tmux** (long and parallel runs: the controller on the left, live runs and a shell on the right):
```bash
tmux new-session -d -s sanchalak -c "$PWD" 'claude' \; split-window -h -c "$PWD" 'while :; do clear; sanchalak runs --limit 15; sleep 5; done' \; split-window -v -c "$PWD" \; select-pane -t 0 \; attach
```
**Notes:**
- Replace `claude` with your controller.
- Detach with `Ctrl-b d` and come back with `tmux attach -t sanchalak`; workers keep going.
- Run the UI in a pane with `sanchalak ui --no-open`. On a server, tunnel it first: `ssh -L 4545:127.0.0.1:4545 host`.

**VS Code:**
- **Claude Code extension:** it reads the same `.mcp.json` and `/sanchalak-*` commands as the terminal.
- **Copilot agent mode** (and other MCP extensions): `sanchalak init --vscode` writes `.vscode/mcp.json`. It does this automatically when the project already has a `.vscode/` folder. Then ask the agent, e.g. *"use sanchalak_run with role test to add tests for src/auth"*.
- **Cursor:** reads `.cursor/mcp.json` in the `.mcp.json` shape.
- **Review as you go:** keep Source Control open. Workers never commit on your branch, and parallel tasks appear as `sanchalak/<id>` branches.
- **"command not found" from an editor:** editors started from the dock often lack your shell's PATH. Use the full path from `which sanchalak` as `command` in the MCP entry.

---

## 12. Cloud, CI and servers

| Environment | CLI agents (logins) | API keys | Local models |
|---|---|---|---|
| Laptop / desktop | ✓ | ✓ | ✓ |
| Server / devbox | ✓ if installed and signed in there | ✓ | ✓ with the hardware |
| Claude Code on the web | only CLIs that take API keys | ✓ | ✗ |
| GitHub Actions | only CLIs that take API keys | ✓ | ✗ |

On your machine, use signed-in agents for `build` and APIs for docs, tests and questions. In the cloud, agents that aren't installed are skipped, so chains fall through to API providers by themselves.

**Claude Code on the web:**
1. Add `npm install -g github:KevalParikh22/conductor-ai` to the environment's setup script.
2. Provide keys as environment variables (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`…). `kilo-free` needs none.
3. Allow those hosts in the network settings.
4. Commit what the cloud session needs: run `sanchalak init --share`, or commit the specific files. With the default `.gitignore` block, a fresh clone doesn't have Sanchalak's files.

**GitHub Actions:** see [`examples/github-action.yml`](../examples/github-action.yml). A standalone docs refresh on free models:
```yaml
- run: |
    git switch -c docs/auto-${{ github.run_id }}
    sanchalak run docs "Update the README usage section" --files src/cli.js,README.md --chain kilo-free,openrouter-free
```

**Review every pull request:** copy [`docs/ci/sanchalak-review.yml`](ci/sanchalak-review.yml) into `.github/workflows/`. It reviews the PR diff, runs the repository's verify command, and creates or updates one comment with the verdict and findings. On a fork PR, GitHub withholds secrets and gives the job a read-only token, so only keyless providers run and the result goes to the job summary. Free keyless routes may log prompts; send private code only to providers whose terms you accept.

**Fix a failing CI run:** copy [`docs/ci/sanchalak-fix.yml`](ci/sanchalak-fix.yml) into `.github/workflows/` and change its `workflows: [CI]` value to the `name:` of your CI workflow. After a failed run, Sanchalak reads the failed job logs, tries a targeted fix, runs your repository's verify command, and opens a pull request against the failed branch only when verification passes. It pushes only a new `sanchalak/ci-fix-*` branch to open that PR; it never pushes to your branches, and it refuses runs from forks. The workflow needs `contents: write` to create the fix branch (and `pull-requests: write` to open the PR). Set `OPENROUTER_API_KEY` in the `env:` block if your selected provider needs it; keyless providers can run without it.

**Mixed chains** work anywhere: `"test": ["ollama", "opencode", "kilo-free"]` uses Ollama on your laptop and falls through to Kilo in CI.

---

## 13. Update and uninstall

**Live catalog:** once a day, after a command, Sanchalak fetches the reviewed provider list from this repository on GitHub, so new providers and corrected free-tier limits arrive without an update. For a provider you already have it changes only the free-tier details (limits, data use, bonus, checked date), never its address or key name; a new provider can't use another provider's key name. `sanchalak catalog status` shows what it added or changed, `sanchalak catalog refresh` fetches now, and `SANCHALAK_NO_LIVE_CATALOG=1` turns it off.

**Update:** install again, then refresh each project.
```bash
npm install -g github:KevalParikh22/conductor-ai
```
```bash
sanchalak init
```

**Remove from a project:**
1. Delete Sanchalak's files:
   ```bash
   rm -rf .sanchalak .claude/commands/sanchalak-*.md .agents/skills/sanchalak-*
   ```
2. Remove the `<!-- sanchalak:… -->` blocks from `CLAUDE.md`, `GEMINI.md` and `AGENTS.md`.
3. Remove the `sanchalak` MCP entry and the Sanchalak block in `.gitignore`.

**Remove from the machine:**
```bash
npm uninstall -g sanchalak
```
Your settings, keys and skill library are kept in `~/.config/sanchalak`; delete that folder too if you want them gone.

**Moving from conductor-ai:** install as above, then run any `sanchalak` command once. Nothing else is needed:
- Your settings, keys, usage and worktrees move from `~/.config/conductor-ai` to `~/.config/sanchalak` on that first run (only when the new folder doesn't exist yet, and never when you set `SANCHALAK_HOME`).
- In each project, `.conductor-ai/` becomes `.sanchalak/` and the lessons in `.git/conductor-ai` move to `.git/sanchalak` the next time Sanchalak runs there. Run `sanchalak init` to swap the `/conduct-*` commands for `/sanchalak-*`, the `conductor-ai` MCP entry and `.gitignore` block for the new ones. An MCP entry you edited yourself is kept; the old `/conduct-*` files are removed, so copy out any edits first.
- Still works: the `conductor-ai` command (it prints a notice once a day), `CONDUCTOR_AI_*` environment variables, `conductor_ai_*` MCP tool names, and task branches named `conductor-ai/<id>`.

---

## 14. Troubleshooting

**Ask first:** `sanchalak help why did my last run fail` (or any question) answers for your own setup with a free model. Your keys are never sent; it may suggest one safe `sanchalak` command and runs it only if you say yes.

| Problem | Fix |
|---|---|
| `working tree is dirty` | Commit or stash first; that's what makes stash-on-failure safe. After `init`, commit `.gitignore` |
| `on protected branch "main"` | `git switch -c feat/<name>`. Workers never write on main |
| Controller doesn't see Sanchalak's tools | Section 6: approve it (Claude), or register it once (Antigravity, Codex) |
| `/sanchalak-*` or `sanchalak-*` skills missing | Open the controller in the project folder, or run `sanchalak init` again |
| Antigravity attempt `denied: command`, or the warning "refused N action(s)" | agy needed a shell command that has no allow rule; headless runs can't ask. Add it to `allowCommands` in Settings (the verify command and common build/test commands are allowed already) |
| `sanchalak: command not found` inside the controller | Install globally so its shell finds it (`which sanchalak`) |
| A worker always fails | Its log is `.sanchalak/runs/<run>/<provider>.log`: usually a login, or changed CLI flags |
| A free route hangs | It gives up after 90 seconds and tries another model, then the next provider (section 10) |
| A skill isn't loaded | `sanchalak skills` shows whether it's on; `sanchalak skills sync` copies it again |
| UI says wrong token | Open the full URL printed by `sanchalak ui` (the token is after `#t=`) |
