import { defineModule } from '../../core/server/shared/modules/defineModule'

// Sales agent (Yachay): menu, pages and API (F8-T7). The connector routes check the module themselves (http/agent.ts).
export default defineModule({
  id: 'agent',
  name: 'Agente de ventas',
  kind: 'module',
  menu: [
    { to: '/ventas-por-confirmar', label: 'Ventas por confirmar', hint: 'Revisa lo que dejó el agente de voz', group: 'operation', order: 90, permission: 'sales.approve' }
  ],
  routes: { api: ['/api/agent'], pages: ['/ventas-por-confirmar', '/vincular'] }
})
