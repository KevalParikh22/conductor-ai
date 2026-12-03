// Q8: give each controller only what it really reads, in its own format, from one source.
//   rules     .sanchalak/rules/<name>.md (description, optional paths) →
//               Claude Code  .claude/rules/sanchalak-<name>.md   (paths: [...])
//               Antigravity  .agents/rules/sanchalak-<name>.md   (trigger: glob + globs, or always_on; agy silently
//                            drops a rule whose frontmatter is wrong, so sanchalak writes it for you)
//               Codex/OpenCode  a block in AGENTS.md (they have no path-scoped rule files)
//             Workers get the rules matching their files in the prompt.
//   reviewer  a sanchalak-reviewer subagent that reviews a worker's diff in a fresh context, so the controller
//             doesn't spend its own context on it.
// Only files sanchalak made are ever replaced or removed; stale conductor-* files are cleaned up on sync.
import fs from 'node:fs';
import { legacyMarkers } from './util.js';
import os from 'node:os';
import path from 'node:path';
import { PROJECT_DIRNAME, readScope } from './config.js';
import { CONTROLLERS } from './presets.js';
import { globToRegex } from './routing.js';

export const rulesDir = (root) => path.join(root, PROJECT_DIRNAME, 'rules');
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const RULES_START = '<!-- sanchalak:project-rules:start -->', RULES_END = '<!-- sanchalak:project-rules:end -->';

/** Frontmatter (flat key: value, or a YAML/JSON-style list for paths) and body. */
function parseFront(text) {
  const m = String(text).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta = {};
  if (m) for (const line of m[1].split(/\r?\n/)) { const kv = line.match(/^([\w-]+):\s*(.*)$/); if (kv) meta[kv[1]] = kv[2].trim(); }
  return { meta, body: (m ? m[2] : String(text)).trim() };
}
const list = (v) => String(v || '').replace(/^\[|\]$/g, '').split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);

export function readRules(root) {
  let names = [];
  try { names = fs.readdirSync(rulesDir(root)).filter((n) => n.endsWith('.md')).sort(); } catch { return []; }
  return names.map((n) => {
    const { meta, body } = parseFront(fs.readFileSync(path.join(rulesDir(root), n), 'utf8'));
    return { name: n.replace(/\.md$/, ''), description: meta.description || '', paths: list(meta.paths), body };
  }).filter((r) => NAME_RE.test(r.name) && r.body);
}

export function newRule(root, name, { description = '', paths = '' } = {}) {
  if (!NAME_RE.test(name)) throw new Error('rule names are lowercase letters, digits and dashes (e.g. api-errors)');
  const file = path.join(rulesDir(root), `${name}.md`);
  if (fs.existsSync(file)) throw new Error(`rule "${name}" already exists (${file})`);
  fs.mkdirSync(rulesDir(root), { recursive: true });
  fs.writeFileSync(file, `---\ndescription: ${description || `What ${name} covers`}\n${paths ? `paths: ${paths}\n` : ''}---\n\n- Write the rule as short, checkable statements.\n`);
  return file;
}

