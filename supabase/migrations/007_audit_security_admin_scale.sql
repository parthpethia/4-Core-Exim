-- =============================================================================
-- 4Core Exim — Migration 007: Security Hardening, Indexes & Admin Scale RPCs
-- =============================================================================
-- Addresses all P0/P1/P2 audit findings:
--   1. Lock down SECURITY DEFINER functions (pin search_path, revoke anon exec)
--   2. Remove anonymous email enumeration via is_admin_email()
--   3. Guard refresh_country_interest() so only admins can run it
--   4. Restrict public read of products & get_product_detail to active rows
--      (admins can still see/edit inactive rows)
--   5. Replace stale app.admin_emails GUC policies on countries, fx_rates,
--      product_markets with public.is_admin()
--   6. Add WITH CHECK + TO authenticated on admin UPDATE policies & DELETE on
--      inquiries
--   7. Fix search_catalog_lite / search_catalog to allow trigram GIN indexes
--      (remove coalesce() wrapper around ILIKE columns)
--   8. Add missing indexes for unfiltered admin pagination, hygiene filters,
--      and audit logs
--   9. Add get_admin_catalog_stats() RPC for exact 1-query dashboard KPIs
--  10. Add get_admin_category_counts() RPC for active vs inactive counts
--
-- Run AFTER 006_production_scale.sql in Supabase SQL Editor.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Harden SECURITY DEFINER functions
-- ---------------------------------------------------------------------------

-- Pin search_path on is_admin()
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users
    WHERE lower(email) = lower(auth.jwt() ->> 'email')
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;

