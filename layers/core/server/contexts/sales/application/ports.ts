import type { Money } from '../../../shared/domain/money'
import type { Quantity } from '../../../shared/domain/quantity'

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
  activePaymentMethods(): Promise<ReadonlySet<string>>
  isActiveMember(userId: string): Promise<boolean>
  cashSessionsRequired(): Promise<boolean>
  /** The caller's open cash session at the main location, locked FOR SHARE so a concurrent close waits for the sale. */
  openCashSession(): Promise<string | null>
  /** Inserts the header without number; null when the business already has a sale with that client request id. */
  insertSale(header: SaleHeader): Promise<string | null>
  insertLine(saleId: string, line: PricedLine): Promise<string>
  insertPayments(saleId: string, payments: readonly { method: string; amount: Money }[]): Promise<void>
  insertCashMovement(sessionId: string, saleId: string, amount: Money): Promise<void>
  setNumber(saleId: string, series: string, number: string): Promise<void>
}

export interface SalesPorts {
  repo: SalesRepository
  pricing: { price(lines: readonly SaleLineInput[], customerId: string | null, canAdjust: boolean): Promise<PricedLine[]> }
  /** Consumes FIFO for stock items and kit components (SV4), checking the stock others reserved (INV4). */
  stock: { issue(saleId: string, lines: readonly { saleItemId: string; productId: string; kind: ItemKind; qtyBase: Quantity }[]): Promise<void> }
  /** Next number of the ticket series, taken last so the series stays locked the shortest time (§4.6). */
  nextNumber(): Promise<{ series: string; number: string }>
  events: { publish(type: 'SaleRegistered', payload: Record<string, unknown>): Promise<void> }
}

export interface SaleResult {
  id: string
  series: string | null
  number: string | null
}
