import { cancelOrderSchema, orderIdSchema } from '../../../../../../../shared/schemas/sales'
import { cancelOrder, makeSalesPorts } from '../../../../contexts/sales'
import { ValidationError } from '../../../../shared/domain/errors'
import { defineApiHandler } from '../../../../shared/http/defineApiHandler'

// Cancels an open order with a reason and releases its stock (replaces delete, F6-T7): the order stays as history.
export default defineApiHandler({ permission: 'sales.register', body: cancelOrderSchema }, async ({ event, body, tenantId, uow }) => {
  const orderId = orderIdSchema.safeParse(event.context.params?.id)
  if (!orderId.success) throw new ValidationError()
  await uow.run((tx) => cancelOrder(makeSalesPorts(tx, tenantId), { orderId: orderId.data, reason: body.reason }))
  return { ok: true as const }
})
