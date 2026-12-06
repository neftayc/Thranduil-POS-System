-- F5-T3: esquema del dominio de inventario, aditivo (docs/fases/fase-5-compras-inventario.md §3.1, §4 y F5-T3).
--
-- - `location_id` en saldos, lotes, movimientos, compras y sesiones de conteo. Un trigger lo completa con la ubicación
--   principal del negocio cuando no llega, así que los escritores heredados siguen funcionando sin cambios.
-- - Clave del saldo (tenant_id, product_id, location_id). create_purchase, create_sale y pay_sales_order se copian tal
--   cual con el ON CONFLICT nuevo y el filtro por ubicación principal (§9 abajo).
-- - pay_sales_order consume FIFO y registra las asignaciones como create_sale (O6 de F5-T1, invertido aquí).
-- - Tipos de movimiento y orígenes de lote del §3.1; `adjust` y `auto-balance` quedan por los datos heredados.
-- - stock_reservations (solo backend), idempotencia y estado de compras, columnas del conteo con delta relativo,
--   una sesión abierta por ubicación e índices de fecha.

-- 1. Ubicación principal y trigger que la completa.
create function public.default_location_id(p_tenant uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.locations where tenant_id = p_tenant and is_default
$$;
revoke execute on function public.default_location_id(uuid) from public;
grant execute on function public.default_location_id(uuid) to authenticated, app_backend, service_role;

create function public.set_default_location() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.location_id is null then
    new.location_id := public.default_location_id(new.tenant_id);
    if new.location_id is null then
      raise exception 'El negocio % no tiene ubicación principal', new.tenant_id;
    end if;
  end if;
  return new;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array['inventory_balances', 'stock_cost_layers', 'stock_movements', 'purchases', 'inventory_count_sessions']
  loop
    execute format('alter table public.%I add column location_id uuid', t);
    execute format('update public.%I set location_id = public.default_location_id(tenant_id)', t);
    execute format('alter table public.%I alter column location_id set not null', t);
    execute format('alter table public.%I add constraint %I foreign key (tenant_id, location_id) references public.locations (tenant_id, id)',
                   t, t || '_location_fkey');
    execute format('create trigger set_default_location before insert on public.%I for each row execute function public.set_default_location()', t);
  end loop;
end $$;

-- 2. Clave del saldo por negocio, producto y ubicación.
alter table public.inventory_balances drop constraint inventory_balances_pkey;
alter table public.inventory_balances add primary key (tenant_id, product_id, location_id);
create index stock_cost_layers_key_idx on public.stock_cost_layers (tenant_id, product_id, location_id);
create index stock_movements_key_idx on public.stock_movements (tenant_id, product_id, location_id);

-- 3. Tipos de movimiento y orígenes de lote.
alter table public.stock_movements drop constraint stock_movements_movement_type_check;
alter table public.stock_movements add constraint stock_movements_movement_type_check check (movement_type in (
  'purchase', 'purchase_correction', 'sale', 'sale_void', 'return', 'adjustment_in', 'adjustment_out',
  'transfer_out', 'transfer_in', 'reconciliation', 'adjust')) not valid;
alter table public.stock_cost_layers add constraint stock_cost_layers_source_check check (source in (
  'purchase', 'adjustment', 'return', 'transfer', 'reconciliation', 'auto-balance')) not valid;
-- Not valid: they hold for new rows; the existing ones are validated after the T2 audit (validate constraint).

-- 4. Reservas persistentes (F5-T10). `reserved` del saldo se calcula desde las activas.
create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null default public.tenant_for_insert() references public.tenants (id) on delete cascade,
  product_id uuid not null,
  location_id uuid not null,
  qty_base numeric(12,3) not null check (qty_base > 0),
  source_type text not null check (source_type in ('sales_order', 'quote', 'agent_operation', 'work_order')),
  source_id uuid not null,
  status text not null default 'active' check (status in ('active', 'consumed', 'released', 'expired')),
  expires_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id) on delete cascade,
  foreign key (tenant_id, location_id) references public.locations (tenant_id, id)
);
create index stock_reservations_active_idx on public.stock_reservations (tenant_id, product_id, location_id) where status = 'active';
create index stock_reservations_expiry_idx on public.stock_reservations (expires_at) where status = 'active';
alter table public.stock_reservations enable row level security;
create policy tenant_guard on public.stock_reservations as restrictive for all to authenticated, app_backend
  using (tenant_id = public.current_tenant() and public.can_access_tenant())
  with check (tenant_id = public.current_tenant() and public.can_access_tenant());
