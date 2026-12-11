-- F7-T11: Z report of a cash session (R10). The expected cash follows the same rule as closing the session
-- (closeCash): opening + cash sales + cash in − cash refunds − cash out. Payments by method cover the sales charged in
-- the session; voided ones are listed apart. Returns are those paid back from this session. Who may read which
-- session (own or all) is decided by the route.
create or replace function public.report_cash_session(p_session_id uuid)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with s as (
    select * from public.cash_sessions where tenant_id = public.current_tenant() and id = p_session_id
  ), flows as (
    select coalesce(sum(amount) filter (where type = 'sale_cash'), 0) as sale_cash,
           coalesce(sum(amount) filter (where type = 'refund_cash'), 0) as refund_cash,
           coalesce(sum(amount) filter (where type = 'cash_in'), 0) as cash_in,
           coalesce(sum(amount) filter (where type = 'cash_out'), 0) as cash_out
    from public.cash_movements m, s where m.tenant_id = s.tenant_id and m.session_id = s.id
  ), pay as (
    select p.method, x.status, count(distinct x.id) as n, sum(p.amount) as total
    from public.sales x join public.sale_payments p on p.sale_id = x.id, s
    where x.tenant_id = s.tenant_id and x.cash_session_id = s.id
    group by p.method, x.status
  ), ret as (
    select count(*) as n, coalesce(sum(total), 0) as total from public.sale_returns r, s
    where r.tenant_id = s.tenant_id and r.cash_session_id = s.id
  )
  select jsonb_build_object(
    'id', s.id, 'user_id', s.user_id, 'status', s.status, 'opened_at', s.opened_at, 'closed_at', s.closed_at,
    'opening_amount', s.opening_amount,
    'sales_by_method', coalesce((select jsonb_agg(jsonb_build_object('method', method, 'count', n, 'total', total) order by method)
                                 from pay where status <> 'voided'), '[]'),
    'voided_by_method', coalesce((select jsonb_agg(jsonb_build_object('method', method, 'count', n, 'total', total) order by method)
                                  from pay where status = 'voided'), '[]'),
    'returns_count', ret.n, 'returns_total', ret.total,
    'cash_sales', flows.sale_cash, 'cash_refunds', flows.refund_cash, 'cash_in', flows.cash_in, 'cash_out', flows.cash_out,
    'expected_amount', s.opening_amount + flows.sale_cash + flows.cash_in - flows.refund_cash - flows.cash_out,
    'counted_amount', s.counted_amount,
    'difference', s.counted_amount - (s.opening_amount + flows.sale_cash + flows.cash_in - flows.refund_cash - flows.cash_out))
  from s, flows, ret
$$;

revoke all on function public.report_cash_session(uuid) from public, anon;
grant execute on function public.report_cash_session(uuid) to authenticated, app_backend;
