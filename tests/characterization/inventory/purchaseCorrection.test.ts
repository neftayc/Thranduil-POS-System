import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db, enabled } from './harness'
import { api, buyThroughRoute, createProduct, removeProduct } from './routes'

// PATCH /api/purchases/items. F5-T1 fixed PC1–PC3 of create_purchase's correction; F5-T8 (correctPurchase) inverts the
// defects PC2 and PC3: base fields, layer, balance, average and movement follow the correction, and the previous
// version is kept. Only unconsumed entries can be corrected (D58).
describe.skipIf(!enabled)('purchase correction', () => {
  let product = ''
  beforeAll(async () => {
    product = await createProduct()
  })
  afterAll(async () => {
    await db`delete from public.purchase_item_corrections where purchase_item_id in (select id from public.purchase_items where product_id = ${product})`
    await removeProduct(product)
    await db.end({ timeout: 5 })
  })

  const state = async () => {
    const [s] = await db`select ib.stock_on_hand::text as balance, ib.avg_cost::text as avg,
                                (select sum(qty_remaining)::text from public.stock_cost_layers where product_id = ${product}) as layers,
                                (select sum(qty)::text from public.stock_movements where product_id = ${product}) as movements
                         from public.inventory_balances ib where ib.product_id = ${product}`
    return { ...s }
  }

  it('PC2/PC3 inverted: base qty and cost, layer, balance, average and movements follow; the previous version is kept', async () => {
    const purchaseId = await buyThroughRoute([{ product_id: product, qty: 2, unit_name: 'caja', cost_unit: 10 }])
    const [item] = await db`select id from public.purchase_items where purchase_id = ${purchaseId}`
    const body = { purchase_id: purchaseId, items: [{ id: item!.id, qty: 3, unit_name: 'Caja', cost_unit: 9 }] }

    expect(await api('correctPurchase', body)).toEqual({ status: 200, body: { ok: true, changed: 1 } })
    const [line] = await db`select unit_name, qty_uom::text, cost_unit_uom::text, total_cost::text, qty::text, cost_unit::text
                            from public.purchase_items where id = ${item!.id}`
    expect({ ...line }).toEqual({ unit_name: 'caja', qty_uom: '3.000', cost_unit_uom: '9.0000', total_cost: '27.00', qty: '36.000', cost_unit: '0.7500' })
    expect((await db`select total_cost::text from public.purchases where id = ${purchaseId}`)[0]!.total_cost).toBe('27.00')
    expect(await state()).toEqual({ balance: '36.000', avg: '0.7500', layers: '36.000', movements: '36.000' })
    const movements = await db`select movement_type, qty::text from public.stock_movements where ref_id = ${purchaseId} order by created_at, qty`
    expect(movements.map((m) => [m.movement_type, m.qty])).toEqual([['purchase', '24.000'], ['purchase_correction', '-24.000'], ['purchase_correction', '36.000']])
    const [kept] = await db`select previous->>'qtyBase' as qty, previous->>'unitCostUom' as cost from public.purchase_item_corrections where purchase_item_id = ${item!.id}`
    expect({ ...kept }).toEqual({ qty: '24.000', cost: '10.0000' })

    // A retry of the same correction changes nothing.
    expect(await api('correctPurchase', body)).toEqual({ status: 200, body: { ok: true, changed: 0 } })
    expect(await state()).toMatchObject({ balance: '36.000', movements: '36.000' })
  })

  it('D58: a consumed entry is not corrected and nothing changes', async () => {
    const purchaseId = await buyThroughRoute([{ product_id: product, qty: 5, cost_unit: 1 }])
    const [item] = await db`select id from public.purchase_items where purchase_id = ${purchaseId}`
    // One unit taken from this layer (as a sale would).
    await db`update public.stock_cost_layers set qty_remaining = qty_remaining - 1 where purchase_item_id = ${item!.id}`
    await db`update public.inventory_balances set stock_on_hand = stock_on_hand - 1 where product_id = ${product}`
    await db`insert into public.stock_movements (tenant_id, product_id, movement_type, qty, cost_unit, ref_table)
             values ('00000000-0000-0000-0000-000000000001', ${product}, 'adjustment_out', -1, 1, 'test')`
    const before = await state()
    expect(await api('correctPurchase', { purchase_id: purchaseId, items: [{ id: item!.id, qty: 6, cost_unit: 1 }] })).toEqual({
      status: 409, body: { statusMessage: 'Esta compra ya se vendió o se ajustó en parte: corrige el stock con un ajuste de inventario' }
    })
    expect(await state()).toEqual(before)
  })

  it('an unknown line, a zero qty, a bad cost or no items are rejected', async () => {
    const purchaseId = await buyThroughRoute([{ product_id: product, qty: 1, cost_unit: 1 }])
    const [item] = await db`select id from public.purchase_items where purchase_id = ${purchaseId}`
    const fix = (patch: Record<string, unknown>) =>
      api('correctPurchase', { purchase_id: purchaseId, items: [{ id: item!.id, qty: 1, unit_name: 'unidad', cost_unit: 1, ...patch }] })
    expect(await fix({ id: crypto.randomUUID() })).toEqual({ status: 400, body: { statusMessage: 'Detalle de compra inválido' } })
    expect(await fix({ qty: 0 })).toEqual({ status: 400, body: { statusMessage: 'Cantidad inválida' } })
    expect((await fix({ cost_unit: -1 })).status).toBe(400)
    expect((await api('correctPurchase', { purchase_id: purchaseId, items: [] })).status).toBe(400)
    expect((await api('correctPurchase', { purchase_id: crypto.randomUUID(), items: [{ id: item!.id, qty: 1, cost_unit: 1 }] })).status).toBe(404)
  })
})
