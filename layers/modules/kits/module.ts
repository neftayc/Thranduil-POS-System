import { defineModule } from '../../core/server/shared/modules/defineModule'

// Combo planner (D50): drafts per user in kit_workspaces; a planned combo becomes a kit product through the core's
// saveProduct, which keeps the composition and the stock (F8-T9).
export default defineModule({
  id: 'kits',
  name: 'Combos',
  kind: 'module',
  menu: [
    { to: '/combos', label: 'Combos', hint: 'Planifica combos por stock', group: 'stationery', order: 103, permission: 'kits.plan' }
  ],
  routes: { api: ['/api/combos'], pages: ['/combos'] }
})
