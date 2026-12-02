-- F1-T14 (D37, D46): rol `app_backend` para el acceso transaccional de Drizzle + postgres.js.
--
-- - LOGIN, NOBYPASSRLS, NOINHERIT y sin contraseña: la contraseña se fija a mano en cada entorno
--   (`ALTER ROLE app_backend PASSWORD '…'`) y solo vive en DATABASE_URL. Nunca en Git.
-- - Permisos DML sobre las tablas de la aplicación y EXECUTE sobre las funciones de `public`.
--   Quedan fuera las tablas de importación (stg_*, import_batches) y whatsapp_sessions: se borran en F1-T18.
-- - Política TEMPORAL `app_backend_all` (USING true) en cada tabla con RLS. Existe porque aún no hay `tenant_id`;
--   la Fase 2 la reemplaza por la condición de negocio. Sin ella RLS devolvería cero filas al rol.
-- - Tablas futuras: los privilegios por defecto (propietario postgres) conceden DML y secuencias a `app_backend`,
--   pero la política NO se crea sola: cada migración que cree una tabla con RLS debe añadir su política.
--
-- Rollback: supabase/rollbacks/20261202042312_crear_rol_app_backend_down.sql

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_backend') then
    create role app_backend login nobypassrls noinherit;
  end if;
end $$;

grant usage on schema public to app_backend;

do $$
declare
  t record;
begin
  for t in
    select c.relname, c.relkind, c.relrowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p', 'v')
      and c.relname not like 'stg\_%'
      and c.relname not in ('import_batches', 'whatsapp_sessions')
  loop
    if t.relkind = 'v' then
      execute format('grant select on public.%I to app_backend', t.relname);
    else
      execute format('grant select, insert, update, delete on public.%I to app_backend', t.relname);
      if t.relrowsecurity then
        execute format('drop policy if exists app_backend_all on public.%I', t.relname);
        execute format(
          'create policy app_backend_all on public.%I for all to app_backend using (true) with check (true)',
          t.relname);
      end if;
    end if;
  end loop;
end $$;

grant usage, select on all sequences in schema public to app_backend;
grant execute on all functions in schema public to app_backend;

alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to app_backend;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to app_backend;
alter default privileges for role postgres in schema public
  grant execute on functions to app_backend;
