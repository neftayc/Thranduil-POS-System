import { periodRangeSchema } from '../../../../../shared/schemas/reports'
import { executiveProfitability } from '../../contexts/reports'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// R4 executive report (F7-T8): owner-only (reports.costs), computed in SQL in one pass.
export default defineApiHandler({ permission: 'reports.costs', query: periodRangeSchema }, ({ query, uow }) =>
  uow.run((tx) => executiveProfitability(tx, query)))
