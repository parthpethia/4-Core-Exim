-- =============================================================================
-- 4Core Exim — Migration 008 (OPTIONAL DATA CLEANUP — Review Before Running!)
-- =============================================================================
-- Based on the 2026-12-30 live catalogue audit (4,666 products, 23 categories).
-- Comment out any section you do NOT want to apply.
-- =============================================================================

-- 1. Fix category naming / casing typos
UPDATE public.categories SET name = 'Anti Diabetic Medicines' WHERE id = 'anti-diabetic';
UPDATE public.categories SET name = 'Anti Migraine Medicine' WHERE id = 'anti-migraine';

-- 2. Merge overlapping "pharma-tablets" (1,077 products) -> "pharmaceutical-tablets" (1,743 products)
--    and deactivate the duplicate source category.
UPDATE public.products
SET category_id = 'pharmaceutical-tablets'
WHERE category_id = 'pharma-tablets';

UPDATE public.inquiries
SET category_id = 'pharmaceutical-tablets'
WHERE category_id = 'pharma-tablets';

UPDATE public.categories
SET is_active = false
WHERE id = 'pharma-tablets';

-- 3. Deactivate the 8 empty categories (0 products) so they don't clutter UI
UPDATE public.categories
SET is_active = false
WHERE id IN (
  'erectile-dysfunction',
  'hair-loss',
  'infertility',
  'anti-migraine',
  'anti-malarial',
  'sofosbuvir-tablet',
  'antibiotic-tablets',
  'drop-shipping'
)
AND NOT EXISTS (
  SELECT 1 FROM public.products p WHERE p.category_id = categories.id
);

-- 4. Optional: Deactivate the 1 active product with price = 0
-- UPDATE public.products
-- SET is_active = false
-- WHERE id = '50mg-revolade-eltrombopag-tablets' AND (price IS NULL OR price <= 0);
