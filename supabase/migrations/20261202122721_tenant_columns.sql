-- F2-T4: tenant_id en todas las tablas de negocio, claves únicas por negocio y FK compuestas.
--
-- - Toda tabla de `public` lleva tenant_id salvo las de plataforma, `profiles` (personas, globales),
--   `outbox_deliveries` (hereda el negocio de su evento) e `image_cache` (respuestas de IA sobre una imagen, sin datos
--   del catálogo; D49). Las filas actuales pasan al negocio #1.
-- - DEFAULT tenant_for_insert(): las RPC antiguas y las rutas service-role siguen insertando sin cambios.
-- - Catálogos por código (unidades, medios de pago, grupos de cliente), combos y match_cache pasan a clave por negocio.
-- - Toda FK entre tablas de negocio pasa a ser compuesta (tenant_id, x): la BD rechaza referencias entre negocios
--   aunque las intente una función SECURITY DEFINER. SET NULL solo anula la columna propia, nunca tenant_id.
-- - La búsqueda (SECURITY DEFINER) se limita al negocio autorizado de la sesión; service-role usa el de respaldo.
--
-- Rollback: supabase/rollbacks/20261202122721_tenant_columns_down.sql

do $$
declare
  t text;
  r record;
begin
  -- 1. Columna, datos actuales al negocio #1, DEFAULT, FK a tenants e índice.
  for t in
    select c.relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in (
        'tenants', 'memberships', 'membership_permissions', 'session_tenants', 'tenant_settings', 'tenant_modules',
        'locations', 'platform_admins', 'platform_config', 'profiles', 'outbox_deliveries', 'image_cache'
      )
    order by 1
  loop
    execute format('alter table public.%I add column if not exists tenant_id uuid', t);
    execute format('update public.%I set tenant_id = %L where tenant_id is null', t, '00000000-0000-0000-0000-000000000001');
    execute format(
      'alter table public.%1$I alter column tenant_id set not null, alter column tenant_id set default public.tenant_for_insert(),
         add constraint %2$I foreign key (tenant_id) references public.tenants (id)',
      t, t || '_tenant_fk');
    execute format('create index if not exists %I on public.%I (tenant_id)', t || '_tenant_idx', t);
  end loop;

  -- 2. Guardar y borrar las FK entre tablas de negocio (las que no incluyen ya tenant_id).
  create temp table _fks as
    select c.conname, c.conrelid::regclass as tbl, c.confrelid::regclass as ref, c.confdeltype as del,
           c.confupdtype as upd,
           (select array_agg(a.attname::text order by k.i) from unnest(c.conkey) with ordinality k(n, i)
              join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.n) as cols,
           (select array_agg(a.attname::text order by k.i) from unnest(c.confkey) with ordinality k(n, i)
              join pg_attribute a on a.attrelid = c.confrelid and a.attnum = k.n) as refcols
    from pg_constraint c
    where c.contype = 'f' and c.connamespace = 'public'::regnamespace
      and exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attname = 'tenant_id')
      and exists (select 1 from pg_attribute a where a.attrelid = c.confrelid and a.attname = 'tenant_id')
      and not exists (select 1 from pg_attribute a
                      where a.attrelid = c.conrelid and a.attnum = any (c.conkey) and a.attname = 'tenant_id');

  for r in select * from _fks loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;

  -- 3. Claves por negocio.
  alter table public.uom_catalog drop constraint uom_catalog_pkey, add primary key (tenant_id, code);
  alter table public.payment_method_catalog drop constraint payment_method_catalog_pkey, add primary key (tenant_id, code);
  alter table public.customer_groups drop constraint customer_groups_pkey, add primary key (tenant_id, code);
  alter table public.combo_workspaces drop constraint combo_workspaces_pkey, add primary key (tenant_id, user_id);
  alter table public.match_cache drop constraint match_cache_pkey, add primary key (tenant_id, hash);
  alter table public.products drop constraint products_sku_key, add constraint products_sku_key unique (tenant_id, sku);
  alter table public.product_categories drop constraint product_categories_code_key,
    add constraint product_categories_code_key unique (tenant_id, code);
  alter table public.sales_orders drop constraint sales_orders_order_code_key,
    add constraint sales_orders_order_code_key unique (tenant_id, order_code);
  alter table public.inventory_count_sessions drop constraint inventory_count_sessions_code_key,
    add constraint inventory_count_sessions_code_key unique (tenant_id, code);

  -- 4. Cada tabla referida necesita UNIQUE (tenant_id, columnas referidas); los catálogos ya la tienen como PK.
  for r in select distinct ref, refcols from _fks loop
    if not exists (
      select 1 from pg_constraint k
      where k.conrelid = r.ref and k.contype in ('p', 'u')
        and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
               where a.attrelid = k.conrelid and a.attnum = any (k.conkey))
          = (select array_agg(x order by x) from unnest('{tenant_id}'::text[] || r.refcols) x)
    ) then
      execute format('alter table %s add constraint %I unique (tenant_id, %s)', r.ref,
        r.ref::text || '_tenant_' || array_to_string(r.refcols, '_') || '_key', array_to_string(r.refcols, ', '));
    end if;
  end loop;

  -- 5. FK compuestas con las mismas acciones. SET NULL anula solo la columna propia.
  for r in select * from _fks loop
    execute format(
      'alter table %s add constraint %I foreign key (tenant_id, %s) references %s (tenant_id, %s) on delete %s on update %s',
      r.tbl, r.conname, array_to_string(r.cols, ', '), r.ref, array_to_string(r.refcols, ', '),
      case r.del when 'n' then 'set null (' || array_to_string(r.cols, ', ') || ')' when 'c' then 'cascade'
                 when 'r' then 'restrict' else 'no action' end,
      case r.upd when 'c' then 'cascade' else 'no action' end);
  end loop;

  drop table _fks;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- Funciones que dependían de claves globales o leen el catálogo saltándose RLS.
