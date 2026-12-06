import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

const tenant = sql`public.current_tenant()`

/**
 * Read model of the purchases page (replaces server/modules/purchases, F5-T14): units, suppliers, products, active
 * presentations and the last 50 purchases with their lines, in the shape the page reads.
 */
export const purchasesPage = async (tx: Tx) => {
  const [uomCatalog, suppliers, products, conversions, history] = [
    await tx.execute(sql`select code, label from public.uom_catalog where tenant_id = ${tenant} and active order by label`),
    await tx.execute(sql`select id, name from public.suppliers where tenant_id = ${tenant} order by name`),
    await tx.execute(sql`select id, name, unit, avg_cost from public.product_catalog
                         where id in (select id from public.products where tenant_id = ${tenant}) order by name`),
    await tx.execute(sql`select product_id, unit_name, factor_to_base, is_active from public.product_unit_conversions
                         where tenant_id = ${tenant} and is_active`),
    await tx.execute(sql`
      select pu.id, pu.invoice_no, pu.purchase_date, pu.total_cost, pu.created_at,
             case when s.id is null then null else json_build_object('name', s.name) end as suppliers,
             coalesce((select json_agg(json_build_object(
                        'id', pi.id, 'product_id', pi.product_id, 'unit_name', pi.unit_name, 'qty_uom', pi.qty_uom,
                        'factor_to_base', pi.factor_to_base, 'cost_unit_uom', pi.cost_unit_uom, 'qty', pi.qty,
                        'cost_unit', pi.cost_unit, 'total_cost', pi.total_cost,
                        'products', json_build_object('name', p.name, 'unit', p.unit)) order by pi.created_at)
                       from public.purchase_items pi join public.products p on p.id = pi.product_id
                       where pi.purchase_id = pu.id), '[]') as purchase_items
      from public.purchases pu left join public.suppliers s on s.id = pu.supplier_id
      where pu.tenant_id = ${tenant} order by pu.created_at desc limit 50`)
  ]
  return { uomCatalog, suppliers, products, conversions, history }
}
