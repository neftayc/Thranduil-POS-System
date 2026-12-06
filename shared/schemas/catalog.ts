import { z } from 'zod'

import { moneySchema, quantitySchema } from './money'
import { unitCostSchema } from './purchasing'

// Payloads of the catalog routes. They keep the p_* names of the old RPCs so the screens do not change until Phase 9.
const text = z.string().nullish()
const decimal = z.union([z.string(), z.number()])

export const catalogUpsertSchema = z.object({
  p_id: text,
  p_sku: text,
  p_name: text,
  p_unit: text,
  p_brand: text,
  p_category_name: text,
  p_barcode: text,
  p_active: z.boolean().nullish(),
  p_sale_price: moneySchema.nullish(),
  p_min_stock: quantitySchema.nullish(),
  /** Only on creation (F5-T13): opening stock, entered as an adjustment at `p_initial_cost`. */
  p_initial_stock: quantitySchema.nullish(),
  p_initial_cost: unitCostSchema.nullish(),
  /** Always PEN: accepted and ignored, as before. */
  p_currency: text,
  p_item_kind: z.enum(['stock_item', 'service', 'kit']).nullish(),
  p_components: z.array(z.object({ product_id: z.string(), qty: decimal })).nullish()
})

export const conversionsReplaceSchema = z.object({
  p_product_id: z.string().trim().min(1, 'Producto inválido'),
  p_items: z.unknown()
})

export const verifyBrandSchema = z.object({
  name: text,
  brand: text,
  exclude_product_id: text
})
