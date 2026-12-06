import { afterAll, describe, expect, it } from 'vitest'

import { CASHIER, MANAGER, OWNER, db, enabled, layers, movements, newProduct, purchase, rolledBack, stock } from './harness'

// F5-T1: current behaviour of create_purchase (rules P1–P11 of fase-5 §1.1), the RPC that registerPurchase replaces (F5-T7).
describe.skipIf(!enabled)('characterization: create_purchase', () => {
  afterAll(() => db.end({ timeout: 5 }))

  it('P1: owner and manager register; a cashier gets 42501 (F0-T9)', async () => {
    for (const user of [OWNER, MANAGER]) {
      await rolledBack(async (sql, { as }) => {
        const id = await newProduct(sql)
        await as(user)
        await purchase(sql, [{ product_id: id, qty: 1, cost_unit: 1 }])
      })
    }
    await expect(rolledBack(async (sql, { as }) => {
      const id = await newProduct(sql)
      await as(CASHIER)
      await purchase(sql, [{ product_id: id, qty: 1, cost_unit: 1 }])
    })).rejects.toMatchObject({ code: '42501', message: 'Tu rol no permite esta operación' })
  })

  it('P2: items must be an array; qty > 0, cost >= 0 and an existing product', async () => {
    const fails = (items: unknown) => rolledBack(async (sql, { as }) => {
      const id = await newProduct(sql)
      await as(OWNER)
      await sql`select public.create_purchase(null, null, ${sql.json((typeof items === 'function' ? items(id) : items) as never)})`
    })
    await expect(fails({ product_id: 'x' })).rejects.toThrow('Items invalidos')
    await expect(fails((id: string) => [{ product_id: id, qty: 0, cost_unit: 1 }])).rejects.toThrow('Cantidad invalida')
    await expect(fails((id: string) => [{ product_id: id, qty: 1, cost_unit: -1 }])).rejects.toThrow('Costo invalido')
    await expect(fails([{ product_id: crypto.randomUUID(), qty: 1, cost_unit: 1 }])).rejects.toThrow('Producto no encontrado')
  })

  it('P3/P7/P8/P9/P10: a box of 12 is stored in base units with the cost per unit; line and purchase totals', async () => {
    const r = await rolledBack(async (sql, { as }) => {
      const id = await newProduct(sql)
      await as(OWNER)
      const purchaseId = await purchase(sql, [
        { product_id: id, qty: 2, unit_name: 'Caja', cost_unit: 10 },
        { product_id: id, qty: 1.5, cost_unit: 0.333 }
      ])
      await sql`reset role`
      const items = await sql`select unit_name, qty_uom::text, factor_to_base::text, cost_unit_uom::text, qty::text,
                                     cost_unit::text, total_cost::text
                              from public.purchase_items where purchase_id = ${purchaseId} order by qty desc`
      const [p] = await sql`select total_cost::text, (purchase_date = now()) as now_date from public.purchases where id = ${purchaseId}`
      return { items: items.map((i) => ({ ...i })), purchase: { ...p }, layers: await layers(sql, id), movements: await movements(sql, id) }
    })
    expect(r.items).toEqual([
      { unit_name: 'caja', qty_uom: '2.000', factor_to_base: '12.000000', cost_unit_uom: '10.0000', qty: '24.000', cost_unit: '0.8333', total_cost: '20.00' },
      { unit_name: 'unidad', qty_uom: '1.500', factor_to_base: '1.000000', cost_unit_uom: '0.3330', qty: '1.500', cost_unit: '0.3330', total_cost: '0.50' }
    ])
    // P10: the sum is not rounded per line (20 + 0.4995 → 20.50).
    expect(r.purchase).toEqual({ total_cost: '20.50', now_date: true })
    expect(r.layers).toEqual([
      { source: 'purchase', qty_in: '24.000', qty_remaining: '24.000', cost_unit: '0.8333' },
      { source: 'purchase', qty_in: '1.500', qty_remaining: '1.500', cost_unit: '0.3330' }
    ])
    expect(r.movements).toEqual([
      { movement_type: 'purchase', qty: '1.500', cost_unit: '0.3330', ref_table: 'purchases' },
      { movement_type: 'purchase', qty: '24.000', cost_unit: '0.8333', ref_table: 'purchases' }
    ])
  })

  it('P4/P5/P6: creates the balance, weighted average cost, written in inventory_balances and products', async () => {
    const r = await rolledBack(async (sql, { as }) => {
      const id = await newProduct(sql, '5')
      const before = await sql`select count(*)::int as n from public.inventory_balances where product_id = ${id}`
      await as(OWNER)
      await purchase(sql, [{ product_id: id, qty: 10, cost_unit: 2 }])
      await purchase(sql, [{ product_id: id, qty: 30, cost_unit: 3 }])
      await sql`reset role`
      const [b] = await sql`select min_stock::text from public.inventory_balances where product_id = ${id}`
      return { before: before[0]!.n, after: await stock(sql, id), minStock: b!.min_stock }
    })
    expect(r.before).toBe(0)
    // (10 × 2 + 30 × 3) / 40 = 2.75
    expect(r.after).toEqual({ balance: '40.000', balance_avg: '2.7500', product: '40.000', product_avg: '2.7500', movements: '40.000', layers: '40.000' })
    expect(r.minStock).toBe('5.000')
  })

  it('P11: there is no date parameter; the purchase is dated now()', async () => {
    const [fn] = await db`select pg_get_function_arguments('public.create_purchase(uuid, text, jsonb)'::regprocedure) as args`
    expect(fn!.args).toBe('p_supplier_id uuid, p_invoice_no text, p_items jsonb')
  })
})
