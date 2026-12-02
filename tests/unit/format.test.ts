import { describe, expect, it } from 'vitest'

import { formatDate, formatDateTime, formatMoney, formatNumber, toNumber } from '../../layers/core/app/utils/format'

describe('formatMoney', () => {
  it('formats PEN with symbol, grouping and two decimals', () => {
    expect(formatMoney(1234.5)).toBe('S/\u00A01,234.50')
    expect(formatMoney(0)).toBe('S/\u00A00.00')
    expect(formatMoney(1234567.891)).toBe('S/\u00A01,234,567.89')
  })

  it('uses a no-break space after the symbol so the amount never wraps', () => {
    expect(formatMoney(1)).toBe('S/\u00A01.00')
    expect(formatMoney(1)).not.toMatch(/S\/ /)
  })

  it('keeps the sign for negatives', () => {
    expect(formatMoney(-5)).toBe('-S/\u00A05.00')
  })

  it('treats non-numeric input as zero', () => {
    expect(formatMoney(null)).toBe('S/\u00A00.00')
    expect(formatMoney(undefined)).toBe('S/\u00A00.00')
    expect(formatMoney('abc')).toBe('S/\u00A00.00')
    expect(formatMoney(Number.NaN)).toBe('S/\u00A00.00')
  })

  it('accepts numeric strings', () => {
    expect(formatMoney('12.3')).toBe('S/\u00A012.30')
  })

  it('supports a symbol-less variant and custom decimals', () => {
    expect(formatMoney(1234.5, { symbol: false })).toBe('1,234.50')
    expect(formatMoney(1.23456, { decimals: 4 })).toBe('S/\u00A01.2346')
  })
})

describe('formatNumber', () => {
  it('uses up to two decimals by default', () => {
    expect(formatNumber(1234.567)).toBe('1,234.57')
    expect(formatNumber(3)).toBe('3')
  })

  it('honours min and max decimals', () => {
    expect(formatNumber(2.5, { minDecimals: 2 })).toBe('2.50')
    expect(formatNumber(1.23456, { maxDecimals: 3 })).toBe('1.235')
  })
})

describe('formatDate / formatDateTime', () => {
  it('returns a dash for empty or invalid input', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate('not a date')).toBe('—')
    expect(formatDateTime('')).toBe('—')
  })

  it('renders in America/Lima, not UTC', () => {
    // 2026-01-02T03:30Z is still 2026-01-01 in Lima (UTC-5).
    expect(formatDate('2026-01-02T03:30:00Z')).toBe('1/01/26')
    expect(formatDateTime('2026-01-02T03:30:00Z')).toMatch(/^1\/01\/26,? 10:30/)
  })

  it('allows overriding the time zone', () => {
    expect(formatDate('2026-01-02T03:30:00Z', { timeZone: 'UTC' })).toBe('2/01/26')
  })
})

describe('client toNumber', () => {
  it('matches the server semantics', () => {
    expect(toNumber('5')).toBe(5)
    expect(toNumber('1,5')).toBe(0)
    expect(toNumber(Infinity, 7)).toBe(7)
  })
})
