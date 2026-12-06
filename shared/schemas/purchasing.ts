import { z } from 'zod'

import { quantitySchema } from './money'

const decimalInput = z.union([z.string(), z.number()])

/** Unit cost: a non-negative decimal with at most 4 decimals, kept as a numeric string (D38). */
export const unitCostSchema = decimalInput.transform((value, ctx) => {
  const text = typeof value === 'number' ? String(value) : value.trim()
  if (!/^\d+(\.\d{1,4})?$/.test(text)) {
    ctx.issues.push({ code: 'custom', message: 'Costo inválido', input: value })
    return z.NEVER
  }
  return text
})

/** POST /api/purchases/create (F5-T7). `client_request_id` makes a retry return the same purchase. */
export const registerPurchaseSchema = z.object({
  client_request_id: z.uuid().nullish(),
  supplier_id: z.uuid().nullish(),
  invoice_no: z.string().trim().max(100).nullish().transform((v) => v || null),
  purchase_date: z.iso.datetime({ offset: true }).nullish(),
  items: z.array(z.object({
    product_id: z.uuid(),
    unit_name: z.string().nullish(),
    qty: quantitySchema,
    cost_unit: unitCostSchema
  })).min(1, 'Items inválidos').max(500)
})

/** PATCH /api/purchases/items (F5-T8): corrected lines of one purchase. */
export const correctPurchaseSchema = z.object({
  purchase_id: z.uuid(),
  items: z.array(z.object({
    id: z.uuid(),
    unit_name: z.string().nullish(),
    qty: quantitySchema,
    cost_unit: unitCostSchema
  })).min(1, 'Items inválidos').max(500)
})
