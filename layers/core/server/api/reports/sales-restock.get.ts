import { salesRestockSchema } from '../../../../../shared/schemas/reports'
import { salesRestock } from '../../contexts/reports'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// R5 restock by sales (F7-T9): exposes purchase costs, so purchases.register (owner and manager, F0).
export default defineApiHandler({ permission: 'purchases.register', query: salesRestockSchema }, ({ query, uow }) =>
  uow.run((tx) => salesRestock(tx, query)))
