import { describe, expect, it } from 'vitest'

import { toNumber } from '../../layers/core/server/shared/domain/num'

describe('toNumber', () => {
  it('passes finite numbers and numeric strings through', () => {
    expect(toNumber(3.5)).toBe(3.5)
    expect(toNumber('42')).toBe(42)
    expect(toNumber(' 7 ')).toBe(7)
    expect(toNumber(-2)).toBe(-2)
  })

  it('coerces null, empty and booleans like Number()', () => {
    expect(toNumber(null)).toBe(0)
    expect(toNumber('')).toBe(0)
    expect(toNumber(true)).toBe(1)
  })

  it('returns the fallback for non-finite values', () => {
    expect(toNumber(undefined)).toBe(0)
    expect(toNumber(Number.NaN)).toBe(0)
    expect(toNumber(Infinity)).toBe(0)
    expect(toNumber(-Infinity, 9)).toBe(9)
    expect(toNumber('abc', -1)).toBe(-1)
    expect(toNumber({}, 4)).toBe(4)
  })

  it('does not parse comma decimals', () => {
    expect(toNumber('1,5')).toBe(0)
    expect(toNumber('1,5', 2)).toBe(2)
  })
})
