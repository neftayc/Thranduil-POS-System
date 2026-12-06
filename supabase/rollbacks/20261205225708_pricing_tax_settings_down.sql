-- Rollback de 20261205225708_pricing_tax_settings.sql (F4-T3).
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).

alter table public.tenant_settings drop column default_customer_group;
alter table public.products drop column tax_category;
