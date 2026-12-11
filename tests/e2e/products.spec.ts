// F9-T5: characterization of the products screen (money and stock) before splitting pages/products.vue.
// Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test products
// What it creates is left inactive (the screen has no delete).
import { expect, test, type Page } from '@playwright/test'
import * as XLSX from 'xlsx'

import { db, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const stamp = Date.now().toString(36).toUpperCase()

// The form labels are not bound to their inputs: the control is the label's next sibling.
const field = (page: Page, label: string) => page.locator(`label:text-is("${label}") + :is(input, select)`)

const productBySku = async (sku: string) => {
  const { data, error } = await db.from('products').select('id, name, sale_price, stock_on_hand, active').eq('sku', sku).single()
  if (error) throw error
  return data
}

const movements = async (productId: string) => {
  const { data, error } = await db.from('stock_movements').select('movement_type, qty, cost_unit').eq('product_id', productId)
  if (error) throw error
  return data
}

const row = (page: Page, name: string) => page.locator('tbody tr').filter({ hasText: name })

const openProducts = async (page: Page) => {
  await signIn(page, 'owner')
  await page.goto('/products')
  await expect(page.getByText(/^Mostrando \d+ resultados$/)).toBeVisible()
}

const search = async (page: Page, name: string) => {
  await page.getByPlaceholder('Buscar por nombre, SKU, marca o categoría...').fill(name)
  await expect(row(page, name)).toHaveCount(1)
}

const deactivate = async (page: Page, name: string) => {
  await search(page, name)
  await row(page, name).getByRole('button', { name: 'Editar' }).click()
  await field(page, 'Estado').selectOption({ label: 'Inactivo' })
  await page.getByRole('button', { name: 'Actualizar producto' }).click()
  await expect(page.getByText('Producto guardado correctamente.')).toBeVisible()
  await expect(row(page, name)).toContainText('Inactivo')
}

test('producto: el stock inicial entra como ajuste; editar cambia el precio y las presentaciones, no el stock', async ({ page }) => {
  const sku = `E2E-P-${stamp}`
  const name = `Producto E2E ${stamp}`
  await openProducts(page)

  await page.getByRole('button', { name: 'Añadir producto' }).click()
  await field(page, 'Código').fill(sku)
  await field(page, 'Nombre').fill(name)
  await field(page, 'Precio base de venta (S/ por unidad base)').fill('2.50')
  await field(page, 'Stock inicial').fill('7')
  await field(page, 'Costo unitario inicial (S/)').fill('1.2')
  await page.getByRole('button', { name: 'Guardar producto' }).click()
  await expect(page.getByText('Producto guardado correctamente.')).toBeVisible()

  await search(page, name)
  await expect(row(page, name)).toContainText(sku)
  await expect(row(page, name).getByRole('spinbutton')).toHaveValue('2.5')
  const created = await productBySku(sku)
  expect(Number(created.sale_price)).toBe(2.5)
  expect(Number(created.stock_on_hand)).toBe(7)
  const opening = await movements(created.id)
  expect(opening).toEqual([expect.objectContaining({ movement_type: 'adjustment_in' })])
  expect(Number(opening[0].qty)).toBe(7)
  expect(Number(opening[0].cost_unit)).toBe(1.2)

  // Editing: stock and cost are read-only; the price and a presentation are saved.
  await row(page, name).getByRole('button', { name: 'Editar' }).click()
  await expect(field(page, 'Stock actual')).toBeDisabled()
  await expect(field(page, 'Stock actual')).toHaveValue('7')
  await expect(field(page, 'Costo promedio actual (S/)')).toBeDisabled()
  await field(page, 'Precio base de venta (S/ por unidad base)').fill('3.10')
  await page.getByRole('button', { name: 'Añadir presentación' }).click()
  await field(page, 'Unidad comercial').selectOption('caja')
  await field(page, 'Factor a base').fill('12')
  await page.getByRole('button', { name: 'Actualizar producto' }).click()
  await expect(page.getByText('Producto guardado correctamente.')).toBeVisible()

  const edited = await productBySku(sku)
  expect(Number(edited.sale_price)).toBe(3.1)
  expect(Number(edited.stock_on_hand)).toBe(7)
  expect(await movements(created.id)).toHaveLength(1)
  const { data: conversions } = await db.from('product_unit_conversions').select('unit_name, factor_to_base').eq('product_id', created.id)
  expect(conversions?.map((c) => [c.unit_name, Number(c.factor_to_base)])).toEqual([['caja', 12]])

  // The price typed in the list is saved on Enter.
  await search(page, name)
  await row(page, name).getByRole('spinbutton').fill('3.25')
  await row(page, name).getByRole('spinbutton').press('Enter')
  await expect(page.getByText(`Precio base actualizado: ${name} (S/\u00A03.25)`)).toBeVisible()
  expect(Number((await productBySku(sku)).sale_price)).toBe(3.25)

  await deactivate(page, name)
  expect((await productBySku(sku)).active).toBe(false)
})

test('importar Excel: crea el producto con su precio y su stock inicial como ajuste', async ({ page }) => {
  const sku = `E2E-X-${stamp}`
  const name = `Importado E2E ${stamp}`
  const sheet = XLSX.utils.json_to_sheet([{ codigo: sku, nombre: name, precio: 4.5, stock: 5, costo: 2 }])
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, 'Productos')
  const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer
  await openProducts(page)

  await page.getByRole('button', { name: 'Importar' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'productos.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer
  })
  await expect(page.getByText('Importados 1 productos desde "Productos".')).toBeVisible()

  const imported = await productBySku(sku)
  expect(imported.name).toBe(name)
  expect(Number(imported.sale_price)).toBe(4.5)
  expect(Number(imported.stock_on_hand)).toBe(5)
  const opening = await movements(imported.id)
  expect(opening).toEqual([expect.objectContaining({ movement_type: 'adjustment_in' })])
  expect(Number(opening[0].cost_unit)).toBe(2)

  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await deactivate(page, name)
})
