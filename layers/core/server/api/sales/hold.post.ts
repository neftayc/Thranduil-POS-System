import { createOrderSchema } from '../../../../../shared/schemas/sales'
import { createOrder, makeSalesPorts } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Saves an order (replaces create_sales_order, F6-T7): frozen prices, P001 code and stock reserved until it expires.
export default defineApiHandler({ permission: 'sales.register', body: createOrderSchema }, async ({ body, permissions, tenantId, uow }) => {
  const order = await uow.run((tx) => createOrder(makeSalesPorts(tx, tenantId), {
    canAdjust: permissions.has('sales.manual_discount'), customerId: body.customer_id, paymentMethod: body.payment_method,
    notes: body.notes, lines: body.items
  }))
  return { ok: true as const, orderId: order.id, code: order.code }
})
