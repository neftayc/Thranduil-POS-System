-- F7-T10: school restock (R6), same rule as the old route: active products whose available stock (on hand minus
-- active reservations) is below a global minimum, with the quantity to reach it. The old route read the catalog of
-- every business with the admin client and stopped at the first 1.000 rows; this one runs under RLS on every product.
create or replace function public.report_school_restock(p_min_units int, p_limit int default 5000)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with t as (select public.current_tenant() as id
  ), reserved as (
    select product_id, sum(qty_base) as qty from public.stock_reservations, t
    where tenant_id = t.id and status = 'active' and expires_at > now() group by product_id
  ), last_cost as (
    select distinct on (i.product_id) i.product_id, i.cost_unit
    from public.purchase_items i join public.purchases p on p.id = i.purchase_id, t
    where p.tenant_id = t.id and i.cost_unit > 0
    order by i.product_id, p.purchase_date desc, i.created_at desc, i.id desc
  ), s as (
    select pc.id, pc.sku, pc.name, coalesce(nullif(trim(pc.product_type), ''), 'Sin categoria') as category, pc.brand, pc.unit,
           greatest(0, pc.stock_on_hand - coalesce(rs.qty, 0)) as stock, greatest(0, pc.min_stock) as min_stock,
           greatest(0, coalesce(pc.sale_price, 0)) as sale_price, coalesce(lc.cost_unit, greatest(0, pc.avg_cost)) as unit_cost
    from public.product_catalog_lite pc left join reserved rs on rs.product_id = pc.id
    left join last_cost lc on lc.product_id = pc.id, t
    where pc.tenant_id = t.id and pc.active
  ), q as (
    select s.*, greatest(1, ceil(p_min_units - stock)) as qty,
           case when stock <= 0 then 'critica' when stock < p_min_units * 0.5 then 'alta' else 'media' end as priority
    from s where stock < p_min_units
  ), top as (
    select q.*, round(qty * unit_cost, 2) as cost, round(qty * sale_price, 2) as revenue from q
    order by stock, qty desc, qty * unit_cost desc, name limit least(greatest(p_limit, 1), 20000)
  )
  select jsonb_build_object(
    'analyzed_products', (select count(*) from s),
    'suggested_products', (select count(*) from top),
    'critical_count', (select count(*) from top where priority = 'critica'),
    'high_count', (select count(*) from top where priority = 'alta'),
    'medium_count', (select count(*) from top where priority = 'media'),
    'stockouts_now', (select count(*) from top where stock <= 0),
    'total_buy_units', (select coalesce(sum(qty), 0) from top),
    'estimated_investment', (select coalesce(sum(cost), 0) from top),
    'expected_revenue', (select coalesce(sum(revenue), 0) from top),
    'expected_margin', (select coalesce(sum(revenue - cost), 0) from top),
    'recommendations', coalesce((select jsonb_agg(jsonb_build_object(
      'product_id', id, 'sku', sku, 'name', name, 'category', category, 'brand', brand, 'unit', unit,
      'stock_on_hand', round(stock, 3), 'min_stock', round(min_stock, 3), 'sale_price', round(sale_price, 2),
      'suggested_purchase_qty', qty, 'estimated_unit_cost', round(unit_cost, 4), 'estimated_purchase_cost', cost,
      'expected_revenue', revenue, 'potential_gross_margin', revenue - cost, 'priority', priority,
      'priority_score', round(least(100, (p_min_units - stock) / p_min_units * 100), 2))
      order by stock, qty desc, cost desc, name) from top), '[]'))
$$;

revoke all on function public.report_school_restock(int, int) from public, anon;
grant execute on function public.report_school_restock(int, int) to authenticated, app_backend;
