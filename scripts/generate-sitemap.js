import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXPORT_GUIDES } from '../src/data/exportGuides.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const BASE_URL = 'https://www.4coreexim.com';

function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

function loadEnvVars() {
  const envPath = path.join(ROOT, '.env');
  const vars = { ...process.env };
  if (!fs.existsSync(envPath)) return vars;
  const raw = fs.readFileSync(envPath, 'utf8');
  raw.split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) return;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!vars[key]) vars[key] = val;
  });
  return vars;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function urlEntry(loc, priority, changefreq, lastmod) {
  return [
    '  <url>',
    `    <loc>${escapeXml(loc)}</loc>`,
    lastmod ? `    <lastmod>${lastmod}</lastmod>` : null,
    `    <changefreq>${changefreq}</changefreq>`,
    `    <priority>${priority}</priority>`,
    '  </url>'
  ].filter(Boolean).join('\n');
}

async function fetchLiveSupabaseData(env) {
  const url = env.VITE_SUPABASE_URL?.trim();
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !key || url.includes('your-project-id')) return null;

  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    Accept: 'application/json'
  };

  const catRes = await fetch(
    `${url}/rest/v1/categories?is_active=eq.true&select=id,updated_at&order=sort_order.asc`,
    { headers }
  );
  if (!catRes.ok) {
    throw new Error(`Supabase categories REST status ${catRes.status}`);
  }
  const categories = await catRes.json();

  // Paginate products in 1,000-row chunks (PostgREST default max-rows is 1,000)
  const PAGE_SIZE = 1000;
  const products = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const prodRes = await fetch(
      `${url}/rest/v1/products?is_active=eq.true&select=id,category_id,updated_at&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
      { headers: { ...headers, Range: `${offset}-${offset + PAGE_SIZE - 1}` } }
    );
    if (!prodRes.ok) {
      throw new Error(`Supabase products REST status ${prodRes.status} at offset ${offset}`);
    }
    const batch = await prodRes.json();
    products.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  return {
    categories,
    products,
    source: 'supabase'
  };
}

async function main() {
  const today = new Date().toISOString().slice(0, 10);
  const env = loadEnvVars();

  let categories;
  let products;
  let source = 'json-fallback';

  try {
    const live = await fetchLiveSupabaseData(env);
    if (live && live.products.length > 0) {
      categories = live.categories;
      products = live.products;
      source = live.source;
    }
  } catch (err) {
    console.warn(`[sitemap] Supabase fetch skipped (${err.message}); using local JSON fallback.`);
  }

  if (!categories || !products) {
    categories = readJson('src/data/categories.json').map((c) => ({ id: c.id }));
    products = readJson('src/data/products.json')
      .filter((p) => p.isActive !== false)
      .map((p) => ({ id: p.id, category_id: p.category }));
  }

  // Only include categories that have at least 1 active product (no empty thin pages)
  const counts = {};
  products.forEach((p) => {
    const catId = p.category_id || p.category;
    if (catId) counts[catId] = (counts[catId] || 0) + 1;
  });
  const populatedCategories = categories.filter((c) => (counts[c.id] || 0) > 0);

  const staticRoutes = [
    { path: '/', priority: '1.0', changefreq: 'weekly' },
    { path: '/catalog', priority: '0.9', changefreq: 'daily' },
    { path: '/guides', priority: '0.85', changefreq: 'weekly' },
    { path: '/compliance', priority: '0.8', changefreq: 'monthly' },
    { path: '/contact', priority: '0.8', changefreq: 'monthly' },
    { path: '/about', priority: '0.7', changefreq: 'monthly' },
    { path: '/terms', priority: '0.3', changefreq: 'yearly' },
    { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
  ];

  const seen = new Set();
  const entries = [];
  const add = (loc, priority, changefreq, lastmod) => {
    if (seen.has(loc)) return;
    seen.add(loc);
    entries.push(urlEntry(loc, priority, changefreq, lastmod));
  };

  staticRoutes.forEach((r) => add(`${BASE_URL}${r.path}`, r.priority, r.changefreq, today));
  populatedCategories.forEach((c) => {
    const mod = c.updated_at ? String(c.updated_at).slice(0, 10) : today;
    add(`${BASE_URL}/catalog/${c.id}`, '0.8', 'weekly', mod);
  });
  EXPORT_GUIDES.forEach((g) => {
    add(`${BASE_URL}/guides/${g.slug}`, '0.75', 'monthly', g.updatedAt || today);
  });
  products.forEach((p) => {
    const mod = p.updated_at ? String(p.updated_at).slice(0, 10) : today;
    add(`${BASE_URL}/product/${p.id}`, '0.7', 'weekly', mod);
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    ''
  ].join('\n');

  const outPath = path.join(ROOT, 'public', 'sitemap.xml');
  fs.writeFileSync(outPath, xml, 'utf8');
  console.log(
    `[sitemap] Generated ${outPath} (${source}) with ${entries.length} URLs (${staticRoutes.length} static, ${populatedCategories.length}/${categories.length} populated categories, ${EXPORT_GUIDES.length} guides, ${products.length} products).`
  );
}

main();
