-- Back to the per-row calls (same rule, slower).
do $$
declare p record;
begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and (qual ~ 'SELECT (current_tenant|can_access_tenant)' or with_check ~ 'SELECT (current_tenant|can_access_tenant)')
  loop
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || coalesce(' using (' || regexp_replace(p.qual, '\(\s*SELECT (current_tenant|can_access_tenant)\(\) AS \w+\)', '\1()', 'g') || ')', '')
      || coalesce(' with check (' || regexp_replace(p.with_check, '\(\s*SELECT (current_tenant|can_access_tenant)\(\) AS \w+\)', '\1()', 'g') || ')', '');
  end loop;
end $$;
