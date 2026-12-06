import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db, enabled } from './harness'
import { api, buyThroughRoute, createProduct, removeProduct } from './routes'

// F5-T1: current behaviour of PATCH /api/purchases/items (rules PC1–PC3 of fase-5 §1.1). PC2 and PC3 are defects that
// correctPurchase fixes on purpose (F5-T8 inverts these expectations).
describe.skipIf(!enabled)('characterization: purchase correction', () => {
  let product = ''
  beforeAll(async () => {
    product = await createProduct()
  })
  afterAll(async () => {
    await removeProduct(product)
    await db.end({ timeout: 5 })
  })

  it('PC1–PC3: only the entered fields and the totals change; base qty/cost, layer, balance and movement stay', async () => {
    const purchaseId = await buyThroughRoute([{ product_id: product, qty: 2, unit_name: 'caja', cost_unit: 10 }])
    const [item] = await db`select id from public.purchase_items where purchase_id = ${purchaseId}`

    expect(await api('correctPurchase', { purchase_id: purchaseId, items: [{ id: item!.id, qty: 3, unit_name: 'Caja', cost_unit: 9 }] }))
      .toEqual({ status: 200, body: { ok: true } })

    const [line] = await db`select unit_name, qty_uom::text, cost_unit_uom::text, total_cost::text, qty::text, cost_unit::text
                            from public.purchase_items where id = ${item!.id}`
    const [header] = await db`select total_cost::text from public.purchases where id = ${purchaseId}`
    // PC1: entered unit, qty, cost and line total, then the purchase total.
    // PC2 (defect): qty and cost_unit in base units keep the original 24 and 0.8333.
    expect({ ...line }).toEqual({ unit_name: 'caja', qty_uom: '3.000', cost_unit_uom: '9.0000', total_cost: '27.00', qty: '24.000', cost_unit: '0.8333' })
    expect(header!.total_cost).toBe('27.00')

    // PC3 (defect): stock, average cost, layer and movement still say 24 units at 0.8333.
    const [s] = await db`select ib.stock_on_hand::text as balance, ib.avg_cost::text as avg,
                                (select sum(qty_remaining)::text from public.stock_cost_layers where product_id = ${product}) as layers,
                                (select sum(qty)::text from public.stock_movements where product_id = ${product}) as movements
                         from public.inventory_balances ib where ib.product_id = ${product}`
    expect({ ...s }).toEqual({ balance: '24.000', avg: '0.8333', layers: '24.000', movements: '24.000' })
  })

  it('PC1: an unknown line, empty unit, zero qty or negative cost fail before writing', async () => {
    const purchaseId = await buyThroughRoute([{ product_id: product, qty: 1, cost_unit: 1 }])
    const [item] = await db`select id from public.purchase_items where purchase_id = ${purchaseId}`
    const fix = (patch: Record<string, unknown>) =>
      api('correctPurchase', { purchase_id: purchaseId, items: [{ id: item!.id, qty: 1, unit_name: 'unidad', cost_unit: 1, ...patch }] })
    expect(await fix({ id: crypto.randomUUID() })).toEqual({ status: 400, body: { statusMessage: 'Detalle de compra inválido' } })
    expect(await fix({ unit_name: ' ' })).toEqual({ status: 400, body: { statusMessage: 'Unidad inválida' } })
    expect(await fix({ qty: 0 })).toEqual({ status: 400, body: { statusMessage: 'Cantidad inválida' } })
    expect(await fix({ cost_unit: -1 })).toEqual({ status: 400, body: { statusMessage: 'Costo inválido' } })
    expect(await api('correctPurchase', { purchase_id: purchaseId, items: [] })).toEqual({ status: 400, body: { statusMessage: 'Items inválidos' } })
  })
})
