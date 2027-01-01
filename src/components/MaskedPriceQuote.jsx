import React from 'react';
import { FaWhatsapp } from 'react-icons/fa';
import { FiLock } from 'react-icons/fi';
import { trackConversion } from '../utils/analytics';
import { buildWhatsAppQuoteUrl } from '../utils/whatsapp';

/**
 * MaskedPriceQuote
 *
 * Displays a blurred placeholder (NEVER the real product price in the DOM)
 * paired with a direct WhatsApp contact redirect for personal quotation.
 *
 * Variants:
 * - "grid"   : compact layout for ProductGridCard on the home page
 * - "card"   : standard row layout for ProductCard in the catalog
 * - "detail" : prominent banner layout for ProductDetail
 */
export default function MaskedPriceQuote({
  product,
  categoryName,
  companyWhatsapp,
  variant = 'card',
  location,
}) {
  const waHref = buildWhatsAppQuoteUrl({
    companyWhatsapp,
    productName: product?.name || 'Pharmaceutical Product',
    brand: product?.brand,
    categoryName,
    strength: product?.strength,
    packagingSize: product?.packagingSize,
  });

  const handleClick = (e) => {
    e.stopPropagation();
    trackConversion('whatsapp_click', {
      location: location || `masked_price_${variant}`,
      product_id: product?.id,
      product_name: product?.name,
    });
  };

  if (variant === 'grid') {
    return (
      <div className="mt-2 mb-2">
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleClick}
          className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 hover:border-emerald-400 transition-colors"
          aria-label={`Price hidden for ${product?.name}. Contact on WhatsApp for quotation.`}
          title="Click to get quotation on WhatsApp"
        >
          <span className="flex items-center gap-1 min-w-0">
            <span
              aria-hidden="true"
              className="text-xs font-mono font-bold text-brand-gray-700 blur-[4px] select-none pointer-events-none"
            >
              $ 00.00
            </span>
            <FiLock className="text-[10px] text-emerald-700 shrink-0" aria-hidden="true" />
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 group-hover:text-emerald-800 whitespace-nowrap shrink-0">
            <FaWhatsapp className="text-xs" aria-hidden="true" />
            <span>Ask Price</span>
          </span>
        </a>
      </div>
    );
  }

  if (variant === 'detail') {
    return (
      <div className="mt-1 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-white border border-brand-gray-200 overflow-hidden shrink-0">
            <span
              aria-hidden="true"
              className="text-xl font-extrabold font-mono text-brand-gray-800 blur-[6px] select-none pointer-events-none"
            >
              USD 00.00
            </span>
            <span className="absolute inset-0 flex items-center justify-center bg-white/35">
              <FiLock className="text-brand-gray-700 text-sm" aria-hidden="true" />
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-brand-gray-900">
              Price Hidden — Request Personal Quotation
            </p>
            <p className="text-[11px] text-brand-gray-600 leading-snug">
              Connect with our trade desk on WhatsApp for confidential FOB / CIF pricing.
            </p>
          </div>
        </div>

        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handleClick}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-md transition-colors shrink-0 shadow-sm whitespace-nowrap"
          aria-label={`Get price quote on WhatsApp for ${product?.name}`}
        >
          <FaWhatsapp className="text-sm shrink-0" aria-hidden="true" />
          <span>Get Price on WhatsApp</span>
        </a>
      </div>
    );
  }

  // Default: "card" variant for ProductCard in Catalog
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        onClick={handleClick}
        className="group inline-flex items-center gap-3 px-3 py-2 rounded-md border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 hover:border-emerald-400 transition-colors"
        aria-label={`Price hidden for ${product?.name}. Contact on WhatsApp for quotation.`}
      >
        <span className="relative inline-flex items-center px-2 py-0.5 rounded bg-white border border-brand-gray-200 overflow-hidden">
          <span
            aria-hidden="true"
            className="text-base font-bold font-mono text-brand-gray-800 blur-[6px] select-none pointer-events-none"
          >
            USD 00.00
          </span>
          <span className="absolute inset-0 flex items-center justify-center bg-white/30">
            <FiLock className="text-brand-gray-700 text-xs" aria-hidden="true" />
          </span>
        </span>
        <span className="flex flex-col text-left">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 group-hover:text-emerald-800">
            <FaWhatsapp className="text-sm shrink-0" aria-hidden="true" />
            <span>Contact on WhatsApp for Price</span>
          </span>
          <span className="text-[10px] text-brand-gray-600">
            Direct quotation • FOB Mumbai / CIF terms
          </span>
        </span>
      </a>
    </div>
  );
}
