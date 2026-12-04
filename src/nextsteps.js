// V2: every failure says what to do next. One table maps a failure reason (as providers.js, config.js, usage.js and
// core.js write it) to a concrete step. The CLI summary, MCP replies (which use the CLI summary) and the UI show it.
import { CLI_PRESETS } from './presets.js';
import { CATALOG } from './catalog.js';

const cfgFile = '`sanchalak ui` → Settings, or the file from `sanchalak config path`';

// [pattern, (match, ctx) → step]. First match wins; ctx = { name, p, log }.
const RULES = [
  [/^unknown provider/, ({ name }) => `"${name}" isn't configured: check the name against \`sanchalak status\`${CATALOG[name] ? `, or add it with \`sanchalak add ${name}\`` : ' (chat APIs you can add: `sanchalak providers`)'}`],
  [/^disabled/, ({ name }) => `turn ${name} on in \`sanchalak ui\` → Providers, or take it out of this role's chain`],
  [/^"?([\w.-]+)"? not installed|^not installed/, ({ p }, m) => {
    const pre = CLI_PRESETS[p?.preset] || {};
    return `install it${pre.install ? `: ${pre.install}` : ` (\`${p?.bin || m[1]}\` must be on PATH)`}${pre.login ? `, sign in: ${pre.login}` : ''}, then \`sanchalak doctor\``;
  }],
  [/^(\w+) not set/, ({ p }, m) => {
    const url = Object.values(CATALOG).find((e) => e.apiKeyEnv === m[1])?.keyUrl;
    return `set the key: \`sanchalak keys set ${m[1]}\`${url ? ` (get one at ${url})` : ''}`;
  }],
  [/^account cooling down until ([^(]+)/, ({ name, account }, m) => `this account's quota resets at ${m[1].trim()}; sanchalak used ${name}'s next account. To try it now: \`sanchalak cooldown --clear ${name}#${account || '<label>'}\``],
  [/^needs sign-in/, ({ name, account }) => `sign in to this account yourself: \`sanchalak accounts login ${name} ${account || '<label>'}\` (sanchalak never sees the token)`],
  [/^cooling down until ([^(]+)/, ({ name }, m) => `it waits until ${m[1].trim()}; to try it now: \`sanchalak cooldown --clear ${name}\``],
  [/^every model is cooling down/, ({ name }) => `all of ${name}'s models hit their limits; \`sanchalak cooldown\` shows when each resets (\`sanchalak cooldown --clear ${name}\` to try now)`],
  [/daily budget reached/, () => `the paid daily budget is used up: wait until tomorrow, or raise dailyBudgetUSD in ${cfgFile}`],
  [/^waiting for your answer/, ({ run, prompt }) => `paste ${prompt || 'the prompt in the run folder'} into any web chat, save its whole answer to a file, then: sanchalak import ${run || '<run>'} <answer file>`],
  [/^prompt too long for (.+?): (\d+) characters, its limit is (\d+)/, (_, m) => `the prompt (${m[2]} characters) is over ${m[1]}'s limit (${m[3]}): give it a smaller task, fewer --files, or a chat with a bigger limit (raise maxPromptChars)`],
  [/^cancelled/, () => 'nothing to do: another attempt in the race passed first, so this one was stopped'],
  [/^context too small: .*~(\d+) tokens with the answer, (\S+) runs with (\d+) \((Ollama|LM Studio)/, (_, m) => m[4] === 'LM Studio'
    ? `load ${m[2]} in LM Studio with a context length of at least ${m[1]} (Developer → model settings), or give this task to a bigger route`
    : `give ${m[2]} a bigger window: set OLLAMA_CONTEXT_LENGTH=${2 ** Math.ceil(Math.log2(Number(m[1])))} for the Ollama server and restart it (or \`ollama create\` a copy with PARAMETER num_ctx). More context needs more memory; smaller tasks also help`],
  [/^quota/, ({ name }) => `${name} hit a rate limit or its quota and cools down; sanchalak moved on. See \`sanchalak cooldown\`. More free routes: \`sanchalak providers --free\``],
  [/^denied: (.+?) \(/, (_, m) => `the worker was refused \`${m[1]}\` (headless runs can't ask): add it to settings.allowCommands in ${cfgFile}`],
  [/^agy status/, ({ log }) => `Antigravity reported an error: read ${log || 'the worker log in the run folder'}, then \`sanchalak doctor --live\``],
  [/^auth \((\d+)/, ({ p }) => `the key was refused: check or replace it with \`sanchalak keys set ${p?.apiKeyEnv || '<KEY_NAME>'}\``],
  [/^idle \(/, ({ name }) => `${name} printed nothing for too long: raise its \`idleTimeoutMin\`, or set it to 0 to turn the idle limit off (providers.${name} in the file from \`sanchalak config path\`)`],
  [/^timeout/, ({ name }) => `${name} ran out of time: give the task more (\`--timeout 45m\`, or an \`eta:\` line in the plan task), or split it into smaller tasks`],
  [/^spawn error/, ({ p }) => `the program couldn't start: check \`${p?.bin || 'its command'}\` runs in a terminal, then \`sanchalak doctor\``],
  [/^network: (.+)/, () => 'couldn\'t reach the provider: check your connection and its base URL, then `sanchalak doctor --live`'],
  [/^server (5\d\d)|^server overloaded/, () => 'the provider failed on its side: nothing to fix here; sanchalak moved on, try it again later'],
  [/^(acceptance check|repro|verify) failed$/, ({ name }) => `${name} replied, but its work failed sanchalak's checks: the next worker took it over; routing ranks ${name} lower while most of its recent work fails`],
  [/^model not available/, ({ name }) => `this model isn't served, or not to your key: sanchalak tried the next one; pick models that answer with \`sanchalak models ${name}\``],
  [/^http (4\d\d)/, ({ name }) => `the provider refused the request (often a model id that no longer exists): pick a current one with \`sanchalak models ${name}\``],
  [/^no model set/, ({ name }) => `set a model for ${name}: \`sanchalak models ${name}\` lists them`],
  [/^(no file blocks in reply|only protected\/outside files returned)/, () => 'the chat model didn\'t return files in the required format: give this task to an agent (Codex, OpenCode, Antigravity) or a bigger model'],
  [/^syntax error in (.+)/, (_, m) => `the worker's ${m[1]} doesn't parse, so nothing was kept: sanchalak tries the next worker; a lesson is recorded`],
  [/^missing from the code: (.+?) \(/, (_, m) => `the worker didn't write ${m[1]}, which the task names: retry, or check the name in the plan is right`],
  [/^not exported by name: (.+?) \(/, (_, m) => `add \`export\` for ${m[1]} under exactly that name (or fix the name in the plan), then retry`],
  [/^empty output/, ({ name, p, log }) => {
    const login = CLI_PRESETS[p?.preset]?.login;
    return `${name} returned nothing usable: read ${log || 'its log in the run folder'}${login ? `; if it's signed out: ${login}` : ''}`;
  }],
  [/^exit (\d+)/, ({ log }) => `the worker stopped with an error: read ${log || 'its log in the run folder'}`],
  [/^unexpected reply/, ({ name }) => `${name} answered, but not as asked: try another model (\`sanchalak models ${name}\`)`],
];

/** The next step for one failure reason, or '' when the reason is not a failure (ok, skipped by choice). */
export function nextStep(reason, ctx = {}) {
  const r = String(reason || '');
  if (!r || r === 'ok') return '';
  for (const [re, fn] of RULES) { const m = r.match(re); if (m) return fn(ctx, m); }
  return `read ${ctx.log || 'the worker log in the run folder'}, then \`sanchalak doctor --live\``;
}

// Failures that stay until someone acts (install, key, config). Shown even when another worker won.
const LASTING = /^(context too small|unknown provider|disabled|"?[\w.-]+"? not installed|not installed|\w+ not set|auth \(|denied: |no model set|http 4|spawn error)/;
export const isLasting = (reason) => LASTING.test(String(reason || ''));

/** One "fix:" line per provider for a summary: every failure when nothing won, only lasting ones otherwise. */
export function fixLines(attempts = [], { won = false } = {}) {
  const seen = new Set(), out = [];
  for (const a of attempts) {
    if (a.ok || !a.next || seen.has(a.provider) || (won && !isLasting(a.reason))) continue;
    seen.add(a.provider);
    out.push(`${a.provider}: ${a.next}`);
  }
  return out;
}

/** Reason patterns the table knows (for the test that every reason in the code has a step). */
export const KNOWN = RULES.map(([re]) => re);
