import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db, enabled } from './harness'
import { SEED_SESSION, api, buyThroughRoute, createProduct, removeProduct } from './routes'

// POST /api/inventory/{start,apply,close}. F5-T1 fixed I1–I7 of the legacy count; F5-T9 (startCount, applyCount,
// closeCount) inverts the defects I2–I6: decimals, FIFO on both sides, a relative delta (D59) and non-sellable exits.
describe.skipIf(!enabled)('inventory count', () => {
  let product = ''
  beforeAll(async () => {
    product = await createProduct()
    // 25.5 units: 24 at 1.00 (two boxes at 12) and 1.5 at 2.00.
    await buyThroughRoute([{ product_id: product, qty: 2, unit_name: 'caja', cost_unit: 12 }, { product_id: product, qty: 1.5, cost_unit: 2 }])
  })
  afterAll(async () => {
    await removeProduct(product)
    await db.end({ timeout: 5 })
  })

  /** INV1 and INV2 hold when balance, movements and layers are equal. */
  const state = async () => {
    const [s] = await db`select ib.stock_on_hand::text as balance,
                                (select sum(qty_remaining)::text from public.stock_cost_layers where product_id = ${product}) as layers,
                                (select sum(qty)::text from public.stock_movements where product_id = ${product}) as movements
                         from public.inventory_balances ib where ib.product_id = ${product}`
    return { ...s }
  }
  const lastMovement = async () => {
    const [m] = await db`select movement_type, qty::text, cost_unit::text, ref_table from public.stock_movements
                         where product_id = ${product} order by created_at desc limit 1`
    return { ...m }
  }
  const apply = (body: Record<string, unknown>) =>
    api('apply', { session_id: SEED_SESSION, product_id: product, reason: 'Conteo', ...body }, 'encargado@seed.test')

  it('I1: starting while a session is open returns that session; the cashier can start (inventory.count)', async () => {
    expect(await api('start', { notes: 'otra' }, 'cajero@seed.test'))
      .toMatchObject({ status: 200, body: { alreadyOpen: true, session: { id: SEED_SESSION, code: 'CONTEO-SEED-001' } } })
    // Applying needs inventory.apply: the cashier gets 403 before anything changes.
    expect((await api('apply', { session_id: SEED_SESSION, product_id: product, stock_final: 1, reason: 'x' }, 'cajero@seed.test')).status).toBe(403)
  })

  it('I2/I4 inverted: decimals are kept and a shortage leaves through FIFO', async () => {
    expect((await apply({ stock_final: '20.9', system_qty_at_count: '25.5' })).body)
      .toMatchObject({ changed: true, item: { system_qty_at_count: '25.500', counted: '20.900', delta_qty: '-4.600' } })
    expect(await state()).toEqual({ balance: '20.900', layers: '20.900', movements: '20.900' })
    // Taken from the oldest layer (the boxes at 1.00).
    expect(await lastMovement()).toEqual({ movement_type: 'adjustment_out', qty: '-4.600', cost_unit: '1.0000', ref_table: 'inventory_count' })
  })

  it('I3/I5 inverted (§4.4): the difference applies to the stock seen when counting, keeping later entries', async () => {
    // Counted 18 when the system said 20.9; then one more unit enters (21.9). Applying gives 19, not 18.
    await buyThroughRoute([{ product_id: product, qty: 1, cost_unit: 2 }])
    expect((await apply({ stock_final: 18, system_qty_at_count: '20.9' })).body).toMatchObject({ item: { delta_qty: '-2.900' } })
    expect(await state()).toEqual({ balance: '19.000', layers: '19.000', movements: '19.000' })
  })

  it('D41: a surplus enters as a new layer at the last purchase cost', async () => {
    await apply({ stock_final: 21, system_qty_at_count: 19 })
    expect(await lastMovement()).toEqual({ movement_type: 'adjustment_in', qty: '2.000', cost_unit: '2.0000', ref_table: 'inventory_count' })
    expect(await state()).toEqual({ balance: '21.000', layers: '21.000', movements: '21.000' })
  })

  it('I6 inverted (DP5-3): non-sellable units leave with an adjustment_out', async () => {
    expect((await apply({ stock_final: 21, system_qty_at_count: 21, non_sellable: 3 })).body).toMatchObject({ item: { non_sellable: '3.000' } })
    expect(await lastMovement()).toMatchObject({ movement_type: 'adjustment_out', qty: '-3.000' })
    expect(await state()).toEqual({ balance: '18.000', layers: '18.000', movements: '18.000' })
  })

  it('a retried line returns the applied line without moving the stock again', async () => {
    expect((await apply({ stock_final: 21, system_qty_at_count: 21, non_sellable: 3 })).body)
      .toMatchObject({ changed: false, item: { non_sellable: '3.000' } })
    // Also without system_qty_at_count: the applied line is kept as it was.
    expect((await apply({ stock_final: 21, non_sellable: 3 })).body).toMatchObject({ changed: false, item: { system_qty_at_count: '21.000' } })
    expect(await state()).toEqual({ balance: '18.000', layers: '18.000', movements: '18.000' })
  })

  it('I7: closing changes only the status; two sessions opened at once give one (unique partial index)', async () => {
    try {
      expect(await api('close', { session_id: SEED_SESSION, notes: 'fin' }, 'encargado@seed.test')).toMatchObject({ status: 200, body: { ok: true } })
      const [row] = await db`select status, notes, (select count(*)::int from public.inventory_count_items where session_id = ${SEED_SESSION} and not applied) as pending
                             from public.inventory_count_sessions where id = ${SEED_SESSION}`
      expect({ ...row }).toEqual({ status: 'closed', notes: 'fin', pending: 2 })
      expect((await api('close', { session_id: SEED_SESSION }, 'encargado@seed.test')).status).toBe(400)

      const [a, b] = await Promise.all([api('start', {}), api('start', {})])
      expect([a.body.alreadyOpen, b.body.alreadyOpen].sort()).toEqual([false, true])
      expect((a.body.session as { id: string }).id).toBe((b.body.session as { id: string }).id)
      await db`delete from public.inventory_count_sessions where id = ${(a.body.session as { id: string }).id}`
    } finally {
      await db`update public.inventory_count_sessions set status = 'open', notes = 'Conteo sintético de ejemplo', closed_at = null, closed_by = null
               where id = ${SEED_SESSION}`
    }
  })
})
