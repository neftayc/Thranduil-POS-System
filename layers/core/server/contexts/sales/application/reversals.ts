import { Money } from '../../../shared/domain/money'
import type { Quantity } from '../../../shared/domain/quantity'
import {
  cashSessionClosedForVoid, cashSessionRequired, returnLineNotFound, saleNotFound, saleNotVoidable, unknownPaymentMethod
} from '../domain/errors'
import { CASH, assertReturnable, refundAmount } from '../domain/sale'
import type { SalesPorts } from './ports'

/**
 * F6-T9, SV12. Voids a whole sale while its cash session is open (D60) and only if nothing was returned (DP6-9):
 * every line goes back to stock at its original cost and the cash taken leaves the same session.
 */
export const voidSale = async (ports: SalesPorts, input: { saleId: string; reason: string }) => {
  const sale = await ports.repo.lockSale(input.saleId)
  if (!sale) throw saleNotFound()
  if (sale.status !== 'issued' || sale.lines.some((l) => !l.returnedBase.isZero())) throw saleNotVoidable()
  if (sale.cashSessionId && !sale.cashSessionOpen) throw cashSessionClosedForVoid()
  const ref = { type: 'sale_void' as const, refTable: 'sales', refId: sale.id }
  for (const line of sale.lines) await ports.stock.giveBack(sale, line, line.returnedBase, line.qtyBase, ref)
  if (sale.cashSessionId && sale.cash.isPositive()) {
    await ports.repo.insertCashMovement(sale.cashSessionId, { type: 'refund_cash', amount: sale.cash, saleId: sale.id })
  }
  await ports.repo.markVoided(sale.id, input.reason)
  await ports.events.publish('SaleVoided', { saleId: sale.id, total: sale.total.toNumericString(), reason: input.reason })
}

export interface RegisterReturnInput {
  saleId: string
  reason: string
  refundMethod: string
  clientRequestId?: string | null
  /** Quantities in the unit the line was sold in. */
  lines: readonly { saleItemId: string; qty: Quantity }[]
}

/**
 * F6-T9, SV11. A partial or total return with its own D001 number: each line gives back at most what is left of it
 * (DP6-9), at its original cost (D40); the refund is proportional and the last one takes what is left of the line, so
 * refunds never exceed the sale. A cash refund leaves the caller's open session.
 */
export const registerReturn = async (ports: SalesPorts, input: RegisterReturnInput) => {
  const { repo } = ports
  const replay = async () => {
    const existing = input.clientRequestId ? await repo.findReturnByClientRequest(input.clientRequestId) : null
    return existing ? { id: existing, replayed: true as const } : null
  }
  const early = await replay()
  if (early) return early
  const sale = await repo.lockSale(input.saleId)
  // A concurrent twin may have committed while this one waited for the lock: answer with its return.
  const twin = await replay()
  if (twin) return twin
  if (!sale || sale.status !== 'issued') throw saleNotFound()
  if (!(await repo.activePaymentMethods()).has(input.refundMethod)) throw unknownPaymentMethod(input.refundMethod)

  const lines = input.lines.map((l) => {
    const line = sale.lines.find((s) => s.id === l.saleItemId)
    if (!line) throw returnLineNotFound()
    const qtyBase = l.qty.convert(line.factor)
    assertReturnable(line.qtyBase, line.returnedBase, qtyBase)
    const amount = refundAmount({ total: line.total, refunded: line.refunded, sold: line.qtyBase, returned: line.returnedBase }, qtyBase)
    return { line, qtyBase, amount }
  })
  const total = Money.sumRounded(lines.map((l) => l.amount))
  const cashSessionId = input.refundMethod === CASH ? (await ports.cash.openSession('share'))?.id ?? null : null
  if (input.refundMethod === CASH && !cashSessionId) throw cashSessionRequired('devolver')

  const { series, number } = await ports.nextNumber('return_note')
  const id = await repo.insertReturn({
    saleId: sale.id, series, number, reason: input.reason, total, refundMethod: input.refundMethod, cashSessionId,
    clientRequestId: input.clientRequestId ?? null
  })
  if (!id) return { id: (await repo.findReturnByClientRequest(input.clientRequestId!))!, replayed: true }
  for (const { line, qtyBase, amount } of lines) {
    await repo.insertReturnLine(id, { saleItemId: line.id, qtyBase, amount })
    await ports.stock.giveBack(sale, line, line.returnedBase, qtyBase, { type: 'return', refTable: 'sale_returns', refId: id })
  }
  if (cashSessionId && total.isPositive()) {
    await repo.insertCashMovement(cashSessionId, { type: 'refund_cash', amount: total, saleId: sale.id, returnId: id })
  }
  await ports.events.publish('ReturnRegistered', { returnId: id, saleId: sale.id, series, number, total: total.toNumericString() })
  return { id, series, number, total, replayed: false }
}
