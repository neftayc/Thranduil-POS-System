-- Layers rebuilt by the old FIFO script carry the source 'reconcile', which the check of 20261206034533 does not
-- accept: any sale that consumes one of them, and reconcile_stock(), would fail. Only the label changes.
update public.stock_cost_layers set source = 'reconciliation' where source = 'reconcile';

-- Both checks were created NOT VALID: validating them here proves that no other old row is rejected.
alter table public.stock_cost_layers validate constraint stock_cost_layers_source_check;
alter table public.stock_movements validate constraint stock_movements_movement_type_check;
