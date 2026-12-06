import { describe, expect, it } from 'vitest'

import { UnitCatalog, factorFor } from '../../../layers/core/server/contexts/catalog'
import type { UnitConversion } from '../../../layers/core/server/contexts/catalog'
import {
  applyManualAdjustment,
  computeLineTax,
  resolveCustomerGroup,
  resolvePrice,
  summarizeTaxes,
  validateRule
} from '../../../layers/core/server/contexts/pricing'
import type { PriceRule, Promotion, RuleScope } from '../../../layers/core/server/contexts/pricing'
import { ForbiddenError, ValidationError } from '../../../layers/core/server/shared/domain/errors'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'

// F4-T5: the pure domain against the same matrix as the characterization of resolve_sale_item_pricing (F4-T4).
// Product P: base «unidad», caja = 12, paquete = 6, metro = 3, retail price 1.50. «rollo» is an inactive unit.
const units = new UnitCatalog(
  ['unidad', 'caja', 'paquete', 'docena', 'metro'].map((code) => ({ code, label: code, active: true }))
    .concat({ code: 'rollo', label: 'rollo', active: false })
)
const conversions: UnitConversion[] = [
  { unit: 'caja', factorToBase: '12.000000', active: true },
  { unit: 'paquete', factorToBase: '6.000000', active: true },
  { unit: 'metro', factorToBase: '3.000000', active: true }
]
const AT = new Date('2026-06-15T12:00:00Z')
const at = (days: number) => new Date(AT.getTime() + days * 86_400_000)

let seq = 0
const scope = (over: Partial<RuleScope> = {}): RuleScope => ({
  id: `r${++seq}`, productId: 'P', customerGroup: null, startsAt: null, endsAt: null, priority: 100, active: true,
  createdAt: new Date(2026, 0, 1, 0, 0, seq), ...over
})
const group = (unitPriceBase: string, over: Partial<RuleScope> = {}): PriceRule => ({ ...scope(over), kind: 'customer_group', unitPriceBase })
const presentation = (unit: string, priceUom: string, over: Partial<RuleScope> = {}): PriceRule =>
  ({ ...scope(over), kind: 'presentation', unit, priceUom })
const tier = (minQtyBase: string, unitPriceBase: string): PriceRule => ({ ...scope(), kind: 'wholesale', minQtyBase, unitPriceBase })
const promo = (promoType: Promotion['promoType'], value: string, over: Partial<Promotion> = {}): PriceRule =>
  ({ ...scope(), kind: 'promotion', name: 'promo', startsAt: at(-1), unit: null, promoType, value, minQtyBase: '1', ...over })

// The composition T6 wires: catalog resolves the unit (R1), then the pure function prices it.
const price = (
  line: { unit?: string; qty?: string; group?: string; basePrice?: string | null } = {},
  rules: PriceRule[] = []
) => {
  const { unit, factor } = factorFor(line.unit ?? 'unidad', 'unidad', conversions, units)
  return resolvePrice({
    unit, factor, baseUnit: 'unidad', qtyUom: line.qty ?? '1', basePrice: line.basePrice === undefined ? '1.50' : line.basePrice,
    currency: 'PEN', customerGroup: line.group ?? 'minorista', rules, at: AT
  })
}
const uom = (...args: Parameters<typeof price>) => {
  const r = price(...args)
  return [r.priceUom, r.source]
}

