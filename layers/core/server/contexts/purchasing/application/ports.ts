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

export interface PurchasingRepository {
  supplierExists(id: string): Promise<boolean>
  /** Inserts the header; returns null when the business already has a purchase with that client request id. */
  insertPurchase(header: PurchaseHeader): Promise<string | null>
  findByClientRequest(clientRequestId: string): Promise<string | null>
  insertLine(purchaseId: string, line: PurchaseLine): Promise<string>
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
}

export interface PurchasingPorts {
  repo: PurchasingRepository
  units: { forProducts(ids: readonly string[]): Promise<Map<string, ProductUnits>> }
  stock: StockReceiver
  events: { publish(type: 'PurchaseRegistered' | 'PurchaseCorrected', payload: Record<string, unknown>): Promise<void> }
  now: () => Date
}
