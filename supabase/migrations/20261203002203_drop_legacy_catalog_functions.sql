-- F3-T10: the catalog is written by the catalog context (saveProduct, replaceConversions) since F3-T8. The old
-- write path goes away: the RPCs, the category helpers they used and the guards on products.unit / category, which
-- the domain enforces now (UnitCatalog, categoryCode). The unit functions stay until Phase 6 (§3.7).
-- Rollback: supabase/rollbacks/<this file>_down.sql.
drop trigger trg_products_unit_guard on public.products;
drop trigger trg_products_category_guard on public.products;
drop function public.products_unit_guard();
drop function public.products_category_guard();
drop function public.upsert_product_catalog(uuid, text, text, text, text, text, text, boolean, numeric, numeric, numeric, numeric, text);
drop function public.replace_product_unit_conversions(uuid, jsonb);
drop function public.ensure_product_category(text);
drop function public.normalize_category_code(text);
