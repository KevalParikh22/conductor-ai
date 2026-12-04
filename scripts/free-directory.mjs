// Development only (scripts/ is not published): finds free AI providers listed on freeairouter.com and writes them as
// candidates (data/free-candidates.json). Facts only, never the site's text; a person checks each one on the provider's
// own page before it goes into src/data/free-directory.json. See docs/plan/phase2-step3b-directory.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG } from '../src/catalog.js';

const ORIGIN = 'https://freeairouter.com';
const USER_AGENT = 'sanchalak-directory/1 (+https://github.com/KevalParikh22/conductor-ai)';
const root = fileURLToPath(new URL('..', import.meta.url));

export function parseSitemap(xml) {
  const pages = new Set();
  for (const [, raw] of xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)) {
    let url;
    try { url = new URL(raw.trim()); } catch { continue; }
    if (url.origin !== ORIGIN || !/^\/s\/[^/]+\/?$/.test(url.pathname)) continue;
    const domain = url.pathname.split('/')[2];
    if (domain && domain !== 'zh') pages.add(`${ORIGIN}/s/${domain}`);
  }
  return [...pages].sort();
}

function field(html, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<span\\b[^>]*class=["'][^"']*\\bflabel\\b[^"']*["'][^>]*>\\s*${escaped}\\s*<\\/span>\\s*<span\\b[^>]*class=["'][^"']*\\bfval\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/span>`, 'i'));
  return match?.[1].replace(/<[^>]*>/g, '').trim() ?? null;
}

function normaliseType(value) {
  const text = value.toLowerCase();
  if (text.startsWith('official')) return 'official';
  if (text.startsWith('commercial aggregator')) return 'aggregator';
  if (text.includes('relay')) return 'relay';
  if (text.includes('product')) return 'product';
  if (text.startsWith('high-risk')) return 'high-risk';
  return 'other';
}

export function parsePage(html, pageUrl) {
  const rawType = field(html, 'Type');
  if (rawType === null) return null;
  // a page has several JSON-LD blocks (review, breadcrumbs, FAQ): the review names the provider's own site
  let jsonLd = {};
  for (const [, text] of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(text); if (j?.itemReviewed) { jsonLd = j; break; } } catch { /* not JSON: try the next block */ }
  }
  let domain;
  try { domain = new URL(pageUrl).pathname.split('/').filter(Boolean).at(-1) ?? ''; } catch { domain = ''; }
  return {
    domain,
    url: typeof jsonLd.itemReviewed?.url === 'string' ? jsonLd.itemReviewed.url : null,
    type: normaliseType(rawType),
    status: field(html, 'Status'),
    risk: field(html, 'Risk level'),
    rating: jsonLd.reviewRating?.ratingValue ?? null,
    source: pageUrl,
  };
}

function registrableDomain(url) {
  try {
    const labels = new URL(url).hostname.toLowerCase().split('.');
    return labels.slice(-2).join('.');
  } catch { return ''; }
}

function catalogIdFor(url, catalog) {
  const domain = registrableDomain(url);
  if (!domain) return null;
  for (const [id, entry] of Object.entries(catalog)) {
    for (const key of ['baseUrl', 'keyUrl', 'docsUrl']) {
      if (entry[key] && registrableDomain(entry[key]) === domain) return id;
    }
  }
  return null;
}

export function candidates(pages, catalog) {
  const kept = pages
    .filter((page) => ['official', 'aggregator'].includes(page.type) && /^up$/i.test(page.status ?? '') && !/high/i.test(page.risk ?? ''))
    .map((page) => ({ ...page, catalogId: catalogIdFor(page.url, catalog) }))
    .sort((a, b) => Number(a.catalogId !== null) - Number(b.catalogId !== null) || a.domain.localeCompare(b.domain));
  const byType = {};
  for (const page of pages) byType[page.type] = (byType[page.type] ?? 0) + 1;
  return { generatedAt: new Date().toISOString(), source: ORIGIN, counts: { pages: pages.length, byType }, candidates: kept };
}

async function request(url) {
  const response = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function run() {
  const args = process.argv.slice(2);
  let max = Infinity;
  const maxIndex = args.indexOf('--max');
  if (maxIndex >= 0) {
    max = Number(args[maxIndex + 1]);
    if (!Number.isInteger(max) || max < 0) throw new Error('--max requires a non-negative integer');
  }
  let sitemap;
  try { sitemap = await request(`${ORIGIN}/sitemap.xml`); }
  catch (error) { console.error(`Failed to fetch sitemap: ${error.message}`); process.exitCode = 1; return; }
  const urls = parseSitemap(sitemap).slice(0, max);
  const cacheDir = path.join(root, '.cache/free-directory');
  fs.mkdirSync(cacheDir, { recursive: true });
  const pages = [];
  let fetched = 0;
  for (let i = 0; i < urls.length; i++) {
    const pageUrl = urls[i];
    const file = path.join(cacheDir, `${encodeURIComponent(new URL(pageUrl).pathname.split('/').at(-1))}.html`);
    let html;
    try {
      if (fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < 6 * 24 * 60 * 60 * 1000) html = fs.readFileSync(file, 'utf8');
      else {
        if (fetched++) await delay(2000); // polite: one request every 2 seconds; cached pages cost the site nothing
        html = await request(pageUrl); fs.writeFileSync(file, html);
      }
      const parsed = parsePage(html, pageUrl);
      if (parsed) pages.push(parsed);
    } catch (error) { console.warn(`Skipping ${pageUrl}: ${error.message}`); }
  }
  const result = candidates(pages, CATALOG);
  fs.mkdirSync(path.join(root, 'data'), { recursive: true });
  fs.writeFileSync(path.join(root, 'data/free-candidates.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result.counts));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
