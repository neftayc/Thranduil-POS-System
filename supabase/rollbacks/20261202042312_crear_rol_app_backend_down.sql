-- Rollback de 20261202042312_crear_rol_app_backend.sql.
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).
-- Antes de ejecutarlo hay que cerrar las conexiones del rol y retirar la DATABASE_URL de los entornos.

begin;

do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format('drop policy if exists app_backend_all on public.%I', t.relname);
  end loop;
end $$;

alter default privileges for role postgres in schema public
  revoke select, insert, update, delete on tables from app_backend;
alter default privileges for role postgres in schema public
  revoke usage, select on sequences from app_backend;
alter default privileges for role postgres in schema public
  revoke execute on functions from app_backend;

drop owned by app_backend;
drop role app_backend;

commit;
