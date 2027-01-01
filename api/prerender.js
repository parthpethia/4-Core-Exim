import fs from 'node:fs';
import path from 'node:path';
import { EXPORT_GUIDES, getGuideBySlug } from '../src/data/exportGuides.js';

const BASE_URL = 'https://4coreexim.com';
const DEFAULT_IMAGE = `${BASE_URL}/og-image.jpg`;
const DEFAULT_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readJson(relPath) {
  const full = path.join(process.cwd(), relPath);
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

function supabaseConfig() {
  const url = process.env.VITE_SUPABASE_URL?.trim();
  const key = process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !key || url.includes('your-project-id')) return null;
  return {
    url,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: 'application/json'
    }
  };
}

async function fetchProduct(id) {
  const sb = supabaseConfig();
  if (sb) {
    try {
      const res = await fetch(
        `${sb.url}/rest/v1/products?id=eq.${encodeURIComponent(id)}&is_active=eq.true&select=id,category_id,name,brand,manufacturer,strength,packaging_size,packaging_type,salt_composition,country_of_origin,minimum_order_quantity,storage,treatment,description,images,thumbnail_url&limit=1`,
        { headers: sb.headers }
      );
      if (res.ok) {
        const rows = await res.json();
        if (rows[0]) {
          const r = rows[0];
          return {
            id: r.id,
            category: r.category_id,
            name: r.name,
            brand: r.brand,
            manufacturer: r.manufacturer,
            strength: r.strength,
            packagingSize: r.packaging_size,
            packagingType: r.packaging_type,
            saltComposition: r.salt_composition,
            countryOfOrigin: r.country_of_origin || 'India',
            minimumOrderQuantity: r.minimum_order_quantity,
            storage: r.storage,
            treatment: r.treatment,
            description: r.description,
            images: r.images || (r.thumbnail_url ? [r.thumbnail_url] : [])
          };
        }
      }
    } catch {
      // Fall back to JSON
    }
  }
  const products = readJson('src/data/products.json');
  const found = products.find((p) => p.id === id && p.isActive !== false) || null;
  if (!found) return null;
  const { price: _redactedPrice, ...safeProduct } = found;
  return safeProduct;
}

