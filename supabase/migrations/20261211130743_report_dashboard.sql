-- F7-T4: dashboard totals in SQL (R1). One row for the current business, optionally limited to a date range in the
-- business's time zone. Net sales follow F7-T0: sales of the range, minus voids and returns dated in the range.
-- The cost of what was sold is the FIFO allocation of those sales minus the cost given back (return layers) in it.
create or replace function public.report_dashboard(p_from date default null, p_to date default null)
returns table (
  sales_count bigint, sales_gross numeric, sales_voided numeric, sales_returned numeric, sales_net numeric,
  purchases_count bigint, purchases_total numeric, cost_of_sales numeric,
  active_products bigint, low_stock bigint, stock_units numeric, stock_value numeric, potential_revenue numeric
)
language sql stable security invoker set search_path = public as $$
  with t as (
    select public.current_tenant() as id,
           coalesce((select timezone from public.tenant_settings where tenant_id = public.current_tenant()), 'America/Lima') as tz
  ), r as (
    select t.id, coalesce(p_from::timestamp at time zone t.tz, '-infinity') as since,
           coalesce((p_to + 1)::timestamp at time zone t.tz, 'infinity') as until
    from t
  ), s as (
    select count(*) as n, coalesce(sum(total), 0) as gross
    from public.sales, r where tenant_id = r.id and sale_date >= r.since and sale_date < r.until
  ), v as (
    select count(*) as n, coalesce(sum(total), 0) as total
    from public.sales, r where tenant_id = r.id and status = 'voided' and voided_at >= r.since and voided_at < r.until
  ), ret as (
    select coalesce(sum(total), 0) as total
    from public.sale_returns, r where tenant_id = r.id and created_at >= r.since and created_at < r.until
  ), pu as (
    select count(*) as n, coalesce(sum(total_cost), 0) as total
    from public.purchases, r where tenant_id = r.id and purchase_date >= r.since and purchase_date < r.until
  ), cost as (
    select coalesce((select sum(a.total_cost) from public.sale_cost_allocations a join public.sales x on x.id = a.sale_id, r
                     where x.tenant_id = r.id and x.sale_date >= r.since and x.sale_date < r.until), 0)
         - coalesce((select sum(l.qty_in * l.cost_unit) from public.stock_cost_layers l, r
                     where l.tenant_id = r.id and l.source = 'return' and l.created_at >= r.since and l.created_at < r.until), 0) as total
  ), stock as (
    select count(*) as active, count(*) filter (where stock_on_hand <= min_stock) as low,
           coalesce(sum(stock_on_hand), 0) as units, coalesce(sum(stock_on_hand * avg_cost), 0) as value,
           coalesce(sum(stock_on_hand * sale_price), 0) as revenue
    from public.product_catalog_lite, t where tenant_id = t.id and active
  )
  select s.n - v.n, s.gross, v.total, ret.total, s.gross - v.total - ret.total,
         pu.n, pu.total, round(cost.total, 2),
         stock.active, stock.low, stock.units, round(stock.value, 2), round(stock.revenue, 2)
  from s, v, ret, pu, cost, stock
$$;

revoke all on function public.report_dashboard(date, date) from public, anon;
grant execute on function public.report_dashboard(date, date) to authenticated, app_backend;
