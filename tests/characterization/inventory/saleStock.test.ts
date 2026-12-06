import { afterAll, describe, expect, it } from 'vitest'

import { CASHIER, OWNER, db, enabled, layers, movements, newProduct, purchase, rolledBack, stock, type Session, type Tx } from './harness'

// F5-T1 (stock part of F6-T1): what create_sale and pay_sales_order do to balance, layers and movements today. F5-T3 changes
// the balance key under both, so these must stay green there; pay_sales_order skipping FIFO (O6) is inverted in F5-T3.
describe.skipIf(!enabled)('characterization: stock effects of sales', () => {
  afterAll(() => db.end({ timeout: 5 }))

  // 10 units at 2.00 and then 10 at 3.00: two FIFO layers.
  const stocked = async (sql: Tx, as: Session['as']) => {
    const id = await newProduct(sql)
    await as(OWNER)
    await purchase(sql, [{ product_id: id, qty: 10, cost_unit: 2 }])
    await purchase(sql, [{ product_id: id, qty: 10, cost_unit: 3 }])
    await as(CASHIER)
    return id
  }
  const sell = (sql: Tx, id: string, qty: number) =>
    sql`select public.create_sale(null, 'efectivo', ${sql.json([{ product_id: id, qty, unit_name: 'unidad' }] as never)})`

  it('S1: create_sale consumes the layers in FIFO order and writes balance, product and a sale movement', async () => {
    const r = await rolledBack(async (sql, { as, admin }) => {
      const id = await stocked(sql, as)
      await sell(sql, id, 12)
      await admin()
      return { stock: await stock(sql, id), layers: await layers(sql, id), movements: await movements(sql, id) }
    })
    expect(r.stock).toEqual({ balance: '8.000', balance_avg: '2.5000', product: '8.000', product_avg: '2.5000', movements: '8.000', layers: '8.000' })
    expect(r.layers.map((l) => l.qty_remaining)).toEqual(['0.000', '8.000'])
    // The sale movement carries the FIFO cost: (10 × 2 + 2 × 3) / 12.
    expect(r.movements[2]).toEqual({ movement_type: 'sale', qty: '-12.000', cost_unit: '2.1667', ref_table: 'sales' })
  })

  it('S2: selling more than the balance fails; without layers create_sale adds an auto-balance layer', async () => {
    await expect(rolledBack(async (sql, { as }) => sell(sql, await stocked(sql, as), 21))).rejects.toThrow('Stock insuficiente')
    const r = await rolledBack(async (sql, { as, admin }) => {
      const id = await newProduct(sql)
      await sql`insert into public.inventory_balances (tenant_id, product_id, stock_on_hand, avg_cost) values (${'00000000-0000-0000-0000-000000000001'}, ${id}, 5, 1.5)`
      await as(CASHIER)
      await sell(sql, id, 2)
      await admin()
      return { stock: await stock(sql, id), layers: await layers(sql, id) }
    })
    expect(r.layers).toEqual([{ source: 'auto-balance', qty_in: '2.000', qty_remaining: '0.000', cost_unit: '1.5000' }])
    expect(r.stock).toMatchObject({ balance: '3.000', movements: '-2.000', layers: '0.000' })
  })

  it('O6: pay_sales_order lowers balance and product with a sale movement at average cost, without consuming layers', async () => {
    const r = await rolledBack(async (sql, { as, admin }) => {
      const id = await stocked(sql, as)
      const [o] = await sql`select public.create_sales_order(null, 'efectivo', ${sql.json([{ product_id: id, qty: 12, unit_name: 'unidad' }] as never)}, null) as id`
      await sql`select public.pay_sales_order(${o!.id}, 'efectivo')`
      await admin()
      return { stock: await stock(sql, id), layers: await layers(sql, id), movements: await movements(sql, id) }
    })
    expect(r.stock).toMatchObject({ balance: '8.000', product: '8.000', movements: '8.000', layers: '20.000' })
    expect(r.layers.map((l) => l.qty_remaining)).toEqual(['10.000', '10.000'])
    expect(r.movements[2]).toEqual({ movement_type: 'sale', qty: '-12.000', cost_unit: '2.5000', ref_table: 'sales' })
  })
})
