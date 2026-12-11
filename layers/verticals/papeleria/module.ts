import { defineModule } from '../../core/server/shared/modules/defineModule'

// Stationery vertical (school lists and supplies): menu, pages, pap_* tables and API (F8-T10). Its routes check the
// school_* permissions; the menu keeps the permissions each entry had before.
export default defineModule({
  id: 'papeleria',
  name: 'Papelería escolar',
  kind: 'vertical',
  menu: [
    { to: '/utiles', label: 'Útiles', hint: 'Pedidos escolares inteligentes', group: 'operation', order: 30, permission: 'products.view' },
    { to: '/stock-ai', label: 'Compra Escolar', hint: 'Reporte de compra urgente por stock', group: 'operation', order: 80, permission: 'purchases.register' },
    { to: '/school-lists', label: 'Listas Escolares', hint: 'Colegios, grados y útiles', group: 'management', order: 70, permission: 'settings.manage' }
  ],
  routes: { api: ['/api/school', '/api/reports/school-restock'], pages: ['/utiles', '/stock-ai', '/school-lists'] }
})
