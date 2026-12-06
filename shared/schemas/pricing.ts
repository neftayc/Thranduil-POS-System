import { z } from 'zod'

import type { PriceResolution, PriceRule, RuleKind, RuleWrite } from '../../layers/core/server/contexts/pricing'
import { NotFoundError, ValidationError } from '../../layers/core/server/shared/domain/errors'
import { parseBig } from '../../layers/core/server/shared/domain/quantity'

// Payloads of the pricing routes (F4-T8). They keep the snake_case names the pricing screen and the POS already send
// and read, so the screens do not change. Amounts travel as numeric strings (D38); numbers are accepted on input.

const DECIMAL = /^-?\d+(\.\d+)?$/
const decimal = z.union([z.string(), z.number()]).transform(String).pipe(z.string().trim().regex(DECIMAL, 'Número inválido'))
const optionalText = z.string().trim().nullish().transform((value) => value || null)
const date = z.string().trim().nullish().transform((value, ctx) => {
  if (!value) return null
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    ctx.issues.push({ code: 'custom', message: 'Fecha inválida', input: value })
    return z.NEVER
  }
  return parsed
})

/** URL segment of each rule kind, as the current routes name them. */
const RULE_PATHS: Record<string, RuleKind> = {
  presentation: 'presentation',
  wholesale: 'wholesale',
  promotion: 'promotion',
  'customer-group-price': 'customer_group'
}

export const ruleKind = (path: unknown): RuleKind => {
  const kind = RULE_PATHS[String(path ?? '')]
  if (!kind) throw new NotFoundError()
  return kind
}

// One body for every kind; ruleWrite checks what each kind needs. On PATCH an omitted field keeps its value.
export const ruleBodySchema = z.object({
  product_id: z.string().trim().optional(),
  customer_group: optionalText.optional(),
  priority: z.number().int().optional(),
  active: z.boolean().optional(),
  starts_at: date.optional(),
  ends_at: date.optional(),
  unit_name: optionalText.optional(),
  price_uom: decimal.optional(),
  unit_price_base: decimal.optional(),
  min_qty_base: decimal.optional(),
  name: z.string().trim().optional(),
  promo_type: z.enum(['percent', 'fixed_price_uom']).optional(),
  promo_value: decimal.optional()
})
export type RuleBody = z.infer<typeof ruleBodySchema>

const REQUIRED: Record<RuleKind, (keyof RuleBody)[]> = {
  customer_group: ['unit_price_base'],
  presentation: ['unit_name', 'price_uom'],
  wholesale: ['min_qty_base', 'unit_price_base'],
  promotion: ['name', 'promo_type', 'promo_value', 'starts_at']
}

/** Body to rule fields. `create` applies the defaults of the current routes and requires the kind's fields. */
export const ruleWrite = (kind: RuleKind, b: RuleBody, create: boolean): Partial<RuleWrite> => {
  if (create && [...REQUIRED[kind], 'product_id' as const].some((field) => b[field] === undefined || b[field] === null || b[field] === '')) {
    throw new ValidationError('Datos inválidos')
  }
  const fallback = <T>(value: T | undefined, initial: T) => (value === undefined && create ? initial : value)
  return {
    kind,
    productId: b.product_id,
    customerGroup: fallback(b.customer_group, null),
    priority: fallback(b.priority, 100),
    active: fallback(b.active, true),
    startsAt: fallback(b.starts_at, null),
    endsAt: fallback(b.ends_at, null),
    ...(kind === 'presentation' && { unit: b.unit_name ?? undefined, priceUom: b.price_uom }),
    ...(kind === 'customer_group' && { unitPriceBase: b.unit_price_base }),
    ...(kind === 'wholesale' && { minQtyBase: b.min_qty_base, unitPriceBase: b.unit_price_base }),
    ...(kind === 'promotion' && {
      name: b.name, unit: fallback(b.unit_name, null), promoType: b.promo_type, value: b.promo_value,
      minQtyBase: fallback(b.min_qty_base, '1')
    })
  } as Partial<RuleWrite>
}

/** A rule as the pricing screen reads it (the columns of its table). */
export const ruleRow = (rule: PriceRule) => {
  const base = {
    id: rule.id, product_id: rule.productId, customer_group: rule.customerGroup, priority: rule.priority, active: rule.active,
    starts_at: rule.startsAt?.toISOString() ?? null, ends_at: rule.endsAt?.toISOString() ?? null, created_at: rule.createdAt.toISOString()
  }
  switch (rule.kind) {
    case 'customer_group': return { ...base, unit_price_base: rule.unitPriceBase }
    case 'presentation': return { ...base, unit_name: rule.unit, price_uom: rule.priceUom }
    case 'wholesale': return { ...base, min_qty_base: rule.minQtyBase, unit_price_base: rule.unitPriceBase }
    case 'promotion': return {
      ...base, name: rule.name, unit_name: rule.unit, promo_type: rule.promoType, promo_value: rule.value, min_qty_base: rule.minQtyBase
    }
  }
}

const line = z.object({
  product_id: z.string().trim().min(1),
  unit_name: z.string().trim().min(1),
  qty_uom: decimal.refine((qty) => parseBig(qty).gt(0), 'Cantidad inválida')
})

/** POST /api/sales/resolve-pricing: one line, as the POS sends it. */
export const resolvePricingSchema = line.extend({ customer_id: optionalText.optional(), sale_at: date.optional() })

/** POST /api/pricing/resolve-batch: the whole cart in one request. */
export const resolveBatchSchema = z.object({
  lines: z.array(line).min(1).max(200),
  customer_id: optionalText.optional(),
  sale_at: date.optional()
})

/** R10 in the names resolve_sale_item_pricing returns. */
export const pricingRow = (r: PriceResolution) => ({
  price_uom: r.priceUom, price_base: r.priceBase, factor: r.factor, qty_base: r.qtyBase, unit_name: r.unit,
  base_unit: r.baseUnit, customer_group: r.customerGroup, currency: r.currency, source: r.source, rule_type: r.ruleType,
  applied_rule_ids: r.appliedRuleIds
})
