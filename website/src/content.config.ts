import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';

const docs = defineCollection({
  loader: glob({
    pattern: ['*.md', 'providers/*.md'],
    base: '../docs',
    ignore: ['plan/**', 'internal/**', 'PRODUCT_ENHANCEMENTS.md', 'architecture.md'],
    generateId: ({ entry }) => entry.replace(/\.md$/i, '').toLowerCase(),
  }),
});

const blog = defineCollection({
  loader: glob({
    pattern: '*.md',
    base: './src/content/blog',
  }),
});

export const collections = { docs, blog };
