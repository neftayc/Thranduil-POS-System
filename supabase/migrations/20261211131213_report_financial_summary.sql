-- F7-T6: financial summary in SQL (R2), same contract as the old JS report. Range in the business's time zone.
-- Sales follow F7-T0 (voids and returns on their own date); the cost of sales is the FIFO allocation minus the
-- cost given back. p_adjustments_as_sales keeps the recovery period rule of the papelería: missing units found in
-- an applied count are valued as sales (current price) with their average cost.
create or replace function public.report_financial_summary(p_from date, p_to date, p_adjustments_as_sales boolean default false)
returns table (
  purchase_items_count bigint, sale_items_count bigint, adjustment_items_count bigint,
  purchases_total numeric, sales_recorded_total numeric, sales_from_adjustment_total numeric, sales_total numeric,
  sales_cogs_total numeric, adjustments_cogs_total numeric, gross_profit_total numeric, balance_total numeric,
  margin_pct numeric, profit_ten_percent numeric, net_after_profit_share numeric
)
language sql stable security invoker set search_path = public as $$
  with t as (
    select public.current_tenant() as id,
           coalesce((select timezone from public.tenant_settings where tenant_id = public.current_tenant()), 'America/Lima') as tz
  ), r as (
    select t.id, coalesce(p_from::timestamp at time zone t.tz, '-infinity') as since,
           coalesce((p_to + 1)::timestamp at time zone t.tz, 'infinity') as until
    from t
  ), pu as (
    select count(*) as n, coalesce(sum(i.total_cost), 0) as total
    from public.purchase_items i join public.purchases p on p.id = i.purchase_id, r
    where p.tenant_id = r.id and p.purchase_date >= r.since and p.purchase_date < r.until
  ), sold as (
    select count(i.*) as n, coalesce(sum(i.total), 0) as total
    from public.sales s join public.sale_items i on i.sale_id = s.id, r
    where s.tenant_id = r.id and s.sale_date >= r.since and s.sale_date < r.until
  ), reversed as (
    select coalesce((select sum(total) from public.sales s, r
                     where s.tenant_id = r.id and s.status = 'voided' and s.voided_at >= r.since and s.voided_at < r.until), 0)
         + coalesce((select sum(total) from public.sale_returns x, r
                     where x.tenant_id = r.id and x.created_at >= r.since and x.created_at < r.until), 0) as total
  ), cogs as (
    select coalesce((select sum(a.total_cost) from public.sale_cost_allocations a join public.sales s on s.id = a.sale_id, r
                     where s.tenant_id = r.id and s.sale_date >= r.since and s.sale_date < r.until), 0)
         - coalesce((select sum(l.qty_in * l.cost_unit) from public.stock_cost_layers l, r
                     where l.tenant_id = r.id and l.source = 'return' and l.created_at >= r.since and l.created_at < r.until), 0) as total
  ), adj as (
    select count(*) as n, coalesce(sum(-c.delta_qty * pc.sale_price), 0) as sales, coalesce(sum(-c.delta_qty * c.avg_cost), 0) as cost
    from public.inventory_count_items c join public.product_catalog_lite pc on pc.id = c.product_id, r
    where p_adjustments_as_sales and c.tenant_id = r.id and c.applied and c.delta_qty < -0.01
      and coalesce(c.applied_at, c.updated_at) >= r.since and coalesce(c.applied_at, c.updated_at) < r.until
  ), x as (
    select pu.n as pn, sold.n as sn, adj.n as an, pu.total as purchases, sold.total - reversed.total as recorded,
           round(adj.sales, 2) as adj_sales, round(cogs.total, 2) as cogs, round(adj.cost, 2) as adj_cost
    from pu, sold, reversed, cogs, adj
  ), y as (
    select x.*, x.recorded + x.adj_sales as sales, x.recorded + x.adj_sales - x.cogs - x.adj_cost as gross from x
  )
  select pn, sn, an, purchases, recorded, adj_sales, sales, cogs, adj_cost, gross, sales - purchases,
         case when sales > 0.01 then round(gross / sales * 100, 2) else 0 end,
         round(gross * 0.1, 2), gross - round(gross * 0.1, 2)
  from y
$$;

revoke all on function public.report_financial_summary(date, date, boolean) from public, anon;
grant execute on function public.report_financial_summary(date, date, boolean) to authenticated, app_backend;
