// F9-T11: characterization of the inventory count (stock and permissions) before splitting pages/inventory.vue.
// Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test inventory
// The count lines, movements and layers it creates stay (the screen has no undo).
// Transfers between locations (F5-T11) have no screen: each business has one location in the UI.
import { expect, test, type Page } from '@playwright/test'

import { db, signIn, type Role } from './helpers'

test.describe.configure({ mode: 'serial' })

const TENANT = '00000000-0000-0000-0000-000000000001'
const REASON = 'Diferencia por conteo físico'

type Product = { id: string; sku: string; name: string }
let product: Product
let before: number

const stock = async (productId: string) => {
  const { data, error } = await db.from('products').select('stock_on_hand').eq('id', productId).single()
  if (error) throw error
  return Number(data.stock_on_hand)
}

const openSession = async () => {
  const { data, error } = await db.from('inventory_count_sessions').select('id').eq('tenant_id', TENANT).eq('status', 'open')
  if (error) throw error
  return data
}

const countLines = async (sessionId: string) => {
  const { data, error } = await db.from('inventory_count_items').select('counted, delta_qty, applied')
    .eq('session_id', sessionId).eq('product_id', product.id)
  if (error) throw error
  return data
}

const movements = async (sessionId: string) => {
  const { data, error } = await db.from('stock_movements').select('movement_type, qty')
    .eq('ref_id', sessionId).eq('product_id', product.id)
  if (error) throw error
  return data.map((m) => [m.movement_type, Number(m.qty)])
}

const openInventory = async (page: Page, role: Role) => {
  await signIn(page, role)
  await page.goto('/inventory')
  await expect(page.getByRole('heading', { name: 'Sesión de conteo' })).toBeVisible()
  await page.waitForLoadState('networkidle')
}

const row = (page: Page) => page.locator('tbody tr').filter({ has: page.getByRole('cell', { name: product.sku, exact: true }) })

// Counts the product at its stock + 2 (below the reconfirm threshold) with a preset reason.
const countProduct = async (page: Page) => {
  await row(page).locator('input[type=number]').first().fill(String(before + 2))
  await row(page).locator('select').selectOption(REASON)
  await expect(row(page)).toContainText('+2')
  await expect(page.getByText('Pendientes: 1', { exact: true })).toBeVisible()
}

test.beforeAll(async () => {
  const sessions = await openSession()
  const counted = sessions.length
    ? (await db.from('inventory_count_items').select('product_id').eq('session_id', sessions[0]!.id)).data!.map((i) => i.product_id)
    : []
  const { data, error } = await db.from('products').select('id, sku, name')
    .eq('tenant_id', TENANT).eq('active', true).eq('item_kind', 'stock_item').order('sku').limit(20)
  if (error) throw error
  product = data.find((p) => !counted.includes(p.id))!
  before = await stock(product.id)
})

test('cajero: inicia el conteo y registra lo contado, pero no puede aplicar (inventory.apply)', async ({ page }) => {
  await openInventory(page, 'cashier')
  const start = page.getByRole('button', { name: 'Iniciar sesión' })
  if (await start.isVisible()) {
    await start.click()
    await expect(page.getByText(/Sesión iniciada: CNT-/)).toBeVisible()
  }
  const [session] = await openSession()
  expect(session).toBeDefined()
  await expect(page.getByText('Registra el conteo. Un encargado o el dueño aplica los ajustes y cierra la sesión.')).toBeVisible()

  await countProduct(page)
  await expect(page.getByRole('button', { name: /^Aplicar/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toHaveCount(0)

  // Calling the route directly is refused: the count stays in the screen until a manager applies it.
  const res = await page.request.post('/api/inventory/apply', {
    data: { session_id: session!.id, product_id: product.id, stock_final: String(before + 2), system_qty_at_count: String(before), non_sellable: '0', reason: REASON, reconfirmed: false, active: true }
  })
  expect(res.status()).toBe(403)
  expect(await stock(product.id)).toBe(before)
  expect(await countLines(session!.id)).toEqual([])
})

test('dueño: aplicar el conteo deja el stock contado con un solo movimiento, aunque se repita', async ({ page }) => {
  const [session] = await openSession()
  await openInventory(page, 'owner')
  await countProduct(page)

  await row(page).getByRole('button', { name: 'Aplicar', exact: true }).dblclick()
  await expect(page.getByText(`Ajuste aplicado: ${product.name}`)).toBeVisible()
  await expect(page.getByText('Pendientes: 0', { exact: true })).toBeVisible()
  await expect(row(page).getByRole('button', { name: 'Aplicar', exact: true })).toBeDisabled()

  expect(await stock(product.id)).toBe(before + 2)
  expect(await movements(session!.id)).toEqual([['adjustment_in', 2]])
  const lines = await countLines(session!.id)
  expect(lines.map((l) => [Number(l.counted), Number(l.delta_qty), l.applied])).toEqual([[before + 2, 2, true]])

  // A retried request finds its line applied and does not move the stock again.
  const res = await page.request.post('/api/inventory/apply', {
    data: { session_id: session!.id, product_id: product.id, stock_final: String(before + 2), system_qty_at_count: String(before), non_sellable: '0', reason: REASON, reconfirmed: false, active: true }
  })
  expect(res.status()).toBe(200)
  expect((await res.json()).changed).toBe(false)
  expect(await stock(product.id)).toBe(before + 2)
  expect(await movements(session!.id)).toEqual([['adjustment_in', 2]])
})
