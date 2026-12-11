import { openCashSchema } from '../../../../../shared/schemas/sales'
import { makeCashPorts, openCashSession } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

export default defineApiHandler({ permission: 'cash.operate', body: openCashSchema }, ({ body, tenantId, uow }) =>
  uow.run((tx) => openCashSession(makeCashPorts(tx, tenantId), { openingAmount: body.opening_amount })))
