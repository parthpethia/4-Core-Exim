import { Helmet } from 'react-helmet-async';

const SITE_NAME = '4Core Exim';
const BASE_URL = 'https://www.4coreexim.com';
const DEFAULT_OG_IMAGE = `${BASE_URL}/og-image.jpg`;
const DEFAULT_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

/**
 * PageSEO — Drop-in component for per-page <title>, <meta>, canonical, OG, Twitter, and JSON-LD.
 *
 * @param {string} title         – Page title (appended with " | 4Core Exim" automatically)
 * @param {string} description   – Meta description (max ~155 chars for SERP display)
 * @param {string} path          – Route path, e.g. "/catalog" (used for canonical & og:url)
 * @param {string} [ogImage]     – Optional Open Graph image URL override
 * @param {string} [ogType]      – Optional OG type override (default "website")
 * @param {string} [robots]      – Robots directive override (e.g. "noindex, nofollow")
 * @param {string} [keywords]    – Optional comma-separated keywords
 * @param {object|Array} [jsonLd] – Optional JSON-LD structured data object or array of objects
 */
export default function PageSEO({
  title,
  description,
  path = '/',
  ogImage,
  ogType = 'website',
  robots = DEFAULT_ROBOTS,
  keywords,
  jsonLd,
}) {
  const fullTitle = title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const canonicalUrl = `${BASE_URL}${cleanPath}`;
  const image = ogImage || DEFAULT_OG_IMAGE;
  const schemas = Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : (jsonLd ? [jsonLd] : []);

  return (
    <Helmet>
      {/* Primary */}
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <meta name="robots" content={robots} />
      {keywords && <meta name="keywords" content={keywords} />}
      <link rel="canonical" href={canonicalUrl} />

      {/* Open Graph */}
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:type" content={ogType} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:image" content={image} />

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={image} />

      {/* Page-level structured data */}
      {schemas.map((schema, idx) => (
        <script key={idx} type="application/ld+json">
          {JSON.stringify(schema)}
        </script>
      ))}
    </Helmet>
  );
}
