-- F7 (supervisor review): the report functions are SECURITY INVOKER and authenticated still reads sales and costs
-- through RLS, so a cashier could call them over PostgREST and see costs and margins, skipping reports.costs, which
-- only the routes check. Only the backend runs them now (as user_id_by_email).
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'report\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to app_backend', f.sig);
  end loop;
end $$;
