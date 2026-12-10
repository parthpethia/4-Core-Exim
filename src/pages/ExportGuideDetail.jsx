import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { FiArrowLeft, FiArrowRight, FiChevronRight, FiClock } from 'react-icons/fi';
import PageSEO from '../components/PageSEO';
import { EXPORT_GUIDES, getGuideBySlug } from '../data/exportGuides';

export default function ExportGuideDetail() {
  const { slug } = useParams();
  const guide = getGuideBySlug(slug);

  if (!guide) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center bg-brand-gray-50 px-4 text-center">
        <PageSEO
          title="Export Guide Not Found"
          description="The requested pharmaceutical export guide could not be found."
          path={`/guides/${slug}`}
          robots="noindex, nofollow"
        />
        <h1 className="text-xl font-bold text-brand-gray-900 mb-2">Guide Not Found</h1>
        <Link
          to="/guides"
          className="px-4 py-2 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5"
        >
          <FiArrowLeft />
          <span>View All Export Guides</span>
        </Link>
      </div>
    );
  }

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.title,
    description: guide.metaDescription,
    datePublished: guide.publishedAt,
    dateModified: guide.updatedAt,
    author: {
      '@type': 'Organization',
      name: '4Core Exim',
      url: 'https://www.4coreexim.com'
    },
    publisher: {
      '@type': 'Organization',
      name: '4Core Exim',
      logo: {
        '@type': 'ImageObject',
        url: 'https://www.4coreexim.com/logo.png'
      }
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `https://www.4coreexim.com/guides/${guide.slug}`
    }
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.4coreexim.com/' },
      { '@type': 'ListItem', position: 2, name: 'Export Guides', item: 'https://www.4coreexim.com/guides' },
      { '@type': 'ListItem', position: 3, name: guide.title, item: `https://www.4coreexim.com/guides/${guide.slug}` }
    ]
  };

  const relatedGuides = EXPORT_GUIDES.filter((g) => g.slug !== guide.slug).slice(0, 3);

  return (
    <div className="bg-brand-gray-50 min-h-screen py-10">
      <PageSEO
        title={guide.metaTitle}
        description={guide.metaDescription}
        path={`/guides/${guide.slug}`}
        ogType="article"
        keywords={`${guide.primaryKeyword}, pharmaceutical exporters in India, Indian pharmaceutical suppliers, bulk medicine exporters India`}
        jsonLd={[articleSchema, breadcrumbSchema]}
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 text-xs text-brand-gray-500 flex-wrap" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-brand-green-700 font-medium">Home</Link>
          <FiChevronRight className="text-[10px]" />
          <Link to="/guides" className="hover:text-brand-green-700 font-medium">Export Guides</Link>
          <FiChevronRight className="text-[10px]" />
          <span className="text-brand-gray-900 font-semibold truncate">{guide.title}</span>
        </nav>

        <article className="bg-white border border-brand-gray-200 rounded-lg p-8 shadow-sm space-y-6">
          <header className="border-b border-brand-gray-200 pb-5">
            <div className="flex items-center gap-3 mb-3 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-brand-green-700 bg-brand-green-50 border border-brand-green-200 px-2.5 py-0.5 rounded">
                {guide.category}
              </span>
              <span className="text-brand-gray-500 flex items-center gap-1">
                <FiClock className="text-xs" />
                {guide.readTime}
              </span>
              <span className="text-brand-gray-400 font-mono">Updated {guide.updatedAt}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-gray-900 tracking-tight">
              {guide.title}
            </h1>
            <p className="text-xs text-brand-gray-600 mt-3 leading-relaxed">
              {guide.summary}
            </p>
          </header>

          <div className="space-y-6">
            {guide.sections.map((section, idx) => (
              <section key={idx} className="space-y-2.5">
                <h2 className="text-lg font-bold text-brand-gray-900">
                  {section.heading}
                </h2>
                {section.paragraphs?.map((p, pIdx) => (
                  <p key={pIdx} className="text-xs text-brand-gray-700 leading-relaxed">
                    {p}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="list-disc pl-5 space-y-1.5 text-xs text-brand-gray-700 leading-relaxed">
                    {section.bullets.map((b, bIdx) => (
                      <li key={bIdx}>{b}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {guide.faqs?.length > 0 && (
            <section className="border-t border-brand-gray-200 pt-6 space-y-3">
              <h2 className="text-base font-bold text-brand-gray-900">
                Frequently Asked Questions
              </h2>
              <div className="space-y-3">
                {guide.faqs.map((faq, idx) => (
                  <div key={idx} className="bg-brand-gray-50 border border-brand-gray-200 rounded-lg p-4">
                    <h3 className="text-xs font-bold text-brand-gray-900">{faq.q}</h3>
                    <p className="text-xs text-brand-gray-600 mt-1 leading-relaxed">{faq.a}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Contextual Internal Links */}
          {guide.relatedLinks?.length > 0 && (
            <div className="border-t border-brand-gray-200 pt-5 flex flex-wrap gap-3">
              {guide.relatedLinks.map((lnk) => (
                <Link
                  key={lnk.to}
                  to={lnk.to}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-brand-gray-100 hover:bg-brand-green-50 text-brand-gray-800 hover:text-brand-green-700 rounded text-xs font-bold transition-colors"
                >
                  <span>{lnk.label}</span>
                  <FiArrowRight className="text-xs" />
                </Link>
              ))}
            </div>
          )}
        </article>

        {/* Commercial Inquiry CTA */}
        <div className="bg-brand-gray-900 text-white rounded-lg p-7 flex flex-col sm:flex-row justify-between items-center gap-5">
          <div>
            <h2 className="text-base font-bold">Ready to Request a Wholesale Export Quotation?</h2>
            <p className="text-xs text-brand-gray-300 mt-1">
              Share your target molecules, quantities, and destination port with the 4Core Exim trade desk.
            </p>
          </div>
          <Link
            to="/contact"
            className="px-5 py-2.5 bg-brand-green-600 hover:bg-brand-green-700 text-white font-bold text-xs uppercase tracking-wider rounded transition-colors shrink-0"
          >
            Submit RFQ Inquiry
          </Link>
        </div>

        {/* Further Reading */}
        <div className="bg-white border border-brand-gray-200 rounded-lg p-6 shadow-sm">
          <h2 className="text-xs font-bold uppercase tracking-wider text-brand-gray-900 mb-3">
            Related Sourcing Guides
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {relatedGuides.map((rg) => (
              <Link
                key={rg.slug}
                to={`/guides/${rg.slug}`}
                className="p-3 rounded border border-brand-gray-200 hover:border-brand-green-400 text-xs font-semibold text-brand-gray-800 hover:text-brand-green-700 transition-colors"
              >
                {rg.title}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
