// F9-T8: characterization of the purchases screen (money and stock) before splitting pages/purchases.vue.
// Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test purchases
// The purchases it registers stay (the screen has no delete); their invoice starts with E2E-C-.
import { expect, test, type Page } from '@playwright/test'

import { db, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const TENANT = '00000000-0000-0000-0000-000000000001'
const invoice = `E2E-C-${Date.now().toString(36).toUpperCase()}`
let addedConversion: string | null = null

type Product = { id: string; name: string; unit: string }

const pickProducts = async () => {
  const { data, error } = await db.from('products').select('id, name, unit, product_unit_conversions(unit_name, factor_to_base, is_active)')
    .eq('tenant_id', TENANT).eq('active', true).eq('item_kind', 'stock_item').order('sku').limit(20)
  if (error) throw error
  const withPack = data.find((p) => p.product_unit_conversions.some((c) => c.is_active && Number(c.factor_to_base) > 1))
  const loose = data.find((p) => p !== withPack)!
  if (withPack) {
    const pack = withPack.product_unit_conversions.find((c) => c.is_active && Number(c.factor_to_base) > 1)!
    return { packed: withPack as Product, loose: loose as Product, pack: { unit: pack.unit_name, factor: Number(pack.factor_to_base) } }
  }
  // The E2E baseline has no presentations: one is added to the first product and removed at the end.
  const packed = data[0]!
  const { data: added, error: addError } = await db.from('product_unit_conversions')
    .insert({ tenant_id: TENANT, product_id: packed.id, unit_name: 'caja', factor_to_base: 12 }).select('id').single()
  if (addError) throw addError
  addedConversion = added.id
  return { packed: packed as Product, loose: data[1] as Product, pack: { unit: 'caja', factor: 12 } }
}

test.afterAll(async () => {
  if (addedConversion) await db.from('product_unit_conversions').delete().eq('id', addedConversion)
})

const stock = async (productId: string) => {
  const { data, error } = await db.from('products').select('stock_on_hand').eq('id', productId).single()
  if (error) throw error
  return Number(data.stock_on_hand)
}

const purchasesByInvoice = async () => {
  const { data, error } = await db.from('purchases')
    .select('id, total_cost, purchase_items(id, product_id, unit_name, qty, qty_uom, factor_to_base, cost_unit, cost_unit_uom, total_cost)')
    .eq('tenant_id', TENANT).eq('invoice_no', invoice)
  if (error) throw error
  return data
}

const entries = async (purchaseId: string, productId: string) => {
  const [movements, layers] = await Promise.all([
    db.from('stock_movements').select('movement_type, qty, cost_unit').eq('ref_id', purchaseId).eq('product_id', productId).order('created_at'),
    db.from('stock_cost_layers').select('qty_in, qty_remaining, cost_unit').eq('purchase_id', purchaseId).eq('product_id', productId)
  ])
  if (movements.error) throw movements.error
  if (layers.error) throw layers.error
  return { movements: movements.data, layers: layers.data.filter((l) => Number(l.qty_remaining) > 0) }
}

const openPurchases = async (page: Page) => {
  await signIn(page, 'owner')
  await page.goto('/purchases')
  await expect(page.getByRole('heading', { name: 'Historial de Compras' })).toBeVisible()
  await page.waitForLoadState('networkidle')
}

const fillLine = async (page: Page, index: number, product: Product, qty: string, cost: string) => {
  const line = page.locator('section').filter({ hasText: 'Registrar Compra' }).locator('tbody tr').nth(index)
  await line.locator('select').first().selectOption({ label: product.name })
  await line.locator('select').nth(1).selectOption(product.unit)
  await line.locator('input[type=number]').first().fill(qty)
  await line.locator('input[type=number]').nth(1).fill(cost)
}

const historyRow = (page: Page) => page.locator('tbody tr').filter({ hasText: invoice })

test('compra: total, stock y capa al costo; doble clic en «Confirmar Compra» registra una sola', async ({ page }) => {
  const { packed, loose } = await pickProducts()
  const before = { packed: await stock(packed.id), loose: await stock(loose.id) }
  await openPurchases(page)

  await page.getByRole('button', { name: 'Nueva compra' }).click()
  await expect(page.getByRole('heading', { name: 'Registrar Compra' })).toBeVisible()
  await page.getByPlaceholder('Ej: F001-00045').fill(invoice)
  await fillLine(page, 0, packed, '2', '1.50')
  await page.getByRole('button', { name: 'Agregar línea' }).click()
  await fillLine(page, 1, loose, '3', '0.80')
  await expect(page.getByText('S/\u00A05.40').first()).toBeVisible()

  await page.getByRole('button', { name: 'Confirmar Compra' }).dblclick()
  // The modal closes; today the reload right after clears the «Compra registrada correctamente.» message.
  await expect(page.getByRole('heading', { name: 'Registrar Compra' })).toHaveCount(0)
  await expect(historyRow(page)).toHaveCount(1)
  await expect(historyRow(page)).toContainText('2 productos')
  await expect(historyRow(page)).toContainText('S/\u00A05.40')

  const purchases = await purchasesByInvoice()
  expect(purchases).toHaveLength(1)
  const purchase = purchases[0]!
  expect(Number(purchase.total_cost)).toBe(5.4)
  expect(await stock(packed.id)).toBe(before.packed + 2)
  expect(await stock(loose.id)).toBe(before.loose + 3)

  const packedEntry = await entries(purchase.id, packed.id)
  expect(packedEntry.movements.map((m) => [m.movement_type, Number(m.qty), Number(m.cost_unit)])).toEqual([['purchase', 2, 1.5]])
  expect(packedEntry.layers.map((l) => [Number(l.qty_in), Number(l.cost_unit)])).toEqual([[2, 1.5]])
  const looseEntry = await entries(purchase.id, loose.id)
  expect(looseEntry.movements.map((m) => [m.movement_type, Number(m.qty), Number(m.cost_unit)])).toEqual([['purchase', 3, 0.8]])
  expect(looseEntry.layers.map((l) => [Number(l.qty_in), Number(l.cost_unit)])).toEqual([[3, 0.8]])
})

test('corregir detalle: cambiar la unidad a la presentación reingresa el stock al nuevo factor', async ({ page }) => {
  const { packed, pack } = await pickProducts()
  const [purchase] = await purchasesByInvoice()
  expect(purchase).toBeDefined()
  const line = purchase!.purchase_items.find((i) => i.product_id === packed.id)!
  const before = await stock(packed.id)
  await openPurchases(page)

  await historyRow(page).getByTitle('Ver detalles').click()
  await expect(page.getByRole('heading', { name: 'Detalles de Compra' })).toBeVisible()
  await page.getByRole('button', { name: 'Editar detalle' }).click()
  const detail = page.locator('tbody tr').filter({ hasText: packed.name })
  await detail.locator('select').selectOption(pack.unit)
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByText('Detalle de compra actualizado.')).toBeVisible()

  const [corrected] = await purchasesByInvoice()
  const item = corrected!.purchase_items.find((i) => i.id === line.id)!
  expect(item.unit_name).toBe(pack.unit)
  expect(Number(item.qty_uom)).toBe(2)
  expect(Number(item.qty)).toBe(2 * pack.factor)
  expect(Number(item.cost_unit_uom)).toBe(1.5)
  expect(Number(corrected!.total_cost)).toBe(5.4)
  // The entry at the old unit is reversed and entered again at the presentation's factor.
  expect(await stock(packed.id)).toBe(before - 2 + 2 * pack.factor)
  const { layers } = await entries(corrected!.id, packed.id)
  expect(layers.map((l) => Number(l.qty_in))).toEqual([2 * pack.factor])
  expect(Number(layers[0]!.cost_unit)).toBeCloseTo(1.5 / pack.factor, 4)
})

test('cajero: /purchases lo devuelve al inicio (purchases.register)', async ({ page }) => {
  await signIn(page, 'cashier')
  await page.goto('/purchases')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'Historial de Compras' })).toHaveCount(0)
})
