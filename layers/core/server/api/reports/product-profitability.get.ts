import { productProfitabilitySchema } from '../../../../../shared/schemas/reports'
import { productProfitability } from '../../contexts/reports'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// R3 profitability by product (F7-T7): owner-only (reports.costs), filtered and paginated in SQL.
export default defineApiHandler({ permission: 'reports.costs', query: productProfitabilitySchema }, ({ query, uow }) =>
  uow.run((tx) => productProfitability(tx, query)))
