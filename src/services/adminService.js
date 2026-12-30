import { supabase, isSupabaseConfigured } from './supabaseClient';
import { cacheInvalidate } from '../utils/queryCache';
import { normalizeCurrencyCode } from '../utils/marketLocation';

// ---------------------------------------------------------------------------
// Internal Helpers: snake_case DB ↔ camelCase Frontend
// ---------------------------------------------------------------------------

function productRowToFrontend(row) {
  if (!row) return null;
  const currency = normalizeCurrencyCode(row.currency || 'USD');
  return {
    id: row.id,
    category: row.category_id,
    name: row.name,
    brand: row.brand,
    manufacturer: row.manufacturer,
    marketer: row.marketer,
    price: row.price != null ? String(row.price) : null,
    currency,
    strength: row.strength,
    packagingSize: row.packaging_size,
    packagingType: row.packaging_type,
    saltComposition: row.salt_composition,
    countryOfOrigin: row.country_of_origin,
    originCountryCode: row.origin_country_code || null,
    minimumOrderQuantity: row.minimum_order_quantity,
    storage: row.storage,
    treatment: row.treatment,
    description: row.description,
    images: row.images || (row.thumbnail_url ? [row.thumbnail_url] : []),
    thumbnailUrl: row.thumbnail_url || (row.images && row.images[0]) || null,
    imageCount: row.image_count != null
      ? Number(row.image_count)
      : (row.images ? row.images.length : (row.thumbnail_url ? 1 : 0)),
    specifications: row.specifications || {},
    isActive: row.is_active !== false,
    createdAt: row.created_at,
    updatedAt: row.updated_at || null
  };
}

function productFrontendToRow(product) {
  const row = {};
  if (product.id !== undefined) row.id = product.id;
  if (product.category !== undefined) row.category_id = product.category;
  if (product.name !== undefined) row.name = product.name;
  if (product.brand !== undefined) row.brand = product.brand;
  if (product.manufacturer !== undefined) row.manufacturer = product.manufacturer;
  if (product.marketer !== undefined) row.marketer = product.marketer;
  if (product.price !== undefined) {
    row.price = product.price === '' || product.price == null ? null : parseFloat(product.price);
  }
  if (product.currency !== undefined) row.currency = normalizeCurrencyCode(product.currency);
  if (product.strength !== undefined) row.strength = product.strength;
  if (product.packagingSize !== undefined) row.packaging_size = product.packagingSize;
  if (product.packagingType !== undefined) row.packaging_type = product.packagingType;
  if (product.saltComposition !== undefined) row.salt_composition = product.saltComposition;
  if (product.countryOfOrigin !== undefined) row.country_of_origin = product.countryOfOrigin;
  if (product.originCountryCode !== undefined) row.origin_country_code = product.originCountryCode || null;
  if (product.minimumOrderQuantity !== undefined) row.minimum_order_quantity = product.minimumOrderQuantity;
  if (product.storage !== undefined) row.storage = product.storage;
  if (product.treatment !== undefined) row.treatment = product.treatment;
  if (product.description !== undefined) row.description = product.description;
  if (product.images !== undefined) row.images = product.images;
  if (product.specifications !== undefined) row.specifications = product.specifications;
  if (product.isActive !== undefined) row.is_active = product.isActive;
  return row;
}

function companyFrontendToRow(company) {
  const row = { id: 1 };
  if (company.name !== undefined) row.name = company.name;
  if (company.subtitle !== undefined) row.subtitle = company.subtitle;
  if (company.email !== undefined) row.email = company.email;
  if (company.phone !== undefined) row.phone = company.phone;
  if (company.whatsapp !== undefined) row.whatsapp = company.whatsapp;
  if (company.address !== undefined) row.address = company.address;
  if (company.businessHours !== undefined) row.business_hours = company.businessHours;
  if (company.googleMapsEmbedUrl !== undefined) row.google_maps_embed_url = company.googleMapsEmbedUrl;
  if (company.aboutShort !== undefined) row.about_short = company.aboutShort;
  if (company.aboutFull !== undefined) row.about_full = company.aboutFull;
  return row;
}

