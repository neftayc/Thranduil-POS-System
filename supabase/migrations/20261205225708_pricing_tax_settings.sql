-- F4-T3: modelo de impuestos y grupo de cliente por defecto (docs/fases/fase-4-precios.md §3.3).
-- Categoría tributaria por producto (SUNAT: taxed = gravado 10, exempt = exonerado 20, unaffected = inafecto 30),
-- inicializada desde products.taxable, que junto con tax_code se elimina en la Fase 7.
alter table public.products
  add column tax_category text not null default 'taxed'
    check (tax_category in ('taxed', 'exempt', 'unaffected'));
update public.products set tax_category = 'exempt' where not taxable;

-- Grupo de cliente para ventas sin cliente o con un grupo no válido (hoy 'minorista' fijo en customer_group_for_sale).
-- Sin FK a customer_groups: los ajustes de un negocio nacen antes que sus grupos; el dominio lo valida al cambiarlo.
alter table public.tenant_settings
  add column default_customer_group text not null default 'minorista'
    check (default_customer_group = lower(btrim(default_customer_group)) and default_customer_group <> '');