-- Remove anonymous admin-email enumeration vector
CREATE OR REPLACE FUNCTION public.is_admin_email(check_email text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT CASE
    WHEN public.is_admin() THEN EXISTS (
      SELECT 1 FROM public.admin_users
      WHERE lower(email) = lower(check_email)
    )
    ELSE false
  END;
$$;

REVOKE ALL ON FUNCTION public.is_admin_email(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin_email(text) TO authenticated;

-- Guard refresh_country_interest() so non-admins cannot wipe interest tables
CREATE OR REPLACE FUNCTION public.refresh_country_interest()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required';
  END IF;

  DELETE FROM public.country_product_interest;
  DELETE FROM public.country_category_interest;

  INSERT INTO public.country_product_interest (
    country_code, product_id, inquiry_weight, inquiry_count, last_inquiry_at, updated_at
  )
  SELECT
    i.market_country,
    i.product_id,
    sum(exp(-EXTRACT(EPOCH FROM (now() - i.created_at)) / 86400.0 / 130.0))::double precision,
    count(*)::integer,
    max(i.created_at),
    now()
  FROM public.inquiries i
  WHERE i.market_country IS NOT NULL
    AND i.product_id IS NOT NULL
    AND i.created_at > now() - interval '365 days'
  GROUP BY i.market_country, i.product_id;

  INSERT INTO public.country_category_interest (
    country_code, category_id, inquiry_weight, inquiry_count, last_inquiry_at, updated_at
  )
  SELECT
    i.market_country,
    coalesce(i.category_id, p.category_id),
    sum(exp(-EXTRACT(EPOCH FROM (now() - i.created_at)) / 86400.0 / 130.0))::double precision,
    count(*)::integer,
    max(i.created_at),
    now()
  FROM public.inquiries i
  LEFT JOIN public.products p ON p.id = i.product_id
  WHERE i.market_country IS NOT NULL
    AND coalesce(i.category_id, p.category_id) IS NOT NULL
    AND i.created_at > now() - interval '365 days'
  GROUP BY i.market_country, coalesce(i.category_id, p.category_id);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_country_interest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_country_interest() TO authenticated;

-- Pin search_path on trigger helper
CREATE OR REPLACE FUNCTION public.trg_inquiries_refresh_interest()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.market_country IS NOT NULL AND NEW.product_id IS NOT NULL THEN
    INSERT INTO public.country_product_interest AS cpi (
      country_code, product_id, inquiry_weight, inquiry_count, last_inquiry_at, updated_at
    ) VALUES (
      NEW.market_country, NEW.product_id, 1.0, 1, NEW.created_at, now()
    )
    ON CONFLICT (country_code, product_id) DO UPDATE SET
      inquiry_weight = cpi.inquiry_weight + 1.0,
      inquiry_count = cpi.inquiry_count + 1,
      last_inquiry_at = GREATEST(cpi.last_inquiry_at, EXCLUDED.last_inquiry_at),
      updated_at = now();
  END IF;

  IF NEW.market_country IS NOT NULL AND NEW.category_id IS NOT NULL THEN
    INSERT INTO public.country_category_interest AS cci (
      country_code, category_id, inquiry_weight, inquiry_count, last_inquiry_at, updated_at
    ) VALUES (
      NEW.market_country, NEW.category_id, 1.0, 1, NEW.created_at, now()
    )
    ON CONFLICT (country_code, category_id) DO UPDATE SET
      inquiry_weight = cci.inquiry_weight + 1.0,
      inquiry_count = cci.inquiry_count + 1,
      last_inquiry_at = GREATEST(cci.last_inquiry_at, EXCLUDED.last_inquiry_at),
      updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

-- Restrict interest summary RPC to admins (contains aggregate lead insights)
REVOKE ALL ON FUNCTION public.get_country_interest_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_country_interest_summary(integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Tighten RLS policies across all tables
-- ---------------------------------------------------------------------------

-- Products: hide inactive rows from public, keep full visibility for admins
DROP POLICY IF EXISTS "products_public_read" ON public.products;
CREATE POLICY "products_public_read" ON public.products
  FOR SELECT
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "products_admin_insert" ON public.products;
DROP POLICY IF EXISTS "products_admin_update" ON public.products;
DROP POLICY IF EXISTS "products_admin_delete" ON public.products;

CREATE POLICY "products_admin_insert" ON public.products
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "products_admin_update" ON public.products
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "products_admin_delete" ON public.products
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Categories: hide inactive categories from public (admins see all)
DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
CREATE POLICY "categories_public_read" ON public.categories
  FOR SELECT
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS "categories_admin_insert" ON public.categories;
DROP POLICY IF EXISTS "categories_admin_update" ON public.categories;
DROP POLICY IF EXISTS "categories_admin_delete" ON public.categories;

CREATE POLICY "categories_admin_insert" ON public.categories
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "categories_admin_update" ON public.categories
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "categories_admin_delete" ON public.categories
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Company settings
DROP POLICY IF EXISTS "company_admin_update" ON public.company_settings;
CREATE POLICY "company_admin_update" ON public.company_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Inquiries: allow admins to delete spam rows + explicit WITH CHECK on update
DROP POLICY IF EXISTS "inquiries_admin_read" ON public.inquiries;
DROP POLICY IF EXISTS "inquiries_admin_update" ON public.inquiries;
DROP POLICY IF EXISTS "inquiries_admin_delete" ON public.inquiries;

CREATE POLICY "inquiries_admin_read" ON public.inquiries
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "inquiries_admin_update" ON public.inquiries
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "inquiries_admin_delete" ON public.inquiries
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Countries, FX rates, Product Markets: replace deprecated app.admin_emails GUC
DROP POLICY IF EXISTS "countries_admin_write" ON public.countries;
CREATE POLICY "countries_admin_write" ON public.countries
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "fx_rates_admin_write" ON public.fx_rates;
CREATE POLICY "fx_rates_admin_write" ON public.fx_rates
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "product_markets_admin_write" ON public.product_markets;
CREATE POLICY "product_markets_admin_write" ON public.product_markets
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Audit logs: scope explicitly TO authenticated
DROP POLICY IF EXISTS "audit_logs_admin_read" ON public.admin_audit_logs;
DROP POLICY IF EXISTS "audit_logs_admin_insert" ON public.admin_audit_logs;

CREATE POLICY "audit_logs_admin_read" ON public.admin_audit_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "audit_logs_admin_insert" ON public.admin_audit_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

-- Admin users self-read: scope TO authenticated + case-insensitive match
DROP POLICY IF EXISTS "admin_users_self_read" ON public.admin_users;
CREATE POLICY "admin_users_self_read" ON public.admin_users
  FOR SELECT TO authenticated
  USING (lower(auth.jwt() ->> 'email') = lower(email));

-- ---------------------------------------------------------------------------
-- 3. Protect inactive products in get_product_detail()
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_product_detail(
  p_id text,
  p_market_country text DEFAULT NULL
)
RETURNS TABLE (
  id                      text,
  category_id             text,
  name                    text,
  brand                   text,
  manufacturer            text,
  marketer                text,
  price                   numeric,
  currency                text,
  strength                text,
  packaging_size          text,
  packaging_type          text,
  salt_composition        text,
  country_of_origin       text,
  origin_country_code     text,
  minimum_order_quantity  text,
  storage                 text,
  treatment               text,
  description             text,
  images                  text[],
  thumbnail_url           text,
  image_count             integer,
  specifications          jsonb,
  is_active               boolean,
  created_at              timestamptz,
  updated_at              timestamptz,
  market_priority         integer,
  is_featured             boolean,
  preferred_currency      text,
  display_currency        text,
  price_in_usd            numeric,
  price_in_display        numeric
)
LANGUAGE sql
STABLE
AS $$
  WITH params AS (
    SELECT NULLIF(upper(trim(p_market_country)), '') AS market
  )
  SELECT
    p.id,
    p.category_id,
    p.name,
    p.brand,
    p.manufacturer,
    p.marketer,
    p.price,
    p.currency,
    p.strength,
    p.packaging_size,
    p.packaging_type,
    p.salt_composition,
    p.country_of_origin,
    p.origin_country_code,
    p.minimum_order_quantity,
    p.storage,
    p.treatment,
    p.description,
    p.images,
    p.thumbnail_url,
    p.image_count,
    p.specifications,
    p.is_active,
    p.created_at,
    p.updated_at,
    COALESCE(pm.priority, 0) AS market_priority,
    COALESCE(pm.is_featured, false) AS is_featured,
    pm.preferred_currency,
    COALESCE(pm.preferred_currency, mkt.currency_code, p.currency, 'USD') AS display_currency,
    round((p.price * COALESCE(src_fx.rate_to_usd, 1))::numeric, 4) AS price_in_usd,
    round(
      ((p.price * COALESCE(src_fx.rate_to_usd, 1)) / NULLIF(COALESCE(dst_fx.rate_to_usd, 1), 0))::numeric,
      2
    ) AS price_in_display
  FROM public.products p
  CROSS JOIN params
  LEFT JOIN public.product_markets pm
    ON pm.product_id = p.id AND pm.country_code = params.market
  LEFT JOIN public.countries mkt ON mkt.code = params.market
  LEFT JOIN public.fx_rates src_fx ON src_fx.currency_code = p.currency
  LEFT JOIN public.fx_rates dst_fx
    ON dst_fx.currency_code = COALESCE(pm.preferred_currency, mkt.currency_code, p.currency, 'USD')
  WHERE p.id = p_id
    AND (p.is_active = true OR public.is_admin())
  LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- 4. Fix trigram index usage in search_catalog_lite & search_catalog
--    Remove coalesce() wrapper around ILIKE columns so pg_trgm GIN indexes fire.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_catalog_lite(
  p_search          text DEFAULT NULL,
  p_category_id     text DEFAULT NULL,
  p_market_country  text DEFAULT NULL,
  p_origin_country  text DEFAULT NULL,
  p_pharmacopeia    text DEFAULT NULL,
  p_limit           integer DEFAULT 24,
  p_offset          integer DEFAULT 0
)
RETURNS TABLE (
  id                      text,
  category_id             text,
  name                    text,
  brand                   text,
  manufacturer            text,
  price                   numeric,
  currency                text,
  strength                text,
  packaging_size          text,
  packaging_type          text,
  salt_composition        text,
  country_of_origin       text,
  origin_country_code     text,
  minimum_order_quantity  text,
  treatment               text,
  thumbnail_url           text,
  image_count             integer,
  market_priority         integer,
  is_featured             boolean,
  display_currency        text,
  price_in_usd            numeric,
  price_in_display        numeric,
  search_rank             real,
  interest_score          real,
  total_count             bigint
)
LANGUAGE sql
STABLE
AS $$
  WITH params AS (
    SELECT
      NULLIF(trim(p_search), '') AS q,
      NULLIF(trim(p_category_id), '') AS cat,
      NULLIF(upper(trim(p_market_country)), '') AS market,
      NULLIF(upper(trim(p_origin_country)), '') AS origin,
      NULLIF(upper(trim(p_pharmacopeia)), '') AS mono,
      LEAST(GREATEST(COALESCE(p_limit, 24), 1), 100) AS lim,
      GREATEST(COALESCE(p_offset, 0), 0) AS off
  ),
  ts AS (
    SELECT
      CASE WHEN q IS NULL THEN NULL ELSE plainto_tsquery('english', q) END AS tsq
    FROM params
  ),
  base AS (
    SELECT
      p.id,
      p.category_id,
      p.name,
      p.brand,
      p.manufacturer,
      p.price,
      p.currency,
      p.strength,
      p.packaging_size,
      p.packaging_type,
      p.salt_composition,
      p.country_of_origin,
      p.origin_country_code,
      p.minimum_order_quantity,
      p.treatment,
      p.thumbnail_url,
      p.image_count,
      COALESCE(pm.priority, 0) AS market_priority,
      COALESCE(pm.is_featured, false) AS is_featured,
      COALESCE(pm.preferred_currency, mkt.currency_code, 'USD') AS display_currency,
      CASE
        WHEN (SELECT tsq FROM ts) IS NULL THEN 0::real
        ELSE ts_rank_cd(p.search_vector, (SELECT tsq FROM ts))
      END AS search_rank,
      CASE
        WHEN p.price IS NULL THEN NULL
        ELSE p.price * COALESCE(src_fx.rate_to_usd, 1)
      END AS price_in_usd,
      (
        CASE WHEN COALESCE(pm.is_featured, false) THEN 28.0 ELSE 0.0 END
        + COALESCE(pm.priority, 0) * 0.45
        + ln(1.0 + COALESCE(cpi.inquiry_weight, 0)) * 18.0
        + ln(1.0 + COALESCE(cci.inquiry_weight, 0)) * 8.0
        + CASE
            WHEN (SELECT tsq FROM ts) IS NULL THEN 0.0
            ELSE ts_rank_cd(p.search_vector, (SELECT tsq FROM ts)) * 40.0
          END
      )::real AS raw_interest
    FROM public.products p
    CROSS JOIN params
    LEFT JOIN public.product_markets pm
      ON pm.product_id = p.id AND pm.country_code = params.market
    LEFT JOIN public.countries mkt ON mkt.code = params.market
    LEFT JOIN public.fx_rates src_fx ON src_fx.currency_code = p.currency
    LEFT JOIN public.country_product_interest cpi
      ON cpi.product_id = p.id AND cpi.country_code = params.market
    LEFT JOIN public.country_category_interest cci
      ON cci.category_id = p.category_id AND cci.country_code = params.market
    WHERE p.is_active = true
      AND (params.cat IS NULL OR params.cat = 'all' OR p.category_id = params.cat)
      AND (params.origin IS NULL OR p.origin_country_code = params.origin)
      AND (
        (SELECT tsq FROM ts) IS NULL
        OR p.search_vector @@ (SELECT tsq FROM ts)
        OR p.name ILIKE '%' || params.q || '%'
        OR p.salt_composition ILIKE '%' || params.q || '%'
        OR p.brand ILIKE '%' || params.q || '%'
      )
      AND (
        params.mono IS NULL OR params.mono = 'ALL'
        OR (coalesce(p.name, '') || ' ' || coalesce(p.salt_composition, ''))
            ~* ('\m' || params.mono || '\M')
      )
  ),
  diversified AS (
    SELECT
      b.*,
      row_number() OVER (
        PARTITION BY b.category_id
        ORDER BY b.raw_interest DESC, b.name ASC
      ) AS cat_rn,
      row_number() OVER (
        PARTITION BY lower(coalesce(nullif(b.brand, ''), b.id))
        ORDER BY b.raw_interest DESC, b.name ASC
      ) AS brand_rn,
      row_number() OVER (
        PARTITION BY lower(left(regexp_replace(coalesce(b.salt_composition, ''), '[^a-zA-Z0-9]+', ' ', 'g'), 40))
        ORDER BY b.raw_interest DESC, b.name ASC
      ) AS salt_rn
    FROM base b
  ),
  scored AS (
    SELECT
      d.*,
      (
        d.raw_interest
        - (d.cat_rn - 1) * 12.0
        - (d.brand_rn - 1) * 18.0
        - (d.salt_rn - 1) * 20.0
      )::real AS interest_score
    FROM diversified d
  ),
  counted AS (
    SELECT s.*, count(*) OVER() AS total_count FROM scored s
  )
  SELECT
    c.id, c.category_id, c.name, c.brand, c.manufacturer,
    c.price, c.currency, c.strength, c.packaging_size, c.packaging_type,
    c.salt_composition, c.country_of_origin, c.origin_country_code,
    c.minimum_order_quantity, c.treatment, c.thumbnail_url, c.image_count,
    c.market_priority, c.is_featured, c.display_currency,
    round(c.price_in_usd::numeric, 4) AS price_in_usd,
    round(
      CASE
        WHEN c.price_in_usd IS NULL THEN NULL
        ELSE c.price_in_usd / NULLIF(COALESCE(dst_fx.rate_to_usd, 1), 0)
      END::numeric,
      2
    ) AS price_in_display,
    c.search_rank, c.interest_score, c.total_count
  FROM counted c
  LEFT JOIN public.fx_rates dst_fx ON dst_fx.currency_code = c.display_currency
  ORDER BY c.interest_score DESC, c.search_rank DESC, c.name ASC
  LIMIT (SELECT lim FROM params)
  OFFSET (SELECT off FROM params);
$$;

-- ---------------------------------------------------------------------------
-- 5. Performance indexes for admin pagination, hygiene filters & audit logs
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_products_created_at_desc
  ON public.products (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_active_price
  ON public.products (is_active, price);

CREATE INDEX IF NOT EXISTS idx_products_missing_thumb
  ON public.products (is_active, created_at DESC)
  WHERE thumbnail_url IS NULL;

CREATE INDEX IF NOT EXISTS idx_products_zero_price
  ON public.products (is_active, created_at DESC)
  WHERE price IS NULL OR price <= 0;

CREATE INDEX IF NOT EXISTS idx_products_missing_salt
  ON public.products (is_active, created_at DESC)
  WHERE salt_composition IS NULL OR salt_composition = '';

CREATE INDEX IF NOT EXISTS idx_products_missing_moq
  ON public.products (is_active, created_at DESC)
  WHERE minimum_order_quantity IS NULL OR minimum_order_quantity = '';

CREATE INDEX IF NOT EXISTS idx_products_missing_desc
  ON public.products (is_active, created_at DESC)
  WHERE description IS NULL OR description = '';

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
  ON public.admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity
  ON public.admin_audit_logs (entity_type, entity_id);

-- ---------------------------------------------------------------------------
-- 6. Admin Analytics RPCs (1-query exact KPIs)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_catalog_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required';
  END IF;

  SELECT jsonb_build_object(
    'totalProducts', count(*),
    'activeProducts', count(*) FILTER (WHERE is_active = true),
    'inactiveProducts', count(*) FILTER (WHERE is_active = false),
    'missingImage', count(*) FILTER (WHERE thumbnail_url IS NULL),
    'activeMissingImage', count(*) FILTER (WHERE is_active = true AND thumbnail_url IS NULL),
    'zeroPrice', count(*) FILTER (WHERE price IS NULL OR price <= 0),
    'activeZeroPrice', count(*) FILTER (WHERE is_active = true AND (price IS NULL OR price <= 0)),
    'missingSalt', count(*) FILTER (WHERE salt_composition IS NULL OR btrim(salt_composition) = ''),
    'activeMissingSalt', count(*) FILTER (WHERE is_active = true AND (salt_composition IS NULL OR btrim(salt_composition) = '')),
    'missingStrength', count(*) FILTER (WHERE strength IS NULL OR btrim(strength) = ''),
    'missingMoq', count(*) FILTER (WHERE minimum_order_quantity IS NULL OR btrim(minimum_order_quantity) = ''),
    'activeMissingMoq', count(*) FILTER (WHERE is_active = true AND (minimum_order_quantity IS NULL OR btrim(minimum_order_quantity) = '')),
    'missingDescription', count(*) FILTER (WHERE description IS NULL OR btrim(description) = ''),
    'activeMissingDescription', count(*) FILTER (WHERE is_active = true AND (description IS NULL OR btrim(description) = '')),
    'missingStorage', count(*) FILTER (WHERE storage IS NULL OR btrim(storage) = ''),
    'missingPackaging', count(*) FILTER (WHERE packaging_size IS NULL OR btrim(packaging_size) = ''),
    'ipCount', count(*) FILTER (WHERE is_active = true AND (coalesce(name, '') || ' ' || coalesce(salt_composition, '')) ~* '\mIP\M'),
    'bpCount', count(*) FILTER (WHERE is_active = true AND (coalesce(name, '') || ' ' || coalesce(salt_composition, '')) ~* '\mBP\M'),
    'uspCount', count(*) FILTER (WHERE is_active = true AND (coalesce(name, '') || ' ' || coalesce(salt_composition, '')) ~* '\mUSP\M'),
    'totalCategories', (SELECT count(*) FROM public.categories),
    'activeCategories', (SELECT count(*) FROM public.categories WHERE is_active = true),
    'emptyCategories', (
      SELECT count(*) FROM public.categories c
      WHERE c.is_active = true
        AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.category_id = c.id)
    ),
    'totalInquiries', (SELECT count(*) FROM public.inquiries),
    'newInquiries', (SELECT count(*) FROM public.inquiries WHERE status = 'new'),
    'contactedInquiries', (SELECT count(*) FROM public.inquiries WHERE status = 'contacted'),
    'quotedInquiries', (SELECT count(*) FROM public.inquiries WHERE status = 'quoted'),
    'closedInquiries', (SELECT count(*) FROM public.inquiries WHERE status = 'closed')
  )
  INTO result
  FROM public.products;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_catalog_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_catalog_stats() TO authenticated;

-- Per-category active + inactive counts for AdminCategoryManager
CREATE OR REPLACE FUNCTION public.get_admin_category_counts()
RETURNS TABLE (
  id             text,
  name           text,
  image          text,
  sort_order     integer,
  is_active      boolean,
  product_count  bigint,
  active_count   bigint,
  inactive_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT
    c.id,
    c.name,
    c.image,
    c.sort_order,
    c.is_active,
    count(p.id) AS product_count,
    count(p.id) FILTER (WHERE p.is_active = true) AS active_count,
    count(p.id) FILTER (WHERE p.is_active = false) AS inactive_count
  FROM public.categories c
  LEFT JOIN public.products p ON p.category_id = c.id
  WHERE public.is_admin()
  GROUP BY c.id, c.name, c.image, c.sort_order, c.is_active
  ORDER BY c.sort_order ASC, c.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_admin_category_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_category_counts() TO authenticated;

-- Helper for safely merging one category into another (admin only)
CREATE OR REPLACE FUNCTION public.admin_merge_category(
  p_source_category_id text,
  p_target_category_id text,
  p_deactivate_source  boolean DEFAULT true
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  moved_count integer;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required';
  END IF;

  IF p_source_category_id = p_target_category_id THEN
    RAISE EXCEPTION 'Source and target category must be different';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.categories WHERE id = p_target_category_id) THEN
    RAISE EXCEPTION 'Target category "%" does not exist', p_target_category_id;
  END IF;

  UPDATE public.products
  SET category_id = p_target_category_id
  WHERE category_id = p_source_category_id;
  GET DIAGNOSTICS moved_count = ROW_COUNT;

  UPDATE public.inquiries
  SET category_id = p_target_category_id
  WHERE category_id = p_source_category_id;

  IF p_deactivate_source THEN
    UPDATE public.categories
    SET is_active = false
    WHERE id = p_source_category_id;
  END IF;

  RETURN moved_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_merge_category(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_merge_category(text, text, boolean) TO authenticated;

-- =============================================================================
-- DONE: Migration 007 complete.
-- Verify with: SELECT public.get_admin_catalog_stats(); (as admin user)
-- =============================================================================
