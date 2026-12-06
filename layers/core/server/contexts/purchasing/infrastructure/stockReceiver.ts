import { makeInventoryPorts, receive } from '../../inventory'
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
  }
})
