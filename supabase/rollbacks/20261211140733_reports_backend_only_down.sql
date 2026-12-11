do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'report\_%'
  loop
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
