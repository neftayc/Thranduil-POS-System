import { reportRangeSchema } from '../../../../../shared/schemas/reports'
import { dashboard } from '../../contexts/reports'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// R1 dashboard (F7-T4). Cost and margin only with reports.costs.
export default defineApiHandler({ permission: 'reports.sales', query: reportRangeSchema }, ({ query, permissions, uow }) =>
  uow.run((tx) => dashboard(tx, query, permissions.has('reports.costs'))))
