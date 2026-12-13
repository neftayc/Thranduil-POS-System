import { Money } from '../../../shared/domain/money'
import {
  approvalNotAllowed, cashSessionRequired, emptySale, requestReused, sellerInactive, sellerNotAllowed, unknownPaymentMethod
} from '../domain/errors'
import { CASH, sameLines, settlePayments, type PaymentInput } from '../domain/sale'
import type { PricedLine, SaleLineInput, SaleResult, SaleSource, SalesPorts } from './ports'

export interface RegisterSaleInput {
  userId: string
  can: { adjust: boolean; onBehalf: boolean; approve: boolean }
  clientRequestId?: string | null
  customerId?: string | null
  soldBy?: string | null
  approvedBy?: string | null
  source?: SaleSource
  sourceId?: string | null
  lines: readonly SaleLineInput[]
  /** Lines already priced (an order's frozen snapshot, §4.3): used instead of pricing `lines`. */
  frozenLines?: readonly PricedLine[] | null
  /** Several payments (DP6-8); without them, the whole total in `paymentMethod`. */
  payments?: readonly PaymentInput[] | null
  paymentMethod?: string | null
}

/**
 * Replaces create_sale (F6-T5, §4): document, lines, FIFO, payments, cash movement, number and SaleRegistered in the
 * caller's unit of work. Repeating a client request id returns the first sale (SV14).
 */
export const registerSale = async (ports: SalesPorts, input: RegisterSaleInput): Promise<SaleResult & { replayed: boolean }> => {
  const { repo } = ports
  const replay = async () => {
    const sale = (await repo.findByClientRequest(input.clientRequestId!))!
    // SV14: a retry with other products or quantities is a different sale, not the same one sent again.
    if (!input.frozenLines && !sameLines(await repo.saleLines(sale.id), input.lines)) throw requestReused()
    return { ...sale, replayed: true }
  }
  if (input.clientRequestId && (await repo.findByClientRequest(input.clientRequestId))) return replay()

  const soldBy = input.soldBy ?? input.userId
  if (soldBy !== input.userId) {
    if (!input.can.onBehalf) throw sellerNotAllowed()
    if (!(await repo.isActiveMember(soldBy))) throw sellerInactive()
  }
  if (input.approvedBy && (input.approvedBy !== input.userId || !input.can.approve)) throw approvalNotAllowed() // SV8
  const lines = input.frozenLines ?? (await ports.pricing.price(input.lines, input.customerId ?? null, input.can.adjust))
  if (!lines.length) throw emptySale()
  const total = Money.sumRounded(lines.map((l) => l.total)) // SV1
  const taxTotal = Money.sumRounded(lines.map((l) => l.taxAmount))
  const payments = input.payments?.length ? input.payments : [{ method: input.paymentMethod ?? CASH, amount: total }]
  const methods = await repo.activePaymentMethods()
  for (const p of payments) if (!methods.has(p.method)) throw unknownPaymentMethod(p.method) // SV16
  const { cash } = settlePayments(total, payments)
  const cashSessionId = (await ports.cash.openSession('share'))?.id ?? null
  if (cash.isPositive() && !cashSessionId && (await repo.cashSessionsRequired())) throw cashSessionRequired() // SV9

  const id = await repo.insertSale({
    clientRequestId: input.clientRequestId ?? null, customerId: input.customerId ?? null, soldBy,
    approvedBy: input.approvedBy ?? null, source: input.source ?? 'pos', sourceId: input.sourceId ?? null, cashSessionId,
    paymentMethod: payments[0]!.method, subtotal: total.minus(taxTotal), taxTotal, total
  })
  // A concurrent request with the same id committed first: its sale is the result.
  if (!id) return replay()

  const items = []
  for (const line of lines) items.push({ ...line, saleItemId: await repo.insertLine(id, line) })
  await ports.stock.issue(id, items)
  await repo.insertPayments(id, payments)
  if (cashSessionId && cash.isPositive()) await repo.insertCashMovement(cashSessionId, { type: 'sale_cash', amount: cash, saleId: id })

  const { series, number } = await ports.nextNumber('ticket')
  await repo.setNumber(id, series, number)
  await ports.events.publish('SaleRegistered', { saleId: id, series, number, total: total.toNumericString(), lines: lines.length })
  return { id, series, number, replayed: false }
}
