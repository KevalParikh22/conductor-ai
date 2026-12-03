import { repoMap } from './context.js';
import { isProtected } from './files.js';

/** Remove controller and generic team instructions that chat workers do not need. */
export function workerAgentsMd(text) {
  let out = String(text || '');
  for (const [start, end] of [
    ['<!-- sanchalak:start -->', '<!-- sanchalak:end -->'],
    ['<!-- sanchalak:rules:start -->', '<!-- sanchalak:rules:end -->'],
  ]) {
    const re = new RegExp(`${start.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${end.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`, 'g');
    out = out.replace(re, '');
  }
  return out.split('\n').every((line) => !line.trim() || /^#{1,6}\s/.test(line)) ? '' : out;
}

/** Drop project-map entries whose complete file contents are already in the prompt. */
export function mapWithout(map, files) {
  const excluded = new Set(files.map((f) => String(f).replace(/^\.\//, '')));
  return String(map || '').split('\n').flatMap((line) => {
    const match = line.match(/^([^:]+):/);
    if (match && excluded.has(match[1])) return [];
    if (line.startsWith('other files: ')) {
      const tail = line.slice('other files: '.length);
      if (/^\d+ \(not listed\)$/.test(tail)) return [line];
      const kept = tail.split(', ').filter((f) => !excluded.has(f));
      return kept.length ? [`other files: ${kept.join(', ')}`] : [];
    }
    return [line];
  }).join('\n');
}

/** Trim trailing whitespace and repeated blank lines outside fenced code blocks. */
export function squeeze(text) {
  let fenced = false;
  let blanks = 0;
  return String(text || '').split('\n').map((line) => {
    const fence = line.match(/^\s*(```+|~~~+)/);
    if (fence) { fenced = !fenced; blanks = 0; return line.trimEnd(); }
    if (fenced) return line.trimEnd();
    line = line.trimEnd();
    if (!line) return ++blanks <= 1 ? '' : null;
    blanks = 0;
    return line;
  }).filter((line) => line !== null).join('\n');
}
const wordsIn = (text) => String(text).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z0-9_$]{4,}/g) || [];

/** Suggest existing project files for a short task that does not name any files. */
// plan field labels and values every task has: matching on them would pick src/build.js for any build task
const PLAN_WORDS = new Set(['role', 'build', 'test', 'docs', 'review', 'status', 'todo', 'done', 'provider', 'files', 'steps', 'step', 'acceptance', 'verify', 'depends', 'node', 'pass', 'passes', 'task']);

export function thinTaskFiles(root, body, { max = 3, protectedPaths = [] } = {}) {
  const text = String(body || '');
  if (text.length >= 600) return [];
  // the task's own words: no field labels (**role:**), no `- **eta:** 1h` lines
  const prose = text.split('\n').filter((l) => !/^\s*-\s*\*\*(role|provider|status|eta|depends on|files|verify)(:\*\*|\*\*:)/i.test(l)).join('\n').replace(/\*\*[a-z ]+:\*\*/gi, ' ');
  const words = new Set(wordsIn(prose).filter((w) => !PLAN_WORDS.has(w)));
  if (!words.size) return [];
  const map = repoMap(root, { budget: 1 << 20, maxFiles: 400 });
  const ranked = [];
  for (const line of map.split('\n')) {
    const match = line.match(/^([^:]+):\s*(.*)$/);
    if (!match || match[1] === 'other files' || match[1].startsWith('…') || isProtected(match[1], protectedPaths)) continue;
    const file = match[1];
    let score = 0;
    for (const word of new Set(wordsIn(`${file} ${match[2]}`))) if (words.has(word)) score++;
    if (score >= 2) ranked.push({ file, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, Math.max(0, Math.min(3, Number.isFinite(max) ? Math.floor(max) : 3))).map((x) => x.file);
}
