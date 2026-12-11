-- F6 (revisión del supervisor): una línea devuelta pertenece a una línea de venta del mismo negocio.
alter table public.sale_return_items
  add constraint sale_return_items_sale_item_fkey
  foreign key (tenant_id, sale_item_id) references public.sale_items (tenant_id, id) on delete restrict;
