-- Rollback de 20261202231034_catalog_item_kind_attributes.sql (F3-T2).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).

drop table public.kit_components;
alter table public.products drop column attributes, drop column item_kind;
