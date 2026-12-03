// The Sanchalak website. A static site on GitHub Pages: https://kevalparikh22.github.io/conductor-ai/ until the
// repository is renamed (then set SITE_BASE=/sanchalak) or a custom domain is pointed at it (then SITE_BASE=/).
import { defineConfig } from 'astro/config';
import doclinks from './src/lib/doclinks.mjs';

export default defineConfig({
  site: process.env.SITE_URL || 'https://kevalparikh22.github.io',
  base: process.env.SITE_BASE ?? '/conductor-ai',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  markdown: { remarkPlugins: [[doclinks, { base: process.env.SITE_BASE ?? '/conductor-ai' }]] },
});
