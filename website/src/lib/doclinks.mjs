import path from 'node:path';

const repository = 'https://github.com/KevalParikh22/conductor-ai';

export default function doclinks({ base = '/conductor-ai' } = {}) {
  const siteBase = `${base.replace(/\/$/, '')}/`;

  return (tree, file) => {
    const source = file.history?.[0];
    if (!source) return;
    const sourceDirectory = path.dirname(source);

    function visit(node) {
      if (node.type === 'link' && typeof node.url === 'string') {
        const parts = node.url.split(/(?=[?#])/);
        const pathname = parts[0];
        const suffix = parts.slice(1).join('');
        if (!pathname || /^(?:[a-z]+:|\/\/|#)/i.test(pathname)) return;

        let target;
        try {
          target = path.resolve(sourceDirectory, decodeURIComponent(pathname));
        } catch {
          return;
        }
        // the repository's docs/ folder: up the path from a file inside it (docs/, docs/providers/), or next to a
        // file at the repository root (CHANGELOG.md links to docs/GUIDE.md)
        const segments = sourceDirectory.split(path.sep);
        const at = segments.lastIndexOf('docs');
        const docsRoot = at >= 0 ? segments.slice(0, at + 1).join(path.sep) || path.sep : path.join(sourceDirectory, 'docs');
        const relative = path.relative(docsRoot, target).split(path.sep).join('/');
        const isDocsFile = !relative.startsWith('../') && relative.toLowerCase().endsWith('.md');
        if (isDocsFile) {
          const slug = relative.replace(/\.md$/i, '').toLowerCase();
          node.url = `${siteBase}docs/${slug}/${suffix}`;
        } else {
          // anything else in the repository (README.md, scripts, examples, workflow files, folders) is on GitHub
          const repoPath = path.relative(path.dirname(docsRoot), target).split(path.sep).join('/');
          node.url = `${repository}/${pathname.endsWith('/') ? 'tree' : 'blob'}/phase2/${repoPath}${suffix}`;
        }
      }
      if (node.children) node.children.forEach(visit);
    }

    visit(tree);
  };
}
