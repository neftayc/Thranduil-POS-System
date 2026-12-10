import { afterAll, describe, expect, it } from 'vitest'

import { MANAGER, db, enabled, product, rolledBack, saleRow } from './harness'
import type { Tx } from '../inventory/harness'

// F6-T1: current behaviour of create_sales_order and pay_sales_order (rules O1–O7 of fase-6 §1.2), replaced by
// createOrder and payOrder (F6-T7). O6 (FIFO when paying) is pinned and inverted in inventory/saleStock.test.ts.
// O8 (cancelling deletes the row) lives in the legacy route server/api/sales/held/[id]/delete and is inverted in F6-T7.
describe.skipIf(!enabled)('characterization: sales orders', () => {
  afterAll(() => db.end({ timeout: 5 }))

  const order = (sql: Tx, items: unknown[]) =>
    sql`select public.create_sales_order(null, 'efectivo', ${sql.json(items as never)}, null) as id`.then((r) => String(r[0]!.id))
  const orderRow = async (sql: Tx, id: string) => {
    const [o] = await sql`select order_code, status, total::text, paid_sale_id from public.sales_orders where id = ${id}`
    return { ...o }
  }

  it('O1 (fixed in F0-T9): only owner or manager set a price, with a reason; O3: the line total is rounded to 2 decimals', async () => {
    await expect(rolledBack(async (sql, { as }) =>
      order(sql, [{ product_id: await product(sql, as), qty: 1, unit_name: 'unidad', price_unit: 4 }]))).rejects.toThrow('Tu rol no permite ajuste manual de precio')
    const r = await rolledBack(async (sql, { as }) => {
      const id = await product(sql, as, '5.00', MANAGER)
      const o = await order(sql, [{ product_id: id, qty: 3, unit_name: 'unidad', price_unit: 0.335, manual_discount_reason: 'Promoción' }])
      const items = await sql`select price_unit_uom::text, total::text from public.sales_order_items where order_id = ${o}`
      return { order: await orderRow(sql, o), items: items.map((i) => ({ ...i })) }
    })
    expect(r.items).toEqual([{ price_unit_uom: '0.3350', total: '1.01' }])
    expect(r.order).toMatchObject({ status: 'open', total: '1.01' })
  })

  it('O2/O4: no stock check or reservation; the code is PED-AAAAMMDD-HHMISS-XXXX', async () => {
    const r = await rolledBack(async (sql, { as, admin }) => {
      const id = await product(sql, as)
      const o = await order(sql, [{ product_id: id, qty: 500, unit_name: 'unidad' }])
      await admin()
      const [res] = await sql`select count(*)::int as n from public.stock_reservations where product_id = ${id}`
      return { order: await orderRow(sql, o), reservations: res!.n }
    })
    expect(r.order.order_code).toMatch(/^PED-\d{8}-\d{6}-[0-9A-F]{4}$/i)
    expect(r.reservations).toBe(0)
  })

  it('O5/O7 (O7 changes on purpose): paying freezes the order prices; the sale has no seller and the reason «Cobro de pedido»', async () => {
    const r = await rolledBack(async (sql, { as, admin }) => {
      const id = await product(sql, as, '10.00')
      const o = await order(sql, [{ product_id: id, qty: 1, unit_name: 'unidad' }])
      await admin()
      await sql`update public.product_prices set sale_price = 12 where product_id = ${id}`
      await as('00000003-0000-4000-8000-000000000003')
      const [p] = await sql`select public.pay_sales_order(${o}, 'yape') as sale_id`
      const s = await saleRow(sql, String(p!.sale_id))
      return { s, order: await orderRow(sql, o) }
    })
    expect(r.s).toMatchObject({ total: '10.00', payment_method: 'yape', sold_by: null })
    expect(r.s.items[0]).toMatchObject({ price_unit_uom: '10.0000', manual_discount_reason: 'Cobro de pedido' })
    expect(r.order).toMatchObject({ status: 'paid', paid_sale_id: expect.any(String) })
  })
})
