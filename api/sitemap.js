import fs from 'node:fs';
import path from 'node:path';
import { EXPORT_GUIDES } from '../src/data/exportGuides.js';

const BASE_URL = 'https://www.4coreexim.com';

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

function readJsonFallback(relPath) {
  const full = path.join(process.cwd(), relPath);
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

async function fetchSupabaseCatalog() {
  const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();
  const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseKey || supabaseUrl.includes('your-project-id')) {
    return null;
  }

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
    Accept: 'application/json'
  };

  const catRes = await fetch(
    `${supabaseUrl}/rest/v1/categories?is_active=eq.true&select=id,updated_at&order=sort_order.asc`,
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
      `${supabaseUrl}/rest/v1/products?is_active=eq.true&select=id,category_id,updated_at&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
      { headers: { ...headers, Range: `${offset}-${offset + PAGE_SIZE - 1}` } }
    );
    if (!prodRes.ok) {
      throw new Error(`Supabase products REST status ${prodRes.status} at offset ${offset}`);
    }
    const batch = await prodRes.json();
    products.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }

  return { categories, products };
}

export default async function handler(_req, res) {
  const today = new Date().toISOString().slice(0, 10);

  let categories;
  let products;

  try {
    const live = await fetchSupabaseCatalog();
    if (live && Array.isArray(live.products) && live.products.length > 0) {
      categories = live.categories;
      products = live.products;
    }
  } catch (err) {
    console.warn('[api/sitemap] Falling back to static JSON:', err.message);
  }

  if (!categories || !products) {
    categories = readJsonFallback('src/data/categories.json').map((c) => ({ id: c.id }));
    products = readJsonFallback('src/data/products.json')
      .filter((p) => p.isActive !== false)
      .map((p) => ({ id: p.id, category_id: p.category }));
  }

  // Only include categories that have at least 1 active product
  const counts = {};
  products.forEach((p) => {
    const catId = p.category_id || p.category;
    if (catId) counts[catId] = (counts[catId] || 0) + 1;
  });

  const activeCategories = categories.filter((c) => (counts[c.id] || 0) > 0);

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

  const seenUrls = new Set();
  const entries = [];
  const pushUnique = (loc, priority, changefreq, lastmod) => {
    if (seenUrls.has(loc)) return;
    seenUrls.add(loc);
    entries.push(urlEntry(loc, priority, changefreq, lastmod));
  };

  staticRoutes.forEach((r) => pushUnique(`${BASE_URL}${r.path}`, r.priority, r.changefreq, today));
  activeCategories.forEach((c) => {
    const mod = c.updated_at ? String(c.updated_at).slice(0, 10) : today;
    pushUnique(`${BASE_URL}/catalog/${c.id}`, '0.8', 'weekly', mod);
  });
  EXPORT_GUIDES.forEach((g) => {
    pushUnique(`${BASE_URL}/guides/${g.slug}`, '0.75', 'monthly', g.updatedAt || today);
  });
  products.forEach((p) => {
    const mod = p.updated_at ? String(p.updated_at).slice(0, 10) : today;
    pushUnique(`${BASE_URL}/product/${p.id}`, '0.7', 'weekly', mod);
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    ''
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.status(200).send(xml);
}
