import { supabase, isSupabaseConfigured } from './supabaseClient';
import { summarizeCountryInterest } from '../utils/countryInterestRank';
import { logAuditEvent } from './adminService';

// ===========================================================================
// B2B INQUIRY FUNCTIONS
// ===========================================================================

/**
 * Submit a B2B inquiry (public — anyone can insert).
 * Includes anti-spam honeypot and timing guards.
 */
export const submitInquiry = async (inquiryData, { honeypotValue = '', formMountedAt = null } = {}) => {
  if (honeypotValue && honeypotValue.trim() !== '') {
    console.warn('[4Core Exim] Spam submission detected (honeypot triggered).');
    return { id: 'discarded', status: 'spam_blocked' };
  }

  if (formMountedAt) {
    const elapsed = Date.now() - formMountedAt;
    if (elapsed < 2000) {
      console.warn('[4Core Exim] Spam submission detected (submitted too fast:', elapsed, 'ms).');
      return { id: 'discarded', status: 'spam_blocked' };
    }
  }

  const visitorTz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {
      return null;
    }
  })();
  const visitorLocale = typeof navigator !== 'undefined'
    ? (navigator.language || null)
    : null;

  const row = {
    product_id: inquiryData.productId || null,
    product_name: inquiryData.productName || null,
    category_name: inquiryData.categoryName || null,
    category_id: inquiryData.categoryId || null,
    phone: inquiryData.phone || null,
    country_code: inquiryData.countryCode || null,
    market_country: inquiryData.marketCountry
      ? String(inquiryData.marketCountry).toUpperCase()
      : null,
    timezone: inquiryData.timezone || visitorTz,
    locale: inquiryData.locale || visitorLocale,
    business_name: inquiryData.businessName || null,
    incoterm: inquiryData.incoterm || null,
    destination_port: inquiryData.destinationPort || null,
    status: 'new'
  };

  const { data, error } = await supabase
    .from('inquiries')
    .insert([row])
    .select()
    .single();

  if (
    error &&
    /market_country|timezone|locale|category_id|foreign key|violates/i.test(error.message || '')
  ) {
    const legacy = {
      product_id: row.product_id,
      product_name: row.product_name,
      category_name: row.category_name,
      phone: row.phone,
      country_code: row.country_code,
      business_name: row.business_name,
      incoterm: row.incoterm,
      destination_port: row.destination_port,
      status: 'new'
    };
    const retry = await supabase.from('inquiries').insert([legacy]).select().single();
    if (retry.error) throw retry.error;
    return retry.data;
  }

  if (error) throw error;
  return data;
};

/**
 * Get inquiries with optional status filter, search, and pagination (admin only).
 */
export const getInquiries = async ({ status = 'all', search = '', page = 1, pageSize = 50 } = {}) => {
  let query = supabase
    .from('inquiries')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false });

  if (status && status !== 'all') {
    query = query.eq('status', status);
  }
  const clean = String(search || '').trim().replace(/[,()*%\\]/g, ' ').trim();
  if (clean) {
    query = query.or(
      `product_name.ilike.%${clean}%,business_name.ilike.%${clean}%,phone.ilike.%${clean}%,destination_port.ilike.%${clean}%`
    );
  }

  const from = (Math.max(page, 1) - 1) * pageSize;
  const { data, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return data || [];
};

export const getInquiriesPaginated = async ({ status = 'all', search = '', page = 1, pageSize = 25 } = {}) => {
  const from = (Math.max(page, 1) - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = supabase
    .from('inquiries')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false });

  if (status && status !== 'all') query = query.eq('status', status);
  const clean = String(search || '').trim().replace(/[,()*%\\]/g, ' ').trim();
  if (clean) {
    query = query.or(
      `product_name.ilike.%${clean}%,business_name.ilike.%${clean}%,phone.ilike.%${clean}%,destination_port.ilike.%${clean}%`
    );
  }

  const { data, count, error } = await query.range(from, to);
  if (error) throw error;
  return {
    inquiries: data || [],
    totalCount: count || 0,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil((count || 0) / pageSize))
  };
};

export const getInquiryStatusCounts = async () => {
  const statuses = ['new', 'contacted', 'quoted', 'closed'];
  const countFor = async (status = null) => {
    let q = supabase.from('inquiries').select('id', { count: 'exact', head: true });
    if (status) q = q.eq('status', status);
    const { count, error } = await q;
    if (error) return 0;
    return count || 0;
  };
  const [all, ...rest] = await Promise.all([countFor(null), ...statuses.map(countFor)]);
  return {
    all,
    new: rest[0],
    contacted: rest[1],
    quoted: rest[2],
    closed: rest[3]
  };
};

/**
 * Update inquiry status or internal notes (admin only).
 */
export const updateInquiryStatus = async (id, updates) => {
  const row = {};
  if (updates.status) row.status = updates.status;
  if (updates.notes !== undefined) row.notes = updates.notes;

  const { data, error } = await supabase
    .from('inquiries')
    .update(row)
    .eq('id', id)
    .select()
    .single();

  if (error) throw error;
  logAuditEvent({ action: 'status_change', entityType: 'inquiry', entityId: id, changes: row });
  return data;
};

/**
 * Delete an inquiry (admin only — requires DELETE RLS policy from migration 007).
 */
export const deleteInquiry = async (id) => {
  const { error } = await supabase
    .from('inquiries')
    .delete()
    .eq('id', id);

  if (error) throw error;
  logAuditEvent({ action: 'delete', entityType: 'inquiry', entityId: id });
};

/**
 * Country-interest summary for admin (what each market usually looks for).
 */
export const getCountryInterestSummary = async (limit = 20) => {
  if (!isSupabaseConfigured) return [];

  try {
    const { data, error } = await supabase.rpc('get_country_interest_summary', {
      p_limit: limit
    });
    if (error) throw error;
    return (data || []).map((row) => ({
      country: row.country_code,
      countryName: row.country_name,
      inquiryWeight: Number(row.inquiry_weight) || 0,
      inquiryCount: Number(row.inquiry_count) || 0,
      topProductId: row.top_product_id,
      topProductName: row.top_product_name,
      topCategoryId: row.top_category_id,
      topCategoryName: row.top_category_name
    }));
  } catch (err) {
    console.warn('[4Core Exim] interest summary RPC unavailable, using inquiries:', err.message);
    const inquiries = await getInquiries({ status: 'all', pageSize: 500 });
    return summarizeCountryInterest(inquiries).slice(0, limit);
  }
};
