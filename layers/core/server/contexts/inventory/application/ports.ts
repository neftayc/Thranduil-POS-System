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
  /** True if the location is an active one of the business. */
  activeLocation(id: string): Promise<boolean>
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
  /** Copies the product's minimum stock to its balance (F5-T13). */
  saveMinStock(productId: string, locationId: string, minStock: Quantity): Promise<void>
}

export type InventoryEvent = 'StockLow' | 'StockAdjusted' | 'StockTransferred'

export interface InventoryPorts {
  repo: InventoryRepository
  /** Publishes to the outbox in the same transaction, for the business of the unit of work. */
  events: { publish(type: InventoryEvent, payload: Record<string, unknown>): Promise<void> }
}

export interface TransferPorts extends InventoryPorts {
  newId: () => string
}

export type Issued = { allocations: Allocation[]; unitCost: string }

export interface CountSession {
  id: string
  code: string
  status: 'open' | 'closed'
  locationId: string
}

export interface CountLineWrite {
  sessionId: string
  productId: string
  systemQtyAtCount: Quantity
  counted: Quantity
  nonSellable: Quantity
  delta: Quantity
  avgCost: string
  reason: string
  reconfirmed: boolean
}

export interface CountRepository {
  /** Opens a session in the location unless one is open there (unique partial index); returns the open one. */
  openSession(locationId: string, code: string, notes: string | null): Promise<{ session: CountSession; alreadyOpen: boolean }>
  /** The session, locked for the count line (FOR SHARE), or null. */
  session(id: string): Promise<CountSession | null>
  /** The applied line of the product in the session (read under the balance lock), or null. */
  appliedLine(sessionId: string, productId: string): Promise<Record<string, unknown> | null>
  saveLine(line: CountLineWrite): Promise<Record<string, unknown>>
  closeSession(id: string, notes: string | null): Promise<string | null>
  /** D41: last purchase cost of the product in the location, or null if it was never bought there. */
  lastPurchaseCost(productId: string, locationId: string): Promise<string | null>
  setProductActive(productId: string, active: boolean): Promise<void>
}

export interface CountPorts extends InventoryPorts {
  counts: CountRepository
  now: () => Date
}

export type ReservationSource = 'sales_order' | 'quote' | 'agent_operation' | 'work_order'

export interface ReservationWrite {
  productId: string
  locationId: string
  qty: Quantity
  sourceType: ReservationSource
  sourceId: string
  expiresAt: Date | null
}

export interface ExpiredReservation {
  id: string
  tenantId: string
  productId: string
  locationId: string
  qty: string
  sourceType: string
  sourceId: string
}

export interface ReservationRepository {
  /** Active reservations not yet past their expiry (an expired one stops counting at once, before the sweep). */
  reserved(productId: string, locationId: string): Promise<Quantity>
  /** Plain read (no lock) of the balance and its reservations; 0 when the product never had stock there. */
  stock(productId: string, locationId: string): Promise<{ onHand: Quantity; reserved: Quantity }>
  insert(reservation: ReservationWrite): Promise<string>
  /** Moves an active reservation to `status`; false if it was not active. */
  close(id: string, status: 'released' | 'consumed'): Promise<boolean>
  /** Ids of the active reservations of a source (an order, an agent operation). */
  activeOf(sourceType: ReservationSource, sourceId: string): Promise<string[]>
  /** Live reservations per product at the location, without those of `except` (same rule as `reserved`). */
  reservedByProduct(locationId: string, except: { sourceType: ReservationSource; sourceId: string } | null): Promise<Map<string, Quantity>>
}

export interface ReservationPorts extends InventoryPorts {
  reservations: ReservationRepository
}

/** The minute sweep runs over every business at once (no user, so outside RLS). */
export interface ReservationSweepPorts {
  /** Marks the active reservations past their expiry as expired and returns them. */
  expireDue(): Promise<ExpiredReservation[]>
  publishExpired(reservation: ExpiredReservation): Promise<void>
}
