-- F3-T2: tipo de ítem, atributos de módulo y composición de kits (§5.2, D50).
--
-- - products.item_kind: stock_item (inventariable), service (sin stock) o kit. Los productos actuales son stock_item.
-- - products.attributes: datos de los módulos activos del negocio (§8.2); hoy vacío.
-- - kit_components: qué productos y cuánto (en unidad base) lleva cada kit. Las FK compuestas impiden mezclar
--   negocios; que el kit sea item_kind = kit y sus componentes stock_item lo valida el dominio (F3-T6).
--   Solo la usa el backend (app_backend); authenticated no tiene acceso (D46).
--
-- Rollback: supabase/rollbacks/20261202231034_catalog_item_kind_attributes_down.sql

alter table public.products
  add column item_kind text not null default 'stock_item' check (item_kind in ('stock_item', 'service', 'kit')),
  add column attributes jsonb not null default '{}' check (jsonb_typeof(attributes) = 'object');

create table public.kit_components (
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id),
  kit_id uuid not null,
  component_id uuid not null,
  qty numeric(14, 6) not null check (qty > 0),
  primary key (tenant_id, kit_id, component_id),
  foreign key (tenant_id, kit_id) references public.products (tenant_id, id) on delete cascade,
  foreign key (tenant_id, component_id) references public.products (tenant_id, id),
  check (kit_id <> component_id)
);

create index kit_components_component_idx on public.kit_components (tenant_id, component_id);

alter table public.kit_components enable row level security;
create policy app_backend_all on public.kit_components for all to app_backend using (true) with check (true);
create policy tenant_guard on public.kit_components as restrictive for all to authenticated, app_backend
  using (tenant_id = public.current_tenant() and public.can_access_tenant())
  with check (tenant_id = public.current_tenant() and public.can_access_tenant());

revoke all on public.kit_components from anon, authenticated;
grant select, insert, update, delete on public.kit_components to app_backend;
