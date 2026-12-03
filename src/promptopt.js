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