-- ---------------------------------------------------------------------------------------------------------------

-- Negocio que puede leer una función SECURITY DEFINER: el de la sesión si es válido; para service-role, el de respaldo.
create function public.definer_tenant() returns uuid
  language sql stable security definer set search_path = '' as $$
  select case
    when public.can_access_tenant() then public.current_tenant()
    when auth.role() = 'service_role' then public.tenant_for_insert()
  end
$$;
revoke all on function public.definer_tenant() from public, anon, authenticated, service_role, app_backend;

create or replace function public.ensure_product_category(p_name text) returns uuid
  language plpgsql security definer set search_path to 'public' as $$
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
$$;

-- El índice toma el negocio del producto, no el de quien dispara el trigger.
create or replace function public.refresh_product_search_index(p_product_id uuid) returns void
  language plpgsql security definer set search_path to 'extensions', 'public', 'pg_temp' as $_$
declare
  v_doc text;
  v_tenant uuid;
begin
  select p.tenant_id,
         concat_ws('. ',
           nullif(trim(p.name), ''),
           case when nullif(trim(p.brand), '') is not null then 'Marca: ' || regexp_replace(trim(p.brand), ',+$', '') end,
           case when coalesce(c.name, nullif(trim(p.product_type), '')) is not null then 'Categoría: ' || coalesce(c.name, trim(p.product_type)) end,
           case when s.phrases is not null then 'También: ' || s.phrases end)
    into v_tenant, v_doc
    from public.products p
    left join public.product_categories c on c.tenant_id = p.tenant_id and c.id = p.category_id
    left join lateral (
      select string_agg(ps.phrase, '; ' order by ps.created_at) as phrases
      from public.product_search_synonyms ps
      where ps.product_id = p.id and ps.active
    ) s on true
   where p.id = p_product_id and p.active = true;

  if v_doc is null then
    delete from public.product_search_index where product_id = p_product_id;
    return;
  end if;

  insert into public.product_search_index (tenant_id, product_id, document, search_text, content_hash, updated_at)
  values (v_tenant, p_product_id, v_doc, public.search_normalize(v_doc), md5(v_doc), now())
  on conflict (product_id) do update
    set document = excluded.document,
        search_text = excluded.search_text,
        content_hash = excluded.content_hash,
        updated_at = now()
    where product_search_index.content_hash is distinct from excluded.content_hash;
end;
$_$;

