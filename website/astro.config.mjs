// The Sanchalak website. A static site on GitHub Pages: https://kevalparikh22.github.io/conductor-ai/ until the
// repository is renamed (then set SITE_BASE=/sanchalak) or a custom domain is pointed at it (then SITE_BASE=/).
import { defineConfig } from 'astro/config';
import doclinks from './src/lib/doclinks.mjs';

// wide markdown tables scroll sideways on phones; tabindex lets keyboard users scroll them too
const focusableTables = () => (tree) => {
  const walk = (node) => {
    if (node.type === 'element' && node.tagName === 'table') node.properties = { ...node.properties, tabIndex: 0 };
    node.children?.forEach(walk);
  };
  walk(tree);
};

export default defineConfig({
  site: process.env.SITE_URL || 'https://kevalparikh22.github.io',
  base: process.env.SITE_BASE ?? '/conductor-ai',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  markdown: {
    // both themes as CSS variables; global.css picks one from the colour scheme
    shikiConfig: { themes: { light: 'github-light-high-contrast', dark: 'github-dark' }, defaultColor: false },
    rehypePlugins: [focusableTables],
    remarkPlugins: [[doclinks, { base: process.env.SITE_BASE ?? '/conductor-ai' }]] },
});