describe('resolvePrice: matrix P1–P23', () => {
  it('P1: no rules, 1 unit → base price, the full output (R10)', () => {
    expect(price()).toEqual({
      priceUom: '1.5000', priceBase: '1.5000', factor: '1', qtyBase: '1', unit: 'unidad', baseUnit: 'unidad',
      customerGroup: 'minorista', currency: 'PEN', source: 'base', ruleType: 'base', appliedRuleIds: []
    })
  })

  it('P2: the caller passes products.sale_price when there is no retail price; none means 0', () => {
    expect(uom({ basePrice: '1.40' })).toEqual(['1.4000', 'base'])
    expect(uom({ basePrice: null })).toEqual(['0.0000', 'base'])
  })

  it('P3: 1 caja without rules → base × factor', () => {
    expect(price({ unit: 'caja' })).toMatchObject({ priceUom: '18.0000', priceBase: '1.5000', factor: '12', qtyBase: '12', unit: 'caja' })
  })

  it('P4/P5: no customer, or an inactive group → the business default (R2)', () => {
    const active = ['minorista', 'mayorista']
    expect(resolveCustomerGroup(null, active, 'minorista')).toBe('minorista')
    expect(resolveCustomerGroup('institucional', active, 'minorista')).toBe('minorista')
    expect(resolveCustomerGroup('mayorista', active, 'minorista')).toBe('mayorista')
    expect(resolveCustomerGroup(null, active, 'mayorista')).toBe('mayorista')
  })

  it('P6–P8: the exact group beats a null group even with worse priority; null applies to all', () => {
    const mayorista = group('1.20', { customerGroup: 'mayorista' })
    const all = group('1.30', { priority: 50 })
    expect(uom({ group: 'mayorista' }, [mayorista])).toEqual(['1.2000', 'customer_group'])
    expect(uom({}, [mayorista])).toEqual(['1.5000', 'base'])
    expect(uom({ group: 'mayorista' }, [all, mayorista])).toEqual(['1.2000', 'customer_group'])
    expect(uom({}, [all])).toEqual(['1.3000', 'customer_group'])
  })

  it('P9: expired and future rules are ignored; ends_at equal to the sale time applies (R12)', () => {
    expect(uom({}, [group('1.10', { endsAt: at(-1) })])).toEqual(['1.5000', 'base'])
    expect(uom({}, [group('1.10', { startsAt: at(1) })])).toEqual(['1.5000', 'base'])
    expect(uom({}, [group('1.10', { startsAt: at(-1), endsAt: AT })])).toEqual(['1.1000', 'customer_group'])
    expect(uom({}, [group('1.10', { active: false })])).toEqual(['1.5000', 'base'])
  })

  it('P10: presentation for caja; price_base = price_uom / factor', () => {
    const rule = presentation('caja', '16.00')
    expect(price({ unit: 'caja' }, [rule]))
      .toMatchObject({ priceUom: '16.0000', priceBase: '1.3333', source: 'presentation', ruleType: 'presentation', appliedRuleIds: [rule.id] })
  })

  it('P11: a presentation in an inactive unit never applies; selling in it fails', () => {
    const rollo = presentation('rollo', '9')
    expect(() => price({ unit: 'rollo' }, [rollo])).toThrow('Unidad "rollo" no existe en catálogo')
    expect(uom({}, [rollo])).toEqual(['1.5000', 'base'])
  })

  it('P12: group price and presentation → the presentation overrides', () => {
    expect(uom({ unit: 'caja', group: 'mayorista' }, [group('1.20', { customerGroup: 'mayorista' }), presentation('caja', '16')]))
      .toEqual(['16.0000', 'presentation'])
  })

  it('P13: a wholesale tier overrides a cheaper presentation', () => {
    expect(price({ unit: 'caja', qty: '2' }, [presentation('caja', '12'), tier('24', '1.10')]))
      .toMatchObject({ priceUom: '13.2000', priceBase: '1.1000', source: 'wholesale' })
  })

  it('P14/P15: the highest tier reached by this line wins; tiers are per line', () => {
    const tiers = [tier('12', '1.30'), tier('24', '1.10')]
    expect(uom({ qty: '20' }, tiers)).toEqual(['1.3000', 'wholesale'])
    expect(uom({ qty: '30' }, tiers)).toEqual(['1.1000', 'wholesale'])
    expect(uom({ qty: '12' }, [tier('24', '1.10')])).toEqual(['1.5000', 'base'])
  })

  it('P16–P18: percent promotion, a fixed price that raises the price, a percent over 100 → 0', () => {
    expect(uom({}, [promo('percent', '10')])).toEqual(['1.3500', 'base+promo_percent'])
    expect(price({ unit: 'caja' }, [promo('percent', '10')])).toMatchObject({ priceUom: '16.2000', priceBase: '1.3500', ruleType: 'promotion_percent' })
    expect(price({ unit: 'caja' }, [promo('fixed_price_uom', '20', { unit: 'caja' })]))
      .toMatchObject({ priceUom: '20.0000', priceBase: '1.6667', source: 'base+promo_fixed', ruleType: 'promotion_fixed' })
    expect(uom({}, [promo('percent', '150')])).toEqual(['0.0000', 'base+promo_percent'])
  })

  it('P19/P20: the exact-unit promotion beats a general one; min_qty_base must be reached; startsAt is required', () => {
    expect(uom({ unit: 'caja' }, [promo('percent', '10'), promo('percent', '5', { unit: 'caja' })])).toEqual(['17.1000', 'base+promo_percent'])
    expect(uom({}, [promo('percent', '10', { minQtyBase: '12' })])).toEqual(['1.5000', 'base'])
    expect(uom({}, [promo('percent', '10', { startsAt: at(1) })])).toEqual(['1.5000', 'base'])
  })

  it('P21: zero, negative or missing quantity is evaluated as 1', () => {
    for (const qty of ['0', '-3']) expect(price({ unit: 'caja', qty })).toMatchObject({ qtyBase: '12', priceUom: '18.0000' })
    expect(resolvePrice({ ...baseInput(), qtyUom: null }).qtyBase).toBe('12')
  })

  it('P22: an empty unit is the base unit; a unit the product does not have fails', () => {
    expect(price({ unit: '' })).toMatchObject({ unit: 'unidad', priceUom: '1.5000' })
    expect(() => price({ unit: 'docena' })).toThrow('Unidad "docena" no configurada para este producto')
  })

  it('P23: presentation of 10.00 with factor 3 → price_base rounded to 4 decimals', () => {
    expect(price({ unit: 'metro' }, [presentation('metro', '10')])).toMatchObject({ priceUom: '10.0000', priceBase: '3.3333', factor: '3' })
  })

  it('records the winner of every step that applied', () => {
    const rules = [group('1.20'), tier('12', '1.10'), promo('percent', '10')]
    expect(price({ qty: '12' }, rules).appliedRuleIds).toEqual(rules.map((r) => r.id))
  })
})

