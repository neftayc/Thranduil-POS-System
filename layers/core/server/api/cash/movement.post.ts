import { cashMovementSchema } from '../../../../../shared/schemas/sales'
import { makeCashPorts, recordCashMovement } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

export default defineApiHandler({ permission: 'cash.operate', body: cashMovementSchema }, async ({ body, tenantId, uow }) => {
  await uow.run((tx) => recordCashMovement(makeCashPorts(tx, tenantId), body))
  return { ok: true as const }
})
