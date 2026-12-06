import { Quantity } from '../../../shared/domain/quantity'
import { applyInbound, applyOutbound, assertStockItem, consumeFifo } from '../domain/stock'
import type { InventoryPorts, Issued, LayerWrite, LockedBalance, MovementWrite } from './ports'

// Internal building blocks of the inventory use cases (receiveIntoLayer, recordStockMovement and consumeFifo of §3.4).
// Both take a balance already locked with `repo.lockBalances` in the same unit of work, and update it in place.

type Ref = Pick<MovementWrite, 'type' | 'refTable' | 'refId'>

/** Inbound: a new layer (INV5), the movement and the weighted average (P5). */
export const receive = async (
  { repo }: InventoryPorts, balance: LockedBalance, locationId: string, qty: Quantity, unitCost: string, ref: Ref,
  layer: Pick<LayerWrite, 'source' | 'layerDate' | 'purchaseId' | 'purchaseItemId'>
) => {
  assertStockItem(balance.kind)
  await repo.appendLayer({ ...layer, productId: balance.productId, locationId, qty, unitCost })
  await repo.appendMovement({ ...ref, productId: balance.productId, locationId, qty, unitCost })
  Object.assign(balance, applyInbound(balance, qty, unitCost))
  await repo.saveBalance(balance.productId, locationId, balance)
}

/** Outbound: never below zero (INV3), consumes layers in FIFO order (INV5) and records the movement at the FIFO cost. */
export const issue = async ({ repo }: InventoryPorts, balance: LockedBalance, locationId: string, qty: Quantity, ref: Ref): Promise<Issued> => {
  assertStockItem(balance.kind)
  const next = applyOutbound(balance, qty, balance.name)
  const layers = await repo.lockLayers(balance.productId, locationId)
  const issued = consumeFifo(layers, qty, balance.name)
  for (const a of issued.allocations) {
    const layer = layers.find((l) => l.id === a.layerId)!
    await repo.updateLayerRemaining(a.layerId, layer.qtyRemaining.minus(a.qty))
  }
  await repo.appendMovement({ ...ref, productId: balance.productId, locationId, qty: Quantity.zero().minus(qty, { allowNegative: true }), unitCost: issued.unitCost })
  Object.assign(balance, next)
  await repo.saveBalance(balance.productId, locationId, balance)
  return issued
}
