-- F2: alta de usuarios por invitación. Quien da de alta a un usuario necesita saber si el correo ya tiene cuenta
-- (otro negocio, o un reintento tras un fallo a medias) para agregarle la membresía en lugar de crear otra.
-- La API de administración de Auth no busca por correo: esta función lo hace, solo para service_role.
--
-- Rollback: drop function public.user_id_by_email(text);

create function public.user_id_by_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) and u.deleted_at is null
$$;

revoke execute on function public.user_id_by_email(text) from public, anon, authenticated, app_backend;
grant execute on function public.user_id_by_email(text) to service_role;
