// F9-T10: characterization of the price rules screen (amounts and permissions) before splitting pages/pricing.vue.
// Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test pricing
// It works on a product without rules; each rule it creates is deleted from the screen (afterAll removes leftovers).
import { expect, test, type Locator, type Page } from '@playwright/test'

import { db, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const TENANT = '00000000-0000-0000-0000-000000000001'
const TABLES = {
  presentation: 'product_presentation_prices',
  wholesale: 'product_wholesale_tiers',
  promotion: 'product_promotions',
  customerGroup: 'product_customer_group_prices'
} as const

type Product = { id: string; name: string; sku: string; pack: string }
let product: Product | null = null
let addedConversion: string | null = null

// A product without rules. A presentation price needs a presentation of the product: the E2E baseline has none,
// so one is added and removed at the end.
const pickProduct = async (): Promise<Product> => {
  const used = new Set<string>()
  for (const table of Object.values(TABLES)) {
    const { data, error } = await db.from(table).select('product_id').eq('tenant_id', TENANT)
    if (error) throw error
    data.forEach((row) => used.add(row.product_id))
  }
  const { data, error } = await db.from('products')
    .select('id, name, sku, product_unit_conversions(unit_name, factor_to_base, is_active)')
    .eq('tenant_id', TENANT).eq('active', true).not('sku', 'is', null).order('sku').limit(50)
  if (error) throw error
  const free = data.filter((p) => !used.has(p.id))
  const packed = free.find((p) => p.product_unit_conversions.some((c) => c.is_active && Number(c.factor_to_base) > 1))
  if (packed) {
    const pack = packed.product_unit_conversions.find((c) => c.is_active && Number(c.factor_to_base) > 1)!
    return { id: packed.id, name: packed.name, sku: packed.sku!, pack: pack.unit_name }
  }
  const first = free[0]
  if (!first) throw new Error('No hay producto sin reglas de venta')
  const { data: unit, error: unitError } = await db.from('uom_catalog').select('code').eq('tenant_id', TENANT)
    .eq('active', true).neq('code', 'unidad').order('code').limit(1).single()
  if (unitError) throw unitError
  const { data: added, error: addError } = await db.from('product_unit_conversions')
    .insert({ tenant_id: TENANT, product_id: first.id, unit_name: unit.code, factor_to_base: 12 }).select('id').single()
  if (addError) throw addError
  addedConversion = added.id
  return { id: first.id, name: first.name, sku: first.sku!, pack: unit.code }
}

test.afterAll(async () => {
  if (!product) return
  for (const table of Object.values(TABLES)) await db.from(table).delete().eq('product_id', product.id)
  if (addedConversion) await db.from('product_unit_conversions').delete().eq('id', addedConversion)
})

const rules = async (table: string) => {
  const { data, error } = await db.from(table).select('*').eq('product_id', product!.id)
  if (error) throw error
  return data
}

const openPricing = async (page: Page) => {
  product ??= await pickProduct()
  await signIn(page, 'owner')
  await page.goto('/pricing')
  await expect(page.getByRole('heading', { name: 'Reglas de Venta', exact: true })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await page.getByPlaceholder('Buscar por nombre, SKU, marca o categoría...').fill(product.sku)
  await page.locator('button').filter({ hasText: product.sku }).first().click()
  await expect(page.getByText(`Seleccionado: ${product.name} (${product.sku})`)).toBeVisible()
  await page.waitForLoadState('networkidle')
}

const section = (page: Page, heading: string) =>
  page.locator('section.ui-card').filter({ has: page.getByRole('heading', { name: heading, exact: true }) })

// The first real option of a select (index 0 is the «all / choose» placeholder); returns its value.
const firstOption = async (select: Locator) => {
  const value = await select.locator('option').nth(1).getAttribute('value')
  await select.selectOption(value!)
  return value!
}

const saveRow = async (page: Page, box: Locator, done: string | null) => {
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/pricing/'))
  await box.locator('tbody tr').first().getByRole('button', { name: 'Guardar' }).click()
  expect((await saved).ok()).toBe(true)
  if (done) await expect(page.getByText(done)).toBeVisible()
}

const removeRow = async (page: Page, box: Locator, done: string) => {
  await box.locator('tbody tr').first().getByRole('button', { name: 'Eliminar' }).click()
  await expect(page.getByText(done)).toBeVisible()
  await expect(box.locator('tbody tr')).toHaveCount(0)
}

test('precio por presentación: crear, editar y eliminar', async ({ page }) => {
  await openPricing(page)
  const box = section(page, 'Precio Por Presentación')
  const form = box.locator(':scope > div.grid').first()
  const unit = product!.pack
  await form.locator('select').nth(0).selectOption(unit)
  const group = await firstOption(form.locator('select').nth(1))
  await form.getByPlaceholder('Precio').fill('12.50')
  await form.getByPlaceholder('Prioridad').fill('7')
  await form.getByRole('button', { name: 'Agregar' }).click()
  await expect(page.getByText('Regla por presentación creada.')).toBeVisible()
  await expect(box.locator('tbody tr')).toHaveCount(1)

  let [rule] = await rules(TABLES.presentation)
  expect([rule.unit_name, rule.customer_group, Number(rule.price_uom), rule.priority, rule.active]).toEqual([unit, group, 12.5, 7, true])

  const row = box.locator('tbody tr').first()
  await row.locator('select').nth(1).selectOption({ label: 'Todos' })
  await row.locator('input[type=number]').nth(0).fill('11.35')
  await row.locator('input[type=checkbox]').uncheck()
  await saveRow(page, box, 'Regla por presentación actualizada.')
  ;[rule] = await rules(TABLES.presentation)
  expect([rule.unit_name, rule.customer_group, Number(rule.price_uom), rule.priority, rule.active]).toEqual([unit, null, 11.35, 7, false])

  await removeRow(page, box, 'Regla por presentación eliminada.')
  expect(await rules(TABLES.presentation)).toHaveLength(0)
})

test('escala mayorista: crear, editar y eliminar', async ({ page }) => {
  await openPricing(page)
  const box = section(page, 'Escala Mayorista')
  const form = box.locator(':scope > div.grid').first()
  const group = await firstOption(form.locator('select'))
  await form.getByPlaceholder('Min base').fill('24')
  await form.getByPlaceholder('Precio base').fill('0.85')
  await form.getByPlaceholder('Prioridad').fill('5')
  await form.getByRole('button', { name: 'Agregar' }).click()
  await expect(page.getByText('Escala mayorista creada.')).toBeVisible()

  let [rule] = await rules(TABLES.wholesale)
  expect([rule.customer_group, Number(rule.min_qty_base), Number(rule.unit_price_base), rule.priority, rule.active]).toEqual([group, 24, 0.85, 5, true])

  const inputs = box.locator('tbody tr').first().locator('input[type=number]')
  await inputs.nth(0).fill('50')
  await inputs.nth(1).fill('0.79')
  await saveRow(page, box, 'Escala mayorista actualizada.')
  ;[rule] = await rules(TABLES.wholesale)
  expect([rule.customer_group, Number(rule.min_qty_base), Number(rule.unit_price_base), rule.priority, rule.active]).toEqual([group, 50, 0.79, 5, true])

  await removeRow(page, box, 'Escala mayorista eliminada.')
  expect(await rules(TABLES.wholesale)).toHaveLength(0)
})

test('promoción: crear, editar y eliminar (fechas en hora local de Lima)', async ({ page }) => {
  await openPricing(page)
  const box = section(page, 'Promociones Temporales')
  await box.getByPlaceholder('Nombre promo').fill('Promo E2E')
  await box.getByPlaceholder('Valor').fill('15')
  await box.getByPlaceholder('Min base').fill('3')
  await box.locator('input[type=datetime-local]').nth(0).fill('2026-12-01T08:00')
  await box.locator('input[type=datetime-local]').nth(1).fill('2026-12-31T20:30')
  await box.getByRole('button', { name: 'Agregar' }).click()
  await expect(page.getByText('Promoción creada.')).toBeVisible()

  let [rule] = await rules(TABLES.promotion)
  expect([rule.name, rule.promo_type, Number(rule.promo_value), Number(rule.min_qty_base), rule.unit_name, rule.customer_group, rule.priority, rule.active])
    .toEqual(['Promo E2E', 'percent', 15, 3, null, null, 100, true])
  expect(new Date(rule.starts_at).toISOString()).toBe('2026-12-01T13:00:00.000Z')
  expect(new Date(rule.ends_at).toISOString()).toBe('2027-01-01T01:30:00.000Z')

  const row = box.locator('tbody tr').first()
  await row.locator('select').nth(0).selectOption('fixed_price_uom')
  await row.locator('input[type=number]').nth(0).fill('2.45')
  await row.locator('input[type=datetime-local]').nth(1).fill('')
  await saveRow(page, box, 'Promoción actualizada.')
  ;[rule] = await rules(TABLES.promotion)
  expect([rule.promo_type, Number(rule.promo_value), Number(rule.min_qty_base), rule.ends_at]).toEqual(['fixed_price_uom', 2.45, 3, null])
  expect(new Date(rule.starts_at).toISOString()).toBe('2026-12-01T13:00:00.000Z')

  await removeRow(page, box, 'Promoción eliminada.')
  expect(await rules(TABLES.promotion)).toHaveLength(0)
})

test('precio por tipo de cliente: crear, editar y eliminar', async ({ page }) => {
  await openPricing(page)
  const box = section(page, 'Precio Por Tipo de Cliente')
  const form = box.locator(':scope > div.grid').first()
  const group = await firstOption(form.locator('select'))
  await form.getByPlaceholder('Precio base').fill('4.20')
  await form.getByRole('button', { name: 'Agregar' }).click()
  await expect(page.getByText('Precio por tipo de cliente creado.')).toBeVisible()

  let [rule] = await rules(TABLES.customerGroup)
  expect([rule.customer_group, Number(rule.unit_price_base), rule.priority, rule.active]).toEqual([group, 4.2, 100, true])

  await box.locator('tbody tr').first().locator('input[type=number]').nth(0).fill('3.99')
  await saveRow(page, box, 'Precio por tipo de cliente actualizado.')
  ;[rule] = await rules(TABLES.customerGroup)
  expect([rule.customer_group, Number(rule.unit_price_base), rule.priority, rule.active]).toEqual([group, 3.99, 100, true])

  await removeRow(page, box, 'Precio por tipo de cliente eliminado.')
  expect(await rules(TABLES.customerGroup)).toHaveLength(0)
})

for (const role of ['manager', 'cashier'] as const) {
  test(`${role}: /pricing lo devuelve al inicio (pricing.edit)`, async ({ page }) => {
    await signIn(page, role)
    await page.goto('/pricing')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: 'Reglas de Venta', exact: true })).toHaveCount(0)
  })
}