function companyRowToFrontend(row) {
  if (!row) return null;
  return {
    name: row.name || '',
    subtitle: row.subtitle || '',
    email: row.email || '',
    phone: row.phone || '',
    whatsapp: row.whatsapp || '',
    address: row.address || '',
    businessHours: row.business_hours || '',
    googleMapsEmbedUrl: row.google_maps_embed_url || '',
    aboutShort: row.about_short || '',
    aboutFull: row.about_full && Object.keys(row.about_full).length > 0
      ? row.about_full
      : {}
  };
}

/**
 * Strip characters that have special syntax meaning in PostgREST `.or()` filters
 * so user search input never breaks the query string.
 */
function sanitizeSearchTerm(raw) {
  return String(raw || '')
    .trim()
    .replace(/[,()*%\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALLOWED_SORT_COLUMNS = new Set([
  'created_at',
  'updated_at',
  'name',
  'brand',
  'price',
  'category_id',
  'is_active',
  'image_count'
]);

function applyProductFilters(query, {
  category = 'all',
  search = '',
  status = 'all',
  issue = 'all',
  currency = 'all',
  origin = 'all'
} = {}) {
  if (category && category !== 'all') {
    query = query.eq('category_id', category);
  }
  if (status === 'active') {
    query = query.eq('is_active', true);
  } else if (status === 'inactive') {
    query = query.eq('is_active', false);
  }
  if (currency && currency !== 'all') {
    query = query.eq('currency', currency);
  }
  if (origin && origin !== 'all') {
    query = query.eq('origin_country_code', origin);
  }

  // Data-quality / "Needs Attention" quick filters
  if (issue === 'missing_image') {
    query = query.is('thumbnail_url', null);
  } else if (issue === 'zero_price') {
    query = query.or('price.is.null,price.lte.0');
  } else if (issue === 'missing_salt') {
    query = query.or('salt_composition.is.null,salt_composition.eq.');
  } else if (issue === 'missing_moq') {
    query = query.or('minimum_order_quantity.is.null,minimum_order_quantity.eq.');
  } else if (issue === 'missing_description') {
    query = query.or('description.is.null,description.eq.');
  } else if (issue === 'missing_strength') {
    query = query.or('strength.is.null,strength.eq.');
  } else if (issue === 'missing_storage') {
    query = query.or('storage.is.null,storage.eq.');
  } else if (issue === 'missing_packaging') {
    query = query.or('packaging_size.is.null,packaging_size.eq.');
  }

  const clean = sanitizeSearchTerm(search);
  if (clean) {
    query = query.or(
      `name.ilike.%${clean}%,brand.ilike.%${clean}%,salt_composition.ilike.%${clean}%,id.ilike.%${clean}%`
    );
  }

  return query;
}

// ===========================================================================
// AUDIT LOGGING
// ===========================================================================

export async function logAuditEvent({ action, entityType, entityId, changes = {} }) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    const email = user?.email || 'unknown';
    await supabase.from('admin_audit_logs').insert([{
      actor_email: email,
      action,
      entity_type: entityType,
      entity_id: String(entityId),
      changes
    }]);
  } catch (err) {
    console.warn('[4Core Exim] Audit log failed:', err.message);
  }
}

export const getAuditLogs = async ({
  page = 1,
  pageSize = 30,
  action = 'all',
  entityType = 'all',
  search = ''
} = {}) => {
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('admin_audit_logs')
    .select('*', { count: 'exact' });

  if (action && action !== 'all') query = query.eq('action', action);
  if (entityType && entityType !== 'all') query = query.eq('entity_type', entityType);

  const clean = sanitizeSearchTerm(search);
  if (clean) {
    query = query.or(`actor_email.ilike.%${clean}%,entity_id.ilike.%${clean}%`);
  }

  const { data, count, error } = await query
    .order('created_at', { ascending: false })
    .range(from, to);

  if (error) throw error;
  return {
    logs: data || [],
    totalCount: count || 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count || 0) / pageSize))
  };
};

// ===========================================================================
// ERROR MAPPING
// ===========================================================================

