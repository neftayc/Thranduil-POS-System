-- Rollback de 20261202121939_membership_roles.sql (F2-T3): el rol vuelve a leerse de profiles.
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).

begin;

drop function if exists public.session_context();

create or replace function public.user_role() returns text
  language sql stable security definer set search_path to 'public' as $$
  select role from public.profiles where id = auth.uid();
$$;

commit;
