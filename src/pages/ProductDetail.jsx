import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  FiArrowLeft,
  FiMail,
  FiShield,
  FiPackage,
  FiGlobe,
  FiCheckCircle,
  FiChevronRight
} from 'react-icons/fi';
import { FaWhatsapp } from 'react-icons/fa';
import PageSEO from '../components/PageSEO';
import OptimizedImage from '../components/OptimizedImage';
import { getProductById, getCategories, getCompanyInfo } from '../services/productService';
import { detectMarketCountry } from '../utils/marketLocation';
import { resolveProductThumbnail } from '../utils/imageUrl';
import { trackConversion } from '../utils/analytics';

export default function ProductDetail() {
  const { productId } = useParams();
  const [product, setProduct] = useState(null);
  const [categoryName, setCategoryName] = useState('');
  const [company, setCompany] = useState(null);
  const [activeImg, setActiveImg] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setActiveImg(0);
      const marketCountry = detectMarketCountry();
      const [prod, cats, comp] = await Promise.all([
        getProductById(productId, { marketCountry }),
        getCategories({ marketCountry }),
        getCompanyInfo()
      ]);
      if (cancelled) return;
      setProduct(prod);
      setCompany(comp);
      if (prod) {
        const cat = cats.find((c) => c.id === prod.category);
        setCategoryName(cat ? cat.name : prod.category);
      }
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, [productId]);

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-brand-gray-50">
        <div className="w-8 h-8 border-4 border-brand-green-200 border-t-brand-green-600 rounded-full animate-spin" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center bg-brand-gray-50 px-4 text-center">
        <PageSEO
          title="Product Not Found"
          description="The requested pharmaceutical product could not be found in our export catalog."
          path={`/product/${productId}`}
          robots="noindex, nofollow"
        />
        <h1 className="text-xl font-bold text-brand-gray-900 mb-2">Product Not Found</h1>
        <p className="text-xs text-brand-gray-600 mb-4">
          This formulation may have been archived or moved.
        </p>
        <Link
          to="/catalog"
          className="px-4 py-2 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded-md inline-flex items-center gap-1.5"
        >
          <FiArrowLeft />
          <span>Browse Full Export Catalog</span>
        </Link>
      </div>
    );
  }

  const gallery = product.images?.length
    ? product.images
    : [resolveProductThumbnail(product)];
  const shownCurrency = product.displayCurrency || product.currency || 'USD';
  const shownPrice = product.priceInDisplay != null ? product.priceInDisplay : product.price;

  let pharmacopeia = 'IP';
  if (product.name.includes('USP') || product.saltComposition?.includes('USP')) pharmacopeia = 'USP';
  else if (product.name.includes('BP') || product.saltComposition?.includes('BP')) pharmacopeia = 'BP';
  else if (product.name.includes('EP') || product.saltComposition?.includes('EP')) pharmacopeia = 'EP';

  const whatsappNumber = (company?.whatsapp || '+919146065002').replace(/[^0-9]/g, '');
  const waText = encodeURIComponent(
    `Hello 4Core Exim Trade Desk,\n\nI would like an export quote & CoA for:\nProduct: ${product.name}\nBrand: ${product.brand || 'Standard'}\nStrength: ${product.strength || 'N/A'}\nPacking: ${product.packagingSize || 'N/A'}\n\nPlease share FOB Mumbai / CIF pricing and MOQ.`
  );
  const mailSubject = encodeURIComponent(`B2B Export Inquiry - ${product.name}`);
  const mailBody = encodeURIComponent(
    `Hello 4Core Exim Trade Desk,\n\nPlease share FOB Mumbai / CIF wholesale pricing, MOQ, and batch CoA for:\n\nProduct: ${product.name}\nSalt Composition: ${product.saltComposition || 'N/A'}\nCategory: ${categoryName}\n\nRegards`
  );

  const mfgTag = product.manufacturer ? ` (${product.manufacturer})` : '';
  const packTag = product.packagingSize ? ` — ${product.packagingSize}` : '';
  const seoTitle = `${product.name}${mfgTag}${packTag} | ${categoryName || 'Export'} — India`;
  const seoDesc = `${product.name}${product.saltComposition ? ` (${product.saltComposition})` : ''}${product.manufacturer ? ` by ${product.manufacturer}` : ''}. Supplied for wholesale export from India in ${categoryName || 'pharmaceuticals'}${product.packagingSize ? ` (${product.packagingSize})` : ''}${product.minimumOrderQuantity ? `. MOQ: ${product.minimumOrderQuantity}` : ''}.`;

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description || seoDesc,
    sku: product.id,
    image: gallery.filter(Boolean),
    brand: {
      '@type': 'Brand',
      name: product.brand || '4Core Exim'
    },
    manufacturer: product.manufacturer
      ? { '@type': 'Organization', name: product.manufacturer }
      : undefined,
    category: categoryName,
    countryOfOrigin: product.countryOfOrigin || 'India',
    ...(shownPrice != null && Number(shownPrice) > 0
      ? {
          offers: {
            '@type': 'Offer',
            url: `https://www.4coreexim.com/product/${product.id}`,
            priceCurrency: shownCurrency,
            price: Number(shownPrice),
            availability: 'https://schema.org/InStock',
            seller: {
              '@type': 'Organization',
              name: '4Core Exim'
            }
          }
        }
      : {})
  };

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.4coreexim.com/' },
      { '@type': 'ListItem', position: 2, name: 'Export Catalog', item: 'https://www.4coreexim.com/catalog' },
      { '@type': 'ListItem', position: 3, name: categoryName, item: `https://www.4coreexim.com/catalog/${product.category}` },
      { '@type': 'ListItem', position: 4, name: product.name, item: `https://www.4coreexim.com/product/${product.id}` }
    ]
  };

  const specEntries = Object.entries(product.specifications || {});

  return (
    <div className="bg-brand-gray-50 min-h-screen py-8">
      <PageSEO
        title={seoTitle}
        description={seoDesc.slice(0, 158)}
        path={`/product/${product.id}`}
        ogType="product"
        ogImage={gallery[0] || undefined}
        keywords={`${product.name}, ${product.saltComposition || ''}, ${categoryName}, pharmaceutical exporter India, wholesale medicines India ${product.brand || ''}`}
        jsonLd={[productSchema, breadcrumbSchema]}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 text-xs text-brand-gray-500 flex-wrap" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-brand-green-700 font-medium">Home</Link>
          <FiChevronRight className="text-[10px]" />
          <Link to="/catalog" className="hover:text-brand-green-700 font-medium">Catalog</Link>
          <FiChevronRight className="text-[10px]" />
          <Link to={`/catalog/${product.category}`} className="hover:text-brand-green-700 font-medium capitalize">
            {categoryName}
          </Link>
          <FiChevronRight className="text-[10px]" />
          <span className="text-brand-gray-900 font-semibold truncate">{product.name}</span>
        </nav>

        {/* Main Card */}
        <div className="bg-white border border-brand-gray-200 rounded-xl shadow-sm overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 p-6 sm:p-8">

            {/* Gallery */}
            <div className="lg:col-span-5 space-y-3">
              <div className="aspect-square bg-brand-gray-50 border border-brand-gray-200 rounded-xl flex items-center justify-center p-6">
                <OptimizedImage
                  src={gallery[activeImg] || resolveProductThumbnail(product)}
                  alt={product.name}
                  width={520}
                  className="max-h-full max-w-full object-contain mix-blend-multiply"
                />
              </div>
              {gallery.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {gallery.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setActiveImg(i)}
                      className={`w-16 h-16 rounded-lg border p-1 bg-brand-gray-50 shrink-0 cursor-pointer ${
                        activeImg === i ? 'border-brand-green-600 ring-1 ring-brand-green-200' : 'border-brand-gray-200'
                      }`}
                    >
                      <img src={img} alt="" className="w-full h-full object-contain" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Product Details */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/catalog/${product.category}`}
                    className="text-[10px] font-bold uppercase tracking-wider text-brand-green-700 bg-brand-green-50 border border-brand-green-200 px-2.5 py-0.5 rounded capitalize"
                  >
                    {categoryName}
                  </Link>
                  <span className="text-[10px] font-mono font-bold text-brand-gray-700 bg-brand-gray-100 border border-brand-gray-200 px-2 py-0.5 rounded">
                    Monograph: {pharmacopeia}
                  </span>
                  {product.brand && (
                    <span className="text-[10px] font-semibold text-brand-gray-700 bg-white border border-brand-gray-200 px-2 py-0.5 rounded">
                      Brand: {product.brand}
                    </span>
                  )}
                </div>

                <h1 className="text-2xl sm:text-3xl font-extrabold text-brand-gray-900 tracking-tight">
                  {product.name}
                </h1>

                {product.saltComposition && (
                  <p className="text-xs text-brand-gray-600 bg-brand-gray-50 border border-brand-gray-200 rounded-lg p-3">
                    <span className="font-bold text-brand-gray-800 uppercase text-[10px] tracking-wider block mb-0.5">
                      Active Salt Composition
                    </span>
                    {product.saltComposition}
                  </p>
                )}

                {shownPrice != null && (
                  <div className="flex items-baseline gap-2 pt-1">
                    <span className="text-2xl font-extrabold text-brand-green-700 font-mono">
                      {shownCurrency} {shownPrice}
                    </span>
                    <span className="text-xs text-brand-gray-500">/ unit (FOB India reference)</span>
                  </div>
                )}

                {/* Key Export Attributes */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 text-xs">
                  <div className="p-2.5 bg-brand-gray-50 rounded-lg border border-brand-gray-150">
                    <span className="text-[10px] text-brand-gray-500 uppercase font-bold block">Strength</span>
                    <span className="font-mono font-semibold text-brand-gray-900">{product.strength || 'Standard'}</span>
                  </div>
                  <div className="p-2.5 bg-brand-gray-50 rounded-lg border border-brand-gray-150">
                    <span className="text-[10px] text-brand-gray-500 uppercase font-bold block">Packing</span>
                    <span className="font-semibold text-brand-gray-900">{product.packagingSize || 'Export Pack'}</span>
                  </div>
                  <div className="p-2.5 bg-brand-gray-50 rounded-lg border border-brand-gray-150">
                    <span className="text-[10px] text-brand-gray-500 uppercase font-bold block">MOQ</span>
                    <span className="font-mono font-semibold text-brand-gray-900">{product.minimumOrderQuantity || 'Ask Trade Desk'}</span>
                  </div>
                  <div className="p-2.5 bg-brand-gray-50 rounded-lg border border-brand-gray-150">
                    <span className="text-[10px] text-brand-gray-500 uppercase font-bold block">Manufacturer</span>
                    <span className="font-semibold text-brand-gray-900">{product.manufacturer || 'Licensed Indian Manufacturer'}</span>
                  </div>
                  <div className="p-2.5 bg-brand-gray-50 rounded-lg border border-brand-gray-150">
                    <span className="text-[10px] text-brand-gray-500 uppercase font-bold block">Origin</span>
                    <span className="font-semibold text-brand-gray-900">{product.countryOfOrigin || 'India'}</span>
                  </div>
                  <div className="p-2.5 bg-brand-gray-50 rounded-lg border border-brand-gray-150">
                    <span className="text-[10px] text-brand-gray-500 uppercase font-bold block">Packaging Type</span>
                    <span className="font-semibold text-brand-gray-900">{product.packagingType || 'Export Carton'}</span>
                  </div>
                </div>

                {product.description && (
                  <p className="text-xs text-brand-gray-700 leading-relaxed pt-2">
                    {product.description}
                  </p>
                )}
              </div>

              {/* Export Trust & CTAs */}
              <div className="space-y-3 pt-4 border-t border-brand-gray-200">
                <div className="flex flex-wrap gap-3 text-[11px] text-brand-gray-600">
                  <span className="inline-flex items-center gap-1"><FiShield className="text-brand-green-600" /> Licensed Manufacturer Sourced</span>
                  <span className="inline-flex items-center gap-1"><FiCheckCircle className="text-brand-green-600" /> Manufacturer CoA (where applicable)</span>
                  <span className="inline-flex items-center gap-1"><FiGlobe className="text-brand-green-600" /> FOB / CIF Export Terms</span>
                  <span className="inline-flex items-center gap-1"><FiPackage className="text-brand-green-600" /> Export-Grade Packaging</span>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <a
                    href={`https://wa.me/${whatsappNumber}?text=${waText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackConversion('whatsapp_click', { location: 'product_detail', product_id: product.id })}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors shadow-sm"
                  >
                    <FaWhatsapp className="text-base" />
                    <span>Request WhatsApp Quote</span>
                  </a>
                  <a
                    href={`mailto:${company?.email || 'exports@4coreexim.com'}?subject=${mailSubject}&body=${mailBody}`}
                    onClick={() => trackConversion('email_rfq_click', { location: 'product_detail', product_id: product.id })}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 border border-brand-green-600 text-brand-green-700 hover:bg-brand-green-50 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors"
                  >
                    <FiMail className="text-sm" />
                    <span>Email B2B RFQ</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Full Technical Specifications */}
          {(specEntries.length > 0 || product.storage || product.treatment) && (
            <div className="border-t border-brand-gray-200 bg-brand-gray-50/60 p-6 sm:p-8">
              <h2 className="text-sm font-bold text-brand-gray-900 uppercase tracking-wider mb-4">
                Technical &amp; Regulatory Specifications
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {product.treatment && (
                  <div className="bg-white border border-brand-gray-200 rounded-lg p-3 flex justify-between gap-4">
                    <span className="font-bold text-brand-gray-600">Therapeutic Use</span>
                    <span className="text-brand-gray-900 text-right">{product.treatment}</span>
                  </div>
                )}
                {product.storage && (
                  <div className="bg-white border border-brand-gray-200 rounded-lg p-3 flex justify-between gap-4">
                    <span className="font-bold text-brand-gray-600">Storage &amp; Stability</span>
                    <span className="text-brand-gray-900 text-right">{product.storage}</span>
                  </div>
                )}
                {specEntries.map(([k, v]) => (
                  <div key={k} className="bg-white border border-brand-gray-200 rounded-lg p-3 flex justify-between gap-4">
                    <span className="font-bold text-brand-gray-600">{k}</span>
                    <span className="text-brand-gray-900 text-right">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
