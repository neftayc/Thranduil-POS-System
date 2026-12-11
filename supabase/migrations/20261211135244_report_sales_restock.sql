-- F7-T9: restock suggestion by sales (R5), same contract as the old route, which read every business with the admin
-- client and filtered nothing. Window: from 1 January of the year before p_as_of to p_as_of, in the business's time
-- zone. Quantities in base units from the stock movements: net sales (sales minus voids and returns), purchases (with
-- corrections) and, optionally, adjustment outputs. Suggested = demand of the window minus available stock (on hand
-- minus active reservations), rounded up; cost = last purchase unit cost or, without purchases, the average cost.
create or replace function public.report_sales_restock(p_as_of date, p_adjust_out_as_sales boolean default true, p_limit int default 5000)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with t as (
    select public.current_tenant() as id,
           coalesce((select timezone from public.tenant_settings where tenant_id = public.current_tenant()), 'America/Lima') as tz
  ), r as (
    select t.id, make_date(extract(year from p_as_of)::int - 1, 1, 1)::timestamp at time zone t.tz as since,
           (p_as_of + 1)::timestamp at time zone t.tz as until
    from t
  ), mv as (
    select m.product_id,
           sum(case when m.movement_type in ('purchase', 'purchase_correction') then m.qty else 0 end) as purchased,
           -sum(case when m.movement_type in ('sale', 'sale_void', 'return') then m.qty else 0 end) as sold,
           -sum(case when m.movement_type in ('adjust', 'adjustment_out') and m.qty < 0 then m.qty else 0 end) as adjust_out
    from public.stock_movements m, r
    where m.tenant_id = r.id and m.created_at >= r.since and m.created_at < r.until
    group by m.product_id
  ), reserved as (
    select product_id, sum(qty_base) as qty from public.stock_reservations, t
    where tenant_id = t.id and status = 'active' and expires_at > now() group by product_id
  ), last_cost as (
    select distinct on (i.product_id) i.product_id, i.cost_unit
    from public.purchase_items i join public.purchases p on p.id = i.purchase_id, t
    where p.tenant_id = t.id and i.cost_unit > 0
    order by i.product_id, p.purchase_date desc, i.created_at desc, i.id desc
  ), s as (
    select pc.id, pc.sku, pc.name, pc.brand, coalesce(nullif(trim(pc.product_type), ''), 'Sin categoria') as category, pc.unit,
           greatest(0, pc.stock_on_hand - coalesce(rs.qty, 0)) as stock,
           greatest(0, coalesce(mv.purchased, 0)) as purchased, greatest(0, coalesce(mv.sold, 0)) as sold,
           greatest(0, coalesce(mv.adjust_out, 0)) as adjust_out,
           coalesce(lc.cost_unit, greatest(0, pc.avg_cost)) as unit_cost
    from public.product_catalog_lite pc
    left join mv on mv.product_id = pc.id left join reserved rs on rs.product_id = pc.id
    left join last_cost lc on lc.product_id = pc.id, t
    where pc.tenant_id = t.id and pc.active
  ), d as (
    select s.*, s.sold + case when p_adjust_out_as_sales then s.adjust_out else 0 end as demand from s
  ), q as (
    select d.*, greatest(0, ceil(d.demand - d.stock)) as suggested from d
  ), top as (
    select * from q
    order by (suggested > 0) desc, suggested desc, demand desc, suggested * unit_cost desc, name
    limit least(greatest(p_limit, 1), 20000)
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'analyzed_products', (select count(*) from q),
      'suggested_products', (select count(*) from top where suggested > 0),
      'total_buy_units', (select coalesce(sum(suggested), 0) from top),
      'estimated_investment', (select coalesce(sum(round(suggested * unit_cost, 2)), 0) from top)),
    'suggestions', coalesce((select jsonb_agg(jsonb_build_object(
      'product_id', id, 'sku', sku, 'name', name, 'brand', brand, 'category', category, 'unit', unit,
      'stock_on_hand', round(stock, 3), 'purchases_period_units', round(purchased, 3),
      'sales_recorded_period_units', round(sold, 3), 'adjust_out_period_units', round(adjust_out, 3),
      'sales_period_units', round(demand, 3), 'remaining_from_period_purchases', greatest(0, round(purchased - demand, 3)),
      'reference_demand_units', round(demand, 3), 'suggested_purchase_qty', suggested, 'is_suggested', suggested > 0,
      'estimated_unit_cost', round(unit_cost, 4), 'estimated_purchase_cost', round(suggested * unit_cost, 2))
      order by (suggested > 0) desc, suggested desc, demand desc, suggested * unit_cost desc, name) from top), '[]'))
$$;

revoke all on function public.report_sales_restock(date, boolean, int) from public, anon;
grant execute on function public.report_sales_restock(date, boolean, int) to authenticated, app_backend;