export function mapSupabaseError(error) {
  if (!error) return 'An unknown error occurred.';
  const code = error.code || '';
  const msg = error.message || '';

  if (code === '23505' || msg.includes('duplicate key')) {
    if (msg.includes('products_pkey')) {
      return 'A product with this ID (slug) already exists. Please use a different name or customize the slug.';
    }
    return 'A record with this identifier already exists.';
  }
  if (code === '23503' || msg.includes('foreign key')) {
    if (msg.includes('category_id')) {
      return 'The selected category does not exist in the database. Please choose a valid category.';
    }
    return 'A referenced record does not exist. Please check your selections.';
  }
  if (code === '42501' || msg.includes('permission denied') || msg.includes('new row violates row-level security')) {
    return 'Permission denied. Your Trade Desk session may have expired — please sign in again.';
  }
  if (code === '42P01') {
    return 'A required database table is missing. Please contact the system administrator.';
  }
  return msg || 'An unexpected database error occurred. Please try again.';
}

// ===========================================================================
// CACHE INVALIDATION
// ===========================================================================

export const invalidateCatalogCache = () => {
  cacheInvalidate('categories:');
  cacheInvalidate('countries:');
  cacheInvalidate('fx_rates');
};

// ===========================================================================
// EXACT CATALOG STATS (1-query RPC + resilient fallback)
// ===========================================================================

export const getAdminCatalogStats = async () => {
  if (!isSupabaseConfigured) {
    return {
      totalProducts: 0,
      activeProducts: 0,
      inactiveProducts: 0,
      missingImage: 0,
      activeMissingImage: 0,
      zeroPrice: 0,
      activeZeroPrice: 0,
      missingSalt: 0,
      activeMissingSalt: 0,
      missingMoq: 0,
      activeMissingMoq: 0,
      missingDescription: 0,
      activeMissingDescription: 0,
      missingStrength: 0,
      missingStorage: 0,
      missingPackaging: 0,
      ipCount: 0,
      bpCount: 0,
      uspCount: 0,
      totalCategories: 0,
      activeCategories: 0,
      emptyCategories: 0,
      totalInquiries: 0,
      newInquiries: 0,
      contactedInquiries: 0,
      quotedInquiries: 0,
      closedInquiries: 0
    };
  }

  try {
    const { data, error } = await supabase.rpc('get_admin_catalog_stats');
    if (error) throw error;
    if (data) return data;
  } catch (err) {
    console.warn('[4Core Exim] get_admin_catalog_stats RPC unavailable, using exact HEAD counts:', err.message);
  }

  // Fallback before migration 007 is applied: parallel exact count-only queries (zero row payloads)
  const headCount = async (table, apply) => {
    let q = supabase.from(table).select('id', { count: 'exact', head: true });
    if (apply) q = apply(q);
    const { count, error } = await q;
    if (error) return 0;
    return count || 0;
  };

  const [
    totalProducts,
    activeProducts,
    inactiveProducts,
    missingImage,
    activeMissingImage,
    zeroPrice,
    activeZeroPrice,
    missingSalt,
    activeMissingSalt,
    missingMoq,
    activeMissingMoq,
    missingDescription,
    activeMissingDescription,
    totalCategories,
    activeCategories,
    totalInquiries,
    newInquiries
  ] = await Promise.all([
    headCount('products'),
    headCount('products', (q) => q.eq('is_active', true)),
    headCount('products', (q) => q.eq('is_active', false)),
    headCount('products', (q) => q.is('thumbnail_url', null)),
    headCount('products', (q) => q.eq('is_active', true).is('thumbnail_url', null)),
    headCount('products', (q) => q.or('price.is.null,price.lte.0')),
    headCount('products', (q) => q.eq('is_active', true).or('price.is.null,price.lte.0')),
    headCount('products', (q) => q.or('salt_composition.is.null,salt_composition.eq.')),
    headCount('products', (q) => q.eq('is_active', true).or('salt_composition.is.null,salt_composition.eq.')),
    headCount('products', (q) => q.or('minimum_order_quantity.is.null,minimum_order_quantity.eq.')),
    headCount('products', (q) => q.eq('is_active', true).or('minimum_order_quantity.is.null,minimum_order_quantity.eq.')),
    headCount('products', (q) => q.or('description.is.null,description.eq.')),
    headCount('products', (q) => q.eq('is_active', true).or('description.is.null,description.eq.')),
    headCount('categories'),
    headCount('categories', (q) => q.eq('is_active', true)),
    headCount('inquiries'),
    headCount('inquiries', (q) => q.eq('status', 'new'))
  ]);

  return {
    totalProducts,
    activeProducts,
    inactiveProducts,
    missingImage,
    activeMissingImage,
    zeroPrice,
    activeZeroPrice,
    missingSalt,
    activeMissingSalt,
    missingMoq,
    activeMissingMoq,
    missingDescription,
    activeMissingDescription,
    missingStrength: 0,
    missingStorage: 0,
    missingPackaging: 0,
    ipCount: null,
    bpCount: null,
    uspCount: null,
    totalCategories,
    activeCategories,
    emptyCategories: null,
    totalInquiries,
    newInquiries,
    contactedInquiries: 0,
    quotedInquiries: 0,
    closedInquiries: 0
  };
};

