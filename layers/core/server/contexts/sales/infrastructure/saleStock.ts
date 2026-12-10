import { and, eq, inArray, sql } from 'drizzle-orm'

import { assertAvailable, consumeReservation, issue, makeReservationPorts, releaseReservation, reserveStock } from '../../inventory'
import { Quantity } from '../../../shared/domain/quantity'
import { kitComponents, saleCostAllocations, stockReservations } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { ItemKind, SalesPorts } from '../application/ports'

const tenant = sql`public.current_tenant()`

type Line<T> = T & { productId: string; kind: ItemKind; qtyBase: Quantity }

/** Physical units of each line: stock items as they are, kits as their components, services none (SV4). */
const physical = async <T>(tx: Tx, lines: readonly Line<T>[]) => {
  const kitIds = lines.filter((l) => l.kind === 'kit').map((l) => l.productId)
  const components = kitIds.length
    ? await tx.select({ kitId: kitComponents.kitId, productId: kitComponents.componentId, qty: kitComponents.qty }).from(kitComponents)
      .where(and(eq(kitComponents.tenantId, tenant), inArray(kitComponents.kitId, kitIds)))
    : []
  return lines.flatMap((l) => {
    if (l.kind === 'service') return []
    if (l.kind === 'stock_item') return [{ line: l, productId: l.productId, qty: l.qtyBase }]
    return components.filter((c) => c.kitId === l.productId).map((c) => ({ line: l, productId: c.productId, qty: l.qtyBase.convert(c.qty) }))
  })
}

const byProduct = (moves: readonly { productId: string; qty: Quantity }[]) => {
  const total = new Map<string, Quantity>()
  for (const m of moves) total.set(m.productId, (total.get(m.productId) ?? Quantity.zero()).plus(m.qty))
  return total
}

/** Stock side of a sale or order at the main location, through the inventory context. */
export const makeSaleStock = (tx: Tx): SalesPorts['stock'] => ({
  async issue(saleId, lines) {
    const moves = (await physical(tx, lines)).map((m) => ({ saleItemId: m.line.saleItemId, productId: m.productId, qty: m.qty }))
    if (!moves.length) return

    const ports = makeReservationPorts(tx)
    const location = await ports.repo.defaultLocation()
    const balances = await ports.repo.lockBalances(moves.map((m) => m.productId), location)
    // INV4: the sale cannot take what others reserved; checked per product for the whole sale, under the lock.
    for (const [productId, qty] of byProduct(moves)) {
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
  },

  async reserveOrder(orderId, lines, expiresAt) {
    const needed = byProduct(await physical(tx, lines))
    const ports = makeReservationPorts(tx)
    // In product order, like every balance lock (§4.1).
    for (const productId of [...needed.keys()].sort()) {
      await reserveStock(ports, { productId, qty: needed.get(productId)!, sourceType: 'sales_order', sourceId: orderId, expiresAt })
    }
  },

  async closeOrderReservations(orderId, status) {
    const rows = await tx.select({ id: stockReservations.id }).from(stockReservations).where(and(
      eq(stockReservations.tenantId, tenant), eq(stockReservations.sourceType, 'sales_order'), eq(stockReservations.sourceId, orderId),
      eq(stockReservations.status, 'active')
    ))
    const ports = makeReservationPorts(tx)
    for (const r of rows) await (status === 'consumed' ? consumeReservation : releaseReservation)(ports, r.id)
  }
})
