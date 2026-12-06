-- F5-T2: informe de conciliación de stock, de solo lectura (docs/fases/fase-5-compras-inventario.md §5.1 y §5.3).
-- Uso (local o copia de producción): psql "$DATABASE_ADMIN_URL" -f scripts/audit/stock-reconciliation.sql
-- Saldo, movimientos y lotes se agregan por separado por (negocio, producto) y luego se unen: sin multiplicar filas.
-- Una fila por producto descuadrado; ninguna fila = INV1–INV3 se cumplen. `ubicación` llega con F5-T3.
begin transaction read only;

with bal as (
  select tenant_id, product_id, stock_on_hand, avg_cost from public.inventory_balances
), mov as (
  select tenant_id, product_id, sum(qty) as qty from public.stock_movements group by 1, 2
), lay as (
  select tenant_id, product_id, sum(qty_remaining) as qty, count(*) filter (where source = 'auto-balance') as auto_layers
  from public.stock_cost_layers group by 1, 2
), keys as (
  select tenant_id, product_id from bal union select tenant_id, product_id from mov union select tenant_id, product_id from lay
  union select tenant_id, id from public.products where stock_on_hand <> 0 or avg_cost <> 0
), report as (
  select k.tenant_id, p.sku, p.name,
         p.stock_on_hand as stock_producto, b.stock_on_hand as saldo,
         coalesce(m.qty, 0) as movimientos, coalesce(l.qty, 0) as lotes, coalesce(l.auto_layers, 0) as lotes_auto_balance,
         p.avg_cost as prom_producto, b.avg_cost as prom_saldo
  from keys k
  join public.products p on p.id = k.product_id
  left join bal b on (b.tenant_id, b.product_id) = (k.tenant_id, k.product_id)
  left join mov m on (m.tenant_id, m.product_id) = (k.tenant_id, k.product_id)
  left join lay l on (l.tenant_id, l.product_id) = (k.tenant_id, k.product_id)
)
select r.*,
       concat_ws(', ',
         case when r.saldo is null then 'sin saldo con actividad' end,
         case when r.stock_producto is distinct from r.saldo then 'producto ≠ saldo' end,
         case when r.lotes < r.saldo then 'lotes < saldo' end,
         case when r.lotes > r.saldo then 'lotes > saldo' end,
         case when r.movimientos is distinct from r.saldo then 'movimientos ≠ saldo' end,
         case when r.saldo < 0 then 'saldo negativo' end,
         case when r.prom_producto is distinct from r.prom_saldo then 'promedio producto ≠ saldo' end,
         -- I2: a fractional difference with movements or layers (decimals lost by the legacy count).
         case when (coalesce(r.saldo, 0) - r.movimientos) <> trunc(coalesce(r.saldo, 0) - r.movimientos)
                or (coalesce(r.saldo, 0) - r.lotes) <> trunc(coalesce(r.saldo, 0) - r.lotes) then 'fraccionado' end) as casos,
       round((coalesce(r.saldo, 0) - r.lotes) * coalesce(r.prom_saldo, 0), 2) as valor_lotes,
       round((coalesce(r.saldo, 0) - r.movimientos) * coalesce(r.prom_saldo, 0), 2) as valor_movimientos
from report r
where r.saldo is null
   or r.stock_producto is distinct from r.saldo
   or r.saldo is distinct from r.lotes
   or r.saldo is distinct from r.movimientos
   or r.saldo < 0
   or r.prom_producto is distinct from r.prom_saldo
order by r.tenant_id, r.name;

-- F5-T3 en producción: el índice de una sesión abierta por ubicación falla si hay más de una (cerrarlas antes).
select tenant_id, count(*) as sesiones_abiertas from public.inventory_count_sessions where status = 'open' group by 1 having count(*) > 1;
-- Los CHECK de T3 se crean `not valid`: estos valores deben corregirse antes de `validate constraint`.
select 'movement_type' as campo, movement_type as valor, count(*) from public.stock_movements
where movement_type not in ('purchase', 'purchase_correction', 'sale', 'sale_void', 'return', 'adjustment_in', 'adjustment_out',
                            'transfer_out', 'transfer_in', 'reconciliation', 'adjust') group by 2
union all
select 'source', source, count(*) from public.stock_cost_layers
where source not in ('purchase', 'adjustment', 'return', 'transfer', 'reconciliation', 'auto-balance') group by 2;

rollback;
