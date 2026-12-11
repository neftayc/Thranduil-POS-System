-- F7-T5: summary of the POS «Reportes» tab (R8), over every sale of the range instead of the last 50 loaded.
-- Range in the business's time zone; without dates, today. Follows F7-T0: voids and returns count on their own date.
-- Only the blocks the page shows: totals, by payment method and the twelve best-selling products.
create or replace function public.report_sales_summary(p_from date default null, p_to date default null)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with t as (
    select public.current_tenant() as id,
           coalesce((select timezone from public.tenant_settings where tenant_id = public.current_tenant()), 'America/Lima') as tz
  ), r as (
    select t.id, coalesce(p_from, (now() at time zone t.tz)::date)::timestamp at time zone t.tz as since,
           (coalesce(p_to, p_from, (now() at time zone t.tz)::date) + 1)::timestamp at time zone t.tz as until
    from t
  ), sold as (
    select s.id, s.total, s.status from public.sales s, r where s.tenant_id = r.id and s.sale_date >= r.since and s.sale_date < r.until
  ), voided as (
    select s.id, s.total from public.sales s, r
    where s.tenant_id = r.id and s.status = 'voided' and s.voided_at >= r.since and s.voided_at < r.until
  ), returned as (
    select x.refund_method, x.total from public.sale_returns x, r where x.tenant_id = r.id and x.created_at >= r.since and x.created_at < r.until
  ), totals as (
    select (select count(*) from sold) - (select count(*) from voided) as n,
           coalesce((select sum(total) from sold), 0) - coalesce((select sum(total) from voided), 0)
             - coalesce((select sum(total) from returned), 0) as net
  ), by_method as (
    select method, sum(n)::int as n, sum(amount) as total from (
      select p.method, 1 as n, p.amount from public.sale_payments p join sold on sold.id = p.sale_id
      union all select p.method, -1, -p.amount from public.sale_payments p join voided on voided.id = p.sale_id
      union all select refund_method, 0, -total from returned
    ) m group by method
  ), top as (
    select pr.name, sum(i.qty) as qty, sum(i.total) as total
    from public.sale_items i join sold on sold.id = i.sale_id join public.products pr on pr.id = i.product_id
    where sold.status = 'issued'
    group by pr.name order by sum(i.total) desc limit 12
  )
  select jsonb_build_object(
    'salesCount', totals.n, 'revenue', totals.net,
    'avgTicket', case when totals.n > 0 then round(totals.net / totals.n, 2) else 0 end,
    'byMethod', coalesce((select jsonb_agg(jsonb_build_object('code', method, 'count', n, 'total', total) order by total desc) from by_method), '[]'),
    'topProducts', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'total', total) order by total desc) from top), '[]'))
  from totals
$$;

revoke all on function public.report_sales_summary(date, date) from public, anon;
grant execute on function public.report_sales_summary(date, date) to authenticated, app_backend;
