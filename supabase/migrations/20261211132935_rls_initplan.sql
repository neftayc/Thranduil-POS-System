-- F7-T7: the tenant policies called current_tenant() and can_access_tenant() once per row. Over 100.000 sale lines
-- that made a report take 30 to 40 s for app_backend while the same query took under 1 s without RLS. Wrapped in
-- (select ...) Postgres evaluates them once per query (initPlan), the form Supabase recommends; the rule is the same.
-- A new table must write its tenant_guard in this wrapped form.
do $$
declare p record; q text; c text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
    where schemaname = 'public' and (qual ~ '(current_tenant|can_access_tenant)\(\)' or with_check ~ '(current_tenant|can_access_tenant)\(\)')
  loop
    q := regexp_replace(p.qual, '(?<!select public\.)(current_tenant|can_access_tenant)\(\)', '(select public.\1())', 'g');
    c := regexp_replace(p.with_check, '(?<!select public\.)(current_tenant|can_access_tenant)\(\)', '(select public.\1())', 'g');
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || coalesce(' using (' || q || ')', '') || coalesce(' with check (' || c || ')', '');
  end loop;
end $$;
