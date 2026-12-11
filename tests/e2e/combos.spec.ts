// F9-T6: characterization of the kit planner (money and stock) before splitting pages/combos.vue.
// Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test combos
// It leaves the saved plan and the kit product it creates (the screen has no delete).
import { expect, test, type Page } from '@playwright/test'

import { db, signIn } from './helpers'

type PageProduct = { id: string; sku: string | null; name: string; brand: string | null; avg_cost: number | string; sale_price: number | string; stock_on_hand: number | string; active: boolean }

const stamp = Date.now().toString(36).toUpperCase()
const cents = (value: number | string) => Math.round(Number(value) * 100)
const label = (p: PageProduct) => [p.name, p.brand || '', p.sku || ''].map((v) => v.trim()).filter(Boolean).join(' · ')

const openCombos = async (page: Page) => {
  const plans = page.waitForResponse((res) => res.url().endsWith('/api/combos/plans') && res.request().method() === 'GET')
  await page.goto('/combos')
  await plans
  await expect(page.getByRole('button', { name: 'Recargar stock' })).toBeVisible()
}

const modal = (page: Page) => page.locator('section').filter({ has: page.getByText('Gestión de combo') }).last()

const pickProduct = async (page: Page, index: number, product: PageProduct) => {
  const input = modal(page).getByPlaceholder('Selecciona producto').nth(index)
  await input.fill(`${product.name} ${product.sku}`)
  await modal(page).getByRole('button').filter({ hasText: label(product) }).click()
  await expect(input).toHaveValue(label(product))
}

test('combo: se guarda y recarga con sus líneas; «Convertir en kit» crea el kit con su precio y componentes', async ({ page }) => {
  const name = `Kit E2E ${stamp}`
  page.on('dialog', (dialog) => dialog.accept())
  await signIn(page, 'owner')

  // Two stocked products with cost, as the screen sees them.
  const { products } = (await (await page.request.get('/api/products/page')).json()) as { products: PageProduct[] }
  const [first, second] = products
    .filter((p) => p.active !== false && p.sku && Number(p.stock_on_hand) >= 2 && Number(p.avg_cost) > 0)
    .sort((a, b) => String(a.sku).localeCompare(String(b.sku)))
  expect(second).toBeTruthy()
  // «Compra +10%» (the default): sum of qty × average cost, plus 10 %, rounded to cents.
  const baseCents = 2 * cents(first.avg_cost) + cents(second.avg_cost)
  const expectedPrice = Number(((baseCents / 100) * 1.1).toFixed(2))

  await openCombos(page)
  await page.getByRole('button', { name: '+ Agregar combo' }).click()
  await expect(modal(page)).toBeVisible()
  await modal(page).locator('label:text-is("Nombre") + input').fill(name)
  await modal(page).locator('input[type=number][min="1"]').first().fill('2')
  await pickProduct(page, 0, first)
  await modal(page).getByRole('button', { name: '+ Agregar componente' }).click()
  await pickProduct(page, 1, second)

  const priceCard = modal(page).locator('article').filter({ hasText: 'Precio combo' })
  const priceText = (await priceCard.innerText()).replace(/\s+/g, ' ')
  expect(priceText).toContain(expectedPrice.toFixed(2))

  await modal(page).getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.getByRole('button', { name: 'Guardar ahora' }).click()
  await expect(page.getByText(/^Guardado: /)).toBeVisible()

  // Reload: the plan comes back from the server with the same lines and price.
  await page.reload()
  await openCombos(page)
  await page.locator('article').filter({ hasText: name }).getByRole('button', { name: 'Gestionar en modal' }).click()
  await expect(modal(page).getByRole('heading', { name })).toBeVisible()
  await expect(modal(page).locator('input[type=number][min="1"]')).toHaveCount(2)
  await expect(modal(page).locator('input[type=number][min="1"]').nth(0)).toHaveValue('2')
  await expect(modal(page).locator('input[type=number][min="1"]').nth(1)).toHaveValue('1')
  await expect(modal(page).getByPlaceholder('Selecciona producto').nth(0)).toHaveValue(label(first))
  await expect(modal(page).getByPlaceholder('Selecciona producto').nth(1)).toHaveValue(label(second))
  expect((await priceCard.innerText()).replace(/\s+/g, ' ')).toBe(priceText)

  await modal(page).getByRole('button', { name: 'Convertir en kit' }).click()
  await expect(page.getByText(`Kit «${name}» creado. Ya se puede vender en el POS.`)).toBeVisible()

  const { data: kit, error } = await db.from('products').select('id, item_kind, sale_price').eq('name', name).single()
  if (error) throw error
  expect(kit.item_kind).toBe('kit')
  expect(Number(kit.sale_price)).toBe(expectedPrice)
  const { data: components } = await db.from('kit_components').select('component_id, qty').eq('kit_id', kit.id)
  expect(components?.map((c) => [c.component_id, Number(c.qty)]).sort()).toEqual(
    [[first.id, 2], [second.id, 1]].sort()
  )
})
