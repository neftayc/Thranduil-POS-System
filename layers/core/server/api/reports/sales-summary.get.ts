import { reportRangeSchema } from '../../../../../shared/schemas/reports'
import { salesSummary } from '../../contexts/reports'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// R8 summary of the POS (F7-T5).
export default defineApiHandler({ permission: 'reports.sales', query: reportRangeSchema }, ({ query, uow }) =>
  uow.run((tx) => salesSummary(tx, query)))
