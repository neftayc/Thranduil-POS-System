import { closeCountSchema } from '../../../../../shared/schemas/inventory'
import { closeCount, makeCountPorts } from '../../contexts/inventory'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Closes an open count session (F5-T9).
export default defineApiHandler({ permission: 'inventory.apply', body: closeCountSchema }, async ({ body, uow }) =>
  uow.run((tx) => closeCount(makeCountPorts(tx), body.session_id, body.notes)))
