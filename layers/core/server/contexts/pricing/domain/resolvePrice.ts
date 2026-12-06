import { parseBig } from '../../../shared/domain/quantity'
import { inForce, ofKind } from './rules'
import type { PriceRule, RuleScope } from './rules'

export type PriceSource = 'base' | 'customer_group' | 'presentation' | 'wholesale'
export type RuleType = PriceSource | 'promotion_percent' | 'promotion_fixed'

export type PriceInput = {
  /** R1: unit and factor already resolved by catalog.factorFor (empty unit → base unit, error if not configured). */
  unit: string
  baseUnit: string
  factor: string
  qtyUom: string | null
  /** R3: current retail price, else products.sale_price; null means 0. */
  basePrice: string | null
  currency: string
  /** R2: already resolved with resolveCustomerGroup. */
  customerGroup: string
  rules: readonly PriceRule[]
  at: Date
}

// R10 plus the winning rule of each step, for pricing_detail.
export type PriceResolution = {
  priceUom: string
  priceBase: string
  factor: string
  qtyBase: string
  unit: string
  baseUnit: string
  customerGroup: string
  currency: string
  source: string
  ruleType: RuleType
  appliedRuleIds: string[]
}

const PRICE_SCALE = 4
const HALF_UP = 1 // big.js: ties away from zero, like Postgres round()

type Order<T> = (a: T, b: T) => number

const first = <T>(items: readonly T[], ...order: Order<T>[]): T | undefined =>
  [...items].sort((a, b) => order.reduce((result, compare) => result || compare(a, b), 0))[0]

const exact = <T>(key: (r: T) => string | null, value: string): Order<T> => (a, b) =>
  Number(key(a) !== value) - Number(key(b) !== value)
const byPriority: Order<RuleScope> = (a, b) => a.priority - b.priority
const newest = (date: (r: RuleScope) => Date | null): Order<RuleScope> => (a, b) =>
  (date(b)?.getTime() ?? -Infinity) - (date(a)?.getTime() ?? -Infinity) || 0
const byStart = newest((r) => r.startsAt)
const byCreated = newest((r) => r.createdAt)

// resolve_sale_item_pricing (R0–R12): each step overrides the previous one, in this order.
export const resolvePrice = (input: PriceInput): PriceResolution => {
  const { unit, customerGroup: group, at } = input
  const factor = parseBig(input.factor)
  const qty = parseBig(input.qtyUom ?? 0)
  const qtyBase = (qty.gt(0) ? qty : parseBig(1)).times(factor) // R0
  const byGroup = exact<RuleScope>((r) => r.customerGroup, group)
  const candidates = <K extends PriceRule['kind']>(kind: K) =>
    ofKind(input.rules, kind).filter((r) => inForce(r, at) && (r.customerGroup === null || r.customerGroup === group))
  const perBase = (uom: typeof factor) => (factor.eq(0) ? parseBig(0) : uom.div(factor))

  let priceBase = parseBig(input.basePrice ?? 0)
  let source: string = 'base'
  let ruleType: RuleType = 'base'
  const applied: string[] = []

  const groupPrice = first(candidates('customer_group'), byGroup, byPriority, byStart, byCreated) // R4
  if (groupPrice) {
    priceBase = parseBig(groupPrice.unitPriceBase)
    source = ruleType = 'customer_group'
    applied.push(groupPrice.id)
  }
  let priceUom = priceBase.times(factor) // R5

  const presentation = first(candidates('presentation').filter((r) => r.unit === unit), byGroup, byPriority, byStart, byCreated) // R6
  if (presentation) {
    priceUom = parseBig(presentation.priceUom)
    priceBase = perBase(priceUom)
    source = ruleType = 'presentation'
    applied.push(presentation.id)
  }

  const tier = first(
    candidates('wholesale').filter((r) => qtyBase.gte(r.minQtyBase)),
    (a, b) => parseBig(b.minQtyBase).cmp(a.minQtyBase),
    byGroup,
    byPriority,
    byCreated
  ) // R7
  if (tier) {
    priceBase = parseBig(tier.unitPriceBase)
    priceUom = priceBase.times(factor)
    source = ruleType = 'wholesale'
    applied.push(tier.id)
  }

  const promotion = first(
    candidates('promotion').filter((r) => qtyBase.gte(r.minQtyBase) && (r.unit === null || r.unit === unit)),
    byGroup,
    exact((r) => r.unit, unit),
    byPriority,
    byStart,
    byCreated
  ) // R8 (startsAt is required for promotions)
  if (promotion) {
    const percent = promotion.promoType === 'percent'
    priceUom = percent ? priceUom.times(parseBig(1).minus(parseBig(promotion.value).div(100))) : parseBig(promotion.value)
    priceBase = perBase(priceUom)
    source += percent ? '+promo_percent' : '+promo_fixed'
    ruleType = percent ? 'promotion_percent' : 'promotion_fixed'
    applied.push(promotion.id)
  }

  const final = (value: typeof factor) => {
    const rounded = value.round(PRICE_SCALE, HALF_UP)
    return (rounded.lt(0) ? parseBig(0) : rounded).toFixed(PRICE_SCALE) // R9
  }
  return {
    priceUom: final(priceUom),
    priceBase: final(priceBase),
    factor: factor.toString(),
    qtyBase: qtyBase.toString(),
    unit,
    baseUnit: input.baseUnit,
    customerGroup: group,
    currency: input.currency,
    source,
    ruleType,
    appliedRuleIds: applied
  }
}
