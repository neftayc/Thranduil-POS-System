import { saleIdSchema, registerReturnSchema } from '../../../../../../shared/schemas/sales'
import { makeSalesPorts, registerReturn } from '../../../contexts/sales'
import { ValidationError } from '../../../shared/domain/errors'
import { defineApiHandler } from '../../../shared/http/defineApiHandler'

// Registers a partial or total return with a D001 number (F6-T9); idempotent by client_request_id.
export default defineApiHandler({ permission: 'returns.register', body: registerReturnSchema }, async ({ event, body, tenantId, uow }) => {
  const saleId = saleIdSchema.safeParse(event.context.params?.id)
  if (!saleId.success) throw new ValidationError()
  const r = await uow.run((tx) => registerReturn(makeSalesPorts(tx, tenantId), {
    saleId: saleId.data, reason: body.reason, refundMethod: body.refund_method, clientRequestId: body.client_request_id,
    lines: body.items.map((i) => ({ saleItemId: i.sale_item_id, qty: i.qty }))
  }))
  return { ok: true as const, returnId: r.id }
})
