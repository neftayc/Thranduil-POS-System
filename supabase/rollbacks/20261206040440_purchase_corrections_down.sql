-- Rollback de 20261206040440_purchase_corrections.sql. Solo es posible si ninguna línea tiene más de un lote.
drop table public.purchase_item_corrections;
drop index public.stock_cost_layers_item_idx, public.stock_cost_layers_live_item_idx;
alter table public.stock_cost_layers add constraint stock_cost_layers_purchase_item_id_key unique (purchase_item_id);
