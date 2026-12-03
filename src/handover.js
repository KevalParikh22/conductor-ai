// G7: a worker that stops part-way (quota, rate limit, timeout, went silent) hands its edits to the next attempt,
// with a short note, instead of the next one starting over. Broken or very large edits are not handed on: the next
// attempt starts fresh, as before.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { compactDiff } from './diffview.js';

const NOTE_DIFF = 6000, NOTE_LINES = 20, NOTE_TAIL = 2000;

/** Did the attempt stop part-way, so its edits may be worth keeping? (Not: a wrong answer, a refusal, auth.) */
export const isPartWay = (reason) => /quota|rate.?limit|\b429\b|timeout|timed out|silent|idle|stall/i.test(String(reason || '')) && !/every model is cooling down/i.test(String(reason || ''));

/** Changed paths in the work tree, new files included (git status --porcelain). */
export function changedFiles(work) {
  let out = '';
  try { out = execFileSync('git', ['-c', 'core.fsmonitor=false', 'status', '--porcelain', '--untracked-files=all'], { cwd: work, encoding: 'utf8' }); } catch { return []; }
  return out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, ''));
}

/** Why these edits can't be continued ([] = they can): syntax errors, unparsable JSON, conflict markers. */
export function brokenEdits(work, files) {
  const why = [];
  for (const f of files) {
    const abs = path.join(work, f);
    let text;
    try { if (!fs.statSync(abs).isFile()) continue; text = fs.readFileSync(abs, 'utf8'); } catch { continue; } // deleted
    if (/^(<{7}|>{7}) /m.test(text)) { why.push(`${f} has a conflict marker`); continue; }
    if (/\.json$/i.test(f)) { try { JSON.parse(text); } catch { why.push(`${f} is not valid JSON`); } continue; }
    if (/\.(m?js|cjs)$/i.test(f)) {
      // the text on stdin, as a module and as CommonJS: Node 22's `node --check file.js` lets a syntax error pass
      // when the file also uses `export` (its module detection skips the check)
      const parses = (type) => { try { execFileSync(process.execPath, [`--input-type=${type}`, '--check'], { input: text, stdio: ['pipe', 'pipe', 'pipe'] }); return true; } catch { return false; } };
      if (!parses('module') && !parses('commonjs')) why.push(`${f} has a syntax error`);
    }
  }
  return why;
}

const lastLines = (text) => String(text || '').split('\n').map((l) => l.trimEnd()).filter(Boolean).slice(-NOTE_LINES).join('\n').slice(-NOTE_TAIL);

/** → { ok: true, note, files } or { ok: false, why }. */
export function prepareHandover({ work, base = 'HEAD', provider, reason, output = '', maxBytes = 40000 }) {
  const files = changedFiles(work);
  if (!files.length) return { ok: false, why: 'nothing to hand over' };
  const broken = brokenEdits(work, files);
  if (broken.length) return { ok: false, why: broken.join('; ') };
  let diff;
  try { diff = compactDiff(work, { base }); } catch (e) { return { ok: false, why: `no diff: ${e.message}` }; }
  if (diff.empty) return { ok: false, why: 'nothing to hand over' };
  const size = diff.fullChars ?? diff.text.length; // the whole change: the compact text is cut per file
  if (size > maxBytes) return { ok: false, why: `the edits are too large to continue (${Math.round(size / 1000)} KB diff, limit ${Math.round(maxBytes / 1000)} KB)` };
  const capped = diff.text.length > NOTE_DIFF ? `${diff.text.slice(0, NOTE_DIFF)}\n… (diff cut at ${NOTE_DIFF} characters)` : diff.text;
  const tail = lastLines(output);
  const note = [
    '## Continue from a previous worker',
    `${provider} stopped part-way (${reason}). Its changes are already in your working copy; keep what is right and finish the task. Do not start over.`,
    `Changed files: ${files.join(', ')}`,
    'Its diff so far (capped):', '```diff', capped, '```',
    ...(tail ? ['Its last lines:', '```', tail, '```'] : []),
  ].join('\n');
  return { ok: true, note, files };
}
