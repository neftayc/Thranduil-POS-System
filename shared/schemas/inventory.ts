import { z } from 'zod'

import { quantitySchema } from './money'

const notes = z.string().trim().max(500).nullish().transform((v) => v || null)

export const startCountSchema = z.object({ notes }).default({ notes: null })
export const closeCountSchema = z.object({ session_id: z.uuid(), notes })

/** POST /api/inventory/apply (F5-T9). `system_qty_at_count`: the stock shown when counting (D59). */
export const applyCountSchema = z.object({
  session_id: z.uuid(),
  product_id: z.uuid(),
  stock_final: quantitySchema,
  system_qty_at_count: quantitySchema.nullish(),
  non_sellable: quantitySchema.nullish(),
  reason: z.string().max(500),
  reconfirmed: z.boolean().default(false),
  active: z.boolean().nullish()
})

