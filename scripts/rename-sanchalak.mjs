#!/usr/bin/env node
// One-off, development only: rename conductor-ai to Sanchalak in every tracked text file
// (docs/plan/phase2-rename-sanchalak.md, task R0). Back-compat for the old names is added by hand afterwards
// (tasks B1–B4), reading src/brand.js, which this script never touches.
// Run: node scripts/rename-sanchalak.mjs [--dry]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dry = process.argv.includes('--dry');
const SKIP = [/^bench\//, /^evals\/[^/]+\/(repo|solution|mutants)\//, /^src\/brand\.js$/, /^scripts\/rename-sanchalak\.mjs$/, /^docs\/plan\//,
  /\.(png|jpg|jpeg|gif|ico|woff2?|ttf|pdf|zip|gz)$/i, /^package-lock\.json$/];

const GH = /(github\.com\/KevalParikh22\/|github:KevalParikh22\/|KevalParikh22\/)conductor-ai/g;

/** The rename applied to one piece of text (no prose capitalisation). */
export function renameText(t) {
  const keep = [];
  t = t.replace(GH, (m) => { keep.push(m); return `\u0000${keep.length - 1}\u0000`; });
  t = t.replace(/CONDUCTOR_AI_/g, 'SANCHALAK_').replace(/CONDUCTOR_HOME/g, 'SANCHALAK_HOME').replace(/CONDUCTOR_TEST_KEY/g, 'SANCHALAK_TEST_KEY');
  t = t.replace(/conductor_ai_/g, 'sanchalak_');
  t = t.replace(/x-conductor-token/g, 'x-sanchalak-token');
  t = t.replace(/\bconduct-([a-z]+)/g, 'sanchalak-$1');
  t = t.replace(/\bconductor-(reviewer|guard|demo-)/g, 'sanchalak-$1');
  t = t.replace(/conductor-ai/g, 'sanchalak');
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[Number(i)]);
}

/** In Markdown, the product name in running text is "Sanchalak"; code spans and code blocks keep `sanchalak`. */
export function capitaliseProse(md) {
  let fence = false;
  return md.split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return line; }
    if (fence || /^\s{4,}\S/.test(line)) return line;
    return line.split(/(`[^`]*`)/).map((part, i) => (i % 2 ? part
      // not inside paths, URLs, flags or file names: a word on its own, followed by space or punctuation
      : part.replace(/(^|[\s(*"“'])sanchalak(?=[\s.,;:!?)*"”']|$)/g, '$1Sanchalak'))).join('');
  }).join('\n');
}

/** CHANGELOG: only the Unreleased section is renamed; released entries keep the name they shipped with. */
function renameChangelog(t) {
  const at = t.search(/^## \d/m);
  return at < 0 ? capitaliseProse(renameText(t)) : capitaliseProse(renameText(t.slice(0, at))) + t.slice(at);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  let changed = 0;
  for (const f of files) {
    if (SKIP.some((re) => re.test(f))) continue;
    const abs = path.join(root, f);
    let text;
    try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    if (text.includes('\u0000')) continue; // binary
    const next = f === 'CHANGELOG.md' ? renameChangelog(text) : f.endsWith('.md') ? capitaliseProse(renameText(text)) : renameText(text);
    if (next !== text) { changed++; if (!dry) fs.writeFileSync(abs, next); }
  }
  // files whose names carry the old name (CODE_OF_CONDUCT.md is a normal word, not ours)
  const moves = files.filter((f) => !SKIP.some((re) => re.test(f)) && /conductor-ai|(^|\/)conduct-[a-z]+/.test(f))
    .map((f) => [f, renameText(f)]).filter(([a, b]) => a !== b);
  for (const [from, to] of moves) {
    if (dry) continue;
    fs.mkdirSync(path.dirname(path.join(root, to)), { recursive: true });
    execFileSync('git', ['mv', from, to], { cwd: root });
  }
  console.log(`${dry ? 'would change' : 'changed'} ${changed} file(s); ${dry ? 'would move' : 'moved'} ${moves.length}: ${moves.map(([a, b]) => `${a} → ${b}`).join(', ')}`);
}