// ===========================================================================
// PAGINATED ADMIN PRODUCTS (Server-Side)
// ===========================================================================

export const getAdminProductsPaginated = async ({
  page = 1,
  pageSize = 20,
  category = 'all',
  search = '',
  status = 'all',
  issue = 'all',
  currency = 'all',
  origin = 'all',
  sortBy = 'created_at',
  sortOrder = 'desc'
} = {}) => {
  const safePageSize = Math.min(Math.max(Number(pageSize) || 20, 10), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const safeSort = ALLOWED_SORT_COLUMNS.has(sortBy) ? sortBy : 'created_at';
  const from = (safePage - 1) * safePageSize;
  const to = from + safePageSize - 1;

  let query = supabase
    .from('products')
    .select(
      'id, name, brand, category_id, price, currency, strength, packaging_size, salt_composition, minimum_order_quantity, origin_country_code, is_active, created_at, updated_at, thumbnail_url, image_count',
      { count: 'exact' }
    );

  query = applyProductFilters(query, { category, search, status, issue, currency, origin });
  query = query
    .order(safeSort, { ascending: sortOrder === 'asc', nullsFirst: false })
    .order('id', { ascending: true })
    .range(from, to);

  const { data, count, error } = await query;
  if (error) throw error;

  return {
    products: (data || []).map(productRowToFrontend),
    totalCount: count || 0,
    page: safePage,
    pageSize: safePageSize,
    totalPages: Math.max(1, Math.ceil((count || 0) / safePageSize))
  };
};

/**
 * Fetch ALL products matching filters (chunked in 1,000-row PostgREST pages)
 * for accurate full-catalog CSV exports.
 */
export const fetchAllAdminProductsForExport = async (filters = {}) => {
  const PAGE = 1000;
  const all = [];

  for (let offset = 0; ; offset += PAGE) {
    let query = supabase
      .from('products')
      .select(
        'id, name, category_id, brand, manufacturer, marketer, price, currency, strength, packaging_size, packaging_type, salt_composition, country_of_origin, origin_country_code, minimum_order_quantity, storage, treatment, description, thumbnail_url, images, is_active'
      );

    query = applyProductFilters(query, filters);
    query = query.order('id', { ascending: true }).range(offset, offset + PAGE - 1);

    const { data, error } = await query;
    if (error) throw error;

    const batch = (data || []).map(productRowToFrontend);
    all.push(...batch);
    if (batch.length < PAGE) break;
  }

  logAuditEvent({
    action: 'bulk_export',
    entityType: 'product',
    entityId: 'export',
    changes: { count: all.length, filters }
  });

  return all;
};

/**
 * Legacy non-paginated helper (kept for compatibility).
 */
export const getAdminProducts = async (filters = {}) => {
  return fetchAllAdminProductsForExport(filters);
};

// ===========================================================================
// CATEGORIES (Admin — all including inactive + split counts)
// ===========================================================================

export const getAllCategories = async () => {
  if (!isSupabaseConfigured) {
    return [];
  }

  try {
    const { data, error } = await supabase.rpc('get_admin_category_counts');
    if (error) throw error;
    if (Array.isArray(data)) {
      return data.map((cat) => ({
        id: cat.id,
        name: cat.name,
        image: cat.image,
        sortOrder: cat.sort_order,
        isActive: cat.is_active,
        productCount: Number(cat.product_count) || 0,
        activeCount: Number(cat.active_count) || 0,
        inactiveCount: Number(cat.inactive_count) || 0
      }));
    }
  } catch {
    // Fallback before migration 007 is applied
  }

  const { data, error } = await supabase
    .from('categories')
    .select('*, products(count)')
    .order('sort_order', { ascending: true });

  if (error) throw error;

  return data.map((cat) => ({
    id: cat.id,
    name: cat.name,
    image: cat.image,
    sortOrder: cat.sort_order,
    isActive: cat.is_active,
    productCount: cat.products?.[0]?.count || 0,
    activeCount: null,
    inactiveCount: null
  }));
};

export const mergeCategory = async (sourceCategoryId, targetCategoryId, deactivateSource = true) => {
  if (!sourceCategoryId || !targetCategoryId || sourceCategoryId === targetCategoryId) {
    throw new Error('Choose a different target category to merge into.');
  }

  try {
    const { data, error } = await supabase.rpc('admin_merge_category', {
      p_source_category_id: sourceCategoryId,
      p_target_category_id: targetCategoryId,
      p_deactivate_source: deactivateSource
    });
    if (error) throw error;
    invalidateCatalogCache();
    logAuditEvent({
      action: 'update',
      entityType: 'category',
      entityId: sourceCategoryId,
      changes: { mergedInto: targetCategoryId, movedProducts: data, deactivated: deactivateSource }
    });
    return Number(data) || 0;
  } catch (rpcErr) {
    // Client-side fallback if migration 007 RPC is not yet installed
    if (!/admin_merge_category|function/i.test(rpcErr.message || '')) throw rpcErr;

    const { data: updated, error: updErr } = await supabase
      .from('products')
      .update({ category_id: targetCategoryId })
      .eq('category_id', sourceCategoryId)
      .select('id');
    if (updErr) throw updErr;

    if (deactivateSource) {
      await supabase
        .from('categories')
        .update({ is_active: false })
        .eq('id', sourceCategoryId);
    }
    invalidateCatalogCache();
    const moved = (updated || []).length;
    logAuditEvent({
      action: 'update',
      entityType: 'category',
      entityId: sourceCategoryId,
      changes: { mergedInto: targetCategoryId, movedProducts: moved, deactivated: deactivateSource }
    });
    return moved;
  }
};

// ===========================================================================
// PRODUCTS CRUD & BULK OPS (Admin)
// ===========================================================================

export const getAdminProductById = async (id) => {
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('id', id)
    .single();

  if (error) throw error;
  return productRowToFrontend(data);
};

export const checkProductSlugAvailable = async (slug) => {
  const clean = (slug || '').trim();
  if (!clean) return false;
  const { data, error } = await supabase
    .from('products')
    .select('id')
    .eq('id', clean)
    .maybeSingle();

  if (error) throw error;
  return !data;
};

export const createProduct = async (productData) => {
  const row = productFrontendToRow(productData);

  const { data, error } = await supabase
    .from('products')
    .insert([row])
    .select()
    .single();

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'create', entityType: 'product', entityId: data.id, changes: row });
  return productRowToFrontend(data);
};

