-- Rollback de 20261202031323_endurecer_tablas_hoja2.sql.
-- NO recomendado: reabre S6 (anon vuelve a leer y escribir esas tablas).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).

begin;

grant all on public.stg_stock_actual_hoja2_import, public.stg_ventas_hoja2_import,
  public.stg_ventas_hoja2_zero_import to anon, authenticated;
alter table public.stg_stock_actual_hoja2_import disable row level security;
alter table public.stg_ventas_hoja2_import disable row level security;
alter table public.stg_ventas_hoja2_zero_import disable row level security;

commit;
