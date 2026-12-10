import { getCashSummary, makeCashPorts } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// The caller's open cash session with its expected cash, or null.
export default defineApiHandler({ permission: 'cash.operate' }, ({ tenantId, uow }) =>
  uow.run(async (tx) => ({ session: await getCashSummary(makeCashPorts(tx, tenantId)) })))
