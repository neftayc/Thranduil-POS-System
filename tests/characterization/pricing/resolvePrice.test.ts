import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// F4-T4: current behaviour of resolve_sale_item_pricing (R0–R12 of docs/fases/fase-4-precios.md §3.0), matrix P1–P23.
// Product P and its rules are created inside one transaction that is rolled back, so the seed stays as it was:
//   P: base «unidad», caja = 12, paquete = 6, current retail price 1.50 and products.sale_price 1.40 (on purpose).
//   P2: no product_prices row, sale_price 1.40. Group «institucional» is inactive.
// Each case adds its rules under a savepoint and calls the function as business A through app_backend.
const adminUrl = process.env.DATABASE_ADMIN_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const A = '00000000-0000-0000-0000-000000000001'
const OWNER_A = '00000001-0000-4000-8000-000000000001'
const MINORISTA = 'c0000001-0000-4000-8000-000000000001'
const MAYORISTA = 'c0000002-0000-4000-8000-000000000002'
const AT = '2026-06-15T12:00:00Z'
const DAY = 24 * 3600 * 1000
const at = (days: number) => new Date(Date.parse(AT) + days * DAY).toISOString()

type Sql = postgres.TransactionSql
type Pricing = { price_uom: number; price_base: number; factor: number; qty_base: number; unit_name: string; source: string; customer_group: string; [k: string]: unknown }
type Rule =
  | { group: { price: number; customerGroup?: string | null; priority?: number; startsAt?: string; endsAt?: string } }
  | { presentation: { unit: string; price: number; customerGroup?: string | null } }
  | { tier: { minQty: number; price: number } }
  | { promo: { type: 'percent' | 'fixed_price_uom'; value: number; unit?: string; minQty?: number } }

