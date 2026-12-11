import { z } from 'zod'

const day = z.iso.date()

/** Optional date range of a report, in the business's time zone (D53). */
export const reportRangeSchema = z.object({ from: day.optional(), to: day.optional() })
  .refine((r) => !r.from || !r.to || r.from <= r.to, 'Rango de fechas inválido')
