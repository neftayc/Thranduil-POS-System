-- F5-T8: corrección trazable de compras (docs/fases/fase-5-compras-inventario.md F5-T8, D58).
--
-- - La línea de compra guarda la versión vigente; cada corrección deja la anterior en purchase_item_corrections.
-- - El lote original queda en 0 y la entrada sustituta es otro lote de la misma línea: la unicidad pasa a «un solo lote
--   con saldo por línea» (antes, un lote por línea para siempre).
--
-- Rollback: supabase/rollbacks/20261206040440_purchase_corrections_down.sql

alter table public.stock_cost_layers drop constraint stock_cost_layers_purchase_item_id_key;
create unique index stock_cost_layers_live_item_idx on public.stock_cost_layers (purchase_item_id) where qty_remaining > 0;
create index stock_cost_layers_item_idx on public.stock_cost_layers (purchase_item_id);

create table public.purchase_item_corrections (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  purchase_item_id uuid not null,
  previous jsonb not null,
  corrected_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, purchase_item_id) references public.purchase_items (tenant_id, id) on delete restrict
);
create index purchase_item_corrections_item_idx on public.purchase_item_corrections (purchase_item_id);
alter table public.purchase_item_corrections enable row level security;
create policy tenant_guard on public.purchase_item_corrections as restrictive for all to authenticated, app_backend
  using (tenant_id = public.current_tenant() and public.can_access_tenant())
  with check (tenant_id = public.current_tenant() and public.can_access_tenant());
create policy app_backend_all on public.purchase_item_corrections for all to app_backend using (true) with check (true);
revoke all on public.purchase_item_corrections from anon, authenticated, service_role;
grant select, insert on public.purchase_item_corrections to app_backend;
