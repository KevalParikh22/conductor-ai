import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSitemap, parsePage, candidates } from '../scripts/free-directory.mjs';
import { CATALOG } from '../src/catalog.js';

const fixture = (name) => fs.readFileSync(new URL(`./fixtures/freeairouter/${name}`, import.meta.url), 'utf8');
const officialHtml = fixture('page-official.html');

test('parseSitemap filters, de-duplicates and sorts provider page URLs', () => {
  assert.deepEqual(parseSitemap(fixture('sitemap.xml')), [
    'https://freeairouter.com/s/alpha.example',
    'https://freeairouter.com/s/zeta.example',
  ]);
});

test('parsePage reads the official type, provider JSON-LD URL and other fields', () => {
  const page = parsePage(officialHtml, 'https://freeairouter.com/s/groq.com');
  assert.equal(page.type, 'official');
  assert.equal(page.url, 'https://console.groq.com');
  assert.equal(page.domain, 'groq.com');
  assert.equal(page.status, 'Up');
  assert.equal(page.risk, 'Low');
  assert.equal(page.rating, 4.5);
});

test('parsePage normalises every directory type and returns null without Type', () => {
  for (const [label, expected] of [
    ['Official API', 'official'], ['Commercial aggregator', 'aggregator'], ['Community relay', 'relay'],
    ['Developer product', 'product'], ['High-risk service', 'high-risk'], ['Unclassified service', 'other'],
  ]) {
    const html = `<span class="flabel">Type</span><span class="fval">${label}</span>`;
    assert.equal(parsePage(html, 'https://freeairouter.com/s/example.com').type, expected, label);
  }
  assert.equal(parsePage('<html><body>No labelled type</body></html>', 'https://freeairouter.com/s/example.com'), null);
});

test('candidates filters unsafe and down pages, matches catalog domain and sorts', () => {
  const entries = [
    { domain: 'groq.com', url: 'https://console.groq.com', type: 'official', status: 'Up', risk: 'Low' },
    { domain: 'aaa.example', url: 'https://api.aaa.example', type: 'aggregator', status: 'up', risk: 'Low' },
    { domain: 'relay.example', url: 'https://relay.example', type: 'relay', status: 'Up', risk: 'Low' },
    { domain: 'product.example', url: 'https://product.example', type: 'product', status: 'Up', risk: 'Low' },
    { domain: 'risk.example', url: 'https://risk.example', type: 'official', status: 'Up', risk: 'High risk' },
    { domain: 'down.example', url: 'https://down.example', type: 'official', status: 'Down', risk: 'Low' },
  ];
  const result = candidates(entries, CATALOG);
  assert.deepEqual(result.candidates.map(({ domain, catalogId }) => [domain, catalogId]), [['aaa.example', null], ['groq.com', 'groq']]);
  assert.equal(result.counts.pages, 6);
  assert.deepEqual(result.counts.byType, { official: 3, aggregator: 1, relay: 1, product: 1 });
});

test('the provider URL comes from the review block even when another JSON-LD block is first', async () => {
  const { parsePage } = await import('../scripts/free-directory.mjs');
  const html = `<script type="application/ld+json">{"@type":"BreadcrumbList"}</script><script type="application/ld+json">not json</script>
<script type="application/ld+json">{"@type":"Review","itemReviewed":{"url":"https://example.ai"},"reviewRating":{"ratingValue":4}}</script>
<div><span class="flabel">Type</span><span class="fval">Official (free tier)</span></div><div><span class="flabel">Status</span><span class="fval">Up</span></div>`;
  const p = parsePage(html, 'https://freeairouter.com/s/example.ai');
  assert.equal(p.url, 'https://example.ai');
  assert.equal(p.rating, 4);
  assert.equal(p.type, 'official');
});
