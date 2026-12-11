-- F7-T7: profitability by product in SQL (R3), same contract as the old JS report: purchases against sales of the
-- range per product, capital still pending and the status. Sales follow F7-T0: voids and returns are subtracted on
-- their own date. p_adjustments_as_sales keeps the recovery period rule (count shortages valued at the current price).
-- Filtered, sorted and paginated here: with 5.000 products the whole list was 3,9 MB. Totals and the category
-- summary cover every product that passes the filters; the category options cover every product.
create or replace function public.report_product_profitability(
  p_from date, p_to date, p_adjustments_as_sales boolean default false,
  p_search text default null, p_status text default null, p_active boolean default null, p_movement boolean default null,
  p_category text default null, p_sort text default 'pending-desc', p_limit int default 100, p_offset int default 0)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with t as (
    select public.current_tenant() as id,
           coalesce((select timezone from public.tenant_settings where tenant_id = public.current_tenant()), 'America/Lima') as tz
  ), r as (
    select t.id, coalesce(p_from::timestamp at time zone t.tz, '-infinity') as since,
           coalesce((p_to + 1)::timestamp at time zone t.tz, 'infinity') as until
    from t
  ), pu as (
    select i.product_id, sum(i.total_cost) as total, sum(i.qty) as qty, max(p.purchase_date) as last_at
    from public.purchase_items i join public.purchases p on p.id = i.purchase_id, r
    where p.tenant_id = r.id and p.purchase_date >= r.since and p.purchase_date < r.until
    group by i.product_id
  ), sa as (
    select product_id, sum(total) as total, sum(qty) as qty, max(at) as last_at from (
      select i.product_id, i.total, i.qty, s.sale_date as at
      from public.sale_items i join public.sales s on s.id = i.sale_id, r
      where s.tenant_id = r.id and s.sale_date >= r.since and s.sale_date < r.until
      union all
      select i.product_id, -i.total, -i.qty, null
      from public.sale_items i join public.sales s on s.id = i.sale_id, r
      where s.tenant_id = r.id and s.status = 'voided' and s.voided_at >= r.since and s.voided_at < r.until
      union all
      select i.product_id, -ri.amount, -ri.qty, null
      from public.sale_return_items ri join public.sale_returns x on x.id = ri.return_id
      join public.sale_items i on i.id = ri.sale_item_id, r
      where x.tenant_id = r.id and x.created_at >= r.since and x.created_at < r.until
    ) m group by product_id
  ), adj as (
    select c.product_id, sum(-c.delta_qty) as qty, max(coalesce(c.applied_at, c.updated_at)) as last_at
    from public.inventory_count_items c, r
    where p_adjustments_as_sales and c.tenant_id = r.id and c.applied and c.delta_qty < -0.01
      and coalesce(c.applied_at, c.updated_at) >= r.since and coalesce(c.applied_at, c.updated_at) < r.until
    group by c.product_id
  ), base as (
    select pc.id, pc.sku, pc.name, pc.brand, pc.category_name, pc.unit, pc.active, pc.stock_on_hand, pc.avg_cost,
           coalesce(pu.total, 0) as purchase_total, coalesce(pu.qty, 0) as purchase_qty,
           coalesce(sa.total, 0) as recorded_total, coalesce(sa.qty, 0) as recorded_qty,
           round(coalesce(adj.qty, 0) * coalesce(pc.sale_price, 0), 2) as adj_total, coalesce(adj.qty, 0) as adj_qty,
           round(pc.stock_on_hand * pc.avg_cost, 2) as inventory_value,
           pu.last_at as last_purchase_at, sa.last_at as last_sale_at, adj.last_at as last_adjustment_at
    from public.product_catalog_lite pc
    left join pu on pu.product_id = pc.id left join sa on sa.product_id = pc.id left join adj on adj.product_id = pc.id, t
    where pc.tenant_id = t.id
  ), item as (
    select b.*, b.recorded_total + b.adj_total as sales_total, b.recorded_qty + b.adj_qty as sales_qty,
           b.recorded_total + b.adj_total - b.purchase_total as balance
    from base b
  ), out as (
    select i.*, coalesce(nullif(trim(i.category_name), ''), 'Sin categoria') as category,
      greatest(0, i.purchase_total - i.sales_total) as capital_pending,
      greatest(0, i.purchase_total - i.sales_total - i.inventory_value) as capital_pending_after_stock,
      case when i.purchase_total <= 0.01 and i.sales_total <= 0.01 then 'sin_movimiento'
           when i.balance > 0.01 then 'ganancia' when abs(i.balance) <= 0.01 then 'capital_recuperado' else 'perdida' end as status
    from item i
  )
  , f as (
    select * from out
    where (p_active is null or active = p_active)
      and (p_movement is null or (purchase_total > 0 or sales_total > 0) = p_movement)
      and (p_status is null or status = p_status)
      and (p_category is null or category = p_category)
      and (coalesce(p_search, '') = '' or translate(lower(concat_ws(' ', name, sku, brand, unit, category)), 'áéíóúüñ', 'aeiouun')
           like '%' || translate(lower(trim(p_search)), 'áéíóúüñ', 'aeiouun') || '%')
  ), page as (
    select * from f
    order by case p_sort when 'balance-desc' then -balance when 'balance-asc' then balance when 'sales-desc' then -sales_total
                         when 'purchases-desc' then -purchase_total
                         when 'recovery-desc' then -coalesce(case when purchase_total > 0.01 then sales_total / purchase_total
                                                                  when sales_total > 0.01 then 1 else 0 end, 0)
                         else -capital_pending end, name, id
    limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0)
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'product_id', id, 'sku', sku, 'name', name, 'brand', brand, 'category_name', category_name, 'unit', unit,
      'active', active, 'stock_on_hand', stock_on_hand, 'avg_cost', round(avg_cost, 2),
      'purchase_total', purchase_total, 'purchase_qty', purchase_qty,
      'sales_recorded_total', recorded_total, 'sales_recorded_qty', recorded_qty,
      'sales_from_adjustment_total', adj_total, 'sales_from_adjustment_qty', adj_qty,
      'sales_total', sales_total, 'sales_qty', sales_qty, 'balance', balance,
      'margin_pct', case when purchase_total > 0.01 then round(balance / purchase_total * 100, 2) end,
      'capital_recovered_pct', case when purchase_total > 0.01 then round(sales_total / purchase_total * 100, 2)
                                    when sales_total > 0.01 then 100 else 0 end,
      'inventory_value', inventory_value, 'capital_pending', capital_pending,
      'capital_pending_after_stock', capital_pending_after_stock,
      'capital_covered_with_stock', capital_pending > 0.01 and capital_pending_after_stock <= 0.01,
      'status', status, 'last_purchase_at', last_purchase_at, 'last_sale_at', last_sale_at,
      'last_adjustment_at', last_adjustment_at)) from page), '[]'),
    'summary', (select jsonb_build_object(
      'total_products', count(*), 'with_sales', count(*) filter (where sales_total > 0.01),
      'with_purchases', count(*) filter (where purchase_total > 0.01),
      'profitable', count(*) filter (where status = 'ganancia'), 'breakeven', count(*) filter (where status = 'capital_recuperado'),
      'loss', count(*) filter (where status = 'perdida'), 'no_movement', count(*) filter (where status = 'sin_movimiento'),
      'purchases_total', coalesce(sum(purchase_total), 0), 'sales_recorded_total', coalesce(sum(recorded_total), 0),
      'sales_from_adjustment_total', coalesce(sum(adj_total), 0), 'sales_total', coalesce(sum(sales_total), 0),
      'balance_total', coalesce(sum(balance), 0), 'inventory_value_total', coalesce(sum(inventory_value), 0),
      'uncategorized', count(*) filter (where category = 'Sin categoria'),
      'adjusted_products', count(*) filter (where adj_qty > 0), 'adjusted_qty', coalesce(sum(adj_qty), 0),
      'adjusted_cost', coalesce(round(sum(adj_qty * avg_cost), 2), 0)) from f),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('label', category, 'count', n) order by category)
                            from (select category, count(*) as n from out group by category) c), '[]'),
    'category_summary', coalesce((select jsonb_agg(c order by c.balance_total desc, c.sales_total desc, c.category) from (
      select category, count(*) as total_products, sum(purchase_total) as purchases_total, sum(sales_total) as sales_total,
             sum(balance) as balance_total, sum(inventory_value) as inventory_value_total, sum(capital_pending) as capital_pending_total,
             count(*) filter (where status = 'ganancia') as profitable, count(*) filter (where status = 'capital_recuperado') as breakeven,
             count(*) filter (where status = 'perdida') as loss, count(*) filter (where status = 'sin_movimiento') as no_movement
      from f group by category) c), '[]'))
$$;

revoke all on function public.report_product_profitability(date, date, boolean, text, text, boolean, boolean, text, text, int, int) from public, anon;
grant execute on function public.report_product_profitability(date, date, boolean, text, text, boolean, boolean, text, text, int, int) to authenticated, app_backend;
