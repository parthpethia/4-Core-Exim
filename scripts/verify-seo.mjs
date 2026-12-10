import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import sitemapHandler from '../api/sitemap.js';
import prerenderHandler from '../api/prerender.js';

function createMockRes() {
  const headers = {};
  let statusCode = 200;
  let body = '';
  return {
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    status(code) { statusCode = code; return this; },
    send(payload) { body = payload; return this; },
    get result() { return { statusCode, headers, body }; }
  };
}

async function run() {
  // 1. Verify robots.txt does not block private routes that use noindex
  const robots = fs.readFileSync(path.join(process.cwd(), 'public', 'robots.txt'), 'utf8');
  assert.ok(!/Disallow:\s*\/(admin|dashboard|login|auth)/i.test(robots), 'robots.txt must allow crawling noindex routes');
  assert.ok(/Sitemap:\s*https:\/\/www\.4coreexim\.com\/sitemap\.xml/i.test(robots), 'robots.txt must declare sitemap URL');

  // 2. Verify dynamic sitemap endpoint
  const smRes = createMockRes();
  await sitemapHandler({}, smRes);
  assert.equal(smRes.result.statusCode, 200);
  assert.match(smRes.result.headers['content-type'], /application\/xml/);

  // 3. Extract every URL from public/sitemap.xml and test each via prerenderHandler
  const xml = fs.readFileSync(path.join(process.cwd(), 'public', 'sitemap.xml'), 'utf8');
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length > 0, 'sitemap.xml must contain URLs');
  assert.equal(new Set(locs).size, locs.length, 'sitemap.xml must not contain duplicate URLs');

  const titles = new Map();
  const descriptions = new Map();

  for (const loc of locs) {
    const urlPath = new URL(loc).pathname;
    const res = createMockRes();
    await prerenderHandler({ query: { path: urlPath } }, res);
    const { statusCode, body } = res.result;

    assert.equal(statusCode, 200, `Expected 200 for sitemap URL ${loc}, got ${statusCode}`);
    assert.ok(!/<meta\s+name="robots"\s+content="[^"]*noindex/i.test(body), `Sitemap URL ${loc} must be indexable`);

    const canonicalMatch = body.match(/<link\s+rel="canonical"\s+href="([^"]+)"/i);
    assert.ok(canonicalMatch, `Missing canonical tag on ${loc}`);
    assert.equal(canonicalMatch[1], loc, `Canonical mismatch on ${loc}: got ${canonicalMatch[1]}`);

    const titleMatch = body.match(/<title>([^<]+)<\/title>/i);
    const descMatch = body.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
    assert.ok(titleMatch && titleMatch[1].trim(), `Missing title on ${loc}`);
    assert.ok(descMatch && descMatch[1].trim(), `Missing description on ${loc}`);
    assert.ok(/<h1[^>]*>[^<]+<\/h1>/i.test(body), `Missing H1 on ${loc}`);

    const t = titleMatch[1].trim();
    const d = descMatch[1].trim();
    assert.ok(!titles.has(t), `Duplicate <title> "${t}" on ${loc} and ${titles.get(t)}`);
    assert.ok(!descriptions.has(d), `Duplicate meta description on ${loc} and ${descriptions.get(d)}`);
    titles.set(t, loc);
    descriptions.set(d, loc);
  }

  // 4. Verify private routes return noindex
  for (const priv of ['/admin', '/dashboard', '/login', '/auth/callback']) {
    const res = createMockRes();
    await prerenderHandler({ query: { path: priv } }, res);
    assert.equal(res.result.statusCode, 200);
    assert.equal(res.result.headers['x-robots-tag'], 'noindex, nofollow');
    assert.match(res.result.body, /content="noindex, nofollow"/i);
  }

  // 5. Verify unknown routes return 404 + noindex
  const nfRes = createMockRes();
  await prerenderHandler({ query: { path: '/non-existent-url-check' } }, nfRes);
  assert.equal(nfRes.result.statusCode, 404);
  assert.match(nfRes.result.body, /content="noindex, nofollow"/i);

  console.log(`[verify-seo] Passed all checks across ${locs.length} sitemap URLs (unique titles, descriptions, self-canonicals, 200 status, private noindex, 404 handling).`);
}

run().catch((err) => {
  console.error('[verify-seo] FAILED:', err);
  process.exit(1);
});
