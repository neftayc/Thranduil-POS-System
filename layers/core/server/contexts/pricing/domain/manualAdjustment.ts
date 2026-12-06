import { parseBig } from '../../../shared/domain/quantity'
import { adjustmentForbidden, adjustmentReasonRequired, invalidFinalPrice, invalidPrice } from './errors'
import type { PriceResolution } from './resolvePrice'

// M1: discounts are per sale unit; a missing or negative pct or amount counts as 0.
export type ManualAdjustment = {
  pct?: string | null
  amount?: string | null
  explicitPrice?: string | null
  reason?: string | null
}

export type LinePrice = { autoPriceUom: string; finalPriceUom: string; finalPriceBase: string; adjusted: boolean }

const PRICE_SCALE = 4
const HALF_UP = 1
const TOLERANCE = '0.0001'

const nonNegative = (value: string | null | undefined) => {
  const parsed = parseBig(value || 0)
  return parsed.lt(0) ? parseBig(0) : parsed
}

// M1–M5 (create_sale). `canAdjust` is the sales.manual_discount permission.
export const applyManualAdjustment = (
  auto: Pick<PriceResolution, 'priceUom' | 'factor'>,
  adjustment: ManualAdjustment,
  canAdjust: boolean
): LinePrice => {
  const autoPrice = parseBig(auto.priceUom)
  const pct = nonNegative(adjustment.pct)
  const amount = nonNegative(adjustment.amount)
  const explicit = adjustment.explicitPrice ? parseBig(adjustment.explicitPrice) : null
  if (explicit?.lt(0)) throw invalidPrice()
  const repriced = explicit !== null && explicit.minus(autoPrice).abs().gt(TOLERANCE)
  const adjusted = pct.gt(0) || amount.gt(0) || repriced
  if (adjusted) {
    if (!canAdjust) throw adjustmentForbidden()
    if (!adjustment.reason?.trim()) throw adjustmentReasonRequired()
  }
  const discounted = autoPrice.times(parseBig(1).minus(pct.div(100))).minus(amount) // M3
  const final = (repriced ? explicit : discounted).round(PRICE_SCALE, HALF_UP)
  if (final.lt(0)) throw invalidFinalPrice() // M4
  const factor = parseBig(auto.factor)
  const base = factor.eq(0) ? parseBig(0) : final.div(factor).round(PRICE_SCALE, HALF_UP) // M5
  return {
    autoPriceUom: autoPrice.toFixed(PRICE_SCALE),
    finalPriceUom: final.toFixed(PRICE_SCALE),
    finalPriceBase: base.toFixed(PRICE_SCALE),
    adjusted
  }
}
