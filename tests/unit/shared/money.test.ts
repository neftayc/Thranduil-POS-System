import { describe, it, expect } from 'vitest'
import { Money } from '../../../layers/core/server/shared/domain/money'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'
import { moneySchema, quantitySchema } from '../../../shared/schemas/money'

describe('Money', () => {
  it('adds without float error: 0.1 + 0.2 = 0.30', () => {
    expect(Money.of('0.1').plus(Money.of('0.2')).toNumericString()).toBe('0.30')
    expect(Money.of(0.1).plus(Money.of(0.2)).equals(Money.of('0.3'))).toBe(true)
  })

  it('rounds half-up to 2 decimals', () => {
    expect(Money.of('2.345').round().toNumericString()).toBe('2.35')
    expect(Money.of('2.344').round().toNumericString()).toBe('2.34')
    expect(Money.of('-2.345').round().toNumericString()).toBe('-2.35')
    expect(Money.of('-2.344').round().toNumericString()).toBe('-2.34')
    expect(Money.of('0.005').round().toNumericString()).toBe('0.01')
  })

  it('computes fractional quantities: 1.25 m x S/ 3.99', () => {
    const line = Money.of('3.99').times(Quantity.of('1.25'))
    expect(line.round().toNumericString()).toBe('4.99') // 4.9875
    expect(Money.of('3.99').lineAmount(Quantity.of('1.25')).toNumericString()).toBe('4.99')
  })

  it('compares', () => {
    const a = Money.of('1.50')
    const b = Money.of('1.5')
    expect(a.equals(b)).toBe(true)
    expect(a.lessThan(Money.of('2'))).toBe(true)
    expect(a.greaterThan(Money.of('2'))).toBe(false)
    expect(Money.zero().isZero()).toBe(true)
    expect(Money.of('-1').isNegative()).toBe(true)
    expect(a.isPositive()).toBe(true)
    expect(a.lessThanOrEqual(b) && a.greaterThanOrEqual(b)).toBe(true)
  })

  it('is immutable', () => {
    const a = Money.of('1.10')
    const b = a.plus(Money.of('2'))
    a.times(3)
    a.round()
    expect(a.toNumericString()).toBe('1.10')
    expect(b.toNumericString()).toBe('3.10')
  })

  it('rejects mixing currencies', () => {
    const pen = Money.of('1')
    const usd = Money.of('1', 'USD' as never)
    expect(() => pen.plus(usd)).toThrow(/Currency mismatch/)
    expect(() => pen.minus(usd)).toThrow(/Currency mismatch/)
    expect(() => pen.lessThan(usd)).toThrow(/Currency mismatch/)
    expect(pen.equals(usd)).toBe(false)
    expect(() => Money.of(usd)).toThrow(/Currency mismatch/)
  })

  it('serializes round trip through numeric strings', () => {
    for (const s of ['0.00', '12.35', '-4.50', '123456789012345.67']) {
      expect(Money.fromNumeric(s).toNumericString()).toBe(s)
    }
    expect(Money.fromNumeric('19.9').toNumericString()).toBe('19.90')
    expect(Money.of('123456789012345678.12').toNumericString()).toBe('123456789012345678.12')
    expect(JSON.stringify({ m: Money.of('1.5') })).toBe('{"m":"1.50"}')
  })

  it('rejects invalid input', () => {
    expect(() => Money.of('abc')).toThrow(TypeError)
    expect(() => Money.of(Number.NaN)).toThrow(TypeError)
    expect(() => Money.of(Infinity)).toThrow(TypeError)
  })

  describe('tax (IGV 18%)', () => {
    it('per line differs from per total (D56)', () => {
      const line = Money.of('0.25')
      const lines = [line, line, line]
      const perLine = lines.reduce((acc, l) => acc.plus(l.lineTax('0.18', false).tax), Money.zero())
      const perTotal = Money.sumThenRound(lines).lineTax('0.18', false).tax
      expect(perLine.toNumericString()).toBe('0.15') // 3 x 0.05
      expect(perTotal.toNumericString()).toBe('0.14') // 0.75 x 0.18 = 0.135 -> 0.14
      expect(perLine.equals(perTotal)).toBe(false)
    })

    it('sums rounded lines vs historical rounding of the total', () => {
      const lines = [Money.of('0.333'), Money.of('0.333'), Money.of('0.333')]
      expect(Money.sumRounded(lines).toNumericString()).toBe('0.99')
      expect(Money.sumThenRound(lines).toNumericString()).toBe('1.00')
    })

    it('price excluding tax', () => {
      const r = Money.of('100').lineTax('0.18', false)
      expect(r.net.toNumericString()).toBe('100.00')
      expect(r.tax.toNumericString()).toBe('18.00')
      expect(r.gross.toNumericString()).toBe('118.00')
    })

    it('price including tax', () => {
      const r = Money.of('118').lineTax('0.18', true)
      expect(r.net.toNumericString()).toBe('100.00')
      expect(r.tax.toNumericString()).toBe('18.00')
      expect(r.gross.toNumericString()).toBe('118.00')
      const odd = Money.of('10').lineTax('0.18', true)
      expect(odd.tax.toNumericString()).toBe('1.53') // 10 x 0.18 / 1.18 = 1.5254
      expect(odd.net.plus(odd.tax).equals(odd.gross)).toBe(true)
    })

    it('rejects negative rates', () => {
      expect(() => Money.of('1').lineTax('-0.1', false)).toThrow(RangeError)
    })
  })

  describe('schema', () => {
    it('accepts string or number and returns Money', () => {
      const a = moneySchema.parse('12.345')
      const b = moneySchema.parse(0.1)
      expect(a).toBeInstanceOf(Money)
      expect(a.round().toNumericString()).toBe('12.35')
      expect(b.toNumericString()).toBe('0.10')
    })

    it('rejects invalid values', () => {
      expect(moneySchema.safeParse('abc').success).toBe(false)
      expect(moneySchema.safeParse(null).success).toBe(false)
      expect(moneySchema.safeParse(Number.NaN).success).toBe(false)
    })

    it('quantity schema enforces scale and sign', () => {
      expect(quantitySchema.parse('1.25').toNumericString()).toBe('1.250')
      expect(quantitySchema.safeParse('1.2345').success).toBe(false)
      expect(quantitySchema.safeParse(-1).success).toBe(false)
      expect(quantitySchema.safeParse('x').success).toBe(false)
    })
  })
})
