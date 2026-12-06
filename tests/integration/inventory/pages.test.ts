import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db, enabled } from '../../characterization/inventory/harness'
import { SEED_SESSION, api, buyThroughRoute, createProduct, removeProduct } from '../../characterization/inventory/routes'

// F5-T14: the page reads moved from server/modules/{inventory,purchases} to the contexts, with the same shape.
describe.skipIf(!enabled)('inventory and purchases pages', () => {
  let product = ''
  beforeAll(async () => {
    product = await createProduct()
    await buyThroughRoute([{ product_id: product, qty: 2, unit_name: 'caja', cost_unit: 12 }])
  })
  afterAll(async () => {
    await removeProduct(product)
    await db.end({ timeout: 5 })
  })

  it('GET /api/inventory/page: products of the business, the open count and its lines; any role', async () => {
    const r = await api('inventoryPage', undefined, 'cajero@seed.test')
    expect(r.status).toBe(200)
    const body = r.body as { products: Record<string, unknown>[]; session: { id: string }; sessionItems: { session_id: string }[] }
    expect(body.products.find((p) => p.id === product)).toMatchObject({ stock_on_hand: '24.000', avg_cost: '1.0000', active: true })
    expect(body.session.id).toBe(SEED_SESSION)
    expect(body.sessionItems.length).toBeGreaterThan(0)
    expect(body.sessionItems.every((i) => i.session_id === SEED_SESSION)).toBe(true)
  })

  it('GET /api/purchases/page: purchases.register; history with supplier and lines', async () => {
    expect((await api('purchasesPage', undefined, 'cajero@seed.test')).status).toBe(403)
    const r = await api('purchasesPage', undefined, 'encargado@seed.test')
    expect(r.status).toBe(200)
    const body = r.body as Record<string, unknown[]>
    expect(Object.keys(body).sort()).toEqual(['conversions', 'history', 'products', 'suppliers', 'uomCatalog'])
    const purchase = (body.history as { purchase_items: Record<string, unknown>[] }[])
      .find((h) => h.purchase_items.some((i) => i.product_id === product))!
    expect(purchase.purchase_items[0]).toMatchObject({ unit_name: 'caja', qty: 24, products: { name: 'Caracterización rutas' } })
  })
})
