import { afterAll, describe, expect, it } from 'vitest'

import { OWNER, db, enabled, newProduct, purchase, rolledBack, stock } from '../../characterization/inventory/harness'

// F5-T4: reconcile_stock() brings movements and layers to the balance (INV1, INV2) and logs every correction (§5.2).
describe.skipIf(!enabled)('reconcile_stock', () => {
  afterAll(() => db.end({ timeout: 5 }))

  it('adds a movement and a layer at the last purchase cost, drains extra layers in FIFO order, and skips negative or missing balances', async () => {
    const r = await rolledBack(async (sql, { as, admin }) => {
      const [short, extra, negative, orphan] = [await newProduct(sql), await newProduct(sql), await newProduct(sql), await newProduct(sql)]
      await as(OWNER)
      const older = await purchase(sql, [{ product_id: short, qty: 10, cost_unit: 2 }])
      await purchase(sql, [{ product_id: short, qty: 10, cost_unit: 3 }])
      await purchase(sql, [{ product_id: extra, qty: 10, cost_unit: 2 }])
      await purchase(sql, [{ product_id: extra, qty: 10, cost_unit: 4 }])
      await purchase(sql, [{ product_id: negative, qty: 1, cost_unit: 1 }])
      await purchase(sql, [{ product_id: orphan, qty: 1, cost_unit: 1 }])
      await admin()
      // Same transaction, same now(): the first purchase is dated a day earlier so the last cost is 3.
      await sql`update public.purchases set purchase_date = purchase_date - interval '1 day' where id = ${older}`
      // Balance written without movement or layer (catalog override, I4) and a sale that skipped FIFO (O6).
      await sql`update public.inventory_balances set stock_on_hand = stock_on_hand + 2.5 where product_id = ${short}`
      await sql`update public.inventory_balances set stock_on_hand = 6 where product_id = ${extra}`
      await sql`update public.inventory_balances set stock_on_hand = -1 where product_id = ${negative}`
      await sql`delete from public.inventory_balances where product_id = ${orphan}`

      const log = await sql`select product_id, action, qty::text, unit_cost::text from public.reconcile_stock()`
      const byProduct = (id: string) => log.filter((l) => l.product_id === id).map(({ action, qty, unit_cost }) => ({ action, qty, unit_cost }))
      return {
        short: { log: byProduct(short), stock: await stock(sql, short) },
        extra: { log: byProduct(extra), stock: await stock(sql, extra) },
        negative: { log: byProduct(negative), stock: await stock(sql, negative) },
        orphan: byProduct(orphan),
        again: (await sql`select count(*)::int as n from public.reconcile_stock()`)[0]!.n
      }
    })

    expect(r.short.log).toEqual([
      { action: 'movement', qty: '2.500', unit_cost: '2.5000' },
      { action: 'layer_in', qty: '2.500', unit_cost: '3.0000' },
      { action: 'product_stock_diff', qty: null, unit_cost: null }
    ])
    expect(r.short.stock).toMatchObject({ balance: '22.500', movements: '22.500', layers: '22.500' })

    expect(r.extra.log).toEqual([
      { action: 'movement', qty: '-14.000', unit_cost: '3.0000' },
      { action: 'layer_out', qty: '10.000', unit_cost: '2.0000' },
      { action: 'layer_out', qty: '4.000', unit_cost: '4.0000' },
      { action: 'product_stock_diff', qty: null, unit_cost: null }
    ])
    expect(r.extra.stock).toMatchObject({ balance: '6.000', movements: '6.000', layers: '6.000' })

    expect(r.negative.log).toEqual([{ action: 'negative_balance', qty: null, unit_cost: null }])
    expect(r.negative.stock).toMatchObject({ balance: '-1.000', movements: '1.000', layers: '1.000' })

    expect(r.orphan).toEqual([{ action: 'missing_balance', qty: null, unit_cost: null }])

    // Idempotent: a second run changes nothing and does not repeat the logged findings.
    expect(r.again).toBe(0)
  })
})
