import { describe, it, expect } from 'vitest'
import { Quantity } from '../../../layers/core/server/shared/domain/quantity'

describe('Quantity', () => {
  it('accepts up to 3 decimals and rejects more', () => {
    expect(Quantity.of('1.250').toNumericString()).toBe('1.250')
    expect(Quantity.of(0.5).toNumericString()).toBe('0.500')
    expect(() => Quantity.of('1.2345')).toThrow(RangeError)
  })

  it('rejects negatives unless explicitly allowed', () => {
    expect(() => Quantity.of('-1')).toThrow(RangeError)
    expect(Quantity.of('-1', { allowNegative: true }).isNegative()).toBe(true)
    expect(() => Quantity.of('1').minus(Quantity.of('2'))).toThrow(RangeError)
    expect(Quantity.of('1').minus(Quantity.of('2'), { allowNegative: true }).toNumericString()).toBe('-1.000')
  })

  it('adds without float error', () => {
    expect(Quantity.of('0.1').plus(Quantity.of('0.2')).equals(Quantity.of('0.3'))).toBe(true)
  })

  it('converts units with a factor, rounding half-up to 3 decimals', () => {
    expect(Quantity.of('2').convert('12').toNumericString()).toBe('24.000') // 2 boxes x 12
    expect(Quantity.of('1').convert('0.0005').toNumericString()).toBe('0.001')
    expect(Quantity.of('3').convert('0.001').toNumericString()).toBe('0.003') // g -> kg
  })

  it('compares', () => {
    const a = Quantity.of('1.5')
    expect(a.equals(Quantity.of('1.500'))).toBe(true)
    expect(a.lessThan(Quantity.of('2'))).toBe(true)
    expect(a.greaterThan(Quantity.of('2'))).toBe(false)
    expect(Quantity.zero().isZero()).toBe(true)
  })

  it('is immutable and round-trips', () => {
    const a = Quantity.of('1.5')
    a.plus(Quantity.of('1'))
    a.convert('3')
    expect(a.toNumericString()).toBe('1.500')
    expect(Quantity.of(a.toNumericString()).equals(a)).toBe(true)
    expect(JSON.stringify({ q: a })).toBe('{"q":"1.500"}')
  })

  it('rejects invalid input', () => {
    expect(() => Quantity.of('abc')).toThrow(TypeError)
    expect(() => Quantity.of(Number.NaN)).toThrow(TypeError)
  })
})
