import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import stockAnalysis from '../../../layers/verticals/papeleria/server/api/school/stock-analysis.get'
import resolvePricing from '../../../layers/core/server/api/sales/resolve-pricing.post'
import { callRoute, enabled, type Route } from '../../characterization/http'

// F4-T9: a school list is valued at the price the POS charges for the same business, quantity, unit and moment
// (default customer group). SEED-006 has a percent promotion, so the official price differs from sale_price.
const A = '00000000-0000-0000-0000-000000000001'
const LIST = '5c000004-0000-4000-8000-000000000004'

// The route reads the lists with the service client (SUPABASE_SERVICE_ROLE).
describe.skipIf(!enabled || !process.env.SUPABASE_SERVICE_ROLE)('school lists priced with pricing', () => {
  const db = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  let product = ''
  let item = ''
  beforeAll(async () => {
    product = (await db`select id from public.products where tenant_id = ${A} and sku = 'SEED-006'`)[0]!.id
    item = (await db`insert into public.pap_list_items (tenant_id, list_id, item_description, qty, sort_order)
                     values (${A}, ${LIST}, 'Ítem T9', 12, 999) returning id`)[0]!.id
    await db`insert into public.pap_list_item_brands (tenant_id, item_id, brand, is_default, product_id) values (${A}, ${item}, 'T9', true, ${product})`
  })
  afterAll(async () => {
    await db`delete from public.pap_list_items where id = ${item}`
    await db.end({ timeout: 5 })
  })

  it('values each item with resolvePrices for its quantity, not products.sale_price', async () => {
    const { body } = await callRoute(stockAnalysis as unknown as Route, undefined, {}, { as: 'cajero@seed.test', query: { list_id: LIST } })
    const line = (body.items as { id: string; variants: { default: { subtotal: number; linked_product: { sale_price: number } } } }[])
      .find((i) => i.id === item)!.variants.default
    const pos = (await callRoute(resolvePricing as unknown as Route, { product_id: product, unit_name: 'unidad', qty_uom: 12 }, {}, { as: 'cajero@seed.test' }))
      .body.pricing as { price_uom: string; source: string }
    expect(pos.source).toContain('promo')
    expect(line.linked_product.sale_price).toBe(Number(pos.price_uom))
    expect(line.subtotal).toBeCloseTo(12 * Number(pos.price_uom), 6)
  })

  it('a product that cannot be priced keeps its sale_price instead of failing the list', async () => {
    await db`update public.uom_catalog set active = false where tenant_id = ${A} and code = 'unidad'`
    try {
      const { status, body } = await callRoute(stockAnalysis as unknown as Route, undefined, {}, { as: 'cajero@seed.test', query: { list_id: LIST } })
      const [{ sale_price }] = await db`select sale_price from public.products where id = ${product}`
      const line = (body.items as { id: string; variants: { default: { linked_product: { sale_price: unknown } } } }[]).find((i) => i.id === item)!
      expect([status, Number(line.variants.default.linked_product.sale_price)]).toEqual([200, Number(sale_price)])
    } finally {
      await db`update public.uom_catalog set active = true where tenant_id = ${A} and code = 'unidad'`
    }
  })
})
