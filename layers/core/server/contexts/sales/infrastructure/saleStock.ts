import { and, eq, inArray, sql } from 'drizzle-orm'

import { assertAvailable, issue, makeReservationPorts } from '../../inventory'
import { Quantity } from '../../../shared/domain/quantity'
import { kitComponents, saleCostAllocations } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { SalesPorts } from '../application/ports'

const tenant = sql`public.current_tenant()`

/** Stock side of a sale at the main location: stock items and kit components leave by FIFO; services do not move. */
export const makeSaleStock = (tx: Tx): SalesPorts['stock'] => ({
  async issue(saleId, lines) {
    const kitIds = lines.filter((l) => l.kind === 'kit').map((l) => l.productId)
    const components = kitIds.length
      ? await tx.select({ kitId: kitComponents.kitId, productId: kitComponents.componentId, qty: kitComponents.qty }).from(kitComponents)
        .where(and(eq(kitComponents.tenantId, tenant), inArray(kitComponents.kitId, kitIds)))
      : []
    const moves = lines.flatMap((l) => {
      if (l.kind === 'service') return []
      if (l.kind === 'stock_item') return [{ saleItemId: l.saleItemId, productId: l.productId, qty: l.qtyBase }]
      return components.filter((c) => c.kitId === l.productId)
        .map((c) => ({ saleItemId: l.saleItemId, productId: c.productId, qty: l.qtyBase.convert(c.qty) }))
    })
    if (!moves.length) return

    const ports = makeReservationPorts(tx)
    const location = await ports.repo.defaultLocation()
    const balances = await ports.repo.lockBalances(moves.map((m) => m.productId), location)
    // INV4: the sale cannot take what others reserved; checked per product for the whole sale, under the lock.
    const needed = new Map<string, Quantity>()
    for (const m of moves) needed.set(m.productId, (needed.get(m.productId) ?? Quantity.zero()).plus(m.qty))
    for (const [productId, qty] of needed) {
      const balance = balances.get(productId)!
      assertAvailable(balance.onHand, await ports.reservations.reserved(productId, location), qty, balance.name)
    }
    for (const m of moves) {
      const issued = await issue(ports, balances.get(m.productId)!, location, m.qty, { type: 'sale', refTable: 'sales', refId: saleId })
      await tx.insert(saleCostAllocations).values(issued.allocations.map((a) => ({
        saleId, saleItemId: m.saleItemId, productId: m.productId, layerId: a.layerId, qty: a.qty.toNumericString(),
        costUnit: a.unitCost, totalCost: sql`round(${a.qty.toNumericString()}::numeric * ${a.unitCost}::numeric, 4)`,
        createdBy: sql`nullif(current_setting('app.user_id', true), '')::uuid`
      })))
    }
  }
})
