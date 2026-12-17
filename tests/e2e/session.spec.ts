// F1-T16: the session store loads /api/auth/me once per page load, and the menu depends on permissions.
import { expect, test } from '@playwright/test'

import { signIn, type Role } from './helpers'

const MENU: Record<Role, { visible: string[]; hidden: string[] }> = {
  owner: { visible: ['Caja', 'Compra escolar', 'Rentabilidad por producto', 'Administración de usuarios', 'Configuración general', 'Combos'], hidden: [] },
  manager: { visible: ['Caja', 'Compra escolar', 'Ventas por confirmar', 'Clientes'], hidden: ['Rentabilidad por producto', 'Administración de usuarios', 'Configuración general'] },
  cashier: { visible: ['Caja', 'Inventario', 'Clientes', 'Útiles'], hidden: ['Compras', 'Compra escolar', 'Ventas por confirmar', 'Rentabilidad por producto', 'Administración de usuarios', 'Combos'] }
}

for (const role of Object.keys(MENU) as Role[]) {
  test(`${role}: una sola llamada a /api/auth/me por carga y menú según permisos`, async ({ page }) => {
    await signIn(page, role)
    let calls = 0
    page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/auth/me') calls++ })

    await page.goto('/')
    await page.waitForLoadState('networkidle')
    const nav = page.getByRole('navigation', { name: 'Menú principal' })
    // Client-side navigations reuse the store: no new call.
    for (const label of ['Caja', 'Inventario']) {
      await nav.getByRole('link', { name: label, exact: true }).click()
      await page.waitForLoadState('networkidle')
    }
    expect(calls).toBe(1)

    for (const group of await nav.locator('details').all()) {
      if (await group.getAttribute('open') === null) await group.locator('summary').click()
    }

    for (const label of MENU[role].visible) await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible()
    for (const label of MENU[role].hidden) await expect(nav.getByRole('link', { name: label, exact: true })).toHaveCount(0)

    if (role === 'owner') {
      await expect(nav.locator(':scope > ul > li > a, :scope > ul > li > details > summary')).toHaveText([
        'Dashboard', 'Caja', 'Compras', 'Inventario', 'Ventas por confirmar', 'Productos', 'Reportes',
        'Mantenimiento', 'Administración de usuarios', 'Papelería'
      ])
      const stationery = nav.locator('details').filter({ has: page.locator('summary', { hasText: 'Papelería' }) })
      await expect(stationery.getByRole('link')).toHaveText(['Útiles', 'Listas escolares', 'Compra escolar', 'Combos'])
      await expect(nav.getByRole('link', { name: 'Compras', exact: true })).toHaveCount(1)
    }
  })
}
