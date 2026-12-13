import type { Money } from '../../../shared/domain/money'
import type { Quantity } from '../../../shared/domain/quantity'
import type { CashFlow } from '../domain/sale'

export type ItemKind = 'stock_item' | 'service' | 'kit'
export type SaleSource = 'pos' | 'order' | 'agent'

export interface SaleLineInput {
  productId: string
  unitName?: string | null
  qty: Quantity
  priceUnit?: string | null
  discountPct?: string | null
  discountAmount?: string | null
  reason?: string | null
}

/** A line priced by the pricing context: final price (S9–S10), line total and tax rounded per line (SV1). */
export interface PricedLine {
  productId: string
  kind: ItemKind
  unitName: string
  factor: string
  qtyUom: Quantity
  qtyBase: Quantity
  autoPriceUom: string
  finalPriceUom: string
  finalPriceBase: string
  pricingSource: string
  pricingDetail: Record<string, unknown>
  discountPct: string
  discountAmount: string
  reason: string | null
  total: Money
  taxRate: string
  taxAmount: Money
}

export interface SaleHeader {
  clientRequestId: string | null
  customerId: string | null
  soldBy: string
  approvedBy: string | null
  source: SaleSource
  sourceId: string | null
  cashSessionId: string | null
  paymentMethod: string
  subtotal: Money
  taxTotal: Money
  total: Money
}

export interface SalesRepository {
  findByClientRequest(clientRequestId: string): Promise<SaleResult | null>
  /** Product, unit and quantity (in that unit) of each line, to compare a retried request with the sale it replays. */
  saleLines(saleId: string): Promise<readonly { productId: string; unitName: string; isBase: boolean; qty: Quantity }[]>
  activePaymentMethods(): Promise<ReadonlySet<string>>
  isActiveMember(userId: string): Promise<boolean>
  cashSessionsRequired(): Promise<boolean>
  /** Inserts the header without number; null when the business already has a sale with that client request id. */
  insertSale(header: SaleHeader): Promise<string | null>
  insertLine(saleId: string, line: PricedLine): Promise<string>
  insertPayments(saleId: string, payments: readonly { method: string; amount: Money }[]): Promise<void>
  insertCashMovement(sessionId: string, movement: { type: 'sale_cash' | 'refund_cash'; amount: Money; saleId: string; returnId?: string }): Promise<void>
  setNumber(saleId: string, series: string, number: string): Promise<void>
  /** An issued or voided sale with what each line already gave back, locked FOR UPDATE (one void or return at a time). */
  lockSale(saleId: string): Promise<StoredSale | null>
  markVoided(saleId: string, reason: string): Promise<void>
  findReturnByClientRequest(clientRequestId: string): Promise<string | null>
  /** Null when the business already has a return with that client request id. */
  insertReturn(header: ReturnHeader): Promise<string | null>
  insertReturnLine(returnId: string, line: { saleItemId: string; qtyBase: Quantity; amount: Money }): Promise<void>
}

export interface StoredSale {
  id: string
  status: 'issued' | 'voided'
  total: Money
  locationId: string
  cashSessionId: string | null
  cashSessionOpen: boolean
  /** Cash taken by the sale (its sale_cash movement). */
  cash: Money
  lines: { id: string; qtyBase: Quantity; factor: string; total: Money; returnedBase: Quantity; refunded: Money }[]
}

export interface ReturnHeader {
  saleId: string
  series: string
  number: string
  reason: string
  total: Money
  refundMethod: string
  cashSessionId: string | null
  clientRequestId: string | null
}

export interface SalesPorts {
  repo: SalesRepository
  /** The sale locks the caller's open session FOR SHARE, so a concurrent close waits for it (SV9). */
  cash: CashRepository
  pricing: { price(lines: readonly SaleLineInput[], customerId: string | null, canAdjust: boolean): Promise<PricedLine[]> }
  /** Consumes FIFO for stock items and kit components (SV4), checking the stock others reserved (INV4). */
  stock: {
    issue(saleId: string, lines: readonly { saleItemId: string; productId: string; kind: ItemKind; qtyBase: Quantity }[]): Promise<void>
    /** Reserves the stock items and kit components of an order until `expiresAt` (INV4). */
    reserveOrder(orderId: string, lines: readonly PricedLine[], expiresAt: Date): Promise<void>
    /** Consumes or releases the active reservations of an order. */
    closeOrderReservations(orderId: string, status: 'consumed' | 'released'): Promise<void>
    /**
     * D40 / SV11: gives back `qtyBase` of a line after the `alreadyBase` already returned, at the cost of its original
     * allocations, most recent first; each one enters as a `return` layer (kits through their components).
     */
    giveBack(sale: { id: string; locationId: string }, line: { id: string; qtyBase: Quantity }, alreadyBase: Quantity, qtyBase: Quantity,
      ref: { type: 'sale_void' | 'return'; refTable: string; refId: string }): Promise<void>
  }
  orders: OrderRepository
  /** Next number of a series; the ticket is taken last so the series stays locked the shortest time (§4.6). */
  nextNumber(docType: 'ticket' | 'order' | 'return_note'): Promise<{ series: string; number: string }>
  events: { publish(type: 'SaleRegistered' | 'SaleVoided' | 'ReturnRegistered' | 'OrderCreated' | 'OrderPaid' | 'OrderCancelled', payload: Record<string, unknown>): Promise<void> }
  now: () => Date
}

export interface OrderHeader {
  code: string
  customerId: string | null
  paymentMethod: string | null
  notes: string | null
  total: Money
  expiresAt: Date
}

export interface StoredOrder {
  id: string
  status: 'open' | 'paid' | 'cancelled'
  paidSaleId: string | null
  customerId: string | null
  paymentMethod: string | null
  soldBy: string
  lines: PricedLine[]
}

export interface OrderRepository {
  reservationHours(): Promise<number>
  /** Inserts an open order with the caller as seller. */
  insert(header: OrderHeader): Promise<string>
  insertLine(orderId: string, line: PricedLine): Promise<void>
  /** The order with its frozen lines, locked FOR UPDATE: two payments of the same order run one after the other. */
  lock(orderId: string): Promise<StoredOrder | null>
  markPaid(orderId: string, saleId: string): Promise<void>
  markCancelled(orderId: string, reason: string): Promise<void>
}

export interface SaleResult {
  id: string
  series: string | null
  number: string | null
}

export interface CashSession {
  id: string
  openingAmount: Money
  openedAt: string
}

export interface CashRepository {
  /** Inserts an open session of the caller at the main location; null when one is already open. */
  insertSession(openingAmount: Money): Promise<string | null>
  /** The caller's open session at the main location, optionally locked. */
  openSession(lock: 'share' | 'update' | null): Promise<CashSession | null>
  flows(sessionId: string): Promise<CashFlow[]>
  insertMovement(sessionId: string, type: 'cash_in' | 'cash_out', amount: Money, reason: string): Promise<void>
  close(sessionId: string, expected: Money, counted: Money, notes: string | null): Promise<void>
}

export interface CashPorts {
  cash: CashRepository
  events: { publish(type: 'CashSessionClosed', payload: Record<string, unknown>): Promise<void> }
}
