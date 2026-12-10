import { and, eq, inArray, sql } from 'drizzle-orm'

import { assertAvailable, consumeReservation, issue, makeReservationPorts, receive, releaseReservation, reserveStock } from '../../inventory'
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
  },

  async giveBack(sale, line, alreadyBase, qtyBase, ref) {
    // The line's allocations, most recent layer first; a kit line holds one group per component.
    const rows = await tx.execute<{ product_id: string; qty: string; cost_unit: string }>(sql`
      select a.product_id, a.qty::text, a.cost_unit::text
      from public.sale_cost_allocations a join public.stock_cost_layers l on l.id = a.layer_id
      where a.tenant_id = ${tenant} and a.sale_item_id = ${line.id}
      order by l.layer_date desc, l.fifo_order desc`)
    const ports = makeReservationPorts(tx)
    const balances = await ports.repo.lockBalances(rows.map((r) => r.product_id), sale.locationId)
    for (const [productId, sold] of byProduct(rows.map((r) => ({ productId: r.product_id, qty: Quantity.of(r.qty) })))) {
      // Component units in proportion to the line's base units (1 for a stock item).
      const share = (q: Quantity) => Quantity.of(sold.toBig().times(q.toBig()).div(line.qtyBase.toBig()).round(3).toString())
      let skip = share(alreadyBase)
      let take = share(qtyBase)
      for (const r of rows.filter((x) => x.product_id === productId)) {
        if (take.isZero()) break
        let qty = Quantity.of(r.qty)
        const skipped = skip.lessThan(qty) ? skip : qty
        skip = skip.minus(skipped)
        qty = qty.minus(skipped)
        const chunk = take.lessThan(qty) ? take : qty
        if (chunk.isZero()) continue
        take = take.minus(chunk)
        await receive(ports, balances.get(productId)!, sale.locationId, chunk, r.cost_unit, ref, { source: 'return' })
      }
    }
  }
})
