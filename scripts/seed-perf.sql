-- F7-T1: synthetic volume for report accuracy and timing. LOCAL ONLY (never production).
-- Two businesses («Perf Uno», «Perf Dos»); per business: 5,000 products, 1,000 purchases with 5,000 lines (one FIFO
-- layer each), 20,000 sales with 100,000 lines over 3 years, 2 locations, ~2 % voided sales and ~1 % returns.
-- Its own owner (perf@seed.test, the seed's local password) is owner of both, so the reports can be measured over HTTP
-- without touching the seed users the isolation tests count on.
-- Run:    psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f scripts/seed-perf.sql
-- Remove: psql ... -v drop=1 -f scripts/seed-perf.sql   (or pnpm db:reset)

\set ON_ERROR_STOP 1
begin;

create temp table perf_tenant (id uuid, slug text, name text) on commit drop;
insert into perf_tenant values
  ('00000000-0000-0000-0000-0000000000a1', 'perf-uno', 'Perf Uno'),
  ('00000000-0000-0000-0000-0000000000a2', 'perf-dos', 'Perf Dos');

-- Wipe previous perf data (children first).
do $$
declare t text;
begin
  foreach t in array array['sale_return_items','sale_returns','sale_cost_allocations','sale_payments','sale_items','sales',
    'stock_movements','stock_cost_layers','inventory_balances','purchase_items','purchases','product_prices','products',
    'payment_method_catalog','uom_catalog','document_series','memberships','tenant_settings','locations'] loop
    execute format('delete from public.%I where tenant_id in (select id from perf_tenant)', t);
  end loop;
  delete from public.tenants where id in (select id from perf_tenant);
  delete from auth.users where id = '000000a0-0000-4000-8000-0000000000a0';
end $$;

\if :{?drop}
commit;
\quit
\endif

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current,
  phone_change, phone_change_token, reauthentication_token)
