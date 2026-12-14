// F1-T0: POS baseline on Nuxt 3 with synthetic data and known results.
// The same scenarios must pass after the runtime/framework change (F1-T1, F1-T2).
// Tests run in order on a freshly seeded local database (see tests/e2e/global-setup.mjs).
import { expect, test } from '@playwright/test'

import { PRODUCTS, SEEDED_COST, SEEDED_REVENUE } from './fixtures/baseline.mjs'
import { db, productBySku, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const money = (n: number) => n.toFixed(2)

test('login: los tres roles entran y el menú respeta el rol', async ({ page }) => {
  await signIn(page, 'cashier')
  await expect(page.getByText('cajero@e2e.test').first()).toBeVisible()
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('link', { name: /Compra Escolar/ })).toHaveCount(0)

  await signIn(page, 'manager')
  await expect(page.getByText('encargado@e2e.test').first()).toBeVisible()

  await signIn(page, 'owner')
  await expect(page.getByText('dueno@e2e.test').first()).toBeVisible()
})

test('reporte ejecutivo: refleja las ventas y el costo FIFO sembrados', async ({ page }) => {
  await signIn(page, 'owner')
  await page.goto('/executive-profitability')
  await expect(page.getByText(`S/ ${money(SEEDED_REVENUE)}`).first()).toBeVisible()
  await expect(page.getByText(`S/ ${money(SEEDED_REVENUE - SEEDED_COST)}`).first()).toBeVisible()
})

test('venta: el cajero cobra 2 lápices por S/ 3.00 y baja el stock', async ({ page }) => {
  const before = await productBySku(PRODUCTS.pencil.sku)
  await signIn(page, 'cashier')
  await page.goto('/sales')
  const search = page.getByPlaceholder('Buscar producto por nombre o SKU...')
  await search.fill(PRODUCTS.pencil.name)
  await page.getByRole('button', { name: new RegExp(PRODUCTS.pencil.name) }).click()
  await search.fill(PRODUCTS.pencil.name)
  await page.getByRole('button', { name: new RegExp(PRODUCTS.pencil.name) }).click()
  await expect(page.getByText('S/ 3.00').first()).toBeVisible()
  await page.getByRole('button', { name: 'Cobrar' }).click()
  await page.getByRole('button', { name: 'Confirmar cobro' }).click()
  // The success message is cleared right away by loadData() (known UI issue, F9); the empty ticket confirms it.
  await expect(page.getByText('Agrega productos para iniciar la venta.')).toBeVisible()

  await expect.poll(async () => (await db.from('sales').select('id', { count: 'exact', head: true })).count).toBe(3)
  const { data: sale } = await db.from('sales').select('total, sold_by').order('created_at', { ascending: false }).limit(1).single()
  expect(Number(sale?.total)).toBe(3)
  expect(Number((await productBySku(PRODUCTS.pencil.sku)).stock_on_hand)).toBe(Number(before.stock_on_hand) - 2)
})

test('pedido: el cajero guarda un pedido (F4) al precio automático', async ({ page }) => {
  await signIn(page, 'cashier')
  await page.goto('/sales')
  // The POS registers its hotkeys only after loadData() finishes.
  await page.waitForLoadState('networkidle')
  const search = page.getByPlaceholder('Buscar producto por nombre o SKU...')
  await search.fill(PRODUCTS.eraser.name)
  await page.getByRole('button', { name: new RegExp(PRODUCTS.eraser.name) }).click()
  await expect(page.getByText('S/ 1.00').first()).toBeVisible()
  await page.keyboard.press('F4')
  await expect(page.getByText('Agrega productos para iniciar la venta.')).toBeVisible()

  await expect.poll(async () => (await db.from('sales_orders').select('id', { count: 'exact', head: true })).count).toBe(1)
  const { data: orders } = await db.from('sales_orders').select('total, status')
  expect(orders).toHaveLength(1)
  expect(Number(orders?.[0].total)).toBe(1)
  expect(orders?.[0].status).toBe('open')
})

test('compra: el dueño registra 10 cuadernos a S/ 3.50 y crea un lote FIFO', async ({ page }) => {
  const notebook = await productBySku(PRODUCTS.notebook.sku)
  await signIn(page, 'owner')
  await page.goto('/purchases')
  await page.getByRole('button', { name: 'Nueva compra' }).click()
  await page.getByPlaceholder('Ej: F001-00045').fill('E2E-F002')
  await page.locator('select').filter({ hasText: 'Buscar producto...' }).first().selectOption(notebook.id)
  const qty = page.locator('input[type=number]').nth(0)
  await qty.fill('10')
  await page.locator('select').filter({ hasText: 'Seleccionar' }).first().selectOption('unidad')
  await page.locator('input[type=number]').nth(1).fill('3.5')
  await page.getByRole('button', { name: 'Confirmar Compra' }).click()
  await expect.poll(async () => (await db.from('purchases').select('id').eq('invoice_no', 'E2E-F002')).data?.length).toBe(1)

  const { data: purchase } = await db.from('purchases').select('id, total_cost').eq('invoice_no', 'E2E-F002').single()
  expect(Number(purchase?.total_cost)).toBe(35)
  const { data: layers } = await db.from('stock_cost_layers').select('qty_in, cost_unit').eq('purchase_id', purchase!.id)
  expect(layers?.map((l) => [Number(l.qty_in), Number(l.cost_unit)])).toEqual([[10, 3.5]])
  expect(Number((await productBySku(PRODUCTS.notebook.sku)).stock_on_hand)).toBe(Number(notebook.stock_on_hand) + 10)
})

test('conteo: el dueño cuenta un borrador menos y aplica el ajuste', async ({ page }) => {
  const eraser = await productBySku(PRODUCTS.eraser.sku)
  await signIn(page, 'owner')
  await page.goto('/inventory')
  await page.getByRole('button', { name: 'Iniciar sesión' }).click()
  await page.getByPlaceholder('Buscar por código, nombre o marca').fill(PRODUCTS.eraser.sku)
  const row = page.locator('tr', { hasText: PRODUCTS.eraser.name })
  await row.locator('input[type=number]').first().fill(String(Number(eraser.stock_on_hand) - 1))
  // An adjustment needs a reason: pick the first preset of the row's reason select.
  const reason = row.locator('select').first()
  const firstPreset = await reason.locator('option').nth(1).getAttribute('value')
  await reason.selectOption(firstPreset!)
  await row.getByRole('button', { name: 'Aplicar' }).click()
  await expect.poll(async () => Number((await productBySku(PRODUCTS.eraser.sku)).stock_on_hand)).toBe(Number(eraser.stock_on_hand) - 1)
})
