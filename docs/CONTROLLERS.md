# Controllers

Generated from `CONTROLLERS` in `src/presets.js` by `node scripts/gen-controller-docs.mjs`; a test keeps it in step.

The controller is the tool you talk to (it plans and reviews); Sanchalak writes its files in the format each one reads.

| Controller | Instructions | Commands | Skills | Rules | Reviewer subagent | MCP | Push guard |
|---|---|---|---|---|---|---|---|
| **Claude Code** (`claude-code`) | `CLAUDE.md` imports `@AGENTS.md` | commands in `.claude/commands` | `.claude/skills` | `.claude/rules` (claude) | `.claude/agents/sanchalak-reviewer.md` | `.mcp.json` | `.claude/settings.local.json` |
| **Antigravity CLI** (`antigravity`) | `GEMINI.md` imports `@./AGENTS.md` | skills in `.agents/skills` | `.agents/skills` | `.agents/rules` (agy) | `.agents/agents/sanchalak-reviewer.md` | `.agents/mcp_config.json` | `.agents/hooks.json` |
| **Codex CLI** (`codex-cli`) | `AGENTS.md` | skills in `.agents/skills` | `.agents/skills` | a block in `AGENTS.md` | `.codex/agents/sanchalak-reviewer.toml` | register once with `codex mcp add …` | not yet |
| **OpenCode** (`opencode`) | `AGENTS.md` | skills in `.agents/skills` | `.agents/skills` | a block in `AGENTS.md` | `.opencode/agents/sanchalak-reviewer.md` | `opencode.json` | not yet |
| **GitHub Copilot CLI** (`copilot-cli`) | `AGENTS.md` | skills in `.agents/skills` | `.agents/skills` | a block in `AGENTS.md` | `.codex/agents/sanchalak-reviewer.toml` | `.mcp.json` | not yet |
| **Goose** (`goose`) | `AGENTS.md` | skills in `.agents/skills` | `.agents/skills` | a block in `AGENTS.md` | `.codex/agents/sanchalak-reviewer.toml` | register once with `goose mcp add …` | not yet |
| **Kiro** (`kiro`) | `AGENTS.md` | skills in `.agents/skills` | `.agents/skills` | `.kiro/steering` (kiro) | `.codex/agents/sanchalak-reviewer.toml` | `.kiro/settings/mcp.json` | not yet |

## Adding a controller

Most coding agents read the same files as one of these (AGENTS.md, `.agents/skills`, an `mcpServers` JSON file). Then a new controller is a data entry, no code:

```bash
sanchalak controller add copilot --like codex-cli --label "Copilot CLI"
sanchalak controller check
sanchalak init --controller copilot
```

It is stored under `controllers` in your config (`--project` for this project only). Edit the entry when its folders differ. `sanchalak doctor` reports an entry that names a format Sanchalak cannot write.

**Formats Sanchalak can write:**

- rules: `claude`, `agy`, `kiro`, or `{ "block": "AGENTS.md" }`
- reviewer: `claude`, `agy`, `codex-toml`, `opencode`
- mcp: `mcpServers`, `opencode`, or a `register` note for tools that keep MCP servers in their own config
- hooks (the push guard): `claude-settings`, `agy-hooks`
- commands: as `commands` or `skills`

A tool that reads a format not listed here needs its writer in `src/controllers.js` (or `src/guard.js` for hooks), and a test against the real tool before Sanchalak claims it works: hook and permission formats are where tools differ most.
