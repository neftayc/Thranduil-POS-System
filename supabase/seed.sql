-- F1-T6 (D43): synthetic seed data for local, CI and staging. Nothing here is real.
-- Runs after the migrations on an empty database (`supabase db reset`, `pnpm db:reset --empty`).
--
-- Two businesses (F2-T1): A, the papelería (business #1, D47), and B, a hardware store. They share SKUs and catalog
-- codes on purpose, so the isolation tests prove that keys are per business.
--
-- Test accounts (fake; password for all: seed-clave-local-123)
--   dueno@seed.test      A owner     (Dueña Seed)
--   encargado@seed.test  A manager   (Encargado Seed)
--   cajero@seed.test     A cashier   (Cajero Seed)
--   dueno-b@seed.test    B owner     (Dueño Ferretería)
--   cajero-b@seed.test   B cashier   (Cajera Ferretería)
--   multi@seed.test      A manager + B cashier: picks a business after signing in
--
-- Products are inserted directly (pg_temp.product, F3-T10: the catalog is written by the app since F3-T8). The rest
-- of the business data is created through the same RPCs the app uses (create_purchase, create_sale, create_sales_order), so stock, FIFO layers and prices stay consistent. The RPCs need
-- auth.uid() and the session's business, so each call impersonates a user with pg_temp.act_as (JWT claims with
-- tenant_id and a seed Auth session, role authenticated).
-- Fixed UUIDs: users 0000000x, suppliers 5000000x, customers c000000x, school data 5c00000x.