/** Rules that apply to these files (a rule without paths applies to everything). */
export function rulesForFiles(root, files = []) {
  return readRules(root).filter((r) => !r.paths.length || files.some((f) => r.paths.some((p) => globToRegex(p).test(f.replace(/^\.\//, '')))));
}

/** The worker-prompt section for the matching rules. */
export function rulesPrompt(root, files) {
  const hits = rulesForFiles(root, files);
  if (!hits.length) return '';
  return `\n## Project rules for these files\n${hits.map((r) => `### ${r.name}${r.paths.length ? ` (applies to ${r.paths.join(', ')})` : ''}\n${r.body}`).join('\n\n')}\n`;
}

const REVIEWER_BODY = `You review work that a sanchalak worker did, in a fresh context, so the controller doesn't spend its own context on it. You never edit files and never commit.

1. Read the task the worker had (docs/plan/<plan>.md, the task id you were given) and its acceptance criteria.
2. Get the change: \`sanchalak diff\` for the working tree, or \`sanchalak diff sanchalak/<id>\` for a worktree task.
3. Check, against the task: does it do what the acceptance criteria say; bugs and edge cases; missing error handling; security; changes outside the task's files; tests that really prove the behaviour.
4. Report only real problems, each with \`path:line\`, a concrete failure scenario and a one-line fix. End with \`VERDICT: APPROVE\` or \`VERDICT: CHANGES_REQUESTED\`.`;
const REVIEWER_DESC = "Reviews a sanchalak worker's diff against its plan task in a fresh context and returns findings with path:line and a verdict. Use after a sanchalak run, before committing.";

function writeIfChanged(file, text, log, label) {
  let cur = null; try { cur = fs.readFileSync(file, 'utf8'); } catch { /* new */ }
  if (cur === text) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  log(cur === null ? 'added' : 'updated', label);
}

function removeStale(dir, keep, log, rel) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names) if (/^(sanchalak|conductor)-/.test(n) && !keep.includes(n)) { fs.rmSync(path.join(dir, n), { force: true }); log('removed', `${rel}/${n}`); }
}

function mergeBlock(file, block, log, label) {
  let cur = ''; try { cur = legacyMarkers(fs.readFileSync(file, 'utf8')); } catch { /* new */ }
  const i = cur.indexOf(RULES_START), j = cur.indexOf(RULES_END);
  const rest = i >= 0 && j > i ? cur.slice(0, i).trimEnd() + cur.slice(j + RULES_END.length) : cur;
  const next = block ? `${rest.trimEnd()}${rest.trim() ? '\n\n' : ''}${RULES_START}\n${block}\n${RULES_END}\n` : `${rest.trimEnd()}\n`;
  if (next === cur || (!block && i < 0)) return;
  fs.writeFileSync(file, next);
  log(block ? 'merged' : 'removed', label);
}

// V6: one writer per format; a controller entry (src/presets.js CONTROLLERS) names the formats it reads
const yamlList = (a) => `[${a.map((x) => JSON.stringify(x)).join(', ')}]`;
export const RULE_FORMATS = {
  claude: (r) => `---\ndescription: ${JSON.stringify(r.description || r.name)}\n${r.paths.length ? `paths: ${yamlList(r.paths)}\n` : ''}---\n\n${r.body}\n`,
  // agy: trigger must be always_on | model_decision | glob | manual, and glob needs globs; anything else is dropped silently
  agy: (r) => `---\ntrigger: ${r.paths.length ? 'glob' : 'always_on'}\ndescription: ${r.description || r.name}\n${r.paths.length ? `globs: ${r.paths.join(', ')}\n` : ''}---\n\n${r.body}\n`,
  kiro: (r) => `---\ninclusion: ${r.paths.length === 1 ? 'fileMatch' : 'always'}\n${r.paths.length === 1 ? `fileMatchPattern: ${JSON.stringify(r.paths[0])}\n` : ''}---\n\n${r.paths.length > 1 ? `Applies to: ${r.paths.join(', ')}\n\n` : ''}${r.body}\n`,
};
// OpenCode 2: ordered permissions, last match wins, so the catch-all deny comes first
const OC_PERMS = [['edit', '*', 'deny'], ['shell', '*', 'deny'], ['shell', 'sanchalak diff*', 'allow'], ['shell', 'git diff*', 'allow'], ['shell', 'git log*', 'allow'], ['shell', 'git show*', 'allow']];
export const REVIEWER_FORMATS = {
  claude: () => `---\nname: sanchalak-reviewer\ndescription: ${JSON.stringify(REVIEWER_DESC)}\ntools: Read, Grep, Glob, Bash\nmodel: inherit\n---\n\n${REVIEWER_BODY}\n`,
  agy: () => `---\nname: sanchalak-reviewer\ndescription: ${REVIEWER_DESC}\nmodel: inherit\n---\n\n${REVIEWER_BODY}\n`,
  'codex-toml': () => `name = "sanchalak-reviewer"\ndescription = ${JSON.stringify(REVIEWER_DESC)}\ndeveloper_instructions = \'\'\'\n${REVIEWER_BODY}\n\'\'\'\n`,
  opencode: () => `---\ndescription: ${JSON.stringify(REVIEWER_DESC)}\nmode: subagent\npermissions:\n${OC_PERMS.map(([a, r, e]) => `  - action: ${a}\n    resource: ${JSON.stringify(r)}\n    effect: ${e}`).join('\n')}\n---\n\n${REVIEWER_BODY}\n`,
};
export const MCP_FORMATS = ['mcpServers', 'opencode'];
export const HOOK_FORMATS = ['claude-settings', 'agy-hooks'];
export const COMMAND_KINDS = ['commands', 'skills'];

/** Built-in controllers plus any you added (global or project config, `controllers`). */
export function allControllers(root) {
  const extra = {};
  for (const scope of ['global', 'project']) {
    try { Object.assign(extra, readScope(scope, root).controllers || {}); } catch { /* no config yet */ }
  }
  return { ...CONTROLLERS, ...Object.fromEntries(Object.entries(extra).filter(([n]) => !CONTROLLERS[n])) };
}
export const controllerDef = (name, root) => allControllers(root)[name] || null;

/** What is wrong with a controller entry. → ['problem', ...] */
export function controllerErrors(name, d) {
  const e = [];
  const rel = (p) => typeof p === 'string' && p && !path.isAbsolute(p) && !p.split(/[\\/]/).includes('..');
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(name)) e.push('name: lowercase letters, digits and dashes');
  if (!d || typeof d !== 'object') return [...e, 'not an object'];
  if (!d.label) e.push('label is missing');
  if (!rel(d.file)) e.push('file: the instructions file it reads (e.g. AGENTS.md)');
  if (d.commands && (!rel(d.commands.dir) || !COMMAND_KINDS.includes(d.commands.as))) e.push(`commands: { dir, as: ${COMMAND_KINDS.join(' | ')} }`);
  if (d.skills && !rel(d.skills)) e.push('skills: a folder in the project');
  if (d.rules && !(d.rules.block === 'AGENTS.md' || (rel(d.rules.dir) && RULE_FORMATS[d.rules.format]))) e.push(`rules: { dir, format: ${Object.keys(RULE_FORMATS).join(' | ')} } or { block: "AGENTS.md" }`);
  if (d.reviewer && !(rel(d.reviewer.file) && REVIEWER_FORMATS[d.reviewer.format])) e.push(`reviewer: { file, format: ${Object.keys(REVIEWER_FORMATS).join(' | ')} }`);
  if (d.mcp && !(d.mcp.register || (rel(d.mcp.file) && MCP_FORMATS.includes(d.mcp.format)))) e.push(`mcp: { file, format: ${MCP_FORMATS.join(' | ')} }`);
  if (d.hooks && !(rel(d.hooks.file) && HOOK_FORMATS.includes(d.hooks.format))) e.push(`hooks: { file, format: ${HOOK_FORMATS.join(' | ')} } or null`);
  return e;
}

/**
 * Write the rules and the reviewer subagent in the format `controller` reads. → [[what, path]] for the init log.
 */
export function syncControllerFiles(root, controller) {
  const out = [];
  const log = (what, p) => out.push([what, p]);
  const d = controllerDef(controller, root);
  if (!d) return out;
  const rules = readRules(root);
  if (d.rules?.dir) {
    for (const r of rules) writeIfChanged(path.join(root, d.rules.dir, `sanchalak-${r.name}.md`), RULE_FORMATS[d.rules.format](r), log, `${d.rules.dir}/sanchalak-${r.name}.md`);
    removeStale(path.join(root, d.rules.dir), rules.map((r) => `sanchalak-${r.name}.md`), log, d.rules.dir);
  } else if (d.rules?.block) {
    const block = rules.length ? `## Project rules\n${rules.map((r) => `### ${r.name}${r.paths.length ? ` (applies to ${r.paths.join(', ')})` : ''}\n${r.body}`).join('\n\n')}` : '';
    mergeBlock(path.join(root, d.rules.block), block, log, `${d.rules.block} (project rules)`);
  }
  if (d.reviewer) writeIfChanged(path.join(root, d.reviewer.file), REVIEWER_FORMATS[d.reviewer.format](), log, d.reviewer.file);
  return out;
}

// ---------------- doctor ----------------
const AGY_TRIGGERS = new Set(['always_on', 'model_decision', 'glob', 'manual']);

/** Problems in the files controllers read. → [{ level: 'error' | 'warn', file, problem, fix }] */
export function checkControllerFiles(root, controller) {
  const out = [];
  const add = (level, file, problem, fix) => out.push({ level, file, problem, fix });
  const read = (rel) => { try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch { return null; } };
  const ls = (rel) => { try { return fs.readdirSync(path.join(root, rel)); } catch { return []; } };
  const all = Object.values(allControllers(root));
  const dirsOf = (fmt) => [...new Set(all.filter((c) => c.rules?.format === fmt).map((c) => c.rules.dir))];
  const me = controllerDef(controller, root) || {};
  // Antigravity drops rules with bad frontmatter without a word
  for (const dir of dirsOf('agy')) for (const n of ls(dir).filter((x) => x.endsWith('.md'))) {
    const rel = `${dir}/${n}`, text = read(rel);
    const { meta } = parseFront(text);
    if (!/^---\r?\n/.test(text)) add('error', rel, 'no frontmatter, so Antigravity ignores this rule', 'start it with ---\\ntrigger: always_on\\n---');
    else if (!AGY_TRIGGERS.has(meta.trigger)) add('error', rel, `trigger "${meta.trigger || ''}" is not one Antigravity knows, so it ignores this rule`, 'use trigger: always_on, model_decision, glob or manual (lowercase, with underscores)');
    else if (meta.trigger === 'glob' && !meta.globs) add('error', rel, 'trigger: glob without globs, so it never applies', 'add globs: src/**/*.ts');
    else if (meta.trigger === 'model_decision' && !meta.description) add('error', rel, 'trigger: model_decision needs a description', 'add description: when to use it');
    if (Buffer.byteLength(text) > 24_000) add('warn', rel, `${Buffer.byteLength(text)} bytes: Antigravity reads at most 24,000 per rule file`, 'split it');
  }
  for (const dir of dirsOf('claude')) for (const n of ls(dir).filter((x) => x.endsWith('.md'))) {
    const rel = `${dir}/${n}`, { meta } = parseFront(read(rel));
    if (meta.paths && !/^\[.*\]$/.test(meta.paths) && !/^["']?[^\s]+/.test(meta.paths)) add('warn', rel, 'paths should be a list, e.g. ["src/api/**/*.ts"]', 'fix the paths line');
  }
  for (const t of [...new Set(all.map((c) => c.skills).filter(Boolean))]) {
    for (const n of ls(t)) {
      const rel = `${t}/${n}/SKILL.md`, text = read(rel);
      if (text === null) continue;
      const { meta } = parseFront(text);
      if (!meta.name && !/^---/.test(text)) add('error', rel, 'no frontmatter: controllers can\'t list this skill', 'add --- name / description ---');
      else if (!meta.description) add('error', rel, 'no description: it is the trigger, so the skill is never picked', 'add description: what it does and when to use it');
    }
  }
  const agents = read('AGENTS.md');
  const cap = me.limits?.agentsMdBytes;
  if (agents !== null && cap && Buffer.byteLength(agents) > cap) add('warn', 'AGENTS.md', `${Buffer.byteLength(agents)} bytes: ${me.label} reads at most ${cap.toLocaleString('en-US')} bytes of it`, 'move topics into .sanchalak/rules or skills');
  for (const rel of [...new Set([...all.map((c) => c.mcp?.file).filter(Boolean), '.vscode/mcp.json'])]) {
    const text = read(rel);
    if (text === null) continue;
    try { JSON.parse(text); } catch (e) { add('error', rel, `not valid JSON (${e.message.split('\n')[0]}): the controller ignores it`, 'fix the JSON'); }
  }
  // Codex ignores a project's .codex/ folder (agents, hooks, rules, MCP) until the project is trusted
  if (fs.existsSync(path.join(root, '.codex'))) {
    const home = process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
    let cfg = ''; try { cfg = fs.readFileSync(path.join(home, 'config.toml'), 'utf8'); } catch { /* none */ }
    const real = fs.realpathSync(root);
    const trusted = [root, real].some((r) => new RegExp(`\\[projects\\.(?:"${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"|'${r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}')\\][^\\[]*trust_level\\s*=\\s*"trusted"`).test(cfg));
    if (!trusted) add('warn', '.codex/', "Codex ignores this project's .codex/ folder (the reviewer agent, hooks) until you trust the project", 'open codex in the project once and choose to trust it');
  }
  return out;
}

/** docs/CONTROLLERS.md, generated from the registry (node scripts/gen-controller-docs.mjs). */
export function controllersMarkdown() {
  const c = (v) => (v ? `\`${v}\`` : '—');
  const L = ['# Controllers', '', 'Generated from `CONTROLLERS` in `src/presets.js` by `node scripts/gen-controller-docs.mjs`; a test keeps it in step.', '',
    'The controller is the tool you talk to (it plans and reviews); Sanchalak writes its files in the format each one reads.', '',
    '| Controller | Instructions | Commands | Skills | Rules | Reviewer subagent | MCP | Push guard |', '|---|---|---|---|---|---|---|---|'];
  for (const [n, d] of Object.entries(CONTROLLERS)) {
    L.push(`| **${d.label}**${d.community ? ' (community)' : ''} (\`${n}\`) | ${c(d.file)}${d.import ? ` imports ${c(d.import)}` : ''} | ${d.commands ? `${d.commands.as} in ${c(d.commands.dir)}` : '—'} | ${c(d.skills)} | ${d.rules?.dir ? `${c(d.rules.dir)} (${d.rules.format})` : d.rules?.block ? `a block in ${c(d.rules.block)}` : '—'} | ${d.reviewer ? `${c(d.reviewer.file)}` : '—'} | ${d.mcp?.file ? c(d.mcp.file) : d.mcp?.register === 'goose' ? 'register once with `goose configure`' : d.mcp?.register ? `register once with \`${d.mcp.register} mcp add …\`` : '—'} | ${d.hooks ? c(d.hooks.file) : 'not yet'} |`);
  }
  L.push('', '## Adding a controller', '',
    'Most coding agents read the same files as one of these (AGENTS.md, `.agents/skills`, an `mcpServers` JSON file). Then a new controller is a data entry, no code:', '',
    '```bash', 'sanchalak controller add copilot --like codex-cli --label "Copilot CLI"', 'sanchalak controller check', 'sanchalak init --controller copilot', '```', '',
    'It is stored under `controllers` in your config (`--project` for this project only). Edit the entry when its folders differ. `sanchalak doctor` reports an entry that names a format Sanchalak cannot write.', '',
    '**Formats Sanchalak can write:**', '',
    `- rules: ${Object.keys(RULE_FORMATS).map((x) => `\`${x}\``).join(', ')}, or \`{ "block": "AGENTS.md" }\``,
    `- reviewer: ${Object.keys(REVIEWER_FORMATS).map((x) => `\`${x}\``).join(', ')}`,
    `- mcp: ${MCP_FORMATS.map((x) => `\`${x}\``).join(', ')}, or a \`register\` note for tools that keep MCP servers in their own config`,
    `- hooks (the push guard): ${HOOK_FORMATS.map((x) => `\`${x}\``).join(', ')}`,
    `- commands: as ${COMMAND_KINDS.map((x) => `\`${x}\``).join(' or ')}`, '',
    'A tool that reads a format not listed here needs its writer in `src/controllers.js` (or `src/guard.js` for hooks), and a test against the real tool before Sanchalak claims it works: hook and permission formats are where tools differ most.', '');
  return L.join('\n');
}
