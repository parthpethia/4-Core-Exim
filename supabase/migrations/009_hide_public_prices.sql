-- =============================================================================
-- 009_hide_public_prices.sql — Redact product prices from public RPC responses
-- =============================================================================
-- Why: Publicly displaying pharmaceutical prices is restricted / not desired.
-- The frontend now renders a blurred placeholder redirecting buyers to WhatsApp
-- for personal quotations. This migration ensures Supabase public RPCs also
-- return NULL for price, price_in_usd, and price_in_display to non-admin users,
-- preventing prices from leaking via the browser Network tab or direct RPC calls.
--
-- Admins (public.is_admin() = true) continue to see real prices inside /admin.
--
-- Run this in the Supabase SQL Editor (Dashboard -> SQL Editor -> New Query).
-- Safe to run even if 005_admin_hardening.sql / 007_audit_security_admin_scale.sql
-- have not been executed yet: step 0 ensures public.is_admin() exists.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 0. Ensure public.is_admin() exists (prevents 42883 if 005/007 weren't run)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.is_admin()') IS NULL THEN
    IF to_regclass('public.admin_users') IS NOT NULL THEN
      EXECUTE $fn$
        CREATE OR REPLACE FUNCTION public.is_admin()
        RETURNS boolean
        LANGUAGE sql
        SECURITY DEFINER
        SET search_path = public
        STABLE
        AS $body$
          SELECT EXISTS (
            SELECT 1 FROM public.admin_users
            WHERE lower(email) = lower(auth.jwt() ->> 'email')
          );
        $body$;
      $fn$;
    ELSE
      -- Fail-closed fallback when admin_users table does not exist yet:
      -- hides prices from everyone until 005_admin_hardening.sql + 007 are run.
      EXECUTE $fn$
        CREATE OR REPLACE FUNCTION public.is_admin()
        RETURNS boolean
        LANGUAGE sql
        SECURITY DEFINER
        SET search_path = public
        STABLE
        AS $body$
          SELECT false;
        $body$;
      $fn$;
    END IF;

    REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, anon;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1. get_product_detail() — redact price fields for non-admins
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
    SELECT
      NULLIF(upper(trim(p_market_country)), '') AS market,
      (SELECT public.is_admin()) AS is_adm
  )
  SELECT
    p.id,
    p.category_id,
    p.name,
    p.brand,
    p.manufacturer,
    p.marketer,
    CASE WHEN params.is_adm THEN p.price ELSE NULL END AS price,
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
    CASE
      WHEN params.is_adm THEN round((p.price * COALESCE(src_fx.rate_to_usd, 1))::numeric, 4)
      ELSE NULL
    END AS price_in_usd,
    CASE
      WHEN params.is_adm THEN round(
        ((p.price * COALESCE(src_fx.rate_to_usd, 1)) / NULLIF(COALESCE(dst_fx.rate_to_usd, 1), 0))::numeric,
        2
      )
      ELSE NULL
    END AS price_in_display
  FROM public.products p
  CROSS JOIN params
  LEFT JOIN public.product_markets pm
    ON pm.product_id = p.id AND pm.country_code = params.market
  LEFT JOIN public.countries mkt ON mkt.code = params.market
  LEFT JOIN public.fx_rates src_fx ON src_fx.currency_code = p.currency
  LEFT JOIN public.fx_rates dst_fx
    ON dst_fx.currency_code = COALESCE(pm.preferred_currency, mkt.currency_code, p.currency, 'USD')
  WHERE p.id = p_id
    AND (p.is_active = true OR params.is_adm)
  LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- 2. search_catalog_lite() — redact price fields for non-admins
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
      GREATEST(COALESCE(p_offset, 0), 0) AS off,
      (SELECT public.is_admin()) AS is_adm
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
      CASE WHEN params.is_adm THEN p.price ELSE NULL END AS price,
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
        WHEN NOT params.is_adm OR p.price IS NULL THEN NULL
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
-- 3. search_catalog() — redact price fields for non-admins
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_catalog(
  p_search          text DEFAULT NULL,
  p_category_id     text DEFAULT NULL,
  p_market_country  text DEFAULT NULL,
  p_origin_country  text DEFAULT NULL,
  p_pharmacopeia    text DEFAULT NULL,
  p_limit           integer DEFAULT 50,
  p_offset          integer DEFAULT 0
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
  specifications          jsonb,
  is_active               boolean,
  created_at              timestamptz,
  updated_at              timestamptz,
  market_priority         integer,
  is_featured             boolean,
  preferred_currency      text,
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
      LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100) AS lim,
      GREATEST(COALESCE(p_offset, 0), 0) AS off,
      (SELECT public.is_admin()) AS is_adm
  ),
  ts AS (
    SELECT
      CASE WHEN q IS NULL THEN NULL ELSE plainto_tsquery('english', q) END AS tsq
    FROM params
  ),
  base AS (
    SELECT
      p.id, p.category_id, p.name, p.brand, p.manufacturer, p.marketer,
      CASE WHEN params.is_adm THEN p.price ELSE NULL END AS price,
      p.currency, p.strength, p.packaging_size, p.packaging_type,
      p.salt_composition, p.country_of_origin, p.origin_country_code,
      p.minimum_order_quantity, p.storage, p.treatment, p.description,
      p.images, p.specifications, p.is_active, p.created_at, p.updated_at,
      COALESCE(pm.priority, 0) AS market_priority,
      COALESCE(pm.is_featured, false) AS is_featured,
      pm.preferred_currency,
      COALESCE(pm.preferred_currency, mkt.currency_code, 'USD') AS display_currency,
      CASE
        WHEN (SELECT tsq FROM ts) IS NULL THEN 0::real
        ELSE ts_rank_cd(p.search_vector, (SELECT tsq FROM ts))
      END AS search_rank,
      CASE
        WHEN NOT params.is_adm OR p.price IS NULL THEN NULL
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
    c.id, c.category_id, c.name, c.brand, c.manufacturer, c.marketer,
    c.price, c.currency, c.strength, c.packaging_size, c.packaging_type,
    c.salt_composition, c.country_of_origin, c.origin_country_code,
    c.minimum_order_quantity, c.storage, c.treatment, c.description,
    c.images, c.specifications, c.is_active, c.created_at, c.updated_at,
    c.market_priority, c.is_featured, c.preferred_currency, c.display_currency,
    round(c.price_in_usd::numeric, 4) AS price_in_usd,
    round(
      CASE
        WHEN c.price_in_usd IS NULL THEN NULL
        ELSE c.price_in_usd / NULLIF(COALESCE(dst_fx.rate_to_usd, 1), 0)
      END::numeric, 2
    ) AS price_in_display,
    c.search_rank, c.interest_score, c.total_count
  FROM counted c
  LEFT JOIN public.fx_rates dst_fx ON dst_fx.currency_code = c.display_currency
  ORDER BY c.interest_score DESC, c.search_rank DESC, c.name ASC
  LIMIT (SELECT lim FROM params)
  OFFSET (SELECT off FROM params);
$$;

-- Note: Direct PostgREST table reads against /rest/v1/products?select=price
-- remain controlled by table-level grants. After deploying the updated frontend
-- and api/prerender.js (which no longer request SELECT * or price from public
-- callers), you may optionally revoke direct SELECT on the price column from
-- anon if desired — note that doing so requires keeping admin access via
-- SECURITY DEFINER RPC or separate admin role checks, since authenticated
-- admins share the `authenticated` Postgres role in Supabase.
