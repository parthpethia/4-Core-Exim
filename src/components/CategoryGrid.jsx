import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import OptimizedImage from './OptimizedImage';

/**
 * CategoryGrid — home therapeutic segment index.
 * Shows populated segments by default with an optional toggle for empty ones.
 */
export default function CategoryGrid({ categories = [], loading = false }) {
  const navigate = useNavigate();
  const [showAll, setShowAll] = useState(false);

  const handleCategoryClick = (catId) => {
    navigate('/catalog', { state: { selectedCategory: catId } });
  };

  if (loading && categories.length === 0) {
    return (
      <div className="w-full grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col items-center p-4 bg-brand-gray-50 border border-brand-gray-150 rounded-xl animate-pulse"
          >
            <div className="w-14 h-14 rounded-full bg-brand-gray-200 mb-3" />
            <div className="h-3 w-24 bg-brand-gray-200 rounded mb-2" />
            <div className="h-2.5 w-12 bg-brand-gray-150 rounded" />
          </div>
        ))}
      </div>
    );
  }

  const populated = categories.filter((c) => (c.productCount || 0) > 0);
  const hasEmpty = populated.length > 0 && populated.length < categories.length;
  const visibleCategories = showAll || populated.length === 0 ? categories : populated;

  return (
    <div className="w-full space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
        {visibleCategories.map((cat) => {
          const count = cat.productCount || 0;
          return (
            <button
              type="button"
              key={cat.id}
              onClick={() => handleCategoryClick(cat.id)}
              className={`flex flex-col items-center text-center cursor-pointer p-3.5 bg-white hover:bg-brand-green-50/40 rounded-xl transition-all duration-150 group select-none border border-brand-gray-200 hover:border-brand-green-400 hover:shadow-sm ${
                count === 0 ? 'opacity-65' : ''
              }`}
            >
              <div className="w-14 h-14 rounded-full overflow-hidden bg-brand-gray-100 flex items-center justify-center mb-2.5 ring-1 ring-brand-gray-200 group-hover:ring-brand-green-400 transition-all">
                <OptimizedImage
                  src={cat.image}
                  alt={cat.name}
                  width={128}
                  sizes="56px"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
              </div>

              <h4 className="text-xs font-bold text-brand-gray-800 group-hover:text-brand-green-700 transition-colors line-clamp-2 leading-snug capitalize">
                {cat.name}
              </h4>

              <span className="mt-1.5 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-brand-gray-100 text-brand-gray-600 group-hover:bg-brand-green-100 group-hover:text-brand-green-800 transition-colors">
                {count} {count === 1 ? 'item' : 'items'}
              </span>
            </button>
          );
        })}
      </div>

      {hasEmpty && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-[11px] font-semibold text-brand-gray-500 hover:text-brand-green-700 transition-colors cursor-pointer"
          >
            {showAll
              ? 'Hide empty segments'
              : `Show all ${categories.length} therapeutic segments`}
          </button>
        </div>
      )}
    </div>
  );
}