create policy app_backend_all on public.stock_reservations for all to app_backend using (true) with check (true);
revoke all on public.stock_reservations from anon, authenticated;
grant select, insert, update on public.stock_reservations to app_backend;

-- 5. Compras: idempotencia y estado.
alter table public.purchases
  add column client_request_id uuid,
  add column status text not null default 'registered' check (status in ('registered')),
  add constraint purchases_client_request_key unique (tenant_id, client_request_id);

-- 6. Conteo con delta relativo (D59) y una sesión abierta por ubicación.
alter table public.inventory_count_items
  add column system_qty_at_count numeric(12,3),
  add column counted_at timestamptz;
create unique index inventory_count_sessions_one_open_idx on public.inventory_count_sessions (tenant_id, location_id) where status = 'open';

-- 7. Índices de fecha.
create index purchases_date_idx on public.purchases (tenant_id, purchase_date);
create index stock_movements_type_date_idx on public.stock_movements (tenant_id, movement_type, created_at);

-- 9. Legacy writers on the new balance key and the default location (verbatim copies plus the location filter).

CREATE OR REPLACE FUNCTION "public"."create_purchase"("p_supplier_id" "uuid", "p_invoice_no" "text", "p_items" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_purchase_id uuid;
  v_purchase_item_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_qty_input numeric;
  v_cost_input numeric;
  v_qty_base numeric;
  v_cost_base numeric;
  v_unit_name text;
  v_base_unit text;
  v_factor numeric;
  v_old_stock numeric;
  v_old_avg numeric;
  v_min_stock numeric;
  v_new_stock numeric;
  v_new_avg numeric;
  v_total numeric := 0;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  -- F0-T9 (S12): purchases.register. coalesce: user_role() es NULL sin perfil, y NULL in (...) no fallaría.
  if coalesce(public.user_role(), '') not in ('owner', 'manager') then
    raise exception 'Tu rol no permite esta operación' using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Items invalidos';
  end if;

  insert into public.purchases (supplier_id, invoice_no, created_by, total_cost)
  values (p_supplier_id, p_invoice_no, auth.uid(), 0)
  returning id into v_purchase_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty_input := coalesce(nullif(v_item->>'qty', '')::numeric, 0);
    v_cost_input := coalesce(nullif(v_item->>'cost_unit', '')::numeric, 0);

    if v_qty_input <= 0 then
      raise exception 'Cantidad invalida';
    end if;

    if v_cost_input < 0 then
      raise exception 'Costo invalido';
    end if;

    select coalesce(nullif(trim(unit), ''), 'unidad')
      into v_base_unit
      from public.products
      where id = v_product_id;

    if v_base_unit is null then
      raise exception 'Producto no encontrado';
    end if;

    v_base_unit := public.require_uom_code(v_base_unit);
    if coalesce(trim(v_item->>'unit_name'), '') = '' then
      v_unit_name := v_base_unit;
    else
      v_unit_name := public.require_uom_code(v_item->>'unit_name');
    end if;
    v_factor := public.resolve_product_uom_factor(v_product_id, v_unit_name);
    v_qty_base := v_qty_input * v_factor;

    if v_qty_base <= 0 then
      raise exception 'Cantidad base invalida';
    end if;

    v_cost_base := v_cost_input / v_factor;

    insert into public.inventory_balances (product_id, stock_on_hand, avg_cost, min_stock, updated_at)
    values (
      v_product_id,
      0,
      0,
      coalesce((select p.min_stock from public.products p where p.id = v_product_id), 0),
      now()
    )
    on conflict (tenant_id, product_id, location_id) do nothing;

    select stock_on_hand, avg_cost, min_stock
      into v_old_stock, v_old_avg, v_min_stock
      from public.inventory_balances
      where product_id = v_product_id and location_id = public.default_location_id(tenant_id)
      for update;

    v_new_stock := v_old_stock + v_qty_base;
    if v_new_stock = 0 then
      v_new_avg := 0;
    else
      v_new_avg := ((v_old_stock * v_old_avg) + (v_qty_base * v_cost_base)) / v_new_stock;
    end if;

    update public.inventory_balances
      set stock_on_hand = v_new_stock,
          avg_cost = v_new_avg,
          updated_at = now()
      where product_id = v_product_id and location_id = public.default_location_id(tenant_id);

    update public.products
      set stock_on_hand = v_new_stock,
          avg_cost = v_new_avg,
          min_stock = coalesce(v_min_stock, min_stock),
          updated_at = now()
      where id = v_product_id;

    insert into public.purchase_items (
      purchase_id,
      product_id,
      unit_name,
      qty_uom,
      factor_to_base,
      cost_unit_uom,
      qty,
      cost_unit,
      total_cost
    )
    values (
      v_purchase_id,
      v_product_id,
      v_unit_name,
      v_qty_input,
      v_factor,
      v_cost_input,
      v_qty_base,
      v_cost_base,
      v_qty_input * v_cost_input
    )
    returning id into v_purchase_item_id;

    insert into public.stock_cost_layers (
      product_id,
      purchase_id,
      purchase_item_id,
      source,
      layer_date,
      qty_in,
      qty_remaining,
      cost_unit,
      created_by
    )
    values (
      v_product_id,
      v_purchase_id,
      v_purchase_item_id,
      'purchase',
      coalesce((select p.purchase_date from public.purchases p where p.id = v_purchase_id), now()),
      v_qty_base,
      v_qty_base,
      v_cost_base,
      auth.uid()
    );

    insert into public.stock_movements (product_id, movement_type, qty, cost_unit, ref_table, ref_id, created_by)
    values (v_product_id, 'purchase', v_qty_base, v_cost_base, 'purchases', v_purchase_id, auth.uid());

    v_total := v_total + (v_qty_input * v_cost_input);
  end loop;

  update public.purchases
    set total_cost = v_total
    where id = v_purchase_id;

  return v_purchase_id;
end;
$$;

CREATE OR REPLACE FUNCTION public.create_sale(p_customer_id uuid, p_payment_method text, p_items jsonb, p_sold_by uuid DEFAULT NULL::uuid, p_approved_by uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sale_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_qty_input numeric;
  v_price_input numeric;
  v_qty_base numeric;
  v_price_base numeric;
  v_unit_name text;
  v_base_unit text;
  v_factor numeric;
  v_old_stock numeric;
  v_old_avg numeric;
  v_min_stock numeric;
  v_product_name text;
  v_total numeric := 0;
  v_payment_method_code text;
  v_pricing jsonb;
  v_auto_price_uom numeric;
  v_final_price_uom numeric;
  v_manual_discount_pct numeric;
  v_manual_discount_amount numeric;
  v_manual_discount_reason text;
  v_role text;
  v_can_manual_discount boolean := false;
  v_sale_item_id uuid;
  v_fifo_remaining numeric;
  v_fifo_take numeric;
  v_fifo_cost_total numeric;
  v_sale_cost_unit numeric;
  v_layer record;
  v_layer_fallback_id uuid;
  v_alloc jsonb;
  v_alloc_item jsonb;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Items invalidos';
  end if;

  v_payment_method_code := coalesce(public.resolve_payment_method_code(p_payment_method), 'efectivo');
  v_role := coalesce(public.user_role(), 'cashier');
  v_can_manual_discount := v_role in ('owner', 'manager');

  -- Atribución (opcional). Sin p_sold_by la venta es de quien la registra (auth.uid()), como siempre.
  if p_sold_by is not null then
    if not exists (
      select 1
        from auth.users u
       where u.id = p_sold_by
         and public.membership_role(u.id, public.tenant_for_insert()) is not null
         and u.deleted_at is null
         and (u.banned_until is null or u.banned_until <= now())
    ) then
      raise exception 'Vendedor no valido o inactivo';
    end if;
    if p_sold_by <> auth.uid() and v_role not in ('owner', 'manager') then
      raise exception 'Tu rol no permite registrar ventas a nombre de otro vendedor';
    end if;
  end if;
  -- Quien aprueba es siempre el usuario autenticado, y solo propietario o encargado.
  if p_approved_by is not null then
    if p_approved_by <> auth.uid() then
      raise exception 'approved_by debe ser el usuario que aprueba';
    end if;
    if v_role not in ('owner', 'manager') then
      raise exception 'Tu rol no permite aprobar ventas';
    end if;
  end if;

  insert into public.sales (customer_id, payment_method, created_by, sold_by, approved_by, total)
  values (p_customer_id, v_payment_method_code, auth.uid(), coalesce(p_sold_by, auth.uid()), p_approved_by, 0)
  returning id into v_sale_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty_input := coalesce(nullif(v_item->>'qty', '')::numeric, 0);
    v_price_input := nullif(v_item->>'price_unit', '')::numeric;
    v_manual_discount_pct := greatest(coalesce(nullif(v_item->>'manual_discount_pct', '')::numeric, 0), 0);
    v_manual_discount_amount := greatest(coalesce(nullif(v_item->>'manual_discount_amount', '')::numeric, 0), 0);
    v_manual_discount_reason := nullif(trim(coalesce(v_item->>'manual_discount_reason', '')), '');

    if v_qty_input <= 0 then
      raise exception 'Cantidad invalida';
    end if;

    if v_price_input is not null and v_price_input < 0 then
      raise exception 'Precio invalido';
    end if;

    select coalesce(nullif(trim(unit), ''), 'unidad')
      into v_base_unit
      from public.products
      where id = v_product_id;

    if v_base_unit is null then
      raise exception 'Producto no encontrado';
    end if;

    v_base_unit := public.require_uom_code(v_base_unit);
    if coalesce(trim(v_item->>'unit_name'), '') = '' then
      v_unit_name := v_base_unit;
    else
      v_unit_name := public.require_uom_code(v_item->>'unit_name');
    end if;

    v_pricing := public.resolve_sale_item_pricing(
      p_product_id := v_product_id,
      p_unit_name := v_unit_name,
      p_qty_uom := v_qty_input,
      p_customer_id := p_customer_id,
      p_sale_at := now()
    );

    v_factor := coalesce((v_pricing->>'factor')::numeric, 1);
    v_qty_base := coalesce((v_pricing->>'qty_base')::numeric, v_qty_input * v_factor);
    v_auto_price_uom := coalesce((v_pricing->>'price_uom')::numeric, 0);
    v_final_price_uom := v_auto_price_uom;

    if (
      v_manual_discount_pct > 0
      or v_manual_discount_amount > 0
      or (v_price_input is not null and abs(v_price_input - v_auto_price_uom) > 0.0001)
    ) then
      if not v_can_manual_discount then
        raise exception 'Tu rol no permite descuento o ajuste manual de precio';
      end if;
      if v_manual_discount_reason is null then
        raise exception 'Motivo obligatorio para descuento o ajuste manual';
      end if;
    end if;

    if v_manual_discount_pct > 0 then
      v_final_price_uom := v_final_price_uom * (1 - (v_manual_discount_pct / 100));
    end if;

    if v_manual_discount_amount > 0 then
      v_final_price_uom := v_final_price_uom - v_manual_discount_amount;
    end if;

    if v_price_input is not null and abs(v_price_input - v_auto_price_uom) > 0.0001 then
      v_final_price_uom := v_price_input;
    end if;

    v_final_price_uom := round(v_final_price_uom::numeric, 4);
    if v_final_price_uom < 0 then
      raise exception 'Precio final inválido para %', v_product_id;
    end if;

    v_price_base := case when v_factor = 0 then 0 else round((v_final_price_uom / v_factor)::numeric, 4) end;

    insert into public.inventory_balances (product_id, stock_on_hand, avg_cost, min_stock, updated_at)
    values (
      v_product_id,
      coalesce((select p.stock_on_hand from public.products p where p.id = v_product_id), 0),
      coalesce((select p.avg_cost from public.products p where p.id = v_product_id), 0),
      coalesce((select p.min_stock from public.products p where p.id = v_product_id), 0),
      now()
    )
    on conflict (tenant_id, product_id, location_id) do nothing;

    select ib.stock_on_hand, ib.avg_cost, ib.min_stock, p.name
      into v_old_stock, v_old_avg, v_min_stock, v_product_name
      from public.inventory_balances ib
      join public.products p on p.id = ib.product_id
      where ib.product_id = v_product_id and ib.location_id = public.default_location_id(ib.tenant_id)
      for update;

    if v_old_stock < v_qty_base then
      raise exception 'Stock insuficiente para %', v_product_name;
    end if;

    v_fifo_remaining := v_qty_base;
    v_fifo_cost_total := 0;
    v_alloc := '[]'::jsonb;

    for v_layer in
      select
        scl.id,
        scl.qty_remaining,
        scl.cost_unit
      from public.stock_cost_layers scl
      where scl.product_id = v_product_id
        and scl.location_id = public.default_location_id(scl.tenant_id)
        and scl.qty_remaining > 0
      order by scl.layer_date asc, scl.fifo_order asc
      for update
    loop
      exit when v_fifo_remaining <= 0;

      v_fifo_take := least(v_fifo_remaining, v_layer.qty_remaining);
      if v_fifo_take <= 0 then
        continue;
      end if;

      update public.stock_cost_layers
      set qty_remaining = qty_remaining - v_fifo_take,
          updated_at = now()
      where id = v_layer.id;

      v_fifo_cost_total := v_fifo_cost_total + (v_fifo_take * v_layer.cost_unit);
      v_fifo_remaining := v_fifo_remaining - v_fifo_take;

      v_alloc := v_alloc || jsonb_build_array(
        jsonb_build_object(
          'layer_id', v_layer.id,
          'qty', v_fifo_take,
          'cost_unit', v_layer.cost_unit
        )
      );
    end loop;

    if v_fifo_remaining > 0 then
      insert into public.stock_cost_layers (
        product_id,
        source,
        layer_date,
        qty_in,
        qty_remaining,
        cost_unit,
        note,
        created_by,
        updated_at
      )
      values (
        v_product_id,
        'auto-balance',
        now(),
        v_fifo_remaining,
        0,
        coalesce(v_old_avg, 0),
        'Capa automatica para cuadrar venta sin capas FIFO previas',
        auth.uid(),
        now()
      )
      returning id into v_layer_fallback_id;

      v_fifo_cost_total := v_fifo_cost_total + (v_fifo_remaining * coalesce(v_old_avg, 0));
      v_alloc := v_alloc || jsonb_build_array(
        jsonb_build_object(
          'layer_id', v_layer_fallback_id,
          'qty', v_fifo_remaining,
          'cost_unit', coalesce(v_old_avg, 0)
        )
      );
      v_fifo_remaining := 0;
    end if;

    v_sale_cost_unit := case
      when v_qty_base > 0 then round((v_fifo_cost_total / v_qty_base)::numeric, 4)
      else coalesce(v_old_avg, 0)
    end;

    update public.inventory_balances
      set stock_on_hand = v_old_stock - v_qty_base,
          updated_at = now()
      where product_id = v_product_id and location_id = public.default_location_id(tenant_id);

    update public.products
      set stock_on_hand = v_old_stock - v_qty_base,
          avg_cost = v_old_avg,
          min_stock = coalesce(v_min_stock, min_stock),
          updated_at = now()
      where id = v_product_id;

    insert into public.sale_items (
      sale_id,
      product_id,
      unit_name,
      qty_uom,
      factor_to_base,
      price_unit_uom,
      qty,
      price_unit,
      auto_price_unit,
      pricing_source,
      pricing_detail,
      manual_discount_pct,
      manual_discount_amount,
      manual_discount_reason,
      total
    )
    values (
      v_sale_id,
      v_product_id,
      v_unit_name,
      v_qty_input,
      v_factor,
      v_final_price_uom,
      v_qty_base,
      v_price_base,
      v_auto_price_uom,
      coalesce(v_pricing->>'source', 'base'),
      v_pricing,
      v_manual_discount_pct,
      v_manual_discount_amount,
      v_manual_discount_reason,
      v_qty_input * v_final_price_uom
    )
    returning id into v_sale_item_id;

    for v_alloc_item in
      select * from jsonb_array_elements(v_alloc)
    loop
      insert into public.sale_cost_allocations (
        sale_id,
        sale_item_id,
        product_id,
        layer_id,
        qty,
        cost_unit,
        total_cost,
        created_by
      )
      values (
        v_sale_id,
        v_sale_item_id,
        v_product_id,
        (v_alloc_item->>'layer_id')::uuid,
        coalesce((v_alloc_item->>'qty')::numeric, 0),
        coalesce((v_alloc_item->>'cost_unit')::numeric, 0),
        coalesce((v_alloc_item->>'qty')::numeric, 0) * coalesce((v_alloc_item->>'cost_unit')::numeric, 0),
        auth.uid()
      );
    end loop;

    insert into public.stock_movements (product_id, movement_type, qty, cost_unit, ref_table, ref_id, created_by)
    values (v_product_id, 'sale', -v_qty_base, v_sale_cost_unit, 'sales', v_sale_id, auth.uid());

    v_total := v_total + (v_qty_input * v_final_price_uom);
  end loop;

  update public.sales
    set total = v_total
    where id = v_sale_id;

  return v_sale_id;
end;
$function$;

CREATE OR REPLACE FUNCTION "public"."pay_sales_order"("p_order_id" "uuid", "p_payment_method" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_order record;
  v_item record;
  v_sale_id uuid;
  v_total numeric := 0;
  v_qty_base numeric;
  v_price_base numeric;
  v_old_stock numeric;
  v_old_avg numeric;
  v_min_stock numeric;
  v_payment_method_code text;
  v_sale_item_id uuid;
  v_layer record;
  v_layer_id uuid;
  v_take numeric;
  v_remaining numeric;
  v_fifo_cost numeric;
  v_alloc jsonb;
  v_alloc_item jsonb;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  select *
    into v_order
    from public.sales_orders
    where id = p_order_id
      and status = 'open'
    for update;

  if v_order.id is null then
    raise exception 'Pedido no disponible para cobro';
  end if;

  v_payment_method_code := coalesce(
    public.resolve_payment_method_code(p_payment_method),
    public.resolve_payment_method_code(v_order.payment_method),
    'efectivo'
  );

  insert into public.sales (customer_id, payment_method, created_by, total)
  values (v_order.customer_id, v_payment_method_code, auth.uid(), 0)
  returning id into v_sale_id;

  for v_item in
    select
      oi.*,
      p.name as product_name
    from public.sales_order_items oi
    join public.products p on p.id = oi.product_id
    where oi.order_id = p_order_id
    order by oi.created_at, oi.id
  loop
    v_qty_base := v_item.qty_uom * v_item.factor_to_base;
    if v_qty_base <= 0 then
      raise exception 'Cantidad invalida en pedido';
    end if;

    v_price_base := case
      when v_item.factor_to_base = 0 then 0
      else round((v_item.price_unit_uom / v_item.factor_to_base)::numeric, 4)
    end;

    insert into public.inventory_balances (product_id, stock_on_hand, avg_cost, min_stock, updated_at)
    values (
      v_item.product_id,
      coalesce((select p.stock_on_hand from public.products p where p.id = v_item.product_id), 0),
      coalesce((select p.avg_cost from public.products p where p.id = v_item.product_id), 0),
      coalesce((select p.min_stock from public.products p where p.id = v_item.product_id), 0),
      now()
    )
    on conflict (tenant_id, product_id, location_id) do nothing;

    select ib.stock_on_hand, ib.avg_cost, ib.min_stock
      into v_old_stock, v_old_avg, v_min_stock
      from public.inventory_balances ib
      where ib.product_id = v_item.product_id and ib.location_id = public.default_location_id(ib.tenant_id)
      for update;

    if v_old_stock < v_qty_base then
      raise exception 'Stock insuficiente para %', v_item.product_name;
    end if;

    -- F5-T3: consume FIFO layers as create_sale does (O6); a remainder without layers gets an auto-balance layer.
    v_remaining := v_qty_base;
    v_fifo_cost := 0;
    v_alloc := '[]'::jsonb;
    for v_layer in
      select scl.id, scl.qty_remaining, scl.cost_unit
      from public.stock_cost_layers scl
      where scl.product_id = v_item.product_id
        and scl.location_id = public.default_location_id(scl.tenant_id)
        and scl.qty_remaining > 0
      order by scl.layer_date asc, scl.fifo_order asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_layer.qty_remaining);
      update public.stock_cost_layers set qty_remaining = qty_remaining - v_take, updated_at = now() where id = v_layer.id;
      v_fifo_cost := v_fifo_cost + v_take * v_layer.cost_unit;
      v_remaining := v_remaining - v_take;
      v_alloc := v_alloc || jsonb_build_array(jsonb_build_object('layer_id', v_layer.id, 'qty', v_take, 'cost_unit', v_layer.cost_unit));
    end loop;
    if v_remaining > 0 then
      insert into public.stock_cost_layers (product_id, source, layer_date, qty_in, qty_remaining, cost_unit, note, created_by, updated_at)
      values (v_item.product_id, 'auto-balance', now(), v_remaining, 0, coalesce(v_old_avg, 0),
              'Capa automatica para cuadrar venta sin capas FIFO previas', auth.uid(), now())
      returning id into v_layer_id;
      v_fifo_cost := v_fifo_cost + v_remaining * coalesce(v_old_avg, 0);
      v_alloc := v_alloc || jsonb_build_array(jsonb_build_object('layer_id', v_layer_id, 'qty', v_remaining, 'cost_unit', coalesce(v_old_avg, 0)));
    end if;

    update public.inventory_balances
      set stock_on_hand = v_old_stock - v_qty_base,
          updated_at = now()
      where product_id = v_item.product_id and location_id = public.default_location_id(tenant_id);

    update public.products
      set stock_on_hand = v_old_stock - v_qty_base,
          avg_cost = v_old_avg,
          min_stock = coalesce(v_min_stock, min_stock),
          updated_at = now()
      where id = v_item.product_id;

    insert into public.sale_items (
      sale_id,
      product_id,
      unit_name,
      qty_uom,
      factor_to_base,
      price_unit_uom,
      qty,
      price_unit,
      auto_price_unit,
      pricing_source,
      pricing_detail,
      manual_discount_pct,
      manual_discount_amount,
      manual_discount_reason,
      total
    )
    values (
      v_sale_id,
      v_item.product_id,
      v_item.unit_name,
      v_item.qty_uom,
      v_item.factor_to_base,
      v_item.price_unit_uom,
      v_qty_base,
      v_price_base,
      v_item.auto_price_unit,
      coalesce(v_item.pricing_source, 'pedido'),
      coalesce(v_item.pricing_detail, '{}'::jsonb),
      0,
      0,
      'Cobro de pedido',
      v_item.total
    )
    returning id into v_sale_item_id;

    for v_alloc_item in select * from jsonb_array_elements(v_alloc)
    loop
      insert into public.sale_cost_allocations (sale_id, sale_item_id, product_id, layer_id, qty, cost_unit, total_cost, created_by)
      values (v_sale_id, v_sale_item_id, v_item.product_id, (v_alloc_item->>'layer_id')::uuid, (v_alloc_item->>'qty')::numeric,
              (v_alloc_item->>'cost_unit')::numeric, (v_alloc_item->>'qty')::numeric * (v_alloc_item->>'cost_unit')::numeric, auth.uid());
    end loop;

    insert into public.stock_movements (product_id, movement_type, qty, cost_unit, ref_table, ref_id, created_by)
    values (v_item.product_id, 'sale', -v_qty_base, round(v_fifo_cost / v_qty_base, 4), 'sales', v_sale_id, auth.uid());

    v_total := v_total + v_item.total;
  end loop;

  update public.sales
    set total = round(v_total::numeric, 2)
    where id = v_sale_id;

  update public.sales_orders
    set status = 'paid',
        paid_sale_id = v_sale_id,
        paid_at = now(),
        payment_method = v_payment_method_code,
        updated_at = now()
    where id = p_order_id;

  return v_sale_id;
end;
$$;
