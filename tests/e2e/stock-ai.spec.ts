// F9-T9: characterization of the supplier quotes (money) before splitting pages/stock-ai.vue and components/stock-ai.
// Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test stock-ai
// The quote it creates, the presentation it adds and the products it may seed are removed at the end.
import { expect, test, type Page } from '@playwright/test'

import { db, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const note = `E2E-Q-${Date.now().toString(36).toUpperCase()}`
let quoteId: string | null = null
let addedConversion: string | null = null
const seededProducts: string[] = []
const tenant_id = '00000000-0000-0000-0000-000000000001'

type Recommendation = { product_id: string; name: string; category: string; unit: string }

test.afterAll(async () => {
  if (quoteId) await db.from('supplier_quotes').delete().eq('id', quoteId)
  if (addedConversion) await db.from('product_unit_conversions').delete().eq('id', addedConversion)
  if (seededProducts.length) await db.from('products').delete().in('id', seededProducts)
})

// The fresh E2E baseline has no category with two products below the minimum: seed two out-of-stock ones
// (no purchases, so their cost is the balance average cost), as the baseline does with its own products.
const seedRestockCategory = async () => {
  const tag = Date.now().toString(36).toUpperCase()
  const category = `Reposicion E2E ${tag}`
  for (const [suffix, price, cost] of [['A', 4, 2.5], ['B', 2, 1.2]] as const) {
    const { data, error } = await db.from('products').insert({
      tenant_id, sku: `E2E-R${suffix}-${tag}`, name: `Reposicion E2E ${suffix} ${tag}`, unit: 'unidad',
      product_type: category, brand: 'E2E', sale_price: price, min_stock: 5
    }).select('id').single()
    if (error) throw error
    seededProducts.push(data.id)
    const balance = await db.from('inventory_balances').insert({ tenant_id, product_id: data.id, min_stock: 5, avg_cost: cost })
    if (balance.error) throw balance.error
    const prices = await db.from('product_prices').insert({ tenant_id, product_id: data.id, regular_price: price, sale_price: price })
    if (prices.error) throw prices.error
  }
  return category
}

const round2 = (value: number) => Math.round(value * 100) / 100

// Server rule: the quote cost is the last purchase cost, or the average cost when there is none.
const purchaseCost = async (productId: string) => {
  const { data, error } = await db.from('product_catalog').select('avg_cost, last_purchase_cost').eq('id', productId).single()
  if (error) throw error
  return Number(data.last_purchase_cost) > 0 ? Number(data.last_purchase_cost) : Number(data.avg_cost)
}

const quoteRows = async () => {
  const { data, error } = await db.from('supplier_quotes')
    .select('id, supplier_id, status, min_required_units, total_items, total_units, total_cost, supplier_quote_items(product_id, qty, unit_name, cost_unit, line_total)')
    .eq('notes', note)
  if (error) throw error
  return data
}

const expectConsistentTotals = (quote: Awaited<ReturnType<typeof quoteRows>>[number], factors: Record<string, number>) => {
  const items = quote.supplier_quote_items
  for (const item of items) {
    const factor = factors[`${item.product_id}|${item.unit_name}`] ?? 1
    expect(Number(item.line_total)).toBe(round2(Number(item.qty) * factor * Number(item.cost_unit)))
  }
  expect(quote.total_items).toBe(items.length)
  expect(Number(quote.total_cost)).toBe(round2(items.reduce((sum, item) => sum + Number(item.line_total), 0)))
}

const restockByCategory = async (page: Page) => {
  const response = await page.request.get('/api/reports/school-restock', { params: { min_required_units: 12, limit: 5000 } })
  expect(response.ok()).toBe(true)
  const { recommendations } = (await response.json()) as { recommendations: Recommendation[] }
  const byCategory = new Map<string, Recommendation[]>()
  for (const item of recommendations) byCategory.set(item.category, [...(byCategory.get(item.category) || []), item])
  return byCategory
}

const pickCategory = async (page: Page) => {
  let [category, items] = [...(await restockByCategory(page)).entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? ['', []]
  if (items.length < 2) {
    category = await seedRestockCategory()
    items = (await restockByCategory(page)).get(category) ?? []
  }
  expect(items.length).toBeGreaterThanOrEqual(2)
  return { category, first: items[0]!, second: items[1]! }
}

test('cotización: guardar desde la alerta, cambiar unidad y cantidad, y reemplazo desde sugeridos', async ({ page }) => {
  await signIn(page, 'owner')
  const { category, first, second } = await pickCategory(page)

  // A 12-unit box for the first product, to cover the presentation rounding.
  const { data: added, error: addError } = await db.from('product_unit_conversions')
    .insert({ tenant_id, product_id: first.product_id, unit_name: 'caja', factor_to_base: 12 })
    .select('id').single()
  if (addError) throw addError
  addedConversion = added.id
  const factors = { [`${first.product_id}|caja`]: 12 }
  const cost = { first: await purchaseCost(first.product_id), second: await purchaseCost(second.product_id) }

  await page.goto('/stock-ai')
  await expect(page.getByRole('heading', { name: 'Listado por categorías' })).toBeVisible()
  await page.getByRole('button', { name: new RegExp(category) }).first().click()
  const modal = page.locator('article').filter({ hasText: 'Categoría' })
  const firstRow = modal.locator('tbody tr').filter({ hasText: first.name })
  await firstRow.locator('input[type=checkbox]').check()
  await firstRow.locator('input[type=number]').fill('3')
  await modal.locator('tbody tr').filter({ hasText: second.name }).locator('input[type=checkbox]').check()
  await modal.getByRole('button', { name: 'Cerrar' }).click()

  const supplierId = await page.locator('select').first().inputValue()
  expect(supplierId).not.toBe('')
  await page.getByPlaceholder('Ejemplo: campaña escolar marzo').fill(note)
  await page.getByRole('button', { name: 'Guardar cotización (2 productos)' }).click()
  await expect(page.getByText('Cotización guardada correctamente. Código:')).toBeVisible()

  let [quote] = await quoteRows()
  expect(quote).toBeDefined()
  quoteId = quote!.id
  expect([quote!.supplier_id, quote!.status, quote!.min_required_units]).toEqual([supplierId, 'draft', 12])
  const line = (productId: string) => quote!.supplier_quote_items.find((i) => i.product_id === productId)!
  expect([Number(line(first.product_id).qty), line(first.product_id).unit_name, Number(line(first.product_id).cost_unit)]).toEqual([3, first.unit, cost.first])
  expect(Number(line(second.product_id).cost_unit)).toBe(cost.second)
  expectConsistentTotals(quote!, factors)

  // Quotes tab: the box needs whole boxes (3 u. → 1 caja = 12 u.) and the second line goes to 4.
  await page.getByRole('button', { name: 'Cotizaciones' }).click()
  await expect(page.getByText('Total editable')).toBeVisible()
  const detail = page.locator('section').filter({ hasText: 'Total editable' })
  await detail.locator('tbody tr').filter({ hasText: first.name }).locator('select').selectOption('caja')
  await expect(page.getByRole('heading', { name: 'Confirmar redondeo de cantidad' })).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar ajuste' }).click()
  await expect(detail.locator('tbody tr').filter({ hasText: first.name }).locator('input[type=number]')).toHaveValue('1')
  await detail.locator('tbody tr').filter({ hasText: second.name }).locator('input[type=number]').fill('4')
  const expectedTotal = round2(12 * cost.first + 4 * cost.second)
  await expect(detail.getByText(`S/\u00A0${expectedTotal.toFixed(2)}`).first()).toBeVisible()
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByText('Cotización actualizada correctamente.')).toBeVisible()

  ;[quote] = await quoteRows()
  expect([Number(line(first.product_id).qty), line(first.product_id).unit_name, Number(line(first.product_id).line_total)])
    .toEqual([1, 'caja', round2(12 * cost.first)])
  expect([Number(line(second.product_id).qty), Number(line(second.product_id).line_total)]).toEqual([4, round2(4 * cost.second)])
  expect([Number(quote!.total_units), Number(quote!.total_cost)]).toEqual([16, expectedTotal])
  expectConsistentTotals(quote!, factors)

  // Sales tab: the active draft comes preselected; saving again reuses the same draft.
  await page.getByRole('button', { name: 'Sugeridos por ventas' }).click()
  await expect(page.getByRole('heading', { name: 'Sugeridos de compra por ventas' })).toBeVisible()
  await page.locator('tbody tr').first().locator('input[type=checkbox]').check()
  await page.getByRole('button', { name: /^Save \(/ }).click()
  await page.getByRole('button', { name: 'Guardar cotización', exact: true }).click()
  await expect(page.getByText('Cotización activa guardada. Código:')).toBeVisible()
  const after = await quoteRows()
  expect(after.map((q) => q.id)).toEqual([quoteId])
  expectConsistentTotals(after[0]!, factors)
})

test('cajero: /stock-ai lo devuelve al inicio (purchases.register)', async ({ page }) => {
  await signIn(page, 'cashier')
  await page.goto('/stock-ai')
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'Listado por categorías' })).toHaveCount(0)
})
