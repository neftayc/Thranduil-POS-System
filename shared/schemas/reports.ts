import { z } from 'zod'

const day = z.iso.date()

/** Optional date range of a report, in the business's time zone (D53). */
export const reportRangeSchema = z.object({ from: day.optional(), to: day.optional() })
  .refine((r) => !r.from || !r.to || r.from <= r.to, 'Rango de fechas inválido')

/** Fixed periods of the papelería, accepted during the D53 transition (F7-T0) and mapped to date ranges. */
export const LEGACY_PERIODS = {
  recovery_2025_to_2026_03_08: { from: '2025-01-01', to: '2026-03-08', adjustmentsAsSales: true },
  standard_from_2026_03_09: { from: '2026-03-09', to: undefined, adjustmentsAsSales: false }
} as const
const LEGACY_ALIASES: Record<string, keyof typeof LEGACY_PERIODS> = {
  recovery_2025_to_2026_02_28: 'recovery_2025_to_2026_03_08',
  standard_from_2026_03_01: 'standard_from_2026_03_09'
}
export type LegacyPeriod = keyof typeof LEGACY_PERIODS

/** A date range or, while the pages still send it, one of the fixed periods (the current one by default). */
export const periodRangeSchema = z.object({ period: z.string().trim().optional(), from: day.optional(), to: day.optional() })
  .transform(({ period, from, to }, ctx) => {
    if (from || to) return { code: null, from, to, adjustmentsAsSales: false }
    const code = !period ? 'standard_from_2026_03_09' : period in LEGACY_PERIODS ? (period as LegacyPeriod) : LEGACY_ALIASES[period]
    if (!code) {
      ctx.addIssue({ code: 'custom', message: 'Periodo inválido. Usa recovery_2025_to_2026_03_08 o standard_from_2026_03_09.' })
      return z.NEVER
    }
    return { code, ...LEGACY_PERIODS[code] }
  })
export type PeriodRange = z.output<typeof periodRangeSchema>

/** R3 (F7-T7): filters, sort and page of the product profitability table, on top of the period. */
export const productProfitabilitySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['ganancia', 'capital_recuperado', 'perdida', 'sin_movimiento']).optional(),
  active: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  movement: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  category: z.string().trim().max(200).optional(),
  sort: z.enum(['balance-desc', 'balance-asc', 'pending-desc', 'sales-desc', 'purchases-desc', 'recovery-desc']).default('pending-desc'),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0)
}).and(periodRangeSchema)

/** R5 (F7-T9): restock by sales; the window ends on the cutoff date (today by default). */
export const salesRestockSchema = z.object({
  as_of_date: day.optional(),
  include_adjust_out_as_sales: z.enum(['0', '1']).default('1').transform((v) => v === '1'),
  limit: z.coerce.number().int().min(10).max(20000).default(5000)
})

/** R6 (F7-T10): school restock against a global minimum of units per product. */
export const schoolRestockSchema = z.object({
  min_required_units: z.coerce.number().int().min(1).max(5000).default(12),
  limit: z.coerce.number().int().min(10).max(20000).default(5000)
})
