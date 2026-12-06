import { correctPurchaseSchema } from '../../../../../shared/schemas/purchasing'
import { correctPurchase, makePurchasingPorts } from '../../contexts/purchasing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Corrects purchase lines whose entry was not consumed, keeping stock, FIFO and cost consistent (F5-T8, D58).
export default defineApiHandler({ permission: 'purchases.register', body: correctPurchaseSchema }, async ({ body, tenantId, uow }) =>
  uow.run((tx) => correctPurchase(makePurchasingPorts(tx, tenantId), {
    purchaseId: body.purchase_id,
    items: body.items.map((i) => ({ id: i.id, unitName: i.unit_name, qty: i.qty, unitCost: i.cost_unit }))
  })))