values ('00000000-0000-0000-0000-000000000000', '000000a0-0000-4000-8000-0000000000a0', 'authenticated', 'authenticated',
  'perf@seed.test', extensions.crypt('seed-clave-local-123', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"full_name":"Perf Seed"}', now(), now(), '', '', '', '', '', '', '', '');
insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
values (gen_random_uuid(), '000000a0-0000-4000-8000-0000000000a0', '000000a0-0000-4000-8000-0000000000a0',
  '{"sub":"000000a0-0000-4000-8000-0000000000a0","email":"perf@seed.test","email_verified":true}', 'email', now(), now(), now());

set local session_replication_role = replica; -- bulk load: no triggers (search index, guards) or FK checks
select setseed(0.42);
insert into public.tenants (id, slug, name, business_type) select id, slug, name, 'papeleria' from perf_tenant;
insert into public.tenant_settings (tenant_id) select id from perf_tenant;
insert into public.locations (tenant_id, name, is_default)
select id, l.name, l.is_default from perf_tenant, (values ('Tienda', true), ('Almacén', false)) l(name, is_default);
insert into public.memberships (tenant_id, user_id, role) select id, '000000a0-0000-4000-8000-0000000000a0', 'owner' from perf_tenant;
insert into public.uom_catalog (tenant_id, code, label) select id, 'unidad', 'Unidad' from perf_tenant;
insert into public.payment_method_catalog (tenant_id, code, label, sort_order)
select id, m.code, m.label, m.ord from perf_tenant, (values ('efectivo', 'Efectivo', 1), ('yape', 'Yape', 2), ('tarjeta', 'Tarjeta', 3)) m(code, label, ord);

create temp table loc on commit drop as
select tenant_id, id from public.locations where tenant_id in (select id from perf_tenant) and is_default;

-- Products 1..5000 with a price between 1.00 and 50.00 and a cost of 60 % of it.
create temp table p on commit drop as
select t.id as tenant_id, gen_random_uuid() as id, i, round((1 + random() * 49)::numeric, 2) as price
from perf_tenant t, generate_series(1, 5000) i;
insert into public.products (id, tenant_id, sku, name, unit, min_stock)
select id, tenant_id, 'PERF-' || lpad(i::text, 5, '0'), 'Producto perf ' || i, 'unidad', 5 from p;
insert into public.product_prices (tenant_id, product_id, regular_price, sale_price) select tenant_id, id, price, price from p;

-- 1,000 purchases of 5 lines; line k of purchase j buys product (j-1)*5+k, 200 units at 60 % of its price.
create temp table pu on commit drop as
select t.id as tenant_id, gen_random_uuid() as id, j, now() - interval '3 years' + (j * interval '1 day') as at
from perf_tenant t, generate_series(1, 1000) j;
insert into public.purchases (id, tenant_id, location_id, invoice_no, purchase_date, created_at, total_cost, status)
select pu.id, pu.tenant_id, loc.id, 'PERF-' || j, pu.at, pu.at, 0, 'registered' from pu join loc using (tenant_id);
create temp table pi on commit drop as
select pu.tenant_id, gen_random_uuid() as id, pu.id as purchase_id, pu.at, p.id as product_id, round(p.price * 0.6, 4) as cost
from pu join p on p.tenant_id = pu.tenant_id and p.i between (pu.j - 1) * 5 + 1 and pu.j * 5;
insert into public.purchase_items (id, tenant_id, purchase_id, product_id, qty, cost_unit, total_cost, unit_name, qty_uom, factor_to_base, cost_unit_uom, created_at)
select id, tenant_id, purchase_id, product_id, 200, cost, cost * 200, 'unidad', 200, 1, cost, at from pi;
update public.purchases s set total_cost = x.total
from (select purchase_id, sum(total_cost) total from public.purchase_items where tenant_id in (select id from perf_tenant) group by 1) x
where s.id = x.purchase_id;
insert into public.stock_cost_layers (id, tenant_id, location_id, product_id, purchase_id, purchase_item_id, source, layer_date, qty_in, qty_remaining, cost_unit, created_at)
select pi.id, pi.tenant_id, loc.id, pi.product_id, pi.purchase_id, pi.id, 'purchase', pi.at, 200, 200, pi.cost, pi.at
from pi join loc using (tenant_id);
insert into public.stock_movements (tenant_id, location_id, product_id, movement_type, qty, cost_unit, ref_table, ref_id, created_at)
select pi.tenant_id, loc.id, pi.product_id, 'purchase', 200, pi.cost, 'purchases', pi.purchase_id, pi.at from pi join loc using (tenant_id);

-- 20,000 sales over 3 years with 5 lines each (1-3 units at list price, IGV 18 % included, per line).
create temp table s on commit drop as
select t.id as tenant_id, gen_random_uuid() as id, n,
       now() - interval '3 years' + ((n::numeric / 20000) * interval '3 years') + (random() * interval '8 hours') as at,
       (array['efectivo', 'yape', 'tarjeta'])[1 + floor(random() * 3)::int] as method,
       case when random() < 0.02 then 'voided' else 'issued' end as status
from perf_tenant t, generate_series(1, 20000) n;
create temp table si on commit drop as
select q.tenant_id, gen_random_uuid() as id, q.sale_id, q.at, p.id as product_id, q.qty, p.price,
       p.price * q.qty as total, round(p.price * q.qty - p.price * q.qty / 1.18, 2) as tax
from (select s.tenant_id, s.id as sale_id, s.at, 1 + floor(random() * 3)::int as qty, 1 + floor(random() * 5000)::int as pi
      from s cross join generate_series(1, 5) k) q
join p on p.tenant_id = q.tenant_id and p.i = q.pi;
insert into public.sales (id, tenant_id, location_id, sale_date, created_at, issued_at, payment_method, created_by, sold_by, series, number, doc_type, status, source, total, subtotal, tax_total, voided_at, void_reason)
select s.id, s.tenant_id, loc.id, s.at, s.at, s.at, s.method, '000000a0-0000-4000-8000-0000000000a0', '000000a0-0000-4000-8000-0000000000a0',
       'T001', s.n, 'ticket', s.status, 'pos', 0, 0, 0,
       case when s.status = 'voided' then s.at + interval '1 hour' end, case when s.status = 'voided' then 'Perf' end
from s join loc using (tenant_id);
insert into public.sale_items (id, tenant_id, sale_id, product_id, qty, price_unit, total, unit_name, qty_uom, factor_to_base, price_unit_uom, auto_price_unit, pricing_source, item_kind, tax_rate, tax_amount, created_at)
select id, tenant_id, sale_id, product_id, qty, price, total, 'unidad', qty, 1, price, price, 'base', 'stock_item', 0.18, tax, at from si;
update public.sales x set total = t.total, tax_total = t.tax, subtotal = t.total - t.tax
from (select sale_id, sum(total) total, sum(tax) tax from si group by 1) t where x.id = t.sale_id;
insert into public.sale_payments (tenant_id, sale_id, method, amount)
select x.tenant_id, x.id, x.payment_method, x.total from public.sales x where x.tenant_id in (select id from perf_tenant);
insert into public.sale_cost_allocations (tenant_id, sale_id, sale_item_id, product_id, layer_id, qty, cost_unit, total_cost, created_at)
select si.tenant_id, si.sale_id, si.id, si.product_id, pi.id, si.qty, pi.cost, round(pi.cost * si.qty, 4), si.at
from si join pi on pi.product_id = si.product_id;
insert into public.stock_movements (tenant_id, location_id, product_id, movement_type, qty, cost_unit, ref_table, ref_id, created_at)
select si.tenant_id, loc.id, si.product_id, 'sale', -si.qty, pi.cost, 'sales', si.sale_id, si.at
from si join pi on pi.product_id = si.product_id join loc on loc.tenant_id = si.tenant_id;

-- ~1 % of issued sales get a full return a few days later (D001).
insert into public.document_series (tenant_id, doc_type, series, next_number)
select id, d.doc_type, d.series, d.next from perf_tenant, (values ('ticket', 'T001', 20001), ('return_note', 'D001', 1), ('order', 'P001', 1)) d(doc_type, series, next);
insert into public.sale_returns (tenant_id, sale_id, series, number, reason, total, refund_method, created_by, created_at)
select x.tenant_id, x.id, 'D001', row_number() over (partition by x.tenant_id order by x.sale_date), 'Perf', x.total, x.payment_method,
       '000000a0-0000-4000-8000-0000000000a0', x.sale_date + interval '3 days'
from public.sales x where x.tenant_id in (select id from perf_tenant) and x.status = 'issued' and x.number % 97 = 0;
update public.document_series d set next_number = r.n + 1
from (select tenant_id, count(*) n from public.sale_returns where tenant_id in (select id from perf_tenant) group by 1) r
where d.tenant_id = r.tenant_id and d.doc_type = 'return_note';

-- Balances: what was bought minus what was sold, kept in the layers as well.
insert into public.inventory_balances (tenant_id, location_id, product_id, stock_on_hand, avg_cost, min_stock)
select p.tenant_id, loc.id, p.id, 200 - coalesce(sold.q, 0), pi.cost, 5
from p join loc using (tenant_id) join pi on pi.product_id = p.id
left join (select product_id, sum(qty) q from si group by 1) sold on sold.product_id = p.id;
update public.stock_cost_layers l set qty_remaining = b.stock_on_hand
from public.inventory_balances b where b.product_id = l.product_id and l.tenant_id in (select id from perf_tenant);
commit;

select t.name, (select count(*) from public.products where tenant_id = t.id) products,
       (select count(*) from public.sales where tenant_id = t.id) sales,
       (select count(*) from public.sale_items where tenant_id = t.id) sale_items,
       (select count(*) from public.sale_returns where tenant_id = t.id) returns
from public.tenants t where t.slug like 'perf-%' order by t.slug;
