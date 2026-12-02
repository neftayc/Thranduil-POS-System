-- Rollback de 20261202024517_endurecer_tablas_legadas.sql.
-- NO recomendado: reabre S6 y S7 (anon vuelve a leer y escribir esas tablas).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).

begin;

grant all on public.stg_productos_import, public.stg_compras_tania_import,
  public.stg_compras_ayrampo_import, public.import_batches to anon, authenticated;
alter table public.stg_productos_import disable row level security;
alter table public.stg_compras_tania_import disable row level security;
alter table public.stg_compras_ayrampo_import disable row level security;
alter table public.import_batches disable row level security;

drop policy if exists image_cache_auth on public.image_cache;
drop policy if exists match_cache_auth on public.match_cache;
create policy "Allow insert for all users" on public.image_cache for insert with check (true);
create policy "Allow read for all users" on public.image_cache for select using (true);
create policy "Allow update for all users" on public.image_cache for update using (true);
create policy "Allow insert for all users" on public.match_cache for insert with check (true);
create policy "Allow read for all users" on public.match_cache for select using (true);
create policy "Allow update for all users" on public.match_cache for update using (true);
grant all on public.image_cache, public.match_cache to anon, authenticated;

commit;
