import { periodRangeSchema } from '../../../../../shared/schemas/reports'
import { financialSummary } from '../../contexts/reports'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// R2 financial summary (F7-T6): owner-only (reports.costs), by date range or a fixed period during D53's transition.
export default defineApiHandler({ permission: 'reports.costs', query: periodRangeSchema }, ({ query, uow }) =>
  uow.run((tx) => financialSummary(tx, query)))
