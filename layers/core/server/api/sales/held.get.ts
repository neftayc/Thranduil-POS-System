import { heldOrders } from '../../contexts/sales'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Open orders of the sales page (F6-T12).
export default defineApiHandler({ permission: 'sales.register' }, ({ uow }) => uow.run(heldOrders))
