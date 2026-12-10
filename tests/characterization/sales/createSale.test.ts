import { afterAll, describe, expect, it } from 'vitest'

import { CASHIER, MANAGER, OWNER, db, enabled, product, rolledBack, sale, saleRow } from './harness'

// F6-T1: current behaviour of create_sale (rules S1–S20 of fase-6 §1.1), the RPC registerSale replaces (F6-T5).
// The stock rules S11–S16 and S18 are pinned in tests/characterization/inventory/saleStock.test.ts (F5-T1).
describe.skipIf(!enabled)('characterization: create_sale', () => {
  afterAll(() => db.end({ timeout: 5 }))

  const line = (id: string, extra: Record<string, unknown> = {}) => ({ product_id: id, qty: 1, unit_name: 'unidad', ...extra })

  it('S1: without a session it fails; the items must be an array', async () => {
    await expect(rolledBack(async (sql, { as }) => {
      const id = await product(sql, as)
      await sql`select set_config('request.jwt.claims', '{}', true)`
      return sale(sql, [line(id)])
    })).rejects.toThrow()
    await expect(rolledBack(async (sql, { as }) => {
      await as(CASHIER)
      return sql`select public.create_sale(null, 'efectivo', '{}'::jsonb)`
    })).rejects.toThrow()
  })

  it('S2 (changes on purpose, SV16): the method resolves by code or label; an unknown one becomes efectivo silently', async () => {
    const methods = await rolledBack(async (sql, { as }) => {
      const id = await product(sql, as)
      const rows = []
      for (const m of ['yape', 'Tarjeta', 'bitcoin']) rows.push((await saleRow(sql, await sale(sql, [line(id)], m))).payment_method)
      return rows
    })
    expect(methods).toEqual(['yape', 'tarjeta', 'efectivo'])
  })

  it('S7/S10/S17/S20: automatic price, base price per unit and line total; the sale has no number, series or status', async () => {
    const r = await rolledBack(async (sql, { as }) => {
      const id = await product(sql, as, '1.50')
      const s = await saleRow(sql, await sale(sql, [line(id, { qty: 1, unit_name: 'caja' })]))
      const columns = await sql`select column_name from information_schema.columns where table_name = 'sales' and column_name in ('number', 'series', 'status')`
      return { s, columns: columns.length }
    })
    // A box is 12 units at 1.50: 18.00 per box.
    expect(r.s.items).toEqual([expect.objectContaining({ qty: '12.000', price_unit_uom: '18.0000', price_unit: '1.5000', factor_to_base: '12.000000', total: '18.00', unit_name: 'caja' })])
    expect(r.s.total).toBe('18.00')
    expect(r.columns).toBe(0)
  })

  it('S3/S8: a manual price needs owner or manager and a reason; the cashier is rejected', async () => {
    await expect(rolledBack(async (sql, { as }) => sale(sql, [line(await product(sql, as), { price_unit: 4, manual_discount_reason: 'x' })])))
      .rejects.toThrow()
    await expect(rolledBack(async (sql, { as }) => sale(sql, [line(await product(sql, as, '5.00', MANAGER), { price_unit: 4 })])))
      .rejects.toThrow()
    const r = await rolledBack(async (sql, { as }) =>
      saleRow(sql, await sale(sql, [line(await product(sql, as, '5.00', MANAGER), { price_unit: 4, manual_discount_reason: 'Cliente frecuente' })])))
    expect(r.items[0]).toMatchObject({ price_unit_uom: '4.0000', auto_price_unit: '5.0000', manual_discount_reason: 'Cliente frecuente' })
  })

  it('S9: % first, then amount; an explicit different price replaces both; below 0.0001 it is not manual', async () => {
    const r = await rolledBack(async (sql, { as }) => {
      const id = await product(sql, as, '10.00', OWNER)
      const final = async (extra: Record<string, unknown>) =>
        (await saleRow(sql, await sale(sql, [line(id, { manual_discount_reason: 'Prueba', ...extra })]))).items[0]!.price_unit_uom
      return {
        pctAndAmount: await final({ manual_discount_pct: 10, manual_discount_amount: 1 }),
        pctAndPrice: await final({ manual_discount_pct: 10, price_unit: 7 }),
        tolerance: (await saleRow(sql, await sale(sql, [line(id, { price_unit: 10.00005 })]))).items[0]!.price_unit_uom
      }
    })
    expect(r).toEqual({ pctAndAmount: '8.0000', pctAndPrice: '7.0000', tolerance: '10.0000' })
  })

  it('S4/S5: another seller needs owner or manager; approved_by must be the caller with that role', async () => {
    await expect(rolledBack(async (sql, { as }) => sale(sql, [line(await product(sql, as))], 'efectivo', MANAGER))).rejects.toThrow()
    await expect(rolledBack(async (sql, { as }) => sale(sql, [line(await product(sql, as))], 'efectivo', null, CASHIER))).rejects.toThrow()
    const r = await rolledBack(async (sql, { as }) =>
      saleRow(sql, await sale(sql, [line(await product(sql, as, '5.00', MANAGER))], 'efectivo', CASHIER, MANAGER)))
    expect(r).toMatchObject({ sold_by: CASHIER, approved_by: MANAGER, created_by: MANAGER })
    const self = await rolledBack(async (sql, { as }) => saleRow(sql, await sale(sql, [line(await product(sql, as))])))
    expect(self).toMatchObject({ sold_by: CASHIER, approved_by: null })
  })

  it('S6/S12: qty must be positive and the stock enough', async () => {
    await expect(rolledBack(async (sql, { as }) => sale(sql, [line(await product(sql, as), { qty: 0 })]))).rejects.toThrow()
    await expect(rolledBack(async (sql, { as }) => sale(sql, [line(await product(sql, as), { qty: 21 })]))).rejects.toThrow('Stock insuficiente')
  })

  it('S17/S19 (changes on purpose, SV1): lines are not rounded before the sum, so the header can differ from the stored lines', async () => {
    const r = await rolledBack(async (sql, { as }) => {
      const id = await product(sql, as, '0.01', OWNER)
      // Three lines of 1.5 × 0.01 = 0.015: each stored as 0.02 (half up), the header as round(0.045) = 0.05, not 0.06.
      return saleRow(sql, await sale(sql, [line(id, { qty: 1.5 }), line(id, { qty: 1.5 }), line(id, { qty: 1.5 })]))
    })
    expect(r.items.map((i) => i.total)).toEqual(['0.02', '0.02', '0.02'])
    expect(r.total).toBe('0.05')
  })
})
