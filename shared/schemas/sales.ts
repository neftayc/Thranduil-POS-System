import { z } from 'zod'

import { moneySchema, quantitySchema } from './money'

const decimal = z.union([z.string(), z.number()]).transform((v) => String(v)).nullish()

const saleItem = z.object({
  product_id: z.uuid(),
  unit_name: z.string().nullish(),
  qty: quantitySchema.refine((q) => !q.isZero(), 'Cantidad inválida'),
  price_unit: decimal,
  manual_discount_pct: decimal,
  manual_discount_amount: decimal,
  manual_discount_reason: z.string().max(500).nullish()
}).transform((i) => ({
  productId: i.product_id, unitName: i.unit_name, qty: i.qty, priceUnit: i.price_unit, discountPct: i.manual_discount_pct,
  discountAmount: i.manual_discount_amount, reason: i.manual_discount_reason
}))

/** POST /api/sales/create-sale (F6-T5). `client_request_id` makes a retry return the same sale (SV14). */
export const registerSaleSchema = z.object({
  client_request_id: z.uuid().nullish(),
  customer_id: z.uuid().nullish(),
  payment_method: z.string().trim().min(1).nullish(),
  payments: z.array(z.object({ method: z.string().trim().min(1), amount: moneySchema, received: moneySchema.nullish() })).max(10).nullish(),
  sold_by: z.uuid().nullish(),
  approved_by: z.uuid().nullish(),
  items: z.array(saleItem).min(1, 'Items inválidos').max(500)
})

/** POST /api/cash/open, /api/cash/close and /api/cash/movement (F6-T6). */
export const openCashSchema = z.object({ opening_amount: moneySchema.refine((m) => !m.isNegative(), 'Importe inválido') })
export const closeCashSchema = z.object({
  counted_amount: moneySchema.refine((m) => !m.isNegative(), 'Importe inválido'),
  notes: z.string().trim().max(500).nullish()
})
export const cashMovementSchema = z.object({
  type: z.enum(['cash_in', 'cash_out']),
  amount: moneySchema.refine((m) => m.isPositive(), 'Importe inválido'),
  reason: z.string().trim().min(1, 'Motivo obligatorio').max(500)
})

/** POST /api/sales/hold (F6-T7). */
export const createOrderSchema = z.object({
  customer_id: z.uuid().nullish(),
  payment_method: z.string().trim().min(1).nullish(),
  notes: z.string().trim().max(500).nullish(),
  items: z.array(saleItem).min(1, 'Items inválidos').max(500)
})

/** POST /api/sales/held/:id/pay and /cancel (F6-T7). */
export const payOrderSchema = z.object({ payment_method: z.string().trim().min(1).nullish() }).default({ payment_method: null })
export const cancelOrderSchema = z.object({ reason: z.string().trim().min(1, 'Motivo obligatorio').max(500) })
export const orderIdSchema = z.uuid()
export const saleIdSchema = orderIdSchema

/** POST /api/sales/:id/void and /api/sales/:id/return (F6-T9). Return quantities are in the unit the line was sold in. */
export const voidSaleSchema = z.object({ reason: z.string().trim().min(1, 'Motivo obligatorio').max(500) })
export const registerReturnSchema = z.object({
  client_request_id: z.uuid().nullish(),
  reason: z.string().trim().min(1, 'Motivo obligatorio').max(500),
  refund_method: z.string().trim().min(1),
  items: z.array(z.object({ sale_item_id: z.uuid(), qty: quantitySchema.refine((q) => !q.isZero(), 'Cantidad inválida') })).min(1).max(500)
})
