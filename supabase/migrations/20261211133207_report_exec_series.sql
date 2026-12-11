-- F7-T8: the executive report (R4) in one pass: the facts are added up by day once and rolled up into weeks
-- (Sunday to Saturday, as the old report), months, years and the total, in the business's time zone. Every bucket of
-- the range appears, also the empty ones. Same rules as report_financial_summary (F7-T0 dates, FIFO cost, recovery
-- adjustments); the cost is rounded per bucket.
-- Start of the bucket a local date falls in; weeks start on Sunday. 'total' is one bucket from p_first.
create or replace function public.report_bucket_start(p_granularity text, p_day date, p_first date)
returns date language sql immutable set search_path = '' as $$
  select case p_granularity when 'weekly' then p_day - extract(dow from p_day)::int
              when 'monthly' then date_trunc('month', p_day)::date when 'yearly' then date_trunc('year', p_day)::date
              else p_first end
$$;

create or replace function public.report_exec_series(p_from date, p_to date, p_adjustments_as_sales boolean)
returns table (
  granularity text, start_date date, end_date date, purchase_items_count bigint, sale_items_count bigint, adjustment_items_count bigint,
  purchases_total numeric, sales_recorded_total numeric, sales_from_adjustment_total numeric, sales_total numeric,
  sales_cogs_total numeric, adjustments_cogs_total numeric, gross_profit_total numeric, balance_total numeric,
  margin_pct numeric, profit_ten_percent numeric, net_after_profit_share numeric
)
language sql stable security invoker set search_path = public as $$
  with t as (
    select public.current_tenant() as id,
           coalesce((select timezone from public.tenant_settings where tenant_id = public.current_tenant()), 'America/Lima') as tz
  ), r as (
    select t.id, t.tz, p_from::timestamp at time zone t.tz as since,
           (coalesce(p_to, (now() at time zone t.tz)::date) + 1)::timestamp at time zone t.tz as until,
           coalesce(p_to, (now() at time zone t.tz)::date) as last_day
    from t
  ), ev as (
    select (p.purchase_date at time zone r.tz)::date as d, 1 as pn, 0 as sn, 0 as an, i.total_cost as pu, 0 as rec, 0 as adj, 0 as cogs, 0 as adj_cost
    from public.purchase_items i join public.purchases p on p.id = i.purchase_id, r
    where p.tenant_id = r.id and p.purchase_date >= r.since and p.purchase_date < r.until
    union all
    select (s.sale_date at time zone r.tz)::date, 0, 1, 0, 0, i.total, 0, 0, 0
    from public.sale_items i join public.sales s on s.id = i.sale_id, r
    where s.tenant_id = r.id and s.sale_date >= r.since and s.sale_date < r.until
    union all
    select (s.voided_at at time zone r.tz)::date, 0, 0, 0, 0, -s.total, 0, 0, 0
    from public.sales s, r where s.tenant_id = r.id and s.status = 'voided' and s.voided_at >= r.since and s.voided_at < r.until
    union all
    select (x.created_at at time zone r.tz)::date, 0, 0, 0, 0, -x.total, 0, 0, 0
    from public.sale_returns x, r where x.tenant_id = r.id and x.created_at >= r.since and x.created_at < r.until
    union all
    select (s.sale_date at time zone r.tz)::date, 0, 0, 0, 0, 0, 0, a.total_cost, 0
    from public.sale_cost_allocations a join public.sales s on s.id = a.sale_id, r
    where s.tenant_id = r.id and s.sale_date >= r.since and s.sale_date < r.until
    union all
    select (l.created_at at time zone r.tz)::date, 0, 0, 0, 0, 0, 0, -(l.qty_in * l.cost_unit), 0
    from public.stock_cost_layers l, r
    where l.tenant_id = r.id and l.source = 'return' and l.created_at >= r.since and l.created_at < r.until
    union all
    select (coalesce(c.applied_at, c.updated_at) at time zone r.tz)::date, 0, 0, 1, 0, 0,
           -c.delta_qty * coalesce(pc.sale_price, 0), 0, -c.delta_qty * c.avg_cost
    from public.inventory_count_items c join public.product_catalog_lite pc on pc.id = c.product_id, r
    where p_adjustments_as_sales and c.tenant_id = r.id and c.applied and c.delta_qty < -0.01
      and coalesce(c.applied_at, c.updated_at) >= r.since and coalesce(c.applied_at, c.updated_at) < r.until
  ), day as (
    select d, count(*) filter (where pn = 1) as pn, count(*) filter (where sn = 1) as sn, count(*) filter (where an = 1) as an,
           sum(pu) as pu, sum(rec) as rec, sum(adj) as adj, sum(cogs) as cogs, sum(adj_cost) as adj_cost
    from ev group by d
  ), g(granularity, step) as (
    values ('weekly', interval '7 days'), ('monthly', interval '1 month'), ('yearly', interval '1 year'), ('total', null::interval)
  ), keys as (
    select g.granularity, g.step, k::date as k from g, r, lateral generate_series(
      public.report_bucket_start(g.granularity, p_from, p_from), r.last_day, coalesce(g.step, interval '100 years')) as k
  ), x as (
    select keys.granularity, keys.step, keys.k, coalesce(sum(day.pn), 0) as pn, coalesce(sum(day.sn), 0) as sn,
           coalesce(sum(day.an), 0) as an, coalesce(sum(day.pu), 0) as pu, coalesce(sum(day.rec), 0) as rec,
           round(coalesce(sum(day.adj), 0), 2) as adj, round(coalesce(sum(day.cogs), 0), 2) as cogs,
           round(coalesce(sum(day.adj_cost), 0), 2) as adj_cost
    from keys left join day on public.report_bucket_start(keys.granularity, day.d, p_from) = keys.k
    group by keys.granularity, keys.step, keys.k
  ), y as (
    select x.*, rec + adj as sales, rec + adj - cogs - adj_cost as gross from x
  )
  select y.granularity, k, case when y.step is null then (select r.last_day from r) else (k + y.step)::date - 1 end,
         pn, sn, an, pu, rec, adj, sales, cogs, adj_cost, gross, sales - pu,
         case when sales > 0.01 then round(gross / sales * 100, 2) else 0 end, round(gross * 0.1, 2), gross - round(gross * 0.1, 2)
  from y order by y.granularity, k
$$;

revoke all on function public.report_exec_series(date, date, boolean) from public, anon;
grant execute on function public.report_exec_series(date, date, boolean) to authenticated, app_backend;
