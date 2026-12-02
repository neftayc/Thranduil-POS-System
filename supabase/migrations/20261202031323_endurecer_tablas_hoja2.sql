-- F0-T7b (S6, hallazgo al validar F1): tres tablas de importación más que F0-T7 no listaba.
--
-- stg_stock_actual_hoja2_import, stg_ventas_hoja2_import y stg_ventas_hoja2_zero_import vienen del baseline
-- sin RLS y con GRANT ALL a anon y authenticated: con la anon key se leían (incluidas ventas importadas) y
-- se podían modificar por REST. Ningún código las usa; se borran con las demás en F1-T18.
-- Mismo tratamiento que F0-T7: RLS sin políticas y sin privilegios para anon/authenticated.
--
-- Rollback: supabase/rollbacks/20261202031323_endurecer_tablas_hoja2_down.sql (reabre S6).

alter table public.stg_stock_actual_hoja2_import enable row level security;
alter table public.stg_ventas_hoja2_import enable row level security;
alter table public.stg_ventas_hoja2_zero_import enable row level security;

revoke all on public.stg_stock_actual_hoja2_import, public.stg_ventas_hoja2_import,
  public.stg_ventas_hoja2_zero_import from anon, authenticated;
