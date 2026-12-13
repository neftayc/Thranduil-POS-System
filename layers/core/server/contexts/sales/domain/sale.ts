import { Money } from '../../../shared/domain/money'
import { parseBig, Quantity } from '../../../shared/domain/quantity'
import { insufficientCashReceived, paymentsMismatch, returnExceedsSold } from './errors'

export const CASH = 'efectivo'

export type PaymentInput = { method: string; amount: Money; received?: Money | null }

// SV6: the payments add up to the total; only cash may be over-tendered, and returns the change.
export const settlePayments = (total: Money, payments: readonly PaymentInput[]) => {
  const paid = payments.reduce((sum, p) => sum.plus(p.amount), Money.zero())
  if (!paid.equals(total) || payments.some((p) => p.amount.isNegative())) throw paymentsMismatch()
  let change = Money.zero()
  for (const p of payments) {
    if (p.method !== CASH || !p.received) continue
    if (p.received.lessThan(p.amount)) throw insufficientCashReceived()
    change = change.plus(p.received.minus(p.amount))
  }
  return { change, cash: payments.filter((p) => p.method === CASH).reduce((sum, p) => sum.plus(p.amount), Money.zero()) }
}

// SV13: expected = opening + cash in − cash out; difference = counted − expected.
export type CashFlow = { type: 'sale_cash' | 'cash_in' | 'refund_cash' | 'cash_out'; amount: Money }
export const closeCash = (opening: Money, flows: readonly CashFlow[], counted: Money) => {
  const expected = flows.reduce(
    (sum, f) => (f.type === 'sale_cash' || f.type === 'cash_in' ? sum.plus(f.amount) : sum.minus(f.amount)),
    opening
  )
  return { expected, difference: counted.minus(expected) }
}

// SV11: a line can only give back what was sold minus what was already returned.
export const assertReturnable = (sold: Quantity, returned: Quantity, requested: Quantity) => {
  if (requested.isZero() || returned.plus(requested).greaterThan(sold)) throw returnExceedsSold()
}

// SV11: the refund of a partial return is proportional to the line; the one that completes the line takes what is
// left of it, so the refunds of a line add up to its total exactly.
export const refundAmount = (line: { total: Money; refunded: Money; sold: Quantity; returned: Quantity }, qty: Quantity) =>
  line.returned.plus(qty).equals(line.sold)
    ? line.total.minus(line.refunded)
    : Money.of(parseBig(line.total.toNumericString()).times(qty.toBig()).div(line.sold.toBig()).toString()).round()

/**
 * SV14: whether a request sells the same quantity of each product and unit as a registered sale, whatever the order or
 * split of its lines. A requested line without unit is in the product's base unit.
 */
export const sameLines = (
  sold: readonly { productId: string; unitName: string; isBase: boolean; qty: Quantity }[],
  requested: readonly { productId: string; unitName?: string | null; qty: Quantity }[]
): boolean => {
  const unit = (name: string | null | undefined) => (name ?? '').trim().toLowerCase()
  const baseUnit = new Map(sold.filter((l) => l.isBase).map((l) => [l.productId, unit(l.unitName)]))
  const totals = (lines: readonly { productId: string; unit: string; qty: Quantity }[]) => {
    const map = new Map<string, Quantity>()
    for (const l of lines) {
      const key = `${l.productId}|${l.unit}`
      map.set(key, (map.get(key) ?? Quantity.zero()).plus(l.qty))
    }
    return map
  }
  const x = totals(sold.map((l) => ({ productId: l.productId, unit: unit(l.unitName), qty: l.qty })))
  const y = totals(requested.map((l) => ({
    productId: l.productId, unit: l.unitName?.trim() ? unit(l.unitName) : (baseUnit.get(l.productId) ?? ''), qty: l.qty
  })))
  return x.size === y.size && [...x].every(([id, qty]) => y.get(id)?.equals(qty) ?? false)
}
