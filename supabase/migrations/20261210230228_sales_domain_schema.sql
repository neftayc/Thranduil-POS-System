-- F6-T2: esquema de ventas, caja y series (docs/fases/fase-6-ventas-caja.md F6-T2, D8, D10, D42).
--
-- - Series correlativas por negocio (ticket T001, nota de devolución D001, pedido P001).
-- - La venta pasa a ser un documento: ubicación, tipo, serie, número, estado, caja, origen, idempotencia y totales.
-- - Pagos, sesiones y movimientos de caja, y devoluciones.
-- - Las RPC heredadas siguen funcionando: las columnas nuevas tienen valores por defecto o admiten null.
-- - Relleno: las ventas existentes reciben serie T001 y número por fecha, y un pago por venta.
--
-- Rollback: supabase/rollbacks/20261210230228_sales_domain_schema_down.sql

-- 1. Series (D42) y ajustes del negocio.
create table public.document_series (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  doc_type text not null check (doc_type in ('ticket', 'return_note', 'order')),
  series text not null,
  next_number bigint not null default 1 check (next_number > 0),
  unique (tenant_id, doc_type, series)
);
insert into public.document_series (tenant_id, doc_type, series)
select t.id, s.doc_type, s.series from public.tenants t
cross join (values ('ticket', 'T001'), ('return_note', 'D001'), ('order', 'P001')) s (doc_type, series);

alter table public.tenant_settings
  add column cash_sessions_required boolean not null default false,
  add column order_reservation_hours integer not null default 48 check (order_reservation_hours > 0);

-- 2. Sesiones de caja (D8): una abierta por usuario y ubicación.
create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  location_id uuid not null,
  user_id uuid not null references auth.users (id),
  status text not null default 'open' check (status in ('open', 'closed')),
  opening_amount numeric(12,2) not null check (opening_amount >= 0),
  opened_at timestamptz not null default now(),
  expected_amount numeric(12,2),
  counted_amount numeric(12,2) check (counted_amount >= 0),
  closed_at timestamptz,
  notes text,
  unique (tenant_id, id),
  foreign key (tenant_id, location_id) references public.locations (tenant_id, id)
);
create unique index cash_sessions_one_open_idx on public.cash_sessions (tenant_id, user_id, location_id) where status = 'open';

-- 3. La venta como documento.
create trigger set_default_location before insert on public.sales for each row execute function public.set_default_location();
alter table public.sales
  add column location_id uuid,
  add column doc_type text not null default 'ticket' check (doc_type in ('ticket')),
  add column series text,
  add column number bigint,
  add column status text not null default 'issued' check (status in ('issued', 'voided')),
  add column issued_at timestamptz not null default now(),
  add column cash_session_id uuid,
  add column source text not null default 'pos' check (source in ('pos', 'order', 'agent')),
  add column source_id uuid,
  add column client_request_id uuid,
  add column subtotal numeric(12,2),
  add column tax_total numeric(12,2),
  add column voided_at timestamptz,
  add column voided_by uuid references auth.users (id),
  add column void_reason text,
  add constraint sales_client_request_key unique (tenant_id, client_request_id),
  add constraint sales_number_key unique (tenant_id, doc_type, series, number),
  add constraint sales_cash_session_fkey foreign key (tenant_id, cash_session_id) references public.cash_sessions (tenant_id, id);
update public.sales set location_id = public.default_location_id(tenant_id), issued_at = coalesce(sale_date, created_at);
alter table public.sales alter column location_id set not null,
  add constraint sales_location_fkey foreign key (tenant_id, location_id) references public.locations (tenant_id, id);

alter table public.sale_items
  add column item_kind text not null default 'stock_item' check (item_kind in ('stock_item', 'service', 'kit')),
  add column tax_rate numeric(6,4),
  add column tax_amount numeric(12,2);

-- 4. Pagos (DP6-8: varios por venta), movimientos de caja y devoluciones.
create table public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  sale_id uuid not null,
  method text not null,
  amount numeric(12,2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id) on delete cascade
);
create index sale_payments_sale_idx on public.sale_payments (sale_id);

create table public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  sale_id uuid not null,
  series text not null,
  number bigint not null,
  reason text not null,
  total numeric(12,2) not null check (total >= 0),
  refund_method text not null,
  cash_session_id uuid,
  client_request_id uuid,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, series, number),
  unique (tenant_id, client_request_id),
  foreign key (tenant_id, sale_id) references public.sales (tenant_id, id),
  foreign key (tenant_id, cash_session_id) references public.cash_sessions (tenant_id, id)
);
create index sale_returns_sale_idx on public.sale_returns (sale_id);

