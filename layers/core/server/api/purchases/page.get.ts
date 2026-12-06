import { purchasesPage } from '../../contexts/purchasing'
import { defineApiHandler } from '../../shared/http/defineApiHandler'

// Data of the purchases page (F5-T14). purchases.register, as the page itself (owner-or-manager middleware).
export default defineApiHandler({ permission: 'purchases.register' }, ({ uow }) => uow.run(purchasesPage))
