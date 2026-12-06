-- Rollback de 20261206035025_stock_reconciliation.sql. Los movimientos y lotes `reconciliation` ya creados se conservan:
-- el registro es su única traza, así que respáldalo antes (select * from public.stock_reconciliation_log).
drop function public.reconcile_stock();
drop table public.stock_reconciliation_log;