create table public.sale_return_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  return_id uuid not null,
  sale_item_id uuid not null,
  qty numeric(12,3) not null check (qty > 0),
  amount numeric(12,2) not null check (amount >= 0),
  foreign key (tenant_id, return_id) references public.sale_returns (tenant_id, id) on delete cascade
);
create index sale_return_items_item_idx on public.sale_return_items (sale_item_id);

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  session_id uuid not null,
  type text not null check (type in ('sale_cash', 'refund_cash', 'cash_in', 'cash_out')),
  amount numeric(12,2) not null check (amount > 0),
  sale_id uuid,
  return_id uuid,
  reason text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (tenant_id, session_id) references public.cash_sessions (tenant_id, id)
);
create index cash_movements_session_idx on public.cash_movements (session_id);

-- 5. Pedidos: vencimiento, cancelación con historial (corrige O8) y vendedor (corrige O7).
--    Sus reservas son stock_reservations con source_type 'sales_order' y source_id = id del pedido.
alter table public.sales_orders
  add column expires_at timestamptz,
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references auth.users (id),
  add column cancel_reason text,
  add column sold_by uuid references auth.users (id);

-- 6. RLS por negocio y acceso solo del backend en las tablas nuevas.
do $$
declare t text;
begin
  foreach t in array array['document_series', 'cash_sessions', 'sale_payments', 'sale_returns', 'sale_return_items', 'cash_movements'] loop
    execute format('create index %I on public.%I (tenant_id)', t || '_tenant_idx', t);
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy tenant_guard on public.%I as restrictive for all to authenticated, app_backend
      using (tenant_id = public.current_tenant() and public.can_access_tenant())
      with check (tenant_id = public.current_tenant() and public.can_access_tenant())$p$, t);
    execute format('create policy app_backend_all on public.%I for all to app_backend using (true) with check (true)', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to app_backend', t);
  end loop;
end $$;

-- 7. Relleno: serie T001 y número por fecha; un pago por venta; la serie sigue en el máximo + 1.
update public.sales s set series = 'T001', number = n.number
from (select id, row_number() over (partition by tenant_id order by sale_date, created_at, id) as number from public.sales) n
where n.id = s.id;
insert into public.sale_payments (tenant_id, sale_id, method, amount, created_at)
select tenant_id, id, coalesce(payment_method, 'efectivo'), total, created_at from public.sales;
update public.document_series d set next_number = m.max + 1
from (select tenant_id, max(number) as max from public.sales group by 1) m
where d.tenant_id = m.tenant_id and d.doc_type = 'ticket' and d.series = 'T001';

-- 8. El backend comprueba que el vendedor sea un miembro activo (SV7) sin leer la membresía de otro usuario.
grant execute on function public.membership_role(uuid, uuid) to app_backend;

-- 9. Instantánea comercial de cada línea de pedido (F6-T7): el cobro usa estos valores, no el precio vigente.
--    Las líneas de pedidos ya existentes se completan con su unidad, su precio y el impuesto del negocio.
alter table public.sales_order_items
  add column item_kind text check (item_kind in ('stock_item', 'service', 'kit')),
  add column qty_base numeric(12,3),
  add column price_unit_base numeric(12,4),
  add column manual_discount_pct numeric(6,2) not null default 0,
  add column manual_discount_amount numeric(12,4) not null default 0,
  add column manual_discount_reason text,
  add column tax_rate numeric(6,4),
  add column tax_amount numeric(12,2);
update public.sales_order_items i set
  item_kind = p.item_kind,
  qty_base = round(i.qty_uom * i.factor_to_base, 3),
  price_unit_base = case when i.factor_to_base = 0 then 0 else round(i.price_unit_uom / i.factor_to_base, 4) end,
  tax_rate = case when p.tax_category = 'taxed' then coalesce(s.default_tax_rate, 0.18) else 0 end,
  tax_amount = case
    when p.tax_category <> 'taxed' then 0
    when coalesce(s.price_includes_tax, true) then round(i.total * coalesce(s.default_tax_rate, 0.18) / (1 + coalesce(s.default_tax_rate, 0.18)), 2)
    else round(i.total * coalesce(s.default_tax_rate, 0.18), 2) end
from public.products p
left join public.tenant_settings s on s.tenant_id = p.tenant_id
where p.id = i.product_id;
