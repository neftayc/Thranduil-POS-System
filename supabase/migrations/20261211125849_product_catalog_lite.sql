-- F7-T3: light catalog for the operational screens (POS, purchases, inventory, agent). The same columns those screens
-- read from product_catalog, without its per-product FIFO and purchase-cost laterals: stock and average cost come
-- from the main location's balance (D20) and the price is the current retail price. product_catalog stays for the
-- products page and the cost reports.
create view public.product_catalog_lite with (security_invoker = true) as
select p.id, p.tenant_id, p.sku, p.name, p.description, p.brand, coalesce(pcat.name, p.product_type) as product_type,
       p.unit, p.barcode, p.item_kind, p.tax_code, p.taxable, p.active,
       coalesce(cp.sale_price, 0::numeric) as sale_price, cp.currency,
       coalesce(inv.stock_on_hand, 0::numeric) as stock_on_hand, coalesce(inv.avg_cost, 0::numeric) as avg_cost,
       coalesce(inv.min_stock, p.min_stock, 0::numeric) as min_stock,
       p.category_id, pcat.code as category_code, pcat.name as category_name, p.created_at, p.updated_at
from public.products p
left join public.product_categories pcat on pcat.id = p.category_id
left join lateral (
  select pp.sale_price, pp.currency from public.product_prices pp
  where pp.product_id = p.id and pp.price_list = 'retail' and pp.is_current
  order by pp.valid_from desc, pp.created_at desc limit 1
) cp on true
left join public.inventory_balances inv on inv.product_id = p.id and inv.location_id = public.default_location_id(p.tenant_id);

revoke all on public.product_catalog_lite from anon;
grant select on public.product_catalog_lite to authenticated, app_backend;
