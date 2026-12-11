import { orderIdSchema, payOrderSchema } from '../../../../../../../shared/schemas/sales'
import { makeSalesPorts, payOrder } from '../../../../contexts/sales'
import { ValidationError } from '../../../../shared/domain/errors'
import { defineApiHandler } from '../../../../shared/http/defineApiHandler'

// Charges an order at its frozen prices (replaces pay_sales_order, F6-T7). Paying twice returns the same sale.
export default defineApiHandler({ permission: 'sales.register', body: payOrderSchema }, async ({ event, body, user, permissions, tenantId, uow }) => {
  const orderId = orderIdSchema.safeParse(event.context.params?.id)
  if (!orderId.success) throw new ValidationError()
  const sale = await uow.run((tx) => payOrder(makeSalesPorts(tx, tenantId), {
    orderId: orderId.data, userId: user.id, can: { approve: permissions.has('sales.approve') }, paymentMethod: body.payment_method
  }))
  return { ok: true as const, saleId: sale.id }
})
