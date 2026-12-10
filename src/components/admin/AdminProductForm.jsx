import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FiX,
  FiSave,
  FiLoader,
  FiCheckCircle,
  FiAlertCircle,
  FiRefreshCw,
  FiEye,
  FiEyeOff
} from 'react-icons/fi';
import SpecificationsEditor from './SpecificationsEditor';
import ImageManager from './ImageManager';
import { createProduct, updateProduct, getCountries } from '../../services/productService';
import {
  getAdminProductById,
  checkProductSlugAvailable,
  mapSupabaseError
} from '../../services/adminService';

/**
 * Generate URL-friendly slug from product name.
 */
function generateSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

const EMPTY_FORM = {
  id: '',
  name: '',
  category: '',
  brand: '',
  manufacturer: '',
  marketer: '4Core Exim',
  price: '',
  currency: 'USD',
  strength: '',
  packagingSize: '',
  packagingType: '',
  saltComposition: '',
  countryOfOrigin: 'India',
  originCountryCode: 'IN',
  minimumOrderQuantity: '',
  storage: '',
  treatment: '',
  description: '',
  images: [],
  specifications: {},
  isActive: true
};

const CURRENCY_OPTIONS = ['USD', 'INR', 'EUR', 'GBP', 'AED', 'SAR'];

const FALLBACK_ORIGINS = [
  { code: 'IN', name: 'India', isOrigin: true },
  { code: 'DE', name: 'Germany', isOrigin: true },
  { code: 'DK', name: 'Denmark', isOrigin: true },
  { code: 'US', name: 'United States', isOrigin: false },
  { code: 'GB', name: 'United Kingdom', isOrigin: false }
];

function mapProductToForm(product, countries = []) {
  const originName = product.countryOfOrigin || 'India';
  let originCode = product.originCountryCode || '';
  if (!originCode && originName) {
    const match = countries.find(
      (c) => c.name.toLowerCase() === originName.trim().toLowerCase()
    );
    if (match) originCode = match.code;
  }

  return {
    id: product.id || '',
    name: product.name || '',
    category: product.category || '',
    brand: product.brand || '',
    manufacturer: product.manufacturer || '',
    marketer: product.marketer || '4Core Exim',
    price: product.price ?? '',
    currency: product.currency || 'USD',
    strength: product.strength || '',
    packagingSize: product.packagingSize || '',
    packagingType: product.packagingType || '',
    saltComposition: product.saltComposition || '',
    countryOfOrigin: originName,
    originCountryCode: originCode,
    minimumOrderQuantity: product.minimumOrderQuantity || '',
    storage: product.storage || '',
    treatment: product.treatment || '',
    description: product.description || '',
    images: Array.isArray(product.images) ? product.images : [],
    specifications: product.specifications && typeof product.specifications === 'object'
      ? product.specifications
      : {},
    isActive: product.isActive !== false
  };
}

/**
 * AdminProductForm — Modal form for creating and editing products.
 * Hydrates full product details in edit mode and syncs all DB fields.
 */
