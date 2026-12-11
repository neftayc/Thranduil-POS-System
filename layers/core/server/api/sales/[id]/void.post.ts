import { saleIdSchema, voidSaleSchema } from '../../../../../../shared/schemas/sales'
import { makeSalesPorts, voidSale } from '../../../contexts/sales'
import { ValidationError } from '../../../shared/domain/errors'
import { defineApiHandler } from '../../../shared/http/defineApiHandler'

// Voids a whole sale while its cash session is open and nothing was returned (F6-T9).
export default defineApiHandler({ permission: 'sales.void', body: voidSaleSchema }, async ({ event, body, tenantId, uow }) => {
  const saleId = saleIdSchema.safeParse(event.context.params?.id)
  if (!saleId.success) throw new ValidationError()
  await uow.run((tx) => voidSale(makeSalesPorts(tx, tenantId), { saleId: saleId.data, reason: body.reason }))
  return { ok: true as const }
})
