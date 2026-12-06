import { registerPurchaseSchema } from '../../../../../shared/schemas/purchasing'
import { makePurchasingPorts, registerPurchase } from '../../contexts/purchasing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Registers a purchase (replaces create_purchase, F5-T7): purchases.register, idempotent by client_request_id.
export default defineApiHandler({ permission: 'purchases.register', body: registerPurchaseSchema }, async ({ body, tenantId, uow }) => {
  const { id } = await uow.run((tx) => registerPurchase(makePurchasingPorts(tx, tenantId), {
    clientRequestId: body.client_request_id,
    supplierId: body.supplier_id,
    invoiceNo: body.invoice_no,
    purchaseDate: body.purchase_date ? new Date(body.purchase_date) : null,
    lines: body.items.map((i) => ({ productId: i.product_id, unitName: i.unit_name, qty: i.qty, unitCost: i.cost_unit }))
  }))
  return { ok: true as const, id }
})
