import { defineModule } from './shared/modules/defineModule'

// Manifest of the core (F8-T2): always on; its menu entries are the base of every business.
export default defineModule({
  id: 'core',
  name: 'Núcleo',
  kind: 'core',
  menu: [
    { to: '/', label: 'Dashboard', hint: 'Resumen del negocio', order: 10 },
    { to: '/sales', label: 'Caja', hint: 'Venta directa en caja', order: 20, permission: 'sales.register' },
    { to: '/purchases', label: 'Compras', hint: 'Ingreso de mercadería', order: 30, permission: 'purchases.register' },
    { to: '/inventory', label: 'Inventario', hint: 'Control de stock', order: 40, permission: 'inventory.count' },
    { to: '/products', label: 'Productos', hint: 'Catálogo y precios', order: 60, permission: 'products.view' },
    { to: '/product-profitability', label: 'Rentabilidad por producto', hint: 'Compras y ventas por producto', group: 'reports', order: 70, permission: 'reports.costs' },
    { to: '/financial-summary', label: 'Resumen financiero', hint: 'Totales de compras, ventas y ganancia', group: 'reports', order: 71, permission: 'reports.costs' },
    { to: '/executive-profitability', label: 'Reporte ejecutivo', hint: 'Semanas, meses, años y total', group: 'reports', order: 72, permission: 'reports.costs' },
    { to: '/customers', label: 'Clientes', hint: 'Base comercial', group: 'maintenance', order: 80, permission: 'customers.edit' },
    { to: '/suppliers', label: 'Proveedores', hint: 'Contactos de compra', group: 'maintenance', order: 81, permission: 'products.view' },
    { to: '/pricing', label: 'Reglas de venta', hint: 'Mayorista y promociones', group: 'maintenance', order: 82, permission: 'pricing.edit' },
    { to: '/maintenance', label: 'Configuración general', hint: 'Variables globales', group: 'maintenance', order: 83, permission: 'settings.manage' },
    { to: '/users', label: 'Administración de usuarios', hint: 'Roles y accesos', order: 90, permission: 'users.manage' }
  ]
})
