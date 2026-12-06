import { sql } from 'drizzle-orm'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  deleteRule,
  getRules,
  listPriceOptions,
  makePricingPorts,
  resolvePrices,
  saveRule,
  setBasePrice
} from '../../../layers/core/server/contexts/pricing'
import type { PriceResolution, RuleWrite } from '../../../layers/core/server/contexts/pricing'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { createDb } from '../../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork, type Tx } from '../../../layers/core/server/shared/infrastructure/unitOfWork'

// F4-T6: the pricing use cases over the Drizzle adapters, as app_backend on the two-business seed. Every case runs in
// a rolled-back transaction of business A (owner), so the seed stays as it was.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const B = '00000000-0000-0000-0000-000000000002'
const OWNER_A = '00000001-0000-4000-8000-000000000001'
const MINORISTA = 'c0000001-0000-4000-8000-000000000001'
const MAYORISTA = 'c0000002-0000-4000-8000-000000000002'

describe.skipIf(!url)('pricing over Drizzle', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => db)
  const admin = postgres(process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres', { max: 1 })
  const seed: Record<string, string> = {}
  let foreignProduct = ''
  let foreignRule = ''
  beforeAll(async () => {
    for (const r of await admin`select sku, id from public.products where tenant_id = ${A}`) seed[r.sku] = r.id
    foreignProduct = (await admin`select id from public.products where tenant_id = ${B} and sku = 'SEED-001'`)[0]!.id
    foreignRule = (await admin`insert into public.product_customer_group_prices (tenant_id, product_id, unit_price_base)
                               values (${B}, ${foreignProduct}, 1) returning id`)[0]!.id
  })
  afterAll(async () => {
    await admin`delete from public.product_customer_group_prices where id = ${foreignRule}`
    await Promise.all([close(), admin.end({ timeout: 5 })])
  })

  const ROLLBACK = new Error('rollback')
  const inA = (fn: Parameters<typeof uow.run>[1]) =>
    uow.run({ tenantId: A, userId: OWNER_A }, async (tx) => {
      await fn(tx)
      throw ROLLBACK
    }).catch((err) => { if (err !== ROLLBACK) throw err })
  const rows = (tx: Tx, query: ReturnType<typeof sql>) => tx.execute<Record<string, unknown>>(query)

  it('agrees with resolve_sale_item_pricing on every seed product, unit, quantity and customer', () =>
    inA(async (tx) => {
      const ports = makePricingPorts(tx, A)
      const at = new Date()
      const conversions = await rows(tx, sql`select product_id, unit_name from public.product_unit_conversions where is_active`)
      const lines = Object.values(seed).flatMap((productId) =>
        ['', ...conversions.filter((c) => c.product_id === productId).map((c) => c.unit_name as string)]
          .flatMap((unit) => ['1', '12', '50'].map((qty) => ({ productId, unit, qty }))))
      for (const customerId of [null, MINORISTA, MAYORISTA]) {
        const ours = await resolvePrices(ports, { lines, customerId, at })
        for (const [i, line] of lines.entries()) {
          const [{ r }] = (await rows(tx, sql`select public.resolve_sale_item_pricing(${line.productId}, ${line.unit},
            ${line.qty}, ${customerId}, ${at.toISOString()}) as r`)) as [{ r: Record<string, unknown> }]
          const mine: PriceResolution = ours[i]!
          expect({ ...line, uom: mine.priceUom, base: mine.priceBase, group: mine.customerGroup, source: mine.source, type: mine.ruleType,
            unit: mine.unit, qtyBase: Number(mine.qtyBase) })
            .toEqual({ ...line, uom: Number(r.price_uom).toFixed(4), base: Number(r.price_base).toFixed(4), group: r.customer_group,
              source: r.source, type: r.rule_type, unit: r.unit_name, qtyBase: Number(r.qty_base) })
        }
      }
    }))

  it('prices 20 lines in less than 150 ms', () =>
    inA(async (tx) => {
      const ports = makePricingPorts(tx, A)
      const lines = Object.values(seed).slice(0, 20).map((productId) => ({ productId, qty: '3' }))
      await resolvePrices(ports, { lines })
      const start = performance.now()
      expect(await resolvePrices(ports, { lines, customerId: MAYORISTA })).toHaveLength(20)
      expect(performance.now() - start).toBeLessThan(150)
    }))

  it('rejects products of another business or unknown, and units the product does not have', () =>
    inA(async (tx) => {
      const ports = makePricingPorts(tx, A)
      for (const productId of [foreignProduct, 'x', '00000000-0000-4000-8000-000000000000']) {
        await expect(resolvePrices(ports, { lines: [{ productId }] })).rejects.toThrow('Producto no encontrado')
      }
      await expect(resolvePrices(ports, { lines: [{ productId: seed['SEED-003']!, unit: 'caja' }] }))
        .rejects.toThrow('Unidad "caja" no configurada para este producto')
    }))

  it('lists one option per unit, base first', () =>
    inA(async (tx) => {
      const options = await listPriceOptions(makePricingPorts(tx, A), { productId: seed['SEED-001']! })
      expect(options.map((o) => [o.unit, o.factor])).toEqual([['unidad', '1'], ['caja', '20']])
    }))

  it('setBasePrice writes history only on change, copies sale_price and publishes BasePriceChanged', () =>
    inA(async (tx) => {
      const ports = makePricingPorts(tx, A)
      const id = seed['SEED-003']!
      const history = () => rows(tx, sql`select sale_price::text, is_current from public.product_prices where product_id = ${id}
        and price_list = 'retail' order by created_at, is_current`)
      const before = await history()
      await setBasePrice(ports, id, Money.of('4.256'))
      await setBasePrice(ports, id, Money.of('4.26'))
      const after = await history()
      expect(after).toHaveLength(before.length + 1)
      expect(after.filter((r) => r.is_current)).toEqual([{ sale_price: '4.26', is_current: true }])
      expect(await rows(tx, sql`select sale_price::text from public.products where id = ${id}`)).toEqual([{ sale_price: '4.26' }])
      expect(await rows(tx, sql`select payload->>'amount' as amount from public.outbox_events
        where type = 'BasePriceChanged' and payload->>'productId' = ${id}`)).toEqual([{ amount: '4.26' }])
    }))

  it('saves a rule with its canonical unit, validates it, edits it within its product and deletes it', () =>
    inA(async (tx) => {
      const ports = makePricingPorts(tx, A)
      const productId = seed['SEED-001']!
      const rule: RuleWrite = {
        id: null, kind: 'presentation', productId, unit: 'Cajas', priceUom: '90', customerGroup: 'mayorista',
        startsAt: null, endsAt: null, priority: 7, active: true
      }
      const { id } = await saveRule(ports, rule)
      const saved = (await getRules(ports, productId)).find((r) => r.id === id)
      expect(saved).toMatchObject({ kind: 'presentation', unit: 'caja', priceUom: '90.0000', customerGroup: 'mayorista', priority: 7 })

      await expect(saveRule(ports, { ...rule, priceUom: '80' })).rejects.toThrow('se cruza con otra regla de la misma prioridad')
      await expect(saveRule(ports, { ...rule, unit: 'docena' })).rejects.toThrow('Unidad "docena" no configurada para este producto')
      await expect(saveRule(ports, { ...rule, customerGroup: 'nadie' })).rejects.toThrow('el grupo "nadie" no existe o está inactivo')

      await saveRule(ports, { ...rule, id, productId: seed['SEED-003']!, priceUom: '85' })
      expect((await getRules(ports, productId)).find((r) => r.id === id)).toMatchObject({ productId, priceUom: '85.0000' })
      const [{ r }] = (await rows(tx, sql`select public.resolve_sale_item_pricing(${productId}, 'caja', 1, ${MAYORISTA}) as r`)) as [{ r: { price_uom: number } }]
      expect(r.price_uom).toBe(85)

      await deleteRule(ports, 'presentation', id)
      await expect(deleteRule(ports, 'presentation', id)).rejects.toThrow('Regla no encontrada')
      expect(await rows(tx, sql`select payload->>'action' as action from public.outbox_events
        where type = 'PriceRuleChanged' and payload->>'ruleId' = ${id} order by created_at`))
        .toEqual([{ action: 'created' }, { action: 'updated' }, { action: 'deleted' }])
    }))

  it('does not see, edit or delete the rules of another business', () =>
    inA(async (tx) => {
      const ports = makePricingPorts(tx, A)
      expect(await getRules(ports, foreignProduct)).toEqual([])
      await expect(deleteRule(ports, 'customer_group', foreignRule)).rejects.toThrow('Regla no encontrada')
      await expect(saveRule(ports, {
        id: foreignRule, kind: 'customer_group', productId: seed['SEED-001']!, unitPriceBase: '1', customerGroup: null,
        startsAt: null, endsAt: null, priority: 100, active: true
      })).rejects.toThrow('Regla no encontrada')
    }))
})