const baseInput = () => ({
  unit: 'caja', factor: '12', baseUnit: 'unidad', qtyUom: '1', basePrice: '1.50', currency: 'PEN',
  customerGroup: 'minorista', rules: [] as PriceRule[], at: AT
})

describe('resolvePrice: properties', () => {
  // Deterministic pseudo-random rules (no extra dependency), so a failure can be replayed.
  let state = 7
  const next = (n: number) => ((state = (state * 48271) % 2147483647) % n)
  const amount = () => `${next(3000) / 100}`
  const randomRules = (): PriceRule[] =>
    Array.from({ length: next(6) }, () => {
      const over = { priority: next(3) * 50, customerGroup: next(2) ? null : 'mayorista' }
      switch (next(4)) {
        case 0: return group(amount(), over)
        case 1: return presentation(next(2) ? 'caja' : 'unidad', amount(), over)
        case 2: return tier(`${1 + next(30)}`, amount())
        default: return promo(next(2) ? 'percent' : 'fixed_price_uom', `${1 + next(150)}`, { unit: next(2) ? null : 'caja' })
      }
    })

  it('the price is never negative and the same input gives the same output', () => {
    for (let i = 0; i < 300; i++) {
      const input = { ...baseInput(), qtyUom: `${next(40) - 5}`, customerGroup: next(2) ? 'minorista' : 'mayorista', rules: randomRules() }
      const result = resolvePrice(input)
      expect(Number(result.priceUom)).toBeGreaterThanOrEqual(0)
      expect(Number(result.priceBase)).toBeGreaterThanOrEqual(0)
      expect(resolvePrice({ ...input, rules: [...input.rules].reverse() })).toEqual(result)
    }
  })
})

describe('applyManualAdjustment: M1–M5', () => {
  const auto = { priceUom: '18.0000', factor: '12' }
  const fails = (fn: () => unknown, type: typeof ValidationError | typeof ForbiddenError, message: string) => {
    expect(fn).toThrow(type)
    expect(fn).toThrow(message)
  }

  it('M-a: a cashier cannot discount', () => {
    fails(() => applyManualAdjustment(auto, { pct: '5', reason: 'cliente frecuente' }, false), ForbiddenError,
      'Tu rol no permite descuento o ajuste manual de precio')
  })

  it('M-b: a manager needs a reason', () => {
    fails(() => applyManualAdjustment(auto, { amount: '1', reason: '  ' }, true), ValidationError, 'Motivo obligatorio para descuento o ajuste manual')
  })

  it('M-c: 18.00 with 10 % and 0.50 → 15.7000; price_base = final / factor', () => {
    expect(applyManualAdjustment(auto, { pct: '10', amount: '0.50', reason: 'x' }, true))
      .toEqual({ autoPriceUom: '18.0000', finalPriceUom: '15.7000', finalPriceBase: '1.3083', adjusted: true })
  })

  it('M-d: an explicit price overrides the percent', () => {
    expect(applyManualAdjustment(auto, { pct: '10', explicitPrice: '15', reason: 'x' }, true).finalPriceUom).toBe('15.0000')
  })

  it('M-e: an explicit price equal to the automatic one (within 0.0001) is not an adjustment', () => {
    expect(applyManualAdjustment(auto, { explicitPrice: '18.00005' }, false))
      .toEqual({ autoPriceUom: '18.0000', finalPriceUom: '18.0000', finalPriceBase: '1.5000', adjusted: false })
  })

  it('M-f: a negative result or a negative explicit price fails; negative pct and amount count as 0', () => {
    fails(() => applyManualAdjustment(auto, { amount: '20', reason: 'x' }, true), ValidationError, 'Precio final inválido')
    fails(() => applyManualAdjustment(auto, { explicitPrice: '-1', reason: 'x' }, true), ValidationError, 'Precio inválido')
    expect(applyManualAdjustment(auto, { pct: '-5', amount: '-1' }, false).adjusted).toBe(false)
  })
})

