import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db, enabled } from './harness'
import { SEED_SESSION, api, buyThroughRoute, createProduct, removeProduct } from './routes'

// F5-T1: current behaviour of POST /api/inventory/{start,apply,close} (rules I1–I7 of fase-5 §1.1). I2–I5 are defects that
// the count use cases fix on purpose (F5-T9 inverts these expectations).
describe.skipIf(!enabled)('characterization: inventory count', () => {
  let product = ''
  beforeAll(async () => {
    product = await createProduct()
    // 25.5 units: two boxes plus a fraction, in two layers.
    await buyThroughRoute([{ product_id: product, qty: 2, unit_name: 'caja', cost_unit: 12 }, { product_id: product, qty: 1.5, cost_unit: 2 }])
  })
  afterAll(async () => {
    await removeProduct(product)
    await db.end({ timeout: 5 })
  })

  const state = async () => {
    const [s] = await db`select ib.stock_on_hand::text as balance, p.stock_on_hand::text as product,
                                (select sum(qty_remaining)::text from public.stock_cost_layers where product_id = ${product}) as layers,
                                (select sum(qty)::text from public.stock_movements where product_id = ${product}) as movements
                         from public.inventory_balances ib join public.products p on p.id = ib.product_id where ib.product_id = ${product}`
    return { ...s }
  }
  const apply = (body: Record<string, unknown>) =>
    api('apply', { session_id: SEED_SESSION, product_id: product, reason: 'Conteo', ...body }, 'encargado@seed.test')

  it('I1: starting while a session is open returns that session; any role can start (inventory.count)', async () => {
    const r = await api('start', { notes: 'otra' }, 'cajero@seed.test')
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ alreadyOpen: true, session: { id: SEED_SESSION, code: 'CONTEO-SEED-001' } })
  })

  it('I2/I3: the system stock and the count are truncated to integers; the balance gets the absolute count', async () => {
    // 25.5 → 25 and 25.9 → 25: no difference, nothing written. The count line stores integers.
    expect(await apply({ stock_final: 25.9 })).toEqual({ status: 200, body: { ok: true, changed: false } })
    const r = await apply({ stock_final: 20.9 })
    expect(r.body).toMatchObject({ ok: true, changed: true, item: { stock_system: 25, counted: 20, delta_qty: -5 } })
    // I2 (defect): the half unit is lost from the balance, which no longer matches movements and layers.
    expect(await state()).toMatchObject({ balance: '20.000', product: '20.000', movements: '20.500' })
  })

  it('I4: the adjustment is an `adjust` movement at average cost and does not touch the FIFO layers', async () => {
    const [m] = await db`select movement_type, qty::text, ref_table, ref_id from public.stock_movements
                         where product_id = ${product} and movement_type = 'adjust'`
    expect({ ...m }).toEqual({ movement_type: 'adjust', qty: '-5.000', ref_table: 'inventory_count', ref_id: SEED_SESSION })
    // I4 (defect): the layers still hold 25.5.
    expect((await state()).layers).toBe('25.500')
  })

  it('I3/I5: the count is written as an absolute value read at apply time, erasing a change made after counting', async () => {
    // Counted 20 earlier; meanwhile another entry adds 1 (balance 21). Applying 20 sets 20 again: the entry is erased.
    await buyThroughRoute([{ product_id: product, qty: 1, cost_unit: 2 }])
    expect((await state()).balance).toBe('21.000')
    expect((await apply({ stock_final: 20 })).body).toMatchObject({ changed: true, item: { stock_system: 21, delta_qty: -1 } })
    expect((await state()).balance).toBe('20.000')
    // I5: balance, product, movement and count line are four separate writes without a transaction or lock; the
    // concurrent case is covered by the concurrency tests of F5-T6.
  })

  it('I6: non_sellable is stored but not subtracted', async () => {
    expect((await apply({ stock_final: 18, non_sellable: 3 })).body).toMatchObject({ item: { non_sellable: 3, stock_final: 18 } })
    expect((await state()).balance).toBe('18.000')
  })

  it('I7: closing only changes the status of the session', async () => {
    // One open session per location (F5-T3): the seed session is closed and reopened afterwards. Its two unapplied lines stay so.
    try {
      expect(await api('close', { session_id: SEED_SESSION, notes: 'fin' }, 'encargado@seed.test')).toMatchObject({ status: 200, body: { ok: true } })
      const [row] = await db`select status, notes, (select count(*)::int from public.inventory_count_items where session_id = ${SEED_SESSION} and not applied) as pending
                             from public.inventory_count_sessions where id = ${SEED_SESSION}`
      expect({ ...row }).toEqual({ status: 'closed', notes: 'fin', pending: 2 })
    } finally {
      await db`update public.inventory_count_sessions set status = 'open', notes = 'Conteo sintético de ejemplo', closed_at = null, closed_by = null
               where id = ${SEED_SESSION}`
    }
  })
})