describe.skipIf(!process.env.DATABASE_URL)('characterization: resolve_sale_item_pricing', () => {
  const admin = postgres(adminUrl, { max: 1, prepare: false })
  let tx: Sql
  let release: () => void
  let done: Promise<unknown>
  const ids = { P: '', P2: '', institutional: '' }

  // One long transaction for the whole file; afterAll rolls it back.
  beforeAll(async () => {
    let ready!: () => void
    const started = new Promise<void>((resolve) => (ready = resolve))
    done = admin
      .begin(async (t) => {
        tx = t
        await t`grant app_backend to postgres`
        await t`insert into public.customer_groups (tenant_id, code, label, active) values (${A}, 'institucional', 'Institucional', false)`
        const [p] = await t`insert into public.products (tenant_id, sku, name, unit, sale_price)
                            values (${A}, 'CHAR-P', 'Producto P', 'unidad', 1.40) returning id`
        const [p2] = await t`insert into public.products (tenant_id, sku, name, unit, sale_price)
                             values (${A}, 'CHAR-P2', 'Producto P2', 'unidad', 1.40) returning id`
        ids.P = p!.id
        ids.P2 = p2!.id
        await t`insert into public.product_prices (tenant_id, product_id, regular_price, sale_price) values (${A}, ${ids.P}, 1.50, 1.50)`
        await t`insert into public.product_unit_conversions (tenant_id, product_id, unit_name, factor_to_base)
                values (${A}, ${ids.P}, 'caja', 12), (${A}, ${ids.P}, 'paquete', 6)`
        const [c] = await t`insert into public.customers (tenant_id, name, customer_group)
                            values (${A}, 'Cliente institucional', 'institucional') returning id`
        ids.institutional = c!.id
        ready()
        await new Promise<void>((resolve) => (release = resolve))
        throw new Error('rollback')
      })
      .catch((err: Error) => { if (err.message !== 'rollback') throw err })
    await started
  })
  afterAll(async () => {
    release()
    await done
    await admin.end({ timeout: 5 })
  })

  const addRule = async (rule: Rule) => {
    const P = ids.P
    if ('group' in rule) {
      const r = rule.group
      await tx`insert into public.product_customer_group_prices (tenant_id, product_id, customer_group, unit_price_base, priority, starts_at, ends_at)
               values (${A}, ${P}, ${r.customerGroup ?? null}, ${r.price}, ${r.priority ?? 100}, ${r.startsAt ?? null}, ${r.endsAt ?? null})`
    } else if ('presentation' in rule) {
      const r = rule.presentation
      await tx`insert into public.product_presentation_prices (tenant_id, product_id, unit_name, customer_group, price_uom)
               values (${A}, ${P}, ${r.unit}, ${r.customerGroup ?? null}, ${r.price})`
    } else if ('tier' in rule) {
      await tx`insert into public.product_wholesale_tiers (tenant_id, product_id, min_qty_base, unit_price_base)
               values (${A}, ${P}, ${rule.tier.minQty}, ${rule.tier.price})`
    } else {
      const r = rule.promo
      await tx`insert into public.product_promotions (tenant_id, product_id, name, unit_name, promo_type, promo_value, min_qty_base, starts_at)
               values (${A}, ${P}, 'promo', ${r.unit ?? null}, ${r.type}, ${r.value}, ${r.minQty ?? 1}, ${at(-1)})`
    }
  }

  // Calls the function with `rules` in place; rules and role are undone afterwards. Errors come back as their message.
  const price = async (
    line: { unit?: string; qty?: number; customer?: string | null; product?: 'P' | 'P2'; at?: string },
    rules: Rule[] = [],
    setup?: () => Promise<unknown>
  ): Promise<Pricing | string> => {
    await tx`savepoint c`
    try {
      for (const rule of rules) await addRule(rule)
      await setup?.()
      await tx`select set_config('app.tenant_id', ${A}, true), set_config('app.user_id', ${OWNER_A}, true)`
      await tx`set local role app_backend`
      const [row] = await tx`select public.resolve_sale_item_pricing(${ids[line.product ?? 'P']}, ${line.unit ?? 'unidad'},
                               ${line.qty ?? 1}, ${line.customer ?? null}, ${line.at ?? AT}) as r`
      return row!.r as Pricing
    } catch (err) {
      return (err as Error).message
    } finally {
      await tx`rollback to savepoint c`
    }
  }
  const priceUom = async (...args: Parameters<typeof price>) => {
    const res = await price(...args)
    return typeof res === 'string' ? res : [res.price_uom, res.source]
  }

  it('P1: no rules, 1 unit → current retail price, the full output (R10)', async () => {
    expect(await price({})).toEqual({
      price_uom: 1.5, price_base: 1.5, factor: 1, qty_base: 1, unit_name: 'unidad', base_unit: 'unidad',
      customer_group: 'minorista', currency: 'PEN', source: 'base', rule_type: 'base'
    })
  })

  it('P2: no product_prices row → products.sale_price', async () => {
    expect(await priceUom({ product: 'P2' })).toEqual([1.4, 'base'])
  })

  it('P3: 1 caja without rules → base × factor', async () => {
    expect(await price({ unit: 'caja' })).toMatchObject({ price_uom: 18, price_base: 1.5, factor: 12, qty_base: 12, unit_name: 'caja' })
  })

  it('P4/P5: no customer, or a customer of an inactive group → «minorista»', async () => {
    expect((await price({}) as Pricing).customer_group).toBe('minorista')
    expect((await price({ customer: ids.institutional }) as Pricing).customer_group).toBe('minorista')
    expect((await price({ customer: MAYORISTA }) as Pricing).customer_group).toBe('mayorista')
  })

  it('P6–P8: customer-group price; the exact group beats a null group even with worse priority; null applies to all', async () => {
    const mayorista = { group: { price: 1.2, customerGroup: 'mayorista' } }
    const all = { group: { price: 1.3, customerGroup: null, priority: 50 } }
    expect(await priceUom({ customer: MAYORISTA }, [mayorista])).toEqual([1.2, 'customer_group'])
    expect(await priceUom({ customer: MINORISTA }, [mayorista])).toEqual([1.5, 'base'])
    expect(await priceUom({ customer: MAYORISTA }, [all, { group: { ...mayorista.group, priority: 100 } }])).toEqual([1.2, 'customer_group'])
    expect(await priceUom({ customer: MINORISTA }, [all])).toEqual([1.3, 'customer_group'])
  })

  it('P9: expired and future rules are ignored; ends_at equal to the sale time still applies (R12)', async () => {
    expect(await priceUom({}, [{ group: { price: 1.1, endsAt: at(-1) } }])).toEqual([1.5, 'base'])
    expect(await priceUom({}, [{ group: { price: 1.1, startsAt: at(1) } }])).toEqual([1.5, 'base'])
    expect(await priceUom({}, [{ group: { price: 1.1, startsAt: at(-1), endsAt: AT } }])).toEqual([1.1, 'customer_group'])
  })

  it('P10: presentation price for caja; price_base = price_uom / factor', async () => {
    expect(await price({ unit: 'caja' }, [{ presentation: { unit: 'caja', price: 16 } }]))
      .toMatchObject({ price_uom: 16, price_base: 1.3333, source: 'presentation', rule_type: 'presentation' })
  })

  it('P11: a presentation in an inactive unit never applies (selling in it fails; the base unit is unaffected)', async () => {
    const rollo = { presentation: { unit: 'rollo', price: 9 } }
    expect(await price({ unit: 'rollo' }, [rollo])).toBe('Unidad "rollo" no existe en catálogo')
    expect(await priceUom({}, [rollo])).toEqual([1.5, 'base'])
  })

  it('P12: group price and presentation for a wholesale customer → the presentation overrides', async () => {
    expect(await priceUom({ unit: 'caja', customer: MAYORISTA },
      [{ group: { price: 1.2, customerGroup: 'mayorista' } }, { presentation: { unit: 'caja', price: 16 } }])).toEqual([16, 'presentation'])
  })

  it('P13: a wholesale tier overrides a cheaper presentation', async () => {
    expect(await price({ unit: 'caja', qty: 2 }, [{ presentation: { unit: 'caja', price: 12 } }, { tier: { minQty: 24, price: 1.1 } }]))
      .toMatchObject({ price_uom: 13.2, price_base: 1.1, source: 'wholesale' })
  })

  it('P14/P15: the highest tier reached by this line wins; tiers are per line, not per cart', async () => {
    const tiers: Rule[] = [{ tier: { minQty: 12, price: 1.3 } }, { tier: { minQty: 24, price: 1.1 } }]
    expect(await priceUom({ qty: 20 }, tiers)).toEqual([1.3, 'wholesale'])
    expect(await priceUom({ qty: 30 }, tiers)).toEqual([1.1, 'wholesale'])
    expect(await priceUom({ qty: 12 }, [{ tier: { minQty: 24, price: 1.1 } }])).toEqual([1.5, 'base'])
  })

  it('P16–P18: percent promotion, a fixed price that raises the price, and a percent over 100 → 0', async () => {
    const ten = { promo: { type: 'percent', value: 10 } } as const
    expect(await priceUom({}, [ten])).toEqual([1.35, 'base+promo_percent'])
    expect(await price({ unit: 'caja' }, [ten])).toMatchObject({ price_uom: 16.2, price_base: 1.35, rule_type: 'promotion_percent' })
    expect(await price({ unit: 'caja' }, [{ promo: { type: 'fixed_price_uom', value: 20, unit: 'caja' } }]))
      .toMatchObject({ price_uom: 20, price_base: 1.6667, source: 'base+promo_fixed' })
    expect(await priceUom({}, [{ promo: { type: 'percent', value: 150 } }])).toEqual([0, 'base+promo_percent'])
  })

  it('P19/P20: the promotion for the exact unit wins over a general one; min_qty_base must be reached', async () => {
    expect(await priceUom({ unit: 'caja' }, [{ promo: { type: 'percent', value: 10 } }, { promo: { type: 'percent', value: 5, unit: 'caja' } }]))
      .toEqual([17.1, 'base+promo_percent'])
    expect(await priceUom({}, [{ promo: { type: 'percent', value: 10, minQty: 12 } }])).toEqual([1.5, 'base'])
  })

  it('P21: zero or negative quantity is evaluated as 1', async () => {
    for (const qty of [0, -3]) expect(await price({ unit: 'caja', qty })).toMatchObject({ qty_base: 12, price_uom: 18 })
  })

  it('P22: an empty unit is the base unit; a unit the product does not have fails', async () => {
    expect(await price({ unit: '' })).toMatchObject({ unit_name: 'unidad', price_uom: 1.5 })
    expect(await price({ unit: 'docena' })).toBe('Unidad "docena" no configurada para este producto')
  })

  it('P23: presentation of 10.00 with factor 3 → price_base rounded to 4 decimals', async () => {
    expect(await price({ unit: 'metro' }, [{ presentation: { unit: 'metro', price: 10 } }],
      () => tx`insert into public.product_unit_conversions (tenant_id, product_id, unit_name, factor_to_base) values (${A}, ${ids.P}, 'metro', 3)`))
      .toMatchObject({ price_uom: 10, price_base: 3.3333, factor: 3 })
  })
})
