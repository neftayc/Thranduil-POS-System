import { Money } from '../../../shared/domain/money'

// §3.3. SUNAT catalogue 07: taxed 10, exempt 20, unaffected 30.
export type TaxCategory = 'taxed' | 'exempt' | 'unaffected'
export type TaxSettings = { rate: string; priceIncludesTax: boolean }
export type TaxBreakdown = { category: TaxCategory; rate: string; taxableAmount: Money; taxAmount: Money; total: Money }

// One line, rounded per line (D38). Taxed lines split with Money.lineTax: with the tax included, the tax is
// round2(total × rate / (1 + rate)) and the base is the rest, the same split as round2(total / (1 + rate)).
export const computeLineTax = (lineTotal: Money, category: TaxCategory, settings: TaxSettings): TaxBreakdown => {
  if (category !== 'taxed') {
    const total = lineTotal.round()
    return { category, rate: '0', taxableAmount: total, taxAmount: Money.zero(total.currency), total }
  }
  const { net, tax, gross } = lineTotal.lineTax(settings.rate, settings.priceIncludesTax)
  return { category, rate: settings.rate, taxableAmount: net, taxAmount: tax, total: gross }
}

export type TaxSummary = { total: Money; taxTotal: Money; taxableByCategory: Partial<Record<TaxCategory, Money>> }

// Document totals: sums of the rounded lines (D56).
export const summarizeTaxes = (lines: readonly TaxBreakdown[]): TaxSummary => {
  const zero = Money.zero()
  const taxableByCategory: Partial<Record<TaxCategory, Money>> = {}
  for (const line of lines) {
    taxableByCategory[line.category] = (taxableByCategory[line.category] ?? zero).plus(line.taxableAmount)
  }
  return {
    total: lines.reduce((sum, line) => sum.plus(line.total), zero),
    taxTotal: lines.reduce((sum, line) => sum.plus(line.taxAmount), zero),
    taxableByCategory
  }
}
