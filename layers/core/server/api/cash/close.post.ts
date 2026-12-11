import { closeCashSchema } from '../../../../../shared/schemas/sales'
import { closeCashSession, makeCashPorts } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

export default defineApiHandler({ permission: 'cash.operate', body: closeCashSchema }, ({ body, tenantId, uow }) =>
  uow.run((tx) => closeCashSession(makeCashPorts(tx, tenantId), { countedAmount: body.counted_amount, notes: body.notes })))
