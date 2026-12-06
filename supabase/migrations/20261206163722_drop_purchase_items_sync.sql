-- F5-T14: borra la función huérfana purchase_items_sync_base_fields (ningún trigger la usa; registerPurchase y
-- correctPurchase calculan las columnas base en el dominio).
--
-- Rollback: supabase/rollbacks/20261206163722_drop_purchase_items_sync_down.sql

drop function public.purchase_items_sync_base_fields();
