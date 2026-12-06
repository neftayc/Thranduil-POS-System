import { sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'

import { computeLineTax, makePricingPorts, resolvePrices, summarizeTaxes } from '../../layers/core/server/contexts/pricing'
import type { PriceLine } from '../../layers/core/server/contexts/pricing'
import { Money } from '../../layers/core/server/shared/domain/money'
import { Quantity } from '../../layers/core/server/shared/domain/quantity'
import { createDb } from '../../layers/core/server/shared/infrastructure/db/client'
import { createUnitOfWork, type Tx } from '../../layers/core/server/shared/infrastructure/unitOfWork'

// F4-T7 · Parity between the TypeScript engine (resolvePrices) and resolve_sale_item_pricing, which create_sale still
// uses. Required in CI until Phase 6 removes the SQL function; then this file goes too.
// Everything runs as app_backend in rolled-back transactions of business A. Rules get distinct created_at values:
// rules inserted in one transaction share now(), and the SQL order between them would be undefined.
const url = process.env.DATABASE_URL
const A = '00000000-0000-0000-0000-000000000001'
const OWNER_A = '00000001-0000-4000-8000-000000000001'
const MINORISTA = 'c0000001-0000-4000-8000-000000000001'
const MAYORISTA = 'c0000002-0000-4000-8000-000000000002'
const AT = new Date('2026-06-15T12:00:00Z')
const day = (n: number) => new Date(AT.getTime() + n * 86_400_000).toISOString()

type Scope = { group?: string | null; priority?: number; starts?: number | null; ends?: number | null; active?: boolean }
type Rule =
  | ({ kind: 'group'; price: string } & Scope)
  | ({ kind: 'presentation'; unit: string; price: string } & Scope)
  | ({ kind: 'wholesale'; minQty: string; price: string } & Scope)
  | ({ kind: 'promotion'; type: 'percent' | 'fixed_price_uom'; value: string; unit?: string | null; minQty?: string } & Scope)
type Line = { unit: string; qty: string; customer: string | null }

describe.skipIf(!url)('parity: resolvePrices vs resolve_sale_item_pricing', () => {
  const { db, close } = createDb(url ?? 'postgresql://unused@127.0.0.1:1/x', { max: 1 })
  const uow = createUnitOfWork(() => db)
  afterAll(() => close())

  const ROLLBACK = new Error('rollback')
  const inA = (fn: Parameters<typeof uow.run>[1]) =>
    uow.run({ tenantId: A, userId: OWNER_A }, async (tx) => {
      await fn(tx)
      throw ROLLBACK
    }).catch((err) => { if (err !== ROLLBACK) throw err })

  const one = async (tx: Tx, query: ReturnType<typeof sql>) => (await tx.execute<Record<string, unknown>>(query))[0]!

  let seq = 0
  const insertRule = (tx: Tx, productId: string, rule: Rule) => {
    const created = new Date(Date.UTC(2026, 0, 1, 0, 0, ++seq)).toISOString()
    const group = rule.group ?? null
    const priority = rule.priority ?? 100
    const starts = rule.starts == null ? null : day(rule.starts)
    const ends = rule.ends == null ? null : day(rule.ends)
    const active = rule.active ?? true
    switch (rule.kind) {
      case 'group': return tx.execute(sql`insert into public.product_customer_group_prices
        (product_id, customer_group, unit_price_base, priority, starts_at, ends_at, active, created_at)
        values (${productId}, ${group}, ${rule.price}, ${priority}, ${starts}, ${ends}, ${active}, ${created})`)
      case 'presentation': return tx.execute(sql`insert into public.product_presentation_prices
        (product_id, unit_name, customer_group, price_uom, priority, starts_at, ends_at, active, created_at)
        values (${productId}, ${rule.unit}, ${group}, ${rule.price}, ${priority}, ${starts}, ${ends}, ${active}, ${created})`)
      case 'wholesale': return tx.execute(sql`insert into public.product_wholesale_tiers
        (product_id, customer_group, min_qty_base, unit_price_base, priority, starts_at, ends_at, active, created_at)
        values (${productId}, ${group}, ${rule.minQty}, ${rule.price}, ${priority}, ${starts}, ${ends}, ${active}, ${created})`)
      case 'promotion': return tx.execute(sql`insert into public.product_promotions
        (product_id, name, unit_name, customer_group, promo_type, promo_value, min_qty_base, priority, starts_at, ends_at, active, created_at)
        values (${productId}, 'promo', ${rule.unit ?? null}, ${group}, ${rule.type}, ${rule.value}, ${rule.minQty ?? '1'}, ${priority},
                ${day(rule.starts ?? -1)}, ${ends}, ${active}, ${created})`)
    }
  }

  // Prices `lines` both ways and compares the R10 fields (or the error message).
  const compare = async (tx: Tx, productId: string, rules: Rule[], lines: Line[], label: string) => {
    await tx.transaction(async (sp) => {
      for (const rule of rules) await insertRule(sp, productId, rule)
      const ports = makePricingPorts(sp, A)
      for (const line of lines) {
        const priceLine: PriceLine = { productId, unit: line.unit, qty: line.qty }
        const ours = await resolvePrices(ports, { lines: [priceLine], customerId: line.customer, at: AT })
          .then(([r]) => ({ price_uom: r!.priceUom, price_base: r!.priceBase, factor: Number(r!.factor), qty_base: Number(r!.qtyBase),
            unit_name: r!.unit, base_unit: r!.baseUnit, customer_group: r!.customerGroup, currency: r!.currency, source: r!.source,
            rule_type: r!.ruleType }))
          .catch((err: Error) => err.message)
        const theirs = await sp.transaction(async (inner) => {
          const { r } = await one(inner, sql`select public.resolve_sale_item_pricing(${productId}, ${line.unit}, ${line.qty},
            ${line.customer}, ${AT.toISOString()}) as r`) as { r: Record<string, unknown> }
          return { ...r, price_uom: Number(r.price_uom).toFixed(4), price_base: Number(r.price_base).toFixed(4),
            factor: Number(r.factor), qty_base: Number(r.qty_base) }
        }).catch((err: Error & { cause?: Error }) => (err.cause ?? err).message) // Drizzle wraps the Postgres error
        expect({ label, line, result: ours }).toEqual({ label, line, result: theirs })
      }
      throw ROLLBACK
    }).catch((err) => { if (err !== ROLLBACK) throw err })
  }

  // Product P of the characterization (F4-T4): base unidad, caja 12, paquete 6, metro 3, retail 1.50, sale_price 1.40.
  const productP = async (tx: Tx) => {
    const { id } = await one(tx, sql`insert into public.products (sku, name, unit, sale_price)
      values ('PARITY-P', 'Producto P', 'unidad', 1.40) returning id`) as { id: string }
    await tx.execute(sql`insert into public.product_prices (product_id, regular_price, sale_price) values (${id}, 1.50, 1.50)`)
    await tx.execute(sql`insert into public.product_unit_conversions (product_id, unit_name, factor_to_base)
      values (${id}, 'caja', 12), (${id}, 'paquete', 6), (${id}, 'metro', 3)`)
    return id
  }
  const lines = (units: string[], qtys: string[], customers: (string | null)[] = [null, MINORISTA, MAYORISTA]): Line[] =>
    units.flatMap((unit) => qtys.flatMap((qty) => customers.map((customer) => ({ unit, qty, customer }))))

  it('matrix P1–P23', () =>
    inA(async (tx) => {
      const P = await productP(tx)
      const { id: P2 } = await one(tx, sql`insert into public.products (sku, name, unit, sale_price)
        values ('PARITY-P2', 'Producto P2', 'unidad', 1.40) returning id`) as { id: string }
      const all = lines(['', 'unidad', 'caja', 'metro', 'rollo', 'docena'], ['1', '0', '-3', '2', '20', '30'])
      const matrix: [string, Rule[]][] = [
        ['P1–P5, P21, P22 without rules', []],
        ['P6–P8 groups', [{ kind: 'group', price: '1.20', group: 'mayorista' }, { kind: 'group', price: '1.30', priority: 50 }]],
        ['P9 validity', [{ kind: 'group', price: '1.10', ends: -1 }, { kind: 'group', price: '1.05', starts: 1 },
          { kind: 'group', price: '1.15', starts: -1, ends: 0 }]],
        ['P10–P12 presentation', [{ kind: 'group', price: '1.20', group: 'mayorista' }, { kind: 'presentation', unit: 'caja', price: '16' },
          { kind: 'presentation', unit: 'rollo', price: '9' }]],
        ['P13–P15 wholesale', [{ kind: 'presentation', unit: 'caja', price: '12' }, { kind: 'wholesale', minQty: '12', price: '1.30' },
          { kind: 'wholesale', minQty: '24', price: '1.10' }]],
        ['P16–P18 promotions', [{ kind: 'promotion', type: 'percent', value: '10' },
          { kind: 'promotion', type: 'fixed_price_uom', value: '20', unit: 'caja', priority: 50 }]],
        ['P18 over 100 %', [{ kind: 'promotion', type: 'percent', value: '150' }]],
        ['P19–P20 promotion unit and minimum', [{ kind: 'promotion', type: 'percent', value: '10' },
          { kind: 'promotion', type: 'percent', value: '5', unit: 'caja' }, { kind: 'promotion', type: 'percent', value: '30', minQty: '24', priority: 1 }]],
        ['P23 factor 3', [{ kind: 'presentation', unit: 'metro', price: '10' }]]
      ]
      for (const [label, rules] of matrix) await compare(tx, P, rules, all, label)
      await compare(tx, P2, [], lines(['unidad'], ['1']), 'P2 without product_prices')
    }))

  it('random rules on the seed products (reproducible)', () =>
    inA(async (tx) => {
      let state = 20261205
      const next = (n: number) => (state = (state * 48271) % 2147483647) % n
      const pick = <T>(items: readonly T[]): T => items[next(items.length)]!
      const amount = () => (next(4000) / 100 + 0.01).toFixed(2)
      const groups = [null, null, 'minorista', 'mayorista']
      const seed = await tx.execute<{ id: string; units: string[] }>(sql`select p.id, array['unidad'] || coalesce(array_agg(c.unit_name)
        filter (where c.unit_name is not null), '{}') as units from public.products p
        left join public.product_unit_conversions c on c.product_id = p.id and c.is_active group by p.id order by p.sku`)

      for (let scenario = 0; scenario < 40; scenario++) {
        const product = pick(seed)
        const rules = Array.from({ length: next(7) }, (): Rule => {
          const scope: Scope = { group: pick(groups), priority: pick([50, 100]), starts: pick([null, -3, -1, 0, 1]),
            ends: pick([null, null, -1, 0, 2]), active: next(6) > 0 }
          switch (next(4)) {
            case 0: return { ...scope, kind: 'group', price: amount() }
            case 1: return { ...scope, kind: 'presentation', unit: pick(product.units), price: amount() }
            case 2: return { ...scope, kind: 'wholesale', minQty: `${1 + next(40)}`, price: amount() }
            default: return { ...scope, kind: 'promotion', type: pick(['percent', 'fixed_price_uom'] as const), value: `${1 + next(120)}`,
              unit: pick([null, ...product.units]), minQty: `${1 + next(30)}`, starts: pick([-3, -1, 0, 1]) }
          }
        })
        await compare(tx, product.id, rules, lines(product.units, ['1', '5', '12', '30']), `scenario ${scenario}`)
      }
    }))

  // §3.3: today's create_sale stores each line as qty × final (numeric(12,2)) and the sale total as the unrounded sum,
  // rounded once; there is no IGV. The new engine rounds per line and splits the IGV per line (D56).
  it('tax and rounding: the current totals (SQL) and the new ones (computeLineTax), each exact', () =>
    inA(async (tx) => {
      const cases: { label: string; lines: [string, string][]; current: { lines: string[]; total: string }; next: { total: string; tax: string } }[] = [
        { label: 'five lines of 1.004', lines: Array.from({ length: 5 }, () => ['1', '1.004'] as [string, string]),
          current: { lines: ['1.00', '1.00', '1.00', '1.00', '1.00'], total: '5.02' }, next: { total: '5.00', tax: '0.75' } },
        { label: 'T-a 3 × 1.35', lines: [['3', '1.35']], current: { lines: ['4.05'], total: '4.05' }, next: { total: '4.05', tax: '0.62' } },
        { label: 'T-c three lines', lines: [['3', '1.35'], ['2', '5.90'], ['1', '7.00']],
          current: { lines: ['4.05', '11.80', '7.00'], total: '22.85' }, next: { total: '22.85', tax: '3.49' } }
      ]
      for (const c of cases) {
        const values = sql.join(c.lines.map(([q, p]) => sql`(${q}::numeric, ${p}::numeric)`), sql`, `)
        const current = await one(tx, sql`select array_agg(((q * p)::numeric(12,2))::text order by ord) as lines,
          (sum(q * p)::numeric(12,2))::text as total from (select *, row_number() over () as ord from (values ${values}) v(q, p)) l`)
        expect({ label: c.label, ...current }).toEqual({ label: c.label, ...c.current })
        const amounts = c.lines.map(([q, p]) => Money.of(p).times(Quantity.of(q)))
        expect(String(Money.sumThenRound(amounts))).toBe(c.current.total)
        const taxes = summarizeTaxes(amounts.map((a) => computeLineTax(a, 'taxed', { rate: '0.18', priceIncludesTax: true })))
        expect({ label: c.label, total: String(taxes.total), tax: String(taxes.taxTotal) }).toEqual({ label: c.label, ...c.next })
      }
    }))
})
