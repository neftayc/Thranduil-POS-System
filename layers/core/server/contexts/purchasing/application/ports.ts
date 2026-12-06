import type { Quantity } from '../../../shared/domain/quantity'
import type { PurchaseLine } from '../domain/purchase'

export interface ProductUnits {
  resolve(text: string | null | undefined): { unit: string; factor: string }
}

export interface PurchaseHeader {
  clientRequestId: string | null
  supplierId: string | null
  invoiceNo: string | null
  purchaseDate: Date
  total: string
}

/** A stored purchase line (current version). */
export interface StoredLine {
  id: string
  productId: string
  unitName: string
  qtyUom: string
  factor: string
  unitCostUom: string
  qtyBase: string
  unitCostBase: string
  total: string
}

export interface PurchasingRepository {
  supplierExists(id: string): Promise<boolean>
  /** Inserts the header; returns null when the business already has a purchase with that client request id. */
  insertPurchase(header: PurchaseHeader): Promise<string | null>
  findByClientRequest(clientRequestId: string): Promise<string | null>
  insertLine(purchaseId: string, line: PurchaseLine): Promise<string>
  /** Lines of a purchase of the business; null when the purchase does not exist. */
  lines(purchaseId: string): Promise<StoredLine[] | null>
  /** Keeps the previous version and writes the corrected one. */
  correctLine(previous: StoredLine, line: PurchaseLine): Promise<void>
  /** Purchase total as the sum of its stored line totals; returns it. */
  refreshTotal(purchaseId: string): Promise<string>
}

export interface ReceivedLine {
  productId: string
  purchaseItemId: string
  qtyBase: Quantity
  unitCostBase: string
}

/** Inventory side of a purchase (implemented with the inventory context): layers, movements and balances. */
export interface StockReceiver {
  receivePurchase(purchaseId: string, layerDate: Date, lines: readonly ReceivedLine[]): Promise<void>
  /** Reverses the unconsumed entry of each line and enters the corrected one on the same date (D58). */
  correctPurchase(purchaseId: string, lines: readonly ReceivedLine[]): Promise<void>
}

export interface PurchasingPorts {
  repo: PurchasingRepository
  units: { forProducts(ids: readonly string[]): Promise<Map<string, ProductUnits>> }
  stock: StockReceiver
  events: { publish(type: 'PurchaseRegistered' | 'PurchaseCorrected', payload: Record<string, unknown>): Promise<void> }
  now: () => Date
}
