import { defineModule } from '../../core/server/shared/modules/defineModule'

// Stationery vertical (school lists and supplies): menu, pages, pap_* tables and API (F8-T10). Its routes check the
// school_* permissions; the list editor page and its menu entry use school_lists.edit (owner and manager).
export default defineModule({
  id: 'papeleria',
  name: 'Papelería escolar',
  kind: 'vertical',
  menu: [
    { to: '/utiles', label: 'Útiles', hint: 'Pedidos escolares inteligentes', group: 'stationery', order: 100, permission: 'products.view' },
    { to: '/school-lists', label: 'Listas escolares', hint: 'Colegios, grados y útiles', group: 'stationery', order: 101, permission: 'school_lists.edit' },
    { to: '/stock-ai', label: 'Compra escolar', hint: 'Reporte de compra urgente por stock', group: 'stationery', order: 102, permission: 'purchases.register' }
  ],
  routes: { api: ['/api/school', '/api/utiles', '/api/reports/school-restock'], pages: ['/utiles', '/stock-ai', '/school-lists'] }
})
