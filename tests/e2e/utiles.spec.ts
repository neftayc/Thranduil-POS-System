// F9-T3 / F8-T11: the school supplies screen before and after splitting pages/utiles.vue: analyze a list's stock, read
// a reference photo and send a list to the POS. Runs on the E2E baseline (`pnpm e2e`) or on an already seeded local
// database:
//   E2E_SKIP_SEED=1 E2E_PORT=3000 E2E_EMAIL_DOMAIN=seed.test E2E_LOGIN_PASSWORD=... pnpm exec playwright test utiles
// The school list it creates is removed at the end; the photo reading writes nothing.
import { expect, test, type Page } from '@playwright/test'

import { db, signIn } from './helpers'

test.describe.configure({ mode: 'serial' })

const TENANT = '00000000-0000-0000-0000-000000000001'
const institution = `Colegio E2E ${Date.now().toString(36).toUpperCase()}`
let institutionId: string | null = null
let products: { id: string; name: string }[] = []

const must = <T>({ data, error }: { data: T | null; error: unknown }) => {
  if (error || !data) throw error ?? new Error('sin datos')
  return data
}

test.beforeAll(async () => {
  products = must(await db.from('product_catalog_lite').select('id, name').eq('tenant_id', TENANT).eq('active', true)
    .gte('stock_on_hand', 5).order('sku').limit(2))
  const tenant_id = TENANT
  institutionId = must(await db.from('pap_institutions').insert({ tenant_id, name: institution }).select('id').single()).id
  const grade = must(await db.from('pap_grades').insert({ tenant_id, institution_id: institutionId, level: 'primaria', name: '3.° E2E' }).select('id').single())
  const section = must(await db.from('pap_sections').insert({ tenant_id, grade_id: grade.id, name: 'A' }).select('id').single())
  const list = must(await db.from('pap_lists').insert({ tenant_id, institution_id: institutionId, grade_id: grade.id, section_id: section.id }).select('id').single())
  for (const [i, product] of products.entries()) {
    const item = must(await db.from('pap_list_items').insert({ tenant_id, list_id: list.id, item_description: `Útil E2E ${i + 1}`, qty: i + 1, sort_order: i }).select('id').single())
    must(await db.from('pap_list_item_brands').insert({ tenant_id, item_id: item.id, product_id: product.id, brand: 'E2E', is_default: true }).select('id').single())
  }
})

test.afterAll(async () => {
  if (!institutionId) return
  const lists = (await db.from('pap_lists').select('id').eq('institution_id', institutionId)).data?.map((l) => l.id) ?? []
  const items = (await db.from('pap_list_items').select('id').in('list_id', lists)).data?.map((i) => i.id) ?? []
  await db.from('pap_list_item_brands').delete().in('item_id', items)
  await db.from('pap_list_items').delete().in('list_id', lists)
  await db.from('pap_lists').delete().in('id', lists)
  const grades = (await db.from('pap_grades').select('id').eq('institution_id', institutionId)).data?.map((g) => g.id) ?? []
  await db.from('pap_sections').delete().in('grade_id', grades)
  await db.from('pap_grades').delete().in('id', grades)
  await db.from('pap_institutions').delete().eq('id', institutionId)
})

const openList = async (page: Page) => {
  await signIn(page, 'owner')
  await page.goto('/utiles')
  await page.getByText(institution).click()
  await expect(page.getByText('2 Útiles Requeridos')).toBeVisible()
}

test('analizar una lista: cada útil con su producto vinculado y su estado de stock', async ({ page }) => {
  await openList(page)
  for (const [i, product] of products.entries()) {
    const row = page.locator('tbody tr').filter({ hasText: `Útil E2E ${i + 1}` })
    await expect(row).toContainText(product.name)
    await expect(row).toContainText('en stock')
  }
})

test('enviar la lista al POS: el carrito muestra sus productos y cantidades', async ({ page }) => {
  await openList(page)
  await page.getByRole('button', { name: /Pedir esta lista ahora/ }).click()
  await expect(page.getByText('2 ítems encontrados')).toBeVisible()
  await page.getByRole('button', { name: /Personalizar empaque/ }).click()
  await page.getByRole('button', { name: /Ver vista previa/ }).click()
  await page.getByRole('button', { name: /Enviar al carrito de ventas/ }).click()

  await expect(page).toHaveURL(/\/sales/)
  const ticket = page.locator('aside').filter({ hasText: 'Ticket Actual' })
  for (const [i, product] of products.entries()) {
    await expect(ticket.locator('article').filter({ hasText: product.name }).getByRole('spinbutton')).toHaveValue(String(i + 1))
  }
})

test('leer una foto de referencia: los útiles salen con cantidad y producto', async ({ page }) => {
  // CI has no OpenAI key: the photo reading is measured locally (scripts/eval/school-list-photos.mjs).
  test.skip(!process.env.OPENAI_API_KEY, 'sin OPENAI_API_KEY')
  test.setTimeout(90_000)
  await signIn(page, 'owner')
  await page.goto('/utiles')
  await page.getByRole('button', { name: 'Crear pedido con IA/Texto' }).click()
  await page.locator('input[type="file"]').setInputFiles('tests/fixtures/school-lists/lista-1-primaria.png')
  await page.getByRole('button', { name: /Analizar lista/ }).click()
  const found = page.getByRole('heading', { name: /ítems encontrados/ })
  await expect(found).toBeVisible({ timeout: 60_000 })
  // The list has 9 lines, all in the seed catalog; the reading may miss one.
  expect(Number((await found.innerText()).trim().split(' ')[0])).toBeGreaterThanOrEqual(8)
  const assigned = (await page.getByText(/ítems con producto asignado/).innerText()).trim()
  expect(Number(assigned.split(' ')[0])).toBeGreaterThanOrEqual(8)
})
