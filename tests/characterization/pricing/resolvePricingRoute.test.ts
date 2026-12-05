import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import resolvePricingRoute from '../../../server/api/sales/resolve-pricing.post'
import { callRoute, enabled, type Route } from '../http'

// F4-T4: current behaviour of POST /api/sales/resolve-pricing (the POS reprices each cart line with it), cases R1–R4,
// on the seed of business A. It only reads, so nothing is cleaned up.
const A = '00000000-0000-0000-0000-000000000001'

describe.skipIf(!enabled)('characterization: resolve-pricing', () => {
  const db = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const id: Record<string, string> = {}
  beforeAll(async () => {
    for (const row of await db`select sku, id from public.products where tenant_id = ${A} and sku in ('SEED-006', 'SEED-030')`) {
      id[row.sku] = row.id
    }
  })
  afterAll(() => db.end({ timeout: 5 }))

  const resolve = (body: Record<string, unknown>) => callRoute(resolvePricingRoute as unknown as Route, body)

  it('R1: answers { pricing } with the current retail price, not products.sale_price (SEED-030: 12.00 vs 13.00)', async () => {
    const res = await resolve({ product_id: id['SEED-030'], unit_name: 'unidad', qty_uom: 2, customer_id: null })
    expect(res).toEqual({
      status: 200,
      body: {
        pricing: {
          price_uom: 12, price_base: 12, factor: 1, qty_base: 2, unit_name: 'unidad', base_unit: 'unidad',
          customer_group: 'minorista', currency: 'PEN', source: 'base', rule_type: 'base'
        }
      }
    })
  })

  it('R2: an empty unit or a quantity of 0 is rejected by the route before the RPC (the SQL would take base and 1)', async () => {
    const invalid = { status: 400, body: { statusMessage: 'Datos inválidos' } }
    expect(await resolve({ product_id: id['SEED-030'], unit_name: '', qty_uom: 1 })).toEqual(invalid)
    expect(await resolve({ product_id: id['SEED-030'], unit_name: 'unidad', qty_uom: 0 })).toEqual(invalid)
  })

  it('R3: a unit the product does not have answers 500 with the SQL message', async () => {
    expect(await resolve({ product_id: id['SEED-030'], unit_name: 'docena', qty_uom: 1 }))
      .toEqual({ status: 500, body: { statusMessage: 'Unidad "docena" no configurada para este producto' } })
  })

  it('R4: the sale_at sent by the client is honoured (a date before the seed promotion drops it)', async () => {
    const line = { product_id: id['SEED-006'], unit_name: 'unidad', qty_uom: 1 }
    const now = (await resolve(line)).body.pricing as Record<string, unknown>
    const past = (await resolve({ ...line, sale_at: '2020-01-01T00:00:00Z' })).body.pricing as Record<string, unknown>
    expect([now.source, past.source]).toEqual(['base+promo_percent', 'base'])
  })
})
