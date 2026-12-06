import { inventoryPage } from '../../contexts/inventory'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Data of the inventory page: products, the open count and its lines (F5-T14).
export default defineApiHandler({ permission: 'inventory.count' }, ({ uow }) => uow.run(inventoryPage))
