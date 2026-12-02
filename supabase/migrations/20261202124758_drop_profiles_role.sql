-- F2-T10: el rol vive en la membresía del negocio (F2-T3); profiles queda solo con los datos de la persona.
--
-- - Se borra profiles.role (y su CHECK). Nada la lee desde F2-T3: user_role() devuelve el rol de la membresía.
-- - handle_new_user crea solo el perfil. Con el registro cerrado, la membresía la crea quien da de alta al usuario.
--
-- Rollback: supabase/rollbacks/20261202124758_drop_profiles_role_down.sql

alter table public.profiles drop column role;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, new.raw_user_meta_data->>'full_name');
  return new;
end;
$$;
