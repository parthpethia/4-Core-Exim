import React from 'react';
import { Link } from 'react-router-dom';
import { FiBookOpen, FiArrowRight, FiClock } from 'react-icons/fi';
import PageSEO from '../components/PageSEO';
import { EXPORT_GUIDES } from '../data/exportGuides';

export default function ExportGuides() {
  const collectionSchema = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'Pharmaceutical Export & Sourcing Guides for International Buyers',
    description:
      'Practical B2B guides on importing wholesale generic and specialty medicines from India, export documentation (CoA, CoPP, CTD), logistics, and regional market requirements.',
    url: 'https://www.4coreexim.com/guides'
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.4coreexim.com/' },
      { '@type': 'ListItem', position: 2, name: 'Export Guides', item: 'https://www.4coreexim.com/guides' }
    ]
  };

  return (
    <div className="bg-brand-gray-50 min-h-screen py-12">
      <PageSEO
        title="Pharmaceutical Export Guides — Importing Bulk Medicines from India"
        description="B2B knowledge base for international pharmaceutical importers and distributors: how to import medicines from India, CoA & CoPP documents, logistics, and market guides."
        path="/guides"
        keywords="how to import medicines from India, pharmaceutical export process from India, pharmaceutical sourcing from India, pharmaceutical COA documentation, Indian pharma sourcing company"
        jsonLd={[collectionSchema, breadcrumbSchema]}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="bg-white border border-brand-gray-200 rounded-lg p-8 shadow-sm">
          <div className="flex items-center gap-2 text-brand-green-600 font-bold text-xs uppercase tracking-wider mb-2">
            <FiBookOpen />
            <span>International Buyer Resource Center</span>
          </div>
          <h1 className="text-3xl font-bold text-brand-gray-900 tracking-tight">
            Pharmaceutical Export &amp; Sourcing Guides
          </h1>
          <p className="text-xs text-brand-gray-600 mt-2 max-w-3xl leading-relaxed">
            Practical commercial, regulatory, and supply-chain guides for international medicine importers,
            wholesalers, hospital procurement teams, and distributors sourcing bulk formulations from India.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {EXPORT_GUIDES.map((guide) => (
            <article
              key={guide.slug}
              className="bg-white border border-brand-gray-200 rounded-lg p-6 shadow-sm flex flex-col justify-between hover:border-brand-green-400 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-green-700 bg-brand-green-50 border border-brand-green-200 px-2 py-0.5 rounded">
                    {guide.category}
                  </span>
                  <span className="text-[10px] text-brand-gray-500 flex items-center gap-1">
                    <FiClock className="text-[10px]" />
                    {guide.readTime}
                  </span>
                </div>

                <Link to={`/guides/${guide.slug}`} className="group block">
                  <h2 className="text-base font-bold text-brand-gray-900 group-hover:text-brand-green-700 transition-colors leading-snug">
                    {guide.title}
                  </h2>
                </Link>

                <p className="text-xs text-brand-gray-600 mt-2.5 leading-relaxed">
                  {guide.summary}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-brand-gray-150">
                <Link
                  to={`/guides/${guide.slug}`}
                  className="text-xs font-bold text-brand-green-600 hover:text-brand-green-700 inline-flex items-center gap-1.5"
                >
                  <span>Read Sourcing Guide</span>
                  <FiArrowRight className="text-xs" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