-- ---------------------------------------------------------------------------------------------------
-- 1. Users (Auth). GoTrue breaks on NULL token columns, so they are '' here.
-- ---------------------------------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
) values
  ('00000000-0000-0000-0000-000000000000', '00000001-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'dueno@seed.test', extensions.crypt('seed-clave-local-123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueña Seed"}', now(), now(), '', '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000002-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'encargado@seed.test', extensions.crypt('seed-clave-local-123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Encargado Seed"}', now(), now(), '', '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000003-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   'cajero@seed.test', extensions.crypt('seed-clave-local-123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Cajero Seed"}', now(), now(), '', '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000004-0000-4000-8000-000000000004', 'authenticated', 'authenticated',
   'dueno-b@seed.test', extensions.crypt('seed-clave-local-123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Dueño Ferretería"}', now(), now(), '', '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000005-0000-4000-8000-000000000005', 'authenticated', 'authenticated',
   'cajero-b@seed.test', extensions.crypt('seed-clave-local-123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Cajera Ferretería"}', now(), now(), '', '', '', '', '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '00000006-0000-4000-8000-000000000006', 'authenticated', 'authenticated',
   'multi@seed.test', extensions.crypt('seed-clave-local-123', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{"full_name":"Multi Seed"}', now(), now(), '', '', '', '', '', '', '', '');

insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id::text, u.id,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email like '%@seed.test';

-- Business B (business #1 = A comes from the migrations).
insert into public.tenants (id, slug, name, business_type)
values ('00000000-0000-0000-0000-000000000002', 'ferreteria-seed', 'Ferretería Seed', 'ferreteria');
insert into public.tenant_settings (tenant_id) values ('00000000-0000-0000-0000-000000000002');
insert into public.locations (tenant_id, name, is_default) values ('00000000-0000-0000-0000-000000000002', 'Tienda', true);

-- handle_new_user created the profiles; the role lives in the membership (F2).
insert into public.memberships (tenant_id, user_id, role) values
  ('00000000-0000-0000-0000-000000000001', '00000001-0000-4000-8000-000000000001', 'owner'),
  ('00000000-0000-0000-0000-000000000001', '00000002-0000-4000-8000-000000000002', 'manager'),
  ('00000000-0000-0000-0000-000000000001', '00000003-0000-4000-8000-000000000003', 'cashier'),
  ('00000000-0000-0000-0000-000000000001', '00000006-0000-4000-8000-000000000006', 'manager'),
  ('00000000-0000-0000-0000-000000000002', '00000004-0000-4000-8000-000000000004', 'owner'),
  ('00000000-0000-0000-0000-000000000002', '00000005-0000-4000-8000-000000000005', 'cashier'),
  ('00000000-0000-0000-0000-000000000002', '00000006-0000-4000-8000-000000000006', 'cashier');

-- One Auth session per single-business user (id = user id) to impersonate them below.
insert into auth.sessions (id, user_id)
select u.id, u.id from auth.users u where u.email like '%@seed.test' and u.email <> 'multi@seed.test';

-- ---------------------------------------------------------------------------------------------------
-- 2. Reference catalogs
-- ---------------------------------------------------------------------------------------------------
-- rollo is inactive on purpose: the catalog characterization tests expect it to be rejected (F3-T3, case C5).
insert into public.uom_catalog (code, label, active) values
  ('unidad', 'Unidad', true), ('docena', 'Docena', true), ('caja', 'Caja', true), ('paquete', 'Paquete', true),
  ('metro', 'Metro', true), ('rollo', 'Rollo', false);

insert into public.payment_method_catalog (code, label, sort_order) values
  ('efectivo', 'Efectivo', 1), ('yape', 'Yape', 2), ('tarjeta', 'Tarjeta', 3);

insert into public.customer_groups (code, label, sort_order) values
  ('minorista', 'Minorista', 1), ('mayorista', 'Mayorista', 2);

insert into public.suppliers (id, name, phone, notes) values
  ('50000001-0000-4000-8000-000000000001', 'Distribuidora Seed Norte', '999000001', 'Proveedor sintético A'),
  ('50000002-0000-4000-8000-000000000002', 'Importaciones Seed Sur',    '999000002', 'Proveedor sintético B');

insert into public.customers (id, name, phone, customer_group) values
  ('c0000001-0000-4000-8000-000000000001', 'Cliente Minorista Seed',  '999111001', 'minorista'),
  ('c0000002-0000-4000-8000-000000000002', 'Librería Mayorista Seed', '999111002', 'mayorista');

-- ---------------------------------------------------------------------------------------------------
-- 3. Helpers (session-local, dropped with the connection)
-- ---------------------------------------------------------------------------------------------------
-- Acts as a user of one business through PostgREST: claims with tenant_id and the user's seed session.
create function pg_temp.act_as(p_user uuid, p_tenant uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', p_user, 'role', 'authenticated', 'tenant_id', p_tenant, 'session_id', p_user)::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Builds a jsonb items array from 'SKU:qty[:unit[:cost]]' strings of the current business; cost only for purchases.
create function pg_temp.items(p_specs text[], p_purchase boolean default false) returns jsonb
language sql as $$
  select jsonb_agg(
    case when p_purchase then
      jsonb_build_object('product_id', pr.id, 'qty', split_part(s, ':', 2)::numeric,
                         'unit_name', coalesce(nullif(split_part(s, ':', 3), ''), 'unidad'),
                         'cost_unit', split_part(s, ':', 4)::numeric)
    else
      jsonb_build_object('product_id', pr.id, 'qty', split_part(s, ':', 2)::numeric,
                         'unit_name', coalesce(nullif(split_part(s, ':', 3), ''), 'unidad'))
    end)
  from unnest(p_specs) s
  join public.products pr on pr.sku = split_part(s, ':', 1) and pr.tenant_id = public.tenant_for_insert()
$$;

-- A product as saveProduct leaves it: category (by code, after the last one), balance and current retail price.
create function pg_temp.product(p_tenant uuid, p_sku text, p_name text, p_brand text, p_category text,
                                p_price numeric, p_min_stock numeric) returns void
language plpgsql as $$
declare
  v_code text := lower(replace(p_category, ' ', '_'));
  v_category uuid;
  v_id uuid;
begin
  insert into public.product_categories (tenant_id, code, name, sort_order)
  select p_tenant, v_code, p_category, coalesce(max(sort_order), 0) + 10
  from public.product_categories where tenant_id = p_tenant
  on conflict (tenant_id, code) do nothing;
  select id into v_category from public.product_categories where tenant_id = p_tenant and code = v_code;

  insert into public.products (tenant_id, sku, name, unit, brand, category_id, product_type, sale_price, min_stock)
  values (p_tenant, p_sku, p_name, 'unidad', p_brand, v_category, p_category, p_price, p_min_stock)
  returning id into v_id;
  insert into public.inventory_balances (tenant_id, product_id, min_stock) values (p_tenant, v_id, p_min_stock);
  insert into public.product_prices (tenant_id, product_id, regular_price, sale_price) values (p_tenant, v_id, p_price, p_price);
end
$$;

-- ---------------------------------------------------------------------------------------------------
-- 4. Products of business A. Stock arrives through the purchases below.
-- ---------------------------------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('SEED-001', 'Cuaderno A4 cuadriculado 100 hojas',  'Standford',  'Cuadernos',          5.00, 10),
      ('SEED-002', 'Cuaderno A4 rayado 100 hojas',        'Standford',  'Cuadernos',          5.00, 10),
      ('SEED-003', 'Cuaderno A5 rayado 80 hojas',         'Loro',       'Cuadernos',          3.50, 10),
      ('SEED-004', 'Cuaderno espiral universitario',      'Justus',     'Cuadernos',          7.50, 8),
      ('SEED-005', 'Block de dibujo A4',                  'Artesco',    'Cuadernos',          4.00, 6),
      ('SEED-006', 'Lápiz grafito 2B',                    'Faber',      'Lápices y colores',  1.50, 20),
      ('SEED-007', 'Lápiz grafito HB',                    'Faber',      'Lápices y colores',  1.50, 20),
      ('SEED-008', 'Caja de colores x12',                 'Faber',      'Lápices y colores',  9.00, 5),
      ('SEED-009', 'Caja de colores x24',                 'Faber',      'Lápices y colores', 16.00, 5),
      ('SEED-010', 'Plumones gruesos x12',                'Faber',      'Lápices y colores', 12.00, 5),
      ('SEED-011', 'Lapicero azul punta fina',            'Pilot',      'Lapiceros',          1.50, 20),
      ('SEED-012', 'Lapicero negro punta fina',           'Pilot',      'Lapiceros',          1.50, 20),
      ('SEED-013', 'Lapicero rojo punta fina',            'Pilot',      'Lapiceros',          1.50, 10),
      ('SEED-014', 'Resaltador amarillo',                 'Stabilo',    'Lapiceros',          3.00, 8),
      ('SEED-015', 'Corrector líquido',                   'Paper Mate', 'Lapiceros',          3.50, 6),
      ('SEED-016', 'Papel bond A4 x500',                  'Atlas',      'Papel',             22.00, 5),
      ('SEED-017', 'Papel bond A3 x100',                  'Atlas',      'Papel',             18.00, 3),
      ('SEED-018', 'Cartulina blanca',                    'Artesco',    'Papel',              0.80, 30),
      ('SEED-019', 'Papel crepé',                         'Artesco',    'Papel',              1.20, 20),
      ('SEED-020', 'Papel lustre',                        'Artesco',    'Papel',              0.50, 30),
      ('SEED-021', 'Borrador blanco',                     'Faber',      'Útiles escolares',   1.00, 20),
      ('SEED-022', 'Tajador metálico',                    'Faber',      'Útiles escolares',   1.00, 20),
      ('SEED-023', 'Regla 30 cm',                         'Artesco',    'Útiles escolares',   2.00, 10),
      ('SEED-024', 'Tijera escolar punta roma',           'Artesco',    'Útiles escolares',   3.00, 8),
      ('SEED-025', 'Compás escolar',                      'Faber',      'Útiles escolares',   6.00, 4),
      ('SEED-026', 'Goma en barra 40 g',                  'Pegafan',    'Pegamentos',         3.00, 10),
      ('SEED-027', 'Goma líquida 250 ml',                 'Pegafan',    'Pegamentos',         4.50, 8),
      ('SEED-028', 'Cinta adhesiva transparente',         'Scotch',     'Pegamentos',         2.00, 10),
      ('SEED-029', 'Folder manila A4',                    'Atlas',      'Oficina',            0.70, 30),
      ('SEED-030', 'Engrapador mediano',                  'Artesco',    'Oficina',           12.00, 3)
    ) as t(sku, name, brand, category, price, min_stock)
  loop
    perform pg_temp.product('00000000-0000-0000-0000-000000000001', r.sku, r.name, r.brand, r.category, r.price, r.min_stock);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------
-- 5. Presentations, wholesale tiers, promotion and customer-group price (reference data, direct inserts)
-- ---------------------------------------------------------------------------------------------------
insert into public.product_unit_conversions (product_id, unit_name, factor_to_base)
select p.id, c.unit_name, c.factor
from (values
  ('SEED-006', 'docena', 12), ('SEED-007', 'docena', 12), ('SEED-011', 'docena', 12), ('SEED-012', 'docena', 12),
  ('SEED-021', 'docena', 12), ('SEED-018', 'docena', 12),
  ('SEED-001', 'caja', 20),   ('SEED-002', 'caja', 20),   ('SEED-029', 'caja', 100), ('SEED-020', 'caja', 100),
  ('SEED-016', 'paquete', 10)
) c(sku, unit_name, factor)
join public.products p on p.sku = c.sku;

-- Catalog edge cases (F3-T3): an inactive presentation (case U3) and a product whose products.sale_price drifted
-- from its current retail price in product_prices (the double source of D51).
insert into public.product_unit_conversions (product_id, unit_name, factor_to_base, is_active)
select p.id, 'caja', 10, false from public.products p where p.sku = 'SEED-030';
update public.products set sale_price = 13.00 where sku = 'SEED-030';

insert into public.product_presentation_prices (product_id, unit_name, customer_group, price_uom)
select p.id, c.unit_name, c.grp, c.price
from (values
  ('SEED-006', 'docena', null::text, 16.00), ('SEED-007', 'docena', null, 16.00),
  ('SEED-011', 'docena', null,       16.00), ('SEED-012', 'docena', null, 16.00),
  ('SEED-021', 'docena', null,       10.80), ('SEED-018', 'docena', null,  9.00),
  ('SEED-001', 'caja',   null,       90.00), ('SEED-002', 'caja',   null, 90.00),
  ('SEED-001', 'caja',   'mayorista', 80.00)
) c(sku, unit_name, grp, price)
join public.products p on p.sku = c.sku;

insert into public.product_wholesale_tiers (product_id, customer_group, min_qty_base, unit_price_base)
select p.id, c.grp, c.min_qty, c.price
from (values
  ('SEED-003', 'mayorista'::text, 12, 3.00), ('SEED-003', 'mayorista', 48, 2.80),
  ('SEED-029', 'mayorista',       50, 0.60), ('SEED-020', null,        50, 0.40)
) c(sku, grp, min_qty, price)
join public.products p on p.sku = c.sku;

insert into public.product_customer_group_prices (product_id, customer_group, unit_price_base)
select p.id, 'mayorista', 4.50 from public.products p where p.sku = 'SEED-004';

insert into public.product_promotions (name, product_id, customer_group, promo_type, promo_value, min_qty_base, starts_at)
select 'Promo Seed: 10% en lápiz 2B', p.id, null, 'percent', 10, 1, now() - interval '1 day'
from public.products p where p.sku = 'SEED-006';

-- ---------------------------------------------------------------------------------------------------
-- 6. Purchases (owner). FIFO layers with different costs for the same product (SEED-001, 003, 006, 011, 016, 026).
-- ---------------------------------------------------------------------------------------------------
do $$
declare
  v_items jsonb;
begin
  -- Purchase 1: the whole catalog, supplier A.
  v_items := pg_temp.items(array[
    'SEED-001:40:unidad:3.00','SEED-002:40:unidad:3.00','SEED-003:50:unidad:2.00','SEED-004:20:unidad:4.50',
    'SEED-005:20:unidad:2.20','SEED-006:120:unidad:0.80','SEED-007:120:unidad:0.80','SEED-008:15:unidad:5.50',
    'SEED-009:10:unidad:10.00','SEED-010:12:unidad:7.00','SEED-011:100:unidad:0.80','SEED-012:100:unidad:0.80',
    'SEED-013:50:unidad:0.80','SEED-014:20:unidad:1.80','SEED-015:15:unidad:2.00','SEED-016:12:unidad:16.00',
    'SEED-017:6:unidad:12.00','SEED-018:100:unidad:0.40','SEED-019:60:unidad:0.70','SEED-020:200:unidad:0.25',
    'SEED-021:100:unidad:0.40','SEED-022:100:unidad:0.40','SEED-023:30:unidad:1.00','SEED-024:20:unidad:1.80',
    'SEED-025:10:unidad:3.50','SEED-026:30:unidad:1.80','SEED-027:20:unidad:2.80','SEED-028:30:unidad:1.00',
    'SEED-029:200:unidad:0.30','SEED-030:6:unidad:7.50'], true);
  perform pg_temp.act_as('00000001-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001');
  perform public.create_purchase('50000001-0000-4000-8000-000000000001', 'SEED-F001-0001', v_items);
  execute 'reset role';

  -- Purchase 2: restock from supplier B at different costs.
  v_items := pg_temp.items(array[
    'SEED-001:30:unidad:3.40','SEED-003:30:unidad:2.30','SEED-006:60:unidad:0.95','SEED-011:60:unidad:0.90',
    'SEED-016:8:unidad:17.50','SEED-026:20:unidad:2.10'], true);
  perform pg_temp.act_as('00000001-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000001');
  perform public.create_purchase('50000002-0000-4000-8000-000000000002', 'SEED-F002-0001', v_items);
  execute 'reset role';
end $$;

-- ---------------------------------------------------------------------------------------------------
-- 7. Sales (10) and one pending order, as cashier / manager / owner
-- ---------------------------------------------------------------------------------------------------
do $$
declare
  v_cashier uuid := '00000003-0000-4000-8000-000000000003';
  v_manager uuid := '00000002-0000-4000-8000-000000000002';
  v_owner   uuid := '00000001-0000-4000-8000-000000000001';
  s record;
  v_items jsonb;
begin
  for s in
    select * from (values
      (1,  v_cashier, null::text,                             'efectivo', array['SEED-001:2','SEED-006:3']),
      (2,  v_cashier, null,                                   'yape',     array['SEED-021:1','SEED-001:1']),
      (3,  v_cashier, null,                                   'efectivo', array['SEED-011:5','SEED-012:5']),
      (4,  v_cashier, 'c0000001-0000-4000-8000-000000000001', 'efectivo', array['SEED-003:4','SEED-026:2']),
      (5,  v_manager, null,                                   'tarjeta',  array['SEED-016:2','SEED-023:1']),
      (6,  v_manager, null,                                   'yape',     array['SEED-006:1:docena','SEED-022:2']),
      (7,  v_manager, 'c0000002-0000-4000-8000-000000000002', 'efectivo', array['SEED-004:3','SEED-003:12']),
      (8,  v_owner,   'c0000002-0000-4000-8000-000000000002', 'tarjeta',  array['SEED-001:1:caja','SEED-029:60']),
      (9,  v_owner,   null,                                   'efectivo', array['SEED-008:2','SEED-010:1','SEED-014:2']),
      (10, v_cashier, null,                                   'yape',     array['SEED-001:5','SEED-003:3','SEED-020:10'])
    ) as t(n, seller, customer, pay, specs) order by n
  loop
    v_items := pg_temp.items(s.specs);
    perform pg_temp.act_as(s.seller, '00000000-0000-0000-0000-000000000001');
    perform public.create_sale(s.customer::uuid, s.pay, v_items);
    execute 'reset role';
  end loop;

  -- Pending order (status open) from the cashier.
  v_items := pg_temp.items(array['SEED-005:2','SEED-018:6:docena']);
  perform pg_temp.act_as(v_cashier, '00000000-0000-0000-0000-000000000001');
  perform public.create_sales_order('c0000001-0000-4000-8000-000000000001', 'efectivo', v_items, 'Pedido sintético para recoger');
  execute 'reset role';
end $$;

-- ---------------------------------------------------------------------------------------------------
-- 8. Inventory count (open session with two items, not applied)
-- ---------------------------------------------------------------------------------------------------
insert into public.inventory_count_sessions (id, code, status, notes, created_by)
values ('1c000001-0000-4000-8000-000000000001', 'CONTEO-SEED-001', 'open', 'Conteo sintético de ejemplo',
        '00000001-0000-4000-8000-000000000001');

insert into public.inventory_count_items
  (session_id, product_id, stock_system, counted, non_sellable, stock_final, delta_qty, avg_cost, reason)
select '1c000001-0000-4000-8000-000000000001', p.id, p.stock_on_hand, p.stock_on_hand - c.diff, 0,
       p.stock_on_hand - c.diff, -c.diff, p.avg_cost, c.reason
from (values ('SEED-021', 1, 'Merma por rotura'), ('SEED-029', 2, 'Diferencia de conteo')) c(sku, diff, reason)
join public.products p on p.sku = c.sku;

-- ---------------------------------------------------------------------------------------------------
-- 9. School institution with grade, section and list
-- ---------------------------------------------------------------------------------------------------
insert into public.institutions (id, name, short_name) values
  ('5c000001-0000-4000-8000-000000000001', 'Institución Educativa Seed Nº 100', 'IE Seed 100');
insert into public.school_grades (id, institution_id, level, name, sort_order) values
  ('5c000002-0000-4000-8000-000000000002', '5c000001-0000-4000-8000-000000000001', 'primaria', '1.º grado', 1);
insert into public.school_sections (id, grade_id, name) values
  ('5c000003-0000-4000-8000-000000000003', '5c000002-0000-4000-8000-000000000002', 'A');
insert into public.school_lists (id, institution_id, grade_id, section_id, year, notes) values
  ('5c000004-0000-4000-8000-000000000004', '5c000001-0000-4000-8000-000000000001',
   '5c000002-0000-4000-8000-000000000002', '5c000003-0000-4000-8000-000000000003',
   extract(year from now())::int, 'Lista sintética');
insert into public.school_list_items (list_id, item_description, qty, sort_order) values
  ('5c000004-0000-4000-8000-000000000004', 'Cuaderno A4 cuadriculado 100 hojas', 4, 1),
  ('5c000004-0000-4000-8000-000000000004', 'Lápiz grafito 2B', 6, 2),
  ('5c000004-0000-4000-8000-000000000004', 'Caja de colores x12', 1, 3),
  ('5c000004-0000-4000-8000-000000000004', 'Goma en barra 40 g', 1, 4);

-- ---------------------------------------------------------------------------------------------------
-- 10. Business B: hardware store with the SAME SKUs and catalog codes as A, one purchase, sale, order and count.
-- ---------------------------------------------------------------------------------------------------
insert into public.uom_catalog (tenant_id, code, label) values
  ('00000000-0000-0000-0000-000000000002', 'unidad', 'Unidad'), ('00000000-0000-0000-0000-000000000002', 'caja', 'Caja');
insert into public.payment_method_catalog (tenant_id, code, label, sort_order) values
  ('00000000-0000-0000-0000-000000000002', 'efectivo', 'Efectivo', 1), ('00000000-0000-0000-0000-000000000002', 'yape', 'Yape', 2);
insert into public.customer_groups (tenant_id, code, label, sort_order) values
  ('00000000-0000-0000-0000-000000000002', 'minorista', 'Minorista', 1);
insert into public.suppliers (id, tenant_id, name, phone, notes) values
  ('50000003-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000002', 'Ferrosur Seed', '999000003', 'Proveedor sintético de B');
insert into public.customers (id, tenant_id, name, phone, customer_group) values
  ('c0000003-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000002', 'Constructora Seed', '999111003', 'minorista');

do $$
declare
  v_owner   uuid := '00000004-0000-4000-8000-000000000004';
  v_cashier uuid := '00000005-0000-4000-8000-000000000005';
  v_b       uuid := '00000000-0000-0000-0000-000000000002';
begin
  perform pg_temp.product(v_b, 'SEED-001', 'Martillo de uña 16 oz', 'Truper', 'Herramientas', 25.00, 3);
  perform pg_temp.product(v_b, 'SEED-002', 'Clavo de 2 pulgadas (kg)', 'Aceros', 'Fijaciones', 8.00, 5);
  perform pg_temp.product(v_b, 'SEED-003', 'Cinta métrica 5 m', 'Stanley', 'Herramientas', 18.00, 3);
  perform pg_temp.act_as(v_owner, v_b);
  perform public.create_purchase('50000003-0000-4000-8000-000000000003', 'SEED-B001-0001',
    pg_temp.items(array['SEED-001:10:unidad:15.00', 'SEED-002:20:unidad:5.00', 'SEED-003:10:unidad:11.00'], true));
  execute 'reset role';

  perform pg_temp.act_as(v_cashier, v_b);
  perform public.create_sale('c0000003-0000-4000-8000-000000000003', 'efectivo', pg_temp.items(array['SEED-001:1', 'SEED-002:3']));
  perform public.create_sales_order(null, 'yape', pg_temp.items(array['SEED-003:2']), 'Pedido sintético de B');
  execute 'reset role';
end $$;

insert into public.inventory_count_sessions (id, tenant_id, code, status, notes, created_by)
values ('1c000002-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000002', 'CONTEO-SEED-001', 'open',
        'Conteo sintético de B', '00000004-0000-4000-8000-000000000004');
insert into public.inventory_count_items
  (tenant_id, session_id, product_id, stock_system, counted, non_sellable, stock_final, delta_qty, avg_cost, reason)
select p.tenant_id, '1c000002-0000-4000-8000-000000000002', p.id, p.stock_on_hand, p.stock_on_hand - 1, 0,
       p.stock_on_hand - 1, -1, p.avg_cost, 'Diferencia de conteo'
from public.products p where p.tenant_id = '00000000-0000-0000-0000-000000000002' and p.sku = 'SEED-003';
