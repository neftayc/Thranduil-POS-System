import { and, eq, sql } from 'drizzle-orm'

import { makeInventoryPorts, receive, reverseReceipt } from '../../inventory'
import { purchases } from '../../../shared/infrastructure/db/schema'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { StockReceiver } from '../application/ports'

/** A purchase enters stock at the main location through the inventory context (one layer and movement per line). */
export const makeStockReceiver = (tx: Tx): StockReceiver => ({
  async receivePurchase(purchaseId, layerDate, lines) {
    const ports = makeInventoryPorts(tx)
    const location = await ports.repo.defaultLocation()
    const balances = await ports.repo.lockBalances(lines.map((l) => l.productId), location)
    for (const l of lines) {
      await receive(ports, balances.get(l.productId)!, location, l.qtyBase, l.unitCostBase,
        { type: 'purchase', refTable: 'purchases', refId: purchaseId },
        { source: 'purchase', layerDate, purchaseId, purchaseItemId: l.purchaseItemId })
    }
  },

  async correctPurchase(purchaseId, lines) {
    const ports = makeInventoryPorts(tx)
    // The balances of the location the purchase entered, not the current main one.
    const [purchase] = await tx.select({ location: purchases.locationId }).from(purchases)
      .where(and(eq(purchases.tenantId, sql`public.current_tenant()`), eq(purchases.id, purchaseId)))
    const location = purchase!.location
    const balances = await ports.repo.lockBalances(lines.map((l) => l.productId), location)
    const ref = { type: 'purchase_correction' as const, refTable: 'purchases', refId: purchaseId }
    for (const l of lines) {
      const balance = balances.get(l.productId)!
      const layer = await ports.repo.lockPurchaseLayer(l.purchaseItemId)
      await reverseReceipt(ports, balance, layer, ref)
      await receive(ports, balance, location, l.qtyBase, l.unitCostBase, ref,
        { source: 'purchase', layerDate: layer!.layerDate, purchaseId, purchaseItemId: l.purchaseItemId })
    }
  }
})
