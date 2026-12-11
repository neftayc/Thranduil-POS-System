import { defineModule } from '../../core/server/shared/modules/defineModule'

// Sales agent (Yachay), F8-T2: menu and pages. Its API moves here in F8-T7.
export default defineModule({
  id: 'agent',
  name: 'Agente de ventas',
  kind: 'module',
  menu: [
    { to: '/ventas-por-confirmar', label: 'Ventas por confirmar', hint: 'Revisa lo que dejó el agente de voz', group: 'operation', order: 90, permission: 'sales.approve' }
  ],
  routes: { pages: ['/ventas-por-confirmar'] }
})
