-- F0-T9 (S12): las funciones de escritura validan el rol, no solo auth.uid().
--
-- Defensa en profundidad: hoy cualquier usuario autenticado (y, antes de F0-T4, cualquiera que se
-- registrara) puede llamar estas RPC directamente por PostgREST con la anon key.
--
--   create_purchase, upsert_product_catalog, replace_product_unit_conversions
--     → solo owner o manager (purchases.register / products.edit, arquitectura §10.1).
--   create_sales_order
--     → cualquier vendedor guarda el pedido al precio que resuelve el servidor; un price_unit distinto
--       exige owner o manager y un motivo (manual_discount_reason), igual que create_sale.
--       Dentro de la tolerancia se guarda el precio resuelto.
--
-- Errores: 42501 (insufficient_privilege, PostgREST → 403) y 22023 (motivo faltante).
-- Los cuerpos se copian del baseline (20261116120000) y solo se añaden los bloques marcados F0-T9.
-- Rollback: supabase/rollbacks/20261202025505_permisos_en_funciones_down.sql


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
    on conflict (product_id) do nothing;

    select stock_on_hand, avg_cost, min_stock
      into v_old_stock, v_old_avg, v_min_stock
      from public.inventory_balances
      where product_id = v_product_id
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
      where product_id = v_product_id;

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

