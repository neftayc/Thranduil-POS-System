import type { Quantity } from '../../../shared/domain/quantity'

// Inventory model (fase-5 §3.1). Quantities are Quantity (3 decimals); unit costs are numeric strings with 4 decimals (D38).

export type ItemKind = 'stock_item' | 'service' | 'kit'

/** Stock of one product in one location. `onHand` is derived: only inventory use cases write it (INV7). */
export interface StockBalance {
  onHand: Quantity
  avgCost: string
}

/** FIFO cost layer: immutable except `qtyRemaining` (INV6). */
export interface CostLayer {
  id: string
  layerDate: Date
  fifoOrder: bigint | number
  qtyRemaining: Quantity
  unitCost: string
}

/** Part of an outbound taken from one layer. */
export interface Allocation {
  layerId: string
  qty: Quantity
  unitCost: string
}

export type MovementType =
  | 'purchase' | 'purchase_correction' | 'sale' | 'sale_void' | 'return'
  | 'adjustment_in' | 'adjustment_out' | 'transfer_out' | 'transfer_in' | 'reconciliation'
