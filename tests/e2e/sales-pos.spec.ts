// F9-T2: characterization of the POS money path before splitting pages/sales.vue.
// Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test sales-pos
import { expect, test, type Page } from '@playwright/test'

import { db, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const TENANT = '00000000-0000-0000-0000-000000000001'

// Amounts as the POS prints them (`S/ 1,234.50` with a no-break space), compared in cents to avoid float drift.
const cents = (text: string) => Math.round(Number(text.replace(/[^\d.-]/g, '')) * 100)
const money = (c: number) => `S/\u00A0${(c / 100).toFixed(2)}`

const pickProduct = async () => {
  const { data, error } = await db.from('products').select('id, name, stock_on_hand')
    .eq('tenant_id', TENANT).eq('active', true).gte('stock_on_hand', 10).order('sku').limit(1).single()
  if (error) throw error
  return data
}

const salesCount = async () =>
  (await db.from('sales').select('id', { count: 'exact', head: true }).eq('tenant_id', TENANT)).count ?? 0

const latestSale = async () => {
  const { data, error } = await db.from('sales').select('id, total, payment_method, sale_items(qty_uom, product_id)')
    .eq('tenant_id', TENANT).order('created_at', { ascending: false }).limit(1).single()
  if (error) throw error
  return data
}

const openPos = async (page: Page) => {
  await signIn(page, 'cashier')
  await page.goto('/sales')
  // The POS registers its hotkeys only after loadData() finishes.
  await page.waitForLoadState('networkidle')
}

const addProduct = async (page: Page, name: string) => {
  await page.getByPlaceholder('Buscar producto por nombre o SKU...').fill(name)
  await page.getByRole('button').filter({ hasText: name }).first().click()
}

const ticket = (page: Page) => page.locator('aside').filter({ hasText: 'Ticket Actual' })
const ticketTotal = async (page: Page) => cents(await ticket(page).locator('footer > div').nth(1).locator('span').nth(1).innerText())

test('venta: cantidades, total y un solo registro aunque se pulse dos veces «Cobrar»', async ({ page }) => {
  const product = await pickProduct()
  const before = await salesCount()
  await openPos(page)

  await addProduct(page, product.name)
  const line = ticket(page).locator('article').filter({ hasText: product.name })
  await expect(line).toHaveCount(1)
  await expect.poll(() => ticketTotal(page)).toBeGreaterThan(0)
  const unit = await ticketTotal(page)

  // Adding the same product again adds to the line; "+" and typing a quantity reprice it.
  await addProduct(page, product.name)
  await expect(line).toHaveCount(1)
  await expect(line.getByRole('spinbutton')).toHaveValue('2')
  await expect.poll(() => ticketTotal(page)).toBe(unit * 2)
  await line.getByRole('button', { name: '+' }).click()
  await expect.poll(() => ticketTotal(page)).toBe(unit * 3)
  await line.getByRole('spinbutton').fill('4')
  await line.getByRole('spinbutton').press('Enter')
  await line.getByRole('spinbutton').blur()
  await expect.poll(() => ticketTotal(page)).toBe(unit * 4)
  await line.getByRole('button', { name: '-' }).click()
  await expect.poll(() => ticketTotal(page)).toBe(unit * 3)
  await expect(line).toContainText(money(unit * 3))
  await expect(ticket(page).locator('footer')).toContainText(`Subtotal${money(unit * 3)}`)

  // «Cobrar» asks for confirmation first; a double click on «Confirmar cobro» sends one sale.
  await ticket(page).getByRole('button', { name: 'Cobrar' }).click()
  await expect(page.locator('form').filter({ hasText: 'Total a cobrar' })).toContainText(money(unit * 3))
  await page.getByRole('button', { name: 'Confirmar cobro' }).dblclick()
  await expect(ticket(page).getByText('Agrega productos para iniciar la venta.')).toBeVisible()
  await expect.poll(salesCount).toBe(before + 1)
  await page.waitForLoadState('networkidle')
  expect(await salesCount()).toBe(before + 1)

  const sale = await latestSale()
  expect(cents(String(sale.total))).toBe(unit * 3)
  expect(sale.payment_method).toBe('efectivo')
  expect(sale.sale_items).toEqual([expect.objectContaining({ product_id: product.id })])
  expect(Number(sale.sale_items[0].qty_uom)).toBe(3)
  const { data: after } = await db.from('products').select('stock_on_hand').eq('id', product.id).single()
  expect(Number(after?.stock_on_hand)).toBe(Number(product.stock_on_hand) - 3)

  // The history shows the sale first, with the same total.
  await page.goto('/sales?view=history')
  const first = page.locator('tbody tr').first()
  await expect(first).toContainText(money(unit * 3))
  await expect(first).toContainText('Efectivo')
})

test('pedido: F4 lo guarda y «Confirmar Cobro» lo convierte en una venta con el mismo total', async ({ page }) => {
  const product = await pickProduct()
  const before = await salesCount()
  await openPos(page)

  await addProduct(page, product.name)
  await addProduct(page, product.name)
  await expect(ticket(page).locator('article').filter({ hasText: product.name }).getByRole('spinbutton')).toHaveValue('2')
  await expect.poll(() => ticketTotal(page)).toBeGreaterThan(0)
  const total = await ticketTotal(page)
  await page.keyboard.press('F4')
  await expect(ticket(page).getByText('Agrega productos para iniciar la venta.')).toBeVisible()
  const saved = (await ticket(page).getByText(/^Pedido guardado: /).innerText()).match(/^Pedido guardado: (.+)\.$/)?.[1] ?? ''
  expect(saved).not.toBe('')

  await page.goto('/sales?view=checkout')
  await page.locator('article').filter({ hasText: saved }).filter({ hasText: money(total) }).last().click()
  const orderTicket = page.locator('aside').filter({ hasText: 'Ticket del Pedido' })
  await expect(orderTicket).toContainText(saved)
  await expect(orderTicket).toContainText(`Total${money(total)}`)
  await orderTicket.getByRole('button', { name: 'Confirmar Cobro' }).click()

  await expect.poll(salesCount).toBe(before + 1)
  const sale = await latestSale()
  expect(cents(String(sale.total))).toBe(total)
  expect(Number(sale.sale_items[0].qty_uom)).toBe(2)
})
