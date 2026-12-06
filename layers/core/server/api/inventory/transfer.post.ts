import { transferStockSchema } from '../../../../../shared/schemas/inventory'
import { makeTransferPorts, transferStock } from '../../contexts/inventory'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Moves stock between two locations of the business (F5-T11). No screen while each business has one location.
export default defineApiHandler({ permission: 'inventory.apply', body: transferStockSchema }, async ({ body, uow }) =>
  uow.run((tx) => transferStock(makeTransferPorts(tx), {
    productId: body.product_id, from: body.from_location_id, to: body.to_location_id, qty: body.qty
  })))
