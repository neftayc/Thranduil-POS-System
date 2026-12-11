import { defineModule } from '../../core/server/shared/modules/defineModule'

// Combo planner (D50: kit composition and stock stay in the core), F8-T2: menu and pages. Its API moves here in F8-T9.
export default defineModule({
  id: 'kits',
  name: 'Combos',
  kind: 'module',
  menu: [
    { to: '/combos', label: 'Combos', hint: 'Planifica combos por stock', group: 'operation', order: 40, permission: 'products.view' }
  ],
  routes: { pages: ['/combos'] }
})
