import React from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiGrid } from 'react-icons/fi';
import PageSEO from '../components/PageSEO';

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center bg-brand-gray-50 px-4 py-16 text-center">
      <PageSEO
        title="Page Not Found — 4Core Exim"
        description="The requested page could not be found on 4Core Exim."
        path="/404"
        robots="noindex, nofollow"
      />
      <span className="text-xs font-mono font-bold uppercase tracking-widest text-brand-green-700 bg-brand-green-50 border border-brand-green-200 px-2.5 py-1 rounded mb-3">
        404
      </span>
      <h1 className="text-2xl font-bold text-brand-gray-900 mb-2">Page Not Found</h1>
      <p className="text-xs text-brand-gray-600 max-w-md mb-6 leading-relaxed">
        The URL you requested is unavailable or has moved. Browse our pharmaceutical export catalog or return to the homepage.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="px-4 py-2 border border-brand-gray-300 bg-white hover:bg-brand-gray-100 text-brand-gray-800 text-xs font-bold rounded-md inline-flex items-center gap-1.5"
        >
          <FiArrowLeft className="text-xs" />
          <span>Home</span>
        </Link>
        <Link
          to="/catalog"
          className="px-4 py-2 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5"
        >
          <FiGrid className="text-xs" />
          <span>Export Catalog</span>
        </Link>
      </div>
    </div>
  );
}
