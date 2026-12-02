-- F0-T7 (S6, S7): tablas legadas sin acceso por API y cachés de IA solo para usuarios autenticados.
--
-- S6: stg_productos_import, stg_compras_tania_import, stg_compras_ayrampo_import e import_batches
--     no tenían RLS y sí GRANT ALL a anon. Ningún código las usa (se borran en F1-T18).
--     Con RLS activo, sin políticas y sin privilegios, solo service_role las alcanza.
-- S7: image_cache y match_cache aceptaban INSERT, SELECT y UPDATE de cualquier rol, incluido anon.
--     utiles (aiLogic.ts) las usa con el cliente de usuario: basta con authenticated.
--
-- Rollback: supabase/rollbacks/20261202024517_endurecer_tablas_legadas_down.sql (reabre S6 y S7).

-- Tablas de importaciones pasadas.
alter table public.stg_productos_import enable row level security;
alter table public.stg_compras_tania_import enable row level security;
alter table public.stg_compras_ayrampo_import enable row level security;
alter table public.import_batches enable row level security;

revoke all on public.stg_productos_import, public.stg_compras_tania_import,
  public.stg_compras_ayrampo_import, public.import_batches from anon, authenticated;

-- Cachés de IA.
drop policy if exists "Allow insert for all users" on public.image_cache;
drop policy if exists "Allow read for all users" on public.image_cache;
drop policy if exists "Allow update for all users" on public.image_cache;
drop policy if exists "Allow insert for all users" on public.match_cache;
drop policy if exists "Allow read for all users" on public.match_cache;
drop policy if exists "Allow update for all users" on public.match_cache;

create policy image_cache_auth on public.image_cache to authenticated using (true) with check (true);
create policy match_cache_auth on public.match_cache to authenticated using (true) with check (true);

revoke all on public.image_cache, public.match_cache from anon;
revoke truncate on public.image_cache, public.match_cache from authenticated;
