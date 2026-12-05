-- F4-T2: auditoría de solo lectura de las reglas de precio, antes de activar las validaciones V2–V6 (docs/fases/fase-4-precios.md §3.4).
-- Uso (local): psql "$DATABASE_ADMIN_URL" -f scripts/audit/pricing-rules.sql
-- Corre en una transacción de solo lectura: no puede escribir nada. Una fila por hallazgo; ninguna fila = datos limpios.
-- Las FK ya obligan a que unit_name y customer_group existan en el negocio (uom_catalog, customer_groups); aquí se buscan los
-- que existen pero están inactivos o sin configurar. Una regla así HOY NO APLICA: corregirla cambia precios y lo decide el dueño.
begin transaction read only;

with rules as (
  select 'grupo' as kind, r.id, r.tenant_id, r.product_id, r.customer_group, null::text as unit_name, null::numeric as min_qty,
         r.priority, r.active, r.starts_at, r.ends_at, r.currency::text as currency, null::text as promo_type, null::numeric as promo_value
  from public.product_customer_group_prices r
  union all
  select 'presentación', r.id, r.tenant_id, r.product_id, r.customer_group, r.unit_name, null, r.priority, r.active, r.starts_at,
         r.ends_at, r.currency::text, null, null
  from public.product_presentation_prices r
  union all
  select 'mayorista', r.id, r.tenant_id, r.product_id, r.customer_group, null, r.min_qty_base, r.priority, r.active, r.starts_at,
         r.ends_at, null, null, null
  from public.product_wholesale_tiers r
  union all
  select 'promoción', r.id, r.tenant_id, r.product_id, r.customer_group, r.unit_name, r.min_qty_base, r.priority, r.active,
         r.starts_at, r.ends_at, null, r.promo_type, r.promo_value
  from public.product_promotions r
),
findings as (
  -- V3: unidad inactiva en el catálogo del negocio: la venta en esa unidad falla, así que la regla nunca aplica.
  select 'V3 unidad inactiva' as check_name, r.*, format('unit_name = %L', r.unit_name) as detail
  from rules r
  where r.unit_name is not null
    and not exists (select 1 from public.uom_catalog u where u.tenant_id = r.tenant_id and u.code = r.unit_name and u.active)
  union all
  -- V3: unidad canónica, pero ni base ni presentación activa del producto: la venta en esa unidad falla antes de aplicarla.
  select 'V3 unidad no configurada', r.*, format('unit_name = %L, base = %L', r.unit_name, p.unit)
  from rules r join public.products p on p.id = r.product_id
  where r.unit_name is not null and r.unit_name <> p.unit
    and exists (select 1 from public.uom_catalog u where u.tenant_id = r.tenant_id and u.code = r.unit_name and u.active)
    and not exists (select 1 from public.product_unit_conversions c
                    where c.product_id = r.product_id and c.unit_name = r.unit_name and c.is_active)
  union all
  -- V2: porcentaje mayor que 100 (R9 deja el precio en 0).
  select 'V2 porcentaje > 100', r.*, format('promo_value = %s', r.promo_value)
  from rules r where r.promo_type = 'percent' and r.promo_value > 100
  union all
  -- V4: vigencia vacía o invertida.
  select 'V4 inicio >= fin', r.*, format('%s .. %s', r.starts_at, r.ends_at)
  from rules r where r.starts_at is not null and r.ends_at is not null and r.starts_at >= r.ends_at
  union all
  -- V5: grupo inactivo (R2 nunca lo asigna a un cliente, así que la regla no aplica).
  select 'V5 grupo inactivo', r.*, format('customer_group = %L', r.customer_group)
  from rules r
  where r.customer_group is not null
    and not exists (select 1 from public.customer_groups g where g.tenant_id = r.tenant_id and g.code = r.customer_group and g.active)
  union all
  -- V6: empate de solapamiento (mismo tipo, producto, grupo, unidad o tramo y prioridad, vigencias que se cruzan; hoy
  -- desempata created_at en silencio, gana la más nueva). Una fila por par.
  select 'V6 solapamiento', b.*, format('empata con %s (misma prioridad %s)', a.id, a.priority)
  from rules a join rules b
    on a.kind = b.kind and a.product_id = b.product_id and a.id < b.id and a.active and b.active
   and a.priority = b.priority
   and a.customer_group is not distinct from b.customer_group
   and a.unit_name is not distinct from b.unit_name
   and a.min_qty is not distinct from b.min_qty
   and tstzrange(a.starts_at, a.ends_at, '[]') && tstzrange(b.starts_at, b.ends_at, '[]')
  union all
  -- R11: moneda distinta de la del negocio (hoy se ignora).
  select 'R11 moneda distinta', r.*, format('%s, negocio %s', r.currency, s.currency)
  from rules r join public.tenant_settings s on s.tenant_id = r.tenant_id
  where r.currency is not null and trim(r.currency) <> s.currency
)
select f.check_name, t.name as negocio, f.kind as tipo, p.sku, p.name as producto, f.id as regla_id,
       f.active as activa, f.detail
from findings f
join public.tenants t on t.id = f.tenant_id
join public.products p on p.id = f.product_id
order by f.check_name, t.name, p.sku, f.kind;

-- R2: clientes de un grupo inactivo: hoy se les cobra como «minorista».
select 'R2 cliente de grupo inactivo' as check_name, t.name as negocio, c.name as cliente, c.customer_group
from public.customers c join public.tenants t on t.id = c.tenant_id
where c.customer_group is not null
  and not exists (select 1 from public.customer_groups g where g.tenant_id = c.tenant_id and g.code = c.customer_group and g.active)
order by t.name, c.name;

-- Resumen de reglas por negocio y tipo, para dimensionar.
select t.name as negocio, kind as tipo, count(*) as reglas, count(*) filter (where active) as activas
from (select 'grupo' as kind, tenant_id, active from public.product_customer_group_prices
      union all select 'presentación', tenant_id, active from public.product_presentation_prices
      union all select 'mayorista', tenant_id, active from public.product_wholesale_tiers
      union all select 'promoción', tenant_id, active from public.product_promotions) r
join public.tenants t on t.id = r.tenant_id
group by 1, 2 order by 1, 2;

rollback;
