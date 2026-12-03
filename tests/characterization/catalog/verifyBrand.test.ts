import { afterAll, afterEach, describe, expect, it } from 'vitest'

import { api, cleanup, db, enabled, upsert } from './harness'

// F3-T8: current behaviour of POST /api/products/verify-brand (does a product with this name and brand exist?),
// pinned before the route moves to findSimilarProducts. Cases B1–B4.
describe.skipIf(!enabled)('characterization: verify-brand', () => {
  afterEach(cleanup)
  afterAll(() => db.end({ timeout: 5 }))

  const create = async (payload: Record<string, unknown>) => String((await upsert(payload)).body.id)
  const verify = (body: Record<string, unknown>) => api('verifyBrand', body)

  it('B1: a blank name is rejected with 400', async () => {
    expect(await verify({ name: '  ' })).toEqual({ status: 400, body: { statusMessage: 'Nombre de producto obligatorio.' } })
  })

  it('B2: same name ignoring case and exactly the same brand; the match carries stock, cost and price', async () => {
    const id = await create({ p_sku: 'CHAR-B2', p_name: 'Caracterización B2', p_brand: 'Faber', p_sale_price: 3.5 })
    await create({ p_sku: 'CHAR-B2-X', p_name: 'Caracterización B2', p_brand: 'faber' })
    await upsert({ p_id: id, p_sku: 'CHAR-B2', p_name: 'Caracterización B2', p_brand: 'Faber', p_sale_price: 3.5, p_stock_on_hand: 4, p_avg_cost: 1.25 })
    const res = await verify({ name: ' caracterización b2 ', brand: 'Faber ' })
    expect(res.status).toBe(200)
    const { match, ...rest } = res.body as { match: Record<string, unknown> }
    expect(rest).toEqual({ exists: true, requested: { name: 'caracterización b2', brand: 'Faber' }, matches_count: 1 })
    expect({ ...match, stock_on_hand: Number(match.stock_on_hand), avg_cost: Number(match.avg_cost), sale_price: Number(match.sale_price) })
      .toEqual({ id, sku: 'CHAR-B2', name: 'Caracterización B2', brand: 'Faber', unit: 'unidad', stock_on_hand: 4, avg_cost: 1.25, sale_price: 3.5, active: true })
  })

  it('B3: empty brand matches products without brand; the excluded id is skipped; active ones come first', async () => {
    const inactive = await create({ p_sku: 'CHAR-B3-A', p_name: 'Caracterización B3', p_active: false })
    const active = await create({ p_sku: 'CHAR-B3-B', p_name: 'Caracterización B3' })
    expect((await verify({ name: 'Caracterización B3', brand: '' })).body).toMatchObject({ matches_count: 2, match: { id: active } })
    expect((await verify({ name: 'Caracterización B3', exclude_product_id: active })).body)
      .toMatchObject({ matches_count: 1, match: { id: inactive, active: false } })
  })

  it('B4: no product with that name and brand', async () => {
    expect((await verify({ name: 'Caracterización B4 inexistente', brand: 'X' })).body)
      .toEqual({ exists: false, requested: { name: 'Caracterización B4 inexistente', brand: 'X' }, match: null, matches_count: 0 })
  })
})
