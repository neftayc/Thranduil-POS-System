import { registerSaleSchema } from '../../../../../shared/schemas/sales'
import { makeSalesPorts, registerSale } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Registers a sale (replaces create_sale, F6-T5): sales.register, idempotent by client_request_id.
export default defineApiHandler({ permission: 'sales.register', body: registerSaleSchema }, async ({ body, user, permissions, tenantId, uow }) => {
  const sale = await uow.run((tx) => registerSale(makeSalesPorts(tx, tenantId), {
    userId: user.id,
    can: { adjust: permissions.has('sales.manual_discount'), onBehalf: permissions.has('sales.on_behalf'), approve: permissions.has('sales.approve') },
    clientRequestId: body.client_request_id,
    customerId: body.customer_id,
    soldBy: body.sold_by,
    approvedBy: body.approved_by,
    paymentMethod: body.payment_method,
    payments: body.payments,
    lines: body.items
  }))
  return { saleId: sale.id, series: sale.series, number: sale.number }
})