export const updateProduct = async (id, productData) => {
  const row = productFrontendToRow(productData);

  const { data, error } = await supabase
    .from('products')
    .update(row)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'update', entityType: 'product', entityId: id, changes: row });
  return productRowToFrontend(data);
};

export const duplicateProduct = async (id) => {
  const source = await getAdminProductById(id);
  const baseSlug = `${source.id}-copy`;
  let candidate = baseSlug;
  let n = 2;
  while (!(await checkProductSlugAvailable(candidate)) && n < 50) {
    candidate = `${baseSlug}-${n}`;
    n += 1;
  }

  return createProduct({
    ...source,
    id: candidate,
    name: `${source.name} (Copy)`,
    isActive: false
  });
};

export const deleteProduct = async (id) => {
  const { error } = await supabase
    .from('products')
    .update({ is_active: false })
    .eq('id', id);

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'delete', entityType: 'product', entityId: id });
};

export const hardDeleteProduct = async (id) => {
  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', id);

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'delete', entityType: 'product', entityId: id, changes: { permanent: true } });
};

export const toggleProductActive = async (id, isActive) => {
  const { data, error } = await supabase
    .from('products')
    .update({ is_active: isActive })
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'status_change', entityType: 'product', entityId: id, changes: { is_active: isActive } });
  return productRowToFrontend(data);
};

/**
 * Bulk update a set of products by IDs (chunked safely for large selections).
 */
