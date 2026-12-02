// F1-T16: the session store loads /api/auth/me once per page load, and the menu depends on permissions.
import { expect, test } from '@playwright/test'

import { signIn, type Role } from './helpers'

const MENU: Record<Role, { visible: string[]; hidden: string[] }> = {
  owner: { visible: ['Caja y TPV', 'Compra Escolar', 'Rentabilidad', 'Usuarios', 'Mantenimiento'], hidden: [] },
  manager: { visible: ['Caja y TPV', 'Compra Escolar', 'Ventas por confirmar'], hidden: ['Rentabilidad', 'Usuarios', 'Mantenimiento'] },
  cashier: { visible: ['Caja y TPV', 'Inventario'], hidden: ['Compra Escolar', 'Ventas por confirmar', 'Rentabilidad', 'Usuarios'] }
}

for (const role of Object.keys(MENU) as Role[]) {
  test(`${role}: una sola llamada a /api/auth/me por carga y menú según permisos`, async ({ page }) => {
    await signIn(page, role)
    let calls = 0
    page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/auth/me') calls++ })

    await page.goto('/')
    await page.waitForLoadState('networkidle')
    // Client-side navigations reuse the store: no new call.
    for (const label of ['Caja y TPV', 'Inventario']) {
      await page.getByRole('link', { name: label }).first().click()
      await page.waitForLoadState('networkidle')
    }
    expect(calls).toBe(1)

    for (const label of MENU[role].visible) await expect(page.getByRole('link', { name: label }).first()).toBeVisible()
    for (const label of MENU[role].hidden) await expect(page.getByRole('link', { name: label })).toHaveCount(0)
  })
}
