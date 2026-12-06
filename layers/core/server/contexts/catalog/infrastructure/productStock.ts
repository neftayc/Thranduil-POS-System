import { makeInventoryPorts, receive } from '../../inventory'
import type { Tx } from '../../../shared/infrastructure/unitOfWork'
import type { ProductStockPort } from '../application/ports'

/** The product's balance through the inventory context (F5-T13): minimum stock and, on creation, the opening stock. */
export const makeProductStock = (tx: Tx): ProductStockPort => ({
  async save(productId, minStock, initial) {
    const ports = makeInventoryPorts(tx)
    const location = await ports.repo.defaultLocation()
    const balance = (await ports.repo.lockBalances([productId], location)).get(productId)!
    await ports.repo.saveMinStock(productId, location, minStock)
    if (initial) {
      await receive(ports, balance, location, initial.qty, initial.unitCost,
        { type: 'adjustment_in', refTable: 'products', refId: productId }, { source: 'adjustment' })
    }
  }
})
