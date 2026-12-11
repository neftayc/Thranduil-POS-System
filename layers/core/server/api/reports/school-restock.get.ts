import { schoolRestockSchema } from '../../../../../shared/schemas/reports'
import { schoolRestock } from '../../contexts/reports'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// R6 school restock (F7-T10): exposes purchase costs, so purchases.register (owner and manager, F0).
export default defineApiHandler({ permission: 'purchases.register', query: schoolRestockSchema }, ({ query, uow }) =>
  uow.run((tx) => schoolRestock(tx, query)))
