import { Money } from '../../../shared/domain/money'
import { emptySale, orderNotFound, orderNotOpen } from '../domain/errors'
import type { PaymentInput } from '../domain/sale'
import type { SaleLineInput, SalesPorts } from './ports'
import { registerSale } from './registerSale'

const HOUR_MS = 3_600_000

/**
 * F6-T7. Saves an order with its full commercial snapshot (prices with resolvePrice, manual price only with
 * permission: corrects O1), numbered in the P001 series (DP6-6), and reserves its stock until it expires (DP6-5).
 */
export const createOrder = async (
  ports: SalesPorts,
  input: { canAdjust: boolean; customerId?: string | null; paymentMethod?: string | null; notes?: string | null; lines: readonly SaleLineInput[] }
) => {
  const lines = await ports.pricing.price(input.lines, input.customerId ?? null, input.canAdjust)
  if (!lines.length) throw emptySale()
  const expiresAt = new Date(ports.now().getTime() + (await ports.orders.reservationHours()) * HOUR_MS)
  const { series, number } = await ports.nextNumber('order')
  const code = `${series}-${number.padStart(6, '0')}`
  const total = Money.sumRounded(lines.map((l) => l.total))
  const id = await ports.orders.insert({
    code, customerId: input.customerId ?? null, paymentMethod: input.paymentMethod ?? null, notes: input.notes ?? null, total, expiresAt
  })
  for (const line of lines) await ports.orders.insertLine(id, line)
  await ports.stock.reserveOrder(id, lines, expiresAt)
  await ports.events.publish('OrderCreated', { orderId: id, code, total: total.toNumericString() })
  return { id, code }
}

/**
 * Charges an order at its frozen prices (SV15): consumes its reservations and registers one sale with source
 * 'order' and the order's seller (corrects O7). Paying an already paid order returns its sale.
 */
export const payOrder = async (
  ports: SalesPorts,
  input: { orderId: string; userId: string; can: { approve: boolean }; paymentMethod?: string | null; payments?: readonly PaymentInput[] | null }
) => {
  const order = await ports.orders.lock(input.orderId)
  if (!order) throw orderNotFound()
  if (order.status === 'paid') return { id: order.paidSaleId!, replayed: true }
  if (order.status !== 'open') throw orderNotOpen()
  await ports.stock.closeOrderReservations(order.id, 'consumed')
  // The seller was set when the order was saved; whoever charges it does not need sales.on_behalf.
  const sale = await registerSale(ports, {
    userId: input.userId, can: { adjust: false, onBehalf: true, approve: input.can.approve }, customerId: order.customerId,
    soldBy: order.soldBy, source: 'order', sourceId: order.id, lines: [], frozenLines: order.lines,
    paymentMethod: input.paymentMethod ?? order.paymentMethod, payments: input.payments
  })
  await ports.orders.markPaid(order.id, sale.id)
  await ports.events.publish('OrderPaid', { orderId: order.id, saleId: sale.id })
  return { id: sale.id, series: sale.series, number: sale.number, replayed: false }
}

/** Cancels an open order with a reason and releases its reservations; the row stays as history (corrects O8). */
export const cancelOrder = async (ports: SalesPorts, input: { orderId: string; reason: string }) => {
  const order = await ports.orders.lock(input.orderId)
  if (!order) throw orderNotFound()
  if (order.status !== 'open') throw orderNotOpen()
  await ports.stock.closeOrderReservations(order.id, 'released')
  await ports.orders.markCancelled(order.id, input.reason)
  await ports.events.publish('OrderCancelled', { orderId: order.id, reason: input.reason })
}
