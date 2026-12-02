-- F0-T5 (S3, parte 2): nadie cambia su propio rol ni escribe en profiles desde la API.
--
-- Antes: la política profiles_update_own dejaba a cada usuario hacer UPDATE de su fila, incluida
-- la columna role, y GRANT ALL a anon/authenticated lo permitía por PostgREST.
-- Se revoca la tabla completa: un GRANT a nivel de tabla cubre todas las columnas, así que
-- REVOKE UPDATE (role) no tendría efecto.
--
-- Quién sigue escribiendo:
--   * handle_new_user (SECURITY DEFINER, dueño postgres) inserta el perfil al crear el usuario.
--   * El dueño cambia roles y nombres con el cliente admin (service_role), desde /users.
--   * ON DELETE CASCADE desde auth.users sigue borrando el perfil.
-- La lectura no cambia (profiles_select).
--
-- profiles_update_owner queda sin efecto para anon/authenticated (sin privilegio UPDATE); se
-- conserva para no tocar más de lo necesario y desaparece con el modelo de membresías de F2.
--
-- Rollback: supabase/rollbacks/20261202022750_bloquear_cambio_de_rol_down.sql (reabre S3).

drop policy if exists "profiles_update_own" on public.profiles;

revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
