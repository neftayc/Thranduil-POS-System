-- F2-T5: RLS por negocio.
--
-- - `tenant_guard` (RESTRICTIVE) en cada tabla con tenant_id: se combina con AND con las políticas existentes, así que
--   «autenticado» pasa a significar «miembro activo del negocio seleccionado» por los dos caminos (JWT y set_config).
--   `app_backend_all` (F1-T14) queda como la permisiva del backend: con el guard, solo ve su negocio.
-- - Excepción: `outbox_events` (interna, sin acceso por la API): el despachador la recorre para todos los negocios.
-- - Las permisivas `auth.uid() IS NOT NULL` pasan a `can_access_tenant()` (redundante con el guard, pero ninguna
--   política queda abierta a cualquier sesión). Las de dueño siguen con is_owner(), ya por negocio (F2-T3).
-- - `profiles`: el propio y los de miembros del negocio actual; nadie lo escribe por la API.
-- - `anon` pierde todo acceso a `public` (tablas, secuencias y funciones, también lo heredado de PUBLIC).
--   `authenticated` conserva sus permisos hasta el cierre de F7 (D46).
--
-- Rollback: supabase/rollbacks/20261202124218_tenant_rls_down.sql

do $$
declare
  t text;
  p record;
begin
  for t in
    select c.relname from pg_class c
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id'
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in (
        'tenants', 'memberships', 'membership_permissions', 'session_tenants', 'tenant_settings', 'tenant_modules',
        'locations', 'outbox_events'
      )
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy tenant_guard on public.%I as restrictive for all to authenticated, app_backend
         using (tenant_id = public.current_tenant() and public.can_access_tenant())
         with check (tenant_id = public.current_tenant() and public.can_access_tenant())', t);
  end loop;

  for p in
    select tablename, policyname, cmd from pg_policies
    where schemaname = 'public' and qual = '(auth.uid() IS NOT NULL)'
  loop
    execute format('alter policy %I on public.%I using (public.can_access_tenant())%s',
      p.policyname, p.tablename,
      case when p.cmd in ('ALL', 'UPDATE') then ' with check (public.can_access_tenant())' else '' end);
  end loop;
end $$;

-- Las políticas llaman a current_tenant() y current_app_user(), que leen auth.jwt() y auth.uid(). app_backend no tiene
-- USAGE sobre el esquema auth (y postgres no puede concederlo): se ejecutan como su dueño. Solo leen variables de sesión.
alter function public.current_tenant() security definer;
alter function public.current_app_user() security definer;

drop policy profiles_select on public.profiles;
drop policy profiles_update_owner on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or id in (select m.user_id from public.memberships m where m.tenant_id = public.current_tenant())
  );

-- anon: sin acceso a public. Las funciones heredaban EXECUTE de PUBLIC: se revoca y se concede explícitamente a los
-- roles que ya las usaban (salvo las de plataforma, que tienen sus propias concesiones desde F2-T2).
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
      and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role, app_backend', f);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon, public;