export const bulkUpdateProducts = async (ids, patch) => {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))];
  if (uniqueIds.length === 0) return 0;

  const row = productFrontendToRow(patch);
  const CHUNK = 200;
  let totalUpdated = 0;

  for (let i = 0; i < uniqueIds.length; i += CHUNK) {
    const slice = uniqueIds.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from('products')
      .update(row)
      .in('id', slice)
      .select('id');
    if (error) throw error;
    totalUpdated += (data || []).length;
  }

  invalidateCatalogCache();
  logAuditEvent({
    action: patch.isActive !== undefined && Object.keys(patch).length === 1 ? 'status_change' : 'update',
    entityType: 'product',
    entityId: `bulk:${totalUpdated}`,
    changes: { idsCount: uniqueIds.length, patch: row }
  });
  return totalUpdated;
};

export const bulkHardDeleteProducts = async (ids) => {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))];
  if (uniqueIds.length === 0) return 0;

  const CHUNK = 200;
  let totalDeleted = 0;
  for (let i = 0; i < uniqueIds.length; i += CHUNK) {
    const slice = uniqueIds.slice(i, i + CHUNK);
    const { data, error } = await supabase
      .from('products')
      .delete()
      .in('id', slice)
      .select('id');
    if (error) throw error;
    totalDeleted += (data || []).length;
  }

  invalidateCatalogCache();
  logAuditEvent({
    action: 'delete',
    entityType: 'product',
    entityId: `bulk:${totalDeleted}`,
    changes: { permanent: true, idsCount: uniqueIds.length }
  });
  return totalDeleted;
};

// ===========================================================================
// PRODUCT MARKETS (Country Targeting)
// ===========================================================================

export const getProductMarkets = async (productId) => {
  const { data, error } = await supabase
    .from('product_markets')
    .select('country_code, priority, is_featured, preferred_currency, notes')
    .eq('product_id', productId)
    .order('priority', { ascending: false });

  if (error) throw error;
  return data || [];
};

export const upsertProductMarket = async ({
  productId,
  countryCode,
  priority = 50,
  isFeatured = false,
  preferredCurrency = null,
  notes = null
}) => {
  const { data, error } = await supabase
    .from('product_markets')
    .upsert([{
      product_id: productId,
      country_code: countryCode.toUpperCase(),
      priority: Number(priority) || 0,
      is_featured: Boolean(isFeatured),
      preferred_currency: preferredCurrency || null,
      notes: notes || null
    }], { onConflict: 'product_id,country_code' })
    .select()
    .single();

  if (error) throw error;
  return data;
};

export const deleteProductMarket = async (productId, countryCode) => {
  const { error } = await supabase
    .from('product_markets')
    .delete()
    .eq('product_id', productId)
    .eq('country_code', countryCode);

  if (error) throw error;
};

// ===========================================================================
// CATEGORIES CRUD (Admin)
// ===========================================================================

export const createCategory = async (categoryData) => {
  const { data, error } = await supabase
    .from('categories')
    .insert([{
      id: categoryData.id,
      name: categoryData.name,
      image: categoryData.image || null,
      sort_order: categoryData.sortOrder || 0,
      is_active: true
    }])
    .select()
    .single();

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'create', entityType: 'category', entityId: data.id });
  return data;
};

export const updateCategory = async (id, categoryData) => {
  const updates = {};
  if (categoryData.name !== undefined) updates.name = categoryData.name;
  if (categoryData.image !== undefined) updates.image = categoryData.image || null;
  if (categoryData.sortOrder !== undefined) updates.sort_order = Number(categoryData.sortOrder) || 0;
  if (categoryData.isActive !== undefined) updates.is_active = categoryData.isActive;

  const { data, error } = await supabase
    .from('categories')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'update', entityType: 'category', entityId: id, changes: updates });
  return data;
};

export const deleteCategory = async (id) => {
  const { error } = await supabase
    .from('categories')
    .update({ is_active: false })
    .eq('id', id);

  if (error) throw error;
  invalidateCatalogCache();
  logAuditEvent({ action: 'delete', entityType: 'category', entityId: id });
};

// ===========================================================================
// COMPANY SETTINGS (Admin)
// ===========================================================================

export const updateCompanySettings = async (companyData) => {
  const row = companyFrontendToRow(companyData);

  const { data, error } = await supabase
    .from('company_settings')
    .update(row)
    .eq('id', 1)
    .select()
    .single();

  if (error) throw error;
  logAuditEvent({ action: 'update', entityType: 'company', entityId: '1', changes: row });
  return companyRowToFrontend(data);
};
