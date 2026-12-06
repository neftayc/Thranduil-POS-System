import { sql } from 'drizzle-orm'

import type { Tx } from '../../../shared/infrastructure/unitOfWork'

const tenant = sql`public.current_tenant()`

/** Read model of the inventory page (replaces server/modules/inventory, F5-T14): products, the open count and its lines. */
export const inventoryPage = async (tx: Tx) => {
  const products = await tx.execute(sql`
    select id, sku, name, brand, unit, stock_on_hand, min_stock, avg_cost, sale_price, active
    from public.product_catalog where id in (select id from public.products where tenant_id = ${tenant}) order by name`)
  const [session] = await tx.execute<{ id: string }>(sql`
    select * from public.inventory_count_sessions where tenant_id = ${tenant} and status = 'open' order by opened_at desc limit 1`)
  const sessionItems = session
    ? await tx.execute(sql`
        select id, session_id, product_id, stock_system, counted, non_sellable, stock_final, delta_qty, avg_cost, reason,
               reconfirmed, applied, applied_at, updated_at
        from public.inventory_count_items where session_id = ${session.id} order by updated_at desc`)
    : []
  return { products, session: session ?? null, sessionItems }
}
