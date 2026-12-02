-- Rollback de 20261202124218_tenant_rls.sql (F2-T5).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).
-- Vuelve a abrir las tablas a cualquier sesión autenticada: solo tiene sentido con un único negocio.
-- Las funciones y tablas no recuperan el acceso de anon (no lo necesita desde la Fase 0).

begin;

do $$
declare
  p record;
begin
  for p in select tablename from pg_policies where schemaname = 'public' and policyname = 'tenant_guard' loop
    execute format('drop policy tenant_guard on public.%I', p.tablename);
  end loop;

  for p in
    select tablename, policyname, cmd from pg_policies
    where schemaname = 'public' and qual = 'can_access_tenant()'
  loop
    execute format('alter policy %I on public.%I using (auth.uid() is not null)%s',
      p.policyname, p.tablename,
      case when p.cmd in ('ALL', 'UPDATE') then ' with check (auth.uid() is not null)' else '' end);
  end loop;
end $$;

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (auth.uid() is not null);

commit;