async function fetchCategoriesAndProducts(categoryId = null) {
  const sb = supabaseConfig();
  if (sb) {
    try {
      const prodFilter = categoryId
        ? `&category_id=eq.${encodeURIComponent(categoryId)}`
        : '';
      const catRes = await fetch(
        `${sb.url}/rest/v1/categories?is_active=eq.true&select=id,name&order=sort_order.asc`,
        { headers: sb.headers }
      );
      if (catRes.ok) {
        const categories = await catRes.json();
        const PAGE_SIZE = 1000;
        const rows = [];
        for (let offset = 0; ; offset += PAGE_SIZE) {
          const prodRes = await fetch(
            `${sb.url}/rest/v1/products?is_active=eq.true${prodFilter}&select=id,name,category_id,salt_composition,strength,manufacturer&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
            { headers: { ...sb.headers, Range: `${offset}-${offset + PAGE_SIZE - 1}` } }
          );
          if (!prodRes.ok) break;
          const batch = await prodRes.json();
          rows.push(...batch);
          if (batch.length < PAGE_SIZE) break;
        }
        const products = rows.map((r) => ({
          id: r.id,
          name: r.name,
          category: r.category_id,
          saltComposition: r.salt_composition,
          strength: r.strength,
          manufacturer: r.manufacturer
        }));
        return { categories, products };
      }
    } catch {
      // Fall back to JSON
    }
  }
  const categories = readJson('src/data/categories.json');
  const allProducts = readJson('src/data/products.json').filter((p) => p.isActive !== false);
  const products = categoryId ? allProducts.filter((p) => p.category === categoryId) : allProducts;
  return { categories, products };
}

function renderHtml({
  title,
  description,
  canonicalPath,
  robots = DEFAULT_ROBOTS,
  ogType = 'website',
  ogImage = DEFAULT_IMAGE,
  jsonLd = [],
  bodyHtml
}) {
  const canonicalUrl = `${BASE_URL}${canonicalPath}`;
  const schemas = (Array.isArray(jsonLd) ? jsonLd : [jsonLd]).filter(Boolean);
  const schemaScripts = schemas
    .map((s) => `<script type="application/ld+json">${JSON.stringify(s)}</script>`)
    .join('\n    ');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <meta name="robots" content="${esc(robots)}" />
    <link rel="canonical" href="${esc(canonicalUrl)}" />
    <meta property="og:type" content="${esc(ogType)}" />
    <meta property="og:site_name" content="4Core Exim" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${esc(canonicalUrl)}" />
    <meta property="og:image" content="${esc(ogImage)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(ogImage)}" />
    ${schemaScripts}
  </head>
  <body>
    <header>
      <nav aria-label="Primary Navigation">
        <a href="/">Home</a> |
        <a href="/catalog">Pharmaceutical Export Catalog</a> |
        <a href="/guides">Export Guides</a> |
        <a href="/compliance">Quality &amp; Compliance</a> |
        <a href="/about">About 4Core Exim</a> |
        <a href="/contact">Contact Trade Desk</a>
      </nav>
    </header>
    <main>
      ${bodyHtml}
    </main>
    <footer>
      <p>4Core Exim — Indian Pharmaceutical Merchant Exporter | Nagpur &amp; Mumbai, India | exports@4coreexim.com | +91 91460 65002</p>
    </footer>
  </body>
</html>`;
}

export default async function handler(req, res) {
  const rawPath = req.query?.path ? `/${String(req.query.path).replace(/^\/+/, '')}` : '/';
  const pathname = rawPath.split('?')[0].replace(/\/+$/, '') || '/';

  // Private / auth routes: crawlable with explicit noindex
  if (
    pathname === '/login' ||
    pathname === '/dashboard' ||
    pathname === '/admin' ||
    pathname.startsWith('/auth/')
  ) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(200).send(
      renderHtml({
        title: 'Authorized Portal — 4Core Exim',
        description: 'Authorized access portal for 4Core Exim.',
        canonicalPath: pathname,
        robots: 'noindex, nofollow',
        bodyHtml: '<h1>Authorized Portal</h1><p>Sign in required.</p>'
      })
    );
  }

  // Homepage
  if (pathname === '/') {
    const { categories, products } = await fetchCategoriesAndProducts();
    const counts = {};
    products.forEach((p) => { counts[p.category] = (counts[p.category] || 0) + 1; });
    const populated = categories.filter((c) => (counts[c.id] || 0) > 0);
    const catLinks = populated
      .map((c) => `<li><a href="/catalog/${esc(c.id)}">${esc(c.name)} (${counts[c.id]} items)</a></li>`)
      .join('');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
    return res.status(200).send(
      renderHtml({
        title: 'Pharmaceutical Exporters in India — Wholesale Medicine Suppliers | 4Core Exim',
        description:
          '4Core Exim is an Indian pharmaceutical merchant exporter sourcing bulk generic and specialty medicines from licensed Indian manufacturers for global importers.',
        canonicalPath: '/',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Organization',
            name: '4Core Exim',
            url: BASE_URL,
            logo: `${BASE_URL}/logo.png`,
            email: 'exports@4coreexim.com',
            telephone: '+91-91460-65002'
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: '4Core Exim',
            url: BASE_URL,
            potentialAction: {
              '@type': 'SearchAction',
              target: `${BASE_URL}/catalog?q={search_term_string}`,
              'query-input': 'required name=search_term_string'
            }
          }
        ],
        bodyHtml: `
          <h1>Pharmaceutical Exporters in India — Wholesale Medicine Supply</h1>
          <p>4Core Exim is an India-based pharmaceutical merchant exporter sourcing bulk generic and specialty formulations from licensed Indian manufacturers for international importers, wholesalers, and hospital procurement teams across Africa, the Middle East, and Asia.</p>
          <section>
            <h2>Therapeutic Categories</h2>
            <ul>${catLinks}</ul>
          </section>
          <section>
            <h2>Export Guides &amp; Import Resources</h2>
            <ul>${EXPORT_GUIDES.slice(0, 6).map((g) => `<li><a href="/guides/${esc(g.slug)}">${esc(g.title)}</a></li>`).join('')}</ul>
          </section>
        `
      })
    );
  }

  // Catalog & Category pages
  if (pathname === '/catalog' || pathname.startsWith('/catalog/')) {
    const categoryId = pathname === '/catalog' ? null : pathname.slice('/catalog/'.length);
    const { categories, products } = await fetchCategoriesAndProducts(categoryId);
    const categoryObj = categoryId ? categories.find((c) => c.id === categoryId) : null;

    if (categoryId && !categoryObj) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(404).send(
        renderHtml({
          title: 'Category Not Found — 4Core Exim',
          description: 'The requested therapeutic category was not found.',
          canonicalPath: '/catalog',
          robots: 'noindex, follow',
          bodyHtml: '<h1>Category Not Found</h1><p><a href="/catalog">Browse full catalog</a></p>'
        })
      );
    }

    const isEmpty = Boolean(categoryId && products.length === 0);
    const catName = categoryObj ? categoryObj.name : 'All Formulations';
    const title = categoryId
      ? `${catName} — Wholesale Pharmaceutical Suppliers India | 4Core Exim`
      : 'Pharmaceutical Export Catalog — Generic & Bulk Medicine Suppliers India | 4Core Exim';
    const description = categoryId
      ? `Import bulk ${catName} from India via 4Core Exim. Merchant-exported from licensed Indian manufacturers with batch CoA documentation where applicable.`
      : 'Browse wholesale medicines from India: generic tablets, capsules, injections, antibiotics, cardiovascular, diabetes & oncology formulations for international importers.';

    const itemsHtml = products
      .slice(0, 120)
      .map(
        (p) =>
          `<li><a href="/product/${esc(p.id)}">${esc(p.name)}</a>${p.saltComposition ? ` — ${esc(p.saltComposition)}` : ''}</li>`
      )
      .join('');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
    return res.status(200).send(
      renderHtml({
        title,
        description,
        canonicalPath: categoryId ? `/catalog/${categoryId}` : '/catalog',
        robots: isEmpty ? 'noindex, follow' : DEFAULT_ROBOTS,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: title,
            description,
            url: `${BASE_URL}${categoryId ? `/catalog/${categoryId}` : '/catalog'}`
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Export Catalog', item: `${BASE_URL}/catalog` },
              ...(categoryId ? [{ '@type': 'ListItem', position: 3, name: catName, item: `${BASE_URL}/catalog/${categoryId}` }] : [])
            ]
          }
        ],
        bodyHtml: `
          <h1>${esc(categoryId ? `${catName} — Wholesale Export from India` : 'Pharmaceutical Export Catalog & RFQ')}</h1>
          <p>${esc(description)}</p>
          <ul>${itemsHtml}</ul>
        `
      })
    );
  }

  // Product Detail
  if (pathname.startsWith('/product/')) {
    const productId = pathname.slice('/product/'.length);
    const product = await fetchProduct(productId);
    if (!product) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(404).send(
        renderHtml({
          title: 'Product Not Found — 4Core Exim',
          description: 'The requested pharmaceutical product could not be found.',
          canonicalPath: pathname,
          robots: 'noindex, nofollow',
          bodyHtml: '<h1>Product Not Found</h1><p><a href="/catalog">Browse Export Catalog</a></p>'
        })
      );
    }

    const { categories } = await fetchCategoriesAndProducts();
    const cat = categories.find((c) => c.id === product.category);
    const categoryName = cat ? cat.name : product.category;
    const mfgTag = product.manufacturer ? ` (${product.manufacturer})` : '';
    const packTag = product.packagingSize ? ` — ${product.packagingSize}` : '';
    const title = `${product.name}${mfgTag}${packTag} | ${categoryName} — 4Core Exim`;
    const description = `${product.name}${product.saltComposition ? ` (${product.saltComposition})` : ''}${product.manufacturer ? ` by ${product.manufacturer}` : ''}. Supplied for wholesale export from India in ${categoryName}${product.packagingSize ? ` (${product.packagingSize})` : ''}${product.minimumOrderQuantity ? `. MOQ: ${product.minimumOrderQuantity}` : ''}.`.slice(0, 158);
    const ogImage = product.images?.[0] || DEFAULT_IMAGE;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');
    return res.status(200).send(
      renderHtml({
        title,
        description,
        canonicalPath: `/product/${product.id}`,
        ogType: 'product',
        ogImage,
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: product.name,
            description: product.description || description,
            sku: product.id,
            image: (product.images || []).filter(Boolean),
            brand: { '@type': 'Brand', name: product.brand || '4Core Exim' },
            ...(product.manufacturer ? { manufacturer: { '@type': 'Organization', name: product.manufacturer } } : {}),
            category: categoryName,
            countryOfOrigin: product.countryOfOrigin || 'India'
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Export Catalog', item: `${BASE_URL}/catalog` },
              { '@type': 'ListItem', position: 3, name: categoryName, item: `${BASE_URL}/catalog/${product.category}` },
              { '@type': 'ListItem', position: 4, name: product.name, item: `${BASE_URL}/product/${product.id}` }
            ]
          }
        ],
        bodyHtml: `
          <h1>${esc(product.name)}</h1>
          <p>Category: <a href="/catalog/${esc(product.category)}">${esc(categoryName)}</a></p>
          ${product.saltComposition ? `<p>Active Salt Composition: ${esc(product.saltComposition)}</p>` : ''}
          ${product.manufacturer ? `<p>Manufacturer: ${esc(product.manufacturer)}</p>` : ''}
          ${product.packagingSize ? `<p>Packaging: ${esc(product.packagingSize)}</p>` : ''}
          ${product.minimumOrderQuantity ? `<p>Minimum Order Quantity: ${esc(product.minimumOrderQuantity)}</p>` : ''}
          ${product.description ? `<p>${esc(product.description)}</p>` : ''}
        `
      })
    );
  }

  // Guides Hub
  if (pathname === '/guides') {
    const title = 'Pharmaceutical Export Guides — Importing Bulk Medicines from India | 4Core Exim';
    const description = 'B2B knowledge base for international pharmaceutical importers and distributors: how to import medicines from India, CoA & CoPP documents, logistics, and market guides.';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).send(
      renderHtml({
        title,
        description,
        canonicalPath: '/guides',
        jsonLd: [
          { '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description, url: `${BASE_URL}/guides` },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Export Guides', item: `${BASE_URL}/guides` }
            ]
          }
        ],
        bodyHtml: `
          <h1>Pharmaceutical Export &amp; Sourcing Guides</h1>
          <ul>${EXPORT_GUIDES.map((g) => `<li><a href="/guides/${esc(g.slug)}">${esc(g.title)}</a> — ${esc(g.summary)}</li>`).join('')}</ul>
        `
      })
    );
  }

  // Guide Detail
  if (pathname.startsWith('/guides/')) {
    const slug = pathname.slice('/guides/'.length);
    const guide = getGuideBySlug(slug);
    if (!guide) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(404).send(
        renderHtml({
          title: 'Guide Not Found — 4Core Exim',
          description: 'Export guide not found.',
          canonicalPath: pathname,
          robots: 'noindex, nofollow',
          bodyHtml: '<h1>Guide Not Found</h1><p><a href="/guides">View all export guides</a></p>'
        })
      );
    }

    const sectionsHtml = guide.sections
      .map((s) => `
        <section>
          <h2>${esc(s.heading)}</h2>
          ${(s.paragraphs || []).map((p) => `<p>${esc(p)}</p>`).join('')}
          ${s.bullets ? `<ul>${s.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
        </section>
      `)
      .join('');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).send(
      renderHtml({
        title: `${guide.metaTitle} | 4Core Exim`,
        description: guide.metaDescription,
        canonicalPath: `/guides/${guide.slug}`,
        ogType: 'article',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: guide.title,
            description: guide.metaDescription,
            datePublished: guide.publishedAt,
            dateModified: guide.updatedAt,
            author: { '@type': 'Organization', name: '4Core Exim', url: BASE_URL },
            publisher: { '@type': 'Organization', name: '4Core Exim', logo: { '@type': 'ImageObject', url: `${BASE_URL}/logo.png` } }
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE_URL}/` },
              { '@type': 'ListItem', position: 2, name: 'Export Guides', item: `${BASE_URL}/guides` },
              { '@type': 'ListItem', position: 3, name: guide.title, item: `${BASE_URL}/guides/${guide.slug}` }
            ]
          }
        ],
        bodyHtml: `<article><h1>${esc(guide.title)}</h1><p>${esc(guide.summary)}</p>${sectionsHtml}</article>`
      })
    );
  }

  // Static pages
  const STATIC_PAGES = {
    '/about': {
      title: 'About 4Core Exim — Indian Pharmaceutical Merchant Exporter & Sourcing Partner | 4Core Exim',
      description: 'Learn how 4Core Exim operates as an Indian pharmaceutical merchant exporter sourcing generic and specialty medicines from licensed manufacturers for global B2B importers.',
      h1: 'About 4Core Exim',
      body: '<p>4Core Exim is an India-based pharmaceutical merchant exporter supplying generic, oncology, antibiotic, and veterinary formulations sourced from licensed Indian manufacturers.</p>'
    },
    '/compliance': {
      title: 'Pharmaceutical Export Compliance, CoA & GMP Standards India | 4Core Exim',
      description: '4Core Exim export quality assurance: licensed manufacturer sourcing, batch Certificate of Analysis (CoA), CoPP, CTD dossiers & cold-chain compliance for importers.',
      h1: 'Pharmaceutical Export Compliance Standards',
      body: '<p>Quality management and export documentation standards including batch Certificate of Analysis (CoA), Certificate of Origin, MSDS, and CoPP/CTD dossier coordination where applicable.</p>'
    },
    '/contact': {
      title: 'Contact 4Core Exim — Bulk Medicine Export Inquiry & RFQ India | 4Core Exim',
      description: 'Request wholesale pharmaceutical quotations, MOQ, proforma invoices, and batch CoA from 4Core Exim. Direct B2B export desk for international medicine importers.',
      h1: 'Export Desk & Trade Offices',
      body: '<p>Contact 4Core Exim at exports@4coreexim.com or +91 91460 65002 for wholesale B2B export quotations and proforma invoices.</p>'
    },
    '/terms': {
      title: 'Terms of Export Service & Commercial Supply | 4Core Exim',
      description: '4Core Exim terms of export service: wholesale pharmaceutical supply, Incoterms, payment terms, shipping, and B2B commercial conditions for international buyers.',
      h1: 'Terms of Export Service & Commercial Supply',
      body: '<p>Commercial export terms governing B2B wholesale pharmaceutical quotations and consignments fulfilled by 4Core Exim.</p>'
    },
    '/privacy': {
      title: 'B2B Privacy Policy & Data Protection | 4Core Exim',
      description: '4Core Exim B2B privacy policy: how we handle corporate buyer data, trade inquiries, and commercial information for pharmaceutical export operations.',
      h1: 'B2B Privacy Policy & Data Protection',
      body: '<p>Confidentiality and data handling policy for B2B pharmaceutical export inquiries.</p>'
    }
  };

  const staticPage = STATIC_PAGES[pathname];
  if (staticPage) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).send(
      renderHtml({
        title: staticPage.title,
        description: staticPage.description,
        canonicalPath: pathname,
        bodyHtml: `<h1>${esc(staticPage.h1)}</h1>${staticPage.body}`
      })
    );
  }

  // Unknown route -> HTTP 404 + noindex
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(404).send(
    renderHtml({
      title: 'Page Not Found — 4Core Exim',
      description: 'The requested page could not be found on 4Core Exim.',
      canonicalPath: '/404',
      robots: 'noindex, nofollow',
      bodyHtml: '<h1>Page Not Found</h1><p><a href="/">Return Home</a> | <a href="/catalog">Export Catalog</a></p>'
    })
  );
}
