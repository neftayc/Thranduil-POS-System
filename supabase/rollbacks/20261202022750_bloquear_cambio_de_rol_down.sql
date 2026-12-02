-- Rollback de 20261202022750_bloquear_cambio_de_rol.sql.
-- NO recomendado: reabre S3 (cualquier usuario puede volver a cambiarse el rol a owner).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).

begin;

grant insert, update, delete, truncate on public.profiles to anon, authenticated;

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id);

commit;
