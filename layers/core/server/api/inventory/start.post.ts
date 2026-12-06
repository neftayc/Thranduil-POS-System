import { startCountSchema } from '../../../../../shared/schemas/inventory'
import { makeCountPorts, startCount } from '../../contexts/inventory'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Opens the count session of the main location, or returns the open one (F5-T9).
export default defineApiHandler({ permission: 'inventory.count', body: startCountSchema }, async ({ body, tenantId, uow }) =>
  uow.run((tx) => startCount(makeCountPorts(tx, tenantId), body.notes)))
