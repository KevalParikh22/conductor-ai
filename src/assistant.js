import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { CATALOG } from './catalog.js';
import { runProvider } from './providers.js';
import { statusData } from './status.js';
import { listRuns, readRun } from './runs.js';

export const SAFE_STEPS = Object.freeze(new Set(['doctor', 'status', 'providers', 'quota', 'free', 'catalog', 'runs', 'setup', 'local', 'init', 'verify', 'models', 'cooldown', 'retry', 'lessons', 'skills', 'rules', 'guard']));

const SECRET_NAME = /key|token|secret|password|auth|cookie|header|credential/i;
const SECRET_TEXT = /(?:\bsk-[A-Za-z0-9_-]{3,}\b|\bBearer\s+[A-Za-z0-9._~+/-]+=*|\b(?:ghp_|gho_|github_pat_|xox[bp]-)[A-Za-z0-9_-]+\b|[A-Za-z0-9_\-+/=]{32,})/gi;

function secretValues(cfg) {
  const values = new Set();
  const walk = (v, key = '') => {
    if (v == null) return;
    if (typeof v === 'string') {
      if (SECRET_NAME.test(key) && !['apiKeyEnv', 'keyUrl'].includes(key) && v) values.add(v);
      return;
    }
    if (Array.isArray(v)) return v.forEach((x) => walk(x, key));
    if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(cfg);
  for (const [k, v] of Object.entries(process.env)) if (SECRET_NAME.test(k) && v) values.add(v);
  for (const p of Object.values(cfg?.providers || {})) {
    if (p?.apiKeyEnv && process.env[p.apiKeyEnv]) values.add(process.env[p.apiKeyEnv]);
  }
  return [...values].sort((a, b) => b.length - a.length);
}

export function redactConfig(cfg) {
  const clone = structuredClone(cfg ?? {});
  const walk = (v, key = '') => {
    if (!v || typeof v !== 'object') return;
    for (const k of Object.keys(v)) {
      if (SECRET_NAME.test(k) && !['apiKeyEnv', 'keyUrl'].includes(k)) v[k] = typeof v[k] === 'object' && v[k] !== null ? walk(v[k], k) : '[redacted]';
      else if (v[k] && typeof v[k] === 'object') walk(v[k], k);
    }
    return v;
  };
  return walk(clone) || clone;
}

export function redactText(s) {
  return String(s ?? '').replace(SECRET_TEXT, '[redacted]');
}

export function guideSections(question, text) {
  const words = (s) => new Set((String(s || '').toLowerCase().match(/[a-z]{3,}/g) || []));
  const q = words(question);
  const sections = String(text || '').split(/(?=^##\s)/m).filter((s) => /^##\s/.test(s));
  return sections.map((section, index) => ({ section, index, score: [...words(section)].filter((w) => q.has(w)).length }))
    .sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 3).map((x) => x.section.trim()).join('\n\n');
}

export function buildContext({ question, cfg, root, guideText = '', runs = [] }) {
  const safeValues = secretValues(cfg);
  const cleanText = (s) => safeValues.reduce((out, value) => out.split(value).join('[redacted]'), redactText(s));
  const system = 'Answer for this user’s setup in plain short steps. Only suggest sanchalak commands. At most one RUN: line. Say when unsure.';
  const setup = cleanText(JSON.stringify(redactConfig(cfg), null, 2));
  const guides = cleanText(guideSections(question, guideText));
  let status = '{}';
  try { status = cleanText(JSON.stringify(redactConfig(statusData(cfg)), null, 2)); } catch { /* incomplete test or setup config */ }
  const latest = runs[0];
  const runContext = latest ? `\n\nLatest run:\n${cleanText(JSON.stringify({ role: latest.role, task: latest.task, status: latest.status || latest.state, reason: latest.reason || latest.attempts?.at(-1)?.reason || null, report: latest.report || null }, null, 2))}` : '';
  let prompt = `Question: ${cleanText(question)}\n\nProject: ${cleanText(root || process.cwd())}\n\nSetup:\n${setup}\n\nStatus:\n${status}${runContext}${guides ? `\n\nRelevant guide sections:\n${guides}` : ''}`;
  if (prompt.length > 24_000) {
    const fixed = `Question: ${cleanText(question)}\n\nProject: ${cleanText(root || process.cwd())}\n\nSetup:\n${setup}\n\nStatus:\n${status}`;
    const other = runContext.slice(0, Math.max(0, 24_000 - fixed.length));
    const guideRoom = Math.max(0, 24_000 - fixed.length - other.length);
    prompt = `${fixed}${other}${guides && guideRoom ? `\n\nRelevant guide sections:\n${guides.slice(0, guideRoom)}` : ''}`.slice(0, 24_000);
  }
  return { system: cleanText(system), prompt };
}

/** API routes that can answer, models that don't train on prompts first, otherwise in chain order. */
export function routesFor(chain) {
  const usable = (chain || []).filter((c) => c?.p && !c.skip && c.p.type !== 'cli');
  const noTrain = (c) => CATALOG[c.p.catalog]?.trains === false;
  return [...usable.filter(noTrain), ...usable.filter((c) => !noTrain(c))];
}

export function pickRoute(cfg, chain) {
  return routesFor(chain)[0] || null;
}

export function parseStep(reply) {
  const text = String(reply || '');
  const lines = text.split(/\r?\n/);
  const runs = lines.filter((line) => /^\s*RUN:/i.test(line));
  const answer = lines.filter((line) => !/^\s*RUN:/i.test(line)).join('\n').trim();
  if (!runs.length) return { answer, step: null };
  if (runs.length > 1) return { answer, step: null, refused: 'Only one RUN: command is allowed.' };
  const command = runs[0].replace(/^\s*RUN:\s*/i, '').trim();
  if (/[;&|`$<>\\\n\r]/.test(command)) return { answer, step: null, refused: 'The command contains shell syntax that is not allowed.' };
  if (!command.startsWith('sanchalak ')) return { answer, step: null, refused: 'That command is not in the safe sanchalak command list.' };
  const args = command.slice('sanchalak '.length).trim().split(/\s+/);
  if (!SAFE_STEPS.has(args[0])) return { answer, step: null, refused: 'That command is not in the safe sanchalak command list.' };
  return { answer, step: args };
}

export async function askAssistant({ question, cfg, root, run = runProvider, chain }) {
  const routes = routesFor(chain);
  if (!routes.length) return { answer: '', step: null, provider: null, errors: ['no API provider in the ask role is ready'] };
  const guideUrl = new URL('../docs/GUIDE.md', import.meta.url);
  const guideText = fs.existsSync(guideUrl) ? fs.readFileSync(guideUrl, 'utf8') : '';
  let runs = [];
  if (/fail|error|why|broke|stuck|run/i.test(question || '')) {
    runs = listRuns(root || process.cwd(), { limit: 1 });
    if (runs[0]) {
      const full = readRun(root || process.cwd(), runs[0].id);
      const summary = full?.summary || {};
      let report = '';
      if (summary.report) { try { report = fs.readFileSync(path.resolve(root || process.cwd(), summary.report), 'utf8').split(/\r?\n/).slice(-40).join('\n'); } catch { /* report unavailable */ } }
      runs[0] = { ...runs[0], role: summary.role || runs[0].role, task: summary.task || runs[0].task, status: summary.status || runs[0].status, reason: summary.reason || summary.attempts?.at(-1)?.reason, report };
    }
  }
  const { system, prompt } = buildContext({ question, cfg, root, guideText, runs });
  // a route that fails (no key, quota, error page) passes the question on; its error text is never shown as an answer
  const errors = [];
  for (const route of routes) {
    const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sanchalak-assistant-'));
    let result;
    try { result = await run(route.name, route.p, { mode: 'read', prompt, system, cwd: root || process.cwd(), runDir, quotaRe: /quota|rate.?limit|429/i }); }
    catch (error) { result = { ok: false, reason: error?.message || String(error) }; }
    finally { fs.rmSync(runDir, { recursive: true, force: true }); }
    if (result?.ok === false || !String(result?.text || '').trim()) { errors.push(`${route.name}: ${redactText(result?.reason || 'empty answer')}`); continue; }
    const parsed = parseStep(result.text);
    return { answer: parsed.answer, step: parsed.step, ...(parsed.refused ? { refused: parsed.refused } : {}), provider: route.name, errors };
  }
  return { answer: '', step: null, provider: null, errors };
}