create or replace function public.search_products_hybrid(
  p_query text, p_query_embedding public.vector default null, p_match_count integer default 40
) returns table(product_id uuid, name text, sku text, brand text, category text, synonyms text[], lexical_rank integer,
                vector_rank integer, vector_similarity double precision, rrf_score double precision)
  language sql stable security definer set search_path to 'extensions', 'public', 'pg_temp' as $$
  with q as (
    select public.search_normalize(left(coalesce(p_query, ''), 500)) as text,
           least(greatest(coalesce(p_match_count, 40), 1), 100) as n,
           public.definer_tenant() as tenant_id
  ),
  terms as (
    select distinct t
      from q, regexp_split_to_table(q.text, ' ') as t
     where char_length(t) >= 2
       and t not in ('de', 'del', 'el', 'la', 'los', 'las', 'un', 'una', 'con', 'para', 'y', 'en', 'por', 'vender', 'venta')
  ),
  lexical as (
    select scored.product_id,
           row_number() over (order by scored.score desc, scored.product_id)::integer as rank
      from (
        select i.product_id,
               (select count(*) from terms
                 where i.search_text like '%' || terms.t || '%'
                    or (char_length(terms.t) >= 4 and terms.t <% i.search_text))::double precision
                 / greatest((select count(*) from terms), 1)
               + 0.5 * word_similarity(q.text, i.search_text) as score
          from public.product_search_index i, q
         where i.tenant_id = q.tenant_id
      ) scored
     where scored.score > 0.15
     order by scored.score desc
     limit (select n from q)
  ),
  semantic as (
    select i.product_id,
           row_number() over (order by i.embedding <=> p_query_embedding)::integer as rank,
           1 - (i.embedding <=> p_query_embedding) as similarity
      from public.product_search_index i, q
     where p_query_embedding is not null and i.embedding is not null and i.tenant_id = q.tenant_id
     order by i.embedding <=> p_query_embedding
     limit (select n from q)
  ),
  fused as (
    select coalesce(l.product_id, s.product_id) as product_id,
           l.rank as lexical_rank,
           s.rank as vector_rank,
           s.similarity as vector_similarity,
           coalesce(1.0 / (60 + l.rank), 0) + coalesce(1.0 / (60 + s.rank), 0) as rrf_score
      from lexical l
      full outer join semantic s on s.product_id = l.product_id
  )
  select f.product_id, p.name, p.sku, p.brand, coalesce(c.name, p.product_type) as category,
         coalesce((select array_agg(ps.phrase order by ps.created_at)
                     from public.product_search_synonyms ps
                    where ps.product_id = p.id and ps.active), array[]::text[]) as synonyms,
         f.lexical_rank, f.vector_rank, f.vector_similarity, f.rrf_score
    from fused f
    join public.products p on p.id = f.product_id and p.active = true
    left join public.product_categories c on c.tenant_id = p.tenant_id and c.id = p.category_id
   order by f.rrf_score desc
   limit (select n from q)
$$;


-- Búsquedas por SKU o código: ahora son únicos por negocio, así que se limitan al negocio de la sesión.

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
$function$;

CREATE OR REPLACE FUNCTION public.customer_group_for_sale(p_customer_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_group text;
begin
  if p_customer_id is null then
    return 'minorista';
  end if;

  select c.customer_group
    into v_group
    from public.customers c
    where c.id = p_customer_id
    limit 1;

  if v_group is null then
    return 'minorista';
  end if;

  if not exists (
    select 1
    from public.customer_groups g
    where g.tenant_id = public.tenant_for_insert() and g.code = v_group
      and g.active = true
  ) then
    return 'minorista';
  end if;

  return v_group;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_payment_method_code(p_value text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_input text;
  v_code text;
begin
  v_input := public.normalize_uom_code(p_value);
  if v_input = '' then
    return null;
  end if;

  select p.code
    into v_code
    from public.payment_method_catalog p
    where p.tenant_id = public.tenant_for_insert() and p.active = true
      and (
        p.code = v_input
        or public.normalize_uom_code(p.label) = v_input
      )
    order by p.sort_order, p.label
    limit 1;

  return v_code;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_uom_code(p_value text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_input text;
  v_code text;
begin
  v_input := public.normalize_uom_code(p_value);
  if v_input = '' then
    return null;
  end if;

  select u.code
    into v_code
    from public.uom_catalog u
    where u.tenant_id = public.tenant_for_insert() and u.active = true
      and (
        u.code = v_input
        or public.normalize_uom_code(u.label) = v_input
        or public.normalize_uom_code(u.label || 's') = v_input
        or public.normalize_uom_code(u.code || 's') = v_input
      )
    limit 1;

  return v_code;
end;
$function$;

-- El índice redundante con la clave única (tenant_id, order_code).
drop index if exists public.idx_sales_orders_order_code;