export default function AdminProductForm({ isOpen, onClose, onSave, product, categories = [] }) {
  const isEditMode = Boolean(product);
  const [form, setForm] = useState(EMPTY_FORM);
  const [countries, setCountries] = useState(FALLBACK_ORIGINS);
  const [customOriginMode, setCustomOriginMode] = useState(false);
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [slugStatus, setSlugStatus] = useState('idle'); // 'idle' | 'checking' | 'available' | 'taken' | 'invalid'
  const [hydrating, setHydrating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [isDirty, setIsDirty] = useState(false);
  const nameInputRef = useRef(null);

  // Load countries list for origin dropdown
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    getCountries({ targetOnly: false })
      .then((list) => {
        if (cancelled || !Array.isArray(list) || list.length === 0) return;
        // Put origin countries first, then alphabetical
        const sorted = [...list].sort((a, b) => {
          if (a.isOrigin !== b.isOrigin) return a.isOrigin ? -1 : 1;
          return (a.name || '').localeCompare(b.name || '');
        });
        setCountries(sorted);
      })
      .catch(() => {
        // Keep FALLBACK_ORIGINS
      });
    return () => { cancelled = true; };
  }, [isOpen]);

  // Populate form when opening (and hydrate full row in edit mode)
  useEffect(() => {
    if (!isOpen) return;

    setError(null);
    setIsDirty(false);
    setSlugManuallyEdited(false);
    setSlugStatus('idle');

    if (!product) {
      setForm(EMPTY_FORM);
      setCustomOriginMode(false);
      setHydrating(false);
      // Focus name input for fast entry
      setTimeout(() => nameInputRef.current?.focus(), 50);
      return;
    }

    // Set immediate preview from passed product, then hydrate full record from DB
    const initial = mapProductToForm(product, countries);
    setForm(initial);
    setCustomOriginMode(
      Boolean(initial.countryOfOrigin && !initial.originCountryCode)
    );

    let cancelled = false;
    setHydrating(true);
    getAdminProductById(product.id)
      .then((full) => {
        if (cancelled || !full) return;
        const hydrated = mapProductToForm(full, countries);
        setForm(hydrated);
        setCustomOriginMode(
          Boolean(hydrated.countryOfOrigin && !hydrated.originCountryCode)
        );
      })
      .catch((err) => {
        console.warn('[AdminProductForm] Full product hydration failed, using passed row:', err.message);
      })
      .finally(() => {
        if (!cancelled) setHydrating(false);
      });

    return () => { cancelled = true; };
  }, [product, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced live slug availability check in create mode
  useEffect(() => {
    if (!isOpen || isEditMode) {
      setSlugStatus('idle');
      return;
    }

    const slug = form.id.trim();
    if (!slug) {
      setSlugStatus('idle');
      return;
    }
    if (!/^[a-z0-9-]+$/.test(slug)) {
      setSlugStatus('invalid');
      return;
    }

    let cancelled = false;
    setSlugStatus('checking');
    const timer = setTimeout(async () => {
      try {
        const available = await checkProductSlugAvailable(slug);
        if (!cancelled) {
          setSlugStatus(available ? 'available' : 'taken');
        }
      } catch {
        if (!cancelled) setSlugStatus('idle');
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.id, isOpen, isEditMode]);

  const handleSafeClose = useCallback(() => {
    if (saving) return;
    if (isDirty && !window.confirm('You have unsaved changes. Discard them?')) return;
    onClose();
  }, [isDirty, saving, onClose]);

  // Escape key to close modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleSafeClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleSafeClose]);

  const handleNameChange = (name) => {
    setForm((prev) => ({
      ...prev,
      name,
      ...(!isEditMode && !slugManuallyEdited ? { id: generateSlug(name) } : {})
    }));
    setIsDirty(true);
  };

  const handleSlugChange = (value) => {
    const cleaned = value.toLowerCase().replace(/\s+/g, '-');
    setSlugManuallyEdited(true);
    setForm((prev) => ({ ...prev, id: cleaned }));
    setIsDirty(true);
  };

  const handleResetSlug = () => {
    setSlugManuallyEdited(false);
    setForm((prev) => ({ ...prev, id: generateSlug(prev.name) }));
    setIsDirty(true);
  };

  const handleOriginSelect = (code) => {
    if (code === '__custom__') {
      setCustomOriginMode(true);
      setForm((prev) => ({ ...prev, originCountryCode: '' }));
      setIsDirty(true);
      return;
    }
    setCustomOriginMode(false);
    const selected = countries.find((c) => c.code === code);
    setForm((prev) => ({
      ...prev,
      originCountryCode: code,
      countryOfOrigin: selected ? selected.name : prev.countryOfOrigin
    }));
    setIsDirty(true);
  };

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setIsDirty(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    const trimmedName = form.name.trim();
    const trimmedId = form.id.trim();

    if (!trimmedName) {
      setError('Product name is required.');
      return;
    }
    if (!trimmedId) {
      setError('Product ID (slug) is required.');
      return;
    }
    if (!/^[a-z0-9-]+$/.test(trimmedId)) {
      setError('Product ID can only contain lowercase letters, numbers, and hyphens.');
      return;
    }
    if (!form.category) {
      setError('Please select a category.');
      return;
    }
    if (form.price !== '' && form.price != null && (isNaN(parseFloat(form.price)) || parseFloat(form.price) < 0)) {
      setError('Price must be a valid non-negative number.');
      return;
    }

    setSaving(true);
    try {
      // Pre-flight check for slug conflict in create mode
      if (!isEditMode) {
        const available = await checkProductSlugAvailable(trimmedId);
        if (!available) {
          setSlugStatus('taken');
          throw new Error(
            `A product with the slug ID "${trimmedId}" already exists. Please customize the slug or change the product name.`
          );
        }
      }

      const payload = {
        ...form,
        id: trimmedId,
        name: trimmedName,
        originCountryCode: form.originCountryCode || null
      };

      const saved = isEditMode
        ? await updateProduct(trimmedId, payload)
        : await createProduct(payload);

      onSave(saved, isEditMode);
    } catch (err) {
      console.error('Product save failed:', err);
      setError(err.code ? mapSupabaseError(err) : (err.message || 'Failed to save product. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const isReadyToSubmit =
    Boolean(form.name.trim()) &&
    Boolean(form.id.trim()) &&
    /^[a-z0-9-]+$/.test(form.id.trim()) &&
    Boolean(form.category) &&
    slugStatus !== 'taken';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 bg-brand-gray-950/70 overflow-y-auto">
      <div className="fixed inset-0" onClick={handleSafeClose} />

      <div className="relative bg-white border border-brand-gray-300 rounded-xl shadow-xl w-full max-w-3xl z-10 my-6 overflow-hidden">

        {/* Header */}
        <div className="bg-brand-gray-900 text-white px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-tight">
                {isEditMode ? 'Edit Product' : 'Add New Product'}
              </h3>
              {isDirty && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30">
                  Unsaved
                </span>
              )}
            </div>
            <p className="text-[11px] text-brand-gray-300">
              {isEditMode ? `Editing: ${product.name}` : 'Fill in the product details below — all fields sync to the live catalog'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSafeClose}
            className="p-1.5 rounded hover:bg-brand-gray-800 text-brand-gray-300 hover:text-white transition-colors cursor-pointer"
            aria-label="Close"
          >
            <FiX className="text-lg" />
          </button>
        </div>

        {/* Form Body */}
        <form id="admin-product-form" onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">

          {hydrating && (
            <div className="flex items-center gap-2 p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-blue-700 text-xs font-medium">
              <FiLoader className="animate-spin text-sm shrink-0" />
              <span>Loading full product specifications and gallery...</span>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-xs font-medium flex items-start gap-2">
              <FiAlertCircle className="text-sm shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Identity & Classification */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-brand-gray-150 pb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-gray-500">
                1. Identity &amp; Classification
              </span>

              {/* Active / Draft Toggle */}
              <button
                type="button"
                onClick={() => handleChange('isActive', !form.isActive)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                  form.isActive
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-brand-gray-100 text-brand-gray-600 border-brand-gray-300 hover:bg-brand-gray-200'
                }`}
              >
                {form.isActive ? <FiEye className="text-xs" /> : <FiEyeOff className="text-xs" />}
                <span>{form.isActive ? 'Active (Public)' : 'Draft (Hidden)'}</span>
              </button>
            </div>

            {/* Row: ID + Name */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-brand-gray-700">
                    Product ID (Slug) *
                  </label>
                  {!isEditMode && slugManuallyEdited && form.name && (
                    <button
                      type="button"
                      onClick={handleResetSlug}
                      className="text-[10px] font-semibold text-brand-green-600 hover:text-brand-green-700 flex items-center gap-0.5 cursor-pointer"
                      title="Re-sync slug from product name"
                    >
                      <FiRefreshCw className="text-[9px]" /> Auto
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={form.id}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  disabled={isEditMode}
                  placeholder="auto-generated"
                  className={`w-full border rounded px-3 py-2 text-xs text-brand-gray-900 font-mono focus:outline-none focus:ring-1 disabled:bg-brand-gray-100 disabled:text-brand-gray-500 ${
                    slugStatus === 'taken' || slugStatus === 'invalid'
                      ? 'border-red-400 focus:border-red-500 focus:ring-red-500'
                      : slugStatus === 'available'
                      ? 'border-emerald-400 focus:border-brand-green-500 focus:ring-brand-green-500'
                      : 'border-brand-gray-300 focus:border-brand-green-500 focus:ring-brand-green-500'
                  }`}
                />
                {!isEditMode && form.id && (
                  <div className="mt-1 text-[10px] flex items-center gap-1">
                    {slugStatus === 'checking' && (
                      <span className="text-brand-gray-400 flex items-center gap-1">
                        <FiLoader className="animate-spin" /> Checking...
                      </span>
                    )}
                    {slugStatus === 'available' && (
                      <span className="text-emerald-600 font-semibold flex items-center gap-1">
                        <FiCheckCircle /> Slug available
                      </span>
                    )}
                    {slugStatus === 'taken' && (
                      <span className="text-red-600 font-semibold flex items-center gap-1">
                        <FiAlertCircle /> Already exists
                      </span>
                    )}
                    {slugStatus === 'invalid' && (
                      <span className="text-red-600 font-semibold flex items-center gap-1">
                        <FiAlertCircle /> Use lowercase a-z, 0-9, hyphens
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">
                  Product Name *
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={form.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="e.g. Azithromycin Tablets IP 500mg"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 font-semibold focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                  required
                />
              </div>
            </div>

            {/* Row: Category + Brand + Manufacturer */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">
                  Category *
                </label>
                <select
                  value={form.category}
                  onChange={(e) => handleChange('category', e.target.value)}
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                  required
                >
                  <option value="">Select category...</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Brand</label>
                <input
                  type="text"
                  value={form.brand}
                  onChange={(e) => handleChange('brand', e.target.value)}
                  placeholder="e.g. Azee 500"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Manufacturer</label>
                <input
                  type="text"
                  value={form.manufacturer}
                  onChange={(e) => handleChange('manufacturer', e.target.value)}
                  placeholder="e.g. Cipla Ltd"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
            </div>

            {/* Row: Marketer + Country of Origin (synced with origin_country_code) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Marketer</label>
                <input
                  type="text"
                  value={form.marketer}
                  onChange={(e) => handleChange('marketer', e.target.value)}
                  placeholder="e.g. 4Core Exim"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">
                  Country of Origin
                  {form.originCountryCode && (
                    <span className="ml-1.5 font-mono text-[10px] text-brand-green-700 bg-brand-green-50 px-1.5 py-0.5 rounded">
                      ISO: {form.originCountryCode}
                    </span>
                  )}
                </label>
                {!customOriginMode ? (
                  <select
                    value={form.originCountryCode || '__custom__'}
                    onChange={(e) => handleOriginSelect(e.target.value)}
                    className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                  >
                    {countries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                    <option value="__custom__">Other / Custom...</option>
                  </select>
                ) : (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={form.countryOfOrigin}
                      onChange={(e) => handleChange('countryOfOrigin', e.target.value)}
                      placeholder="Enter country name"
                      className="flex-1 border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleOriginSelect('IN')}
                      className="px-2.5 py-1.5 text-[11px] font-semibold border border-brand-gray-300 rounded hover:bg-brand-gray-50 text-brand-gray-600 cursor-pointer"
                    >
                      List
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: Commercial & Packaging */}
          <div className="space-y-3 pt-2">
            <div className="border-b border-brand-gray-150 pb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-gray-500">
                2. Commercial &amp; Packaging
              </span>
            </div>

            {/* Row: Price + Currency + Strength + MOQ */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Price</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.price}
                  onChange={(e) => handleChange('price', e.target.value)}
                  placeholder="0.00"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 font-mono focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => handleChange('currency', e.target.value)}
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 bg-white focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                >
                  {CURRENCY_OPTIONS.map((cur) => (
                    <option key={cur} value={cur}>{cur}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Strength</label>
                <input
                  type="text"
                  value={form.strength}
                  onChange={(e) => handleChange('strength', e.target.value)}
                  placeholder="e.g. 500mg"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 font-mono focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">MOQ</label>
                <input
                  type="text"
                  value={form.minimumOrderQuantity}
                  onChange={(e) => handleChange('minimumOrderQuantity', e.target.value)}
                  placeholder="e.g. 50 Boxes"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
            </div>

            {/* Row: Packaging Size + Type */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Packaging Size</label>
                <input
                  type="text"
                  value={form.packagingSize}
                  onChange={(e) => handleChange('packagingSize', e.target.value)}
                  placeholder="e.g. 10x10 Capsules"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">Packaging Type</label>
                <input
                  type="text"
                  value={form.packagingType}
                  onChange={(e) => handleChange('packagingType', e.target.value)}
                  placeholder="e.g. Blister Box"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Clinical & Storage */}
          <div className="space-y-3 pt-2">
            <div className="border-b border-brand-gray-150 pb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-gray-500">
                3. Clinical &amp; Storage
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-brand-gray-700 mb-1">
                Salt Composition / Active Ingredient (API)
              </label>
              <textarea
                value={form.saltComposition}
                onChange={(e) => handleChange('saltComposition', e.target.value)}
                placeholder="e.g. Azithromycin Dihydrate IP equivalent to Anhydrous Azithromycin 500mg"
                rows={2}
                className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500 resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">
                  Therapeutic Use / Treatment
                </label>
                <input
                  type="text"
                  value={form.treatment}
                  onChange={(e) => handleChange('treatment', e.target.value)}
                  placeholder="e.g. Community-Acquired Pneumonia"
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-brand-gray-700 mb-1">
                  Storage &amp; Stability Instructions
                </label>
                <input
                  type="text"
                  value={form.storage}
                  onChange={(e) => handleChange('storage', e.target.value)}
                  placeholder="e.g. Store below 30°C. Protect from light."
                  className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-brand-gray-700 mb-1">
                Product Description
              </label>
              <textarea
                value={form.description}
                onChange={(e) => handleChange('description', e.target.value)}
                placeholder="Detailed product description for the catalog..."
                rows={3}
                className="w-full border border-brand-gray-300 rounded px-3 py-2 text-xs text-brand-gray-900 focus:outline-none focus:border-brand-green-500 focus:ring-1 focus:ring-brand-green-500 resize-none"
              />
            </div>
          </div>

          {/* Section 4: Media & Specifications */}
          <div className="border-t border-brand-gray-200 pt-4">
            <ImageManager
              images={form.images}
              onChange={(imgs) => handleChange('images', imgs)}
              productId={form.id || undefined}
            />
          </div>

          <div className="border-t border-brand-gray-200 pt-4">
            <SpecificationsEditor
              specifications={form.specifications}
              onChange={(specs) => handleChange('specifications', specs)}
            />
          </div>

        </form>

        {/* Sticky Footer */}
        <div className="bg-brand-gray-50 border-t border-brand-gray-200 px-6 py-3.5 flex items-center justify-between sticky bottom-0 gap-3">
          <div className="text-[11px] text-brand-gray-500 truncate">
            {isEditMode ? (
              <span>ID: <code className="font-mono text-brand-gray-700">{form.id}</code></span>
            ) : form.id ? (
              <span>Slug: <code className="font-mono text-brand-gray-700">{form.id}</code></span>
            ) : (
              'Fill Product Name & Category to continue'
            )}
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSafeClose}
              disabled={saving}
              className="px-4 py-2 border border-brand-gray-300 hover:bg-white text-brand-gray-700 text-xs font-bold rounded transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-product-form"
              disabled={saving || hydrating || !isReadyToSubmit}
              className="px-5 py-2 bg-brand-green-600 hover:bg-brand-green-700 text-white text-xs font-bold rounded transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-sm"
            >
              {saving ? (
                <>
                  <FiLoader className="text-xs animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <FiSave className="text-xs" />
                  <span>{isEditMode ? 'Update Product' : 'Create Product'}</span>
                </>
              )}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
