// Checks sanchalak enforces around a write task (by code, not by asking the model):
//   base check (H4): run verify on the starting commit first, so failures that were already there aren't blamed on
//                    the worker. Cached per commit + command; parallel tasks on the same commit share one run.
//   scope gate (Q5): files the worker changed that the task doesn't list.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import * as git from './git.js';
import { detectVerify, runVerify } from './verify.js';
import { globToRegex } from './routing.js';
import { PROJECT_DIRNAME } from './config.js';
import { runSandboxed } from './sandbox.js';

const CACHE_MAX = 30;
const inFlight = new Map(); // key → promise (batch: several worktrees on the same commit)

// in runs/, which git always ignores (runs/.gitignore = "*"): the cache itself must never make the tree look changed
const cacheFile = (root) => path.join(root, PROJECT_DIRNAME, 'runs', 'base-verify.json');
function readCache(root) { try { return JSON.parse(fs.readFileSync(cacheFile(root), 'utf8')); } catch { return {}; } }
function writeCache(root, data) {
  const keep = Object.entries(data).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, CACHE_MAX);
  const dir = path.dirname(cacheFile(root));
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, '.gitignore'))) fs.writeFileSync(path.join(dir, '.gitignore'), '*\n');
  fs.writeFileSync(cacheFile(root), JSON.stringify(Object.fromEntries(keep), null, 2));
}

/**
 * Verify on the starting commit, before the worker changes anything. Returns null when there is no verify command.
 * A tree with uncommitted changes (--allow-dirty) isn't the commit, so it is checked but not cached.
 */
export async function baseVerify(root, work, settings, logFile) {
  const cmd = detectVerify(work, settings);
  if (!cmd) return null;
  const head = git.head(work);
  const dirty = git.isDirty(work);
  const key = crypto.createHash('sha1').update(`${head}\0${cmd}`).digest('hex').slice(0, 16);
  if (!dirty) {
    const hit = readCache(root)[key];
    if (hit) return { ...hit, cached: true };
    if (inFlight.has(key)) return { ...(await inFlight.get(key)), cached: true };
  }
  const job = (async () => {
    const r = await runVerify(work, { ...settings, verify: cmd }, logFile);
    const out = { status: r.status, cmd, head: head.slice(0, 7), at: new Date().toISOString(), log: logFile, failures: failureLines(readLog(logFile)).slice(0, 200) };
    if (!dirty) writeCache(root, { ...readCache(root), [key]: out });
    return out;
  })();
  if (!dirty) inFlight.set(key, job);
  try { return { ...(await job), cached: false, dirty }; } finally { inFlight.delete(key); }
}

function readLog(file) { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } }

/** Lines that name a failure, with timings and counters removed so two runs can be compared. */
export function failureLines(text, { normalize = true } = {}) {
  const out = new Set();
  for (const raw of String(text || '').split('\n')) {
    if (/^(\$ |--- )/.test(raw)) continue; // the log's own header lines (the command, exit code)
    if (!/(\bFAIL(ED|URE)?\b|\bERROR\b|\bError\b|✖|✗|^\s*not ok\b|\bfailed\b|AssertionError|Traceback)/.test(raw)) continue;
    const plain = raw.replace(/\x1b\[[0-9;]*m/g, '');
    const l = (normalize ? plain.replace(/\(?\d+(\.\d+)?\s*(ms|s|sec|seconds)\)?/g, '').replace(/\b\d+(\.\d+)?\b/g, 'N') : plain).replace(/\s+/g, ' ').trim();
    if (l.length > 3) out.add(l.slice(0, 200));
  }
  return [...out];
}

/** Failure lines in `after` that the base run didn't have: what the worker's change may have broken. */
export function newFailures(baseLines, afterText) {
  const base = new Set(baseLines || []);
  return failureLines(afterText).filter((l) => !base.has(l));
}

// files a worker may change without listing them: lockfiles and test snapshots follow from the listed changes
const ALWAYS_OK = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'composer.lock',
  'Cargo.lock', 'go.sum', 'poetry.lock', 'uv.lock', 'Gemfile.lock', '**/__snapshots__/**', '*.snap'];

