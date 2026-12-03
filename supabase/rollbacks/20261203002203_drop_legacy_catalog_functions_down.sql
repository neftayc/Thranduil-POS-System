-- Rollback de 20261203002203_drop_legacy_catalog_functions.sql (F3-T10): recrea las funciones y triggers retirados, con sus permisos.
-- Para aplicarlo, copiarlo a una migración nueva (no editar la migración publicada).
set search_path = public;

CREATE OR REPLACE FUNCTION public.normalize_category_code(p_value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select trim(both '_' from regexp_replace(
    regexp_replace(public.normalize_uom_code(coalesce(p_value, '')), '\s+', '_', 'g'),
    '[^[:alnum:]_]+',
    '',
    'g'
  ));
$function$
;

CREATE OR REPLACE FUNCTION public.ensure_product_category(p_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tenant uuid := public.tenant_for_insert();
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_code text;
  v_id uuid;
  v_sort_order integer;
begin
  if v_name is null then
    return null;
  end if;

  v_code := public.normalize_category_code(v_name);

  select c.id into v_id
    from public.product_categories c
    where c.tenant_id = v_tenant and c.code = v_code
    limit 1;

  if v_id is not null then
    return v_id;
  end if;

  select coalesce(max(c.sort_order), 0) + 10 into v_sort_order
    from public.product_categories c
    where c.tenant_id = v_tenant;

  insert into public.product_categories (tenant_id, code, name, active, sort_order, updated_at)
  values (v_tenant, v_code, v_name, true, v_sort_order, now())
  on conflict (tenant_id, code) do update
    set name = excluded.name,
        updated_at = now()
  returning id into v_id;

  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.products_unit_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.unit := public.require_uom_code(coalesce(new.unit, 'unidad'));
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.products_category_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_category_name text;
  v_category_id uuid;
begin
  if new.category_id is not null then
    select c.name
      into v_category_name
      from public.product_categories c
      where c.id = new.category_id
      limit 1;

    if v_category_name is null then
      raise exception 'Categoria inválida';
    end if;

    new.product_type := v_category_name;
    return new;
  end if;

  v_category_name := nullif(trim(new.product_type), '');
  if v_category_name is null then
    new.product_type := null;
    return new;
  end if;

  v_category_id := public.ensure_product_category(v_category_name);
  if v_category_id is not null then
    new.category_id := v_category_id;
    select c.name
      into v_category_name
      from public.product_categories c
      where c.id = v_category_id
      limit 1;
    if v_category_name is not null then
      new.product_type := v_category_name;
    end if;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.replace_product_unit_conversions(p_product_id uuid, p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$
;

CREATE OR REPLACE FUNCTION public.upsert_product_catalog(p_id uuid, p_sku text, p_name text, p_unit text, p_brand text, p_product_type text, p_barcode text, p_active boolean, p_sale_price numeric, p_min_stock numeric, p_stock_on_hand numeric DEFAULT NULL::numeric, p_avg_cost numeric DEFAULT NULL::numeric, p_currency text DEFAULT 'PEN'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
      where tenant_id = public.tenant_for_insert() and sku = nullif(trim(p_sku), '')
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
$function$
;

revoke all on function ensure_product_category(text) from public;
revoke all on function normalize_category_code(text) from public;
revoke all on function products_category_guard() from public;
revoke all on function products_unit_guard() from public;
revoke all on function replace_product_unit_conversions(uuid,jsonb) from public;
revoke all on function upsert_product_catalog(uuid,text,text,text,text,text,text,boolean,numeric,numeric,numeric,numeric,text) from public;
grant execute on function ensure_product_category(text) to authenticated;
grant execute on function ensure_product_category(text) to service_role;
grant execute on function ensure_product_category(text) to app_backend;
grant execute on function normalize_category_code(text) to authenticated;
grant execute on function normalize_category_code(text) to service_role;
grant execute on function normalize_category_code(text) to app_backend;
grant execute on function products_category_guard() to authenticated;
grant execute on function products_category_guard() to service_role;
grant execute on function products_category_guard() to app_backend;
grant execute on function products_unit_guard() to authenticated;
grant execute on function products_unit_guard() to service_role;
grant execute on function products_unit_guard() to app_backend;
grant execute on function replace_product_unit_conversions(uuid,jsonb) to authenticated;
grant execute on function replace_product_unit_conversions(uuid,jsonb) to service_role;
grant execute on function replace_product_unit_conversions(uuid,jsonb) to app_backend;
grant execute on function upsert_product_catalog(uuid,text,text,text,text,text,text,boolean,numeric,numeric,numeric,numeric,text) to authenticated;
grant execute on function upsert_product_catalog(uuid,text,text,text,text,text,text,boolean,numeric,numeric,numeric,numeric,text) to service_role;
grant execute on function upsert_product_catalog(uuid,text,text,text,text,text,text,boolean,numeric,numeric,numeric,numeric,text) to app_backend;
CREATE TRIGGER trg_products_category_guard BEFORE INSERT OR UPDATE OF category_id, product_type ON public.products FOR EACH ROW EXECUTE FUNCTION products_category_guard();
CREATE TRIGGER trg_products_unit_guard BEFORE INSERT OR UPDATE OF unit ON public.products FOR EACH ROW EXECUTE FUNCTION products_unit_guard();