CREATE OR REPLACE FUNCTION "public"."upsert_product_catalog"("p_id" "uuid", "p_sku" "text", "p_name" "text", "p_unit" "text", "p_brand" "text", "p_product_type" "text", "p_barcode" "text", "p_active" boolean, "p_sale_price" numeric, "p_min_stock" numeric, "p_stock_on_hand" numeric DEFAULT NULL::numeric, "p_avg_cost" numeric DEFAULT NULL::numeric, "p_currency" "text" DEFAULT 'PEN'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_product_id uuid;
  v_price_id uuid;
  v_current_price numeric;
  v_currency char(3);
  v_base_unit text;
  v_category_id uuid;
  v_category_name text;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  -- F0-T9 (S12): products.edit (incluye fijar stock y costo). coalesce: user_role() es NULL sin perfil, y NULL in (...) no fallaría.
  if coalesce(public.user_role(), '') not in ('owner', 'manager') then
    raise exception 'Tu rol no permite esta operación' using errcode = '42501';
  end if;

  if coalesce(trim(p_name), '') = '' then
    raise exception 'Nombre de producto obligatorio';
  end if;

  v_currency := upper(coalesce(nullif(trim(p_currency), ''), 'PEN'))::char(3);
  v_base_unit := public.require_uom_code(coalesce(nullif(trim(p_unit), ''), 'unidad'));
  v_category_name := nullif(trim(p_product_type), '');
  if v_category_name is not null then
    v_category_id := public.ensure_product_category(v_category_name);
    if v_category_id is not null then
      select c.name
        into v_category_name
        from public.product_categories c
        where c.id = v_category_id
        limit 1;
    end if;
  end if;

  if p_id is null and nullif(trim(p_sku), '') is not null then
    select id
      into v_product_id
      from public.products
      where sku = nullif(trim(p_sku), '')
      limit 1;
  end if;

  if p_id is null and v_product_id is null then
    insert into public.products (
      sku,
      name,
      unit,
      brand,
      category_id,
      product_type,
      barcode,
      active,
      sale_price,
      min_stock,
      updated_at
    ) values (
      nullif(trim(p_sku), ''),
      p_name,
      v_base_unit,
      nullif(trim(p_brand), ''),
      v_category_id,
      coalesce(v_category_name, nullif(trim(p_product_type), '')),
      nullif(trim(p_barcode), ''),
      coalesce(p_active, true),
      coalesce(p_sale_price, 0),
      coalesce(p_min_stock, 0),
      now()
    )
    returning id into v_product_id;
  else
    update public.products
      set sku = nullif(trim(p_sku), ''),
          name = p_name,
          unit = v_base_unit,
          brand = nullif(trim(p_brand), ''),
          category_id = coalesce(v_category_id, category_id),
          product_type = coalesce(v_category_name, product_type),
          barcode = nullif(trim(p_barcode), ''),
          active = coalesce(p_active, true),
          sale_price = coalesce(p_sale_price, 0),
          min_stock = coalesce(p_min_stock, 0),
          updated_at = now()
      where id = coalesce(p_id, v_product_id)
      returning id into v_product_id;

    if v_product_id is null then
      raise exception 'Producto no encontrado';
    end if;
  end if;

  insert into public.inventory_balances (product_id, stock_on_hand, avg_cost, min_stock, updated_at)
  values (
    v_product_id,
    coalesce(p_stock_on_hand, 0),
    coalesce(p_avg_cost, 0),
    coalesce(p_min_stock, 0),
    now()
  )
  on conflict (product_id) do nothing;

  update public.inventory_balances
    set stock_on_hand = coalesce(p_stock_on_hand, stock_on_hand),
        avg_cost = coalesce(p_avg_cost, avg_cost),
        min_stock = coalesce(p_min_stock, min_stock),
        updated_at = now()
    where product_id = v_product_id;

  select pp.id, pp.sale_price
    into v_price_id, v_current_price
    from public.product_prices pp
    where pp.product_id = v_product_id
      and pp.price_list = 'retail'
      and pp.currency = v_currency
      and pp.is_current = true
    order by pp.valid_from desc, pp.created_at desc
    limit 1;

  if v_price_id is null then
    insert into public.product_prices (
      product_id,
      price_list,
      regular_price,
      sale_price,
      currency,
      valid_from,
      is_current,
      created_by
    ) values (
      v_product_id,
      'retail',
      coalesce(p_sale_price, 0),
      coalesce(p_sale_price, 0),
      v_currency,
      now(),
      true,
      auth.uid()
    );
  elsif coalesce(v_current_price, 0) <> coalesce(p_sale_price, 0) then
    update public.product_prices
      set is_current = false,
          valid_to = now()
      where id = v_price_id;

    insert into public.product_prices (
      product_id,
      price_list,
      regular_price,
      sale_price,
      currency,
      valid_from,
      is_current,
      created_by
    ) values (
      v_product_id,
      'retail',
      coalesce(p_sale_price, 0),
      coalesce(p_sale_price, 0),
      v_currency,
      now(),
      true,
      auth.uid()
    );
  end if;

  update public.products
    set sale_price = coalesce(p_sale_price, 0),
        stock_on_hand = coalesce(p_stock_on_hand, stock_on_hand),
        avg_cost = coalesce(p_avg_cost, avg_cost),
        min_stock = coalesce(p_min_stock, 0),
        updated_at = now()
    where id = v_product_id;

  return v_product_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."replace_product_unit_conversions"("p_product_id" "uuid", "p_items" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_base_unit text;
  v_item jsonb;
  v_unit_name text;
  v_factor numeric;
  v_inserted integer := 0;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  -- F0-T9 (S12): products.edit. coalesce: user_role() es NULL sin perfil, y NULL in (...) no fallaría.
  if coalesce(public.user_role(), '') not in ('owner', 'manager') then
    raise exception 'Tu rol no permite esta operación' using errcode = '42501';
  end if;

  select coalesce(nullif(trim(unit), ''), 'unidad')
    into v_base_unit
    from public.products
    where id = p_product_id;

  if v_base_unit is null then
    raise exception 'Producto no encontrado';
  end if;

  v_base_unit := public.require_uom_code(v_base_unit);

  delete from public.product_unit_conversions
  where product_id = p_product_id;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    return 0;
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    if coalesce(trim(v_item->>'unit_name'), '') = '' then
      continue;
    end if;
    v_unit_name := public.require_uom_code(v_item->>'unit_name');

    if v_unit_name = v_base_unit then
      continue;
    end if;

    v_factor := nullif(v_item->>'factor_to_base', '')::numeric;
    if v_factor is null or v_factor <= 0 then
      raise exception 'Factor inválido para unidad "%"', v_unit_name;
    end if;

    insert into public.product_unit_conversions (
      product_id,
      unit_name,
      factor_to_base,
      is_active,
      created_at,
      updated_at
    ) values (
      p_product_id,
      v_unit_name,
      v_factor,
      coalesce((v_item->>'is_active')::boolean, true),
      now(),
      now()
    );

    v_inserted := v_inserted + 1;
  end loop;

  return v_inserted;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."create_sales_order"("p_customer_id" "uuid", "p_payment_method" "text", "p_items" "jsonb", "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_order_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_qty_input numeric;
  v_price_input numeric;
  v_unit_name text;
  v_base_unit text;
  v_factor numeric;
  v_line_total numeric;
  v_total numeric := 0;
  v_payment_method_code text;
  v_pricing jsonb;
  v_auto_price_uom numeric;
  v_manual_reason text;
begin
  if auth.uid() is null then
    raise exception 'No autenticado';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Items invalidos';
  end if;

  v_payment_method_code := coalesce(public.resolve_payment_method_code(p_payment_method), 'efectivo');

  insert into public.sales_orders (
    order_code,
    status,
    customer_id,
    payment_method,
    notes,
    total,
    created_by
  )
  values (
    public.generate_sales_order_code(),
    'open',
    p_customer_id,
    v_payment_method_code,
    nullif(trim(coalesce(p_notes, '')), ''),
    0,
    auth.uid()
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty_input := coalesce(nullif(v_item->>'qty', '')::numeric, 0);
    v_price_input := nullif(v_item->>'price_unit', '')::numeric;

    if v_qty_input <= 0 then
      raise exception 'Cantidad invalida';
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

    v_pricing := public.resolve_sale_item_pricing(
      p_product_id := v_product_id,
      p_unit_name := v_unit_name,
      p_qty_uom := v_qty_input,
      p_customer_id := p_customer_id,
      p_sale_at := now()
    );

    v_auto_price_uom := coalesce((v_pricing->>'price_uom')::numeric, 0);
    -- F0-T9 (S12): el precio pactado lo resuelve el servidor; un precio distinto es un ajuste manual
    -- (sales.manual_discount): owner o manager y motivo, como en create_sale.
    if v_price_input is null or abs(v_price_input - v_auto_price_uom) <= 0.0001 then
      v_price_input := v_auto_price_uom;
    else
      if coalesce(public.user_role(), '') not in ('owner', 'manager') then
        raise exception 'Tu rol no permite ajuste manual de precio' using errcode = '42501';
      end if;
      v_manual_reason := nullif(trim(coalesce(v_item->>'manual_discount_reason', '')), '');
      if v_manual_reason is null then
        raise exception 'Motivo obligatorio para ajuste manual de precio' using errcode = '22023';
      end if;
      v_pricing := coalesce(v_pricing, '{}'::jsonb) || jsonb_build_object('manual_price_reason', v_manual_reason, 'manual_price_by', auth.uid());
    end if;

    if v_price_input < 0 then
      raise exception 'Precio invalido';
    end if;

    v_line_total := round((v_qty_input * v_price_input)::numeric, 2);
    v_total := v_total + v_line_total;

    insert into public.sales_order_items (
      order_id,
      product_id,
      unit_name,
      qty_uom,
      factor_to_base,
      auto_price_unit,
      price_unit_uom,
      pricing_source,
      pricing_detail,
      total
    )
    values (
      v_order_id,
      v_product_id,
      v_unit_name,
      v_qty_input,
      v_factor,
      v_auto_price_uom,
      v_price_input,
      coalesce(v_pricing->>'source', 'base'),
      v_pricing,
      v_line_total
    );
  end loop;

  update public.sales_orders
    set total = round(v_total::numeric, 2),
        updated_at = now()
    where id = v_order_id;

  return v_order_id;
end;
$$;