const stem = (f) => path.basename(f).replace(/(\.d)?\.[^.]+$/, '');
/** Is `file` the test of `listed` (same name with .test/.spec/_test/test_/Test)? */
function isTestOf(file, listed) {
  const s = stem(listed).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^(${s}[._-]([\\w.-]*[._-])?(test|spec)|test_${s}(_\\w+)?|${s}(_\\w+)?_test|${s}\\w*Tests?)\\.[^/]+$`, 'i').test(path.basename(file));
}

/**
 * The scope gate: files changed outside the task's `files:` list (plus their tests, lockfiles, snapshots and
 * settings.scopeAllow). Returns null when the task lists no files (nothing to compare against).
 */
export function scopeCheck(changed, listed, { allow = [] } = {}) {
  if (!listed?.length) return null;
  const clean = (f) => f.trim().replace(/^\.\//, '');
  const matchers = [...listed, ...ALWAYS_OK, ...allow].map(clean).map((f) => (f.endsWith('/') ? globToRegex(`${f}**`) : globToRegex(f)));
  const inScope = (f) => matchers.some((re) => re.test(f)) || listed.some((l) => isTestOf(f, clean(l)));
  return { outside: changed.map(clean).filter((f) => !inScope(f)) };
}

// ---------------- edit guard (H6) ----------------
import { which, codeEnv } from './util.js';
import os from 'node:os';

/**
 * Syntax errors in changed files, checked without running them: node --check (JS), JSON.parse, php -l, Python's
 * parser. Languages with no checker available are skipped. → [{ file, error }]
 */
export function syntaxErrors(work, files) {
  const out = [];
  for (const f of files) {
    const abs = path.join(work, f);
    let text; try { if (!fs.statSync(abs).isFile()) continue; text = fs.readFileSync(abs, 'utf8'); } catch { continue; } // deleted
    const fail = (error) => out.push({ file: f, error: String(error).trim().split('\n').filter(Boolean).slice(0, 3).join(' | ').slice(0, 300) });
    try {
      if (/\.(m?js|cjs)$/.test(f)) checkJs(work, f, text);
      else if (/\.json$/.test(f) && !/(^|\/)(tsconfig|jsconfig)[^/]*\.json$/.test(f)) JSON.parse(text);
      else if (/\.php$/.test(f) && which('php')) execFileSync('php', ['-l', abs], { stdio: ['ignore', 'pipe', 'pipe'] });
      else if (/\.py$/.test(f) && which('python3')) execFileSync('python3', ['-c', 'import ast,sys; ast.parse(open(sys.argv[1], encoding="utf-8").read(), sys.argv[1])', abs], { stdio: ['ignore', 'ignore', 'pipe'] });
    } catch (e) { fail(e.stderr?.toString() || e.stdout?.toString() || e.message); }
  }
  return out;
}

/**
 * Parse JS without running it. Not `node --check file`: on Node 20/22 that exits 0 for a broken .js that uses ESM
 * syntax in a package without "type" (module detection swallows the error). Instead the source goes through stdin
 * with an explicit type: .mjs module, .cjs CommonJS, .js the package's "type", or either when it has none.
 */
function checkJs(work, f, text) {
  const parse = (type) => execFileSync(process.execPath, [`--input-type=${type}`, '--check'], { input: text, stdio: ['pipe', 'ignore', 'pipe'] });
  let type = f.endsWith('.mjs') ? 'module' : f.endsWith('.cjs') ? 'commonjs' : packageType(work, f);
  if (type) return parse(type);
  try { parse('module'); } catch (e) { try { parse('commonjs'); } catch { throw e; } }
}

function packageType(work, f) {
  for (let d = path.dirname(path.join(work, f)); d.startsWith(work); d = path.dirname(d)) {
    let pkg = null; try { pkg = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8')); } catch { /* none here */ }
    if (pkg) return pkg.type === 'module' || pkg.type === 'commonjs' ? pkg.type : null; // no "type": Node detects it
    if (d === work || d === path.dirname(d)) break;
  }
  return null;
}

// names a task may mention that are never the project's own: language built-ins and test helpers
const NOT_CONTRACT = new Set(['require', 'import', 'describe', 'test', 'it', 'expect', 'assert', 'beforeEach', 'afterEach', 'print', 'len', 'range',
  'str', 'int', 'dict', 'list', 'set', 'map', 'isset', 'count', 'array', 'strlen', 'json_encode', 'json_decode', 'echo', 'super', 'this', 'self',
  'typeof', 'await', 'async', 'return', 'function', 'new', 'throw', 'catch', 'if', 'for', 'while', 'switch', 'fetch', 'console']);

/** Functions and classes the task itself names in code spans: `toQuery(...)`, `new LRUCache(2)`, `class Cart`. */
// Functions Node's own modules export (execFileSync, readFileSync, createHash…): a task that says "run it with
// `execFileSync(…)`" is naming a tool to use, not something the worker must define
let nodeNames;
const nodeBuiltinNames = () => {
  if (nodeNames) return nodeNames;
  nodeNames = new Set();
  const req = createRequire(import.meta.url);
  // the everyday modules, not all of builtinModules: loading punycode, sys or wasi prints deprecation warnings
  for (const m of ['fs', 'fs/promises', 'path', 'os', 'child_process', 'crypto', 'util', 'url', 'http', 'https', 'net', 'events', 'stream',
    'zlib', 'buffer', 'timers', 'readline', 'assert', 'worker_threads', 'dns', 'querystring', 'module', 'vm', 'perf_hooks', 'async_hooks']) {
    try { for (const k of Object.keys(req(`node:${m}`))) nodeNames.add(k); } catch { /* not in this Node */ }
  }
  return nodeNames;
};

// camelCase methods of built-in value types (toISOString, padStart, getTime…): a task that writes one as a call is
// using it, not asking for it. Only camelCase, and not Array/Map/Set/Object: keys, add, find or get are names a task
// often does ask a worker to write.
let builtinMethodNames;
function builtInMethods() {
  if (builtinMethodNames) return builtinMethodNames;
  builtinMethodNames = new Set();
  for (const value of [Date, String, Number, RegExp, Promise, globalThis.Response, globalThis.Request, globalThis.Headers, globalThis.URL, globalThis.URLSearchParams]) {
    if (!value?.prototype) continue;
    for (const name of Object.getOwnPropertyNames(value.prototype)) if (/^[a-z]+[A-Z]/.test(name)) builtinMethodNames.add(name);
  }
  return builtinMethodNames;
}

export function contractNames(section) {
  const names = new Set();
  for (const [, span] of String(section || '').matchAll(/`([^`\n]+)`/g)) {
    // a call is name( with nothing between: "PARTIAL (pair: still failing)" is text, not a call
    for (const m of span.matchAll(/(?<![\w$.])(?:new\s+|class\s+)?([A-Za-z_$][\w$]*)\(/g)) names.add(m[1]);
    for (const m of span.matchAll(/(?:class|new)\s+([A-Z][\w$]*)/g)) names.add(m[1]);
  }
  const methods = builtInMethods();
  return [...names].filter((n) => n.length >= 3 && !NOT_CONTRACT.has(n) && !(n in globalThis) && !nodeBuiltinNames().has(n) && !methods.has(n));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function definedIn(text, name) {
  const n = esc(name);
  return new RegExp(`(?:function\\*?|class|def|func|const|let|var|interface|trait|type|enum)\\s+${n}\\b`).test(text) ||
    new RegExp(`^[ \\t]*(?:(?:public|private|protected|static|async|get|set|override)\\s+)*${n}\\s*\\([^)\\n]*\\)\\s*(?::[^{\\n]*)?\\{`, 'm').test(text) ||
    new RegExp(`export\\s*\\{[^}]*\\b${n}\\b`).test(text) ||
    new RegExp(`(?:^|[\\s,{])${n}\\s*[:=]\\s*(?:async\\s*)?(?:\\(|function|[A-Za-z_$][\\w$]*\\s*=>)`, 'm').test(text);
}

/**
 * The contract check: names the task gives (in code spans) that the project still doesn't define anywhere after the
 * worker's change. Catches a worker that "finished" under a name of its own, with its own tests using that name.
 */
export function missingContract(work, section) {
  const names = contractNames(section);
  if (!names.length) return [];
  let files = [];
  try { files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: work, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 << 20 }).toString().split('\n').filter(Boolean); } catch { return []; }
  const code = files.filter((f) => /\.(m?js|cjs|jsx|tsx?|py|php|go|rb|java|kt|rs|cs|swift)$/i.test(f) && !/(^|\/)(node_modules|vendor|dist|build)\//.test(f));
  const left = new Set(names);
  for (const f of code) {
    if (!left.size) break;
    let text; try { const st = fs.statSync(path.join(work, f)); if (st.size > 500_000) continue; text = fs.readFileSync(path.join(work, f), 'utf8'); } catch { continue; }
    for (const m of text.matchAll(/\bimport\s+(?:type\s+)?([A-Za-z_$][\w$]*(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*))?|\{[^}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*)\s+from\s+(['"])([^'"]+)\2/g)) {
      const spec = m[3];
      if (spec.startsWith('.') || spec.startsWith('/')) continue;
      const bindings = m[1];
      const defaultName = bindings.match(/^([A-Za-z_$][\w$]*)/);
      if (defaultName) left.delete(defaultName[1]);
      const ns = bindings.match(/\*\s+as\s+([A-Za-z_$][\w$]*)/);
      if (ns) left.delete(ns[1]);
      const namedBindings = bindings.match(/\{([^}]+)\}/)?.[1] || '';
      for (const named of namedBindings.split(',')) {
        const raw = named.trim().replace(/^type\s+/, '');
        if (!raw) continue;
        const parts = raw.split(/\s+as\s+/);
        const target = (parts[1] || parts[0]).trim();
        if (/^[A-Za-z_$][\w$]*$/.test(target)) left.delete(target);
      }
    }
    for (const m of text.matchAll(/\b(?:const|let|var)\s*\{([^}]+)\}\s*=\s*require\(\s*(['"])([^'"]+)\2\s*\)/g)) {
      if (m[3].startsWith('.') || m[3].startsWith('/')) continue;
      for (const binding of m[1].split(',')) {
        const raw = binding.trim();
        if (!raw) continue;
        const parts = raw.split(/\s*:\s*/);
        const target = (parts[1] || parts[0]).replace(/\s*=.*$/, '').trim();
        if (/^[A-Za-z_$][\w$]*$/.test(target)) left.delete(target);
      }
    }
    for (const n of [...left]) if (text.includes(n) && definedIn(text, n)) left.delete(n);
  }
  return [...left];
}

// ---------------- fix brief (H3) ----------------
const CODE_LOC = /(?:file:\/\/)?((?:\/|[A-Za-z]:\\|[\w.-]+\/)[^\s:()'"]*?\.(?:m?js|cjs|jsx|tsx?|py|php|go|rb|java|rs|kt|cs))[:(](\d+)/g;

/**
 * A failing verify run, condensed into what a worker needs to fix it: which tests failed, the error, and where
 * (file:line). Written as instructions, not a log (the "error messages that tell the agent how to fix it" rule).
 */
export function failureBrief(text, work = '', cmd = '') {
  const lines = String(text || '').replace(/\x1b\[[0-9;]*m/g, '').split('\n');
  const names = [], errors = [], where = [];
  const add = (arr, v, max) => { if (v && !arr.includes(v) && arr.length < max) arr.push(v); };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = l.match(/^\s*(?:✖|not ok \d+ -|FAILED|FAIL:?|×|✗|\d+\))\s+(.+?)(?:\s+\([\d.]+\s*m?s\))?\s*$/);
    if (m && !/failing tests:?$/i.test(m[1]) && !/^\S+\.(m?js|ts|py|php)$/.test(m[1])) add(names, m[1].trim().slice(0, 120), 8);
    const t = l.trim();
    // TAP (node --test on Node 20 when piped): the message is in a YAML block under "error: |-", or on the same line
    const tap = t.match(/^error:\s*(\|-?)?\s*['"]?(.*?)['"]?$/);
    if (tap && /^\s{2,}error:/.test(l)) {
      const msg = tap[1] ? lines.slice(i + 1, i + 6).map((x) => x.trim()).filter(Boolean).filter((x) => !/^(code|name|expected|actual|operator|stack):/.test(x)).slice(0, 2).join(' → ') : tap[2];
      const name = (lines.slice(i + 1, i + 12).find((x) => /^\s{2,}name:/.test(x)) || '').replace(/^\s*name:\s*['"]?|['"]$/g, '');
      if (msg) add(errors, `${name ? `${name}: ` : ''}${msg.slice(0, 200)}`, 5);
      continue;
    }
    if (/^(AssertionError|TypeError|ReferenceError|SyntaxError|RangeError|Error|[\w.]*Exception)\b[^:]*:/.test(t) || /^E\s{2,}/.test(l) || /^Failed asserting/.test(t)) {
      // the error line, plus a short follow-up such as "-1 !== 5" or "expected ... got ..."
      const next = lines.slice(i + 1, i + 4).map((x) => x.trim()).find((x) => x && !/^at\s/.test(x) && x.length < 160);
      add(errors, `${t.slice(0, 200)}${next && !/^[{}]/.test(next) ? ` → ${next}` : ''}`, 5);
    }
    for (const lm of l.matchAll(CODE_LOC)) {
      let f = lm[1];
      if (/node_modules|node:internal|^node:/.test(f)) continue;
      if (work && f.startsWith(work)) f = f.slice(work.length).replace(/^[/\\]+/, '');
      else if (path.isAbsolute(f)) { const i2 = f.lastIndexOf('/test/') >= 0 ? f.lastIndexOf('/test/') : f.lastIndexOf('/src/'); if (i2 >= 0) f = f.slice(i2 + 1); }
      add(where, `${f}:${lm[2]}`, 6);
    }
  }
  if (!names.length && !errors.length) for (const f of failureLines(text).slice(0, 6)) add(errors, f, 6);
  const L = [`Verify failed${cmd ? ` (\`${cmd}\`)` : ''}.`];
  if (names.length) L.push(`Failing: ${names.join('; ')}`);
  if (errors.length) L.push(`Errors:\n${errors.map((e) => `- ${e}`).join('\n')}`);
  if (where.length) L.push(`Where: ${where.join(', ')}`);
  L.push('Fix the cause in the code. Change a test only if the test itself contradicts the task or its acceptance criteria.');
  return L.join('\n');
}

// ---------------- reproduce first (Q4) ----------------
export const TEST_FILE = /(^|\/)(tests?|__tests__|spec)\/|[._-](test|spec)\.[a-z]+$|(^|\/)test_[^/]+\.py$|_test\.(go|py)$|Test\.(php|java|kt)$/i;

/** Run a repro command in `dir`; → { status: PASS|FAIL, tail }. */
export async function runRepro(dir, cmd, logFile, timeoutMs = 300_000, settings = {}) {
  const r = await runSandboxed(cmd, { cwd: dir, env: codeEnv(), timeoutMs, settings });
  if (logFile) fs.writeFileSync(logFile, `$ ${cmd}\n--- exit ${r.code}\n${r.stdout}\n${r.stderr}`);
  return { status: r.code === 0 ? 'PASS' : 'FAIL', tail: `${r.stdout}\n${r.stderr}`.trim().split('\n').slice(-15).join('\n'), sandbox: r.sandbox };
}

/**
 * Do the worker's new or changed tests prove the bug? Check out the original commit in a temporary folder, copy in
 * only those test files and run verify there: it must FAIL (the tests catch the old behaviour). A test that also
 * passes on the old code proves nothing about the fix. → { status: 'proved' | 'not-proved' | 'error', log }
 */
export async function proveRegression(root, work, baseRef, testFiles, settings, logFile) {
  const r = await verifyOnBase(root, work, baseRef, testFiles, settings, logFile);
  if (r.status === 'error') return r;
  return { status: r.status === 'FAIL' ? 'proved' : 'not-proved' };
}

/**
 * Verify on the original commit with some of the worker's files copied over it (a deleted file is deleted), in a
 * temporary checkout that is always removed. → { status: PASS | FAIL | error, why? }
 */
export async function verifyOnBase(root, work, baseRef, files, settings, logFile) {
  const tmp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'conductor-repro-')); // never next to the user's project
  fs.rmSync(tmp, { recursive: true, force: true });
  const gitc = (...a) => execFileSync('git', a, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  try {
    gitc('worktree', 'add', '-q', '--detach', tmp, baseRef);
    for (const name of ['node_modules', 'vendor', '.venv', 'venv']) { // the same dependencies, without reinstalling
      const src = path.join(work, name);
      if (fs.existsSync(src) && !fs.existsSync(path.join(tmp, name))) fs.symlinkSync(fs.realpathSync(src), path.join(tmp, name), 'dir');
    }
    for (const f of files) {
      const src = path.join(work, f);
      if (!fs.existsSync(src)) { fs.rmSync(path.join(tmp, f), { force: true }); continue; }
      fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true });
      fs.copyFileSync(src, path.join(tmp, f));
    }
    const r = await runVerify(tmp, settings, logFile);
    if (r.status === 'SKIPPED') return { status: 'error', why: 'no verify command' };
    return { status: r.status };
  } catch (e) {
    return { status: 'error', why: String(e.stderr || e.message).trim().split('\n')[0].slice(0, 200) };
  } finally {
    try { gitc('worktree', 'remove', '--force', tmp); } catch { fs.rmSync(tmp, { recursive: true, force: true }); try { gitc('worktree', 'prune'); } catch { /* best effort */ } }
  }
}

// ---------------- export check ----------------
const JS_FILE = /\.(m?js|cjs|jsx|tsx?)$/;
const NAMED_EXPORT = (n) => new RegExp(`export\\s+(?:declare\\s+)?(?:async\\s+)?(?:function\\*?|class|const|let|var|interface|type|enum)\\s+${esc(n)}\\b` +
  `|export\\s*\\{[^}]*\\b(?:\\w+\\s+as\\s+)?${esc(n)}\\b[^}]*\\}|(?:module\\.)?exports\\.${esc(n)}\\s*=|module\\.exports\\s*=\\s*\\{[^}]*\\b${esc(n)}\\b`);

/**
 * Names the task needs as named exports: what its acceptance checks call directly (sanchalak imports them to run
 * the check) and what it explicitly says to export ("exporting `toQuery(params)`"). Methods (`keys()`) aren't.
 */
export function exportNames(section, checkExprs = []) {
  const out = new Set();
  for (const e of checkExprs) { const m = e.match(/^(?:new\s+)?([A-Za-z_$][\w$]*)\s*\(/); if (m) out.add(m[1]); }
  for (const m of String(section || '').matchAll(/export(?:s|ing|ed)?\s+(?:a\s+|an\s+|the\s+)?(?:(?:async|function|class|const)\s+)?`(?:(?:new|class|async|function|const)\s+)*([A-Za-z_$][\w$]*)/gi)) out.add(m[1]);
  // `default` is the keyword of `export default`, not a name an import could ask for
  const keywords = new Set(['async', 'await', 'function', 'default', 'class', 'const', 'let', 'var', 'new', 'return', 'export', 'import']);
  return [...out].filter((n) => n.length >= 3 && !keywords.has(n) && !(n in globalThis));
}

/**
 * Of those names, the ones no JavaScript/TypeScript file exports by name (an `export default` doesn't count:
 * `import { slugify }` would still fail). Only for JS/TS tasks; other languages keep the "defined" check.
 */
export function unexported(work, section, taskFiles, checkExprs = []) {
  if (!taskFiles.some((f) => JS_FILE.test(f))) return [];
  const names = exportNames(section, checkExprs);
  if (!names.length) return [];
  let files = [];
  try { files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: work, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32 << 20 }).toString().split('\n').filter(Boolean); } catch { return []; }
  const code = [...new Set([...taskFiles.filter((f) => JS_FILE.test(f)), ...files.filter((f) => JS_FILE.test(f) && !/(^|\/)(node_modules|dist|build|coverage)\//.test(f))])];
  const left = new Set(names);
  for (const f of code) {
    if (!left.size) break;
    let text; try { const st = fs.statSync(path.join(work, f)); if (st.size > 500_000) continue; text = fs.readFileSync(path.join(work, f), 'utf8'); } catch { continue; }
    for (const n of [...left]) if (text.includes(n) && NAMED_EXPORT(n).test(text)) left.delete(n);
  }
  return [...left];
}
