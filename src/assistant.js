import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { CATALOG } from './catalog.js';
import { runProvider } from './providers.js';

export const SAFE_STEPS = Object.freeze([
  /^sanchalak doctor(?: --live)?$/,
  /^sanchalak status$/,
  /^sanchalak providers$/,
]);

const SECRET_NAME = /(?:api.?key|authorization|secret|token|password|credential)/i;
const SECRET_TEXT = /\b(?:sk-[A-Za-z0-9_-]{3,}|Bearer\s+[A-Za-z0-9._~+/-]+=*)\b/gi;

function secretValues(cfg) {
  const values = new Set();
  const walk = (v, key = '') => {
    if (v == null) return;
    if (typeof v === 'string') {
      if (SECRET_NAME.test(key) && v) values.add(v);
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
      if (SECRET_NAME.test(k)) v[k] = typeof v[k] === 'object' && v[k] !== null ? walk(v[k], k) : '[redacted]';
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

export function buildContext({ question, cfg, root, guideText = '' }) {
  const safeValues = secretValues(cfg);
  const cleanText = (s) => safeValues.reduce((out, value) => out.split(value).join('[redacted]'), redactText(s));
  const system = 'Answer for this user’s setup in plain short steps. Only suggest sanchalak commands. At most one RUN: line. Say when unsure.';
  const setup = cleanText(JSON.stringify(redactConfig(cfg), null, 2));
  const guides = cleanText(guideSections(question, guideText));
  const prompt = `Question: ${cleanText(question)}\n\nProject: ${cleanText(root || process.cwd())}\n\nSetup:\n${setup}${guides ? `\n\nRelevant guide sections:\n${guides}` : ''}`;
  return { system: cleanText(system), prompt };
}

export function pickRoute(cfg, chain) {
  const usable = (chain || []).filter((c) => c?.p && !c.skip && c.p.type !== 'cli');
  return usable.find((c) => CATALOG[c.p.catalog]?.trains === false) || usable[0] || null;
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
  if (!SAFE_STEPS.some((rule) => rule.test(command))) return { answer, step: null, refused: 'That command is not in the safe sanchalak command list.' };
  return { answer, step: command.split(/\s+/) };
}

export async function askAssistant({ question, cfg, root, run = runProvider, chain }) {
  const route = pickRoute(cfg, chain);
  if (!route) return { answer: 'I’m unsure which available provider can answer this. Check your setup with `sanchalak doctor`.', step: null, provider: null };
  const { system, prompt } = buildContext({ question, cfg, root });
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sanchalak-assistant-'));
  const result = await run(route.name, route.p, { mode: 'read', prompt, system, cwd: root || process.cwd(), runDir, quotaRe: /quota|rate.?limit|429/i });
  const parsed = parseStep(result?.text || '');
  return { answer: parsed.answer || (result?.reason ? `I’m unsure: ${redactText(result.reason)}` : ''), step: parsed.step, ...(parsed.refused ? { refused: parsed.refused } : {}), provider: route.name };
}
