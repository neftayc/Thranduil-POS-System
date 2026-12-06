import type { Quantity } from '../../../shared/domain/quantity'
import type { Allocation, CostLayer, ItemKind, MovementType, StockBalance } from '../domain/model'

/** A balance row read under FOR UPDATE, with what the rules need from its product. */
export interface LockedBalance extends StockBalance {
  productId: string
  name: string
  kind: ItemKind
  minStock: Quantity
}

export interface MovementWrite {
  productId: string
  locationId: string
  type: MovementType
  qty: Quantity // signed
  unitCost: string
  refTable: string
  refId: string | null
}

export interface LayerWrite {
  productId: string
  locationId: string
  source: 'purchase' | 'adjustment' | 'return' | 'transfer' | 'reconciliation'
  qty: Quantity
  unitCost: string
  layerDate?: Date
  purchaseId?: string
  purchaseItemId?: string
}

export interface PurchaseLayer {
  id: string
  locationId: string
  layerDate: Date
  qtyIn: Quantity
  qtyRemaining: Quantity
  unitCost: string
}

export interface InventoryRepository {
  defaultLocation(): Promise<string>
  /**
   * Locks the balances of `productIds` in `locationId`, ordered by product id (§4.1: no deadlocks), creating the
   * missing ones at 0. Fails with NotFound if a product is not of the business.
   */
  lockBalances(productIds: readonly string[], locationId: string): Promise<Map<string, LockedBalance>>
  /** Layers with stock of a product in a location, in FIFO order, under FOR UPDATE (§4.2). */
  lockLayers(productId: string, locationId: string): Promise<CostLayer[]>
  /** The layer of a purchase line that still holds stock, under FOR UPDATE (one at most: F5-T8). */
  lockPurchaseLayer(purchaseItemId: string): Promise<PurchaseLayer | null>
  appendMovement(movement: MovementWrite): Promise<string>
  appendLayer(layer: LayerWrite): Promise<string>
  updateLayerRemaining(layerId: string, remaining: Quantity): Promise<void>
  saveBalance(productId: string, locationId: string, balance: StockBalance): Promise<void>
}

export interface InventoryPorts {
  repo: InventoryRepository
}

export type Issued = { allocations: Allocation[]; unitCost: string }
