import { afterAll, afterEach, describe, expect, it } from 'vitest'

import { A, cleanup, db, enabled, product, trackCategory, upsert } from './harness'

// F3-T4: current behaviour of POST /api/products/catalog-upsert (upsert_product_catalog + automatic SKU in TS),
// cases C1–C14 of docs/fases/fase-3-catalogo.md. It pinned the old engine; since F3-T8 it runs against saveProduct,
// with only the approved changes edited (marked F3-T8).
describe.skipIf(!enabled)('characterization: catalog-upsert', () => {
  afterEach(cleanup)
  afterAll(() => db.end({ timeout: 5 }))

  const create = async (payload: Record<string, unknown>) => {
    const res = await upsert(payload)
    expect(res.status, JSON.stringify(res.body)).toBe(200)
    return res.body.id as string
  }

  const currentPrices = (id: string) =>
    db`select price_list, sale_price::text from public.product_prices where product_id = ${id} and is_current`

  it('C1: name only → unidad, active, price 0, min stock 0, balance 0/0 and a current retail price of 0', async () => {
    const id = await create({ p_sku: 'CHAR-C1', p_name: 'Caracterización C1' })
    expect(await product(id)).toMatchObject({ unit: 'unidad', active: true, sale_price: '0.00', min_stock: '0.000' })
    expect(await db`select stock_on_hand::text, avg_cost::text from public.inventory_balances where product_id = ${id}`)
      .toEqual([{ stock_on_hand: '0.000', avg_cost: '0.0000' }])
    expect(await currentPrices(id)).toEqual([{ price_list: 'retail', sale_price: '0.00' }])
  })

  it('C2: without SKU → SKU-<BASE>-<random>, BASE from the name', async () => {
    const id = await create({ p_name: 'Cuaderno A4 100h' })
    expect((await product(id)).sku).toMatch(/^SKU-CUADERNO-[A-Z0-9]{1,8}$/)
  })

  it('C3: the SKU is trimmed and upper-cased', async () => {
    const id = await create({ p_sku: ' char-c3 ', p_name: 'Caracterización C3' })
    expect((await product(id)).sku).toBe('CHAR-C3')
  })

  it('C4: without id and an existing SKU → updates that product', async () => {
    const id = await create({ p_sku: 'CHAR-C4', p_name: 'Caracterización C4' })
    const again = await upsert({ p_sku: 'CHAR-C4', p_name: 'Caracterización C4 bis' })
    expect(again).toEqual({ status: 200, body: { id } })
    expect((await product(id)).name).toBe('Caracterización C4 bis')
  })

  it('C5: units resolve against the active catalog of the business', async () => {
    const outcome = async (unit: string) => {
      const res = await upsert({ p_name: 'Caracterización C5', p_unit: unit })
      return res.status === 200 ? (await product(String(res.body.id))).unit : `${res.status} ${res.body.statusMessage}`
    }
    expect({
      UNIDAD: await outcome('UNIDAD'),
      cajas: await outcome('cajas'),
      Paquetes: await outcome('Paquetes'),
      empty: await outcome(''),
      unidades: await outcome('unidades'),
      xyz: await outcome('xyz'),
      rollo: await outcome('rollo')
    }).toEqual({
      UNIDAD: 'unidad',
      cajas: 'caja',
      Paquetes: 'paquete',
      empty: 'unidad',
      // Known: «unidades» does not resolve (unidad + s = unidads). F3-T8: unknown units answer 400 (they were 500).
      unidades: '400 Unidad "unidades" no existe en catálogo',
      xyz: '400 Unidad "xyz" no existe en catálogo',
      rollo: '400 Unidad "rollo" no existe en catálogo'
    })
  })

  it('C6/C7: a new category is created after the last one; a known one is reused ignoring case and spaces', async () => {
    trackCategory('Material de Arte')
    const [{ max }] = await db`select max(sort_order) as max from public.product_categories where tenant_id = ${A}`
    const id = await create({ p_sku: 'CHAR-C6', p_name: 'Caracterización C6', p_category_name: 'Material de Arte' })
    const [created] = await db`select id, sort_order from public.product_categories where tenant_id = ${A} and name = 'Material de Arte'`
    expect(created!.sort_order).toBe(max + 10)
    expect(await product(id)).toMatchObject({ product_type: 'Material de Arte', category_id: created!.id })

    const reused = await create({ p_sku: 'CHAR-C7', p_name: 'Caracterización C7', p_category_name: ' útiles escolares ' })
    expect((await product(reused)).product_type).toBe('Útiles escolares')
  })

  it('C8: editing with no category keeps the previous one', async () => {
    const id = await create({ p_sku: 'CHAR-C8', p_name: 'Caracterización C8', p_category_name: 'Oficina' })
    await create({ p_id: id, p_sku: 'CHAR-C8', p_name: 'Caracterización C8', p_category_name: null })
    expect((await product(id)).product_type).toBe('Oficina')
  })

  it('C9: a new price closes the current one and opens another; the same price changes nothing', async () => {
    const id = await create({ p_sku: 'CHAR-C9', p_name: 'Caracterización C9', p_sale_price: 5 })
    await create({ p_id: id, p_sku: 'CHAR-C9', p_name: 'Caracterización C9', p_sale_price: 6 })
    await create({ p_id: id, p_sku: 'CHAR-C9', p_name: 'Caracterización C9', p_sale_price: 6 })
    expect(await db`select sale_price::text, is_current from public.product_prices where product_id = ${id} order by created_at, is_current`)
      .toEqual([{ sale_price: '5.00', is_current: false }, { sale_price: '6.00', is_current: true }])
    expect((await product(id)).sale_price).toBe('6.00')
  })

  it('C10/C11 inverted (F5-T13): the opening stock enters as an adjustment with its layer; an edit never writes stock', async () => {
    const id = await create({ p_sku: 'CHAR-C10', p_name: 'Caracterización C10', p_initial_stock: 7, p_initial_cost: '1.5' })
    const balance = () => db`select stock_on_hand::text, avg_cost::text from public.inventory_balances where product_id = ${id}`
    expect(await balance()).toEqual([{ stock_on_hand: '7.000', avg_cost: '1.5000' }])
    expect(await product(id)).toMatchObject({ stock_on_hand: '7.000', avg_cost: '1.5000' })
    expect(await db`select movement_type, qty::text from public.stock_movements where product_id = ${id}`)
      .toEqual([{ movement_type: 'adjustment_in', qty: '7.000' }])
    expect(await db`select source, qty_remaining::text from public.stock_cost_layers where product_id = ${id}`)
      .toEqual([{ source: 'adjustment', qty_remaining: '7.000' }])

    await create({ p_id: id, p_sku: 'CHAR-C10', p_name: 'Caracterización C10', p_initial_stock: 3, p_initial_cost: '9' })
    expect(await balance()).toEqual([{ stock_on_hand: '7.000', avg_cost: '1.5000' }])
  })

  it('C12: empty brand and barcode are stored as NULL', async () => {
    const id = await create({ p_sku: 'CHAR-C12', p_name: 'Caracterización C12', p_brand: '', p_barcode: '' })
    expect(await product(id)).toMatchObject({ brand: null, barcode: null })
  })

  it('C13: a blank name is rejected with 400', async () => {
    expect(await upsert({ p_sku: 'CHAR-C13', p_name: '   ' })).toMatchObject({
      status: 400,
      body: { statusMessage: 'Nombre obligatorio' }
    })
  })

  it('C14: the search index follows creation and renaming', async () => {
    const id = await create({ p_sku: 'CHAR-C14', p_name: 'Caracterización C14' })
    await create({ p_id: id, p_sku: 'CHAR-C14', p_name: 'Renombrado C14' })
    const [row] = await db`select search_text from public.product_search_index where product_id = ${id}`
    expect(row!.search_text).toMatch(/renombrado c14/i)
  })
})
