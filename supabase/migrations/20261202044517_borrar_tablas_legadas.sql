-- F1-T18 (arquitectura §16): borrar tablas legadas sin uso.
--
-- Tablas de importaciones pasadas (desde F0-T7/T7b sin acceso por API, sin código que las use):
--   stg_productos_import, stg_compras_tania_import, stg_compras_ayrampo_import, import_batches,
--   stg_stock_actual_hoja2_import, stg_ventas_hoja2_import, stg_ventas_hoja2_zero_import.
-- Sesiones del webhook de WhatsApp (retirado en F0-T2, D17): whatsapp_sessions, su trigger y su función.
--
-- Comprobado antes de borrar: ninguna FK, vista ni función las referencia.
-- ANTES de aplicarla en producción: `pnpm db:backup` (D44). El borrado solo se revierte restaurando los
-- datos desde ese respaldo; supabase/rollbacks/ recrea la estructura vacía.

drop trigger if exists trg_update_whatsapp_last_interaction on public.whatsapp_sessions;
drop function if exists public.update_whatsapp_last_interaction();

drop table if exists public.whatsapp_sessions;
drop table if exists public.stg_productos_import;
drop table if exists public.stg_compras_tania_import;
drop table if exists public.stg_compras_ayrampo_import;
drop table if exists public.stg_stock_actual_hoja2_import;
drop table if exists public.stg_ventas_hoja2_import;
drop table if exists public.stg_ventas_hoja2_zero_import;
drop table if exists public.import_batches;
