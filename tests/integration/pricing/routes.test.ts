import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import createRule from '../../../layers/core/server/api/pricing/[kind].post'
import deleteRule from '../../../layers/core/server/api/pricing/[kind]/[id].delete'
import updateRule from '../../../layers/core/server/api/pricing/[kind]/[id].patch'
import catalogs from '../../../layers/core/server/api/pricing/catalogs.get'
import resolveBatch from '../../../layers/core/server/api/pricing/resolve-batch.post'
import rules from '../../../layers/core/server/api/pricing/rules.get'
import resolvePricing from '../../../layers/core/server/api/sales/resolve-pricing.post'
import { callRoute, enabled, type Route } from '../../characterization/http'

// F4-T8: the pricing routes with real seed sessions of business A. resolve-pricing keeps the contract the POS used
// (characterized in F4-T4 as R1–R4); the changes are noted per case. Rules created here are removed in afterAll.
const A = '00000000-0000-0000-0000-000000000001'
const CASHIER = 'cajero@seed.test'
const MANAGER = 'encargado@seed.test'

describe.skipIf(!enabled)('pricing routes', () => {
  const db = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const id: Record<string, string> = {}
  beforeAll(async () => {
    for (const row of await db`select sku, id from public.products where tenant_id = ${A} and sku in ('SEED-001', 'SEED-006', 'SEED-030')`) {
      id[row.sku] = row.id
    }
  })
  afterAll(async () => {
    await db`delete from public.product_presentation_prices where product_id = ${id['SEED-001']!} and priority = 7`
    await db`delete from public.product_promotions where product_id = ${id['SEED-001']!} and name = 'Ruta T8'`
    await db.end({ timeout: 5 })
  })

  const call = (route: unknown, ...args: Parameters<typeof callRoute> extends [Route, ...infer R] ? R : never) =>
    callRoute(route as Route, ...args)
  const resolve = (body: Record<string, unknown>, as?: string) => call(resolvePricing, body, {}, { as })

  it('R1: resolve-pricing answers { pricing } with the current retail price; amounts are now numeric strings', async () => {
    expect(await resolve({ product_id: id['SEED-030'], unit_name: 'unidad', qty_uom: 2, customer_id: null })).toEqual({
      status: 200,
      body: {
        pricing: {
          price_uom: '12.0000', price_base: '12.0000', factor: '1', qty_base: '2', unit_name: 'unidad', base_unit: 'unidad',
          customer_group: 'minorista', currency: 'PEN', source: 'base', rule_type: 'base', applied_rule_ids: []
        }
      }
    })
  })

  it('R2/R3: empty unit or quantity 0 → 400; a unit the product does not have is now 400 (was 500)', async () => {
    expect(await resolve({ product_id: id['SEED-030'], unit_name: '', qty_uom: 1 })).toMatchObject({ status: 400 })
    expect(await resolve({ product_id: id['SEED-030'], unit_name: 'unidad', qty_uom: 0 })).toMatchObject({ status: 400 })
    expect(await resolve({ product_id: id['SEED-030'], unit_name: 'docena', qty_uom: 1 }))
      .toEqual({ status: 400, body: { statusMessage: 'Unidad "docena" no configurada para este producto' } })
  })

  it('R4: sale_at is honoured for the owner and ignored for a cashier (the seed promotion is current)', async () => {
    const line = { product_id: id['SEED-006'], unit_name: 'unidad', qty_uom: 1, sale_at: '2020-01-01T00:00:00Z' }
    const source = async (as?: string) => ((await resolve(line, as)).body.pricing as Record<string, unknown>).source
    expect([await source(), await source(CASHIER)]).toEqual(['base', 'base+promo_percent'])
  })

  it('resolve-batch prices the whole cart in one request, in order, as resolve-pricing does line by line', async () => {
    const lines = [
      { product_id: id['SEED-001'], unit_name: 'caja', qty_uom: 1 },
      { product_id: id['SEED-006'], unit_name: 'unidad', qty_uom: '3' },
      { product_id: id['SEED-030'], unit_name: 'unidad', qty_uom: 2 }
    ]
    const batch = await call(resolveBatch, { lines }, {}, { as: CASHIER })
    const single = await Promise.all(lines.map(async (l) => (await resolve(l, CASHIER)).body.pricing))
    expect(batch).toEqual({ status: 200, body: { pricing: single } })
    expect((await call(resolveBatch, { lines: [] })).status).toBe(400)
  })

  it('catalogs and rules are for the owner (pricing.edit)', async () => {
    const res = await call(catalogs)
    expect(res.status).toBe(200)
    expect((res.body.products as { id: string; sale_price: string }[]).find((p) => p.id === id['SEED-030'])).toMatchObject({ sale_price: '12.00' })
    expect(res.body.customerGroups).toEqual(expect.arrayContaining([{ code: 'minorista', label: expect.any(String) }]))
    expect((await call(catalogs, undefined, {}, { as: MANAGER })).status).toBe(403)
    expect((await call(rules, undefined, {}, { as: MANAGER, query: { product_id: id['SEED-001']! } })).status).toBe(403)
  })

  it('creates, reads, partially edits and deletes a rule, with the new validation messages', async () => {
    const product = id['SEED-001']!
    const created = await call(createRule, { product_id: product, unit_name: 'Cajas', price_uom: 95.5, priority: 7 }, { kind: 'presentation' })
    expect(created).toMatchObject({ status: 200, body: { ok: true } })
    const ruleId = created.body.id as string
    const read = async () => ((await call(rules, undefined, {}, { query: { product_id: product } })).body.presentationRules as Record<string, unknown>[])
      .find((r) => r.id === ruleId)
    expect(await read()).toMatchObject({ unit_name: 'caja', price_uom: '95.5000', customer_group: null, priority: 7, active: true })

    expect(await call(updateRule, { active: false }, { kind: 'presentation', id: ruleId })).toMatchObject({ status: 200 })
    expect(await read()).toMatchObject({ unit_name: 'caja', price_uom: '95.5000', active: false })

    const promo = await call(createRule, { product_id: product, name: 'Ruta T8', promo_type: 'percent', promo_value: 5, starts_at: '2026-01-01T00:00:00Z' },
      { kind: 'promotion' })
    expect(await call(updateRule, { starts_at: null }, { kind: 'promotion', id: promo.body.id as string }))
      .toEqual({ status: 400, body: { statusMessage: 'Regla de precio inválida: la promoción necesita fecha de inicio' } })

    expect(await call(createRule, { product_id: product, name: 'Ruta T8', promo_type: 'percent', promo_value: 120, starts_at: '2026-01-01T00:00:00Z' },
      { kind: 'promotion' })).toEqual({ status: 400, body: { statusMessage: 'Regla de precio inválida: el porcentaje no puede pasar de 100' } })
    expect((await call(createRule, { product_id: product }, { kind: 'wholesale' })).status).toBe(400)
    expect((await call(createRule, { product_id: product, unit_price_base: 1 }, { kind: 'otra' })).status).toBe(404)
    expect((await call(createRule, { product_id: product, unit_price_base: 1 }, { kind: 'customer-group-price' }, { as: MANAGER })).status).toBe(403)

    expect(await call(deleteRule, undefined, { kind: 'presentation', id: ruleId })).toEqual({ status: 200, body: { ok: true } })
    expect(await call(deleteRule, undefined, { kind: 'presentation', id: ruleId }))
      .toEqual({ status: 404, body: { statusMessage: 'Regla no encontrada' } })
  })
})
