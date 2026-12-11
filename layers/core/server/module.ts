import { defineModule } from './shared/modules/defineModule'

// Manifest of the core (F8-T2): always on; its menu entries are the base of every business.
export default defineModule({
  id: 'core',
  name: 'Núcleo',
  kind: 'core',
  menu: [
    { to: '/', label: 'Dashboard', hint: 'Resumen del negocio', group: 'operation', order: 10 },
    { to: '/sales', label: 'Caja y TPV', hint: 'Venta directa en caja', group: 'operation', order: 20, permission: 'sales.register' },
    { to: '/purchases', label: 'Compras', hint: 'Ingreso de mercaderia', group: 'operation', order: 50, permission: 'purchases.register' },
    { to: '/inventory', label: 'Inventario', hint: 'Control de stock', group: 'operation', order: 60, permission: 'inventory.count' },
    { to: '/products', label: 'Productos', hint: 'Catalogo y precios', group: 'operation', order: 70, permission: 'products.view' },
    { to: '/customers', label: 'Clientes', hint: 'Base comercial', group: 'management', order: 10, permission: 'customers.edit' },
    { to: '/suppliers', label: 'Proveedores', hint: 'Contactos de compra', group: 'management', order: 20, permission: 'products.view' },
    { to: '/product-profitability', label: 'Rentabilidad', hint: 'Compras y ventas por producto', group: 'management', order: 30, permission: 'reports.costs' },
    { to: '/financial-summary', label: 'Resumen financiero', hint: 'Totales de compras, ventas y ganancia', group: 'management', order: 40, permission: 'reports.costs' },
    { to: '/executive-profitability', label: 'Reporte ejecutivo', hint: 'Semanas, meses, anos y total', group: 'management', order: 50, permission: 'reports.costs' },
    { to: '/pricing', label: 'Reglas de venta', hint: 'Mayorista y promos', group: 'management', order: 60, permission: 'pricing.edit' },
    { to: '/maintenance', label: 'Mantenimiento', hint: 'Variables globales', group: 'management', order: 80, permission: 'settings.manage' },
    { to: '/users', label: 'Usuarios', hint: 'Roles y accesos', group: 'management', order: 90, permission: 'users.manage' }
  ]
})
