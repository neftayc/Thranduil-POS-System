import { salesPage } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Data of the sales page (F6-T12).
export default defineApiHandler({ permission: 'sales.register' }, ({ uow }) => uow.run(salesPage))
