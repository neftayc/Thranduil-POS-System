import { parseBig } from '../../../shared/domain/quantity'
import { invalidRule } from './errors'

// Price rules (§3.1). Amounts are `numeric` strings and are computed with exact decimals (D38): unit prices keep 4
// decimals and quantities in base units up to 9 (qty × factor numeric(12,6)), which Money and Quantity do not hold.
export type RuleScope = {
  id: string
  productId: string
  /** null applies to every customer group (R4). */
  customerGroup: string | null
  startsAt: Date | null
  endsAt: Date | null
  priority: number
  active: boolean
  createdAt: Date
}

export type CustomerGroupPrice = RuleScope & { kind: 'customer_group'; unitPriceBase: string }
export type PresentationPrice = RuleScope & { kind: 'presentation'; unit: string; priceUom: string }
export type WholesaleTier = RuleScope & { kind: 'wholesale'; minQtyBase: string; unitPriceBase: string }
export type Promotion = RuleScope & {
  kind: 'promotion'
  name: string
  startsAt: Date
  unit: string | null
  promoType: 'percent' | 'fixed_price_uom'
  value: string
  minQtyBase: string
}

export type PriceRule = CustomerGroupPrice | PresentationPrice | WholesaleTier | Promotion
export type RuleKind = PriceRule['kind']

export const ofKind = <K extends RuleKind>(rules: readonly PriceRule[], kind: K) =>
  rules.filter((r): r is Extract<PriceRule, { kind: K }> => r.kind === kind)

// R12: both limits are inclusive.
export const inForce = (rule: RuleScope, at: Date): boolean =>
  rule.active && (!rule.startsAt || rule.startsAt <= at) && (!rule.endsAt || rule.endsAt >= at)

export type RuleContext = {
  /** Base unit plus the units of the product's active presentations (canonical codes). */
  units: readonly string[]
  activeGroups: readonly string[]
}

const unitOf = (rule: PriceRule): string | null => ('unit' in rule ? rule.unit : null)
const minQtyOf = (rule: PriceRule): string | null => ('minQtyBase' in rule ? rule.minQtyBase : null)
const time = (date: Date | null, empty: number) => date?.getTime() ?? empty

// Validity ranges cross, limits included; an empty limit is open.
const overlaps = (a: RuleScope, b: RuleScope) =>
  time(a.startsAt, -Infinity) <= time(b.endsAt, Infinity) && time(b.startsAt, -Infinity) <= time(a.endsAt, Infinity)

const sameSlot = (a: PriceRule, b: PriceRule) => {
  const minA = minQtyOf(a)
  const minB = minQtyOf(b)
  return (
    a.kind === b.kind &&
    a.productId === b.productId &&
    a.customerGroup === b.customerGroup &&
    unitOf(a) === unitOf(b) &&
    (minA === null || minB === null || parseBig(minA).eq(minB))
  )
}

// V1–V6 (§3.4) for a rule being created or edited; `existing` are the product's other rules.
export const validateRule = (rule: PriceRule, context: RuleContext, existing: readonly PriceRule[]): void => {
  const amount = rule.kind === 'presentation' ? rule.priceUom : rule.kind === 'promotion' ? rule.value : rule.unitPriceBase
  if (parseBig(amount).lt(0)) throw invalidRule('el monto no puede ser negativo')
  const minQty = minQtyOf(rule)
  if (minQty !== null && parseBig(minQty).lte(0)) throw invalidRule('la cantidad mínima debe ser mayor que 0')
  if (rule.kind === 'promotion') {
    // The type says Date, but an edit can send it empty: the SQL requires it (R8).
    if (!(rule.startsAt as Date | null)) throw invalidRule('la promoción necesita fecha de inicio')
    const value = parseBig(rule.value)
    if (value.lte(0)) throw invalidRule('el valor de la promoción debe ser mayor que 0')
    if (rule.promoType === 'percent' && value.gt(100)) throw invalidRule('el porcentaje no puede pasar de 100')
  }
  const unit = unitOf(rule)
  if (unit !== null && !context.units.includes(unit)) throw invalidRule(`la unidad "${unit}" no está configurada para el producto`)
  if (rule.startsAt && rule.endsAt && rule.startsAt >= rule.endsAt) throw invalidRule('el inicio debe ser anterior al fin')
  if (rule.customerGroup !== null && !context.activeGroups.includes(rule.customerGroup)) {
    throw invalidRule(`el grupo "${rule.customerGroup}" no existe o está inactivo`)
  }
  const clash = existing.find(
    (other) =>
      other.id !== rule.id &&
      rule.active &&
      other.active &&
      other.priority === rule.priority &&
      sameSlot(rule, other) &&
      overlaps(rule, other)
  )
  if (clash) throw invalidRule('se cruza con otra regla de la misma prioridad; cambia la prioridad o las fechas')
}
