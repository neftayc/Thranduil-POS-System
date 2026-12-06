import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { db, enabled } from '../../characterization/inventory/harness'
import { api, createProduct, removeProduct } from '../../characterization/inventory/routes'

// F5-T7: what POST /api/purchases/create changes on purpose over create_purchase: permission, idempotency, an optional
// past date, services rejected and validated input.
describe.skipIf(!enabled)('POST /api/purchases/create', () => {
  let product = ''
  beforeAll(async () => {
    product = await createProduct()
  })
  afterAll(async () => {
    await removeProduct(product)
    await db.end({ timeout: 5 })
  })
  const line = (extra: Record<string, unknown> = {}) => ({ product_id: product, qty: 1, cost_unit: '2.5', ...extra })

  it('P1: purchases.register — the cashier gets 403, the manager registers', async () => {
    expect((await api('createPurchase', { items: [line()] }, 'cajero@seed.test')).status).toBe(403)
    expect(await api('createPurchase', { items: [line()] }, 'encargado@seed.test')).toMatchObject({ status: 200, body: { ok: true } })
  })

  it('repeating a client_request_id, one after another or at once, returns the same purchase without a second entry', async () => {
    const body = { client_request_id: crypto.randomUUID(), items: [line({ qty: 2 })] }
    const [first, second] = [await api('createPurchase', body), await api('createPurchase', body)]
    expect(second.body.id).toBe(first.body.id)
    const [n] = await db`select count(*)::int as n from public.stock_movements where ref_id = ${String(first.body.id)}`
    expect(n!.n).toBe(1)
    // At the same time too: the second waits on the unique index and returns the first one.
    const twin = { client_request_id: crypto.randomUUID(), items: [line()] }
    const both = await Promise.all([api('createPurchase', twin), api('createPurchase', twin)])
    expect(both.map((r) => r.status)).toEqual([200, 200])
    expect(both[1].body.id).toBe(both[0].body.id)
    const [m] = await db`select count(*)::int as n from public.stock_movements where ref_id = ${String(both[0].body.id)}`
    expect(m!.n).toBe(1)
  })

  it('P11: a past date is kept and dates the layer; a future date is rejected', async () => {
    const r = await api('createPurchase', { purchase_date: '2026-11-30T10:00:00-05:00', items: [line()] })
    const [row] = await db`select pu.purchase_date = l.layer_date as same, pu.purchase_date::date::text as day
                           from public.purchases pu join public.stock_cost_layers l on l.purchase_id = pu.id where pu.id = ${String(r.body.id)}`
    expect({ ...row }).toEqual({ same: true, day: '2026-11-30' })
    expect(await api('createPurchase', { purchase_date: '2099-01-01T00:00:00Z', items: [line()] }))
      .toEqual({ status: 400, body: { statusMessage: 'La fecha de compra no puede ser futura' } })
  })

  it('INV9: a service has no stock; unknown products and bad input are rejected', async () => {
    const [service] = await db`insert into public.products (tenant_id, sku, name, unit, item_kind)
                               values ('00000000-0000-0000-0000-000000000001', ${'CHAR-SV-' + crypto.randomUUID().slice(0, 8)}, 'Servicio', 'unidad', 'service') returning id`
    try {
      expect(await api('createPurchase', { items: [line({ product_id: service!.id })] }))
        .toEqual({ status: 400, body: { statusMessage: 'Un servicio no tiene stock' } })
    } finally {
      await db`delete from public.products where id = ${service!.id}`
    }
    expect(await api('createPurchase', { items: [line({ product_id: crypto.randomUUID() })] }))
      .toEqual({ status: 404, body: { statusMessage: 'Producto no encontrado' } })
    for (const bad of [{ items: [] }, { items: [line({ qty: 0 })] }, { items: [line({ cost_unit: '-1' })] }, { items: [line({ cost_unit: '1.23456' })] }]) {
      expect((await api('createPurchase', bad)).status).toBe(400)
    }
  })
})
