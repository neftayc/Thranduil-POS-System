import { z } from 'zod'

import { moneySchema, quantitySchema } from './money'

const decimal = z.union([z.string(), z.number()]).transform((v) => String(v)).nullish()

/** POST /api/sales/create-sale (F6-T5). `client_request_id` makes a retry return the same sale (SV14). */
export const registerSaleSchema = z.object({
  client_request_id: z.uuid().nullish(),
  customer_id: z.uuid().nullish(),
  payment_method: z.string().trim().min(1).nullish(),
  payments: z.array(z.object({ method: z.string().trim().min(1), amount: moneySchema, received: moneySchema.nullish() })).max(10).nullish(),
  sold_by: z.uuid().nullish(),
  approved_by: z.uuid().nullish(),
  items: z.array(z.object({
    product_id: z.uuid(),
    unit_name: z.string().nullish(),
    qty: quantitySchema.refine((q) => !q.isZero(), 'Cantidad inválida'),
    price_unit: decimal,
    manual_discount_pct: decimal,
    manual_discount_amount: decimal,
    manual_discount_reason: z.string().max(500).nullish()
  })).min(1, 'Items inválidos').max(500)
})
