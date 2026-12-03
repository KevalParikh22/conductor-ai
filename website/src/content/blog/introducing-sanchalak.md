---
title: Introducing Sanchalak
date: 2026-11-23
description: A coding agent can plan and review while Sanchalak delegates implementation and checks each change.
---

# Introducing Sanchalak

Sanchalak is an open-source tool for delegating coding work from the coding agent you already use. Your controller plans and reviews. Sanchalak sends implementation tasks to worker agents and models, then runs your checks and reports what changed. You keep the controller in charge of decisions while it spends less of its quota writing routine code.

That division is the reason to use it. A controller can turn a feature into tasks with design notes, acceptance criteria and a verify command. Independent tasks can run in separate Git worktrees. After each write task, Sanchalak runs the specified checks and compares the worker’s changed-file report with Git. For a plan, it can run tasks according to their dependencies, merge checked work and verify the result. A task is not done just because a worker says it is.

We measured this in a pilot and a larger task set. In the pilot, Claude Code alone spent $0.625 in equivalent cost; Claude Code with Sanchalak spent $0.272, a 56% reduction. Both conditions passed 6/6 hidden tests. The first delegated run took 623 s, but after routing and review changes the runs took 137–151 s; Claude alone took 107 s. On small tasks, the result was lower controller cost, not lower elapsed time.

In B2, five multi-file tasks were run three times per condition. Median wall-clock time was 150 s for Claude alone and 131 s with Sanchalak, while equivalent Claude cost was $0.753 and $0.091. The hidden-test results were 14/15 and 15/15. Codex won all 15 delegated tasks in those runs, so these results describe that worker setup. The pilot used one small Node library, and B2 used one bookshop library on one machine; these measurements are not a general performance claim. The benchmark report includes the setup, limits and raw-data locations.

You can try the tool with `npx sanchalak demo --free`, which uses only free models, or install it with `npm install -g sanchalak`. The demo says which workers it will use before running, and does not switch to paid workers if no free model is ready. Start with a small task, set a verify command you trust, and review the reported diff when it finishes.