describe('computeLineTax: §3.3', () => {
  const included = { rate: '0.18', priceIncludesTax: true }
  const line = (qty: string, unitPrice: string) => Money.of(unitPrice).lineAmount(Quantity.of(qty))

  it('T-a: 3 × 1.35 = 4.05 taxed at 18 % with tax included → base 3.43, IGV 0.62', () => {
    const t = computeLineTax(line('3', '1.35'), 'taxed', included)
    expect([t.taxableAmount, t.taxAmount, t.total].map(String)).toEqual(['3.43', '0.62', '4.05'])
  })

  it('T-b: exempt and unaffected lines carry no tax', () => {
    for (const category of ['exempt', 'unaffected'] as const) {
      const t = computeLineTax(line('3', '1.35'), category, included)
      expect([t.rate, String(t.taxableAmount), String(t.taxAmount), String(t.total)]).toEqual(['0', '4.05', '0.00', '4.05'])
    }
  })

  it('T-d: 10.00 without tax at 18 % → base 10.00, tax 1.80, total 11.80', () => {
    const t = computeLineTax(Money.of('10'), 'taxed', { rate: '0.18', priceIncludesTax: false })
    expect([t.taxableAmount, t.taxAmount, t.total].map(String)).toEqual(['10.00', '1.80', '11.80'])
  })

  it('T-c: document totals are the sums of the lines, taxable amounts grouped by category', () => {
    const lines = [
      computeLineTax(line('3', '1.35'), 'taxed', included),
      computeLineTax(line('2', '5.90'), 'taxed', included),
      computeLineTax(line('1', '7.00'), 'exempt', included)
    ]
    const s = summarizeTaxes(lines)
    expect(String(s.total)).toBe('22.85')
    expect(String(s.taxTotal)).toBe('2.42')
    expect(String(s.taxableByCategory.taxed)).toBe('13.43')
    expect(String(s.taxableByCategory.exempt)).toBe('7.00')
    expect(s.total.equals(s.taxTotal.plus(s.taxableByCategory.taxed!).plus(s.taxableByCategory.exempt!))).toBe(true)
  })

  it('five lines of 1.004: the old engine rounds the sum (5.02), the new one sums rounded lines (5.00)', () => {
    const lines = Array.from({ length: 5 }, () => Money.of('1.004'))
    expect(String(Money.sumThenRound(lines))).toBe('5.02')
    expect(String(summarizeTaxes(lines.map((l) => computeLineTax(l, 'exempt', included))).total)).toBe('5.00')
  })
})

describe('validateRule: V1–V6', () => {
  const context = { units: ['unidad', 'caja'], activeGroups: ['minorista', 'mayorista'] }
  const invalid = (rule: PriceRule, message: string, existing: PriceRule[] = []) =>
    expect(() => validateRule(rule, context, existing)).toThrow(message)

  it('accepts a valid rule', () => {
    expect(() => validateRule(presentation('caja', '16', { customerGroup: 'mayorista' }), context, [])).not.toThrow()
  })

  it('V1–V5: amounts, minimum quantity, percent, unit, dates and group', () => {
    invalid(group('-1'), 'el monto no puede ser negativo')
    invalid(tier('0', '1'), 'la cantidad mínima debe ser mayor que 0')
    invalid(promo('fixed_price_uom', '0'), 'el valor de la promoción debe ser mayor que 0')
    invalid(promo('percent', '101'), 'el porcentaje no puede pasar de 100')
    invalid(promo('percent', '5', { startsAt: null as unknown as Date }), 'la promoción necesita fecha de inicio')
    invalid(presentation('paquete', '5'), 'la unidad "paquete" no está configurada para el producto')
    invalid(group('1', { startsAt: AT, endsAt: AT }), 'el inicio debe ser anterior al fin')
    invalid(group('1', { customerGroup: 'institucional' }), 'el grupo "institucional" no existe o está inactivo')
  })

  it('V6: same slot, same priority and crossing dates is rejected; another priority, slot or window is allowed', () => {
    const existing = [group('1.20', { startsAt: at(-10), endsAt: AT })]
    const clash = 'se cruza con otra regla de la misma prioridad'
    invalid(group('1.10', { startsAt: AT }), clash, existing)
    invalid(group('1.10'), clash, existing)
    expect(() => validateRule(group('1.10', { startsAt: at(1) }), context, existing)).not.toThrow()
    expect(() => validateRule(group('1.10', { priority: 50 }), context, existing)).not.toThrow()
    expect(() => validateRule(group('1.10', { customerGroup: 'mayorista' }), context, existing)).not.toThrow()
    expect(() => validateRule({ ...existing[0]!, unitPriceBase: '1.30' } as PriceRule, context, existing)).not.toThrow()
    expect(() => validateRule(tier('24', '1'), context, [tier('12', '1')])).not.toThrow()
    invalid(tier('12.000', '1'), clash, [tier('12', '1')])
  })
})
